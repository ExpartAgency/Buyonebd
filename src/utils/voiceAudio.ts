// Unified crystal-clear human studio voice playback + mobile autoplay unlock + emergency speech fallback

// 44-byte 1-sample silent RIFF WAV so mobile browsers unlock persistent <audio> inside tap gestures
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

let sharedAudioEl: HTMLAudioElement | null = null;
let sharedAudioCtx: AudioContext | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activePlaybackToken = 0;
let audioUnlocked = false;

// In-memory LRU cache of generated WAV data URIs so preloaded & repeat lines start instantaneously
const clientTtsCache = new Map<string, string>();
const inflightTtsRequests = new Map<string, Promise<string | null>>();
let studioTtsCooldownUntil = 0;

export function clearStudioTtsCooldown() {
  studioTtsCooldownUntil = 0;
}

function getTtsCacheKey(text: string, voice: string, lang: 'bn' | 'en', style?: string): string {
  return `${voice}::${lang}::${(style || '').slice(0, 40)}::${text.slice(0, 900)}`;
}

function setBoundedClientCache(key: string, audioUrl: string) {
  if (clientTtsCache.size >= 60) {
    const oldest = clientTtsCache.keys().next().value;
    if (oldest) clientTtsCache.delete(oldest);
  }
  clientTtsCache.set(key, audioUrl);
}

function getOrCreateSharedAudioEl(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio();
    sharedAudioEl.preload = 'auto';
    (sharedAudioEl as any).playsInline = true;
  }
  return sharedAudioEl;
}

export function stopAllVoicePlayback() {
  activePlaybackToken += 1;
  try {
    if (sharedAudioEl) {
      sharedAudioEl.onplay = null;
      sharedAudioEl.onended = null;
      sharedAudioEl.onerror = null;
      sharedAudioEl.pause();
    }
  } catch {}
  try {
    if (activeBufferSource) {
      activeBufferSource.onended = null;
      activeBufferSource.stop();
      activeBufferSource.disconnect();
      activeBufferSource = null;
    }
  } catch {}
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {}
}

export function cleanTextForClearSpeech(raw: string): string {
  return String(raw || '')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/[#*_`~•👉📘🛒🚚💬✅❌🔊🎧]/g, ' ')
    .replace(/[()[\]{}|]/g, ', ')
    .replace(/৳\s*([\d,]+(?:\.\d+)?)/g, (_m, amt) => `${String(amt).replace(/,/g, '')} টাকা`)
    .replace(/buyonebd\.com/gi, 'বাইওয়ান বিডি ডট কম')
    .replace(/BuyOne\s*BD/gi, 'বাইওয়ান বিডি')
    .replace(/BuyOne/gi, 'বাইওয়ান')
    .replace(/Cash on Delivery/gi, 'ক্যাশ অন ডেলিভারি')
    .replace(/\bCOD\b/gi, 'ক্যাশ অন ডেলিভারি')
    .replace(/\bSteadfast\b/gi, 'স্টিডফাস্ট')
    .replace(/\s+/g, ' ')
    .trim();
}

export function pickBestBrowserVoice(isBangla: boolean): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return null;

  if (isBangla) {
    return (
      voices.find((v) => /bn-BD/i.test(v.lang) && /natural|google|microsoft|nabanita|tanisha/i.test(v.name)) ||
      voices.find((v) => /^bn/i.test(v.lang) && /natural|google|microsoft/i.test(v.name)) ||
      voices.find((v) => /^bn/i.test(v.lang)) ||
      voices.find((v) => /en-IN|en-GB/i.test(v.lang)) ||
      voices[0]
    );
  }
  return (
    voices.find((v) => /en-(US|GB)/i.test(v.lang) && /natural|google|aria|jenny|ava|emma|samantha/i.test(v.name)) ||
    voices.find((v) => /^en/i.test(v.lang)) ||
    voices[0]
  );
}

export function unlockVoiceAudio() {
  try {
    if (typeof window === 'undefined') return;

    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (Ctx) {
      if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
      if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
        sharedAudioCtx.resume().catch(() => {});
      }
    }

    const audioEl = getOrCreateSharedAudioEl();
    if (audioEl && !audioUnlocked) {
      audioEl.muted = true;
      audioEl.src = SILENT_WAV_DATA_URI;
      audioEl
        .play()
        .then(() => {
          audioEl.pause();
          audioEl.currentTime = 0;
          audioEl.muted = false;
        })
        .catch(() => {
          audioEl.muted = false;
        });
    }

    if ('speechSynthesis' in window && !audioUnlocked) {
      window.speechSynthesis.getVoices();
    }
    audioUnlocked = true;
  } catch {
    // ignore unlock errors
  }
}

export async function fetchStudioTtsAudioUrl(
  text: string,
  options?: {
    voice?: string;
    style?: string;
    lang?: 'bn' | 'en';
    timeoutMs?: number;
    bypassCooldown?: boolean;
  }
): Promise<string | null> {
  const clean = cleanTextForClearSpeech(text);
  if (!clean) return null;

  const isBangla =
    options?.lang === 'bn' || (options?.lang !== 'en' && /[\u0980-\u09FF]/.test(clean));
  const voice = options?.voice || 'Kore';
  const langCode: 'bn' | 'en' = isBangla ? 'bn' : 'en';
  const cacheKey = getTtsCacheKey(clean, voice, langCode, options?.style);

  if (clientTtsCache.has(cacheKey)) {
    return clientTtsCache.get(cacheKey) || null;
  }
  if (!options?.bypassCooldown && Date.now() < studioTtsCooldownUntil) {
    return null;
  }
  if (inflightTtsRequests.has(cacheKey)) {
    return inflightTtsRequests.get(cacheKey) || null;
  }

  const reqPromise = (async () => {
    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs ?? 20000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: clean.slice(0, 1200),
          voice,
          style: options?.style,
          lang: langCode
        }),
        signal: controller.signal
      });
      if (resp.status === 429) {
        studioTtsCooldownUntil = Date.now() + 3 * 60 * 1000;
        return null;
      }
      if (!resp.ok) return null;
      const data = await resp.json().catch(() => null);
      if (data?.quotaExceeded) {
        const secs = Math.min(300, Math.max(90, Number(data.retryAfterSeconds || 180)));
        studioTtsCooldownUntil = Date.now() + secs * 1000;
      }
      if (data?.audioUrl) {
        studioTtsCooldownUntil = 0;
        setBoundedClientCache(cacheKey, data.audioUrl);
        return String(data.audioUrl);
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      inflightTtsRequests.delete(cacheKey);
    }
  })();

  inflightTtsRequests.set(cacheKey, reqPromise);
  return reqPromise;
}

export function preloadStudioTts(
  text: string,
  options?: {
    voice?: string;
    style?: string;
    lang?: 'bn' | 'en';
  }
) {
  return fetchStudioTtsAudioUrl(text, { ...options, timeoutMs: 20000 }).catch(() => null);
}

async function playWavDataUriViaWebAudio(
  dataUri: string,
  speed: number,
  token: number,
  onStart?: () => void,
  onEnd?: () => void
): Promise<boolean> {
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return false;
    if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
    if (!sharedAudioCtx) return false;
    if (sharedAudioCtx.state === 'suspended') {
      await sharedAudioCtx.resume();
    }

    const base64Part = dataUri.split(',')[1];
    if (!base64Part) return false;
    const binStr = atob(base64Part);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }

    const audioBuffer = await sharedAudioCtx.decodeAudioData(bytes.buffer.slice(0));
    if (token !== activePlaybackToken) return true;

    const source = sharedAudioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.playbackRate.value = Math.min(1.25, Math.max(0.8, speed || 1));
    source.connect(sharedAudioCtx.destination);
    activeBufferSource = source;

    await new Promise<void>((resolve) => {
      source.onended = () => {
        if (activeBufferSource === source) activeBufferSource = null;
        if (token === activePlaybackToken) onEnd?.();
        resolve();
      };
      onStart?.();
      source.start(0);
    });
    return true;
  } catch {
    return false;
  }
}

async function playAudioDataUri(
  dataUri: string,
  speed: number,
  token: number,
  onStart?: () => void,
  onEnd?: () => void
): Promise<boolean> {
  if (token !== activePlaybackToken) return true;
  const audioEl = getOrCreateSharedAudioEl();

  if (audioEl) {
    try {
      await new Promise<void>((resolve, reject) => {
        audioEl.pause();
        audioEl.muted = false;
        audioEl.src = dataUri;
        audioEl.playbackRate = Math.min(1.25, Math.max(0.8, speed || 1));
        audioEl.onplay = () => {
          if (token === activePlaybackToken) onStart?.();
        };
        audioEl.onended = () => {
          if (token === activePlaybackToken) onEnd?.();
          resolve();
        };
        audioEl.onerror = () => reject(new Error('Audio element playback error'));
        const playProm = audioEl.play();
        if (playProm && typeof playProm.catch === 'function') {
          playProm.catch(reject);
        }
      });
      return true;
    } catch {
      // Fallback to decoded Web Audio buffer playback if HTMLAudioElement autoplay was blocked
    }
  }

  return playWavDataUriViaWebAudio(dataUri, speed, token, onStart, onEnd);
}

export async function speakClearText(
  text: string,
  options?: {
    voice?: string;
    style?: string;
    speed?: number;
    lang?: 'bn' | 'en';
    preferStudioTts?: boolean;
    fastStartMs?: number;
    onStart?: () => void;
    onEnd?: () => void;
  }
): Promise<'studio' | 'speech' | 'none'> {
  const clean = cleanTextForClearSpeech(text);
  if (!clean) {
    options?.onEnd?.();
    return 'none';
  }

  stopAllVoicePlayback();
  const token = activePlaybackToken;
  const isBangla =
    options?.lang === 'bn' || (options?.lang !== 'en' && /[\u0980-\u09FF]/.test(clean));
  const targetSpeed = Math.min(1.2, Math.max(0.82, options?.speed || 0.96));

  if (options?.preferStudioTts !== false) {
    const timeoutMs = Math.max(8000, options?.fastStartMs ?? 20000);
    const audioUrl = await fetchStudioTtsAudioUrl(clean, {
      voice: options?.voice || 'Kore',
      style: options?.style,
      lang: isBangla ? 'bn' : 'en',
      timeoutMs
    });

    if (token !== activePlaybackToken) {
      return 'none';
    }

    if (audioUrl) {
      const played = await playAudioDataUri(
        audioUrl,
        targetSpeed,
        token,
        options?.onStart,
        options?.onEnd
      );
      if (played) return 'studio';
    }
  }

  if (token !== activePlaybackToken) {
    return 'none';
  }

  // Last-resort offline browser synthesis only if neural TTS could not be reached/played
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    return new Promise<'speech'>((resolve) => {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = isBangla ? 'bn-BD' : 'en-US';
        utter.rate = Math.min(1.12, Math.max(0.85, targetSpeed));
        utter.pitch = 1.03;
        const bestVoice = pickBestBrowserVoice(isBangla);
        if (bestVoice) utter.voice = bestVoice;
        utter.onstart = () => {
          if (token === activePlaybackToken) options?.onStart?.();
        };
        utter.onend = () => {
          if (token === activePlaybackToken) options?.onEnd?.();
          resolve('speech');
        };
        utter.onerror = () => {
          if (token === activePlaybackToken) options?.onEnd?.();
          resolve('speech');
        };
        window.speechSynthesis.speak(utter);
      } catch {
        options?.onEnd?.();
        resolve('speech');
      }
    });
  }

  options?.onEnd?.();
  return 'none';
}

