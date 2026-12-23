import React, { useState, useRef, useEffect } from 'react';
import {
  MessageCircle,
  X,
  Send,
  CheckCheck,
  PhoneCall,
  PhoneOff,
  ArrowUpRight,
  ShoppingBag,
  ShoppingCart,
  Truck,
  HelpCircle,
  Volume2,
  VolumeX,
  MessageSquareText,
  Copy,
  Check,
  Link2,
  ClipboardList,
  Mic,
  MicOff,
  Eye,
  Package,
  RotateCcw,
  Tag,
  Calculator,
  Sparkles,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { audioEngine } from '../../utils/soundEffects';
import {
  preloadStudioTts,
  speakClearText,
  stopAllVoicePlayback,
  unlockVoiceAudio
} from '../../utils/voiceAudio';
import { DEFAULT_SHOP_ASSISTANT_AVATAR } from '../../assets/defaultAssets';
import { Order, Product } from '../../types';

interface ShopAssistantRecommendedProduct {
  id: string;
  title: string;
  titleBn: string;
  price: number;
  originalPrice?: number;
  stock: number;
  image?: string;
  category?: string;
  categoryBn?: string;
  freeShipping?: boolean;
}

interface ShopAssistantMatchedOrder {
  id: string;
  status: string;
  statusLabelBn: string;
  statusLabelEn: string;
  total: number;
  itemsSummary?: string;
  courierProvider?: string;
  trackingCode?: string;
}

interface ShopAssistantMatchedCoupon {
  code: string;
  discountTextBn: string;
  discountTextEn: string;
  minOrder?: number;
}

interface ShopAssistantMessage {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  spokenText?: string;
  time: string;
  products?: ShopAssistantRecommendedProduct[];
  matchedOrder?: ShopAssistantMatchedOrder;
  matchedCoupon?: ShopAssistantMatchedCoupon;
  quickFollowUps?: string[];
}

const SHOP_ASSISTANT_GREETING_BN =
  'আসসালামু আলাইকুম! বাইওয়ান বিডি থেকে আমি সুমনা বলছি, আপনাকে কীভাবে সাহায্য করতে পারি?';
const SHOP_ASSISTANT_GREETING_EN =
  'Hello! This is Sumana from BuyOne BD. How can I help you today?';

const SMART_BD_GIRL_STYLE =
  'Smart, warm, smiling 23-year-old Bangladeshi woman in Dhaka speaking fluent native Bengali with crystal-clear pronunciation, crisp consonants, gentle natural pauses, and close-mic studio clarity.';

export const WhatsAppAgentModal: React.FC = () => {
  const {
    isWhatsAppOpen,
    setIsWhatsAppOpen,
    settings,
    orders,
    visibleStoreProducts: products,
    cart,
    setIsCartOpen,
    openPartnerPortal,
    openOneClickCheckout,
    setTrackingSearchQuery,
    setActiveView,
    navigateToPath,
    setIsSpinOpen,
    initiateCustomerBrowserCall,
    supportChats,
    activeChatSessionId,
    selectedProductForPage,
    sendCustomerChatMessage,
    toggleChatManualMode,
    requestDirectDeskSupport,
    openProductPage,
    addToCart,
    aiConfirmOrderByCustomer,
    goHome,
    openAllProductsPage,
    executeAIAgentCommand,
    whatsappProductDraft,
    setWhatsappProductDraft,
    buildProductWhatsAppUrl,
    sendCustomerWhatsAppInquiry,
    submitChatInquiry,
    getPartnerPriceInfo,
    addToast,
    customerProfile,
    lang,
    t
  } = useStore();

  const [activeTab, setActiveTab] = useState<'chat' | 'whatsapp' | 'call'>('call');
  const [inputMessage, setInputMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [unreadReplyCount, setUnreadReplyCount] = useState(0);
  const [callerName, setCallerName] = useState(customerProfile?.name || '');
  const [callerPhone, setCallerPhone] = useState(customerProfile?.phone || '');
  const [waName, setWaName] = useState(customerProfile?.name || '');
  const [waPhone, setWaPhone] = useState(customerProfile?.phone || '');
  const [waMessage, setWaMessage] = useState('');
  const [isSendingWaInquiry, setIsSendingWaInquiry] = useState(false);
  const [waSentReceipt, setWaSentReceipt] = useState(false);
  const [copiedProductUrl, setCopiedProductUrl] = useState(false);
  const [copiedCouponCode, setCopiedCouponCode] = useState<string | null>(null);
  const [showDeliveryEstimator, setShowDeliveryEstimator] = useState(false);
  const [estimatorZone, setEstimatorZone] = useState<'dhakaInside' | 'dhakaSub' | 'dhakaOutside'>('dhakaInside');
  const [showInquiryForm, setShowInquiryForm] = useState(false);
  const [leadName, setLeadName] = useState(customerProfile?.name || '');
  const [leadCountryCode, setLeadCountryCode] = useState('+880');
  const [leadPhone, setLeadPhone] = useState(customerProfile?.phone || '');
  const [leadQuery, setLeadQuery] = useState('');
  const [isSubmittingLead, setIsSubmittingLead] = useState(false);
  const [leadSubmittedOk, setLeadSubmittedOk] = useState(false);
  const [leadError, setLeadError] = useState('');

  // Voice AI Shop Assistant state
  const [assistantMessages, setAssistantMessages] = useState<ShopAssistantMessage[]>(() => [
    {
      id: 'assist-welcome',
      role: 'assistant',
      text: lang === 'bn' ? SHOP_ASSISTANT_GREETING_BN : SHOP_ASSISTANT_GREETING_EN,
      spokenText: lang === 'bn' ? SHOP_ASSISTANT_GREETING_BN : SHOP_ASSISTANT_GREETING_EN,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      quickFollowUps:
        lang === 'bn'
          ? ['আজকের সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?', 'ডিসকাউন্ট ও কুপন আছে?']
          : ["Show today's best products", 'What is the delivery charge?', 'Any discounts or coupons?']
    }
  ]);
  const [assistantInput, setAssistantInput] = useState('');
  const [isAssistantThinking, setIsAssistantThinking] = useState(false);
  const [isAssistantSpeaking, setIsAssistantSpeaking] = useState(false);
  const [isAssistantListening, setIsAssistantListening] = useState(false);
  const [assistantSpeakerOn, setAssistantSpeakerOn] = useState(true);
  const [autoListenHandsFree, setAutoListenHandsFree] = useState(true);
  const [assistantVoiceLang, setAssistantVoiceLang] = useState<'bn-BD' | 'en-US'>(
    lang === 'en' ? 'en-US' : 'bn-BD'
  );
  useEffect(() => {
    setAssistantVoiceLang(lang === 'en' ? 'en-US' : 'bn-BD');
    setAssistantMessages((prev) =>
      prev.map((m) =>
        m.id === 'assist-welcome'
          ? {
              ...m,
              text: lang === 'bn' ? SHOP_ASSISTANT_GREETING_BN : SHOP_ASSISTANT_GREETING_EN,
              spokenText: lang === 'bn' ? SHOP_ASSISTANT_GREETING_BN : SHOP_ASSISTANT_GREETING_EN,
              quickFollowUps:
                lang === 'bn'
                  ? ['আজকের সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?', 'ডিসকাউন্ট ও কুপন আছে?']
                  : ["Show today's best products", 'What is the delivery charge?', 'Any discounts or coupons?']
            }
          : m
      )
    );
  }, [lang]);
  const [showDirectCallOptions, setShowDirectCallOptions] = useState(false);
  const [assistantCallPhase, setAssistantCallPhase] = useState<'idle' | 'ringing' | 'connected' | 'ended'>('idle');
  const [assistantCallSeconds, setAssistantCallSeconds] = useState(0);
  const [assistantMicHint, setAssistantMicHint] = useState('');
  const micHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const leadNameRef = useRef<HTMLInputElement>(null);
  const leadPhoneRef = useRef<HTMLInputElement>(null);
  const leadQueryRef = useRef<HTMLTextAreaElement>(null);
  const chatInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const assistantEndRef = useRef<HTMLDivElement>(null);
  const assistantRecognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCaptureCtxRef = useRef<AudioContext | null>(null);
  const silenceCheckTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const suppressMicTranscribeRef = useRef<boolean>(false);
  const assistantSpeakerRef = useRef<boolean>(true);
  assistantSpeakerRef.current = assistantSpeakerOn;
  const autoListenRef = useRef<boolean>(true);
  autoListenRef.current = autoListenHandsFree;
  const isAssistantBusyRef = useRef<boolean>(false);
  const assistantMessagesRef = useRef<ShopAssistantMessage[]>(assistantMessages);
  assistantMessagesRef.current = assistantMessages;
  const isWhatsAppOpenRef = useRef<boolean>(isWhatsAppOpen);
  isWhatsAppOpenRef.current = isWhatsAppOpen;
  const activeTabRef = useRef<'chat' | 'whatsapp' | 'call'>(activeTab);
  activeTabRef.current = activeTab;
  const assistantCallPhaseRef = useRef<'idle' | 'ringing' | 'connected' | 'ended'>(assistantCallPhase);
  assistantCallPhaseRef.current = assistantCallPhase;
  const hasGreetedAssistantRef = useRef<boolean>(false);
  const prevNonCustomerCountRef = useRef<number>(0);
  const callAnswerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callElapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const assistantAvatar =
    settings.aiCallSettings?.assistantAvatarUrl?.trim() || DEFAULT_SHOP_ASSISTANT_AVATAR;
  const assistantDisplayName =
    settings.aiCallSettings?.agentName?.trim() || t('সুহানা · শপ অ্যাসিস্ট্যান্ট', 'Suhana · Shop Assistant');

  const assistantFemaleVoice = (() => {
    const chosen = settings.aiCallSettings?.voiceName;
    if (chosen === 'Aoede' || chosen === 'Kore' || chosen === 'Zephyr') return chosen;
    return 'Aoede';
  })();

  useEffect(() => {
    if (customerProfile?.name) {
      setCallerName((prev) => prev || customerProfile.name);
      setWaName((prev) => prev || customerProfile.name);
      setLeadName((prev) => prev || customerProfile.name);
    }
    if (customerProfile?.phone) {
      setCallerPhone((prev) => prev || customerProfile.phone);
      setWaPhone((prev) => prev || customerProfile.phone);
      setLeadPhone((prev) => prev || customerProfile.phone);
    }
  }, [customerProfile?.name, customerProfile?.phone]);

  const handleLeadInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingLead) return;
    setLeadError('');
    if (!leadName.trim()) {
      setLeadError(t('অনুগ্রহ করে আপনার নাম লিখুন।', 'Please enter your name.'));
      leadNameRef.current?.focus();
      return;
    }
    if (leadPhone.replace(/[^\d]/g, '').length < 6) {
      setLeadError(t('অনুগ্রহ করে সঠিক মোবাইল নম্বর লিখুন।', 'Please enter a valid mobile number.'));
      leadPhoneRef.current?.focus();
      return;
    }
    if (!leadQuery.trim()) {
      setLeadError(t('অনুগ্রহ করে আপনার প্রশ্নটি লিখুন।', 'Please write your question or query.'));
      leadQueryRef.current?.focus();
      return;
    }
    setIsSubmittingLead(true);
    try {
      const attachedProduct = whatsappProductDraft?.product;
      const res = await submitChatInquiry({
        name: leadName.trim(),
        countryCode: leadCountryCode,
        phone: leadPhone.trim(),
        query: leadQuery.trim(),
        productId: attachedProduct?.id,
        productTitle: attachedProduct ? (lang === 'bn' ? attachedProduct.titleBn || attachedProduct.title : attachedProduct.title) : undefined,
        productUrl: whatsappProductDraft?.productUrl
      });
      if (res.success) {
        setLeadSubmittedOk(true);
        setWaName(leadName.trim());
        setWaPhone(`${leadCountryCode}${leadPhone.trim().replace(/^0+/, '')}`);
      } else {
        setLeadError(res.error || t('বার্তা পাঠানো যায়নি, আবার চেষ্টা করুন।', 'Could not send inquiry. Please try again.'));
      }
    } catch {
      setLeadError(t('সার্ভারে সংযোগ ব্যর্থ হয়েছে।', 'Connection failed. Please try again.'));
    } finally {
      setIsSubmittingLead(false);
    }
  };

  // Automatically open WhatsApp tab and prefill product details + URL when opened from a product page
  useEffect(() => {
    if (isWhatsAppOpen && whatsappProductDraft) {
      setActiveTab('whatsapp');
      setWaSentReceipt(false);
      const { product, variantText, quantity = 1, productUrl } = whatsappProductDraft;
      const pricing = getPartnerPriceInfo(product, quantity);
      const titleText = lang === 'bn' ? product.titleBn || product.title : product.title;
      const prefilled =
        whatsappProductDraft.customMessage ||
        (lang === 'bn'
          ? `আসসালামু আলাইকুম! আমি এই পণ্যটি সম্পর্কে জানতে চাই:\nপণ্য: ${titleText}\nমূল্য: ৳${pricing.unitPrice}${variantText ? `\nভ্যারিয়েন্ট: ${variantText}` : ''}${quantity > 1 ? `\nপরিমাণ: ${quantity} টি` : ''}\nলিংক: ${productUrl}`
          : `Assalamu Alaikum! I would like to inquire about this product:\nProduct: ${titleText}\nPrice: ৳${pricing.unitPrice}${variantText ? `\nVariant: ${variantText}` : ''}${quantity > 1 ? `\nQty: ${quantity}` : ''}\nProduct URL: ${productUrl}`);
      setWaMessage(prefilled);
    }
  }, [isWhatsAppOpen, whatsappProductDraft, lang]);

  const currentSession = supportChats.find((s) => s.id === activeChatSessionId) || null;
  const sessionMessages = currentSession?.messages || [];

  useEffect(() => {
    const nonCustCount = sessionMessages.filter((m) => m.sender !== 'customer').length;
    if (isWhatsAppOpen) {
      setUnreadReplyCount(0);
    } else if (nonCustCount > prevNonCustomerCountRef.current) {
      setUnreadReplyCount((prev) => prev + (nonCustCount - prevNonCustomerCountRef.current));
    }
    prevNonCustomerCountRef.current = nonCustCount;
  }, [sessionMessages.length, isWhatsAppOpen]);

  useEffect(() => {
    if (
      isWhatsAppOpen &&
      activeTab === 'chat' &&
      !showInquiryForm &&
      typeof window !== 'undefined' &&
      window.innerWidth >= 640
    ) {
      setTimeout(() => chatInputRef.current?.focus(), 80);
    }
  }, [isWhatsAppOpen, activeTab, showInquiryForm]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [sessionMessages.length, isSending, activeTab]);

  useEffect(() => {
    if (activeTab === 'call') {
      assistantEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [assistantMessages.length, isAssistantThinking, activeTab]);

  const clearAssistantCallTimers = () => {
    if (callAnswerTimerRef.current) {
      clearTimeout(callAnswerTimerRef.current);
      callAnswerTimerRef.current = null;
    }
    if (callElapsedTimerRef.current) {
      clearInterval(callElapsedTimerRef.current);
      callElapsedTimerRef.current = null;
    }
    audioEngine.stopPhoneRingtone();
  };

  const releaseMicHardware = () => {
    if (silenceCheckTimerRef.current) {
      clearInterval(silenceCheckTimerRef.current);
      silenceCheckTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      } catch {}
      mediaStreamRef.current = null;
    }
    if (audioCaptureCtxRef.current) {
      try {
        audioCaptureCtxRef.current.close().catch(() => {});
      } catch {}
      audioCaptureCtxRef.current = null;
    }
  };

  const stopAssistantMic = (discardPendingRecording = true) => {
    suppressMicTranscribeRef.current = discardPendingRecording;
    try {
      assistantRecognitionRef.current?.stop();
    } catch {}
    assistantRecognitionRef.current = null;

    if (mediaRecorderRef.current) {
      try {
        if (mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {}
      if (discardPendingRecording) {
        mediaRecorderRef.current = null;
      }
    }
    if (discardPendingRecording) {
      releaseMicHardware();
    }
    setIsAssistantListening(false);
  };

  const resolvedAssistantTone = settings.aiCallSettings?.humanTone?.trim()
    ? `${settings.aiCallSettings.humanTone.trim()} — ${SMART_BD_GIRL_STYLE}`
    : SMART_BD_GIRL_STYLE;

  useEffect(() => {
    if (!isWhatsAppOpen) {
      hasGreetedAssistantRef.current = false;
      clearAssistantCallTimers();
      assistantCallPhaseRef.current = 'idle';
      setAssistantCallPhase('idle');
      setAssistantCallSeconds(0);
      stopAssistantMic(true);
      stopAllVoicePlayback();
      setIsAssistantSpeaking(false);
    }
    if (isWhatsAppOpen) {
      // Pre-warm crystal-clear active & Bangla greeting studio WAVs immediately for instant call pickup
      const activeIsEn = lang === 'en';
      void preloadStudioTts(activeIsEn ? SHOP_ASSISTANT_GREETING_EN : SHOP_ASSISTANT_GREETING_BN, {
        voice: assistantFemaleVoice,
        style: resolvedAssistantTone,
        lang: activeIsEn ? 'en' : 'bn'
      });
      if (activeIsEn) {
        setTimeout(() => {
          void preloadStudioTts(SHOP_ASSISTANT_GREETING_BN, {
            voice: assistantFemaleVoice,
            style: resolvedAssistantTone,
            lang: 'bn'
          });
        }, 400);
      }
    }
    return () => {
      clearAssistantCallTimers();
      stopAssistantMic(true);
      if (micHintTimerRef.current) clearTimeout(micHintTimerRef.current);
    };
  }, [isWhatsAppOpen]);

  const speakAssistantVoice = async (
    text: string,
    allowAutoListenAfter = false,
    preloadedAudioUrl?: string | null
  ) => {
    if (!assistantSpeakerRef.current || !text.trim()) return;
    stopAssistantMic(true);
    setIsAssistantSpeaking(true);
    try {
      const isEn = !/[\u0980-\u09FF]/.test(text) && lang === 'en';
      await speakClearText(text, {
        voice: assistantFemaleVoice,
        style: resolvedAssistantTone,
        speed: 1.0,
        lang: isEn ? 'en' : 'bn',
        preferStudioTts: true,
        fastStartMs: 6500,
        preloadedAudioUrl,
        onStart: () => setIsAssistantSpeaking(true),
        onEnd: () => {
          setIsAssistantSpeaking(false);
          if (
            allowAutoListenAfter &&
            autoListenRef.current &&
            assistantSpeakerRef.current &&
            isWhatsAppOpenRef.current &&
            activeTabRef.current === 'call' &&
            assistantCallPhaseRef.current === 'connected'
          ) {
            setTimeout(() => {
              if (
                isWhatsAppOpenRef.current &&
                activeTabRef.current === 'call' &&
                assistantCallPhaseRef.current === 'connected'
              ) {
                void startAssistantMicListening();
              }
            }, 220);
          }
        }
      });
    } catch {
      setIsAssistantSpeaking(false);
    }
  };

  const executeReturnedAssistantAction = (action: any) => {
    if (!action || typeof action !== 'object' || !action.type || action.type === 'none') return;
    const type = String(action.type);
    const prod = action.productId ? products.find((p) => p.id === String(action.productId)) : undefined;

    if (type === 'add_to_cart' && prod) {
      addToCart(prod, Math.max(1, Number(action.quantity) || 1));
      addToast('success', t('কার্টে যোগ করা হয়েছে!', 'Added to Cart!'), lang === 'bn' ? prod.titleBn || prod.title : prod.title);
    } else if (type === 'open_checkout' && prod) {
      openOneClickCheckout(prod);
    } else if (type === 'open_cart') {
      setIsWhatsAppOpen(false);
      setIsCartOpen(true);
    } else if (type === 'open_product' && prod) {
      openProductPage(prod);
      setIsWhatsAppOpen(false);
    } else if (type === 'open_tracking') {
      if (action.orderId) setTrackingSearchQuery(String(action.orderId));
      setActiveView('tracking');
      navigateToPath('/tracking');
      setIsWhatsAppOpen(false);
    } else if (type === 'open_all_products') {
      goHome();
      openAllProductsPage();
      setIsWhatsAppOpen(false);
    } else if (type === 'open_reseller') {
      setIsWhatsAppOpen(false);
      openPartnerPortal('reseller');
    } else if (type === 'open_spin') {
      setIsWhatsAppOpen(false);
      setIsSpinOpen(true);
    } else if (type === 'copy_coupon' && action.couponCode) {
      const code = String(action.couponCode).trim().toUpperCase();
      navigator.clipboard?.writeText(code).catch(() => {});
      setCopiedCouponCode(code);
      addToast('success', t('কুপন কোড কপি হয়েছে!', 'Coupon Code Copied!'), code);
    }
  };

  const showQuietMicHint = (msg: string) => {
    if (micHintTimerRef.current) clearTimeout(micHintTimerRef.current);
    setAssistantMicHint(msg);
    micHintTimerRef.current = setTimeout(() => {
      setAssistantMicHint('');
    }, 3500);
  };

  const buildLocalClientAssistantReply = (rawQuery: string) => {
    const q = rawQuery.trim().toLowerCase();
    const askEn = lang === 'en' && !/[\u0980-\u09FF]/.test(rawQuery);
    const storeName = settings.storeName || 'BuyOne BD';
    const hotline = settings.hotline || '+8801917942662';
    const dhakaIn = Number(settings.deliveryFees?.dhakaInside ?? 70);
    const dhakaSub = Number(settings.deliveryFees?.dhakaSub ?? 100);
    const dhakaOut = Number(settings.deliveryFees?.dhakaOutside ?? 130);
    const freeCfg = settings.organicMarketing?.freeShippingBar;
    const promoPopup = settings.organicMarketing?.promoPopup;
    const activeCoupons = (settings.promoCoupons || []).filter((c) => c && c.active !== false);

    const primaryCoupon = promoPopup?.couponCode
      ? {
          code: String(promoPopup.couponCode).trim().toUpperCase(),
          discountTextBn: `৳${promoPopup.discountAmount || 100} তাৎক্ষণিক ডিসকাউন্ট`,
          discountTextEn: `৳${promoPopup.discountAmount || 100} Instant Discount`,
          minOrder: Number(promoPopup.minOrder || 0)
        }
      : activeCoupons[0]
      ? {
          code: String(activeCoupons[0].code).trim().toUpperCase(),
          discountTextBn:
            activeCoupons[0].discountType === 'free_shipping'
              ? 'ফ্রি ডেলিভারি কুপন'
              : activeCoupons[0].discountType === 'percent'
              ? `${activeCoupons[0].value}% স্পেশাল ছাড়`
              : `৳${activeCoupons[0].value} ডিসকাউন্ট`,
          discountTextEn:
            activeCoupons[0].discountType === 'free_shipping'
              ? 'Free Shipping Coupon'
              : activeCoupons[0].discountType === 'percent'
              ? `${activeCoupons[0].value}% OFF`
              : `৳${activeCoupons[0].value} OFF`,
          minOrder: Number(activeCoupons[0].minOrder || 0)
        }
      : {
          code: 'WELCOME100',
          discountTextBn: '৳১০০ তাৎক্ষণিক ডিসকাউন্ট',
          discountTextEn: '৳100 Instant Discount',
          minOrder: 0
        };

    const toCard = (p: Product): ShopAssistantRecommendedProduct => ({
      id: p.id,
      title: p.title,
      titleBn: p.titleBn || p.title,
      price: getPartnerPriceInfo(p, 1).unitPrice,
      originalPrice: p.originalPrice,
      stock: p.stock,
      image: p.images?.[0] || '',
      category: p.category,
      categoryBn: p.categoryBn || p.category,
      freeShipping: p.freeShipping
    });

    // 1. Order tracking match
    const orderIdMatch = rawQuery.match(/\b(BD-\d{3,10})\b/i);
    const phoneInQueryMatch = rawQuery.match(/(?:\+?88)?(01[3-9]\d{8,9})/);
    const isOrderIntent =
      /(অর্ডার\s*ট্র্যাক|অর্ডার\s*অবস্থা|অর্ডার\s*কোথায়|আমার\s*অর্ডার|অর্ডার\s*স্ট্যাটাস|track\s*order|order\s*status|where\s*is\s*my\s*order|tracking)/i.test(
        rawQuery
      ) || Boolean(orderIdMatch);
    if (isOrderIntent) {
      const targetOrderId = orderIdMatch ? orderIdMatch[1].toUpperCase() : '';
      const targetPhoneRaw = phoneInQueryMatch ? phoneInQueryMatch[1] : String(customerProfile?.phone || '').trim();
      const targetDigits = targetPhoneRaw.replace(/[^0-9]/g, '').replace(/^88(?=01)/, '');
      const foundOrd = targetOrderId
        ? orders.find((o) => String(o.id).toUpperCase() === targetOrderId)
        : targetDigits.length >= 10
        ? orders.find((o) => {
            const oDigits = String(o.customer?.phone || '').replace(/[^0-9]/g, '').replace(/^88(?=01)/, '');
            return oDigits.length >= 10 && (oDigits === targetDigits || oDigits.slice(-10) === targetDigits.slice(-10));
          })
        : undefined;

      if (foundOrd) {
        const statusLabels: Record<string, { bn: string; en: string }> = {
          pending: { bn: 'অপেক্ষমাণ (Pending)', en: 'Pending Verification' },
          ai_confirmed: { bn: 'কনফার্ম হয়েছে (Confirmed)', en: 'Confirmed' },
          processing: { bn: 'প্যাকেজিং চলছে (Processing)', en: 'Processing' },
          shipped: { bn: 'কুরিয়ারে পাঠানো হয়েছে (Shipped)', en: 'Shipped' },
          delivered: { bn: 'ডেলিভারি সম্পন্ন (Delivered)', en: 'Delivered' },
          cancelled: { bn: 'বাতিল হয়েছে (Cancelled)', en: 'Cancelled' },
          on_hold: { bn: 'হোল্ডে রয়েছে (On Hold)', en: 'On Hold' }
        };
        const st = statusLabels[foundOrd.status] || { bn: foundOrd.status, en: foundOrd.status };
        const matchedOrder: ShopAssistantMatchedOrder = {
          id: foundOrd.id,
          status: foundOrd.status,
          statusLabelBn: st.bn,
          statusLabelEn: st.en,
          total: Number(foundOrd.pricing?.total || 0),
          itemsSummary:
            foundOrd.items
              ?.slice(0, 2)
              .map((it) => `${(askEn ? it.productTitle : it.productTitleBn || it.productTitle) || 'Item'} ×${it.quantity || 1}`)
              .join(', ') || 'BuyOne BD Order',
          courierProvider: foundOrd.courier?.provider,
          trackingCode: foundOrd.courier?.consignmentId || foundOrd.courier?.trackingCode
        };
        return {
          replyText: askEn
            ? `Order #${matchedOrder.id} is currently ${matchedOrder.statusLabelEn} (Total: ৳${matchedOrder.total.toLocaleString()}).`
            : `আপনার অর্ডার #${matchedOrder.id}-এর বর্তমান অবস্থা: ${matchedOrder.statusLabelBn}। মোট বিল: ৳${matchedOrder.total.toLocaleString()}।`,
          spokenText: askEn
            ? `Your order ${matchedOrder.id} is currently ${matchedOrder.statusLabelEn} for ${matchedOrder.total} taka.`
            : `আপনার অর্ডার ${matchedOrder.id} বর্তমানে ${matchedOrder.statusLabelBn} অবস্থায় আছে, মোট মূল্য ${matchedOrder.total} টাকা।`,
          recommendedProducts: [],
          matchedOrder,
          matchedCoupon: undefined,
          quickFollowUps: askEn ? ['Track page', 'Delivery fees'] : ['ট্র্যাকিং পেজ দেখুন', 'ডেলিভারি চার্জ কত?'],
          assistantAction: null
        };
      }
    }

    // 2. Spin wheel / reseller / cart navigation
    if (/(স্পিন|চাকা|লাকি\s*হুইল|spin|wheel|lucky\s*draw)/i.test(rawQuery)) {
      return {
        replyText: askEn
          ? 'Opening our Lucky Spin & Win wheel for you! Spin to unlock instant discounts and free delivery.'
          : 'আমাদের লাকি স্পিন হুইল ওপেন করছি! স্পিন করে এখনই ডিসকাউন্ট ও ফ্রি ডেলিভারি জিতে নিন।',
        spokenText: askEn
          ? 'Opening the Lucky Spin wheel so you can win instant discounts!'
          : 'আমি আপনার জন্য লাকি স্পিন হুইল ওপেন করে দিচ্ছি!',
        recommendedProducts: [],
        matchedCoupon: primaryCoupon,
        quickFollowUps: askEn ? ['Show top products', 'Delivery charges?'] : ['সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?'],
        assistantAction: { type: 'open_spin' }
      };
    }

    if (/(রিসেলার|অ্যাফিলিয়েট|ব্যবসা|reseller|affiliate|wholesale)/i.test(rawQuery)) {
      return {
        replyText: askEn
          ? 'Our Reseller & Affiliate Portal is open! Join with zero investment and earn on every order.'
          : 'আমাদের রিসেলার ও অ্যাফিলিয়েট পোর্টালে বিনা পুঁজিতে ব্যবসা শুরু করে প্রতিটি অর্ডারে আয় করতে পারবেন!',
        spokenText: askEn
          ? 'Opening the Reseller Portal so you can start earning with zero investment.'
          : 'রিসেলার পোর্টাল খুলে দিচ্ছি, আপনি বিনা পুঁজিতে ব্যবসা শুরু করতে পারবেন।',
        recommendedProducts: [],
        quickFollowUps: askEn ? ['Show products'] : ['সব প্রোডাক্ট দেখাও'],
        assistantAction: { type: 'open_reseller' }
      };
    }

    if (/(আমার\s*কার্ট|কার্ট\s*দেখাও|কার্টে\s*কি|open\s*cart|my\s*cart|view\s*cart)/i.test(rawQuery)) {
      const count = cart.reduce((s, c) => s + c.quantity, 0);
      const sub = cart.reduce((s, c) => s + getPartnerPriceInfo(c.product, c.quantity).unitPrice * c.quantity, 0);
      return {
        replyText: askEn
          ? `Your cart currently has ${count} item(s) totaling ৳${sub.toLocaleString()}.`
          : `আপনার কার্টে এখন ${count}টি পণ্য রয়েছে, মোট মূল্য ৳${sub.toLocaleString()}।`,
        spokenText: askEn
          ? `You have ${count} items in your cart totaling ${sub} taka.`
          : `আপনার কার্টে ${count}টি পণ্য রয়েছে, মোট মূল্য ${sub} টাকা।`,
        recommendedProducts: [],
        quickFollowUps: askEn ? ['Delivery charges?', 'Any coupon?'] : ['ডেলিভারি চার্জ কত?', 'ডিসকাউন্ট কুপন আছে?'],
        assistantAction: count > 0 ? { type: 'open_cart' } : null
      };
    }

    // 3. Budget & keyword product matching
    const bnMap: Record<string, string> = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
    const normQ = q.replace(/[০-৯]/g, (d) => bnMap[d] || d);
    const maxPriceMatch = normQ.match(/(?:under|below|within|max|নিচে|মধ্যে|কম|ভিতরে)\s*(?:৳|tk|bdt|টাকা)?\s*(\d{2,6})|(\d{2,6})\s*(?:৳|tk|bdt|টাকার?)?\s*(?:নিচে|মধ্যে|ভিতরে|কম|under|below)/i);
    const maxBudget = maxPriceMatch ? Number(maxPriceMatch[1] || maxPriceMatch[2]) : 0;

    let matchedProds: Product[] = [];
    if (maxBudget > 0) {
      matchedProds = products
        .filter((p) => Number(p.price) > 0 && Number(p.price) <= maxBudget)
        .sort((a, b) => Number(a.price) - Number(b.price))
        .slice(0, 3);
    } else if (/ফ্রি\s*ডেলিভারি|free\s*shipping|free\s*delivery/i.test(normQ) && /পণ্য|product|item|দেখাও|show/i.test(normQ)) {
      matchedProds = products.filter((p) => p.freeShipping).slice(0, 3);
    } else if (/ফ্ল্যাশ|flash|deal|হট\s*অফার/i.test(normQ)) {
      matchedProds = products.filter((p) => p.isFlashSale || (p.originalPrice && p.originalPrice > p.price)).slice(0, 3);
    } else {
      const tokens = normQ.split(/[\s,?!।]+/).filter((t) => t.length >= 2);
      const aliasRules: [RegExp, string[]][] = [
        [/(স্মার্টওয়াচ|ঘড়ি|watch)/i, ['watch', 'smartwatch', 'ঘড়ি']],
        [/(ইয়ারবাড|হেডফোন|এয়ারপড|earbud|airpod|headphone|tws|neckband)/i, ['earbud', 'airpod', 'tws', 'headphone', 'neckband']],
        [/(লাইট|ল্যাম্প|light|lamp|mosquito|মশা)/i, ['light', 'lamp', 'led', 'mosquito']],
        [/(কিচেন|রান্না|অয়েল|স্প্রে|chopper|oil|kitchen)/i, ['kitchen', 'oil', 'chopper', 'slicer']],
        [/(ফ্যান|fan|cooler)/i, ['fan', 'cooler']],
        [/(ট্রিমার|শেভার|trimmer|shaver)/i, ['trimmer', 'shaver']],
        [/(চার্জার|পাওয়ার|charger|power\s*bank)/i, ['charger', 'power', 'cable']]
      ];
      for (const [rx, terms] of aliasRules) {
        if (rx.test(normQ)) tokens.push(...terms);
      }
      if (tokens.length > 0) {
        matchedProds = products
          .map((p) => {
            const hay = `${p.title} ${p.titleBn} ${p.category} ${p.categoryBn || ''} ${p.brand || ''}`.toLowerCase();
            const hits = tokens.reduce((acc, tk) => (hay.includes(tk) ? acc + 1 : acc), 0);
            return { p, hits };
          })
          .filter((x) => x.hits > 0)
          .sort((a, b) => b.hits - a.hits)
          .slice(0, 3)
          .map((x) => x.p);
      }
    }

    if (matchedProds.length === 0 && selectedProductForPage && /(এই\s*পণ্য|এটা|this\s*product|details|দাম\s*কত)/i.test(normQ)) {
      matchedProds = [selectedProductForPage];
    }

    if (matchedProds.length > 0) {
      const top = matchedProds[0];
      const topTitle = askEn ? top.title : top.titleBn || top.title;
      const topPrice = getPartnerPriceInfo(top, 1).unitPrice;
      const wantsBuy = /(কিনব|অর্ডার\s*করব|চেকআউট|add\s*to\s*cart|buy\s*now|order\s*now)/i.test(normQ);
      return {
        replyText: askEn
          ? `${topTitle} is available for ৳${topPrice.toLocaleString()} (${top.stock > 0 ? 'In Stock' : 'Limited'}). Tap below to view, add to cart, or order in 1 click!`
          : `${topTitle} এখন ৳${topPrice.toLocaleString()} টাকায় স্টকে রয়েছে। নিচের কার্ড থেকে বিস্তারিত দেখুন, কার্টে যোগ করুন অথবা ১-ক্লিকে অর্ডার করুন!`,
        spokenText: askEn
          ? `${topTitle} is available for ${topPrice} taka with cash on delivery across Bangladesh.`
          : `${topTitle} এখন ${topPrice} টাকায় পাওয়া যাচ্ছে। সারা বাংলাদেশে ক্যাশ অন ডেলিভারিতে অর্ডার করতে পারবেন।`,
        recommendedProducts: matchedProds.map(toCard),
        quickFollowUps: askEn ? ['Delivery charges?', 'Discount offers?'] : ['ডেলিভারি চার্জ কত?', 'ডিসকাউন্ট কুপন আছে?'],
        assistantAction: wantsBuy && top.stock > 0 ? { type: 'open_checkout', productId: top.id, quantity: 1 } : null
      };
    }

    // 4. Coupon / discount intent
    if (/(discount|coupon|offer|promo|ছাড়|ডিসকাউন্ট|কুপন|অফার)/i.test(normQ)) {
      return {
        replyText: askEn
          ? `Use coupon code "${primaryCoupon.code}" at checkout for ${primaryCoupon.discountTextEn}!${freeCfg?.enabled ? ` Also enjoy FREE delivery on orders of ৳${freeCfg.thresholdBdt || 1500}+.` : ''}`
          : `চেকআউটে "${primaryCoupon.code}" কুপন কোড ব্যবহার করলে ${primaryCoupon.discountTextBn} পাবেন!`,
        spokenText: askEn
          ? `You can use promo code ${primaryCoupon.code} at checkout for ${primaryCoupon.discountTextEn}!`
          : `আপনি চেকআউটে ${primaryCoupon.code} কুপন কোড ব্যবহার করে ${primaryCoupon.discountTextBn} পেতে পারেন!`,
        recommendedProducts: products.filter((p) => p.isFlashSale).slice(0, 2).map(toCard),
        matchedCoupon: primaryCoupon,
        quickFollowUps: askEn ? ['Show top products', 'Delivery charges?'] : ['সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?'],
        assistantAction: null
      };
    }

    // 5. Delivery, payment & return policies
    if (/(delivery|shipping|courier|charge|fee|ডেলিভারি|চার্জ|কুরিয়ার|খরচ|ভাড়া)/i.test(normQ)) {
      return {
        replyText: askEn
          ? `Delivery fees via Steadfast & Pathao Cash on Delivery: Dhaka City ৳${dhakaIn} (24-48h), Sub-Dhaka ৳${dhakaSub}, Outside Dhaka ৳${dhakaOut} (48-72h).${freeCfg?.enabled ? ` Orders ৳${freeCfg.thresholdBdt || 1500}+ get FREE delivery!` : ''}`
          : `আমাদের ডেলিভারি চার্জ: ঢাকা সিটি ৳${dhakaIn} (২৪-৪৮ ঘণ্টা), সাব-ঢাকা ৳${dhakaSub} এবং সারা বাংলাদেশ ৳${dhakaOut} (৪৮-৭২ ঘণ্টা)। স্টেডফাস্ট ও পাঠাও কুরিয়ারে ক্যাশ অন ডেলিভারি পাবেন।`,
        spokenText: askEn
          ? `Dhaka city delivery is ${dhakaIn} taka and nationwide delivery is ${dhakaOut} taka with Cash on Delivery.`
          : `ঢাকা সিটিতে ডেলিভারি চার্জ ${dhakaIn} টাকা এবং সারাদেশে ${dhakaOut} টাকা, সম্পূর্ণ ক্যাশ অন ডেলিভারিতে অর্ডার করতে পারবেন।`,
        recommendedProducts: products.filter((p) => p.freeShipping).slice(0, 2).map(toCard),
        quickFollowUps: askEn ? ['Show top products', 'Payment methods?'] : ['সেরা প্রোডাক্ট দেখাও', 'পেমেন্ট পদ্ধতি কি কি?'],
        assistantAction: null
      };
    }

    if (/(payment|bkash|nagad|rocket|cod|cash|পেমেন্ট|বিকাশ|নগদ|রকেট|ক্যাশ)/i.test(normQ)) {
      return {
        replyText: askEn
          ? `You can pay via 100% Cash on Delivery nationwide, or bKash / Nagad / Rocket (${hotline}). Plus 7-day easy replacement warranty!`
          : `আপনি সারা বাংলাদেশে ১০০% ক্যাশ অন ডেলিভারি অথবা বিকাশ, নগদ ও রকেটের (${hotline}) মাধ্যমে পেমেন্ট করতে পারবেন। সাথে ৭ দিনের সহজ রিপ্লেসমেন্ট সুবিধা রয়েছে।`,
        spokenText: askEn
          ? `We accept 100 percent Cash on Delivery nationwide as well as bKash, Nagad, and Rocket.`
          : `আপনি সারা দেশে ক্যাশ অন ডেলিভারি অথবা বিকাশ, নগদ ও রকেটের মাধ্যমে পেমেন্ট করতে পারবেন।`,
        recommendedProducts: [],
        quickFollowUps: askEn ? ['Show top products', 'Delivery charges?'] : ['সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?'],
        assistantAction: null
      };
    }

    // 6. General store greeting / catalog showcase
    const showcase = products.slice(0, 3);
    const firstShowTitle = showcase[0] ? (askEn ? showcase[0].title : showcase[0].titleBn || showcase[0].title) : storeName;
    return {
      replyText: askEn
        ? `At ${storeName}, we deliver across all 64 districts via Cash on Delivery (Dhaka ৳${dhakaIn}, Nationwide ৳${dhakaOut}). Ask me any product name, budget, or Order ID—or check out popular items like ${firstShowTitle} below!`
        : `${storeName}-এ স্বাগতম! ঢাকায় ৳${dhakaIn} ও সারাদেশে ৳${dhakaOut} টাকায় ক্যাশ অন ডেলিভারি পাবেন। নিচের জনপ্রিয় পণ্যগুলো দেখুন অথবা যেকোনো পণ্য বা অর্ডার সম্পর্কে জিজ্ঞাসা করুন।`,
      spokenText: askEn
        ? `At ${storeName}, you can ask me about any product, price, or delivery fee, or order directly in one click.`
        : `${storeName}-এ আপনি যেকোনো পণ্যের দাম, স্টক, কুপন বা ডেলিভারি সম্পর্কে আমাকে জিজ্ঞাসা করতে পারেন।`,
      recommendedProducts: showcase.map(toCard),
      quickFollowUps: askEn ? ['Delivery charges?', 'Discount offers?'] : ['ডেলিভারি চার্জ কত?', 'ডিসকাউন্ট ও কুপন আছে?'],
      assistantAction: null
    };
  };

  const askShopAssistant = async (rawQuery: string, viaVoice = false) => {
    const query = rawQuery.trim();
    if (!query || isAssistantBusyRef.current) return;
    isAssistantBusyRef.current = true;
    stopAssistantMic(true);
    unlockVoiceAudio();
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ShopAssistantMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: query,
      time: nowTime
    };

    const nextHistory = [...assistantMessagesRef.current, userMsg];
    assistantMessagesRef.current = nextHistory;
    setAssistantMessages(nextHistory);
    setAssistantInput('');
    setIsAssistantThinking(true);
    setAssistantMicHint('');

    try {
      const cartItemsPayload = cart.map((ci) => ({
        id: ci.product.id,
        title: lang === 'bn' ? ci.product.titleBn || ci.product.title : ci.product.title,
        quantity: ci.quantity,
        unitPrice: getPartnerPriceInfo(ci.product, ci.quantity).unitPrice
      }));
      const cartSubtotal = cartItemsPayload.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

      // Lightweight catalog fallback only (no heavy base64/image strings; server reads full store.json directly)
      const lightweightCatalog = products.slice(0, 25).map((p) => ({
        id: p.id,
        title: p.title,
        titleBn: p.titleBn,
        price: p.price,
        originalPrice: p.originalPrice,
        stock: p.stock,
        category: p.category,
        categoryBn: p.categoryBn,
        brand: p.brand,
        freeShipping: p.freeShipping,
        isFlashSale: p.isFlashSale
      }));

      const payloadJson = JSON.stringify({
        message: query,
        history: nextHistory.slice(-8).map((m) => ({ role: m.role, text: m.text })),
        lang,
        customerPhone: customerProfile?.phone || undefined,
        currentProductId: selectedProductForPage?.id || undefined,
        includeAudio: assistantSpeakerRef.current,
        voice: assistantFemaleVoice,
        voiceStyle: resolvedAssistantTone,
        cartSummary: {
          items: cartItemsPayload,
          subtotal: cartSubtotal,
          itemCount: cart.reduce((s, c) => s + c.quantity, 0)
        },
        catalogSummary: lightweightCatalog,
        storeConfig: {
          storeName: settings.storeName,
          hotline: settings.hotline,
          deliveryFees: settings.deliveryFees,
          freeShippingBar: settings.organicMarketing?.freeShippingBar,
          promoPopup: settings.organicMarketing?.promoPopup,
          promoCoupons: settings.promoCoupons
        }
      });

      const attemptAskFetch = async () => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 14500);
        try {
          const r = await fetch('/api/shop-assistant/ask', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: payloadJson,
            signal: controller.signal
          });
          const bodyData = await r.json().catch(() => null);
          return { ok: r.ok, status: r.status, data: bodyData };
        } finally {
          clearTimeout(timeoutId);
        }
      };

      let result = await attemptAskFetch().catch(() => ({ ok: false, status: 0, data: null }));
      if (!result.ok || !result.data?.replyText) {
        await new Promise((r) => setTimeout(r, 250));
        result = await attemptAskFetch().catch(() => ({ ok: false, status: 0, data: null }));
      }

      if (result.ok && result.data?.replyText) {
        const data = result.data;
        const botMsg: ShopAssistantMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: String(data.replyText),
          spokenText: String(data.spokenText || data.replyText),
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          products: Array.isArray(data.recommendedProducts) ? data.recommendedProducts : [],
          matchedOrder: data.matchedOrder || undefined,
          matchedCoupon: data.matchedCoupon || undefined,
          quickFollowUps: Array.isArray(data.quickFollowUps) ? data.quickFollowUps : []
        };
        setAssistantMessages((prev) => {
          const updated = [...prev, botMsg];
          assistantMessagesRef.current = updated;
          return updated;
        });

        if (data.assistantAction) {
          executeReturnedAssistantAction(data.assistantAction);
        }

        if (assistantSpeakerRef.current) {
          void speakAssistantVoice(
            botMsg.spokenText || botMsg.text,
            viaVoice || autoListenRef.current,
            typeof data.audioUrl === 'string' ? data.audioUrl : null
          );
        }
      } else {
        throw new Error('use_local_reply');
      }
    } catch {
      const localFallback = buildLocalClientAssistantReply(query);
      const botMsg: ShopAssistantMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: localFallback.replyText,
        spokenText: localFallback.spokenText,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        products: localFallback.recommendedProducts,
        matchedOrder: (localFallback as any).matchedOrder,
        matchedCoupon: (localFallback as any).matchedCoupon,
        quickFollowUps: localFallback.quickFollowUps
      };
      setAssistantMessages((prev) => {
        const updated = [...prev, botMsg];
        assistantMessagesRef.current = updated;
        return updated;
      });
      if (localFallback.assistantAction) {
        executeReturnedAssistantAction(localFallback.assistantAction);
      }
      if (assistantSpeakerRef.current) {
        void speakAssistantVoice(
          botMsg.spokenText || botMsg.text,
          viaVoice || autoListenRef.current,
          null
        );
      }
    } finally {
      isAssistantBusyRef.current = false;
      setIsAssistantThinking(false);
    }
  };

  const startBrowserSpeechFallback = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      showQuietMicHint(t('মাইক পাওয়া যায়নি, নিচের বক্সে লিখে জিজ্ঞাসা করুন', 'Mic unavailable — type your question below'));
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = assistantVoiceLang;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => setIsAssistantListening(true);
      recognition.onend = () => setIsAssistantListening(false);
      recognition.onerror = (ev: any) => {
        setIsAssistantListening(false);
        const errCode = String(ev?.error || '');
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          showQuietMicHint(t('মাইক্রোফোন Allow করুন অথবা নিচে লিখে জিজ্ঞাসা করুন', 'Allow microphone access or type below'));
        }
      };
      recognition.onresult = (event: any) => {
        const spokenTranscript = String(event.results?.[0]?.[0]?.transcript || '').trim();
        if (spokenTranscript) {
          void askShopAssistant(spokenTranscript, true);
        }
      };

      assistantRecognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsAssistantListening(false);
    }
  };

  const transcribeAudioBlobWithGemini = async (audioBlob: Blob, mimeType: string) => {
    if (!audioBlob || audioBlob.size < 450 || isAssistantBusyRef.current) return;
    isAssistantBusyRef.current = true;
    setIsAssistantThinking(true);
    let transcript = '';
    try {
      const base64Data: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('read_failed'));
        reader.readAsDataURL(audioBlob);
      });
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 11000);
      try {
        const resp = await fetch('/api/shop-assistant/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64Data,
            mimeType,
            lang: assistantVoiceLang === 'en-US' ? 'en' : 'bn'
          }),
          signal: controller.signal
        });
        const data = await resp.json().catch(() => null);
        transcript = String(data?.transcript || '').trim();
      } finally {
        clearTimeout(timeoutId);
      }
    } catch {
      transcript = '';
    } finally {
      isAssistantBusyRef.current = false;
      setIsAssistantThinking(false);
    }

    if (transcript && isWhatsAppOpenRef.current) {
      await askShopAssistant(transcript, true);
    } else if (isWhatsAppOpenRef.current) {
      showQuietMicHint(t('আবার বলুন বা নিচের বক্সে লিখুন', 'Tap mic to speak or type below'));
    }
  };

  const startAssistantMicListening = async () => {
    unlockVoiceAudio();
    stopAllVoicePlayback();
    setIsAssistantSpeaking(false);

    if (isAssistantListening) {
      // Manual stop: preserve recorded audio and transcribe immediately
      suppressMicTranscribeRef.current = false;
      stopAssistantMic(false);
      return;
    }

    if (isAssistantBusyRef.current) return;

    const canRecord =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (!canRecord) {
      startBrowserSpeechFallback();
      return;
    }

    try {
      suppressMicTranscribeRef.current = false;
      recordedChunksRef.current = [];
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      mediaStreamRef.current = stream;

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
      const chosenMime =
        preferredTypes.find((mt) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(mt)) ||
        '';
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
      const effectiveMime = recorder.mimeType || chosenMime || 'audio/webm';
      mediaRecorderRef.current = recorder;

      let heardSpeech = false;
      let peakLevel = 0;
      let lastLoudAt = Date.now();
      const startedAt = Date.now();
      let stopTriggered = false;

      try {
        const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (Ctx) {
          const actx: AudioContext = new Ctx();
          if (actx.state === 'suspended') {
            actx.resume().catch(() => {});
          }
          audioCaptureCtxRef.current = actx;
          const src = actx.createMediaStreamSource(stream);
          const analyser = actx.createAnalyser();
          analyser.fftSize = 512;
          src.connect(analyser);
          const freqData = new Uint8Array(analyser.frequencyBinCount);
          const timeData = new Uint8Array(analyser.fftSize);

          silenceCheckTimerRef.current = setInterval(() => {
            if (stopTriggered || !mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') return;
            analyser.getByteFrequencyData(freqData);
            analyser.getByteTimeDomainData(timeData);

            // Speech band focus (bins 1..48 ≈ 90Hz-4.5kHz) + time-domain peak deviation
            let bandSum = 0;
            const bandBins = Math.min(48, freqData.length);
            for (let i = 1; i < bandBins; i++) bandSum += freqData[i];
            const speechBandAvg = bandSum / Math.max(1, bandBins - 1);

            let maxDeviation = 0;
            for (let i = 0; i < timeData.length; i++) {
              const dev = Math.abs(timeData[i] - 128);
              if (dev > maxDeviation) maxDeviation = dev;
            }

            const level = Math.max(speechBandAvg, maxDeviation);
            if (level > peakLevel) peakLevel = level;
            const now = Date.now();

            if (speechBandAvg > 14 || maxDeviation > 7) {
              heardSpeech = true;
              lastLoudAt = now;
            }
            const elapsed = now - startedAt;
            const quietFor = now - lastLoudAt;
            if ((heardSpeech && quietFor >= 1350) || (!heardSpeech && elapsed >= 6800) || elapsed >= 12000) {
              stopTriggered = true;
              const discardSilentAutoStop = !heardSpeech && peakLevel < 5;
              suppressMicTranscribeRef.current = discardSilentAutoStop;
              stopAssistantMic(discardSilentAutoStop);
            }
          }, 120);
        }
      } catch {
        setTimeout(() => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            stopAssistantMic(false);
          }
        }, 7000);
      }

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const shouldSkip = suppressMicTranscribeRef.current;
        const chunks = recordedChunksRef.current.slice();
        recordedChunksRef.current = [];
        mediaRecorderRef.current = null;
        releaseMicHardware();
        setIsAssistantListening(false);
        if (!shouldSkip && chunks.length > 0) {
          const blob = new Blob(chunks, { type: effectiveMime });
          void transcribeAudioBlobWithGemini(blob, effectiveMime.split(';')[0]);
        }
      };

      recorder.start(250);
      setIsAssistantListening(true);
    } catch (err: any) {
      releaseMicHardware();
      setIsAssistantListening(false);
      const errName = String(err?.name || '');
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        showQuietMicHint(t('মাইক্রোফোন Allow করুন অথবা নিচে লিখে জিজ্ঞাসা করুন', 'Allow microphone access or type below'));
      } else {
        startBrowserSpeechFallback();
      }
    }
  };

  const formatCallTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const endVoiceAssistantCall = () => {
    clearAssistantCallTimers();
    stopAssistantMic(true);
    stopAllVoicePlayback();
    setIsAssistantSpeaking(false);
    assistantCallPhaseRef.current = 'ended';
    setAssistantCallPhase('ended');
  };

  const openShopAssistantTab = (startRingingCall = true) => {
    unlockVoiceAudio();
    stopAllVoicePlayback();
    setIsAssistantSpeaking(false);
    setActiveTab('call');

    if (!startRingingCall) {
      if (assistantCallPhase === 'idle') {
        assistantCallPhaseRef.current = 'connected';
        setAssistantCallPhase('connected');
      }
      return;
    }

    clearAssistantCallTimers();
    assistantCallPhaseRef.current = 'ringing';
    setAssistantCallPhase('ringing');
    setAssistantCallSeconds(0);
    hasGreetedAssistantRef.current = true;

    const greetLine = lang === 'en' ? SHOP_ASSISTANT_GREETING_EN : SHOP_ASSISTANT_GREETING_BN;
    let resolvedPreloadUrl: string | null = null;
    const preloadPromise = preloadStudioTts(greetLine, {
      voice: assistantFemaleVoice,
      style: resolvedAssistantTone,
      lang: lang === 'en' ? 'en' : 'bn'
    }).then((url) => {
      resolvedPreloadUrl = url;
      return url;
    });

    // Instant call pickup (100ms) with immediate studio greeting playback
    audioEngine.startOutgoingRingback();

    callElapsedTimerRef.current = setInterval(() => {
      setAssistantCallSeconds((prev) => prev + 1);
    }, 1000);

    callAnswerTimerRef.current = setTimeout(async () => {
      audioEngine.stopPhoneRingtone();
      audioEngine.playCallConnectedTone();
      assistantCallPhaseRef.current = 'connected';
      setAssistantCallPhase('connected');
      setAssistantCallSeconds(0);
      const cachedOrLoadedUrl = resolvedPreloadUrl || (await Promise.race([preloadPromise, new Promise<null>((r) => setTimeout(() => r(null), 450))]));
      if (isWhatsAppOpenRef.current && activeTabRef.current === 'call' && assistantCallPhaseRef.current === 'connected') {
        void speakAssistantVoice(greetLine, true, cachedOrLoadedUrl);
      }
    }, 100);
  };

  const handleSend = async (textToSend?: string) => {
    const query = (textToSend || inputMessage).trim();
    if (!query || isSending) return;
    if (!textToSend) setInputMessage('');
    setIsSending(true);
    try {
      await sendCustomerChatMessage(query);
      if (/(confirm|কনফার্ম|add to cart|কার্ট|checkout|চেকআউট|track|ট্র্যাক)/i.test(query)) {
        executeAIAgentCommand(query, 'customer').catch(() => {});
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleLaunchBackendCall = (orderToCall?: Order) => {
    setIsWhatsAppOpen(false);
    initiateCustomerBrowserCall(orderToCall || null, {
      name: orderToCall?.customer?.name || callerName.trim() || undefined,
      phone: orderToCall?.customer?.phone || callerPhone.trim() || undefined
    });
  };

  const handleQuickAction = (action: string) => {
    if (action === 'track') {
      handleSend(lang === 'bn' ? 'আমার অর্ডার ট্র্যাক করতে চাই' : 'I want to track my order');
    } else if (action === 'confirm_pending') {
      handleSend(lang === 'bn' ? 'আমার পেন্ডিং অর্ডার কনফার্ম করুন' : 'Confirm my pending order');
    } else if (action === 'deals') {
      handleSend(lang === 'bn' ? 'আজকের সেরা অফার কি কি?' : 'What are today hot deals?');
    } else if (action === 'delivery') {
      handleSend(lang === 'bn' ? 'ডেলিভারি চার্জ কত?' : 'Delivery charges?');
    } else if (action === 'open_spin') {
      setIsWhatsAppOpen(false);
      setIsSpinOpen(true);
    } else if (action === 'tab_call') {
      openShopAssistantTab(true);
    } else if (action === 'tab_whatsapp') {
      setActiveTab('whatsapp');
    } else if (action === 'tab_flash') {
      setActiveTab('chat');
      handleSend(lang === 'bn' ? 'আজকের সেরা অফার কি কি?' : 'What are today hot deals?');
    } else if (action === 'request_human' || action === 'request_specialist') {
      requestDirectDeskSupport(currentSession?.id);
    } else if (action === 'open_tracking') {
      setActiveView('tracking');
      navigateToPath('/tracking');
      setIsWhatsAppOpen(false);
    } else if (action === 'browse_all') {
      goHome();
      openAllProductsPage();
      setIsWhatsAppOpen(false);
    } else if (action.startsWith('call_order_')) {
      const orderId = action.replace('call_order_', '');
      const ord = orders.find((o) => o.id === orderId);
      handleLaunchBackendCall(ord);
    } else if (action.startsWith('confirm_order_')) {
      const orderId = action.replace('confirm_order_', '');
      const ok = aiConfirmOrderByCustomer(orderId, 'BuyOne BD Support Desk');
      if (ok) {
        addToast('success', t('অর্ডার কনফার্ম হয়েছে!', 'Order Confirmed!'), `#${orderId}`);
      }
    } else if (action.startsWith('buy_')) {
      const prodId = action.replace('buy_', '');
      const prod = products.find((p) => p.id === prodId);
      if (prod) {
        openOneClickCheckout(prod);
        setIsWhatsAppOpen(false);
      }
    } else if (action.startsWith('view_track_') || action.startsWith('track_')) {
      const orderId = action.replace('view_track_', '').replace('track_', '');
      setTrackingSearchQuery(orderId);
      setActiveView('tracking');
      navigateToPath('/tracking');
      setIsWhatsAppOpen(false);
    } else if (action.startsWith('view_')) {
      const prodId = action.replace('view_', '');
      const prod = products.find((p) => p.id === prodId);
      if (prod) {
        openProductPage(prod);
        setIsWhatsAppOpen(false);
      }
    }
  };

  const getWhatsAppDirectLink = () => {
    if (whatsappProductDraft) {
      return buildProductWhatsAppUrl(whatsappProductDraft.product, {
        variantText: whatsappProductDraft.variantText,
        quantity: whatsappProductDraft.quantity,
        customMessage: waMessage.trim() || undefined
      });
    }
    const cleanNumber = String(settings.whatsappNumber || '8801917942662').replace(/[^\d]/g, '');
    const defaultText =
      waMessage.trim() ||
      (lang === 'bn'
        ? `আসসালামু আলাইকুম ${settings.storeName}, আমি একটি পণ্য বা অর্ডার সম্পর্কে জানতে চাই।`
        : `Assalamu Alaikum ${settings.storeName}, I would like assistance with a product or order.`);
    return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(defaultText)}`;
  };

  const openRealWhatsApp = () => {
    const a = document.createElement('a');
    a.href = getWhatsAppDirectLink();
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleSubmitWhatsAppInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingWaInquiry) return;
    const messageBody =
      waMessage.trim() ||
      (lang === 'bn'
        ? `আসসালামু আলাইকুম ${settings.storeName}, আমার সহায়তা প্রয়োজন।`
        : `Assalamu Alaikum ${settings.storeName}, I need assistance.`);

    setIsSendingWaInquiry(true);
    try {
      const attachedProduct = whatsappProductDraft?.product;
      const pricing = attachedProduct
        ? getPartnerPriceInfo(attachedProduct, whatsappProductDraft?.quantity || 1)
        : null;
      const ok = await sendCustomerWhatsAppInquiry({
        phone: waPhone.trim() || customerProfile?.phone || '01XXXXXXXXX',
        name: waName.trim() || customerProfile?.name || 'Website Visitor',
        message: messageBody,
        productId: attachedProduct?.id,
        productTitle: attachedProduct ? (lang === 'bn' ? attachedProduct.titleBn : attachedProduct.title) : undefined,
        productPrice: pricing?.unitPrice,
        productUrl: whatsappProductDraft?.productUrl
      });
      if (ok) {
        setWaSentReceipt(true);
      }
    } finally {
      setIsSendingWaInquiry(false);
    }
  };

  const handleCopyAttachedUrl = () => {
    if (!whatsappProductDraft?.productUrl) return;
    navigator.clipboard?.writeText(whatsappProductDraft.productUrl).catch(() => {});
    setCopiedProductUrl(true);
    addToast('success', t('লিংক কপি হয়েছে', 'Product URL copied'), whatsappProductDraft.productUrl);
    setTimeout(() => setCopiedProductUrl(false), 1800);
  };

  const formatMessageText = (rawText: string) => {
    if (!rawText) return '';
    if (/support thread ready|write a message or generate an ai reply/i.test(rawText)) {
      return lang === 'bn'
        ? `আসসালামু আলাইকুম! ${settings.storeNameBn || settings.storeName} সাপোর্ট ডেস্কে স্বাগতম। পণ্য, ডেলিভারি চার্জ বা অর্ডার ট্র্যাকিং বিষয়ে আপনার প্রশ্ন লিখুন।`
        : `Assalamu Alaikum! Welcome to ${settings.storeName} Support. Ask about products, nationwide delivery fees, or enter your Order ID to track or confirm.`;
    }
    return rawText
      .replace(/Live human support mode enabled\.?\s*/gi, 'Direct Support Desk connected. ')
      .replace(/হিউম্যান সাপোর্ট/gi, 'সরাসরি সাপোর্ট ডেস্ক')
      .replace(/\bhuman\b/gi, 'specialist');
  };

  return (
    <>
      {/* Bottom-Right Floating Chat Button: Picture Only */}
      {!isWhatsAppOpen && (
        <div className="fixed bottom-[74px] md:bottom-6 right-3 sm:right-6 z-40">
          <button
            type="button"
            onClick={() => {
              unlockVoiceAudio();
              setUnreadReplyCount(0);
              setIsWhatsAppOpen(true);
              openShopAssistantTab(true);
            }}
            className="relative block w-14 h-14 sm:w-16 sm:h-16 rounded-full p-0.5 bg-white dark:bg-slate-900 ring-2 ring-emerald-500 shadow-[0_12px_28px_-6px_rgba(16,185,129,0.55)] hover:scale-105 active:scale-95 transition-transform duration-200 cursor-pointer"
            title={assistantDisplayName}
            aria-label={assistantDisplayName}
          >
            <img
              src={assistantAvatar}
              alt={assistantDisplayName}
              referrerPolicy="no-referrer"
              className="w-full h-full rounded-full object-cover"
            />
            {unreadReplyCount > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black leading-none tabular-nums shadow">
                {unreadReplyCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Storefront Support & Voice Assistant Drawer */}
      {isWhatsAppOpen && (
        <div className="fixed inset-0 sm:inset-auto sm:bottom-6 sm:right-6 z-50 w-full sm:w-[420px] h-[100dvh] sm:h-[630px] sm:max-h-[88dvh] bg-white dark:bg-slate-900 rounded-none sm:rounded-2xl shadow-2xl border-0 sm:border sm:border-slate-200 dark:sm:border-slate-800 flex flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200">
          {/* Header */}
          <div className="bg-slate-950 px-3.5 sm:px-4 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3 sm:py-3.5 text-white flex items-center justify-between gap-2 sm:gap-3 shrink-0 border-b border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              {activeTab === 'whatsapp' ? (
                <div className="relative w-9 h-9 rounded-xl bg-[#25D366]/20 border border-[#25D366]/50 flex items-center justify-center text-[#25D366] shrink-0">
                  <MessageCircle className="w-5 h-5" />
                </div>
              ) : (
                <div className="relative w-9 h-9 rounded-full ring-2 ring-emerald-400/60 overflow-hidden bg-slate-900 shrink-0">
                  <img
                    src={assistantAvatar}
                    alt={assistantDisplayName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-white truncate tracking-tight">
                  {activeTab === 'whatsapp'
                    ? `${settings.storeName} · WhatsApp`
                    : activeTab === 'call'
                    ? assistantDisplayName
                    : `${settings.storeName} ${t('লাইভ সাপোর্ট', 'Live Support')}`}
                </h4>
                <p className="text-[11px] text-emerald-300/90 truncate">
                  {activeTab === 'whatsapp'
                    ? t('অফিসিয়াল WhatsApp কাস্টমার কেয়ার', 'Official WhatsApp Customer Care')
                    : activeTab === 'call'
                    ? assistantCallPhase === 'ringing'
                      ? t('কল যাচ্ছে... ১ সেকেন্ডের মধ্যে রিসিভ হবে', 'Ringing... Answering within 1s')
                      : assistantCallPhase === 'connected'
                      ? t('সরাসরি ভয়েস কল সংযুক্ত · বাংলা ও English', 'Voice Call Connected · Natural Human Voice')
                      : t('ভয়েস শপ অ্যাসিস্ট্যান্ট · কল করুন', 'Voice Shop Assistant · Tap to Call')
                    : currentSession?.manualMode
                    ? t('সরাসরি সাপোর্ট বিশেষজ্ঞ যুক্ত আছেন', 'Connected with Live Support Specialist')
                    : t('লাইভ চ্যাট ও তাৎক্ষণিক পণ্য সহায়তা', 'Live Chat & Instant Product Help')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {activeTab !== 'call' && (
                <button
                  type="button"
                  onClick={() => openShopAssistantTab(true)}
                  title={t('ভয়েস অ্যাসিস্ট্যান্টে কল করুন', 'Call Shop Assistant (<1s Connect)')}
                  className="px-2.5 py-1.5 text-[11px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap shadow-xs"
                >
                  <PhoneCall className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('কল', 'Call')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  clearAssistantCallTimers();
                  stopAssistantMic(true);
                  stopAllVoicePlayback();
                  setIsWhatsAppOpen(false);
                }}
                className="p-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition-colors cursor-pointer shadow-xs"
                aria-label="Close Support"
                title={t('বন্ধ করুন', 'Close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Unified 3-Mode Switcher (Chat · Voice Call · WhatsApp) */}
          <div className="grid grid-cols-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'call' && assistantCallPhase === 'ringing') {
                  clearAssistantCallTimers();
                  setAssistantCallPhase('idle');
                }
                setActiveTab('chat');
              }}
              className={`py-2.5 px-1.5 sm:px-2 flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer border-b-2 transition-colors whitespace-nowrap ${
                activeTab === 'chat'
                  ? 'border-emerald-700 text-emerald-700 dark:text-emerald-400 dark:border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('লাইভ চ্যাট', 'Live Chat')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (activeTab !== 'call' || assistantCallPhase === 'idle' || assistantCallPhase === 'ended') {
                  openShopAssistantTab(true);
                }
              }}
              className={`py-2.5 px-1.5 sm:px-2 flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer border-b-2 transition-colors whitespace-nowrap ${
                activeTab === 'call'
                  ? 'border-emerald-700 text-emerald-700 dark:text-emerald-400 dark:border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate">{t('ভয়েস কল', 'Voice Call')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'call' && assistantCallPhase === 'ringing') {
                  clearAssistantCallTimers();
                  setAssistantCallPhase('idle');
                }
                setActiveTab('whatsapp');
              }}
              className={`py-2.5 px-1.5 sm:px-2 flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer border-b-2 transition-colors whitespace-nowrap ${
                activeTab === 'whatsapp'
                  ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400 dark:border-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/20'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate">WhatsApp</span>
            </button>
          </div>

          {/* TAB 1: LIVE SUPPORT CHAT & OPTIONAL CALLBACK FORM */}
          {activeTab === 'chat' && (
            <>
              <div className="bg-slate-50 dark:bg-slate-950/70 px-3 sm:px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 text-[11px] shrink-0">
                <span className="font-medium text-slate-600 dark:text-slate-300 truncate flex items-center gap-1.5 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${currentSession?.manualMode ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                  <span className="truncate">
                    {showInquiryForm
                      ? t('কলব্যাক ফর্ম', 'Callback Request Form')
                      : currentSession?.manualMode
                      ? t('সরাসরি সাপোর্ট ডেস্ক সক্রিয়', 'Live Support Agent Active')
                      : t('স্মার্ট শপিং চ্যাট', 'Instant Smart Support')}
                  </span>
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setShowInquiryForm((v) => !v);
                      setLeadSubmittedOk(false);
                    }}
                    className="px-2 py-1 rounded-md font-semibold text-[11px] cursor-pointer transition-colors border bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-600 flex items-center gap-1 whitespace-nowrap"
                  >
                    <ClipboardList className="w-3 h-3 shrink-0" />
                    <span>{showInquiryForm ? t('চ্যাটে ফিরুন', 'Back to Chat') : t('কলব্যাক', 'Callback')}</span>
                  </button>
                  {!showInquiryForm && (
                    <button
                      type="button"
                      onClick={() => {
                        if (currentSession?.manualMode) {
                          toggleChatManualMode(currentSession.id, false);
                        } else {
                          requestDirectDeskSupport(currentSession?.id);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-md font-semibold text-[11px] cursor-pointer shrink-0 transition-colors border whitespace-nowrap ${
                        currentSession?.manualMode
                          ? 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
                          : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-600 hover:text-emerald-700 dark:hover:text-emerald-400'
                      }`}
                    >
                      {currentSession?.manualMode
                        ? t('অটো সহায়তা চালু', 'Switch to Auto Help')
                        : t('সরাসরি ডেস্ক', 'Direct Specialist')}
                    </button>
                  )}
                </div>
              </div>

              {showInquiryForm ? (
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 bg-white dark:bg-slate-900 flex flex-col justify-between">
                  {!leadSubmittedOk ? (
                    <form onSubmit={handleLeadInquirySubmit} noValidate className="space-y-3.5">
                      <h3 className="text-center font-extrabold text-base sm:text-lg text-slate-900 dark:text-white leading-snug px-2">
                        {t('আমরা আপনাকে কীভাবে সাহায্য করতে পারি?', 'Let us know if we can help you with anything at all.')}
                      </h3>

                      {leadError && (
                        <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300">
                          {leadError}
                        </div>
                      )}

                      <div className="space-y-3">
                        <input
                          ref={leadNameRef}
                          type="text"
                          value={leadName}
                          onChange={(e) => {
                            setLeadName(e.target.value);
                            if (leadError) setLeadError('');
                          }}
                          placeholder={t('আপনার নাম লিখুন', 'Enter your name')}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#4CAF50] focus:ring-1 focus:ring-[#4CAF50]"
                        />

                        <div className="flex items-stretch gap-2 min-w-0">
                          <select
                            value={leadCountryCode}
                            onChange={(e) => setLeadCountryCode(e.target.value)}
                            aria-label="Country code"
                            className="w-24 shrink-0 px-2 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-base sm:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#4CAF50]"
                          >
                            <option value="+880">+880</option>
                            <option value="+91">+91</option>
                            <option value="+1">+1</option>
                            <option value="+44">+44</option>
                            <option value="+971">+971</option>
                            <option value="+966">+966</option>
                            <option value="+60">+60</option>
                          </select>
                          <input
                            ref={leadPhoneRef}
                            type="tel"
                            value={leadPhone}
                            onChange={(e) => {
                              setLeadPhone(e.target.value);
                              if (leadError) setLeadError('');
                            }}
                            placeholder={t('আপনার মোবাইল নম্বর লিখুন', 'Enter your mobile number')}
                            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#4CAF50] focus:ring-1 focus:ring-[#4CAF50]"
                          />
                        </div>

                        <div className="space-y-2">
                          <textarea
                            ref={leadQueryRef}
                            rows={3}
                            value={leadQuery}
                            onChange={(e) => {
                              setLeadQuery(e.target.value);
                              if (leadError) setLeadError('');
                            }}
                            placeholder={t('আপনার প্রশ্নটি এখানে লিখুন', 'Write your query here')}
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-base sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#4CAF50] focus:ring-1 focus:ring-[#4CAF50] resize-none"
                          />

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {[
                                t('দাম ও ডিসকাউন্ট?', 'Price & Discount?'),
                                t('ডেলিভারি সময়?', 'Delivery time?'),
                                t('অর্ডার স্ট্যাটাস', 'Order status')
                              ].map((chip) => (
                                <button
                                  key={chip}
                                  type="button"
                                  onClick={() => setLeadQuery((prev) => (prev.trim() ? `${prev.trim()} — ${chip}` : chip))}
                                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                                >
                                  + {chip}
                                </button>
                              ))}
                            </div>

                            <button
                              type="submit"
                              disabled={isSubmittingLead}
                              title={t('পাঠান', 'Send Query')}
                              aria-label="Send Inquiry"
                              className="w-11 h-11 rounded-full bg-[#4CAF50] hover:bg-[#43A047] disabled:opacity-60 text-white shadow-md flex items-center justify-center cursor-pointer transition-transform active:scale-95 shrink-0"
                            >
                              <Send className="w-5 h-5" />
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => setShowInquiryForm(false)}
                          className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                        >
                          {t('সরাসরি লাইভ চ্যাট খুলুন →', 'Switch to Live Chat →')}
                        </button>
                        <a
                          href={getWhatsAppDirectLink()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>{t('WhatsApp অ্যাপে চ্যাট', 'Open WhatsApp')}</span>
                        </a>
                      </div>
                    </form>
                  ) : (
                    <div className="my-auto p-5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-center space-y-4">
                      <div className="w-12 h-12 rounded-full bg-[#4CAF50] text-white mx-auto flex items-center justify-center shadow">
                        <Check className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <h4 className="font-extrabold text-sm text-slate-900 dark:text-white">
                          {t('আপনার মেসেজ সফলভাবে পাঠানো হয়েছে!', 'Your inquiry has been submitted!')}
                        </h4>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          {t(
                            'আমাদের টিম শীঘ্রই আপনাকে রিপ্লাই দেবে। চাইলে এখনই লাইভ চ্যাটে কথা বলতে পারেন।',
                            'Our support team received your request on the Admin Dashboard and will reply shortly.'
                          )}
                        </p>
                      </div>
                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowInquiryForm(false);
                            setLeadQuery('');
                          }}
                          className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer"
                        >
                          {t('লাইভ চ্যাটে উত্তর দেখুন', 'Continue in Live Chat')}
                        </button>
                        <a
                          href={`https://wa.me/${String(settings.whatsappNumber || '8801917942662').replace(/[^\d]/g, '')}?text=${encodeURIComponent(
                            `Name: ${leadName}\nPhone: ${leadCountryCode}${leadPhone}\nQuery: ${leadQuery}`
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center justify-center gap-1.5"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>{t('WhatsApp অ্যাপে পাঠান', 'Continue on WhatsApp App')}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setLeadSubmittedOk(false);
                            setLeadQuery('');
                          }}
                          className="text-[11px] text-slate-500 hover:underline cursor-pointer pt-1"
                        >
                          {t('আরেকটি প্রশ্ন পাঠান', 'Send another query')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>

              <div className="min-h-0 flex-1 p-3 sm:p-3.5 overflow-y-auto overscroll-contain space-y-3 bg-slate-50/70 dark:bg-slate-950 text-xs">
                {selectedProductForPage && (
                  <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 flex flex-wrap sm:flex-nowrap items-center gap-2.5 shadow-2xs">
                    {selectedProductForPage.images?.[0] && (
                      <img
                        src={selectedProductForPage.images[0]}
                        alt={selectedProductForPage.title}
                        className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
                        {lang === 'bn' ? selectedProductForPage.titleBn || selectedProductForPage.title : selectedProductForPage.title}
                      </p>
                      <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        ৳{(Number(selectedProductForPage.price) || 0).toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleSend(
                          lang === 'bn'
                            ? `${selectedProductForPage.titleBn || selectedProductForPage.title} এর দাম ও ডেলিভারি সম্পর্কে জানান`
                            : `Tell me price and delivery for ${selectedProductForPage.title}`
                        )
                      }
                      className="w-full sm:w-auto px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold shrink-0 cursor-pointer whitespace-nowrap"
                    >
                      {t('জিজ্ঞাসা করুন', 'Ask Info')}
                    </button>
                  </div>
                )}

                {sessionMessages.length === 0 && !isSending && (
                  <div className="flex flex-col items-start">
                    <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1 px-0.5">
                      {settings.storeName} {t('সাপোর্ট ডেস্ক', 'Support Desk')}
                    </span>
                    <div className="max-w-[90%] sm:max-w-[88%] rounded-2xl rounded-bl-sm px-3.5 py-2.5 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-xs">
                      <p className="leading-relaxed text-[12.5px] break-words">
                        {t(
                          `আসসালামু আলাইকুম! ${settings.storeNameBn || settings.storeName} লাইভ সাপোর্টে স্বাগতম। পণ্য খুঁজতে, ডেলিভারি চার্জ জানতে বা অর্ডার ট্র্যাক করতে সরাসরি মেসেজ করুন।`,
                          `Assalamu Alaikum! Welcome to ${settings.storeName} Live Support. Ask about any product, delivery fee, or Order ID — instant replies with direct order cards.`
                        )}
                      </p>
                    </div>
                  </div>
                )}

                {sessionMessages.map((msg, idx) => {
                  const isCust = msg.sender === 'customer';
                  const prevSender = idx > 0 ? sessionMessages[idx - 1].sender : null;
                  const showSenderLabel = !isCust && msg.sender !== prevSender;
                  const safeActions = (msg.quickActions || []).filter(
                    (qa) =>
                      qa.action !== 'open_admin' &&
                      !/admin|হিউম্যান|মানুষ|human/i.test(qa.label)
                  );
                  const displayBody = formatMessageText(lang === 'bn' ? msg.textBn || msg.text : msg.text);

                  return (
                    <div key={msg.id} className={`flex flex-col ${isCust ? 'items-end' : 'items-start'}`}>
                      {showSenderLabel && (
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1 px-0.5">
                          {msg.sender === 'assistant'
                            ? t('সাপোর্ট বিশেষজ্ঞ', 'Support Specialist')
                            : `${settings.storeName} ${t('অ্যাসিস্ট্যান্ট', 'Concierge')}`}
                        </span>
                      )}
                      <div
                        className={`max-w-[90%] sm:max-w-[88%] rounded-2xl px-3.5 py-2.5 shadow-xs ${
                          isCust
                            ? 'bg-emerald-700 text-white rounded-br-sm'
                            : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-bl-sm border border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <p className="whitespace-pre-line break-words leading-relaxed text-[12.5px]">
                          {displayBody}
                        </p>

                        {!isCust && Array.isArray(msg.attachedProducts) && msg.attachedProducts.length > 0 && (
                          <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                            {msg.attachedProducts.slice(0, 3).map((ap) => {
                              const fullProd = products.find((p) => p.id === ap.id);
                              const titleShow = lang === 'bn' ? ap.titleBn || ap.title : ap.title;
                              return (
                                <div
                                  key={`${msg.id}-ap-${ap.id}`}
                                  className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap sm:flex-nowrap items-center gap-2"
                                >
                                  {ap.image ? (
                                    <img
                                      src={ap.image}
                                      alt={titleShow}
                                      className="w-11 h-11 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                                    />
                                  ) : (
                                    <div className="w-11 h-11 rounded-lg bg-slate-200 dark:bg-slate-800 shrink-0" />
                                  )}
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[11px] font-bold text-slate-900 dark:text-white truncate">{titleShow}</p>
                                    <div className="flex items-baseline gap-1.5 tabular-nums mt-0.5">
                                      <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                                        ৳{Number(ap.price || 0).toLocaleString()}
                                      </span>
                                      {(Number(ap.originalPrice) || 0) > (Number(ap.price) || 0) && (
                                        <span className="text-[10px] text-slate-400 line-through">
                                          ৳{(Number(ap.originalPrice) || 0).toLocaleString()}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0 w-full sm:w-auto justify-end">
                                    {fullProd && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          openProductPage(fullProd);
                                          setIsWhatsAppOpen(false);
                                        }}
                                        className="px-2 py-1 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
                                      >
                                        {t('দেখুন', 'View')}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleQuickAction(ap.stock > 0 ? `buy_${ap.id}` : `view_${ap.id}`)}
                                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                                    >
                                      {ap.stock > 0 ? t('অর্ডার', 'Buy') : t('বিস্তারিত', 'Check')}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {!isCust && safeActions.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                            {safeActions.map((qa, qaIdx) => (
                              <button
                                key={`${msg.id}-qa-${qaIdx}`}
                                type="button"
                                onClick={() => handleQuickAction(qa.action)}
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-semibold text-[11px] cursor-pointer transition-colors"
                              >
                                {qa.label.replace(/👤\s*/g, '')}
                              </button>
                            ))}
                          </div>
                        )}
                        <div
                          className={`flex items-center justify-between gap-2 mt-1 text-[10px] tabular-nums ${
                            isCust ? 'text-emerald-100/80' : 'text-slate-400'
                          }`}
                        >
                          {!isCust ? (
                            <button
                              type="button"
                              onClick={() =>
                                speakClearText(displayBody, {
                                  lang: lang === 'en' ? 'en' : 'bn',
                                  voice: settings.aiCallSettings.voiceName || 'Kore',
                                  style: settings.aiCallSettings.humanTone,
                                  speed: settings.aiCallSettings.voiceSpeed || 0.98,
                                  fastStartMs: 12000
                                })
                              }
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                              title={t('ভয়েসে শুনুন', 'Listen Clear Voice')}
                            >
                              <Volume2 className="w-3 h-3" />
                              <span>{t('শুনুন', 'Listen')}</span>
                            </button>
                          ) : (
                            <span />
                          )}
                          <div className="flex items-center gap-1">
                            <span>{msg.time}</span>
                            {isCust && <CheckCheck className="w-3 h-3 text-emerald-200" />}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {isSending && (
                  <div className="inline-flex items-center gap-2 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 text-[11px] px-3.5 py-2.5 rounded-2xl rounded-bl-sm border border-slate-200 dark:border-slate-800 shadow-2xs">
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '300ms' }} />
                    </span>
                    <span className="font-medium">{t('উত্তর তৈরি হচ্ছে...', 'Typing reply...')}</span>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Clean Quick Prompt Bar */}
              <div className="bg-white dark:bg-slate-900 px-3 py-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto scrollbar-none text-[11px] shrink-0">
                <button
                  type="button"
                  onClick={() => handleQuickAction('deals')}
                  className="whitespace-nowrap bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 px-2.5 py-1 rounded-lg font-medium cursor-pointer flex items-center gap-1 transition-colors"
                >
                  <ShoppingBag className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>{t('সেরা অফার', 'Hot Deals')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickAction('track')}
                  className="whitespace-nowrap bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded-lg font-medium cursor-pointer flex items-center gap-1 transition-colors"
                >
                  <Truck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  <span>{t('ট্র্যাক অর্ডার', 'Track Order')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickAction('confirm_pending')}
                  className="whitespace-nowrap bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded-lg font-medium cursor-pointer flex items-center gap-1 transition-colors"
                >
                  <span>{t('অর্ডার কনফার্ম', 'Confirm Order')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickAction('delivery')}
                  className="whitespace-nowrap bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded-lg font-medium cursor-pointer flex items-center gap-1 transition-colors"
                >
                  <HelpCircle className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                  <span>{t('ডেলিভারি চার্জ', 'Delivery')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openShopAssistantTab(true)}
                  className="whitespace-nowrap bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded-lg font-semibold cursor-pointer flex items-center gap-1 transition-colors"
                >
                  <PhoneCall className="w-3 h-3" />
                  <span>{t('ভয়েস কল', 'Voice Call')}</span>
                </button>
              </div>

              {/* Composer */}
              <div className="bg-white dark:bg-slate-900 px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:py-2.5 flex items-center gap-2 border-t border-slate-200 dark:border-slate-800 shrink-0">
                <input
                  ref={chatInputRef}
                  type="text"
                  placeholder={t('পণ্য, ডেলিভারি বা অর্ডার আইডি লিখুন...', 'Ask about a product, delivery, or Order ID...')}
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                  className="flex-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-xs rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => handleSend()}
                  disabled={isSending || !inputMessage.trim()}
                  aria-label="Send message"
                  className="p-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl cursor-pointer shrink-0 disabled:opacity-40 transition-colors"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
                </>
              )}
            </>
          )}

          {/* TAB 2: WHATSAPP DIRECT CHAT & PRODUCT INQUIRY */}
          {activeTab === 'whatsapp' && (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-4 space-y-3.5 bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
              {/* Official WhatsApp Direct Banner */}
              <div className="p-3.5 rounded-2xl bg-emerald-950/95 border border-emerald-700/50 text-white space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300 shrink-0">
                      <MessageCircle className="w-5 h-5" />
                    </div>
                    <div>
                      <h5 className="text-xs font-bold text-white">
                        {t('অফিসিয়াল WhatsApp সাপোর্ট ও অর্ডার চ্যাট', 'Official WhatsApp Order & Product Chat')}
                      </h5>
                      <p className="text-[11px] font-mono text-emerald-300 tabular-nums">
                        +{String(settings.whatsappNumber || '8801917942662').replace(/[^\d]/g, '')}
                      </p>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={openRealWhatsApp}
                  className="w-full py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>
                    {whatsappProductDraft
                      ? t('পণ্যের লিংকসহ WhatsApp অ্যাপে চ্যাট করুন', 'Open WhatsApp App with Product Link')
                      : t('সরাসরি WhatsApp অ্যাপে চ্যাট করুন', 'Start Live WhatsApp App Chat')}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Attached Product Context Card */}
              {whatsappProductDraft && (
                <div className="p-3 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 space-y-2 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <Link2 className="w-3 h-3" />
                      {t('সংযুক্ত পণ্য ও লাইভ URL', 'Attached Product & Live URL')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setWhatsappProductDraft(null)}
                      className="text-[10px] text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      {t('সরান', 'Clear')}
                    </button>
                  </div>

                  <div className="flex items-center gap-2.5">
                    {whatsappProductDraft.product.images?.[0]?.trim() ? (
                      <img
                        src={whatsappProductDraft.product.images[0]}
                        alt={whatsappProductDraft.product.title}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {lang === 'bn'
                          ? whatsappProductDraft.product.titleBn || whatsappProductDraft.product.title
                          : whatsappProductDraft.product.title}
                      </p>
                      <p className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        ৳{getPartnerPriceInfo(whatsappProductDraft.product, whatsappProductDraft.quantity || 1).unitPrice}
                        {whatsappProductDraft.variantText ? ` · ${whatsappProductDraft.variantText}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1.5">
                    <span className="text-[10px] font-mono text-slate-600 dark:text-slate-300 truncate flex-1">
                      {whatsappProductDraft.productUrl}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyAttachedUrl}
                      className="px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      {copiedProductUrl ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedProductUrl ? t('কপিড', 'Copied') : t('কপি', 'Copy')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Direct Storefront -> WhatsApp Support Desk Inquiry Form */}
              <form
                onSubmit={handleSubmitWhatsAppInquiry}
                className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h5 className="text-xs font-bold text-slate-900 dark:text-white">
                    {t('ওয়েবসাইট থেকে সরাসরি WhatsApp ডেস্কে বার্তা পাঠান', 'Send Message to Our WhatsApp Support Desk')}
                  </h5>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t('আপনার নাম', 'Your Name')}
                    </label>
                    <input
                      type="text"
                      value={waName}
                      onChange={(e) => setWaName(e.target.value)}
                      placeholder={t('নাম লিখুন', 'Full name')}
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t('আপনার WhatsApp নম্বর', 'Your WhatsApp Number')}
                    </label>
                    <input
                      type="tel"
                      required
                      value={waPhone}
                      onChange={(e) => setWaPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-base sm:text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    {t('বার্তা (পণ্যের লিংকসহ)', 'Message (Includes Product URL)')}
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={waMessage}
                    onChange={(e) => setWaMessage(e.target.value)}
                    placeholder={t(
                      'পণ্য, সাইজ, ডেলিভারি বা অর্ডার সম্পর্কে লিখুন...',
                      'Ask about price, size, delivery or share a product inquiry...'
                    )}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-base sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-600 resize-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSendingWaInquiry}
                  className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-600 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {isSendingWaInquiry
                      ? t('পাঠানো হচ্ছে...', 'Sending...')
                      : t('WhatsApp সাপোর্ট ডেস্কে পাঠান', 'Send to WhatsApp Support Desk')}
                  </span>
                </button>

                {waSentReceipt && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold text-center bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg py-1.5 px-2">
                    {t(
                      'আপনার বার্তা সাপোর্ট ডেস্কে পৌঁছেছে। শীঘ্রই WhatsApp-এ উত্তর পাবেন।',
                      'Inquiry delivered to our WhatsApp Support Desk. We will reply to your WhatsApp shortly.'
                    )}
                  </p>
                )}
              </form>
            </div>
          )}

          {/* TAB 3: RINGING -> <1s ANSWER -> VOICE SHOP ASSISTANT (Female Bangladeshi Natural Voice) */}
          {activeTab === 'call' && (
            <div className="min-h-0 flex-1 flex flex-col bg-slate-50/80 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
              {assistantCallPhase === 'ringing' ? (
                /* Realistic Phone Ringing Screen (< 1s Auto-Receive) */
                <div className="flex-1 flex flex-col items-center justify-between p-6 text-center bg-gradient-to-b from-slate-950 via-emerald-950/90 to-slate-950 text-white">
                  <div className="space-y-1 pt-2">
                    <p className="text-xs font-semibold text-emerald-300 tracking-wide">
                      {t('BuyOne BD ভয়েস সাপোর্ট লাইন', 'BuyOne BD Voice Line')}
                    </p>
                    <p className="text-[11px] text-slate-400 tabular-nums">
                      {t(`রিং হচ্ছে... ${formatCallTimer(assistantCallSeconds)}`, `Ringing... ${formatCallTimer(assistantCallSeconds)}`)}
                    </p>
                  </div>

                  <div className="flex flex-col items-center gap-5">
                    <div className="relative flex items-center justify-center">
                      <span className="absolute w-36 h-36 rounded-full border border-emerald-400/25 animate-ping" />
                      <span className="absolute w-28 h-28 rounded-full border border-emerald-400/45 animate-pulse" />
                      <div className="relative w-24 h-24 rounded-full ring-4 ring-emerald-400/80 overflow-hidden bg-slate-900 shadow-2xl">
                        <img
                          src={assistantAvatar}
                          alt={assistantDisplayName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="text-lg font-extrabold tracking-tight text-white">
                        {assistantDisplayName}
                      </h3>
                      <p className="text-xs text-emerald-200/90 max-w-xs mx-auto">
                        {t('কল সংযুক্ত হচ্ছে... ১ সেকেন্ডের মধ্যে রিসিভ করা হবে', 'Connecting call... answering within 1 second')}
                      </p>
                    </div>
                  </div>

                  <div className="pb-4 flex flex-col items-center gap-2">
                    <button
                      type="button"
                      onClick={endVoiceAssistantCall}
                      aria-label="Cancel Call"
                      className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-700 active:scale-95 text-white flex items-center justify-center shadow-xl shadow-rose-950/50 cursor-pointer transition-all"
                    >
                      <PhoneOff className="w-6 h-6" />
                    </button>
                    <span className="text-[11px] font-semibold text-rose-300">
                      {t('কল কাটুন', 'End Call')}
                    </span>
                  </div>
                </div>
              ) : assistantCallPhase === 'ended' ? (
                /* Ended Call Screen with Quick Redial */
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-slate-950 to-slate-900 text-white space-y-5">
                  <div className="w-18 h-18 rounded-full ring-2 ring-emerald-500/60 overflow-hidden bg-slate-800">
                    <img
                      src={assistantAvatar}
                      alt={assistantDisplayName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-base font-extrabold text-white">
                      {t('ভয়েস কল সম্পন্ন হয়েছে', 'Voice Call Ended')}
                    </h4>
                    <p className="text-xs text-slate-400 tabular-nums">
                      {t(`কলের স্থায়িত্ব: ${formatCallTimer(assistantCallSeconds)}`, `Duration: ${formatCallTimer(assistantCallSeconds)}`)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => openShopAssistantTab(true)}
                      className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <PhoneCall className="w-4 h-4" />
                      <span>{t('আবার কল করুন', 'Call Again')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('chat')}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs cursor-pointer transition-colors"
                    >
                      {t('লাইভ চ্যাটে যান', 'Open Chat')}
                    </button>
                  </div>
                </div>
              ) : (
                <>
              {/* Active Connected In-Call Top Bar */}
              <div className="px-3.5 py-2.5 bg-gradient-to-r from-slate-950 via-emerald-950 to-slate-950 text-white border-b border-emerald-800/50 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative w-10 h-10 rounded-full ring-2 ring-emerald-400/70 bg-slate-900 shrink-0">
                      <img
                        src={assistantAvatar}
                        alt={assistantDisplayName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full rounded-full object-cover"
                      />
                      {isAssistantSpeaking && (
                        <span className="absolute -inset-1 rounded-full border-2 border-emerald-400 animate-ping opacity-60 pointer-events-none" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-extrabold text-white truncate">
                          {assistantDisplayName}
                        </span>
                        <span className="text-[10px] font-mono text-emerald-300 tabular-nums shrink-0">
                          · {formatCallTimer(assistantCallSeconds)}
                        </span>
                      </div>
                      <p className={`text-[10.5px] truncate ${assistantMicHint ? 'text-amber-200 font-semibold' : 'text-emerald-200/90'}`}>
                        {assistantMicHint
                          ? assistantMicHint
                          : isAssistantSpeaking
                          ? t('কথা বলছেন · মানুষের মতো স্বাভাবিক কণ্ঠ', 'Speaking · Natural Human Voice')
                          : isAssistantListening
                          ? t('শুনছেন... আপনার প্রশ্ন বলুন', 'Listening to your question...')
                          : isAssistantThinking
                          ? t('পণ্য ও তথ্য খুঁজছেন...', 'Checking live catalog...')
                          : t('কানেক্টেড · পণ্য, দাম বা অর্ডার জিজ্ঞাসা করুন', 'Connected · Ask about products or orders')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const nextLang = assistantVoiceLang === 'en-US' ? 'bn-BD' : 'en-US';
                        setAssistantVoiceLang(nextLang);
                      }}
                      title={t('ভয়েস ভাষা পরিবর্তন', 'Switch Speech Language')}
                      className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-bold border border-slate-700 cursor-pointer"
                    >
                      <span
                        className={`px-1.5 py-0.5 rounded-md ${
                          assistantVoiceLang === 'en-US' ? 'bg-emerald-600 text-white' : 'text-slate-400'
                        }`}
                      >
                        EN
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-md ${
                          assistantVoiceLang === 'bn-BD' ? 'bg-emerald-600 text-white' : 'text-slate-400'
                        }`}
                      >
                        বাংলা
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !assistantSpeakerOn;
                        setAssistantSpeakerOn(next);
                        if (!next) {
                          stopAllVoicePlayback();
                          setIsAssistantSpeaking(false);
                        } else {
                          unlockVoiceAudio();
                        }
                      }}
                      aria-label={assistantSpeakerOn ? 'Mute Assistant Voice' : 'Unmute Assistant Voice'}
                      title={assistantSpeakerOn ? t('স্পিকার বন্ধ করুন', 'Mute Voice') : t('স্পিকার চালু করুন', 'Unmute Voice')}
                      className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                        assistantSpeakerOn
                          ? 'bg-emerald-600/30 border-emerald-500/50 text-emerald-200'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      {assistantSpeakerOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        unlockVoiceAudio();
                        const greet = lang === 'en' ? SHOP_ASSISTANT_GREETING_EN : SHOP_ASSISTANT_GREETING_BN;
                        void speakAssistantVoice(greet, false);
                      }}
                      title={t('স্বাগত বার্তা আবার শুনুন', 'Replay Greeting')}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={endVoiceAssistantCall}
                      title={t('কল কাটুন', 'End Call')}
                      aria-label="Hang Up Call"
                      className="px-2 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px] flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <PhoneOff className="w-3 h-3" />
                      <span className="hidden sm:inline">{t('কাটুন', 'End')}</span>
                    </button>
                  </div>
                </div>

                {/* Hands-free voice bar + Delivery Estimator toggle */}
                <div className="mt-2 pt-2 border-t border-emerald-800/40 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={startAssistantMicListening}
                      className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                        isAssistantListening
                          ? 'bg-rose-600 text-white'
                          : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                      }`}
                    >
                      {isAssistantListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                      <span>
                        {isAssistantListening
                          ? t('মাইক বন্ধ করুন', 'Stop Listening')
                          : t('কথা বলতে ট্যাপ করুন', 'Tap to Speak')}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowDeliveryEstimator((v) => !v)}
                      className={`px-2.5 py-1.5 rounded-lg font-bold flex items-center gap-1 border cursor-pointer transition-colors ${
                        showDeliveryEstimator
                          ? 'bg-emerald-700/70 border-emerald-400 text-white'
                          : 'bg-slate-900/70 border-emerald-700/60 text-emerald-200 hover:bg-slate-800'
                      }`}
                      title={t('ডেলিভারি চার্জ ও সময় হিসাব করুন', 'Calculate Delivery Fee & ETA')}
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      <span>{t('ডেলিভারি হিসাব', 'Delivery Calc')}</span>
                      {showDeliveryEstimator ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                  </div>

                  <label className="flex items-center gap-1.5 text-emerald-100/90 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoListenHandsFree}
                      onChange={(e) => setAutoListenHandsFree(e.target.checked)}
                      className="w-3.5 h-3.5 accent-emerald-400 rounded"
                    />
                    <span>{t('অটো-লিসেন', 'Auto-Mic')}</span>
                  </label>
                </div>

                {/* Inline Delivery Fee & Free Shipping Estimator */}
                {showDeliveryEstimator && (() => {
                  const dhakaIn = Number(settings.deliveryFees?.dhakaInside ?? 70);
                  const dhakaSubFee = Number(settings.deliveryFees?.dhakaSub ?? 100);
                  const dhakaOutFee = Number(settings.deliveryFees?.dhakaOutside ?? 130);
                  const cartSub = cart.reduce((sum, item) => sum + getPartnerPriceInfo(item.product, item.quantity).unitPrice * item.quantity, 0);
                  const freeCfg = settings.organicMarketing?.freeShippingBar;
                  const threshold = Number(freeCfg?.thresholdBdt ?? 1500);
                  const unlockedFree = Boolean(freeCfg?.enabled && cartSub >= threshold);
                  const selectedFee = unlockedFree
                    ? 0
                    : estimatorZone === 'dhakaInside'
                    ? dhakaIn
                    : estimatorZone === 'dhakaSub'
                    ? dhakaSubFee
                    : dhakaOutFee;
                  return (
                    <div className="mt-2 p-2.5 rounded-xl bg-slate-900/90 border border-emerald-700/50 space-y-2 text-[11px]">
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { id: 'dhakaInside' as const, label: t(`ঢাকা ৳${dhakaIn}`, `Dhaka ৳${dhakaIn}`), eta: t('২৪-৪৮ ঘণ্টা', '24-48h') },
                          { id: 'dhakaSub' as const, label: t(`সাব-ঢাকা ৳${dhakaSubFee}`, `Sub ৳${dhakaSubFee}`), eta: t('৪৮ ঘণ্টা', '48h') },
                          { id: 'dhakaOutside' as const, label: t(`সারাদেশ ৳${dhakaOutFee}`, `Nation ৳${dhakaOutFee}`), eta: t('৪৮-৭২ ঘণ্টা', '48-72h') }
                        ].map((z) => (
                          <button
                            key={z.id}
                            type="button"
                            onClick={() => setEstimatorZone(z.id)}
                            className={`py-1.5 px-2 rounded-lg border text-center cursor-pointer transition-colors ${
                              estimatorZone === z.id
                                ? 'bg-emerald-600 border-emerald-400 text-white font-bold'
                                : 'bg-slate-950/70 border-slate-700 text-slate-300'
                            }`}
                          >
                            <span className="block text-[10.5px]">{z.label}</span>
                            <span className="block text-[9px] opacity-80">{z.eta}</span>
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center justify-between text-[10.5px] text-emerald-200 tabular-nums">
                        <span>
                          {unlockedFree
                            ? t('আপনার কার্টে ফ্রি ডেলিভারি আনলক হয়েছে!', 'Free shipping unlocked on your cart!')
                            : t(
                                `আনুমানিক চার্জ: ৳${selectedFee} · ফ্রি ডেলিভারির জন্য ৳${threshold}+ অর্ডার`,
                                `Estimated fee: ৳${selectedFee} · Free ship at ৳${threshold}+`
                              )}
                        </span>
                        <span className="font-mono font-black text-emerald-300">৳{selectedFee}</span>
                      </div>
                    </div>
                  );
                })()}

                {/* Currently Viewed Product Quick Context Bar */}
                {selectedProductForPage && (
                  <div className="mt-2 pt-2 border-t border-emerald-800/40 flex items-center justify-between gap-2 text-[10.5px]">
                    <span className="text-emerald-100/90 truncate flex items-center gap-1.5 min-w-0">
                      <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span className="truncate">
                        {lang === 'bn'
                          ? selectedProductForPage.titleBn || selectedProductForPage.title
                          : selectedProductForPage.title}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void askShopAssistant(
                          lang === 'bn'
                            ? `${selectedProductForPage.titleBn || selectedProductForPage.title} এই পণ্যটির দাম, স্টক ও ডেলিভারি সম্পর্কে বলুন`
                            : `Tell me the price, stock and delivery info for ${selectedProductForPage.title}`,
                          false
                        )
                      }
                      className="px-2 py-1 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-[10px] shrink-0 cursor-pointer whitespace-nowrap"
                    >
                      {t('এই পণ্য নিয়ে জানুন →', 'Ask About This →')}
                    </button>
                  </div>
                )}
              </div>

              {/* Conversation & Live Product Recommendations Stream */}
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 space-y-3 text-xs">
                {assistantMessages.map((msg) => {
                  const isUser = msg.role === 'user';
                  return (
                    <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                      {!isUser && (
                        <div className="flex items-center gap-1.5 mb-1 px-0.5">
                          <img
                            src={assistantAvatar}
                            alt={assistantDisplayName}
                            referrerPolicy="no-referrer"
                            className="w-4 h-4 rounded-full object-cover border border-emerald-500/60"
                          />
                          <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                            {assistantDisplayName}
                          </span>
                        </div>
                      )}
                      <div
                        className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 shadow-xs ${
                          isUser
                            ? 'bg-emerald-700 text-white rounded-br-sm'
                            : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 rounded-bl-sm border border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <p className="whitespace-pre-line break-words leading-relaxed text-[12.5px]">
                          {msg.text}
                        </p>

                        {/* Live Order Status Card inside Shop Assistant */}
                        {!isUser && msg.matchedOrder && (
                          <div className="mt-2.5 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-mono font-black text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                                <Truck className="w-3.5 h-3.5" />
                                #{msg.matchedOrder.id}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold">
                                {lang === 'bn' ? msg.matchedOrder.statusLabelBn : msg.matchedOrder.statusLabelEn}
                              </span>
                            </div>
                            {msg.matchedOrder.itemsSummary && (
                              <p className="text-[11px] text-slate-700 dark:text-slate-300 truncate">
                                {msg.matchedOrder.itemsSummary}
                              </p>
                            )}
                            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                              <span>{t('মোট বিল:', 'Total:')} ৳{msg.matchedOrder.total.toLocaleString()}</span>
                              <button
                                type="button"
                                onClick={() => handleQuickAction(`view_track_${msg.matchedOrder!.id}`)}
                                className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-emerald-600 text-white text-[10px] font-bold cursor-pointer hover:opacity-90 flex items-center gap-1"
                              >
                                <ArrowUpRight className="w-3 h-3" />
                                <span>{t('ট্র্যাকিং দেখুন', 'Track Page')}</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* 1-Click Promo Coupon Card inside Shop Assistant */}
                        {!isUser && msg.matchedCoupon && (
                          <div className="mt-2.5 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-dashed border-amber-400 dark:border-amber-700 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                <Tag className="w-3 h-3" />
                                {lang === 'bn' ? msg.matchedCoupon.discountTextBn : msg.matchedCoupon.discountTextEn}
                              </span>
                              <p className="font-mono font-black text-sm text-slate-900 dark:text-white tracking-wider">
                                {msg.matchedCoupon.code}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(msg.matchedCoupon!.code).catch(() => {});
                                setCopiedCouponCode(msg.matchedCoupon!.code);
                                addToast('success', t('কুপন কোড কপি হয়েছে!', 'Coupon Code Copied!'), msg.matchedCoupon!.code);
                                setTimeout(() => setCopiedCouponCode(null), 2000);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[10.5px] shrink-0 cursor-pointer flex items-center gap-1"
                            >
                              {copiedCouponCode === msg.matchedCoupon.code ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {copiedCouponCode === msg.matchedCoupon.code
                                  ? t('কপি হয়েছে', 'Copied')
                                  : t('কোড কপি', 'Copy Code')}
                              </span>
                            </button>
                          </div>
                        )}

                        {/* Direct Interactive Product Cards shown when customer asks for products */}
                        {!isUser && Array.isArray(msg.products) && msg.products.length > 0 && (
                          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                            {msg.products.map((rp) => {
                              const liveProd: Product | undefined = products.find((p) => p.id === rp.id);
                              const titleShow =
                                lang === 'bn'
                                  ? liveProd?.titleBn || rp.titleBn || rp.title
                                  : liveProd?.title || rp.title;
                              const unitPrice = liveProd ? getPartnerPriceInfo(liveProd, 1).unitPrice : rp.price;
                              const origPrice = liveProd?.originalPrice || rp.originalPrice;
                              const stockCount = liveProd ? liveProd.stock : rp.stock;
                              const thumb = liveProd?.images?.[0] || rp.image;

                              return (
                                <div
                                  key={`${msg.id}-prod-${rp.id}`}
                                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                                >
                                  <div className="flex items-center gap-2.5">
                                    {thumb ? (
                                      <img
                                        src={thumb}
                                        alt={titleShow}
                                        referrerPolicy="no-referrer"
                                        className="w-14 h-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                      />
                                    ) : (
                                      <div className="w-14 h-14 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center shrink-0">
                                        <Package className="w-5 h-5 text-slate-400" />
                                      </div>
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <p className="text-[11.5px] font-bold text-slate-900 dark:text-white line-clamp-2 leading-snug">
                                        {titleShow}
                                      </p>
                                      <div className="flex items-baseline gap-1.5 mt-1 tabular-nums">
                                        <span className="text-xs font-black text-emerald-700 dark:text-emerald-400">
                                          ৳{Number(unitPrice || 0).toLocaleString()}
                                        </span>
                                        {origPrice && Number(origPrice) > Number(unitPrice) && (
                                          <span className="text-[10px] text-slate-400 line-through">
                                            ৳{Number(origPrice).toLocaleString()}
                                          </span>
                                        )}
                                        <span
                                          className={`text-[10px] font-semibold ${
                                            stockCount > 0
                                              ? 'text-emerald-600 dark:text-emerald-400'
                                              : 'text-rose-500'
                                          }`}
                                        >
                                          {stockCount > 0 ? t('· স্টকে আছে', '· In Stock') : t('· স্টক শেষ', '· Out of Stock')}
                                        </span>
                                      </div>
                                    </div>
                                  </div>

                                  {liveProd && (
                                    <div className="grid grid-cols-3 gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          openProductPage(liveProd);
                                          setIsWhatsAppOpen(false);
                                        }}
                                        className="py-1.5 px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 text-slate-700 dark:text-slate-200 text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                                      >
                                        <Eye className="w-3 h-3" />
                                        <span>{t('দেখুন', 'View')}</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={liveProd.stock <= 0}
                                        onClick={() => {
                                          addToCart(liveProd, 1);
                                        }}
                                        className="py-1.5 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-800 dark:text-slate-100 text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                                      >
                                        <ShoppingCart className="w-3 h-3" />
                                        <span>{t('কার্ট', '+ Cart')}</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={liveProd.stock <= 0}
                                        onClick={() => {
                                          openOneClickCheckout(liveProd);
                                          setIsWhatsAppOpen(false);
                                        }}
                                        className="py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                                      >
                                        <ShoppingBag className="w-3 h-3" />
                                        <span>{t('অর্ডার', 'Order')}</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Quick follow-up prompts */}
                        {!isUser && Array.isArray(msg.quickFollowUps) && msg.quickFollowUps.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                            {msg.quickFollowUps.map((fq, fqIdx) => (
                              <button
                                key={`${msg.id}-fq-${fqIdx}`}
                                type="button"
                                onClick={() => void askShopAssistant(fq, false)}
                                className="px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-semibold text-[10.5px] cursor-pointer text-left"
                              >
                                {fq}
                              </button>
                            ))}
                          </div>
                        )}

                        <div
                          className={`flex items-center justify-between gap-2 mt-1.5 text-[10px] tabular-nums ${
                            isUser ? 'text-emerald-100/80' : 'text-slate-400'
                          }`}
                        >
                          {!isUser ? (
                            <button
                              type="button"
                              onClick={() => {
                                unlockVoiceAudio();
                                void speakAssistantVoice(msg.spokenText || msg.text, false);
                              }}
                              className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                            >
                              <Volume2 className="w-3 h-3" />
                              <span>{t('ভয়েসে শুনুন', 'Listen')}</span>
                            </button>
                          ) : (
                            <span />
                          )}
                          <span>{msg.time}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {isAssistantThinking && (
                  <div className="inline-flex items-center gap-2 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 text-[11px] px-3.5 py-2.5 rounded-2xl rounded-bl-sm border border-slate-200 dark:border-slate-800 shadow-2xs">
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '300ms' }} />
                    </span>
                    <span className="font-medium">{t('শপ অ্যাসিস্ট্যান্ট উত্তর তৈরি করছে...', 'Checking catalog & preparing reply...')}</span>
                  </div>
                )}

                {/* Collapsible Secondary Browser Call to Live Agent */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowDirectCallOptions((v) => !v)}
                    className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 flex items-center gap-1.5 cursor-pointer"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>
                      {showDirectCallOptions
                        ? t('সরাসরি ব্রাউজার কল অপশন লুকান', 'Hide Direct Support Call')
                        : t('প্রয়োজনে সরাসরি সাপোর্ট টিমে কল করুন →', 'Need direct agent call? →')}
                    </span>
                  </button>

                  {showDirectCallOptions && (
                    <div className="mt-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={callerName}
                          onChange={(e) => setCallerName(e.target.value)}
                          placeholder={t('আপনার নাম', 'Your name')}
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white"
                        />
                        <input
                          type="tel"
                          value={callerPhone}
                          onChange={(e) => setCallerPhone(e.target.value)}
                          placeholder="01XXXXXXXXX"
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleLaunchBackendCall()}
                        className="w-full py-2 rounded-lg bg-slate-900 dark:bg-emerald-700 hover:bg-slate-800 dark:hover:bg-emerald-600 text-white font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>{t('সরাসরি সাপোর্ট ডেস্কে কল করুন', 'Start Live Agent Call')}</span>
                      </button>
                    </div>
                  )}
                </div>

                <div ref={assistantEndRef} />
              </div>

              {/* Quick Topic & Budget Filter Strip */}
              <div className="bg-white dark:bg-slate-900 px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto scrollbar-none text-[11px] shrink-0">
                {[
                  t('সব প্রোডাক্ট দেখাও', 'Show top products'),
                  t('৫০০ টাকার নিচে পণ্য', 'Products under 500'),
                  t('১০০০ টাকার নিচে পণ্য', 'Products under 1000'),
                  t('ফ্রি ডেলিভারি পণ্য', 'Free delivery items'),
                  t('ফ্ল্যাশ সেল অফার', 'Flash sale deals'),
                  t('আমার অর্ডার ট্র্যাক করুন', 'Track my order'),
                  t('ডিসকাউন্ট কুপন আছে?', 'Discount offers?'),
                  t('ডেলিভারি চার্জ কত?', 'Delivery charges?')
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void askShopAssistant(chip, false)}
                    className="whitespace-nowrap bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-colors"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {/* Voice + Text Composer */}
              <div className="bg-white dark:bg-slate-900 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:py-2.5 flex items-center gap-2 border-t border-slate-200 dark:border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={startAssistantMicListening}
                  aria-label="Speak to Shop Assistant"
                  title={isAssistantListening ? t('মাইক থামান', 'Stop Microphone') : t('মাইকে কথা বলুন', 'Speak Question')}
                  className={`p-2.5 rounded-xl cursor-pointer shrink-0 transition-colors ${
                    isAssistantListening
                      ? 'bg-rose-600 text-white animate-pulse'
                      : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  {isAssistantListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
                <input
                  type="text"
                  placeholder={t('যেকোনো পণ্য বা প্রশ্ন লিখুন বা মাইকে বলুন...', 'Ask about any product, price, or delivery...')}
                  value={assistantInput}
                  onChange={(e) => setAssistantInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void askShopAssistant(assistantInput, false);
                  }}
                  className="flex-1 bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-xs rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => void askShopAssistant(assistantInput, false)}
                  disabled={isAssistantThinking || !assistantInput.trim()}
                  aria-label="Ask Shop Assistant"
                  className="p-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl cursor-pointer shrink-0 disabled:opacity-40 transition-colors"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
};
