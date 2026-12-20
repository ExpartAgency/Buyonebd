import React, { useState, useMemo } from 'react';
import { ShoppingBag, User, Menu, Globe, ChevronDown, ChevronRight, Layers, Sparkles, Search, X, ThumbsUp, Bell } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { safeHref } from '../../utils/safeUrl';

interface NavbarProps {
  onOpenMobileCategories?: () => void;
  onSelectCategory?: (slug: string, subSlug?: string | null) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenMobileCategories, onSelectCategory }) => {
  const {
    settings,
    categories,
    cartCount,
    setIsCartOpen,
    goHome,
    openAllProductsPage,
    openAboutPage,
    openBlogsPage,
    selectCategoryFilter,
    searchQuery,
    setSearchQuery,
    storeSortBy,
    selectDiscoveryTab,
    storeSubView,
    activeView,
    setActiveView,
    setSelectedProductForPage,
    lang,
    setLang,
    t,
    openCustomerPortal,
    openCustomerNotifications,
    unreadNotificationsCount,
    isCustomerLoggedIn
  } = useStore();

  const activeCategories = useMemo(() => categories.filter((c) => c.isActive), [categories]);
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const [hoveredCatId, setHoveredCatId] = useState<string>(activeCategories[0]?.id || '');

  const hoveredCat =
    activeCategories.find((c) => c.id === hoveredCatId) || activeCategories[0];

  const handleCategoryClick = (slug: string, subSlug: string | null = null) => {
    if (onSelectCategory) {
      onSelectCategory(slug, subSlug);
    } else {
      selectCategoryFilter(slug, subSlug);
    }
    setIsCategoryDropdownOpen(false);
  };

  const renderStoreName = () => {
    const raw =
      lang === 'bn'
        ? settings.storeNameBn || settings.storeName || 'BuyOneBD'
        : settings.storeName || 'BuyOneBD';
    if (raw === 'BuyOne BD' || raw === 'BuyOneBD') {
      return (
        <>
          BuyOne<span style={{ color: 'var(--brand-primary, #059669)' }}>BD</span>
        </>
      );
    }
    return raw;
  };

  const logoMode = settings.logoMode || (settings.logoUrl ? 'both' : 'text');

  return (
    <header
      className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md shadow-xs border-b border-slate-200/80 dark:border-slate-800 w-full max-w-full"
      style={{ backgroundColor: settings.themeColors?.headerBg || undefined }}
    >
      {/* Top Announcement Bar (100% Editable from Admin Dashboard) */}
      {settings?.announcementBar?.enabled && (() => {
        const ann = settings.announcementBar;
        const mainText =
          lang === 'bn'
            ? ann.textBn || 'সারা বাংলাদেশে দ্রুততম হোম ডেলিভারি ও ক্যাশ অন ডেলিভারি সুবিধা'
            : ann.textEn || 'Nationwide Fast Home Delivery with Cash on Delivery';
        const helpline = ann.helpline?.trim();
        const showHelpline = helpline && !mainText.includes(helpline);
        const linkHref = ann.linkUrl?.trim() ? safeHref(ann.linkUrl.trim(), '') : '';

        return (
          <div
            style={{
              backgroundColor: ann.bgColor || '#0f172a',
              color: ann.textColor || '#ffffff'
            }}
            className="text-[10px] sm:text-[11px] font-medium py-1.5 px-3 text-center overflow-hidden border-b border-black/15"
          >
            <div className="max-w-7xl mx-auto flex items-center justify-center gap-2 truncate">
              {linkHref && linkHref !== '#' ? (
                <a
                  href={linkHref}
                  onClick={(e) => {
                    if (linkHref.startsWith('/')) {
                      e.preventDefault();
                      window.history.pushState({}, '', linkHref);
                      window.dispatchEvent(new PopStateEvent('popstate'));
                    }
                  }}
                  className="hover:underline truncate"
                >
                  {mainText}
                </a>
              ) : (
                <span className="truncate">{mainText}</span>
              )}
              {showHelpline && (
                <>
                  <span aria-hidden="true" className="opacity-50">|</span>
                  <a
                    href={`tel:${helpline}`}
                    className="font-mono font-bold hover:underline shrink-0"
                  >
                    {t('হেল্পলাইন:', 'Helpline:')} {helpline}
                  </a>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* Main Header Bar */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
        {/* Left Section: Mobile Hamburger + Logo + Desktop 2-Pane Mega Menu + All Products */}
        <div className="flex items-center gap-2 sm:gap-3.5 min-w-0">
          <button
            onClick={onOpenMobileCategories}
            className="p-1.5 sm:p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl lg:hidden cursor-pointer transition-colors shrink-0"
            aria-label={t('ক্যাটাগরি মেনু', 'Categories Menu')}
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Clickable Dynamic Backend Logo -> Returns Home (/) */}
          <button
            type="button"
            onClick={goHome}
            className="flex items-center gap-2 cursor-pointer select-none group min-w-0 shrink-0 text-left"
            aria-label={t('হোম পেজে যান', 'Go to Home Page')}
          >
            {settings.logoUrl && (logoMode === 'image' || logoMode === 'both') && (
              <img
                src={settings.logoUrl}
                alt={settings.storeName}
                referrerPolicy="no-referrer"
                className="h-8 sm:h-9 max-w-[130px] object-contain rounded-lg"
              />
            )}
            {(logoMode === 'text' || logoMode === 'both' || !settings.logoUrl) && (
              <span className="font-display text-lg sm:text-2xl font-extrabold text-slate-950 dark:text-white tracking-tight truncate whitespace-nowrap">
                {renderStoreName()}
              </span>
            )}
          </button>

          {/* Desktop 2-Pane Flyout Mega Menu for Categories & Subcategories */}
          <div
            className="hidden lg:block relative ml-3"
            onMouseEnter={() => {
              if (!hoveredCatId && activeCategories[0]) setHoveredCatId(activeCategories[0].id);
              setIsCategoryDropdownOpen(true);
            }}
            onMouseLeave={() => setIsCategoryDropdownOpen(false)}
          >
            <button
              type="button"
              onClick={() => setIsCategoryDropdownOpen(!isCategoryDropdownOpen)}
              className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Layers className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t('ক্যাটাগরি মেনু', 'Categories')}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 ${
                  isCategoryDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isCategoryDropdownOpen && (
              <div className="absolute top-full left-0 pt-2 z-50">
                <div className="w-[560px] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden grid grid-cols-12 animate-fade-in">
                  {/* Left Pane: Parent Departments */}
                  <div className="col-span-5 bg-slate-50 dark:bg-slate-950/60 border-r border-slate-200/80 dark:border-slate-800 p-2 space-y-0.5 max-h-[380px] overflow-y-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setIsCategoryDropdownOpen(false);
                        openAllProductsPage();
                      }}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{t('সকল পণ্য দেখুন', 'All Products')}</span>
                      </span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    {activeCategories.map((cat) => {
                      const isActive = hoveredCat?.id === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onMouseEnter={() => setHoveredCatId(cat.id)}
                          onClick={() => handleCategoryClick(cat.slug, null)}
                          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left text-xs font-semibold transition-colors cursor-pointer ${
                            isActive
                              ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs font-bold'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <span className="truncate">{lang === 'bn' ? cat.nameBn : cat.nameEn}</span>
                          <ChevronRight className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-emerald-600' : 'text-slate-400'}`} />
                        </button>
                      );
                    })}
                  </div>

                  {/* Right Pane: Subcategories for Hovered Department */}
                  <div className="col-span-7 p-4 flex flex-col justify-between bg-white dark:bg-slate-900">
                    {hoveredCat ? (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
                          <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                            {lang === 'bn' ? hoveredCat.nameBn : hoveredCat.nameEn}
                          </h4>
                          <button
                            type="button"
                            onClick={() => handleCategoryClick(hoveredCat.slug, null)}
                            className="text-[11px] font-bold text-emerald-600 hover:text-emerald-500 cursor-pointer whitespace-nowrap"
                          >
                            {t('সব দেখুন →', 'View All →')}
                          </button>
                        </div>

                        {hoveredCat.subcategories && hoveredCat.subcategories.length > 0 ? (
                          <div className="grid grid-cols-2 gap-1.5">
                            {hoveredCat.subcategories.map((sub) => (
                              <button
                                key={sub.slug}
                                type="button"
                                onClick={() => handleCategoryClick(hoveredCat.slug, sub.slug)}
                                className="flex items-center gap-2 px-3 py-2 rounded-xl text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer border border-transparent hover:border-emerald-200 dark:hover:border-emerald-800"
                              >
                                <span className="truncate">{lang === 'bn' ? sub.nameBn : sub.nameEn}</span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400 py-6 text-center">
                            {t('এই বিভাগের সকল পণ্য দেখতে ক্লিক করুন।', 'Click View All to explore all items in this category.')}
                          </p>
                        )}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={openAllProductsPage}
            className="hidden lg:inline-flex text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 px-2 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {t('সকল পণ্য', 'All Products')}
          </button>

          <button
            type="button"
            onClick={openAboutPage}
            className={`hidden lg:inline-flex text-xs font-semibold px-2 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              storeSubView === 'about'
                ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 font-bold'
                : 'text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400'
            }`}
          >
            {t('আমাদের সম্পর্কে', 'About')}
          </button>

          <button
            type="button"
            onClick={openBlogsPage}
            className={`hidden lg:inline-flex text-xs font-semibold px-2 py-1.5 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              storeSubView === 'blogs' || storeSubView === 'blog_post'
                ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 font-bold'
                : 'text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400'
            }`}
          >
            {t('ব্লগ', 'Blogs')}
          </button>
        </div>

        {/* Center Responsive Search Bar (Desktop & Tablet) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (activeView !== 'store') setActiveView('store');
            setSelectedProductForPage(null);
            if (storeSubView === 'about') openAllProductsPage();
          }}
          className="hidden md:flex flex-1 max-w-lg items-center bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-emerald-600/40 focus-within:border-emerald-600 transition-all h-10"
        >
          <Search className="w-4 h-4 text-slate-500 ml-3 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (activeView !== 'store') setActiveView('store');
              if (storeSubView === 'about') openAllProductsPage();
            }}
            placeholder={t('পণ্য খুঁজুন...', 'Search Products...')}
            aria-label={t('পণ্য খুঁজুন', 'Search Products')}
            className="flex-1 bg-transparent px-2.5 text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none min-w-0"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="p-1.5 rounded-full text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/60 cursor-pointer transition-colors"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="submit"
            style={{ backgroundColor: '#2e5d5e' }}
            className="h-full px-4 text-white text-xs sm:text-sm font-bold hover:opacity-95 transition-opacity cursor-pointer shrink-0"
          >
            {t('খুঁজুন', 'Search')}
          </button>
        </form>

        {/* Right Section: Language Toggle, Cart, Customer Profile Icon */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
            className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-[10px] sm:text-[11px] font-bold cursor-pointer transition-colors border border-slate-200/80 dark:border-slate-700 whitespace-nowrap shrink-0"
            title={lang === 'bn' ? 'ইংরেজিতে পরিবর্তন করুন (Switch to English)' : 'বাংলায় পরিবর্তন করুন (Switch to Bangla)'}
            aria-label={lang === 'bn' ? 'Current language Bangla, switch to English' : 'Current language English, switch to Bangla'}
          >
            <Globe className="w-3.5 h-3.5 ml-1 shrink-0 hidden sm:block" style={{ color: 'var(--brand-primary, #059669)' }} />
            <span
              className={`px-1.5 py-0.5 rounded-lg transition-colors ${
                lang === 'bn'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              বাংলা
            </span>
            <span
              className={`px-1.5 py-0.5 rounded-lg transition-colors ${
                lang === 'en'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              EN
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="relative flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl text-xs font-bold shadow-sm cursor-pointer transition-all active:scale-95 shrink-0"
            aria-label={t('কার্ট', 'Cart')}
          >
            <ShoppingBag className="w-4 h-4 shrink-0" style={{ color: 'var(--brand-primary, #34d399)' }} />
            <span
              style={{
                backgroundColor: 'var(--brand-primary, #10b981)',
                color: 'var(--brand-on-primary, #ffffff)'
              }}
              className="font-black text-[10px] sm:text-[11px] w-4 h-4 sm:w-5 sm:h-5 rounded-full flex items-center justify-center font-mono tabular-nums"
            >
              {cartCount}
            </span>
          </button>

          <button
            type="button"
            onClick={openCustomerNotifications}
            className="relative p-1.5 sm:p-2 rounded-xl border bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 transition-all cursor-pointer active:scale-95 shrink-0"
            title={t('নোটিফিকেশন সেন্টার', 'Notification Center')}
            aria-label={t('নোটিফিকেশন সেন্টার', 'Notification Center')}
          >
            <Bell className="w-4 h-4 sm:w-5 sm:h-5" />
            {unreadNotificationsCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center font-mono tabular-nums border border-white dark:border-slate-900">
                {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={openCustomerPortal}
            className={`relative p-1.5 sm:p-2 rounded-xl border transition-all cursor-pointer active:scale-95 shrink-0 ${
              isCustomerLoggedIn
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
            }`}
            title={t('কাস্টমার প্রোফাইল ও লগইন', 'Customer Sign In & Profile')}
            aria-label={t('কাস্টমার প্রোফাইল', 'Customer Profile')}
          >
            <User className="w-4 h-4 sm:w-5 sm:h-5" />
            {isCustomerLoggedIn && (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900" />
            )}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Search Row */}
      <div className="md:hidden px-3 pb-2.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (activeView !== 'store') setActiveView('store');
            setSelectedProductForPage(null);
            if (storeSubView === 'about') openAllProductsPage();
          }}
          className="flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl overflow-hidden h-9"
        >
          <Search className="w-4 h-4 text-slate-500 ml-2.5 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (activeView !== 'store') setActiveView('store');
              if (storeSubView === 'about') openAllProductsPage();
            }}
            placeholder={t('পণ্য খুঁজুন...', 'Search Products...')}
            aria-label={t('পণ্য খুঁজুন', 'Search Products')}
            className="flex-1 bg-transparent px-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none min-w-0"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="p-1 rounded-full text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/60 cursor-pointer transition-colors"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="submit"
            style={{ backgroundColor: '#2e5d5e' }}
            className="h-full px-3 text-white text-xs font-bold hover:opacity-95 cursor-pointer shrink-0"
          >
            {t('খুঁজুন', 'Search')}
          </button>
        </form>
      </div>

      {/* Discovery Quick-Filter Sub-Header (Best-Selling Items | 5-Star Rated | New In | Categories) */}
      {activeView === 'store' && (
        <div className="border-t border-slate-100 dark:border-slate-800/80 bg-white dark:bg-slate-900">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 flex items-center gap-5 sm:gap-7 overflow-x-auto scrollbar-none">
            <button
              type="button"
              onClick={() => selectDiscoveryTab('best_selling')}
              className={`inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                storeSortBy === 'best_selling'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-slate-100 hover:text-emerald-600 dark:hover:text-emerald-400'
              }`}
            >
              <ThumbsUp className="w-4 h-4 fill-current shrink-0" />
              <span>{t('সর্বোচ্চ বিক্রিত', 'Best-Selling Items')}</span>
            </button>

            <button
              type="button"
              onClick={() => selectDiscoveryTab('rating')}
              className={`inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                storeSortBy === 'rating'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-slate-100 hover:text-emerald-600 dark:hover:text-emerald-400'
              }`}
            >
              <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" aria-hidden="true">
                <path
                  d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"
                  fill="currentColor"
                />
                <path
                  d="m12 7.2 1.32 2.68 2.96.43-2.14 2.09.51 2.95L12 13.95l-2.65 1.4.51-2.95-2.14-2.09 2.96-.43L12 7.2Z"
                  fill="#ffffff"
                />
              </svg>
              <span>{t('৫-স্টার রেটেড', '5-Star Rated')}</span>
            </button>

            <button
              type="button"
              onClick={() => selectDiscoveryTab('new_in')}
              className={`inline-flex items-center gap-1 text-xs sm:text-[13px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                storeSortBy === 'new_in'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-900 dark:text-slate-100 hover:text-emerald-600 dark:hover:text-emerald-400'
              }`}
            >
              <span>{t('নতুন কালেকশন', 'New In')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (typeof window !== 'undefined' && window.innerWidth < 1024 && onOpenMobileCategories) {
                  onOpenMobileCategories();
                } else {
                  setIsCategoryDropdownOpen((prev) => !prev);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              className="inline-flex items-center gap-1 text-xs sm:text-[13px] font-bold text-slate-900 dark:text-slate-100 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{t('ক্যাটাগরি', 'Categories')}</span>
              <ChevronDown className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
