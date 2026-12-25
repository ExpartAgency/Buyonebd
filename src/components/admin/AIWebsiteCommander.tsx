import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Bot,
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  X,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Trash2,
  RefreshCw,
  ChevronRight,
  Radio,
  ShieldAlert
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { getAdminAuthHeaders } from '../../utils/adminAuth';
import { speakClearText, stopAllVoicePlayback } from '../../utils/voiceAudio';
import { CourierProvider } from '../../types';

interface ActionLogItem {
  tool: string;
  label: string;
  status: 'ok' | 'warning' | 'needs_confirmation' | 'error';
  detail?: string;
}

interface PendingConfirmation {
  action: 'delete_product' | 'delete_blog' | 'delete_coupon';
  targetId: string;
  label: string;
  promptBn: string;
  promptEn: string;
  originalCommand: string;
}

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  time: string;
  mode?: string;
  actions?: ActionLogItem[];
  confirmation?: PendingConfirmation;
}

interface AIWebsiteCommanderProps {
  onNavigateTab: (tab: string) => void;
  /** Optional compact bar mode (mounted above admin tabs) vs full floating dock+drawer */
  mode?: 'floating' | 'embedded';
}

export const AIWebsiteCommander: React.FC<AIWebsiteCommanderProps> = ({
  onNavigateTab,
  mode = 'floating'
}) => {
  const {
    adminLang,
    setAdminLang,
    setLang,
    setActiveView,
    selectCategoryFilter,
    goHome,
    bookOrderCourier,
    syncStoreFromServer,
    addToast
  } = useStore();

  const [isOpen, setIsOpen] = useState(mode === 'embedded');
  const [voiceLang, setVoiceLang] = useState<'bn' | 'en'>(adminLang === 'bn' ? 'bn' : 'en');
  const [speakReplies, setSpeakReplies] = useState(true);
  const [input, setInput] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text:
        adminLang === 'bn'
          ? 'আমি আপনার বাইওয়ান বিডি এআই কমান্ডার। ভয়েস বা টেক্সটে নির্দেশ দিন — আমি বিক্রি, পণ্য, অর্ডার, কুপন, অ্যানাউন্সমেন্ট, ডাটাবেজ, ইমেইল টেস্ট ও যেকোনো পেজ সরাসরি নিয়ন্ত্রণ করতে পারি।'
          : 'I am your BuyOne BD AI Commander. Speak or type any command in English or Bangla — I control products, orders, sales reports, coupons, announcement bar, SEO, SMTP tests, database cleanup, and every page.',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);

  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const endRef = useRef<HTMLDivElement | null>(null);
  const lastModeRef = useRef<'bn' | 'en'>(voiceLang);
  lastModeRef.current = voiceLang;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  useEffect(() => {
    return () => {
      try { recognitionRef.current?.stop(); } catch {}
      try { mediaRecorderRef.current?.stop(); } catch {}
      stopAllVoicePlayback();
    };
  }, []);

  const isBn = voiceLang === 'bn';
  const t = useCallback((bn: string, en: string) => (isBn ? bn : en), [isBn]);

  const playSpokenReply = useCallback(
    async (text: string, replyLang: 'bn' | 'en') => {
      if (!speakReplies || !text.trim()) return;
      try {
        setIsSpeaking(true);
        await speakClearText(text.slice(0, 320), { lang: replyLang });
      } catch {
        // fail quietly if browser blocks autoplay
      } finally {
        setIsSpeaking(false);
      }
    },
    [speakReplies]
  );

  const executeClientActions = useCallback(
    async (actions: any[], snapshotUpdated: boolean) => {
      let refreshed = false;
      for (const act of actions || []) {
        if (!act || typeof act !== 'object') continue;
        switch (act.type) {
          case 'navigate_admin_tab':
            if (act.tab) onNavigateTab(String(act.tab));
            break;
          case 'navigate_store':
            if (act.category) {
              selectCategoryFilter(String(act.category));
            } else if (act.view === 'tracking') {
              setActiveView('tracking');
            } else if (act.view === 'admin') {
              setActiveView('admin');
            } else {
              goHome();
            }
            break;
          case 'book_courier':
            if (act.orderId) {
              const provider = (act.provider || 'Steadfast') as CourierProvider;
              try {
                await bookOrderCourier(String(act.orderId), provider);
              } catch {}
            }
            break;
          case 'set_store_lang':
            if (act.lang === 'bn' || act.lang === 'en') setLang(act.lang);
            break;
          case 'set_admin_lang':
            if (act.lang === 'bn' || act.lang === 'en') setAdminLang(act.lang);
            break;
          case 'refresh_store':
            refreshed = true;
            await syncStoreFromServer();
            break;
          case 'toast':
            addToast(act.level || 'info', String(act.title || 'AI Commander'), String(act.message || ''));
            break;
        }
      }
      if (snapshotUpdated && !refreshed) {
        await syncStoreFromServer();
      }
    },
    [onNavigateTab, selectCategoryFilter, setActiveView, goHome, bookOrderCourier, setLang, setAdminLang, syncStoreFromServer, addToast]
  );

  const sendCommand = useCallback(
    async (rawCommand: string, confirmedAction?: { action: string; targetId: string }) => {
      const text = rawCommand.trim();
      if ((!text && !confirmedAction) || isRunning) return;

      const userLabel = confirmedAction
        ? isBn
          ? `নিশ্চিত করা হয়েছে: ${confirmedAction.action.replace('_', ' ')} (${confirmedAction.targetId})`
          : `Confirmed: ${confirmedAction.action.replace('_', ' ')} (${confirmedAction.targetId})`
        : text;

      if (!confirmedAction) setInput('');
      setIsOpen(true);

      const userMsg: ChatEntry = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: userLabel,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setMessages((prev) => [...prev.slice(-24), userMsg]);
      setIsRunning(true);

      try {
        const historyPayload = messages.slice(-6).map((m) => ({
          role: m.role,
          text: m.text
        }));

        const res = await fetch('/api/admin/commander', {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            command: text,
            lang: lastModeRef.current,
            confirmedAction,
            history: historyPayload
          })
        });

        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) {
          const errMsg =
            data?.error ||
            (res.status === 401
              ? t('অ্যাডমিন সেশন শেষ হয়েছে — অনুগ্রহ করে আবার লগইন করুন।', 'Admin session expired — please sign in again.')
              : t('কমান্ড চালু করতে সমস্যা হয়েছে।', 'Could not process that command right now.'));
          setMessages((prev) => [
            ...prev,
            {
              id: `e-${Date.now()}`,
              role: 'assistant',
              text: errMsg,
              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              actions: [{ tool: 'error', label: errMsg, status: 'error' }]
            }
          ]);
          return;
        }

        const replyDisplay =
          lastModeRef.current === 'bn'
            ? data.replyBn || data.replyText || 'সম্পন্ন।'
            : data.replyText || data.replyBn || 'Done.';

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: replyDisplay,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            mode: data.mode,
            actions: Array.isArray(data.actionsExecuted) ? data.actionsExecuted : [],
            confirmation: data.needsConfirmation
          }
        ]);

        if (Array.isArray(data.clientActions) || data.storeSnapshotUpdated) {
          await executeClientActions(data.clientActions || [], Boolean(data.storeSnapshotUpdated));
        }

        void playSpokenReply(data.spokenText || replyDisplay, lastModeRef.current);
      } catch {
        const msg = t('নেটওয়ার্ক সমস্যা — অনুগ্রহ করে আবার চেষ্টা করুন।', 'Network error — please try again.');
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: msg,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          }
        ]);
      } finally {
        setIsRunning(false);
      }
    },
    [isRunning, isBn, messages, executeClientActions, playSpokenReply, t]
  );

  // Fallback audio recorder -> /api/admin/commander/transcribe (gemini-3.5-transcribe)
  const startServerAudioTranscription = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream);
      mediaChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) mediaChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        setIsListening(false);
        const blob = new Blob(mediaChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) return;
        setIsTranscribing(true);
        try {
          const reader = new FileReader();
          const b64: string = await new Promise((resolve, reject) => {
            reader.onloadend = () => resolve(String(reader.result || '').split(',')[1] || '');
            reader.onerror = () => reject(new Error('read_failed'));
            reader.readAsDataURL(blob);
          });
          const res = await fetch('/api/admin/commander/transcribe', {
            method: 'POST',
            headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              audioBase64: b64,
              mimeType: blob.type || 'audio/webm',
              lang: lastModeRef.current
            })
          });
          const data = await res.json().catch(() => null);
          const transcript = String(data?.transcript || '').trim();
          if (transcript) {
            setInput(transcript);
            await sendCommand(transcript);
          } else {
            addToast('warning', t('কণ্ঠ শোনা যায়নি', 'No speech detected'), t('আবার পরিষ্কারভাবে বলুন।', 'Please try speaking clearly again.'));
          }
        } catch {
          addToast('error', t('ভয়েস অনুবাদ ব্যর্থ', 'Voice transcription failed'), t('দয়া করে লিখে নির্দেশ দিন।', 'Please type your command instead.'));
        } finally {
          setIsTranscribing(false);
        }
      };

      setIsListening(true);
      setIsOpen(true);
      recorder.start();
      // Auto-stop after 10 seconds to keep commands crisp
      setTimeout(() => {
        if (recorder.state === 'recording') {
          try { recorder.stop(); } catch {}
        }
      }, 10000);
    } catch {
      setIsListening(false);
      addToast(
        'warning',
        t('মাইক্রোফোন অনুমতি নেই', 'Microphone unavailable'),
        t('ব্রাউজারে মাইক্রোফোন Allow করুন অথবা লিখে নির্দেশ দিন।', 'Allow microphone access or type your command.')
      );
    }
  }, [sendCommand, addToast, t]);

  const toggleVoiceListening = useCallback(() => {
    stopAllVoicePlayback();
    setIsSpeaking(false);

    if (isListening) {
      try { recognitionRef.current?.stop(); } catch {}
      try {
        if (mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      } catch {}
      setIsListening(false);
      return;
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      void startServerAudioTranscription();
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = voiceLang === 'bn' ? 'bn-BD' : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      let gotResult = false;

      rec.onstart = () => {
        setIsListening(true);
        setIsOpen(true);
      };
      rec.onresult = (ev: any) => {
        gotResult = true;
        const spoken = String(ev.results?.[0]?.[0]?.transcript || '').trim();
        if (spoken) {
          setInput(spoken);
          void sendCommand(spoken);
        }
      };
      rec.onerror = (err: any) => {
        setIsListening(false);
        // Automatic fallback to Gemini server transcription for unsupported browsers/iframes
        if (!gotResult && (err?.error === 'network' || err?.error === 'service-not-allowed' || err?.error === 'language-not-supported')) {
          void startServerAudioTranscription();
        }
      };
      rec.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      void startServerAudioTranscription();
    }
  }, [isListening, voiceLang, sendCommand, startServerAudioTranscription]);

  const quickChips = isBn
    ? [
        { label: 'আজকের বিক্রি', cmd: 'আজকের বিক্রির রিপোর্ট দাও' },
        { label: 'কম স্টক', cmd: 'কোন পণ্যের স্টক কম আছে?' },
        { label: 'ডাটাবেজ ইউজেজ', cmd: 'ডাটাবেজ ইউজেজ খোলো' },
        { label: 'ডাটাবেজ অপ্টিমাইজ', cmd: 'ডাটাবেজ নিরাপদে অপ্টিমাইজ করো' },
        { label: 'ফ্ল্যাশ সেল চালু', cmd: 'ফ্ল্যাশ সেল চালু করো' },
        { label: 'ইমেইল টেস্ট', cmd: 'ইমেইল টেস্ট পাঠাও' }
      ]
    : [
        { label: "Today's sales", cmd: "Show today's sales summary" },
        { label: 'Low stock', cmd: 'Find low stock products' },
        { label: 'Database Usage', cmd: 'Open Database Usage' },
        { label: 'Optimize DB', cmd: 'Optimize database safely' },
        { label: 'Toggle Flash Sale', cmd: 'Turn on flash sale' },
        { label: 'SMTP Test', cmd: 'Send test email' }
      ];

  const panelBody = (
    <div className="flex flex-col h-full bg-slate-950 border border-emerald-600/40 rounded-2xl shadow-2xl overflow-hidden text-white">
      {/* Header */}
      <div className="px-4 py-3 bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-950 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 text-slate-950 flex items-center justify-center shrink-0 shadow-lg">
            <Bot className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-black truncate">{t('এআই ওয়েবসাইট কমান্ডার', 'AI Website Commander')}</h3>
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[9px] font-black uppercase">
                LIVE
              </span>
            </div>
            <p className="text-[10px] text-slate-400 truncate">
              {isListening
                ? t('শুনছি... এখনই নির্দেশ বলুন', 'Listening for your voice command...')
                : isTranscribing
                ? t('ভয়েস পড়া হচ্ছে...', 'Transcribing audio...')
                : isRunning
                ? t('ওয়েবসাইটে কাজ চলছে...', 'Executing on your website...')
                : t('ভয়েস ও টেক্সটে পুরো ওয়েবসাইট নিয়ন্ত্রণ', 'Full voice & text control across your store')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setVoiceLang((prev) => (prev === 'bn' ? 'en' : 'bn'))}
            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-black text-emerald-300 cursor-pointer"
            title="Switch voice & reply language"
          >
            {voiceLang === 'bn' ? 'বাংলা' : 'EN'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (speakReplies) stopAllVoicePlayback();
              setSpeakReplies((v) => !v);
              setIsSpeaking(false);
            }}
            className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
              speakReplies
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
            title={speakReplies ? 'Mute spoken replies' : 'Speak replies aloud'}
          >
            {speakReplies ? <Volume2 className={`w-3.5 h-3.5 ${isSpeaking ? 'animate-pulse' : ''}`} /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
          {mode === 'floating' && (
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              title="Minimize"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Quick 1-Tap Command Chips */}
      <div className="px-3 py-2 bg-slate-900/70 border-b border-slate-800/80 flex gap-1.5 overflow-x-auto no-scrollbar">
        {quickChips.map((chip) => (
          <button
            key={chip.cmd}
            type="button"
            disabled={isRunning}
            onClick={() => void sendCommand(chip.cmd)}
            className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-emerald-950/60 border border-slate-800 hover:border-emerald-600/50 text-[11px] font-bold text-slate-200 cursor-pointer flex items-center gap-1 disabled:opacity-50"
          >
            <Sparkles className="w-3 h-3 text-emerald-400" />
            <span>{chip.label}</span>
          </button>
        ))}
      </div>

      {/* Messages & Execution Log */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-[240px]">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'bg-emerald-600 text-white font-semibold rounded-br-sm'
                  : 'bg-slate-900 border border-slate-800 text-slate-100 rounded-bl-sm'
              }`}
            >
              <p className="whitespace-pre-line">{m.text}</p>

              {/* Executed action badges */}
              {m.actions && m.actions.length > 0 && (
                <div className="mt-2 pt-2 border-t border-slate-800/80 space-y-1">
                  {m.actions.map((act, idx) => (
                    <div
                      key={`${m.id}-act-${idx}`}
                      className={`flex items-start gap-1.5 text-[10px] font-semibold px-2 py-1 rounded-lg ${
                        act.status === 'ok'
                          ? 'bg-emerald-500/10 text-emerald-300'
                          : act.status === 'needs_confirmation'
                          ? 'bg-amber-500/15 text-amber-300'
                          : act.status === 'warning'
                          ? 'bg-amber-500/10 text-amber-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {act.status === 'ok' ? (
                        <CheckCircle2 className="w-3 h-3 mt-0.5 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <span>{act.label}</span>
                        {act.detail && <span className="block text-[9px] opacity-80">{act.detail}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Safety Confirmation Prompt for Destructive Deletes */}
              {m.confirmation && (
                <div className="mt-2.5 p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 space-y-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-black text-rose-200">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>{t('নিরাপত্তা নিশ্চিতকরণ প্রয়োজন', 'Safety Confirmation Required')}</span>
                  </div>
                  <p className="text-[11px] text-rose-100">{m.confirmation.label}</p>
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() =>
                      void sendCommand(m.confirmation!.originalCommand, {
                        action: m.confirmation!.action,
                        targetId: m.confirmation!.targetId
                      })
                    }
                    className="w-full py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t('হ্যাঁ, স্থায়ীভাবে মুছে ফেলুন', 'Confirm Permanent Delete')}</span>
                  </button>
                </div>
              )}
            </div>
            <span className="text-[9px] text-slate-500 mt-1 px-1 flex items-center gap-1.5">
              {m.time}
              {m.mode === 'gemini_interactions' && (
                <span className="text-emerald-500/80 font-mono">AI Live</span>
              )}
            </span>
          </div>
        ))}

        {(isRunning || isTranscribing) && (
          <div className="flex items-center gap-2 text-xs text-emerald-300 bg-slate-900 border border-emerald-700/30 rounded-xl px-3 py-2 w-fit">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>{isTranscribing ? t('কণ্ঠ বোঝা হচ্ছে...', 'Transcribing voice...') : t('কাজ চলছে...', 'Working on your site...')}</span>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input & Voice Mic Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendCommand(input);
        }}
        className="p-3 bg-slate-900 border-t border-slate-800 flex items-center gap-2"
      >
        <button
          type="button"
          onClick={toggleVoiceListening}
          disabled={isRunning || isTranscribing}
          className={`p-2.5 rounded-xl border shrink-0 cursor-pointer transition-all ${
            isListening
              ? 'bg-rose-600 border-rose-400 text-white animate-pulse shadow-lg shadow-rose-600/30'
              : 'bg-emerald-600/15 hover:bg-emerald-600/25 border-emerald-500/40 text-emerald-300'
          }`}
          title={isListening ? 'Stop listening' : 'Speak command (Bangla / English)'}
        >
          {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={isRunning}
          placeholder={
            isListening
              ? t('শুনছি...', 'Listening...')
              : t('ভয়েস বা টেক্সটে নির্দেশ দিন...', 'Type or speak any website command...')
          }
          className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 text-xs text-white placeholder-slate-500 focus:outline-none"
        />

        <button
          type="submit"
          disabled={isRunning || !input.trim()}
          className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-black flex items-center gap-1 cursor-pointer shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('পাঠান', 'Run')}</span>
        </button>
      </form>
    </div>
  );

  if (mode === 'embedded') {
    return <div className="h-[540px]">{panelBody}</div>;
  }

  return (
    <>
      {/* Floating Commander Drawer (Admin Only) */}
      {isOpen && (
        <div className="fixed bottom-20 right-4 z-[90] w-[calc(100vw-2rem)] sm:w-[410px] h-[540px] max-h-[78vh] animate-in fade-in slide-in-from-bottom-4 duration-200">
          {panelBody}
        </div>
      )}

      {/* Compact Global Voice + Commander Launcher Pill */}
      <div className="fixed bottom-4 right-4 z-[90] flex items-center gap-2">
        <button
          type="button"
          onClick={() => void syncStoreFromServer()}
          className="p-2.5 rounded-full bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 shadow-xl cursor-pointer hidden sm:flex"
          title="Refresh live store data"
        >
          <RefreshCw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={toggleVoiceListening}
          className={`p-3 rounded-full border shadow-2xl cursor-pointer transition-all ${
            isListening
              ? 'bg-rose-600 border-rose-400 text-white animate-pulse scale-110'
              : 'bg-slate-900 hover:bg-emerald-950 border-emerald-500/50 text-emerald-300'
          }`}
          title="Voice command mic (Bangla / English)"
        >
          {isListening ? <Radio className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="px-4 py-3 rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 hover:from-emerald-500 hover:to-teal-400 text-white text-xs font-black shadow-2xl shadow-emerald-600/30 flex items-center gap-2 cursor-pointer"
        >
          <Bot className="w-4 h-4" />
          <span>{t('এআই কমান্ডার', 'AI Commander')}</span>
          <ChevronRight className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
        </button>
      </div>
    </>
  );
};
