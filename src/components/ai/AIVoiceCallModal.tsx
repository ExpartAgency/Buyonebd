import React, { useState, useEffect, useRef } from 'react';
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Package,
  MapPin,
  CreditCard,
  ChevronDown,
  ChevronUp,
  Send,
  Headphones,
  CalendarClock,
  BadgeCheck,
  Truck,
  Globe
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { DEFAULT_SHOP_ASSISTANT_AVATAR } from '../../assets/defaultAssets';
import { audioEngine } from '../../utils/soundEffects';
import {
  preloadStudioTts,
  speakClearText,
  stopAllVoicePlayback,
  unlockVoiceAudio
} from '../../utils/voiceAudio';
import confetti from 'canvas-confetti';

export const AIVoiceCallModal: React.FC = () => {
  const {
    activeCallOrder,
    isCallRinging,
    isCallActive,
    answerAICall,
    declineAICall,
    finishAICall,
    activeBrowserCall,
    answerBrowserCallFromBackend,
    answerIncomingCustomerCall,
    webrtcAudioStatus,
    isBrowserCallMicMuted,
    toggleBrowserCallMicMute,
    appendBrowserCallMessage,
    endBrowserCallSession,
    orders,
    settings,
    lang,
    t
  } = useStore();

  const [callDuration, setCallDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [isThinkingReply, setIsThinkingReply] = useState(false);
  const [showOrderDetails, setShowOrderDetails] = useState(true);
  const [callLang, setCallLang] = useState<'bn' | 'en'>(lang === 'en' ? 'en' : 'bn');
  const [transcript, setTranscript] = useState<{ speaker: 'ai' | 'customer'; text: string; textBn: string; time: string }[]>([]);
  const [callPhase, setCallPhase] = useState<'greeting' | 'confirming' | 'finished_confirmed' | 'finished_cancelled' | 'finished_callback'>('greeting');
  const [liveTalkInput, setLiveTalkInput] = useState('');
  const [isListeningMic, setIsListeningMic] = useState(false);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const browserTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastSpokenMessageIdRef = useRef<string>('');
  const recognitionRef = useRef<any>(null);
  const hasSubmittedDecisionRef = useRef(false);
  const isSpeakerOnRef = useRef<boolean>(true);
  isSpeakerOnRef.current = isSpeakerOn;

  useEffect(() => {
    setCallLang(lang === 'en' ? 'en' : 'bn');
  }, [lang, activeCallOrder?.id, activeBrowserCall?.id]);

  const preferredVoiceName = (() => {
    const raw = settings.aiCallSettings.voiceName;
    const isFemaleAgent =
      settings.aiCallSettings.agentGender !== 'male' ||
      /sumana|suhana|সুমনা|সুহানা/i.test(settings.aiCallSettings.agentName || '');
    if (isFemaleAgent) {
      if (raw === 'Aoede' || raw === 'Kore' || raw === 'Zephyr') return raw;
      return 'Aoede';
    }
    return raw || 'Puck';
  })();
  const preferredVoiceStyle =
    settings.aiCallSettings.humanTone ||
    'Smart, warm, smiling 23-year-old Bangladeshi woman in Dhaka speaking fluent native Bengali with crystal-clear pronunciation, crisp consonants, gentle natural pauses, and close-mic studio clarity.';

  const assistantAvatarUrl =
    settings.aiCallSettings?.assistantAvatarUrl?.trim() || DEFAULT_SHOP_ASSISTANT_AVATAR;
  const agentDisplayName = settings.aiCallSettings?.agentName || (callLang === 'bn' ? 'সুমনা' : 'Sumana');

  const isBackendBrowserCall = !!activeBrowserCall && activeBrowserCall.status !== 'ended';
  const linkedBrowserOrder = activeBrowserCall?.orderId
    ? orders.find((o) => o.id === activeBrowserCall.orderId)
    : undefined;

  const displayOrder = isBackendBrowserCall ? linkedBrowserOrder : activeCallOrder;
  const isSupportCall = isBackendBrowserCall || activeCallOrder?.id?.startsWith('SUP-');

  const stopAllAudio = () => {
    try {
      audioEngine.stopPhoneRingtone();
      stopAllVoicePlayback();
    } catch {
      // ignore
    }
    setAiSpeaking(false);
  };

  // Ringtone vs outgoing ringback control
  useEffect(() => {
    const isIncomingRing =
      isCallRinging ||
      (isBackendBrowserCall && activeBrowserCall?.status === 'ringing_customer');
    const isOutgoingRing =
      !isCallRinging && isBackendBrowserCall && activeBrowserCall?.status === 'ringing_backend';

    if (isIncomingRing) {
      audioEngine.startPhoneRingtone();
    } else if (isOutgoingRing) {
      audioEngine.startOutgoingRingback();
    } else {
      audioEngine.stopPhoneRingtone();
    }
    return () => {
      audioEngine.stopPhoneRingtone();
    };
  }, [isCallRinging, isBackendBrowserCall, activeBrowserCall?.status]);

  // Backend browser call timer & auto-speaking assistant/AI replies
  useEffect(() => {
    if (!isBackendBrowserCall || activeBrowserCall?.status !== 'connected') {
      if (browserTimerRef.current) clearInterval(browserTimerRef.current);
      return;
    }

    setCallDuration(0);
    lastSpokenMessageIdRef.current = '';
    browserTimerRef.current = setInterval(() => {
      setCallDuration((prev) => prev + 1);
    }, 1000);

    return () => {
      if (browserTimerRef.current) clearInterval(browserTimerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopAllAudio();
    };
  }, [isBackendBrowserCall, activeBrowserCall?.id, activeBrowserCall?.status]);

  // Automatically speak any new assistant or AI messages added to the active browser call
  useEffect(() => {
    if (!isBackendBrowserCall || activeBrowserCall?.status !== 'connected') return;
    const list = activeBrowserCall.transcript || [];
    if (list.length === 0) return;
    const latestMsg = list[list.length - 1];
    if (!latestMsg || latestMsg.id === lastSpokenMessageIdRef.current) return;
    lastSpokenMessageIdRef.current = latestMsg.id || `${list.length}`;
    if (latestMsg.speaker === 'assistant' || latestMsg.speaker === 'ai') {
      void speakText(callLang === 'bn' ? latestMsg.textBn || latestMsg.text : latestMsg.text);
    }
  }, [isBackendBrowserCall, activeBrowserCall?.status, activeBrowserCall?.transcript?.length, callLang]);

  const buildOrderContextPayload = () => {
    const ord = displayOrder;
    if (!ord) return undefined;
    const itemsSummary = (ord.items || [])
      .map((i) => `${i.productTitle} x${i.quantity}`)
      .join(', ');
    const addr = [ord.customer?.address, ord.customer?.thana, ord.customer?.district]
      .filter(Boolean)
      .join(', ');
    return {
      id: ord.id,
      customerName: ord.customer?.name || 'Customer',
      itemsSummary,
      total: Number(ord.pricing?.total || 0),
      paymentMethod: ord.payment?.method || 'Cash on Delivery',
      deliveryAddress: addr,
      status: ord.status
    };
  };

  // Build executive polite greeting script for AI verification & concierge calls
  const buildGreetingScripts = () => {
    if (!activeCallOrder) return { bn: '', en: '' };
    const customerName = activeCallOrder.customer.name || (callLang === 'bn' ? 'সম্মানিত গ্রাহক' : 'Valued Customer');
    const storeLabelBn = settings.storeNameBn || settings.storeName || 'বাইওয়ান বিডি';
    const storeLabelEn = settings.storeName || 'BuyOne BD';

    if (activeCallOrder.id?.startsWith('SUP-')) {
      return {
        bn: `আসসালামু আলাইকুম ${customerName}! ${storeLabelBn} এক্সিকিউটিভ কাস্টমার কেয়ার ডেস্ক থেকে আমি ${agentDisplayName} বলছি। আপনার অর্ডার বা যেকোনো পণ্যের বিষয়ে কীভাবে সহায়তা করতে পারি?`,
        en: `Assalamu Alaikum ${customerName}, this is ${agentDisplayName} from the ${storeLabelEn} Executive Support Desk. How may I assist you with your order or product inquiry today?`
      };
    }

    const totalItemsCount = activeCallOrder.items.reduce((sum, i) => sum + i.quantity, 0);
    const firstItem = activeCallOrder.items[0];
    const itemTitleBn = firstItem?.productTitleBn || firstItem?.productTitle || 'পণ্য';
    const itemTitleEn = firstItem?.productTitle || 'product';
    const totalAmount = activeCallOrder.pricing.total;
    const district = activeCallOrder.customer.district || '';
    const fullAddr = [activeCallOrder.customer.address, district].filter(Boolean).join(', ');
    const isDhaka = district.toLowerCase().includes('dhaka');
    const etaBn = isDhaka ? '২৪ থেকে ৪৮ ঘন্টার মধ্যে' : '৪৮ থেকে ৭২ ঘন্টার মধ্যে';
    const etaEn = isDhaka ? 'within 24 to 48 hours' : 'within 48 to 72 hours';
    const payMethodBn = activeCallOrder.payment?.method === 'cod' ? 'ক্যাশ অন ডেলিভারি' : (activeCallOrder.payment?.method || 'ক্যাশ অন ডেলিভারি');
    const payMethodEn = activeCallOrder.payment?.method === 'cod' ? 'Cash on Delivery' : (activeCallOrder.payment?.method || 'Cash on Delivery');

    const customBn = settings.aiCallSettings?.banglaScript?.trim();
    const resolvedBn = customBn
      ? customBn
          .replace(/\{customer_name\}/gi, customerName)
          .replace(/\{product_name\}/gi, `${totalItemsCount} টি ${itemTitleBn}`)
          .replace(/\{total_amount\}/gi, String(totalAmount))
          .replace(/\{customer_address\}/gi, fullAddr)
          .replace(/\{store_name\}/gi, storeLabelBn)
      : `আসসালামু আলাইকুম ${customerName}! ${storeLabelBn} ভেরিফিকেশন ডেস্ক থেকে আমি ${agentDisplayName} বলছি। অর্ডার নম্বর ${activeCallOrder.id}-এ আপনি ${totalItemsCount} টি পণ্য (${itemTitleBn}) অর্ডার করেছেন, ${payMethodBn}-তে মোট প্রদেয় ${totalAmount} টাকা এবং ঠিকানা ${fullAddr}। ইনশাআল্লাহ ${etaBn} পার্সেলটি পৌঁছে যাবে। অর্ডারটি নিশ্চিত করতে ১ চাপুন, বাতিল করতে ২ চাপুন, অথবা কলব্যাকের জন্য ৩ চাপুন। কোনো প্রশ্ন থাকলে সরাসরি জিজ্ঞাসা করতে পারেন।`;

    return {
      bn: resolvedBn,
      en: `Assalamu Alaikum ${customerName}, this is ${agentDisplayName} from the ${storeLabelEn} Executive Verification Desk regarding Order ${activeCallOrder.id}. We have ${totalItemsCount} item(s) including ${itemTitleEn}, payable via ${payMethodEn} at ${totalAmount} BDT to ${fullAddr}, estimated delivery ${etaEn}. Press 1 to confirm dispatch, 2 to cancel, or 3 for a callback. Feel free to ask any question first.`
    };
  };

  // Pre-fetch natural Gemini human voice WAV into client cache during call ringing
  useEffect(() => {
    if (isCallRinging && activeCallOrder) {
      const scripts = buildGreetingScripts();
      const textToPreload = callLang === 'bn' ? scripts.bn : scripts.en;

      preloadStudioTts(textToPreload, {
        voice: preferredVoiceName,
        style: preferredVoiceStyle,
        lang: callLang
      });

      const confirmPreload =
        callLang === 'bn'
          ? activeCallOrder.id?.startsWith('SUP-')
            ? 'অসংখ্য ধন্যবাদ! আমাদের সাথে থাকার জন্য ধন্যবাদ, ভালো থাকবেন।'
            : 'অসংখ্য ধন্যবাদ! আপনার অর্ডারটি সফলভাবে নিশ্চিত হয়েছে। খুব দ্রুত পার্সেলটি পাঠিয়ে দেওয়া হবে।'
          : activeCallOrder.id?.startsWith('SUP-')
          ? 'Thank you for contacting BuyOne BD executive support. Have a wonderful day!'
          : 'Thank you! Your order is verified and scheduled for priority dispatch.';
      preloadStudioTts(confirmPreload, {
        voice: preferredVoiceName,
        style: preferredVoiceStyle,
        lang: callLang
      });
    }
  }, [isCallRinging, activeCallOrder?.id, callLang, preferredVoiceName]);

  // AI order call active flow
  useEffect(() => {
    if (isCallActive && activeCallOrder && !isBackendBrowserCall) {
      hasSubmittedDecisionRef.current = false;
      setCallDuration(0);
      setCallPhase('confirming');
      setShowOrderDetails(true);
      timerRef.current = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);

      const scripts = buildGreetingScripts();

      setTranscript([
        {
          speaker: 'ai',
          text: scripts.en,
          textBn: scripts.bn,
          time: '00:01'
        }
      ]);

      void speakText(callLang === 'bn' ? scripts.bn : scripts.en);

      return () => {
        if (timerRef.current) clearInterval(timerRef.current);
        stopAllAudio();
      };
    }
    hasSubmittedDecisionRef.current = false;
  }, [isCallActive, activeCallOrder?.id, isBackendBrowserCall]);

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const speakText = async (text: string, overrideLang?: 'bn' | 'en'): Promise<void> => {
    if (!isSpeakerOnRef.current || !text.trim()) return;
    setAiSpeaking(true);
    try {
      await speakClearText(text, {
        voice: preferredVoiceName,
        style: preferredVoiceStyle,
        speed: settings.aiCallSettings.voiceSpeed || 1.0,
        lang: overrideLang || callLang,
        preferStudioTts: true,
        fastStartMs: 7000,
        onStart: () => {
          if (isSpeakerOnRef.current) setAiSpeaking(true);
        },
        onEnd: () => setAiSpeaking(false)
      });
    } catch {
      setAiSpeaking(false);
    }
  };

  const askAndSpeakExecutiveReply = async (customerText: string) => {
    if (isBackendBrowserCall && webrtcAudioStatus === 'live_audio') return;
    setIsThinkingReply(true);
    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: customerText,
          lang: callLang,
          callMode: isBackendBrowserCall ? 'support_call' : 'order_verification',
          agentName: agentDisplayName,
          orderContext: buildOrderContextPayload(),
          keywordRules: settings.aiKeywordRules || []
        })
      });
      const data = await resp.json().catch(() => null);
      const reply = String(data?.reply || '').trim();
      if (reply) {
        if (activeBrowserCall && isBackendBrowserCall) {
          appendBrowserCallMessage(activeBrowserCall.id, 'ai', reply, reply);
        } else if (isCallActive) {
          setTranscript((prev) => [
            ...prev,
            {
              speaker: 'ai',
              text: reply,
              textBn: reply,
              time: formatDuration(callDuration)
            }
          ]);
          void speakText(reply);
        }
      }
    } catch {
      // graceful recovery
    } finally {
      setIsThinkingReply(false);
    }
  };

  const handleToggleCallLanguage = () => {
    const nextLang: 'bn' | 'en' = callLang === 'bn' ? 'en' : 'bn';
    setCallLang(nextLang);
    unlockVoiceAudio();
    const switchNotice =
      nextLang === 'bn'
        ? `নিশ্চয়ই, এখন থেকে আমি বাংলায় কথা বলছি। অর্ডারটি নিশ্চিত করতে ১ চাপুন অথবা আপনার প্রশ্নটি বলুন।`
        : `Certainly, continuing in English. You may press 1 to confirm your order or ask me any question.`;
    if (isBackendBrowserCall && activeBrowserCall) {
      appendBrowserCallMessage(activeBrowserCall.id, 'ai', switchNotice, switchNotice);
    } else if (isCallActive) {
      setTranscript((prev) => [
        ...prev,
        { speaker: 'ai', text: switchNotice, textBn: switchNotice, time: formatDuration(callDuration) }
      ]);
      void speakText(switchNotice, nextLang);
    }
  };

  const callMediaRecorderRef = useRef<MediaRecorder | null>(null);
  const callMediaStreamRef = useRef<MediaStream | null>(null);
  const callRecordedChunksRef = useRef<Blob[]>([]);

  const handleToggleVoiceMic = async () => {
    unlockVoiceAudio();
    if (!activeBrowserCall && !isCallActive) return;

    if (isListeningMic) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      try {
        if (callMediaRecorderRef.current && callMediaRecorderRef.current.state !== 'inactive') {
          callMediaRecorderRef.current.stop();
        }
      } catch {}
      setIsListeningMic(false);
      return;
    }

    const deliverSpokenCustomerText = (spoken: string) => {
      if (!spoken.trim()) return;
      if (activeBrowserCall && isBackendBrowserCall) {
        appendBrowserCallMessage(activeBrowserCall.id, 'customer', spoken, spoken);
      } else {
        setTranscript((prev) => [
          ...prev,
          { speaker: 'customer', text: spoken, textBn: spoken, time: formatDuration(callDuration) }
        ]);
      }
      void askAndSpeakExecutiveReply(spoken);
    };

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRec) {
      try {
        const recognition = new SpeechRec();
        recognition.lang = callLang === 'bn' ? 'bn-BD' : 'en-US';
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => setIsListeningMic(true);
        recognition.onend = () => setIsListeningMic(false);
        recognition.onerror = () => setIsListeningMic(false);
        recognition.onresult = (event: any) => {
          const spoken = event.results?.[0]?.[0]?.transcript;
          if (spoken) deliverSpokenCustomerText(spoken);
        };

        recognitionRef.current = recognition;
        recognition.start();
        return;
      } catch {
        setIsListeningMic(false);
      }
    }

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        callRecordedChunksRef.current = [];
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        callMediaStreamRef.current = stream;
        const recorder = new MediaRecorder(stream);
        const mimeType = recorder.mimeType || 'audio/webm';
        callMediaRecorderRef.current = recorder;

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) callRecordedChunksRef.current.push(ev.data);
        };
        recorder.onstop = async () => {
          try {
            callMediaStreamRef.current?.getTracks().forEach((tr) => tr.stop());
          } catch {}
          callMediaStreamRef.current = null;
          callMediaRecorderRef.current = null;
          setIsListeningMic(false);
          const chunks = callRecordedChunksRef.current.slice();
          callRecordedChunksRef.current = [];
          if (chunks.length === 0) return;
          const blob = new Blob(chunks, { type: mimeType });
          const b64: string = await new Promise((resolve) => {
            const r = new FileReader();
            r.onloadend = () => resolve(String(r.result || ''));
            r.onerror = () => resolve('');
            r.readAsDataURL(blob);
          });
          if (!b64) return;
          const trResp = await fetch('/api/shop-assistant/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64: b64, mimeType: mimeType.split(';')[0], lang: callLang })
          }).then((r) => r.json()).catch(() => null);
          const spoken = String(trResp?.transcript || '').trim();
          if (spoken) deliverSpokenCustomerText(spoken);
        };
        recorder.start(250);
        setIsListeningMic(true);
        setTimeout(() => {
          try {
            if (callMediaRecorderRef.current && callMediaRecorderRef.current.state === 'recording') {
              callMediaRecorderRef.current.stop();
            }
          } catch {}
        }, 7000);
      } catch {
        setIsListeningMic(false);
      }
    }
  };

  const handleSendCallQuestion = (e?: React.FormEvent, presetText?: string) => {
    if (e) e.preventDefault();
    unlockVoiceAudio();
    const text = (presetText ?? liveTalkInput).trim();
    if (!text) return;
    if (!presetText) setLiveTalkInput('');

    if (activeBrowserCall && isBackendBrowserCall) {
      appendBrowserCallMessage(activeBrowserCall.id, 'customer', text, text);
    } else if (isCallActive) {
      setTranscript((prev) => [
        ...prev,
        { speaker: 'customer', text, textBn: text, time: formatDuration(callDuration) }
      ]);
    } else {
      return;
    }
    void askAndSpeakExecutiveReply(text);
  };

  const handleKeyPress = async (digit: string) => {
    if (hasSubmittedDecisionRef.current) return;
    hasSubmittedDecisionRef.current = true;
    unlockVoiceAudio();
    audioEngine.playDtmfTone(digit);

    if (digit === '1') {
      setCallPhase('finished_confirmed');
      const timeStr = formatDuration(callDuration);
      const confMsgBn = isSupportCall
        ? 'অসংখ্য ধন্যবাদ! আমাদের সাথে থাকার জন্য ধন্যবাদ, আপনার দিনটি শুভ হোক।'
        : 'অসংখ্য ধন্যবাদ! আপনার অর্ডারটি সফলভাবে নিশ্চিত হয়েছে। আমাদের কুরিয়ার টিম দ্রুত পার্সেলটি পাঠিয়ে দেবে এবং ট্র্যাকিং লিংক পাবেন।';
      const confMsgEn = isSupportCall
        ? 'Thank you for speaking with BuyOne BD Executive Support. Wishing you a wonderful day ahead.'
        : 'Thank you! Your order is officially confirmed and prioritized for dispatch. You will receive tracking updates shortly.';

      const updatedTranscript = [
        ...transcript,
        {
          speaker: 'customer' as const,
          text: isSupportCall ? 'Pressed [1] - Resolved' : 'Pressed [1] - Confirmed Order',
          textBn: isSupportCall ? '[১] চাপলেন - সমাধান হয়েছে' : '[১] চাপলেন - অর্ডার নিশ্চিত',
          time: timeStr
        },
        {
          speaker: 'ai' as const,
          text: confMsgEn,
          textBn: confMsgBn,
          time: formatDuration(callDuration + 1)
        }
      ];
      setTranscript(updatedTranscript);

      confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
      audioEngine.playSuccessChime();

      await Promise.race([
        speakText(callLang === 'bn' ? confMsgBn : confMsgEn),
        new Promise((r) => setTimeout(r, 4500))
      ]);
      stopAllAudio();
      finishAICall(true, updatedTranscript);
    } else if (digit === '2') {
      setCallPhase('finished_cancelled');
      const timeStr = formatDuration(callDuration);
      const cancelMsgBn = 'আপনার অনুরোধ অনুযায়ী অর্ডারটি বাতিল করা হলো। ভবিষ্যতে যেকোনো প্রয়োজনে আমাদের হেল্পলাইনে যোগাযোগ করবেন। ধন্যবাদ।';
      const cancelMsgEn = 'As requested, this order has been cancelled cleanly. Please reach out anytime we can serve you again.';

      const updatedTranscript = [
        ...transcript,
        {
          speaker: 'customer' as const,
          text: 'Pressed [2] - Cancelled',
          textBn: '[২] চাপলেন - বাতিল করেছেন',
          time: timeStr
        },
        {
          speaker: 'ai' as const,
          text: cancelMsgEn,
          textBn: cancelMsgBn,
          time: formatDuration(callDuration + 1)
        }
      ];
      setTranscript(updatedTranscript);

      await Promise.race([
        speakText(callLang === 'bn' ? cancelMsgBn : cancelMsgEn),
        new Promise((r) => setTimeout(r, 4000))
      ]);
      stopAllAudio();
      finishAICall(false, updatedTranscript);
    } else if (digit === '3') {
      setCallPhase('finished_callback');
      const timeStr = formatDuration(callDuration);
      const cbMsgBn = 'জি অবশ্যই! আপনার অর্ডারটি অক্ষত রেখে কলব্যাক তালিকায় যুক্ত করা হলো। আমাদের সিনিয়র প্রতিনিধি সুবিধামতো সময়ে পুনরায় যোগাযোগ করবেন।';
      const cbMsgEn = 'Certainly! Your order remains active, and we have scheduled a priority callback from our executive desk.';

      const updatedTranscript = [
        ...transcript,
        {
          speaker: 'customer' as const,
          text: 'Pressed [3] - Requested Callback',
          textBn: '[৩] চাপলেন - কলব্যাক অনুরোধ',
          time: timeStr
        },
        {
          speaker: 'ai' as const,
          text: cbMsgEn,
          textBn: cbMsgBn,
          time: formatDuration(callDuration + 1)
        }
      ];
      setTranscript(updatedTranscript);

      await Promise.race([
        speakText(callLang === 'bn' ? cbMsgBn : cbMsgEn),
        new Promise((r) => setTimeout(r, 4000))
      ]);
      stopAllAudio();
      declineAICall();
    }
  };

  if (!isCallRinging && !isCallActive && !isBackendBrowserCall) return null;

  const currentStageIndex =
    callPhase === 'finished_confirmed' || callPhase === 'finished_cancelled' || callPhase === 'finished_callback'
      ? 2
      : isCallActive || activeBrowserCall?.status === 'connected'
      ? 1
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-300">
      <div className="relative w-full h-[100dvh] sm:h-auto sm:max-h-[92dvh] sm:max-w-lg bg-slate-900 sm:border sm:border-slate-700/80 sm:rounded-3xl shadow-2xl overflow-y-auto overscroll-contain text-white flex flex-col justify-between">
        {/* Executive Top Banner */}
        <div className="bg-gradient-to-r from-emerald-700 via-teal-700 to-slate-900 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 sm:px-5 sm:py-3.5 flex items-center justify-between gap-2 shrink-0 sticky top-0 z-20 border-b border-emerald-500/30">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse shrink-0" />
            <span className="text-[11px] sm:text-xs font-bold tracking-wider uppercase text-emerald-50 flex items-center gap-1.5 truncate">
              <Headphones className="w-4 h-4 shrink-0 text-emerald-300" />
              {isBackendBrowserCall
                ? t('অফিসিয়াল ভয়েস কনসিয়ার্জ কল', 'Executive Live Voice Call')
                : t('এক্সিকিউটিভ অর্ডার ভেরিফিকেশন কল', 'Executive AI Order Verification')}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {(isCallActive || activeBrowserCall?.status === 'connected') && (
              <button
                type="button"
                onClick={handleToggleCallLanguage}
                className="px-2 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                title={t('কলের ভাষা পরিবর্তন করুন', 'Switch Call Language')}
              >
                <Globe className="w-3 h-3" />
                <span>{callLang === 'bn' ? 'BN' : 'EN'}</span>
              </button>
            )}
            <div className="text-xs font-mono tabular-nums bg-black/35 px-2.5 py-1 rounded-full text-emerald-200 border border-emerald-400/20">
              {isBackendBrowserCall
                ? activeBrowserCall.status === 'connected'
                  ? formatDuration(callDuration)
                  : activeBrowserCall.status === 'ringing_customer'
                  ? t('কল আসছে...', 'Incoming...')
                  : t('রিং হচ্ছে...', 'Ringing...')
                : isCallActive
                ? formatDuration(callDuration)
                : t('ইনকামিং কল...', 'Incoming...')}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 flex flex-col items-center text-center space-y-3">
          {/* Executive Concierge Avatar */}
          <div className="relative my-1 flex items-center justify-center">
            <div
              className={`relative w-22 h-22 rounded-full p-1 bg-gradient-to-tr from-emerald-500 via-teal-400 to-cyan-400 shadow-xl ${
                isCallRinging ||
                activeBrowserCall?.status === 'ringing_backend' ||
                activeBrowserCall?.status === 'ringing_customer' ||
                aiSpeaking
                  ? 'animate-call-ripple'
                  : ''
              }`}
            >
              <div className="w-full h-full rounded-full bg-slate-950 flex flex-col items-center justify-center border-2 border-slate-800 overflow-hidden">
                <img
                  src={assistantAvatarUrl}
                  alt={agentDisplayName}
                  className="w-full h-full object-cover"
                />
              </div>
              <span
                className="absolute -top-0.5 -right-0.5 w-6 h-6 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center border-2 border-slate-900 shadow"
                title="Verified Concierge"
              >
                <BadgeCheck className="w-3.5 h-3.5" />
              </span>
            </div>
            {(isCallActive || activeBrowserCall?.status === 'connected') && (aiSpeaking || isThinkingReply) && (
              <div className="absolute -bottom-2.5 bg-emerald-500 text-slate-950 text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider shadow">
                {isThinkingReply
                  ? callLang === 'bn'
                    ? 'উত্তর প্রস্তুত হচ্ছে...'
                    : 'Preparing Reply...'
                  : callLang === 'bn'
                  ? 'কথা বলছেন...'
                  : 'Speaking...'}
              </div>
            )}
          </div>

          <div>
            <h3 className="text-lg sm:text-xl font-black text-slate-100 tracking-tight">
              {isBackendBrowserCall
                ? activeBrowserCall.status === 'connected'
                  ? `${agentDisplayName} · ${t('এক্সিকিউটিভ কনসিয়ার্জ', 'Executive Concierge')}`
                  : activeBrowserCall.status === 'ringing_customer'
                  ? t('অফিসিয়াল ডেস্ক থেকে কল আসছে', 'Incoming Executive Call')
                  : t('অফিসিয়াল সাপোর্ট ডেস্ক', 'Official Support Desk')
                : `${agentDisplayName} · ${t('সিনিয়র অর্ডার কনসিয়ার্জ', 'Senior Order Concierge')}`}
            </h3>
            <p className="text-xs text-emerald-400 font-semibold mt-0.5 flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>
                {isBackendBrowserCall && activeBrowserCall.status === 'ringing_backend'
                  ? t('ভেরিফাইড অফিসিয়াল লাইনে সংযুক্ত হচ্ছে...', 'Connecting to verified official voice line...')
                  : isBackendBrowserCall && activeBrowserCall.status === 'ringing_customer'
                  ? t('BuyOne BD অফিসিয়াল ডেস্ক — কল রিসিভ করুন', 'Verified BuyOne BD Support Desk — Tap Answer')
                  : `${settings.storeName} Official Verified Line · ${settings.hotline || '+8801917942662'}`}
              </span>
            </p>

            {/* Executive 3-Stage Call Progress Stepper */}
            <div className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800/90 border border-slate-700/80 text-[10px] font-bold">
              <span className={currentStageIndex >= 0 ? 'text-emerald-400' : 'text-slate-500'}>
                {t('১. সংযোগ', '1. Connected')}
              </span>
              <span className="text-slate-600">→</span>
              <span className={currentStageIndex >= 1 ? 'text-emerald-300' : 'text-slate-500'}>
                {t('২. যাচাইকরণ', '2. Verification')}
              </span>
              <span className="text-slate-600">→</span>
              <span className={currentStageIndex >= 2 ? 'text-teal-300' : 'text-slate-500'}>
                {t('৩. ডিসপ্যাচ সম্পন্ন', '3. Dispatched')}
              </span>
            </div>

            {isBackendBrowserCall && activeBrowserCall.status === 'connected' && (
              <div className="mt-1.5 block">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-bold bg-slate-800 border border-slate-700 text-emerald-300">
                  {webrtcAudioStatus === 'live_audio'
                    ? t('WebRTC এইচডি দ্বিমুখী ভয়েস চালু', 'HD Two-Way WebRTC Audio Active')
                    : webrtcAudioStatus === 'connecting'
                    ? t('ভয়েস চ্যানেল সংযুক্ত হচ্ছে...', 'Connecting HD Audio Channel...')
                    : t('এআই ভয়েস + লাইভ ট্রান্সক্রিপ্ট চালু', 'AI Executive Voice + Live Transcript')}
                </span>
              </div>
            )}
          </div>

          {/* Order Briefing Card */}
          {displayOrder && !displayOrder.id?.startsWith('SUP-') && (
            <div className="w-full bg-slate-800/85 border border-slate-700/80 rounded-2xl overflow-hidden text-left shadow-inner">
              <button
                type="button"
                onClick={() => setShowOrderDetails(!showOrderDetails)}
                className="w-full px-3.5 py-2.5 bg-slate-800 flex items-center justify-between gap-2 text-xs font-bold cursor-pointer border-b border-slate-700/70"
              >
                <span className="flex items-center gap-1.5 text-emerald-400">
                  <Package className="w-4 h-4 shrink-0" />
                  <span>
                    {t('অর্ডার সামারি:', 'Order Briefing:')} #{displayOrder.id}
                  </span>
                </span>
                <div className="flex items-center gap-2 tabular-nums">
                  <span className="font-mono font-black text-emerald-300">৳{(Number(displayOrder.pricing?.total) || 0).toLocaleString()}</span>
                  {showOrderDetails ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                </div>
              </button>

              {showOrderDetails && (
                <div className="p-3 space-y-2.5 text-xs">
                  <div className="bg-slate-900/75 p-2.5 rounded-xl border border-slate-700/50 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1 font-bold text-slate-200">
                      <span>{displayOrder.customer?.name || 'Customer'}</span>
                      <span className="font-mono text-emerald-400">{displayOrder.customer?.phone || ''}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 flex items-start gap-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span>
                        {[displayOrder.customer?.address, displayOrder.customer?.thana, displayOrder.customer?.district]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    </p>
                  </div>

                  <div className="max-h-28 overflow-y-auto space-y-1.5 pr-1">
                    {(displayOrder.items || []).map((item, idx) => (
                      <div key={idx} className="flex items-center gap-2.5 bg-slate-900/55 p-2 rounded-xl border border-slate-800">
                        {item.image?.trim() ? (
                          <img src={item.image} alt={item.productTitle || 'Product'} referrerPolicy="no-referrer" className="w-9 h-9 rounded-lg object-cover shrink-0 border border-slate-700" />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-slate-800 shrink-0 border border-slate-700" />
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-[11px] text-slate-100 truncate">
                            {callLang === 'bn' ? item.productTitleBn || item.productTitle : item.productTitle} × {item.quantity}
                          </p>
                        </div>
                        <div className="text-right shrink-0 font-mono tabular-nums">
                          <span className="text-[11px] font-bold text-emerald-400 block">
                            ৳{((Number((item as any)?.price ?? (item as any)?.unitPrice ?? (item as any)?.product?.price) || 0) * (Number(item?.quantity) || 1)).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="bg-slate-900/75 p-2 rounded-xl border border-slate-700/50 flex flex-wrap justify-between gap-2 text-[11px] text-slate-300 tabular-nums">
                    <span className="flex items-center gap-1">
                      <CreditCard className="w-3 h-3 text-emerald-400" />
                      {t('পেমেন্ট:', 'Payment:')} <strong className="uppercase">{displayOrder.payment?.method || 'cod'}</strong>
                    </span>
                    <span className="flex items-center gap-1 text-emerald-300">
                      <Truck className="w-3 h-3" />
                      {String(displayOrder.customer?.district || '').toLowerCase().includes('dhaka')
                        ? t('ETA: ২৪-৪৮ ঘন্টা', 'ETA: 24-48h')
                        : t('ETA: ৪৮-৭২ ঘন্টা', 'ETA: 48-72h')}
                    </span>
                    <span>
                      {t('ডেলিভারি:', 'Delivery:')} ৳{displayOrder.pricing.deliveryFee}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Voice Visualizer */}
          {(isCallActive || (isBackendBrowserCall && activeBrowserCall.status === 'connected')) && (
            <div className="w-full space-y-2">
              <div className="flex items-center justify-center gap-1.5 h-8 px-4 bg-slate-950/70 rounded-xl border border-slate-800">
                {[35, 70, 30, 85, 55, 95, 45, 75, 50, 90, 35, 65, 45].map((height, i) => (
                  <span
                    key={i}
                    style={{
                      height: aiSpeaking ? `${Math.max(18, Math.round(height * (0.6 + (i % 3) * 0.2)))}%` : '22%',
                      transition: 'height 0.15s ease'
                    }}
                    className={`w-1 rounded-full ${
                      aiSpeaking ? 'bg-gradient-to-t from-emerald-500 to-teal-300' : 'bg-slate-600'
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Live Transcript Box */}
          {isBackendBrowserCall && activeBrowserCall.status === 'connected' && (
            <div className="w-full max-h-36 overflow-y-auto bg-slate-950/75 rounded-xl p-3 text-left text-xs space-y-2 border border-slate-800/80">
              {activeBrowserCall.transcript.map((item, idx) => (
                <div key={item.id || idx} className={item.speaker === 'customer' ? 'text-amber-300' : 'text-emerald-300'}>
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span className="font-semibold uppercase">
                      {item.speaker === 'customer'
                        ? t('আপনি (গ্রাহক)', 'You (Customer)')
                        : item.speaker === 'assistant'
                        ? t('সিনিয়র অ্যাসিস্ট্যান্ট', 'Senior Assistant')
                        : agentDisplayName}
                    </span>
                    <span>{item.time}</span>
                  </div>
                  <p className="text-slate-200 text-xs mt-0.5 leading-relaxed">
                    {callLang === 'bn' ? item.textBn || item.text : item.text}
                  </p>
                </div>
              ))}
            </div>
          )}

          {!isBackendBrowserCall && isCallActive && transcript.length > 0 && (
            <div className="w-full max-h-32 overflow-y-auto bg-slate-950/70 rounded-xl p-3 text-left text-xs space-y-2 border border-slate-800/80">
              {transcript.map((item, idx) => (
                <div key={idx} className={item.speaker === 'ai' ? 'text-emerald-300' : 'text-amber-300'}>
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span className="font-semibold uppercase">
                      {item.speaker === 'ai' ? agentDisplayName : t('আপনি', 'You')}
                    </span>
                    <span>{item.time}</span>
                  </div>
                  <p className="text-slate-200 text-xs mt-0.5 leading-relaxed">
                    {callLang === 'bn' ? item.textBn : item.text}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* MODE A: BACKEND BROWSER CALL CONTROLS */}
          {isBackendBrowserCall && activeBrowserCall.status === 'ringing_customer' && (
            <div className="w-full flex items-center justify-around pt-3 pb-2">
              <button
                type="button"
                onClick={() => {
                  stopAllAudio();
                  endBrowserCallSession(activeBrowserCall.id, false);
                }}
                className="flex flex-col items-center gap-2 group cursor-pointer"
              >
                <div className="w-15 h-15 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg transition-all group-hover:scale-105 active:scale-95">
                  <PhoneOff className="w-6 h-6" />
                </div>
                <span className="text-xs text-rose-300 font-medium">{t('বাতিল', 'Decline')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  stopAllAudio();
                  unlockVoiceAudio();
                  answerIncomingCustomerCall(activeBrowserCall.id);
                }}
                className="flex flex-col items-center gap-2 group cursor-pointer"
              >
                <div className="w-15 h-15 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-lg transition-all group-hover:scale-105 active:scale-95">
                  <Phone className="w-6 h-6" />
                </div>
                <span className="text-xs text-emerald-300 font-medium">{t('রিসিভ করুন', 'Answer')}</span>
              </button>
            </div>
          )}

          {isBackendBrowserCall && activeBrowserCall.status === 'ringing_backend' && (
            <div className="w-full space-y-3 pt-2">
              <div className="p-3 rounded-2xl bg-slate-800/80 border border-slate-700 text-xs text-slate-300">
                {t(
                  'আপনার কলটি আমাদের অফিসিয়াল সাপোর্ট ডেস্কে রিং হচ্ছে। সাপোর্ট প্রতিনিধি কলটি রিসিভ করলেই সরাসরি কথা শুরু হবে।',
                  'Your browser call is ringing live at our Executive Support Desk. Two-way audio begins as soon as an agent connects.'
                )}
              </div>
              <div className="flex items-center justify-center gap-3">
                <button
                  onClick={() => {
                    stopAllAudio();
                    endBrowserCallSession(activeBrowserCall.id, false);
                  }}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-2 cursor-pointer"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>{t('কল কাটুন', 'Cancel Call')}</span>
                </button>
                <button
                  onClick={() => {
                    unlockVoiceAudio();
                    answerBrowserCallFromBackend(activeBrowserCall.id);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/40 font-bold text-xs flex items-center gap-2 cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                  <span>{t('কনসিয়ার্জের সাথে কথা বলুন', 'Connect Concierge Now')}</span>
                </button>
              </div>
            </div>
          )}

          {isBackendBrowserCall && activeBrowserCall.status === 'connected' && (
            <div className="w-full space-y-3 pt-1">
              <form onSubmit={(e) => handleSendCallQuestion(e)} className="flex items-center gap-2 min-w-0">
                <input
                  type="text"
                  value={liveTalkInput}
                  onChange={(e) => setLiveTalkInput(e.target.value)}
                  placeholder={t('কথা বলুন বা মেসেজ টাইপ করুন...', 'Speak or type during call...')}
                  className="flex-1 min-w-0 bg-slate-800 border border-slate-700 text-white placeholder-slate-400 text-base sm:text-xs rounded-xl px-3.5 py-2.5 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={handleToggleVoiceMic}
                  className={`p-2.5 rounded-xl shrink-0 cursor-pointer transition-colors ${
                    isListeningMic ? 'bg-rose-600 text-white' : 'bg-slate-800 text-emerald-400 hover:bg-slate-700'
                  }`}
                  title={t('ভয়েস দিয়ে বলুন', 'Speak with Microphone')}
                >
                  <Mic className="w-4 h-4" />
                </button>
                <button
                  type="submit"
                  className="p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shrink-0 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>

              <div className="flex items-center justify-center gap-5">
                <button
                  type="button"
                  onClick={() => {
                    toggleBrowserCallMicMute();
                    setIsMuted((m) => !m);
                  }}
                  className={`p-3 rounded-full transition-all cursor-pointer ${
                    isBrowserCallMicMuted || isMuted ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                  title={isBrowserCallMicMuted ? t('মাইক আনমিউট', 'Unmute Mic') : t('মাইক মিউট', 'Mute Mic')}
                >
                  {isBrowserCallMicMuted || isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    stopAllAudio();
                    endBrowserCallSession(activeBrowserCall.id, true);
                  }}
                  className="p-3.5 bg-rose-600 hover:bg-rose-500 text-white rounded-full shadow-lg cursor-pointer active:scale-95"
                  title={t('কল শেষ করুন', 'End Call')}
                >
                  <PhoneOff className="w-6 h-6" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = !isSpeakerOn;
                    setIsSpeakerOn(next);
                    if (!next) stopAllAudio();
                    else unlockVoiceAudio();
                  }}
                  className={`p-3 rounded-full transition-all cursor-pointer ${
                    isSpeakerOn ? 'bg-teal-500/20 text-teal-400 border border-teal-500/40' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {isSpeakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                </button>
              </div>
            </div>
          )}

          {/* MODE B: AI EXECUTIVE ORDER VERIFICATION CALL CONTROLS */}
          {!isBackendBrowserCall && isCallRinging && (
            <div className="w-full flex items-center justify-around pt-3 pb-2">
              <button onClick={declineAICall} className="flex flex-col items-center gap-2 group cursor-pointer">
                <div className="w-15 h-15 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-lg transition-all group-hover:scale-105 active:scale-95">
                  <PhoneOff className="w-6 h-6" />
                </div>
                <span className="text-xs text-rose-300 font-medium">{t('বাতিল', 'Decline')}</span>
              </button>

              <button
                onClick={() => {
                  audioEngine.stopPhoneRingtone();
                  unlockVoiceAudio();
                  answerAICall();
                }}
                className="flex flex-col items-center gap-2 group cursor-pointer"
              >
                <div className="w-15 h-15 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-lg transition-all group-hover:scale-105 active:scale-95">
                  <Phone className="w-6 h-6" />
                </div>
                <span className="text-xs text-emerald-300 font-medium">{t('রিসিভ করুন', 'Answer')}</span>
              </button>
            </div>
          )}

          {!isBackendBrowserCall && isCallActive && (
            <div className="w-full space-y-3 pt-1">
              {callPhase === 'confirming' && (
                <>
                  {/* Interactive Live Q&A during Order Verification Call */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleSendCallQuestion(
                            undefined,
                            callLang === 'bn' ? 'পার্সেল কবে হাতে পাবো?' : 'When will my parcel arrive?'
                          )
                        }
                        className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-semibold text-emerald-300 cursor-pointer"
                      >
                        {callLang === 'bn' ? 'পার্সেল কবে পাবো?' : 'Delivery ETA?'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleSendCallQuestion(
                            undefined,
                            callLang === 'bn' ? 'ওয়ারেন্টি ও রিটার্ন পলিসি কী?' : 'What is the warranty & return policy?'
                          )
                        }
                        className="px-2.5 py-1 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-semibold text-emerald-300 cursor-pointer"
                      >
                        {callLang === 'bn' ? 'ওয়ারেন্টি ও রিটার্ন?' : 'Warranty & Return?'}
                      </button>
                    </div>
                    <form onSubmit={(e) => handleSendCallQuestion(e)} className="flex items-center gap-2 min-w-0">
                      <input
                        type="text"
                        value={liveTalkInput}
                        onChange={(e) => setLiveTalkInput(e.target.value)}
                        placeholder={
                          callLang === 'bn'
                            ? 'কলের মাঝে যেকোনো প্রশ্ন করুন...'
                            : 'Ask our concierge any question...'
                        }
                        className="flex-1 min-w-0 bg-slate-800 border border-slate-700 text-white placeholder-slate-400 text-xs rounded-xl px-3 py-2 focus:outline-none focus:border-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={handleToggleVoiceMic}
                        className={`p-2 rounded-xl shrink-0 cursor-pointer transition-colors ${
                          isListeningMic ? 'bg-rose-600 text-white' : 'bg-slate-800 text-emerald-400 hover:bg-slate-700'
                        }`}
                        title={t('ভয়েস দিয়ে জিজ্ঞাসা করুন', 'Ask by Voice')}
                      >
                        <Mic className="w-4 h-4" />
                      </button>
                      <button
                        type="submit"
                        className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shrink-0 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>

                  {/* Executive DTMF Keypad ([1] Confirm, [2] Cancel, [3] Callback) */}
                  <div className="bg-slate-800/85 p-3 rounded-2xl border border-slate-700/80">
                    <p className="text-[11px] text-slate-300 font-semibold mb-2">
                      {callLang === 'bn'
                        ? 'তাৎক্ষণিক সিদ্ধান্ত জানাতে বোতাম চাপুন:'
                        : 'Select an executive option on keypad:'}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        onClick={() => handleKeyPress('1')}
                        className="cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white p-2.5 rounded-xl flex flex-col items-center justify-center transition-all shadow-md border border-emerald-400/30"
                      >
                        <div className="flex items-center gap-1 font-bold text-xs sm:text-sm">
                          <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0" />
                          <span>{isSupportCall ? t('[১] সমাধান', '[1] Resolved') : t('[১] নিশ্চিত', '[1] Confirm')}</span>
                        </div>
                      </button>

                      <button
                        onClick={() => handleKeyPress('3')}
                        className="cursor-pointer bg-amber-600/90 hover:bg-amber-500 text-white p-2.5 rounded-xl flex flex-col items-center justify-center transition-all shadow-md border border-amber-400/30"
                      >
                        <div className="flex items-center gap-1 font-bold text-xs sm:text-sm">
                          <CalendarClock className="w-4 h-4 text-amber-100 shrink-0" />
                          <span>{t('[৩] কলব্যাক', '[3] Callback')}</span>
                        </div>
                      </button>

                      <button
                        onClick={() => handleKeyPress('2')}
                        className="cursor-pointer bg-rose-600/90 hover:bg-rose-500 text-white p-2.5 rounded-xl flex flex-col items-center justify-center transition-all shadow-md border border-rose-400/30"
                      >
                        <div className="flex items-center gap-1 font-bold text-xs sm:text-sm">
                          <XCircle className="w-4 h-4 text-rose-200 shrink-0" />
                          <span>{t('[২] বাতিল', '[2] Cancel')}</span>
                        </div>
                      </button>
                    </div>
                  </div>
                </>
              )}

              <div className="flex items-center justify-center gap-6 pt-1">
                <button
                  onClick={handleToggleVoiceMic}
                  className={`p-3 rounded-full transition-all cursor-pointer ${
                    isListeningMic
                      ? 'bg-emerald-500 text-slate-950 animate-pulse'
                      : isMuted
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                  title={isListeningMic ? t('ভয়েস শুনছে...', 'Listening...') : t('কথা বলুন', 'Speak')}
                >
                  {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>

                <button
                  onClick={() => {
                    stopAllAudio();
                    declineAICall();
                  }}
                  className="p-3.5 bg-rose-600 hover:bg-rose-500 text-white rounded-full shadow-lg cursor-pointer active:scale-95"
                >
                  <PhoneOff className="w-6 h-6" />
                </button>

                <button
                  onClick={() => {
                    const next = !isSpeakerOn;
                    setIsSpeakerOn(next);
                    if (!next) stopAllAudio();
                    else unlockVoiceAudio();
                  }}
                  className={`p-3 rounded-full transition-all cursor-pointer ${
                    isSpeakerOn ? 'bg-teal-500/20 text-teal-400 border border-teal-500/40' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {isSpeakerOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
