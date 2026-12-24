import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { StoreProvider, useStore } from './context/StoreContext';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { MobileCategoryDrawer } from './components/layout/MobileCategoryDrawer';
import { HeroBanner } from './components/home/HeroBanner';
import { ProductCard } from './components/home/ProductCard';
import { CartDrawer } from './components/cart/CartDrawer';
import { OneClickCheckoutModal } from './components/checkout/OneClickCheckoutModal';
import { AdminLoginModal } from './components/auth/AdminLoginModal';
import { CustomerLoginModal } from './components/auth/CustomerLoginModal';
import { ToastContainer } from './components/common/ToastContainer';
import { LuckySpinLeftLauncher } from './components/spin/LuckySpinLauncher';
import { WaitlistModal } from './components/common/WaitlistModal';
import { Product } from './types';
import { Flame, PackageSearch, Clock, Sparkles, X, Copy, Gift, History, Trash2, Heart, Scale, Edit3, Save } from 'lucide-react';
import { safeStorageSetItem, safeSessionSetItem, healOversizedLocalStorageOnBoot } from './utils/safeStorage';

const ProductDetailModal = React.lazy(() =>
  import('./components/home/ProductDetailModal').then((m) => ({ default: m.ProductDetailModal }))
);
const ProductCompareModal = React.lazy(() =>
  import('./components/compare/ProductCompareModal').then((m) => ({ default: m.ProductCompareModal }))
);
const OrderTrackerView = React.lazy(() =>
  import('./components/tracking/OrderTrackerView').then((m) => ({ default: m.OrderTrackerView }))
);
const PartnerPortalModal = React.lazy(() =>
  import('./components/partner/PartnerPortalModal').then((m) => ({ default: m.PartnerPortalModal }))
);
const SingleProductView = React.lazy(() =>
  import('./components/home/SingleProductView').then((m) => ({ default: m.SingleProductView }))
);
const AboutView = React.lazy(() =>
  import('./components/home/AboutView').then((m) => ({ default: m.AboutView }))
);
const BlogView = React.lazy(() =>
  import('./components/home/BlogView').then((m) => ({ default: m.BlogView }))
);
const AdminDashboard = React.lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const CustomerDashboardModal = React.lazy(() =>
  import('./components/customer/CustomerDashboardModal').then((m) => ({ default: m.CustomerDashboardModal }))
);
const WhatsAppAgentModal = React.lazy(() =>
  import('./components/whatsapp/WhatsAppAgentModal').then((m) => ({ default: m.WhatsAppAgentModal }))
);
const AIVoiceCallModal = React.lazy(() =>
  import('./components/ai/AIVoiceCallModal').then((m) => ({ default: m.AIVoiceCallModal }))
);
const LuckySpinModal = React.lazy(() =>
  import('./components/spin/LuckySpinModal').then((m) => ({ default: m.LuckySpinModal }))
);

const parseFlashDateMs = (raw?: string): number => {
  if (!raw) return NaN;
  const trimmed = String(raw).trim();
  const dmy = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2}))?$/);
  if (dmy) {
    const [, dd, mm, yyyy, hh = '23', min = '59'] = dmy;
    return new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), 59).getTime();
  }
  return new Date(trimmed).getTime();
};

const computeFlashTimeLeft = (endsAtIso?: string) => {
  const targetMs = parseFlashDateMs(endsAtIso);
  const diffMs = Number.isFinite(targetMs) ? Math.max(0, targetMs - Date.now()) : 6 * 3600 * 1000;
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  return {
    days,
    hours,
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60
  };
};

const FlashSaleCountdown = React.memo(({ endsAt }: { endsAt?: string }) => {
  const [flashTimeLeft, setFlashTimeLeft] = useState(() => computeFlashTimeLeft(endsAt));
  useEffect(() => {
    setFlashTimeLeft(computeFlashTimeLeft(endsAt));
    const timer = setInterval(() => {
      setFlashTimeLeft(computeFlashTimeLeft(endsAt));
    }, 1000);
    return () => clearInterval(timer);
  }, [endsAt]);

  return (
    <div className="flex items-center gap-1.5 text-xs font-mono font-black text-white bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-800 tabular-nums">
      <Clock className="w-3.5 h-3.5 text-rose-400 shrink-0" />
      {flashTimeLeft.days > 0 && (
        <>
          <span>{flashTimeLeft.days}d</span>
          <span className="text-rose-400">:</span>
        </>
      )}
      <span>{flashTimeLeft.hours.toString().padStart(2, '0')}h</span>
      <span className="text-rose-400">:</span>
      <span>{flashTimeLeft.minutes.toString().padStart(2, '0')}m</span>
      <span className="text-rose-400">:</span>
      <span className="text-rose-400">{flashTimeLeft.seconds.toString().padStart(2, '0')}s</span>
    </div>
  );
});

function StoreMainContent() {
  const {
    visibleStoreProducts: products,
    orders,
    categories,
    activeView,
    setActiveView,
    selectedCategory,
    selectedSubcategory,
    searchQuery,
    setSearchQuery,
    storeSubView,
    goHome,
    selectCategoryFilter,
    openProductPage,
    trackPixelEvent,
    settings,
    lang,
    t,
    setIsAdminLoginOpen,
    isAdminLoggedIn,
    selectedProductForPage,
    isSpinOpen,
    setIsSpinOpen,
    isMobileCategoryDrawerOpen,
    setIsMobileCategoryDrawerOpen,
    recentlyViewedIds,
    clearRecentlyViewed,
    activeReseller,
    activeWholesaler,
    logoutReseller,
    logoutWholesaler,
    openPartnerPortal,
    storeSortBy: sortBy,
    setStoreSortBy: setSortBy,
    getProductRealStats,
    productViews,
    wishlist,
    isWishlisted,
    compareList,
    clearCompare,
    setIsCompareModalOpen,
    openOneClickCheckout,
    updateSettings,
    saveSettingsChanges,
    addToast
  } = useStore();

  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [waitlistProduct, setWaitlistProduct] = useState<Product | null>(null);
  const [showWishlistOnly, setShowWishlistOnly] = useState(false);

  useEffect(() => {
    if (wishlist.length === 0 && showWishlistOnly) {
      setShowWishlistOnly(false);
    }
  }, [wishlist.length, showWishlistOnly]);

  const [isPromoPopupVisible, setIsPromoPopupVisible] = useState(false);
  const [isEditingPromoInline, setIsEditingPromoInline] = useState(false);
  const [isSavingPromoInline, setIsSavingPromoInline] = useState(false);
  const [referralBannerCode, setReferralBannerCode] = useState<string | null>(null);

  // Live Favicon Sync from Admin Settings
  useEffect(() => {
    const href = settings.faviconUrl?.trim();
    if (!href) return;
    let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = href;
  }, [settings.faviconUrl]);

  // Live Microsoft Clarity Connect Injection
  useEffect(() => {
    const clarity = settings.marketingSettings?.clarity;
    const projectId = clarity?.projectId?.trim();
    if (!clarity?.enabled || !projectId || typeof window === 'undefined') return;
    const scriptId = 'buyone-clarity-script';
    if (document.getElementById(scriptId)) return;
    const win = window as any;
    win.clarity =
      win.clarity ||
      function (...args: any[]) {
        (win.clarity.q = win.clarity.q || []).push(args);
      };
    const script = document.createElement('script');
    script.id = scriptId;
    script.async = true;
    script.src = `https://www.clarity.ms/tag/${encodeURIComponent(projectId)}`;
    document.head.appendChild(script);
  }, [settings.marketingSettings?.clarity?.enabled, settings.marketingSettings?.clarity?.projectId]);

  // Organic Referral URL detection (?ref=CODE) & UTM Campaign Attribution (?utm_source=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const refCode = params.get('ref');
    if (refCode && settings.organicMarketing?.referralProgram?.enabled !== false) {
      setReferralBannerCode(refCode.toUpperCase());
      safeStorageSetItem('buyone_referred_by', refCode.toUpperCase());
    }
    const utmSource = params.get('utm_source');
    const utmCampaign = params.get('utm_campaign');
    if (utmSource || utmCampaign) {
      safeSessionSetItem(
        'buyone_utm_attribution',
        JSON.stringify({ source: utmSource || '', medium: params.get('utm_medium') || '', campaign: utmCampaign || '' })
      );
      trackPixelEvent('CampaignVisit', {
        urlPath: window.location.pathname + window.location.search,
        contentName: [utmSource, utmCampaign].filter(Boolean).join(' / ')
      });
    }
  }, [settings.organicMarketing?.referralProgram?.enabled]);

  // Live Social Proof FOMO Ticker (Admin-controlled)
  const [fomoToastData, setFomoToastData] = useState<{
    buyer: string;
    city: string;
    productTitle: string;
    productId?: string;
    image: string;
    ago: string;
  } | null>(null);
  const [isFomoDismissed, setIsFomoDismissed] = useState(false);

  useEffect(() => {
    const fomoCfg = settings.organicMarketing?.socialProofFomo;
    if (!fomoCfg?.enabled || isFomoDismissed || activeView !== 'store') {
      setFomoToastData(null);
      return;
    }
    const intervalMs = Math.max(8, Number(fomoCfg.intervalSeconds) || 18) * 1000;
    const showNext = () => {
      const realPool = orders.filter((o) => o?.items?.[0] && products.some((vp) => vp.id === o.items[0].productId));
      if (realPool.length === 0) return;
      const pick = realPool[Math.floor(Math.random() * Math.min(realPool.length, 10))];
      const item = pick.items[0];
      const prod = products.find((p) => p.id === item.productId);
      setFomoToastData({
        buyer: (pick.customer?.name || 'Customer').split(' ')[0],
        city: pick.customer?.district?.split(' - ')[0] || 'Dhaka',
        productTitle: lang === 'bn' ? item.productTitleBn || item.productTitle : item.productTitle,
        productId: prod?.id,
        image: item.image || prod?.images?.[0] || '',
        ago: lang === 'bn' ? 'এইমাত্র অর্ডার করেছেন' : 'just ordered'
      });
      setTimeout(() => setFomoToastData(null), 5500);
    };
    const startTimer = setTimeout(showNext, 4500);
    const intervalId = setInterval(showNext, intervalMs);
    return () => {
      clearTimeout(startTimer);
      clearInterval(intervalId);
    };
  }, [
    settings.organicMarketing?.socialProofFomo?.enabled,
    settings.organicMarketing?.socialProofFomo?.intervalSeconds,
    settings.organicMarketing?.socialProofFomo?.showRealOrdersOnly,
    isFomoDismissed,
    activeView,
    products.length,
    orders.length,
    lang
  ]);

  // Organic Promo / Exit-Intent Discount Popup trigger
  useEffect(() => {
    const promo = settings.organicMarketing?.promoPopup;
    if (!promo?.enabled || activeView === 'admin') return;
    if (sessionStorage.getItem('buyone_promo_dismissed') === '1') return;
    const delayMs = Math.max(1, promo.delaySeconds ?? 6) * 1000;
    const id = setTimeout(() => {
      setIsPromoPopupVisible(true);
    }, delayMs);
    return () => clearTimeout(id);
  }, [settings.organicMarketing?.promoPopup?.enabled, settings.organicMarketing?.promoPopup?.delaySeconds, activeView]);

  // Detect clean "/hossain" path or typed keyword without trapping Store View transitions
  const isAdminLoggedInRef = React.useRef(isAdminLoggedIn);
  isAdminLoggedInRef.current = isAdminLoggedIn;

  useEffect(() => {
    const checkHossainRoute = () => {
      const path = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
      const hash = window.location.hash.toLowerCase();

      if (path === '/hossain' || path.startsWith('/hossain/') || hash === '#hossain') {
        if (window.location.pathname !== '/hossain' || window.location.hash) {
          window.history.replaceState({}, '', '/hossain');
        }
        if (!isAdminLoggedInRef.current) {
          setIsAdminLoginOpen(true);
        } else {
          setActiveView('admin');
        }
      }
    };

    checkHossainRoute();
    window.addEventListener('popstate', checkHossainRoute);
    window.addEventListener('hashchange', checkHossainRoute);

    let typedBuffer = '';
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;

      typedBuffer = (typedBuffer + e.key.toLowerCase()).slice(-7);
      if (typedBuffer === 'hossain') {
        if (window.location.pathname !== '/hossain' || window.location.hash) {
          window.history.pushState({}, '', '/hossain');
        }
        if (!isAdminLoggedInRef.current) {
          setIsAdminLoginOpen(true);
        } else {
          setActiveView('admin');
        }
        typedBuffer = '';
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('popstate', checkHossainRoute);
      window.removeEventListener('hashchange', checkHossainRoute);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const activeCategoryObj = categories.find((c) => c.slug === selectedCategory);
  const activeSubObj = activeCategoryObj?.subcategories?.find((s) => s.slug === selectedSubcategory);

  // Filtered & sorted products (supports Category AND Subcategory)
  const filteredProducts = useMemo(() => {
    const list = products.filter((p) => {
      const matchesSearch =
        searchQuery.trim() === '' ||
        p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.titleBn.includes(searchQuery) ||
        p.category.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.sku.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCat =
        selectedCategory === 'all'
          ? true
          : selectedCategory === 'flash-sale'
          ? p.isFlashSale
          : p.category === selectedCategory;

      const matchesSub =
        !selectedSubcategory || p.subcategory === selectedSubcategory;

      const matchesWishlist =
        !showWishlistOnly || isWishlisted(p.id);

      return matchesSearch && matchesCat && matchesSub && matchesWishlist;
    });

    if (sortBy === 'best_selling') {
      return [...list].sort((a, b) => {
        const sa = getProductRealStats(a.id);
        const sb = getProductRealStats(b.id);
        if (sb.soldCount !== sa.soldCount) return sb.soldCount - sa.soldCount;
        const va = productViews[a.id] || 0;
        const vb = productViews[b.id] || 0;
        if (vb !== va) return vb - va;
        return (sb.averageRating || b.rating || 0) - (sa.averageRating || a.rating || 0);
      });
    } else if (sortBy === 'new_in') {
      const getProdRecency = (p: Product, idx: number) => {
        const m = String(p.id || '').match(/(\d{4,})$/);
        return m ? Number(m[1]) : idx;
      };
      const idxMap = new Map(list.map((p, i) => [p.id, i]));
      return [...list].sort(
        (a, b) => getProdRecency(b, idxMap.get(b.id) || 0) - getProdRecency(a, idxMap.get(a.id) || 0)
      );
    } else if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price_desc') {
      return [...list].sort((a, b) => b.price - a.price);
    } else if (sortBy === 'rating') {
      return [...list].sort((a, b) => {
        const sa = getProductRealStats(a.id);
        const sb = getProductRealStats(b.id);
        const ra = sa.reviewsCount > 0 ? sa.averageRating : a.rating || 0;
        const rb = sb.reviewsCount > 0 ? sb.averageRating : b.rating || 0;
        if (rb !== ra) return rb - ra;
        return sb.reviewsCount - sa.reviewsCount;
      });
    } else if (sortBy === 'discount') {
      return [...list].sort(
        (a, b) => b.originalPrice - b.price - (a.originalPrice - a.price)
      );
    }
    const idxMap = new Map(list.map((p, i) => [p.id, i]));
    return [...list].sort((a, b) => {
      const aIsStarter = /^prod-00[1-8]$/.test(a.id);
      const bIsStarter = /^prod-00[1-8]$/.test(b.id);
      if (aIsStarter !== bIsStarter) return aIsStarter ? 1 : -1;
      if (!aIsStarter && !bIsStarter) {
        return (idxMap.get(b.id) || 0) - (idxMap.get(a.id) || 0);
      }
      return (idxMap.get(a.id) || 0) - (idxMap.get(b.id) || 0);
    });
  }, [products, searchQuery, selectedCategory, selectedSubcategory, showWishlistOnly, wishlist, isWishlisted, sortBy, productViews, getProductRealStats]);

  // Last 5 clicked products tracked in localStorage
  const recentlyViewedProducts = useMemo(
    () =>
      recentlyViewedIds
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p))
        .slice(0, 5),
    [recentlyViewedIds, products]
  );

  // View: Admin Dashboard (strictly guarded by isAdminLoggedIn so /hossain always shows login popup first)
  if (activeView === 'admin') {
    if (!isAdminLoggedIn) {
      return (
        <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
          <div className="text-center space-y-4">
            <h2 className="text-xl font-black text-white">{t('ম্যানেজমেন্ট প্যানেল সুরক্ষিত', 'Restricted Management Access (/hossain)')}</h2>
            <p className="text-xs text-slate-400">{t('প্রবেশ করতে অ্যাডমিন ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন।', 'Sign in with administrator credentials to continue.')}</p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setIsAdminLoginOpen(true)}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                {t('অ্যাডমিন লগইন পপআপ খুলুন', 'Open Admin Login')}
              </button>
              <button
                type="button"
                onClick={() => goHome()}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl cursor-pointer"
              >
                {t('স্টোরে ফিরুন', 'Return to Store')}
              </button>
            </div>
          </div>
          <ToastContainer />
          <AdminLoginModal onSuccessNavigate={() => setActiveView('admin')} />
        </div>
      );
    }
    return (
      <div className="min-h-screen bg-slate-950 pb-16 md:pb-0 overflow-x-clip w-full max-w-full">
        <Suspense fallback={<div className="min-h-screen bg-slate-950 flex items-center justify-center text-emerald-400 text-xs font-bold">Loading Management Console...</div>}>
          <AdminDashboard />
          <AIVoiceCallModal />
        </Suspense>
        <ToastContainer />
        <AdminLoginModal onSuccessNavigate={() => setActiveView('admin')} />
      </div>
    );
  }

  // View: Order Tracking
  if (activeView === 'tracking') {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 pb-16 md:pb-0 overflow-x-clip w-full max-w-full">
        <Navbar
          onOpenMobileCategories={() => setIsMobileCategoryDrawerOpen(true)}
          onSelectCategory={(cat, sub) => selectCategoryFilter(cat, sub || null)}
        />
        <main className="flex-1 w-full max-w-full overflow-x-clip">
          <Suspense fallback={<div className="p-8 text-center text-xs text-slate-500">Loading...</div>}>
            <OrderTrackerView />
          </Suspense>
        </main>
        <Footer />
        <OneClickCheckoutModal />
        <CartDrawer />
        <Suspense fallback={null}>
          <AIVoiceCallModal />
          <WhatsAppAgentModal />
          <LuckySpinModal isOpen={isSpinOpen} onClose={() => setIsSpinOpen(false)} />
          <CustomerDashboardModal />
          <PartnerPortalModal />
        </Suspense>
        <LuckySpinLeftLauncher onOpen={() => setIsSpinOpen(true)} />
        <AdminLoginModal onSuccessNavigate={() => setActiveView('admin')} />
        <CustomerLoginModal />
        <MobileCategoryDrawer
          isOpen={isMobileCategoryDrawerOpen}
          onClose={() => setIsMobileCategoryDrawerOpen(false)}
          selectedCategory={selectedCategory}
          onSelectCategory={(cat, sub) => selectCategoryFilter(cat, sub || null)}
        />
        <ToastContainer />
        <MobileBottomNav onOpenCategories={() => setIsMobileCategoryDrawerOpen(true)} />
      </div>
    );
  }

  // View: Single Product Page View
  if (selectedProductForPage) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 pb-16 md:pb-0 overflow-x-clip w-full max-w-full">
        <Navbar
          onOpenMobileCategories={() => setIsMobileCategoryDrawerOpen(true)}
          onSelectCategory={(cat, sub) => selectCategoryFilter(cat, sub || null)}
        />
        <main className="flex-1 w-full max-w-full overflow-x-clip">
          <Suspense fallback={<div className="p-8 text-center text-xs text-slate-500">Loading product...</div>}>
            <SingleProductView
              product={selectedProductForPage}
              onBack={goHome}
            />
          </Suspense>
        </main>
        <Footer />
        <OneClickCheckoutModal />
        <CartDrawer />
        <Suspense fallback={null}>
          <ProductCompareModal
            onSelectProduct={(p) => openProductPage(p)}
            onInstantBuy={(p) => openOneClickCheckout(p)}
          />
          <AIVoiceCallModal />
          <WhatsAppAgentModal />
          <LuckySpinModal isOpen={isSpinOpen} onClose={() => setIsSpinOpen(false)} />
          <CustomerDashboardModal />
          <PartnerPortalModal />
        </Suspense>
        <LuckySpinLeftLauncher onOpen={() => setIsSpinOpen(true)} />
        {compareList.length > 0 && (
          <div className="fixed bottom-20 sm:bottom-5 left-1/2 -translate-x-1/2 z-40 max-w-md w-[calc(100%-1.5rem)] bg-slate-900/95 backdrop-blur-md text-white border border-emerald-500/40 shadow-2xl rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Scale className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-xs font-bold truncate tabular-nums">
                {t(`তুলনা তালিকা (${compareList.length}/৩)`, `Compare Queue (${compareList.length}/3)`)}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsCompareModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer transition-colors"
              >
                {t('তুলনা দেখুন', 'Compare Now')}
              </button>
              <button
                type="button"
                onClick={clearCompare}
                aria-label={t('মুছুন', 'Clear Compare')}
                className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
        <CustomerLoginModal />
        <MobileCategoryDrawer
          isOpen={isMobileCategoryDrawerOpen}
          onClose={() => setIsMobileCategoryDrawerOpen(false)}
          selectedCategory={selectedCategory}
          onSelectCategory={(cat, sub) => selectCategoryFilter(cat, sub || null)}
        />
        <AdminLoginModal onSuccessNavigate={() => setActiveView('admin')} />
        <ToastContainer />
        <MobileBottomNav onOpenCategories={() => setIsMobileCategoryDrawerOpen(true)} />
      </div>
    );
  }

  // View: About & Guarantees Page
  if (storeSubView === 'about') {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 pb-16 md:pb-0 overflow-x-clip w-full max-w-full">
        <Navbar
          onOpenMobileCategories={() => setIsMobileCategoryDrawerOpen(true)}
          onSelectCategory={(cat, sub) => selectCategoryFilter(cat, sub || null)}
        />
        <main className="flex-1 w-full max-w-full overflow-x-clip">
          <Suspense fallback={<div className="p-8 text-center text-xs text-slate-500">Loading...</div>}>
            <AboutView />
          </Suspense>
        </main>
        <Footer />
        <OneClickCheckoutModal />
        <CartDrawer />
        <Suspense fallback={null}>
          <AIVoiceCallModal />
          <WhatsAppAgentModal />
          <LuckySpinModal isOpen={isSpinOpen} onClose={() => setIsSpinOpen(false)} />
          <CustomerDashboardModal />
          <PartnerPortalModal />
        </Suspense>
        <LuckySpinLeftLauncher onOpen={() => setIsSpinOpen(true)} />
        <CustomerLoginModal />
        <MobileCategoryDrawer
          isOpen={isMobileCategoryDrawerOpen}
          onClose={() => setIsMobileCategoryDrawerOpen(false)}
          selectedCategory={selectedCategory}
          onSelectCategory={(cat, sub) => selectCategoryFilter(cat, sub || null)}
        />
        <AdminLoginModal onSuccessNavigate={() => setActiveView('admin')} />
        <ToastContainer />
        <MobileBottomNav onOpenCategories={() => setIsMobileCategoryDrawerOpen(true)} />
      </div>
    );
  }

  // View: Blogs & Editorial Post Page
  if (storeSubView === 'blogs' || storeSubView === 'blog_post') {
    return (
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 pb-16 md:pb-0 overflow-x-clip w-full max-w-full">
        <Navbar
          onOpenMobileCategories={() => setIsMobileCategoryDrawerOpen(true)}
          onSelectCategory={(cat, sub) => selectCategoryFilter(cat, sub || null)}
        />
        <main className="flex-1 w-full max-w-full overflow-x-clip">
          <Suspense fallback={<div className="p-8 text-center text-xs text-slate-500">Loading...</div>}>
            <BlogView />
          </Suspense>
        </main>
        <Footer />
        <OneClickCheckoutModal />
        <CartDrawer />
        <Suspense fallback={null}>
          <AIVoiceCallModal />
          <WhatsAppAgentModal />
          <LuckySpinModal isOpen={isSpinOpen} onClose={() => setIsSpinOpen(false)} />
          <CustomerDashboardModal />
          <PartnerPortalModal />
        </Suspense>
        <LuckySpinLeftLauncher onOpen={() => setIsSpinOpen(true)} />
        <CustomerLoginModal />
        <MobileCategoryDrawer
          isOpen={isMobileCategoryDrawerOpen}
          onClose={() => setIsMobileCategoryDrawerOpen(false)}
          selectedCategory={selectedCategory}
          onSelectCategory={(cat, sub) => selectCategoryFilter(cat, sub || null)}
        />
        <AdminLoginModal onSuccessNavigate={() => setActiveView('admin')} />
        <ToastContainer />
        <MobileBottomNav onOpenCategories={() => setIsMobileCategoryDrawerOpen(true)} />
      </div>
    );
  }

  // View: Main Storefront
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 pb-16 md:pb-0 overflow-x-clip w-full max-w-full">
      <Navbar
        onOpenMobileCategories={() => setIsMobileCategoryDrawerOpen(true)}
        onSelectCategory={(cat, sub) => selectCategoryFilter(cat, sub || null)}
      />

      <main className="flex-1 max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-8 space-y-6 sm:space-y-8 w-full overflow-x-clip">
        {/* Reseller & Wholesale Partner Dashboard Bar (Visible both Pending & Approved) */}
        {(activeReseller || activeWholesaler) && (
          <div className="px-4 py-2.5 rounded-2xl bg-slate-900 text-white border border-emerald-500/40 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span className="font-bold text-emerald-400">
                {activeReseller
                  ? activeReseller.status === 'approved'
                    ? t(`রিসেলার মোড সক্রিয়: ${activeReseller.name} (${activeReseller.resellerCode})`, `Reseller Pricing Unlocked: ${activeReseller.name} · ${activeReseller.resellerCode}`)
                    : t(`রিসেলার অ্যাকাউন্ট (${activeReseller.resellerCode}) — অনুমোদনের অপেক্ষায়`, `Reseller Account (${activeReseller.resellerCode}) — Pending Approval`)
                  : activeWholesaler?.status === 'approved'
                  ? t(`হোলসেল B2B সক্রিয়: ${activeWholesaler?.companyName}`, `Wholesale B2B Active: ${activeWholesaler?.companyName} (${activeWholesaler?.tier?.toUpperCase()})`)
                  : t(`হোলসেল অ্যাকাউন্ট: ${activeWholesaler?.companyName} — অনুমোদনের অপেক্ষায়`, `Wholesale Account: ${activeWholesaler?.companyName} — Pending Approval`)}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openPartnerPortal(activeReseller ? 'reseller' : 'wholesale')}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] cursor-pointer"
              >
                {activeReseller ? t('রিসেলার ড্যাশবোর্ড খুলুন', 'Reseller Dashboard') : t('হোলসেল ড্যাশবোর্ড খুলুন', 'Wholesale Dashboard')}
              </button>
              <button
                type="button"
                onClick={() => (activeReseller ? logoutReseller() : logoutWholesaler())}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[11px] cursor-pointer"
              >
                {t('সাইন আউট', 'Sign Out')}
              </button>
            </div>
          </div>
        )}
        {/* Organic Referral Visitor Welcome Strip */}
        {referralBannerCode && (
          <div className="p-3 sm:p-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white flex flex-wrap items-center justify-between gap-2 shadow-md">
            <div className="flex items-center gap-2.5 text-xs">
              <Gift className="w-4 h-4 shrink-0 text-amber-300" />
              <span>
                {t(
                  `রেফারেল ইনভাইটেশন অ্যাক্টিভ! প্রথম অর্ডারে ৳${settings.organicMarketing?.referralProgram?.refereeDiscountBdt || 100} ছাড় পেতে কুপন ব্যবহার করুন:`,
                  `Referral Active! Enjoy ৳${settings.organicMarketing?.referralProgram?.refereeDiscountBdt || 100} OFF with code:`
                )}{' '}
                <strong className="font-mono bg-white/20 px-2 py-0.5 rounded">{referralBannerCode}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setReferralBannerCode(null)}
              aria-label="Dismiss referral banner"
              className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Show Hero Carousel only on Home root with no active filter */}
        {storeSubView === 'home' && searchQuery.trim() === '' && selectedCategory === 'all' && (
          <HeroBanner onCategoryFilter={(cat) => selectCategoryFilter(cat, null)} />
        )}

        {/* Active Department Breadcrumb & Subcategory Segmented Switcher */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <button
              type="button"
              onClick={() => selectCategoryFilter('all', null)}
              style={selectedCategory === 'all' ? { backgroundColor: settings.themeColors?.primary || '#059669' } : undefined}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
                selectedCategory === 'all'
                  ? 'text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
              }`}
            >
              {t(
                settings.cmsTexts?.allCategoriesLabelBn || 'সকল পণ্য',
                settings.cmsTexts?.allCategoriesLabelEn || 'All Products'
              )}
            </button>

            {settings?.flashSale?.enabled !== false && (
              <button
                type="button"
                onClick={() => selectCategoryFilter('flash-sale', null)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  selectedCategory === 'flash-sale'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                }`}
              >
                <Flame className="w-3.5 h-3.5 shrink-0" />
                <span>{t('ফ্ল্যাশ সেল', 'Flash Sale')}</span>
              </button>
            )}

            {categories.filter((c) => c.isActive).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => selectCategoryFilter(cat.slug, null)}
                style={selectedCategory === cat.slug ? { backgroundColor: settings.themeColors?.primary || '#059669' } : undefined}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
                  selectedCategory === cat.slug
                    ? 'text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                }`}
              >
                {lang === 'bn' ? cat.nameBn : cat.nameEn}
              </button>
            ))}
          </div>

          {/* Subcategory filter bar shown cleanly ONLY when a parent category is active */}
          {activeCategoryObj && activeCategoryObj.subcategories && activeCategoryObj.subcategories.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none pl-1">
              <button
                type="button"
                onClick={() => selectCategoryFilter(activeCategoryObj.slug, null)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 cursor-pointer transition-colors whitespace-nowrap ${
                  !selectedSubcategory
                    ? 'bg-slate-900 text-white dark:bg-emerald-600'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                {t('সবগুলো', 'All in ' + activeCategoryObj.nameEn)}
              </button>
              {activeCategoryObj.subcategories.map((sub) => (
                <button
                  key={sub.slug}
                  type="button"
                  onClick={() => selectCategoryFilter(activeCategoryObj.slug, sub.slug)}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 cursor-pointer transition-colors whitespace-nowrap ${
                    selectedSubcategory === sub.slug
                      ? 'bg-slate-900 text-white dark:bg-emerald-600'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                  }`}
                >
                  {lang === 'bn' ? sub.nameBn : sub.nameEn}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Curated Flash Sale Section on Home */}
        {storeSubView === 'home' && searchQuery.trim() === '' && selectedCategory === 'all' && settings?.flashSale?.enabled !== false && products.some((p) => p.isFlashSale) && (
          <section className="p-4 sm:p-6 rounded-3xl bg-slate-900 border border-slate-800 shadow-lg space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-400 border border-rose-500/30 flex items-center justify-center shrink-0">
                  <Flame className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-xl font-bold text-white flex flex-wrap items-center gap-2">
                    <span>{lang === 'bn' ? settings.flashSale?.headlineBn : settings.flashSale?.headlineEn}</span>
                    <span className="text-xs font-bold text-rose-400 tabular-nums">
                      · {settings.flashSale?.discountPercentage || 40}% OFF
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    {t('সীমিত সময়ের জন্য বিশেষ ছাড়যুক্ত পণ্যসমূহ', 'Limited time special discounts with cash on delivery')}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <FlashSaleCountdown endsAt={settings.flashSale?.endsAt} />

                <button
                  type="button"
                  onClick={() => selectCategoryFilter('flash-sale', null)}
                  style={{ color: 'var(--brand-primary, #34d399)' }}
                  className="text-xs font-bold hover:opacity-80 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>{t('সব ফ্ল্যাশ ডিল দেখুন', 'View All Flash Deals')}</span>
                  <span>→</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
              {products
                .filter((p) => p.isFlashSale)
                .sort((a, b) => {
                  const aIsStarter = /^prod-00[1-8]$/.test(a.id);
                  const bIsStarter = /^prod-00[1-8]$/.test(b.id);
                  if (aIsStarter !== bIsStarter) return aIsStarter ? 1 : -1;
                  return 0;
                })
                .map((prod, idx) => (
                  <ProductCard
                    key={`flash-${prod.id}`}
                    product={prod}
                    priority={idx < 4}
                    onViewDetails={(p) => openProductPage(p)}
                    onQuickView={(p) => setDetailProduct(p)}
                    onNotifyWaitlist={(p) => setWaitlistProduct(p)}
                  />
                ))}
            </div>
          </section>
        )}

        {/* Recently Viewed Section (Last 5 clicked products from localStorage) */}
        {storeSubView === 'home' &&
          searchQuery.trim() === '' &&
          selectedCategory === 'all' &&
          recentlyViewedProducts.length > 0 && (
            <section
              aria-labelledby="recently-viewed-heading"
              className="p-4 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800/50 flex items-center justify-center shrink-0">
                    <History className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="recently-viewed-heading"
                      className="font-display text-base sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight truncate"
                    >
                      {t(
                        settings.cmsTexts?.recentlyViewedTitleBn || 'সম্প্রতি দেখা পণ্য',
                        settings.cmsTexts?.recentlyViewedTitleEn || 'Recently Viewed'
                      )}
                    </h2>
                    <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {t(
                        `আপনার সর্বশেষ দেখা ${recentlyViewedProducts.length}টি পণ্য (সর্বোচ্চ ৫টি সংরক্ষিত)`,
                        `Last ${recentlyViewedProducts.length} of 5 products you clicked`
                      )}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    clearRecentlyViewed();
                    addToast(
                      'info',
                      t('ইতিহাস মুছে ফেলা হয়েছে', 'History Cleared'),
                      t('সম্প্রতি দেখা পণ্যের তালিকা পরিষ্কার করা হয়েছে।', 'Your recently viewed list has been cleared.')
                    );
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{t('তালিকা মুছুন', 'Clear History')}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
                {recentlyViewedProducts.map((prod) => (
                  <ProductCard
                    key={`recent-${prod.id}`}
                    product={prod}
                    onViewDetails={(p) => openProductPage(p)}
                    onQuickView={(p) => setDetailProduct(p)}
                    onNotifyWaitlist={(p) => setWaitlistProduct(p)}
                  />
                ))}
              </div>
            </section>
          )}

        {/* Section Title & Filter Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div>
            <h2 className="font-display text-lg sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {selectedCategory === 'all'
                ? sortBy === 'best_selling'
                  ? t('সর্বোচ্চ বিক্রিত পণ্যসমূহ', 'Best-Selling Items')
                  : sortBy === 'rating'
                  ? t('৫-স্টার রেটেড ও রিভিউড পণ্য', '5-Star Rated Products')
                  : sortBy === 'new_in'
                  ? t('নতুন কালেকশন', 'New In Arrivals')
                  : storeSubView === 'products'
                  ? t('সকল পণ্য ক্যাটালগ', 'Complete Product Catalog')
                  : t(
                      settings.cmsTexts?.trendingTitleBn || 'হট ও ট্রেন্ডিং কালেকশন',
                      settings.cmsTexts?.trendingTitleEn || 'Hot & Trending Collection'
                    )
                : selectedCategory === 'flash-sale'
                ? t('ধামাকা ফ্ল্যাশ সেল অফার', 'Mega Flash Sale Offers')
                : activeSubObj
                ? `${lang === 'bn' ? activeCategoryObj?.nameBn : activeCategoryObj?.nameEn} · ${lang === 'bn' ? activeSubObj.nameBn : activeSubObj.nameEn}`
                : t(
                    `${activeCategoryObj?.nameBn || selectedCategory} পণ্যসমূহ`,
                    `${activeCategoryObj?.nameEn || selectedCategory} Products`
                  )}
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 tabular-nums">
              {t(
                `মোট ${filteredProducts.length} টি পণ্য · ক্যাশ অন ডেলিভারি ও দ্রুত কুরিয়ার সুবিধা`,
                `${filteredProducts.length} items · Cash on delivery & nationwide courier`
              )}
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {wishlist.length > 0 && (
              <button
                type="button"
                onClick={() => setShowWishlistOnly((prev) => !prev)}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors cursor-pointer whitespace-nowrap ${
                  showWishlistOnly
                    ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-rose-400'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${showWishlistOnly ? 'fill-white text-white' : 'text-rose-500 fill-rose-500'}`} />
                <span>{t('পছন্দের তালিকা', 'Saved')}</span>
                <span className="font-mono text-[11px] tabular-nums">({wishlist.length})</span>
              </button>
            )}

            {searchQuery && (
              <div className="bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 w-fit">
                <span>
                  {t('অনুসন্ধান:', 'Search:')} "{searchQuery}"
                </span>
                <button
                  onClick={() => setSearchQuery('')}
                  className="w-5 h-5 inline-flex items-center justify-center rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold px-3 py-2 rounded-xl shadow-xs cursor-pointer hover:border-slate-300 focus:outline-none"
            >
              <option value="default">{t('সাজান: ডিফল্ট', 'Sort: Default')}</option>
              <option value="best_selling">{t('সর্বোচ্চ বিক্রিত', 'Best-Selling Items')}</option>
              <option value="rating">{t('৫-স্টার রেটিং ও রিভিউ', '5-Star Rated & Reviews')}</option>
              <option value="new_in">{t('নতুন কালেকশন', 'New In Arrivals')}</option>
              <option value="price_asc">{t('দাম: কম থেকে বেশি', 'Price: Low to High')}</option>
              <option value="price_desc">{t('দাম: বেশি থেকে কম', 'Price: High to Low')}</option>
              <option value="discount">{t('সর্বোচ্চ ডিসকাউন্ট %', 'Biggest Discount')}</option>
            </select>
          </div>
        </div>

        {/* Products Grid */}
        {filteredProducts.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
            {filteredProducts.map((prod, idx) => (
              <ProductCard
                key={prod.id}
                product={prod}
                priority={idx < 4}
                onViewDetails={(p) => openProductPage(p)}
                onQuickView={(p) => setDetailProduct(p)}
                onNotifyWaitlist={(p) => setWaitlistProduct(p)}
              />
            ))}
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-8 sm:p-12 text-center border border-slate-200 dark:border-slate-800">
            <PackageSearch className="w-12 h-12 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
              {t('কোনো পণ্য খুঁজে পাওয়া যায়নি', 'No Products Found')}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {t(
                'অন্য কোনো নাম দিয়ে সার্চ করুন অথবা ক্যাটাগরি ফিল্টার পরিবর্তন করুন।',
                'Try searching with a different keyword or reset filters.'
              )}
            </p>
            <button
              onClick={goHome}
              className="mt-4 px-4 py-2 bg-emerald-600 text-white font-bold text-xs rounded-xl shadow cursor-pointer hover:bg-emerald-700"
            >
              {t('সকল পণ্য দেখুন', 'View All Products')}
            </button>
          </div>
        )}
      </main>

      <Footer />

      <LuckySpinLeftLauncher onOpen={() => setIsSpinOpen(true)} />

      {/* Global Modals & Drawers */}
      <CustomerLoginModal />
      <OneClickCheckoutModal />
      <CartDrawer />
      {waitlistProduct && (
        <WaitlistModal product={waitlistProduct} onClose={() => setWaitlistProduct(null)} />
      )}
      <Suspense fallback={null}>
        {detailProduct && (
          <ProductDetailModal
            product={detailProduct}
            onClose={() => setDetailProduct(null)}
            onSelectProduct={(nextProd) => setDetailProduct(nextProd)}
          />
        )}
        <ProductCompareModal
          onSelectProduct={(p) => openProductPage(p)}
          onInstantBuy={(p) => openOneClickCheckout(p)}
        />
        <PartnerPortalModal />
        <CustomerDashboardModal />
        <AIVoiceCallModal />
        <WhatsAppAgentModal />
        <LuckySpinModal
          isOpen={isSpinOpen}
          onClose={() => setIsSpinOpen(false)}
        />
      </Suspense>

      {/* Sticky Compare Bar when 1+ products queued for comparison */}
      {compareList.length > 0 && (
        <div className="fixed bottom-20 sm:bottom-5 left-1/2 -translate-x-1/2 z-40 max-w-md w-[calc(100%-1.5rem)] bg-slate-900/95 backdrop-blur-md text-white border border-emerald-500/40 shadow-2xl rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Scale className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-xs font-bold truncate tabular-nums">
              {t(`তুলনা তালিকা (${compareList.length}/৩)`, `Compare Queue (${compareList.length}/3)`)}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsCompareModalOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs cursor-pointer transition-colors"
            >
              {t('তুলনা দেখুন', 'Compare Now')}
            </button>
            <button
              type="button"
              onClick={clearCompare}
              aria-label={t('মুছুন', 'Clear Compare')}
              className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
      <MobileCategoryDrawer
        isOpen={isMobileCategoryDrawerOpen}
        onClose={() => setIsMobileCategoryDrawerOpen(false)}
        selectedCategory={selectedCategory}
        onSelectCategory={(cat, sub) => selectCategoryFilter(cat, sub || null)}
      />
      <AdminLoginModal onSuccessNavigate={() => setActiveView('admin')} />
      <ToastContainer />

      {/* Organic Discount Promo Popup (100% Admin Editable) */}
      {isPromoPopupVisible && settings.organicMarketing?.promoPopup?.enabled && (
        <div className="fixed inset-0 z-[9990] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="h-2 bg-gradient-to-r from-emerald-500 via-teal-500 to-amber-500" />
            {isAdminLoggedIn && (
              <button
                type="button"
                onClick={() => setIsEditingPromoInline((v) => !v)}
                className="absolute top-3.5 left-3.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                title={t('অফার এডিট করুন', 'Edit Welcome Offer')}
              >
                <Edit3 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span>{isEditingPromoInline ? t('প্রিভিউ', 'Preview') : t('এডিট', 'Edit')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsEditingPromoInline(false);
                setIsPromoPopupVisible(false);
                safeSessionSetItem('buyone_promo_dismissed', '1');
              }}
              aria-label="Close Offer Popup"
              className="absolute top-3.5 right-3.5 p-2 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow-sm cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            {isAdminLoggedIn && isEditingPromoInline ? (
              <div className="p-5 pt-12 space-y-2.5 text-xs text-left max-h-[80dvh] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                  <span className="font-bold text-slate-900 dark:text-white text-sm">
                    {t('ওয়েলকাম ডিসকাউন্ট এডিট করুন', 'Edit Welcome Discount Offer')}
                  </span>
                  <label className="flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.organicMarketing?.promoPopup?.enabled ?? false}
                      onChange={(e) =>
                        updateSettings({
                          organicMarketing: {
                            ...settings.organicMarketing!,
                            promoPopup: { ...settings.organicMarketing!.promoPopup, enabled: e.target.checked }
                          }
                        })
                      }
                      className="w-4 h-4 accent-emerald-600 rounded"
                    />
                    <span>{t('চালু', 'Enabled')}</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Headline (EN)</label>
                    <input
                      type="text"
                      value={settings.organicMarketing?.promoPopup?.headlineEn || ''}
                      onChange={(e) =>
                        updateSettings({
                          organicMarketing: {
                            ...settings.organicMarketing!,
                            promoPopup: { ...settings.organicMarketing!.promoPopup, headlineEn: e.target.value }
                          }
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">শিরোনাম (BN)</label>
                    <input
                      type="text"
                      value={settings.organicMarketing?.promoPopup?.headlineBn || ''}
                      onChange={(e) =>
                        updateSettings({
                          organicMarketing: {
                            ...settings.organicMarketing!,
                            promoPopup: { ...settings.organicMarketing!.promoPopup, headlineBn: e.target.value }
                          }
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Subtext (EN)</label>
                    <textarea
                      rows={2}
                      value={settings.organicMarketing?.promoPopup?.subtextEn || ''}
                      onChange={(e) =>
                        updateSettings({
                          organicMarketing: {
                            ...settings.organicMarketing!,
                            promoPopup: { ...settings.organicMarketing!.promoPopup, subtextEn: e.target.value }
                          }
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white resize-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">বিস্তারিত (BN)</label>
                    <textarea
                      rows={2}
                      value={settings.organicMarketing?.promoPopup?.subtextBn || ''}
                      onChange={(e) =>
                        updateSettings({
                          organicMarketing: {
                            ...settings.organicMarketing!,
                            promoPopup: { ...settings.organicMarketing!.promoPopup, subtextBn: e.target.value }
                          }
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white resize-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Coupon Code</label>
                    <input
                      type="text"
                      value={settings.organicMarketing?.promoPopup?.couponCode || ''}
                      onChange={(e) =>
                        updateSettings({
                          organicMarketing: {
                            ...settings.organicMarketing!,
                            promoPopup: { ...settings.organicMarketing!.promoPopup, couponCode: e.target.value.toUpperCase() }
                          }
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-emerald-600 dark:text-emerald-400 font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Discount (৳)</label>
                    <input
                      type="number"
                      min={1}
                      value={settings.organicMarketing?.promoPopup?.discountAmount ?? 100}
                      onChange={(e) =>
                        updateSettings({
                          organicMarketing: {
                            ...settings.organicMarketing!,
                            promoPopup: { ...settings.organicMarketing!.promoPopup, discountAmount: Math.max(1, Number(e.target.value) || 0) }
                          }
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Min Order (৳)</label>
                    <input
                      type="number"
                      min={0}
                      value={settings.organicMarketing?.promoPopup?.minOrder ?? 0}
                      onChange={(e) =>
                        updateSettings({
                          organicMarketing: {
                            ...settings.organicMarketing!,
                            promoPopup: { ...settings.organicMarketing!.promoPopup, minOrder: Math.max(0, Number(e.target.value) || 0) }
                          }
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Badge Label (EN)</label>
                    <input
                      type="text"
                      value={settings.organicMarketing?.promoPopup?.discountLabelEn || ''}
                      onChange={(e) =>
                        updateSettings({
                          organicMarketing: {
                            ...settings.organicMarketing!,
                            promoPopup: { ...settings.organicMarketing!.promoPopup, discountLabelEn: e.target.value }
                          }
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">ব্যাজ (BN)</label>
                    <input
                      type="text"
                      value={settings.organicMarketing?.promoPopup?.discountLabelBn || ''}
                      onChange={(e) =>
                        updateSettings({
                          organicMarketing: {
                            ...settings.organicMarketing!,
                            promoPopup: { ...settings.organicMarketing!.promoPopup, discountLabelBn: e.target.value }
                          }
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Button Label (EN)</label>
                    <input
                      type="text"
                      value={settings.organicMarketing?.promoPopup?.ctaLabelEn || ''}
                      onChange={(e) =>
                        updateSettings({
                          organicMarketing: {
                            ...settings.organicMarketing!,
                            promoPopup: { ...settings.organicMarketing!.promoPopup, ctaLabelEn: e.target.value }
                          }
                        })
                      }
                      placeholder="Copy Code"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">বাটন টেক্সট (BN)</label>
                    <input
                      type="text"
                      value={settings.organicMarketing?.promoPopup?.ctaLabelBn || ''}
                      onChange={(e) =>
                        updateSettings({
                          organicMarketing: {
                            ...settings.organicMarketing!,
                            promoPopup: { ...settings.organicMarketing!.promoPopup, ctaLabelBn: e.target.value }
                          }
                        })
                      }
                      placeholder="কোড কপি করুন"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isSavingPromoInline}
                    onClick={async () => {
                      setIsSavingPromoInline(true);
                      try {
                        await saveSettingsChanges(
                          t('ওয়েলকাম অফার আপডেট হয়েছে!', 'Welcome Offer Saved!'),
                          t('নতুন ডিসকাউন্ট ও টেক্সট লাইভ হয়েছে।', 'Changes synced to Storefront and Database.')
                        );
                        setIsEditingPromoInline(false);
                      } finally {
                        setIsSavingPromoInline(false);
                      }
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{isSavingPromoInline ? t('সেভ হচ্ছে...', 'Saving...') : t('সেভ ও পাবলিশ করুন', 'Save & Publish')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditingPromoInline(false)}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
                  >
                    {t('প্রিভিউ', 'Done')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-6 text-center space-y-4">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-black">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'bn'
                      ? settings.organicMarketing.promoPopup.discountLabelBn
                      : settings.organicMarketing.promoPopup.discountLabelEn}
                  </span>
                </div>
                <h3 className="text-xl font-black text-slate-900 dark:text-white">
                  {lang === 'bn'
                    ? settings.organicMarketing.promoPopup.headlineBn
                    : settings.organicMarketing.promoPopup.headlineEn}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {lang === 'bn'
                    ? settings.organicMarketing.promoPopup.subtextBn
                    : settings.organicMarketing.promoPopup.subtextEn}
                </p>
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-dashed border-emerald-500/60 flex items-center justify-between gap-2">
                  <span className="font-mono font-black text-base text-emerald-600 dark:text-emerald-400 tracking-wider">
                    {settings.organicMarketing.promoPopup.couponCode}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const code = settings.organicMarketing?.promoPopup?.couponCode || 'WELCOME100';
                      try {
                        await navigator.clipboard.writeText(code);
                      } catch {
                        // ignore clipboard error
                      }
                      addToast('success', t('কুপন কোড কপি হয়েছে!', 'Coupon Copied!'), code);
                      setIsPromoPopupVisible(false);
                      safeSessionSetItem('buyone_promo_dismissed', '1');
                    }}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'bn'
                        ? settings.organicMarketing.promoPopup.ctaLabelBn || 'কোড কপি করুন'
                        : settings.organicMarketing.promoPopup.ctaLabelEn || 'Copy Code'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Live Social Proof FOMO Notification Ticker */}
      {fomoToastData && !isFomoDismissed && (
        <div className="fixed bottom-20 sm:bottom-5 left-3 sm:left-5 z-40 max-w-xs bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-emerald-500/40 shadow-xl rounded-2xl p-2.5 flex items-center gap-2.5 animate-in slide-in-from-bottom-4">
          {fomoToastData.image && (
            <img
              src={fomoToastData.image}
              alt={fomoToastData.productTitle}
              referrerPolicy="no-referrer"
              className="w-11 h-11 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
            />
          )}
          <div className="min-w-0 flex-1 text-left">
            <p className="text-[11px] font-extrabold text-slate-900 dark:text-white truncate">
              {fomoToastData.buyer} ({fomoToastData.city}) ·{' '}
              <span className="text-emerald-600 dark:text-emerald-400">{fomoToastData.ago}</span>
            </p>
            <button
              type="button"
              onClick={() => {
                const target = products.find((p) => p.id === fomoToastData.productId);
                if (target) openProductPage(target);
              }}
              className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 truncate block max-w-full text-left cursor-pointer"
            >
              {fomoToastData.productTitle}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsFomoDismissed(true);
              setFomoToastData(null);
            }}
            aria-label="Dismiss notification"
            className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white cursor-pointer shrink-0 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <MobileBottomNav onOpenCategories={() => setIsMobileCategoryDrawerOpen(true)} />
    </div>
  );
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMessage: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMessage: error?.message || 'Unexpected application error' };
  }

  componentDidCatch(error: Error) {
    console.error('App ErrorBoundary caught:', error);
    const msg = String(error?.message || '').toLowerCase();
    if (msg.includes('quota') || msg.includes('exceeded') || msg.includes('storage')) {
      try {
        [
          'buyonebd_abandoned_v3',
          'buyonebd_media_library_v1',
          'buyonebd_browsing_logs_v3',
          'buyonebd_pixel_events_v3',
          'buyonebd_wa_logs_v3'
        ].forEach((k) => window.localStorage.removeItem(k));
        healOversizedLocalStorageOnBoot();
      } catch {}
    }
  }

  handleClearStorageAndReload = () => {
    try {
      [
        'buyonebd_abandoned_v3',
        'buyonebd_media_library_v1',
        'buyonebd_browsing_logs_v3',
        'buyonebd_pixel_events_v3',
        'buyonebd_wa_logs_v3',
        'buyonebd_ai_review_queue_v1',
        'buyonebd_social_posts_v1'
      ].forEach((k) => window.localStorage.removeItem(k));
      healOversizedLocalStorageOnBoot();
    } catch {}
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      const isQuotaErr = /quota|exceeded|storage/i.test(this.state.errorMessage || '');
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4 text-center">
            <h2 className="text-lg font-bold text-white">Something went wrong · একটি সমস্যা হয়েছে</h2>
            <p className="text-xs text-slate-400 break-words">{this.state.errorMessage}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {isQuotaErr && (
                <button
                  type="button"
                  onClick={this.handleClearStorageAndReload}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  Clear Cache & Reload
                </button>
              )}
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <StoreProvider>
        <StoreMainContent />
      </StoreProvider>
    </AppErrorBoundary>
  );
}
