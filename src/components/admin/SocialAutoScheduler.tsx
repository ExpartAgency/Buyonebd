import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Share2,
  Facebook,
  Instagram,
  Youtube,
  Video,
  Sparkles,
  CalendarClock,
  Send,
  Edit,
  Trash2,
  Pause,
  Play,
  Copy,
  Check,
  Save,
  Plus,
  Link2,
  Globe,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Workflow,
  Download,
  Film,
  Image as ImageIcon,
  Zap,
  ExternalLink,
  MessageCircle,
  Search,
  Users,
  Phone,
  Upload,
  AtSign,
  Bookmark,
  Briefcase,
  Hash
} from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import {
  SocialPlatform,
  SocialScheduledPost,
  SocialChannelConfig,
  MarketingLeadContact,
  MessengerContact,
  MessengerMessageEntry,
  SocialInboxEntry
} from '../../types';
import { BulkSectionShell, BulkCommandBar } from './BulkSectionShell';
import { SocialSetupVideoPlayer } from './SocialSetupVideoPlayer';
import { getAdminAuthHeaders } from '../../utils/adminAuth';
import { safeHref } from '../../utils/safeUrl';

const PLATFORMS: {
  id: SocialPlatform;
  label: string;
  labelBn: string;
  accentClass: string;
}[] = [
  { id: 'facebook', label: 'Facebook Page', labelBn: 'ফেসবুক পেজ', accentClass: 'text-sky-400' },
  { id: 'instagram', label: 'Instagram', labelBn: 'ইনস্টাগ্রাম', accentClass: 'text-pink-400' },
  { id: 'tiktok', label: 'TikTok Shop', labelBn: 'টিকটক শপ', accentClass: 'text-cyan-300' },
  { id: 'youtube', label: 'YouTube Shorts', labelBn: 'ইউটিউব শর্টস', accentClass: 'text-rose-400' },
  { id: 'telegram', label: 'Telegram (Free Bot)', labelBn: 'টেলিগ্রাম চ্যানেল (৳০)', accentClass: 'text-sky-300' },
  { id: 'whatsapp', label: 'WhatsApp Channel', labelBn: 'হোয়াটসঅ্যাপ চ্যানেল', accentClass: 'text-emerald-400' },
  { id: 'threads', label: 'Threads', labelBn: 'থ্রেডস (Threads)', accentClass: 'text-slate-200' },
  { id: 'pinterest', label: 'Pinterest', labelBn: 'পিন্টারেস্ট (SEO)', accentClass: 'text-red-400' },
  { id: 'x', label: 'X (Twitter)', labelBn: 'এক্স / টুইটার', accentClass: 'text-indigo-300' },
  { id: 'linkedin', label: 'LinkedIn B2B', labelBn: 'লিংকডইন বি২বি', accentClass: 'text-blue-400' }
];

const renderPlatformIcon = (plat: SocialPlatform, className = 'w-4 h-4') => {
  if (plat === 'facebook') return <Facebook className={className} />;
  if (plat === 'instagram') return <Instagram className={className} />;
  if (plat === 'youtube') return <Youtube className={className} />;
  if (plat === 'telegram') return <Send className={className} />;
  if (plat === 'whatsapp') return <MessageCircle className={className} />;
  if (plat === 'threads') return <AtSign className={className} />;
  if (plat === 'pinterest') return <Bookmark className={className} />;
  if (plat === 'x') return <Hash className={className} />;
  if (plat === 'linkedin') return <Briefcase className={className} />;
  return <Video className={className} />;
};

export const SocialAutoScheduler: React.FC = () => {
  const {
    settings,
    updateSettings,
    saveSettingsChanges,
    products,
    visibleStoreProducts,
    socialPosts,
    addSocialPost,
    updateSocialPost,
    deleteSocialPost,
    bulkDeleteSocialPosts,
    dispatchSocialPostNow,
    syncStoreFromServer,
    getProductCanonicalUrl,
    addToast,
    adminLang
  } = useStore();

  const at = (bn: string, en: string) => (adminLang === 'en' ? en : bn);

  const defaultSocialCfg: Record<SocialPlatform, SocialChannelConfig> = {
    facebook: {
      enabled: true,
      accountName: 'BuyOne BD (buyonebdscom)',
      pageOrChannelId: 'https://www.facebook.com/buyonebdscom',
      pageUrl: 'https://www.facebook.com/buyonebdscom',
      accessToken: '',
      verifyToken: 'buyonebd_messenger_verify_2026',
      webhookUrl: '',
      autoPostEnabled: true,
      intervalHours: 4,
      defaultHashtags: '#BuyOneBD #buyonebdscom #BangladeshShopping #CashOnDelivery'
    },
    instagram: { enabled: true, accountName: '@buyonebd.official', pageOrChannelId: '@buyonebd.official', accessToken: '', webhookUrl: '', autoPostEnabled: true, intervalHours: 6, defaultHashtags: '#BuyOneBD #BDStyle' },
    tiktok: { enabled: true, accountName: '@buyonebd', pageOrChannelId: '@buyonebd', accessToken: '', webhookUrl: '', autoPostEnabled: true, intervalHours: 8, defaultHashtags: '#BuyOneBD #TikTokBD' },
    youtube: { enabled: true, accountName: 'BuyOne BD Shorts', pageOrChannelId: '@BuyOneBDShorts', accessToken: '', webhookUrl: '', autoPostEnabled: true, intervalHours: 12, defaultHashtags: '#BuyOneBD #ShortsBD' },
    telegram: { enabled: true, accountName: '@BuyOneBDDeals', pageOrChannelId: '@BuyOneBDDeals', accessToken: '', webhookUrl: '', autoPostEnabled: true, intervalHours: 6, defaultHashtags: '#BuyOneBD #DealsBD #CashOnDelivery' },
    whatsapp: { enabled: true, accountName: 'BuyOne BD WhatsApp Channel', pageOrChannelId: '+8801917942662', accessToken: '', webhookUrl: '', autoPostEnabled: true, intervalHours: 6, defaultHashtags: '#BuyOneBD #COD #DhakaDelivery' },
    threads: { enabled: true, accountName: '@buyonebd.official', pageOrChannelId: '@buyonebd.official', accessToken: '', webhookUrl: '', autoPostEnabled: true, intervalHours: 8, defaultHashtags: '#BuyOneBD #TrendingBD' },
    pinterest: { enabled: true, accountName: 'BuyOne BD Catalog', pageOrChannelId: 'buyonebd', accessToken: '', webhookUrl: '', autoPostEnabled: true, intervalHours: 12, defaultHashtags: '#BuyOneBD #BangladeshShopping' },
    x: { enabled: true, accountName: '@buyonebd', pageOrChannelId: '@buyonebd', accessToken: '', webhookUrl: '', autoPostEnabled: true, intervalHours: 12, defaultHashtags: '#BuyOneBD #FlashSaleBD' },
    linkedin: { enabled: true, accountName: 'BuyOne BD Corporate & Bulk', pageOrChannelId: 'buyonebd', accessToken: '', webhookUrl: '', autoPostEnabled: false, intervalHours: 24, defaultHashtags: '#BuyOneBD #CorporateGiftsBD #WholesaleBD' }
  };

  const socialCfg: Record<SocialPlatform, SocialChannelConfig> = {
    facebook: {
      ...defaultSocialCfg.facebook,
      ...(settings.socialAutoConfig?.facebook || {}),
      pageUrl: settings.socialAutoConfig?.facebook?.pageUrl || 'https://www.facebook.com/buyonebdscom',
      pageOrChannelId: settings.socialAutoConfig?.facebook?.pageOrChannelId?.trim() || 'https://www.facebook.com/buyonebdscom'
    },
    instagram: { ...defaultSocialCfg.instagram, ...(settings.socialAutoConfig?.instagram || {}) },
    tiktok: { ...defaultSocialCfg.tiktok, ...(settings.socialAutoConfig?.tiktok || {}) },
    youtube: { ...defaultSocialCfg.youtube, ...(settings.socialAutoConfig?.youtube || {}) },
    telegram: { ...defaultSocialCfg.telegram, ...(settings.socialAutoConfig?.telegram || {}) },
    whatsapp: { ...defaultSocialCfg.whatsapp, ...(settings.socialAutoConfig?.whatsapp || {}) },
    threads: { ...defaultSocialCfg.threads, ...(settings.socialAutoConfig?.threads || {}) },
    pinterest: { ...defaultSocialCfg.pinterest, ...(settings.socialAutoConfig?.pinterest || {}) },
    x: { ...defaultSocialCfg.x, ...(settings.socialAutoConfig?.x || {}) },
    linkedin: { ...defaultSocialCfg.linkedin, ...(settings.socialAutoConfig?.linkedin || {}) }
  };

  const facebookPageUrl =
    socialCfg.facebook?.pageUrl ||
    (socialCfg.facebook?.pageOrChannelId?.includes('facebook.com')
      ? socialCfg.facebook.pageOrChannelId
      : 'https://www.facebook.com/buyonebdscom');

  const updateChannelCfg = (platform: SocialPlatform, patch: Partial<SocialChannelConfig>) => {
    updateSettings({
      socialAutoConfig: {
        ...socialCfg,
        [platform]: {
          ...defaultSocialCfg[platform],
          ...(socialCfg[platform] || {}),
          ...patch
        }
      }
    });
  };

  // Single & Bulk Post Generator State
  const [includeHiddenAndDemo, setIncludeHiddenAndDemo] = useState(false);
  const catalogPickerProducts = useMemo(() => {
    if (includeHiddenAndDemo) return products;
    return visibleStoreProducts.length > 0 ? visibleStoreProducts : products;
  }, [includeHiddenAndDemo, products, visibleStoreProducts]);

  const [selectedPlatform, setSelectedPlatform] = useState<SocialPlatform>('facebook');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>(() =>
    (visibleStoreProducts[0]?.id || products[0]?.id) ? [visibleStoreProducts[0]?.id || products[0].id] : []
  );
  const [showSetupGuide, setShowSetupGuide] = useState(true);
  const [highlightedPlatform, setHighlightedPlatform] = useState<SocialPlatform | null>(null);
  const handleFocusPlatformCard = (plat: SocialPlatform) => {
    setHighlightedPlatform(plat);
    const el = document.getElementById(`social-card-${plat}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => setHighlightedPlatform(null), 3200);
  };
  const [copiedFeedUrl, setCopiedFeedUrl] = useState<string | null>(null);
  const [scheduleDatetime, setScheduleDatetime] = useState<string>(() => {
    const dt = new Date(Date.now() + 15 * 60 * 1000);
    return new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [staggerHours, setStaggerHours] = useState<number>(4);
  const [isGenerating, setIsGenerating] = useState(false);

  // Manual Composer / Edit State
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [draftPlatform, setDraftPlatform] = useState<SocialPlatform>('facebook');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftCaption, setDraftCaption] = useState('');
  const [draftHashtags, setDraftHashtags] = useState('#BuyOneBD #CashOnDelivery #Bangladesh');
  const [draftMediaUrl, setDraftMediaUrl] = useState('');
  const [draftProductUrl, setDraftProductUrl] = useState('');
  const [draftScheduledAt, setDraftScheduledAt] = useState(() => {
    const dt = new Date(Date.now() + 30 * 60 * 1000);
    return new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });

  // Queue Filtering & Bulk Selection
  const [platformFilter, setPlatformFilter] = useState<'all' | SocialPlatform>('all');
  const [selectedQueueIds, setSelectedQueueIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [testingPlatform, setTestingPlatform] = useState<SocialPlatform | null>(null);
  const [channelTestStatus, setChannelTestStatus] = useState<Partial<Record<SocialPlatform, { ok: boolean; msg: string }>>>({});
  const [isRunningCycleNow, setIsRunningCycleNow] = useState(false);
  const [scheduleAllFour, setScheduleAllFour] = useState(true);
  const [utmCampaignTag, setUtmCampaignTag] = useState('auto_social');

  // Fully AI Viral Media Studio & n8n Full Automation State
  const [viralGenBanner, setViralGenBanner] = useState(true);
  const [viralGenVideo, setViralGenVideo] = useState(true);
  const [viralPushN8n, setViralPushN8n] = useState(true);
  const [viralDispatchNow, setViralDispatchNow] = useState(true);
  const [isRunningViralStudio, setIsRunningViralStudio] = useState(false);
  const [latestMediaKits, setLatestMediaKits] = useState<
    {
      productId: string;
      productTitle: string;
      squareBannerUrl: string;
      verticalBannerUrl: string;
      videoUrl: string;
      rawImageUrl: string;
    }[]
  >([]);
  const [isTestingN8n, setIsTestingN8n] = useState(false);
  const [isTriggeringN8n, setIsTriggeringN8n] = useState(false);
  const [n8nTestStatus, setN8nTestStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [showN8nGuide, setShowN8nGuide] = useState(true);

  // BD Google WhatsApp Lead Collector & Viral Customer/Messenger Broadcaster State
  const [bdCustomers, setBdCustomers] = useState<MarketingLeadContact[]>([]);
  const [bdGoogleLeads, setBdGoogleLeads] = useState<MarketingLeadContact[]>([]);
  const [isLoadingLeads, setIsLoadingLeads] = useState(false);
  const [googleSearchQuery, setGoogleSearchQuery] = useState('gadget electronics mobile accessories shop Dhaka Bangladesh WhatsApp');
  const [googleCategory, setGoogleCategory] = useState('Gadgets & Electronics');
  const [googleDistrict, setGoogleDistrict] = useState('Dhaka');
  const [googleSourceType, setGoogleSourceType] = useState<'all' | 'facebook' | 'youtube' | 'google'>('all');
  const [isCollectingGoogleLeads, setIsCollectingGoogleLeads] = useState(false);
  const [lastGroundingSources, setLastGroundingSources] = useState<{ title: string; url: string }[]>([]);
  const [manualImportText, setManualImportText] = useState('');
  const [showImportBox, setShowImportBox] = useState(false);
  const [isImportingLeads, setIsImportingLeads] = useState(false);
  const [broadcastTargetGroup, setBroadcastTargetGroup] = useState<'all' | 'customers' | 'google_leads' | 'selected'>('all');
  const [selectedLeadPhones, setSelectedLeadPhones] = useState<string[]>([]);
  const [viralShareProductId, setViralShareProductId] = useState<string>('ALL_CATALOG');
  const [viralCustomMsg, setViralCustomMsg] = useState<string>('');
  const [isBroadcastingWa, setIsBroadcastingWa] = useState(false);
  const [waDispatchQueue, setWaDispatchQueue] = useState<{
    mode: string;
    recipientCount: number;
    cloudSentCount: number;
    messageText: string;
    fbPageUrl: string;
    messengerShareUrl: string;
    dispatchLinks: { name: string; phone: string; waNumber: string; kind: string; status: string; waUrl: string }[];
  } | null>(null);

  // Facebook Messenger Auto-Reply & Women's Niche Discovery State
  const [messengerContacts, setMessengerContacts] = useState<MessengerContact[]>([]);
  const [messengerMessages, setMessengerMessages] = useState<MessengerMessageEntry[]>([]);
  const [messengerWebhookUrl, setMessengerWebhookUrl] = useState<string>('');
  const [messengerPageTokenConfigured, setMessengerPageTokenConfigured] = useState(false);
  const [isLoadingMessenger, setIsLoadingMessenger] = useState(false);
  const [womenNicheQuery, setWomenNicheQuery] = useState('women fashion boutique skincare jewelry gift shop Bangladesh Facebook page WhatsApp');
  const [womenNicheDistrict, setWomenNicheDistrict] = useState('Dhaka');
  const [isDiscoveringWomenNiche, setIsDiscoveringWomenNiche] = useState(false);
  const [womenNicheSources, setWomenNicheSources] = useState<{ title: string; url: string }[]>([]);
  const [messengerCustomMsg, setMessengerCustomMsg] = useState('');
  const [isBroadcastingMessenger, setIsBroadcastingMessenger] = useState(false);
  const [messengerBroadcastResult, setMessengerBroadcastResult] = useState<{
    subscriberCount: number;
    sentCount: number;
    failedCount: number;
    pageTokenConfigured: boolean;
    messageText: string;
    messengerInboxUrl: string;
  } | null>(null);

  // 1-Minute Easy Setup Wizard State
  const [easyFbUrl, setEasyFbUrl] = useState(
    () => settings.socialAutoConfig?.facebook?.pageUrl || 'https://www.facebook.com/buyonebdscom'
  );
  const [easyIgHandle, setEasyIgHandle] = useState(
    () => settings.socialAutoConfig?.instagram?.pageOrChannelId || '@buyonebd.official'
  );
  const [easyTtHandle, setEasyTtHandle] = useState(
    () => settings.socialAutoConfig?.tiktok?.pageOrChannelId || '@buyonebd'
  );
  const [easyYtHandle, setEasyYtHandle] = useState(
    () => settings.socialAutoConfig?.youtube?.pageOrChannelId || '@BuyOneBDShorts'
  );
  const [easyTgHandle, setEasyTgHandle] = useState(
    () => settings.socialAutoConfig?.telegram?.pageOrChannelId || '@BuyOneBDDeals'
  );
  const [easyWaChannel, setEasyWaChannel] = useState(
    () => settings.socialAutoConfig?.whatsapp?.pageOrChannelId || settings.whatsappNumber || '+8801917942662'
  );
  const [easyThreadsHandle, setEasyThreadsHandle] = useState(
    () => settings.socialAutoConfig?.threads?.pageOrChannelId || '@buyonebd.official'
  );
  const [easyPinterestHandle, setEasyPinterestHandle] = useState(
    () => settings.socialAutoConfig?.pinterest?.pageOrChannelId || 'buyonebd'
  );
  const [easyXHandle, setEasyXHandle] = useState(
    () => settings.socialAutoConfig?.x?.pageOrChannelId || '@buyonebd'
  );
  const [easyLinkedinHandle, setEasyLinkedinHandle] = useState(
    () => settings.socialAutoConfig?.linkedin?.pageOrChannelId || 'buyonebd'
  );
  const [easyUniversalWebhook, setEasyUniversalWebhook] = useState(
    () => settings.n8nAutomation?.masterWebhookUrl || ''
  );
  const [isApplyingEasySetup, setIsApplyingEasySetup] = useState(false);

  // Unified Omnichannel Auto-Reply Inbox State
  const [socialInboxMessages, setSocialInboxMessages] = useState<SocialInboxEntry[]>([]);
  const [inboxWebhooks, setInboxWebhooks] = useState<{
    messengerAndIg?: string;
    whatsapp?: string;
    telegram?: string;
    universalSocial?: string;
  }>({});
  const [testAutoReplyPlatform, setTestAutoReplyPlatform] = useState<'messenger' | 'whatsapp' | 'instagram' | 'tiktok' | 'youtube' | 'telegram'>('messenger');
  const [testAutoReplyInput, setTestAutoReplyInput] = useState('ভাইয়া আপনাদের প্রোডাক্টের দাম কত? ক্যাশ অন ডেলিভারি হবে?');
  const [testAutoReplyResult, setTestAutoReplyResult] = useState('');
  const [isTestingAutoReply, setIsTestingAutoReply] = useState(false);

  const loadBdAudience = useCallback(async () => {
    setIsLoadingLeads(true);
    try {
      const res = await fetch('/api/marketing/bd-leads', { headers: getAdminAuthHeaders() });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setBdCustomers(Array.isArray(data.customers) ? data.customers : []);
        setBdGoogleLeads(Array.isArray(data.leads) ? data.leads : []);
      }
    } catch {} finally {
      setIsLoadingLeads(false);
    }
  }, []);

  const loadMessengerAudience = useCallback(async () => {
    setIsLoadingMessenger(true);
    try {
      const res = await fetch('/api/facebook/messenger-audience', { headers: getAdminAuthHeaders() });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setMessengerContacts(Array.isArray(data.contacts) ? data.contacts : []);
        setMessengerMessages(Array.isArray(data.messages) ? data.messages : []);
        if (data.webhookUrl) setMessengerWebhookUrl(data.webhookUrl);
        setMessengerPageTokenConfigured(Boolean(data.pageTokenConfigured));
      }
    } catch {} finally {
      setIsLoadingMessenger(false);
    }
  }, []);

  const loadSocialInbox = useCallback(async () => {
    try {
      const res = await fetch('/api/social/inbox', { headers: getAdminAuthHeaders() });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setSocialInboxMessages(Array.isArray(data.messages) ? data.messages : []);
        if (data.webhooks) setInboxWebhooks(data.webhooks);
      }
    } catch {}
  }, []);

  useEffect(() => {
    loadBdAudience();
    loadMessengerAudience();
    loadSocialInbox();
    const timer = setInterval(() => {
      loadSocialInbox();
    }, 15000);
    return () => clearInterval(timer);
  }, [loadBdAudience, loadMessengerAudience, loadSocialInbox]);

  const handleEasySetupAllChannels = async () => {
    setIsApplyingEasySetup(true);
    try {
      const res = await fetch('/api/social/easy-setup', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          facebookUrl: easyFbUrl.trim(),
          instagramHandle: easyIgHandle.trim(),
          tiktokHandle: easyTtHandle.trim(),
          youtubeHandle: easyYtHandle.trim(),
          telegramHandle: easyTgHandle.trim(),
          whatsappChannel: easyWaChannel.trim(),
          threadsHandle: easyThreadsHandle.trim(),
          pinterestHandle: easyPinterestHandle.trim(),
          xHandle: easyXHandle.trim(),
          linkedinHandle: easyLinkedinHandle.trim(),
          universalWebhookUrl: easyUniversalWebhook.trim(),
          intervalHours: 6
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        addToast('error', at('সেটআপ ত্রুটি', 'Setup Error'), data?.error || 'Check inputs');
        return;
      }
      if (data.socialAutoConfig) {
        updateSettings({
          socialAutoConfig: data.socialAutoConfig,
          ...(easyUniversalWebhook.trim()
            ? { n8nAutomation: { ...n8nCfg, enabled: true, masterWebhookUrl: easyUniversalWebhook.trim() } }
            : {})
        });
      }
      await syncStoreFromServer();
      setChannelTestStatus({
        facebook: { ok: true, msg: `Ready: ${easyFbUrl.trim() || 'buyonebdscom'}` },
        instagram: { ok: true, msg: `Ready: ${easyIgHandle.trim() || '@buyonebd.official'}` },
        tiktok: { ok: true, msg: `Ready: ${easyTtHandle.trim() || '@buyonebd'}` },
        youtube: { ok: true, msg: `Ready: ${easyYtHandle.trim() || '@BuyOneBDShorts'}` },
        telegram: { ok: true, msg: `Ready: ${easyTgHandle.trim() || '@BuyOneBDDeals'}` },
        whatsapp: { ok: true, msg: `Ready: ${easyWaChannel.trim() || 'WhatsApp Channel'}` },
        threads: { ok: true, msg: `Ready: ${easyThreadsHandle.trim() || '@buyonebd.official'}` },
        pinterest: { ok: true, msg: `Ready: ${easyPinterestHandle.trim() || 'buyonebd'}` },
        x: { ok: true, msg: `Ready: ${easyXHandle.trim() || '@buyonebd'}` },
        linkedin: { ok: true, msg: `Ready: ${easyLinkedinHandle.trim() || 'buyonebd'}` }
      });
      addToast(
        'success',
        at('সব ১০টি চ্যানেল ১-ক্লিকে চালু ও সেভ সম্পন্ন!', 'All 10 Sales Channels Connected & Saved!'),
        at('এখনই নিচে প্রোডাক্ট সিলেক্ট করে অটো পোস্ট ও Reels শিডিউল করতে পারবেন।', 'Auto-schedule & post across FB, IG, TikTok, YouTube, Telegram, WhatsApp, Threads, Pinterest, X & LinkedIn.')
      );
    } catch {
      addToast('error', at('নেটওয়ার্ক ত্রুটি', 'Network Error'), '');
    } finally {
      setIsApplyingEasySetup(false);
    }
  };

  const handleTestOmnichannelAutoReply = async () => {
    if (!testAutoReplyInput.trim()) return;
    setIsTestingAutoReply(true);
    try {
      const res = await fetch('/api/social/test-autoreply', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          platform: testAutoReplyPlatform,
          message: testAutoReplyInput.trim(),
          senderName: `Customer (${testAutoReplyPlatform.toUpperCase()})`,
          saveToInbox: true
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setTestAutoReplyResult(data.replyText || '');
        if (Array.isArray(data.messages)) setSocialInboxMessages(data.messages);
        addToast('success', at(`${testAutoReplyPlatform.toUpperCase()} অটো-রিপ্লাই সফল!`, `${testAutoReplyPlatform.toUpperCase()} Auto-Reply Tested!`), at('ক্যাটালগ দাম ও অর্ডার লিংকসহ উত্তর তৈরি হয়েছে।', 'Live catalog prices & order links generated.'));
      } else {
        addToast('error', at('টেস্ট ব্যর্থ', 'Test Failed'), data?.error || '');
      }
    } catch {
      addToast('error', at('নেটওয়ার্ক ত্রুটি', 'Network Error'), '');
    } finally {
      setIsTestingAutoReply(false);
    }
  };

  const defaultN8nCfg = {
    enabled: true,
    n8nInstanceUrl: '',
    masterWebhookUrl: '',
    webhookSecret: 'buyonebd-n8n-secret',
    autoPushOnGenerate: true,
    autoPushCronHours: 4,
    includeSquareBanner: true,
    includeVerticalBanner: true,
    includePromoVideo: true,
    autoCallbackSync: true
  };
  const n8nCfg = {
    ...defaultN8nCfg,
    ...(settings.n8nAutomation || {})
  };
  const updateN8nCfg = (patch: Partial<typeof defaultN8nCfg>) => {
    updateSettings({
      n8nAutomation: {
        ...n8nCfg,
        ...patch
      }
    });
  };

  const n8nCallbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/n8n/callback` : 'https://buyonebd.vercel.app/api/n8n/callback';

  const filteredPosts = useMemo(() => {
    return socialPosts.filter((p) => (platformFilter === 'all' ? true : p.platform === platformFilter));
  }, [socialPosts, platformFilter]);

  const socialQueueFeedUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/feeds/social-queue.json`
      : 'https://buyonebd.vercel.app/api/feeds/social-queue.json';

  const handleCopyHelper = (key: string, value: string, label: string) => {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedFeedUrl(key);
    setTimeout(() => setCopiedFeedUrl(null), 1800);
    addToast('success', at('কপি সম্পন্ন', 'Copied'), label);
  };

  const applyPrimeTimePreset = (hour24: number, minute: number) => {
    const base = new Date();
    if (base.getHours() > hour24 || (base.getHours() === hour24 && base.getMinutes() >= minute)) {
      base.setDate(base.getDate() + 1);
    }
    base.setHours(hour24, minute, 0, 0);
    const localStr = new Date(base.getTime() - base.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setScheduleDatetime(localStr);
    setDraftScheduledAt(localStr);
  };

  const handleTestChannelConnection = async (pl: SocialPlatform) => {
    setTestingPlatform(pl);
    try {
      const res = await fetch('/api/social/test-channel', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ platform: pl, config: socialCfg[pl] })
      });
      const data = await res.json().catch(() => ({}));
      const ok = Boolean(data?.success);
      const msg = data?.message || (ok ? 'Verified' : 'Configuration needed');
      setChannelTestStatus((prev) => ({ ...prev, [pl]: { ok, msg } }));
      addToast(ok ? 'success' : 'warning', `${pl.toUpperCase()} Test`, msg);
    } catch {
      setChannelTestStatus((prev) => ({ ...prev, [pl]: { ok: false, msg: 'Network error' } }));
    } finally {
      setTestingPlatform(null);
    }
  };

  const handleRunCycleNow = async () => {
    setIsRunningCycleNow(true);
    try {
      const res = await fetch('/api/social/run-cycle-now', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ channelsOverride: socialCfg })
      });
      const data = await res.json().catch(() => ({}));
      await syncStoreFromServer();
      addToast(
        res.ok ? 'success' : 'error',
        at('অটো-পোস্টার সাইকেল সম্পন্ন', 'Auto-Poster Cycle Completed'),
        data?.dispatchedCount !== undefined
          ? `${data.dispatchedCount} dispatched · ${data.createdCount || 0} auto-generated`
          : data?.message || ''
      );
    } catch {
      addToast('error', at('সাইকেল রান ব্যর্থ', 'Cycle Run Failed'), '');
    } finally {
      setIsRunningCycleNow(false);
    }
  };

  const handleRunViralAutopilotPost = async (postAllCatalog = false) => {
    const targetIds = postAllCatalog
      ? catalogPickerProducts.map((p) => p.id)
      : selectedProductIds.length > 0
      ? selectedProductIds
      : catalogPickerProducts[0]
      ? [catalogPickerProducts[0].id]
      : [];
    if (targetIds.length === 0) {
      addToast('warning', at('পণ্য নির্বাচন করুন', 'Select Product'), at('কমপক্ষে ১টি পণ্য সিলেক্ট করুন।', 'Select at least one product.'));
      return;
    }
    setIsRunningViralStudio(true);
    try {
      const enabledChannels = PLATFORMS.map((p) => p.id).filter((id) => socialCfg[id]?.enabled);
      const targetPlatforms: SocialPlatform[] = scheduleAllFour
        ? enabledChannels.length > 0
          ? enabledChannels
          : ['facebook', 'instagram', 'tiktok', 'youtube', 'telegram', 'whatsapp', 'threads', 'pinterest', 'x']
        : [selectedPlatform];
      const res = await fetch('/api/ai/viral-autopilot-post', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          productIds: targetIds,
          allProducts: postAllCatalog,
          platforms: targetPlatforms,
          generateBanner: viralGenBanner,
          generateVideo: viralGenVideo,
          dispatchNow: viralDispatchNow,
          pushToN8n: viralPushN8n,
          lang: adminLang,
          n8nOverride: n8nCfg
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        addToast('error', at('ভাইরাল মিডিয়া জেনারেশন ব্যর্থ', 'Viral Studio Failed'), data?.error || 'Request failed');
        return;
      }
      if (Array.isArray(data.mediaKits)) {
        setLatestMediaKits(data.mediaKits);
      }
      await syncStoreFromServer();
      addToast(
        'success',
        at(
          `${data.productsProcessed || targetIds.length}টি পণ্যের Reels ভিডিও + ব্যানারসহ ${data.createdCount || 0}টি পোস্ট সম্পন্ন!`,
          `Created ${data.createdCount || 0} Viral AI Posts & Reels across ${data.productsProcessed || targetIds.length} product(s)!`
        ),
        data?.n8nPushResult?.ok ? 'Synced & Pushed to n8n Workflow!' : targetPlatforms.map((p) => p.toUpperCase()).join(', ')
      );
    } catch {
      addToast('error', at('নেটওয়ার্ক ত্রুটি', 'Network Error'), '');
    } finally {
      setIsRunningViralStudio(false);
    }
  };

  const handleCollectGoogleBdLeads = async () => {
    if (!googleSearchQuery.trim()) return;
    setIsCollectingGoogleLeads(true);
    try {
      const res = await fetch('/api/marketing/bd-leads/collect-google', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          query: googleSearchQuery.trim(),
          category: googleCategory,
          district: googleDistrict,
          sourceType: googleSourceType,
          maxResults: 15
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        addToast('warning', at('Google লিড সার্চ', 'Google Lead Search'), data?.error || 'Could not collect leads');
        return;
      }
      if (Array.isArray(data.leads)) setBdGoogleLeads(data.leads);
      if (Array.isArray(data.groundingSources)) setLastGroundingSources(data.groundingSources);
      addToast(
        data.addedCount > 0 ? 'success' : 'info',
        at(`Google থেকে ${data.addedCount || 0}টি নতুন নম্বর পাওয়া গেছে`, `Found ${data.addedCount || 0} new BD WhatsApp number(s) from Google`),
        data.addedCount > 0
          ? at('নিচের তালিকা থেকে ১-ক্লিকে WhatsApp পাঠান।', 'Ready for instant WhatsApp viral outreach below.')
          : at('পাবলিক ফলাফলে নতুন কোনো বৈধ ০১... নম্বর পাওয়া যায়নি; অন্য কীওয়ার্ড বা জেলা চেষ্টা করুন।', 'No new public 01XXXXXXXXX numbers found in this query — try a different keyword or city.')
      );
    } catch {
      addToast('error', at('নেটওয়ার্ক ত্রুটি', 'Network Error'), '');
    } finally {
      setIsCollectingGoogleLeads(false);
    }
  };

  const handleImportManualBdLeads = async () => {
    if (!manualImportText.trim()) return;
    setIsImportingLeads(true);
    try {
      const res = await fetch('/api/marketing/bd-leads/import', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          rawText: manualImportText,
          category: googleCategory,
          district: googleDistrict,
          sourceLabel: 'Public BD Directory Import'
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        if (Array.isArray(data.leads)) setBdGoogleLeads(data.leads);
        setManualImportText('');
        setShowImportBox(false);
        addToast('success', at(`${data.addedCount || 0}টি বৈধ BD নম্বর যুক্ত হয়েছে`, `Imported ${data.addedCount || 0} valid BD numbers`), '');
      } else {
        addToast('error', at('ইমপোর্ট ব্যর্থ', 'Import Failed'), data?.error || '');
      }
    } catch {
      addToast('error', at('নেটওয়ার্ক ত্রুটি', 'Network Error'), '');
    } finally {
      setIsImportingLeads(false);
    }
  };

  const handleDeleteBdLead = async (id: string) => {
    try {
      const res = await fetch(`/api/marketing/bd-leads/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAdminAuthHeaders()
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.leads)) setBdGoogleLeads(data.leads);
    } catch {}
  };

  const handleToggleLeadOptOut = async (id: string, optOut: boolean) => {
    try {
      const res = await fetch('/api/marketing/bd-leads/toggle-optout', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ id, optOut })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.leads)) setBdGoogleLeads(data.leads);
    } catch {}
  };

  const handleBroadcastViralWhatsApp = async () => {
    setIsBroadcastingWa(true);
    try {
      const isAllCat = viralShareProductId === 'ALL_CATALOG';
      const res = await fetch('/api/marketing/whatsapp/broadcast-viral', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          targetGroup: broadcastTargetGroup,
          selectedPhones: selectedLeadPhones,
          productId: isAllCat ? undefined : viralShareProductId,
          allProducts: isAllCat,
          customMessage: viralCustomMsg.trim() || undefined,
          includeFacebookPage: true,
          dispatchViaCloudApi: true
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        addToast('error', at('ব্রডকাস্ট ব্যর্থ', 'Broadcast Failed'), data?.error || '');
        return;
      }
      setWaDispatchQueue({
        mode: data.mode,
        recipientCount: data.recipientCount || 0,
        cloudSentCount: data.cloudSentCount || 0,
        messageText: data.messageText || '',
        fbPageUrl: data.fbPageUrl || facebookPageUrl,
        messengerShareUrl: data.messengerShareUrl || 'https://m.me/buyonebdscom',
        dispatchLinks: Array.isArray(data.dispatchLinks) ? data.dispatchLinks : []
      });
      addToast(
        'success',
        at(`${data.recipientCount || 0} জন গ্রাহক/লিডের জন্য ভাইরাল WhatsApp প্রস্তুত!`, `Prepared viral broadcast for ${data.recipientCount || 0} recipient(s)!`),
        data.cloudSentCount > 0 ? `Cloud API Sent: ${data.cloudSentCount}` : at('নিচে ১-ক্লিক Send Queue থেকে পাঠান অথবা n8n ব্যবহার করুন।', 'Use the 1-Click Send Queue below or Cloud API/n8n.')
      );
      loadBdAudience();
    } catch {
      addToast('error', at('নেটওয়ার্ক ত্রুটি', 'Network Error'), '');
    } finally {
      setIsBroadcastingWa(false);
    }
  };

  const handleDiscoverWomenNiche = async () => {
    if (!womenNicheQuery.trim()) return;
    setIsDiscoveringWomenNiche(true);
    try {
      const res = await fetch('/api/facebook/women-niche/discover', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          niche: womenNicheQuery.trim(),
          district: womenNicheDistrict
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        addToast('warning', at('মহিলা বুটিক ও পেজ সার্চ', 'Women’s Niche Discovery'), data?.error || 'Could not run Google discovery');
        return;
      }
      if (Array.isArray(data.leads)) setBdGoogleLeads(data.leads);
      if (Array.isArray(data.contacts)) setMessengerContacts(data.contacts);
      if (Array.isArray(data.groundingSources)) setWomenNicheSources(data.groundingSources);
      addToast(
        data.addedLeadsCount > 0 || data.addedPagesCount > 0 ? 'success' : 'info',
        at(
          `${data.addedPagesCount || 0}টি FB পেজ ও ${data.addedLeadsCount || 0}টি BD WhatsApp পাওয়া গেছে`,
          `Found ${data.addedPagesCount || 0} public FB page(s) & ${data.addedLeadsCount || 0} BD number(s)`
        ),
        at('নিচের Messenger ও WhatsApp তালিকা আপডেট হয়েছে।', 'Updated Messenger Audience & BD Leads.')
      );
    } catch {
      addToast('error', at('নেটওয়ার্ক ত্রুটি', 'Network Error'), '');
    } finally {
      setIsDiscoveringWomenNiche(false);
    }
  };

  const handleBroadcastMessenger = async () => {
    setIsBroadcastingMessenger(true);
    try {
      const isAllCat = viralShareProductId === 'ALL_CATALOG';
      const res = await fetch('/api/facebook/messenger-broadcast', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          customMessage: messengerCustomMsg.trim() || undefined,
          allProducts: isAllCat,
          productId: isAllCat ? undefined : viralShareProductId
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        addToast('error', at('Messenger ব্রডকাস্ট ব্যর্থ', 'Messenger Broadcast Failed'), data?.error || '');
        return;
      }
      setMessengerBroadcastResult({
        subscriberCount: data.subscriberCount || 0,
        sentCount: data.sentCount || 0,
        failedCount: data.failedCount || 0,
        pageTokenConfigured: Boolean(data.pageTokenConfigured),
        messageText: data.messageText || '',
        messengerInboxUrl: data.messengerInboxUrl || 'https://business.facebook.com/latest/inbox/messenger'
      });
      await loadMessengerAudience();
      addToast(
        'success',
        data.sentCount > 0
          ? at(`Messenger-এ ${data.sentCount} জনকে সব পণ্য পাঠানো হয়েছে!`, `Sent all catalog offers to ${data.sentCount} Messenger subscribers!`)
          : at('Messenger অফার বার্তা প্রস্তুত!', 'Messenger Product Offer Prepared!'),
        data.pageTokenConfigured
          ? `Sent: ${data.sentCount}, Failed: ${data.failedCount}`
          : at('Meta Page Token দিলে অটো Send হবে অথবা Inbox থেকে পাঠান।', 'Add Facebook Page Token for automated API delivery.')
      );
    } catch {
      addToast('error', at('নেটওয়ার্ক ত্রুটি', 'Network Error'), '');
    } finally {
      setIsBroadcastingMessenger(false);
    }
  };

  const handleTestN8nWebhook = async () => {
    setIsTestingN8n(true);
    try {
      const res = await fetch('/api/n8n/test', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ n8nAutomation: n8nCfg })
      });
      const data = await res.json().catch(() => ({}));
      const ok = Boolean(data?.success);
      const msg = data?.message || (ok ? 'n8n Webhook Connected!' : 'Check n8n Webhook URL');
      setN8nTestStatus({ ok, msg });
      addToast(ok ? 'success' : 'warning', 'n8n Webhook Test', msg);
    } catch {
      setN8nTestStatus({ ok: false, msg: 'Network error testing n8n webhook' });
    } finally {
      setIsTestingN8n(false);
    }
  };

  const handleTriggerN8nBatch = async () => {
    setIsTriggeringN8n(true);
    try {
      const res = await fetch('/api/n8n/trigger-all', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ n8nAutomation: n8nCfg })
      });
      const data = await res.json().catch(() => ({}));
      await syncStoreFromServer();
      addToast(
        res.ok && data?.success ? 'success' : 'warning',
        at('n8n ব্যাচ পুশ', 'n8n Batch Push'),
        data?.message || data?.error || ''
      );
    } catch {
      addToast('error', at('n8n পুশ ব্যর্থ', 'n8n Push Failed'), '');
    } finally {
      setIsTriggeringN8n(false);
    }
  };

  const handleCopyN8nWorkflowJson = async () => {
    try {
      const res = await fetch('/api/n8n/workflow.json', {
        headers: getAdminAuthHeaders()
      });
      const txt = await res.text();
      await navigator.clipboard?.writeText(txt);
      addToast(
        'success',
        at('n8n ওয়ার্কফ্লো JSON কপি হয়েছে!', 'n8n Workflow JSON Copied!'),
        at('n8n এডিটরে পেস্ট / Import from File করুন।', 'Paste directly into your n8n canvas or import JSON.')
      );
    } catch {
      addToast('error', at('কপি ব্যর্থ', 'Copy Failed'), '');
    }
  };

  const handleToggleProductSelection = (pid: string) => {
    setSelectedProductIds((prev) => (prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]));
  };

  const handleGenerateAndSchedule = async (publishSingleIntoEditor = false) => {
    const targets = catalogPickerProducts.filter((p) => selectedProductIds.includes(p.id));
    if (targets.length === 0) {
      addToast('warning', at('পণ্য নির্বাচন করুন', 'Select Product'), at('কমপক্ষে ১টি পণ্য বাছাই করুন।', 'Select at least one product.'));
      return;
    }

    setIsGenerating(true);
    try {
      const baseMs = new Date(scheduleDatetime).getTime() || Date.now() + 15 * 60 * 1000;
      const enabledChannels = PLATFORMS.map((p) => p.id).filter((id) => socialCfg[id]?.enabled);
      const targetPlatforms: SocialPlatform[] =
        !publishSingleIntoEditor && scheduleAllFour
          ? enabledChannels.length > 0
            ? enabledChannels
            : ['facebook', 'instagram', 'tiktok', 'youtube', 'telegram', 'whatsapp', 'threads', 'pinterest', 'x']
          : [selectedPlatform];
      let createdCount = 0;

      for (let i = 0; i < targets.length; i++) {
        const prod = targets[i];
        const rawUrl = getProductCanonicalUrl(prod);
        for (let pIdx = 0; pIdx < targetPlatforms.length; pIdx++) {
          const plat = targetPlatforms[pIdx];
          const prodUrl = utmCampaignTag.trim()
            ? `${rawUrl}${rawUrl.includes('?') ? '&' : '?'}utm_source=${plat}&utm_medium=social_auto&utm_campaign=${encodeURIComponent(utmCampaignTag.trim())}`
            : rawUrl;
          const res = await fetch('/api/ai/social-caption', {
            method: 'POST',
            headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              platform: plat,
              product: {
                title: prod.title,
                titleBn: prod.titleBn,
                price: prod.price,
                originalPrice: prod.originalPrice,
                category: prod.category,
                description: prod.description || prod.descriptionBn
              },
              productUrl: prodUrl,
              lang: adminLang
            })
          });
          const json = await res.json().catch(() => null);
          const aiPost = json?.post || json;

          const genTitle = aiPost?.title || prod.title;
          const genCaption =
            aiPost?.caption ||
            `${prod.titleBn || prod.title}\nঅফার মূল্য: ৳${prod.price}\nঅর্ডার লিংক: ${prodUrl}`;
          const genTags: string[] = Array.isArray(aiPost?.hashtags)
            ? aiPost.hashtags
            : ['#BuyOneBD', '#BangladeshShopping', '#CashOnDelivery'];

          if (publishSingleIntoEditor && i === 0 && pIdx === 0) {
            setEditingPostId(null);
            setDraftPlatform(plat);
            setDraftTitle(genTitle);
            setDraftCaption(genCaption);
            setDraftHashtags(genTags.join(' '));
            setDraftMediaUrl(prod.images?.[0] || '');
            setDraftProductUrl(prodUrl);
            addToast('success', at('AI পোস্ট ড্রাফট তৈরি!', 'AI Draft Ready!'), genTitle);
            break;
          }

          const schedIso = new Date(
            baseMs + (i * Math.max(1, staggerHours) + pIdx * 0.5) * 3600 * 1000
          ).toISOString();
          addSocialPost(
            {
              platform: plat,
              productId: prod.id,
              productTitle: prod.title,
              productUrl: prodUrl,
              title: genTitle,
              caption: genCaption,
              hashtags: genTags,
              imageUrl: prod.images?.[0] || '',
              scheduledAt: schedIso,
              status: 'scheduled',
              autoGenerated: true
            },
            { silent: true }
          );
          createdCount++;
        }
        if (publishSingleIntoEditor && i === 0) break;
      }

      if (!publishSingleIntoEditor && createdCount > 0) {
        addToast(
          'success',
          at(`${createdCount}টি অটো পোস্ট শিডিউল সম্পন্ন!`, `Scheduled ${createdCount} AI Social Posts!`),
          scheduleAllFour ? 'ALL 4 PLATFORMS' : selectedPlatform.toUpperCase()
        );
      }
    } catch {
      addToast('error', at('AI জেনারেশন ব্যর্থ', 'Generation Failed'), '');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveManualPost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim() || !draftCaption.trim()) return;
    const tags = draftHashtags
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (s.startsWith('#') ? s : `#${s}`));
    const schedIso = new Date(draftScheduledAt).toISOString();

    if (editingPostId) {
      updateSocialPost(editingPostId, {
        platform: draftPlatform,
        title: draftTitle.trim(),
        caption: draftCaption.trim(),
        hashtags: tags,
        imageUrl: draftMediaUrl.trim(),
        productUrl: draftProductUrl.trim() || undefined,
        scheduledAt: schedIso
      });
      setEditingPostId(null);
    } else {
      addSocialPost({
        platform: draftPlatform,
        title: draftTitle.trim(),
        caption: draftCaption.trim(),
        hashtags: tags,
        imageUrl: draftMediaUrl.trim(),
        productUrl: draftProductUrl.trim() || undefined,
        scheduledAt: schedIso,
        status: 'scheduled',
        autoGenerated: false
      });
    }

    setDraftTitle('');
    setDraftCaption('');
    setDraftMediaUrl('');
    setDraftProductUrl('');
  };

  const startEditPost = (post: SocialScheduledPost) => {
    setEditingPostId(post.id);
    setDraftPlatform(post.platform);
    setDraftTitle(post.title);
    setDraftCaption(post.caption);
    setDraftHashtags((post.hashtags || []).join(' '));
    setDraftMediaUrl(post.imageUrl || '');
    setDraftProductUrl(post.productUrl || '');
    const dt = new Date(post.scheduledAt);
    if (!isNaN(dt.getTime())) {
      setDraftScheduledAt(new Date(dt.getTime() - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
    }
  };

  const handleCopyPost = (post: SocialScheduledPost) => {
    const text = `${post.title}\n\n${post.caption}\n\n${(post.hashtags || []).join(' ')}${post.productUrl ? `\n${post.productUrl}` : ''}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(post.id);
    setTimeout(() => setCopiedId(null), 1800);
    addToast('success', at('কপি সম্পন্ন', 'Post Copied'), post.platform.toUpperCase());
  };

  const handleDispatchNow = async (postId: string) => {
    setDispatchingId(postId);
    try {
      await dispatchSocialPostNow(postId);
    } finally {
      setDispatchingId(null);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xl font-black text-white flex items-center gap-2">
            <Share2 className="w-5 h-5 text-emerald-400" />
            <span>{at('অটো সোশ্যাল মিডিয়া শিডিউলার (FB, IG, TikTok, YouTube)', 'Social Auto-Scheduler (Facebook, IG, TikTok & YouTube)')}</span>
          </h3>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <p className="text-xs text-slate-400">
              {at(
                'ক্যাটালগের সব পণ্য থেকে অটো Reels ভিডিও তৈরি করে FB পেজ, Instagram, TikTok, YouTube, Messenger ও WhatsApp-এ ভাইরাল মার্কেটিং করুন।',
                'Auto-create Reels & banners for all catalog products, post to Facebook Page, IG, TikTok & YouTube, and share across Messenger & BD WhatsApp leads.'
              )}
            </p>
            <a
              href={safeHref(facebookPageUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[11px] font-bold hover:bg-sky-500/25"
            >
              <Facebook className="w-3 h-3" />
              <span>{facebookPageUrl.replace(/^https?:\/\/(www\.)?/, '')}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSetupGuide((prev) => !prev)}
            className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            <span>{at('সেটআপ নির্দেশিকা', 'Setup Guide')}</span>
            {showSetupGuide ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            disabled={isRunningCycleNow}
            onClick={handleRunCycleNow}
            className="px-4 py-2 bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${isRunningCycleNow ? 'animate-spin' : ''}`} />
            <span>{isRunningCycleNow ? at('পোস্ট হচ্ছে...', 'Running Cycle...') : at('এখনই অটো সাইকেল চালান', 'Run Auto-Poster Cycle Now')}</span>
          </button>
          <button
            type="button"
            onClick={() => saveSettingsChanges(at('সংরক্ষিত!', 'Saved!'), at('সোশ্যাল অটো-পোস্ট সেটিংস সেভ হয়েছে।', 'Social channel settings saved.'))}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{at('চ্যানেল সেটিংস সেভ করুন', 'Save Channel Config')}</span>
          </button>
        </div>
      </div>

      {/* 0. Step-by-Step Bilingual Setup Instructions (FB, IG, TikTok & YouTube at ৳0) */}
      {showSetupGuide && (
        <div className="p-5 rounded-2xl bg-slate-900 border border-amber-500/35 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-black text-sm text-amber-300 flex items-center gap-2">
                <BookOpen className="w-4 h-4" />
                <span>
                  {at(
                    'কিভাবে সেটআপ করবেন: সম্পূর্ণ নির্দেশনা (Facebook, Instagram, TikTok ও YouTube Shorts — ৳০ খরচ)',
                    'How to Set Up Social Auto-Scheduler: Step-by-Step Guide (FB, IG, TikTok & YouTube Shorts — ৳0 Spend)'
                  )}
                </span>
              </h4>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {at(
                  'সার্ভার প্রতি ৩০ সেকেন্ডে আপনার সময়মতো কিউ করা পোস্ট চেক করে। ভিডিও টিউটোরিয়াল দেখুন অথবা নিচের যেকোনো ১টি মেথড দিয়ে সেটআপ করুন:',
                  'Our background scheduler checks queued posts every 30 seconds. Watch the full interactive video tutorial or follow any of the 3 zero-cost methods below:'
                )}
              </p>
            </div>
          </div>

          <SocialSetupVideoPlayer
            adminLang={adminLang}
            onFocusPlatform={handleFocusPlatformCard}
          />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Method A: Direct Meta Graph API (FB + IG Free) */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <p className="font-black text-sky-400 text-xs">
                {at('মেথড ১: সরাসরি ফ্রি Facebook ও Instagram API', 'Method 1: Direct Free Meta Graph API (FB & IG)')}
              </p>
              <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300 leading-relaxed">
                <li>
                  {at(
                    'developers.facebook.com বা Meta Business Suite-এ গিয়ে আপনার Page ID / IG Business Account ID কপি করুন।',
                    'Go to developers.facebook.com → Graph API Explorer (or Business Suite) and copy your Page ID / IG Business ID.'
                  )}
                </li>
                <li>
                  {at(
                    'Page Access Token জেনারেট করুন (pages_manage_posts, instagram_content_publish পারমিশন সহ)।',
                    'Generate a Page Token with pages_manage_posts & instagram_content_publish permissions.'
                  )}
                </li>
                <li>
                  {at(
                    'নিচের Facebook / Instagram কার্ডে ID এবং Token বসিয়ে "কানেকশন টেস্ট" তারপর "চ্যানেল সেটিংস সেভ" চাপুন।',
                    'Paste Page/Account ID & Token below → click Test Connection → click Save Channel Config.'
                  )}
                </li>
              </ol>
            </div>

            {/* Method B: Free Webhook (Make.com / Zapier / n8n for TikTok, YT, FB, IG) */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <p className="font-black text-emerald-400 text-xs">
                {at('মেথড ২: Make.com / Zapier / n8n ফ্রি ওয়েবহুক (TikTok ও YouTube সহ ৪টি)', 'Method 2: Free Webhook (Make.com / n8n — FB, IG, TikTok & YT)')}
              </p>
              <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300 leading-relaxed">
                <li>
                  {at(
                    'ফ্রি Make.com / n8n / Zapier অ্যাকাউন্ট খুলে "Custom Webhook" ট্রিগার তৈরি করুন এবং Webhook URL কপি করুন।',
                    'Create a free Make.com / n8n scenario with a Custom Webhook trigger and copy its URL.'
                  )}
                </li>
                <li>
                  {at(
                    'টিকটক / ইউটিউব / ফেসবুক / ইনস্টাগ্রাম কার্ডের Webhook URL বক্সে পেস্ট করে Auto-Post ON ও Save করুন।',
                    'Paste that URL into the TikTok, YouTube, FB or IG Webhook field below and Save Channel Config.'
                  )}
                </li>
                <li>
                  {at(
                    'অথবা আমাদের লাইভ JSON ফিড পোল করুন — অটো-শিডিউলার নতুন পোস্ট সাথে সাথে পাঠাবে।',
                    'Or poll our public JSON Queue Feed below every 15 mins without configuring webhooks.'
                  )}
                </li>
              </ol>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleCopyHelper('queue-feed', socialQueueFeedUrl, 'JSON Queue Feed URL')}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                >
                  {copiedFeedUrl === 'queue-feed' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{at('JSON ফিড লিংক কপি', 'Copy JSON Queue URL')}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyHelper(
                      'webhook-sample',
                      JSON.stringify(
                        {
                          platform: 'tiktok',
                          title: 'Product Title',
                          caption: 'Caption + Offer Price',
                          hashtags: ['#BuyOneBD', '#CashOnDelivery'],
                          imageUrl: 'https://...',
                          productUrl: 'https://buyonebd.vercel.app/product/...',
                          scheduledAt: new Date().toISOString()
                        },
                        null,
                        2
                      ),
                      'Sample Webhook JSON'
                    )
                  }
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold text-[10px] flex items-center gap-1 cursor-pointer"
                >
                  {copiedFeedUrl === 'webhook-sample' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{at('Webhook JSON ফরম্যাট কপি', 'Copy Payload JSON')}</span>
                </button>
              </div>
            </div>

            {/* Method C: Zero-Setup Instant AI & 1-Click Share */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <p className="font-black text-amber-300 text-xs">
                {at('মেথড ৩: জিরো-সেটআপ ইনস্ট্যান্ট AI + ১-ক্লিক শেয়ার (টোকেন ছাড়াই)', 'Method 3: Zero-Setup Instant AI & Direct Studio Upload')}
              </p>
              <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300 leading-relaxed">
                <li>
                  {at(
                    'কোনো API কী ছাড়াই নিচে থেকে আপনার পণ্য সিলেক্ট করুন ও "4 Platforms Together" টিক দিয়ে AI Auto-Schedule চাপুন।',
                    'With zero API keys: select products below, check "All 4 Platforms Together", and click Auto-Generate & Schedule.'
                  )}
                </li>
                <li>
                  {at(
                    'কিউ তালিকায় প্রতিটি পোস্টের পাশে "Publish Now", Copy, Facebook Share, TikTok Upload এবং YouTube Studio বাটন পাবেন।',
                    'Every queued post has 1-click Copy, FB Share, TikTok Studio & YouTube Upload buttons (copies hashtags & link automatically).'
                  )}
                </li>
                <li>
                  {at(
                    'কোনো টোকেন না থাকলে "Publish Now" চাপলে পোস্টটি সেফভাবে Ready/Queued হয়ে যাবে যাতে দ্রুত ম্যানুয়ালি পোস্ট করতে পারেন।',
                    'Even without tokens, clicking Publish Now or Run Cycle logs & tracks your schedule seamlessly.'
                  )}
                </li>
              </ol>
            </div>
          </div>
        </div>
      )}

      {/* 0B. 1-Minute Easy Social Auto-Scheduler Setup Wizard (10 Channels) */}
      <div className="p-5 rounded-2xl bg-gradient-to-br from-emerald-950/50 via-slate-900 to-sky-950/40 border border-emerald-500/45 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="font-black text-sm text-emerald-300 flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-400" />
              <span>
                {at(
                  '১-মিনিটে সহজ ১০-চ্যানেল অটো-শিডিউলার সেটআপ (FB, IG, TikTok, YT, TG, WA, Threads, Pinterest, X, LinkedIn)',
                  '1-Minute Easy 10-Channel Auto-Scheduler Setup (FB, IG, TikTok, YT, TG, WA, Threads, Pinterest, X & LinkedIn)'
                )}
              </span>
            </h4>
            <p className="text-[11px] text-slate-300 mt-0.5">
              {at(
                'কোনো জটিল টোকেন ছাড়াই নিচে শুধু আপনার পেজ লিংক/@হ্যান্ডেল দিন এবং "Enable & Save All" চাপুন — সাথে সাথেই ১০টি সেলস চ্যানেলে অটো-পোস্ট, Reels ও ১-ক্লিক শেয়ার চালু হয়ে যাবে।',
                'No complex API setup needed! Enter your Page URLs / @handles below and click Enable & Save All — instant scheduling, Reels & 1-click sales sharing activate across all 10 channels.'
              )}
            </p>
          </div>
          <button
            type="button"
            disabled={isApplyingEasySetup}
            onClick={handleEasySetupAllChannels}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-black text-xs flex items-center gap-2 cursor-pointer shadow-lg shrink-0"
          >
            {isApplyingEasySetup ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>
              {isApplyingEasySetup
                ? at('কানেক্ট হচ্ছে...', 'Connecting...')
                : at('সব ১০টি চ্যানেল ১-ক্লিকে চালু ও সেভ করুন', 'Enable, Connect & Save All 10 Channels Now')}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div>
            <label className="block text-[10px] text-sky-300 font-bold mb-1">1. Facebook Page URL</label>
            <input
              type="text"
              value={easyFbUrl}
              onChange={(e) => setEasyFbUrl(e.target.value)}
              placeholder="https://www.facebook.com/buyonebdscom"
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] text-pink-300 font-bold mb-1">2. Instagram @Handle</label>
            <input
              type="text"
              value={easyIgHandle}
              onChange={(e) => setEasyIgHandle(e.target.value)}
              placeholder="@buyonebd.official"
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] text-cyan-300 font-bold mb-1">3. TikTok @Handle</label>
            <input
              type="text"
              value={easyTtHandle}
              onChange={(e) => setEasyTtHandle(e.target.value)}
              placeholder="@buyonebd"
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] text-rose-300 font-bold mb-1">4. YouTube @Channel</label>
            <input
              type="text"
              value={easyYtHandle}
              onChange={(e) => setEasyYtHandle(e.target.value)}
              placeholder="@BuyOneBDShorts"
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] text-sky-200 font-bold mb-1">5. Telegram @Channel</label>
            <input
              type="text"
              value={easyTgHandle}
              onChange={(e) => setEasyTgHandle(e.target.value)}
              placeholder="@BuyOneBDDeals"
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] text-emerald-300 font-bold mb-1">6. WhatsApp Channel / No.</label>
            <input
              type="text"
              value={easyWaChannel}
              onChange={(e) => setEasyWaChannel(e.target.value)}
              placeholder="+8801917942662"
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] text-slate-200 font-bold mb-1">7. Threads @Handle</label>
            <input
              type="text"
              value={easyThreadsHandle}
              onChange={(e) => setEasyThreadsHandle(e.target.value)}
              placeholder="@buyonebd.official"
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] text-red-300 font-bold mb-1">8. Pinterest Profile</label>
            <input
              type="text"
              value={easyPinterestHandle}
              onChange={(e) => setEasyPinterestHandle(e.target.value)}
              placeholder="buyonebd"
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] text-indigo-300 font-bold mb-1">9. X (Twitter) @Handle</label>
            <input
              type="text"
              value={easyXHandle}
              onChange={(e) => setEasyXHandle(e.target.value)}
              placeholder="@buyonebd"
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] text-amber-300 font-bold mb-1">10. LinkedIn / Universal Webhook</label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={easyLinkedinHandle}
                onChange={(e) => setEasyLinkedinHandle(e.target.value)}
                placeholder="buyonebd"
                className="w-1/2 px-2 py-2 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-[11px]"
              />
              <input
                type="url"
                value={easyUniversalWebhook}
                onChange={(e) => setEasyUniversalWebhook(e.target.value)}
                placeholder="Make/n8n URL"
                className="w-1/2 px-2 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-300 font-mono text-[11px]"
              />
            </div>
          </div>
        </div>
      </div>

      {/* 1. 10-Platform Connection & Auto-Pilot Cadence Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3.5 text-xs">
        {PLATFORMS.map((pl) => {
          const cfg = socialCfg[pl.id] || defaultSocialCfg[pl.id];
          return (
            <div
              key={pl.id}
              id={`social-card-${pl.id}`}
              className={`p-4 rounded-2xl bg-slate-900 border space-y-3 transition-all ${
                highlightedPlatform === pl.id
                  ? 'border-emerald-400 ring-2 ring-emerald-500/40'
                  : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className={`flex items-center gap-2 font-black text-sm ${pl.accentClass}`}>
                  {renderPlatformIcon(pl.id, 'w-4 h-4')}
                  <span>{at(pl.labelBn, pl.label)}</span>
                </div>
                <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-bold text-slate-300">
                  <input
                    type="checkbox"
                    checked={cfg.enabled}
                    onChange={(e) => updateChannelCfg(pl.id, { enabled: e.target.checked })}
                    className="w-4 h-4 accent-emerald-500 rounded"
                  />
                  <span>{cfg.enabled ? 'ON' : 'OFF'}</span>
                </label>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1 flex items-center justify-between gap-1">
                    <span>
                      {pl.id === 'facebook'
                        ? 'Facebook Page URL / ID'
                        : pl.id === 'youtube'
                        ? 'Channel ID'
                        : pl.id === 'telegram'
                        ? '@Channel Username or ID'
                        : 'Page / Account ID'}
                    </span>
                    {pl.id === 'facebook' && facebookPageUrl && (
                      <a
                        href={safeHref(facebookPageUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sky-400 hover:underline inline-flex items-center gap-0.5 font-bold"
                      >
                        <span>Visit Page</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </label>
                  <input
                    type="text"
                    value={cfg.pageOrChannelId}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateChannelCfg(pl.id, {
                        pageOrChannelId: val,
                        ...(pl.id === 'facebook' && val.includes('facebook.com') ? { pageUrl: val } : {})
                      });
                    }}
                    placeholder={
                      pl.id === 'facebook'
                        ? 'https://www.facebook.com/buyonebdscom'
                        : pl.id === 'telegram'
                        ? '@BuyOneBDDeals'
                        : `@buyonebd_${pl.id}`
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-[11px]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">Webhook / Zapier / Make URL</label>
                  <input
                    type="url"
                    value={cfg.webhookUrl}
                    onChange={(e) => updateChannelCfg(pl.id, { webhookUrl: e.target.value })}
                    placeholder="https://hook.make.com/..."
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 font-mono text-[11px]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">
                    {pl.id === 'telegram' ? 'BotFather Token (Free API)' : 'Graph / API Token (Optional)'}
                  </label>
                  <input
                    type="password"
                    value={cfg.accessToken}
                    onChange={(e) => updateChannelCfg(pl.id, { accessToken: e.target.value })}
                    placeholder={pl.id === 'telegram' ? '123456:ABC-DEF...' : '••••••••••••'}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 font-mono text-[11px]"
                  />
                </div>
                {pl.id === 'facebook' && (
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Messenger Webhook Verify Token</label>
                    <input
                      type="text"
                      value={cfg.verifyToken || ''}
                      onChange={(e) => updateChannelCfg('facebook', { verifyToken: e.target.value })}
                      placeholder="buyonebd_messenger_verify_2026"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-sky-300 font-mono text-[11px]"
                    />
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-bold text-emerald-300">
                    <input
                      type="checkbox"
                      checked={cfg.autoPostEnabled}
                      onChange={(e) => updateChannelCfg(pl.id, { autoPostEnabled: e.target.checked })}
                      className="w-3.5 h-3.5 accent-emerald-500 rounded"
                    />
                    <span>{at('অটো-পোস্ট চালু', 'Auto-Post')}</span>
                  </label>
                  <div className="flex items-center gap-1 text-[11px] text-slate-400">
                    <span>{at('প্রতি', 'Every')}</span>
                    <input
                      type="number"
                      min={1}
                      max={72}
                      value={cfg.intervalHours}
                      onChange={(e) => updateChannelCfg(pl.id, { intervalHours: Math.max(1, Number(e.target.value) || 6) })}
                      className="w-12 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-700 text-white font-mono text-center"
                    />
                    <span>h</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={testingPlatform === pl.id}
                    onClick={() => handleTestChannelConnection(pl.id)}
                    className="w-full py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {testingPlatform === pl.id ? <RefreshCw className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
                    <span>{testingPlatform === pl.id ? 'Testing...' : at('কানেকশন টেস্ট', 'Test Connection')}</span>
                  </button>
                </div>
                {channelTestStatus[pl.id] && (
                  <p className={`text-[10px] font-semibold flex items-center gap-1 ${channelTestStatus[pl.id]?.ok ? 'text-emerald-400' : 'text-amber-300'}`}>
                    {channelTestStatus[pl.id]?.ok ? <CheckCircle2 className="w-3 h-3 shrink-0" /> : <AlertCircle className="w-3 h-3 shrink-0" />}
                    <span className="truncate">{channelTestStatus[pl.id]?.msg}</span>
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* 1B. Full n8n Social Media Automation Hub (Downloadable Ready-to-Import Workflow + Master Webhook + Live Sync) */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-orange-500/40 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="font-black text-sm text-orange-300 flex items-center gap-2">
              <Workflow className="w-4 h-4 text-orange-400" />
              <span>
                {at(
                  'n8n ফুল সোশ্যাল মিডিয়া অটোমেশন সেটআপ (১-ক্লিক ওয়ার্কফ্লো + অটো ব্যানার/ভিডিও পুশ)',
                  'n8n Full Social Media Automation Hub (5-Channel Router + Auto Banner & Video Sync)'
                )}
              </span>
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {at(
                'নিচের রেডিমেড n8n Workflow JSON ডাউনলোড করে আপনার n8n-এ ইমপোর্ট করুন — FB, IG, TikTok, YouTube Shorts ও Telegram একসাথে ১০০% অটোমেটিক চলবে।',
                'Import our pre-built n8n workflow JSON to automate Facebook, Instagram, TikTok, YouTube Shorts & Telegram with AI banners, videos & status callback sync.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 font-bold text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={n8nCfg.enabled}
                onChange={(e) => updateN8nCfg({ enabled: e.target.checked })}
                className="w-4 h-4 accent-orange-500 rounded"
              />
              <span>{n8nCfg.enabled ? 'n8n ON' : 'n8n OFF'}</span>
            </label>
            <button
              type="button"
              onClick={() => setShowN8nGuide((p) => !p)}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold cursor-pointer"
            >
              {showN8nGuide ? at('গাইড লুকান', 'Hide Setup Steps') : at('n8n সেটআপ গাইড', 'Setup Steps')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">
              {at('n8n মাস্টার Webhook URL (Webhook Trigger থেকে কপি করুন)', 'n8n Master Webhook URL (Production URL)')}
            </label>
            <input
              type="url"
              value={n8nCfg.masterWebhookUrl}
              onChange={(e) => updateN8nCfg({ masterWebhookUrl: e.target.value })}
              placeholder="https://your-n8n.app.n8n.cloud/webhook/buyonebd-social-autopost"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-orange-200 font-mono text-[11px]"
            />
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">
              {at('আপনার n8n ড্যাশবোর্ড URL (ঐচ্ছিক)', 'Your n8n Workspace URL (Optional)')}
            </label>
            <div className="flex gap-1.5">
              <input
                type="url"
                value={n8nCfg.n8nInstanceUrl}
                onChange={(e) => updateN8nCfg({ n8nInstanceUrl: e.target.value })}
                placeholder="https://your-n8n.app.n8n.cloud"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 font-mono text-[11px]"
              />
              {n8nCfg.n8nInstanceUrl && /^https?:\/\//i.test(n8nCfg.n8nInstanceUrl) && (
                <a
                  href={safeHref(n8nCfg.n8nInstanceUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-orange-300 flex items-center"
                  title="Open n8n"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">
              {at('n8n সিক্রেট কী & সিঙ্ক ইন্টারভ্যাল', 'Webhook Secret & Poll Hours')}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={n8nCfg.webhookSecret}
                onChange={(e) => updateN8nCfg({ webhookSecret: e.target.value })}
                placeholder="buyonebd-n8n-secret"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-emerald-300 font-mono text-[11px]"
              />
              <input
                type="number"
                min={1}
                max={48}
                value={n8nCfg.autoPushCronHours}
                onChange={(e) => updateN8nCfg({ autoPushCronHours: Math.max(1, Number(e.target.value) || 4) })}
                className="w-16 px-2 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-center"
                title="Hours"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {[
            { key: 'autoPushOnGenerate' as const, label: at('AI পোস্ট তৈরি হলেই n8n-এ পাঠাবে', 'Auto-Push on AI Generation') },
            { key: 'includeSquareBanner' as const, label: at('১০৮০×১০৮০ প্রোমো ব্যানার যুক্ত করবে', 'Include Square PNG Banner') },
            { key: 'includeVerticalBanner' as const, label: at('রিলস/টিকটক কভার ব্যানার যুক্ত করবে', 'Include Vertical Reels Cover') },
            { key: 'includePromoVideo' as const, label: at('AI প্রোমো ভিডিও (.mp4) যুক্ত করবে', 'Include Promo Reel Video (.mp4)') }
          ].map((chk) => (
            <label key={chk.key} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(n8nCfg[chk.key])}
                onChange={(e) => updateN8nCfg({ [chk.key]: e.target.checked })}
                className="w-3.5 h-3.5 accent-orange-500 rounded"
              />
              <span>{chk.label}</span>
            </label>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                const res = await fetch('/api/n8n/workflow.json?download=1', {
                  headers: getAdminAuthHeaders()
                });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'buyonebd-n8n-social-autopilot.json';
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
              } catch {
                addToast('error', at('ডাউনলোড ব্যর্থ', 'Download Failed'), at('n8n Workflow ডাউনলোড করতে অনুগ্রহ করে এডমিন সেশন যাচাই করুন।', 'Admin authentication required to download n8n workflow.'));
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-black flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{at('n8n Workflow JSON ডাউনলোড করুন', 'Download Ready n8n Workflow (.json)')}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyN8nWorkflowJson}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-orange-200 font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>{at('Workflow JSON কপি', 'Copy Workflow JSON')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleCopyHelper('n8n-callback', n8nCallbackUrl, 'n8n Callback URL')}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>{at('Callback URL কপি', 'Copy Callback Sync URL')}</span>
          </button>
          <button
            type="button"
            disabled={isTestingN8n}
            onClick={handleTestN8nWebhook}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{isTestingN8n ? 'Testing...' : at('n8n টেস্ট পিং', 'Test n8n Webhook')}</span>
          </button>
          <button
            type="button"
            disabled={isTriggeringN8n}
            onClick={handleTriggerN8nBatch}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{isTriggeringN8n ? 'Pushing...' : at('এখনই n8n-এ কিউ পুশ করুন', 'Push Queue Batch to n8n Now')}</span>
          </button>
          <button
            type="button"
            onClick={() => saveSettingsChanges(at('n8n সেভ হয়েছে!', 'n8n Config Saved!'), at('n8n অটোমেশন সেটিংস সংরক্ষিত।', 'n8n automation config saved.'))}
            className="px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{at('n8n সেটিংস সেভ', 'Save n8n Config')}</span>
          </button>
        </div>

        {(n8nTestStatus || n8nCfg.lastStatusMessage) && (
          <p className={`text-[11px] font-mono px-3 py-1.5 rounded-lg bg-slate-950 border ${n8nTestStatus?.ok === false ? 'border-amber-500/40 text-amber-300' : 'border-emerald-500/30 text-emerald-300'}`}>
            {n8nTestStatus?.msg || n8nCfg.lastStatusMessage}
            {n8nCfg.lastPushedAt ? ` · Last pushed: ${new Date(n8nCfg.lastPushedAt).toLocaleString()}` : ''}
          </p>
        )}

        {showN8nGuide && (
          <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 grid grid-cols-1 md:grid-cols-4 gap-3 text-[11px] text-slate-300">
            <div>
              <p className="font-black text-orange-300 mb-1">1. {at('Workflow ইমপোর্ট', 'Import Workflow')}</p>
              <p>{at('উপরে "Download Ready n8n Workflow (.json)" ক্লিক করে আপনার n8n ড্যাশবোর্ডে Workflows → Import from File করুন।', 'Download our ready-made .json above and click Import from File inside your n8n workspace.')}</p>
            </div>
            <div>
              <p className="font-black text-emerald-300 mb-1">2. {at('Webhook URL বসান', 'Connect Webhook')}</p>
              <p>{at('n8n-এর "1a. Instant BuyOne BD Webhook" নোড থেকে Production URL কপি করে উপরের বক্সে পেস্ট ও Save করুন।', 'Open node "1a. Instant BuyOne BD Webhook" in n8n, copy its Production URL, paste above & Save.')}</p>
            </div>
            <div>
              <p className="font-black text-sky-300 mb-1">3. {at('সোশ্যাল টোকেন দিন', 'Add Social Credentials')}</p>
              <p>{at('n8n-এর FB, IG, TikTok, YouTube ও Telegram নোডে আপনার পেজ/বট টোকেন বসিয়ে Active করুন। ব্যানার ও ভিডিও URL অটো পাবে!', 'Add your FB, IG, TikTok, YT & Telegram tokens in nodes 5a-5e and toggle Active ON.')}</p>
            </div>
            <div>
              <p className="font-black text-amber-300 mb-1">4. {at('অটোমেটিক ভাইরাস/ভাইরাল পোস্ট!', 'Zero-Manual Autopilot!')}</p>
              <p>{at('এখন BuyOne BD অটোমেটিক প্রোডাক্ট ব্যানার, Reels ভিডিও, ভাইরাল হ্যাশট্যাগ বানিয়ে n8n-এ পাঠাবে এবং স্ট্যাটাস সিঙ্ক হবে।', 'BuyOne BD auto-generates promo banners, MP4 reels & viral hashtags, pushes to n8n & syncs status!')}</p>
            </div>
          </div>
        )}
      </div>

      {/* 2. Catalog-to-Social AI Generator + Manual Post Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
        {/* Left 6: Select Products & Auto-Generate Bulk Scheduled Posts */}
        <div className="lg:col-span-6 p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="font-bold text-white text-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>{at('পণ্য থেকে অটো AI পোস্ট জেনারেটর', 'Auto Product-to-Social AI Generator')}</span>
              </h4>
              <p className="text-[11px] text-slate-400">
                {at('এক বা একাধিক পণ্য সিলেক্ট করে এক সাথে অটো ক্যাপশন ও হ্যাশট্যাগসহ শিডিউল করুন।', 'Pick 1 or multiple products to auto-generate AI titles, hashtags & timed posts.')}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {PLATFORMS.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    setScheduleAllFour(false);
                    setSelectedPlatform(pl.id);
                  }}
                  className={`py-2 px-2 rounded-xl font-bold flex items-center justify-center gap-1.5 border cursor-pointer transition-colors ${
                    !scheduleAllFour && selectedPlatform === pl.id
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {renderPlatformIcon(pl.id, 'w-3.5 h-3.5')}
                  <span className="truncate">{pl.id.toUpperCase()}</span>
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer text-[11px] font-bold text-amber-300">
              <input
                type="checkbox"
                checked={scheduleAllFour}
                onChange={(e) => setScheduleAllFour(e.target.checked)}
                className="w-4 h-4 accent-emerald-500 rounded"
              />
              <span>{at('একসাথে চালু থাকা সব চ্যানেলে শিডিউল করুন (১০টি চ্যানেল পর্যন্ত)', 'Auto-Schedule Across All Enabled Sales Channels Together (Up to 10)')}</span>
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span className="font-bold text-slate-300">
                {at(`আপনার ক্যাটালগ পণ্য বাছাই (${selectedProductIds.length} সিলেক্টেড)`, `Select Own Products (${selectedProductIds.length} selected)`)}
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-1 text-[10px] text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeHiddenAndDemo}
                    onChange={(e) => setIncludeHiddenAndDemo(e.target.checked)}
                    className="w-3.5 h-3.5 accent-emerald-500 rounded"
                  />
                  <span>{at('লুকানো/ডেমো পণ্য দেখান', 'Include Hidden/Demo')}</span>
                </label>
                <button
                  type="button"
                  onClick={() => setSelectedProductIds(catalogPickerProducts.map((p) => p.id))}
                  className="text-emerald-400 hover:underline font-bold cursor-pointer"
                >
                  {at('সব বাছুন', 'Select All')}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedProductIds([])}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  {at('মুছুন', 'Clear')}
                </button>
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950 divide-y divide-slate-800/80">
              {catalogPickerProducts.map((prod) => {
                const checked = selectedProductIds.includes(prod.id);
                return (
                  <label
                    key={prod.id}
                    className={`px-3 py-2 flex items-center gap-2.5 cursor-pointer hover:bg-slate-900 ${
                      checked ? 'bg-emerald-950/30' : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleProductSelection(prod.id)}
                      className="w-4 h-4 accent-emerald-500 shrink-0"
                    />
                    {prod.images?.[0]?.trim() ? (
                      <img src={prod.images[0]} alt="" referrerPolicy="no-referrer" className="w-8 h-8 rounded object-cover shrink-0" />
                    ) : (
                      <div className="w-8 h-8 rounded bg-slate-800 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-white truncate">{at(prod.titleBn, prod.title)}</p>
                      <p className="text-[10px] font-mono text-emerald-400 tabular-nums">৳{(Number(prod.price) || 0).toLocaleString()}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">{at('প্রথম পোস্টের সময়', 'First Post Time')}</label>
              <input
                type="datetime-local"
                value={scheduleDatetime}
                onChange={(e) => setScheduleDatetime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">{at('বিরতি (ঘন্টা)', 'Stagger (Hours)')}</label>
              <input
                type="number"
                min={1}
                max={48}
                value={staggerHours}
                onChange={(e) => setStaggerHours(Math.max(1, Number(e.target.value) || 4))}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">{at('UTM ক্যাম্পেইন ট্যাগ', 'UTM Campaign Tag')}</label>
              <input
                type="text"
                value={utmCampaignTag}
                onChange={(e) => setUtmCampaignTag(e.target.value)}
                placeholder="auto_social"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-emerald-400 font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className="text-slate-400 font-bold">{at('BD প্রাইম-টাইম প্রিসেট:', 'BD Prime Time:')}</span>
            {[
              { label: '10:00 AM', h: 10, m: 0 },
              { label: '02:00 PM', h: 14, m: 0 },
              { label: '08:00 PM Prime', h: 20, m: 0 },
              { label: '10:30 PM Late', h: 22, m: 30 }
            ].map((pr) => (
              <button
                key={pr.label}
                type="button"
                onClick={() => applyPrimeTimePreset(pr.h, pr.m)}
                className="px-2 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-sky-300 font-bold cursor-pointer"
              >
                {pr.label}
              </button>
            ))}
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950 border border-purple-500/40 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-black text-xs text-purple-300 flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-amber-400" />
                <span>{at('১০০% AI ভাইরাল মিডিয়া ও অটো-পোস্ট (ইমেজ ব্যানার + Reels ভিডিও + হ্যাশট্যাগ)', 'Fully AI Viral Media Studio (Auto Banner PNG + Promo Reel MP4 + Viral Hashtags)')}</span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={viralGenBanner}
                  onChange={(e) => setViralGenBanner(e.target.checked)}
                  className="w-3.5 h-3.5 accent-purple-500 rounded"
                />
                <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
                <span>{at('প্রোমো ব্যানার তৈরি (1080×1080 & Reels)', 'Auto Promo Banners (PNG)')}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={viralGenVideo}
                  onChange={(e) => setViralGenVideo(e.target.checked)}
                  className="w-3.5 h-3.5 accent-purple-500 rounded"
                />
                <Film className="w-3.5 h-3.5 text-rose-400" />
                <span>{at('ভাইরাল Reels ভিডিও (.mp4) তৈরি', 'Auto Viral Reel Video (.mp4)')}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={viralPushN8n}
                  onChange={(e) => setViralPushN8n(e.target.checked)}
                  className="w-3.5 h-3.5 accent-orange-500 rounded"
                />
                <Workflow className="w-3.5 h-3.5 text-orange-400" />
                <span>{at('n8n অটো-পুশ', 'Auto-Push to n8n')}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={viralDispatchNow}
                  onChange={(e) => setViralDispatchNow(e.target.checked)}
                  className="w-3.5 h-3.5 accent-emerald-500 rounded"
                />
                <span>{at('এখনই পাবলিশ/ডিসপ্যাচ', 'Dispatch Immediately')}</span>
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isRunningViralStudio}
                onClick={() => handleRunViralAutopilotPost(false)}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-purple-600 via-pink-600 to-orange-500 hover:opacity-95 disabled:opacity-50 text-white font-black flex items-center justify-center gap-2 cursor-pointer shadow-lg text-[11px]"
              >
                <Sparkles className={`w-4 h-4 shrink-0 ${isRunningViralStudio ? 'animate-spin' : ''}`} />
                <span>
                  {isRunningViralStudio
                    ? at('Reels ও ব্যানার তৈরি হচ্ছে...', 'Generating Reels & Posting...')
                    : at(
                        `সিলেক্টেড পণ্য (${selectedProductIds.length || 1}) ভাইরাল পোস্ট`,
                        `Viral AI Post (${selectedProductIds.length || 1} Selected)`
                      )}
                </span>
              </button>
              <button
                type="button"
                disabled={isRunningViralStudio}
                onClick={() => handleRunViralAutopilotPost(true)}
                className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-600 to-sky-600 hover:opacity-95 disabled:opacity-50 text-white font-black flex items-center justify-center gap-2 cursor-pointer shadow-lg text-[11px]"
              >
                <Film className={`w-4 h-4 shrink-0 ${isRunningViralStudio ? 'animate-spin' : ''}`} />
                <span>
                  {at(
                    `সব পণ্যের (${catalogPickerProducts.length}) অটো Reels + FB পেজ পোস্ট`,
                    `Auto-Make Reels & Post ALL (${catalogPickerProducts.length}) Products`
                  )}
                </span>
              </button>
            </div>
          </div>

          {latestMediaKits.length > 0 && (
            <div className="p-3.5 rounded-xl bg-slate-950 border border-emerald-500/40 space-y-2.5">
              <p className="font-bold text-emerald-300 text-xs flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{at('সদ্য তৈরি AI ভাইরাল মিডিয়া প্রিভিউ (ব্যানার ও ভিডিও রেডি):', 'Freshly Rendered AI Viral Banners & Reel Video:')}</span>
              </p>
              {latestMediaKits.map((kit) => (
                <div key={kit.productId} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 space-y-1.5">
                    <p className="text-[10px] font-bold text-slate-300">1080×1080 Ad Banner (FB/IG/TG)</p>
                    <img src={kit.squareBannerUrl} alt={kit.productTitle} className="w-full aspect-square object-cover rounded-lg border border-slate-700" />
                    <a
                      href={safeHref(kit.squareBannerUrl)}
                      download
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-center py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 font-bold text-[10px]"
                    >
                      {at('ব্যানার ডাউনলোড', 'Download Square PNG')}
                    </a>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 space-y-1.5">
                    <p className="text-[10px] font-bold text-slate-300">1080×1920 Reels/TikTok Cover</p>
                    <img src={kit.verticalBannerUrl} alt={kit.productTitle} className="w-full aspect-square object-contain bg-slate-950 rounded-lg border border-slate-700" />
                    <a
                      href={safeHref(kit.verticalBannerUrl)}
                      download
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block text-center py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold text-[10px]"
                    >
                      {at('কভার ডাউনলোড', 'Download Vertical PNG')}
                    </a>
                  </div>
                  {kit.videoUrl ? (
                    <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 space-y-1.5">
                      <p className="text-[10px] font-bold text-rose-300">720×1280 Viral Reel Video (.mp4)</p>
                      <video src={kit.videoUrl} controls muted loop playsInline className="w-full aspect-square object-contain bg-black rounded-lg border border-slate-700" />
                      <a
                        href={safeHref(kit.videoUrl)}
                        download
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-center py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold text-[10px]"
                      >
                        {at('ভিডিও (.mp4) ডাউনলোড', 'Download Reel MP4')}
                      </a>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => handleGenerateAndSchedule(false)}
              className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black flex items-center justify-center gap-2 cursor-pointer"
            >
              <CalendarClock className="w-4 h-4" />
              <span>
                {isGenerating
                  ? at('AI পোস্ট তৈরি হচ্ছে...', 'Generating AI Posts...')
                  : at(`AI অটো শিডিউল (${selectedProductIds.length})`, `Auto-Generate & Schedule (${selectedProductIds.length})`)}
              </span>
            </button>
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => handleGenerateAndSchedule(true)}
              className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-bold cursor-pointer"
            >
              {at('এডিটরে ড্রাফট আনুন', 'Load AI Draft')}
            </button>
          </div>
        </div>

        {/* Right 6: Manual / Edit Post Composer */}
        <form onSubmit={handleSaveManualPost} className="lg:col-span-6 p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold text-white text-sm flex items-center gap-2">
              <Plus className="w-4 h-4 text-sky-400" />
              <span>
                {editingPostId
                  ? at('শিডিউল পোস্ট এডিট করুন', 'Edit Scheduled Post')
                  : at('কাস্টম সোশ্যাল পোস্ট লিখুন', 'Create / Customize Social Post')}
              </span>
            </h4>
            {editingPostId && (
              <button
                type="button"
                onClick={() => {
                  setEditingPostId(null);
                  setDraftTitle('');
                  setDraftCaption('');
                }}
                className="text-[11px] text-rose-400 hover:underline cursor-pointer"
              >
                {at('বাতিল', 'Cancel Edit')}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">{at('প্ল্যাটফর্ম', 'Platform')}</label>
              <select
                value={draftPlatform}
                onChange={(e) => setDraftPlatform(e.target.value as SocialPlatform)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-bold"
              >
                {PLATFORMS.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {at(pl.labelBn, pl.label)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">{at('পোস্ট টাইম', 'Publish Time')}</label>
              <input
                type="datetime-local"
                value={draftScheduledAt}
                onChange={(e) => setDraftScheduledAt(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] text-slate-400 mb-1">{at('পোস্ট টাইটেল / হুক *', 'Post Hook / Title *')}</label>
            <input
              type="text"
              required
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder={at('যেমন: ঈদ স্পেশাল সুপার ডিল ৫০% ছাড়!', 'e.g. Limited Stock Flash Drop — Order Today!')}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white"
            />
          </div>

          <div>
            <label className="block text-[10px] text-slate-400 mb-1">{at('ক্যাপশন ও বিবরণ *', 'Post Caption *')}</label>
            <textarea
              rows={4}
              required
              value={draftCaption}
              onChange={(e) => setDraftCaption(e.target.value)}
              placeholder={at('পণ্যের বিস্তারিত, দাম ও অর্ডার লিংক...', 'Engaging product copy, price, COD info & URL...')}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-white resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">{at('হ্যাশট্যাগ (Hashtags)', 'Hashtags')}</label>
              <input
                type="text"
                value={draftHashtags}
                onChange={(e) => setDraftHashtags(e.target.value)}
                placeholder="#BuyOneBD #Bangladesh #Sale"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-sky-300 font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">{at('ছবি / মিডিয়া URL', 'Image / Media URL')}</label>
              <input
                type="text"
                value={draftMediaUrl}
                onChange={(e) => setDraftMediaUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] text-slate-400 mb-1">{at('ডিরেক্ট প্রোডাক্ট URL', 'Direct Product Link')}</label>
            <input
              type="text"
              value={draftProductUrl}
              onChange={(e) => setDraftProductUrl(e.target.value)}
              placeholder="https://.../product/..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-emerald-400 font-mono"
            />
          </div>

          <button
            type="submit"
            className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-black flex items-center justify-center gap-2 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{editingPostId ? at('পরিবর্তন সেভ করুন', 'Save Post Changes') : at('শিডিউলে যোগ করুন', 'Add to Auto-Schedule Queue')}</span>
          </button>
        </form>
      </div>

      {/* 2B. Viral WhatsApp Customers, Messenger & Bangladesh Google Lead Marketing Hub */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-emerald-500/40 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="font-black text-sm text-emerald-300 flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-emerald-400" />
              <span>
                {at(
                  'ভাইরাল WhatsApp কাস্টমার, Messenger ও বাংলাদেশ Google নম্বর মার্কেটিং সিস্টেম',
                  'Viral WhatsApp Customers, Messenger & Bangladesh Google Lead Blaster'
                )}
              </span>
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {at(
                'Google সার্চ থেকে বাংলাদেশের পাবলিক বিজনেস WhatsApp নম্বর সংগ্রহ করুন এবং স্টোর কাস্টমার ও সব সোশ্যাল/মেসেঞ্জারে একসাথে ভাইরাল অফার ও Reels শেয়ার করুন।',
                'Discover real public Bangladesh WhatsApp leads via Google Search grounding, manage existing store customers, and blast viral product + Reel offers across WhatsApp, Messenger & Facebook Page.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-sky-300">
              <Users className="w-3.5 h-3.5 inline mr-1" />
              {at(`স্টোর কাস্টমার: ${bdCustomers.length}`, `Store Customers: ${bdCustomers.length}`)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-emerald-300">
              <Search className="w-3.5 h-3.5 inline mr-1" />
              {at(`BD Google লিড: ${bdGoogleLeads.length}`, `BD Google Leads: ${bdGoogleLeads.length}`)}
            </span>
            <button
              type="button"
              onClick={loadBdAudience}
              disabled={isLoadingLeads}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer flex items-center gap-1"
            >
              <RefreshCw className={`w-3 h-3 ${isLoadingLeads ? 'animate-spin' : ''}`} />
              <span>{at('রিফ্রেশ', 'Refresh')}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left 6: BD Google WhatsApp Lead Collector & Audience List */}
          <div className="lg:col-span-6 p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-black text-sky-300 text-xs flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5" />
                <span>{at('Google সার্চ BD WhatsApp নম্বর কালেক্টর', 'Bangladesh Google Search WhatsApp Lead Collector')}</span>
              </p>
              <button
                type="button"
                onClick={() => setShowImportBox((v) => !v)}
                className="text-[10px] font-bold text-amber-300 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                <span>{showImportBox ? at('লুকান', 'Hide Import') : at('বাল্ক নম্বর পেস্ট/ইমপোর্ট', 'Paste / Import Numbers')}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="text"
                value={googleSearchQuery}
                onChange={(e) => setGoogleSearchQuery(e.target.value)}
                placeholder={at('কীওয়ার্ড লিখুন (যেমন: gadget shop Dhaka)...', 'Keyword (e.g. gadget wholesaler Dhaka)')}
                className="sm:col-span-2 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white text-[11px]"
              />
              <select
                value={googleSourceType}
                onChange={(e) => setGoogleSourceType(e.target.value as 'all' | 'facebook' | 'youtube' | 'google')}
                className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sky-300 font-bold text-[11px]"
              >
                <option value="all">{at('সব সোর্স (FB + YT + Google)', 'All BD (FB + YT + Google)')}</option>
                <option value="facebook">{at('Facebook BD পেজ', 'Facebook BD Pages')}</option>
                <option value="youtube">{at('YouTube BD চ্যানেল', 'YouTube BD Creators')}</option>
                <option value="google">{at('Google BD ডিরেক্টরি', 'Google BD Directories')}</option>
              </select>
              <select
                value={googleDistrict}
                onChange={(e) => setGoogleDistrict(e.target.value)}
                className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-emerald-300 font-bold text-[11px]"
              >
                {['Dhaka', 'Chattogram', 'Sylhet', 'Rajshahi', 'Khulna', 'Gazipur', 'Narayanganj', 'Cumilla', 'All Bangladesh'].map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              {[
                { label: 'FB Pages & Boutiques BD', src: 'facebook' as const, q: 'fashion lifestyle skincare electronics shop Bangladesh Facebook page WhatsApp', cat: 'Facebook BD Pages' },
                { label: 'YouTube Creators BD', src: 'youtube' as const, q: 'gadget electronics fashion unboxing review channel Bangladesh YouTube WhatsApp', cat: 'YouTube BD Creators' },
                { label: 'Google Gadget Shops BD', src: 'google' as const, q: 'electronics gadget watch earbuds shop Bangladesh WhatsApp contact number', cat: 'Gadgets & Electronics' },
                { label: 'Wholesale Buyers BD', src: 'all' as const, q: 'wholesale retailer electronics mobile boutique Bangladesh WhatsApp phone', cat: 'Wholesale Retailers' }
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setGoogleSearchQuery(preset.q);
                    setGoogleCategory(preset.cat);
                    setGoogleSourceType(preset.src);
                  }}
                  className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 font-semibold cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={isCollectingGoogleLeads}
              onClick={handleCollectGoogleBdLeads}
              className="w-full py-2 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-black flex items-center justify-center gap-2 cursor-pointer"
            >
              <Search className={`w-3.5 h-3.5 ${isCollectingGoogleLeads ? 'animate-spin' : ''}`} />
              <span>
                {isCollectingGoogleLeads
                  ? at('Facebook, YouTube ও Google থেকে BD লিড খোঁজা হচ্ছে...', 'Searching Facebook, YouTube & Google for BD Leads...')
                  : at('Facebook, YouTube ও Google থেকে BD কাস্টমার ও WhatsApp লিড সংগ্রহ করুন', 'Collect Public BD Customers & WhatsApp Leads (FB, YT & Google)')}
              </span>
            </button>

            {showImportBox && (
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
                <textarea
                  rows={3}
                  value={manualImportText}
                  onChange={(e) => setManualImportText(e.target.value)}
                  placeholder={at('প্রতি লাইনে নাম ও 01XXXXXXXXX নম্বর পেস্ট করুন (CSV/টেক্সট)...', 'Paste lines with Business Name and 01XXXXXXXXX phone numbers...')}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-white font-mono text-[11px]"
                />
                <button
                  type="button"
                  disabled={isImportingLeads}
                  onClick={handleImportManualBdLeads}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] cursor-pointer"
                >
                  {isImportingLeads ? 'Importing...' : at('বৈধ 01... নম্বর যুক্ত করুন', 'Validate & Import BD Numbers')}
                </button>
              </div>
            )}

            {lastGroundingSources.length > 0 && (
              <div className="p-2 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
                <p className="text-[10px] font-bold text-slate-400">{at('Google যাচাইকৃত সোর্স লিংক:', 'Verified Google Grounding Sources:')}</p>
                <div className="flex flex-wrap gap-1.5">
                  {lastGroundingSources.slice(0, 5).map((src, i) => (
                    <a
                      key={i}
                      href={safeHref(src.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-sky-400 hover:underline text-[10px] max-w-[200px] truncate"
                    >
                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{src.title || src.url}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}

            <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-800 bg-slate-900/60 divide-y divide-slate-800/70">
              {bdCustomers.length === 0 && bdGoogleLeads.length === 0 ? (
                <p className="p-4 text-center text-[11px] text-slate-400">
                  {at(
                    'এখনো কোনো কাস্টমার বা Google লিড নেই। উপরে সার্চ বাটনে ক্লিক করে বাংলাদেশের পাবলিক লিড খুঁজুন অথবা নম্বর পেস্ট করুন।',
                    'No leads yet. Click Search Google above to collect real public BD business numbers or import numbers.'
                  )}
                </p>
              ) : (
                [...bdGoogleLeads, ...bdCustomers].map((contact) => {
                  const checked = selectedLeadPhones.includes(contact.waNumber);
                  return (
                    <div key={contact.id} className={`px-3 py-2 flex items-center justify-between gap-2 ${contact.optOut ? 'opacity-45' : ''}`}>
                      <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) setSelectedLeadPhones((p) => [...p, contact.waNumber]);
                            else setSelectedLeadPhones((p) => p.filter((x) => x !== contact.waNumber));
                          }}
                          className="w-3.5 h-3.5 accent-emerald-500 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-white truncate text-[11px]">
                            {contact.name}
                            <span
                              className={`ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                                contact.platformSource === 'facebook'
                                  ? 'bg-blue-500/20 text-blue-300'
                                  : contact.platformSource === 'youtube'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : contact.kind === 'google_lead'
                                  ? 'bg-sky-500/20 text-sky-300'
                                  : contact.kind === 'directory'
                                  ? 'bg-purple-500/20 text-purple-300'
                                  : 'bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              {contact.platformSource === 'facebook'
                                ? 'FB PAGE'
                                : contact.platformSource === 'youtube'
                                ? 'YOUTUBE'
                                : contact.kind === 'google_lead'
                                ? 'GOOGLE'
                                : contact.kind === 'directory'
                                ? 'DIR'
                                : 'CUSTOMER'}
                            </span>
                          </p>
                          <p className="text-[10px] font-mono text-slate-400 flex flex-wrap items-center gap-2">
                            <span className="text-emerald-400"><Phone className="w-2.5 h-2.5 inline mr-0.5" />{contact.phone}</span>
                            {contact.district && <span>· {contact.district}</span>}
                            {contact.sourceUrl && (
                              <a href={safeHref(contact.sourceUrl)} target="_blank" rel="noopener noreferrer" className="text-sky-400 hover:underline">
                                Source
                              </a>
                            )}
                          </p>
                        </div>
                      </label>
                      <div className="flex items-center gap-1 shrink-0">
                        {!contact.optOut && (
                          <a
                            href={`https://wa.me/${contact.waNumber}?text=${encodeURIComponent(
                              viralCustomMsg.trim() || `🔥 BuyOne BD সেরা অফার! অর্ডার করুন: ${window.location.origin} | আমাদের Facebook Page: ${facebookPageUrl}`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-300 font-bold text-[10px]"
                            title="Message on WhatsApp"
                          >
                            WA
                          </a>
                        )}
                        {contact.kind === 'google_lead' || contact.kind === 'directory' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleLeadOptOut(contact.id, !contact.optOut)}
                              className="px-1.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 text-[9px] font-bold cursor-pointer"
                              title="Toggle Opt-Out"
                            >
                              {contact.optOut ? 'Resume' : 'Opt-Out'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBdLead(contact.id)}
                              className="p-1 rounded bg-rose-950/60 hover:bg-rose-900 text-rose-300 cursor-pointer"
                              title="Delete Lead"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right 6: 1-Click Viral WhatsApp, Messenger & All Social Distribution */}
          <div className="lg:col-span-6 p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <p className="font-black text-emerald-300 text-xs flex items-center gap-1.5">
              <Send className="w-3.5 h-3.5" />
              <span>{at('১-ক্লিক ভাইরাল WhatsApp, Messenger ও সব সোশ্যাল শেয়ার', '1-Click Viral Share: WhatsApp Customers, BD Leads, Messenger & Social')}</span>
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">{at('পণ্য / ক্যাটালগ নির্বাচন', 'Viral Content Product')}</label>
                <select
                  value={viralShareProductId}
                  onChange={(e) => setViralShareProductId(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white font-bold text-[11px]"
                >
                  <option value="ALL_CATALOG">{at(`পুরো ক্যাটালগ (${catalogPickerProducts.length}টি পণ্য)`, `Entire Store Catalog (${catalogPickerProducts.length} Products)`)}</option>
                  {catalogPickerProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {at(p.titleBn, p.title)} — ৳{p.price}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">{at('অডিয়েন্স টার্গেট', 'Target Audience')}</label>
                <select
                  value={broadcastTargetGroup}
                  onChange={(e) => setBroadcastTargetGroup(e.target.value as any)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-emerald-300 font-bold text-[11px]"
                >
                  <option value="all">{at(`সব কাস্টমার + BD Google লিড (${bdCustomers.length + bdGoogleLeads.filter((l) => !l.optOut).length})`, `All Customers + BD Google Leads (${bdCustomers.length + bdGoogleLeads.filter((l) => !l.optOut).length})`)}</option>
                  <option value="customers">{at(`শুধু স্টোর কাস্টমার (${bdCustomers.length})`, `Store Customers Only (${bdCustomers.length})`)}</option>
                  <option value="google_leads">{at(`শুধু Google BD লিড (${bdGoogleLeads.filter((l) => !l.optOut).length})`, `Google BD Leads Only (${bdGoogleLeads.filter((l) => !l.optOut).length})`)}</option>
                  <option value="selected">{at(`সিলেক্ট করা (${selectedLeadPhones.length})`, `Checked Selection (${selectedLeadPhones.length})`)}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {at('কাস্টম ভাইরাল মেসেজ (খালি রাখলে পণ্য, Reels ও Facebook পেজ লিংক অটো বসবে)', 'Custom Viral Message (Leave blank to auto-include Offer, Reels MP4 & Facebook Page)')}
              </label>
              <textarea
                rows={3}
                value={viralCustomMsg}
                onChange={(e) => setViralCustomMsg(e.target.value)}
                placeholder={at('অটো জেনারেটেড ভাইরাল মেসেজ ব্যবহার করতে ফাঁকা রাখুন...', 'Leave empty to auto-generate rich Bengali + English COD offer with Reels & FB Page link...')}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white text-[11px]"
              />
            </div>

            <button
              type="button"
              disabled={isBroadcastingWa}
              onClick={handleBroadcastViralWhatsApp}
              className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-black flex items-center justify-center gap-2 cursor-pointer shadow-lg"
            >
              <MessageCircle className={`w-4 h-4 ${isBroadcastingWa ? 'animate-pulse' : ''}`} />
              <span>
                {isBroadcastingWa
                  ? at('WhatsApp ও সোশ্যাল মেসেজ প্রস্তুত হচ্ছে...', 'Preparing WhatsApp & Viral Broadcast...')
                  : at('কাস্টমার ও BD লিডদের ভাইরাল WhatsApp মেসেজ পাঠান', 'Broadcast Viral Offer to WhatsApp Customers & BD Leads')}
              </span>
            </button>

            {/* 1-Click Social & Messenger Viral Share Bar */}
            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
              <p className="text-[10px] font-bold text-slate-300">{at('সব সোশ্যাল ও মেসেঞ্জারে ১-ক্লিক ভাইরাল শেয়ার:', '1-Click All Social & Messenger Viral Share:')}</p>
              <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(typeof window !== 'undefined' ? window.location.origin : 'https://buyonebd.vercel.app')}&quote=${encodeURIComponent(viralCustomMsg || `🔥 BuyOne BD সেরা অফার! ৬৪ জেলায় ক্যাশ অন ডেলিভারি। Page: ${facebookPageUrl}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-sky-600/20 border border-sky-500/40 text-sky-300 hover:bg-sky-600/30 inline-flex items-center gap-1"
                >
                  <Facebook className="w-3 h-3" />
                  <span>Share Facebook</span>
                </a>
                <a
                  href={safeHref(facebookPageUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-300 hover:bg-blue-600/30 inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>FB Page (buyonebdscom)</span>
                </a>
                <a
                  href="https://m.me/buyonebdscom"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 hover:bg-indigo-600/30 inline-flex items-center gap-1"
                >
                  <MessageCircle className="w-3 h-3" />
                  <span>Messenger Blast</span>
                </a>
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(typeof window !== 'undefined' ? window.location.origin : 'https://buyonebd.vercel.app')}&text=${encodeURIComponent(viralCustomMsg || `🔥 BuyOne BD Viral Catalog Deals! ${facebookPageUrl}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-cyan-600/20 border border-cyan-500/40 text-cyan-300 hover:bg-cyan-600/30 inline-flex items-center gap-1"
                >
                  <Send className="w-3 h-3" />
                  <span>Telegram Share</span>
                </a>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyHelper(
                      'viral-share-copy',
                      waDispatchQueue?.messageText ||
                        viralCustomMsg ||
                        `🔥 BuyOne BD সেরা অফার! ৬৪ জেলায় ক্যাশ অন ডেলিভারি: ${typeof window !== 'undefined' ? window.location.origin : 'https://buyonebd.vercel.app'}\n📘 Facebook Page & Reels: ${facebookPageUrl}`,
                      'Viral Copy + Links'
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>{at('ভাইরাল ক্যাপশন কপি', 'Copy Viral Message')}</span>
                </button>
              </div>
            </div>

            {waDispatchQueue && (
              <div className="p-3 rounded-lg bg-slate-900 border border-emerald-500/35 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-emerald-300">
                    {waDispatchQueue.cloudSentCount > 0
                      ? `Cloud API Sent: ${waDispatchQueue.cloudSentCount}/${waDispatchQueue.recipientCount}`
                      : at(`১-ক্লিক WhatsApp কিউ প্রস্তুত (${waDispatchQueue.recipientCount} জন)`, `1-Click WhatsApp Queue Ready (${waDispatchQueue.recipientCount})`)}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 uppercase">{waDispatchQueue.mode}</span>
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1">
                  {waDispatchQueue.dispatchLinks.map((item, idx) => (
                    <div key={`${item.waNumber}-${idx}`} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-slate-950 text-[10px]">
                      <span className="text-slate-200 truncate">{item.name} ({item.phone})</span>
                      <a
                        href={item.waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold shrink-0"
                      >
                        {item.status === 'sent' ? 'Sent ✓' : at('WhatsApp পাঠান', 'Send WA')}
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2C. Omnichannel Auto-Reply Control Center (Messenger, WhatsApp, Instagram, TikTok, YouTube, Telegram & Web Chat) */}
      <div className="p-5 rounded-2xl bg-slate-900 border border-sky-500/40 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="font-black text-sm text-sky-300 flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-emerald-400" />
              <span>
                {at(
                  'সব সোশ্যাল মিডিয়া, Messenger ও WhatsApp অটো-মেসেজ রিপ্লাই সেন্টার',
                  'Omnichannel Auto-Reply Center (Messenger, WhatsApp, IG, TikTok, YT, Telegram & Chat)'
                )}
              </span>
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {at(
                'Messenger, WhatsApp, Instagram DM, TikTok, YouTube বা ওয়েবসাইটে যেকেউ চ্যাট/কমেন্ট করলে সাথে সাথে পণ্যের দাম, COD ও অর্ডার লিংকসহ অটো-মেসেজ রিপ্লাই যাবে।',
                'Anyone who chats or comments on Messenger, WhatsApp, Instagram DM, TikTok, YouTube, Telegram, or Web Chat receives instant catalog replies with prices, COD & product links.'
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-emerald-300">
              {at(`মোট ইনবক্স লগ: ${socialInboxMessages.length}`, `Inbox Log: ${socialInboxMessages.length}`)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-sky-300">
              <Users className="w-3.5 h-3.5 inline mr-1" />
              {at(`Messenger: ${messengerContacts.length}`, `Messenger: ${messengerContacts.length}`)}
            </span>
            <span className={`px-2.5 py-1 rounded-lg border ${messengerPageTokenConfigured ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300' : 'bg-amber-950/40 border-amber-500/40 text-amber-300'}`}>
              {messengerPageTokenConfigured ? at('Page Token সংযুক্ত', 'Page Token Active') : at('Inbox / Webhook মোড', 'Webhook Ready')}
            </span>
            <button
              type="button"
              onClick={() => {
                loadMessengerAudience();
                loadSocialInbox();
              }}
              disabled={isLoadingMessenger}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer flex items-center gap-1"
            >
              <RefreshCw className={`w-3 h-3 ${isLoadingMessenger ? 'animate-spin' : ''}`} />
              <span>{at('রিফ্রেশ', 'Refresh')}</span>
            </button>
          </div>
        </div>

        {/* Omnichannel Auto-Reply Channel Switches + Custom Greeting */}
        <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-black text-emerald-300 text-xs">
              {at('কোন কোন প্ল্যাটফর্মে অটো-রিপ্লাই চালু থাকবে (১-ক্লিকে চালু/বন্ধ):', 'Instant Auto-Reply Channels (Toggle ON/OFF):')}
            </p>
            <button
              type="button"
              onClick={() => saveSettingsChanges(at('সেভ হয়েছে!', 'Saved!'), at('অটো-রিপ্লাই সেটিংস সেভ হয়েছে।', 'Omnichannel auto-reply settings saved.'))}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer flex items-center gap-1"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{at('অটো-রিপ্লাই সেটিংস সেভ', 'Save Auto-Reply Settings')}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-[11px]">
            {[
              { key: 'autoMessengerReply' as const, label: 'FB Messenger', color: 'text-sky-300' },
              { key: 'autoWhatsAppReply' as const, label: 'WhatsApp', color: 'text-emerald-300' },
              { key: 'autoInstagramReply' as const, label: 'Instagram DM', color: 'text-pink-300' },
              { key: 'autoTikTokReply' as const, label: 'TikTok DM/Cmt', color: 'text-cyan-300' },
              { key: 'autoYouTubeReply' as const, label: 'YouTube Cmt', color: 'text-rose-300' },
              { key: 'autoTelegramReply' as const, label: 'Telegram Bot', color: 'text-sky-200' },
              { key: 'autoInquiryResponder' as const, label: 'Web Live Chat', color: 'text-amber-300' }
            ].map((ch) => {
              const suite = settings.autoMarketingSuite || ({} as any);
              const isOn = suite[ch.key] !== false;
              return (
                <label
                  key={ch.key}
                  className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-1.5 cursor-pointer font-bold ${
                    isOn ? 'bg-slate-900 border-emerald-500/40' : 'bg-slate-950 border-slate-800 opacity-60'
                  }`}
                >
                  <span className={`${ch.color} truncate`}>{ch.label}</span>
                  <input
                    type="checkbox"
                    checked={isOn}
                    onChange={(e) =>
                      updateSettings({
                        autoMarketingSuite: {
                          ...(settings.autoMarketingSuite || {
                            enabled: true,
                            autoSocialDailyPoster: true,
                            autoNewProductLaunchBlitz: true,
                            autoAbandonedCartWinback: true,
                            autoPriceDropAndRestockAlerts: true,
                            autoSeoProductEnricher: true,
                            autoWeeklyBlogPublisher: true,
                            autoReviewSocialProofPromo: true,
                            cycleIntervalHours: 6
                          }),
                          [ch.key]: e.target.checked
                        }
                      })
                    }
                    className="w-3.5 h-3.5 accent-emerald-500 shrink-0"
                  />
                </label>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-end">
            <div className="lg:col-span-5">
              <label className="block text-[10px] text-slate-400 mb-1">
                {at('কাস্টম অটো-রিপ্লাই শুভেচ্ছা মেসেজ (ঐচ্ছিক)', 'Custom Auto-Reply Opening Greeting (Optional)')}
              </label>
              <input
                type="text"
                value={settings.autoMarketingSuite?.autoReplyGreeting || ''}
                onChange={(e) =>
                  updateSettings({
                    autoMarketingSuite: {
                      ...(settings.autoMarketingSuite || {
                        enabled: true,
                        autoSocialDailyPoster: true,
                        autoNewProductLaunchBlitz: true,
                        autoAbandonedCartWinback: true,
                        autoPriceDropAndRestockAlerts: true,
                        autoSeoProductEnricher: true,
                        autoWeeklyBlogPublisher: true,
                        autoReviewSocialProofPromo: true,
                        cycleIntervalHours: 6
                      }),
                      autoReplyGreeting: e.target.value
                    }
                  })
                }
                placeholder={at('যেমন: আসসালামু আলাইকুম! BuyOne BD-তে স্বাগতম — আজকের সেরা অফার:', 'e.g. Welcome to BuyOne BD! Here are our top COD deals:')}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white text-[11px]"
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-[10px] text-slate-400 mb-1">{at('টেস্ট প্ল্যাটফর্ম', 'Test Platform')}</label>
              <select
                value={testAutoReplyPlatform}
                onChange={(e) => setTestAutoReplyPlatform(e.target.value as any)}
                className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-sky-300 font-bold text-[11px]"
              >
                <option value="messenger">FB Messenger</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="instagram">Instagram DM</option>
                <option value="tiktok">TikTok</option>
                <option value="youtube">YouTube</option>
                <option value="telegram">Telegram</option>
              </select>
            </div>
            <div className="lg:col-span-3">
              <label className="block text-[10px] text-slate-400 mb-1">{at('কাস্টমার মেসেজ টেস্ট করুন', 'Simulate Customer Message')}</label>
              <input
                type="text"
                value={testAutoReplyInput}
                onChange={(e) => setTestAutoReplyInput(e.target.value)}
                placeholder="Price koto? Cash on delivery?"
                className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white text-[11px]"
              />
            </div>
            <div className="lg:col-span-2">
              <button
                type="button"
                disabled={isTestingAutoReply}
                onClick={handleTestOmnichannelAutoReply}
                className="w-full py-2 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-black text-[11px] flex items-center justify-center gap-1 cursor-pointer"
              >
                <Send className={`w-3.5 h-3.5 ${isTestingAutoReply ? 'animate-pulse' : ''}`} />
                <span>{isTestingAutoReply ? '...' : at('টেস্ট অটো-রিপ্লাই', 'Test Auto-Reply')}</span>
              </button>
            </div>
          </div>

          {testAutoReplyResult && (
            <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/35 text-[11px] space-y-1">
              <div className="flex items-center justify-between font-bold text-emerald-300">
                <span>Live Generated Reply ({testAutoReplyPlatform.toUpperCase()}):</span>
                <button
                  type="button"
                  onClick={() => handleCopyHelper('test-ar', testAutoReplyResult, 'Auto-Reply Text')}
                  className="text-amber-300 hover:underline text-[10px] cursor-pointer"
                >
                  Copy
                </button>
              </div>
              <pre className="whitespace-pre-wrap text-[10px] text-slate-200 font-sans">{testAutoReplyResult}</pre>
            </div>
          )}
        </div>

        {/* All Platform Auto-Reply Webhook Callback URLs */}
        <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
          {[
            {
              id: 'wh-fb',
              label: 'FB Messenger & Instagram Webhook',
              val: inboxWebhooks.messengerAndIg || messengerWebhookUrl || `${typeof window !== 'undefined' ? window.location.origin : ''}/api/facebook/messenger-webhook`
            },
            {
              id: 'wh-wa',
              label: 'WhatsApp Cloud Webhook',
              val: inboxWebhooks.whatsapp || `${typeof window !== 'undefined' ? window.location.origin : ''}/api/whatsapp/webhook`
            },
            {
              id: 'wh-tg',
              label: 'Telegram Bot Webhook',
              val: inboxWebhooks.telegram || `${typeof window !== 'undefined' ? window.location.origin : ''}/api/telegram/webhook`
            },
            {
              id: 'wh-uni',
              label: 'TikTok / YouTube / Make Webhook',
              val: inboxWebhooks.universalSocial || `${typeof window !== 'undefined' ? window.location.origin : ''}/api/social/inbox-webhook`
            }
          ].map((wh) => (
            <div key={wh.id}>
              <label className="block text-[10px] text-slate-400 mb-1 truncate">{wh.label}</label>
              <div className="flex gap-1">
                <input
                  type="text"
                  readOnly
                  value={wh.val}
                  className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-emerald-300 font-mono text-[10px]"
                />
                <button
                  type="button"
                  onClick={() => handleCopyHelper(wh.id, wh.val, wh.label)}
                  className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold shrink-0 cursor-pointer"
                  title="Copy URL"
                >
                  {copiedFeedUrl === wh.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                </button>
              </div>
            </div>
          ))}
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Meta Verify Token</label>
            <input
              type="text"
              value={socialCfg.facebook.verifyToken || ''}
              onChange={(e) => updateChannelCfg('facebook', { verifyToken: e.target.value })}
              placeholder="buyonebd_messenger_verify_2026"
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-sky-300 font-mono text-[10px]"
            />
          </div>
        </div>

        {/* Unified Omnichannel Auto-Reply Log */}
        {socialInboxMessages.length > 0 && (
          <div className="p-3.5 rounded-xl bg-slate-950 border border-emerald-500/30 space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-black text-emerald-300 text-xs">
                {at('সব সোশ্যাল চ্যানেলের অটো-রিপ্লাই ইনবক্স লগ (Live)', 'Unified Omnichannel Auto-Reply Inbox Log')}
              </p>
              <span className="text-[10px] text-slate-400 font-mono">Showing latest {Math.min(16, socialInboxMessages.length)}</span>
            </div>
            <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-800 bg-slate-900/60 divide-y divide-slate-800/70">
              {socialInboxMessages
                .slice()
                .reverse()
                .slice(0, 16)
                .map((entry) => (
                  <div key={entry.id} className="px-3 py-2 text-[10px] space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`font-bold ${entry.direction === 'inbound' ? 'text-amber-300' : 'text-emerald-300'}`}>
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 uppercase mr-1.5 text-[9px]">{entry.platform}</span>
                        {entry.direction === 'inbound' ? `← ${entry.senderName}` : `→ Auto-Reply (${entry.status})`}
                      </span>
                      <span className="font-mono text-slate-500">{new Date(entry.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <p className="text-slate-300 line-clamp-2 whitespace-pre-line">{entry.text}</p>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Meta Compliance Clarity Note */}
        <div className="p-3 rounded-xl bg-slate-950 border border-amber-500/30 text-[11px] text-slate-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {at(
              'Meta নীতিমালা অনুযায়ী ব্যক্তিগত Facebook প্রোফাইল জেন্ডার অনুযায়ী স্ক্র্যাপ বা কোল্ড DM করা যায় না। এর পরিবর্তে সিস্টেমটি Google থেকে পাবলিক বাংলাদেশের মহিলা বুটিক/বিউটি/ফ্যাশন Facebook পেজ ও পাবলিক WhatsApp নম্বর সংগ্রহ করে এবং যারা আপনার buyonebdscom পেজ, WhatsApp, Instagram, TikTok বা YouTube-এ মেসেজ করে তাদের সবাইকে অটো-রিপ্লাই ও সব পণ্যের অফার পাঠায়।',
              'Per Meta Platform Policy, private personal Facebook profiles cannot be scraped by gender or cold-DMed. Instead, this hub discovers public Bangladesh women’s boutique/beauty/fashion Facebook Pages & public WhatsApp contacts via Google, and auto-replies + broadcasts all catalog products to anyone who messages you on Messenger, WhatsApp, IG, TikTok, YouTube or Telegram.'
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left 6: Public Women's Niche Facebook Page & BD Business Discovery */}
          <div className="lg:col-span-6 p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <p className="font-black text-pink-300 text-xs flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5" />
              <span>{at('পাবলিক মহিলা ফ্যাশন/বুটিক FB পেজ ও বিডি কন্টাক্ট খুঁজুন', 'Discover Public Women’s Boutique FB Pages & BD Contacts')}</span>
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={womenNicheQuery}
                onChange={(e) => setWomenNicheQuery(e.target.value)}
                placeholder="women fashion boutique Dhaka Facebook WhatsApp..."
                className="sm:col-span-2 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white text-[11px]"
              />
              <select
                value={womenNicheDistrict}
                onChange={(e) => setWomenNicheDistrict(e.target.value)}
                className="px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-pink-300 font-bold text-[11px]"
              >
                {['Dhaka', 'Chattogram', 'Sylhet', 'Rajshahi', 'Khulna', 'Gazipur', 'All Bangladesh'].map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {[
                { label: 'Women Boutique', q: 'women fashion boutique saree kurti Dhaka Bangladesh Facebook page WhatsApp' },
                { label: 'Skincare & Beauty', q: 'skincare cosmetics beauty shop Bangladesh Facebook page WhatsApp number' },
                { label: 'Jewelry & Bags', q: 'ladies bags jewelry accessories gift store Bangladesh Facebook page WhatsApp' },
                { label: 'Ladies Wholesalers', q: 'ladies dress boutique wholesale Bangladesh Facebook WhatsApp' }
              ].map((np) => (
                <button
                  key={np.label}
                  type="button"
                  onClick={() => setWomenNicheQuery(np.q)}
                  className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 font-semibold cursor-pointer"
                >
                  {np.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={isDiscoveringWomenNiche}
              onClick={handleDiscoverWomenNiche}
              className="w-full py-2 px-3 rounded-xl bg-pink-600 hover:bg-pink-500 disabled:opacity-50 text-white font-black flex items-center justify-center gap-2 cursor-pointer"
            >
              <Search className={`w-3.5 h-3.5 ${isDiscoveringWomenNiche ? 'animate-spin' : ''}`} />
              <span>
                {isDiscoveringWomenNiche
                  ? at('Google-এ পাবলিক পেজ খোঁজা হচ্ছে...', 'Searching Public Boutiques on Google...')
                  : at('Google থেকে মহিলা নিশ FB পেজ ও WhatsApp খুঁজুন', 'Discover Public Women’s Niche Pages & BD Leads')}
              </span>
            </button>

            {womenNicheSources.length > 0 && (
              <div className="p-2 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
                <p className="text-[10px] font-bold text-slate-400">{at('পাওয়া পাবলিক পেজ সোর্স:', 'Discovered Public Sources:')}</p>
                <div className="flex flex-wrap gap-1.5">
                  {womenNicheSources.slice(0, 6).map((s, idx) => (
                    <a
                      key={idx}
                      href={safeHref(s.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-pink-300 hover:underline text-[10px] max-w-[210px] truncate"
                    >
                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      <span className="truncate">{s.title || s.url}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}

            <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-800 bg-slate-900/60 divide-y divide-slate-800/70">
              {messengerContacts.length === 0 ? (
                <p className="p-3 text-center text-[11px] text-slate-400">
                  {at(
                    'এখনো কোনো Messenger কন্টাক্ট বা ডিসকভার্ড FB পেজ নেই। কেউ পেজে মেসেজ দিলে বা উপরে সার্চ করলে এখানে দেখাবে।',
                    'No Messenger subscribers or discovered public FB pages yet. Incoming Messenger chats & discovered pages appear here.'
                  )}
                </p>
              ) : (
                messengerContacts.slice(0, 20).map((mc) => (
                  <div key={mc.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate text-[11px]">
                        {mc.name}
                        <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-sky-500/20 text-sky-300">
                          {mc.segment}
                        </span>
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {mc.lastMessageText || mc.profileUrl || `PSID: ${mc.psid}`}
                      </p>
                    </div>
                    {mc.profileUrl && (
                      <a
                        href={safeHref(mc.profileUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-1 rounded bg-sky-600/25 hover:bg-sky-600/40 text-sky-300 font-bold text-[10px] shrink-0"
                      >
                        FB Page
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Right 6: All-Catalog Messenger Broadcast & Recent Auto-Replies */}
          <div className="lg:col-span-6 p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <p className="font-black text-sky-300 text-xs flex items-center gap-1.5">
              <Send className="w-3.5 h-3.5" />
              <span>{at('Messenger সাবস্ক্রাইবারদের সব পণ্যের অফার অটো-সেন্ড ও লাইভ রিপ্লাই লগ', 'Auto-Send All Products to Messenger Subscribers & Reply History')}</span>
            </p>

            <textarea
              rows={3}
              value={messengerCustomMsg}
              onChange={(e) => setMessengerCustomMsg(e.target.value)}
              placeholder={at(
                'খালি রাখলে স্টোরের সব অ্যাক্টিভ পণ্যের নাম, দাম (৳), ডিরেক্ট লিংক ও buyonebdscom পেজসহ মেসেজ অটো তৈরি হবে...',
                'Leave blank to auto-build bilingual offer listing all active catalog products, ৳ prices, direct links & buyonebdscom page...'
              )}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-800 text-white text-[11px]"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isBroadcastingMessenger}
                onClick={handleBroadcastMessenger}
                className="flex-1 py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-black flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className={`w-3.5 h-3.5 ${isBroadcastingMessenger ? 'animate-pulse' : ''}`} />
                <span>
                  {isBroadcastingMessenger
                    ? at('Messenger-এ পাঠানো হচ্ছে...', 'Sending to Messenger...')
                    : at('Messenger কন্টাক্টদের সব পণ্য অটো পাঠান', 'Auto-Send All Catalog Products via Messenger')}
                </span>
              </button>
              <a
                href="https://business.facebook.com/latest/inbox/messenger"
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 font-bold inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Business Inbox</span>
              </a>
            </div>

            {messengerBroadcastResult && (
              <div className="p-2.5 rounded-lg bg-slate-900 border border-sky-500/35 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between font-bold text-sky-300">
                  <span>
                    Subscribers: {messengerBroadcastResult.subscriberCount} · Sent: {messengerBroadcastResult.sentCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyHelper('msg-bcast', messengerBroadcastResult.messageText, 'Messenger Offer Copy')}
                    className="px-2 py-0.5 rounded bg-slate-800 text-amber-300 text-[10px] cursor-pointer"
                  >
                    Copy Text
                  </button>
                </div>
                <pre className="whitespace-pre-wrap text-[10px] text-slate-300 font-sans max-h-24 overflow-y-auto">
                  {messengerBroadcastResult.messageText}
                </pre>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-[10px] font-bold text-slate-400">
                {at('সাম্প্রতিক ইনকামিং মেসেঞ্জার ও অটো-রিপ্লাই লগ:', 'Recent Messenger Conversations & Instant Website Auto-Replies:')}
              </p>
              <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-800 bg-slate-900/60 divide-y divide-slate-800/70">
                {messengerMessages.length === 0 ? (
                  <p className="p-3 text-center text-[11px] text-slate-500">
                    {at('এখনো কোনো মেসেঞ্জার চ্যাট আসেনি।', 'No Messenger webhook interactions logged yet.')}
                  </p>
                ) : (
                  messengerMessages
                    .slice()
                    .reverse()
                    .slice(0, 12)
                    .map((mm) => (
                      <div key={mm.id} className="px-3 py-1.5 text-[10px] space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-bold ${mm.direction === 'inbound' ? 'text-amber-300' : 'text-emerald-300'}`}>
                            {mm.direction === 'inbound' ? `← ${mm.senderName || mm.psid}` : `→ Website Auto-Reply (${mm.status})`}
                          </span>
                          <span className="font-mono text-slate-500">{new Date(mm.timestamp).toLocaleTimeString()}</span>
                        </div>
                        <p className="text-slate-300 line-clamp-2 whitespace-pre-line">{mm.text}</p>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Scheduled Queue & Published History with Bulk Selection */}
      <BulkSectionShell
        indexCode="BULK // SOCIAL QUEUE"
        title={at(`শিডিউল ও অটো-পাবলিশ কিউ (${filteredPosts.length}টি)`, `Social Auto-Post Queue & History (${filteredPosts.length})`)}
        subtitle={at(
          'প্রতি ৩০ সেকেন্ডে ব্যাকগ্রাউন্ড শিডিউলার সময় অনুযায়ী পোস্ট অটো-পাবলিশ করে; চাইলে সাথে সাথে Publish Now বা এডিট/ডিলিট করুন।',
          'Background scheduler dispatches due posts automatically every 30s. Filter, edit, pause, publish immediately, or bulk delete.'
        )}
        totalCount={filteredPosts.length}
        selectedCount={selectedQueueIds.length}
        accent="cyan"
        headerActions={
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', ...PLATFORMS.map((p) => p.id)] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setPlatformFilter(f)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                  platformFilter === f ? 'bg-emerald-600 text-white' : 'bg-slate-950 border border-slate-700 text-slate-300'
                }`}
              >
                {f.toUpperCase()}
              </button>
            ))}
          </div>
        }
      >
        <BulkCommandBar
          selectedCount={selectedQueueIds.length}
          totalCount={filteredPosts.length}
          allSelected={filteredPosts.length > 0 && filteredPosts.every((p) => selectedQueueIds.includes(p.id))}
          onToggleSelectAll={() =>
            setSelectedQueueIds(
              filteredPosts.length > 0 && filteredPosts.every((p) => selectedQueueIds.includes(p.id))
                ? []
                : filteredPosts.map((p) => p.id)
            )
          }
          onClearSelection={() => setSelectedQueueIds([])}
          itemLabel="posts"
        >
          {selectedQueueIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                bulkDeleteSocialPosts(selectedQueueIds);
                setSelectedQueueIds([]);
              }}
              className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{at(`ডিলিট (${selectedQueueIds.length})`, `Delete (${selectedQueueIds.length})`)}</span>
            </button>
          )}
        </BulkCommandBar>

        <div className="divide-y divide-slate-800">
          {filteredPosts.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              {at(
                'এখনো কোনো শিডিউল পোস্ট নেই। উপরে পণ্য বাছাই করে "Auto-Generate & Schedule" চাপুন।',
                'No scheduled social posts yet. Select products above and click "Auto-Generate & Schedule".'
              )}
            </div>
          ) : (
            filteredPosts.map((post) => {
              const checked = selectedQueueIds.includes(post.id);
              return (
                <div
                  key={post.id}
                  className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs ${
                    checked ? 'bg-emerald-950/20' : 'hover:bg-slate-800/30'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) setSelectedQueueIds((prev) => [...prev, post.id]);
                        else setSelectedQueueIds((prev) => prev.filter((id) => id !== post.id));
                      }}
                      className="mt-1 w-4 h-4 accent-emerald-500 cursor-pointer shrink-0"
                    />
                    {(post.bannerUrl || post.imageUrl)?.trim() ? (
                      <img src={post.bannerUrl || post.imageUrl} alt={post.title} referrerPolicy="no-referrer" className="w-14 h-14 rounded-xl object-cover border border-slate-800 shrink-0" />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-500 shrink-0">
                        <Globe className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1 font-bold text-white uppercase">
                          {renderPlatformIcon(post.platform, 'w-3.5 h-3.5 text-emerald-400')}
                          {post.platform}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span
                          className={`font-bold uppercase ${
                            post.status === 'published'
                              ? 'text-emerald-400'
                              : post.status === 'failed'
                              ? 'text-rose-400'
                              : post.status === 'paused'
                              ? 'text-amber-300'
                              : 'text-sky-400'
                          }`}
                        >
                          {post.status}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span className="font-mono text-slate-400 tabular-nums">
                          {new Date(post.scheduledAt).toLocaleString()}
                        </span>
                        {post.bannerUrl && (
                          <a href={safeHref(post.bannerUrl)} target="_blank" rel="noopener noreferrer" className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 font-bold text-[10px]">
                            PNG BANNER
                          </a>
                        )}
                        {post.videoUrl && (
                          <a href={safeHref(post.videoUrl)} target="_blank" rel="noopener noreferrer" className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold text-[10px]">
                            MP4 REEL
                          </a>
                        )}
                        {post.n8nDispatchedAt && (
                          <span className="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-300 font-bold text-[10px]">
                            n8n PUSHED
                          </span>
                        )}
                      </div>
                      <h5 className="font-bold text-white text-sm truncate">{post.title}</h5>
                      <p className="text-slate-300 line-clamp-2 whitespace-pre-line">{post.caption}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-sky-400 font-mono">
                        <span>{(post.hashtags || []).join(' ')}</span>
                        {post.productUrl && (
                          <span className="inline-flex items-center gap-1 text-emerald-400 truncate max-w-[260px]">
                            <Link2 className="w-3 h-3 shrink-0" />
                            {post.productUrl}
                          </span>
                        )}
                      </div>
                      {(post.dispatchLog || post.externalPostId || post.errorNote) && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10px] font-mono">
                          {post.externalPostId && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                              Post ID: {post.externalPostId}
                            </span>
                          )}
                          {post.dispatchLog && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                              {post.dispatchLog}
                            </span>
                          )}
                          {post.errorNote && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
                              {post.errorNote}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={dispatchingId === post.id}
                      onClick={() => handleDispatchNow(post.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      <span>{dispatchingId === post.id ? '...' : at('এখনই পোস্ট', 'Publish Now')}</span>
                    </button>
                    {post.productUrl && (
                      <a
                        href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(post.productUrl)}&quote=${encodeURIComponent(`${post.title}\n\n${post.caption}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg bg-sky-950/70 hover:bg-sky-800 border border-sky-700 text-sky-300"
                        title="Share Direct on Facebook"
                      >
                        <Facebook className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <a
                      href="https://www.tiktok.com/creator-center/upload"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => handleCopyPost(post)}
                      className="p-1.5 rounded-lg bg-cyan-950/70 hover:bg-cyan-800 border border-cyan-700 text-cyan-300"
                      title="Copy Caption & Open TikTok Upload Studio"
                    >
                      <Video className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href="https://studio.youtube.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => handleCopyPost(post)}
                      className="p-1.5 rounded-lg bg-rose-950/70 hover:bg-rose-800 border border-rose-700 text-rose-300"
                      title="Copy Caption & Open YouTube Studio"
                    >
                      <Youtube className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(`${post.title}\n\n${post.caption}${post.productUrl ? `\n${post.productUrl}` : ''}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg bg-emerald-950/70 hover:bg-emerald-800 border border-emerald-700 text-emerald-300"
                      title="Share to WhatsApp"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={`https://www.threads.net/intent/post?text=${encodeURIComponent(`${post.title}\n\n${post.caption}${post.productUrl ? `\n${post.productUrl}` : ''}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200"
                      title="Share to Threads"
                    >
                      <AtSign className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`${post.title}\n${post.caption.slice(0, 180)}`)}&url=${encodeURIComponent(post.productUrl || 'https://buyonebd.vercel.app')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg bg-indigo-950/70 hover:bg-indigo-800 border border-indigo-700 text-indigo-300"
                      title="Share to X (Twitter)"
                    >
                      <Hash className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={`https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(`${post.title}\n\n${post.caption}${post.productUrl ? `\n${post.productUrl}` : ''}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded-lg bg-blue-950/70 hover:bg-blue-800 border border-blue-700 text-blue-300"
                      title="Share to LinkedIn"
                    >
                      <Briefcase className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        updateSocialPost(post.id, { status: post.status === 'paused' ? 'scheduled' : 'paused' })
                      }
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 cursor-pointer"
                      title={post.status === 'paused' ? 'Resume' : 'Pause'}
                    >
                      {post.status === 'paused' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyPost(post)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
                      title="Copy"
                    >
                      {copiedId === post.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditPost(post)}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                      title="Edit"
                    >
                      <Edit className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSocialPost(post.id)}
                      className="p-1.5 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-300 cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </BulkSectionShell>
    </div>
  );
};
