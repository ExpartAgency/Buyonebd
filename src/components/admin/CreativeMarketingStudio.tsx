import React, { useState, useEffect, useRef } from 'react';
import {
  Download,
  Film,
  Image as ImageIcon,
  Layout,
  Play,
  RefreshCw,
  Sparkles,
  Square,
  Upload,
  Plus,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Layers,
  CheckSquare,
  BookmarkPlus,
  Palette,
  Sliders,
  Share2,
  Wand2
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { Product, SocialPlatform } from '../../types';
import { getAdminAuthHeaders } from '../../utils/adminAuth';
import {
  VIDEO_TRANSITIONS_PRO,
  TOTAL_TRANSITION_COUNT,
  TRANSITION_CATEGORIES,
  TransitionCategory,
  TransitionStyle,
  renderProTransition,
  CAMERA_MOTIONS,
  VISUAL_FX_OVERLAYS,
  TEXT_MOTIONS,
  TEXT_EFFECTS,
  COLOR_GRADE_PRESETS,
  VIRAL_HOOK_PRESETS,
  CameraMotionId,
  VisualFxOverlayId,
  TextMotionId,
  TextEffectId,
  ColorGradeId,
  ViralHookBlueprint,
  computeCameraTransform,
  drawVisualFxOverlay,
  drawKineticHeadline
} from './videoTransitionsCatalog';

type CreativeFormat = 'banner' | 'post' | 'portrait' | 'reel' | 'landscape';
type FrameStyle = 'classic' | 'floating_glow' | 'neon_border' | 'glass_card' | 'bold_minimal';
type FontStyle = 'sans' | 'serif' | 'mono';
type StickerBadge =
  | 'NONE'
  | 'FLASH SALE'
  | 'EID SPECIAL'
  | 'BEST SELLER'
  | 'FREE DELIVERY'
  | '64-DISTRICT COD'
  | 'LIMITED STOCK'
  | 'NEW ARRIVAL';

interface CreativeTheme {
  id: string;
  label: string;
  bgStart: string;
  bgEnd: string;
  accent: string;
  cardBg: string;
}

interface ManualBatchRow {
  id: string;
  headline: string;
  subtext: string;
  price: number;
  ctaText: string;
  imageUrl: string;
}

interface GeneratedBatchOutput {
  id: string;
  title: string;
  type: 'image' | 'video';
  formatLabel: string;
  url: string;
  filename: string;
}

const CREATIVE_THEMES: CreativeTheme[] = [
  { id: 'emerald', label: 'Emerald Brand', bgStart: '#064e3b', bgEnd: '#022c22', accent: '#34d399', cardBg: '#ffffff' },
  { id: 'flash', label: 'Flash Rose & Gold', bgStart: '#881337', bgEnd: '#0f172a', accent: '#fbbf24', cardBg: '#ffffff' },
  { id: 'royal', label: 'Midnight Cyber', bgStart: '#1e1b4b', bgEnd: '#09090b', accent: '#38bdf8', cardBg: '#ffffff' },
  { id: 'sunset', label: 'Warm Saffron', bgStart: '#7c2d12', bgEnd: '#18181b', accent: '#fb923c', cardBg: '#ffffff' },
  { id: 'obsidian_gold', label: 'Obsidian & 24K Gold', bgStart: '#18181b', bgEnd: '#000000', accent: '#eab308', cardBg: '#fafafa' },
  { id: 'bd_victory', label: 'BD Victory Emerald & Crimson', bgStart: '#006a4e', bgEnd: '#042f2e', accent: '#f42a41', cardBg: '#ffffff' },
  { id: 'violet_neon', label: 'Electric Violet Neon', bgStart: '#4c1d95', bgEnd: '#09090b', accent: '#e879f9', cardBg: '#ffffff' },
  { id: 'coral_pop', label: 'Coral Peach Viral Pop', bgStart: '#be123c', bgEnd: '#4c0519', accent: '#fda4af', cardBg: '#fff1f2' },
  { id: 'ocean_teal', label: 'Oceanic Aqua Pro', bgStart: '#0f766e', bgEnd: '#082f49', accent: '#22d3ee', cardBg: '#ffffff' },
  { id: 'eid_royal', label: 'Eid Mubarak Green & Gold', bgStart: '#065f46', bgEnd: '#1e293b', accent: '#fde047', cardBg: '#fefce8' },
  { id: 'ivory_luxe', label: 'Warm Champagne Dark', bgStart: '#422006', bgEnd: '#1c1917', accent: '#fcd34d', cardBg: '#fafaf9' },
  { id: 'crimson_tech', label: 'Crimson Gaming Studio', bgStart: '#7f1d1d', bgEnd: '#09090b', accent: '#38bdf8', cardBg: '#f8fafc' }
];

const STICKER_OPTIONS: StickerBadge[] = [
  'NONE',
  'FLASH SALE',
  'EID SPECIAL',
  'BEST SELLER',
  'FREE DELIVERY',
  '64-DISTRICT COD',
  'LIMITED STOCK',
  'NEW ARRIVAL'
];

type VideoQualityPreset = '1080p' | '2k' | '4k';

const VIDEO_QUALITY_META: Record<VideoQualityPreset, { label: string; shortLabel: string; bitrate: number }> = {
  '1080p': { label: '1080p Full HD (MP4)', shortLabel: '1080p FHD MP4', bitrate: 16_000_000 },
  '2k': { label: '2K QHD Ultra (MP4)', shortLabel: '2K QHD MP4', bitrate: 24_000_000 },
  '4k': { label: '4K Ultra HD (MP4)', shortLabel: '4K UHD MP4', bitrate: 35_000_000 }
};

const getUltraVideoDimensions = (fmt: CreativeFormat, quality: VideoQualityPreset): { w: number; h: number } => {
  const table: Record<CreativeFormat, Record<VideoQualityPreset, { w: number; h: number }>> = {
    banner: {
      '1080p': { w: 1920, h: 1004 },
      '2k': { w: 2560, h: 1340 },
      '4k': { w: 3840, h: 2010 }
    },
    post: {
      '1080p': { w: 1080, h: 1080 },
      '2k': { w: 1440, h: 1440 },
      '4k': { w: 2160, h: 2160 }
    },
    portrait: {
      '1080p': { w: 1080, h: 1350 },
      '2k': { w: 1440, h: 1800 },
      '4k': { w: 2160, h: 2700 }
    },
    reel: {
      '1080p': { w: 1080, h: 1920 },
      '2k': { w: 1440, h: 2560 },
      '4k': { w: 2160, h: 3840 }
    },
    landscape: {
      '1080p': { w: 1920, h: 1080 },
      '2k': { w: 2560, h: 1440 },
      '4k': { w: 3840, h: 2160 }
    }
  };
  return table[fmt][quality];
};

const pickBestRecorderMime = (): { mimeType: string; isNativeMp4: boolean } => {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1.640028', isNativeMp4: true },
    { mimeType: 'video/mp4;codecs=avc1.42E01E', isNativeMp4: true },
    { mimeType: 'video/mp4;codecs=avc1', isNativeMp4: true },
    { mimeType: 'video/mp4', isNativeMp4: true },
    { mimeType: 'video/webm;codecs=vp9', isNativeMp4: false },
    { mimeType: 'video/webm;codecs=vp8', isNativeMp4: false },
    { mimeType: 'video/webm', isNativeMp4: false }
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', isNativeMp4: false };
};

const FORMAT_DIMENSIONS: Record<CreativeFormat, { w: number; h: number; labelBn: string; labelEn: string }> = {
  banner: { w: 1200, h: 628, labelBn: 'এফবি অ্যাড ব্যানার (1200×628)', labelEn: 'Ad Banner (1200×628)' },
  post: { w: 1080, h: 1080, labelBn: '১:১ স্কয়ার পোস্ট (1080×1080)', labelEn: '1:1 Square (1080×1080)' },
  portrait: { w: 1080, h: 1350, labelBn: '৪:৫ পোর্ট্রেট পোস্ট (1080×1350)', labelEn: '4:5 Portrait (1080×1350)' },
  reel: { w: 1080, h: 1920, labelBn: '৯:১৬ রিলস ভিডিও (1080×1920)', labelEn: '9:16 Reels (1080×1920)' },
  landscape: { w: 1280, h: 720, labelBn: '১৬:৯ প্রো ভিডিও (1280×720)', labelEn: '16:9 HD Video (1280×720)' }
};

const loadImageSafe = (src: string): Promise<HTMLImageElement | null> =>
  new Promise((resolve) => {
    if (!src?.trim()) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

export const CreativeMarketingStudio: React.FC<{ ta: (bn: string, en: string) => string }> = ({ ta }) => {
  const {
    visibleStoreProducts,
    products: allCatalogProducts,
    settings,
    mediaLibrary,
    registerMediaItem,
    addSocialPost,
    getProductCanonicalUrl,
    addToast
  } = useStore();
  const products = visibleStoreProducts.length > 0 ? visibleStoreProducts : allCatalogProducts;
  const [format, setFormat] = useState<CreativeFormat>('post');
  const [transitionCategory, setTransitionCategory] = useState<'ALL' | TransitionCategory>('ALL');
  const [transitionSearch, setTransitionSearch] = useState('');
  const [transitionStyle, setTransitionStyle] = useState<TransitionStyle>('ken_burns');
  const [selectedProductId, setSelectedProductId] = useState<string>(() => products[0]?.id || '');
  const [themeId, setThemeId] = useState<string>('emerald');
  const [useCustomColors, setUseCustomColors] = useState(false);
  const [customBgStart, setCustomBgStart] = useState('#064e3b');
  const [customBgEnd, setCustomBgEnd] = useState('#09090b');
  const [customAccent, setCustomAccent] = useState('#34d399');
  const [customCardBg, setCustomCardBg] = useState('#ffffff');

  const [frameStyle, setFrameStyle] = useState<FrameStyle>('floating_glow');
  const [fontStyle, setFontStyle] = useState<FontStyle>('sans');
  const [stickerBadge, setStickerBadge] = useState<StickerBadge>('FLASH SALE');
  const [photoFit, setPhotoFit] = useState<'cover' | 'contain'>('cover');
  const [fxOverlay, setFxOverlay] = useState<VisualFxOverlayId>('sparkles');
  const [cameraMotion, setCameraMotion] = useState<CameraMotionId>('slow_float');
  const [textMotion, setTextMotion] = useState<TextMotionId>('kinetic_pop');
  const [textEffect, setTextEffect] = useState<TextEffectId>('clean');
  const [beatSync, setBeatSync] = useState<boolean>(false);
  const [showHookBadge, setShowHookBadge] = useState<boolean>(false);
  const [showProgressBar, setShowProgressBar] = useState(true);
  const [showHotlineFooter, setShowHotlineFooter] = useState(true);
  const [videoDurationSec, setVideoDurationSec] = useState<number>(15);
  const [videoFps, setVideoFps] = useState<number>(30);
  const [videoQuality, setVideoQuality] = useState<VideoQualityPreset>('4k');
  const [motionSpeed, setMotionSpeed] = useState<number>(1);
  const [autoCycleTransitions, setAutoCycleTransitions] = useState<boolean>(false);
  const [colorGrade, setColorGrade] = useState<ColorGradeId>('none');
  const [showWatermark, setShowWatermark] = useState<boolean>(true);
  const [captionPlatform, setCaptionPlatform] = useState<'facebook' | 'instagram' | 'tiktok' | 'youtube'>('facebook');
  const [captionCopied, setCaptionCopied] = useState<boolean>(false);
  const [pushPlatform, setPushPlatform] = useState<'facebook' | 'all'>('facebook');
  const showSparkles = fxOverlay !== 'none';
  const setShowSparkles = (enabled: boolean) => setFxOverlay(enabled ? 'sparkles' : 'none');

  const filteredTransitions = VIDEO_TRANSITIONS_PRO.filter((tr) => {
    const matchCat = transitionCategory === 'ALL' || tr.category === transitionCategory;
    const q = transitionSearch.trim().toLowerCase();
    const matchSearch = !q || tr.label.toLowerCase().includes(q) || tr.category.toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  const stepTransition = (delta: number) => {
    const pool = filteredTransitions.length > 0 ? filteredTransitions : VIDEO_TRANSITIONS_PRO;
    if (!pool.length) return;
    const idx = pool.findIndex((t) => t.id === transitionStyle);
    const nextIdx = ((idx < 0 ? 0 : idx) + delta + pool.length) % pool.length;
    setTransitionStyle(pool[nextIdx].id);
  };

  const applyViralBlueprint = (bp: ViralHookBlueprint) => {
    setUseCustomColors(false);
    setThemeId(bp.themeId);
    setTransitionCategory('ALL');
    setTransitionSearch('');
    setTransitionStyle(bp.transitionId as TransitionStyle);
    setCameraMotion(bp.cameraMotion);
    setFxOverlay(bp.fxOverlay);
    setTextMotion(bp.textMotion);
    setTextEffect(bp.textEffect);
    setColorGrade(bp.colorGrade);
    setVideoDurationSec(bp.durationSec);
    setVideoFps(bp.fps);
    setMotionSpeed(bp.motionSpeed);
    setBeatSync(bp.beatSync);
    setStickerBadge(bp.sticker as StickerBadge);
    setHeadline(bp.headlineSample);
    setSubtext(bp.subtextSample);
    setCtaText(bp.ctaSample);
    setAutoCycleTransitions(true);
    setShowHookBadge(bp.id === 'thumb_stopper' || bp.id === 'tiktok_fast' || bp.id === 'bd_cod_urgency');
    setIsAnimatingPreview(true);
    addToast('success', ta(`${bp.label} প্রিসেট চালু হয়েছে!`, `Applied "${bp.label}" Blueprint`), `${bp.durationSec}s · ${bp.fps}fps`);
  };

  const applyRandomViralMix = () => {
    const randOf = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const tr = randOf(VIDEO_TRANSITIONS_PRO);
    const th = randOf(CREATIVE_THEMES);
    const cam = randOf(CAMERA_MOTIONS);
    const fx = randOf(VISUAL_FX_OVERLAYS.filter((f) => f.id !== 'none'));
    const tm = randOf(TEXT_MOTIONS.filter((m) => m.id !== 'none'));
    const te = randOf(TEXT_EFFECTS);
    const cg = randOf(COLOR_GRADE_PRESETS);
    setUseCustomColors(false);
    setThemeId(th.id);
    setTransitionStyle(tr.id);
    setCameraMotion(cam.id);
    setFxOverlay(fx.id);
    setTextMotion(tm.id);
    setTextEffect(te.id);
    setColorGrade(cg.id);
    setBeatSync(Math.random() > 0.35);
    setAutoCycleTransitions(true);
    setIsAnimatingPreview(true);
    addToast('success', ta('নতুন ভাইরাল মিক্স তৈরি হয়েছে!', 'Random Viral Mix Applied!'), `${cam.label} · ${fx.label}`);
  };

  const [headline, setHeadline] = useState('MEGA FLASH OFFER');
  const [subtext, setSubtext] = useState('Cash on Delivery · 64 Districts Express');
  const [ctaText, setCtaText] = useState('BUY NOW');
  const [couponText, setCouponText] = useState('SAVE100');
  const [isRecordingReel, setIsRecordingReel] = useState(false);
  const [reelProgress, setReelProgress] = useState(0);
  const [reelStageLabel, setReelStageLabel] = useState('');
  const [isAnimatingPreview, setIsAnimatingPreview] = useState(true);

  // Multi-Photo Shot List Picker
  const [selectedPhotos, setSelectedPhotos] = useState<string[]>(() =>
    products[0]?.images?.length ? products[0].images.slice(0, 4) : []
  );
  const [showMediaPicker, setShowMediaPicker] = useState(false);

  // Bulk Batch Studio State
  const [batchMode, setBatchMode] = useState<'catalog' | 'manual'>('catalog');
  const [batchFormat, setBatchFormat] = useState<CreativeFormat>('post');
  const [batchSelectedProductIds, setBatchSelectedProductIds] = useState<string[]>(() =>
    products.slice(0, 3).map((p) => p.id)
  );
  const [autoSaveBatchToLibrary, setAutoSaveBatchToLibrary] = useState(true);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchProgressText, setBatchProgressText] = useState('');
  const [batchOutputs, setBatchOutputs] = useState<GeneratedBatchOutput[]>([]);

  // Manual Batch Queue
  const [manualRows, setManualRows] = useState<ManualBatchRow[]>([
    {
      id: 'man-1',
      headline: 'EID MEGA GADGET OFFER',
      subtext: '64-District Express Cash on Delivery',
      price: 1490,
      ctaText: 'BUY NOW',
      imageUrl: products[0]?.images?.[0] || ''
    }
  ]);
  const [newManualHeadline, setNewManualHeadline] = useState('');
  const [newManualSubtext, setNewManualSubtext] = useState('100% Authentic · Cash on Delivery');
  const [newManualPrice, setNewManualPrice] = useState('1290');
  const [newManualCta] = useState('BUY NOW');
  const [newManualImgUrl, setNewManualImgUrl] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImagesRef = useRef<HTMLImageElement[]>([]);
  const animPhaseRef = useRef<number>(0);

  const product = products.find((p) => p.id === selectedProductId) || products[0];
  const presetTheme = CREATIVE_THEMES.find((t) => t.id === themeId) || CREATIVE_THEMES[0];
  const theme: CreativeTheme = useCustomColors
    ? {
        id: 'custom',
        label: 'Custom Brand',
        bgStart: customBgStart,
        bgEnd: customBgEnd,
        accent: customAccent,
        cardBg: customCardBg
      }
    : presetTheme;
  const dim = FORMAT_DIMENSIONS[format];

  // Auto-populate headline/subtext/photos when switching product
  useEffect(() => {
    if (!product) return;
    setHeadline((product.title || 'MEGA OFFER').slice(0, 36).toUpperCase());
    setSubtext(
      `${product.brand ? product.brand + ' · ' : ''}Was ৳${(Number(product.originalPrice) || Number(product.price) || 0).toLocaleString()} · Now Only ৳${(Number(product.price) || 0).toLocaleString()}`
    );
    if (product.images?.length) {
      setSelectedPhotos(product.images.slice(0, 6));
    }
  }, [product?.id]);

  // Preload all selected shots for multi-photo pro video transitions
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const results = await Promise.all(selectedPhotos.map((src) => loadImageSafe(src)));
      if (!cancelled) {
        loadedImagesRef.current = results.filter((img): img is HTMLImageElement => Boolean(img));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedPhotos]);

  const drawCreativeFrame = (
    ctx: CanvasRenderingContext2D,
    opts: {
      w: number;
      h: number;
      phase: number;
      fmt: CreativeFormat;
      th: CreativeTheme;
      hl: string;
      sub: string;
      price: number;
      discountPct: number;
      cta: string;
      coupon: string;
      imgs: HTMLImageElement[];
      fallbackTitle: string;
      transition: TransitionStyle;
      animateFloat: boolean;
      frame: FrameStyle;
      fontFam: FontStyle;
      sticker: StickerBadge;
      fitMode: 'cover' | 'contain';
      sparkles: boolean;
      progressBar: boolean;
      hotlineFooter: boolean;
      grade?: ColorGradeId;
      autoCycle?: boolean;
      watermark?: boolean;
      camMotion?: CameraMotionId;
      fx?: VisualFxOverlayId;
      txtMotion?: TextMotionId;
      txtEffect?: TextEffectId;
      isBeatSync?: boolean;
      hookBadge?: boolean;
    }
  ) => {
    const {
      w,
      h,
      phase,
      fmt,
      th,
      hl,
      sub,
      price,
      discountPct,
      cta,
      coupon,
      imgs,
      fallbackTitle,
      transition,
      animateFloat,
      frame,
      fontFam,
      sticker,
      fitMode,
      sparkles,
      progressBar,
      hotlineFooter,
      grade = 'none',
      autoCycle = false,
      watermark = false,
      camMotion = 'slow_float',
      fx,
      txtMotion = 'kinetic_pop',
      txtEffect = 'clean',
      isBeatSync = false,
      hookBadge = false
    } = opts;
    ctx.clearRect(0, 0, w, h);
    const activeGrade = COLOR_GRADE_PRESETS.find((g) => g.id === grade);
    ctx.filter = activeGrade?.filter || 'none';

    const fontStack =
      fontFam === 'serif'
        ? 'Georgia, "Times New Roman", serif'
        : fontFam === 'mono'
        ? '"JetBrains Mono", monospace'
        : 'system-ui, -apple-system, sans-serif';

    // Background gradient
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, th.bgStart);
    grad.addColorStop(1, th.bgEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Animated ambient glow orb
    const pulse = Math.sin(phase * Math.PI * 2) * 35;
    const orbGrad = ctx.createRadialGradient(w * 0.78, h * 0.28 + pulse, 20, w * 0.78, h * 0.28 + pulse, w * 0.48);
    orbGrad.addColorStop(0, `${th.accent}52`);
    orbGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = orbGrad;
    ctx.fillRect(0, 0, w, h);

    // Secondary accent glow
    const orbGrad2 = ctx.createRadialGradient(w * 0.16, h * 0.78 - pulse * 0.6, 10, w * 0.16, h * 0.78 - pulse * 0.6, w * 0.36);
    orbGrad2.addColorStop(0, `${th.accent}28`);
    orbGrad2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = orbGrad2;
    ctx.fillRect(0, 0, w, h);

    // Dynamic Visual FX Overlay (16 cinematic/viral modes)
    const activeFx: VisualFxOverlayId = fx ?? (sparkles ? 'sparkles' : 'none');
    drawVisualFxOverlay(ctx, w, h, phase, th.accent, activeFx);

    // Top-left geometric motif
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let gx = 48; gx < 280; gx += 28) {
      for (let gy = 48; gy < 180; gy += 28) {
        ctx.beginPath();
        ctx.arc(gx, gy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const storeBrand = (settings.storeName || 'BuyOne BD').toUpperCase();
    const hotlineVal = settings.whatsappNumber || settings.hotline || '+8801917942662';

    const roundRect = (x: number, y: number, rw: number, rh: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + rw, y, x + rw, y + rh, r);
      ctx.arcTo(x + rw, y + rh, x, y + rh, r);
      ctx.arcTo(x, y + rh, x, y, r);
      ctx.arcTo(x, y, x + rw, y, r);
      ctx.closePath();
    };

    const drawFitImage = (
      img: HTMLImageElement,
      px: number,
      py: number,
      pw: number,
      ph: number,
      zoomFactor = 1,
      xShift = 0,
      yShift = 0
    ) => {
      const scale =
        fitMode === 'contain'
          ? Math.min(pw / img.width, ph / img.height) * 0.92 * zoomFactor
          : Math.max(pw / img.width, ph / img.height) * zoomFactor;
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, px + (pw - dw) / 2 + xShift, py + (ph - dh) / 2 + yShift, dw, dh);
    };

    const drawProductCard = (px: number, py: number, pw: number, ph: number) => {
      const cam = animateFloat || fmt === 'reel'
        ? computeCameraTransform(camMotion, phase, isBeatSync)
        : { x: 0, y: 0, scale: 1, rotate: 0 };
      const cardCx = px + pw / 2;
      const cardCy = py + ph / 2;
      ctx.save();
      ctx.translate(cardCx + cam.x, cardCy + cam.y);
      if (cam.rotate !== 0) ctx.rotate(cam.rotate);
      if (cam.scale !== 1) ctx.scale(cam.scale, cam.scale);
      ctx.translate(-cardCx, -cardCy);

      const cy = py;
      ctx.save();
      if (frame === 'neon_border') {
        ctx.shadowColor = th.accent;
        ctx.shadowBlur = 45;
      } else if (frame === 'floating_glow' || frame === 'glass_card') {
        ctx.shadowColor = 'rgba(0,0,0,0.48)';
        ctx.shadowBlur = 42;
        ctx.shadowOffsetY = 20;
      }
      roundRect(px, cy, pw, ph, frame === 'bold_minimal' ? 12 : 34);
      ctx.fillStyle = frame === 'glass_card' ? 'rgba(255,255,255,0.16)' : th.cardBg;
      ctx.fill();
      ctx.clip();

      if (imgs.length > 0) {
        const count = imgs.length;
        const totalSeg = phase * count;
        const currIdx = Math.floor(totalSeg) % count;
        const nextIdx = (currIdx + 1) % count;
        const localT = totalSeg - Math.floor(totalSeg);
        const currImg = imgs[currIdx];
        const nextImg = imgs[nextIdx];
        const easeT = localT > 0.7 ? (localT - 0.7) / 0.3 : 0;

        const activeTransitionId =
          autoCycle && count > 1
            ? VIDEO_TRANSITIONS_PRO[(Math.max(0, VIDEO_TRANSITIONS_PRO.findIndex((t) => t.id === transition)) + currIdx * 37) % VIDEO_TRANSITIONS_PRO.length]?.id || transition
            : transition;

        try {
          renderProTransition({
            ctx,
            px,
            cy,
            pw,
            ph,
            currImg,
            nextImg,
            hasMultiple: count > 1,
            localT,
            easeT,
            accentColor: th.accent,
            transitionId: activeTransitionId,
            drawFitImage
          });
        } catch {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(px, cy, pw, ph);
        }

        // Shot counter indicator pill for multi-photo reels
        if (count > 1) {
          const barW = Math.min(34, Math.floor((pw - 48) / count));
          for (let sIdx = 0; sIdx < count; sIdx++) {
            roundRect(px + 20 + sIdx * (barW + 6), cy + ph - 18, barW, 5, 3);
            ctx.fillStyle = sIdx === currIdx ? th.accent : 'rgba(15,23,42,0.45)';
            ctx.fill();
          }
        }
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(px, cy, pw, ph);
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold 34px ${fontStack}`;
        ctx.textAlign = 'center';
        ctx.fillText(fallbackTitle.slice(0, 22) || 'Featured Product', px + pw / 2, cy + ph / 2);
        ctx.textAlign = 'left';
      }
      ctx.restore();

      // Frame border overlay for Neon / Glass / Classic
      if (frame === 'neon_border' || frame === 'glass_card') {
        ctx.save();
        roundRect(px, cy, pw, ph, 34);
        ctx.lineWidth = frame === 'neon_border' ? 6 : 3;
        ctx.strokeStyle = frame === 'neon_border' ? th.accent : 'rgba(255,255,255,0.45)';
        ctx.stroke();
        ctx.restore();
      }

      // Discount sticker
      if (discountPct > 0) {
        ctx.save();
        roundRect(px + pw - 190, cy + 20, 168, 58, 16);
        ctx.fillStyle = '#e11d48';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 30px ${fontStack}`;
        ctx.textAlign = 'center';
        ctx.fillText(`-${discountPct}% OFF`, px + pw - 106, cy + 59);
        ctx.restore();
      }

      // Promo Sticker Badge (top-left of card)
      if (sticker && sticker !== 'NONE') {
        ctx.save();
        const badgePulse = animateFloat ? 1 + Math.sin(phase * Math.PI * 4) * 0.035 : 1;
        ctx.translate(px + 20, cy + 20);
        ctx.scale(badgePulse, badgePulse);
        roundRect(0, 0, 230, 50, 14);
        ctx.fillStyle = th.accent;
        ctx.fill();
        ctx.fillStyle = '#09090b';
        ctx.font = `900 22px ${fontStack}`;
        ctx.textAlign = 'center';
        ctx.fillText(sticker, 115, 33);
        ctx.restore();
      }
      ctx.restore();
    };

    const drawWrappedText = (text: string, x: number, y: number, maxW: number, lineHeight: number, maxLines = 3) => {
      const words = text.split(/\s+/);
      let line = '';
      let cy = y;
      let linesDrawn = 0;
      for (let i = 0; i < words.length; i++) {
        const test = line ? `${line} ${words[i]}` : words[i];
        if (ctx.measureText(test).width > maxW && line) {
          ctx.fillText(line, x, cy);
          line = words[i];
          cy += lineHeight;
          linesDrawn++;
          if (linesDrawn >= maxLines - 1) break;
        } else {
          line = test;
        }
      }
      if (line) ctx.fillText(line, x, cy);
      return cy + lineHeight;
    };

    const safePrice = Number(price) || 0;

    if (fmt === 'banner' || fmt === 'landscape') {
      const scaleH = h / 628;
      const scaleW = w / 1200;
      roundRect(64 * scaleW, 54 * scaleH, 270 * scaleW, 46 * scaleH, 22);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fill();
      ctx.fillStyle = th.accent;
      ctx.font = `900 ${Math.round(22 * scaleH)}px ${fontStack}`;
      ctx.fillText(storeBrand, 88 * scaleW, 84 * scaleH);

      const afterTitleY = drawKineticHeadline(
        ctx,
        hl,
        64 * scaleW,
        175 * scaleH,
        580 * scaleW,
        64 * scaleH,
        Math.round(52 * scaleH),
        fontStack,
        'left',
        phase,
        th.accent,
        animateFloat ? txtMotion : 'none',
        txtEffect,
        3
      );

      ctx.fillStyle = 'rgba(226,232,240,0.9)';
      ctx.font = `600 ${Math.round(26 * scaleH)}px ${fontStack}`;
      drawWrappedText(sub, 64 * scaleW, Math.max(afterTitleY + 12, 340 * scaleH), 580 * scaleW, 36 * scaleH, 2);

      ctx.fillStyle = th.accent;
      ctx.font = `900 ${Math.round(60 * scaleH)}px monospace`;
      ctx.fillText(`৳${safePrice.toLocaleString()}`, 64 * scaleW, 488 * scaleH);

      roundRect(64 * scaleW, 514 * scaleH, 270 * scaleW, 64 * scaleH, 18);
      ctx.fillStyle = th.accent;
      ctx.fill();
      ctx.fillStyle = '#09090b';
      ctx.font = `900 ${Math.round(26 * scaleH)}px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(cta, 199 * scaleW, 555 * scaleH);
      ctx.textAlign = 'left';

      if (coupon.trim()) {
        roundRect(354 * scaleW, 514 * scaleH, 250 * scaleW, 64 * scaleH, 18);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${Math.round(22 * scaleH)}px monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(`CODE: ${coupon.trim()}`, 479 * scaleW, 554 * scaleH);
        ctx.textAlign = 'left';
      }

      if (hotlineFooter) {
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.font = `bold ${Math.round(18 * scaleH)}px monospace`;
        ctx.fillText(`Hotline / WhatsApp: ${hotlineVal}`, 64 * scaleW, 608 * scaleH);
      }

      drawProductCard(685 * scaleW, 52 * scaleH, 460 * scaleW, 520 * scaleH);
    } else if (fmt === 'post' || fmt === 'portrait') {
      const yOffset = fmt === 'portrait' ? 85 : 0;
      roundRect(64, 52, 260, 48, 24);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fill();
      ctx.fillStyle = th.accent;
      ctx.font = `900 24px ${fontStack}`;
      ctx.fillText(storeBrand, 92, 85);

      if (coupon.trim()) {
        roundRect(746, 52, 270, 48, 24);
        ctx.fillStyle = th.accent;
        ctx.fill();
        ctx.fillStyle = '#09090b';
        ctx.font = '900 22px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`COUPON: ${coupon.trim()}`, 881, 84);
        ctx.textAlign = 'left';
      }

      drawProductCard(160, 128, 760, fmt === 'portrait' ? 680 : 510);

      drawKineticHeadline(
        ctx,
        hl,
        540,
        725 + yOffset * 2,
        940,
        60,
        52,
        fontStack,
        'center',
        phase,
        th.accent,
        animateFloat ? txtMotion : 'none',
        txtEffect,
        2
      );

      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(226,232,240,0.88)';
      ctx.font = `600 28px ${fontStack}`;
      ctx.fillText(sub.slice(0, 58), 540, 848 + yOffset * 2.1);

      ctx.fillStyle = th.accent;
      ctx.font = '900 72px monospace';
      ctx.fillText(`৳${safePrice.toLocaleString()}`, 320, 966 + yOffset * 2.3);

      roundRect(570, 900 + yOffset * 2.3, 340, 84, 24);
      ctx.fillStyle = th.accent;
      ctx.fill();
      ctx.fillStyle = '#09090b';
      ctx.font = `900 32px ${fontStack}`;
      ctx.fillText(cta, 740, 954 + yOffset * 2.3);

      if (hotlineFooter) {
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.font = 'bold 21px monospace';
        ctx.fillText(`WhatsApp / Call: ${hotlineVal} · 64-District COD`, 540, h - 24);
      }
      ctx.textAlign = 'left';
    } else {
      // 1080 x 1920 Vertical 9:16 Reels
      roundRect(340, 86, 400, 58, 29);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fill();
      ctx.fillStyle = th.accent;
      ctx.font = `900 30px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(storeBrand, 540, 125);

      drawKineticHeadline(
        ctx,
        hl,
        540,
        245,
        920,
        76,
        66,
        fontStack,
        'center',
        phase,
        th.accent,
        animateFloat ? txtMotion : 'none',
        txtEffect,
        3
      );

      drawProductCard(130, 455, 820, 830);

      ctx.fillStyle = 'rgba(226,232,240,0.92)';
      ctx.font = `600 34px ${fontStack}`;
      drawWrappedText(sub, 540, 1365, 920, 46, 2);

      ctx.fillStyle = th.accent;
      ctx.font = '900 96px monospace';
      ctx.fillText(`৳${safePrice.toLocaleString()}`, 540, 1545);

      if (coupon.trim()) {
        roundRect(290, 1590, 500, 62, 18);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 28px monospace';
        ctx.fillText(`USE CODE: ${coupon.trim()}`, 540, 1631);
      }

      const btnScale = 1 + Math.sin(phase * Math.PI * 4) * 0.03;
      const bw = 720 * btnScale;
      const bh = 104 * btnScale;
      roundRect(540 - bw / 2, 1720 - bh / 2, bw, bh, 32);
      ctx.fillStyle = th.accent;
      ctx.fill();
      ctx.fillStyle = '#09090b';
      ctx.font = `900 40px ${fontStack}`;
      ctx.fillText(`${cta} ↑`, 540, 1734);

      if (hotlineFooter) {
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.font = 'bold 26px monospace';
        ctx.fillText(`Order: ${hotlineVal} · Cash On Delivery`, 540, 1848);
      }
      ctx.textAlign = 'left';
    }

    // Optional Viral 0-3s Hook / Trending badge
    if (hookBadge) {
      ctx.save();
      ctx.filter = 'none';
      const pulseB = 1 + Math.sin(phase * Math.PI * 6) * 0.04;
      const bw = fmt === 'reel' ? 236 : 186;
      const bh = fmt === 'reel' ? 48 : 38;
      ctx.translate(w - bw - 26, 26 + bh / 2);
      ctx.scale(pulseB, pulseB);
      roundRect(0, -bh / 2, bw, bh, bh / 2);
      ctx.fillStyle = '#e11d48';
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${fmt === 'reel' ? 22 : 17}px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillText(phase < 0.25 ? '0–3s VIRAL HOOK' : 'TRENDING DEAL', bw / 2, fmt === 'reel' ? 8 : 6);
      ctx.restore();
    }

    // Subtle Brand Watermark badge
    if (watermark) {
      ctx.save();
      ctx.filter = 'none';
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 20px ${fontStack}`;
      ctx.textAlign = 'right';
      ctx.fillText(settings.seoSettings?.canonicalUrl?.replace(/^https?:\/\//, '') || 'm.buyonebd.com', w - 28, h - 22);
      ctx.textAlign = 'left';
      ctx.restore();
    }

    ctx.filter = 'none';

    // Animated bottom timeline progress bar
    if (progressBar) {
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(0, h - 8, w, 8);
      ctx.fillStyle = th.accent;
      ctx.fillRect(0, h - 8, w * (phase || 0.04), 8);
    }
  };

  // Continuous live canvas render loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    const render = (now: number) => {
      const dt = (now - lastTs) / 1000;
      lastTs = now;
      if (isAnimatingPreview || isRecordingReel) {
        const clampedSec = Math.max(5, Math.min(60, Number(videoDurationSec) || 15));
        const baseRate = isRecordingReel ? 1 / clampedSec : selectedPhotos.length > 1 ? 0.14 : 0.24;
        animPhaseRef.current = (animPhaseRef.current + dt * baseRate * motionSpeed) % 1;
      }
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const origP = Number(product?.originalPrice) || 0;
          const currP = Number(product?.price) || 1490;
          const discountPct = origP > currP ? Math.round(((origP - currP) / origP) * 100) : 25;
          drawCreativeFrame(ctx, {
            w: dim.w,
            h: dim.h,
            phase: animPhaseRef.current,
            fmt: format,
            th: theme,
            hl: headline,
            sub: subtext,
            price: currP,
            discountPct,
            cta: ctaText,
            coupon: couponText,
            imgs: loadedImagesRef.current,
            fallbackTitle: product?.title || 'BuyOne BD',
            transition: transitionStyle,
            animateFloat: isAnimatingPreview,
            frame: frameStyle,
            fontFam: fontStyle,
            sticker: stickerBadge,
            fitMode: photoFit,
            sparkles: showSparkles,
            progressBar: showProgressBar,
            hotlineFooter: showHotlineFooter,
            grade: colorGrade,
            autoCycle: autoCycleTransitions,
            watermark: showWatermark,
            camMotion: cameraMotion,
            fx: fxOverlay,
            txtMotion: textMotion,
            txtEffect: textEffect,
            isBeatSync: beatSync,
            hookBadge: showHookBadge
          });
        }
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  });

  const handleUploadPhotos = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const dataUrl = ev.target?.result;
        if (typeof dataUrl === 'string') {
          setSelectedPhotos((prev) => [...prev, dataUrl]);
          registerMediaItem({
            name: file.name,
            url: dataUrl,
            source: 'upload',
            width: 800,
            height: 800,
            sizeKb: Math.max(1, Math.round(file.size / 1024)),
            mimeType: file.type || 'image/png'
          });
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleDownloadPng = (saveToLib = false) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const url = canvas.toDataURL('image/png');
      if (saveToLib) {
        registerMediaItem({
          name: `Creative-${format}-${headline.slice(0, 18)}.png`,
          url,
          source: 'upload',
          width: dim.w,
          height: dim.h,
          sizeKb: Math.round((url.length * 0.75) / 1024),
          mimeType: 'image/png'
        });
        addToast('success', ta('গ্যালারিতে সেভ হয়েছে!', 'Saved to Media Library!'), `${dim.w}×${dim.h}px`);
        return;
      }
      const a = document.createElement('a');
      a.href = url;
      a.download = `buyone-${format}-${Date.now()}.png`;
      a.click();
      addToast('success', ta('ডিজাইন ডাউনলোড সম্পন্ন', 'Creative PNG Downloaded'), `${dim.w}×${dim.h}px`);
    } catch {
      addToast(
        'warning',
        ta('ইমেজ এক্সপোর্ট সমস্যা', 'Export Blocked'),
        ta('বাহ্যিক ছবির CORS সীমাবদ্ধতার কারণে লোকাল ছবি ব্যবহার করুন।', 'External image CORS prevented PNG export. Try uploading a photo.')
      );
    }
  };

  const handlePushCreativeToScheduler = () => {
    const canvas = canvasRef.current;
    let creativeUrl = selectedPhotos[0] || product?.images?.[0] || '';
    try {
      if (canvas) {
        const dataUrl = canvas.toDataURL('image/png');
        registerMediaItem({
          name: `Studio-${format}-${headline.slice(0, 16)}.png`,
          url: dataUrl,
          source: 'upload',
          width: dim.w,
          height: dim.h,
          sizeKb: Math.round((dataUrl.length * 0.75) / 1024),
          mimeType: 'image/png'
        });
        creativeUrl = dataUrl;
      }
    } catch {}

    const targetPlatforms: SocialPlatform[] =
      pushPlatform === 'all' ? ['facebook', 'instagram', 'tiktok', 'youtube'] : ['facebook'];
    const prodUrl = product ? getProductCanonicalUrl(product) : window.location.origin;

    targetPlatforms.forEach((pl, idx) => {
      addSocialPost(
        {
          platform: pl,
          productId: product?.id,
          productTitle: product?.title,
          productUrl: prodUrl,
          title: headline,
          caption: `${headline}\n${subtext}\n\n💰 অফার মূল্য: ৳${(Number(product?.price) || 0).toLocaleString()}\n${couponText ? `🎟️ কুপন কোড: ${couponText}\n` : ''}🚚 সারা বাংলাদেশের ৬৪ জেলায় ক্যাশ অন ডেলিভারি\n👉 অর্ডার লিংক: ${prodUrl}`,
          hashtags: ['#BuyOneBD', '#BangladeshShopping', '#CashOnDelivery', `#${pl}`],
          imageUrl: creativeUrl,
          bannerUrl: creativeUrl,
          scheduledAt: new Date(Date.now() + (idx + 1) * 5 * 60 * 1000).toISOString(),
          status: 'scheduled',
          autoGenerated: true
        },
        { silent: true }
      );
    });
    addToast(
      'success',
      ta('সোশ্যাল অটো-শিডিউলারে যুক্ত হয়েছে!', 'Pushed Creative to Social Scheduler!'),
      pushPlatform === 'all' ? 'Facebook + IG + TikTok + YouTube' : 'Facebook Page Queue'
    );
  };

  const transcodeBlobToUltraMp4 = async (
    rawBlob: Blob,
    targetFmt: CreativeFormat,
    quality: VideoQualityPreset,
    fps: number,
    isAlreadyMp4: boolean
  ): Promise<{ blob: Blob; targetW: number; targetH: number; transcoded: boolean }> => {
    const outRes = getUltraVideoDimensions(targetFmt, quality);
    const params = new URLSearchParams({
      quality,
      fps: String(Math.max(24, Math.min(60, fps || 30))),
      w: String(outRes.w),
      h: String(outRes.h)
    });
    try {
      const resp = await fetch(`/api/admin/creative/convert-mp4?${params.toString()}`, {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': rawBlob.type?.split(';')[0] || 'application/octet-stream' }),
        body: rawBlob
      });
      if (resp.ok && (resp.headers.get('content-type') || '').includes('mp4')) {
        const mp4Blob = await resp.blob();
        if (mp4Blob.size > 1024) {
          return { blob: mp4Blob, targetW: outRes.w, targetH: outRes.h, transcoded: true };
        }
      }
      if (!isAlreadyMp4) {
        const errText = await resp.text().catch(() => '');
        throw new Error(errText || `MP4 conversion failed (${resp.status})`);
      }
      return { blob: new Blob([rawBlob], { type: 'video/mp4' }), targetW: outRes.w, targetH: outRes.h, transcoded: false };
    } catch (err) {
      if (isAlreadyMp4) {
        return { blob: new Blob([rawBlob], { type: 'video/mp4' }), targetW: outRes.w, targetH: outRes.h, transcoded: false };
      }
      throw err;
    }
  };

  const handleDownloadReelVideo = () => {
    const canvas = canvasRef.current;
    if (!canvas || typeof (canvas as any).captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      addToast(
        'warning',
        ta('ব্রাউজার সাপোর্ট নেই', 'Video Export Unsupported'),
        ta('দয়া করে Chrome/Edge ব্যবহার করুন অথবা PNG ডাউনলোড করুন।', 'Use Chrome/Edge for Ultra MP4 export or download PNG.')
      );
      return;
    }

    const safeFps = Math.max(24, Math.min(60, videoFps || 30));
    const qMeta = VIDEO_QUALITY_META[videoQuality];

    setIsAnimatingPreview(true);
    setIsRecordingReel(true);
    setReelProgress(0);
    setReelStageLabel(ta('ক্যাপচার', 'Capturing'));

    setTimeout(() => {
      try {
        const stream = (canvas as any).captureStream(safeFps);
        const picked = pickBestRecorderMime();
        let recorder: MediaRecorder;
        try {
          recorder = new MediaRecorder(stream, {
            mimeType: picked.mimeType,
            videoBitsPerSecond: qMeta.bitrate
          });
        } catch {
          recorder = new MediaRecorder(stream, { videoBitsPerSecond: qMeta.bitrate });
        }
        const chunks: BlobPart[] = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onstop = async () => {
          try {
            const rawBlob = new Blob(chunks, { type: picked.mimeType.split(';')[0] || 'video/webm' });
            setReelStageLabel(ta(`${videoQuality.toUpperCase()} MP4 এনকোডিং...`, `Encoding ${videoQuality.toUpperCase()} MP4...`));
            setReelProgress(98);
            const finalVideo = await transcodeBlobToUltraMp4(rawBlob, format, videoQuality, safeFps, picked.isNativeMp4);
            const url = URL.createObjectURL(finalVideo.blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `buyone-${format}-${videoQuality}-${transitionStyle}-${Date.now()}.mp4`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            setReelProgress(100);
            addToast(
              'success',
              ta('আল্ট্রা MP4 ভিডিও ডাউনলোড সম্পন্ন!', 'Ultra MP4 Video Downloaded!'),
              `${finalVideo.targetW}×${finalVideo.targetH}px · ${safeFps}fps · H.264 MP4`
            );
          } catch (encErr: any) {
            addToast(
              'error',
              ta('MP4 এনকোডিং ব্যর্থ', 'MP4 Encoding Failed'),
              ta('আবার চেষ্টা করুন অথবা 1080p MP4 নির্বাচন করুন।', encErr?.message || 'Could not encode MP4. Try 1080p or check admin login.')
            );
          } finally {
            setIsRecordingReel(false);
            setReelStageLabel('');
          }
        };

        recorder.start(250);
        const startTime = Date.now();
        const durationMs = Math.max(5000, Math.min(60000, videoDurationSec * 1000));
        const interval = setInterval(() => {
          const elapsed = Date.now() - startTime;
          setReelProgress(Math.min(95, Math.round((elapsed / durationMs) * 95)));
          if (elapsed >= durationMs) {
            clearInterval(interval);
            if (recorder.state !== 'inactive') recorder.stop();
          }
        }, 100);
      } catch {
        setIsRecordingReel(false);
        setReelStageLabel('');
        addToast('error', ta('ভিডিও রেন্ডার ব্যর্থ', 'Video Export Failed'), ta('আবার চেষ্টা করুন।', 'Could not record canvas stream.'));
      }
    }, 150);
  };

  // Offscreen Bulk Batch Generator (PNG Images & Ultra Resolution H.264 MP4 Videos)
  const recordOffscreenVideo = (
    offCanvas: HTMLCanvasElement,
    drawTick: (phase: number) => void,
    durationMs: number,
    targetFmt: CreativeFormat,
    quality: VideoQualityPreset,
    fps: number
  ): Promise<{ url: string; targetW: number; targetH: number }> =>
    new Promise((resolve, reject) => {
      if (typeof (offCanvas as any).captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        return reject(new Error('MediaRecorder unsupported'));
      }
      const safeFps = Math.max(24, Math.min(60, fps || 30));
      const qMeta = VIDEO_QUALITY_META[quality];
      const stream = (offCanvas as any).captureStream(safeFps);
      const picked = pickBestRecorderMime();
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, {
          mimeType: picked.mimeType,
          videoBitsPerSecond: qMeta.bitrate
        });
      } catch {
        recorder = new MediaRecorder(stream, { videoBitsPerSecond: qMeta.bitrate });
      }
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        try {
          const rawBlob = new Blob(chunks, { type: picked.mimeType.split(';')[0] || 'video/webm' });
          const finalVideo = await transcodeBlobToUltraMp4(rawBlob, targetFmt, quality, safeFps, picked.isNativeMp4);
          resolve({
            url: URL.createObjectURL(finalVideo.blob),
            targetW: finalVideo.targetW,
            targetH: finalVideo.targetH
          });
        } catch (err) {
          reject(err);
        }
      };
      recorder.start(250);
      const start = performance.now();
      const step = () => {
        const elapsed = performance.now() - start;
        const phase = Math.min(1, elapsed / durationMs);
        drawTick(phase);
        if (elapsed < durationMs) {
          requestAnimationFrame(step);
        } else if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      };
      requestAnimationFrame(step);
    });

  const handleRunBulkGeneration = async (modeType: 'image' | 'video') => {
    const itemsToProcess: { id: string; hl: string; sub: string; price: number; discountPct: number; cta: string; imgUrls: string[] }[] =
      batchMode === 'catalog'
        ? products
            .filter((p) => batchSelectedProductIds.includes(p.id))
            .map((p) => {
              const origP = Number(p.originalPrice) || Number(p.price) || 0;
              const currP = Number(p.price) || 0;
              return {
                id: p.id,
                hl: (p.title || 'OFFER').slice(0, 36).toUpperCase(),
                sub: `${p.brand ? p.brand + ' · ' : ''}Was ৳${origP.toLocaleString()} · Now ৳${currP.toLocaleString()}`,
                price: currP,
                discountPct: origP > currP ? Math.round(((origP - currP) / origP) * 100) : 20,
                cta: ctaText,
                imgUrls: p.images || []
              };
            })
        : manualRows.map((m) => ({
            id: m.id,
            hl: m.headline,
            sub: m.subtext,
            price: m.price,
            discountPct: 20,
            cta: m.ctaText || 'BUY NOW',
            imgUrls: m.imageUrl ? [m.imageUrl] : []
          }));

    if (itemsToProcess.length === 0) {
      addToast(
        'warning',
        ta('কোনো আইটেম নির্বাচিত নয়', 'Select Items First'),
        ta('কমপক্ষে ১টি প্রোডাক্ট বা ম্যানুয়াল রো নির্বাচন করুন।', 'Select at least 1 catalog product or manual row.')
      );
      return;
    }

    setIsBatchRunning(true);
    const outDim = FORMAT_DIMENSIONS[batchFormat];
    const offCanvas = document.createElement('canvas');
    offCanvas.width = outDim.w;
    offCanvas.height = outDim.h;
    const ctx = offCanvas.getContext('2d');
    if (!ctx) {
      setIsBatchRunning(false);
      return;
    }

    const generatedList: GeneratedBatchOutput[] = [];
    for (let i = 0; i < itemsToProcess.length; i++) {
      const item = itemsToProcess[i];
      setBatchProgressText(`${i + 1}/${itemsToProcess.length}: ${item.hl.slice(0, 22)}...`);
      const loaded = (await Promise.all(item.imgUrls.slice(0, 4).map(loadImageSafe))).filter((x): x is HTMLImageElement => Boolean(x));

      if (modeType === 'image') {
        drawCreativeFrame(ctx, {
          w: outDim.w,
          h: outDim.h,
          phase: 0.25,
          fmt: batchFormat,
          th: theme,
          hl: item.hl,
          sub: item.sub,
          price: item.price,
          discountPct: item.discountPct,
          cta: item.cta,
          coupon: couponText,
          imgs: loaded,
          fallbackTitle: item.hl,
          transition: transitionStyle,
          animateFloat: false,
          frame: frameStyle,
          fontFam: fontStyle,
          sticker: stickerBadge,
          fitMode: photoFit,
          sparkles: showSparkles,
          progressBar: false,
          hotlineFooter: showHotlineFooter,
          grade: colorGrade,
          autoCycle: autoCycleTransitions,
          watermark: showWatermark,
          camMotion: cameraMotion,
          fx: fxOverlay,
          txtMotion: textMotion,
          txtEffect: textEffect,
          isBeatSync: beatSync,
          hookBadge: showHookBadge
        });
        try {
          const dataUrl = offCanvas.toDataURL('image/png');
          generatedList.push({
            id: `out-${item.id}-${Date.now()}`,
            title: item.hl,
            type: 'image',
            formatLabel: `${outDim.w}×${outDim.h}`,
            url: dataUrl,
            filename: `buyone-bulk-${item.id}.png`
          });
          if (autoSaveBatchToLibrary) {
            registerMediaItem({
              name: `Bulk-${item.hl.slice(0, 18)}.png`,
              url: dataUrl,
              source: 'upload',
              width: outDim.w,
              height: outDim.h,
              sizeKb: Math.round((dataUrl.length * 0.75) / 1024),
              mimeType: 'image/png'
            });
          }
        } catch {}
      } else {
        try {
          const mp4Out = await recordOffscreenVideo(
            offCanvas,
            (phase) => {
              drawCreativeFrame(ctx, {
                w: outDim.w,
                h: outDim.h,
                phase,
                fmt: batchFormat,
                th: theme,
                hl: item.hl,
                sub: item.sub,
                price: item.price,
                discountPct: item.discountPct,
                cta: item.cta,
                coupon: couponText,
                imgs: loaded,
                fallbackTitle: item.hl,
                transition: transitionStyle,
                animateFloat: true,
                frame: frameStyle,
                fontFam: fontStyle,
                sticker: stickerBadge,
                fitMode: photoFit,
                sparkles: showSparkles,
                progressBar: showProgressBar,
                hotlineFooter: showHotlineFooter,
                grade: colorGrade,
                autoCycle: autoCycleTransitions,
                watermark: showWatermark,
                camMotion: cameraMotion,
                fx: fxOverlay,
                txtMotion: textMotion,
                txtEffect: textEffect,
                isBeatSync: beatSync,
                hookBadge: showHookBadge
              });
            },
            Math.max(5000, Math.min(60000, videoDurationSec * 1000)),
            batchFormat,
            videoQuality,
            videoFps
          );
          generatedList.push({
            id: `vid-${item.id}-${Date.now()}`,
            title: item.hl,
            type: 'video',
            formatLabel: `${mp4Out.targetW}×${mp4Out.targetH} MP4`,
            url: mp4Out.url,
            filename: `buyone-bulk-${item.id}-${videoQuality}.mp4`
          });
        } catch (bulkErr: any) {
          addToast(
            'error',
            ta('বাল্ক MP4 ব্যর্থ', 'Bulk MP4 Failed'),
            bulkErr?.message || ta('অ্যাডমিন লগইন যাচাই করে আবার চেষ্টা করুন।', 'Could not encode MP4 clip.')
          );
        }
      }
    }

    setBatchOutputs((prev) => [...generatedList, ...prev]);
    setIsBatchRunning(false);
    setBatchProgressText('');
    addToast(
      'success',
      ta(`${generatedList.length}টি বাল্ক ক্রিয়েটিভ তৈরি হয়েছে!`, `Generated ${generatedList.length} Bulk Creatives!`),
      modeType === 'image' ? 'PNG Pack Ready' : `${VIDEO_QUALITY_META[videoQuality].shortLabel} Pack Ready`
    );
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 space-y-6">
      {/* Header & Format Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <span>
              {ta(
                `মার্কেটিং ক্রিয়েটিভ স্টুডিও (${TOTAL_TRANSITION_COUNT.toLocaleString()}+ ট্রানজিশন · মোশন · FX · টেক্সট অ্যানিমেশন)`,
                `Pro Marketing Creative Studio (${TOTAL_TRANSITION_COUNT.toLocaleString()}+ Transitions · Motion · FX · Viral Reels)`
              )}
            </span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {ta(
              `${TOTAL_TRANSITION_COUNT.toLocaleString()}টি প্রো ট্রানজিশন (৩০ ক্যাটাগরি), ১২টি ক্যামেরা মোশন, ১৬টি FX ওভারলে, ১৪টি টেক্সট মোশন, ১২টি টেক্সট স্টাইল ও ১-ক্লিক ভাইরাল ব্লুপ্রিন্ট।`,
              `${TOTAL_TRANSITION_COUNT.toLocaleString()} pro transitions (30 categories), 12 camera motions, 16 FX overlays, 14 text motions, 12 text styles, 10 color grades & 1-click viral blueprints.`
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
          {([
            ['banner', 'Banner', Layout],
            ['post', '1:1 Post', ImageIcon],
            ['portrait', '4:5 IG', ImageIcon],
            ['reel', '9:16 Reels', Film],
            ['landscape', '16:9 HD', Film]
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFormat(id)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                format === id
                  ? id === 'reel' || id === 'landscape'
                    ? 'bg-rose-600 text-white'
                    : 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Icon className="w-3 h-3" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Controls */}
        <div className="lg:col-span-5 space-y-3 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">
              {ta('পণ্য নির্বাচন করুন', 'Select Catalog Product')}
            </label>
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} (৳{(Number(p.price) || 0).toLocaleString()})
                </option>
              ))}
            </select>
          </div>

          {/* Multi-Photo Shot List Picker */}
          <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-sky-300">
                {ta(`মাল্টি-ফটো শট লিস্ট (${selectedPhotos.length})`, `Multi-Photo Shot List (${selectedPhotos.length})`)}
              </span>
              <div className="flex items-center gap-1.5">
                <label className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] flex items-center gap-1 cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>{ta('ছবি আপলোড', 'Upload')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handleUploadPhotos(e.target.files);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setShowMediaPicker((v) => !v)}
                  className="px-2.5 py-1 rounded-lg bg-sky-950/70 hover:bg-sky-900 border border-sky-700/60 text-sky-300 font-bold text-[10px] cursor-pointer"
                >
                  {ta('গ্যালারি থেকে নিন', 'From Gallery')}
                </button>
              </div>
            </div>

            {selectedPhotos.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {selectedPhotos.map((src, idx) => (
                  <div key={`${idx}-${src.slice(0, 20)}`} className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-700 shrink-0 group bg-slate-900">
                    {src?.trim() && <img src={src} alt={`Shot ${idx + 1}`} className="w-full h-full object-cover" />}
                    <div className="absolute inset-x-0 bottom-0 bg-black/75 flex items-center justify-between px-1 py-0.5 text-[9px]">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => {
                          if (idx === 0) return;
                          setSelectedPhotos((prev) => {
                            const next = [...prev];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            return next;
                          });
                        }}
                        className="text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowLeft className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedPhotos((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === selectedPhotos.length - 1}
                        onClick={() => {
                          if (idx === selectedPhotos.length - 1) return;
                          setSelectedPhotos((prev) => {
                            const next = [...prev];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            return next;
                          });
                        }}
                        className="text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowRight className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {showMediaPicker && (
              <div className="pt-2 border-t border-slate-800 space-y-1.5">
                <span className="text-[10px] text-slate-400 block">Click photo to add into shot list:</span>
                <div className="grid grid-cols-5 gap-1.5 max-h-28 overflow-y-auto">
                  {mediaLibrary.slice(0, 15).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedPhotos((prev) => [...prev, m.url])}
                      className="aspect-square rounded-lg overflow-hidden border border-slate-700 hover:border-emerald-400 cursor-pointer"
                    >
                      {m.url?.trim() && <img src={m.url} alt={m.name} className="w-full h-full object-cover" />}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 1-Click Viral Hook Blueprints (2026-2036 Trends) */}
          <div className="p-3 rounded-2xl bg-slate-950 border border-rose-500/35 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-rose-300 flex items-center gap-1.5">
                <Wand2 className="w-3.5 h-3.5" />
                <span>{ta('১-ক্লিক ভাইরাল ব্লুপ্রিন্ট (১০ বছরের ট্রেন্ড)', '1-Click Viral Blueprints (Next 10 Years)')}</span>
              </span>
              <button
                type="button"
                onClick={applyRandomViralMix}
                className="px-2.5 py-0.5 rounded-md bg-gradient-to-r from-rose-600 to-amber-500 hover:opacity-95 text-white font-black text-[10px] cursor-pointer"
              >
                {ta('র‍্যান্ডম ভাইরাল মিক্স', 'Random Viral Mix')}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {VIRAL_HOOK_PRESETS.map((bp) => (
                <button
                  key={bp.id}
                  type="button"
                  onClick={() => applyViralBlueprint(bp)}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-400/60 text-slate-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span className="px-1 py-0.2 rounded bg-rose-500/20 text-rose-300 font-mono text-[9px]">{bp.badge}</span>
                  <span>{bp.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Pro Video Transitions (30 Categories + Search + Prev/Next + Auto-Cycle) */}
          <div className="p-3 rounded-2xl bg-slate-950 border border-amber-500/30 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                <Film className="w-3.5 h-3.5" />
                <span>
                  {ta(
                    `${TOTAL_TRANSITION_COUNT.toLocaleString()}টি প্রো ভিডিও ট্রানজিশন (মাল্টি-ফটো ও বাল্ক)`,
                    `${TOTAL_TRANSITION_COUNT.toLocaleString()} Pro Video Transitions (Multi-Photo & Bulk)`
                  )}
                </span>
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => stepTransition(-1)}
                  className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-[10px] cursor-pointer"
                  title="Previous Transition"
                >
                  ◀ Prev
                </button>
                <button
                  type="button"
                  onClick={() => stepTransition(1)}
                  className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-[10px] cursor-pointer"
                  title="Next Transition"
                >
                  Next ▶
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pool = filteredTransitions.length > 0 ? filteredTransitions : VIDEO_TRANSITIONS_PRO;
                    const rand = pool[Math.floor(Math.random() * pool.length)];
                    if (rand) setTransitionStyle(rand.id);
                  }}
                  className="px-2 py-0.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 font-bold text-[10px] cursor-pointer"
                >
                  {ta('র‍্যান্ডম', 'Random')}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={transitionCategory}
                onChange={(e) => setTransitionCategory(e.target.value as 'ALL' | TransitionCategory)}
                className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-200 text-[11px] font-semibold"
              >
                {TRANSITION_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {ta(cat.labelBn, cat.label)}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={transitionSearch}
                onChange={(e) => setTransitionSearch(e.target.value)}
                placeholder={ta(`${TOTAL_TRANSITION_COUNT.toLocaleString()}টি ট্রানজিশন খুঁজুন...`, `Search ${TOTAL_TRANSITION_COUNT.toLocaleString()} transitions...`)}
                className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white placeholder-slate-500 text-[11px]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1">
                  {ta(
                    `সক্রিয় ট্রানজিশন (${filteredTransitions.length}/${TOTAL_TRANSITION_COUNT.toLocaleString()})`,
                    `Active Transition (${filteredTransitions.length}/${TOTAL_TRANSITION_COUNT.toLocaleString()})`
                  )}
                </label>
                <select
                  value={transitionStyle}
                  onChange={(e) => setTransitionStyle(e.target.value as TransitionStyle)}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-amber-300 font-bold"
                >
                  {(filteredTransitions.length > 0 ? filteredTransitions : VIDEO_TRANSITIONS_PRO).slice(0, 400).map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.label}
                    </option>
                  ))}
                </select>
                {filteredTransitions.length > 400 && (
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    Showing top 400 of {filteredTransitions.length}. Pick a category or search to view any of {TOTAL_TRANSITION_COUNT.toLocaleString()}.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1">
                  {ta('কালার থিম (১২টি)', 'Color Theme (12)')}
                </label>
                <select
                  value={useCustomColors ? 'custom' : themeId}
                  onChange={(e) => {
                    if (e.target.value === 'custom') {
                      setUseCustomColors(true);
                    } else {
                      setUseCustomColors(false);
                      setThemeId(e.target.value);
                    }
                  }}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-white font-bold"
                >
                  {CREATIVE_THEMES.map((th) => (
                    <option key={th.id} value={th.id}>
                      {th.label}
                    </option>
                  ))}
                  <option value="custom">Custom Brand Colors…</option>
                </select>
              </div>
            </div>
          </div>

          {/* Quick Theme Swatch Dots + Custom Brand Color Controls */}
          <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                <Palette className="w-3 h-3 text-emerald-400" />
                <span>{ta('কুইক কালার প্যালেট ও কাস্টম কালার:', 'Color Swatches & Custom Picker:')}</span>
              </span>
              <label className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCustomColors}
                  onChange={(e) => setUseCustomColors(e.target.checked)}
                  className="accent-emerald-500 rounded"
                />
                <span>{ta('কাস্টম কালার', 'Custom')}</span>
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {CREATIVE_THEMES.map((th) => (
                <button
                  key={th.id}
                  type="button"
                  title={th.label}
                  onClick={() => {
                    setUseCustomColors(false);
                    setThemeId(th.id);
                    setCustomBgStart(th.bgStart);
                    setCustomBgEnd(th.bgEnd);
                    setCustomAccent(th.accent);
                    setCustomCardBg(th.cardBg);
                  }}
                  className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${
                    !useCustomColors && themeId === th.id ? 'border-white scale-110' : 'border-slate-700 hover:scale-105'
                  }`}
                  style={{ background: `linear-gradient(135deg, ${th.bgStart}, ${th.accent})` }}
                />
              ))}
            </div>

            {useCustomColors && (
              <div className="grid grid-cols-4 gap-2 pt-1">
                <label className="text-[10px] text-slate-400 flex flex-col gap-1">
                  <span>BG Top</span>
                  <input type="color" value={customBgStart} onChange={(e) => setCustomBgStart(e.target.value)} className="w-full h-7 rounded cursor-pointer bg-transparent" />
                </label>
                <label className="text-[10px] text-slate-400 flex flex-col gap-1">
                  <span>BG Bottom</span>
                  <input type="color" value={customBgEnd} onChange={(e) => setCustomBgEnd(e.target.value)} className="w-full h-7 rounded cursor-pointer bg-transparent" />
                </label>
                <label className="text-[10px] text-slate-400 flex flex-col gap-1">
                  <span>Accent</span>
                  <input type="color" value={customAccent} onChange={(e) => setCustomAccent(e.target.value)} className="w-full h-7 rounded cursor-pointer bg-transparent" />
                </label>
                <label className="text-[10px] text-slate-400 flex flex-col gap-1">
                  <span>Card</span>
                  <input type="color" value={customCardBg} onChange={(e) => setCustomCardBg(e.target.value)} className="w-full h-7 rounded cursor-pointer bg-transparent" />
                </label>
              </div>
            )}
          </div>

          {/* Frame, Sticker, Font, Duration & Speed Functions */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">{ta('ফ্রেম স্টাইল', 'Frame Style')}</label>
              <select
                value={frameStyle}
                onChange={(e) => setFrameStyle(e.target.value as FrameStyle)}
                className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white text-[11px]"
              >
                <option value="floating_glow">Floating Glow</option>
                <option value="neon_border">Neon Outline</option>
                <option value="glass_card">Frosted Glass</option>
                <option value="classic">Classic Card</option>
                <option value="bold_minimal">Minimal Sharp</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">{ta('প্রোমো স্টিকার', 'Promo Sticker')}</label>
              <select
                value={stickerBadge}
                onChange={(e) => setStickerBadge(e.target.value as StickerBadge)}
                className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-emerald-300 font-bold text-[11px]"
              >
                {STICKER_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">{ta('ফন্ট স্টাইল', 'Typography')}</label>
              <select
                value={fontStyle}
                onChange={(e) => setFontStyle(e.target.value as FontStyle)}
                className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white text-[11px]"
              >
                <option value="sans">Modern Bold</option>
                <option value="serif">Luxury Serif</option>
                <option value="mono">Tech Mono</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">{ta('ছবি ফিট', 'Photo Fit')}</label>
              <select
                value={photoFit}
                onChange={(e) => setPhotoFit(e.target.value as 'cover' | 'contain')}
                className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-200 text-[11px]"
              >
                <option value="cover">Cover Crop</option>
                <option value="contain">Full Fit</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">{ta('ভিডিও সময়', 'Duration')}</label>
              <select
                value={videoDurationSec}
                onChange={(e) => setVideoDurationSec(Math.max(5, Math.min(60, Number(e.target.value) || 15)))}
                className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-rose-300 font-bold text-[11px]"
              >
                <option value={5}>5s Hook Clip</option>
                <option value={10}>10s Story</option>
                <option value={12}>12s Viral Cut</option>
                <option value={15}>15s Pro Reel</option>
                <option value={18}>18s Dynamic Ad</option>
                <option value={20}>20s Showcase</option>
                <option value={25}>25s Story Promo</option>
                <option value={30}>30s Full Commercial</option>
                <option value={45}>45s Deep Showcase</option>
                <option value={60}>60s YouTube Short</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">{ta('MP4 রেজোলিউশন', 'MP4 Resolution')}</label>
              <select
                value={videoQuality}
                onChange={(e) => setVideoQuality(e.target.value as VideoQualityPreset)}
                className="w-full px-2 py-1.5 bg-slate-950 border border-amber-500/60 rounded-lg text-amber-300 font-bold text-[11px]"
              >
                <option value="1080p">1080p FHD MP4</option>
                <option value="2k">2K QHD MP4</option>
                <option value="4k">4K Ultra HD MP4</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">{ta('ফ্রেম রেট', 'Export FPS')}</label>
              <select
                value={videoFps}
                onChange={(e) => setVideoFps(Number(e.target.value) || 30)}
                className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-emerald-300 font-bold text-[11px]"
              >
                <option value={24}>24 fps Cinema</option>
                <option value={30}>30 fps Standard</option>
                <option value={60}>60 fps Ultra</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">{ta('মোশন স্পিড', 'Speed')}</label>
              <select
                value={motionSpeed}
                onChange={(e) => setMotionSpeed(Number(e.target.value) || 1)}
                className="w-full px-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-sky-300 font-bold text-[11px]"
              >
                <option value={0.6}>0.6x Calm</option>
                <option value={0.8}>0.8x Smooth</option>
                <option value={1}>1.0x Normal</option>
                <option value={1.5}>1.5x Fast</option>
                <option value={2}>2.0x Viral</option>
              </select>
            </div>
          </div>

          {/* Camera Motion, Visual FX Overlay, Text Motion & Text FX */}
          <div className="p-2.5 rounded-xl bg-slate-950 border border-sky-500/30 grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-sky-300 mb-1">
                {ta('ক্যামেরা মোশন (১২)', 'Camera Motion (12)')}
              </label>
              <select
                value={cameraMotion}
                onChange={(e) => setCameraMotion(e.target.value as CameraMotionId)}
                className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white font-semibold text-[11px]"
              >
                {CAMERA_MOTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {ta(m.labelBn, m.label)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-fuchsia-300 mb-1">
                {ta('ভিজ্যুয়াল FX ওভারলে (১৬)', 'FX Overlay (16)')}
              </label>
              <select
                value={fxOverlay}
                onChange={(e) => setFxOverlay(e.target.value as VisualFxOverlayId)}
                className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white font-semibold text-[11px]"
              >
                {VISUAL_FX_OVERLAYS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {ta(f.labelBn, f.label)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-emerald-300 mb-1">
                {ta('টেক্সট মোশন (১৪)', 'Text Motion (14)')}
              </label>
              <select
                value={textMotion}
                onChange={(e) => setTextMotion(e.target.value as TextMotionId)}
                className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white font-semibold text-[11px]"
              >
                {TEXT_MOTIONS.map((tm) => (
                  <option key={tm.id} value={tm.id}>
                    {ta(tm.labelBn, tm.label)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-amber-300 mb-1">
                {ta('টেক্সট স্টাইল / FX (১২)', 'Text Style / FX (12)')}
              </label>
              <select
                value={textEffect}
                onChange={(e) => setTextEffect(e.target.value as TextEffectId)}
                className="w-full px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white font-semibold text-[11px]"
              >
                {TEXT_EFFECTS.map((te) => (
                  <option key={te.id} value={te.id}>
                    {ta(te.labelBn, te.label)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] font-bold text-slate-400 mb-1">
                {ta('কালার গ্রেড ফিল্টার (১০)', 'Color Grade Filter (10)')}
              </label>
              <select
                value={colorGrade}
                onChange={(e) => setColorGrade(e.target.value as ColorGradeId)}
                className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-amber-200 font-semibold text-[11px]"
              >
                {COLOR_GRADE_PRESETS.map((cg) => (
                  <option key={cg.id} value={cg.id}>
                    {cg.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 px-3 py-1.5 mt-auto rounded-lg bg-slate-950 border border-amber-500/30 text-[11px] font-bold text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoCycleTransitions}
                onChange={(e) => setAutoCycleTransitions(e.target.checked)}
                className="accent-amber-500 rounded"
              />
              <span>{ta('প্রতি ছবিতে নতুন ট্রানজিশন', 'Auto-Switch Transition / Photo')}</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-[11px]">
            <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
              <input type="checkbox" checked={showSparkles} onChange={(e) => setShowSparkles(e.target.checked)} className="accent-emerald-500 rounded" />
              <span>{ta('FX ওভারলে', 'FX Layer')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-rose-300 font-bold cursor-pointer">
              <input type="checkbox" checked={beatSync} onChange={(e) => setBeatSync(e.target.checked)} className="accent-rose-500 rounded" />
              <span>{ta('বিট-সিঙ্ক পালস', 'Beat-Sync Pulse')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-amber-300 font-bold cursor-pointer">
              <input type="checkbox" checked={showHookBadge} onChange={(e) => setShowHookBadge(e.target.checked)} className="accent-amber-500 rounded" />
              <span>{ta('৩সে হুক ব্যাজ', '3s Hook Badge')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
              <input type="checkbox" checked={showProgressBar} onChange={(e) => setShowProgressBar(e.target.checked)} className="accent-emerald-500 rounded" />
              <span>{ta('ভিডিও প্রগ্রেস বার', 'Progress Bar')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
              <input type="checkbox" checked={showHotlineFooter} onChange={(e) => setShowHotlineFooter(e.target.checked)} className="accent-emerald-500 rounded" />
              <span>{ta('হটলাইন নম্বর দেখান', 'Hotline Footer')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
              <input type="checkbox" checked={showWatermark} onChange={(e) => setShowWatermark(e.target.checked)} className="accent-emerald-500 rounded" />
              <span>{ta('ডোমেইন ওয়াটারমার্ক', 'Site Watermark')}</span>
            </label>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('হেডলাইন টেক্সট', 'Main Headline')}</label>
            <input
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white font-bold"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('সাব-টেক্সট / অফার লাইন', 'Subtext / Offer Line')}</label>
            <input
              type="text"
              value={subtext}
              onChange={(e) => setSubtext(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-slate-200"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('বাটন CTA টেক্সট', 'CTA Label')}</label>
              <input
                type="text"
                value={ctaText}
                onChange={(e) => setCtaText(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-white font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-400 mb-1">{ta('কুপন কোড (ঐচ্ছিক)', 'Promo Code Badge')}</label>
              <input
                type="text"
                value={couponText}
                onChange={(e) => setCouponText(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-emerald-400 font-mono uppercase"
              />
            </div>
          </div>

          <div className="pt-1 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleDownloadPng(false)}
              className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{ta('PNG ডাউনলোড', 'Download PNG')}</span>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadPng(true)}
              className="px-3 py-2.5 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-xl flex items-center justify-center gap-1 cursor-pointer"
              title="Save PNG into Store Media Library"
            >
              <BookmarkPlus className="w-4 h-4" />
              <span className="hidden sm:inline">Save</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadReelVideo}
              disabled={isRecordingReel}
              className="flex-1 py-2.5 px-3 bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isRecordingReel ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
              <span>
                {isRecordingReel
                  ? `${reelStageLabel || ta('রেন্ডার', 'Rendering')} ${reelProgress}%`
                  : ta(`আল্ট্রা MP4 ভিডিও (${videoDurationSec}s · ${videoQuality.toUpperCase()})`, `Export MP4 (${videoDurationSec}s · ${videoQuality.toUpperCase()})`)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setIsAnimatingPreview(!isAnimatingPreview)}
              className="px-3 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl font-bold flex items-center gap-1 cursor-pointer"
              title="Toggle Live Motion"
            >
              {isAnimatingPreview ? <Square className="w-3.5 h-3.5 text-amber-400" /> : <Play className="w-3.5 h-3.5 text-emerald-400" />}
            </button>
          </div>

          {/* 1-Click Viral Caption & Content Generator */}
          <div className="p-2.5 rounded-xl bg-slate-950 border border-emerald-500/30 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{ta('কন্টেন্ট ক্যাপশন ও হুক জেনারেটর', 'Instant Caption & Hook Generator')}</span>
              </span>
              <div className="flex items-center gap-1">
                {(['facebook', 'instagram', 'tiktok', 'youtube'] as const).map((pl) => (
                  <button
                    key={pl}
                    type="button"
                    onClick={() => setCaptionPlatform(pl)}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase cursor-pointer ${
                      captionPlatform === pl
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {pl === 'facebook' ? 'FB' : pl === 'instagram' ? 'IG' : pl === 'tiktok' ? 'TT' : 'YT'}
                  </button>
                ))}
              </div>
            </div>
            {(() => {
              const pTitle = product?.title || headline;
              const pPrice = Number(product?.price || 0);
              const pOrig = Number(product?.originalPrice || 0);
              const pDisc = pOrig > pPrice ? Math.round(((pOrig - pPrice) / pOrig) * 100) : 0;
              const pUrl = product ? getProductCanonicalUrl(product) : 'https://m.buyonebd.com';
              const hookLine =
                captionPlatform === 'tiktok'
                  ? `STOP SCROLLING! ${headline} — only ৳${pPrice.toLocaleString()}!`
                  : captionPlatform === 'instagram'
                  ? `${headline} ✨ Upgrade your everyday style with ${pTitle}.`
                  : captionPlatform === 'youtube'
                  ? `${pTitle} | ${headline} (${pDisc > 0 ? `${pDisc}% OFF` : 'Best Deal in BD'})`
                  : `${headline} — ${pTitle}${pDisc > 0 ? ` (${pDisc}% OFF!)` : ''}`;
              const videoHookScript = `0-3s Hook: "${hookLine}" → 3-${Math.max(6, videoDurationSec - 4)}s Reveal: Show ${selectedPhotos.length || 1} shot(s) with ${cameraMotion.replace(/_/g, ' ')} + ${fxOverlay.replace(/_/g, ' ')} FX → Final 4s CTA: "${ctaText} at ৳${pPrice.toLocaleString()} (64-District COD)"`;
              const generated = `${hookLine}\n${subtext}\n\nPrice: ৳${pPrice.toLocaleString()}${pOrig > pPrice ? ` (Regular ৳${pOrig.toLocaleString()})` : ''}\n${couponText ? `Promo Code: ${couponText}\n` : ''}Cash on Delivery across all 64 districts in Bangladesh.\nOrder now: ${pUrl}\n\n#BuyOneBD #OnlineShoppingBD #CashOnDelivery #${captionPlatform === 'youtube' ? 'Shorts' : captionPlatform === 'tiktok' ? 'TikTokBD' : captionPlatform === 'instagram' ? 'ReelsBD' : 'BangladeshDeals'}`;
              return (
                <>
                  <div className="px-2.5 py-1.5 rounded-lg bg-amber-950/35 border border-amber-500/30 text-[10px] text-amber-200 leading-relaxed">
                    <span className="font-black uppercase tracking-wide text-amber-300 mr-1">3s Video Hook Script:</span>
                    {videoHookScript}
                  </div>
                  <textarea
                    readOnly
                    value={generated}
                    rows={4}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-[11px] font-mono resize-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(generated).catch(() => {});
                      setCaptionCopied(true);
                      setTimeout(() => setCaptionCopied(false), 2000);
                      addToast('success', ta('ক্যাপশন কপি হয়েছে!', 'Caption Copied!'), captionPlatform.toUpperCase());
                    }}
                    className="w-full py-1.5 px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 font-bold text-[11px] cursor-pointer"
                  >
                    {captionCopied ? 'Copied to Clipboard!' : `Copy ${captionPlatform.toUpperCase()} Caption & Hashtags`}
                  </button>
                </>
              );
            })()}
          </div>

          {/* Direct 1-Click Send to Social Auto-Scheduler */}
          <div className="p-2.5 rounded-xl bg-slate-950 border border-sky-500/35 flex flex-wrap items-center justify-between gap-2">
            <select
              value={pushPlatform}
              onChange={(e) => setPushPlatform(e.target.value as 'facebook' | 'all')}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-sky-300 font-bold text-[11px]"
            >
              <option value="facebook">Facebook Page Queue</option>
              <option value="all">All 4 Platforms (FB+IG+TT+YT)</option>
            </select>
            <button
              type="button"
              onClick={handlePushCreativeToScheduler}
              className="flex-1 py-2 px-3 rounded-lg bg-gradient-to-r from-sky-600 to-indigo-600 hover:opacity-95 text-white font-black text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{ta('সোশ্যাল শিডিউলারে পাঠান', 'Push to Social Auto-Scheduler')}</span>
            </button>
          </div>
        </div>

        {/* Live Canvas Preview */}
        <div className="lg:col-span-7 bg-slate-950 border border-slate-800 rounded-2xl p-4 flex flex-col items-center justify-center min-h-[380px] space-y-3">
          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-emerald-400" />
              <span>{ta(dim.labelBn, dim.labelEn)}</span>
            </span>
            <span className="font-mono text-emerald-400">
              {dim.w} × {dim.h}px · {videoFps}fps · {selectedPhotos.length} shot(s) · {videoDurationSec}s · {(VIDEO_TRANSITIONS_PRO.find((t) => t.id === transitionStyle)?.label || transitionStyle).slice(0, 32)}
            </span>
          </div>
          <canvas
            ref={canvasRef}
            width={dim.w}
            height={dim.h}
            className="max-w-full max-h-[460px] w-auto h-auto rounded-xl border border-slate-800 shadow-2xl object-contain"
          />
          <div className="w-full flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 pt-1 border-t border-slate-900">
            <span className="flex items-center gap-1">
              <Wand2 className="w-3 h-3 text-amber-400" />
              <span>{ta('টিপস: ২+ ছবি যোগ করলে সব ভিডিও ট্রানজিশন অটো চলবে', 'Tip: Add 2+ photos to preview all animated transitions & timeline bar')}</span>
            </span>
            <span className="font-mono text-sky-300">
              {theme.label} · {cameraMotion.replace(/_/g, ' ')} · {fxOverlay.replace(/_/g, ' ')} · {textMotion.replace(/_/g, ' ')}/{textEffect.replace(/_/g, ' ')}
              {beatSync ? ' · Beat' : ''}
            </span>
          </div>
        </div>
      </div>

      {/* BULK IMAGE & VIDEO GENERATOR STUDIO (Catalog Multi-Select & Manual Batch) */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-950 border border-emerald-500/30 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-black text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-400" />
              <span>{ta('বাল্ক ইমেজ ও ভিডিও জেনারেটর (ক্যাটালগ + ম্যানুয়াল)', 'Bulk Image & Pro Video Batch Generator (Catalog & Manual)')}</span>
            </h4>
            <p className="text-[11px] text-slate-400">
              {ta(
                'উপরের নির্বাচিত কালার, ট্রানজিশন ও ফ্রেম স্টাইল অনুযায়ী একসাথে একাধিক পণ্যের PNG পোস্টার ও Ultra H.264 MP4 ভিডিও তৈরি করুন।',
                'Batch-render PNG creatives & Ultra Resolution H.264 MP4 videos using your active transition, theme colors, sticker & frame style.'
              )}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBatchMode('catalog')}
              className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${batchMode === 'catalog' ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-400 border border-slate-800'}`}
            >
              {ta('ক্যাটালগ ব্যাচ', 'Catalog Multi-Select')}
            </button>
            <button
              type="button"
              onClick={() => setBatchMode('manual')}
              className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${batchMode === 'manual' ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-slate-400 border border-slate-800'}`}
            >
              {ta('ম্যানুয়াল ব্যাচ', 'Manual Batch Queue')}
            </button>
          </div>
        </div>

        {batchMode === 'catalog' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setBatchSelectedProductIds(
                      batchSelectedProductIds.length === products.length ? [] : products.map((p) => p.id)
                    )
                  }
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{batchSelectedProductIds.length === products.length ? 'Deselect All' : 'Select All Products'}</span>
                </button>
                <span className="font-mono text-emerald-400 font-bold">{batchSelectedProductIds.length} Selected</span>
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={batchFormat}
                  onChange={(e) => setBatchFormat(e.target.value as CreativeFormat)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-bold"
                >
                  <option value="post">1:1 Square (1080×1080)</option>
                  <option value="portrait">4:5 IG Portrait (1080×1350)</option>
                  <option value="reel">9:16 Reels Video (1080×1920)</option>
                  <option value="landscape">16:9 HD Video (1280×720)</option>
                  <option value="banner">Ad Banner (1200×628)</option>
                </select>
                <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSaveBatchToLibrary}
                    onChange={(e) => setAutoSaveBatchToLibrary(e.target.checked)}
                    className="accent-emerald-500 rounded"
                  />
                  <span>{ta('মিডিয়া গ্যালারিতে সেভ', 'Save PNGs to Library')}</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-44 overflow-y-auto pr-1">
              {products.map((p) => {
                const checked = batchSelectedProductIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className={`p-2 rounded-xl border flex items-center gap-2 cursor-pointer ${
                      checked ? 'bg-emerald-950/40 border-emerald-500/60' : 'bg-slate-900 border-slate-800'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setBatchSelectedProductIds((prev) =>
                          prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                        )
                      }
                      className="accent-emerald-500 rounded"
                    />
                    {p.images?.[0]?.trim() && (
                      <img src={p.images[0]} alt="" className="w-8 h-8 rounded object-cover shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">{p.title}</p>
                      <p className="text-[10px] font-mono text-emerald-400">৳{(Number(p.price) || 0).toLocaleString()}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <input
                type="text"
                value={newManualHeadline}
                onChange={(e) => setNewManualHeadline(e.target.value)}
                placeholder="Headline (e.g. WINTER FLASH DEAL)"
                className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white"
              />
              <input
                type="text"
                value={newManualSubtext}
                onChange={(e) => setNewManualSubtext(e.target.value)}
                placeholder="Subtext"
                className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white"
              />
              <input
                type="number"
                value={newManualPrice}
                onChange={(e) => setNewManualPrice(e.target.value)}
                placeholder="৳ Price"
                className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-emerald-400 font-mono"
              />
              <input
                type="text"
                value={newManualImgUrl}
                onChange={(e) => setNewManualImgUrl(e.target.value)}
                placeholder="Photo URL (or upload)"
                className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newManualHeadline.trim()) return;
                  setManualRows((prev) => [
                    ...prev,
                    {
                      id: `man-${Date.now()}`,
                      headline: newManualHeadline.trim().toUpperCase(),
                      subtext: newManualSubtext.trim() || '64-District COD',
                      price: Math.max(0, Number(newManualPrice) || 990),
                      ctaText: newManualCta.trim() || 'BUY NOW',
                      imageUrl: newManualImgUrl.trim()
                    }
                  ]);
                  setNewManualHeadline('');
                }}
                className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Row</span>
              </button>
            </div>

            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {manualRows.map((row) => (
                <div key={row.id} className="p-2 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex items-center gap-2">
                    {row.imageUrl?.trim() && <img src={row.imageUrl} alt="" className="w-8 h-8 rounded object-cover" />}
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">{row.headline}</p>
                      <p className="text-[10px] text-slate-400 truncate">{row.subtext} · ৳{(Number(row.price) || 0).toLocaleString()}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setManualRows((prev) => prev.filter((x) => x.id !== row.id))}
                    className="p-1.5 rounded bg-rose-950/60 text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={isBatchRunning}
            onClick={() => handleRunBulkGeneration('image')}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ImageIcon className="w-4 h-4" />
            <span>{isBatchRunning ? batchProgressText || 'Generating...' : ta('বাল্ক PNG ইমেজ তৈরি করুন', 'Bulk Generate PNG Images')}</span>
          </button>
          <button
            type="button"
            disabled={isBatchRunning}
            onClick={() => handleRunBulkGeneration('video')}
            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Film className="w-4 h-4" />
            <span>{isBatchRunning ? batchProgressText || 'Rendering...' : ta(`বাল্ক Ultra MP4 (${videoDurationSec}s · ${videoQuality.toUpperCase()})`, `Bulk Generate MP4 (${videoDurationSec}s · ${videoQuality.toUpperCase()})`)}</span>
          </button>
        </div>

        {batchOutputs.length > 0 && (
          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-emerald-300">
                {ta(`তৈরিকৃত বাল্ক অ্যাসেট (${batchOutputs.length})`, `Generated Batch Creatives (${batchOutputs.length})`)}
              </span>
              <button
                type="button"
                onClick={() => setBatchOutputs([])}
                className="text-slate-400 hover:text-rose-400 text-[11px] font-bold cursor-pointer"
              >
                Clear List
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto">
              {batchOutputs.map((out) => (
                <div key={out.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {out.type === 'image' && out.url ? (
                      <img src={out.url} alt="" className="w-10 h-10 rounded object-cover shrink-0 border border-slate-700" />
                    ) : (
                      <div className="w-10 h-10 rounded bg-rose-950/60 border border-rose-700/50 flex items-center justify-center shrink-0">
                        <Film className="w-4 h-4 text-rose-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">{out.title}</p>
                      <p className="text-[10px] font-mono text-slate-400">{out.formatLabel}</p>
                    </div>
                  </div>
                  <a
                    href={out.url}
                    download={out.filename}
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] shrink-0"
                  >
                    Download
                  </a>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* AI Marketing Copy, 15s Reels Script & Hashtag Generator */}
      <AICampaignCopyGenerator
        product={product}
        ta={ta}
        onApplyToCanvas={(hl, sub) => {
          setHeadline(hl);
          setSubtext(sub);
          addToast('success', ta('ক্যানভাসে অ্যাপ্লাই হয়েছে!', 'Applied to Canvas!'), hl);
        }}
      />
    </div>
  );
};

const AICampaignCopyGenerator: React.FC<{
  product?: Product;
  ta: (bn: string, en: string) => string;
  onApplyToCanvas: (headline: string, subtext: string) => void;
}> = ({ product, ta, onApplyToCanvas }) => {
  const [mode, setMode] = useState<'ad_copy' | 'reel_script'>('ad_copy');
  const [isLoading, setIsLoading] = useState(false);
  const [generated, setGenerated] = useState<{ headline: string; body: string; hashtags: string; provider?: string } | null>(null);

  const handleGenerate = async () => {
    if (!product) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/ai/marketing', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          mode,
          productTitle: product.titleBn || product.title,
          price: product.price,
          category: product.categoryBn || product.category
        })
      });
      const data = await res.json().catch(() => ({}));
      if (data?.ok && data.result) {
        setGenerated({ ...data.result, provider: data.provider });
      }
    } catch {
      // Fallback handled cleanly
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-400" />
          <span className="font-black text-white">
            {ta('AI ফেসবুক অ্যাড কপি ও রিলস স্ক্রিপ্ট জেনারেটর', 'AI Facebook Ad Copy & 15s Reels Script Generator')}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMode('ad_copy')}
            className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${mode === 'ad_copy' ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'}`}
          >
            {ta('অ্যাড কপি', 'Facebook Ad')}
          </button>
          <button
            type="button"
            onClick={() => setMode('reel_script')}
            className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${mode === 'reel_script' ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-300'}`}
          >
            {ta('১৫-সেকেন্ড রিলস স্ক্রিপ্ট', '15s Reels Script')}
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isLoading || !product}
            className="px-3.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-black cursor-pointer disabled:opacity-60"
          >
            {isLoading ? ta('লিখছে...', 'Generating...') : ta('✨ AI দিয়ে লিখুন', '✨ Generate AI Copy')}
          </button>
        </div>
      </div>

      {generated && (
        <div className="p-3.5 rounded-xl bg-slate-900 border border-emerald-500/30 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-black text-emerald-300">{generated.headline}</span>
            <button
              type="button"
              onClick={() => onApplyToCanvas(generated.headline, generated.body.slice(0, 72))}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[10px] cursor-pointer shrink-0"
            >
              {ta('ব্যানারে বসান', 'Apply to Canvas')}
            </button>
          </div>
          <p className="text-slate-200 whitespace-pre-line leading-relaxed">{generated.body}</p>
          <p className="text-[11px] font-mono text-sky-400">{generated.hashtags}</p>
        </div>
      )}
    </div>
  );
};
