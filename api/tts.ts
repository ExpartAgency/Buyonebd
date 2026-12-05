import { GoogleGenAI } from '@google/genai';

function cleanBanglaForTTS(rawText: string): string {
  let text = String(rawText || '');
  text = text.replace(/https?:\/\/\S+/g, ' ');
  text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ');
  text = text.replace(/[#*_`~•👉📘🛒🚚💬✅❌🔊🎧]/g, ' ');
  text = text.replace(/[()[\]{}|]/g, ', ');
  text = text.replace(/৳\s*([\d,]+(?:\.\d+)?)/g, (_m, amt) => `${String(amt).replace(/,/g, '')} টাকা`);
  text = text.replace(/BuyOne\s*BD/gi, 'বাইওয়ান বিডি');
  text = text.replace(/BuyOne/gi, 'বাইওয়ান');
  text = text.replace(/Cash on Delivery/gi, 'ক্যাশ অন ডেলিভারি');
  text = text.replace(/\bCOD\b/gi, 'ক্যাশ অন ডেলিভারি');
  text = text.replace(/\bBDT\b/gi, 'টাকা');
  text = text.replace(/১\s*চাপুন/g, 'এক চাপুন');
  text = text.replace(/২\s*চাপুন/g, 'দুই চাপুন');
  text = text.replace(/\n+/g, '। ');
  return text.replace(/\s+/g, ' ').trim().slice(0, 1200);
}

const VALID_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr', 'Aoede']);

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

    const ttsAi = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });

    const cleanedText = cleanBanglaForTTS(text);
    const voice = VALID_VOICES.has(String(body.voice || '')) ? String(body.voice) : 'Kore';
    const style =
      String(body.style || '').trim() ||
      'A warm, smiling, natural native Bangladeshi customer care specialist in Dhaka speaking fluent conversational Bengali with gentle pauses and human voice inflection—never robotic.';

    for (const model of ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']) {
      try {
        const response = await ttsAi.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [{ text: cleanedText, speechMetadata: { style } }]
            }
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } }
            }
          }
        });
        const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
        if (base64Audio) {
          return res.status(200).json({
            audioUrl: `data:audio/wav;base64,${base64Audio}`,
            format: 'wav',
            sampleRate: 24000,
            model
          });
        }
      } catch {
        // try fallback lite model
      }
    }

    return res.status(200).json({ fallbackBrowserTts: true, audioUrl: null });
  } catch {
    return res.status(200).json({ fallbackBrowserTts: true, audioUrl: null });
  }
}
