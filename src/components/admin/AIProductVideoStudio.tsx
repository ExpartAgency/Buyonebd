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
  RefreshCw,
  Wand2,
  ChevronLeft,
  ChevronRight,
  Plus,
  FileText,
  Camera,
  Maximize2,
  Minimize2,
  VolumeX,
  Tag,
  Palette,
  Bookmark,
  Sliders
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
type ThemeId =
  | 'luxury'
  | 'flash'
  | 'studio'
  | 'neon'
  | 'editorial'
  | 'royal_blue'
  | 'sunset_glow'
  | 'minimal_white'
  | 'cyber_purple'
  | 'islamic_emerald'
  | 'rose_boutique'
  | 'bangla_gold';
type MotionId =
  | 'zoom'
  | 'zoom_out'
  | 'pan'
  | 'pulse'
  | 'slide'
  | 'orbit'
  | 'ken_burns'
  | 'tilt_3d'
  | 'bounce_in'
  | 'float'
  | 'shake_sale'
  | 'wipe_reveal';
type TransitionId = 'crossfade' | 'slide' | 'zoom_flash' | 'cut';
type MotionSpeedId = 'slow' | 'normal' | 'dynamic';
type MusicId =
  | 'upbeat'
  | 'luxury'
  | 'energetic'
  | 'warm'
  | 'corporate'
  | 'islamic'
  | 'festive'
  | 'lofi'
  | 'cinematic'
  | 'minimal'
  | 'none';
type ScriptLang = 'bn' | 'en' | 'mix';
type VoiceTone = 'energetic' | 'warm' | 'luxury' | 'urgent' | 'storytelling';
type VoiceModelPref = 'auto' | 'lite' | 'flash';
type AdTemplateId =
  | 'flash_sale'
  | 'new_arrival'
  | 'best_seller'
  | 'free_delivery'
  | 'festival'
  | 'islamic'
  | 'beauty'
  | 'tech';
type ImageFitMode = 'contain' | 'cover';
type PriceStyleId = 'pill' | 'ribbon' | 'starburst' | 'split_tag' | 'glass' | 'neon_outline' | 'minimal';
type PricePositionId = 'bottom' | 'floating' | 'top_right';
type PriceSizeId = 's' | 'm' | 'l' | 'xl';
type PriceBadgeMode = 'pct' | 'save' | 'none';
type CornerStyleId = 'sharp' | 'soft' | 'round';
type TextScaleId = 'sm' | 'md' | 'lg';
type BadgePosId = 'right' | 'left';

const STUDIO_PRESET_KEY = 'buyone_ai_video_studio_preset_v2';

const AD_TEMPLATES: Array<{
  id: AdTemplateId;
  labelBn: string;
  labelEn: string;
  theme: ThemeId;
  motion: MotionId;
  music: MusicId;
  tone: VoiceTone;
  priceStyle: PriceStyleId;
  badgeBn: string;
  badgeEn: string;
}> = [
  {
    id: 'flash_sale',
    labelBn: 'ফ্ল্যাশ সেল',
    labelEn: 'Flash Sale',
    theme: 'flash',
    motion: 'shake_sale',
    music: 'energetic',
    tone: 'urgent',
    priceStyle: 'starburst',
    badgeBn: 'FLASH SALE',
    badgeEn: 'FLASH SALE'
  },
  {
    id: 'new_arrival',
    labelBn: 'নতুন পণ্য',
    labelEn: 'New Arrival',
    theme: 'neon',
    motion: 'zoom',
    music: 'upbeat',
    tone: 'energetic',
    priceStyle: 'neon_outline',
    badgeBn: 'NEW ARRIVAL',
    badgeEn: 'NEW ARRIVAL'
  },
  {
    id: 'best_seller',
    labelBn: 'বেস্ট সেলার',
    labelEn: 'Best Seller',
    theme: 'luxury',
    motion: 'ken_burns',
    music: 'luxury',
    tone: 'warm',
    priceStyle: 'glass',
    badgeBn: 'BEST SELLER',
    badgeEn: 'BEST SELLER'
  },
  {
    id: 'free_delivery',
    labelBn: 'ফ্রি ডেলিভারি',
    labelEn: 'Free Delivery',
    theme: 'editorial',
    motion: 'slide',
    music: 'warm',
    tone: 'warm',
    priceStyle: 'split_tag',
    badgeBn: 'FREE DELIVERY',
    badgeEn: 'FREE DELIVERY'
  },
  {
    id: 'festival',
    labelBn: 'ঈদ / উৎসব',
    labelEn: 'Eid / Festival',
    theme: 'bangla_gold',
    motion: 'bounce_in',
    music: 'festive',
    tone: 'energetic',
    priceStyle: 'ribbon',
    badgeBn: 'ঈদ স্পেশাল',
    badgeEn: 'EID SPECIAL'
  },
  {
    id: 'islamic',
    labelBn: 'বই / ইসলামিক',
    labelEn: 'Books / Islamic',
    theme: 'islamic_emerald',
    motion: 'float',
    music: 'islamic',
    tone: 'storytelling',
    priceStyle: 'glass',
    badgeBn: 'সেরা কালেকশন',
    badgeEn: 'COLLECTION'
  },
  {
    id: 'beauty',
    labelBn: 'বিউটি / বুটিক',
    labelEn: 'Beauty / Boutique',
    theme: 'rose_boutique',
    motion: 'tilt_3d',
    music: 'lofi',
    tone: 'warm',
    priceStyle: 'pill',
    badgeBn: 'LIMITED EDIT',
    badgeEn: 'LIMITED EDIT'
  },
  {
    id: 'tech',
    labelBn: 'টেক / গ্যাজেট',
    labelEn: 'Tech / Gadget',
    theme: 'royal_blue',
    motion: 'zoom_out',
    music: 'corporate',
    tone: 'luxury',
    priceStyle: 'split_tag',
    badgeBn: 'PRO TECH',
    badgeEn: 'PRO TECH'
  }
];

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
  {
    label: string;
    bg1: string;
    bg2: string;
    accent: string;
    accentText: string;
    badgeBg: string;
    text: string;
    muted: string;
    isLight?: boolean;
  }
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
    muted: '#334155',
    isLight: true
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
  },
  royal_blue: {
    label: 'Royal Sapphire',
    bg1: '#0b1938',
    bg2: '#172554',
    accent: '#60a5fa',
    accentText: '#0f172a',
    badgeBg: '#2563eb',
    text: '#f8fafc',
    muted: '#bfdbfe'
  },
  sunset_glow: {
    label: 'Sunset Coral',
    bg1: '#431407',
    bg2: '#7c2d12',
    accent: '#fb923c',
    accentText: '#1c1917',
    badgeBg: '#ea580c',
    text: '#fff7ed',
    muted: '#fed7aa'
  },
  minimal_white: {
    label: 'Minimal Pure',
    bg1: '#ffffff',
    bg2: '#f1f5f9',
    accent: '#111827',
    accentText: '#ffffff',
    badgeBg: '#1f2937',
    text: '#0f172a',
    muted: '#475569',
    isLight: true
  },
  cyber_purple: {
    label: 'Cyber Violet',
    bg1: '#1e1033',
    bg2: '#09090b',
    accent: '#c084fc',
    accentText: '#1e1033',
    badgeBg: '#9333ea',
    text: '#faf5ff',
    muted: '#e9d5ff'
  },
  islamic_emerald: {
    label: 'Islamic Gold',
    bg1: '#062c21',
    bg2: '#0a3d2e',
    accent: '#eab308',
    accentText: '#052e16',
    badgeBg: '#ca8a04',
    text: '#fefce8',
    muted: '#bbf7d0'
  },
  rose_boutique: {
    label: 'Rose Boutique',
    bg1: '#4a0d24',
    bg2: '#1f1022',
    accent: '#f472b6',
    accentText: '#1f1022',
    badgeBg: '#db2777',
    text: '#fdf2f8',
    muted: '#fbcfe8'
  },
  bangla_gold: {
    label: 'Festive Crimson',
    bg1: '#4c0519',
    bg2: '#3f1d0b',
    accent: '#fbbf24',
    accentText: '#450a0a',
    badgeBg: '#be123c',
    text: '#fffbeb',
    muted: '#fde68a'
  }
};

const MOTION_OPTIONS: Array<{ id: MotionId; label: string }> = [
  { id: 'zoom', label: 'Smooth Zoom-In' },
  { id: 'zoom_out', label: 'Cinematic Zoom-Out' },
  { id: 'ken_burns', label: 'Ken Burns Drift' },
  { id: 'pan', label: 'Cinema Pan' },
  { id: 'pulse', label: 'Dynamic Pulse' },
  { id: 'slide', label: 'Slide Reveal' },
  { id: 'orbit', label: 'Orbit Drift' },
  { id: 'tilt_3d', label: '3D Gentle Sway' },
  { id: 'bounce_in', label: 'Energetic Bounce' },
  { id: 'float', label: 'Smooth Float' },
  { id: 'shake_sale', label: 'Flash Sale Impact' },
  { id: 'wipe_reveal', label: 'Clean Wipe Reveal' }
];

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
  { id: 'corporate', label: 'Corporate Modern' },
  { id: 'islamic', label: 'Serene Calm (Books)' },
  { id: 'festive', label: 'Festive Eid Chime' },
  { id: 'lofi', label: 'Chill Lo-Fi Chord' },
  { id: 'cinematic', label: 'Cinematic Swell' },
  { id: 'minimal', label: 'Minimal Studio Air' },
  { id: 'none', label: 'No Music' }
];

const PRICE_STYLE_OPTIONS: Array<{ id: PriceStyleId; label: string }> = [
  { id: 'pill', label: 'Classic Pill' },
  { id: 'split_tag', label: 'Split Tag + %' },
  { id: 'starburst', label: 'Flash Sticker' },
  { id: 'ribbon', label: 'Banner Ribbon' },
  { id: 'glass', label: 'Frosted Glass' },
  { id: 'neon_outline', label: 'Neon Outline' },
  { id: 'minimal', label: 'Clean Minimal' }
];

function getContrastTextColor(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#111827';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? '#0f172a' : '#ffffff';
}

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

function formatSrtTime(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(Math.min(999, ms), 3)}`;
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  const [customAccentColor, setCustomAccentColor] = useState<string>('');
  const [motionId, setMotionId] = useState<MotionId>('zoom');
  const [transitionId, setTransitionId] = useState<TransitionId>('crossfade');
  const [motionSpeed, setMotionSpeed] = useState<MotionSpeedId>('normal');
  const [bgMusic, setBgMusic] = useState<MusicId>('upbeat');
  const [voiceVolume, setVoiceVolume] = useState<number>(1.2);
  const [musicVolume, setMusicVolume] = useState<number>(0.14);
  const [imageFit, setImageFit] = useState<ImageFitMode>('contain');
  const [cornerStyle, setCornerStyle] = useState<CornerStyleId>('soft');
  const [showFrameGlow, setShowFrameGlow] = useState<boolean>(true);
  const [textScale, setTextScale] = useState<TextScaleId>('md');
  const [badgePos, setBadgePos] = useState<BadgePosId>('right');
  const [watermarkText, setWatermarkText] = useState<string>('m.buyonebd.com');

  // Price Style Editor State
  const [showPriceBadge, setShowPriceBadge] = useState<boolean>(true);
  const [priceStyle, setPriceStyle] = useState<PriceStyleId>('split_tag');
  const [pricePosition, setPricePosition] = useState<PricePositionId>('bottom');
  const [priceSize, setPriceSize] = useState<PriceSizeId>('m');
  const [priceCurrency, setPriceCurrency] = useState<string>('৳');
  const [pricePrefix, setPricePrefix] = useState<string>('মাত্র');
  const [priceColorOverride, setPriceColorOverride] = useState<string>('');
  const [priceOverride, setPriceOverride] = useState<string>('');
  const [oldPriceOverride, setOldPriceOverride] = useState<string>('');
  const [showOldPrice, setShowOldPrice] = useState<boolean>(true);
  const [priceBadgeMode, setPriceBadgeMode] = useState<PriceBadgeMode>('pct');

  const [showSubtitles, setShowSubtitles] = useState<boolean>(true);
  const [showDomainFooter, setShowDomainFooter] = useState<boolean>(true);
  const [showHotlineBadge, setShowHotlineBadge] = useState<boolean>(true);
  const [isMusicPreviewing, setIsMusicPreviewing] = useState<boolean>(false);
  const musicAudioCtxRef = useRef<AudioContext | null>(null);

  // Script & Scenes
  const [hookLine, setHookLine] = useState<string>('');
  const [badgeText, setBadgeText] = useState<string>('HOT DEAL');
  const [ctaText, setCtaText] = useState<string>('এখনই অর্ডার করুন');
  const [voiceoverScript, setVoiceoverScript] = useState<string>('');
  const [socialCaption, setSocialCaption] = useState<string>('');
  const [scenes, setScenes] = useState<SceneDraft[]>([]);
  const [isGeneratingScript, setIsGeneratingScript] = useState(false);
  const [isAutoMaking, setIsAutoMaking] = useState(false);
  const [scriptNotice, setScriptNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Voiceover
  const [voiceName, setVoiceName] = useState<string>('Kore');
  const [voiceModelPref, setVoiceModelPref] = useState<VoiceModelPref>('auto');
  const [voiceoverUrl, setVoiceoverUrl] = useState<string>('');
  const [voiceoverFilename, setVoiceoverFilename] = useState<string>('');
  const [voiceoverDurationSec, setVoiceoverDurationSec] = useState<number>(0);
  const [voiceoverSource, setVoiceoverSource] = useState<'ai' | 'mic' | 'upload' | ''>('');
  const [isGeneratingVoice, setIsGeneratingVoice] = useState(false);
  const [isUploadingVoice, setIsUploadingVoice] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState<{
    type: 'ok' | 'warn' | 'err';
    text: string;
    timedOut?: boolean;
  } | null>(null);
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [micSeconds, setMicSeconds] = useState(0);
  const micRecorderRef = useRef<MediaRecorder | null>(null);
  const micChunksRef = useRef<Blob[]>([]);
  const micTimerRef = useRef<number | null>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);

  // Canvas Preview & Render (direct DOM refs eliminate 60fps React re-render lag)
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const timeLabelRef = useRef<HTMLSpanElement | null>(null);
  const loadedImagesRef = useRef<Array<HTMLImageElement | null>>([]);
  const [isPlayingPreview, setIsPlayingPreview] = useState(true);
  const previewStartRef = useRef<number>(performance.now());
  const previewElapsedRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);

  const [isRendering, setIsRendering] = useState(false);
  const [isExportingWebm, setIsExportingWebm] = useState(false);
  const [renderStage, setRenderStage] = useState<string>('');
  const [renderError, setRenderError] = useState<string>('');
  const [latestVideo, setLatestVideo] = useState<AiVideoEntry | null>(null);
  const [directWebmUrl, setDirectWebmUrl] = useState<string>('');

  // Library
  const [library, setLibrary] = useState<AiVideoEntry[]>([]);
  const [libraryUnavailable, setLibraryUnavailable] = useState(false);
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

  // Load saved default studio style from localStorage on mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STUDIO_PRESET_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p.themeId && p.themeId in THEME_CONFIG) setThemeId(p.themeId);
      if (typeof p.customAccentColor === 'string') setCustomAccentColor(p.customAccentColor);
      if (p.motionId) setMotionId(p.motionId);
      if (p.transitionId) setTransitionId(p.transitionId);
      if (p.motionSpeed) setMotionSpeed(p.motionSpeed);
      if (p.bgMusic) setBgMusic(p.bgMusic);
      if (p.priceStyle) setPriceStyle(p.priceStyle);
      if (p.pricePosition) setPricePosition(p.pricePosition);
      if (p.priceSize) setPriceSize(p.priceSize);
      if (typeof p.priceCurrency === 'string') setPriceCurrency(p.priceCurrency);
      if (typeof p.pricePrefix === 'string') setPricePrefix(p.pricePrefix);
      if (typeof p.priceColorOverride === 'string') setPriceColorOverride(p.priceColorOverride);
      if (typeof p.showOldPrice === 'boolean') setShowOldPrice(p.showOldPrice);
      if (p.priceBadgeMode) setPriceBadgeMode(p.priceBadgeMode);
      if (p.cornerStyle) setCornerStyle(p.cornerStyle);
      if (typeof p.showFrameGlow === 'boolean') setShowFrameGlow(p.showFrameGlow);
      if (p.textScale) setTextScale(p.textScale);
      if (p.badgePos) setBadgePos(p.badgePos);
      if (typeof p.watermarkText === 'string') setWatermarkText(p.watermarkText);
      if (p.voiceModelPref) setVoiceModelPref(p.voiceModelPref);
    } catch {
      // ignore corrupted preset
    }
  }, []);

  // Select first product automatically on mount
  useEffect(() => {
    if (!selectedProductId && products.length > 0) {
      setSelectedProductId(products[0].id);
    }
  }, [products, selectedProductId]);

  const applyDefaultsForProduct = useCallback(
    (prod: NonNullable<typeof activeProduct>, targetLang: ScriptLang, customBadge?: string) => {
      const displayName = (targetLang === 'en' ? prod.title : prod.titleBn || prod.title) || '';
      const price = Number(prod.price || 0);
      const regular = Number(prod.originalPrice || prod.price || 0);
      const discountPct =
        regular > 0 && price > 0 && price < regular
          ? Math.round(((regular - price) / regular) * 100)
          : 0;
      const imgs = (prod.images || []).filter(isSafeMediaUrl).slice(0, 6);
      setCustomTitle(displayName);
      setBadgeText(customBadge || (discountPct > 0 ? `${discountPct}% OFF` : 'HOT DEAL'));
      if (targetLang === 'en') {
        setHookLine(discountPct > 0 ? `Save ${discountPct}% today on ${displayName.slice(0, 28)}!` : `Upgrade your day with ${displayName.slice(0, 34)}!`);
        setCtaText('Order Now — Cash on Delivery');
        setVoiceoverScript(`Meet ${displayName} from BuyOne BD. Now only ${price} Taka with fast delivery all over Bangladesh and Cash on Delivery. Order today before stock runs out!`);
      } else if (targetLang === 'mix') {
        setHookLine(discountPct > 0 ? `Best Deal! আজকে ${discountPct}% OFF!` : `${displayName.slice(0, 36)} — Best Deal!`);
        setCtaText('Order Now — ক্যাশ অন ডেলিভারি');
        setVoiceoverScript(`BuyOne BD-তে চলে এলো ${displayName}! অরিজিনাল কোয়ালিটি এখন মাত্র ${price} টাকায়। সারাদেশে fast Cash on Delivery সুবিধা। স্টক শেষ হওয়ার আগেই Order Now করুন!`);
      } else {
        setHookLine(discountPct > 0 ? `দারুণ অফার! আজকে ${discountPct}% ছাড়!` : `${displayName.slice(0, 42)} — সেরা অফার!`);
        setCtaText('এখনই অর্ডার করুন — ক্যাশ অন ডেলিভারি');
        setVoiceoverScript(`বাইওয়ান বিডি থেকে নিয়ে এলাম ${displayName}। এখন পাচ্ছেন মাত্র ${price} টাকায়! সারাদেশে দ্রুত ডেলিভারি এবং ক্যাশ অন ডেলিভারি সুবিধা। স্টক শেষ হওয়ার আগেই এখনই অর্ডার করুন!`);
      }
      setScenes(
        (imgs.length ? imgs : ['']).slice(0, 4).map((_, idx) => ({
          headline:
            idx === 0
              ? displayName.slice(0, 44)
              : idx === 1
              ? targetLang === 'en'
                ? 'Top Quality Finish'
                : 'প্রিমিয়াম কোয়ালিটি'
              : targetLang === 'en'
              ? 'Fast 64-District Delivery'
              : 'সারাদেশে দ্রুত ডেলিভারি',
          subline:
            idx === 0 && price > 0
              ? `৳${price.toLocaleString()}`
              : targetLang === 'en'
              ? '100% Authentic Guaranteed'
              : '১০০% অরিজিনাল গ্যারান্টি',
          caption:
            idx === 0
              ? displayName
              : targetLang === 'en'
              ? 'Cash on Delivery across Bangladesh'
              : 'হাতে পেয়ে টাকা পরিশোধ করুন'
        }))
      );
      previewStartRef.current = performance.now();
      previewElapsedRef.current = 0;
    },
    []
  );

  // Populate fields when switching product
  useEffect(() => {
    if (!activeProduct) return;
    const imgs = (activeProduct.images || []).filter(isSafeMediaUrl).slice(0, 6);
    setSelectedPhotos(imgs);
    setPriceOverride('');
    setOldPriceOverride('');
    applyDefaultsForProduct(activeProduct, lang);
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

  // Load saved AI video library (gracefully handles Vercel serverless where MP4 disk library isn't mounted)
  const fetchLibrary = useCallback(async () => {
    setIsLoadingLibrary(true);
    try {
      const resp = await fetch('/api/admin/ai-video/library', {
        headers: getAdminAuthHeaders()
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        if (data?.serverlessMode) {
          setLibraryUnavailable(true);
          setLibrary([]);
        } else {
          setLibraryUnavailable(false);
          setLibrary(Array.isArray(data?.videos) ? data.videos : []);
        }
      } else if (resp.status === 404 || resp.status === 503) {
        setLibraryUnavailable(true);
      }
    } catch {
      setLibraryUnavailable(true);
    } finally {
      setIsLoadingLibrary(false);
    }
  }, []);

  useEffect(() => {
    void fetchLibrary();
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

  // Step 1: Generate AI Video Script (returns script text if successful for 1-click Auto-Make)
  const handleGenerateScript = async (overrideLang?: ScriptLang, overrideTone?: VoiceTone): Promise<string | null> => {
    const pName = (customTitle || activeProduct?.title || activeProduct?.titleBn || '').trim();
    if (!pName) {
      setScriptNotice({ type: 'err', text: ta('প্রথমে একটি প্রোডাক্ট সিলেক্ট করুন।', 'Select or enter a product first.') });
      return null;
    }
    const useLang = overrideLang || lang;
    const useTone = overrideTone || tone;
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
          description: (useLang === 'en' ? activeProduct?.description : activeProduct?.descriptionBn || activeProduct?.description) || '',
          lang: useLang,
          durationSec,
          tone: useTone,
          aspectRatio,
          sceneCount: Math.max(2, Math.min(6, selectedPhotos.length || 3))
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.script) {
        if (activeProduct) {
          applyDefaultsForProduct(activeProduct, useLang);
          setScriptNotice({
            type: 'ok',
            text: ta('স্মার্ট লোকাল স্ক্রিপ্ট তৈরি হয়েছে!', 'Smart template script applied!')
          });
          return voiceoverScript;
        }
        setScriptNotice({
          type: 'err',
          text: data?.error || ta('স্ক্রিপ্ট তৈরি করা যায়নি। নিচে নিজে লিখুন।', 'Script generation failed. You can edit manually below.')
        });
        return null;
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
        text: ta(
          data.fallback ? 'স্মার্ট কমার্শিয়াল স্ক্রিপ্ট তৈরি হয়েছে!' : `AI স্ক্রিপ্ট তৈরি হয়েছে (${data.model || 'Gemini'})!`,
          data.fallback ? 'Smart commercial script ready!' : `AI script ready (${data.model || 'Gemini'})!`
        )
      });
      return String(data.script.voiceoverScript || '');
    } catch {
      if (activeProduct) {
        applyDefaultsForProduct(activeProduct, useLang);
        setScriptNotice({
          type: 'ok',
          text: ta('স্মার্ট অফলাইন স্ক্রিপ্ট তৈরি হয়েছে!', 'Smart template script ready!')
        });
        return null;
      }
      setScriptNotice({ type: 'err', text: ta('নেটওয়ার্ক ত্রুটি। আবার চেষ্টা করুন।', 'Network error generating script.') });
      return null;
    } finally {
      setIsGeneratingScript(false);
    }
  };

  // 1-Click Auto-Create Video Wizard (Script -> AI Voice -> Ready to Preview & Download)
  const handleAutoMakeVideo = async () => {
    if (isAutoMaking || isRendering) return;
    setIsAutoMaking(true);
    try {
      const nextScript = await handleGenerateScript();
      const scriptToSpeak = (nextScript || voiceoverScript).trim();
      if (scriptToSpeak) {
        await handleGenerateVoiceover(scriptToSpeak);
      }
      previewElapsedRef.current = 0;
      previewStartRef.current = performance.now();
      setIsPlayingPreview(true);
      showToast(
        ta(
          'অটো ভিডিও প্রস্তুত! প্রিভিউ দেখে নিচে MP4/WebM ডাউনলোড করুন।',
          'Auto video ready! Preview it and click Render MP4 or Download WebM.'
        )
      );
    } finally {
      setIsAutoMaking(false);
    }
  };

  // Apply Quick Ad Template preset
  const handleApplyTemplate = (tplId: AdTemplateId) => {
    const tpl = AD_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setThemeId(tpl.theme);
    setCustomAccentColor('');
    setMotionId(tpl.motion);
    setBgMusic(tpl.music);
    setTone(tpl.tone);
    setPriceStyle(tpl.priceStyle);
    const nextBadge = lang === 'en' ? tpl.badgeEn : tpl.badgeBn;
    setBadgeText(nextBadge);
    if (activeProduct) applyDefaultsForProduct(activeProduct, lang, nextBadge);
    showToast(ta(`"${tpl.labelBn}" টেমপ্লেট প্রয়োগ হয়েছে!`, `"${tpl.labelEn}" template applied!`));
  };

  const handleSaveDefaultPreset = () => {
    try {
      const payload = {
        themeId,
        customAccentColor,
        motionId,
        transitionId,
        motionSpeed,
        bgMusic,
        priceStyle,
        pricePosition,
        priceSize,
        priceCurrency,
        pricePrefix,
        priceColorOverride,
        showOldPrice,
        priceBadgeMode,
        cornerStyle,
        showFrameGlow,
        textScale,
        badgePos,
        watermarkText,
        voiceModelPref
      };
      window.localStorage.setItem(STUDIO_PRESET_KEY, JSON.stringify(payload));
      showToast(ta('আপনার ডিফল্ট স্টাইল সেভ হয়েছে!', 'Saved as your default studio style!'));
    } catch {
      showToast(ta('স্টাইল সেভ করা যায়নি।', 'Could not save style preset.'));
    }
  };

  const handleResetDefaultPreset = () => {
    try {
      window.localStorage.removeItem(STUDIO_PRESET_KEY);
    } catch {
      // ignore
    }
    setThemeId('luxury');
    setCustomAccentColor('');
    setMotionId('zoom');
    setTransitionId('crossfade');
    setMotionSpeed('normal');
    setBgMusic('upbeat');
    setPriceStyle('split_tag');
    setPricePosition('bottom');
    setPriceSize('m');
    setPriceCurrency('৳');
    setPricePrefix(lang === 'en' ? 'Only' : 'মাত্র');
    setPriceColorOverride('');
    setPriceOverride('');
    setOldPriceOverride('');
    setShowOldPrice(true);
    setPriceBadgeMode('pct');
    setCornerStyle('soft');
    setShowFrameGlow(true);
    setTextScale('md');
    setBadgePos('right');
    setWatermarkText('m.buyonebd.com');
    setVoiceModelPref('auto');
    showToast(ta('ডিফল্ট স্টাইল রিসেট হয়েছে।', 'Studio style reset to defaults.'));
  };

  // Reorder selected photos
  const movePhoto = (idx: number, dir: -1 | 1) => {
    setSelectedPhotos((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const stopMusicPreview = useCallback(() => {
    if (musicAudioCtxRef.current) {
      musicAudioCtxRef.current.close().catch(() => {});
      musicAudioCtxRef.current = null;
    }
    setIsMusicPreviewing(false);
  }, []);

  const toggleMusicPreview = () => {
    if (isMusicPreviewing || bgMusic === 'none') {
      stopMusicPreview();
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      musicAudioCtxRef.current = ctx;
      const freqMap: Record<Exclude<MusicId, 'none'>, number[]> = {
        upbeat: [261.63, 329.63, 392, 523.25],
        luxury: [110, 164.81, 220, 246.94],
        energetic: [146.83, 220, 293.66, 369.99],
        warm: [196, 246.94, 293.66, 392],
        corporate: [146.83, 220, 293.66, 369.99],
        islamic: [130.81, 196, 261.63],
        festive: [261.63, 329.63, 392, 440, 523.25],
        lofi: [174.61, 220, 261.63, 329.63],
        cinematic: [98, 146.83, 196, 233.08],
        minimal: [220, 329.63, 440]
      };
      const freqs = freqMap[bgMusic as Exclude<MusicId, 'none'>] || freqMap.upbeat;
      const master = ctx.createGain();
      master.gain.value = Math.min(0.18, musicVolume * 0.45);
      master.connect(ctx.destination);
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type =
          bgMusic === 'luxury' || bgMusic === 'islamic' || bgMusic === 'minimal' || bgMusic === 'cinematic'
            ? 'sine'
            : idx % 2 === 0
            ? 'triangle'
            : 'sine';
        osc.frequency.value = f;
        g.gain.value = idx === 0 ? 0.38 : 0.18;
        osc.connect(g);
        g.connect(master);
        osc.start();
      });
      setIsMusicPreviewing(true);
      window.setTimeout(() => {
        if (musicAudioCtxRef.current === ctx) stopMusicPreview();
      }, 6000);
    } catch {
      setIsMusicPreviewing(false);
    }
  };

  // Step 2A: Generate AI Neural Voiceover
  const handleGenerateVoiceover = async (overrideText?: string, overrideModel?: VoiceModelPref) => {
    const text = (overrideText ?? voiceoverScript).trim();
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
          modelPreference: overrideModel ?? voiceModelPref,
          forceRetry: true
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.audioUrl) {
        setVoiceNotice({
          type: data?.quotaExceeded || data?.timedOut ? 'warn' : 'err',
          timedOut: Boolean(data?.timedOut),
          text:
            data?.error ||
            ta(
              'AI ভয়েস লিমিট শেষ বা টাইমআউট হয়েছে। আবার চেষ্টা করুন অথবা মাইক/আপলোড ব্যবহার করুন।',
              'AI voice unavailable. Retry, switch to Lite (Fastest), record with your mic, or upload audio.'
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
          `AI ভয়েস তৈরি (${data.voice}, ${data.model || 'Gemini'}, ${Number(data.durationSec || 0).toFixed(1)}s)!`,
          `AI voiceover ready (${data.voice}, ${data.model || 'Gemini'}, ${Number(data.durationSec || 0).toFixed(1)}s)!`
        )
      });
    } catch (err: any) {
      setVoiceNotice({
        type: 'err',
        timedOut: true,
        text: err?.message || ta('নেটওয়ার্ক টাইমআউট হয়েছে। আবার চেষ্টা করুন।', 'Network timeout. Please retry.')
      });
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
      const data = await resp.json().catch(() => ({}));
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
      stopMusicPreview();
      window.speechSynthesis?.cancel();
    };
  }, [stopMusicPreview]);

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
      const baseTheme = THEME_CONFIG[themeId];
      const accentColor = customAccentColor || baseTheme.accent;
      const accentTextColor = customAccentColor ? getContrastTextColor(customAccentColor) : baseTheme.accentText;
      const theme = {
        ...baseTheme,
        accent: accentColor,
        accentText: accentTextColor
      };
      const radiusFactor = cornerStyle === 'sharp' ? 0.008 : cornerStyle === 'round' ? 0.075 : 0.04;
      const textScaleMult = textScale === 'sm' ? 0.88 : textScale === 'lg' ? 1.14 : 1;
      const speedMult = motionSpeed === 'slow' ? 0.65 : motionSpeed === 'dynamic' ? 1.4 : 1;
      const clampedT = Math.max(0, Math.min(totalSec, tSec));
      const progress = totalSec > 0 ? clampedT / totalSec : 0;

      // 1) Background gradient
      const bgGrad = ctx.createLinearGradient(0, 0, w, h);
      bgGrad.addColorStop(0, theme.bg1);
      bgGrad.addColorStop(1, theme.bg2);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Soft ambient glow orbs
      const glowX = w * (0.25 + 0.5 * Math.sin(progress * Math.PI * 2 * speedMult) * 0.4);
      const glowY = h * (0.22 + 0.08 * Math.cos(progress * Math.PI * 3 * speedMult));
      const orb = ctx.createRadialGradient(glowX, glowY, 10, glowX, glowY, Math.max(w, h) * 0.6);
      orb.addColorStop(0, `${theme.accent}38`);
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

      const pad = Math.min(w, h) * (aspectRatio === '9:16' ? 0.075 : 0.06);
      const topSpace = aspectRatio === '9:16' ? h * 0.14 : h * 0.14;
      const bottomSpace = aspectRatio === '9:16' ? h * 0.27 : h * 0.24;
      const frameX = aspectRatio === '16:9' ? w * 0.05 : pad;
      const frameY = aspectRatio === '16:9' ? h * 0.15 : topSpace;
      const frameW = aspectRatio === '16:9' ? w * 0.48 : w - pad * 2;
      const frameH = aspectRatio === '16:9' ? h * 0.7 : h - topSpace - bottomSpace;

      const drawProductImage = (
        img: HTMLImageElement | null,
        localT: number,
        alpha: number,
        slideIdx: number,
        offsetX = 0,
        zoomBoost = 1
      ) => {
        if (alpha <= 0.01) return;
        ctx.save();
        ctx.globalAlpha = alpha;

        const rVal = Math.min(w, h) * radiusFactor;
        const fx = frameX + offsetX;

        // Card shadow + optional accent glow
        ctx.shadowColor = showFrameGlow ? `${theme.accent}55` : 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = showFrameGlow ? 36 : 24;
        ctx.shadowOffsetY = 14;
        drawRoundedRect(ctx, fx, frameY, frameW, frameH, rVal);
        ctx.fillStyle = theme.isLight ? '#ffffff' : '#111827';
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.clip();

        if (img && img.naturalWidth > 0) {
          const p = Math.max(0, Math.min(1, localT));
          const pSpd = Math.min(1, p * speedMult);
          let scale = 1.04;
          let tx = 0;
          let ty = 0;
          let rot = 0;
          let wipePct = 1;

          if (motionId === 'zoom') {
            scale = 1.03 + p * 0.14 * speedMult;
          } else if (motionId === 'zoom_out') {
            scale = 1.2 - p * 0.14 * speedMult;
          } else if (motionId === 'ken_burns') {
            scale = 1.08 + p * 0.12 * speedMult;
            tx = (slideIdx % 2 === 0 ? -1 : 1) * (p - 0.5) * frameW * 0.07;
            ty = (p - 0.5) * frameH * 0.05;
          } else if (motionId === 'pan') {
            scale = 1.16;
            tx = (slideIdx % 2 === 0 ? -1 : 1) * (0.5 - pSpd) * frameW * 0.08;
          } else if (motionId === 'pulse') {
            scale = 1.06 + Math.sin(p * Math.PI * 2 * speedMult) * 0.045;
          } else if (motionId === 'slide') {
            scale = 1.08;
            tx = (1 - Math.min(1, p * 4 * speedMult)) * (slideIdx % 2 === 0 ? 52 : -52);
          } else if (motionId === 'orbit') {
            scale = 1.15;
            tx = Math.sin(p * Math.PI * 2 * speedMult) * frameW * 0.03;
            ty = Math.cos(p * Math.PI * 2 * speedMult) * frameH * 0.022;
          } else if (motionId === 'tilt_3d') {
            scale = 1.1;
            rot = Math.sin(p * Math.PI * 2 * speedMult) * 0.028;
          } else if (motionId === 'bounce_in') {
            const b = Math.min(1, p * 3.5 * speedMult);
            const overshoot = 1 - Math.pow(1 - b, 3) + Math.sin(b * Math.PI) * 0.06;
            scale = 0.94 + overshoot * 0.12;
          } else if (motionId === 'float') {
            scale = 1.05;
            ty = Math.sin(p * Math.PI * 2 * speedMult) * frameH * 0.018;
          } else if (motionId === 'shake_sale') {
            const burst = p < 0.28 ? Math.sin(p * 42 * speedMult) * (1 - p / 0.28) : 0;
            scale = 1.07 + Math.abs(burst) * 0.05;
            tx = burst * 10;
            rot = burst * 0.016;
          } else if (motionId === 'wipe_reveal') {
            wipePct = Math.min(1, p * 3.2 * speedMult);
            scale = 1.05 + p * 0.05;
          }

          scale *= zoomBoost;

          if (wipePct < 0.999) {
            ctx.beginPath();
            ctx.rect(fx, frameY, frameW * wipePct, frameH);
            ctx.clip();
          }

          const imgRatio = img.naturalWidth / img.naturalHeight;
          const frameRatio = frameW / frameH;

          ctx.save();
          ctx.translate(fx + frameW / 2 + tx, frameY + frameH / 2 + ty);
          if (rot !== 0) ctx.rotate(rot);

          if (imageFit === 'contain') {
            ctx.save();
            ctx.globalAlpha = alpha * 0.22;
            let bgW = frameW;
            let bgH = frameH;
            if (imgRatio > frameRatio) { bgH = frameH; bgW = frameH * imgRatio; }
            else { bgW = frameW; bgH = frameW / imgRatio; }
            ctx.drawImage(img, -bgW / 2, -bgH / 2, bgW, bgH);
            ctx.restore();

            let fitW = frameW * 0.92;
            let fitH = fitW / imgRatio;
            if (fitH > frameH * 0.92) {
              fitH = frameH * 0.92;
              fitW = fitH * imgRatio;
            }
            const gentle = Math.max(0.95, Math.min(1.18, scale * 0.94));
            const finalW = fitW * gentle;
            const finalH = fitH * gentle;
            ctx.drawImage(img, -finalW / 2, -finalH / 2, finalW, finalH);
          } else {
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
            ctx.drawImage(img, -finalW / 2, -finalH / 2, finalW, finalH);
          }
          ctx.restore();
        } else {
          const fGrad = ctx.createLinearGradient(fx, frameY, fx + frameW, frameY + frameH);
          fGrad.addColorStop(0, `${theme.accent}44`);
          fGrad.addColorStop(1, theme.bg2);
          ctx.fillStyle = fGrad;
          ctx.fillRect(fx, frameY, frameW, frameH);
          ctx.fillStyle = theme.text;
          ctx.font = `700 ${Math.round(Math.min(w, h) * 0.05)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(settings.storeName || 'BuyOne BD', fx + frameW / 2, frameY + frameH / 2);
        }

        // Subtle inner rim highlight
        if (showFrameGlow) {
          ctx.strokeStyle = `${theme.accent}70`;
          ctx.lineWidth = 3.5;
          drawRoundedRect(ctx, fx + 1.5, frameY + 1.5, frameW - 3, frameH - 3, rVal);
          ctx.stroke();
        }
        ctx.restore();
      };

      const rawIdx = Math.min(numSlides - 1, Math.floor(Math.min(clampedT, mainDur - 0.01) / slideDur));
      const slideLocalSec = clampedT - rawIdx * slideDur;
      const slideLocalNorm = Math.max(0, Math.min(1, slideLocalSec / slideDur));
      const transDur = 0.45;

      if (rawIdx > 0 && slideLocalSec < transDur && transitionId !== 'cut') {
        const cf = slideLocalSec / transDur;
        const eased = 1 - Math.pow(1 - cf, 3);
        if (transitionId === 'slide') {
          drawProductImage(imgs[rawIdx - 1] || null, 1, 1 - eased * 0.6, rawIdx - 1, -eased * w * 0.65);
          drawProductImage(imgs[rawIdx] || null, slideLocalNorm, 1, rawIdx, (1 - eased) * w * 0.65);
        } else if (transitionId === 'zoom_flash') {
          drawProductImage(imgs[rawIdx - 1] || null, 1, 1 - eased, rawIdx - 1, 0, 1 + eased * 0.14);
          drawProductImage(imgs[rawIdx] || null, slideLocalNorm, eased, rawIdx, 0, 1.15 - eased * 0.15);
          ctx.fillStyle = `rgba(255,255,255,${Math.sin(cf * Math.PI) * 0.28})`;
          ctx.fillRect(0, 0, w, h);
        } else {
          drawProductImage(imgs[rawIdx - 1] || null, 1, 1 - cf, rawIdx - 1);
          drawProductImage(imgs[rawIdx] || null, slideLocalNorm, cf, rawIdx);
        }
      } else {
        drawProductImage(imgs[rawIdx] || null, slideLocalNorm, 1, rawIdx);
      }

      // Compute price numbers (supports manual studio override without mutating store DB)
      const parsedOverride = Number(priceOverride.replace(/[^\d.]/g, ''));
      const parsedOldOverride = Number(oldPriceOverride.replace(/[^\d.]/g, ''));
      const effectivePrice =
        priceOverride.trim() && Number.isFinite(parsedOverride) && parsedOverride > 0
          ? parsedOverride
          : Number(activeProduct?.price || 0);
      const regularPrice =
        oldPriceOverride.trim() && Number.isFinite(parsedOldOverride) && parsedOldOverride > 0
          ? parsedOldOverride
          : Number(activeProduct?.originalPrice || activeProduct?.price || 0);
      const hasDiscount = regularPrice > 0 && effectivePrice > 0 && effectivePrice < regularPrice;
      const discountPct = hasDiscount ? Math.round(((regularPrice - effectivePrice) / regularPrice) * 100) : 0;
      const savingsAmt = hasDiscount ? Math.round(regularPrice - effectivePrice) : 0;

      const pColor = priceColorOverride || theme.accent;
      const pTextCol = priceColorOverride ? getContrastTextColor(priceColorOverride) : theme.accentText;
      const curr = priceCurrency.trim() || '৳';
      const prefixClean = pricePrefix.trim();
      const priceMainStr = `${prefixClean ? `${prefixClean} ` : ''}${curr}${effectivePrice.toLocaleString()}`;
      const oldStr = showOldPrice && hasDiscount ? `${curr}${regularPrice.toLocaleString()}` : '';
      const discChip =
        hasDiscount && priceBadgeMode !== 'none'
          ? priceBadgeMode === 'pct'
            ? `-${discountPct}%`
            : `${lang === 'en' ? 'SAVE' : 'ছাড়'} ${curr}${savingsAmt.toLocaleString()}`
          : '';

      const pSizeScale = priceSize === 's' ? 0.8 : priceSize === 'l' ? 1.2 : priceSize === 'xl' ? 1.38 : 1;

      const drawPriceWidget = (baseX: number, baseY: number, align: 'left' | 'center' | 'right') => {
        if (!showPriceBadge || effectivePrice <= 0) return;
        const pSize = Math.round(Math.min(w, h) * 0.048 * pSizeScale);
        ctx.save();
        ctx.font = `900 ${pSize}px system-ui, "Noto Sans Bengali", sans-serif`;
        const mainW = ctx.measureText(priceMainStr).width;
        ctx.font = `600 ${Math.round(pSize * 0.52)}px system-ui, sans-serif`;
        const oldW = oldStr ? ctx.measureText(oldStr).width : 0;
        ctx.font = `800 ${Math.round(pSize * 0.44)}px system-ui, "Noto Sans Bengali", sans-serif`;
        const chipW = discChip ? ctx.measureText(discChip).width + 20 : 0;

        const padXInner = 24;
        const totalW = mainW + (oldW ? oldW + 14 : 0) + (chipW ? chipW + 12 : 0) + padXInner * 2;
        const pHeight = pSize * 1.5;
        const drawX =
          align === 'center' ? baseX - totalW / 2 : align === 'right' ? baseX - totalW : baseX;
        const drawY = baseY;

        if (priceStyle === 'starburst') {
          const cx = align === 'center' ? baseX : align === 'right' ? baseX - totalW / 2 : drawX + totalW / 2;
          const cy = drawY + pHeight / 2;
          const rx = Math.max(totalW * 0.56, pSize * 2.2);
          const ry = pHeight * 0.78;
          ctx.beginPath();
          const spikes = 16;
          for (let i = 0; i < spikes * 2; i++) {
            const rad = i % 2 === 0 ? 1.08 : 0.88;
            const ang = (i * Math.PI) / spikes;
            const sx = cx + Math.cos(ang) * rx * rad;
            const sy = cy + Math.sin(ang) * ry * rad;
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }
          ctx.closePath();
          ctx.fillStyle = pColor;
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.fillStyle = pTextCol;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `900 ${Math.round(pSize * 0.92)}px system-ui, "Noto Sans Bengali", sans-serif`;
          ctx.fillText(priceMainStr, cx, cy - (oldStr ? pSize * 0.14 : 0));
          if (oldStr) {
            ctx.font = `700 ${Math.round(pSize * 0.45)}px system-ui, sans-serif`;
            ctx.globalAlpha *= 0.85;
            ctx.fillText(discChip ? `${oldStr} · ${discChip}` : oldStr, cx, cy + pSize * 0.36);
          }
        } else if (priceStyle === 'ribbon') {
          const notch = 16;
          ctx.beginPath();
          ctx.moveTo(drawX, drawY);
          ctx.lineTo(drawX + totalW, drawY);
          ctx.lineTo(drawX + totalW - notch, drawY + pHeight / 2);
          ctx.lineTo(drawX + totalW, drawY + pHeight);
          ctx.lineTo(drawX, drawY + pHeight);
          ctx.lineTo(drawX + notch, drawY + pHeight / 2);
          ctx.closePath();
          ctx.fillStyle = pColor;
          ctx.fill();
          ctx.strokeStyle = `${pTextCol}55`;
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          let curX = drawX + padXInner + 4;
          ctx.font = `900 ${pSize}px system-ui, "Noto Sans Bengali", sans-serif`;
          ctx.fillStyle = pTextCol;
          ctx.fillText(priceMainStr, curX, drawY + pHeight / 2 + 1);
          curX += mainW + 12;
          if (oldStr) {
            ctx.font = `600 ${Math.round(pSize * 0.52)}px system-ui, sans-serif`;
            ctx.globalAlpha *= 0.72;
            ctx.fillText(oldStr, curX, drawY + pHeight / 2 + 1);
            ctx.beginPath();
            ctx.moveTo(curX, drawY + pHeight / 2 + 1);
            ctx.lineTo(curX + oldW, drawY + pHeight / 2 + 1);
            ctx.strokeStyle = pTextCol;
            ctx.lineWidth = 2;
            ctx.stroke();
            curX += oldW + 10;
            ctx.globalAlpha /= 0.72;
          }
          if (discChip) {
            ctx.fillStyle = '#ffffff';
            drawRoundedRect(ctx, curX, drawY + pHeight * 0.22, chipW, pHeight * 0.56, 8);
            ctx.fill();
            ctx.fillStyle = '#dc2626';
            ctx.font = `900 ${Math.round(pSize * 0.42)}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(discChip, curX + chipW / 2, drawY + pHeight / 2 + 1);
          }
        } else if (priceStyle === 'glass') {
          drawRoundedRect(ctx, drawX, drawY, totalW, pHeight, 20);
          ctx.fillStyle = theme.isLight ? 'rgba(15,23,42,0.82)' : 'rgba(255,255,255,0.14)';
          ctx.fill();
          ctx.strokeStyle = `${pColor}cc`;
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          let curX = drawX + padXInner;
          ctx.font = `900 ${pSize}px system-ui, "Noto Sans Bengali", sans-serif`;
          ctx.fillStyle = '#ffffff';
          ctx.fillText(priceMainStr, curX, drawY + pHeight / 2 + 1);
          curX += mainW + 12;
          if (oldStr) {
            ctx.font = `600 ${Math.round(pSize * 0.52)}px system-ui, sans-serif`;
            ctx.fillStyle = '#cbd5e1';
            ctx.fillText(oldStr, curX, drawY + pHeight / 2 + 1);
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(curX, drawY + pHeight / 2 + 1);
            ctx.lineTo(curX + oldW, drawY + pHeight / 2 + 1);
            ctx.stroke();
            curX += oldW + 12;
          }
          if (discChip) {
            ctx.fillStyle = pColor;
            drawRoundedRect(ctx, curX, drawY + pHeight * 0.22, chipW, pHeight * 0.56, 99);
            ctx.fill();
            ctx.fillStyle = pTextCol;
            ctx.font = `900 ${Math.round(pSize * 0.42)}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(discChip, curX + chipW / 2, drawY + pHeight / 2 + 1);
          }
        } else if (priceStyle === 'neon_outline') {
          ctx.shadowColor = pColor;
          ctx.shadowBlur = 22;
          drawRoundedRect(ctx, drawX, drawY, totalW, pHeight, 18);
          ctx.fillStyle = 'rgba(9,9,11,0.88)';
          ctx.fill();
          ctx.strokeStyle = pColor;
          ctx.lineWidth = 3.5;
          ctx.stroke();
          ctx.shadowBlur = 0;

          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          let curX = drawX + padXInner;
          ctx.font = `900 ${pSize}px system-ui, "Noto Sans Bengali", sans-serif`;
          ctx.fillStyle = pColor;
          ctx.fillText(priceMainStr, curX, drawY + pHeight / 2 + 1);
          curX += mainW + 12;
          if (oldStr) {
            ctx.font = `600 ${Math.round(pSize * 0.52)}px system-ui, sans-serif`;
            ctx.fillStyle = '#94a3b8';
            ctx.fillText(oldStr, curX, drawY + pHeight / 2 + 1);
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(curX, drawY + pHeight / 2 + 1);
            ctx.lineTo(curX + oldW, drawY + pHeight / 2 + 1);
            ctx.stroke();
            curX += oldW + 12;
          }
          if (discChip) {
            ctx.fillStyle = pColor;
            drawRoundedRect(ctx, curX, drawY + pHeight * 0.22, chipW, pHeight * 0.56, 8);
            ctx.fill();
            ctx.fillStyle = pTextCol;
            ctx.font = `900 ${Math.round(pSize * 0.42)}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(discChip, curX + chipW / 2, drawY + pHeight / 2 + 1);
          }
        } else if (priceStyle === 'minimal') {
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          let curX = drawX + padXInner;
          ctx.font = `900 ${Math.round(pSize * 1.15)}px system-ui, "Noto Sans Bengali", sans-serif`;
          ctx.fillStyle = pColor;
          ctx.fillText(priceMainStr, curX, drawY + pHeight / 2);
          curX += mainW * 1.12 + 14;
          if (oldStr) {
            ctx.font = `600 ${Math.round(pSize * 0.56)}px system-ui, sans-serif`;
            ctx.fillStyle = theme.muted;
            ctx.fillText(oldStr, curX, drawY + pHeight / 2 + 2);
            ctx.strokeStyle = theme.muted;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(curX, drawY + pHeight / 2 + 2);
            ctx.lineTo(curX + oldW * 1.05, drawY + pHeight / 2 + 2);
            ctx.stroke();
            curX += oldW * 1.08 + 12;
          }
          if (discChip) {
            ctx.fillStyle = '#dc2626';
            drawRoundedRect(ctx, curX, drawY + pHeight * 0.24, chipW, pHeight * 0.52, 8);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.font = `900 ${Math.round(pSize * 0.42)}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(discChip, curX + chipW / 2, drawY + pHeight / 2 + 1);
          }
        } else if (priceStyle === 'split_tag') {
          drawRoundedRect(ctx, drawX, drawY, totalW, pHeight, 16);
          ctx.fillStyle = theme.isLight ? '#0f172a' : '#ffffff';
          ctx.fill();
          const leftW = mainW + padXInner * 1.5;
          drawRoundedRect(ctx, drawX, drawY, leftW, pHeight, 16);
          ctx.fillStyle = pColor;
          ctx.fill();

          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.font = `900 ${pSize}px system-ui, "Noto Sans Bengali", sans-serif`;
          ctx.fillStyle = pTextCol;
          ctx.fillText(priceMainStr, drawX + padXInner * 0.75, drawY + pHeight / 2 + 1);

          let rightX = drawX + leftW + 12;
          if (oldStr) {
            ctx.font = `700 ${Math.round(pSize * 0.5)}px system-ui, sans-serif`;
            ctx.fillStyle = theme.isLight ? '#cbd5e1' : '#64748b';
            ctx.fillText(oldStr, rightX, drawY + pHeight / 2 + 1);
            ctx.strokeStyle = theme.isLight ? '#cbd5e1' : '#64748b';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(rightX, drawY + pHeight / 2 + 1);
            ctx.lineTo(rightX + oldW, drawY + pHeight / 2 + 1);
            ctx.stroke();
            rightX += oldW + 10;
          }
          if (discChip) {
            ctx.fillStyle = '#e11d48';
            drawRoundedRect(ctx, rightX, drawY + pHeight * 0.22, chipW, pHeight * 0.56, 8);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.font = `900 ${Math.round(pSize * 0.42)}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(discChip, rightX + chipW / 2, drawY + pHeight / 2 + 1);
          }
        } else {
          // Classic Pill
          ctx.fillStyle = pColor;
          drawRoundedRect(ctx, drawX, drawY, totalW, pHeight, pHeight / 2);
          ctx.fill();
          ctx.fillStyle = pTextCol;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          let curX = drawX + padXInner;
          ctx.font = `900 ${pSize}px system-ui, "Noto Sans Bengali", sans-serif`;
          ctx.fillText(priceMainStr, curX, drawY + pHeight / 2 + 1);
          curX += mainW + 12;
          if (oldStr) {
            ctx.font = `600 ${Math.round(pSize * 0.52)}px system-ui, sans-serif`;
            ctx.globalAlpha *= 0.72;
            ctx.fillText(oldStr, curX, drawY + pHeight / 2 + 1);
            ctx.strokeStyle = pTextCol;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(curX, drawY + pHeight / 2 + 1);
            ctx.lineTo(curX + oldW, drawY + pHeight / 2 + 1);
            ctx.stroke();
            curX += oldW + 12;
            ctx.globalAlpha /= 0.72;
          }
          if (discChip) {
            ctx.fillStyle = '#ffffff';
            drawRoundedRect(ctx, curX, drawY + pHeight * 0.22, chipW, pHeight * 0.56, 99);
            ctx.fill();
            ctx.fillStyle = '#be123c';
            ctx.font = `900 ${Math.round(pSize * 0.42)}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(discChip, curX + chipW / 2, drawY + pHeight / 2 + 1);
          }
        }
        ctx.restore();
      };

      // 3) Top Brand Bar + Promo Badge
      const padX = Math.min(w, h) * 0.055;
      const headerY = aspectRatio === '9:16' ? h * 0.055 : h * 0.05;
      ctx.save();
      ctx.fillStyle = theme.text;
      ctx.font = `800 ${Math.round(Math.min(w, h) * 0.036)}px system-ui, "Noto Sans Bengali", sans-serif`;
      ctx.textAlign = badgePos === 'left' ? 'right' : 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(settings.storeName || 'BuyOne BD', badgePos === 'left' ? w - padX : padX, headerY);

      if (badgeText.trim()) {
        ctx.font = `800 ${Math.round(Math.min(w, h) * 0.028)}px system-ui, "Noto Sans Bengali", sans-serif`;
        const bLabel = badgeText.trim().slice(0, 22);
        const bw = ctx.measureText(bLabel).width + 36;
        const bh = Math.round(Math.min(w, h) * 0.062);
        const bx = badgePos === 'left' ? padX : w - padX - bw;
        const by = headerY - bh / 2;
        ctx.fillStyle = theme.badgeBg;
        drawRoundedRect(ctx, bx, by, bw, bh, bh / 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText(bLabel, bx + bw / 2, headerY + 1);
      }
      ctx.restore();

      // Optional floating watermark in bottom corner of photo frame
      if (watermarkText.trim() && !inOutro) {
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = theme.isLight ? '#0f172a' : '#f8fafc';
        ctx.font = `700 ${Math.round(Math.min(w, h) * 0.022)}px system-ui, sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText(watermarkText.trim(), frameX + 18, frameY + frameH - 18);
        ctx.restore();
      }

      // 4) Side Panel (16:9) OR Bottom Panel (9:16 / 1:1) Copy & Price
      const activeScene = scenes[rawIdx % Math.max(1, scenes.length)] || {
        headline: customTitle || activeProduct?.title || 'Featured Product',
        subline: '',
        caption: ''
      };

      const textX = aspectRatio === '16:9' ? w * 0.57 : w / 2;
      const textMaxW = aspectRatio === '16:9' ? w * 0.38 : w - padX * 2;
      const textAlign: CanvasTextAlign = aspectRatio === '16:9' ? 'left' : 'center';

      const textEnter = Math.min(1, slideLocalSec / 0.38);
      const riseY = (1 - textEnter) * 18;

      if (!inOutro || outroAlpha < 0.99) {
        ctx.save();
        ctx.globalAlpha = (1 - outroAlpha) * textEnter;
        ctx.textAlign = textAlign;
        ctx.textBaseline = 'top';

        const headlineText =
          clampedT < 3 && hookLine.trim()
            ? hookLine.trim()
            : activeScene.headline || customTitle || activeProduct?.title || '';
        const headSize = Math.round(Math.min(w, h) * 0.052 * textScaleMult);
        ctx.font = `800 ${headSize}px system-ui, "Noto Sans Bengali", "Hind Siliguri", sans-serif`;
        ctx.fillStyle = theme.text;
        const headY = (aspectRatio === '16:9' ? h * 0.24 : h * 0.745) + riseY;
        const headLines = wrapTextLines(ctx, headlineText, textMaxW, 2);
        headLines.forEach((line, i) => {
          ctx.fillText(line, textX, headY + i * headSize * 1.22);
        });

        const subText = showSubtitles
          ? (clampedT < 3 ? customTitle : activeScene.caption || activeScene.subline || '').trim()
          : '';
        if (subText) {
          const subSize = Math.round(Math.min(w, h) * 0.032 * textScaleMult);
          ctx.font = `600 ${subSize}px system-ui, "Noto Sans Bengali", "Hind Siliguri", sans-serif`;
          ctx.fillStyle = theme.muted;
          const subY = headY + headLines.length * headSize * 1.22 + 12;
          const subLines = wrapTextLines(ctx, subText, textMaxW, 2);
          subLines.forEach((line, i) => {
            ctx.fillText(line, textX, subY + i * subSize * 1.28);
          });
        }

        // Draw Price Widget in chosen position
        const estH = Math.round(Math.min(w, h) * 0.048 * pSizeScale) * 1.5;
        if (pricePosition === 'floating') {
          drawPriceWidget(frameX + frameW / 2, frameY + frameH - estH - 22, 'center');
        } else if (pricePosition === 'top_right') {
          drawPriceWidget(w - padX, headerY + Math.round(Math.min(w, h) * 0.065), 'right');
        } else {
          const px = aspectRatio === '16:9' ? textX : w / 2;
          const py = aspectRatio === '16:9' ? h * 0.63 : h - estH - h * 0.055;
          drawPriceWidget(px, py, aspectRatio === '16:9' ? 'left' : 'center');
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

        const titleSize = Math.round(Math.min(w, h) * 0.05 * textScaleMult);
        ctx.font = `800 ${titleSize}px system-ui, "Noto Sans Bengali", sans-serif`;
        ctx.fillStyle = theme.text;
        const oLines = wrapTextLines(ctx, customTitle || activeProduct?.title || '', w * 0.82, 2);
        oLines.forEach((line, i) => {
          ctx.fillText(line, w / 2, h * 0.46 + i * titleSize * 1.25);
        });

        if (effectivePrice > 0) {
          ctx.font = `900 ${Math.round(Math.min(w, h) * 0.078)}px system-ui, "Noto Sans Bengali", sans-serif`;
          ctx.fillStyle = pColor;
          ctx.fillText(`${prefixClean ? `${prefixClean} ` : ''}${curr}${effectivePrice.toLocaleString()}`, w / 2, h * 0.61);
        }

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

        ctx.font = `600 ${Math.round(Math.min(w, h) * 0.026)}px system-ui, sans-serif`;
        ctx.fillStyle = theme.muted;
        const footerBits = ['64-District Cash on Delivery'];
        if (showDomainFooter) footerBits.push(watermarkText.trim() || 'm.buyonebd.com');
        ctx.fillText(footerBits.join('  •  '), w / 2, h * 0.81);
        if (showHotlineBadge && (settings.hotline || settings.whatsappNumber)) {
          ctx.font = `700 ${Math.round(Math.min(w, h) * 0.028)}px system-ui, sans-serif`;
          ctx.fillStyle = theme.accent;
          ctx.fillText(`📞 ${settings.hotline || settings.whatsappNumber}`, w / 2, h * 0.86);
        }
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
      customAccentColor,
      aspectRatio,
      motionId,
      transitionId,
      motionSpeed,
      cornerStyle,
      showFrameGlow,
      textScale,
      badgePos,
      watermarkText,
      imageFit,
      showPriceBadge,
      priceStyle,
      pricePosition,
      priceSize,
      priceCurrency,
      pricePrefix,
      priceColorOverride,
      priceOverride,
      oldPriceOverride,
      showOldPrice,
      priceBadgeMode,
      lang,
      showSubtitles,
      showDomainFooter,
      showHotlineBadge,
      selectedPhotos.length,
      scenes,
      customTitle,
      activeProduct,
      hookLine,
      badgeText,
      ctaText,
      settings.storeName,
      settings.hotline,
      settings.whatsappNumber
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
        if (progressBarRef.current) {
          progressBarRef.current.style.width = `${Math.min(100, (elapsed / effectiveDurationSec) * 100).toFixed(1)}%`;
        }
        if (timeLabelRef.current) {
          timeLabelRef.current.textContent = `${Math.floor(elapsed)}s/${effectiveDurationSec}s`;
        }
      }
      drawFrameAtTime(ctx, dims.w, dims.h, previewElapsedRef.current, effectiveDurationSec);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [aspectRatio, effectiveDurationSec, isPlayingPreview, isRendering, drawFrameAtTime]);

  const handleSeekPreview = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetSec = ratio * effectiveDurationSec;
    previewElapsedRef.current = targetSec;
    previewStartRef.current = performance.now() - targetSec * 1000;
    if (progressBarRef.current) progressBarRef.current.style.width = `${(ratio * 100).toFixed(1)}%`;
    if (timeLabelRef.current) timeLabelRef.current.textContent = `${Math.floor(targetSec)}s/${effectiveDurationSec}s`;
    if (audioPreviewRef.current && voiceoverUrl) {
      audioPreviewRef.current.currentTime = Math.min(targetSec, audioPreviewRef.current.duration || targetSec);
    }
  };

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
    if (progressBarRef.current) progressBarRef.current.style.width = '0%';
    if (timeLabelRef.current) timeLabelRef.current.textContent = `0s/${effectiveDurationSec}s`;
    setIsPlayingPreview(true);
    if (audioPreviewRef.current && voiceoverUrl) {
      audioPreviewRef.current.currentTime = 0;
      audioPreviewRef.current.play().catch(() => {});
    }
  };

  // Extra quick exports: Thumbnail PNG, Script TXT, Subtitles SRT
  const handleDownloadThumbnail = () => {
    const c = canvasRef.current;
    if (!c) return;
    const link = document.createElement('a');
    link.download = `${(activeProduct?.id || 'buyone-video')}-cover.png`;
    link.href = c.toDataURL('image/png');
    link.click();
    showToast(ta('কভার থাম্বনেইল PNG ডাউনলোড হয়েছে!', 'Cover thumbnail PNG downloaded!'));
  };

  const handleDownloadScriptTxt = () => {
    const body = [
      `Product: ${customTitle || activeProduct?.title || ''}`,
      `Hook: ${hookLine}`,
      `Badge: ${badgeText}`,
      `CTA: ${ctaText}`,
      '',
      '--- Voiceover Script ---',
      voiceoverScript,
      '',
      '--- Social Caption ---',
      socialCaption
    ].join('\n');
    downloadTextFile(`${activeProduct?.id || 'buyone-ad'}-script.txt`, body);
    showToast(ta('স্ক্রিপ্ট TXT ডাউনলোড হয়েছে!', 'Script TXT downloaded!'));
  };

  const handleDownloadSrt = () => {
    const list = scenes.length
      ? scenes
      : [{ headline: hookLine || customTitle, subline: '', caption: voiceoverScript }];
    const outroDur = Math.min(3.0, Math.max(2.0, effectiveDurationSec * 0.2));
    const mainDur = Math.max(2.0, effectiveDurationSec - outroDur);
    const slice = mainDur / list.length;
    const srt = list
      .map((s, i) => {
        const start = i * slice;
        const end = (i + 1) * slice;
        const line = (s.caption || s.headline || customTitle).trim();
        return `${i + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${line}\n`;
      })
      .join('\n');
    downloadTextFile(`${activeProduct?.id || 'buyone-ad'}-subtitles.srt`, srt, 'text/plain;charset=utf-8');
    showToast(ta('সাবটাইটেল SRT ডাউনলোড হয়েছে!', 'Subtitles SRT downloaded!'));
  };

  // Browser-direct WebM export (works everywhere, even on Vercel serverless!)
  const handleDirectWebmExport = async () => {
    if (isRendering || isExportingWebm) return;
    setIsExportingWebm(true);
    setRenderError('');
    setRenderStage(ta('ব্রাউজারে WebM ভিডিও তৈরি হচ্ছে...', 'Recording direct WebM video...'));
    try {
      const dims = CANVAS_DIMS[aspectRatio];
      const totalSec = effectiveDurationSec;
      const fps = 30;
      const recCanvas = document.createElement('canvas');
      recCanvas.width = dims.w;
      recCanvas.height = dims.h;
      const ctx = recCanvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');
      const mimeType = pickRecorderMimeType();
      const stream = recCanvas.captureStream(fps);
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_500_000 });
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      const done = new Promise<Blob>((resolve, reject) => {
        recorder.onerror = () => reject(new Error('Recording failed.'));
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType.split(';')[0] || 'video/webm' }));
      });
      recorder.start(250);
      const startTime = performance.now();
      const totalMs = totalSec * 1000;
      await new Promise<void>((resolve) => {
        const step = (now: number) => {
          const elapsedMs = now - startTime;
          drawFrameAtTime(ctx, dims.w, dims.h, Math.min(totalSec, elapsedMs / 1000), totalSec);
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
      const blob = await done;
      stream.getTracks().forEach((t) => t.stop());
      if (directWebmUrl) URL.revokeObjectURL(directWebmUrl);
      const url = URL.createObjectURL(blob);
      setDirectWebmUrl(url);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeProduct?.id || 'buyone-product'}-${aspectRatio.replace(':', 'x')}.webm`;
      a.click();
      showToast(ta('WebM ভিডিও সরাসরি ডাউনলোড হয়েছে!', 'Direct WebM video downloaded!'));
    } catch (err: any) {
      setRenderError(err?.message || 'Direct WebM export failed.');
    } finally {
      setIsExportingWebm(false);
      setRenderStage('');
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

      const data = await resp.json().catch(() => ({}));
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
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleAutoMakeVideo()}
            disabled={isAutoMaking || isRendering || !activeProduct}
            className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-purple-600 via-fuchsia-600 to-rose-600 hover:brightness-110 disabled:opacity-60 text-white text-xs font-black shadow-lg inline-flex items-center gap-2 cursor-pointer"
          >
            {isAutoMaking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
            <span>{isAutoMaking ? ta('অটো তৈরি হচ্ছে...', 'Auto-Making...') : ta('১-ক্লিক অটো ভিডিও', '1-Click Auto-Make Video')}</span>
          </button>
          {statusToast && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-2 shrink-0">
              <Check className="w-4 h-4" />
              <span>{statusToast}</span>
            </div>
          )}
        </div>
      </div>

      {/* Quick Ad Templates Bar */}
      <div className="flex flex-wrap items-center gap-2 bg-slate-900/70 border border-slate-800 rounded-2xl px-4 py-3">
        <span className="text-[11px] font-black text-slate-400 mr-1">
          {ta('রেডি টেমপ্লেট:', 'Quick Templates:')}
        </span>
        {AD_TEMPLATES.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => handleApplyTemplate(tpl.id)}
            className="px-3 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 hover:border-amber-500/50 text-[11px] font-bold text-slate-200 hover:text-amber-300 cursor-pointer transition-colors"
          >
            {ta(tpl.labelBn, tpl.labelEn)}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setImageFit((f) => (f === 'contain' ? 'cover' : 'contain'))}
          className="ml-auto px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-[11px] font-bold text-sky-300 inline-flex items-center gap-1.5 cursor-pointer"
          title="Switch between full uncropped image or full-bleed cover"
        >
          {imageFit === 'contain' ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          <span>{imageFit === 'contain' ? ta('ফিট: ফুল ছবি', 'Fit: Full Photo') : ta('ফিট: কভার ক্রপ', 'Fit: Cover')}</span>
        </button>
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

            {/* Selected Photo Strip with Reorder & Reset */}
            <div className="flex flex-wrap items-center gap-2.5">
              {selectedPhotos.map((src, idx) => (
                <div key={`${src.slice(0, 24)}-${idx}`} className="relative group w-20 h-20 rounded-xl overflow-hidden border border-slate-700 bg-slate-950">
                  {isSafeMediaUrl(src) && (
                    <img src={src} alt={`Scene ${idx + 1}`} className={`w-full h-full ${imageFit === 'contain' ? 'object-contain' : 'object-cover'}`} />
                  )}
                  <span className="absolute top-0.5 left-0.5 px-1.5 rounded bg-black/80 text-[9px] font-bold text-white">
                    {idx + 1}
                  </span>
                  <div className="absolute bottom-0 inset-x-0 flex items-center justify-between bg-black/75 px-1 py-0.5 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={() => movePhoto(idx, -1)}
                      disabled={idx === 0}
                      className="text-white disabled:opacity-30 cursor-pointer"
                      aria-label="Move photo left"
                    >
                      <ChevronLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => movePhoto(idx, 1)}
                      disabled={idx === selectedPhotos.length - 1}
                      className="text-white disabled:opacity-30 cursor-pointer"
                      aria-label="Move photo right"
                    >
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedPhotos((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 cursor-pointer"
                    aria-label="Remove photo"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
              {activeProduct && (
                <button
                  type="button"
                  onClick={() => {
                    const imgs = (activeProduct.images || []).filter(isSafeMediaUrl).slice(0, 6);
                    setSelectedPhotos(imgs);
                    showToast(ta('প্রোডাক্টের মূল ছবি রিসেট হয়েছে।', 'Reset to original product photos.'));
                  }}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300 cursor-pointer"
                >
                  {ta('মূল ছবি রিসেট', 'Reset Photos')}
                </button>
              )}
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
                  onChange={(e) => {
                    const nextLang = e.target.value as ScriptLang;
                    setLang(nextLang);
                    if (activeProduct) applyDefaultsForProduct(activeProduct, nextLang);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                >
                  <option value="bn">বাংলা (Bangla)</option>
                  <option value="mix">Bangla + EN Mix</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>

            {/* Visual Theme Swatch Picker */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-amber-400" />
                  {ta(`থিম নির্বাচন (${Object.keys(THEME_CONFIG).length}টি)`, `Theme (${Object.keys(THEME_CONFIG).length} Styles)`)}
                </label>
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[10px] font-bold text-slate-400 cursor-pointer">
                    <span>{ta('অ্যাকসেন্ট রঙ:', 'Accent:')}</span>
                    <input
                      type="color"
                      value={customAccentColor || THEME_CONFIG[themeId].accent}
                      onChange={(e) => setCustomAccentColor(e.target.value)}
                      className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                  {customAccentColor && (
                    <button
                      type="button"
                      onClick={() => setCustomAccentColor('')}
                      className="text-[10px] font-bold text-amber-400 hover:underline cursor-pointer"
                    >
                      {ta('রিসেট', 'Reset')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSaveDefaultPreset}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                    title="Save style as your default for future videos"
                  >
                    <Bookmark className="w-3 h-3" />
                    <span>{ta('স্টাইল সেভ', 'Save Style')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDefaultPreset}
                    className="px-2 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-400 cursor-pointer"
                  >
                    {ta('ডিফল্ট', 'Reset')}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                {(Object.keys(THEME_CONFIG) as ThemeId[]).map((id) => {
                  const tCfg = THEME_CONFIG[id];
                  const active = themeId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setThemeId(id);
                        setCustomAccentColor('');
                      }}
                      className={`p-1.5 rounded-xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'border-amber-400 bg-slate-800 ring-1 ring-amber-400/50'
                          : 'border-slate-800 bg-slate-950 hover:border-slate-600'
                      }`}
                    >
                      <div
                        className="h-5 rounded-lg mb-1 flex items-center justify-end px-1"
                        style={{ background: `linear-gradient(135deg, ${tCfg.bg1}, ${tCfg.bg2})` }}
                      >
                        <span className="w-2.5 h-2.5 rounded-full border border-white/40" style={{ backgroundColor: tCfg.accent }} />
                      </div>
                      <span className="block text-[9px] font-bold text-slate-200 truncate">{tCfg.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Motion, Transition, Speed & Music */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  {ta(`মোশন (${MOTION_OPTIONS.length})`, `Motion (${MOTION_OPTIONS.length})`)}
                </label>
                <select
                  value={motionId}
                  onChange={(e) => setMotionId(e.target.value as MotionId)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                >
                  {MOTION_OPTIONS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('ট্রানজিশন', 'Transition')}</label>
                <select
                  value={transitionId}
                  onChange={(e) => setTransitionId(e.target.value as TransitionId)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                >
                  <option value="crossfade">Smooth Crossfade</option>
                  <option value="slide">Cinema Slide</option>
                  <option value="zoom_flash">Zoom Flash</option>
                  <option value="cut">Instant Cut</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('মোশন স্পিড', 'Speed')}</label>
                <select
                  value={motionSpeed}
                  onChange={(e) => setMotionSpeed(e.target.value as MotionSpeedId)}
                  className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                >
                  <option value="slow">Slow & Calm</option>
                  <option value="normal">Normal</option>
                  <option value="dynamic">Dynamic Fast</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1 flex items-center gap-1">
                  <Music className="w-3 h-3 text-emerald-400" />
                  {ta(`মিউজিক (${MUSIC_OPTIONS.length - 1})`, `Music (${MUSIC_OPTIONS.length - 1})`)}
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={bgMusic}
                    onChange={(e) => {
                      stopMusicPreview();
                      setBgMusic(e.target.value as MusicId);
                    }}
                    className="flex-1 min-w-0 px-2 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white text-xs outline-none"
                  >
                    {MUSIC_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={toggleMusicPreview}
                    disabled={bgMusic === 'none'}
                    className="px-2 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-emerald-300 disabled:opacity-40 cursor-pointer"
                    title="Preview music mood"
                  >
                    {isMusicPreviewing ? <VolumeX className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                </div>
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

            {/* Dedicated Price Style Editor */}
            <div className="p-3.5 rounded-xl bg-slate-950/90 border border-amber-500/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-black text-amber-300 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5" />
                  {ta('প্রাইস স্টাইল এডিটর', 'Price Style Editor')}
                </span>
                <div className="flex items-center gap-3 text-[10px] font-bold text-slate-300">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showPriceBadge}
                      onChange={(e) => setShowPriceBadge(e.target.checked)}
                      className="accent-amber-500"
                    />
                    <span>{ta('দাম দেখাও', 'Show Price')}</span>
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showOldPrice}
                      onChange={(e) => setShowOldPrice(e.target.checked)}
                      className="accent-amber-500"
                    />
                    <span>{ta('পুরোনো দাম', 'Strike Price')}</span>
                  </label>
                </div>
              </div>

              {showPriceBadge && (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {PRICE_STYLE_OPTIONS.map((ps) => (
                      <button
                        key={ps.id}
                        type="button"
                        onClick={() => setPriceStyle(ps.id)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                          priceStyle === ps.id
                            ? 'bg-amber-500 text-slate-950 border-amber-400'
                            : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {ps.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 mb-1">
                        {ta('অফার দাম (ঐচ্ছিক)', 'Price Override')}
                      </label>
                      <input
                        type="text"
                        value={priceOverride}
                        onChange={(e) => setPriceOverride(e.target.value)}
                        placeholder={String(activeProduct?.price || 0)}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 mb-1">
                        {ta('আগের দাম (ঐচ্ছিক)', 'Old Price')}
                      </label>
                      <input
                        type="text"
                        value={oldPriceOverride}
                        onChange={(e) => setOldPriceOverride(e.target.value)}
                        placeholder={String(activeProduct?.originalPrice || '')}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 mb-1">
                        {ta('দামের আগে লেখা', 'Prefix Label')}
                      </label>
                      <input
                        type="text"
                        value={pricePrefix}
                        onChange={(e) => setPricePrefix(e.target.value)}
                        placeholder="মাত্র / Only"
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 mb-1">
                        {ta('কারেন্সি', 'Currency')}
                      </label>
                      <select
                        value={priceCurrency}
                        onChange={(e) => setPriceCurrency(e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                      >
                        <option value="৳">৳ (Taka)</option>
                        <option value="BDT ">BDT</option>
                        <option value="Tk ">Tk</option>
                        <option value="$">$ (USD)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 mb-1">{ta('অবস্থান', 'Position')}</label>
                      <select
                        value={pricePosition}
                        onChange={(e) => setPricePosition(e.target.value as PricePositionId)}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                      >
                        <option value="bottom">Bottom / Side</option>
                        <option value="floating">On Photo</option>
                        <option value="top_right">Upper Right</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 mb-1">{ta('সাইজ', 'Size')}</label>
                      <select
                        value={priceSize}
                        onChange={(e) => setPriceSize(e.target.value as PriceSizeId)}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                      >
                        <option value="s">Small</option>
                        <option value="m">Medium</option>
                        <option value="l">Large</option>
                        <option value="xl">Extra Large</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 mb-1">{ta('ডিসকাউন্ট ট্যাগ', 'Discount Chip')}</label>
                      <select
                        value={priceBadgeMode}
                        onChange={(e) => setPriceBadgeMode(e.target.value as PriceBadgeMode)}
                        className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                      >
                        <option value="pct">-XX% OFF</option>
                        <option value="save">Save Amount</option>
                        <option value="none">Hidden</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-2 pb-1">
                      <label className="inline-flex items-center gap-1.5 text-[10px] font-bold text-slate-300 cursor-pointer">
                        <input
                          type="color"
                          value={priceColorOverride || customAccentColor || THEME_CONFIG[themeId].accent}
                          onChange={(e) => setPriceColorOverride(e.target.value)}
                          className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                        />
                        <span>{ta('দামের রঙ', 'Color')}</span>
                      </label>
                      {priceColorOverride && (
                        <button
                          type="button"
                          onClick={() => setPriceColorOverride('')}
                          className="text-[10px] font-bold text-amber-400 hover:underline cursor-pointer"
                        >
                          {ta('রিসেট', 'Reset')}
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Extra Frame & Overlay Polish */}
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2.5">
              <div className="text-[10px] font-black text-slate-400 flex items-center gap-1.5">
                <Sliders className="w-3 h-3 text-sky-400" />
                {ta('ফ্রেম, টেক্সট ও ওয়াটারমার্ক', 'Frame, Text & Watermark')}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  value={cornerStyle}
                  onChange={(e) => setCornerStyle(e.target.value as CornerStyleId)}
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                >
                  <option value="sharp">Corners: Sharp</option>
                  <option value="soft">Corners: Soft</option>
                  <option value="round">Corners: Rounded</option>
                </select>
                <select
                  value={textScale}
                  onChange={(e) => setTextScale(e.target.value as TextScaleId)}
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                >
                  <option value="sm">Text: Compact</option>
                  <option value="md">Text: Normal</option>
                  <option value="lg">Text: Large</option>
                </select>
                <select
                  value={badgePos}
                  onChange={(e) => setBadgePos(e.target.value as BadgePosId)}
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                >
                  <option value="right">Badge: Top Right</option>
                  <option value="left">Badge: Top Left</option>
                </select>
                <input
                  type="text"
                  value={watermarkText}
                  onChange={(e) => setWatermarkText(e.target.value)}
                  placeholder="Watermark"
                  className="px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white text-[11px]"
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {[
                  { val: showFrameGlow, set: setShowFrameGlow, bn: 'গ্লো বর্ডার', en: 'Frame Glow' },
                  { val: showSubtitles, set: setShowSubtitles, bn: 'সাবটাইটেল', en: 'Subtitles' },
                  { val: showDomainFooter, set: setShowDomainFooter, bn: 'ওয়েবসাইট নাম', en: 'Domain Footer' },
                  { val: showHotlineBadge, set: setShowHotlineBadge, bn: 'হটলাইন নম্বর', en: 'Hotline' }
                ].map((ov) => (
                  <label
                    key={ov.en}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-semibold text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={ov.val}
                      onChange={(e) => ov.set(e.target.checked)}
                      className="accent-amber-500"
                    />
                    <span>{ta(ov.bn, ov.en)}</span>
                  </label>
                ))}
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
                  <option value="storytelling">Storytelling Calm</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleGenerateScript()}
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

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-slate-400">
                  {ta('সিন অনুযায়ী অন-স্ক্রিন টেক্সট', 'Scene-by-Scene On-Screen Text')}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setScenes((prev) =>
                      prev.length >= 6
                        ? prev
                        : [...prev, { headline: customTitle.slice(0, 40), subline: '', caption: '' }]
                    )
                  }
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{ta('সিন যোগ', 'Add Scene')}</span>
                </button>
              </div>
              {scenes.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {scenes.map((sc, i) => (
                    <div key={i} className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-amber-400">Scene {i + 1}</span>
                        {scenes.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setScenes((prev) => prev.filter((_, idx) => idx !== i))}
                            className="text-slate-500 hover:text-rose-400 cursor-pointer"
                            aria-label="Remove scene"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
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
              )}
            </div>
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

              <select
                value={voiceModelPref}
                onChange={(e) => setVoiceModelPref(e.target.value as VoiceModelPref)}
                className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-amber-300 text-xs font-semibold outline-none"
                title="AI voice speed vs expressiveness"
              >
                <option value="auto">Auto (Fast Lite → Flash)</option>
                <option value="lite">Lite (Fastest · Low Timeout)</option>
                <option value="flash">Flash (Expressive)</option>
              </select>

              <button
                type="button"
                onClick={() => void handleGenerateVoiceover()}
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
                className={`text-[11px] px-3 py-2 rounded-xl border font-semibold flex flex-wrap items-center justify-between gap-2 ${
                  voiceNotice.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                    : voiceNotice.type === 'warn'
                    ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                    : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{voiceNotice.text}</span>
                </div>
                {voiceNotice.timedOut && (
                  <button
                    type="button"
                    onClick={() => void handleGenerateVoiceover(undefined, 'lite')}
                    className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-black inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{ta('Lite দিয়ে রিট্রাই', 'Retry Fast Lite')}</span>
                  </button>
                )}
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

            {/* Click-to-Seek Transport controls (zero 60fps React re-renders) */}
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
              <div
                onClick={handleSeekPreview}
                className="flex-1 h-2.5 bg-slate-800 rounded-full overflow-hidden cursor-pointer"
                title={ta('টাইমলাইন ক্লিক করে সামনে-পেছনে যান', 'Click to seek')}
              >
                <div
                  ref={progressBarRef}
                  className="h-full bg-gradient-to-r from-amber-500 to-rose-500"
                  style={{ width: '0%' }}
                />
              </div>
              <span ref={timeLabelRef} className="text-[11px] font-mono text-slate-400 w-14 text-right">
                0s/{effectiveDurationSec}s
              </span>
            </div>

            {/* Render Error */}
            {renderError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/40 text-rose-300 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{renderError}</span>
              </div>
            )}

            {/* Primary Render CTA + Direct Browser WebM Fallback */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleRenderVideo}
                disabled={isRendering || isExportingWebm || selectedPhotos.length === 0}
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

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => void handleDirectWebmExport()}
                  disabled={isRendering || isExportingWebm || selectedPhotos.length === 0}
                  className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  {isExportingWebm ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                  <span>WebM</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadThumbnail}
                  className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Camera className="w-3 h-3" />
                  <span>Cover PNG</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadScriptTxt}
                  className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <FileText className="w-3 h-3" />
                  <span>Script TXT</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSrt}
                  className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-purple-300 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Sub SRT</span>
                </button>
              </div>
              {libraryUnavailable && (
                <p className="text-[10px] text-amber-300/90 leading-relaxed">
                  {ta(
                    'সার্ভার MP4 রেন্ডার এই হোস্টিংয়ে নেই — উপরের "WebM" বাটনে সরাসরি ভিডিও ডাউনলোড করুন।',
                    'Server FFmpeg MP4 rendering is unavailable in serverless mode — click "WebM" above to download directly from your browser.'
                  )}
                </p>
              )}
            </div>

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
