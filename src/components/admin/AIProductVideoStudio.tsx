import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Video,
  Sparkles,
  Mic,
  Square,
  Upload,
  Play,
  Pause,
  RotateCcw,
  Download,
  Trash2,
  Check,
  Copy,
  Link2,
  Volume2,
  Music,
  Loader2,
  AlertCircle,
  ImagePlus,
  Film,
  X,
  RefreshCw
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { getAdminAuthHeaders } from '../../utils/adminAuth';

interface SceneDraft {
  headline: string;
  subline: string;
  caption: string;
}

interface AiVideoEntry {
  id: string;
  productId: string;
  productName: string;
  title: string;
  videoUrl: string;
  filename: string;
  voiceoverUrl?: string;
  aspectRatio: '9:16' | '1:1' | '16:9';
  quality: '720p' | '1080p' | '2k' | '4k';
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  fileSizeBytes: number;
  hasVoiceover: boolean;
  bgMusic: string;
  socialCaption?: string;
  scriptText?: string;
  createdAt: string;
}

type AspectRatio = '9:16' | '1:1' | '16:9';
type QualityPreset = '720p' | '1080p' | '2k' | '4k';
type ThemeId = 'luxury' | 'flash' | 'studio' | 'neon' | 'editorial';
type MotionId = 'zoom' | 'pan' | 'pulse' | 'slide' | 'orbit';
type MusicId = 'upbeat' | 'luxury' | 'energetic' | 'warm' | 'none';
type ScriptLang = 'bn' | 'en' | 'mix';
type VoiceTone = 'energetic' | 'warm' | 'luxury' | 'urgent';

const TARGET_DIMENSIONS: Record<AspectRatio, Record<QualityPreset, { w: number; h: number }>> = {
  '9:16': {
    '720p': { w: 720, h: 1280 },
    '1080p': { w: 1080, h: 1920 },
    '2k': { w: 1440, h: 2560 },
    '4k': { w: 2160, h: 3840 }
  },
  '1:1': {
    '720p': { w: 720, h: 720 },
    '1080p': { w: 1080, h: 1080 },
    '2k': { w: 1440, h: 1440 },
    '4k': { w: 2160, h: 2160 }
  },
  '16:9': {
    '720p': { w: 1280, h: 720 },
    '1080p': { w: 1920, h: 1080 },
    '2k': { w: 2560, h: 1440 },
    '4k': { w: 3840, h: 2160 }
  }
};

// Recording canvas stays compact & smooth at 30fps; server FFmpeg upscales cleanly with Lanczos to target quality
const CANVAS_DIMS: Record<AspectRatio, { w: number; h: number }> = {
  '9:16': { w: 720, h: 1280 },
  '1:1': { w: 900, h: 900 },
  '16:9': { w: 1280, h: 720 }
};

const THEME_CONFIG: Record<
  ThemeId,
  { label: string; bg1: string; bg2: string; accent: string; accentText: string; badgeBg: string; text: string; muted: string }
> = {
  luxury: {
    label: 'Luxury Gold',
    bg1: '#0f172a',
    bg2: '#1e1b18',
    accent: '#f59e0b',
    accentText: '#111827',
    badgeBg: '#d97706',
    text: '#fefce8',
    muted: '#e2e8f0'
  },
  flash: {
    label: 'Flash Sale',
    bg1: '#450a0a',
    bg2: '#0f172a',
    accent: '#f43f5e',
    accentText: '#ffffff',
    badgeBg: '#ef4444',
    text: '#ffffff',
    muted: '#fecdd3'
  },
  studio: {
    label: 'Clean Studio',
    bg1: '#f8fafc',
    bg2: '#e2e8f0',
    accent: '#0f766e',
    accentText: '#ffffff',
    badgeBg: '#0d9488',
    text: '#0f172a',
    muted: '#334155'
  },
  neon: {
    label: 'Dark Neon',
    bg1: '#09090b',
    bg2: '#1e1b4b',
    accent: '#38bdf8',
    accentText: '#082f49',
    badgeBg: '#6366f1',
    text: '#f8fafc',
    muted: '#bae6fd'
  },
  editorial: {
    label: 'Emerald Modern',
    bg1: '#022c22',
    bg2: '#0f172a',
    accent: '#10b981',
    accentText: '#022c22',
    badgeBg: '#059669',
    text: '#ecfdf5',
    muted: '#a7f3d0'
  }
};

const VOICE_OPTIONS = [
  { id: 'Kore', label: 'Kore (Female · Clear)', hint: 'Best for BD product ads' },
  { id: 'Zephyr', label: 'Zephyr (Female · Warm)', hint: 'Friendly review tone' },
  { id: 'Aoede', label: 'Aoede (Female · Bright)', hint: 'Upbeat promo voice' },
  { id: 'Puck', label: 'Puck (Male · Energetic)', hint: 'Dynamic flash sale' },
  { id: 'Charon', label: 'Charon (Male · Deep)', hint: 'Luxury / tech items' },
  { id: 'Fenrir', label: 'Fenrir (Male · Bold)', hint: 'Strong announcement' }
];

const MUSIC_OPTIONS: Array<{ id: MusicId; label: string }> = [
  { id: 'upbeat', label: 'Upbeat Shimmer' },
  { id: 'luxury', label: 'Luxury Pad' },
  { id: 'energetic', label: 'Flash Sale Pulse' },
  { id: 'warm', label: 'Warm Soft' },
  { id: 'none', label: 'No Music' }
];

function isSafeMediaUrl(url?: string): boolean {
  if (!url) return false;
  if (url.startsWith('/generated-media/') || url.startsWith('/')) return true;
  if (url.startsWith('data:image/')) return true;
  if (url.startsWith('blob:')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 2): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length >= maxLines) return lines;
      current = words[i];
    }
  }
  lines.push(current);
  return lines.slice(0, maxLines);
}

function drawRoundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function encodeBase64Utf8(str: string): string {
  try {
    const bytes = new TextEncoder().encode(str.slice(0, 1200));
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  } catch {
    return '';
  }
}

function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'video/webm';
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4'
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c)) return c;
  }
  return 'video/webm';
}

export const AIProductVideoStudio: React.FC<{ ta: (bn: string, en: string) => string }> = ({ ta }) => {
  const { products, settings, updateProduct } = useStore();

  // Product & Photos
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>([]);
  const [photoUploadInputKey, setPhotoUploadInputKey] = useState(0);

  // Video Specs
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('9:16');
  const [quality, setQuality] = useState<QualityPreset>('1080p');
  const [durationSec, setDurationSec] = useState<number>(15);
  const [fitToVoice, setFitToVoice] = useState<boolean>(true);
  const [lang, setLang] = useState<ScriptLang>('bn');
  const [tone, setTone] = useState<VoiceTone>('energetic');
  const [themeId, setThemeId] = useState<ThemeId>('luxury');
  const [motionId, setMotionId] = useState<MotionId>('zoom');
  const [bgMusic, setBgMusic] = useState<MusicId>('upbeat');
  const [voiceVolume, setVoiceVolume] = useState<number>(1.2);
  const [musicVolume, setMusicVolume] = useState<number>(0.14);

  // Script & Scenes
  const [hookLine, setHookLine] = useState<string>('');
  const [badgeText, setBadgeText] = useState<string>('HOT DEAL');
  const [ctaText, setCtaText] = useState<string>('এখনই অর্ডার করুন');
  const [voiceoverScript, setVoiceoverScript] = useState<string>('');
  const [socialCaption, setSocialCaption] = useState<string>('');
  const [scenes, setScenes] = useState<SceneDraft[]>([]);
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [scriptNotice, setScriptNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Voiceover
  const [voiceName, setVoiceName] = useState<string>('Kore');
  const [voiceoverUrl, setVoiceoverUrl] = useState<string>('');
  const [voiceoverFilename, setVoiceoverFilename] = useState<string>('');
  const [voiceoverDurationSec, setVoiceoverDurationSec] = useState<number>(0);
  const [voiceoverSource, setVoiceoverSource] = useState<'ai' | 'mic' | 'upload' | ''>('');
  const [isGeneratingVoice, setIsGeneratingVoice] = useState(false);
  const [isUploadingVoice, setIsUploadingVoice] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [micSeconds, setMicSeconds] = useState(0);
  const micRecorderRef = useRef<MediaRecorder | null>(null);
  const micChunksRef = useRef<Blob[]>([]);
  const micTimerRef = useRef<number | null>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);

  // Canvas Preview & Render
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImagesRef = useRef<Array<HTMLImageElement | null>>([]);
  const [isPlayingPreview, setIsPlayingPreview] = useState(true);
  const [previewProgress, setPreviewProgress] = useState(0);
  const previewStartRef = useRef<number>(performance.now());
  const previewElapsedRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);

  const [isRendering, setIsRendering] = useState(false);
  const [renderStage, setRenderStage] = useState<string>('');
  const [renderError, setRenderError] = useState<string>('');
  const [latestVideo, setLatestVideo] = useState<AiVideoEntry | null>(null);

  // Library
  const [library, setLibrary] = useState<AiVideoEntry[]>([]);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false);
  const [copiedId, setCopiedId] = useState<string>('');
  const [attachedProductMap, setAttachedProductMap] = useState<Record<string, boolean>>({});
  const [statusToast, setStatusToast] = useState<string>('');

  const showToast = useCallback((msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => setStatusToast((cur) => (cur === msg ? '' : cur)), 3200);
  }, []);

  const activeProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  // Effective duration (auto-fits voiceover when enabled)
  const effectiveDurationSec = useMemo(() => {
    if (fitToVoice && voiceoverDurationSec >= 3) {
      return Math.min(60, Math.max(6, Math.ceil(voiceoverDurationSec + 1.5)));
    }
    return durationSec;
  }, [fitToVoice, voiceoverDurationSec, durationSec]);

  // Select first product automatically on mount
  useEffect(() => {
    if (!selectedProductId && products.length > 0) {
      setSelectedProductId(products[0].id);
    }
  }, [products, selectedProductId]);

  // Populate fields when switching product
  useEffect(() => {
    if (!activeProduct) return;
    const displayName = (lang === 'en' ? activeProduct.title : activeProduct.titleBn || activeProduct.title) || '';
    setCustomTitle(displayName);
    const imgs = (activeProduct.images || []).filter(isSafeMediaUrl).slice(0, 6);
    setSelectedPhotos(imgs);
    const price = Number(activeProduct.price || 0);
    const regular = Number(activeProduct.originalPrice || activeProduct.price || 0);
    const discountPct =
      regular > 0 && price > 0 && price < regular
        ? Math.round(((regular - price) / regular) * 100)
        : 0;
    setBadgeText(discountPct > 0 ? `${discountPct}% OFF` : 'HOT DEAL');
    setHookLine(
      lang === 'en'
        ? `Upgrade your day with ${displayName.slice(0, 38)}!`
        : `${displayName.slice(0, 42)} — সেরা অফার!`
    );
    setCtaText(lang === 'en' ? 'Order Now — Cash on Delivery' : 'এখনই অর্ডার করুন — ক্যাশ অন ডেলিভারি');
    setVoiceoverScript(
      lang === 'en'
        ? `Meet ${displayName} from BuyOne BD. Now only ${price} Taka with fast delivery all over Bangladesh and Cash on Delivery. Order today before stock runs out!`
        : `বাইওয়ান বিডি থেকে নিয়ে এলাম ${displayName}। এখন পাচ্ছেন মাত্র ${price} টাকায়! সারাদেশে দ্রুত ডেলিভারি এবং ক্যাশ অন ডেলিভারি সুবিধা। স্টক শেষ হওয়ার আগেই এখনই অর্ডার করুন!`
    );
    setScenes(
      (imgs.length ? imgs : ['']).slice(0, 4).map((_, idx) => ({
        headline: idx === 0 ? displayName.slice(0, 44) : idx === 1 ? (lang === 'en' ? 'Top Quality Finish' : 'প্রিমিয়াম কোয়ালিটি') : (lang === 'en' ? 'Fast 64-District Delivery' : 'সারাদেশে দ্রুত ডেলিভারি'),
        subline: idx === 0 && price > 0 ? `৳${price.toLocaleString()}` : lang === 'en' ? '100% Authentic Guaranteed' : '১০০% অরিজিনাল গ্যারান্টি',
        caption: idx === 0 ? displayName : lang === 'en' ? 'Cash on Delivery across Bangladesh' : 'হাতে পেয়ে টাকা পরিশোধ করুন'
      }))
    );
    // Reset preview playhead cleanly
    previewStartRef.current = performance.now();
    previewElapsedRef.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProduct?.id]);

  // Preload images into HTMLImageElement refs for smooth canvas playback & recording
  useEffect(() => {
    let cancelled = false;
    const loaders = selectedPhotos.map((src) => {
      return new Promise<HTMLImageElement | null>((resolve) => {
        if (!isSafeMediaUrl(src)) return resolve(null);
        const img = new Image();
        if (!src.startsWith('data:') && !src.startsWith('blob:') && !src.startsWith('/')) {
          img.crossOrigin = 'anonymous';
        }
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = src;
      });
    });
    Promise.all(loaders).then((imgs) => {
      if (!cancelled) loadedImagesRef.current = imgs;
    });
    return () => {
      cancelled = true;
    };
  }, [selectedPhotos]);

  // Load saved AI video library
  const fetchLibrary = useCallback(async () => {
    setIsLoadingLibrary(true);
    try {
      const resp = await fetch('/api/admin/ai-video/library', {
        headers: getAdminAuthHeaders()
      });
      if (resp.ok) {
        const data = await resp.json();
        setLibrary(Array.isArray(data?.videos) ? data.videos : []);
      }
    } catch {
      // Non-blocking
    } finally {
      setIsLoadingLibrary(false);
    }
  }, []);

  useEffect(() => {
    fetchLibrary();
  }, [fetchLibrary]);

  // Upload extra custom product photos (data URLs work safely on canvas with zero CORS)
  const handleAddCustomPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 6);
    if (!files.length) return;
    files.forEach((file) => {
      if (!file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setSelectedPhotos((prev) => [...prev, reader.result as string].slice(0, 6));
        }
      };
      reader.readAsDataURL(file);
    });
    setPhotoUploadInputKey((k) => k + 1);
  };

  // Step 1: Generate AI Video Script
  const handleGenerateScript = async () => {
    const pName = (customTitle || activeProduct?.title || activeProduct?.titleBn || '').trim();
    if (!pName) {
      setScriptNotice({ type: 'err', text: ta('প্রথমে একটি প্রোডাক্ট সিলেক্ট করুন।', 'Select or enter a product first.') });
      return;
    }
    setIsGeneratingScript(true);
    setScriptNotice(null);
    try {
      const resp = await fetch('/api/admin/ai-video/script', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          productId: activeProduct?.id || '',
          productName: pName,
          category: activeProduct?.category || 'General',
          price: activeProduct?.originalPrice || activeProduct?.price || 0,
          offerPrice: activeProduct?.price || 0,
          description: (lang === 'en' ? activeProduct?.description : activeProduct?.descriptionBn || activeProduct?.description) || '',
          lang,
          durationSec,
          tone,
          aspectRatio,
          sceneCount: Math.max(2, Math.min(6, selectedPhotos.length || 3))
        })
      });
      const data = await resp.json();
      if (!resp.ok || !data?.script) {
        setScriptNotice({
          type: 'err',
          text: data?.error || ta('স্ক্রিপ্ট তৈরি করা যায়নি। নিচে নিজে লিখুন।', 'Script generation failed. You can edit manually below.')
        });
        return;
      }
      setHookLine(data.script.hookLine || hookLine);
      setVoiceoverScript(data.script.voiceoverScript || voiceoverScript);
      setBadgeText(data.script.badgeText || badgeText);
      setCtaText(data.script.ctaText || ctaText);
      setSocialCaption(data.script.socialCaption || socialCaption);
      if (Array.isArray(data.script.scenes) && data.script.scenes.length) {
        setScenes(data.script.scenes);
      }
      setScriptNotice({
        type: 'ok',
        text: ta(`AI স্ক্রিপ্ট তৈরি হয়েছে (${data.model || 'Gemini'})!`, `AI script ready (${data.model || 'Gemini'})!`)
      });
    } catch (err: any) {
      setScriptNotice({ type: 'err', text: err?.message || 'Network error generating script.' });
    } finally {
      setIsGeneratingScript(false);
    }
  };

  // Step 2A: Generate AI Neural Voiceover
  const handleGenerateVoiceover = async () => {
    const text = voiceoverScript.trim();
    if (!text) {
      setVoiceNotice({ type: 'err', text: ta('ভয়েসওভার স্ক্রিপ্ট লিখুন।', 'Enter a voiceover script first.') });
      return;
    }
    setIsGeneratingVoice(true);
    setVoiceNotice(null);
    try {
      const resp = await fetch('/api/admin/ai-video/voiceover', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          text,
          voice: voiceName,
          style: tone,
          lang: lang === 'en' ? 'en' : 'bn',
          forceRetry: true
        })
      });
      const data = await resp.json();
      if (!resp.ok || !data?.audioUrl) {
        setVoiceNotice({
          type: data?.quotaExceeded ? 'warn' : 'err',
          text:
            data?.error ||
            ta(
              'AI ভয়েস লিমিট শেষ হয়েছে। নিচে মাইক দিয়ে রেকর্ড করুন অথবা MP3/WAV আপলোড করুন।',
              'AI voice unavailable. Record with your mic or upload an MP3/WAV file below.'
            )
        });
        return;
      }
      setVoiceoverUrl(data.audioUrl);
      setVoiceoverFilename(data.filename || '');
      setVoiceoverDurationSec(Number(data.durationSec || 0));
      setVoiceoverSource('ai');
      setVoiceNotice({
        type: 'ok',
        text: ta(
          `AI ভয়েস তৈরি (${data.voice}, ${Number(data.durationSec || 0).toFixed(1)}s)!`,
          `AI voiceover ready (${data.voice}, ${Number(data.durationSec || 0).toFixed(1)}s)!`
        )
      });
    } catch (err: any) {
      setVoiceNotice({ type: 'err', text: err?.message || 'Voiceover request failed.' });
    } finally {
      setIsGeneratingVoice(false);
    }
  };

  // Upload voiceover blob (either custom file or recorded mic audio)
  const uploadVoiceBlob = async (blob: Blob, source: 'mic' | 'upload') => {
    setIsUploadingVoice(true);
    setVoiceNotice(null);
    try {
      const resp = await fetch('/api/admin/ai-video/upload-voice', {
        method: 'POST',
        headers: getAdminAuthHeaders({
          'Content-Type': blob.type?.split(';')[0] || 'audio/webm'
        }),
        body: blob
      });
      const data = await resp.json();
      if (!resp.ok || !data?.audioUrl) {
        setVoiceNotice({
          type: 'err',
          text: data?.error || ta('অডিও আপলোড ব্যর্থ হয়েছে।', 'Failed to process voiceover audio.')
        });
        return;
      }
      setVoiceoverUrl(data.audioUrl);
      setVoiceoverFilename(data.filename || '');
      setVoiceoverDurationSec(Number(data.durationSec || 0));
      setVoiceoverSource(source);
      setVoiceNotice({
        type: 'ok',
        text: ta(
          `${source === 'mic' ? 'রেকর্ডকৃত ভয়েস' : 'আপলোডকৃত ভয়েস'} যুক্ত হয়েছে (${Number(data.durationSec || 0).toFixed(1)}s)!`,
          `${source === 'mic' ? 'Recorded' : 'Uploaded'} voiceover ready (${Number(data.durationSec || 0).toFixed(1)}s)!`
        )
      });
    } catch (err: any) {
      setVoiceNotice({ type: 'err', text: err?.message || 'Audio upload failed.' });
    } finally {
      setIsUploadingVoice(false);
    }
  };

  const handleUploadVoiceFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    uploadVoiceBlob(file, 'upload');
    e.target.value = '';
  };

  // Step 2B: Live Mic Recording
  const stopMicRecording = useCallback(() => {
    if (micTimerRef.current) {
      window.clearInterval(micTimerRef.current);
      micTimerRef.current = null;
    }
    if (micRecorderRef.current && micRecorderRef.current.state !== 'inactive') {
      micRecorderRef.current.stop();
    }
    setIsRecordingMic(false);
  }, []);

  const startMicRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      micChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) micChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(micChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size > 512) uploadVoiceBlob(blob, 'mic');
      };
      micRecorderRef.current = recorder;
      recorder.start();
      setIsRecordingMic(true);
      setMicSeconds(0);
      micTimerRef.current = window.setInterval(() => {
        setMicSeconds((s) => {
          if (s >= 59) {
            stopMicRecording();
            return 60;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setVoiceNotice({
        type: 'err',
        text: ta('মাইক্রোফোন চালু করা যায়নি। অনুমতি চেক করুন।', 'Microphone access denied. Check browser permissions.')
      });
    }
  };

  useEffect(() => {
    return () => {
      if (micTimerRef.current) window.clearInterval(micTimerRef.current);
      if (micRecorderRef.current && micRecorderRef.current.state !== 'inactive') {
        micRecorderRef.current.stop();
      }
      window.speechSynthesis?.cancel();
    };
  }, []);

  // Optional Browser Speech Preview (clearly labeled as preview)
  const handleBrowserSpeechPreview = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(voiceoverScript || customTitle);
    utter.lang = lang === 'en' ? 'en-US' : 'bn-BD';
    utter.rate = 1.0;
    window.speechSynthesis.speak(utter);
  };

  // Pure deterministic canvas renderer for any timestamp t in [0, totalSec]
  const drawFrameAtTime = useCallback(
    (ctx: CanvasRenderingContext2D, w: number, h: number, tSec: number, totalSec: number) => {
      const theme = THEME_CONFIG[themeId];
      const clampedT = Math.max(0, Math.min(totalSec, tSec));
      const progress = totalSec > 0 ? clampedT / totalSec : 0;

      // 1) Background gradient
      const bgGrad = ctx.createLinearGradient(0, 0, w, h);
      bgGrad.addColorStop(0, theme.bg1);
      bgGrad.addColorStop(1, theme.bg2);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Soft ambient glow orbs
      const glowX = w * (0.25 + 0.5 * Math.sin(progress * Math.PI * 2) * 0.4);
      const glowY = h * (0.22 + 0.08 * Math.cos(progress * Math.PI * 3));
      const orb = ctx.createRadialGradient(glowX, glowY, 10, glowX, glowY, Math.max(w, h) * 0.6);
      orb.addColorStop(0, `${theme.accent}35`);
      orb.addColorStop(1, 'transparent');
      ctx.fillStyle = orb;
      ctx.fillRect(0, 0, w, h);

      // 2) Scene scheduling (reserve final 2.8s for crisp CTA outro card)
      const outroDur = Math.min(3.0, Math.max(2.0, totalSec * 0.2));
      const mainDur = Math.max(2.0, totalSec - outroDur);
      const imgs = loadedImagesRef.current;
      const numSlides = Math.max(1, selectedPhotos.length || 1);
      const slideDur = mainDur / numSlides;
      const inOutro = clampedT >= mainDur;
      const outroAlpha = inOutro ? Math.min(1, (clampedT - mainDur) / 0.45) : 0;

      const drawProductImage = (img: HTMLImageElement | null, localT: number, alpha: number, slideIdx: number) => {
        if (alpha <= 0.01) return;
        ctx.save();
        ctx.globalAlpha = alpha;
        const pad = Math.min(w, h) * (aspectRatio === '9:16' ? 0.075 : 0.06);
        const topSpace = aspectRatio === '9:16' ? h * 0.14 : h * 0.14;
        const bottomSpace = aspectRatio === '9:16' ? h * 0.27 : h * 0.24;
        const frameX = aspectRatio === '16:9' ? w * 0.05 : pad;
        const frameY = aspectRatio === '16:9' ? h * 0.15 : topSpace;
        const frameW = aspectRatio === '16:9' ? w * 0.48 : w - pad * 2;
        const frameH = aspectRatio === '16:9' ? h * 0.7 : h - topSpace - bottomSpace;

        // Card shadow + rounded clip
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 32;
        ctx.shadowOffsetY = 14;
        drawRoundedRect(ctx, frameX, frameY, frameW, frameH, Math.min(w, h) * 0.04);
        ctx.fillStyle = themeId === 'studio' ? '#ffffff' : '#111827';
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.clip();

        if (img && img.naturalWidth > 0) {
          const p = Math.max(0, Math.min(1, localT));
          let scale = 1.04;
          let tx = 0;
          let ty = 0;
          if (motionId === 'zoom') {
            scale = 1.03 + p * 0.14;
          } else if (motionId === 'pan') {
            scale = 1.16;
            tx = (slideIdx % 2 === 0 ? -1 : 1) * (0.5 - p) * frameW * 0.07;
          } else if (motionId === 'pulse') {
            scale = 1.06 + Math.sin(p * Math.PI * 2) * 0.04;
          } else if (motionId === 'slide') {
            scale = 1.08;
            tx = (1 - Math.min(1, p * 4)) * (slideIdx % 2 === 0 ? 48 : -48);
          } else if (motionId === 'orbit') {
            scale = 1.15;
            tx = Math.sin(p * Math.PI * 2) * frameW * 0.028;
            ty = Math.cos(p * Math.PI * 2) * frameH * 0.02;
          }

          const imgRatio = img.naturalWidth / img.naturalHeight;
          const frameRatio = frameW / frameH;
          let drawW = frameW;
          let drawH = frameH;
          if (imgRatio > frameRatio) {
            drawH = frameH;
            drawW = frameH * imgRatio;
          } else {
            drawW = frameW;
            drawH = frameW / imgRatio;
          }
          const finalW = drawW * scale;
          const finalH = drawH * scale;
          const dx = frameX + (frameW - finalW) / 2 + tx;
          const dy = frameY + (frameH - finalH) / 2 + ty;
          ctx.drawImage(img, dx, dy, finalW, finalH);
        } else {
          // Graceful fallback frame if image blocks CORS
          const fGrad = ctx.createLinearGradient(frameX, frameY, frameX + frameW, frameY + frameH);
          fGrad.addColorStop(0, `${theme.accent}44`);
          fGrad.addColorStop(1, theme.bg2);
          ctx.fillStyle = fGrad;
          ctx.fillRect(frameX, frameY, frameW, frameH);
          ctx.fillStyle = theme.text;
          ctx.font = `700 ${Math.round(Math.min(w, h) * 0.05)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(settings.storeName || 'BuyOne BD', frameX + frameW / 2, frameY + frameH / 2);
        }

        // Subtle inner rim highlight
        ctx.strokeStyle = `${theme.accent}55`;
        ctx.lineWidth = 3;
        drawRoundedRect(ctx, frameX + 1.5, frameY + 1.5, frameW - 3, frameH - 3, Math.min(w, h) * 0.04);
        ctx.stroke();
        ctx.restore();
      };

      const rawIdx = Math.min(numSlides - 1, Math.floor(Math.min(clampedT, mainDur - 0.01) / slideDur));
      const slideLocalSec = clampedT - rawIdx * slideDur;
      const slideLocalNorm = Math.max(0, Math.min(1, slideLocalSec / slideDur));

      // Crossfade previous slide for first 0.45s of each new slide
      if (rawIdx > 0 && slideLocalSec < 0.45) {
        const cf = slideLocalSec / 0.45;
        drawProductImage(imgs[rawIdx - 1] || null, 1, 1 - cf, rawIdx - 1);
        drawProductImage(imgs[rawIdx] || null, slideLocalNorm, cf, rawIdx);
      } else {
        drawProductImage(imgs[rawIdx] || null, slideLocalNorm, 1, rawIdx);
      }

      // 3) Top Brand Bar + Promo Badge
      const padX = Math.min(w, h) * 0.055;
      const headerY = aspectRatio === '9:16' ? h * 0.055 : h * 0.05;
      ctx.save();
      ctx.fillStyle = theme.text;
      ctx.font = `800 ${Math.round(Math.min(w, h) * 0.036)}px system-ui, "Noto Sans Bengali", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(settings.storeName || 'BuyOne BD', padX, headerY);

      if (badgeText.trim()) {
        ctx.font = `800 ${Math.round(Math.min(w, h) * 0.028)}px system-ui, "Noto Sans Bengali", sans-serif`;
        const bLabel = badgeText.trim().slice(0, 22);
        const bw = ctx.measureText(bLabel).width + 36;
        const bh = Math.round(Math.min(w, h) * 0.062);
        const bx = w - padX - bw;
        const by = headerY - bh / 2;
        ctx.fillStyle = theme.badgeBg;
        drawRoundedRect(ctx, bx, by, bw, bh, bh / 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText(bLabel, bx + bw / 2, headerY + 1);
      }
      ctx.restore();

      // 4) Side Panel (16:9) OR Bottom Panel (9:16 / 1:1) Copy & Price
      const activeScene = scenes[rawIdx % Math.max(1, scenes.length)] || {
        headline: customTitle || activeProduct?.title || 'Featured Product',
        subline: '',
        caption: ''
      };
      const effectivePrice = Number(activeProduct?.price || 0);
      const regularPrice = Number(activeProduct?.originalPrice || activeProduct?.price || 0);
      const hasDiscount = regularPrice > 0 && effectivePrice > 0 && effectivePrice < regularPrice;

      const textX = aspectRatio === '16:9' ? w * 0.57 : w / 2;
      const textMaxW = aspectRatio === '16:9' ? w * 0.38 : w - padX * 2;
      const textAlign: CanvasTextAlign = aspectRatio === '16:9' ? 'left' : 'center';

      // Smooth fade/rise for text
      const textEnter = Math.min(1, slideLocalSec / 0.38);
      const riseY = (1 - textEnter) * 18;

      if (!inOutro || outroAlpha < 0.99) {
        ctx.save();
        ctx.globalAlpha = (1 - outroAlpha) * textEnter;
        ctx.textAlign = textAlign;
        ctx.textBaseline = 'top';

        // Opening hook on first 3 seconds
        const headlineText =
          clampedT < 3 && hookLine.trim()
            ? hookLine.trim()
            : activeScene.headline || customTitle || activeProduct?.title || '';
        const headSize = Math.round(Math.min(w, h) * (aspectRatio === '9:16' ? 0.052 : 0.052));
        ctx.font = `800 ${headSize}px system-ui, "Noto Sans Bengali", "Hind Siliguri", sans-serif`;
        ctx.fillStyle = theme.text;
        const headY = (aspectRatio === '16:9' ? h * 0.25 : h * 0.745) + riseY;
        const headLines = wrapTextLines(ctx, headlineText, textMaxW, 2);
        headLines.forEach((line, i) => {
          ctx.fillText(line, textX, headY + i * headSize * 1.22);
        });

        // Subline / subtitle caption pill
        const subText = (clampedT < 3 ? customTitle : activeScene.caption || activeScene.subline || '').trim();
        if (subText) {
          const subSize = Math.round(Math.min(w, h) * 0.032);
          ctx.font = `600 ${subSize}px system-ui, "Noto Sans Bengali", "Hind Siliguri", sans-serif`;
          ctx.fillStyle = theme.muted;
          const subY = headY + headLines.length * headSize * 1.22 + 12;
          const subLines = wrapTextLines(ctx, subText, textMaxW, 2);
          subLines.forEach((line, i) => {
            ctx.fillText(line, textX, subY + i * subSize * 1.28);
          });
        }

        // Price pill
        if (effectivePrice > 0) {
          const pSize = Math.round(Math.min(w, h) * 0.052);
          ctx.font = `900 ${pSize}px system-ui, sans-serif`;
          const priceStr = `৳${effectivePrice.toLocaleString()}`;
          const oldStr = hasDiscount ? `৳${regularPrice.toLocaleString()}` : '';
          const pWidth = ctx.measureText(priceStr).width + (oldStr ? ctx.measureText(oldStr).width * 0.65 + 18 : 0) + 46;
          const pHeight = pSize * 1.48;
          const px = aspectRatio === '16:9' ? textX : w / 2 - pWidth / 2;
          const py = aspectRatio === '16:9' ? h * 0.63 : h - pHeight - h * 0.06;

          ctx.fillStyle = theme.accent;
          drawRoundedRect(ctx, px, py, pWidth, pHeight, 18);
          ctx.fill();
          ctx.fillStyle = theme.accentText;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(priceStr, px + 22, py + pHeight / 2 + 1);
          if (oldStr) {
            ctx.font = `600 ${Math.round(pSize * 0.56)}px system-ui, sans-serif`;
            ctx.globalAlpha = (1 - outroAlpha) * 0.72;
            const oldX = px + 28 + ctx.measureText(priceStr).width;
            ctx.fillText(oldStr, oldX, py + pHeight / 2 + 1);
            ctx.strokeStyle = theme.accentText;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(oldX, py + pHeight / 2 + 1);
            ctx.lineTo(oldX + ctx.measureText(oldStr).width, py + pHeight / 2 + 1);
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 5) Crisp Outro CTA Card
      if (inOutro) {
        ctx.save();
        ctx.globalAlpha = outroAlpha;
        const overlay = ctx.createLinearGradient(0, 0, w, h);
        overlay.addColorStop(0, `${theme.bg1}ee`);
        overlay.addColorStop(1, `${theme.bg2}f6`);
        ctx.fillStyle = overlay;
        ctx.fillRect(0, 0, w, h);

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const brandSize = Math.round(Math.min(w, h) * 0.065);
        ctx.font = `900 ${brandSize}px system-ui, sans-serif`;
        ctx.fillStyle = theme.accent;
        ctx.fillText(settings.storeName || 'BuyOne BD', w / 2, h * 0.34);

        const titleSize = Math.round(Math.min(w, h) * 0.05);
        ctx.font = `800 ${titleSize}px system-ui, "Noto Sans Bengali", sans-serif`;
        ctx.fillStyle = theme.text;
        const oLines = wrapTextLines(ctx, customTitle || activeProduct?.title || '', w * 0.82, 2);
        oLines.forEach((line, i) => {
          ctx.fillText(line, w / 2, h * 0.46 + i * titleSize * 1.25);
        });

        if (effectivePrice > 0) {
          ctx.font = `900 ${Math.round(Math.min(w, h) * 0.08)}px system-ui, sans-serif`;
          ctx.fillStyle = theme.accent;
          ctx.fillText(`৳${effectivePrice.toLocaleString()}`, w / 2, h * 0.61);
        }

        // CTA button pill
        const ctaLabel = (ctaText || 'Order Now').trim().slice(0, 42);
        const ctaSize = Math.round(Math.min(w, h) * 0.036);
        ctx.font = `800 ${ctaSize}px system-ui, "Noto Sans Bengali", sans-serif`;
        const cw = Math.min(w * 0.84, ctx.measureText(ctaLabel).width + 64);
        const ch = ctaSize * 2.1;
        const cx = w / 2 - cw / 2;
        const cy = h * 0.72 - ch / 2;
        ctx.fillStyle = theme.accent;
        drawRoundedRect(ctx, cx, cy, cw, ch, ch / 2);
        ctx.fill();
        ctx.fillStyle = theme.accentText;
        ctx.fillText(ctaLabel, w / 2, h * 0.72 + 1);

        // Trust footer
        ctx.font = `600 ${Math.round(Math.min(w, h) * 0.026)}px system-ui, sans-serif`;
        ctx.fillStyle = theme.muted;
        ctx.fillText('64-District Cash on Delivery  •  Fast Dispatch', w / 2, h * 0.82);
        ctx.restore();
      }

      // 6) Bottom progress bar
      ctx.fillStyle = `${theme.text}28`;
      ctx.fillRect(0, h - 8, w, 8);
      ctx.fillStyle = theme.accent;
      ctx.fillRect(0, h - 8, w * progress, 8);
    },
    [
      themeId,
      aspectRatio,
      motionId,
      selectedPhotos.length,
      scenes,
      customTitle,
      activeProduct,
      hookLine,
      badgeText,
      ctaText,
      settings.storeName
    ]
  );

  // Live preview animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || isRendering) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dims = CANVAS_DIMS[aspectRatio];
    if (canvas.width !== dims.w || canvas.height !== dims.h) {
      canvas.width = dims.w;
      canvas.height = dims.h;
    }

    const tick = (now: number) => {
      if (isPlayingPreview) {
        const elapsed = ((now - previewStartRef.current) / 1000) % effectiveDurationSec;
        previewElapsedRef.current = elapsed;
        setPreviewProgress(elapsed / effectiveDurationSec);
      }
      drawFrameAtTime(ctx, dims.w, dims.h, previewElapsedRef.current, effectiveDurationSec);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [aspectRatio, effectiveDurationSec, isPlayingPreview, isRendering, drawFrameAtTime]);

  const handleTogglePlay = () => {
    if (isPlayingPreview) {
      setIsPlayingPreview(false);
      audioPreviewRef.current?.pause();
    } else {
      previewStartRef.current = performance.now() - previewElapsedRef.current * 1000;
      setIsPlayingPreview(true);
      if (audioPreviewRef.current && voiceoverUrl) {
        audioPreviewRef.current.currentTime = Math.min(previewElapsedRef.current, audioPreviewRef.current.duration || 0);
        audioPreviewRef.current.play().catch(() => {});
      }
    }
  };

  const handleRestartPreview = () => {
    previewElapsedRef.current = 0;
    previewStartRef.current = performance.now();
    setPreviewProgress(0);
    setIsPlayingPreview(true);
    if (audioPreviewRef.current && voiceoverUrl) {
      audioPreviewRef.current.currentTime = 0;
      audioPreviewRef.current.play().catch(() => {});
    }
  };

  // Step 3: Record Canvas & Render H.264 MP4 + Voiceover + Ambient Music on Server
  const handleRenderVideo = async () => {
    if (isRendering) return;
    setRenderError('');
    setIsRendering(true);
    setRenderStage(ta('ভিডিও ফ্রেম প্রস্তুত করা হচ্ছে...', 'Preparing video canvas...'));

    try {
      const dims = CANVAS_DIMS[aspectRatio];
      const targetDim = TARGET_DIMENSIONS[aspectRatio][quality];
      const totalSec = effectiveDurationSec;
      const fps = 30;
      const recCanvas = document.createElement('canvas');
      recCanvas.width = dims.w;
      recCanvas.height = dims.h;
      const ctx = recCanvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');

      const mimeType = pickRecorderMimeType();
      const stream = recCanvas.captureStream(fps);
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: quality === '4k' ? 12_000_000 : quality === '2k' ? 9_000_000 : 6_500_000
      });
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const donePromise = new Promise<Blob>((resolve, reject) => {
        recorder.onerror = () => reject(new Error('Browser video recording failed.'));
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: mimeType.split(';')[0] || 'video/webm' });
          resolve(blob);
        };
      });

      recorder.start(250);
      const startTime = performance.now();
      const totalMs = totalSec * 1000;

      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          const elapsedMs = now - startTime;
          const tSec = Math.min(totalSec, elapsedMs / 1000);
          drawFrameAtTime(ctx, dims.w, dims.h, tSec, totalSec);
          const pct = Math.min(99, Math.round((elapsedMs / totalMs) * 100));
          setRenderStage(ta(`ভিডিও রেন্ডার হচ্ছে ${pct}%...`, `Recording frames ${pct}%...`));
          if (elapsedMs >= totalMs) {
            drawFrameAtTime(ctx, dims.w, dims.h, totalSec, totalSec);
            resolve();
            return;
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      });

      recorder.stop();
      const rawVideoBlob = await donePromise;
      stream.getTracks().forEach((t) => t.stop());

      setRenderStage(
        ta(
          `সার্ভারে ${quality.toUpperCase()} MP4 + ভয়েস মিক্সিং হচ্ছে...`,
          `Encoding ${quality.toUpperCase()} H.264 MP4 + Voiceover on server...`
        )
      );

      const params = new URLSearchParams({
        quality,
        aspectRatio,
        fps: String(fps),
        w: String(targetDim.w),
        h: String(targetDim.h),
        durationSec: String(totalSec),
        productId: activeProduct?.id || '',
        productName: (customTitle || activeProduct?.title || 'Product Video').slice(0, 120),
        title: (customTitle || activeProduct?.title || 'Product Video').slice(0, 140),
        bgMusic,
        musicVolume: String(musicVolume),
        voiceVolume: String(voiceVolume),
        voiceoverFile: voiceoverFilename || ''
      });

      const resp = await fetch(`/api/admin/ai-video/render?${params.toString()}`, {
        method: 'POST',
        headers: getAdminAuthHeaders({
          'Content-Type': rawVideoBlob.type?.split(';')[0] || 'video/webm',
          'X-Video-Script': encodeBase64Utf8(voiceoverScript),
          'X-Video-Caption': encodeBase64Utf8(socialCaption)
        }),
        body: rawVideoBlob
      });

      const data = await resp.json();
      if (!resp.ok || !data?.video) {
        throw new Error(data?.error || 'Server MP4 rendering failed.');
      }

      setLatestVideo(data.video);
      setLibrary((prev) => [data.video, ...prev.filter((v) => v.id !== data.video.id)]);
      showToast(
        ta(
          'ভয়েসসহ MP4 ভিডিও তৈরি ও সেভ হয়েছে!',
          'MP4 product video with voice saved to your library!'
        )
      );
    } catch (err: any) {
      setRenderError(err?.message || 'Failed to render product video.');
    } finally {
      setIsRendering(false);
      setRenderStage('');
    }
  };

  const handleAttachToProduct = (entry: AiVideoEntry) => {
    const prod = products.find((p) => p.id === entry.productId);
    if (!prod) {
      showToast(ta('সংশ্লিষ্ট প্রোডাক্ট খুঁজে পাওয়া যায়নি।', 'Matching product not found.'));
      return;
    }
    updateProduct(prod.id, { videoUrl: entry.videoUrl });
    setAttachedProductMap((prev) => ({ ...prev, [entry.id]: true }));
    showToast(ta(`"${prod.titleBn || prod.title}" প্রোডাক্টে ভিডিও যুক্ত হয়েছে!`, `Video attached to "${prod.title}"!`));
  };

  const handleCopyCaption = async (id: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(''), 1800);
    } catch {
      // Ignore clipboard restrictions
    }
  };

  const handleDeleteVideo = async (id: string) => {
    try {
      const resp = await fetch(`/api/admin/ai-video/library/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAdminAuthHeaders()
      });
      if (resp.ok) {
        setLibrary((prev) => prev.filter((v) => v.id !== id));
        if (latestVideo?.id === id) setLatestVideo(null);
        showToast(ta('ভিডিও ডিলিট হয়েছে।', 'Video deleted.'));
      }
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-rose-600 flex items-center justify-center shrink-0 shadow-lg">
            <Film className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-lg md:text-xl font-black text-white">
              {ta('এআই প্রোডাক্ট ভিডিও ও ভয়েস স্টুডিও', 'AI Product Video & Voice Studio')}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 max-w-2xl">
              {ta(
                'প্রোডাক্টের ছবি, AI স্ক্রিপ্ট, AI/নিজের ভয়েসওভার ও ব্যাকগ্রাউন্ড মিউজিক মিশিয়ে সরাসরি H.264 MP4 রিলস ও অ্যাড ভিডিও তৈরি করুন।',
                'Create H.264 MP4 product ads and Reels directly in your backend with AI scripts, neural voiceover (or mic/upload), animated Bangla/English typography, and ambient music.'
              )}
            </p>
          </div>
        </div>
        {statusToast && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-2 shrink-0">
            <Check className="w-4 h-4" />
            <span>{statusToast}</span>
          </div>
        )}
      </div>

      {/* Main 2-Column Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT: Workflow Controls */}
        <div className="xl:col-span-7 space-y-5">
          {/* Step 1: Product & Photos */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-400 text-xs flex items-center justify-center">1</span>
                {ta('প্রোডাক্ট ও ছবি নির্বাচন', 'Product & Visuals')}
              </h3>
              <label className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5">
                <ImagePlus className="w-3.5 h-3.5" />
                <span>{ta('ছবি যোগ করুন', 'Add Photos')}</span>
                <input
                  key={photoUploadInputKey}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleAddCustomPhotos}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  {ta('স্টোর প্রোডাক্ট', 'Store Product')}
                </label>
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs font-semibold outline-none focus:border-amber-500"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title || p.titleBn} — ৳{Number(p.price || 0).toLocaleString()}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  {ta('ভিডিও টাইটেল', 'Video Title')}
                </label>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Product name"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none focus:border-amber-500"
                />
              </div>
            </div>

            {/* Selected Photo Strip */}
            <div className="flex flex-wrap gap-2">
              {selectedPhotos.map((src, idx) => (
                <div key={`${src.slice(0, 24)}-${idx}`} className="relative group w-16 h-16 rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
                  {isSafeMediaUrl(src) && (
                    <img src={src} alt={`Scene ${idx + 1}`} className="w-full h-full object-cover" />
                  )}
                  <span className="absolute bottom-0.5 left-0.5 px-1 rounded bg-black/75 text-[9px] font-bold text-white">
                    {idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedPhotos((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer"
                    aria-label="Remove photo"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
              {selectedPhotos.length === 0 && (
                <p className="text-[11px] text-amber-400">
                  {ta('কোনো ছবি নেই — উপরে "ছবি যোগ করুন" ক্লিক করুন।', 'No photos yet — click "Add Photos" to include product shots.')}
                </p>
              )}
            </div>
          </div>

          {/* Step 2: Style, Format & Audio Mix */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-sky-500/20 text-sky-400 text-xs flex items-center justify-center">2</span>
              {ta('ফরম্যাট, থিম ও মিউজিক', 'Format, Theme & Music')}
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('সাইজ', 'Ratio')}</label>
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                >
                  <option value="9:16">9:16 Reels / TikTok</option>
                  <option value="1:1">1:1 Square Feed</option>
                  <option value="16:9">16:9 YouTube / FB</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('কোয়ালিটি', 'Quality')}</label>
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as QualityPreset)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                >
                  <option value="720p">720p HD (Fast)</option>
                  <option value="1080p">1080p Full HD</option>
                  <option value="2k">2K QHD</option>
                  <option value="4k">4K Ultra HD</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('সময়কাল', 'Duration')}</label>
                <select
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value))}
                  disabled={fitToVoice && voiceoverDurationSec >= 3}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none disabled:opacity-50"
                >
                  <option value={8}>8s</option>
                  <option value={12}>12s</option>
                  <option value={15}>15s</option>
                  <option value={20}>20s</option>
                  <option value={30}>30s</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('ভাষা', 'Language')}</label>
                <select
                  value={lang}
                  onChange={(e) => setLang(e.target.value as ScriptLang)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                >
                  <option value="bn">বাংলা (Bangla)</option>
                  <option value="mix">Bangla + EN Mix</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('থিম', 'Theme')}</label>
                <select
                  value={themeId}
                  onChange={(e) => setThemeId(e.target.value as ThemeId)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                >
                  {(Object.keys(THEME_CONFIG) as ThemeId[]).map((id) => (
                    <option key={id} value={id}>
                      {THEME_CONFIG[id].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('মোশন স্টাইল', 'Motion')}</label>
                <select
                  value={motionId}
                  onChange={(e) => setMotionId(e.target.value as MotionId)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                >
                  <option value="zoom">Smooth Zoom-In</option>
                  <option value="pan">Cinema Pan</option>
                  <option value="pulse">Dynamic Pulse</option>
                  <option value="slide">Slide Reveal</option>
                  <option value="orbit">Orbit Drift</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1 flex items-center gap-1">
                  <Music className="w-3 h-3 text-emerald-400" />
                  {ta('ব্যাকগ্রাউন্ড মিউজিক', 'Music Bed')}
                </label>
                <select
                  value={bgMusic}
                  onChange={(e) => setBgMusic(e.target.value as MusicId)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                >
                  {MUSIC_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <div className="flex justify-between text-[10px] font-bold text-slate-400 mb-1">
                  <span>{ta('ভয়েস ভলিউম', 'Voice Volume')}</span>
                  <span className="text-white">{Math.round(voiceVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.8}
                  step={0.05}
                  value={voiceVolume}
                  onChange={(e) => setVoiceVolume(Number(e.target.value))}
                  className="w-full accent-amber-500"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] font-bold text-slate-400 mb-1">
                  <span>{ta('মিউজিক ভলিউম', 'Music Volume')}</span>
                  <span className="text-white">{Math.round(musicVolume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.03}
                  max={0.4}
                  step={0.01}
                  value={musicVolume}
                  onChange={(e) => setMusicVolume(Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Step 3: AI Script Writer */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-purple-500/20 text-purple-400 text-xs flex items-center justify-center">3</span>
                {ta('AI স্ক্রিপ্ট ও সাবটাইটেল', 'AI Script & Captions')}
              </h3>
              <div className="flex items-center gap-2">
                <select
                  value={tone}
                  onChange={(e) => setTone(e.target.value as VoiceTone)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white text-[11px] font-semibold outline-none"
                >
                  <option value="energetic">Energetic Ad</option>
                  <option value="warm">Warm Friendly</option>
                  <option value="luxury">Luxury Brand</option>
                  <option value="urgent">Flash Sale Urgent</option>
                </select>
                <button
                  type="button"
                  onClick={handleGenerateScript}
                  disabled={isGeneratingScript}
                  className="px-3.5 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {isGeneratingScript ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>{isGeneratingScript ? ta('লিখছে...', 'Writing...') : ta('AI স্ক্রিপ্ট তৈরি', 'Generate AI Script')}</span>
                </button>
              </div>
            </div>

            {scriptNotice && (
              <div
                className={`text-[11px] px-3 py-2 rounded-xl border font-semibold flex items-center gap-2 ${
                  scriptNotice.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                }`}
              >
                {scriptNotice.type === 'ok' ? <Check className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
                <span>{scriptNotice.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('ওপেনিং হুক', 'Opening Hook')}</label>
                <input
                  type="text"
                  value={hookLine}
                  onChange={(e) => setHookLine(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('ব্যাজ স্টিকার', 'Badge Sticker')}</label>
                <input
                  type="text"
                  value={badgeText}
                  onChange={(e) => setBadgeText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('শেষে কল-টু-অ্যাকশন', 'Closing CTA')}</label>
                <input
                  type="text"
                  value={ctaText}
                  onChange={(e) => setCtaText(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-400 mb-1">
                {ta('ভয়েসওভার স্ক্রিপ্ট (AI বা আপনি যেটি পড়বেন)', 'Voiceover Narration Script')}
              </label>
              <textarea
                rows={3}
                value={voiceoverScript}
                onChange={(e) => setVoiceoverScript(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs leading-relaxed outline-none focus:border-purple-500"
              />
            </div>

            {scenes.length > 0 && (
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-slate-400 block">
                  {ta('সিন অনুযায়ী অন-স্ক্রিন টেক্সট', 'Scene-by-Scene On-Screen Text')}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {scenes.map((sc, i) => (
                    <div key={i} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                      <span className="text-[10px] font-black text-amber-400">Scene {i + 1}</span>
                      <input
                        type="text"
                        value={sc.headline}
                        onChange={(e) =>
                          setScenes((prev) =>
                            prev.map((item, idx) => (idx === i ? { ...item, headline: e.target.value } : item))
                          )
                        }
                        placeholder="Headline"
                        className="w-full px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                      />
                      <input
                        type="text"
                        value={sc.caption}
                        onChange={(e) =>
                          setScenes((prev) =>
                            prev.map((item, idx) => (idx === i ? { ...item, caption: e.target.value } : item))
                          )
                        }
                        placeholder="Subtitle caption"
                        className="w-full px-2 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 text-[11px]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Step 4: Voiceover Studio (AI / Mic / Upload) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-400 text-xs flex items-center justify-center">4</span>
              {ta('ভয়েসওভার স্টুডিও (AI / রেকর্ড / আপলোড)', 'Voiceover Studio (AI / Record / Upload)')}
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleGenerateVoiceover}
                disabled={isGeneratingVoice || isUploadingVoice}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isGeneratingVoice ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{isGeneratingVoice ? ta('ভয়েস তৈরি হচ্ছে...', 'Generating...') : ta('AI ভয়েস তৈরি', 'Generate AI Voice')}</span>
              </button>

              <button
                type="button"
                onClick={isRecordingMic ? stopMicRecording : startMicRecording}
                disabled={isUploadingVoice}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  isRecordingMic
                    ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse'
                    : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700'
                }`}
              >
                {isRecordingMic ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>
                  {isRecordingMic
                    ? ta(`থামুন (${micSeconds}s)`, `Stop (${micSeconds}s)`)
                    : ta('মাইকে রেকর্ড', 'Record Mic')}
                </span>
              </button>

              <label className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                {isUploadingVoice ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span>{ta('অডিও আপলোড', 'Upload Audio')}</span>
                <input type="file" accept="audio/*" className="hidden" onChange={handleUploadVoiceFile} />
              </label>

              <button
                type="button"
                onClick={handleBrowserSpeechPreview}
                className="px-3 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-700 text-[11px] font-bold cursor-pointer"
                title="Quick browser preview"
              >
                {ta('টেস্ট রিড', 'Browser Preview')}
              </button>
            </div>

            {voiceNotice && (
              <div
                className={`text-[11px] px-3 py-2 rounded-xl border font-semibold flex items-center gap-2 ${
                  voiceNotice.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                    : voiceNotice.type === 'warn'
                    ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                    : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                }`}
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{voiceNotice.text}</span>
              </div>
            )}

            {voiceoverUrl && (
              <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-emerald-300">
                    {voiceoverSource === 'ai'
                      ? `AI Voiceover (${voiceName})`
                      : voiceoverSource === 'mic'
                      ? 'Recorded Mic Voiceover'
                      : 'Uploaded Voiceover'}{' '}
                    · {voiceoverDurationSec.toFixed(1)}s
                  </span>
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={fitToVoice}
                        onChange={(e) => setFitToVoice(e.target.checked)}
                        className="accent-emerald-500"
                      />
                      <span>{ta('ভিডিওর দৈর্ঘ্য ভয়েসের সাথে মেলাও', 'Auto-fit duration to voice')}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setVoiceoverUrl('');
                        setVoiceoverFilename('');
                        setVoiceoverDurationSec(0);
                        setVoiceoverSource('');
                      }}
                      className="text-rose-400 hover:text-rose-300 font-bold cursor-pointer"
                    >
                      {ta('সরান', 'Remove')}
                    </button>
                  </div>
                </div>
                <audio ref={audioPreviewRef} src={voiceoverUrl} controls className="w-full h-9" />
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Live Preview & Render */}
        <div className="xl:col-span-5 space-y-5 xl:sticky xl:top-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Video className="w-4 h-4 text-amber-400" />
                {ta('লাইভ প্রিভিউ ও MP4 রেন্ডার', 'Live Preview & Render')}
              </h3>
              <span className="text-[11px] font-bold text-slate-400">
                {TARGET_DIMENSIONS[aspectRatio][quality].w}×{TARGET_DIMENSIONS[aspectRatio][quality].h} · {effectiveDurationSec}s
              </span>
            </div>

            {/* Canvas Container */}
            <div className="w-full flex items-center justify-center bg-slate-950 rounded-2xl border border-slate-800 p-3 min-h-[260px]">
              <canvas
                ref={canvasRef}
                className={`rounded-xl shadow-2xl bg-black ${
                  aspectRatio === '9:16'
                    ? 'max-h-[430px] w-auto aspect-[9/16]'
                    : aspectRatio === '1:1'
                    ? 'max-h-[380px] w-auto aspect-square'
                    : 'w-full h-auto aspect-video'
                }`}
              />
            </div>

            {/* Transport controls */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center cursor-pointer"
                aria-label="Play or pause preview"
              >
                {isPlayingPreview ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleRestartPreview}
                className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center cursor-pointer"
                aria-label="Restart preview"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-rose-500 transition-all duration-75"
                  style={{ width: `${Math.round(previewProgress * 100)}%` }}
                />
              </div>
              <span className="text-[11px] font-mono text-slate-400 w-10 text-right">
                {effectiveDurationSec}s
              </span>
            </div>

            {/* Render Error */}
            {renderError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-rose-300 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{renderError}</span>
              </div>
            )}

            {/* Primary Render CTA */}
            <button
              type="button"
              onClick={handleRenderVideo}
              disabled={isRendering || selectedPhotos.length === 0}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-600 hover:brightness-110 disabled:opacity-60 text-white text-sm font-black shadow-lg inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {isRendering ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{renderStage || ta('রেন্ডার হচ্ছে...', 'Rendering...')}</span>
                </>
              ) : (
                <>
                  <Film className="w-4 h-4" />
                  <span>
                    {voiceoverFilename
                      ? ta(`ভয়েসসহ MP4 তৈরি করুন (${quality.toUpperCase()})`, `Render MP4 with Voice (${quality.toUpperCase()})`)
                      : ta(`মিউজিকসহ MP4 তৈরি করুন (${quality.toUpperCase()})`, `Render MP4 Video (${quality.toUpperCase()})`)}
                  </span>
                </>
              )}
            </button>

            {/* Social Caption Box */}
            {socialCaption && (
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-400">{ta('সোশ্যাল ক্যাপশন', 'Social Caption')}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyCaption('draft-cap', socialCaption)}
                    className="text-[11px] font-bold text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === 'draft-cap' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedId === 'draft-cap' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={socialCaption}
                  onChange={(e) => setSocialCaption(e.target.value)}
                  className="w-full bg-transparent text-[11px] text-slate-300 outline-none resize-none"
                />
              </div>
            )}

            {/* Latest Finished Video */}
            {latestVideo && isSafeMediaUrl(latestVideo.videoUrl) && (
              <div className="p-3.5 rounded-2xl bg-emerald-950/30 border border-emerald-500/40 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-black text-emerald-300">{ta('সর্বশেষ তৈরি MP4', 'Latest Exported MP4')}</span>
                  <span className="text-[10px] text-slate-300">
                    {latestVideo.width}×{latestVideo.height} · {formatBytes(latestVideo.fileSizeBytes)}
                  </span>
                </div>
                <video
                  src={latestVideo.videoUrl}
                  controls
                  playsInline
                  className="w-full rounded-xl bg-black max-h-64"
                />
                <div className="flex flex-wrap gap-2">
                  <a
                    href={latestVideo.videoUrl}
                    download={latestVideo.filename}
                    className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{ta('ডাউনলোড MP4', 'Download MP4')}</span>
                  </a>
                  {latestVideo.productId && (
                    <button
                      type="button"
                      onClick={() => handleAttachToProduct(latestVideo)}
                      className="flex-1 py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>
                        {attachedProductMap[latestVideo.id]
                          ? ta('যুক্ত হয়েছে', 'Attached!')
                          : ta('প্রোডাক্টে যুক্ত করুন', 'Attach to Product')}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Saved AI Video Library */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 md:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-white">
              {ta('সংরক্ষিত AI প্রোডাক্ট ভিডিও লাইব্রেরি', 'Saved AI Product Video Library')} ({library.length})
            </h3>
            <p className="text-[11px] text-slate-400">
              {ta(
                'যেকোনো ভিডিও প্রিভিউ, ডাউনলোড বা সরাসরি প্রোডাক্ট পেজে যুক্ত করুন।',
                'Preview, download, copy captions, or attach any rendered MP4 straight to its storefront product page.'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={fetchLibrary}
            disabled={isLoadingLibrary}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLibrary ? 'animate-spin' : ''}`} />
            <span>{ta('রিফ্রেশ', 'Refresh')}</span>
          </button>
        </div>

        {library.length === 0 ? (
          <div className="py-10 text-center rounded-2xl bg-slate-950 border border-dashed border-slate-800 text-xs text-slate-400">
            {ta(
              'এখনো কোনো ভিডিও তৈরি হয়নি। উপরের "MP4 তৈরি করুন" বাটনে ক্লিক করে প্রথম ভিডিও বানান।',
              'No rendered videos yet. Click "Render MP4" above to create your first product video.'
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {library.map((vid) => (
              <div key={vid.id} className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
                <div className="bg-black aspect-video flex items-center justify-center">
                  {isSafeMediaUrl(vid.videoUrl) && (
                    <video src={vid.videoUrl} controls preload="metadata" playsInline className="w-full h-full object-contain" />
                  )}
                </div>
                <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                  <div>
                    <p className="text-xs font-black text-white line-clamp-1">{vid.title || vid.productName}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {vid.aspectRatio} · {vid.quality.toUpperCase()} · {vid.durationSec}s · {formatBytes(vid.fileSizeBytes)}
                    </p>
                    <span
                      className={`inline-block mt-1.5 px-2 py-0.5 rounded-md text-[9px] font-bold ${
                        vid.hasVoiceover
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-sky-500/20 text-sky-300'
                      }`}
                    >
                      {vid.hasVoiceover ? 'Voiceover + MP4' : 'Music + MP4'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {isSafeMediaUrl(vid.videoUrl) && (
                      <a
                        href={vid.videoUrl}
                        download={vid.filename}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                        MP4
                      </a>
                    )}
                    {vid.productId && (
                      <button
                        type="button"
                        onClick={() => handleAttachToProduct(vid)}
                        className="px-2.5 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 text-sky-300 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Link2 className="w-3 h-3" />
                        {attachedProductMap[vid.id] ? 'Attached' : 'Attach'}
                      </button>
                    )}
                    {vid.socialCaption && (
                      <button
                        type="button"
                        onClick={() => handleCopyCaption(vid.id, vid.socialCaption || '')}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === vid.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedId === vid.id ? 'Copied' : 'Caption'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteVideo(vid.id)}
                      className="ml-auto px-2 py-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 text-[10px] font-bold cursor-pointer"
                      aria-label="Delete video"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
