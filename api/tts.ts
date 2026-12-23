import { GoogleGenAI } from '@google/genai';

const VALID_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr', 'Aoede']);
const wavCache = new Map<string, string>();

function cleanBanglaForTTS(rawText: string): string {
  let text = String(rawText || '');
  text = text.replace(/https?:\/\/\S+/g, ' ');
  text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ');
  text = text.replace(/[#*_`~•👉📘🛒🚚💬✅❌🔊🎧]/g, ' ');
  text = text.replace(/[()[\]{}|]/g, ', ');
  text = text.replace(/৳\s*([\d,]+(?:\.\d+)?)/g, (_m, amt) => `${String(amt).replace(/,/g, '')} টাকা`);
  text = text.replace(/\bBDT\s*([\d,]+)/gi, (_m, amt) => `${String(amt).replace(/,/g, '')} টাকা`);
  text = text.replace(/([\d,]+)\s*BDT\b/gi, (_m, amt) => `${String(amt).replace(/,/g, '')} টাকা`);
  text = text.replace(/\bBDT\b/gi, 'টাকা');
  text = text.replace(/buyonebd\.vercel\.app/gi, 'বাইওয়ান বিডি');
  text = text.replace(/buyonebd\.com/gi, 'বাইওয়ান বিডি');
  text = text.replace(/BuyOne\s*BD/gi, 'বাইওয়ান বিডি');
  text = text.replace(/BuyOne/gi, 'বাইওয়ান');
  text = text.replace(/Cash on Delivery/gi, 'ক্যাশ অন ডেলিভারি');
  text = text.replace(/\bCOD\b/gi, 'ক্যাশ অন ডেলিভারি');
  text = text.replace(/\bSteadfast\b/gi, 'স্টিডফাস্ট');
  text = text.replace(/\bPathao\b/gi, 'পাঠাও');
  text = text.replace(/\bbKash\b/gi, 'বিকাশ');
  text = text.replace(/\bNagad\b/gi, 'নগদ');
  text = text.replace(/(\d+)\s*%/g, '$1 শতাংশ');
  text = text.replace(/১\s*চাপুন/g, 'এক চাপুন');
  text = text.replace(/২\s*চাপুন/g, 'দুই চাপুন');
  text = text.replace(/৩\s*চাপুন/g, 'তিন চাপুন');
  text = text.replace(/\s*[—–|]+\s*/g, ', ');
  text = text.replace(/\n+/g, '। ');
  text = text.replace(/([।!?])\s*,/g, '$1 ');
  return text.replace(/\s+/g, ' ').trim().slice(0, 1200);
}

function ensureWavDataUri(base64Data: string, mimeType = 'audio/wav'): string {
  const cleanMime = String(mimeType || '').toLowerCase();
  try {
    const rawBuf = Buffer.from(base64Data, 'base64');
    if (rawBuf.length >= 12 && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
      return `data:audio/wav;base64,${base64Data}`;
    }
    if (cleanMime.includes('mp3') || cleanMime.includes('mpeg')) {
      return `data:audio/mpeg;base64,${base64Data}`;
    }
    const rateMatch = cleanMime.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? Math.max(8000, Math.min(48000, parseInt(rateMatch[1], 10))) : 24000;
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + rawBuf.length, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(rawBuf.length, 40);
    return `data:audio/wav;base64,${Buffer.concat([header, rawBuf]).toString('base64')}`;
  } catch {
    return `data:audio/wav;base64,${base64Data}`;
  }
}

export default async function handler(req: any, res: any) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const isSample = req.method === 'GET';
    const text = isSample
      ? 'আসসালামু আলাইকুম! বাইওয়ান বিডি থেকে আমি সুমনা বলছি। আপনার অর্ডারটি নিশ্চিত করতে এক চাপুন।'
      : String(body.text || '');

    if (!text.trim()) {
      return res.status(400).json({ error: 'Text is required' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(200).json({ fallbackBrowserTts: true, audioUrl: null });
    }

    const cleanedText = cleanBanglaForTTS(text);
    const isBangla =
      body.lang === 'bn' || (body.lang !== 'en' && /[\u0980-\u09FF]/.test(cleanedText));
    const requestedVoice = String(isSample ? req.query?.voice || 'Aoede' : body.voice || 'Aoede').trim();
    const voice = VALID_VOICES.has(requestedVoice) ? requestedVoice : 'Aoede';
    const style =
      String(body.style || '').trim() ||
      (isBangla
        ? 'Smart, warm, smiling 23-year-old Bangladeshi woman in Dhaka speaking fluent native Bengali with crystal-clear pronunciation, crisp consonants, gentle pauses, and studio clarity.'
        : 'Smart, warm, smiling 23-year-old Bangladeshi woman speaking crisp, clear English with gentle natural pauses and studio clarity.');

    const cacheKey = `${voice}::${isBangla ? 'bn' : 'en'}::${cleanedText}::${style.slice(0, 40)}`;
    if (wavCache.has(cacheKey)) {
      if (isSample) res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.status(200).json({
        audioUrl: wavCache.get(cacheKey),
        format: 'wav',
        sampleRate: 24000,
        model: 'cache',
        cached: true
      });
    }

    const ttsAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });

    for (const model of ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts']) {
      try {
        const interaction: any = await Promise.race([
          ttsAi.interactions.create({
            model,
            input: [
              {
                type: 'text',
                text: cleanedText,
                annotations: [{ type: 'speech_metadata', style }]
              }
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: isBangla ? 'bn-BD' : 'en-US',
                  voice
                }
              ]
            },
            store: false
          }),
          new Promise((_, reject) => setTimeout(() => reject(new Error('tts_timeout')), 8500))
        ]);
        const base64Audio = interaction?.output_audio?.data;
        if (base64Audio) {
          const audioUrl = ensureWavDataUri(base64Audio, interaction?.output_audio?.mime_type || 'audio/wav');
          if (wavCache.size >= 80) {
            const oldest = wavCache.keys().next().value;
            if (oldest) wavCache.delete(oldest);
          }
          wavCache.set(cacheKey, audioUrl);
          if (isSample) res.setHeader('Cache-Control', 'public, max-age=86400');
          return res.status(200).json({
            audioUrl,
            format: 'wav',
            sampleRate: 24000,
            model,
            cached: false
          });
        }
      } catch {
        // try fallback model
      }
    }

    return res.status(200).json({ fallbackBrowserTts: true, audioUrl: null });
  } catch {
    return res.status(200).json({ fallbackBrowserTts: true, audioUrl: null });
  }
}
