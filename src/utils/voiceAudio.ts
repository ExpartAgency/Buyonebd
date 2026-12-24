// Unified crystal-clear human studio voice playback + mobile autoplay unlock + smart browser speech fallback
import { audioEngine } from './soundEffects';

// 44-byte 1-sample silent RIFF WAV so mobile browsers unlock persistent <audio> inside tap gestures
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

let sharedAudioEl: HTMLAudioElement | null = null;
let sharedAudioCtx: AudioContext | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activePlaybackToken = 0;
let activeStopCleanup: (() => void) | null = null;
let speechKeepAliveTimer: ReturnType<typeof setInterval> | null = null;
let audioUnlocked = false;

// In-memory LRU cache of generated WAV data URIs so preloaded & repeat lines start instantaneously
const clientTtsCache = new Map<string, string>();
const inflightTtsRequests = new Map<string, Promise<string | null>>();
let studioTtsCooldownUntil = 0;

export function clearStudioTtsCooldown() {
  studioTtsCooldownUntil = 0;
}

export function clearAllClientTtsCache() {
  clientTtsCache.clear();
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

function clearSpeechKeepAlive() {
  if (speechKeepAliveTimer) {
    clearInterval(speechKeepAliveTimer);
    speechKeepAliveTimer = null;
  }
}

export function stopAllVoicePlayback() {
  activePlaybackToken += 1;
  clearSpeechKeepAlive();

  const stopCb = activeStopCleanup;
  activeStopCleanup = null;
  if (stopCb) {
    try {
      stopCb();
    } catch {}
  }

  try {
    if (sharedAudioEl) {
      sharedAudioEl.onplay = null;
      sharedAudioEl.onloadedmetadata = null;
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
    .replace(/[#*_`~•👉📘🛒🚚💬✅❌🔊🎧⏹]/g, ' ')
    .replace(/[()[\]{}|]/g, ', ')
    .replace(/৳\s*([\d,]+(?:\.\d+)?)/g, (_m, amt) => `${String(amt).replace(/,/g, '')} টাকা`)
    .replace(/buyonebd\.vercel\.app/gi, 'বাইওয়ান বিডি')
    .replace(/buyonebd\.com/gi, 'বাইওয়ান বিডি')
    .replace(/BuyOne\s*BD/gi, 'বাইওয়ান বিডি')
    .replace(/BuyOne/gi, 'বাইওয়ান')
    .replace(/Cash on Delivery/gi, 'ক্যাশ অন ডেলিভারি')
    .replace(/\bCOD\b/gi, 'ক্যাশ অন ডেলিভারি')
    .replace(/\bSteadfast\b/gi, 'স্টিডফাস্ট')
    .replace(/১\s*চাপুন/g, 'এক চাপুন')
    .replace(/২\s*চাপুন/g, 'দুই চাপুন')
    .replace(/৩\s*চাপুন/g, 'তিন চাপুন')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isMalePersonaVoice(voice?: string): boolean {
  const v = String(voice || '').trim();
  return v === 'Puck' || v === 'Charon' || v === 'Fenrir';
}

async function waitForBrowserVoices(maxWaitMs = 350): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const immediate = window.speechSynthesis.getVoices() || [];
  if (immediate.length > 0) return immediate;

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        window.speechSynthesis.removeEventListener('voiceschanged', finish);
      } catch {}
      resolve(window.speechSynthesis.getVoices() || []);
    };
    try {
      window.speechSynthesis.addEventListener('voiceschanged', finish);
    } catch {}
    setTimeout(finish, maxWaitMs);
  });
}

export function pickBestBrowserVoice(isBangla: boolean, preferMale = false): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (voices.length === 0) return null;

  const femaleHint = /nabanita|tanisha|aria|jenny|ava|emma|samantha|zira|susan|heera|kalpana|priya|female|woman/i;
  const maleHint = /pradeep|bashkar|david|mark|george|daniel|rishi|male|man/i;

  if (isBangla) {
    const bnVoices = voices.filter((v) => /^bn/i.test(v.lang));
    if (bnVoices.length > 0) {
      if (preferMale) {
        return (
          bnVoices.find((v) => /bn-BD/i.test(v.lang) && maleHint.test(v.name)) ||
          bnVoices.find((v) => maleHint.test(v.name)) ||
          bnVoices.find((v) => /bn-BD/i.test(v.lang)) ||
          bnVoices[0]
        );
      }
      return (
        bnVoices.find((v) => /bn-BD/i.test(v.lang) && femaleHint.test(v.name)) ||
        bnVoices.find((v) => /bn-BD/i.test(v.lang) && /natural|google|microsoft/i.test(v.name)) ||
        bnVoices.find((v) => femaleHint.test(v.name)) ||
        bnVoices.find((v) => /^bn/i.test(v.lang) && /natural|google|microsoft/i.test(v.name)) ||
        bnVoices.find((v) => /bn-BD/i.test(v.lang)) ||
        bnVoices[0]
      );
    }
    return null;
  }

  const enVoices = voices.filter((v) => /^en/i.test(v.lang));
  if (enVoices.length > 0) {
    if (preferMale) {
      return (
        enVoices.find((v) => maleHint.test(v.name) && /natural|google|microsoft/i.test(v.name)) ||
        enVoices.find((v) => maleHint.test(v.name)) ||
        enVoices[0]
      );
    }
    return (
      enVoices.find((v) => /en-(US|GB|IN)/i.test(v.lang) && femaleHint.test(v.name)) ||
      enVoices.find((v) => /en-(US|GB)/i.test(v.lang) && /natural|google|microsoft/i.test(v.name)) ||
      enVoices.find((v) => femaleHint.test(v.name)) ||
      enVoices[0]
    );
  }
  return voices[0] || null;
}

export function unlockVoiceAudio() {
  try {
    if (typeof window === 'undefined') return;
    audioEngine.unlock();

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
  const voice = options?.voice || 'Aoede';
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
          lang: langCode,
          forceRetry: Boolean(options?.bypassCooldown)
        }),
        signal: controller.signal
      });
      if (resp.status === 429) {
        studioTtsCooldownUntil = Date.now() + 90 * 1000;
        return null;
      }
      if (!resp.ok) return null;
      const data = await resp.json().catch(() => null);
      if ((data?.quotaExceeded || /timeout/i.test(String(data?.error || ''))) && !options?.bypassCooldown) {
        const secs = Math.min(240, Math.max(60, Number(data.retryAfterSeconds || 90)));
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
    const rawRate = Number(speed) || 1;
    // Keep natural 1.0 studio pitch unless caller strongly requested slow/fast speed
    source.playbackRate.value = Math.abs(rawRate - 1) <= 0.08 ? 1.0 : Math.min(1.2, Math.max(0.85, rawRate));
    source.connect(sharedAudioCtx.destination);
    activeBufferSource = source;

    await new Promise<void>((resolve) => {
      let done = false;
      const finalize = () => {
        if (done) return;
        done = true;
        if (activeStopCleanup === finalize) activeStopCleanup = null;
        if (activeBufferSource === source) activeBufferSource = null;
        onEnd?.();
        resolve();
      };
      activeStopCleanup = finalize;
      source.onended = finalize;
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
  const rawSpeed = Number(speed) || 1;
  // Preserve exact 1.0x studio pitch near normal speed so Bengali consonants stay crisp on mobile
  const safeSpeed = Math.abs(rawSpeed - 1) <= 0.1 ? 1.0 : Math.min(1.25, Math.max(0.85, rawSpeed));

  if (audioEl) {
    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const cleanup = () => {
          if (settled) return;
          settled = true;
          if (activeStopCleanup === stopAndResolve) activeStopCleanup = null;
          audioEl.onplay = null;
          audioEl.onloadedmetadata = null;
          audioEl.onended = null;
          audioEl.onerror = null;
        };
        const stopAndResolve = () => {
          cleanup();
          onEnd?.();
          resolve();
        };

        activeStopCleanup = stopAndResolve;
        audioEl.pause();
        audioEl.muted = false;
        audioEl.volume = 1.0;
        audioEl.src = dataUri;
        audioEl.defaultPlaybackRate = safeSpeed;
        audioEl.playbackRate = safeSpeed;
        audioEl.onloadedmetadata = () => {
          try {
            audioEl.playbackRate = safeSpeed;
          } catch {}
        };
        audioEl.onplay = () => {
          try {
            audioEl.playbackRate = safeSpeed;
          } catch {}
          if (token === activePlaybackToken) onStart?.();
        };
        audioEl.onended = () => {
          cleanup();
          onEnd?.();
          resolve();
        };
        audioEl.onerror = () => {
          cleanup();
          reject(new Error('Audio element playback error'));
        };
        const playProm = audioEl.play();
        if (playProm && typeof playProm.catch === 'function') {
          playProm.catch((err) => {
            cleanup();
            reject(err);
          });
        }
      });
      return true;
    } catch {
      // Fallback to decoded Web Audio buffer playback if HTMLAudioElement autoplay was blocked
    }
  }

  return playWavDataUriViaWebAudio(dataUri, safeSpeed, token, onStart, onEnd);
}

function splitTextForBrowserSpeech(text: string): string[] {
  const parts = text
    .split(/(?<=[।.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length <= 1) return [text];
  const merged: string[] = [];
  let buf = '';
  for (const part of parts) {
    if (!buf) {
      buf = part;
    } else if ((buf + ' ' + part).length <= 165) {
      buf = buf + ' ' + part;
    } else {
      merged.push(buf);
      buf = part;
    }
  }
  if (buf) merged.push(buf);
  return merged;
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
    bypassCooldown?: boolean;
    preloadedAudioUrl?: string | null;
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
  const targetSpeed = Math.abs((Number(options?.speed) || 1) - 1) <= 0.1
    ? 1.0
    : Math.min(1.2, Math.max(0.85, Number(options?.speed) || 1.0));
  const preferMale = isMalePersonaVoice(options?.voice);

  if (options?.preloadedAudioUrl) {
    const cacheKey = getTtsCacheKey(clean, options?.voice || 'Aoede', isBangla ? 'bn' : 'en', options?.style);
    setBoundedClientCache(cacheKey, options.preloadedAudioUrl);
    const playedInline = await playAudioDataUri(
      options.preloadedAudioUrl,
      targetSpeed,
      token,
      options?.onStart,
      options?.onEnd
    );
    if (playedInline) return 'studio';
  }

  if (options?.preferStudioTts !== false) {
    const timeoutMs = Math.max(4500, options?.fastStartMs ?? 12000);
    const audioUrl = await fetchStudioTtsAudioUrl(clean, {
      voice: options?.voice || 'Aoede',
      style: options?.style,
      lang: isBangla ? 'bn' : 'en',
      timeoutMs,
      bypassCooldown: options?.bypassCooldown
    });

    if (token !== activePlaybackToken) {
      options?.onEnd?.();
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
    options?.onEnd?.();
    return 'none';
  }

  // Last-resort offline/fallback browser synthesis with voice load await + sentence chunking
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    await waitForBrowserVoices(350);
    if (token !== activePlaybackToken) {
      options?.onEnd?.();
      return 'none';
    }

    const bestVoice = pickBestBrowserVoice(isBangla, preferMale);
    const chunks = splitTextForBrowserSpeech(clean);

    return new Promise<'speech'>((resolve) => {
      let finished = false;
      let startedNotified = false;

      const finalize = () => {
        if (finished) return;
        finished = true;
        clearSpeechKeepAlive();
        if (activeStopCleanup === finalize) activeStopCleanup = null;
        options?.onEnd?.();
        resolve('speech');
      };

      activeStopCleanup = finalize;

      try {
        window.speechSynthesis.cancel();

        // Chrome Android/Desktop keepalive so speechSynthesis never freezes on longer replies
        clearSpeechKeepAlive();
        speechKeepAliveTimer = setInterval(() => {
          try {
            if (window.speechSynthesis.paused) {
              window.speechSynthesis.resume();
            }
          } catch {}
        }, 3500);

        let idx = 0;
        const speakNext = () => {
          if (finished || token !== activePlaybackToken || idx >= chunks.length) {
            finalize();
            return;
          }
          const utter = new SpeechSynthesisUtterance(chunks[idx]);
          idx += 1;
          utter.lang = isBangla ? 'bn-BD' : 'en-US';
          utter.rate = Math.min(1.12, Math.max(0.85, targetSpeed));
          utter.pitch = preferMale ? 0.92 : 1.04;
          if (bestVoice) utter.voice = bestVoice;

          utter.onstart = () => {
            if (!startedNotified && token === activePlaybackToken) {
              startedNotified = true;
              options?.onStart?.();
            }
          };
          utter.onend = () => {
            if (finished || token !== activePlaybackToken) {
              finalize();
            } else {
              speakNext();
            }
          };
          utter.onerror = () => {
            finalize();
          };
          window.speechSynthesis.speak(utter);
        };

        speakNext();
      } catch {
        finalize();
      }
    });
  }

  options?.onEnd?.();
  return 'none';
}
