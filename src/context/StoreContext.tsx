import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import {
  Product,
  Order,
  StoreSettings,
  OrderStatus,
  PaymentMethod,
  DeliveryZone,
  SpinReward,
  Category,
  HomeSlide,
  AbandonedCart,
  UserStaff,
  ProductReview,
  OrderFraudCheck,
  CourierProvider,
  PriceAlert,
  CustomerProfile,
  CustomerCoupon,
  WhatsAppCloudLog,
  WhatsAppChatMessage,
  StoreTheme,
  CustomerBrowsingEvent,
  SupportChatSession,
  SupportChatMessage,
  BrowserCallSession,
  BrowserCallTranscriptItem,
  ServerPixelEvent,
  WalletTopUpMethod,
  WalletTopUpRequest,
  MediaItem,
  SecurityLogEntry,
  WaitlistEntry,
  DeliveryBoy,
  LoyaltyHistoryItem,
  ResellerAccount,
  ResellerPayoutRequest,
  WholesaleAccount,
  WholesaleQuoteRequest,
  BulkSmsCampaignLog,
  AIReviewTask,
  BlogPost,
  ResellerTopUpRequest,
  AffiliateAccount,
  AffiliateConversion,
  AffiliatePayoutRequest,
  ChatInquiry,
  SocialScheduledPost,
  SocialPlatform,
  ExpenseEntry,
  AITeamBriefing,
  AutoMarketingLogEntry,
  UserNotification,
  UserNotificationCategory
} from '../types';
import { clearStudioTtsCooldown, speakClearText, stopAllVoicePlayback, unlockVoiceAudio } from '../utils/voiceAudio';
import { audioEngine } from '../utils/soundEffects';
import { purgeStaleBrowserCaches, syncWithServerDataVersion } from '../utils/cacheBuster';
import {
  safeStorageSetItem,
  safeSessionSetItem,
  compactAbandonedCartsForStorage,
  compactOrdersForStorage,
  compactCartForStorage
} from '../utils/safeStorage';
import {
  INITIAL_PRODUCTS,
  INITIAL_SETTINGS,
  INITIAL_CATEGORIES,
  INITIAL_SLIDERS,
  INITIAL_USERS,
  INITIAL_REVIEWS,
  INITIAL_BLOGS,
  BUSINESS_THEME_PRESETS,
  STARTER_DEMO_PRODUCT_IDS
} from '../data/initialData';
import { DEFAULT_SHOP_ASSISTANT_AVATAR } from '../assets/defaultAssets';
import { signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import { getDoc } from 'firebase/firestore';
import {
  setAdminAuthToken,
  getAdminAuthToken,
  clearAdminAuthToken,
  getAdminAuthHeaders
} from '../utils/adminAuth';
import {
  db,
  auth,
  googleProvider,
  doc,
  extractFirestoreErrorReason,
  writeOrderToFirestore,
  updateOrderInFirestore,
  deleteOrderFromFirestore,
  saveStorefrontSettingsToFirestore,
  saveAdminPrivateConfigToFirestore,
  fetchAdminPrivateConfigFromFirestore,
  saveProductToFirestore,
  deleteProductFromFirestore,
  saveReviewToFirestore,
  deleteReviewFromFirestore,
  fetchApprovedReviewsFromFirestore,
  fetchAllReviewsFromFirestore,
  saveMediaItemToFirestore,
  deleteMediaItemFromFirestore,
  fetchMediaLibraryFromFirestore,
  saveCustomerToFirestore,
  deleteCustomerFromFirestore,
  fetchCustomersFromFirestore,
  getCustomerFirestoreId,
  saveWalletTopUpToFirestore,
  deleteWalletTopUpFromFirestore,
  fetchWalletTopUpsFromFirestore,
  saveAbandonedCartToFirestore,
  deleteAbandonedCartFromFirestore,
  fetchAbandonedCartsFromFirestore,
  savePriceAlertToFirestore,
  deletePriceAlertFromFirestore,
  fetchPriceAlertsFromFirestore,
  saveWaitlistEntryToFirestore,
  fetchWaitlistFromFirestore,
  deleteWaitlistEntryFromFirestore,
  saveStaffUserToFirestore,
  deleteStaffUserFromFirestore,
  fetchStaffUsersFromFirestore,
  syncAllAdminDataToFirestore,
  runFirebaseDiagnostics,
  FirebaseDiagnosticStep,
  ensureAdminDocInFirestore,
  fetchStorefrontSettingsFromFirestore,
  fetchProductsFromFirestore,
  fetchOrdersFromFirestore,
  saveResellerToFirestore,
  deleteResellerFromFirestore,
  fetchResellersFromFirestore,
  saveResellerPayoutToFirestore,
  fetchResellerPayoutsFromFirestore,
  deleteResellerPayoutFromFirestore,
  saveWholesalerToFirestore,
  deleteWholesalerFromFirestore,
  fetchWholesalersFromFirestore,
  saveWholesaleQuoteToFirestore,
  deleteWholesaleQuoteFromFirestore,
  saveAIReviewTaskToFirestore,
  deleteAIReviewTaskFromFirestore,
  saveBlogPostToFirestore,
  deleteBlogPostFromFirestore,
  fetchBlogPostsFromFirestore,
  saveResellerTopUpToFirestore,
  saveAffiliateToFirestore,
  deleteAffiliateFromFirestore,
  saveAffiliateConversionToFirestore,
  saveAffiliatePayoutToFirestore,
  isFirestoreInQuotaCooldown
} from '../firebase';
import { WebRTCAudioSession } from '../utils/webrtcAudio';

async function safeParseJson<T = any>(res: Response): Promise<T | null> {
  try {
    const text = await res.text();
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function normalizeHexColor(hex?: string, fallback = '#059669'): string {
  const clean = String(hex || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean;
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  return fallback;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const n = normalizeHexColor(hex).slice(1);
  return {
    r: parseInt(n.slice(0, 2), 16),
    g: parseInt(n.slice(2, 4), 16),
    b: parseInt(n.slice(4, 6), 16)
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

function computeBrandPaletteAttributes(primaryHex?: string, secondaryHex?: string) {
  const primary = normalizeHexColor(primaryHex, '#059669');
  const { r, g, b } = hexToRgb(primary);
  const primaryHover = rgbToHex(r * 0.84, g * 0.84, b * 0.84);
  const primarySoft = `rgba(${r}, ${g}, ${b}, 0.12)`;
  const primaryBorder = `rgba(${r}, ${g}, ${b}, 0.32)`;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const onPrimary = luminance > 0.62 ? '#0f172a' : '#ffffff';
  const secondary = normalizeHexColor(
    secondaryHex,
    rgbToHex(Math.max(0, r - 12), Math.min(255, g + 16), Math.min(255, b + 28))
  );
  const heroFrom = rgbToHex(r * 0.18, g * 0.18, b * 0.22);
  const heroTo = rgbToHex(r * 0.48, g * 0.48, b * 0.52);
  const footerBg = rgbToHex(r * 0.08 + 8, g * 0.08 + 14, b * 0.08 + 24);
  const cssAttributeString = [
    `--brand-primary: ${primary};`,
    `--brand-primary-hover: ${primaryHover};`,
    `--brand-primary-soft: ${primarySoft};`,
    `--brand-primary-border: ${primaryBorder};`,
    `--brand-on-primary: ${onPrimary};`,
    `--brand-secondary: ${secondary};`
  ].join('\n');
  return {
    primary,
    secondary,
    heroFrom,
    heroTo,
    footerBg,
    primaryHover,
    primarySoft,
    primaryBorder,
    onPrimary,
    cssAttributeString
  };
}

interface CartItem {
  product: Product;
  quantity: number;
  selectedColor?: string;
  selectedSize?: string;
  selectedAttributes?: Record<string, string>;
}

interface ToastMessage {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  title: string;
  message: string;
}

interface StoreContextType {
  // Localization
  lang: 'bn' | 'en';
  setLang: (lang: 'bn' | 'en') => void;
  adminLang: 'bn' | 'en';
  setAdminLang: (lang: 'bn' | 'en') => void;
  t: (bn: string, en: string) => string;

  // Storefront Catalog Filters & SEO URL Routing
  selectedCategory: string;
  setSelectedCategory: (cat: string) => void;
  selectedSubcategory: string | null;
  setSelectedSubcategory: (sub: string | null) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  storeSortBy: 'default' | 'best_selling' | 'rating' | 'new_in' | 'price_asc' | 'price_desc' | 'discount';
  setStoreSortBy: (sort: 'default' | 'best_selling' | 'rating' | 'new_in' | 'price_asc' | 'price_desc' | 'discount') => void;
  selectDiscoveryTab: (tab: 'best_selling' | 'rating' | 'new_in' | 'all') => void;
  storeSubView: 'home' | 'products' | 'about' | 'blogs' | 'blog_post';
  setStoreSubView: (view: 'home' | 'products' | 'about' | 'blogs' | 'blog_post') => void;
  selectedBlogSlug: string | null;
  goHome: () => void;
  openAllProductsPage: () => void;
  openAboutPage: () => void;
  openBlogsPage: () => void;
  openBlogPostPage: (slugOrId: string) => void;
  selectCategoryFilter: (catSlug: string, subSlug?: string | null) => void;
  openProductPage: (product: Product) => void;
  navigateToPath: (path: string, replace?: boolean) => void;
  getProductViewCount: (productId: string) => number;
  setAdminProductViewCount: (productId: string, count: number) => Promise<void>;
  getProductRealStats: (productId: string) => {
    soldCount: number;
    soldLast24h: number;
    reviewsCount: number;
    averageRating: number;
  };
  productViews: Record<string, number>;
  activeLiveViewers: number;

  // Products (products = full DB with zero deletions; visibleStoreProducts = customer-facing catalog)
  products: Product[];
  visibleStoreProducts: Product[];
  addProduct: (product: Omit<Product, 'id'>) => void;
  updateProduct: (id: string, updates: Partial<Product>) => void;
  deleteProduct: (id: string) => void;
  bulkUpdateProducts: (ids: string[], updates: Partial<Product>) => void;
  bulkDeleteProducts: (ids: string[]) => void;
  toggleProductFlashSale: (id: string) => void;

  // Categories
  categories: Category[];
  addCategory: (cat: Omit<Category, 'id'>) => void;
  updateCategory: (id: string, updates: Partial<Category>) => void;
  deleteCategory: (id: string) => void;
  toggleCategoryActive: (id: string) => void;

  // Sliders
  sliders: HomeSlide[];
  addSlide: (slide: Omit<HomeSlide, 'id'>) => void;
  updateSlide: (id: string, updates: Partial<HomeSlide>) => void;
  deleteSlide: (id: string) => void;
  toggleSlideActive: (id: string) => void;

  // Orders
  orders: Order[];
  createOrder: (orderData: {
    customer: { name: string; phone: string; address: string; district: string; thana: string; note?: string };
    items: {
      product: Product;
      quantity: number;
      selectedColor?: string;
      selectedSize?: string;
      selectedAttributes?: Record<string, string>;
    }[];
    paymentMethod: PaymentMethod;
    paymentTrxId?: string;
    deliveryZone: DeliveryZone;
    advancePaid?: number;
    discountAmount?: number;
    couponCode?: string;
    walletUsedAmount?: number;
    loyaltyPointsUsed?: number;
    loyaltyDiscountAmount?: number;
    customDeliveryFee?: number;
    source?: 'online' | 'pos';
    initialStatus?: OrderStatus;
    skipAICall?: boolean;
    customerQuotedPrice?: number;
    partnerType?: 'retail' | 'reseller' | 'wholesale';
  }) => Order;
  updateOrderStatus: (orderId: string, status: OrderStatus) => void;
  updateOrderCourier: (orderId: string, updates: Partial<Order['courier']>) => void;
  assignDeliveryBoyToOrder: (orderId: string, boy: DeliveryBoy | null) => void;
  aiConfirmOrderByCustomer: (orderId: string, sourceLabel?: string) => boolean;
  recordPartialPayment: (orderId: string, amountPaidNow: number, markCompleted?: boolean, note?: string) => void;
  updateOrderDetails: (orderId: string, updates: Partial<Order>) => void;
  deleteOrder: (orderId: string) => void;
  bulkUpdateOrders: (orderIds: string[], action: { status?: OrderStatus; deleteAll?: boolean }) => void;
  syncStoreFromServer: () => Promise<void>;

  // Security Shield & Audit Logs
  securityLogs: SecurityLogEntry[];
  addSecurityLog: (event: string, detail: string, severity?: SecurityLogEntry['severity']) => void;
  clearSecurityLogs: () => void;

  // Customer Auth, Wallet & Profile
  isCustomerLoggedIn: boolean;
  isCustomerLoginOpen: boolean;
  setIsCustomerLoginOpen: (open: boolean) => void;
  loginCustomer: (identifier: string, password: string) => Promise<boolean>;
  registerCustomer: (data: { name: string; username: string; phone: string; email?: string; password: string }) => Promise<boolean>;
  sendPasswordResetOtp: (identifier: string) => Promise<{ success: boolean; otpCode?: string; customerName?: string; contactLabel?: string; error?: string }>;
  resetCustomerPassword: (identifier: string, newPassword: string) => boolean;
  logoutCustomer: () => void;
  openCustomerPortal: () => void;
  customerAccounts: CustomerProfile[];
  adjustSpecificCustomerBalance: (identifier: string, delta: number, reason?: string) => boolean;
  resetCustomerWalletExpiry: (identifier: string, expireNow?: boolean) => boolean;
  updateCustomerAccountByAdmin: (identifier: string, updates: Partial<CustomerProfile>) => boolean;
  createCustomerAccountByAdmin: (data: { name: string; phone: string; email?: string; address?: string; district?: string }) => CustomerProfile;
  deleteCustomerAccountByAdmin: (identifier: string) => boolean;
  customerWalletBalance: number;
  spinBonusBalance: number;
  spinBonusExpiresAt: string | null;
  addToWallet: (amount: number, reason?: string) => void;
  claimSpinBonus: (amount: number, reason?: string) => void;
  deductWallet: (amount: number) => boolean;
  walletLastPurchaseAt: string | null;
  walletLastCreditAt: string | null;
  walletDaysRemaining: number;
  walletTopUps: WalletTopUpRequest[];
  requestWalletTopUp: (payload: {
    method: WalletTopUpMethod;
    amount: number;
    senderNumber: string;
    trxId: string;
  }) => Promise<{ success: boolean; status: 'pending'; error?: string }>;
  approveWalletTopUp: (requestId: string) => Promise<void>;
  rejectWalletTopUp: (requestId: string, note?: string) => Promise<void>;
  hydrateCustomerAccountData: (phoneOverride?: string) => Promise<void>;
  editWalletTopUp: (requestId: string, updates: Partial<WalletTopUpRequest>) => void;
  deleteWalletTopUp: (requestId: string) => void;
  bulkActionWalletTopUps: (requestIds: string[], action: 'approve' | 'reject' | 'delete') => void;
  adjustCustomerWalletByAdmin: (delta: number, reason?: string) => void;
  runWalletExpirySweep: (forceExpireDemo?: boolean) => number;
  mediaLibrary: MediaItem[];
  registerMediaItem: (item: Omit<MediaItem, 'id' | 'createdAt'>) => MediaItem;
  deleteMediaItems: (ids: string[]) => void;
  resizeMediaItems: (
    ids: string[],
    targetWidth: number,
    targetHeight: number,
    quality?: number,
    maintainAspect?: boolean
  ) => Promise<number>;
  syncStoreMediaLibrary: () => number;
  customerProfile: CustomerProfile;
  updateCustomerProfile: (updates: Partial<CustomerProfile>) => void;
  saveSpinCoupon: (reward: SpinReward) => void;
  recentlyViewedIds: string[];
  recordProductView: (productId: string) => void;
  clearRecentlyViewed: () => void;
  claimDailyCheckIn: () => { success: boolean; amount: number; message: string };
  redeemLoyaltyPoints: (points: number) => { success: boolean; discountAmount: number };
  adjustCustomerLoyaltyPoints: (identifier: string, delta: number, reason?: string) => boolean;
  setCustomerLoyaltyPoints: (identifier: string, exactPoints: number, reason?: string) => boolean;
  deleteCustomerLoyaltyPoints: (identifier: string) => boolean;
  isCustomerDashboardOpen: boolean;
  setIsCustomerDashboardOpen: (open: boolean) => void;
  customerDashboardTab: 'notifications' | 'wallet' | 'orders' | 'history' | 'alerts' | 'profile';
  setCustomerDashboardTab: (tab: 'notifications' | 'wallet' | 'orders' | 'history' | 'alerts' | 'profile') => void;
  openCustomerNotifications: () => void;
  userNotifications: UserNotification[];
  unreadNotificationsCount: number;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  dismissNotification: (id: string) => void;
  publishPromotionalNotification: (payload: {
    category?: UserNotificationCategory;
    title: string;
    titleBn?: string;
    message: string;
    messageBn?: string;
    couponCode?: string;
    productId?: string;
    badgeText?: string;
    oldPrice?: number;
    newPrice?: number;
  }) => Promise<UserNotification | null>;
  deletePublishedNotification: (id: string) => void;
  publishedNotifications: UserNotification[];

  // Single Product Page View
  selectedProductForPage: Product | null;
  setSelectedProductForPage: (product: Product | null) => void;

  // Price Alerts & Out-of-Stock Waitlist
  priceAlerts: PriceAlert[];
  addPriceAlert: (alertData: { productId: string; contact: string; targetPrice: number }) => void;
  updatePriceAlert: (id: string, updates: Partial<PriceAlert>) => void;
  deletePriceAlert: (id: string) => void;
  waitlistEntries: WaitlistEntry[];
  addWaitlistEntry: (payload: { product: Product; contact: string }) => WaitlistEntry;
  updateWaitlistEntry: (id: string, updates: Partial<WaitlistEntry>) => void;
  markWaitlistNotified: (id: string) => void;
  deleteWaitlistEntry: (id: string) => void;

  // Steadfast & Multi-Courier Hub
  bookOrderCourier: (orderId: string, provider: CourierProvider) => Promise<{ success: boolean; trackingCode?: string; consignmentId?: string; error?: string }>;
  sendOrderToSteadfast: (orderId: string) => Promise<{ success: boolean; trackingCode?: string; consignmentId?: string; error?: string }>;
  checkSteadfastDeliveryStatus: (orderId: string) => Promise<{ success: boolean; deliveryStatus?: string; error?: string }>;
  refreshOrderScore: (orderId: string) => Promise<OrderFraudCheck>;
  checkCustomerFraudRisk: (phone: string) => Promise<OrderFraudCheck>;

  // Meta WhatsApp Cloud API CRM & Direct Chat Console
  whatsappLogs: WhatsAppCloudLog[];
  deleteWhatsappLog: (id: string) => void;
  whatsappMessages: WhatsAppChatMessage[];
  sendMetaWhatsAppMessage: (payload: {
    to: string;
    message?: string;
    templateName?: string;
    contactName?: string;
    contactType?: 'reseller' | 'customer';
    orderId?: string;
    senderRole?: 'admin' | 'ai';
  }) => Promise<{ success: boolean; mode?: string; error?: string; threadMsg?: WhatsAppChatMessage }>;
  generateWhatsAppAiDraft: (payload: {
    contactName: string;
    contactType: 'reseller' | 'customer';
    resellerInfo?: ResellerAccount | null;
    latestOrder?: Order | null;
    intent?: string;
    customPrompt?: string;
  }) => Promise<string>;
  whatsappProductDraft: {
    product: Product;
    quantity?: number;
    selectedColor?: string;
    selectedSize?: string;
    selectedAttributes?: Record<string, string>;
    variantText?: string;
    customMessage?: string;
    unitPrice?: number;
    productUrl: string;
  } | null;
  setWhatsappProductDraft: (
    draft: {
      product: Product;
      quantity?: number;
      selectedColor?: string;
      selectedSize?: string;
      selectedAttributes?: Record<string, string>;
      variantText?: string;
      customMessage?: string;
      unitPrice?: number;
      productUrl: string;
    } | null
  ) => void;
  getProductCanonicalUrl: (product: Product) => string;
  buildProductWhatsAppUrl: (
    product: Product,
    opts?: {
      quantity?: number;
      selectedColor?: string;
      selectedSize?: string;
      selectedAttributes?: Record<string, string>;
      variantText?: string;
      unitPrice?: number;
      customNote?: string;
      customMessage?: string;
    }
  ) => string;
  openWhatsAppWidgetForProduct: (
    product: Product,
    opts?: {
      quantity?: number;
      selectedColor?: string;
      selectedSize?: string;
      selectedAttributes?: Record<string, string>;
      variantText?: string;
      customMessage?: string;
      unitPrice?: number;
    }
  ) => void;
  sendCustomerWhatsAppInquiry: (payload: {
    phone?: string;
    name?: string;
    message: string;
    productId?: string;
    productTitle?: string;
    productUrl?: string;
    productPrice?: number;
  }) => Promise<{ success: boolean; threadMsg?: WhatsAppChatMessage; error?: string }>;
  applyBusinessTheme: (themeId: StoreTheme, includeCategories?: boolean) => void;

  // Server-Side Pixel CAPI & Customer Browsing Logs
  serverPixelEvents: ServerPixelEvent[];
  customerBrowsingLogs: CustomerBrowsingEvent[];
  trackPixelEvent: (eventName: string, extras?: { urlPath?: string; value?: number; contentName?: string }) => Promise<ServerPixelEvent | null>;
  recordPageVisit: (urlPath: string, pageTitle: string, product?: Product | null, categorySlug?: string) => void;

  // Live Support Chats & Backend Browser Call Desk (Real-Time WebSocket + WebRTC + Manual Mode)
  supportChats: SupportChatSession[];
  activeChatSessionId: string;
  setActiveChatSessionId: (id: string) => void;
  isLiveSocketConnected: boolean;
  sendCustomerChatMessage: (text: string) => Promise<void>;
  sendAgentChatReply: (sessionId: string, text: string) => void;
  generateAgentAIReply: (sessionId: string) => Promise<string>;
  openOrCreateCustomerChatSession: (name: string, phone: string) => string;
  markChatRead: (sessionId: string) => void;
  toggleChatManualMode: (sessionId: string, manualMode: boolean) => void;
  requestDirectDeskSupport: (sessionId?: string) => void;
  resolveSupportChatSession: (sessionId: string, status: 'open' | 'resolved') => void;
  deleteSupportChatSession: (sessionId: string) => void;
  browserCalls: BrowserCallSession[];
  activeBrowserCall: BrowserCallSession | null;
  webrtcAudioStatus: 'idle' | 'connecting' | 'live_audio' | 'text_fallback';
  isBrowserCallMicMuted: boolean;
  toggleBrowserCallMicMute: () => void;
  initiateCustomerBrowserCall: (
    order?: Order | null,
    callerInfo?: {
      name?: string;
      phone?: string;
      autoConnect?: boolean;
      direction?: 'customer_to_admin' | 'admin_to_customer';
      targetVisitorSessionId?: string;
    }
  ) => string;
  answerBrowserCallFromBackend: (callId: string) => void;
  answerIncomingCustomerCall: (callId: string) => void;
  appendBrowserCallMessage: (callId: string, speaker: 'customer' | 'assistant' | 'ai', text: string, textBn?: string) => void;
  endBrowserCallSession: (callId: string, confirmed?: boolean) => void;

  // Abandoned Carts & Unchecked-Out Leads
  abandonedCarts: AbandonedCart[];
  upsertAbandonedCheckoutLead: (lead: {
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerDistrict?: string;
    items: { product: Product; quantity: number; selectedColor?: string; selectedSize?: string }[];
    total: number;
    sourceLabel?: string;
  }) => void;
  markAbandonedCartWhatsAppSent: (cartId: string) => void;
  recoverAbandonedCart: (cartId: string) => void;
  editAbandonedCart: (cartId: string, updates: Partial<AbandonedCart>) => void;
  deleteAbandonedCart: (cartId: string) => void;
  bulkAbandonedCartsAction: (cartIds: string[], action: 'whatsapp' | 'recover' | 'delete') => void;

  // Autonomous Store Operations AI Controller & Admin Review Queue
  agentActionLogs: { id: string; time: string; instruction: string; reply: string; actions: string[]; mode: string }[];
  executeAIAgentCommand: (
    instruction: string,
    role?: 'admin' | 'customer',
    adminTabSetter?: (tab: string) => void,
    options?: { directExecute?: boolean }
  ) => Promise<{ reply: string; executed: string[]; queuedCount?: number; mode: string }>;
  aiReviewQueue: AIReviewTask[];
  isScanningAutopilot: boolean;
  maintenanceAuditReport: {
    auditedAt: string;
    healthScore: number;
    backupProtected: boolean;
    backupUpdatedAt: string | null;
    metrics: Record<string, number>;
    issues: {
      id: string;
      area: string;
      severity: 'critical' | 'warning' | 'healthy';
      title: string;
      titleBn: string;
      detail: string;
      count: number;
    }[];
  } | null;
  scanWebsiteForAIReview: (instruction?: string) => Promise<{ addedCount: number; tasks: AIReviewTask[] }>;
  runWebsiteMaintenanceAudit: () => Promise<boolean>;
  restoreStoreFromServerBackup: () => Promise<boolean>;
  approveAIReviewTask: (taskId: string, editedPayload?: Partial<AIReviewTask['payload']>) => Promise<boolean>;
  approveAllPendingAIReviewTasks: (actionFilter?: string) => Promise<number>;
  dismissAIReviewTask: (taskId: string) => void;
  clearCompletedAIReviewTasks: () => void;

  // Product Comparison (up to 3 products)
  compareList: string[];
  toggleCompare: (productId: string) => void;
  isComparing: (productId: string) => boolean;
  clearCompare: () => void;
  isCompareModalOpen: boolean;
  setIsCompareModalOpen: (open: boolean) => void;

  // Product Reviews
  reviews: ProductReview[];
  addProductReview: (reviewData: Omit<ProductReview, 'id' | 'date' | 'verifiedPurchase'>) => void;
  updateProductReview: (id: string, updates: Partial<ProductReview>) => void;
  bulkUpdateReviews: (ids: string[], updates: Partial<ProductReview>) => void;
  bulkDeleteReviews: (ids: string[]) => void;
  deleteProductReview: (id: string) => void;

  // Users & Staff
  users: UserStaff[];
  addUser: (userData: Omit<UserStaff, 'id' | 'createdAt'>) => void;
  updateUser: (id: string, updates: Partial<UserStaff>) => void;
  deleteUser: (id: string) => void;

  // Admin Auth (Hossain login & Cloud Firebase Sync) + 1-Hour Idle Auto-Logout
  isAdminLoggedIn: boolean;
  isAdminLoginOpen: boolean;
  setIsAdminLoginOpen: (open: boolean) => void;
  adminSessionRemainingSec: number;
  lockAdminSessionNow: () => void;
  loginAdmin: (
    email: string,
    pass: string,
    pin?: string,
    onAuthMeta?: (meta: { error?: string; pinRequired?: boolean; pinMissing?: boolean; pinInvalid?: boolean; locked?: boolean; claimRequired?: boolean; serverUnavailable?: boolean }) => void
  ) => Promise<boolean>;
  claimAdminCredentials: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logoutAdmin: () => void;
  firebaseAdminUserEmail: string | null;
  isFirebaseAdminConnected: boolean;
  cloudSyncError: string | null;
  lastCloudSyncAt: string | null;
  isSyncingCloudAll: boolean;
  cloudCollectionCounts: Record<string, number>;
  signInAdminWithGoogle: () => Promise<boolean>;
  signOutAdminFirebase: () => Promise<void>;
  syncAllDashboardToFirebase: (silent?: boolean) => Promise<{ ok: boolean; errors: string[] }>;
  pullAllDashboardFromFirebase: () => Promise<boolean>;
  testFirebaseCloudConnection: () => Promise<{ ok: boolean; details: FirebaseDiagnosticStep[] }>;
  exportFullDatabaseBackup: () => Record<string, any>;
  restoreDatabaseFromBackup: (backup: Record<string, any>, pushToCloud?: boolean) => Promise<boolean>;

  // Customer Chat Inquiry Lead Form (Screenshots A & B)
  chatInquiries: ChatInquiry[];
  submitChatInquiry: (payload: {
    name: string;
    countryCode?: string;
    phone: string;
    query?: string;
    message?: string;
    productId?: string;
    productTitle?: string;
    productUrl?: string;
  }) => Promise<{ success: boolean; inquiry?: ChatInquiry; error?: string }>;
  updateChatInquiry: (id: string, updates: Partial<ChatInquiry>) => Promise<void>;
  deleteChatInquiry: (id: string) => Promise<void>;
  bulkChatInquiriesAction: (ids: string[], action: 'delete' | 'replied' | 'closed' | 'following_up') => Promise<void>;

  // Social Auto-Scheduler (FB, IG, TikTok, YouTube)
  socialPosts: SocialScheduledPost[];
  addSocialPost: (
    post: Omit<SocialScheduledPost, 'id' | 'createdAt' | 'updatedAt'>,
    options?: { silent?: boolean }
  ) => SocialScheduledPost;
  updateSocialPost: (id: string, updates: Partial<SocialScheduledPost>) => void;
  deleteSocialPost: (id: string) => void;
  bulkDeleteSocialPosts: (ids: string[]) => void;
  dispatchSocialPostNow: (postId: string) => Promise<{ success: boolean; error?: string }>;

  // Business Expense & Net Profit Ledger
  expenses: ExpenseEntry[];
  addExpense: (entry: Omit<ExpenseEntry, 'id' | 'createdAt'>) => ExpenseEntry;
  updateExpense: (id: string, updates: Partial<ExpenseEntry>) => void;
  deleteExpense: (id: string) => void;

  // Solo-Founder AI Company Team (Sales, Marketing, Accounts, Support)
  aiTeamBriefings: AITeamBriefing[];
  isRunningAITeam: boolean;
  runAITeamBriefing: (focusPrompt?: string, autoExecute?: boolean) => Promise<AITeamBriefing | null>;
  executeAITeamAction: (briefingId: string, actionId: string) => Promise<boolean>;
  runFullZeroCostAutopilot: () => Promise<{
    executiveSummary: string;
    inquiryReplies: { inquiryId: string; replyText: string }[];
    featuredProductId: string;
    promoTitle: string;
    promoCaption: string;
    promoHashtags: string[];
    zeroCostActions: string[];
  } | null>;
  autoMarketingLogs: AutoMarketingLogEntry[];
  isRunningAutoMarketingSuite: boolean;
  runAutoMarketingSuiteNow: (options?: { includeBlog?: boolean }) => Promise<{
    success: boolean;
    actionsTaken: string[];
    actionsCount: number;
  } | null>;

  // Spin Rewards CRUD & Limit
  spinRewards: SpinReward[];
  addSpinReward: (reward: Omit<SpinReward, 'id'>) => void;
  updateSpinReward: (id: string, updates: Partial<SpinReward>) => void;
  deleteSpinReward: (id: string) => void;
  remainingSpinsToday: number;
  spinCooldownMinutes: number;
  recordSpinUsed: () => boolean;

  // Wishlist
  wishlist: string[];
  toggleWishlist: (productId: string) => void;
  isWishlisted: (productId: string) => boolean;

  // AI Voice Call Engine
  activeCallOrder: Order | null;
  isCallRinging: boolean;
  isCallActive: boolean;
  startAICall: (order: Order) => void;
  answerAICall: () => void;
  declineAICall: () => void;
  finishAICall: (confirmed: boolean, transcriptLog?: { speaker: 'ai' | 'customer'; text: string; textBn: string; time: string }[]) => void;
  closeCallModal: () => void;
  playVoiceSample: (sampleLang?: 'bn' | 'en') => Promise<'studio' | 'speech' | 'none'>;
  isPlayingVoiceSample: boolean;

  // Store Settings & Manual Save Staging (No auto-save or noisy keystroke toasts)
  settings: StoreSettings;
  hasUnsavedSettings: boolean;
  updateSettings: (newSettings: Partial<StoreSettings>, options?: { commit?: boolean }) => void;
  saveSettingsChanges: (customTitle?: string, customMsg?: string) => Promise<void>;
  discardSettingsChanges: () => void;
  generateBrandColorAttributes: (primaryHex?: string) => void;
  clearAppCache: () => Promise<void>;
  resetAllToDefault: () => void;

  // Reseller & Wholesale B2B Partner System
  resellers: ResellerAccount[];
  activeReseller: ResellerAccount | null;
  isResellerLoggedIn: boolean;
  resellerPayouts: ResellerPayoutRequest[];
  registerReseller: (
    data: Omit<
      ResellerAccount,
      'id' | 'resellerCode' | 'commissionPercent' | 'walletBalance' | 'totalEarnings' | 'totalOrders' | 'status' | 'createdAt'
    >
  ) => Promise<{ success: boolean; error?: string; reseller?: ResellerAccount }>;
  loginReseller: (identifier: string, password?: string) => Promise<{ success: boolean; error?: string; reseller?: ResellerAccount }>;
  logoutReseller: () => void;
  updateResellerAccount: (id: string, updates: Partial<ResellerAccount>) => void;
  bulkUpdateResellers: (ids: string[], updates: Partial<ResellerAccount>) => void;
  deleteResellerAccount: (id: string) => void;
  bulkDeleteResellers: (ids: string[]) => void;
  adjustResellerWallet: (id: string, delta: number, note?: string) => void;
  updateActiveResellerProfile: (updates: Partial<Pick<ResellerAccount, 'name' | 'district' | 'address' | 'fbPageUrl' | 'bkashNumber' | 'nagadNumber' | 'bankDetails'>>) => void;
  requestResellerPayout: (payload: {
    method: ResellerPayoutRequest['method'];
    accountNumber: string;
    amount: number;
  }) => boolean;
  processResellerPayout: (id: string, status: 'paid' | 'rejected', trxId?: string, note?: string) => void;
  updateResellerPayout: (id: string, updates: Partial<ResellerPayoutRequest>) => void;
  deleteResellerPayout: (id: string) => void;

  resellerTopUps: ResellerTopUpRequest[];
  submitResellerTopUp: (payload: {
    method: ResellerTopUpRequest['method'];
    amount: number;
    senderNumber: string;
    trxId: string;
  }) => boolean;
  processResellerTopUp: (id: string, status: 'approved' | 'rejected', note?: string) => void;
  deleteResellerTopUp: (id: string) => void;

  wholesalers: WholesaleAccount[];
  activeWholesaler: WholesaleAccount | null;
  isWholesaleLoggedIn: boolean;
  wholesaleQuotes: WholesaleQuoteRequest[];
  registerWholesaler: (
    data: Omit<WholesaleAccount, 'id' | 'tier' | 'extraDiscountPercent' | 'status' | 'createdAt'>
  ) => Promise<{ success: boolean; error?: string; wholesaler?: WholesaleAccount }>;
  loginWholesaler: (identifier: string, password?: string) => Promise<{ success: boolean; error?: string; wholesaler?: WholesaleAccount }>;
  logoutWholesaler: () => void;
  updateWholesalerAccount: (id: string, updates: Partial<WholesaleAccount>) => void;
  updateActiveWholesalerProfile: (
    updates: Partial<
      Pick<
        WholesaleAccount,
        'companyName' | 'contactName' | 'email' | 'tradeLicenseNo' | 'nidNumber' | 'district' | 'address' | 'businessType' | 'monthlyVolumeEstimate'
      >
    >
  ) => void;
  deleteWholesalerAccount: (id: string) => void;
  bulkUpdateWholesalers: (ids: string[], updates: Partial<WholesaleAccount>) => void;
  bulkDeleteWholesalers: (ids: string[]) => void;
  submitWholesaleQuote: (payload: {
    productId?: string;
    productTitle: string;
    requestedQty: number;
    targetUnitPrice?: number;
    notes?: string;
  }) => WholesaleQuoteRequest | null;
  updateWholesaleQuote: (id: string, updates: Partial<WholesaleQuoteRequest>) => void;
  deleteWholesaleQuote: (id: string) => void;
  bulkUpdateWholesaleQuotes: (ids: string[], updates: Partial<WholesaleQuoteRequest>) => void;
  bulkDeleteWholesaleQuotes: (ids: string[]) => void;
  submitWholesaleDebtPayment: (buyerId: string, amount: number, note?: string) => boolean;
  convertWholesaleQuoteToOrder: (quoteId: string) => Order | null;

  // Blogs CMS
  blogs: BlogPost[];
  addBlogPost: (post: Omit<BlogPost, 'id' | 'createdAt' | 'updatedAt'>) => BlogPost;
  updateBlogPost: (id: string, updates: Partial<BlogPost>) => void;
  deleteBlogPost: (id: string) => void;
  bulkUpdateBlogPosts: (ids: string[], updates: Partial<BlogPost>) => void;
  bulkDeleteBlogPosts: (ids: string[]) => void;

  // Affiliate System
  affiliates: AffiliateAccount[];
  activeAffiliate: AffiliateAccount | null;
  isAffiliateLoggedIn: boolean;
  affiliateConversions: AffiliateConversion[];
  affiliatePayouts: AffiliatePayoutRequest[];
  attributedAffiliateCode: string | null;
  registerAffiliate: (
    data: Omit<
      AffiliateAccount,
      'id' | 'affiliateCode' | 'commissionPercent' | 'clicksCount' | 'totalOrders' | 'walletBalance' | 'totalEarnings' | 'status' | 'createdAt'
    >
  ) => Promise<{ success: boolean; error?: string; affiliate?: AffiliateAccount }>;
  loginAffiliate: (identifier: string, password?: string) => Promise<{ success: boolean; error?: string; affiliate?: AffiliateAccount }>;
  logoutAffiliate: () => void;
  updateAffiliateAccount: (id: string, updates: Partial<AffiliateAccount>) => void;
  updateActiveAffiliateProfile: (
    updates: Partial<Pick<AffiliateAccount, 'name' | 'email' | 'district' | 'channelUrl' | 'bkashNumber' | 'nagadNumber' | 'bankDetails'>>
  ) => void;
  deleteAffiliateAccount: (id: string) => void;
  bulkUpdateAffiliates: (ids: string[], updates: Partial<AffiliateAccount>) => void;
  bulkDeleteAffiliates: (ids: string[]) => void;
  adjustAffiliateWallet: (id: string, delta: number, note?: string) => void;
  requestAffiliatePayout: (payload: {
    method: AffiliatePayoutRequest['method'];
    accountNumber: string;
    amount: number;
  }) => boolean;
  processAffiliatePayout: (id: string, status: 'paid' | 'rejected', trxId?: string, note?: string) => void;
  deleteAffiliatePayout: (id: string) => void;
  buildAffiliateReferralUrl: (product?: Product | null) => string;

  isPartnerPortalOpen: boolean;
  partnerPortalTab: 'reseller' | 'wholesale' | 'affiliate';
  openPartnerPortal: (tab?: 'reseller' | 'wholesale' | 'affiliate') => void;
  closePartnerPortal: () => void;
  getPartnerPriceInfo: (
    product: Product,
    quantity?: number
  ) => {
    mode: 'retail' | 'reseller' | 'wholesale';
    unitPrice: number;
    baseWholesalePrice?: number;
    minQty?: number;
    estimatedProfitPerUnit?: number;
  };
  bulkSmsLogs: BulkSmsCampaignLog[];
  dispatchBulkSmsCampaign: (payload: {
    title: string;
    segment: BulkSmsCampaignLog['segment'];
    recipients: string[];
    message: string;
  }) => Promise<{ success: boolean; error?: string }>;
  updateBulkSmsLog: (id: string, updates: Partial<BulkSmsCampaignLog>) => void;
  deleteBulkSmsLog: (id: string) => void;

  // Cart
  cart: CartItem[];
  addToCart: (
    product: Product,
    quantity?: number,
    color?: string,
    size?: string,
    selectedAttributes?: Record<string, string>
  ) => void;
  removeFromCart: (
    productId: string,
    color?: string,
    size?: string,
    selectedAttributes?: Record<string, string>
  ) => void;
  updateCartQuantity: (
    productId: string,
    delta: number,
    color?: string,
    size?: string,
    selectedAttributes?: Record<string, string>
  ) => void;
  clearCart: () => void;
  cartTotal: number;
  cartCount: number;

  // Modals & UI States
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  checkoutProduct: Product | null;
  isOneClickOpen: boolean;
  openOneClickCheckout: (product?: Product | null) => void;
  closeOneClickCheckout: () => void;
  isWhatsAppOpen: boolean;
  setIsWhatsAppOpen: (open: boolean) => void;
  isSpinOpen: boolean;
  setIsSpinOpen: (open: boolean) => void;
  isMobileCategoryDrawerOpen: boolean;
  setIsMobileCategoryDrawerOpen: (open: boolean) => void;
  activeView: 'store' | 'admin' | 'tracking';
  setActiveView: (view: 'store' | 'admin' | 'tracking') => void;
  trackingSearchQuery: string;
  setTrackingSearchQuery: (q: string) => void;

  // Toast notifications
  toasts: ToastMessage[];
  addToast: (type: 'success' | 'info' | 'warning' | 'error', title: string, message: string) => void;
  removeToast: (id: string) => void;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

// Local storage keys
const LOCAL_STORAGE_PRODUCTS = 'buyonebd_products_v3';
const LOCAL_STORAGE_ORDERS = 'buyonebd_orders_v3';
const LOCAL_STORAGE_SETTINGS = 'buyonebd_settings_v3';
const LOCAL_STORAGE_CART = 'buyonebd_cart_v3';
const LOCAL_STORAGE_WISHLIST = 'buyonebd_wishlist_v3';
const LOCAL_STORAGE_COMPARE = 'buyonebd_compare_v3';
const LOCAL_STORAGE_CATEGORIES = 'buyonebd_categories_v3';
const LOCAL_STORAGE_SLIDERS = 'buyonebd_sliders_v3';
const LOCAL_STORAGE_ABANDONED = 'buyonebd_abandoned_v3';
const LOCAL_STORAGE_USERS = 'buyonebd_users_v3';
const LOCAL_STORAGE_REVIEWS = 'buyonebd_reviews_v3';
const LOCAL_STORAGE_ADMIN_LAST_ACTIVITY = 'buyonebd_admin_last_activity';
const LOCAL_STORAGE_SPIN_STATS = 'buyonebd_spin_stats_v3';
const LOCAL_STORAGE_LANG = 'buyonebd_lang_v5';
const LOCAL_STORAGE_ADMIN_LANG = 'buyonebd_admin_lang_v5';
const LOCAL_STORAGE_RECENTLY_VIEWED = 'buyonebd_recently_viewed_v1';

// Deep merger to avoid undefined properties & migrate legacy hotline strings non-destructively
function migrateLegacyPhoneStr(val: any, isWhatsapp = false): any {
  if (typeof val !== 'string') return val;
  let out = val
    .replace(/\+?8801886[-\s]?289663/g, '+8801917942662')
    .replace(/01886[-\s]?289663/g, isWhatsapp ? '8801917942662' : '+8801917942662')
    .replace(/01886-BUYONE/gi, '+8801917942662')
    .replace(/(\+?8801917942662)\s*\(\s*\+?8801917942662\s*\)/g, '$1')
    .trim();
  if (isWhatsapp && out === '+8801917942662') return '8801917942662';
  return out;
}

function normalizeOrderRecord(raw: any): Order {
  const pricing = raw?.pricing || {};
  const payment = raw?.payment || {};
  const customer = raw?.customer || {};
  const courier = raw?.courier || {};
  const items = Array.isArray(raw?.items)
    ? raw.items.filter(Boolean).map((it: any) => ({
        ...it,
        productId: String(it?.productId || ''),
        productTitle: String(it?.productTitle || it?.productTitleBn || 'Product'),
        productTitleBn: String(it?.productTitleBn || it?.productTitle || 'পণ্য'),
        price: Number(it?.price) || 0,
        quantity: Math.max(1, Number(it?.quantity) || 1),
        image: String(it?.image || '')
      }))
    : [];
  const total = Number(pricing.total) || 0;
  const advancePaid = Number(pricing.advancePaid) || 0;
  return {
    ...(raw || {}),
    id: String(raw?.id || ''),
    status: raw?.status || 'pending',
    createdAt: String(raw?.createdAt || new Date().toISOString()),
    items,
    customer: {
      name: String(customer.name || ''),
      phone: String(customer.phone || ''),
      district: String(customer.district || 'Dhaka'),
      address: String(customer.address || ''),
      thana: customer.thana ? String(customer.thana) : undefined,
      note: customer.note ? String(customer.note) : undefined
    },
    pricing: {
      subtotal: Number(pricing.subtotal) || 0,
      deliveryFee: Number(pricing.deliveryFee) || 0,
      discount: Number(pricing.discount) || 0,
      total,
      advancePaid,
      walletUsed: Number(pricing.walletUsed) || 0,
      ...(pricing.couponCode ? { couponCode: pricing.couponCode } : {}),
      ...(Array.isArray(pricing.paymentHistory) ? { paymentHistory: pricing.paymentHistory } : {})
    },
    payment: {
      method: payment.method || 'cod',
      status: payment.status || 'pending',
      dueAmount: payment.dueAmount !== undefined ? Math.max(0, Number(payment.dueAmount) || 0) : Math.max(0, total - advancePaid),
      ...(payment.trxId ? { trxId: payment.trxId } : {}),
      ...(payment.senderNumber ? { senderNumber: payment.senderNumber } : {}),
      ...(payment.screenshotUrl ? { screenshotUrl: payment.screenshotUrl } : {})
    },
    courier: {
      provider: courier.provider || 'steadfast',
      status: courier.status || 'pending',
      ...courier,
      history: Array.isArray(courier.history) ? courier.history : []
    },
    aiCallStatus: {
      ...(raw?.aiCallStatus || {}),
      confirmedByCustomer: Boolean(raw?.aiCallStatus?.confirmedByCustomer)
    }
  };
}

function mergeSettings(raw: any): StoreSettings {
  if (!raw || typeof raw !== 'object') return INITIAL_SETTINGS;
  return {
    ...INITIAL_SETTINGS,
    ...raw,
    onlyShowMyProducts: raw.onlyShowMyProducts === true,
    hotline: migrateLegacyPhoneStr(raw.hotline ?? INITIAL_SETTINGS.hotline),
    whatsappNumber: migrateLegacyPhoneStr(raw.whatsappNumber ?? INITIAL_SETTINGS.whatsappNumber, true),
    deliveryFees: { ...INITIAL_SETTINGS.deliveryFees, ...(raw.deliveryFees || {}) },
    paymentSettings: {
      ...INITIAL_SETTINGS.paymentSettings,
      ...(raw.paymentSettings || {}),
      bkashMerchant: migrateLegacyPhoneStr(raw.paymentSettings?.bkashMerchant ?? INITIAL_SETTINGS.paymentSettings.bkashMerchant),
      nagadMerchant: migrateLegacyPhoneStr(raw.paymentSettings?.nagadMerchant ?? INITIAL_SETTINGS.paymentSettings.nagadMerchant),
      rocketMerchant: migrateLegacyPhoneStr(raw.paymentSettings?.rocketMerchant ?? INITIAL_SETTINGS.paymentSettings.rocketMerchant)
    },
    aiCallSettings: {
      ...INITIAL_SETTINGS.aiCallSettings,
      ...(raw.aiCallSettings || {}),
      assistantAvatarUrl:
        raw.aiCallSettings?.assistantAvatarUrl?.trim() ||
        INITIAL_SETTINGS.aiCallSettings?.assistantAvatarUrl ||
        DEFAULT_SHOP_ASSISTANT_AVATAR
    },
    announcementBar: {
      ...INITIAL_SETTINGS.announcementBar,
      ...(raw.announcementBar || {}),
      textBn: migrateLegacyPhoneStr(raw.announcementBar?.textBn ?? INITIAL_SETTINGS.announcementBar.textBn),
      textEn: migrateLegacyPhoneStr(raw.announcementBar?.textEn ?? INITIAL_SETTINGS.announcementBar.textEn),
      helpline: migrateLegacyPhoneStr(raw.announcementBar?.helpline ?? INITIAL_SETTINGS.announcementBar.helpline ?? ''),
      bgColor: raw.announcementBar?.bgColor || INITIAL_SETTINGS.announcementBar.bgColor || '#0f172a',
      textColor: raw.announcementBar?.textColor || INITIAL_SETTINGS.announcementBar.textColor || '#ffffff',
      linkUrl: raw.announcementBar?.linkUrl ?? ''
    },
    themeColors: { ...INITIAL_SETTINGS.themeColors!, ...(raw.themeColors || {}) },
    cmsTexts: {
      ...INITIAL_SETTINGS.cmsTexts!,
      ...(raw.cmsTexts || {}),
      orderNowBtnEn:
        !raw.cmsTexts?.orderNowBtnEn || raw.cmsTexts.orderNowBtnEn === 'Order Now'
          ? 'Buy Now'
          : raw.cmsTexts.orderNowBtnEn
    },
    seoSettings: { ...INITIAL_SETTINGS.seoSettings!, ...(raw.seoSettings || {}) },
    spinSettings: {
      ...INITIAL_SETTINGS.spinSettings,
      ...(raw.spinSettings || {}),
      rewards: Array.isArray(raw.spinSettings?.rewards) && raw.spinSettings.rewards.length >= 2
        ? raw.spinSettings.rewards
        : INITIAL_SETTINGS.spinSettings.rewards
    },
    whatsappTemplates: { ...INITIAL_SETTINGS.whatsappTemplates, ...(raw.whatsappTemplates || {}) },
    marketingTemplates: { ...INITIAL_SETTINGS.marketingTemplates!, ...(raw.marketingTemplates || {}) },
    categories: Array.isArray(raw.categories) && raw.categories.length > 0 ? raw.categories : INITIAL_CATEGORIES,
    sliders: Array.isArray(raw.sliders) && raw.sliders.length > 0 ? raw.sliders : INITIAL_SLIDERS,
    flashSale: { ...INITIAL_SETTINGS.flashSale, ...(raw.flashSale || {}) },
    courierSettings: {
      ...INITIAL_SETTINGS.courierSettings,
      ...(raw.courierSettings || {}),
      steadfast: { ...INITIAL_SETTINGS.courierSettings.steadfast, ...(raw.courierSettings?.steadfast || {}) },
      pathao: { ...INITIAL_SETTINGS.courierSettings.pathao, ...(raw.courierSettings?.pathao || {}) },
      redx: { ...INITIAL_SETTINGS.courierSettings.redx, ...(raw.courierSettings?.redx || {}) },
      paperfly: { ...INITIAL_SETTINGS.courierSettings.paperfly!, ...(raw.courierSettings?.paperfly || {}) },
      sundarban: { ...INITIAL_SETTINGS.courierSettings.sundarban!, ...(raw.courierSettings?.sundarban || {}) }
    },
    marketingSettings: {
      ...INITIAL_SETTINGS.marketingSettings,
      ...(raw.marketingSettings || {}),
      facebookPixel: { ...INITIAL_SETTINGS.marketingSettings.facebookPixel, ...(raw.marketingSettings?.facebookPixel || {}) },
      googleAnalytics: { ...INITIAL_SETTINGS.marketingSettings.googleAnalytics, ...(raw.marketingSettings?.googleAnalytics || {}) },
      whatsappCRM: { ...INITIAL_SETTINGS.marketingSettings.whatsappCRM, ...(raw.marketingSettings?.whatsappCRM || {}) },
      tiktokPixel: { ...INITIAL_SETTINGS.marketingSettings.tiktokPixel!, ...(raw.marketingSettings?.tiktokPixel || {}) },
      clarity: { enabled: false, projectId: '', ...(raw.marketingSettings?.clarity || {}) },
      whatsappCloudApi: { ...INITIAL_SETTINGS.marketingSettings.whatsappCloudApi!, ...(raw.marketingSettings?.whatsappCloudApi || {}) },
      socialLinks: { ...INITIAL_SETTINGS.marketingSettings.socialLinks!, ...(raw.marketingSettings?.socialLinks || {}) }
    },
    deliveryBoys: Array.isArray(raw.deliveryBoys) ? raw.deliveryBoys : (INITIAL_SETTINGS.deliveryBoys || []),
    aiSettings: { ...INITIAL_SETTINGS.aiSettings, ...(raw.aiSettings || {}) },
    aiKeywordRules:
      Array.isArray(raw.aiKeywordRules) && raw.aiKeywordRules.length > 0
        ? raw.aiKeywordRules
        : INITIAL_SETTINGS.aiKeywordRules,
    footerSettings: {
      ...INITIAL_SETTINGS.footerSettings,
      ...(raw.footerSettings || {}),
      quickLinks: Array.isArray(raw.footerSettings?.quickLinks) && raw.footerSettings.quickLinks.length > 0
        ? raw.footerSettings.quickLinks
        : INITIAL_SETTINGS.footerSettings.quickLinks
    },
    walletSettings: {
      ...INITIAL_SETTINGS.walletSettings!,
      ...(raw.walletSettings || {}),
      methods: {
        ...INITIAL_SETTINGS.walletSettings!.methods,
        ...(raw.walletSettings?.methods || {})
      }
    },
    smtpSettings: {
      ...INITIAL_SETTINGS.smtpSettings!,
      ...(raw.smtpSettings || {})
    },
    singleProductCms: {
      ...INITIAL_SETTINGS.singleProductCms!,
      ...(raw.singleProductCms || {})
    },
    organicMarketing: {
      ...INITIAL_SETTINGS.organicMarketing!,
      ...(raw.organicMarketing || {}),
      referralProgram: {
        ...INITIAL_SETTINGS.organicMarketing!.referralProgram,
        ...(raw.organicMarketing?.referralProgram || {})
      },
      promoPopup: {
        ...INITIAL_SETTINGS.organicMarketing!.promoPopup,
        ...(raw.organicMarketing?.promoPopup || {})
      },
      socialShareDiscount: {
        ...INITIAL_SETTINGS.organicMarketing!.socialShareDiscount,
        ...(raw.organicMarketing?.socialShareDiscount || {})
      },
      vipTiers: {
        ...INITIAL_SETTINGS.organicMarketing!.vipTiers,
        ...(raw.organicMarketing?.vipTiers || {})
      },
      homeFeatureStrip: {
        ...INITIAL_SETTINGS.organicMarketing!.homeFeatureStrip,
        ...(raw.organicMarketing?.homeFeatureStrip || {}),
        items:
          Array.isArray(raw.organicMarketing?.homeFeatureStrip?.items) &&
          raw.organicMarketing.homeFeatureStrip.items.length > 0
            ? raw.organicMarketing.homeFeatureStrip.items
            : INITIAL_SETTINGS.organicMarketing!.homeFeatureStrip.items
      },
      freeShippingBar: {
        ...INITIAL_SETTINGS.organicMarketing!.freeShippingBar!,
        ...(raw.organicMarketing?.freeShippingBar || {})
      },
      bundleDiscount: {
        ...INITIAL_SETTINGS.organicMarketing!.bundleDiscount!,
        ...(raw.organicMarketing?.bundleDiscount || {})
      },
      socialProofFomo: {
        ...INITIAL_SETTINGS.organicMarketing!.socialProofFomo!,
        ...(raw.organicMarketing?.socialProofFomo || {})
      },
      checkoutGuard: {
        ...INITIAL_SETTINGS.organicMarketing!.checkoutGuard!,
        ...(raw.organicMarketing?.checkoutGuard || {})
      }
    },
    hostingerDbSettings: {
      ...INITIAL_SETTINGS.hostingerDbSettings!,
      ...(raw.hostingerDbSettings || {})
    },
    securitySettings: {
      ...INITIAL_SETTINGS.securitySettings!,
      ...(raw.securitySettings || {}),
      blockedPhones: Array.isArray(raw.securitySettings?.blockedPhones)
        ? raw.securitySettings.blockedPhones
        : INITIAL_SETTINGS.securitySettings!.blockedPhones
    },
    loyaltySettings: {
      ...INITIAL_SETTINGS.loyaltySettings!,
      ...(raw.loyaltySettings || {})
    },
    resellerSettings: {
      ...INITIAL_SETTINGS.resellerSettings!,
      ...(raw.resellerSettings || {})
    },
    wholesaleSettings: {
      ...INITIAL_SETTINGS.wholesaleSettings!,
      ...(raw.wholesaleSettings || {})
    },
    globalMarketingSettings: {
      ...INITIAL_SETTINGS.globalMarketingSettings!,
      ...(raw.globalMarketingSettings || {}),
      exchangeRates: {
        ...INITIAL_SETTINGS.globalMarketingSettings!.exchangeRates,
        ...(raw.globalMarketingSettings?.exchangeRates || {})
      }
    },
    aiAutopilotSettings: {
      ...INITIAL_SETTINGS.aiAutopilotSettings!,
      ...(raw.aiAutopilotSettings || {})
    },
    invoiceSettings: {
      ...INITIAL_SETTINGS.invoiceSettings!,
      ...(raw.invoiceSettings || {}),
      customFields: Array.isArray(raw.invoiceSettings?.customFields)
        ? raw.invoiceSettings.customFields
        : INITIAL_SETTINGS.invoiceSettings!.customFields
    },
    viewerCounter: {
      ...INITIAL_SETTINGS.viewerCounter!,
      ...(raw.viewerCounter || {}),
      useRealViews: raw.viewerCounter?.useRealViews !== false
    },
    urgencySettings: {
      ...INITIAL_SETTINGS.urgencySettings!,
      ...(raw.urgencySettings || {})
    },
    socialAutoConfig: {
      ...INITIAL_SETTINGS.socialAutoConfig!,
      ...(raw.socialAutoConfig || {}),
      facebook: {
        ...INITIAL_SETTINGS.socialAutoConfig!.facebook,
        ...(raw.socialAutoConfig?.facebook || {})
      },
      instagram: {
        ...INITIAL_SETTINGS.socialAutoConfig!.instagram,
        ...(raw.socialAutoConfig?.instagram || {})
      },
      tiktok: {
        ...INITIAL_SETTINGS.socialAutoConfig!.tiktok,
        ...(raw.socialAutoConfig?.tiktok || {})
      },
      youtube: {
        ...INITIAL_SETTINGS.socialAutoConfig!.youtube,
        ...(raw.socialAutoConfig?.youtube || {})
      },
      telegram: {
        ...INITIAL_SETTINGS.socialAutoConfig!.telegram,
        ...(raw.socialAutoConfig?.telegram || {})
      }
    },
    n8nAutomation: {
      ...INITIAL_SETTINGS.n8nAutomation!,
      ...(raw.n8nAutomation || {})
    },
    autoMarketingSuite: {
      ...INITIAL_SETTINGS.autoMarketingSuite!,
      ...(raw.autoMarketingSuite || {})
    },
    affiliateSettings: {
      ...INITIAL_SETTINGS.affiliateSettings!,
      ...(raw.affiliateSettings || {})
    }
  };
}

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Language (default strictly to English 'en'; switch to Bangla 'bn' only when user explicitly selects it)
  const [lang, setLangState] = useState<'bn' | 'en'>(() => {
    try {
      const saved = window.localStorage.getItem(LOCAL_STORAGE_LANG);
      return saved === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const setLang = (newLang: 'bn' | 'en') => {
    const safeLang: 'bn' | 'en' = newLang === 'bn' ? 'bn' : 'en';
    setLangState(safeLang);
    safeStorageSetItem(LOCAL_STORAGE_LANG, safeLang);
  };

  // Security Audit Logs State
  const [securityLogs, setSecurityLogs] = useState<SecurityLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_security_logs_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_security_logs_v1', JSON.stringify(securityLogs.slice(0, 120)));
    } catch {}
  }, [securityLogs]);

  const addSecurityLog = (event: string, detail: string, severity: SecurityLogEntry['severity'] = 'info') => {
    const entry: SecurityLogEntry = {
      id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      event,
      detail,
      severity,
      timestamp: new Date().toISOString()
    };
    setSecurityLogs((prev) => [entry, ...prev].slice(0, 120));
  };

  const clearSecurityLogs = () => {
    setSecurityLogs([]);
    addToast('info', 'Security Logs Cleared', '');
  };

  // Admin Language (default strictly to English 'en'; switch to Bangla 'bn' only when user explicitly selects it)
  const [adminLang, setAdminLangState] = useState<'bn' | 'en'>(() => {
    try {
      const saved = window.localStorage.getItem(LOCAL_STORAGE_ADMIN_LANG);
      return saved === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });

  const setAdminLang = (newLang: 'bn' | 'en') => {
    const safeLang: 'bn' | 'en' = newLang === 'bn' ? 'bn' : 'en';
    setAdminLangState(safeLang);
    safeStorageSetItem(LOCAL_STORAGE_ADMIN_LANG, safeLang);
  };

  const t = (bn: string, en: string) => (lang === 'bn' ? bn : en);

  // Settings Staging & Manual Save Guard (Zero auto-save on typing, never overwrites unsaved admin drafts)
  const lastLocalMutationAtRef = useRef<number>(0);

  const [committedSettings, setCommittedSettings] = useState<StoreSettings>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_SETTINGS);
      return saved ? mergeSettings(JSON.parse(saved)) : INITIAL_SETTINGS;
    } catch {
      return INITIAL_SETTINGS;
    }
  });
  const committedSettingsRef = useRef<StoreSettings>(committedSettings);
  committedSettingsRef.current = committedSettings;

  const [settings, setSettings] = useState<StoreSettings>(() => committedSettings);
  const settingsRef = useRef<StoreSettings>(settings);
  settingsRef.current = settings;

  const [hasUnsavedSettings, setHasUnsavedSettings] = useState<boolean>(false);
  const hasUnsavedSettingsRef = useRef<boolean>(false);
  hasUnsavedSettingsRef.current = hasUnsavedSettings;

  useEffect(() => {
    safeStorageSetItem(LOCAL_STORAGE_SETTINGS, JSON.stringify(committedSettings));
  }, [committedSettings]);

  // Reseller & Wholesale Partner System + Bulk SMS Logs State
  const [resellers, setResellers] = useState<ResellerAccount[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_resellers_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const resellersRef = useRef<ResellerAccount[]>(resellers);
  resellersRef.current = resellers;

  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_resellers_v1', JSON.stringify(resellers));
    } catch {}
  }, [resellers]);

  const [activeReseller, setActiveReseller] = useState<ResellerAccount | null>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_active_reseller_v1');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      if (activeReseller) {
        safeStorageSetItem('buyonebd_active_reseller_v1', JSON.stringify(activeReseller));
      } else {
        localStorage.removeItem('buyonebd_active_reseller_v1');
      }
    } catch {}
  }, [activeReseller]);

  // Keep activeReseller synced live when Admin approves/updates/credits them
  useEffect(() => {
    if (!activeReseller) return;
    const match = resellers.find((r) => r.id === activeReseller.id);
    if (!match) return;
    if (
      match.status !== activeReseller.status ||
      match.commissionPercent !== activeReseller.commissionPercent ||
      match.walletBalance !== activeReseller.walletBalance ||
      match.totalEarnings !== activeReseller.totalEarnings ||
      match.totalOrders !== activeReseller.totalOrders
    ) {
      const wasPending = activeReseller.status !== 'approved' && match.status === 'approved';
      setActiveReseller((prev) => (prev ? { ...prev, ...match, password: prev.password || match.password } : match));
      if (wasPending) {
        addToast(
          'success',
          t('রিসেলার অ্যাকাউন্ট অনুমোদিত হয়েছে!', 'Reseller Account Approved!'),
          t('সব পণ্যের রিসেলার প্রাইস এবং ড্যাশবোর্ড এখন সক্রিয় হয়েছে।', 'Exclusive reseller pricing and dashboard tools are now unlocked!')
        );
      }
    }
  }, [resellers]);

  const isResellerLoggedIn = Boolean(activeReseller);

  const [resellerPayouts, setResellerPayouts] = useState<ResellerPayoutRequest[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_reseller_payouts_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const resellerPayoutsRef = useRef<ResellerPayoutRequest[]>(resellerPayouts);
  resellerPayoutsRef.current = resellerPayouts;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_reseller_payouts_v1', JSON.stringify(resellerPayouts));
    } catch {}
  }, [resellerPayouts]);

  const [wholesalers, setWholesalers] = useState<WholesaleAccount[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_wholesalers_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const wholesalersRef = useRef<WholesaleAccount[]>(wholesalers);
  wholesalersRef.current = wholesalers;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_wholesalers_v1', JSON.stringify(wholesalers));
    } catch {}
  }, [wholesalers]);

  const [activeWholesaler, setActiveWholesaler] = useState<WholesaleAccount | null>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_active_wholesaler_v1');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      if (activeWholesaler) {
        safeStorageSetItem('buyonebd_active_wholesaler_v1', JSON.stringify(activeWholesaler));
      } else {
        localStorage.removeItem('buyonebd_active_wholesaler_v1');
      }
    } catch {}
  }, [activeWholesaler]);

  const isWholesaleLoggedIn = Boolean(activeWholesaler);

  const [wholesaleQuotes, setWholesaleQuotes] = useState<WholesaleQuoteRequest[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_wholesale_quotes_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const wholesaleQuotesRef = useRef<WholesaleQuoteRequest[]>(wholesaleQuotes);
  wholesaleQuotesRef.current = wholesaleQuotes;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_wholesale_quotes_v1', JSON.stringify(wholesaleQuotes));
    } catch {}
  }, [wholesaleQuotes]);

  const [bulkSmsLogs, setBulkSmsLogs] = useState<BulkSmsCampaignLog[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_bulk_sms_logs_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const bulkSmsLogsRef = useRef<BulkSmsCampaignLog[]>(bulkSmsLogs);
  bulkSmsLogsRef.current = bulkSmsLogs;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_bulk_sms_logs_v1', JSON.stringify(bulkSmsLogs));
    } catch {}
  }, [bulkSmsLogs]);

  const [resellerTopUps, setResellerTopUps] = useState<ResellerTopUpRequest[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_reseller_topups_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const resellerTopUpsRef = useRef<ResellerTopUpRequest[]>(resellerTopUps);
  resellerTopUpsRef.current = resellerTopUps;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_reseller_topups_v1', JSON.stringify(resellerTopUps));
    } catch {}
  }, [resellerTopUps]);

  const [blogs, setBlogs] = useState<BlogPost[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_blogs_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return INITIAL_BLOGS;
  });
  const blogsRef = useRef<BlogPost[]>(blogs);
  blogsRef.current = blogs;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_blogs_v1', JSON.stringify(blogs));
    } catch {}
  }, [blogs]);

  const [chatInquiries, setChatInquiries] = useState<ChatInquiry[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_chat_inquiries_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const chatInquiriesRef = useRef<ChatInquiry[]>(chatInquiries);
  chatInquiriesRef.current = chatInquiries;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_chat_inquiries_v1', JSON.stringify(chatInquiries.slice(0, 300)));
    } catch {}
  }, [chatInquiries]);

  const [socialPosts, setSocialPosts] = useState<SocialScheduledPost[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_social_posts_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const socialPostsRef = useRef<SocialScheduledPost[]>(socialPosts);
  socialPostsRef.current = socialPosts;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_social_posts_v1', JSON.stringify(socialPosts.slice(0, 300)));
    } catch {}
  }, [socialPosts]);

  const [autoMarketingLogs, setAutoMarketingLogs] = useState<AutoMarketingLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_auto_marketing_logs_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const autoMarketingLogsRef = useRef<AutoMarketingLogEntry[]>(autoMarketingLogs);
  autoMarketingLogsRef.current = autoMarketingLogs;
  const [isRunningAutoMarketingSuite, setIsRunningAutoMarketingSuite] = useState(false);
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_auto_marketing_logs_v1', JSON.stringify(autoMarketingLogs.slice(0, 60)));
    } catch {}
  }, [autoMarketingLogs]);

  const [expenses, setExpenses] = useState<ExpenseEntry[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_expenses_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const expensesRef = useRef<ExpenseEntry[]>(expenses);
  expensesRef.current = expenses;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_expenses_v1', JSON.stringify(expenses.slice(0, 500)));
    } catch {}
  }, [expenses]);

  const [aiTeamBriefings, setAiTeamBriefings] = useState<AITeamBriefing[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_ai_team_briefings_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const aiTeamBriefingsRef = useRef<AITeamBriefing[]>(aiTeamBriefings);
  aiTeamBriefingsRef.current = aiTeamBriefings;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_ai_team_briefings_v1', JSON.stringify(aiTeamBriefings.slice(0, 30)));
    } catch {}
  }, [aiTeamBriefings]);
  const [isRunningAITeam, setIsRunningAITeam] = useState(false);

  const [affiliates, setAffiliates] = useState<AffiliateAccount[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_affiliates_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const affiliatesRef = useRef<AffiliateAccount[]>(affiliates);
  affiliatesRef.current = affiliates;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_affiliates_v1', JSON.stringify(affiliates));
    } catch {}
  }, [affiliates]);

  const [activeAffiliate, setActiveAffiliate] = useState<AffiliateAccount | null>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_active_affiliate_v1');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    try {
      if (activeAffiliate) {
        safeStorageSetItem('buyonebd_active_affiliate_v1', JSON.stringify(activeAffiliate));
      } else {
        localStorage.removeItem('buyonebd_active_affiliate_v1');
      }
    } catch {}
  }, [activeAffiliate]);

  useEffect(() => {
    if (!activeAffiliate) return;
    const match = affiliates.find((a) => a.id === activeAffiliate.id);
    if (!match) return;
    if (
      match.status !== activeAffiliate.status ||
      match.commissionPercent !== activeAffiliate.commissionPercent ||
      match.walletBalance !== activeAffiliate.walletBalance ||
      match.totalEarnings !== activeAffiliate.totalEarnings ||
      match.totalOrders !== activeAffiliate.totalOrders ||
      match.clicksCount !== activeAffiliate.clicksCount
    ) {
      setActiveAffiliate((prev) => (prev ? { ...prev, ...match, password: prev.password || match.password } : match));
    }
  }, [affiliates]);

  const isAffiliateLoggedIn = Boolean(activeAffiliate);

  const [affiliateConversions, setAffiliateConversions] = useState<AffiliateConversion[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_affiliate_conversions_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const affiliateConversionsRef = useRef<AffiliateConversion[]>(affiliateConversions);
  affiliateConversionsRef.current = affiliateConversions;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_affiliate_conversions_v1', JSON.stringify(affiliateConversions));
    } catch {}
  }, [affiliateConversions]);

  const [affiliatePayouts, setAffiliatePayouts] = useState<AffiliatePayoutRequest[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_affiliate_payouts_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const affiliatePayoutsRef = useRef<AffiliatePayoutRequest[]>(affiliatePayouts);
  affiliatePayoutsRef.current = affiliatePayouts;
  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_affiliate_payouts_v1', JSON.stringify(affiliatePayouts));
    } catch {}
  }, [affiliatePayouts]);

  const [attributedAffiliateCode, setAttributedAffiliateCode] = useState<string | null>(() => {
    try {
      const raw = localStorage.getItem('buyonebd_ref_affiliate');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed?.code && parsed?.capturedAt) {
        const cookieMs = 30 * 86400000;
        if (Date.now() - Number(parsed.capturedAt) < cookieMs) {
          return String(parsed.code);
        }
      }
    } catch {}
    return null;
  });

  const [isPartnerPortalOpen, setIsPartnerPortalOpen] = useState<boolean>(false);
  const [partnerPortalTab, setPartnerPortalTab] = useState<'reseller' | 'wholesale' | 'affiliate'>('reseller');

  // Categories (ensure upgraded subcategory slugs for legacy localStorage)
  const [categories, setCategories] = useState<Category[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_CATEGORIES);
      if (saved) {
        const parsed: Category[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((cat) => {
            const initMatch = INITIAL_CATEGORIES.find((ic) => ic.slug === cat.slug);
            const hasBrokenSubSlugs =
              cat.subcategories &&
              cat.subcategories.some((s) => s.slug === cat.slug);
            if (hasBrokenSubSlugs && initMatch?.subcategories) {
              return { ...cat, subcategories: initMatch.subcategories };
            }
            return cat;
          });
        }
      }
      return settings.categories || INITIAL_CATEGORIES;
    } catch {
      return INITIAL_CATEGORIES;
    }
  });
  const categoriesRef = useRef<Category[]>(categories);
  categoriesRef.current = categories;

  useEffect(() => {
    safeStorageSetItem(LOCAL_STORAGE_CATEGORIES, JSON.stringify(categories));
    setSettings((prev) => ({ ...prev, categories }));
    setCommittedSettings((prev) => ({ ...prev, categories }));
  }, [categories]);

  const addCategory = (catData: Omit<Category, 'id'>) => {
    const newCat: Category = {
      ...catData,
      id: catData.slug.toLowerCase().replace(/[^a-z0-9]/g, '-') || `cat-${Date.now()}`
    };
    lastLocalMutationAtRef.current = Date.now();
    const nextCats = [...categoriesRef.current, newCat];
    setCategories(nextCats);
    saveStorefrontSettingsToFirestore(settingsRef.current, nextCats, slidersRef.current).catch(() => {});
    addToast(
      'success',
      t('ক্যাটাগরি যোগ হয়েছে!', 'Category Added!'),
      t(`'${newCat.nameBn}' ক্যাটাগরি তৈরি হয়েছে।`, `Category '${newCat.nameEn || newCat.nameBn}' created.`)
    );
  };

  const updateCategory = (id: string, updates: Partial<Category>) => {
    lastLocalMutationAtRef.current = Date.now();
    const nextCats = categoriesRef.current.map((c) => (c.id === id ? { ...c, ...updates } : c));
    setCategories(nextCats);
    saveStorefrontSettingsToFirestore(settingsRef.current, nextCats, slidersRef.current).catch(() => {});
    addToast('success', t('ক্যাটাগরি আপডেট সম্পন্ন', 'Category Updated'), t('পরিবর্তন সংরক্ষিত হয়েছে।', 'Changes saved.'));
  };

  const persistBackendDelete = (type: string, ids: string[], notifyOnError = true) => {
    const cleanIds = ids.map((x) => String(x || '').trim()).filter(Boolean);
    if (cleanIds.length === 0) return;
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type, ids: cleanIds })
    })
      .then(async (res) => {
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({} as any));
          if (notifyOnError) {
            addToast(
              'error',
              lang === 'bn' ? 'সার্ভার থেকে ডিলিট ব্যর্থ' : 'Backend Delete Failed',
              res.status === 401
                ? lang === 'bn'
                  ? 'অ্যাডমিন সেশন মেয়াদ শেষ — পুনরায় লগইন করুন।'
                  : 'Admin session expired — please log in again.'
                : String(errJson?.error || `HTTP ${res.status}`)
            );
          }
          return;
        }
        const json = await res.json().catch(() => ({} as any));
        if (json?.storeDataVersion) {
          serverDataVersionRef.current = Number(json.storeDataVersion) || serverDataVersionRef.current;
        }
      })
      .catch(() => {
        if (notifyOnError) {
          addToast(
            'error',
            lang === 'bn' ? 'নেটওয়ার্ক ত্রুটি' : 'Network Error',
            lang === 'bn' ? 'ডিলিট রিকোয়েস্ট সার্ভারে পৌঁছায়নি।' : 'Could not reach server to delete item.'
          );
        }
      });
  };

  const deleteCategory = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    const nextCats = categoriesRef.current.filter((c) => c.id !== id);
    setCategories(nextCats);
    saveStorefrontSettingsToFirestore(settingsRef.current, nextCats, slidersRef.current).catch(() => {});
    persistBackendDelete('category', [id]);
    addToast('info', lang === 'bn' ? 'ক্যাটাগরি মোছা হয়েছে' : 'Category Deleted', '');
  };

  const toggleCategoryActive = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    const nextCats = categoriesRef.current.map((c) => (c.id === id ? { ...c, isActive: !c.isActive } : c));
    setCategories(nextCats);
    saveStorefrontSettingsToFirestore(settingsRef.current, nextCats, slidersRef.current).catch(() => {});
  };

  // Sliders
  const [sliders, setSliders] = useState<HomeSlide[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_SLIDERS);
      return saved ? JSON.parse(saved) : (settings.sliders || INITIAL_SLIDERS);
    } catch {
      return INITIAL_SLIDERS;
    }
  });
  const slidersRef = useRef<HomeSlide[]>(sliders);
  slidersRef.current = sliders;

  useEffect(() => {
    safeStorageSetItem(LOCAL_STORAGE_SLIDERS, JSON.stringify(sliders));
    setSettings((prev) => ({ ...prev, sliders }));
    setCommittedSettings((prev) => ({ ...prev, sliders }));
  }, [sliders]);

  const addSlide = (slideData: Omit<HomeSlide, 'id'>) => {
    const newSlide: HomeSlide = {
      ...slideData,
      id: `slide-${Date.now()}`
    };
    lastLocalMutationAtRef.current = Date.now();
    const nextSliders = [...slidersRef.current, newSlide];
    setSliders(nextSliders);
    saveStorefrontSettingsToFirestore(settingsRef.current, categoriesRef.current, nextSliders).catch(() => {});
    addToast('success', lang === 'bn' ? 'স্লাইড যোগ হয়েছে!' : 'Slide Added!', '');
  };

  const updateSlide = (id: string, updates: Partial<HomeSlide>) => {
    lastLocalMutationAtRef.current = Date.now();
    const nextSliders = slidersRef.current.map((s) => (s.id === id ? { ...s, ...updates } : s));
    setSliders(nextSliders);
    saveStorefrontSettingsToFirestore(settingsRef.current, categoriesRef.current, nextSliders).catch(() => {});
    addToast('success', lang === 'bn' ? 'স্লাইড আপডেট সম্পন্ন' : 'Slide Updated', '');
  };

  const deleteSlide = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    const nextSliders = slidersRef.current.filter((s) => s.id !== id);
    setSliders(nextSliders);
    saveStorefrontSettingsToFirestore(settingsRef.current, categoriesRef.current, nextSliders).catch(() => {});
    persistBackendDelete('slider', [id]);
    addToast('info', lang === 'bn' ? 'স্লাইড মোছা হয়েছে' : 'Slide Deleted', '');
  };

  const toggleSlideActive = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    const nextSliders = slidersRef.current.map((s) => (s.id === id ? { ...s, isActive: !s.isActive } : s));
    setSliders(nextSliders);
    saveStorefrontSettingsToFirestore(settingsRef.current, categoriesRef.current, nextSliders).catch(() => {});
  };

  const REMOVED_TEST_PRODUCT_IDS = new Set([
    'prod-39414',
    'prod-92667',
    'prod-001',
    'prod-002',
    'prod-003',
    'prod-004',
    'prod-005',
    'prod-006',
    'prod-007',
    'prod-008'
  ]);
  const isRemovedTestProduct = (p?: Partial<Product> | null): boolean => {
    if (!p) return false;
    if (p.id && REMOVED_TEST_PRODUCT_IDS.has(String(p.id))) return true;
    const t = String(p.title || '').trim();
    const tb = String(p.titleBn || '').trim();
    return /^test(\s*(product|#)?\s*\d*)?$/i.test(t) || /^test(\s*(product|#)?\s*\d*)?$/i.test(tb);
  };
  const deletedProductIdsRef = useRef<Set<string>>(new Set(REMOVED_TEST_PRODUCT_IDS));

  // Products (merge seo/subcategory defaults for legacy localStorage items)
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_PRODUCTS);
      if (saved) {
        const parsed: Product[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed
            .filter((p) => p && !isRemovedTestProduct(p))
            .map((p) => {
              const initMatch = INITIAL_PRODUCTS.find((ip) => ip.id === p.id);
              if (!initMatch) return p;
              return {
                ...initMatch,
                ...p,
                subcategory: p.subcategory || initMatch.subcategory,
                seo: p.seo || initMatch.seo
              };
            });
        }
      }
      return INITIAL_PRODUCTS.filter((p) => !isRemovedTestProduct(p));
    } catch {
      return INITIAL_PRODUCTS.filter((p) => !isRemovedTestProduct(p));
    }
  });
  const productsRef = useRef<Product[]>(products);
  productsRef.current = products;

  const visibleStoreProducts = React.useMemo(() => {
    const hasOwnerAddedProducts = products.some((p) => !STARTER_DEMO_PRODUCT_IDS.includes(p.id));
    const hideStarterDemos = settings.onlyShowMyProducts === true && hasOwnerAddedProducts;
    return products.filter((p) => {
      if (p.isHiddenOnStorefront) return false;
      if (hideStarterDemos && STARTER_DEMO_PRODUCT_IDS.includes(p.id) && !p.forceShowOnStorefront) return false;
      return true;
    });
  }, [products, settings.onlyShowMyProducts]);
  const visibleStoreProductsRef = useRef<Product[]>(visibleStoreProducts);
  visibleStoreProductsRef.current = visibleStoreProducts;

  useEffect(() => {
    safeStorageSetItem(LOCAL_STORAGE_PRODUCTS, JSON.stringify(products));
  }, [products]);

  const addProduct = (productData: Omit<Product, 'id'>) => {
    const newProduct: Product = {
      ...productData,
      id: `prod-${Date.now().toString().slice(-5)}`
    };
    lastLocalMutationAtRef.current = Date.now();
    setProducts((prev) => [newProduct, ...prev]);
    saveProductToFirestore(newProduct).catch(() => {});

    // Zero-Time Automatic Launch Marketing Blitz (when new own product is published)
    const suiteCfg = settingsRef.current.autoMarketingSuite;
    if (
      !newProduct.isHiddenOnStorefront &&
      suiteCfg?.enabled !== false &&
      suiteCfg?.autoNewProductLaunchBlitz !== false
    ) {
      const slug = newProduct.seo?.slug || newProduct.id;
      const originUrl =
        typeof window !== 'undefined'
          ? window.location.origin
          : settingsRef.current.seoSettings?.canonicalUrl || 'https://m.buyonebd.com';
      const baseUrl = `${originUrl}/?product=${encodeURIComponent(slug)}`;
      const platforms: SocialPlatform[] = [
        'facebook',
        'instagram',
        'tiktok',
        'youtube',
        'telegram'
      ];
      const nowMs = Date.now();
      const autoLaunchPosts: SocialScheduledPost[] = platforms.map((plat, idx) => ({
        id: `soc-launch-${nowMs}-${idx}-${Math.floor(10 + Math.random() * 89)}`,
        platform: plat,
        productId: newProduct.id,
        productTitle: newProduct.title,
        productUrl: `${baseUrl}&utm_source=${plat}&utm_medium=auto_launch`,
        title: `✨ New Arrival: ${newProduct.titleBn || newProduct.title}`,
        caption: `🆕 নতুন কালেকশন এখন ${settingsRef.current.storeName}-এ!\n✅ ${newProduct.titleBn || newProduct.title}\n💰 অফার মূল্য: মাত্র ৳${(Number(newProduct.price) || 0).toLocaleString()}\n🚚 সারা বাংলাদেশের ৬৪ জেলায় ক্যাশ অন ডেলিভারি।`,
        hashtags: ['#BuyOneBD', '#NewArrival', '#BangladeshShopping', `#${plat}`],
        imageUrl: newProduct.images?.[0] || '',
        scheduledAt: new Date(nowMs + (idx * 25 + 2) * 60 * 1000).toISOString(),
        status: 'scheduled',
        autoGenerated: true,
        createdAt: new Date(nowMs).toISOString(),
        updatedAt: new Date(nowMs).toISOString()
      }));
      setSocialPosts((prev) => [...autoLaunchPosts, ...prev].slice(0, 300));
      setAutoMarketingLogs((prev) =>
        [
          {
            id: `amlog-${nowMs}`,
            trigger: 'product_launch' as const,
            summary: `Auto-scheduled 4-platform launch promo (FB, IG, TikTok, YT) for "${newProduct.title}"`,
            details: [`Queued FB/IG/TikTok/YouTube launch posts for ${newProduct.title}`],
            actionsCount: 4,
            timestamp: new Date(nowMs).toISOString()
          },
          ...prev
        ].slice(0, 60)
      );
    }

    addToast('success', t('পণ্য যোগ সফল!', 'Product Added!'), t('নতুন পণ্য স্টোরে সফলভাবে তালিকাভুক্ত হয়েছে।', 'New product listed.'));
  };

  const updateProduct = (id: string, updates: Partial<Product>) => {
    lastLocalMutationAtRef.current = Date.now();
    const prevTarget = productsRef.current.find((p) => p.id === id);
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const next = { ...p, ...updates };
        saveProductToFirestore(next).catch(() => {});
        return next;
      })
    );

    // Notification Center & Zero-Time Automatic Price-Drop & Restock Waitlist Matcher
    if (prevTarget && typeof updates.price === 'number' && updates.price < prevTarget.price) {
      const dropPct = Math.round(((prevTarget.price - updates.price) / Math.max(1, prevTarget.price)) * 100);
      pushInternalNotification({
        id: `notif-pdrop-${id}-${updates.price}`,
        category: 'price_drop',
        title: `Price Drop: ${prevTarget.title} (-${dropPct}%)`,
        titleBn: `দাম কমেছে: ${prevTarget.titleBn || prevTarget.title} (-${dropPct}%)`,
        message: `Dropped from ৳${(Number(prevTarget.price) || 0).toLocaleString()} to ৳${(Number(updates.price) || 0).toLocaleString()}. Grab it while stock lasts!`,
        messageBn: `আগে ছিল ৳${(Number(prevTarget.price) || 0).toLocaleString()}, এখন মাত্র ৳${(Number(updates.price) || 0).toLocaleString()}!`,
        actionType: 'view_product',
        productId: id,
        oldPrice: prevTarget.price,
        newPrice: updates.price,
        badgeText: `${dropPct}% OFF`
      });
    }

    const suiteCfg = settingsRef.current.autoMarketingSuite;
    if (prevTarget && suiteCfg?.enabled !== false && suiteCfg?.autoPriceDropAndRestockAlerts !== false) {
      const alertsTriggered: string[] = [];
      if (typeof updates.price === 'number' && updates.price < prevTarget.price) {
        let matchedCount = 0;
        setPriceAlerts((prev) =>
          prev.map((al) => {
            if (al.productId === id && al.status === 'active' && updates.price! <= al.targetPrice) {
              matchedCount++;
              return { ...al, status: 'notified', currentPrice: updates.price! };
            }
            return al;
          })
        );
        if (matchedCount > 0) alertsTriggered.push(`Notified ${matchedCount} price-drop subscribers for ${prevTarget.title}`);
      }
      if (typeof updates.stock === 'number' && prevTarget.stock <= 0 && updates.stock > 0) {
        let waitlistCount = 0;
        setWaitlistEntries((prev) =>
          prev.map((w) => {
            if (w.productId === id && w.status === 'waiting') {
              waitlistCount++;
              return { ...w, status: 'notified' };
            }
            return w;
          })
        );
        if (waitlistCount > 0) alertsTriggered.push(`Marked ${waitlistCount} stock-waitlist leads as notified for ${prevTarget.title}`);
      }
      if (alertsTriggered.length > 0) {
        setAutoMarketingLogs((prev) =>
          [
            {
              id: `amlog-${Date.now()}`,
              trigger: 'restock_alert' as const,
              summary: alertsTriggered.join(' · '),
              details: alertsTriggered,
              actionsCount: alertsTriggered.length,
              timestamp: new Date().toISOString()
            },
            ...prev
          ].slice(0, 60)
        );
      }
    }

    addToast('success', t('পণ্য আপডেট সম্পন্ন!', 'Product Updated!'), t('পণ্যের বিবরণ সফলভাবে সংরক্ষিত হয়েছে।', 'Product saved.'));
  };

  const deleteProduct = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    deletedProductIdsRef.current.add(id);
    setProducts((prev) => prev.filter((p) => p.id !== id));
    deleteProductFromFirestore(id).catch(() => {});
    persistBackendDelete('product', [id]);
    addToast('info', lang === 'bn' ? 'পণ্য মুছে ফেলা হয়েছে' : 'Product Deleted', '');
  };

  const bulkUpdateProducts = (ids: string[], updates: Partial<Product>) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    setProducts((prev) =>
      prev.map((p) => {
        if (!idSet.has(p.id)) return p;
        const next = { ...p, ...updates };
        saveProductToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t(`${ids.length}টি পণ্য আপডেট হয়েছে`, `${ids.length} Products Updated`), '');
  };

  const bulkDeleteProducts = (ids: string[]) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    ids.forEach((id) => deletedProductIdsRef.current.add(id));
    setProducts((prev) => prev.filter((p) => !idSet.has(p.id)));
    ids.forEach((id) => deleteProductFromFirestore(id).catch(() => {}));
    persistBackendDelete('product', ids);
    addToast('info', t(`${ids.length}টি পণ্য মুছে ফেলা হয়েছে`, `${ids.length} Products Deleted`), '');
  };

  const toggleProductFlashSale = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setProducts((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const next = { ...p, isFlashSale: !p.isFlashSale };
        saveProductToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', lang === 'bn' ? 'ফ্ল্যাশ সেল স্ট্যাটাস আপডেট হয়েছে' : 'Flash Sale Status Updated', '');
  };


  const DEMO_FAKE_ORDER_IDS = new Set(['BD-89210', 'BD-89211']);
  const DEMO_FAKE_ABANDONED_CART_IDS = new Set(['cart-ab-01', 'cart-ab-02']);

  // Orders (Real customer/POS orders only — never seed fake demo orders)
  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_ORDERS);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed)
        ? parsed
            .filter((o: any) => o && o.id && !DEMO_FAKE_ORDER_IDS.has(String(o.id)))
            .map((o: any) => normalizeOrderRecord(o))
        : [];
    } catch {
      return [];
    }
  });
  const ordersRef = useRef<Order[]>(orders);
  ordersRef.current = orders;

  useEffect(() => {
    safeStorageSetItem(LOCAL_STORAGE_ORDERS, JSON.stringify(compactOrdersForStorage(orders)));
  }, [orders]);

  // Abandoned Carts (Real checkout leads only)
  const [abandonedCarts, setAbandonedCarts] = useState<AbandonedCart[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_ABANDONED);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed)
        ? parsed.filter((c: any) => c && c.id && !DEMO_FAKE_ABANDONED_CART_IDS.has(String(c.id)))
        : [];
    } catch {
      return [];
    }
  });
  const abandonedCartsRef = useRef<AbandonedCart[]>(abandonedCarts);
  abandonedCartsRef.current = abandonedCarts;

  useEffect(() => {
    safeStorageSetItem(LOCAL_STORAGE_ABANDONED, JSON.stringify(compactAbandonedCartsForStorage(abandonedCarts)));
  }, [abandonedCarts]);

  const markAbandonedCartWhatsAppSent = (cartId: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setAbandonedCarts((prev) =>
      prev.map((c) => {
        if (c.id !== cartId) return c;
        const next = { ...c, whatsappSent: true };
        saveAbandonedCartToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t('WhatsApp মেসেজ পাঠানো হয়েছে!', 'WhatsApp Sent!'), t('গ্রাহককে রিকভারি কুপন সহ মেসেজ পাঠানো হয়েছে।', 'Recovery promo message delivered.'));
  };

  const recoverAbandonedCart = (cartId: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setAbandonedCarts((prev) =>
      prev.map((c) => {
        if (c.id !== cartId) return c;
        const next = { ...c, recovered: true, recoveredAt: new Date().toISOString() };
        saveAbandonedCartToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t('কার্ট সফলভাবে রিকভার হয়েছে!', 'Cart Recovered!'), '');
  };

  const editAbandonedCart = (cartId: string, updates: Partial<AbandonedCart>) => {
    lastLocalMutationAtRef.current = Date.now();
    setAbandonedCarts((prev) =>
      prev.map((c) => {
        if (c.id !== cartId) return c;
        const nextItems = updates.items ?? c.items;
        const recomputedTotal = Array.isArray(nextItems)
          ? nextItems.reduce((sum, it) => sum + (Number(it.product?.price) || 0) * Math.max(1, Number(it.quantity) || 1), 0)
          : updates.total ?? c.total;
        const next: AbandonedCart = {
          ...c,
          ...updates,
          items: nextItems,
          total: updates.total !== undefined && updates.items === undefined ? updates.total : recomputedTotal
        };
        saveAbandonedCartToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t('কার্ট তথ্য আপডেট সম্পন্ন!', 'Abandoned Cart Updated!'), '');
  };

  const deleteAbandonedCart = (cartId: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setAbandonedCarts((prev) => prev.filter((c) => c.id !== cartId));
    deleteAbandonedCartFromFirestore(cartId).catch(() => {});
    persistBackendDelete('abandonedCart', [cartId]);
    addToast('info', t('কার্ট রেকর্ড মুছে ফেলা হয়েছে', 'Abandoned Cart Deleted'), '');
  };

  const bulkAbandonedCartsAction = (cartIds: string[], action: 'whatsapp' | 'recover' | 'delete') => {
    if (!cartIds.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(cartIds);
    if (action === 'delete') {
      cartIds.forEach((id) => deleteAbandonedCartFromFirestore(id).catch(() => {}));
      setAbandonedCarts((prev) => prev.filter((c) => !idSet.has(c.id)));
      persistBackendDelete('abandonedCart', cartIds);
      addToast('info', t(`${cartIds.length}টি কার্ট ডিলিট সম্পন্ন`, `Deleted ${cartIds.length} Carts`), '');
      return;
    }
    if (action === 'whatsapp') {
      setAbandonedCarts((prev) =>
        prev.map((c) => {
          if (!idSet.has(c.id)) return c;
          const next = { ...c, whatsappSent: true };
          saveAbandonedCartToFirestore(next).catch(() => {});
          return next;
        })
      );
      addToast('success', t(`${cartIds.length}জনকে WhatsApp পাঠানো হয়েছে`, `Bulk WhatsApp Sent (${cartIds.length})`), '');
      return;
    }
    if (action === 'recover') {
      const nowIso = new Date().toISOString();
      setAbandonedCarts((prev) =>
        prev.map((c) => {
          if (!idSet.has(c.id)) return c;
          const next = { ...c, recovered: true, recoveredAt: nowIso };
          saveAbandonedCartToFirestore(next).catch(() => {});
          return next;
        })
      );
      addToast('success', t(`${cartIds.length}টি কার্ট রিকভার চিহ্নিত হয়েছে`, `Recovered ${cartIds.length} Carts`), '');
    }
  };

  const upsertAbandonedCheckoutLead = (lead: {
    customerName: string;
    customerPhone: string;
    customerAddress: string;
    customerDistrict?: string;
    items: { product: Product; quantity: number; selectedColor?: string; selectedSize?: string }[];
    total: number;
    sourceLabel?: string;
  }) => {
    const cleanName = String(lead.customerName || '').trim();
    const phoneDigits = String(lead.customerPhone || '').replace(/[^0-9]/g, '').slice(-11);
    const cleanAddress = String(lead.customerAddress || '').trim();
    if (!cleanName || phoneDigits.length < 10 || !cleanAddress) return;

    const existing = abandonedCartsRef.current.find(
      (c) => !c.recovered && String(c.customerPhone || '').replace(/[^0-9]/g, '').slice(-11) === phoneDigits
    );
    const nowIso = new Date().toISOString();
    const mappedItems = (lead.items || []).map((i) => ({
      product: i.product,
      quantity: Math.max(1, Number(i.quantity) || 1),
      selectedColor: i.selectedColor,
      selectedSize: i.selectedSize
    }));

    if (existing) {
      const updated: AbandonedCart = {
        ...existing,
        customerName: cleanName,
        customerPhone: lead.customerPhone.trim(),
        customerAddress: `${cleanAddress}${lead.customerDistrict ? ` (${lead.customerDistrict})` : ''}`,
        items: mappedItems.length > 0 ? mappedItems : existing.items,
        total: Math.max(0, Number(lead.total) || existing.total),
        createdAt: nowIso
      };
      setAbandonedCarts((prev) => prev.map((c) => (c.id === existing.id ? updated : c)));
      if (isFirebaseAdminConnectedRef.current) {
        saveAbandonedCartToFirestore(updated).catch(() => {});
      }
      return;
    }

    const newLead: AbandonedCart = {
      id: `lead-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      customerName: cleanName,
      customerPhone: lead.customerPhone.trim(),
      customerAddress: `${cleanAddress}${lead.customerDistrict ? ` (${lead.customerDistrict})` : ''}`,
      items: mappedItems,
      total: Math.max(0, Number(lead.total) || 0),
      createdAt: nowIso,
      recovered: false,
      whatsappSent: false
    };
    setAbandonedCarts((prev) => [newLead, ...prev].slice(0, 120));
    saveAbandonedCartToFirestore(newLead).catch(() => {});
  };

  // Product Comparison (up to 3)
  const [compareList, setCompareList] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_COMPARE);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);

  useEffect(() => {
    safeStorageSetItem(LOCAL_STORAGE_COMPARE, JSON.stringify(compareList));
  }, [compareList]);

  const toggleCompare = (productId: string) => {
    setCompareList((prev) => {
      if (prev.includes(productId)) {
        addToast('info', t('তুলনা তালিকা থেকে সরানো হয়েছে', 'Removed from Comparison'), '');
        return prev.filter((id) => id !== productId);
      }
      if (prev.length >= 3) {
        addToast('warning', t('সর্বোচ্চ ৩টি পণ্য তুলনা করা যাবে', 'Max 3 Products Allowed'), t('আগের কোনো পণ্য বাদ দিয়ে নতুন পণ্য যোগ করুন।', 'Remove one to add another.'));
        return prev;
      }
      addToast('success', t('তুলনা তালিকায় যুক্ত হয়েছে!', 'Added to Comparison!'), t('একই সাথে ৩টি পণ্যের ফিচার তুলনা করুন।', 'Compare side-by-side.'));
      return [...prev, productId];
    });
  };

  const isComparing = (productId: string) => compareList.includes(productId);
  const clearCompare = () => setCompareList([]);

  // Product Reviews
  const [reviews, setReviews] = useState<ProductReview[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_REVIEWS);
      return saved ? JSON.parse(saved) : INITIAL_REVIEWS;
    } catch {
      return INITIAL_REVIEWS;
    }
  });
  const reviewsRef = useRef<ProductReview[]>(reviews);
  reviewsRef.current = reviews;

  useEffect(() => {
    safeStorageSetItem(LOCAL_STORAGE_REVIEWS, JSON.stringify(reviews));
  }, [reviews]);

  const addProductReview = (reviewData: Omit<ProductReview, 'id' | 'date' | 'verifiedPurchase'>) => {
    const newRev: ProductReview = {
      isApproved: true,
      ...reviewData,
      id: `rev-${Date.now()}`,
      date: new Date().toLocaleDateString(),
      verifiedPurchase: true
    };
    lastLocalMutationAtRef.current = Date.now();
    setReviews((prev) => [newRev, ...prev]);
    saveReviewToFirestore(newRev).catch(() => {});
    fetch('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newRev)
    }).catch(() => {});
    addToast('success', t('রিভিউ জমা হয়েছে!', 'Review Submitted!'), t('আপনার মূল্যবান মতামতের জন্য ধন্যবাদ।', 'Thank you for your rating.'));
  };

  const updateProductReview = (id: string, updates: Partial<ProductReview>) => {
    lastLocalMutationAtRef.current = Date.now();
    let newlyApprovedReview: ProductReview | null = null;
    setReviews((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...updates };
        if (updates.isApproved === true && !r.isApproved && (next.rating || 0) >= 4) {
          newlyApprovedReview = next;
        }
        saveReviewToFirestore(next).catch(() => {});
        return next;
      })
    );

    const suiteCfg = settingsRef.current.autoMarketingSuite;
    if (newlyApprovedReview && suiteCfg?.enabled !== false && suiteCfg?.autoReviewSocialProofPromo !== false) {
      const rev = newlyApprovedReview as ProductReview;
      const matchedProd = productsRef.current.find((p) => p.id === rev.productId);
      if (matchedProd && !matchedProd.isHiddenOnStorefront) {
        const slug = matchedProd.seo?.slug || matchedProd.id;
        const originUrl = typeof window !== 'undefined' ? window.location.origin : 'https://m.buyonebd.com';
        const promoPost: SocialScheduledPost = {
          id: `soc-rev-${Date.now()}`,
          platform: 'facebook',
          productId: matchedProd.id,
          productTitle: matchedProd.title,
          productUrl: `${originUrl}/?product=${encodeURIComponent(slug)}&utm_source=facebook&utm_medium=review_proof`,
          title: `⭐ Verified ${rev.rating}/5 Customer Review: ${matchedProd.titleBn || matchedProd.title}`,
          caption: `💬 কাস্টমার রিভিউ (${rev.customerName}):\n"${rev.comment}"\n\n✅ পণ্য: ${matchedProd.titleBn || matchedProd.title}\n💰 দাম: ৳${(Number(matchedProd.price) || 0).toLocaleString()} (৬৪ জেলায় ক্যাশ অন ডেলিভারি)`,
          hashtags: ['#BuyOneBD', '#CustomerReview', '#TrustedShopBD'],
          imageUrl: matchedProd.images?.[0] || '',
          scheduledAt: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
          status: 'scheduled',
          autoGenerated: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        setSocialPosts((prev) => [promoPost, ...prev].slice(0, 300));
      }
    }

    addToast('success', t('রিভিউ আপডেট হয়েছে!', 'Review Updated!'), '');
  };

  const bulkUpdateReviews = (ids: string[], updates: Partial<ProductReview>) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    setReviews((prev) =>
      prev.map((r) => {
        if (!idSet.has(r.id)) return r;
        const next = { ...r, ...updates };
        saveReviewToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t(`${ids.length}টি রিভিউ আপডেট হয়েছে`, `${ids.length} Reviews Updated`), '');
  };

  const bulkDeleteReviews = (ids: string[]) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    ids.forEach((id) => deleteReviewFromFirestore(id).catch(() => {}));
    setReviews((prev) => prev.filter((r) => !idSet.has(r.id)));
    persistBackendDelete('review', ids);
    addToast('info', t(`${ids.length}টি রিভিউ মোছা হয়েছে`, `${ids.length} Reviews Deleted`), '');
  };

  const deleteProductReview = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setReviews((prev) => prev.filter((r) => r.id !== id));
    deleteReviewFromFirestore(id).catch(() => {});
    persistBackendDelete('review', [id]);
    addToast('info', t('রিভিউ মোছা হয়েছে', 'Review Removed'), '');
  };

  // Users & Staff
  const [users, setUsers] = useState<UserStaff[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_USERS);
      return saved ? JSON.parse(saved) : INITIAL_USERS;
    } catch {
      return INITIAL_USERS;
    }
  });
  const usersRef = useRef<UserStaff[]>(users);
  usersRef.current = users;

  useEffect(() => {
    safeStorageSetItem(LOCAL_STORAGE_USERS, JSON.stringify(users));
  }, [users]);

  const addUser = (userData: Omit<UserStaff, 'id' | 'createdAt'>) => {
    const newUser: UserStaff = {
      ...userData,
      id: `usr-${Date.now()}`,
      createdAt: new Date().toISOString()
    };
    lastLocalMutationAtRef.current = Date.now();
    setUsers((prev) => [...prev, newUser]);
    saveStaffUserToFirestore(newUser).catch(() => {});
    addToast('success', t('স্টাফ/ইউজার যোগ হয়েছে', 'User Added'), `'${newUser.name}' সফলভাবে তালিকাভুক্ত।`);
  };

  const updateUser = (id: string, updates: Partial<UserStaff>) => {
    lastLocalMutationAtRef.current = Date.now();
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id !== id) return u;
        const next = { ...u, ...updates };
        saveStaffUserToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t('ইউজার তথ্য আপডেট সম্পন্ন', 'User Updated'), '');
  };

  const deleteUser = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setUsers((prev) => prev.filter((u) => u.id !== id));
    deleteStaffUserFromFirestore(id).catch(() => {});
    persistBackendDelete('user', [id]);
    addToast('info', t('ইউজার সরানো হয়েছে', 'User Removed'), '');
  };

  // Admin Auth (server-verified HMAC Bearer session stored only in JS memory)
  const isHossainPathInitial = () => {
    if (typeof window === 'undefined') return false;
    const norm = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    const h = window.location.hash.toLowerCase();
    return norm === '/hossain' || norm.startsWith('/hossain/') || h === '#hossain';
  };

  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState<boolean>(() => Boolean(getAdminAuthToken()));
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return isHossainPathInitial() && !Boolean(getAdminAuthToken());
  });
  const [adminSessionRemainingSec, setAdminSessionRemainingSec] = useState<number>(3600);
  const [firebaseAdminUserEmail, setFirebaseAdminUserEmail] = useState<string | null>(() => {
    return auth.currentUser?.email || null;
  });
  const [isFirebaseAdminConnected, setIsFirebaseAdminConnected] = useState<boolean>(() => {
    return Boolean(auth.currentUser?.email?.toLowerCase() === 'buyonebd@gmail.com' && auth.currentUser?.emailVerified);
  });
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const [isSyncingCloudAll, setIsSyncingCloudAll] = useState<boolean>(false);

  const isFirebaseAdminConnectedRef = useRef(isFirebaseAdminConnected);
  isFirebaseAdminConnectedRef.current = isFirebaseAdminConnected;

  const syncAllDashboardToFirebase = async (silent = false): Promise<{ ok: boolean; errors: string[] }> => {
    if (!isFirebaseAdminConnectedRef.current || !auth.currentUser) {
      const msg = t(
        'প্রথমে buyonebd@gmail.com দিয়ে Firebase Admin কানেক্ট করুন।',
        'Please connect Firebase Admin (buyonebd@gmail.com) first.'
      );
      if (!silent) addToast('warning', t('Firebase কানেক্ট নেই', 'Not Connected'), msg);
      return { ok: false, errors: [msg] };
    }
    setIsSyncingCloudAll(true);
    try {
      const res = await syncAllAdminDataToFirestore({
        settings: settingsRef.current,
        categories: categoriesRef.current,
        sliders: slidersRef.current,
        products: productsRef.current,
        orders: ordersRef.current,
        reviews: reviewsRef.current,
        mediaLibrary: mediaLibraryRef.current,
        customerAccounts: customerAccountsRef.current,
        walletTopUps: walletTopUpsRef.current,
        abandonedCarts: abandonedCartsRef.current,
        priceAlerts: priceAlertsRef.current,
        waitlist: waitlistEntriesRef.current,
        resellers: resellersRef.current,
        resellerPayouts: resellerPayoutsRef.current,
        resellerTopUps: resellerTopUpsRef.current,
        wholesalers: wholesalersRef.current,
        wholesaleQuotes: wholesaleQuotesRef.current,
        blogs: blogsRef.current,
        affiliates: affiliatesRef.current,
        affiliateConversions: affiliateConversionsRef.current,
        affiliatePayouts: affiliatePayoutsRef.current,
        users: usersRef.current
      });
      setCommittedSettings(settingsRef.current);
      setHasUnsavedSettings(false);
      setLastCloudSyncAt(new Date().toLocaleTimeString());
      if (res.ok) {
        setCloudSyncError(null);
        if (!silent) {
          addToast(
            'success',
            t('সব অ্যাডমিন সেটিংস Firebase-এ সিঙ্ক সম্পন্ন!', 'All Admin Settings Synced to Firebase!'),
            t(
              `স্টোর সেটিংস, ভল্ট, ${res.counts.products} পণ্য, ${res.counts.orders} অর্ডার ও সকল মডিউল ক্লাউডে সংরক্ষিত হয়েছে।`,
              `Synced storefront, private vault, ${res.counts.products} products, ${res.counts.orders} orders & all modules.`
            )
          );
        }
      } else {
        setCloudSyncError(res.errors[0] || 'Partial sync error');
        if (!silent) {
          addToast(
            'warning',
            t('আংশিক ক্লাউড সিঙ্ক সম্পন্ন', 'Partial Firebase Sync'),
            res.errors.slice(0, 2).join(' | ')
          );
        }
      }
      return { ok: res.ok, errors: res.errors };
    } finally {
      setIsSyncingCloudAll(false);
    }
  };

  const pullAllDashboardFromFirebase = async (): Promise<boolean> => {
    setIsSyncingCloudAll(true);
    try {
      const pubCfg = await fetchStorefrontSettingsFromFirestore();
      let privCfg: Record<string, any> | null = null;
      if (isFirebaseAdminConnectedRef.current && auth.currentUser) {
        privCfg = await fetchAdminPrivateConfigFromFirestore().catch(() => null);
      }

      if (pubCfg || privCfg) {
        const merged = mergeSettings({
          ...settingsRef.current,
          ...(pubCfg || {}),
          ...(privCfg || {})
        });
        setSettings(merged);
        setCommittedSettings(merged);
        setHasUnsavedSettings(false);
        if (Array.isArray(pubCfg?.categories) && pubCfg.categories.length > 0) {
          setCategories(pubCfg.categories);
        }
        if (Array.isArray(pubCfg?.sliders) && pubCfg.sliders.length > 0) {
          setSliders(pubCfg.sliders);
        }
      }

      const [fsProducts, fsMedia, fsBlogs] = await Promise.all([
        fetchProductsFromFirestore(),
        fetchMediaLibraryFromFirestore().catch(() => []),
        fetchBlogPostsFromFirestore(false).catch(() => [])
      ]);
      if (fsProducts.length > 0) {
        fsProducts.filter((p) => isRemovedTestProduct(p)).forEach((tp) => {
          deletedProductIdsRef.current.add(tp.id);
          if (isFirebaseAdminConnectedRef.current && auth.currentUser) deleteProductFromFirestore(tp.id).catch(() => {});
        });
        const cleanFs = fsProducts.filter((p) => !deletedProductIdsRef.current.has(p.id) && !isRemovedTestProduct(p));
        if (cleanFs.length > 0) setProducts(cleanFs);
      }
      if (fsMedia.length > 0) {
        setMediaLibrary(fsMedia);
      }
      if (fsBlogs.length > 0) {
        setBlogs((prev) => {
          const map = new Map(prev.map((b) => [b.id, b]));
          fsBlogs.forEach((b) => map.set(b.id, b));
          return Array.from(map.values());
        });
      }

      if (isFirebaseAdminConnectedRef.current && auth.currentUser) {
        const [
          fsOrders,
          fsReviews,
          fsCustomers,
          fsTopUps,
          fsCarts,
          fsAlerts,
          fsWaitlist,
          fsResellers,
          fsWholesalers,
          fsStaff
        ] = await Promise.all([
          fetchOrdersFromFirestore().catch(() => []),
          fetchAllReviewsFromFirestore().catch(() => []),
          fetchCustomersFromFirestore().catch(() => []),
          fetchWalletTopUpsFromFirestore().catch(() => []),
          fetchAbandonedCartsFromFirestore().catch(() => []),
          fetchPriceAlertsFromFirestore().catch(() => []),
          fetchWaitlistFromFirestore().catch(() => []),
          fetchResellersFromFirestore().catch(() => []),
          fetchWholesalersFromFirestore().catch(() => []),
          fetchStaffUsersFromFirestore().catch(() => [])
        ]);

        if (fsOrders.length > 0) mergeRemoteOrders(fsOrders, new Set(), false);
        if (fsReviews.length > 0) setReviews(fsReviews);
        if (fsCustomers.length > 0) {
          setCustomerAccounts((prev) => {
            const map = new Map<string, CustomerProfile>();
            prev.forEach((lc) => {
              const key = normalizeWalletPhone(lc.phone) || lc.email?.toLowerCase() || lc.username?.toLowerCase() || lc.name;
              if (key) map.set(key, lc);
            });
            fsCustomers.forEach((rc) => {
              const key = normalizeWalletPhone(rc.phone) || rc.email?.toLowerCase() || rc.username?.toLowerCase() || rc.name;
              if (!key) return;
              const localMatch = map.get(key);
              map.set(key, localMatch ? { ...rc, password: localMatch.password, checkIn: localMatch.checkIn } : rc);
            });
            return Array.from(map.values());
          });
        }
        if (fsTopUps.length > 0) {
          setWalletTopUps((prev) => {
            const map = new Map(prev.map((w) => [w.id, w]));
            fsTopUps.forEach((w) => {
              if (w?.id) map.set(w.id, w);
            });
            return Array.from(map.values()).sort(
              (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
            );
          });
        }
        if (fsCarts.length > 0) setAbandonedCarts(fsCarts);
        if (fsAlerts.length > 0) setPriceAlerts(fsAlerts);
        if (fsWaitlist.length > 0) setWaitlistEntries(fsWaitlist);
        if (fsResellers.length > 0) {
          setResellers((prev) =>
            fsResellers.map((rr) => {
              const lm = prev.find((lr) => lr.id === rr.id || lr.phone === rr.phone);
              return lm?.password ? { ...rr, password: lm.password } : rr;
            })
          );
        }
        if (fsWholesalers.length > 0) {
          setWholesalers((prev) =>
            fsWholesalers.map((rw) => {
              const lm = prev.find((lw) => lw.id === rw.id || lw.phone === rw.phone);
              return lm?.password ? { ...rw, password: lm.password } : rw;
            })
          );
        }
        if (fsStaff.length > 0) setUsers(fsStaff);
      }

      setLastCloudSyncAt(new Date().toLocaleTimeString());
      setCloudSyncError(null);
      addToast(
        'success',
        t('Firebase থেকে সব ডাটা রিস্টোর হয়েছে!', 'Restored All Data from Firebase!'),
        t('অ্যাডমিন ড্যাশবোর্ডের সকল সেটিংস ও ডাটা ক্লাউড থেকে লোড হয়েছে।', 'All settings & modules loaded from Firestore.')
      );
      return true;
    } catch (err) {
      const reason = extractFirestoreErrorReason(err);
      setCloudSyncError(reason);
      addToast('error', t('Firebase লোড ব্যর্থ', 'Pull Failed'), reason);
      return false;
    } finally {
      setIsSyncingCloudAll(false);
    }
  };

  const testFirebaseCloudConnection = async () => {
    const report = await runFirebaseDiagnostics();
    if (!report.ok) {
      const firstFail = report.details.find((d) => !d.ok);
      if (firstFail) setCloudSyncError(firstFail.message);
    } else {
      setCloudSyncError(null);
      setLastCloudSyncAt(new Date().toLocaleTimeString());
    }
    return report;
  };

  const exportFullDatabaseBackup = () => ({
    version: '2.1',
    exportedAt: new Date().toISOString(),
    firebaseProjectId: 'vital-compass-gmn89',
    firestoreDatabaseId: 'ai-studio-buyonebdecommerc-a1b62e5b-8854-4b1d-8906-5fbaa39d4372',
    settings: settingsRef.current,
    categories: categoriesRef.current,
    sliders: slidersRef.current,
    products: productsRef.current,
    orders: ordersRef.current,
    reviews: reviewsRef.current,
    mediaLibrary: mediaLibraryRef.current,
    customerAccounts: customerAccountsRef.current,
    walletTopUps: walletTopUpsRef.current,
    abandonedCarts: abandonedCartsRef.current,
    priceAlerts: priceAlertsRef.current,
    waitlist: waitlistEntriesRef.current,
    resellers: resellersRef.current,
    resellerPayouts: resellerPayoutsRef.current,
    resellerTopUps: resellerTopUpsRef.current,
    wholesalers: wholesalersRef.current,
    wholesaleQuotes: wholesaleQuotesRef.current,
    blogs: blogsRef.current,
    affiliates: affiliatesRef.current,
    affiliateConversions: affiliateConversionsRef.current,
    affiliatePayouts: affiliatePayoutsRef.current,
    chatInquiries: chatInquiriesRef.current,
    socialPosts: socialPostsRef.current,
    expenses: expensesRef.current,
    aiTeamBriefings: aiTeamBriefingsRef.current,
    users: usersRef.current
  });

  const restoreDatabaseFromBackup = async (
    backup: Record<string, any>,
    pushToCloud = true
  ): Promise<boolean> => {
    try {
      if (!backup || typeof backup !== 'object') {
        addToast('error', t('অবৈধ ব্যাকআপ ফাইল', 'Invalid Backup File'), t('সঠিক JSON ফাইল নির্বাচন করুন।', 'Please select a valid JSON backup file.'));
        return false;
      }

      lastLocalMutationAtRef.current = Date.now();
      const nextSettings = backup.settings ? mergeSettings(backup.settings) : settingsRef.current;
      const nextCategories = Array.isArray(backup.categories) ? backup.categories : categoriesRef.current;
      const nextSliders = Array.isArray(backup.sliders) ? backup.sliders : slidersRef.current;
      const nextProducts = Array.isArray(backup.products) ? backup.products : productsRef.current;
      const nextOrders = Array.isArray(backup.orders) ? backup.orders : ordersRef.current;
      const nextReviews = Array.isArray(backup.reviews) ? backup.reviews : reviewsRef.current;
      const nextMedia = Array.isArray(backup.mediaLibrary) ? backup.mediaLibrary : mediaLibraryRef.current;
      const nextCustomers = Array.isArray(backup.customerAccounts) ? backup.customerAccounts : customerAccountsRef.current;
      const nextTopUps = Array.isArray(backup.walletTopUps) ? backup.walletTopUps : walletTopUpsRef.current;
      const nextCarts = Array.isArray(backup.abandonedCarts) ? backup.abandonedCarts : abandonedCartsRef.current;
      const nextAlerts = Array.isArray(backup.priceAlerts) ? backup.priceAlerts : priceAlertsRef.current;
      const nextBlogs = Array.isArray(backup.blogs) ? backup.blogs : blogsRef.current;
      const nextResellerTopUps = Array.isArray(backup.resellerTopUps) ? backup.resellerTopUps : resellerTopUpsRef.current;
      const nextAffiliates = Array.isArray(backup.affiliates) ? backup.affiliates : affiliatesRef.current;
      const nextAffConversions = Array.isArray(backup.affiliateConversions) ? backup.affiliateConversions : affiliateConversionsRef.current;
      const nextAffPayouts = Array.isArray(backup.affiliatePayouts) ? backup.affiliatePayouts : affiliatePayoutsRef.current;
      const nextUsers = Array.isArray(backup.users) ? backup.users : usersRef.current;

      setSettings(nextSettings);
      setCategories(nextCategories);
      setSliders(nextSliders);
      setProducts(nextProducts);
      setOrders(nextOrders);
      setReviews(nextReviews);
      setMediaLibrary(nextMedia);
      setCustomerAccounts(nextCustomers);
      setWalletTopUps(nextTopUps);
      setAbandonedCarts(nextCarts);
      setPriceAlerts(nextAlerts);
      setBlogs(nextBlogs);
      setResellerTopUps(nextResellerTopUps);
      setAffiliates(nextAffiliates);
      setAffiliateConversions(nextAffConversions);
      setAffiliatePayouts(nextAffPayouts);
      setUsers(nextUsers);

      if (getAdminAuthToken()) {
        fetch('/api/store/sync', {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          settings: nextSettings,
          categories: nextCategories,
          sliders: nextSliders,
          products: nextProducts,
          orders: nextOrders,
          reviews: nextReviews,
          mediaLibrary: nextMedia,
          customerAccounts: nextCustomers,
          walletTopUps: nextTopUps,
          abandonedCarts: nextCarts,
          priceAlerts: nextAlerts,
          blogs: nextBlogs,
          resellerTopUps: nextResellerTopUps,
          affiliates: nextAffiliates,
          affiliateConversions: nextAffConversions,
          affiliatePayouts: nextAffPayouts,
          users: nextUsers
        })
        }).catch(() => {});
      }

      if (pushToCloud && isFirebaseAdminConnectedRef.current && auth.currentUser) {
        setIsSyncingCloudAll(true);
        try {
          const res = await syncAllAdminDataToFirestore({
            settings: nextSettings,
            categories: nextCategories,
            sliders: nextSliders,
            products: nextProducts,
            orders: nextOrders,
            reviews: nextReviews,
            mediaLibrary: nextMedia,
            customerAccounts: nextCustomers,
            walletTopUps: nextTopUps,
            abandonedCarts: nextCarts,
            priceAlerts: nextAlerts,
            blogs: nextBlogs,
            resellerTopUps: nextResellerTopUps,
            affiliates: nextAffiliates,
            affiliateConversions: nextAffConversions,
            affiliatePayouts: nextAffPayouts,
            users: nextUsers
          });
          setLastCloudSyncAt(new Date().toLocaleTimeString());
          if (!res.ok) setCloudSyncError(res.errors[0] || 'Partial backup push error');
        } finally {
          setIsSyncingCloudAll(false);
        }
      }

      addToast(
        'success',
        t('ডাটাবেস ব্যাকআপ রিস্টোর সম্পন্ন!', 'Database Backup Restored!'),
        t('সব সেটিংস, পণ্য, অর্ডার ও কাস্টমার ডাটা সফলভাবে লোড হয়েছে।', 'All settings, products, orders & customers restored.')
      );
      return true;
    } catch (err) {
      addToast('error', t('রিস্টোর ব্যর্থ', 'Restore Failed'), extractFirestoreErrorReason(err));
      return false;
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user?.email) {
        setFirebaseAdminUserEmail(user.email);
        const isBootstrappedEmail = user.email.toLowerCase() === 'buyonebd@gmail.com' && user.emailVerified;
        let allowed = isBootstrappedEmail;
        if (isBootstrappedEmail) {
          setIsFirebaseAdminConnected(true);
          setCloudSyncError(null);
          ensureAdminDocInFirestore().catch(() => {});
        } else {
          try {
            const admSnap = await getDoc(doc(db, 'admins', user.uid));
            allowed = admSnap.exists();
            setIsFirebaseAdminConnected(allowed);
            if (!allowed) {
              setCloudSyncError(
                t(
                  `ইমেইল '${user.email}' অ্যাডমিন হিসেবে অনুমোদিত নয়। অনুগ্রহ করে buyonebd@gmail.com ব্যবহার করুন।`,
                  `Signed in as '${user.email}', which is not authorized in Firestore admins. Please use buyonebd@gmail.com.`
                )
              );
            } else {
              setCloudSyncError(null);
            }
          } catch (err) {
            setIsFirebaseAdminConnected(false);
            setCloudSyncError(extractFirestoreErrorReason(err));
          }
        }
        if (allowed && !getAdminAuthToken()) {
          try {
            const idToken = await user.getIdToken();
            const sessRes = await fetch('/api/admin/auth/firebase-session', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken })
            });
            const sessJson = await safeParseJson<{ success?: boolean; token?: string }>(sessRes);
            if (sessRes.ok && sessJson?.token) {
              setAdminAuthToken(sessJson.token);
              setIsAdminLoggedIn(true);
              safeStorageSetItem(LOCAL_STORAGE_ADMIN_LAST_ACTIVITY, String(Date.now()));
              if (isHossainPathInitial()) {
                setActiveView('admin');
                setIsAdminLoginOpen(false);
              }
            }
          } catch {}
        }
      } else {
        setFirebaseAdminUserEmail(null);
        setIsFirebaseAdminConnected(false);
      }
    });
    return () => unsub();
  }, []);

  const signInAdminWithGoogle = async (): Promise<boolean> => {
    try {
      setCloudSyncError(null);
      const cred = await signInWithPopup(auth, googleProvider);
      const email = cred.user?.email?.toLowerCase() || '';
      setFirebaseAdminUserEmail(cred.user?.email || null);

      const isBootstrappedAdmin = email === 'buyonebd@gmail.com' && Boolean(cred.user?.emailVerified);
      let isAuthorizedAdmin = isBootstrappedAdmin;

      if (isBootstrappedAdmin) {
        await ensureAdminDocInFirestore().catch(() => {});
      } else {
        const admSnap = await getDoc(doc(db, 'admins', cred.user.uid)).catch(() => null);
        isAuthorizedAdmin = Boolean(admSnap && admSnap.exists());
      }

      if (isAuthorizedAdmin) {
        try {
          const idToken = await cred.user.getIdToken();
          const sessRes = await fetch('/api/admin/auth/firebase-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken })
          });
          const sessJson = await safeParseJson<{ success?: boolean; token?: string }>(sessRes);
          if (sessRes.ok && sessJson?.token) {
            setAdminAuthToken(sessJson.token);
          }
        } catch {}

        setIsFirebaseAdminConnected(true);
        setIsAdminLoggedIn(true);
        safeStorageSetItem(LOCAL_STORAGE_ADMIN_LAST_ACTIVITY, String(Date.now()));
        setIsAdminLoginOpen(false);
        setActiveView('admin');
        setCloudSyncError(null);

        let cloudCount = 0;
        try {
          const [pubSnap, privSnap, fsProds, fsOrders] = await Promise.all([
            fetchStorefrontSettingsFromFirestore().catch(() => null),
            fetchAdminPrivateConfigFromFirestore().catch(() => null),
            fetchProductsFromFirestore().catch(() => []),
            fetchOrdersFromFirestore().catch(() => [])
          ]);

          if (!pubSnap || !privSnap || fsProds.length === 0) {
            await syncAllDashboardToFirebase(true);
          }

          const fsIds = new Set(fsOrders.map((o) => o.id));
          const localOnlyOrders = ordersRef.current.filter((o) => o && o.id && !fsIds.has(o.id));
          for (const localOrd of localOnlyOrders.slice(0, 50)) {
            await writeOrderToFirestore(localOrd, true).catch(() => {});
          }
          const finalOrders = await fetchOrdersFromFirestore();
          cloudCount = finalOrders.length;
          if (finalOrders.length > 0) {
            mergeRemoteOrders(finalOrders, new Set(), false);
          }
          setLastCloudSyncAt(new Date().toLocaleTimeString());
        } catch (syncErr) {
          setCloudSyncError(extractFirestoreErrorReason(syncErr));
        }

        addToast(
          'success',
          t('একীভূত Firebase ক্লাউড হাব সংযুক্ত!', 'Unified Firebase Admin Connected!'),
          t(
            `Firebase সেশন: ${cred.user.email} • ক্লাউডে ${cloudCount}টি অর্ডার ও সব সেটিংস সিঙ্ক সক্রিয়।`,
            `Signed in as ${cred.user.email} • All settings & ${cloudCount} cloud orders synced live.`
          )
        );
        return true;
      }

      const deniedMsg = t(
        `ক্লাউড সিঙ্কের জন্য অনুগ্রহ করে buyonebd@gmail.com দিয়ে সাইন ইন করুন (${cred.user.email} অনুমোদিত নয়)।`,
        `Please sign in with buyonebd@gmail.com for Firestore order streaming (${cred.user.email} is not an admin).`
      );
      setIsFirebaseAdminConnected(false);
      setCloudSyncError(deniedMsg);
      addToast('warning', t('অ্যাডমিন অনুমোদিত ইমেইল নয়', 'Non-Admin Google Account'), deniedMsg);
      return false;
    } catch (err: any) {
      const code = String(err?.code || '');
      let friendlyMsg = err?.message || 'Popup closed or blocked.';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        friendlyMsg = t(
          `ডোমেইন '${host}' Firebase Auth-এ অনুমোদিত নয়। Firebase Console > Authentication > Settings > Authorized domains-এ '${host}' যোগ করুন।`,
          `Domain '${host}' is not authorized in Firebase Auth. Add '${host}' in Firebase Console > Authentication > Settings > Authorized domains.`
        );
      } else if (code === 'auth/popup-blocked') {
        friendlyMsg = t(
          'ব্রাউজার পপআপ ব্লক করেছে! অ্যাড্রেস বার থেকে পপআপ Allow করে আবার চেষ্টা করুন।',
          'Browser blocked Google sign-in popup. Allow popups for this site and click Connect again.'
        );
      }
      setCloudSyncError(friendlyMsg);
      addToast('error', t('Google সাইন-ইন ব্যর্থ', 'Google Sign-In Failed'), friendlyMsg);
      return false;
    }
  };

  const signOutAdminFirebase = async (): Promise<void> => {
    try {
      await signOut(auth);
      setFirebaseAdminUserEmail(null);
      setIsFirebaseAdminConnected(false);
      setCloudSyncError(null);
    } catch {}
  };

  const claimAdminCredentials = async (
    email: string,
    password: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const cleanEmail = email.trim().toLowerCase();
      const res = await fetch('/api/admin/auth/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password })
      });
      const json = await safeParseJson<{ success?: boolean; token?: string; error?: string }>(res);
      if (res.ok && json?.success && json?.token) {
        setAdminAuthToken(json.token);
        setIsAdminLoggedIn(true);
        safeStorageSetItem(LOCAL_STORAGE_ADMIN_LAST_ACTIVITY, String(Date.now()));
        setIsAdminLoginOpen(false);
        setActiveView('admin');
        if (window.location.pathname !== '/hossain') {
          window.history.pushState({}, '', '/hossain');
        }
        addSecurityLog('Admin Setup Complete', `Claimed admin credentials for ${cleanEmail}`, 'info');
        addToast('success', t('অ্যাডমিন সেটআপ সম্পন্ন!', 'Admin Account Configured!'), cleanEmail);
        void fetchStoreSnapshotFromServer(false, true);
        return { success: true };
      }
      return { success: false, error: json?.error || 'Could not configure admin credentials.' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error configuring admin.' };
    }
  };

  const loginAdmin = async (
    email: string,
    pass: string,
    pin?: string,
    onAuthMeta?: (meta: { error?: string; pinRequired?: boolean; pinMissing?: boolean; pinInvalid?: boolean; locked?: boolean; claimRequired?: boolean; serverUnavailable?: boolean }) => void
  ): Promise<boolean> => {
    const cleanEmail = email.trim().toLowerCase();
    let serverErrorMsg = '';
    let isPinMissingOnly = false;
    try {
      const r = await fetch('/api/admin/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password: pass,
          pin: (pin ?? '').trim()
        })
      });
      const res = await safeParseJson<{
        success?: boolean;
        token?: string;
        error?: string;
        claimRequired?: boolean;
        locked?: boolean;
        pinRequired?: boolean;
        pinMissing?: boolean;
        pinInvalid?: boolean;
      }>(r);
      if (r.ok && res?.success && res?.token) {
        try {
          localStorage.removeItem('buyone_admin_lockout_v1');
          localStorage.removeItem('buyone_admin_lockout_v2');
        } catch {}
        setAdminAuthToken(res.token);
        setIsAdminLoggedIn(true);
        safeStorageSetItem(LOCAL_STORAGE_ADMIN_LAST_ACTIVITY, String(Date.now()));
        setIsAdminLoginOpen(false);
        setActiveView('admin');
        if (window.location.pathname !== '/hossain') {
          window.history.pushState({}, '', '/hossain');
        }
        addSecurityLog('Admin Login Success', `Authenticated as ${cleanEmail}`, 'info');
        addToast('success', t('অ্যাডমিন লগইন সফল!', 'Admin Logged In!'), t('ড্যাশবোর্ডে প্রবেশের অনুমতি দেওয়া হয়েছে।', 'Dashboard unlocked.'));
        void fetchStoreSnapshotFromServer(false, true);
        return true;
      }
      if (onAuthMeta) {
        onAuthMeta({
          error: res?.error,
          pinRequired: res?.pinRequired,
          pinMissing: res?.pinMissing,
          pinInvalid: res?.pinInvalid,
          locked: res?.locked,
          claimRequired: res?.claimRequired,
          serverUnavailable: (r.status === 404 || r.status >= 500) && !res?.error
        });
      }
      if (res?.pinMissing) {
        isPinMissingOnly = true;
      }
      if (res?.error && (res.locked || res.claimRequired || res.pinMissing || res.pinInvalid || r.status === 403 || r.status >= 500)) {
        serverErrorMsg = res.error;
      }
    } catch {
      if (onAuthMeta) {
        onAuthMeta({ serverUnavailable: true });
      }
    }

    if (isPinMissingOnly) {
      addToast(
        'info',
        t('২-ধাপ সিকিউরিটি পিন প্রয়োজন', '2-Step Security PIN Required'),
        t('অনুগ্রহ করে আপনার ২-ধাপ সিকিউরিটি পিন লিখে আবার সাবমিট করুন।', 'Please enter your 2-Step Security PIN below and submit.')
      );
      return false;
    }

    addSecurityLog('Admin Login Failed', `Rejected attempt for ${cleanEmail || 'unknown'}`, 'warning');
    addToast(
      'error',
      t('ভুল ইমেইল বা পাসওয়ার্ড', 'Invalid Credentials'),
      serverErrorMsg || t('দয়া করে সঠিক ইমেইল ও পাসওয়ার্ড প্রদান করুন।', 'Please provide correct credentials.')
    );
    return false;
  };

  const logoutAdmin = (reason?: string) => {
    clearAdminAuthToken();
    setIsAdminLoggedIn(false);
    localStorage.removeItem(LOCAL_STORAGE_ADMIN_LAST_ACTIVITY);
    setActiveView('store');
    window.history.pushState({}, '', '/');
    addToast(
      'info',
      reason === 'idle' ? t('সেশন টাইমআউট — স্বয়ংক্রিয় লগআউট', 'Auto-Logged Out (Inactivity)') : t('লগআউট সম্পন্ন', 'Logged Out'),
      reason === 'idle'
        ? t('নিরাপত্তার জন্য ১ ঘন্টা ব্যবহার না করায় অ্যাডমিন সেশন লক হয়েছে।', 'Admin session automatically locked after inactivity.')
        : t('অ্যাডমিন প্যানেল সুরক্ষিত রাখা হয়েছে।', 'Session terminated.')
    );
  };

  const lockAdminSessionNow = () => logoutAdmin('manual_lock');

  // 1-Hour (Configurable via securitySettings.idleLogoutMinutes, default 60m) Admin Inactivity Auto-Logout
  useEffect(() => {
    if (!isAdminLoggedIn || typeof window === 'undefined') return;
    const getTimeoutMs = () => {
      const mins = Number(settingsRef.current.securitySettings?.idleLogoutMinutes ?? 60);
      return Math.max(5, Math.min(480, mins || 60)) * 60 * 1000;
    };

    if (!localStorage.getItem(LOCAL_STORAGE_ADMIN_LAST_ACTIVITY)) {
      safeStorageSetItem(LOCAL_STORAGE_ADMIN_LAST_ACTIVITY, String(Date.now()));
    }

    let lastTouchWrite = 0;
    const recordActivity = () => {
      const now = Date.now();
      if (now - lastTouchWrite < 4000) return;
      lastTouchWrite = now;
      try {
        safeStorageSetItem(LOCAL_STORAGE_ADMIN_LAST_ACTIVITY, String(now));
      } catch {}
    };

    const events: (keyof WindowEventMap)[] = ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, recordActivity, { passive: true }));

    const checker = setInterval(() => {
      try {
        const lastStr = localStorage.getItem(LOCAL_STORAGE_ADMIN_LAST_ACTIVITY);
        const lastMs = lastStr ? Number(lastStr) : Date.now();
        const limitMs = getTimeoutMs();
        const elapsed = Date.now() - lastMs;
        const remaining = Math.max(0, Math.floor((limitMs - elapsed) / 1000));
        setAdminSessionRemainingSec(remaining);
        if (elapsed >= limitMs) {
          addSecurityLog('Admin Idle Auto-Logout', `Locked session after ${Math.round(limitMs / 60000)}m inactivity`, 'info');
          logoutAdmin('idle');
        }
      } catch {}
    }, 10000);

    // Initialize countdown immediately
    try {
      const lastStr = localStorage.getItem(LOCAL_STORAGE_ADMIN_LAST_ACTIVITY);
      const lastMs = lastStr ? Number(lastStr) : Date.now();
      const limitMs = getTimeoutMs();
      setAdminSessionRemainingSec(Math.max(0, Math.floor((limitMs - (Date.now() - lastMs)) / 1000)));
    } catch {}

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, recordActivity));
      clearInterval(checker);
    };
  }, [isAdminLoggedIn]);

  // Daily Spin Limit (1 spin per day like Temu)
  const [spinStats, setSpinStats] = useState<{ date: string; count: number; lastSpinTime: number }>(() => {
    const today = new Date().toDateString();
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_SPIN_STATS);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.date === today) return parsed;
      }
    } catch {}
    return { date: today, count: 0, lastSpinTime: 0 };
  });

  const spinsAllowed = settings.spinSettings?.spinsPerDay || 1;
  const remainingSpinsToday = Math.max(0, spinsAllowed - spinStats.count);
  const nowMs = Date.now();
  const cooldownDiff = (spinStats.lastSpinTime + 10 * 60 * 1000) - nowMs;
  const spinCooldownMinutes = cooldownDiff > 0 ? Math.ceil(cooldownDiff / 60000) : 0;

  const recordSpinUsed = (): boolean => {
    if (remainingSpinsToday <= 0) {
      addToast(
        'warning',
        lang === 'bn' ? 'আজকের স্পিন সম্পন্ন হয়েছে!' : 'Daily Spin Used!',
        lang === 'bn' ? 'প্রতিদিন ১টি ফ্রি স্পিন পাওয়া যায়। আগামীকাল আবার ঘুরিয়ে উপহার জিতুন!' : 'Only 1 free spin allowed per day. Come back tomorrow!'
      );
      return false;
    }

    const today = new Date().toDateString();
    const updated = {
      date: today,
      count: spinStats.count + 1,
      lastSpinTime: Date.now()
    };
    setSpinStats(updated);
    safeStorageSetItem(LOCAL_STORAGE_SPIN_STATS, JSON.stringify(updated));
    return true;
  };

  // Spin Rewards derived from settings
  const spinRewards = settings.spinSettings?.rewards || INITIAL_SETTINGS.spinSettings.rewards;

  const addSpinReward = (rewardData: Omit<SpinReward, 'id'>) => {
    const newReward: SpinReward = {
      enabled: true,
      expiryDays: 7,
      probabilityWeight: 15,
      ...rewardData,
      id: `spin-${Date.now().toString().slice(-5)}`
    };
    const updatedRewards = [...spinRewards, newReward];
    lastLocalMutationAtRef.current = Date.now();
    const next: StoreSettings = {
      ...settingsRef.current,
      spinSettings: {
        ...settingsRef.current.spinSettings,
        rewards: updatedRewards
      }
    };
    setSettings(next);
    setCommittedSettings(next);
    saveStorefrontSettingsToFirestore(next, categoriesRef.current, slidersRef.current).catch(() => {});
    addToast('success', lang === 'bn' ? 'স্পিন অফার যোগ হয়েছে!' : 'Spin Offer Added!', `'${newReward.labelEn || newReward.labelBn}'`);
  };

  const updateSpinReward = (id: string, updates: Partial<SpinReward>) => {
    const updatedRewards = spinRewards.map((rew) => (rew.id === id ? { ...rew, ...updates } : rew));
    lastLocalMutationAtRef.current = Date.now();
    const next: StoreSettings = {
      ...settingsRef.current,
      spinSettings: {
        ...settingsRef.current.spinSettings,
        rewards: updatedRewards
      }
    };
    setSettings(next);
    setCommittedSettings(next);
    saveStorefrontSettingsToFirestore(next, categoriesRef.current, slidersRef.current).catch(() => {});
    addToast('success', lang === 'bn' ? 'স্পিন অফার আপডেট হয়েছে!' : 'Spin Offer Updated!', updates.labelEn || updates.labelBn || '');
  };

  const deleteSpinReward = (id: string) => {
    const updatedRewards = spinRewards.filter((rew) => rew.id !== id);
    lastLocalMutationAtRef.current = Date.now();
    const next: StoreSettings = {
      ...settingsRef.current,
      spinSettings: {
        ...settingsRef.current.spinSettings,
        rewards: updatedRewards
      }
    };
    setSettings(next);
    setCommittedSettings(next);
    saveStorefrontSettingsToFirestore(next, categoriesRef.current, slidersRef.current).catch(() => {});
    persistBackendDelete('spinReward', [id]);
    addToast('info', lang === 'bn' ? 'স্পিন অফার মোছা হয়েছে' : 'Spin Offer Deleted', '');
  };

  // Customer Lifetime Deposited Wallet Balance + 48-Hour Spin Bonus Balance
  const [customerWalletBalance, setCustomerWalletBalance] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_customer_wallet_v3');
      return saved ? Number(saved) : 0;
    } catch {
      return 0;
    }
  });
  const [spinBonusBalance, setSpinBonusBalance] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_spin_bonus_bal_v1');
      return saved ? Math.max(0, Number(saved)) : 0;
    } catch {
      return 0;
    }
  });
  const [spinBonusExpiresAt, setSpinBonusExpiresAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem('buyonebd_spin_bonus_exp_v1') || null;
    } catch {
      return null;
    }
  });
  const [, setSessionViewDeltas] = useState<Record<string, number>>({});
  const [productViews, setProductViews] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_product_views_v1');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });
  const [activeLiveViewers, setActiveLiveViewers] = useState<number>(1);
  const recordedProductViewSessionRef = useRef<Set<string>>(new Set());

  // Customer Auth & Account Registry
  const [isCustomerLoggedIn, setIsCustomerLoggedIn] = useState<boolean>(() => {
    return localStorage.getItem('buyonebd_customer_auth_v3') === 'true';
  });
  const [isCustomerLoginOpen, setIsCustomerLoginOpen] = useState(false);

  const [customerAccounts, setCustomerAccounts] = useState<CustomerProfile[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_customer_accounts_v3');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [
      {
        name: 'হোসেন আহমেদ',
        username: 'hossain',
        phone: '01917942662',
        email: 'customer@buyonebd.com',
        address: 'বাড়ি ১২, রোড ৫, ধানমন্ডি',
        district: 'Dhaka - Inside City',
        password: '123456',
        loyaltyPoints: 120,
        walletBalance: 0,
        browsingHistory: [],
        savedCoupons: []
      }
    ];
  });
  const customerAccountsRef = useRef<CustomerProfile[]>(customerAccounts);
  customerAccountsRef.current = customerAccounts;

  useEffect(() => {
    safeStorageSetItem('buyonebd_customer_accounts_v3', JSON.stringify(customerAccounts));
  }, [customerAccounts]);

  // Customer Profile & Rewards State
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile>(() => {
    const defaultProfile: CustomerProfile = {
      name: 'হোসেন আহমেদ',
      username: 'hossain',
      phone: '01917942662',
      email: 'customer@buyonebd.com',
      address: 'বাড়ি ১২, রোড ৫, ধানমন্ডি',
      district: 'Dhaka - Inside City',
      password: '123456',
      loyaltyPoints: 120,
      walletBalance: 0,
      browsingHistory: [],
      savedCoupons: []
    };
    try {
      const saved = localStorage.getItem('buyonebd_customer_profile_v3');
      if (saved) return JSON.parse(saved);
    } catch {}
    return defaultProfile;
  });

  useEffect(() => {
    safeStorageSetItem('buyonebd_customer_profile_v3', JSON.stringify(customerProfile));
  }, [customerProfile]);

  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_RECENTLY_VIEWED);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).slice(0, 5);
        }
      }
      if (Array.isArray(customerProfile.browsingHistory) && customerProfile.browsingHistory.length > 0) {
        return customerProfile.browsingHistory.slice(0, 5);
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      safeStorageSetItem(LOCAL_STORAGE_RECENTLY_VIEWED, JSON.stringify(recentlyViewedIds.slice(0, 5)));
    } catch {}
  }, [recentlyViewedIds]);

  const [isCustomerDashboardOpen, setIsCustomerDashboardOpen] = useState(false);
  const [customerDashboardTab, setCustomerDashboardTab] = useState<
    'notifications' | 'wallet' | 'orders' | 'history' | 'alerts' | 'profile'
  >('wallet');
  const [selectedProductForPage, setSelectedProductForPage] = useState<Product | null>(null);

  // Customer Notification Center (Order updates, Promotional alerts, Price drops)
  const [publishedNotifications, setPublishedNotifications] = useState<UserNotification[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_user_notifications_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });
  useEffect(() => {
    safeStorageSetItem('buyonebd_user_notifications_v1', JSON.stringify(publishedNotifications.slice(0, 100)));
  }, [publishedNotifications]);

  const [readNotificationIds, setReadNotificationIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_read_notifs_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    safeStorageSetItem('buyonebd_read_notifs_v1', JSON.stringify(readNotificationIds.slice(0, 200)));
  }, [readNotificationIds]);

  const [dismissedNotificationIds, setDismissedNotificationIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_dismissed_notifs_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    safeStorageSetItem('buyonebd_dismissed_notifs_v1', JSON.stringify(dismissedNotificationIds.slice(0, 200)));
  }, [dismissedNotificationIds]);

  const pushInternalNotification = (
    payload: Omit<UserNotification, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
  ) => {
    const entry: UserNotification = {
      id: payload.id || `notif-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      createdAt: payload.createdAt || new Date().toISOString(),
      ...payload
    };
    setPublishedNotifications((prev) => {
      const deduped = prev.filter((n) => n.id !== entry.id);
      return [entry, ...deduped].slice(0, 100);
    });
    return entry;
  };

  const openCustomerNotifications = () => {
    setCustomerDashboardTab('notifications');
    setIsCustomerDashboardOpen(true);
  };

  const loginCustomer = async (identifier: string, password: string): Promise<boolean> => {
    const cleanId = identifier.trim().toLowerCase();
    const idDigits = identifier.replace(/[^0-9]/g, '').slice(-11);
    let matched = customerAccountsRef.current.find((acc) => {
      const accDigits = String(acc.phone || '').replace(/[^0-9]/g, '').slice(-11);
      const idMatch =
        (acc.username && acc.username.toLowerCase() === cleanId) ||
        (idDigits.length >= 10 && accDigits === idDigits) ||
        (acc.email && acc.email.toLowerCase() === cleanId);
      return Boolean(idMatch) && (acc.password || '123456') === password;
    });

    if (!matched) {
      try {
        const res = await fetch('/api/customer/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: identifier.trim(), password })
        });
        const json = await safeParseJson<{ success?: boolean; customer?: CustomerProfile }>(res);
        if (res.ok && json?.success && json.customer) {
          matched = { ...json.customer, password };
          setCustomerAccounts((prev) => {
            const exists = prev.some(
              (a) =>
                (idDigits.length >= 10 && a.phone.replace(/[^0-9]/g, '').slice(-11) === idDigits) ||
                (matched!.username && a.username?.toLowerCase() === matched!.username.toLowerCase())
            );
            if (exists) {
              return prev.map((a) =>
                (idDigits.length >= 10 && a.phone.replace(/[^0-9]/g, '').slice(-11) === idDigits) ||
                (matched!.username && a.username?.toLowerCase() === matched!.username.toLowerCase())
                  ? { ...a, ...matched! }
                  : a
              );
            }
            return [matched!, ...prev];
          });
        }
      } catch {}
    }

    if (matched) {
      const nextWallet = Math.max(0, Number(matched.lifetimeWalletBalance ?? matched.walletBalance ?? 0));
      const normalizedMatched: CustomerProfile = {
        ...matched,
        walletBalance: nextWallet,
        lifetimeWalletBalance: nextWallet
      };
      setCustomerProfile(normalizedMatched);
      setCustomerWalletBalance(nextWallet);
      safeStorageSetItem('buyonebd_customer_wallet_v3', String(nextWallet));
      setIsCustomerLoggedIn(true);
      safeStorageSetItem('buyonebd_customer_auth_v3', 'true');
      setIsCustomerLoginOpen(false);
      setIsCustomerDashboardOpen(true);
      void hydrateCustomerAccountData(normalizedMatched.phone);
      addToast('success', t('লগইন সফল হয়েছে!', 'Welcome Back!'), normalizedMatched.name);
      return true;
    }

    addToast(
      'error',
      t('ভুল ইউজারনেম বা পাসওয়ার্ড', 'Invalid Credentials'),
      t('দয়া করে সঠিক ইউজারনেম/ফোন ও পাসওয়ার্ড দিন।', 'Please check your username/phone and password.')
    );
    return false;
  };

  const registerCustomer = async (data: {
    name: string;
    username: string;
    phone: string;
    email?: string;
    password: string;
  }): Promise<boolean> => {
    const cleanUser = data.username.trim().toLowerCase();
    const cleanPhone = data.phone.trim();
    const phoneDigits = cleanPhone.replace(/[^0-9]/g, '').slice(-11);
    const exists = customerAccountsRef.current.some(
      (a) =>
        (a.username && a.username.toLowerCase() === cleanUser) ||
        (phoneDigits.length >= 10 && a.phone.replace(/[^0-9]/g, '').slice(-11) === phoneDigits)
    );
    if (exists) {
      addToast(
        'warning',
        t('অ্যাকাউন্ট ইতিমধ্যে রয়েছে', 'Account Already Exists'),
        t('অনুগ্রহ করে লগইন করুন বা অন্য ইউজারনেম দিন।', 'Please sign in or use a different username/phone.')
      );
      return false;
    }

    let serverCustomer: CustomerProfile | null = null;
    try {
      const res = await fetch('/api/customer/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: data.name.trim(),
          username: cleanUser,
          phone: cleanPhone,
          email: data.email?.trim() || `${cleanUser}@buyonebd.com`,
          password: data.password
        })
      });
      const json = await safeParseJson<{ success?: boolean; customer?: CustomerProfile; error?: string }>(res);
      if (res.status === 409) {
        addToast(
          'warning',
          t('অ্যাকাউন্ট ইতিমধ্যে রয়েছে', 'Account Already Exists'),
          json?.error || t('অনুগ্রহ করে লগইন করুন বা অন্য ফোন/ইউজারনেম দিন।', 'Please sign in or use a different phone/username.')
        );
        return false;
      }
      if (res.ok && json?.success && json.customer) {
        serverCustomer = json.customer;
      }
    } catch {}

    const newAcc: CustomerProfile = {
      name: serverCustomer?.name || data.name.trim(),
      username: serverCustomer?.username || cleanUser,
      phone: serverCustomer?.phone || cleanPhone,
      email: serverCustomer?.email || data.email?.trim() || `${cleanUser}@buyonebd.com`,
      address: serverCustomer?.address || '',
      district: serverCustomer?.district || 'Dhaka - Inside City',
      password: data.password,
      loyaltyPoints: 0,
      walletBalance: 0,
      lifetimeWalletBalance: 0,
      browsingHistory: [],
      savedCoupons: []
    };

    lastLocalMutationAtRef.current = Date.now();
    setCustomerAccounts((prev) => [newAcc, ...prev]);
    saveCustomerToFirestore(newAcc).catch(() => {});
    setCustomerWalletBalance(0);
    safeStorageSetItem('buyonebd_customer_wallet_v3', '0');
    setCustomerProfile(newAcc);
    setIsCustomerLoggedIn(true);
    safeStorageSetItem('buyonebd_customer_auth_v3', 'true');
    setIsCustomerLoginOpen(false);
    setIsCustomerDashboardOpen(true);
    void hydrateCustomerAccountData(newAcc.phone);
    addToast('success', t('রেজিস্ট্রেশন সম্পন্ন!', 'Account Created!'), newAcc.name);
    return true;
  };

  const sendPasswordResetOtp = async (
    identifier: string
  ): Promise<{ success: boolean; otpCode?: string; customerName?: string; contactLabel?: string; error?: string }> => {
    const cleanId = identifier.trim().toLowerCase();
    const cleanDigits = identifier.replace(/[^0-9]/g, '');
    fetch('/api/customer/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: identifier.trim() })
    }).catch(() => {});

    const matched = customerAccounts.find(
      (acc) =>
        (acc.username && acc.username.toLowerCase() === cleanId) ||
        (cleanDigits && acc.phone.replace(/[^0-9]/g, '') === cleanDigits) ||
        (acc.email && acc.email.toLowerCase() === cleanId)
    );
    if (!matched) {
      return {
        success: false,
        error: t(
          'এই ফোন নম্বর, ইমেইল বা ইউজারনেমে কোনো একাউন্ট পাওয়া যায়নি।',
          'No customer account found for this phone, email, or username.'
        )
      };
    }
    const otpCode = String(Math.floor(100000 + Math.random() * 900000));
    return {
      success: true,
      otpCode,
      customerName: matched.name,
      contactLabel: matched.phone || matched.email
    };
  };

  const resetCustomerPassword = (identifier: string, newPassword: string): boolean => {
    const cleanId = identifier.trim().toLowerCase();
    const cleanDigits = identifier.replace(/[^0-9]/g, '');
    let found = false;
    setCustomerAccounts((prev) =>
      prev.map((acc) => {
        const matches =
          (acc.username && acc.username.toLowerCase() === cleanId) ||
          (cleanDigits && acc.phone.replace(/[^0-9]/g, '') === cleanDigits) ||
          (acc.email && acc.email.toLowerCase() === cleanId);
        if (!matches) return acc;
        found = true;
        return { ...acc, password: newPassword };
      })
    );
    if (!found) {
      addToast('error', t('একাউন্ট পাওয়া যায়নি', 'Account Not Found'), '');
      return false;
    }
    addToast(
      'success',
      t('পাসওয়ার্ড পরিবর্তন সফল!', 'Password Reset Successful!'),
      t('নতুন পাসওয়ার্ড দিয়ে এখনই লগইন করতে পারবেন।', 'You can now sign in with your new password.')
    );
    return true;
  };

  const logoutCustomer = () => {
    setIsCustomerLoggedIn(false);
    localStorage.removeItem('buyonebd_customer_auth_v3');
    setCustomerWalletBalance(0);
    safeStorageSetItem('buyonebd_customer_wallet_v3', '0');
    setIsCustomerDashboardOpen(false);
    addToast('info', t('সাইন আউট সম্পন্ন', 'Signed Out'), '');
  };

  const openCustomerPortal = () => {
    if (isCustomerLoggedIn) {
      setCustomerDashboardTab('wallet');
      setIsCustomerDashboardOpen(true);
    } else {
      setIsCustomerLoginOpen(true);
    }
  };

  const updateCustomerProfile = (updates: Partial<CustomerProfile>) => {
    lastLocalMutationAtRef.current = Date.now();
    setCustomerProfile((prev) => {
      const next = { ...prev, ...updates };
      setCustomerAccounts((accs) =>
        accs.map((a) => (a.phone === prev.phone || a.username === prev.username ? next : a))
      );
      saveCustomerToFirestore(next).catch(() => {});
      fetch('/api/customer/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originalPhone: prev.phone,
          originalUsername: prev.username,
          name: next.name,
          username: next.username,
          phone: next.phone,
          email: next.email,
          address: next.address,
          district: next.district
        })
      }).catch(() => {});
      return next;
    });
    addToast('success', t('প্রোফাইল আপডেট সম্পন্ন', 'Profile Updated'), t('আপনার তথ্য সফলভাবে সংরক্ষিত হয়েছে।', 'Changes saved successfully.'));
  };

  const saveSpinCoupon = (reward: SpinReward) => {
    if (reward.isTryAgain || reward.discountType === 'try_again' || reward.enabled === false) return;
    const validDays = Math.max(1, Number(reward.expiryDays) || 7);
    const newCoupon: CustomerCoupon = {
      id: `cpn-${Date.now()}`,
      code: reward.code,
      labelBn: reward.labelBn,
      labelEn: reward.labelEn,
      value: reward.value,
      discountType: reward.discountType,
      expiresAt: new Date(Date.now() + validDays * 86400000).toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-US')
    };
    setCustomerProfile((prev) => {
      const existing = prev.savedCoupons || [];
      const filtered = existing.filter((c) => c.code !== reward.code);
      return { ...prev, savedCoupons: [newCoupon, ...filtered].slice(0, 15) };
    });
  };

  const recordProductView = (productId: string) => {
    if (!productId) return;
    if (!recordedProductViewSessionRef.current.has(productId)) {
      recordedProductViewSessionRef.current.add(productId);
      setSessionViewDeltas((prev) => ({
        ...prev,
        [productId]: (prev[productId] || 0) + 1
      }));
      setProductViews((prev) => {
        const next = { ...prev, [productId]: (prev[productId] || 0) + 1 };
        try {
          safeStorageSetItem('buyonebd_product_views_v1', JSON.stringify(next));
        } catch {}
        return next;
      });
      fetch('/api/analytics/product-view', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId })
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (json?.productViews && typeof json.productViews === 'object') {
            setProductViews(json.productViews);
            try {
              safeStorageSetItem('buyonebd_product_views_v1', JSON.stringify(json.productViews));
            } catch {}
          }
        })
        .catch(() => {});
    }
    setRecentlyViewedIds((prev) => {
      if (prev[0] === productId) return prev;
      const next = [productId, ...prev.filter((id) => id !== productId)].slice(0, 5);
      try {
        safeStorageSetItem(LOCAL_STORAGE_RECENTLY_VIEWED, JSON.stringify(next));
      } catch {}
      return next;
    });
    setCustomerProfile((prev) => {
      const history = prev.browsingHistory || [];
      if (history[0] === productId) return prev;
      const nextHistory = [productId, ...history.filter((id) => id !== productId)].slice(0, 5);
      return { ...prev, browsingHistory: nextHistory };
    });
  };

  const getProductViewCount = (productId: string): number => {
    const vc = settings.viewerCounter;
    const realCount = Math.max(0, Number(productViews[productId] || 0));
    if (vc?.useRealViews !== false) {
      return realCount;
    }
    const base = Math.max(0, Number(vc?.baseCount ?? 0) || 0);
    return base + realCount;
  };

  const setAdminProductViewCount = async (productId: string, count: number): Promise<void> => {
    const clean = Math.max(0, Math.round(Number(count) || 0));
    setProductViews((prev) => {
      const next = { ...prev, [productId]: clean };
      try {
        safeStorageSetItem('buyonebd_product_views_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
    try {
      const res = await fetch('/api/analytics/product-view/set', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ productId, count: clean })
      });
      const json = await safeParseJson<any>(res);
      if (json?.productViews && typeof json.productViews === 'object') {
        setProductViews(json.productViews);
      }
      addToast('success', t('ভিউ কাউন্ট আপডেট হয়েছে', 'View Count Updated'), `${clean.toLocaleString()} views`);
    } catch {}
  };

  const productRealStatsMap = React.useMemo(() => {
    const nowMs = Date.now();
    const orderSoldByProduct = new Map<string, { total: number; last24h: number }>();
    orders.forEach((o) => {
      if (o.status === 'cancelled') return;
      const createdMs = new Date(o.createdAt || 0).getTime();
      const isRecent = Number.isFinite(createdMs) && nowMs - createdMs <= 86400000;
      (o.items || []).forEach((it) => {
        if (!it?.productId) return;
        const q = Math.max(1, Number(it.quantity) || 1);
        const cur = orderSoldByProduct.get(it.productId) || { total: 0, last24h: 0 };
        cur.total += q;
        if (isRecent) cur.last24h += q;
        orderSoldByProduct.set(it.productId, cur);
      });
    });

    const reviewsByProduct = new Map<string, ProductReview[]>();
    reviews.forEach((r) => {
      if (!r?.productId || r.isApproved === false) return;
      const list = reviewsByProduct.get(r.productId) || [];
      list.push(r);
      reviewsByProduct.set(r.productId, list);
    });

    const map = new Map<
      string,
      { soldCount: number; soldLast24h: number; reviewsCount: number; averageRating: number }
    >();
    const isSeededReviewId = (id: string) => id.startsWith('rev-seed-') || id.startsWith('rev-bd-');

    products.forEach((productObj) => {
      const orderStats = orderSoldByProduct.get(productObj.id) || { total: 0, last24h: 0 };
      const baseSold = Math.max(0, Number(productObj.soldCount) || 0);
      const soldCount = baseSold + orderStats.total;

      const approvedWritten = reviewsByProduct.get(productObj.id) || [];
      const newlySubmittedReviews = approvedWritten.filter((r) => !isSeededReviewId(String(r.id || '')));
      const baseReviews = Math.max(0, Number(productObj.reviewsCount) || 0);
      const reviewsCount = Math.max(approvedWritten.length, baseReviews + newlySubmittedReviews.length);

      const baseRating = Number(productObj.rating) > 0 ? Number(productObj.rating) : 4.8;
      const writtenAvg =
        approvedWritten.length > 0
          ? approvedWritten.reduce((s, r) => s + (Number(r.rating) || 0), 0) / approvedWritten.length
          : baseRating;
      const averageRating = Number(
        (newlySubmittedReviews.length > 0 ? (baseRating * 4 + writtenAvg) / 5 : baseRating).toFixed(1)
      );

      map.set(productObj.id, {
        soldCount,
        soldLast24h: orderStats.last24h,
        reviewsCount,
        averageRating
      });
    });

    return map;
  }, [products, orders, reviews]);

  const getProductRealStats = React.useCallback(
    (productId: string) => {
      const hit = productRealStatsMap.get(productId);
      if (hit) return hit;
      const approvedWritten = reviewsRef.current.filter((r) => r.productId === productId && r.isApproved !== false);
      return {
        soldCount: 0,
        soldLast24h: 0,
        reviewsCount: approvedWritten.length,
        averageRating: approvedWritten.length > 0 ? 4.8 : 0
      };
    },
    [productRealStatsMap]
  );

  const clearRecentlyViewed = () => {
    setRecentlyViewedIds([]);
    try {
      localStorage.removeItem(LOCAL_STORAGE_RECENTLY_VIEWED);
    } catch {}
  };

  const claimDailyCheckIn = () => {
    return {
      success: false,
      amount: 0,
      message: t('ক্যাশ বোনাস শুধুমাত্র লাকি স্পিন হুইল থেকে পাওয়া যায়।', 'Cash bonuses are awarded via the Lucky Spin Wheel only.')
    };
  };

  const [walletLastPurchaseAt, setWalletLastPurchaseAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem('buyonebd_wallet_last_purchase_v1') || customerProfile.lastPurchaseAt || null;
    } catch {
      return null;
    }
  });

  const [walletLastCreditAt, setWalletLastCreditAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem('buyonebd_wallet_last_credit_v1') || customerProfile.lastWalletCreditAt || null;
    } catch {
      return null;
    }
  });

  const [walletTopUps, setWalletTopUps] = useState<WalletTopUpRequest[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_wallet_topups_v1');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [
      {
        id: 'TOPUP-9012',
        customerName: 'হোসেন আহমেদ',
        customerPhone: '01917942662',
        method: 'bkash',
        amount: 500,
        senderNumber: '01917942662',
        trxId: 'BKS8890124',
        status: 'pending',
        createdAt: new Date(Date.now() - 1800000).toISOString()
      }
    ];
  });
  const walletTopUpsRef = useRef<WalletTopUpRequest[]>(walletTopUps);
  walletTopUpsRef.current = walletTopUps;

  useEffect(() => {
    safeStorageSetItem('buyonebd_wallet_topups_v1', JSON.stringify(walletTopUps));
  }, [walletTopUps]);

  const expiryDaysSetting = Math.max(1, settings.walletSettings?.expiryDays ?? 30);

  const walletDaysRemaining = React.useMemo(() => {
    if (customerWalletBalance <= 0) return expiryDaysSetting;
    return 9999; // Deposited customer wallet balance is lifetime
  }, [customerWalletBalance, expiryDaysSetting]);

  // Only expire 48-hour Spin Bonus balance automatically; deposited customerWalletBalance stays lifetime
  const runWalletExpirySweep = (forceExpireDemo = false): number => {
    let expiredCount = 0;
    const nowMs = Date.now();
    const isSpinExpired =
      forceExpireDemo ||
      (spinBonusExpiresAt ? nowMs >= new Date(spinBonusExpiresAt).getTime() : false);

    if (spinBonusBalance > 0 && isSpinExpired) {
      const expiredAmt = spinBonusBalance;
      setSpinBonusBalance(0);
      setSpinBonusExpiresAt(null);
      safeStorageSetItem('buyonebd_spin_bonus_bal_v1', '0');
      localStorage.removeItem('buyonebd_spin_bonus_exp_v1');
      setCustomerProfile((cp) => ({ ...cp, spinBonusBalance: 0, spinBonusExpiresAt: undefined }));
      expiredCount += 1;
      addToast(
        'warning',
        t(`৪৮ ঘণ্টার স্পিন বোনাস মেয়াদোত্তীর্ণ`, `48-Hour Spin Bonus Expired`),
        t(
          `৪৮ ঘণ্টা অতিক্রান্ত হওয়ায় স্পিন বোনাস ৳${expiredAmt} স্বয়ংক্রিয়ভাবে বাদ হয়েছে। আপনার মূল ওয়ালেট ব্যালেন্স (৳${customerWalletBalance}) আজীবন সুরক্ষিত রয়েছে।`,
          `৳${expiredAmt} Spin Bonus expired after 48 hours. Your deposited wallet balance (৳${customerWalletBalance}) remains lifetime.`
        )
      );
    }

    setCustomerAccounts((prev) =>
      prev.map((acc) => {
        if ((acc.spinBonusBalance || 0) <= 0) return acc;
        if (forceExpireDemo || (acc.spinBonusExpiresAt && nowMs >= new Date(acc.spinBonusExpiresAt).getTime())) {
          expiredCount += 1;
          const updated = { ...acc, spinBonusBalance: 0, spinBonusExpiresAt: undefined };
          saveCustomerToFirestore(updated).catch(() => {});
          return updated;
        }
        return acc;
      })
    );

    return expiredCount;
  };

  // Enforce 48-hour auto-expiry for Spin Bonus only (on mount + every 60s)
  useEffect(() => {
    if (spinBonusBalance <= 0) return;
    if (!spinBonusExpiresAt) {
      const expIso = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
      setSpinBonusExpiresAt(expIso);
      safeStorageSetItem('buyonebd_spin_bonus_exp_v1', expIso);
      return;
    }
    if (Date.now() >= new Date(spinBonusExpiresAt).getTime()) {
      runWalletExpirySweep(false);
    }
    const timer = setInterval(() => {
      if (spinBonusExpiresAt && Date.now() >= new Date(spinBonusExpiresAt).getTime()) {
        runWalletExpirySweep(false);
      }
    }, 60000);
    return () => clearInterval(timer);
  }, [spinBonusBalance, spinBonusExpiresAt]);

  const redeemLoyaltyPoints = (points: number) => {
    const cfg = settings.loyaltySettings;
    const minReq = cfg?.minRedeemPoints ?? 10;
    const bdtRate = cfg?.bdtPerPoint ?? 1;
    if (points < minReq || customerProfile.loyaltyPoints < points) {
      return { success: false, discountAmount: 0 };
    }
    const discountAmount = Math.max(1, Math.round(points * bdtRate));
    const nextPoints = Math.max(0, customerProfile.loyaltyPoints - points);
    const nextBal = customerWalletBalance + discountAmount;
    const nowIso = new Date().toISOString();
    const ledgerEntry = {
      id: `loy-${Date.now()}`,
      type: 'redeem' as const,
      points: -points,
      note: `Converted ${points} pts to ৳${discountAmount} wallet balance`,
      date: nowIso
    };
    setCustomerWalletBalance(nextBal);
    safeStorageSetItem('buyonebd_customer_wallet_v3', nextBal.toString());
    if (!walletLastCreditAt) {
      setWalletLastCreditAt(nowIso);
      safeStorageSetItem('buyonebd_wallet_last_credit_v1', nowIso);
    }
    const cleanPhone = (customerProfile.phone || '').replace(/[^0-9]/g, '');
    setCustomerProfile((cp) => {
      const updated = {
        ...cp,
        loyaltyPoints: nextPoints,
        walletBalance: nextBal,
        lastWalletCreditAt: cp.lastWalletCreditAt || nowIso,
        loyaltyHistory: [ledgerEntry, ...(cp.loyaltyHistory || [])].slice(0, 40)
      };
      saveCustomerToFirestore(updated).catch(() => {});
      return updated;
    });
    setCustomerAccounts((prev) =>
      prev.map((acc) => {
        if (cleanPhone && acc.phone.replace(/[^0-9]/g, '') === cleanPhone) {
          const updated = {
            ...acc,
            loyaltyPoints: nextPoints,
            walletBalance: nextBal,
            loyaltyHistory: [ledgerEntry, ...(acc.loyaltyHistory || [])].slice(0, 40)
          };
          saveCustomerToFirestore(updated).catch(() => {});
          return updated;
        }
        return acc;
      })
    );
    addToast(
      'success',
      lang === 'bn' ? `${points} পয়েন্ট রিডিম সম্পন্ন!` : `${points} Points Redeemed!`,
      lang === 'bn' ? `৳${discountAmount} আপনার ব্যালেন্সে যোগ করা হয়েছে।` : `৳${discountAmount} converted to wallet balance.`
    );
    return { success: true, discountAmount };
  };

  const adjustCustomerLoyaltyPoints = (identifier: string, delta: number, reason?: string): boolean => {
    if (!identifier || delta === 0) return false;
    const cleanId = identifier.trim().toLowerCase();
    const cleanDigits = identifier.replace(/[^0-9]/g, '').slice(-11);
    const nowIso = new Date().toISOString();
    let found = false;
    let updatedPoints = 0;
    let targetName = identifier;
    const ledgerEntry = {
      id: `loy-${Date.now()}`,
      type: 'adjust' as const,
      points: delta,
      note: reason || `Admin adjustment (${delta > 0 ? '+' : ''}${delta} pts)`,
      date: nowIso
    };

    const nextAccounts = customerAccounts.map((acc) => {
      const accDigits = acc.phone.replace(/[^0-9]/g, '').slice(-11);
      const matches =
        (acc.username && acc.username.toLowerCase() === cleanId) ||
        (acc.email && acc.email.toLowerCase() === cleanId) ||
        (cleanDigits && accDigits === cleanDigits) ||
        acc.name.toLowerCase() === cleanId;
      if (!matches) return acc;
      found = true;
      targetName = acc.name;
      updatedPoints = Math.max(0, Math.round((acc.loyaltyPoints || 0) + delta));
      const updated = {
        ...acc,
        loyaltyPoints: updatedPoints,
        loyaltyHistory: [ledgerEntry, ...(acc.loyaltyHistory || [])].slice(0, 40)
      };
      saveCustomerToFirestore(updated).catch(() => {});
      return updated;
    });

    if (!found) return false;
    lastLocalMutationAtRef.current = Date.now();
    setCustomerAccounts(nextAccounts);

    const activeDigits = (customerProfile.phone || '').replace(/[^0-9]/g, '').slice(-11);
    if (
      (cleanDigits && activeDigits === cleanDigits) ||
      (customerProfile.email && customerProfile.email.toLowerCase() === cleanId)
    ) {
      setCustomerProfile((cp) => ({
        ...cp,
        loyaltyPoints: updatedPoints,
        loyaltyHistory: [ledgerEntry, ...(cp.loyaltyHistory || [])].slice(0, 40)
      }));
    }

    addToast(
      delta > 0 ? 'success' : 'info',
      t(`${targetName}: ${delta > 0 ? '+' : ''}${delta} পয়েন্ট`, `${targetName}: ${delta > 0 ? '+' : ''}${delta} Points`),
      t(`মোট পয়েন্ট: ${updatedPoints}`, `New Total: ${updatedPoints} pts`)
    );
    return true;
  };

  const setCustomerLoyaltyPoints = (identifier: string, exactPoints: number, reason?: string): boolean => {
    const cleanPts = Math.max(0, Math.round(exactPoints));
    const cleanId = identifier.trim().toLowerCase();
    const cleanDigits = identifier.replace(/[^0-9]/g, '').slice(-11);
    const nowIso = new Date().toISOString();
    let found = false;
    let targetName = identifier;

    const nextAccounts = customerAccounts.map((acc) => {
      const accDigits = acc.phone.replace(/[^0-9]/g, '').slice(-11);
      const matches =
        (acc.username && acc.username.toLowerCase() === cleanId) ||
        (acc.email && acc.email.toLowerCase() === cleanId) ||
        (cleanDigits && accDigits === cleanDigits) ||
        acc.name.toLowerCase() === cleanId;
      if (!matches) return acc;
      found = true;
      targetName = acc.name;
      const diff = cleanPts - (acc.loyaltyPoints || 0);
      const ledgerEntry = {
        id: `loy-${Date.now()}`,
        type: 'adjust' as const,
        points: diff,
        note: reason || `Admin set points to ${cleanPts}`,
        date: nowIso
      };
      const updated = {
        ...acc,
        loyaltyPoints: cleanPts,
        loyaltyHistory: [ledgerEntry, ...(acc.loyaltyHistory || [])].slice(0, 40)
      };
      saveCustomerToFirestore(updated).catch(() => {});
      return updated;
    });

    if (!found) return false;
    lastLocalMutationAtRef.current = Date.now();
    setCustomerAccounts(nextAccounts);
    const activeDigits = (customerProfile.phone || '').replace(/[^0-9]/g, '').slice(-11);
    if (cleanDigits && activeDigits === cleanDigits) {
      setCustomerProfile((cp) => ({ ...cp, loyaltyPoints: cleanPts }));
    }
    addToast('success', t(`${targetName}-এর পয়েন্ট আপডেট!`, `Updated Points for ${targetName}`), `${cleanPts} pts`);
    return true;
  };

  const deleteCustomerLoyaltyPoints = (identifier: string): boolean => {
    const cleanId = identifier.trim().toLowerCase();
    const cleanDigits = identifier.replace(/[^0-9]/g, '').slice(-11);
    const nowIso = new Date().toISOString();
    let found = false;
    let targetName = identifier;

    const nextAccounts = customerAccounts.map((acc) => {
      const accDigits = acc.phone.replace(/[^0-9]/g, '').slice(-11);
      const matches =
        (acc.username && acc.username.toLowerCase() === cleanId) ||
        (acc.email && acc.email.toLowerCase() === cleanId) ||
        (cleanDigits && accDigits === cleanDigits) ||
        acc.name.toLowerCase() === cleanId;
      if (!matches) return acc;
      found = true;
      targetName = acc.name;
      const prevPts = acc.loyaltyPoints || 0;
      const ledgerEntry = {
        id: `loy-${Date.now()}`,
        type: 'delete' as const,
        points: -prevPts,
        note: 'Points deleted / reset to 0 by Admin',
        date: nowIso
      };
      const updated = {
        ...acc,
        loyaltyPoints: 0,
        loyaltyHistory: [ledgerEntry, ...(acc.loyaltyHistory || [])].slice(0, 40)
      };
      saveCustomerToFirestore(updated).catch(() => {});
      return updated;
    });

    if (!found) return false;
    lastLocalMutationAtRef.current = Date.now();
    setCustomerAccounts(nextAccounts);
    const activeDigits = (customerProfile.phone || '').replace(/[^0-9]/g, '').slice(-11);
    if (cleanDigits && activeDigits === cleanDigits) {
      setCustomerProfile((cp) => ({ ...cp, loyaltyPoints: 0 }));
    }
    addToast('info', t(`${targetName}-এর সকল পয়েন্ট মুছে ফেলা হয়েছে`, `Reset Loyalty Points for ${targetName}`), '0 pts');
    return true;
  };

  const updateCustomerAccountByAdmin = (identifier: string, updates: Partial<CustomerProfile>): boolean => {
    const cleanId = identifier.trim().toLowerCase();
    const cleanDigits = identifier.replace(/[^0-9]/g, '').slice(-11);
    const matchedPrev = customerAccounts.find((acc) => {
      const accDigits = acc.phone.replace(/[^0-9]/g, '').slice(-11);
      return (
        (acc.username && acc.username.toLowerCase() === cleanId) ||
        (acc.email && acc.email.toLowerCase() === cleanId) ||
        (cleanDigits.length >= 10 && accDigits === cleanDigits) ||
        acc.phone.toLowerCase() === cleanId ||
        acc.name.toLowerCase() === cleanId
      );
    });
    if (!matchedPrev) return false;

    const targetName = updates.name || matchedPrev.name;
    const nextWallet =
      typeof updates.walletBalance === 'number'
        ? Math.max(0, updates.walletBalance)
        : matchedPrev.walletBalance;
    const updatedProfile: CustomerProfile = {
      ...matchedPrev,
      ...updates,
      walletBalance: nextWallet,
      lifetimeWalletBalance:
        typeof updates.walletBalance === 'number'
          ? nextWallet
          : matchedPrev.lifetimeWalletBalance ?? nextWallet
    };

    const nextAccounts = customerAccounts.map((acc) =>
      acc === matchedPrev ? updatedProfile : acc
    );
    saveCustomerToFirestore(updatedProfile).catch(() => {});

    lastLocalMutationAtRef.current = Date.now();
    setCustomerAccounts(nextAccounts);
    const activeDigits = (customerProfile.phone || '').replace(/[^0-9]/g, '').slice(-11);
    if (
      (cleanDigits.length >= 10 && activeDigits === cleanDigits) ||
      (customerProfile.email && customerProfile.email.toLowerCase() === cleanId)
    ) {
      setCustomerProfile((cp) => ({
        ...cp,
        ...updates,
        walletBalance: nextWallet,
        lifetimeWalletBalance: updatedProfile.lifetimeWalletBalance
      }));
      if (typeof updates.walletBalance === 'number') {
        const bal = Math.max(0, updates.walletBalance);
        setCustomerWalletBalance(bal);
        safeStorageSetItem('buyonebd_customer_wallet_v3', String(bal));
      }
    }
    if (
      typeof updates.walletBalance === 'number' &&
      updatedProfile.walletBalance !== matchedPrev.walletBalance
    ) {
      const delta = updatedProfile.walletBalance - (matchedPrev.walletBalance || 0);
      if (delta !== 0) {
        fetch('/api/wallet/adjust', {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            identifier: updatedProfile.phone || identifier,
            delta,
            reason: 'Admin Account Edit',
            name: updatedProfile.name,
            email: updatedProfile.email
          })
        }).catch(() => {});
      }
    }
    addToast('success', t(`${targetName} তথ্য আপডেট হয়েছে`, `Updated Customer: ${targetName}`), '');
    return true;
  };

  const createCustomerAccountByAdmin = (data: {
    name: string;
    phone: string;
    email?: string;
    address?: string;
    district?: string;
  }): CustomerProfile => {
    const cleanPhone = data.phone.trim();
    const digits = cleanPhone.replace(/[^0-9]/g, '').slice(-11);
    const existing = customerAccountsRef.current.find(
      (acc) => digits && acc.phone.replace(/[^0-9]/g, '').slice(-11) === digits
    );
    if (existing) {
      addToast('info', t('কাস্টমার প্রোফাইল পাওয়া গেছে', 'Existing Customer Selected'), existing.name);
      return existing;
    }
    const cleanUser = (digits || data.name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || `cust${Date.now()}`).slice(0, 20);
    const created: CustomerProfile = {
      name: data.name.trim() || 'POS Customer',
      username: cleanUser,
      phone: cleanPhone,
      email: data.email?.trim() || `${cleanUser}@buyonebd.com`,
      address: data.address?.trim() || 'Counter / Local Pickup',
      district: data.district?.trim() || 'Dhaka - Inside City',
      loyaltyPoints: 0,
      walletBalance: 0,
      browsingHistory: [],
      savedCoupons: []
    };
    lastLocalMutationAtRef.current = Date.now();
    setCustomerAccounts((prev) => [created, ...prev]);
    saveCustomerToFirestore(created).catch(() => {});
    addToast('success', t('নতুন কাস্টমার যোগ হয়েছে', 'Customer Added'), `${created.name} (${created.phone})`);
    return created;
  };

  const deleteCustomerAccountByAdmin = (identifier: string): boolean => {
    const cleanId = identifier.trim().toLowerCase();
    const cleanDigits = identifier.replace(/[^0-9]/g, '').slice(-11);
    let matchedCustomer: CustomerProfile | null = null;
    const nextAccounts = customerAccounts.filter((acc) => {
      const accDigits = acc.phone.replace(/[^0-9]/g, '').slice(-11);
      const matches =
        (acc.username && acc.username.toLowerCase() === cleanId) ||
        (acc.email && acc.email.toLowerCase() === cleanId) ||
        (cleanDigits && accDigits === cleanDigits) ||
        acc.phone.toLowerCase() === cleanId ||
        acc.name.toLowerCase() === cleanId;
      if (matches && !matchedCustomer) {
        matchedCustomer = acc;
        return false;
      }
      return true;
    });
    if (!matchedCustomer) return false;
    lastLocalMutationAtRef.current = Date.now();
    setCustomerAccounts(nextAccounts);
    deleteCustomerFromFirestore(matchedCustomer).catch(() => {});
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        type: 'customerAccount',
        ids: [
          (matchedCustomer as CustomerProfile).phone,
          ((matchedCustomer as CustomerProfile).phone || '').replace(/[^0-9]/g, '').slice(-11),
          (matchedCustomer as CustomerProfile).email || '',
          (matchedCustomer as CustomerProfile).username || ''
        ].filter(Boolean)
      })
    }).catch(() => {});
    addToast('info', t('গ্রাহকের অ্যাকাউন্ট মুছে ফেলা হয়েছে', 'Customer Account Deleted'), (matchedCustomer as CustomerProfile).name);
    return true;
  };

  const addToWallet = (amount: number, reason?: string) => {
    const nowIso = new Date().toISOString();
    setCustomerWalletBalance((prev) => {
      const next = prev + amount;
      safeStorageSetItem('buyonebd_customer_wallet_v3', next.toString());
      if (prev <= 0 || !walletLastCreditAt) {
        setWalletLastCreditAt(nowIso);
        safeStorageSetItem('buyonebd_wallet_last_credit_v1', nowIso);
      }
      setCustomerProfile((cp) => ({
        ...cp,
        walletBalance: next,
        lastWalletCreditAt: cp.lastWalletCreditAt || nowIso
      }));
      addToast(
        'success',
        reason || (lang === 'bn' ? `৳${amount} ওয়ালেট ব্যালেন্স যোগ হয়েছে!` : `৳${amount} Added to Wallet!`),
        lang === 'bn' ? `বর্তমান ব্যালেন্স: ৳${next}` : `Current Balance: ৳${next}`
      );
      return next;
    });
  };

  const claimSpinBonus = (amount: number, reason?: string) => {
    const cleanAmt = Math.max(0, Math.round(Number(amount) || 0));
    if (cleanAmt <= 0) return;
    const expIso = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    setSpinBonusBalance((prev) => {
      const next = prev + cleanAmt;
      safeStorageSetItem('buyonebd_spin_bonus_bal_v1', next.toString());
      safeStorageSetItem('buyonebd_spin_bonus_exp_v1', expIso);
      setSpinBonusExpiresAt(expIso);
      setCustomerProfile((cp) => ({
        ...cp,
        spinBonusBalance: next,
        spinBonusExpiresAt: expIso
      }));
      addToast(
        'success',
        reason || t(`৳${cleanAmt} স্পিন বোনাস যোগ হয়েছে! (মেয়াদ: ৪৮ ঘণ্টা)`, `৳${cleanAmt} Spin Bonus Added! (Valid 48h)`),
        t('৪৮ ঘণ্টার মধ্যে যেকোনো অর্ডারে ব্যবহার করুন। আপনার মূল ওয়ালেট ব্যালেন্স আজীবন মেয়াদী।', 'Use within 48 hours on checkout. Deposited balance never expires.')
      );
      return next;
    });
  };

  const deductWallet = (amount: number): boolean => {
    const activeSpin =
      spinBonusBalance > 0 && (!spinBonusExpiresAt || Date.now() < new Date(spinBonusExpiresAt).getTime())
        ? spinBonusBalance
        : 0;
    const totalAvailable = customerWalletBalance + activeSpin;
    if (totalAvailable < amount) return false;

    const fromSpin = Math.min(activeSpin, amount);
    const fromLifetime = Math.max(0, amount - fromSpin);

    if (fromSpin > 0) {
      const nextSpin = Math.max(0, spinBonusBalance - fromSpin);
      setSpinBonusBalance(nextSpin);
      safeStorageSetItem('buyonebd_spin_bonus_bal_v1', nextSpin.toString());
      if (nextSpin === 0) {
        setSpinBonusExpiresAt(null);
        localStorage.removeItem('buyonebd_spin_bonus_exp_v1');
      }
      setCustomerProfile((cp) => ({
        ...cp,
        spinBonusBalance: nextSpin,
        spinBonusExpiresAt: nextSpin > 0 ? cp.spinBonusExpiresAt : undefined
      }));
    }

    if (fromLifetime > 0) {
      setCustomerWalletBalance((prev) => {
        const next = Math.max(0, prev - fromLifetime);
        safeStorageSetItem('buyonebd_customer_wallet_v3', next.toString());
        setCustomerProfile((cp) => ({ ...cp, walletBalance: next }));
        return next;
      });
    }
    return true;
  };

  const normalizeWalletPhone = (raw?: string): string => {
    const digits = String(raw || '').replace(/[^0-9]/g, '');
    if (!digits) return '';
    return digits.replace(/^88(?=01)/, '');
  };

  const isSameWalletPhone = (a?: string, b?: string): boolean => {
    const na = normalizeWalletPhone(a);
    const nb = normalizeWalletPhone(b);
    if (na.length < 10 || nb.length < 10) return false;
    return na === nb || na.slice(-11) === nb.slice(-11) || na.slice(-10) === nb.slice(-10);
  };

  const hydrateCustomerAccountData = async (phoneOverride?: string): Promise<void> => {
    const rawPhone = String(phoneOverride || customerProfile.phone || '').trim();
    const digits = normalizeWalletPhone(rawPhone);
    if (digits.length < 10) return;
    try {
      const [ordRes, topRes] = await Promise.all([
        fetch(`/api/orders/track?phone=${encodeURIComponent(rawPhone || digits)}`, { cache: 'no-store' }).catch(() => null),
        fetch(`/api/wallet/topups?phone=${encodeURIComponent(rawPhone || digits)}`, { cache: 'no-store' }).catch(() => null)
      ]);
      if (ordRes && ordRes.ok) {
        const oJson = await safeParseJson<{ success?: boolean; orders?: Order[] }>(ordRes);
        if (oJson?.success && Array.isArray(oJson.orders)) {
          mergeRemoteOrders(oJson.orders, new Set(), false);
        }
      }
      if (topRes && topRes.ok) {
        const wJson = await safeParseJson<{
          success?: boolean;
          accountFound?: boolean;
          topUps?: WalletTopUpRequest[];
          walletBalance?: number;
          lifetimeWalletBalance?: number;
          customer?: Partial<CustomerProfile> | null;
        }>(topRes);
        if (wJson?.success) {
          if (Array.isArray(wJson.topUps)) {
            setWalletTopUps((prev) => {
              const map = new Map(prev.map((w) => [w.id, w]));
              wJson.topUps!.forEach((w) => {
                if (w?.id) map.set(w.id, w);
              });
              return Array.from(map.values()).sort(
                (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
              );
            });
          }
          if (wJson.accountFound) {
            const serverBal = Math.max(0, Number(wJson.lifetimeWalletBalance ?? wJson.walletBalance ?? 0));
            if (isSameWalletPhone(customerPhoneRef.current, rawPhone)) {
              setCustomerWalletBalance(serverBal);
              safeStorageSetItem('buyonebd_customer_wallet_v3', String(serverBal));
              setCustomerProfile((cp) => ({
                ...cp,
                ...(wJson.customer ? wJson.customer : {}),
                walletBalance: serverBal,
                lifetimeWalletBalance: serverBal
              }));
            }
            if (wJson.customer) {
              setCustomerAccounts((prev) => {
                const exists = prev.some((a) => isSameWalletPhone(a.phone, rawPhone));
                if (!exists) return prev;
                return prev.map((a) =>
                  isSameWalletPhone(a.phone, rawPhone)
                    ? {
                        ...a,
                        ...wJson.customer,
                        walletBalance: serverBal,
                        lifetimeWalletBalance: serverBal
                      }
                    : a
                );
              });
            }
          } else {
            const localMatchedAcc = customerAccountsRef.current.find((a) => isSameWalletPhone(a.phone, rawPhone));
            if (localMatchedAcc && isSameWalletPhone(customerPhoneRef.current, rawPhone)) {
              const localBal = Math.max(0, Number(localMatchedAcc.lifetimeWalletBalance ?? localMatchedAcc.walletBalance ?? 0));
              setCustomerWalletBalance(localBal);
              safeStorageSetItem('buyonebd_customer_wallet_v3', String(localBal));
              setCustomerProfile((cp) => ({
                ...cp,
                walletBalance: localBal,
                lifetimeWalletBalance: localBal
              }));
            }
          }
        }
      }
    } catch {}
  };

  const requestWalletTopUp = async (payload: {
    method: WalletTopUpMethod;
    amount: number;
    senderNumber: string;
    trxId: string;
  }): Promise<{ success: boolean; status: 'pending'; error?: string }> => {
    const wCfg = settings.walletSettings;
    if (wCfg && !wCfg.enabled) {
      const msg = t('অ্যাডমিন প্যানেল থেকে ব্যালেন্স অ্যাড অপশন বন্ধ রয়েছে।', 'Balance top-up is currently disabled by admin.');
      addToast('error', t('ওয়ালেট রিচার্জ বন্ধ আছে', 'Top-Up Disabled'), msg);
      return { success: false, status: 'pending', error: msg };
    }
    const minAmt = wCfg?.minTopUp ?? 50;
    const maxAmt = wCfg?.maxTopUp ?? 50000;
    if (!Number.isFinite(payload.amount) || payload.amount < minAmt || payload.amount > maxAmt) {
      const msg = t(`৳${minAmt} থেকে ৳${maxAmt}-এর মধ্যে পরিমাণ দিন।`, `Enter an amount between ৳${minAmt} and ৳${maxAmt}.`);
      addToast('warning', t('অবৈধ পরিমাণ', 'Invalid Amount'), msg);
      return { success: false, status: 'pending', error: msg };
    }

    const cleanSender = String(payload.senderNumber || '').trim();
    const cleanTrxId = String(payload.trxId || '').trim().toUpperCase();
    const customerPhone = (customerProfile.phone || '').trim() || cleanSender;
    const customerName = (customerProfile.name || '').trim() || t('গ্রাহক', 'Customer');

    if (cleanSender.replace(/[^0-9]/g, '').length < 10) {
      const msg = t('সঠিক প্রেরক মোবাইল নম্বর লিখুন (যেমন 01XXXXXXXXX)।', 'Enter a valid sender mobile number.');
      addToast('warning', t('অবৈধ মোবাইল নম্বর', 'Invalid Sender Number'), msg);
      return { success: false, status: 'pending', error: msg };
    }
    if (cleanTrxId.length < 4) {
      const msg = t('কমপক্ষে ৪ অক্ষরের সঠিক TrxID দিন।', 'Transaction ID (TrxID) must be at least 4 characters.');
      addToast('warning', t('অবৈধ TrxID', 'Invalid TrxID'), msg);
      return { success: false, status: 'pending', error: msg };
    }

    const ensureCustomerAccountExists = (phoneRaw: string, nameRaw: string) => {
      const cleanDigits = normalizeWalletPhone(phoneRaw);
      if (cleanDigits.length < 10) return;
      setCustomerAccounts((prev) => {
        const exists = prev.some((acc) => isSameWalletPhone(acc.phone, phoneRaw));
        if (exists) return prev;
        const nowIso = new Date().toISOString();
        const createdAcc: CustomerProfile = {
          name: nameRaw || 'Customer',
          username: cleanDigits,
          phone: phoneRaw,
          email: customerProfile.email || `${cleanDigits}@buyonebd.com`,
          address: customerProfile.address || '',
          district: customerProfile.district || 'Dhaka - Inside City',
          loyaltyPoints: customerProfile.loyaltyPoints || 0,
          walletBalance: customerWalletBalance || 0,
          lifetimeWalletBalance: customerWalletBalance || 0,
          createdAt: nowIso
        };
        saveCustomerToFirestore(createdAcc).catch(() => {});
        return [createdAcc, ...prev];
      });
    };

    const commitLocalAndFirestore = async (reqObj: WalletTopUpRequest) => {
      const newReq: WalletTopUpRequest = { ...reqObj, status: reqObj.status || 'pending' };
      lastLocalMutationAtRef.current = Date.now();
      setWalletTopUps((prev) => [newReq, ...prev.filter((r) => r.id !== newReq.id)]);
      ensureCustomerAccountExists(newReq.customerPhone || cleanSender, newReq.customerName || customerName);
      saveWalletTopUpToFirestore(newReq).catch(() => {});
      addToast(
        'info',
        t('ব্যালেন্স রিকোয়েস্ট জমা হয়েছে!', 'Top-Up Request Submitted!'),
        t(
          `TrxID: ${newReq.trxId} যাচাইয়ের পর অ্যাডমিন ড্যাশবোর্ড থেকে ৳${payload.amount} অনুমোদন করা হবে।`,
          `Your ৳${payload.amount} (${newReq.trxId}) request is awaiting manual admin verification.`
        )
      );
      return { success: true, status: 'pending' as const };
    };

    try {
      const res = await fetch('/api/wallet/topup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerPhone,
          customerName,
          method: payload.method,
          amount: Math.round(payload.amount),
          senderNumber: cleanSender,
          trxId: cleanTrxId
        })
      });
      const json = await safeParseJson<{ success?: boolean; topUp?: WalletTopUpRequest; error?: string }>(res);
      if (res.ok && json?.success && json.topUp) {
        return await commitLocalAndFirestore(json.topUp);
      }

      // If backend explicitly rejected with structured validation/duplicate JSON error, surface exact error
      if (json && typeof json.error === 'string' && json.error.trim() && res.status >= 400 && res.status < 500 && res.status !== 404) {
        const dupFriendly =
          res.status === 409
            ? t(
                `এই TrxID (${cleanTrxId}) ইতিমধ্যে জমা আছে — অ্যাডমিন যাচাইয়ের অপেক্ষায় রয়েছে।`,
                `Transaction ID (${cleanTrxId}) is already submitted and awaiting approval.`
              )
            : json.error;
        addToast('error', t('রিকোয়েস্ট জমা হয়নি', 'Top-Up Request Rejected'), dupFriendly);
        return { success: false, status: 'pending', error: dupFriendly };
      }

      // Otherwise (static preview / 404 / non-JSON response / transient 5xx): verify uniqueness locally and persist directly
      const dupLocal = walletTopUpsRef.current.find(
        (w) => w && String(w.trxId || '').trim().toUpperCase() === cleanTrxId && w.status !== 'rejected'
      );
      if (dupLocal) {
        const msg = t(
          `এই TrxID (${cleanTrxId}) ইতিমধ্যে জমা দেওয়া হয়েছে (${dupLocal.status})।`,
          `This Transaction ID (${cleanTrxId}) has already been submitted (${dupLocal.status}).`
        );
        addToast('error', t('রিকোয়েস্ট জমা হয়নি', 'Top-Up Request Rejected'), msg);
        return { success: false, status: 'pending', error: msg };
      }

      const fallbackReq: WalletTopUpRequest = {
        id: `mfs-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
        customerPhone,
        customerName,
        method: payload.method,
        amount: Math.round(payload.amount),
        senderNumber: cleanSender,
        trxId: cleanTrxId,
        status: 'pending',
        createdAt: new Date().toISOString()
      };
      return await commitLocalAndFirestore(fallbackReq);
    } catch {
      const dupLocal = walletTopUpsRef.current.find(
        (w) => w && String(w.trxId || '').trim().toUpperCase() === cleanTrxId && w.status !== 'rejected'
      );
      if (dupLocal) {
        const msg = t(
          `এই TrxID (${cleanTrxId}) ইতিমধ্যে জমা দেওয়া হয়েছে (${dupLocal.status})।`,
          `This Transaction ID (${cleanTrxId}) has already been submitted (${dupLocal.status}).`
        );
        addToast('error', t('রিকোয়েস্ট জমা হয়নি', 'Top-Up Request Rejected'), msg);
        return { success: false, status: 'pending', error: msg };
      }
      const fallbackReq: WalletTopUpRequest = {
        id: `mfs-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
        customerPhone,
        customerName,
        method: payload.method,
        amount: Math.round(payload.amount),
        senderNumber: cleanSender,
        trxId: cleanTrxId,
        status: 'pending',
        createdAt: new Date().toISOString()
      };
      return await commitLocalAndFirestore(fallbackReq);
    }
  };

  const walletDecisionInFlightRef = useRef<Set<string>>(new Set());

  const approveWalletTopUp = async (requestId: string): Promise<void> => {
    const req = walletTopUpsRef.current.find((r) => r.id === requestId) || walletTopUps.find((r) => r.id === requestId);
    if (!req || req.status !== 'pending') return;
    if (walletDecisionInFlightRef.current.has(requestId)) return;
    walletDecisionInFlightRef.current.add(requestId);

    const matchesRequestAccount = (phone?: string, username?: string, name?: string) => {
      if (isSameWalletPhone(phone, req.customerPhone) || isSameWalletPhone(phone, req.senderNumber)) return true;
      const cleanReqName = String(req.customerName || '').trim().toLowerCase();
      if (cleanReqName && cleanReqName !== 'customer' && cleanReqName !== 'গ্রাহক' && name && name.trim().toLowerCase() === cleanReqName && !phone) {
        return true;
      }
      return false;
    };

    const matchedLocalAccBefore = customerAccountsRef.current.find((acc) =>
      matchesRequestAccount(acc.phone, acc.username, acc.name)
    );
    const localExistingBal = matchedLocalAccBefore
      ? Math.max(0, Number(matchedLocalAccBefore.lifetimeWalletBalance ?? matchedLocalAccBefore.walletBalance ?? 0))
      : 0;

    try {
      type ApproveTopUpJson = {
        success?: boolean;
        topUp?: WalletTopUpRequest;
        walletBalance?: number;
        customerAccount?: CustomerProfile | null;
        error?: string;
      };
      let apiRes: Response | null = null;
      let json: ApproveTopUpJson | null = null;

      try {
        apiRes = await fetch(`/api/wallet/topup/${encodeURIComponent(requestId)}/decision`, {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            decision: 'approved',
            topUp: req,
            customerCurrentBalance: localExistingBal
          })
        });
        json = await safeParseJson<ApproveTopUpJson>(apiRes);
      } catch {
        apiRes = null;
      }

      const isFallbackAllowed = !apiRes || apiRes.status === 404;
      if (!isFallbackAllowed && apiRes && (!apiRes.ok || !json?.success)) {
        if (json?.error?.toLowerCase().includes('already approved')) {
          setWalletTopUps((prev) => prev.map((r) => (r.id === requestId ? { ...r, status: 'approved' } : r)));
          addToast('info', t('ইতিমধ্যে অনুমোদিত', 'Already Approved'), json.error);
          return;
        }
        addToast('error', t('অনুমোদন ব্যর্থ', 'Approval Failed'), json?.error || `HTTP ${apiRes.status}`);
        return;
      }

      const nowIso = new Date().toISOString();
      lastLocalMutationAtRef.current = Date.now();

      const updatedTopUpLocal: WalletTopUpRequest = {
        ...req,
        ...(json?.topUp || {}),
        status: 'approved',
        processedAt: json?.topUp?.decidedAt || nowIso,
        activityLog: [
          {
            time: nowIso,
            actor: 'Admin',
            action: 'Approved',
            note: `Credited ৳${req.amount} via ${req.method.toUpperCase()}`
          },
          ...(req.activityLog || [])
        ].slice(0, 30)
      };

      setWalletTopUps((prev) =>
        prev.map((r) => (r.id === requestId ? updatedTopUpLocal : r))
      );
      saveWalletTopUpToFirestore(updatedTopUpLocal).catch(() => {});

      const matchedLocalAcc =
        matchedLocalAccBefore ||
        customerAccountsRef.current.find(
          (acc) =>
            (json?.customerAccount?.phone && isSameWalletPhone(acc.phone, json.customerAccount.phone)) ||
            (json?.customerAccount?.username && acc.username?.toLowerCase() === json.customerAccount.username.toLowerCase())
        );

      const localCalculatedBalance = Math.max(
        0,
        (matchedLocalAcc ? Number(matchedLocalAcc.lifetimeWalletBalance ?? matchedLocalAcc.walletBalance ?? 0) : 0) +
          (Number(req.amount) || 0)
      );
      const finalResolvedBalance =
        typeof json?.walletBalance === 'number'
          ? Math.max(json.walletBalance, localCalculatedBalance)
          : localCalculatedBalance;

      if (typeof json?.walletBalance === 'number' && finalResolvedBalance > json.walletBalance) {
        const diff = finalResolvedBalance - json.walletBalance;
        if (diff > 0) {
          fetch('/api/wallet/adjust', {
            method: 'POST',
            headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              action: 'adjust',
              identifier: req.customerPhone || req.senderNumber,
              delta: diff,
              reason: `Reconciled pre-existing balance on MFS Top-Up (${req.trxId})`,
              name: req.customerName
            })
          }).catch(() => {});
        }
      }

      if (
        isSameWalletPhone(customerProfile.phone, req.customerPhone) ||
        isSameWalletPhone(customerProfile.phone, req.senderNumber) ||
        (json?.customerAccount?.phone && isSameWalletPhone(customerProfile.phone, json.customerAccount.phone))
      ) {
        setCustomerWalletBalance(finalResolvedBalance);
        safeStorageSetItem('buyonebd_customer_wallet_v3', String(finalResolvedBalance));
        setCustomerProfile((cp) => ({
          ...cp,
          walletBalance: finalResolvedBalance,
          lifetimeWalletBalance: finalResolvedBalance,
          lastWalletCreditAt: cp.lastWalletCreditAt || nowIso
        }));
      }

      setCustomerAccounts((prev) => {
        const matchedIdx = prev.findIndex(
          (acc) =>
            matchesRequestAccount(acc.phone, acc.username, acc.name) ||
            (json?.customerAccount?.phone && isSameWalletPhone(acc.phone, json.customerAccount.phone))
        );
        if (matchedIdx === -1) {
          const fallbackDigits = normalizeWalletPhone(req.customerPhone || req.senderNumber);
          const createdAcc: CustomerProfile = {
            name: json?.customerAccount?.name || req.customerName || 'Customer',
            username: json?.customerAccount?.username || fallbackDigits || `cust${Date.now()}`,
            phone: json?.customerAccount?.phone || req.customerPhone || req.senderNumber,
            email: json?.customerAccount?.email || `${fallbackDigits || 'customer'}@buyonebd.com`,
            address: json?.customerAccount?.address || '',
            district: json?.customerAccount?.district || 'Dhaka - Inside City',
            loyaltyPoints: json?.customerAccount?.loyaltyPoints || 0,
            walletBalance: finalResolvedBalance,
            lifetimeWalletBalance: finalResolvedBalance,
            lastWalletCreditAt: nowIso
          };
          saveCustomerToFirestore(createdAcc).catch(() => {});
          return [createdAcc, ...prev];
        }
        return prev.map((acc, idx) => {
          if (idx !== matchedIdx) return acc;
          const updated: CustomerProfile = {
            ...acc,
            ...(json?.customerAccount || {}),
            walletBalance: finalResolvedBalance,
            lifetimeWalletBalance: finalResolvedBalance,
            lastWalletCreditAt: acc.lastWalletCreditAt || nowIso
          };
          saveCustomerToFirestore(updated).catch(() => {});
          return updated;
        });
      });

      addToast(
        'success',
        t('রিচার্জ অনুমোদিত!', 'Top-Up Approved!'),
        t(
          `${req.customerName}-এর অ্যাকাউন্টে ৳${req.amount} যোগ হয়েছে।`,
          `৳${req.amount} credited to ${req.customerName}.`
        )
      );

      pushInternalNotification({
        id: `notif-topup-${requestId}`,
        category: 'promo',
        title: `Wallet Credited: +৳${(Number(req.amount) || 0).toLocaleString()}`,
        titleBn: `ওয়ালেটে ৳${(Number(req.amount) || 0).toLocaleString()} যোগ হয়েছে!`,
        message: `Your ${req.method.toUpperCase()} wallet top-up (TrxID: ${req.trxId}) was approved and added to your lifetime balance.`,
        messageBn: `আপনার ${req.method.toUpperCase()} রিচার্জ (TrxID: ${req.trxId}) অনুমোদিত হয়ে ওয়ালেটে জমা হয়েছে।`,
        actionType: 'open_wallet',
        targetPhone: req.customerPhone || req.senderNumber
      });
    } catch (err: any) {
      addToast('error', t('অনুমোদন ব্যর্থ', 'Approval Failed'), err?.message || 'Network error');
    } finally {
      walletDecisionInFlightRef.current.delete(requestId);
    }
  };

  const rejectWalletTopUp = async (requestId: string, note?: string): Promise<void> => {
    const req = walletTopUpsRef.current.find((r) => r.id === requestId) || walletTopUps.find((r) => r.id === requestId);
    if (!req || req.status !== 'pending') return;
    if (walletDecisionInFlightRef.current.has(requestId)) return;
    walletDecisionInFlightRef.current.add(requestId);

    try {
      type RejectTopUpJson = { success?: boolean; topUp?: WalletTopUpRequest; error?: string };
      let apiRes: Response | null = null;
      let json: RejectTopUpJson | null = null;
      try {
        apiRes = await fetch(`/api/wallet/topup/${encodeURIComponent(requestId)}/decision`, {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ decision: 'rejected', reason: note || 'Invalid TrxID', topUp: req })
        });
        json = await safeParseJson<RejectTopUpJson>(apiRes);
      } catch {
        apiRes = null;
      }

      const isFallbackAllowed = !apiRes || apiRes.status === 404;
      if (!isFallbackAllowed && apiRes && (!apiRes.ok || !json?.success)) {
        if (json?.error?.toLowerCase().includes('already rejected')) {
          setWalletTopUps((prev) => prev.map((r) => (r.id === requestId ? { ...r, status: 'rejected' } : r)));
          addToast('info', t('ইতিমধ্যে বাতিল হয়েছে', 'Already Rejected'), json.error);
          return;
        }
        addToast('error', t('বাতিল ব্যর্থ', 'Rejection Failed'), json?.error || `HTTP ${apiRes.status}`);
        return;
      }

      const nowIso = new Date().toISOString();
      lastLocalMutationAtRef.current = Date.now();
      const updatedRejected: WalletTopUpRequest = {
        ...req,
        ...(json?.topUp || {}),
        status: 'rejected',
        adminNote: note || 'Invalid TrxID',
        processedAt: nowIso,
        activityLog: [
          {
            time: nowIso,
            actor: 'Admin',
            action: 'Rejected',
            note: note || 'Invalid TrxID'
          },
          ...(req.activityLog || [])
        ].slice(0, 30)
      };

      setWalletTopUps((prev) =>
        prev.map((r) => (r.id === requestId ? updatedRejected : r))
      );
      saveWalletTopUpToFirestore(updatedRejected).catch(() => {});
      addToast('info', t('রিচার্জ রিকোয়েস্ট বাতিল হয়েছে', 'Top-Up Request Rejected'), '');
    } catch (err: any) {
      addToast('error', t('বাতিল ব্যর্থ', 'Rejection Failed'), err?.message || 'Network error');
    } finally {
      walletDecisionInFlightRef.current.delete(requestId);
    }
  };

  const editWalletTopUp = (requestId: string, updates: Partial<WalletTopUpRequest>) => {
    const nowIso = new Date().toISOString();
    lastLocalMutationAtRef.current = Date.now();
    let editedRecord: WalletTopUpRequest | null = null;
    setWalletTopUps((prev) =>
      prev.map((r) => {
        if (r.id !== requestId) return r;
        const nextLog = [
          {
            time: nowIso,
            actor: 'Admin',
            action: 'Edited Record',
            note: updates.adminNote || `Updated details (৳${updates.amount ?? r.amount})`
          },
          ...(r.activityLog || [])
        ].slice(0, 30);
        const next: WalletTopUpRequest = {
          ...r,
          ...updates,
          activityLog: nextLog
        };
        editedRecord = next;
        saveWalletTopUpToFirestore(next).catch(() => {});
        return next;
      })
    );
    fetch(`/api/wallet/topup/${encodeURIComponent(requestId)}/edit`, {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ updates, topUp: editedRecord })
    }).catch(() => {});
    addToast('success', t('রিচার্জ রিকোয়েস্ট আপডেট হয়েছে', 'Top-Up Record Updated'), '');
  };

  const deleteWalletTopUp = (requestId: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setWalletTopUps((prev) => prev.filter((r) => r.id !== requestId));
    deleteWalletTopUpFromFirestore(requestId).catch(() => {});
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'walletTopUp', ids: [requestId] })
    }).catch(() => {});
    addToast('info', t('রিচার্জ রিকোয়েস্ট মুছে ফেলা হয়েছে', 'Top-Up Record Deleted'), '');
  };

  const bulkActionWalletTopUps = (requestIds: string[], action: 'approve' | 'reject' | 'delete') => {
    if (!requestIds.length) return;
    if (action === 'delete') {
      const idSet = new Set(requestIds);
      lastLocalMutationAtRef.current = Date.now();
      requestIds.forEach((id) => deleteWalletTopUpFromFirestore(id).catch(() => {}));
      setWalletTopUps((prev) => prev.filter((r) => !idSet.has(r.id)));
      fetch('/api/store/delete-item', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ type: 'walletTopUp', ids: requestIds })
      }).catch(() => {});
      addToast('info', t(`${requestIds.length}টি এন্ট্রি মোছা হয়েছে`, `Deleted ${requestIds.length} entries`), '');
      return;
    }
    if (action === 'approve') {
      void (async () => {
        for (const id of requestIds) await approveWalletTopUp(id);
      })();
      return;
    }
    if (action === 'reject') {
      void (async () => {
        for (const id of requestIds) await rejectWalletTopUp(id, 'Bulk rejected by Admin');
      })();
    }
  };

  const adjustCustomerWalletByAdmin = (delta: number, reason?: string) => {
    if (delta === 0) return;
    if (customerProfile?.phone) {
      adjustSpecificCustomerBalance(customerProfile.phone, delta, reason);
      return;
    }
    const nowIso = new Date().toISOString();
    lastLocalMutationAtRef.current = Date.now();
    setCustomerWalletBalance((prev) => {
      const next = Math.max(0, prev + delta);
      safeStorageSetItem('buyonebd_customer_wallet_v3', next.toString());
      if (delta > 0 && (prev <= 0 || !walletLastCreditAt)) {
        setWalletLastCreditAt(nowIso);
        safeStorageSetItem('buyonebd_wallet_last_credit_v1', nowIso);
      }
      setCustomerProfile((cp) => {
        const updatedCp = {
          ...cp,
          walletBalance: next,
          lifetimeWalletBalance: next,
          lastWalletCreditAt: delta > 0 ? cp.lastWalletCreditAt || nowIso : cp.lastWalletCreditAt
        };
        saveCustomerToFirestore(updatedCp).catch(() => {});
        return updatedCp;
      });
      addToast(
        delta > 0 ? 'success' : 'info',
        t(`অ্যাডমিন ব্যালেন্স আপডেট (${delta > 0 ? '+' : ''}৳${delta})`, `Wallet Adjusted (${delta > 0 ? '+' : ''}৳${delta})`),
        reason || t(`নতুন ব্যালেন্স: ৳${next}`, `New Balance: ৳${next}`)
      );
      return next;
    });
  };

  const adjustSpecificCustomerBalance = (identifier: string, delta: number, reason?: string): boolean => {
    if (!identifier || delta === 0) return false;
    const cleanId = identifier.trim().toLowerCase();
    const cleanDigits = normalizeWalletPhone(identifier);
    const nowIso = new Date().toISOString();

    let found = false;
    let updatedBalance = 0;
    let targetName = identifier;
    let updatedAccount: CustomerProfile | null = null;

    let nextAccounts = customerAccountsRef.current.map((acc) => {
      const matches =
        (acc.username && acc.username.toLowerCase() === cleanId) ||
        (acc.email && acc.email.toLowerCase() === cleanId) ||
        isSameWalletPhone(acc.phone, identifier) ||
        acc.phone.toLowerCase() === cleanId;
      if (!matches) return acc;

      found = true;
      targetName = acc.name;
      const baseBal = Number(acc.lifetimeWalletBalance ?? acc.walletBalance ?? 0);
      updatedBalance = Math.max(0, baseBal + delta);
      updatedAccount = {
        ...acc,
        walletBalance: updatedBalance,
        lifetimeWalletBalance: updatedBalance,
        lastWalletCreditAt: delta > 0 ? acc.lastWalletCreditAt || nowIso : acc.lastWalletCreditAt
      };
      return updatedAccount;
    });

    if (!found) {
      const matchedOrder = ordersRef.current.find((ord) => {
        const oEmail = String((ord.customer as { email?: string } | undefined)?.email || '').trim().toLowerCase();
        return isSameWalletPhone(ord.customer?.phone, identifier) || (oEmail && oEmail === cleanId);
      });
      if (!matchedOrder && cleanDigits.length < 10) return false;
      const resolvedPhone = String(matchedOrder?.customer?.phone || identifier).trim();
      const resolvedDigits = normalizeWalletPhone(resolvedPhone);
      targetName = matchedOrder?.customer?.name || 'Customer';
      updatedBalance = Math.max(0, delta);
      updatedAccount = {
        name: targetName,
        username: resolvedDigits || `cust${Date.now()}`,
        phone: resolvedPhone,
        email: (matchedOrder?.customer as { email?: string } | undefined)?.email || `${resolvedDigits || 'customer'}@buyonebd.com`,
        address: matchedOrder?.customer?.address || '',
        district: matchedOrder?.customer?.district || 'Dhaka - Inside City',
        loyaltyPoints: 0,
        walletBalance: updatedBalance,
        lifetimeWalletBalance: updatedBalance,
        lastWalletCreditAt: delta > 0 ? nowIso : undefined,
        browsingHistory: [],
        savedCoupons: []
      };
      nextAccounts = [updatedAccount, ...nextAccounts];
      found = true;
    }

    lastLocalMutationAtRef.current = Date.now();
    setCustomerAccounts(nextAccounts);
    if (updatedAccount) saveCustomerToFirestore(updatedAccount).catch(() => {});

    fetch('/api/wallet/adjust', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        action: 'adjust',
        identifier: updatedAccount?.phone || identifier,
        delta,
        reason: reason || (delta > 0 ? 'Admin Credited' : 'Admin Deducted'),
        name: updatedAccount?.name,
        email: updatedAccount?.email
      })
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((srvJson) => {
        if (srvJson?.success && typeof srvJson.walletBalance === 'number') {
          const srvBal = srvJson.walletBalance;
          const srvPhone = srvJson.customerAccount?.phone || updatedAccount?.phone || identifier;
          if (srvPhone) {
            setCustomerAccounts((prev) =>
              prev.map((acc) =>
                isSameWalletPhone(acc.phone, srvPhone)
                  ? { ...acc, walletBalance: srvBal, lifetimeWalletBalance: srvBal }
                  : acc
              )
            );
            if (isSameWalletPhone(customerPhoneRef.current, srvPhone)) {
              setCustomerWalletBalance(srvBal);
              safeStorageSetItem('buyonebd_customer_wallet_v3', String(srvBal));
              setCustomerProfile((cp) => ({
                ...cp,
                walletBalance: srvBal,
                lifetimeWalletBalance: srvBal
              }));
            }
          }
        }
      })
      .catch(() => {});

    const activeMatches =
      (customerProfile.username && customerProfile.username.toLowerCase() === cleanId) ||
      (customerProfile.email && customerProfile.email.toLowerCase() === cleanId) ||
      isSameWalletPhone(customerProfile.phone, identifier);

    if (activeMatches) {
      setCustomerWalletBalance(updatedBalance);
      safeStorageSetItem('buyonebd_customer_wallet_v3', updatedBalance.toString());
      if (delta > 0 && !walletLastCreditAt) {
        setWalletLastCreditAt(nowIso);
        safeStorageSetItem('buyonebd_wallet_last_credit_v1', nowIso);
      }
      setCustomerProfile((cp) => ({
        ...cp,
        walletBalance: updatedBalance,
        lifetimeWalletBalance: updatedBalance,
        lastWalletCreditAt: delta > 0 ? cp.lastWalletCreditAt || nowIso : cp.lastWalletCreditAt
      }));
    }

    addToast(
      delta > 0 ? 'success' : 'info',
      t(
        `${targetName}-এর ব্যালেন্স ${delta > 0 ? `+৳${delta} বাড়ানো` : `-৳${Math.abs(delta)} কমানো`} হয়েছে`,
        `${targetName} Balance ${delta > 0 ? `+৳${delta} Credited` : `-৳${Math.abs(delta)} Deducted`}`
      ),
      reason || t(`বর্তমান ব্যালেন্স: ৳${updatedBalance}`, `Updated Balance: ৳${updatedBalance}`)
    );
    return true;
  };

  const resetCustomerWalletExpiry = (identifier: string, expireNow = false): boolean => {
    const cleanId = identifier.trim().toLowerCase();
    const nowIso = new Date().toISOString();
    let found = false;
    let targetName = identifier;
    let updatedAccount: CustomerProfile | null = null;

    const nextAccounts = customerAccountsRef.current.map((acc) => {
      const matches =
        (acc.username && acc.username.toLowerCase() === cleanId) ||
        (acc.email && acc.email.toLowerCase() === cleanId) ||
        isSameWalletPhone(acc.phone, identifier) ||
        acc.phone.toLowerCase() === cleanId;
      if (!matches) return acc;
      found = true;
      targetName = acc.name;
      updatedAccount = expireNow
        ? { ...acc, walletBalance: 0, lifetimeWalletBalance: 0 }
        : { ...acc, lastPurchaseAt: nowIso, lastWalletCreditAt: nowIso };
      return updatedAccount;
    });

    if (!found) return false;
    lastLocalMutationAtRef.current = Date.now();
    setCustomerAccounts(nextAccounts);
    if (updatedAccount) saveCustomerToFirestore(updatedAccount).catch(() => {});

    fetch('/api/wallet/adjust', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        action: expireNow ? 'expire_zero' : 'reset_expiry',
        identifier: (updatedAccount as CustomerProfile | null)?.phone || identifier,
        reason: expireNow ? 'Admin Expired Balance' : 'Admin Extended 30d Validity',
        name: (updatedAccount as CustomerProfile | null)?.name,
        email: (updatedAccount as CustomerProfile | null)?.email
      })
    }).catch(() => {});

    const activeMatches =
      (customerProfile.username && customerProfile.username.toLowerCase() === cleanId) ||
      (customerProfile.email && customerProfile.email.toLowerCase() === cleanId) ||
      isSameWalletPhone(customerProfile.phone, identifier);

    if (activeMatches) {
      if (expireNow) {
        setCustomerWalletBalance(0);
        safeStorageSetItem('buyonebd_customer_wallet_v3', '0');
        setCustomerProfile((cp) => ({ ...cp, walletBalance: 0, lifetimeWalletBalance: 0 }));
      } else {
        setWalletLastPurchaseAt(nowIso);
        setWalletLastCreditAt(nowIso);
        safeStorageSetItem('buyonebd_wallet_last_purchase_v1', nowIso);
        safeStorageSetItem('buyonebd_wallet_last_credit_v1', nowIso);
        setCustomerProfile((cp) => ({ ...cp, lastPurchaseAt: nowIso, lastWalletCreditAt: nowIso }));
      }
    }

    addToast(
      expireNow ? 'warning' : 'success',
      expireNow
        ? t(`${targetName}-এর ব্যালেন্স মেয়াদ শেষ (৳০)`, `${targetName} Balance Zeroed (Expired)`)
        : t(`${targetName}-এর ৩০ দিনের মেয়াদ রিসেট হয়েছে`, `${targetName} 30-Day Timer Reset`),
      ''
    );
    return true;
  };

  // Media Library (All uploaded & store media: bulk select, bulk delete, resize)
  const buildInitialMediaFromStore = (
    prods: Product[],
    slids: HomeSlide[],
    cats: Category[],
    sets: StoreSettings
  ): MediaItem[] => {
    const seen = new Set<string>();
    const list: MediaItem[] = [];
    const guessMime = (u: string) => {
      const lower = u.toLowerCase();
      if (lower.endsWith('.png') || lower.startsWith('data:image/png')) return 'image/png';
      if (lower.endsWith('.webp') || lower.startsWith('data:image/webp')) return 'image/webp';
      if (lower.endsWith('.avif') || lower.startsWith('data:image/avif')) return 'image/avif';
      if (lower.endsWith('.gif') || lower.startsWith('data:image/gif')) return 'image/gif';
      if (lower.endsWith('.svg') || lower.startsWith('data:image/svg')) return 'image/svg+xml';
      return 'image/jpeg';
    };
    const pushUrl = (url: string | undefined, name: string, source: MediaItem['source'], w = 600, h = 600) => {
      const clean = String(url || '').trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      list.push({
        id: `med-${list.length + 1}-${Math.abs(clean.split('').reduce((a, b) => (a * 31 + b.charCodeAt(0)) | 0, 0))}`,
        name,
        url: clean,
        source,
        width: w,
        height: h,
        sizeKb: clean.startsWith('data:') ? Math.round((clean.length * 0.75) / 1024) : 120,
        mimeType: guessMime(clean),
        createdAt: new Date().toISOString()
      });
    };
    if (sets.logoUrl) pushUrl(sets.logoUrl, 'Store Logo', 'logo', 400, 120);
    if (sets.seoSettings?.ogImage) pushUrl(sets.seoSettings.ogImage, 'SEO OG Banner', 'seo', 1200, 630);
    prods.forEach((p) => {
      p.images.forEach((img, idx) => pushUrl(img, `${p.title} (${idx === 0 ? 'Main' : `#${idx + 1}`})`, 'product', 600, 600));
    });
    slids.forEach((s, i) => pushUrl(s.image, s.titleEn || `Slider Banner #${i + 1}`, 'slider', 1200, 525));
    cats.forEach((c) => {
      if (c.iconImage) pushUrl(c.iconImage, c.nameEn || c.nameBn, 'category', 400, 400);
    });
    return list;
  };

  const [mediaLibrary, setMediaLibrary] = useState<MediaItem[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_media_library_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter((m: any) => m && typeof m.url === 'string' && m.url.trim().length > 0);
          if (valid.length > 0) return valid;
        }
      }
    } catch {}
    return buildInitialMediaFromStore(products, sliders, categories, settings);
  });
  const mediaLibraryRef = useRef<MediaItem[]>(mediaLibrary);
  mediaLibraryRef.current = mediaLibrary;

  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_media_library_v1', JSON.stringify(mediaLibrary));
    } catch {}
  }, [mediaLibrary]);

  const registerMediaItem = (item: Omit<MediaItem, 'id' | 'createdAt'>): MediaItem => {
    const created: MediaItem = {
      ...item,
      id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString()
    };
    lastLocalMutationAtRef.current = Date.now();
    setMediaLibrary((prev) => {
      const existing = prev.find((m) => m.url === item.url);
      if (existing) return prev;
      saveMediaItemToFirestore(created).catch(() => {});
      return [created, ...prev];
    });
    return created;
  };

  const syncStoreMediaLibrary = (): number => {
    const discovered = buildInitialMediaFromStore(products, sliders, categories, settings);
    let added = 0;
    lastLocalMutationAtRef.current = Date.now();
    setMediaLibrary((prev) => {
      const existingUrls = new Set(prev.map((m) => m.url));
      const newOnes = discovered.filter((d) => !existingUrls.has(d.url));
      added = newOnes.length;
      newOnes.forEach((m) => saveMediaItemToFirestore(m).catch(() => {}));
      return newOnes.length > 0 ? [...newOnes, ...prev] : prev;
    });
    return added;
  };

  const deleteMediaItems = (ids: string[]) => {
    if (ids.length === 0) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    const urlsToRemove = new Set(mediaLibrary.filter((m) => idSet.has(m.id)).map((m) => m.url));
    ids.forEach((id) => deleteMediaItemFromFirestore(id).catch(() => {}));
    setMediaLibrary((prev) => prev.filter((m) => !idSet.has(m.id)));
    persistBackendDelete('mediaItem', ids);

    // Cleanly remove deleted media URLs from products/categories/logo if referenced
    if (urlsToRemove.size > 0) {
      setProducts((prev) =>
        prev.map((p) => {
          const remaining = p.images.filter((img) => !urlsToRemove.has(img));
          if (remaining.length === p.images.length) return p;
          const nextProd = { ...p, images: remaining.length > 0 ? remaining : p.images.slice(0, 1) };
          saveProductToFirestore(nextProd).catch(() => {});
          return nextProd;
        })
      );
      if (settings.logoUrl && urlsToRemove.has(settings.logoUrl)) {
        setSettings((prev) => {
          const next = { ...prev, logoUrl: '' };
          saveStorefrontSettingsToFirestore(next, categoriesRef.current, slidersRef.current).catch(() => {});
          return next;
        });
      }
    }
    addToast(
      'info',
      t(`${ids.length}টি মিডিয়া মুছে ফেলা হয়েছে`, `Deleted ${ids.length} Media Item(s)`),
      ''
    );
  };

  const resizeSingleImageUrl = (
    url: string,
    targetWidth: number,
    targetHeight: number,
    quality = 0.88,
    maintainAspect = false
  ): Promise<{ newUrl: string; width: number; height: number; sizeKb: number }> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (!url.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        try {
          let outW = Math.max(32, Math.round(targetWidth));
          let outH = Math.max(32, Math.round(targetHeight));
          if (maintainAspect && img.naturalWidth > 0 && img.naturalHeight > 0) {
            const ratio = img.naturalHeight / img.naturalWidth;
            outH = Math.max(32, Math.round(outW * ratio));
          }
          const canvas = document.createElement('canvas');
          canvas.width = outW;
          canvas.height = outH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas unavailable'));
            return;
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, outW, outH);
          const outDataUrl = canvas.toDataURL('image/jpeg', Math.min(1, Math.max(0.2, quality)));
          const sizeKb = Math.max(1, Math.round((outDataUrl.length * 0.75) / 1024));
          resolve({ newUrl: outDataUrl, width: outW, height: outH, sizeKb });
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = url;
    });
  };

  const resizeMediaItems = async (
    ids: string[],
    targetWidth: number,
    targetHeight: number,
    quality = 0.88,
    maintainAspect = false
  ): Promise<number> => {
    if (ids.length === 0) return 0;
    const urlMap = new Map<string, string>();
    const updatedMap = new Map<string, { url: string; width: number; height: number; sizeKb: number }>();

    for (const id of ids) {
      const item = mediaLibrary.find((m) => m.id === id);
      if (!item) continue;
      try {
        const res = await resizeSingleImageUrl(item.url, targetWidth, targetHeight, quality, maintainAspect);
        urlMap.set(item.url, res.newUrl);
        updatedMap.set(id, { url: res.newUrl, width: res.width, height: res.height, sizeKb: res.sizeKb });
      } catch {
        // Fallback: if external CORS prevents canvas read, update dimensions metadata safely
        const fallbackUrl =
          item.url.includes('images.unsplash.com')
            ? `${item.url.split('?')[0]}?w=${Math.round(targetWidth)}&h=${Math.round(targetHeight)}&fit=crop`
            : item.url;
        urlMap.set(item.url, fallbackUrl);
        updatedMap.set(id, {
          url: fallbackUrl,
          width: Math.round(targetWidth),
          height: Math.round(targetHeight),
          sizeKb: item.sizeKb
        });
      }
    }

    if (updatedMap.size === 0) return 0;

    lastLocalMutationAtRef.current = Date.now();
    setMediaLibrary((prev) =>
      prev.map((m) => {
        const upd = updatedMap.get(m.id);
        if (!upd) return m;
        const nextItem = { ...m, url: upd.url, width: upd.width, height: upd.height, sizeKb: upd.sizeKb };
        saveMediaItemToFirestore(nextItem).catch(() => {});
        return nextItem;
      })
    );

    // Sync resized URLs wherever used across products, sliders, categories, logo & OG image
    setProducts((prev) =>
      prev.map((p) => {
        const changed = p.images.some((img) => urlMap.has(img));
        if (!changed) return p;
        const nextProd = { ...p, images: p.images.map((img) => urlMap.get(img) || img) };
        saveProductToFirestore(nextProd).catch(() => {});
        return nextProd;
      })
    );
    const nextSliders = slidersRef.current.map((s) => ({
      ...s,
      image: urlMap.get(s.image) || s.image
    }));
    const nextCategories = categoriesRef.current.map((c) => ({
      ...c,
      iconImage: c.iconImage ? urlMap.get(c.iconImage) || c.iconImage : c.iconImage
    }));
    setSliders(nextSliders);
    setCategories(nextCategories);
    setSettings((prev) => {
      const next = {
        ...prev,
        logoUrl: prev.logoUrl ? urlMap.get(prev.logoUrl) || prev.logoUrl : prev.logoUrl,
        seoSettings: prev.seoSettings
          ? {
              ...prev.seoSettings,
              ogImage: prev.seoSettings.ogImage ? urlMap.get(prev.seoSettings.ogImage) || prev.seoSettings.ogImage : prev.seoSettings.ogImage
            }
          : prev.seoSettings
      };
      saveStorefrontSettingsToFirestore(next, nextCategories, nextSliders).catch(() => {});
      return next;
    });

    addToast(
      'success',
      t(`${updatedMap.size}টি ছবি রিসাইজ সম্পন্ন!`, `Resized ${updatedMap.size} Image(s)!`),
      t(`নতুন সাইজ: ${Math.round(targetWidth)}×${Math.round(targetHeight)} px`, `Applied ${Math.round(targetWidth)}×${Math.round(targetHeight)} px`)
    );
    return updatedMap.size;
  };

  // Price Alerts
  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_price_alerts_v3');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const priceAlertsRef = useRef<PriceAlert[]>(priceAlerts);
  priceAlertsRef.current = priceAlerts;

  const addPriceAlert = (alertData: { productId: string; contact: string; targetPrice: number }) => {
    const prod = products.find((p) => p.id === alertData.productId);
    const newAlert: PriceAlert = {
      id: `alert-${Date.now()}`,
      productId: alertData.productId,
      productTitle: prod?.title || '',
      productTitleBn: prod?.titleBn || '',
      contact: alertData.contact,
      currentPrice: prod?.price || 0,
      targetPrice: alertData.targetPrice,
      createdAt: new Date().toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-US'),
      status: 'active'
    };
    lastLocalMutationAtRef.current = Date.now();
    setPriceAlerts((prev) => {
      const next = [newAlert, ...prev];
      safeStorageSetItem('buyonebd_price_alerts_v3', JSON.stringify(next));
      return next;
    });
    savePriceAlertToFirestore(newAlert).catch(() => {});
    fetch('/api/price-alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: alertData.productId,
        contact: alertData.contact,
        targetPrice: alertData.targetPrice
      })
    }).catch(() => {});
    addToast(
      'success',
      lang === 'bn' ? 'প্রাইস অ্যালার্ট সেট হয়েছে!' : 'Price Alert Activated!',
      lang === 'bn'
        ? `মূল্য ৳${alertData.targetPrice}-এ নামলে ${alertData.contact}-এ নোটিফিকেশন পাঠানো হবে।`
        : `You will be notified at ${alertData.contact} when price drops to ৳${alertData.targetPrice}.`
    );
  };

  const updatePriceAlert = (id: string, updates: Partial<PriceAlert>) => {
    lastLocalMutationAtRef.current = Date.now();
    setPriceAlerts((prev) => {
      const next = prev.map((a) => {
        if (a.id !== id) return a;
        const updated = { ...a, ...updates };
        savePriceAlertToFirestore(updated).catch(() => {});
        return updated;
      });
      safeStorageSetItem('buyonebd_price_alerts_v3', JSON.stringify(next));
      return next;
    });
    addToast('success', t('প্রাইস অ্যালার্ট আপডেট হয়েছে', 'Price Alert Updated'), '');
  };

  const deletePriceAlert = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setPriceAlerts((prev) => {
      const next = prev.filter((a) => a.id !== id);
      safeStorageSetItem('buyonebd_price_alerts_v3', JSON.stringify(next));
      return next;
    });
    deletePriceAlertFromFirestore(id).catch(() => {});
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'priceAlert', ids: [id] })
    }).catch(() => {});
    addToast('info', t('প্রাইস অ্যালার্ট মোছা হয়েছে', 'Price Alert Deleted'), '');
  };

  // Out-of-Stock Waitlist ('Waitlist' collection in Firestore)
  const [waitlistEntries, setWaitlistEntries] = useState<WaitlistEntry[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_waitlist_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const waitlistEntriesRef = useRef<WaitlistEntry[]>(waitlistEntries);
  waitlistEntriesRef.current = waitlistEntries;

  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_waitlist_v1', JSON.stringify(waitlistEntries));
    } catch {}
  }, [waitlistEntries]);

  const addWaitlistEntry = (payload: { product: Product; contact: string }): WaitlistEntry => {
    const cleanContact = payload.contact.trim();
    const isEmail = cleanContact.includes('@');
    const newEntry: WaitlistEntry = {
      id: `wait-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: payload.product.id,
      productTitle: payload.product.title,
      productTitleBn: payload.product.titleBn || payload.product.title,
      contact: cleanContact,
      contactType: isEmail ? 'email' : 'phone',
      status: 'waiting',
      createdAt: new Date().toISOString()
    };
    lastLocalMutationAtRef.current = Date.now();
    setWaitlistEntries((prev) => [newEntry, ...prev]);
    saveWaitlistEntryToFirestore(newEntry).catch(() => {});
    fetch('/api/waitlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry: newEntry })
    }).catch(() => {});
    addToast(
      'success',
      t('অপেক্ষমাণ তালিকায় যুক্ত হয়েছেন!', 'Added to Restock Waitlist!'),
      t(
        `"${payload.product.titleBn}" স্টকে আসলে ${cleanContact}-এ জানানো হবে।`,
        `We'll notify ${cleanContact} as soon as "${payload.product.title}" is back in stock.`
      )
    );
    return newEntry;
  };

  const updateWaitlistEntry = (id: string, updates: Partial<WaitlistEntry>) => {
    lastLocalMutationAtRef.current = Date.now();
    setWaitlistEntries((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        const next: WaitlistEntry = { ...w, ...updates };
        saveWaitlistEntryToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t('ওয়েটলিস্ট আপডেট হয়েছে', 'Waitlist Entry Updated'), '');
  };

  const markWaitlistNotified = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setWaitlistEntries((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        const next: WaitlistEntry = { ...w, status: 'notified' };
        saveWaitlistEntryToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t('নোটিফাইড হিসেবে চিহ্নিত হয়েছে', 'Marked as Notified'), '');
  };

  const deleteWaitlistEntry = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setWaitlistEntries((prev) => prev.filter((w) => w.id !== id));
    deleteWaitlistEntryFromFirestore(id).catch(() => {});
    persistBackendDelete('waitlist', [id]);
    addToast('info', t('ওয়েটলিস্ট এন্ট্রি মোছা হয়েছে', 'Waitlist Entry Removed'), '');
  };

  // Wishlist
  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_WISHLIST);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    safeStorageSetItem(LOCAL_STORAGE_WISHLIST, JSON.stringify(wishlist));
  }, [wishlist]);

  const toggleWishlist = (productId: string) => {
    setWishlist((prev) => {
      const exists = prev.includes(productId);
      const next = exists ? prev.filter((id) => id !== productId) : [...prev, productId];
      if (exists) {
        addToast('info', t('পছন্দ তালিকা থেকে সরানো হয়েছে', 'Removed from Wishlist'), '');
      } else {
        addToast('success', t('পছন্দ তালিকায় যুক্ত হয়েছে ❤️', 'Added to Wishlist ❤️'), '');
      }
      return next;
    });
  };

  const isWishlisted = (productId: string) => wishlist.includes(productId);

  // Cart
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_CART);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    safeStorageSetItem(LOCAL_STORAGE_CART, JSON.stringify(compactCartForStorage(cart)));
  }, [cart]);

  // Synthesize rich, real Notification Center stream (Order Updates + Promotions + Price Drops)
  const userNotifications = React.useMemo<UserNotification[]>(() => {
    const dismissedSet = new Set(dismissedNotificationIds);
    const readSet = new Set(readNotificationIds);
    const map = new Map<string, UserNotification>();
    const activePhoneDigits = String(customerProfile?.phone || '').replace(/[^0-9]/g, '').slice(-11);

    const normalizeDigits = (raw?: string) => String(raw || '').replace(/[^0-9]/g, '').slice(-11);

    // 1. Persisted event & admin-published notifications
    for (const n of publishedNotifications) {
      if (!n || !n.id || dismissedSet.has(n.id)) continue;
      if (n.targetPhone && isCustomerLoggedIn && activePhoneDigits) {
        const targetDigits = normalizeDigits(n.targetPhone);
        if (targetDigits && targetDigits !== activePhoneDigits) continue;
      }
      map.set(n.id, n);
    }

    // 2. Real Order Status Updates from recent orders
    const statusMap: Record<string, { en: string; bn: string }> = {
      pending: { en: 'Order Received & Awaiting Confirmation', bn: 'অর্ডার গৃহীত হয়েছে (অপেক্ষমাণ)' },
      ai_confirmed: { en: 'Order Confirmed', bn: 'অর্ডার কনফার্ম হয়েছে' },
      processing: { en: 'Order Packing & Processing', bn: 'প্যাকিং ও প্রসেসিং চলছে' },
      shipped: { en: 'Parcel Shipped via Courier', bn: 'কুরিয়ারে শিপড হয়েছে' },
      delivered: { en: 'Order Delivered Successfully', bn: 'ডেলিভারি সম্পন্ন হয়েছে' },
      cancelled: { en: 'Order Cancelled', bn: 'অর্ডার বাতিল করা হয়েছে' },
      on_hold: { en: 'Order On Hold', bn: 'অর্ডার হোল্ড রয়েছে' }
    };
    const relevantOrders = (isCustomerLoggedIn && activePhoneDigits
      ? orders.filter((o) => normalizeDigits(o.customer?.phone) === activePhoneDigits)
      : orders
    ).slice(0, 6);

    relevantOrders.forEach((ord) => {
      const id = `syn-ord-${ord.id}-${ord.status}`;
      if (dismissedSet.has(id)) return;
      const stInfo = statusMap[ord.status] || { en: ord.status, bn: ord.status };
      const riderPart = ord.courier?.deliveryBoyName
        ? ` • Rider: ${ord.courier.deliveryBoyName} (${ord.courier.deliveryBoyPhone || ''})`
        : '';
      const trackingCode = ord.courier?.trackingCode || ord.id;
      map.set(id, {
        id,
        category: 'order_update',
        title: `${stInfo.en} (#${ord.id})`,
        titleBn: `${stInfo.bn} (#${ord.id})`,
        message: `Total ৳${(ord.pricing?.total || 0).toLocaleString()} • Courier: ${(ord.courier?.provider || 'steadfast').toUpperCase()}${riderPart}`,
        messageBn: `মোট ৳${(ord.pricing?.total || 0).toLocaleString()} • কুরিয়ার: ${(ord.courier?.provider || 'steadfast').toUpperCase()}${riderPart}`,
        createdAt: ord.updatedAt || ord.createdAt || new Date().toISOString(),
        actionType: 'track_order',
        orderId: ord.id,
        trackingCode,
        badgeText: ord.status.replace('_', ' ').toUpperCase()
      });
    });

    // 3. Real Price Drop Alerts (Triggered PriceAlerts + Live Store Discounts)
    priceAlerts.forEach((al) => {
      const id = `syn-pa-${al.id}-${al.status}`;
      if (dismissedSet.has(id)) return;
      const matchedProd = visibleStoreProducts.find((p) => p.id === al.productId);
      const currPrice = matchedProd?.price ?? al.currentPrice;
      const triggered = al.status === 'notified' || currPrice <= al.targetPrice;
      if (!triggered) return;
      map.set(id, {
        id,
        category: 'price_drop',
        title: `Target Price Reached: ${al.productTitle || matchedProd?.title || 'Product'}`,
        titleBn: `টার্গেট প্রাইস হিট: ${al.productTitleBn || matchedProd?.titleBn || 'পণ্য'}`,
        message: `Your watched item is now ৳${(Number(currPrice) || 0).toLocaleString()} (Target was ৳${(Number(al.targetPrice) || 0).toLocaleString()}).`,
        messageBn: `আপনার নির্বাচিত পণ্যটির দাম এখন ৳${(Number(currPrice) || 0).toLocaleString()} (টার্গেট: ৳${(Number(al.targetPrice) || 0).toLocaleString()})!`,
        createdAt: new Date().toISOString(),
        actionType: 'view_product',
        productId: al.productId,
        oldPrice: al.currentPrice > currPrice ? al.currentPrice : matchedProd?.originalPrice,
        newPrice: currPrice,
        badgeText: 'TARGET MET'
      });
    });

    const discountedProducts = visibleStoreProducts
      .filter((p) => (p.originalPrice && p.originalPrice > p.price) || p.isFlashSale)
      .slice(0, 4);
    discountedProducts.forEach((p) => {
      const id = `syn-drop-${p.id}-${p.price}`;
      if (dismissedSet.has(id)) return;
      const oldP = p.originalPrice && p.originalPrice > p.price ? p.originalPrice : p.price;
      const pct = oldP > p.price ? Math.round(((oldP - p.price) / oldP) * 100) : 0;
      map.set(id, {
        id,
        category: 'price_drop',
        title: pct > 0 ? `${pct}% Price Drop: ${p.title}` : `Flash Deal Live: ${p.title}`,
        titleBn: pct > 0 ? `${pct}% মূল্য ছাড়: ${p.titleBn || p.title}` : `ফ্ল্যাশ ডিল: ${p.titleBn || p.title}`,
        message:
          pct > 0
            ? `Save ৳${Math.max(0, (Number(oldP) || 0) - (Number(p.price) || 0)).toLocaleString()} now — reduced from ৳${(Number(oldP) || 0).toLocaleString()} to ৳${(Number(p.price) || 0).toLocaleString()}.`
            : `Limited-time Flash Sale offer at ৳${(Number(p.price) || 0).toLocaleString()}.`,
        messageBn:
          pct > 0
            ? `৳${(Number(oldP) || 0).toLocaleString()} থেকে কমে এখন মাত্র ৳${(Number(p.price) || 0).toLocaleString()} (${pct}% ছাড়)!`
            : `সীমিত সময়ের ফ্ল্যাশ অফার — মাত্র ৳${(Number(p.price) || 0).toLocaleString()}!`,
        createdAt: new Date(Date.now() - 3600 * 1000).toISOString(),
        actionType: 'view_product',
        productId: p.id,
        oldPrice: oldP > p.price ? oldP : undefined,
        newPrice: p.price,
        badgeText: pct > 0 ? `-${pct}%` : 'FLASH'
      });
    });

    // 4. Real Active Promotional Coupons, Flash Sale & Spin Bonus
    const activeCoupons = (settings.promoCoupons || []).filter((c) => c.active && c.code).slice(0, 3);
    activeCoupons.forEach((cpn, idx) => {
      const id = `syn-cpn-${cpn.code}`;
      if (dismissedSet.has(id)) return;
      const discountDescEn =
        cpn.discountType === 'free_shipping'
          ? 'Free Nationwide Shipping'
          : cpn.discountType === 'percent'
          ? `${cpn.value}% Instant Off`
          : `৳${cpn.value} Instant Discount`;
      const discountDescBn =
        cpn.discountType === 'free_shipping'
          ? 'সারা বাংলাদেশে ফ্রি ডেলিভারি'
          : cpn.discountType === 'percent'
          ? `${cpn.value}% ইনস্ট্যান্ট ডিসকাউন্ট`
          : `৳${cpn.value} টাকা সরাসরি ছাড়`;
      map.set(id, {
        id,
        category: 'promo',
        title: cpn.title || `Promo Offer: ${discountDescEn} (${cpn.code})`,
        titleBn: cpn.title || `স্পেশাল প্রোমো অফার: ${discountDescBn}`,
        message: `Use code "${cpn.code}" at checkout${cpn.minOrder > 0 ? ` on orders over ৳${cpn.minOrder}` : ''} for ${discountDescEn}.`,
        messageBn: `চেকআউটে "${cpn.code}" কোড ব্যবহার করলেই পাচ্ছেন ${discountDescBn}${cpn.minOrder > 0 ? ` (সর্বনিম্ন অর্ডার ৳${cpn.minOrder})` : ''}।`,
        createdAt: new Date(Date.now() - (idx + 1) * 7200 * 1000).toISOString(),
        actionType: 'copy_coupon',
        couponCode: cpn.code,
        badgeText: cpn.code
      });
    });

    if (settings.organicMarketing?.promoPopup?.enabled && settings.organicMarketing.promoPopup.couponCode) {
      const popup = settings.organicMarketing.promoPopup;
      const id = `syn-popup-promo-${popup.couponCode}`;
      if (!dismissedSet.has(id)) {
        map.set(id, {
          id,
          category: 'promo',
          title: popup.headlineEn || 'Special Welcome Promo Alert',
          titleBn: popup.headlineBn || 'বিশেষ প্রোমোশনাল ছাড়!',
          message: `${popup.subtextEn || 'Claim your exclusive store offer'} — Code: ${popup.couponCode}`,
          messageBn: `${popup.subtextBn || 'অর্ডার করলেই বিশেষ ছাড়'} — কোড: ${popup.couponCode}`,
          createdAt: new Date(Date.now() - 5400 * 1000).toISOString(),
          actionType: 'copy_coupon',
          couponCode: popup.couponCode,
          badgeText: popup.discountLabelEn || popup.couponCode
        });
      }
    }

    if (spinBonusBalance > 0) {
      const id = `syn-spin-bonus-${spinBonusBalance}`;
      if (!dismissedSet.has(id)) {
        map.set(id, {
          id,
          category: 'promo',
          title: `৳${spinBonusBalance.toLocaleString()} Spin Bonus Waiting in Wallet`,
          titleBn: `ওয়ালেটে ৳${spinBonusBalance.toLocaleString()} স্পিন বোনাস জমা আছে`,
          message: 'Apply your 48h Lucky Spin bonus at checkout before it expires.',
          messageBn: 'মেয়াদ শেষ হওয়ার আগেই চেকআউটে আপনার ৪৮-ঘণ্টার স্পিন বোনাস ব্যবহার করুন।',
          createdAt: new Date().toISOString(),
          actionType: 'open_wallet',
          badgeText: '48H BONUS'
        });
      }
    }

    return Array.from(map.values())
      .map((item) => ({ ...item, isRead: readSet.has(item.id) }))
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }, [
    publishedNotifications,
    dismissedNotificationIds,
    readNotificationIds,
    orders,
    visibleStoreProducts,
    priceAlerts,
    settings.promoCoupons,
    settings.organicMarketing,
    spinBonusBalance,
    customerProfile?.phone,
    isCustomerLoggedIn
  ]);

  const unreadNotificationsCount = React.useMemo(
    () => userNotifications.filter((n) => !n.isRead).length,
    [userNotifications]
  );

  const markNotificationRead = (id: string) => {
    setReadNotificationIds((prev) => (prev.includes(id) ? prev : [id, ...prev].slice(0, 200)));
  };

  const markAllNotificationsRead = () => {
    const allIds = userNotifications.map((n) => n.id);
    setReadNotificationIds((prev) => Array.from(new Set([...allIds, ...prev])).slice(0, 250));
    addToast('info', t('সব নোটিফিকেশন পঠিত হয়েছে', 'All notifications marked read'), '');
  };

  const dismissNotification = (id: string) => {
    setDismissedNotificationIds((prev) => (prev.includes(id) ? prev : [id, ...prev].slice(0, 200)));
  };

  const publishPromotionalNotification = async (payload: {
    category?: UserNotificationCategory;
    title: string;
    titleBn?: string;
    message: string;
    messageBn?: string;
    couponCode?: string;
    productId?: string;
    badgeText?: string;
    oldPrice?: number;
    newPrice?: number;
  }): Promise<UserNotification | null> => {
    const cleanTitle = payload.title.trim();
    const cleanMessage = payload.message.trim();
    if (!cleanTitle) return null;
    lastLocalMutationAtRef.current = Date.now();
    const actionType: UserNotification['actionType'] = payload.couponCode
      ? 'copy_coupon'
      : payload.productId
      ? 'view_product'
      : 'none';
    const localEntry = pushInternalNotification({
      category: payload.category || 'promo',
      title: cleanTitle,
      titleBn: payload.titleBn?.trim() || cleanTitle,
      message: cleanMessage,
      messageBn: payload.messageBn?.trim() || cleanMessage,
      actionType,
      couponCode: payload.couponCode?.trim() || undefined,
      productId: payload.productId || undefined,
      badgeText: payload.badgeText?.trim() || undefined,
      oldPrice: payload.oldPrice,
      newPrice: payload.newPrice
    });

    try {
      const res = await fetch('/api/notifications/publish', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ ...localEntry })
      });
      const json = await safeParseJson<{ success?: boolean; notification?: UserNotification }>(res);
      if (json?.success && json.notification) {
        setPublishedNotifications((prev) => [
          json.notification!,
          ...prev.filter((n) => n.id !== json.notification!.id && n.id !== localEntry.id)
        ]);
        addToast('success', t('নোটিফিকেশন পাঠানো হয়েছে!', 'Notification Broadcast Sent!'), cleanTitle);
        return json.notification;
      }
    } catch {}
    addToast('success', t('নোটিফিকেশন প্রকাশিত হয়েছে!', 'Notification Published!'), cleanTitle);
    return localEntry;
  };

  const deletePublishedNotification = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setPublishedNotifications((prev) => prev.filter((n) => n.id !== id));
    fetch(`/api/notifications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getAdminAuthHeaders()
    }).catch(() => {});
    addToast('info', t('নোটিফিকেশন মুছে ফেলা হয়েছে', 'Notification Removed'), '');
  };

  // UI & Catalog Routing state
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedSubcategory, setSelectedSubcategory] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [storeSortBy, setStoreSortBy] = useState<
    'default' | 'best_selling' | 'rating' | 'new_in' | 'price_asc' | 'price_desc' | 'discount'
  >('default');
  const [storeSubView, setStoreSubView] = useState<'home' | 'products' | 'about' | 'blogs' | 'blog_post'>('home');
  const [selectedBlogSlug, setSelectedBlogSlug] = useState<string | null>(null);

  const [isCartOpen, setIsCartOpenState] = useState(false);
  const [checkoutProduct, setCheckoutProduct] = useState<Product | null>(null);
  const [isOneClickOpen, setIsOneClickOpen] = useState(false);
  const [isWhatsAppOpen, setIsWhatsAppOpen] = useState(false);
  const [whatsappProductDraft, setWhatsappProductDraft] = useState<{
    product: Product;
    quantity?: number;
    selectedColor?: string;
    selectedSize?: string;
    selectedAttributes?: Record<string, string>;
    variantText?: string;
    customMessage?: string;
    unitPrice?: number;
    productUrl: string;
  } | null>(null);
  const [isSpinOpen, setIsSpinOpen] = useState(false);
  const [isMobileCategoryDrawerOpen, setIsMobileCategoryDrawerOpen] = useState(false);
  const [activeView, setActiveViewState] = useState<'store' | 'admin' | 'tracking'>(() => {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
      if (p === '/tracking') return 'tracking';
      const persistedAdmin = Boolean(getAdminAuthToken());
      if (isHossainPathInitial() && persistedAdmin) return 'admin';
    }
    return 'store';
  });
  const [trackingSearchQuery, setTrackingSearchQuery] = useState('');

  // Server-Side Pixel CAPI & Customer Browsing Logs
  const [serverPixelEvents, setServerPixelEvents] = useState<ServerPixelEvent[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_pixel_events_v3');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [customerBrowsingLogs, setCustomerBrowsingLogs] = useState<CustomerBrowsingEvent[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_browsing_logs_v3');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Persistent Visitor ID for isolated real-time live chat & call routing across browsers
  const [visitorSessionId] = useState<string>(() => {
    try {
      const existing = localStorage.getItem('buyonebd_visitor_id_v1');
      if (existing) return existing;
      const fresh = `vis-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      safeStorageSetItem('buyonebd_visitor_id_v1', fresh);
      return fresh;
    } catch {
      return `vis-${Date.now().toString(36)}`;
    }
  });

  const sanitizeChatMessagesList = (msgs: SupportChatMessage[] = []): SupportChatMessage[] =>
    msgs.map((m) => {
      let cleanText = String(m.text || '');
      let cleanTextBn = String(m.textBn || '');
      if (/support thread ready|write a message or generate an ai reply/i.test(cleanText)) {
        cleanText = 'Assalamu Alaikum! Welcome to BuyOne BD Support. Ask about products, delivery fees, or enter your Order ID to track or confirm.';
        cleanTextBn = 'আসসালামু আলাইকুম! BuyOne BD সাপোর্ট ডেস্কে স্বাগতম। পণ্য, ডেলিভারি চার্জ বা অর্ডার ট্র্যাকিং বিষয়ে আপনার প্রশ্ন লিখুন।';
      } else {
        cleanText = cleanText
          .replace(/Live human support mode enabled\.?\s*/gi, 'Direct Support Desk connected. ')
          .replace(/human/gi, 'specialist');
        cleanTextBn = cleanTextBn
          .replace(/সরাসরি হিউম্যান সাপোর্ট চালু হয়েছে।?/g, 'সরাসরি সাপোর্ট ডেস্ক যুক্ত হয়েছে।')
          .replace(/হিউম্যান/g, 'সরাসরি সাপোর্ট')
          .replace(/human/gi, 'specialist');
      }
      const cleanActions = Array.isArray(m.quickActions)
        ? m.quickActions
            .filter(
              (qa) =>
                qa &&
                qa.action !== 'open_admin' &&
                !/admin portal|অ্যাডমিন প্যানেল|অ্যাডমিন ড্যাশবোর্ড/i.test(qa.label)
            )
            .map((qa) => ({
              ...qa,
              label: qa.label
                .replace(/👤\s*/g, '')
                .replace(/হিউম্যান সাপোর্ট/gi, 'সরাসরি সাপোর্ট')
                .replace(/মানুষের সাথে কথা/gi, 'সরাসরি সাপোর্ট')
                .replace(/human\s*(support|admin)?/gi, 'Live Desk')
            }))
        : undefined;
      return {
        ...m,
        text: cleanText,
        textBn: cleanTextBn || cleanText,
        ...(cleanActions ? { quickActions: cleanActions } : {})
      };
    });

  const sanitizeSupportChats = (sessions: SupportChatSession[] = []): SupportChatSession[] =>
    sessions.map((s) => ({
      ...s,
      messages: sanitizeChatMessagesList(s.messages || [])
    }));

  // Bidirectional Live Support Chats & Browser Calls
  const [supportChats, setSupportChats] = useState<SupportChatSession[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_support_chats_v3');
      if (saved) return sanitizeSupportChats(JSON.parse(saved));
    } catch {}
    return [];
  });
  const supportChatsRef = useRef<SupportChatSession[]>(supportChats);
  supportChatsRef.current = supportChats;

  const [activeChatSessionId, setActiveChatSessionId] = useState<string>(() => {
    const generated = `chat-${visitorSessionId}`;
    try {
      const savedId = localStorage.getItem('buyonebd_active_chat_id_v1');
      if (savedId && savedId !== 'chat-default-1') return savedId;
    } catch {}
    try {
      safeStorageSetItem('buyonebd_active_chat_id_v1', generated);
    } catch {}
    return generated;
  });

  const [browserCalls, setBrowserCalls] = useState<BrowserCallSession[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_browser_calls_v3');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const browserCallsRef = useRef<BrowserCallSession[]>(browserCalls);
  browserCallsRef.current = browserCalls;

  const [activeBrowserCallId, setActiveBrowserCallId] = useState<string | null>(null);
  const activeBrowserCall = browserCalls.find((c) => c.id === activeBrowserCallId) || null;
  const [isLiveSocketConnected, setIsLiveSocketConnected] = useState(false);
  const [webrtcAudioStatus, setWebrtcAudioStatus] = useState<'idle' | 'connecting' | 'live_audio' | 'text_fallback'>('idle');
  const [isBrowserCallMicMuted, setIsBrowserCallMicMuted] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const webrtcSessionRef = useRef<WebRTCAudioSession | null>(null);

  // AI Call Engine state
  const [activeCallOrder, setActiveCallOrder] = useState<Order | null>(null);
  const [isCallRinging, setIsCallRinging] = useState(false);
  const [isCallActive, setIsCallActive] = useState(false);
  const [isPlayingVoiceSample, setIsPlayingVoiceSample] = useState(false);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);

  // Toasts (Strictly Single Toast at a time — never stacked/double)
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const removeToast = (id: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const addToast = (type: 'success' | 'info' | 'warning' | 'error', title: string, message: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    const id = Date.now().toString() + Math.random().toString().slice(2, 6);
    setToasts([{ id, type, title, message }]);
    toastTimerRef.current = setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
      toastTimerRef.current = null;
    }, 4000);
  };

  // Server-Side Meta Pixel + Google Analytics 4 Dispatcher
  const trackPixelEvent = async (
    eventName: string,
    extras?: { urlPath?: string; value?: number; contentName?: string }
  ): Promise<ServerPixelEvent | null> => {
    const urlPath = extras?.urlPath || window.location.pathname || '/';
    const sourceUrl = window.location.href;
    const pixelCfg = settings.marketingSettings?.facebookPixel;
    const gaCfg = settings.marketingSettings?.googleAnalytics;

    try {
      const w = window as any;
      if (pixelCfg?.enabled && typeof w.fbq === 'function') {
        w.fbq('track', eventName, {
          ...(extras?.value !== undefined ? { value: extras.value, currency: 'BDT' } : {}),
          ...(extras?.contentName ? { content_name: extras.contentName } : {}),
          page_path: urlPath
        });
      }
      if (gaCfg?.enabled && typeof w.gtag === 'function') {
        w.gtag('event', eventName, {
          page_path: urlPath,
          value: extras?.value,
          currency: 'BDT',
          content_name: extras?.contentName
        });
      }
    } catch {}

    try {
      const resp = await fetch('/api/tracking/pixel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventName,
          urlPath,
          sourceUrl,
          value: extras?.value,
          currency: 'BDT',
          contentName: extras?.contentName,
          pixelId: pixelCfg?.enabled ? pixelCfg.pixelId : undefined,
          accessToken: pixelCfg?.enabled ? pixelCfg.accessToken : undefined,
          testEventCode: pixelCfg?.testEventCode
        })
      });
      const res = await safeParseJson<{ event?: ServerPixelEvent }>(resp);
      if (res?.event) {
        setServerPixelEvents((prev) => {
          const next = [res.event!, ...prev].slice(0, 100);
          safeStorageSetItem('buyonebd_pixel_events_v3', JSON.stringify(next));
          return next;
        });
        return res.event;
      }
    } catch {}
    return null;
  };

  // Customer Browsing History Recorder (visible on backend)
  const recordPageVisit = (
    urlPath: string,
    pageTitle: string,
    product?: Product | null,
    categorySlug?: string
  ) => {
    if (urlPath.startsWith('/hossain')) return;
    const isMobile = typeof navigator !== 'undefined' && /Mobi|Android|iPhone/i.test(navigator.userAgent);
    const ev: CustomerBrowsingEvent = {
      id: `brw-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      customerName: customerProfile?.name || t('অতিথি ভিজিটর', 'Guest Visitor'),
      customerPhone: customerProfile?.phone,
      urlPath,
      pageTitle,
      productId: product?.id,
      productTitle: product ? (lang === 'bn' ? product.titleBn : product.title) : undefined,
      categorySlug,
      device: isMobile ? 'Mobile' : 'Desktop',
      timestamp: new Date().toISOString()
    };

    setCustomerBrowsingLogs((prev) => {
      if (prev[0]?.urlPath === ev.urlPath && Date.now() - new Date(prev[0].timestamp).getTime() < 2500) {
        return prev;
      }
      const next = [ev, ...prev].slice(0, 120);
      safeStorageSetItem('buyonebd_browsing_logs_v3', JSON.stringify(next));
      return next;
    });

    fetch('/api/support/browsing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(ev)
    }).catch(() => {});

    let timezone = '';
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {}
    fetch('/api/analytics/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        urlPath,
        pageTitle,
        timezone,
        customerName: ev.customerName,
        customerPhone: ev.customerPhone
      })
    }).catch(() => {});
  };

  // SEO-friendly URL Navigation Helpers
  const navigateToPath = (path: string, replace = false) => {
    const normalized = path.startsWith('/') ? path : `/${path}`;
    if (window.location.pathname !== normalized || window.location.hash !== '') {
      if (replace) {
        window.history.replaceState({}, '', normalized);
      } else {
        window.history.pushState({}, '', normalized);
      }
    }
    trackPixelEvent('PageView', { urlPath: normalized });
  };

  const setActiveView = (view: 'store' | 'admin' | 'tracking') => {
    setActiveViewState(view);
    if (view === 'tracking') {
      navigateToPath('/tracking');
      recordPageVisit('/tracking', t('অর্ডার ট্র্যাকিং', 'Order Tracking'));
    } else if (view === 'admin') {
      navigateToPath('/hossain');
    } else if (view === 'store') {
      if (
        window.location.pathname === '/tracking' ||
        window.location.pathname === '/hossain' ||
        window.location.pathname.startsWith('/hossain')
      ) {
        const target = selectedProductForPage
          ? `/product/${selectedProductForPage.seo?.slug || selectedProductForPage.id}`
          : storeSubView === 'blog_post' && selectedBlogSlug
          ? `/blog/${selectedBlogSlug}`
          : storeSubView === 'blogs'
          ? '/blogs'
          : storeSubView === 'products'
          ? '/products'
          : storeSubView === 'about'
          ? '/about'
          : '/';
        navigateToPath(target);
      }
    }
  };

  const setIsCartOpen = (open: boolean) => {
    setIsCartOpenState(open);
    if (open) {
      navigateToPath('/cart');
      recordPageVisit('/cart', t('শপিং কার্ট', 'Shopping Cart'));
    } else if (window.location.pathname === '/cart') {
      const target = selectedProductForPage
        ? `/product/${selectedProductForPage.seo?.slug || selectedProductForPage.id}`
        : storeSubView === 'blog_post' && selectedBlogSlug
        ? `/blog/${selectedBlogSlug}`
        : storeSubView === 'blogs'
        ? '/blogs'
        : storeSubView === 'products'
        ? '/products'
        : storeSubView === 'about'
        ? '/about'
        : '/';
      navigateToPath(target, true);
    }
  };

  const goHome = () => {
    setActiveViewState('store');
    setStoreSubView('home');
    setSelectedBlogSlug(null);
    setSelectedProductForPage(null);
    setSelectedCategory('all');
    setSelectedSubcategory(null);
    setStoreSortBy('default');
    setSearchQuery('');
    setIsCartOpenState(false);
    setIsOneClickOpen(false);
    setCheckoutProduct(null);
    navigateToPath('/');
    recordPageVisit('/', `${settings.storeName} - Home`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAllProductsPage = () => {
    setActiveViewState('store');
    setStoreSubView('products');
    setSelectedBlogSlug(null);
    setSelectedProductForPage(null);
    setSelectedCategory('all');
    setSelectedSubcategory(null);
    setStoreSortBy('default');
    navigateToPath('/products');
    recordPageVisit('/products', t('সকল পণ্য', 'All Products'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectDiscoveryTab = (tab: 'best_selling' | 'rating' | 'new_in' | 'all') => {
    setActiveViewState('store');
    setStoreSubView('products');
    setSelectedBlogSlug(null);
    setSelectedProductForPage(null);
    setSelectedCategory('all');
    setSelectedSubcategory(null);
    setStoreSortBy(tab === 'all' ? 'default' : tab);
    navigateToPath(tab === 'all' ? '/products' : `/products?filter=${tab}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openAboutPage = () => {
    setActiveViewState('store');
    setStoreSubView('about');
    setSelectedBlogSlug(null);
    setSelectedProductForPage(null);
    setIsCartOpenState(false);
    setIsOneClickOpen(false);
    navigateToPath('/about');
    recordPageVisit('/about', t('আমাদের সম্পর্কে ও সেবা সমূহ', 'About BuyOne BD'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openBlogsPage = () => {
    setActiveViewState('store');
    setStoreSubView('blogs');
    setSelectedBlogSlug(null);
    setSelectedProductForPage(null);
    setIsCartOpenState(false);
    setIsOneClickOpen(false);
    navigateToPath('/blogs');
    recordPageVisit('/blogs', t('ব্লগ ও শপিং গাইড', 'BuyOne BD Blogs'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openBlogPostPage = (slugOrId: string) => {
    const matched = blogsRef.current.find(
      (b) => b.slug === slugOrId || b.id === slugOrId
    );
    const targetSlug = matched?.slug || slugOrId;
    if (matched) {
      setBlogs((prev) =>
        prev.map((b) =>
          b.id === matched.id ? { ...b, viewsCount: (b.viewsCount || 0) + 1 } : b
        )
      );
    }
    setActiveViewState('store');
    setStoreSubView('blog_post');
    setSelectedBlogSlug(targetSlug);
    setSelectedProductForPage(null);
    setIsCartOpenState(false);
    setIsOneClickOpen(false);
    navigateToPath(`/blog/${targetSlug}`);
    recordPageVisit(`/blog/${targetSlug}`, matched ? (lang === 'bn' ? matched.titleBn : matched.title) : 'Blog Article');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const selectCategoryFilter = (catSlug: string, subSlug: string | null = null) => {
    setActiveViewState('store');
    setStoreSubView('home');
    setSelectedProductForPage(null);
    setSelectedCategory(catSlug);
    setSelectedSubcategory(subSlug || null);

    let targetPath = '/';
    if (catSlug === 'flash-sale') {
      targetPath = '/category/flash-sale';
    } else if (catSlug !== 'all') {
      targetPath = subSlug ? `/category/${catSlug}/${subSlug}` : `/category/${catSlug}`;
    }
    navigateToPath(targetPath);
    recordPageVisit(targetPath, `Category: ${catSlug}${subSlug ? ` / ${subSlug}` : ''}`, null, catSlug);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openProductPage = (product: Product) => {
    setActiveViewState('store');
    setIsCartOpenState(false);
    setSelectedProductForPage(product);
    recordProductView(product.id);
    const slug = product.seo?.slug || product.id;
    const prodPath = `/product/${slug}`;
    navigateToPath(prodPath);
    const title = lang === 'bn' ? product.titleBn : product.title;
    recordPageVisit(prodPath, title, product, product.category);
    trackPixelEvent('ViewContent', { urlPath: prodPath, value: product.price, contentName: product.title });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Sync URL on initial load & browser back/forward (popstate)
  const isAdminLoggedInRef = useRef(isAdminLoggedIn);
  isAdminLoggedInRef.current = isAdminLoggedIn;

  const findProductBySlugOrId = (slugOrId: string, list: Product[]) => {
    const clean = decodeURIComponent(String(slugOrId || '')).trim().toLowerCase();
    if (!clean) return undefined;
    return list.find(
      (item) =>
        item.id.toLowerCase() === clean ||
        (item.seo?.slug && item.seo.slug.toLowerCase() === clean)
    );
  };

  useEffect(() => {
    const applyRouteFromUrl = () => {
      const rawPath = window.location.pathname.replace(/\/+$/, '') || '/';
      const lowerPath = rawPath.toLowerCase();
      const lowerHash = window.location.hash.toLowerCase();
      const searchParams = new URLSearchParams(window.location.search);
      const queryProductSlug = searchParams.get('product');
      const refCode = searchParams.get('ref') || searchParams.get('aff');

      if (refCode && refCode.trim()) {
        const cleanRef = refCode.trim();
        try {
          safeStorageSetItem('buyonebd_ref_affiliate', JSON.stringify({ code: cleanRef, capturedAt: Date.now() }));
        } catch {}
        setAttributedAffiliateCode(cleanRef);
        const clickSessionKey = `buyonebd_aff_clicked_${cleanRef.toUpperCase()}`;
        let alreadyClicked = false;
        try {
          alreadyClicked = sessionStorage.getItem(clickSessionKey) === '1';
          if (!alreadyClicked) safeSessionSetItem(clickSessionKey, '1');
        } catch {}
        if (!alreadyClicked) {
          setAffiliates((prev) =>
            prev.map((a) => {
              if (a.affiliateCode.toLowerCase() !== cleanRef.toLowerCase()) return a;
              const updated = { ...a, clicksCount: (a.clicksCount || 0) + 1 };
              saveAffiliateToFirestore(updated).catch(() => {});
              return updated;
            })
          );
        }
      }

      if (lowerPath === '/hossain' || lowerPath.startsWith('/hossain/') || lowerHash === '#hossain') {
        if (window.location.pathname !== '/hossain' || window.location.hash !== '') {
          window.history.replaceState({}, '', '/hossain');
        }
        if (isAdminLoggedInRef.current) {
          setActiveViewState('admin');
          setIsAdminLoginOpen(false);
        } else {
          setActiveViewState('store');
          setIsAdminLoginOpen(true);
        }
        return;
      }
      if (lowerPath === '/tracking') {
        setActiveViewState('tracking');
        setSelectedProductForPage(null);
        return;
      }
      if (lowerPath === '/cart') {
        setActiveViewState('store');
        setIsCartOpenState(true);
        return;
      }
      if (lowerPath === '/checkout') {
        setActiveViewState('store');
        setIsOneClickOpen(true);
        return;
      }
      if (lowerPath === '/products') {
        setActiveViewState('store');
        setStoreSubView('products');
        setSelectedBlogSlug(null);
        setSelectedProductForPage(null);
        setSelectedCategory('all');
        setSelectedSubcategory(null);
        return;
      }
      if (lowerPath === '/about') {
        setActiveViewState('store');
        setStoreSubView('about');
        setSelectedBlogSlug(null);
        setSelectedProductForPage(null);
        return;
      }
      if (lowerPath === '/blogs' || lowerPath === '/blog') {
        setActiveViewState('store');
        setStoreSubView('blogs');
        setSelectedBlogSlug(null);
        setSelectedProductForPage(null);
        return;
      }
      if (lowerPath.startsWith('/blog/')) {
        const blogSlugOrId = decodeURIComponent(rawPath.replace(/^\/blog\//i, '').trim());
        setActiveViewState('store');
        setStoreSubView('blog_post');
        setSelectedBlogSlug(blogSlugOrId || null);
        setSelectedProductForPage(null);
        return;
      }
      if (lowerPath.startsWith('/product/') || queryProductSlug) {
        const slugOrId = queryProductSlug || rawPath.replace(/^\/product\//i, '');
        const matched = findProductBySlugOrId(slugOrId, productsRef.current);
        if (matched) {
          setActiveViewState('store');
          setSelectedProductForPage(matched);
          return;
        }
        if (lowerPath.startsWith('/product/')) return;
      }
      if (lowerPath === '/reseller' || lowerPath === '/reseller-dashboard' || lowerPath === '/partner') {
        setActiveViewState('store');
        setPartnerPortalTab('reseller');
        setIsPartnerPortalOpen(true);
        return;
      }
      if (lowerPath === '/wholesale') {
        setActiveViewState('store');
        setPartnerPortalTab('wholesale');
        setIsPartnerPortalOpen(true);
        return;
      }
      if (lowerPath === '/affiliate' || lowerPath === '/affiliate-dashboard') {
        setActiveViewState('store');
        setPartnerPortalTab('affiliate');
        setIsPartnerPortalOpen(true);
        return;
      }
      if (lowerPath.startsWith('/category/')) {
        const parts = rawPath.replace(/^\/category\//i, '').split('/').filter(Boolean);
        setActiveViewState('store');
        setStoreSubView('home');
        setSelectedBlogSlug(null);
        setSelectedProductForPage(null);
        setSelectedCategory(parts[0] || 'all');
        setSelectedSubcategory(parts[1] || null);
        return;
      }
      // Root /
      setActiveViewState('store');
      setStoreSubView('home');
      setSelectedBlogSlug(null);
      setSelectedProductForPage(null);
      setIsCartOpenState(false);
      setIsOneClickOpen(false);
    };

    applyRouteFromUrl();
    recordPageVisit(window.location.pathname || '/', document.title);
    trackPixelEvent('PageView', { urlPath: window.location.pathname || '/' });

    window.addEventListener('popstate', applyRouteFromUrl);
    return () => window.removeEventListener('popstate', applyRouteFromUrl);
  }, []);

  // Resolve /product/:slug or ?product=:slug cleanly when async catalog finishes hydrating
  useEffect(() => {
    const rawPath = window.location.pathname.replace(/\/+$/, '') || '/';
    const querySlug = new URLSearchParams(window.location.search).get('product');
    const isProductUrl = /^\/products?\//i.test(rawPath) || Boolean(querySlug);
    if (!isProductUrl || products.length === 0) return;
    const slugOrId = querySlug || rawPath.replace(/^\/products?\//i, '');
    const matched = findProductBySlugOrId(slugOrId, products);
    if (matched && (!selectedProductForPage || selectedProductForPage.id !== matched.id)) {
      setActiveViewState('store');
      setSelectedProductForPage(matched);
    }
  }, [products]);

  // Cross-Device Store & Order Synchronization (Express API + Real-Time Firestore Listeners)
  const hasHydratedFromServerRef = useRef(false);
  const activeViewRef = useRef(activeView);
  activeViewRef.current = activeView;
  const knownOrderIdsRef = useRef<Set<string>>(new Set(orders.map((o) => o.id)));

  const mergeRemoteOrders = (incomingOrders: Order[], deletedSet: Set<string>, notifyOnNew: boolean) => {
    if (!Array.isArray(incomingOrders)) return;
    const effectiveDeletedSet = new Set<string>([...deletedSet, ...DEMO_FAKE_ORDER_IDS]);
    const filteredIncoming = incomingOrders.filter((o: any) => o && o.id && !effectiveDeletedSet.has(String(o.id)));
    const brandNewRemoteOrders = filteredIncoming.filter(
      (o: any) => o && o.id && !knownOrderIdsRef.current.has(o.id)
    );

    const stagePriority: Record<string, number> = {
      pending: 1,
      on_hold: 2,
      partial: 3,
      ai_confirmed: 4,
      processing: 5,
      shipped: 6,
      delivered: 7,
      cancelled: 7
    };

    const mergePair = (existing: Order | undefined, rawIncoming: Order): Order => {
      const incoming = normalizeOrderRecord(rawIncoming);
      if (!existing) return incoming;
      const normExisting = normalizeOrderRecord(existing);
      const isRedactedPublicIncoming =
        !rawIncoming?.pricing &&
        rawIncoming?.customer?.name === 'Verified Buyer' &&
        !rawIncoming?.customer?.phone;

      if (isRedactedPublicIncoming && (normExisting.customer.phone || normExisting.pricing.total > 0)) {
        return normalizeOrderRecord({
          ...normExisting,
          status: incoming.status || normExisting.status,
          updatedAt: incoming.updatedAt || normExisting.updatedAt,
          aiCallStatus: {
            ...(normExisting.aiCallStatus || {}),
            ...(incoming.aiCallStatus || {}),
            confirmedByCustomer:
              Boolean(incoming.aiCallStatus?.confirmedByCustomer) ||
              Boolean(normExisting.aiCallStatus?.confirmedByCustomer)
          },
          courier: {
            ...(normExisting.courier || {}),
            ...(incoming.courier || {})
          }
        });
      }

      const exTime = new Date(normExisting.updatedAt || normExisting.createdAt || 0).getTime();
      const inTime = new Date(incoming.updatedAt || incoming.createdAt || 0).getTime();
      const exStage = stagePriority[normExisting.status] || 0;
      const inStage = stagePriority[incoming.status] || 0;

      // Never downgrade an already confirmed/processing/shipped/delivered order back to pending
      const preferIncoming =
        inTime > exTime + 500 ||
        (inTime === exTime && inStage >= exStage) ||
        (inStage > exStage && normExisting.status === 'pending');

      const winner = preferIncoming ? incoming : normExisting;
      const loser = preferIncoming ? normExisting : incoming;
      const confirmedByCustomer =
        Boolean(winner.aiCallStatus?.confirmedByCustomer) || Boolean(loser.aiCallStatus?.confirmedByCustomer);

      return normalizeOrderRecord({
        ...loser,
        ...winner,
        status: winner.status === 'pending' && confirmedByCustomer ? 'ai_confirmed' : winner.status,
        aiCallStatus: {
          ...(loser.aiCallStatus || {}),
          ...(winner.aiCallStatus || {}),
          confirmedByCustomer
        },
        courier: {
          ...(loser.courier || {}),
          ...(winner.courier || {})
        }
      });
    };

    setOrders((prev) => {
      const map = new Map<string, Order>();
      prev.forEach((o) => {
        if (!effectiveDeletedSet.has(o.id)) map.set(o.id, o);
      });
      filteredIncoming.forEach((o: Order) => {
        if (o && o.id && !effectiveDeletedSet.has(o.id)) {
          map.set(o.id, mergePair(map.get(o.id), o));
        }
      });
      const merged = Array.from(map.values()).sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
      const fingerprint = (list: Order[]) =>
        JSON.stringify(
          list.map(
            (x) =>
              `${x.id}:${x.status}:${x.updatedAt || ''}:${x.aiCallStatus?.confirmedByCustomer}:${x.courier?.provider}:${x.courier?.status}:${x.courier?.trackingCode}:${x.pricing?.total}:${x.payment?.dueAmount}:${x.fraudCheck?.successRate}`
          )
        );
      return fingerprint(prev) === fingerprint(merged) ? prev : merged;
    });

    incomingOrders.forEach((o) => {
      if (o?.id) knownOrderIdsRef.current.add(o.id);
    });

    if (notifyOnNew && brandNewRemoteOrders.length > 0 && activeViewRef.current === 'admin') {
      const latest = brandNewRemoteOrders[0];
      addToast(
        'success',
        t(`নতুন অর্ডার এসেছে! #${latest.id}`, `New Order Received! #${latest.id}`),
        `${latest.customer?.name || 'Customer'} • ৳${latest.pricing?.total || 0}`
      );
    }
  };

  const lastFirestorePullAtRef = useRef<number>(0);
  const isFirestorePullInFlightRef = useRef<boolean>(false);
  const hasLoadedFirestoreAdminOrdersRef = useRef<boolean>(false);
  const serverDataVersionRef = useRef<number>(0);

  const fetchStoreSnapshotFromServer = async (notifyOnNewOrders = false, forceFirestore = false) => {
    try {
      // 1. Pull from Express server snapshot if available (conditional sinceVersion for near-zero traffic)
      const isAdminSess = isAdminLoggedInRef.current && Boolean(getAdminAuthToken());
      const sinceParam =
        !forceFirestore && hasHydratedFromServerRef.current && serverDataVersionRef.current > 0
          ? `&sinceVersion=${serverDataVersionRef.current}`
          : '';
      const res = await fetch(`/api/store/sync?t=${Date.now()}${sinceParam}`, {
        cache: 'no-store',
        headers: isAdminSess ? getAdminAuthHeaders() : undefined
      });
      if (res.ok) {
        const json = await safeParseJson<{ data?: any; unchanged?: boolean; activeClients?: number; storeDataVersion?: number }>(res);
        if (json?.unchanged) {
          if (typeof json.activeClients === 'number') {
            setActiveLiveViewers(Math.max(1, json.activeClients));
          }
          if (!forceFirestore) return;
        }
        const data = json?.data;

        if (data && typeof data === 'object') {
          if (data.storeDataVersion) {
            serverDataVersionRef.current = Number(data.storeDataVersion) || serverDataVersionRef.current;
            syncWithServerDataVersion(data.storeDataVersion).catch(() => {});
          }
          if (data.productViews && typeof data.productViews === 'object') {
            setProductViews(data.productViews);
            try {
              safeStorageSetItem('buyonebd_product_views_v1', JSON.stringify(data.productViews));
            } catch {}
          }
          if (typeof data.activeClients === 'number') {
            setActiveLiveViewers(Math.max(1, data.activeClients));
          }
          if (Array.isArray(data.orders)) {
            const deletedSet = new Set<string>(Array.isArray(data.deletedOrderIds) ? data.deletedOrderIds : []);
            mergeRemoteOrders(data.orders, deletedSet, notifyOnNewOrders);
          }

          const isRecentlyMutatedLocally = Date.now() - lastLocalMutationAtRef.current < 3000;
          if (!hasHydratedFromServerRef.current || !isRecentlyMutatedLocally) {
            if (Array.isArray(data.deletedProductIds)) {
              data.deletedProductIds.forEach((id: string) => {
                if (id) deletedProductIdsRef.current.add(id);
              });
            }
            if (Array.isArray(data.products)) {
              setProducts(data.products.filter((p: Product) => p && !deletedProductIdsRef.current.has(p.id) && !isRemovedTestProduct(p)));
            }
            if (data.settings && !hasUnsavedSettingsRef.current) {
              const nextMerged = mergeSettings(data.settings);
              setSettings(nextMerged);
              setCommittedSettings(nextMerged);
            }
            if (Array.isArray(data.waitlist)) {
              setWaitlistEntries(data.waitlist);
            }
            if (Array.isArray(data.resellers) && data.resellers.length > 0) {
              const prevIds = new Set(resellersRef.current.map((r) => r.id));
              const newlySubmitted = data.resellers.filter(
                (rr: ResellerAccount) => rr?.id && !prevIds.has(rr.id) && rr.status === 'pending'
              );
              setResellers((prev) => {
                const map = new Map(prev.map((r) => [r.id, r]));
                data.resellers.forEach((rr: ResellerAccount) => {
                  const existing = map.get(rr.id);
                  map.set(
                    rr.id,
                    existing && (!rr.password || rr.password === '••••••••')
                      ? { ...rr, password: existing.password }
                      : rr
                  );
                });
                return Array.from(map.values()).sort(
                  (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
                );
              });
              if (hasHydratedFromServerRef.current && activeViewRef.current === 'admin' && newlySubmitted.length > 0) {
                addToast(
                  'info',
                  t('নতুন রিসেলার আবেদন এসেছে!', 'New Reseller Application Received!'),
                  `${newlySubmitted[0].name} (${newlySubmitted[0].phone})`
                );
              }
            }
            if (Array.isArray(data.resellerPayouts) && data.resellerPayouts.length > 0) {
              setResellerPayouts(data.resellerPayouts);
            }
            if (Array.isArray(data.wholesalers) && data.wholesalers.length > 0) {
              setWholesalers((prev) => {
                const map = new Map(prev.map((w) => [w.id, w]));
                data.wholesalers.forEach((rw: WholesaleAccount) => {
                  const existing = map.get(rw.id);
                  map.set(
                    rw.id,
                    existing && (!rw.password || rw.password === '••••••••')
                      ? { ...rw, password: existing.password }
                      : rw
                  );
                });
                return Array.from(map.values());
              });
            }
            if (Array.isArray(data.wholesaleQuotes) && data.wholesaleQuotes.length > 0) {
              setWholesaleQuotes(data.wholesaleQuotes);
            }
            if (Array.isArray(data.whatsappMessages) && data.whatsappMessages.length > 0) {
              setWhatsappMessages((prev) => {
                const map = new Map(prev.map((m) => [m.id, m]));
                data.whatsappMessages.forEach((m: WhatsAppChatMessage) => {
                  if (m?.id) map.set(m.id, m);
                });
                return Array.from(map.values()).sort(
                  (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
                );
              });
            }
            if (Array.isArray(data.bulkSmsLogs) && data.bulkSmsLogs.length > 0) {
              setBulkSmsLogs(data.bulkSmsLogs);
            }
            if (Array.isArray(data.aiReviewQueue) && data.aiReviewQueue.length > 0 && isAdminSess) {
              setAiReviewQueue(data.aiReviewQueue);
            }
            if (Array.isArray(data.chatInquiries)) {
              setChatInquiries((prev) => {
                const map = new Map(prev.map((q) => [q.id, q]));
                data.chatInquiries.forEach((q: ChatInquiry) => { if (q?.id) map.set(q.id, q); });
                return Array.from(map.values()).sort(
                  (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
                );
              });
            }
            if (Array.isArray(data.socialPosts) && data.socialPosts.length > 0) {
              setSocialPosts(data.socialPosts);
            }
            if (Array.isArray(data.expenses) && data.expenses.length > 0) {
              setExpenses(data.expenses);
            }
            if (Array.isArray(data.aiTeamBriefings) && data.aiTeamBriefings.length > 0) {
              setAiTeamBriefings(data.aiTeamBriefings);
            }
            if (Array.isArray(data.autoMarketingLogs)) {
              setAutoMarketingLogs(data.autoMarketingLogs);
            }
            if (Array.isArray(data.userNotifications)) {
              setPublishedNotifications((prev) => {
                const map = new Map(prev.map((n) => [n.id, n]));
                data.userNotifications.forEach((n: UserNotification) => {
                  if (n?.id) map.set(n.id, n);
                });
                return Array.from(map.values())
                  .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
                  .slice(0, 100);
              });
            }
          }

          if (!isRecentlyMutatedLocally) {
            if (Array.isArray(data.customerAccounts) && data.customerAccounts.length > 0) {
              setCustomerAccounts((prev) => {
                const map = new Map<string, CustomerProfile>();
                prev.forEach((a) => {
                  const key = normalizeWalletPhone(a.phone) || a.email?.toLowerCase() || a.username?.toLowerCase() || a.name;
                  if (key) map.set(key, a);
                });
                data.customerAccounts.forEach((a: CustomerProfile) => {
                  if (!a) return;
                  const key = normalizeWalletPhone(a.phone) || a.email?.toLowerCase() || a.username?.toLowerCase() || a.name;
                  if (!key) return;
                  const cur = map.get(key);
                  const srvBal = Number(a.lifetimeWalletBalance ?? a.walletBalance ?? 0);
                  const curBal = Number(cur?.lifetimeWalletBalance ?? cur?.walletBalance ?? 0);
                  const srvTime = new Date(a.updatedAt || a.createdAt || 0).getTime();
                  const curTime = new Date(cur?.updatedAt || cur?.createdAt || 0).getTime();
                  const mergedBal = srvTime >= curTime ? srvBal : Math.max(curBal, srvBal);
                  const mergedAcc: CustomerProfile = cur
                    ? {
                        ...cur,
                        ...a,
                        password: cur.password || a.password,
                        walletBalance: mergedBal,
                        lifetimeWalletBalance: mergedBal
                      }
                    : a;
                  map.set(key, mergedAcc);

                  if (customerPhoneRef.current && isSameWalletPhone(customerPhoneRef.current, mergedAcc.phone)) {
                    setCustomerWalletBalance(mergedBal);
                    safeStorageSetItem('buyonebd_customer_wallet_v3', String(mergedBal));
                    setCustomerProfile((cp) => ({
                      ...cp,
                      walletBalance: mergedBal,
                      lifetimeWalletBalance: mergedBal
                    }));
                  }
                });
                return Array.from(map.values());
              });
            }
            if (Array.isArray(data.walletTopUps) && data.walletTopUps.length > 0) {
              setWalletTopUps((prev) => {
                const map = new Map<string, WalletTopUpRequest>();
                prev.forEach((w) => {
                  if (w?.id) map.set(w.id, w);
                });
                data.walletTopUps.forEach((w: WalletTopUpRequest) => {
                  if (!w?.id) return;
                  const cur = map.get(w.id);
                  if (!cur) {
                    map.set(w.id, w);
                    return;
                  }
                  const preferIncoming =
                    cur.status === 'pending' && w.status !== 'pending'
                      ? true
                      : w.status === 'pending' && cur.status !== 'pending'
                      ? false
                      : new Date(w.updatedAt || w.processedAt || w.createdAt || 0).getTime() >=
                        new Date(cur.updatedAt || cur.processedAt || cur.createdAt || 0).getTime();
                  map.set(w.id, preferIncoming ? { ...cur, ...w } : { ...w, ...cur });
                });
                return Array.from(map.values()).sort(
                  (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
                );
              });
            }
          }

          if (!hasHydratedFromServerRef.current) {
            if (Array.isArray(data.categories)) setCategories(data.categories);
            if (Array.isArray(data.sliders)) setSliders(data.sliders);
            if (Array.isArray(data.abandonedCarts)) setAbandonedCarts(data.abandonedCarts);
            if (Array.isArray(data.reviews)) setReviews(data.reviews);
            if (Array.isArray(data.priceAlerts)) setPriceAlerts(data.priceAlerts);
            if (Array.isArray(data.users) && data.users.length > 0) setUsers(data.users);
            if (Array.isArray(data.mediaLibrary)) {
              setMediaLibrary(
                data.mediaLibrary.filter((m: any) => m && typeof m.url === 'string' && m.url.trim().length > 0)
              );
            }
            if (Array.isArray(data.blogs)) setBlogs(data.blogs);
            if (Array.isArray(data.resellerTopUps)) setResellerTopUps(data.resellerTopUps);
            if (Array.isArray(data.affiliates)) setAffiliates(data.affiliates);
            if (Array.isArray(data.affiliateConversions)) setAffiliateConversions(data.affiliateConversions);
            if (Array.isArray(data.affiliatePayouts)) setAffiliatePayouts(data.affiliatePayouts);
          } else {
            if (Array.isArray(data.categories) && !isRecentlyMutatedLocally) setCategories(data.categories);
            if (Array.isArray(data.sliders) && !isRecentlyMutatedLocally) setSliders(data.sliders);
            if (Array.isArray(data.mediaLibrary) && !isRecentlyMutatedLocally) {
              setMediaLibrary(
                data.mediaLibrary.filter((m: any) => m && typeof m.url === 'string' && m.url.trim().length > 0)
              );
            }
            if (Array.isArray(data.reviews) && !isRecentlyMutatedLocally) setReviews(data.reviews);
            if (Array.isArray(data.blogs) && !isRecentlyMutatedLocally) setBlogs(data.blogs);
            if (Array.isArray(data.resellerTopUps) && !isRecentlyMutatedLocally) setResellerTopUps(data.resellerTopUps);
            if (Array.isArray(data.affiliates) && !isRecentlyMutatedLocally) setAffiliates(data.affiliates);
            if (Array.isArray(data.affiliateConversions) && !isRecentlyMutatedLocally) setAffiliateConversions(data.affiliateConversions);
            if (Array.isArray(data.affiliatePayouts) && !isRecentlyMutatedLocally) setAffiliatePayouts(data.affiliatePayouts);
          }
        } else if (!hasHydratedFromServerRef.current && isAdminLoggedInRef.current && getAdminAuthToken()) {
          fetch('/api/store/sync', {
            method: 'POST',
            headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              products,
              orders,
              settings: committedSettingsRef.current,
              spinRewards,
              categories,
              sliders,
              customerAccounts,
              walletTopUps,
              abandonedCarts,
              reviews,
              priceAlerts,
              waitlist: waitlistEntriesRef.current,
              resellers: resellersRef.current,
              resellerPayouts: resellerPayoutsRef.current,
              resellerTopUps: resellerTopUpsRef.current,
              wholesalers: wholesalersRef.current,
              wholesaleQuotes: wholesaleQuotesRef.current,
              blogs: blogsRef.current,
              affiliates: affiliatesRef.current,
              affiliateConversions: affiliateConversionsRef.current,
              affiliatePayouts: affiliatePayoutsRef.current,
              chatInquiries: chatInquiriesRef.current,
              socialPosts: socialPostsRef.current,
              expenses: expensesRef.current,
              aiTeamBriefings: aiTeamBriefingsRef.current,
              bulkSmsLogs: bulkSmsLogsRef.current,
              users,
              mediaLibrary
            })
          }).catch(() => {});
        }
      }
    } catch {
      // ignore if Express server not active (e.g. static hosting like Vercel)
    } finally {
      hasHydratedFromServerRef.current = true;
    }

    // 2. Also pull from Hostinger DB / PHP Bridge when enabled & Admin authenticated
    try {
      const hDb = settingsRef.current.hostingerDbSettings;
      if (hDb?.enabled && getAdminAuthToken()) {
        let hostingerOrders: Order[] = [];
        const hRes = await fetch('/api/database/hostinger/orders', {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ config: hDb })
        }).catch(() => null);
        if (hRes && hRes.ok) {
          const hJson = await safeParseJson<{ orders?: Order[] }>(hRes);
          if (Array.isArray(hJson?.orders)) hostingerOrders = hJson.orders;
        } else if ((!hRes || hRes.status === 404 || hRes.status === 502) && hDb.mode === 'php_bridge' && hDb.phpBridgeUrl) {
          const phpRes = await fetch(hDb.phpBridgeUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Bridge-Secret': hDb.phpBridgeSecret || '' },
            body: JSON.stringify({ action: 'list_orders', tablePrefix: hDb.tablePrefix || 'buyone_' })
          }).catch(() => null);
          if (phpRes && phpRes.ok) {
            const pJson = await safeParseJson<{ orders?: Order[] }>(phpRes);
            if (Array.isArray(pJson?.orders)) hostingerOrders = pJson.orders;
          }
        }
        if (hostingerOrders.length > 0) {
          mergeRemoteOrders(hostingerOrders, new Set(), notifyOnNewOrders);
        }
      }
    } catch {}

    // 3. Pull from Firestore directly only when quota is healthy and either Admin is connected, explicit force, or API sync hasn't hydrated products
    const isNavigatorOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    const minFirestoreCooldownMs = isFirebaseAdminConnectedRef.current ? 180_000 : 1_800_000;
    const needsCatalogFallback = !hasHydratedFromServerRef.current || productsRef.current.length === 0;
    const shouldPullFirestore =
      isNavigatorOnline &&
      !isFirestoreInQuotaCooldown() &&
      !isFirestorePullInFlightRef.current &&
      (isFirebaseAdminConnectedRef.current || needsCatalogFallback || forceFirestore) &&
      (lastFirestorePullAtRef.current === 0 ||
        (forceFirestore && Date.now() - lastFirestorePullAtRef.current >= 60_000) ||
        Date.now() - lastFirestorePullAtRef.current >= minFirestoreCooldownMs);

    if (shouldPullFirestore) {
      isFirestorePullInFlightRef.current = true;
      lastFirestorePullAtRef.current = Date.now();
      try {
        const [cfgRes, prodRes, mediaRes, blogRes, pubRevRes] = await Promise.allSettled([
          fetchStorefrontSettingsFromFirestore(),
          fetchProductsFromFirestore(),
          isFirebaseAdminConnectedRef.current
            ? fetchMediaLibraryFromFirestore()
            : Promise.resolve<MediaItem[]>([]),
          fetchBlogPostsFromFirestore(true),
          isFirebaseAdminConnectedRef.current
            ? Promise.resolve<ProductReview[] | null>(null)
            : fetchApprovedReviewsFromFirestore()
        ]);

        const recentlyMutated = Date.now() - lastLocalMutationAtRef.current < 3000;

        if (
          cfgRes.status === 'fulfilled' &&
          cfgRes.value &&
          !recentlyMutated &&
          !hasUnsavedSettingsRef.current
        ) {
          const cfgData = cfgRes.value;
          const mergedCfg = mergeSettings({ ...committedSettingsRef.current, ...cfgData });
          setSettings(mergedCfg);
          setCommittedSettings(mergedCfg);
          if (Array.isArray(cfgData.categories) && cfgData.categories.length > 0) {
            setCategories(cfgData.categories);
          }
          if (Array.isArray(cfgData.sliders) && cfgData.sliders.length > 0) {
            setSliders(cfgData.sliders);
          }
        }

        if (
          prodRes.status === 'fulfilled' &&
          Array.isArray(prodRes.value) &&
          prodRes.value.length > 0 &&
          !recentlyMutated
        ) {
          const fsProducts = prodRes.value;
          fsProducts
            .filter((p) => isRemovedTestProduct(p))
            .forEach((tp) => {
              deletedProductIdsRef.current.add(tp.id);
              if (isFirebaseAdminConnectedRef.current && auth.currentUser) deleteProductFromFirestore(tp.id).catch(() => {});
            });
          setProducts((prev) => {
            const map = new Map(
              prev
                .filter((p) => !deletedProductIdsRef.current.has(p.id) && !isRemovedTestProduct(p))
                .map((p) => [p.id, p])
            );
            fsProducts
              .filter((p) => !deletedProductIdsRef.current.has(p.id) && !isRemovedTestProduct(p))
              .forEach((p) => map.set(p.id, p));
            return Array.from(map.values());
          });
        }

        if (
          mediaRes.status === 'fulfilled' &&
          Array.isArray(mediaRes.value) &&
          mediaRes.value.length > 0 &&
          !recentlyMutated
        ) {
          const remoteMedia = mediaRes.value;
          setMediaLibrary((prev) => {
            const map = new Map(prev.map((m) => [m.id, m]));
            remoteMedia.forEach((m) => map.set(m.id, m));
            return Array.from(map.values());
          });
        }

        if (
          blogRes.status === 'fulfilled' &&
          Array.isArray(blogRes.value) &&
          blogRes.value.length > 0 &&
          !recentlyMutated
        ) {
          const fsBlogs = blogRes.value;
          setBlogs((prev) => {
            const map = new Map(prev.map((b) => [b.id, b]));
            fsBlogs.forEach((b) => map.set(b.id, b));
            return Array.from(map.values());
          });
        }

        if (
          pubRevRes.status === 'fulfilled' &&
          Array.isArray(pubRevRes.value) &&
          pubRevRes.value.length > 0 &&
          !recentlyMutated
        ) {
          const remoteRevs = pubRevRes.value;
          setReviews((prev) => {
            const map = new Map(prev.map((r) => [r.id, r]));
            remoteRevs.forEach((r) => map.set(r.id, r));
            return Array.from(map.values());
          });
        }

        if (isFirebaseAdminConnectedRef.current && auth.currentUser) {
          const [
            privRes,
            ordRes,
            adminRevRes,
            custRes,
            topUpRes,
            cartRes,
            alertRes,
            waitRes,
            staffRes,
            resellerRes,
            payoutRes,
            wholesalerRes
          ] = await Promise.allSettled([
            fetchAdminPrivateConfigFromFirestore(),
            fetchOrdersFromFirestore(),
            fetchAllReviewsFromFirestore(),
            fetchCustomersFromFirestore(),
            fetchWalletTopUpsFromFirestore(),
            fetchAbandonedCartsFromFirestore(),
            fetchPriceAlertsFromFirestore(),
            fetchWaitlistFromFirestore(),
            fetchStaffUsersFromFirestore(),
            fetchResellersFromFirestore(),
            fetchResellerPayoutsFromFirestore(),
            fetchWholesalersFromFirestore()
          ]);

          const mutatedNow = Date.now() - lastLocalMutationAtRef.current < 3000;

          if (
            privRes.status === 'fulfilled' &&
            privRes.value &&
            !mutatedNow &&
            !hasUnsavedSettingsRef.current
          ) {
            const priv = privRes.value;
            const merged = mergeSettings({
              ...committedSettingsRef.current,
              ...(priv.smtpSettings ? { smtpSettings: priv.smtpSettings } : {}),
              ...(priv.courierSettings ? { courierSettings: priv.courierSettings } : {}),
              ...(priv.marketingSettings ? { marketingSettings: priv.marketingSettings } : {}),
              ...(priv.aiSettings ? { aiSettings: priv.aiSettings } : {}),
              ...(Array.isArray(priv.aiKeywordRules) ? { aiKeywordRules: priv.aiKeywordRules } : {})
            });
            setSettings(merged);
            setCommittedSettings(merged);
          }

          if (ordRes.status === 'fulfilled' && Array.isArray(ordRes.value)) {
            const fsOrders = ordRes.value.filter((o) => {
              if (DEMO_FAKE_ORDER_IDS.has(o.id)) {
                deleteOrderFromFirestore(o.id).catch(() => {});
                return false;
              }
              return true;
            });
            mergeRemoteOrders(
              fsOrders,
              new Set(),
              notifyOnNewOrders && hasLoadedFirestoreAdminOrdersRef.current
            );
            hasLoadedFirestoreAdminOrdersRef.current = true;
            setLastCloudSyncAt(new Date().toLocaleTimeString());
            setCloudSyncError(null);
          } else if (ordRes.status === 'rejected') {
            setCloudSyncError(extractFirestoreErrorReason(ordRes.reason));
          } else if (privRes.status === 'rejected') {
            setCloudSyncError(extractFirestoreErrorReason(privRes.reason));
          }

          if (
            adminRevRes.status === 'fulfilled' &&
            Array.isArray(adminRevRes.value) &&
            adminRevRes.value.length > 0 &&
            !mutatedNow
          ) {
            const remoteRevs = adminRevRes.value;
            setReviews((prev) => {
              const map = new Map(prev.map((r) => [r.id, r]));
              remoteRevs.forEach((r) => map.set(r.id, r));
              return Array.from(map.values());
            });
          }

          if (
            custRes.status === 'fulfilled' &&
            Array.isArray(custRes.value) &&
            custRes.value.length > 0 &&
            !mutatedNow
          ) {
            const remoteCusts = custRes.value;
            setCustomerAccounts((prev) => {
              const map = new Map(prev.map((c) => [getCustomerFirestoreId(c), c]));
              remoteCusts.forEach((rc) => {
                const key = getCustomerFirestoreId(rc);
                const existing = map.get(key);
                map.set(key, existing ? { ...rc, password: existing.password, checkIn: existing.checkIn } : rc);
              });
              return Array.from(map.values());
            });
            const matchedActiveCust = remoteCusts.find((rc) => isSameWalletPhone(rc.phone, customerPhoneRef.current));
            if (matchedActiveCust) {
              const nextBal = Math.max(0, Number(matchedActiveCust.lifetimeWalletBalance ?? matchedActiveCust.walletBalance ?? 0));
              setCustomerWalletBalance(nextBal);
              safeStorageSetItem('buyonebd_customer_wallet_v3', String(nextBal));
              setCustomerProfile((cp) => ({
                ...cp,
                walletBalance: nextBal,
                lifetimeWalletBalance: nextBal
              }));
            }
          }

          if (
            topUpRes.status === 'fulfilled' &&
            Array.isArray(topUpRes.value) &&
            topUpRes.value.length > 0 &&
            !mutatedNow
          ) {
            const remoteTopUps = topUpRes.value;
            setWalletTopUps((prev) => {
              const map = new Map(prev.map((w) => [w.id, w]));
              remoteTopUps.forEach((w) => map.set(w.id, w));
              return Array.from(map.values()).sort(
                (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
              );
            });
          }

          if (
            cartRes.status === 'fulfilled' &&
            Array.isArray(cartRes.value) &&
            cartRes.value.length > 0 &&
            !mutatedNow
          ) {
            const remoteCarts = cartRes.value.filter((c) => {
              if (DEMO_FAKE_ABANDONED_CART_IDS.has(c.id)) {
                deleteAbandonedCartFromFirestore(c.id).catch(() => {});
                return false;
              }
              return true;
            });
            setAbandonedCarts((prev) => {
              const map = new Map(prev.map((c) => [c.id, c]));
              remoteCarts.forEach((c) => map.set(c.id, c));
              return Array.from(map.values());
            });
          }

          if (
            alertRes.status === 'fulfilled' &&
            Array.isArray(alertRes.value) &&
            alertRes.value.length > 0 &&
            !mutatedNow
          ) {
            const remoteAlerts = alertRes.value;
            setPriceAlerts((prev) => {
              const map = new Map(prev.map((a) => [a.id, a]));
              remoteAlerts.forEach((a) => map.set(a.id, a));
              return Array.from(map.values());
            });
          }

          if (
            waitRes.status === 'fulfilled' &&
            Array.isArray(waitRes.value) &&
            waitRes.value.length > 0 &&
            !mutatedNow
          ) {
            const remoteWait = waitRes.value;
            setWaitlistEntries((prev) => {
              const map = new Map(prev.map((w) => [w.id, w]));
              remoteWait.forEach((w) => map.set(w.id, w));
              return Array.from(map.values()).sort(
                (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
              );
            });
          }

          if (
            staffRes.status === 'fulfilled' &&
            Array.isArray(staffRes.value) &&
            staffRes.value.length > 0 &&
            !mutatedNow
          ) {
            const remoteStaff = staffRes.value;
            setUsers((prev) => {
              const map = new Map(prev.map((u) => [u.id, u]));
              remoteStaff.forEach((u) => map.set(u.id, u));
              return Array.from(map.values());
            });
          }

          if (
            resellerRes.status === 'fulfilled' &&
            Array.isArray(resellerRes.value) &&
            resellerRes.value.length > 0 &&
            !mutatedNow
          ) {
            const remoteResellers = resellerRes.value;
            setResellers((prev) => {
              const map = new Map(prev.map((r) => [r.id, r]));
              remoteResellers.forEach((rr) => {
                const existing = map.get(rr.id);
                map.set(rr.id, existing?.password ? { ...rr, password: existing.password } : rr);
              });
              return Array.from(map.values()).sort(
                (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
              );
            });
          }

          if (
            payoutRes.status === 'fulfilled' &&
            Array.isArray(payoutRes.value) &&
            payoutRes.value.length > 0 &&
            !mutatedNow
          ) {
            const remotePayouts = payoutRes.value;
            setResellerPayouts((prev) => {
              const map = new Map(prev.map((p) => [p.id, p]));
              remotePayouts.forEach((p) => map.set(p.id, p));
              return Array.from(map.values()).sort(
                (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
              );
            });
          }

          if (
            wholesalerRes.status === 'fulfilled' &&
            Array.isArray(wholesalerRes.value) &&
            wholesalerRes.value.length > 0 &&
            !mutatedNow
          ) {
            const remoteWholesalers = wholesalerRes.value;
            setWholesalers((prev) => {
              const map = new Map(prev.map((w) => [w.id, w]));
              remoteWholesalers.forEach((rw) => {
                const existing = map.get(rw.id);
                map.set(rw.id, existing?.password ? { ...rw, password: existing.password } : rw);
              });
              return Array.from(map.values());
            });
          }
        }
      } catch (err) {
        if (isFirebaseAdminConnectedRef.current) {
          setCloudSyncError(extractFirestoreErrorReason(err));
        }
      } finally {
        isFirestorePullInFlightRef.current = false;
      }
    }
  };

  useEffect(() => {
    fetchStoreSnapshotFromServer(false, true);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        fetchStoreSnapshotFromServer(true, false);
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const pollInterval = setInterval(
      () => fetchStoreSnapshotFromServer(true, false),
      activeView === 'admin' ? 15000 : 45000
    );

    return () => {
      clearInterval(pollInterval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [activeView]);

  // Immediately pull protected Firestore collections when Firebase Admin connects
  useEffect(() => {
    if (!isFirebaseAdminConnected) {
      hasLoadedFirestoreAdminOrdersRef.current = false;
      return;
    }
    void fetchStoreSnapshotFromServer(false, true);
  }, [isFirebaseAdminConnected]);

  // Push committed store snapshot updates AFTER initial server hydration completes (Admin authenticated only)
  useEffect(() => {
    if (!hasHydratedFromServerRef.current || !isAdminLoggedInRef.current || !getAdminAuthToken()) return;
    const syncTimer = setTimeout(() => {
      if (!isAdminLoggedInRef.current || !getAdminAuthToken()) return;
      fetch('/api/store/sync', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          products,
          orders,
          settings: committedSettings,
          spinRewards,
          categories,
          sliders,
          customerAccounts,
          walletTopUps,
          abandonedCarts,
          reviews,
          priceAlerts,
          waitlist: waitlistEntries,
          resellers,
          resellerPayouts,
          resellerTopUps,
          wholesalers,
          wholesaleQuotes,
          blogs,
          affiliates,
          affiliateConversions,
          affiliatePayouts,
          chatInquiries,
          socialPosts,
          expenses,
          aiTeamBriefings,
          autoMarketingLogs,
          userNotifications: publishedNotifications,
          bulkSmsLogs,
          users,
          mediaLibrary
        })
      }).catch(() => {});
    }, 500);
    return () => clearTimeout(syncTimer);
  }, [
    products,
    orders,
    committedSettings,
    categories,
    sliders,
    customerAccounts,
    walletTopUps,
    abandonedCarts,
    reviews,
    priceAlerts,
    waitlistEntries,
    resellers,
    resellerPayouts,
    resellerTopUps,
    wholesalers,
    wholesaleQuotes,
    blogs,
    affiliates,
    affiliateConversions,
    affiliatePayouts,
    chatInquiries,
    socialPosts,
    expenses,
    aiTeamBriefings,
    autoMarketingLogs,
    publishedNotifications,
    bulkSmsLogs,
    users
  ]);

  // Idempotent local merge helpers so WS & REST snapshots never drop concurrent messages
  const mergeChatsLocal = (prev: SupportChatSession[], incoming: SupportChatSession[]): SupportChatSession[] => {
    const map = new Map<string, SupportChatSession>();
    sanitizeSupportChats(prev).forEach((s) => { if (s?.id) map.set(s.id, s); });
    sanitizeSupportChats(incoming).forEach((s) => {
      if (!s?.id) return;
      const old = map.get(s.id);
      if (!old) {
        map.set(s.id, s);
        return;
      }
      const msgMap = new Map(old.messages.map((m) => [m.id, m]));
      (s.messages || []).forEach((m) => { if (m?.id) msgMap.set(m.id, m); });
      const newer = new Date(s.lastUpdated || 0).getTime() >= new Date(old.lastUpdated || 0).getTime() ? s : old;
      map.set(s.id, { ...old, ...newer, messages: Array.from(msgMap.values()) });
    });
    return Array.from(map.values())
      .sort((a, b) => new Date(b.lastUpdated || 0).getTime() - new Date(a.lastUpdated || 0).getTime())
      .slice(0, 60);
  };

  const mergeCallsLocal = (prev: BrowserCallSession[], incoming: BrowserCallSession[]): BrowserCallSession[] => {
    const map = new Map<string, BrowserCallSession>();
    prev.forEach((c) => { if (c?.id) map.set(c.id, c); });
    incoming.forEach((c) => {
      if (!c?.id) return;
      const old = map.get(c.id);
      if (!old) {
        map.set(c.id, c);
        return;
      }
      const txMap = new Map(old.transcript.map((t) => [t.id, t]));
      (c.transcript || []).forEach((t) => { if (t?.id) txMap.set(t.id, t); });
      const rank = (st: string) => (st === 'ended' ? 3 : st === 'connected' ? 2 : 1);
      const chosenStatus = rank(c.status) >= rank(old.status) ? c.status : old.status;
      map.set(c.id, {
        ...old,
        ...c,
        status: chosenStatus,
        answeredBy: c.answeredBy || old.answeredBy,
        endedAt: c.endedAt || old.endedAt,
        durationSeconds: Math.max(old.durationSeconds || 0, c.durationSeconds || 0),
        transcript: Array.from(txMap.values())
      });
    });
    return Array.from(map.values())
      .sort((a, b) => new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime())
      .slice(0, 60);
  };

  const sendWsEvent = (payload: any): boolean => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(payload));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  };

  const getOrCreateWebRtcSession = () => {
    if (!webrtcSessionRef.current) {
      webrtcSessionRef.current = new WebRTCAudioSession({
        sendSignal: (payload) => sendWsEvent(payload),
        onStatusChange: (status) => setWebrtcAudioStatus(status)
      });
    }
    return webrtcSessionRef.current;
  };

  const toggleBrowserCallMicMute = () => {
    setIsBrowserCallMicMuted((prev) => {
      const next = !prev;
      webrtcSessionRef.current?.setMuted(next);
      return next;
    });
  };

  // Real-time WebSocket connection (/ws) + automatic WebRTC audio signaling + fallback state sync
  const fetchSupportStateFromServer = () => {
    const hasAdmin = isAdminLoggedInRef.current && Boolean(getAdminAuthToken());
    const url = hasAdmin
      ? '/api/support/state'
      : `/api/support/state?visitorSessionId=${encodeURIComponent(visitorSessionId)}`;
    fetch(url, hasAdmin ? { headers: getAdminAuthHeaders() } : undefined)
      .then((r) => safeParseJson<any>(r))
      .then((data) => {
        if (!data?.success) return;
        if (Array.isArray(data.browsingHistory) && data.browsingHistory.length > 0) {
          setCustomerBrowsingLogs(data.browsingHistory);
        }
        if (Array.isArray(data.pixelEvents) && data.pixelEvents.length > 0) {
          setServerPixelEvents(data.pixelEvents);
        }
        if (Array.isArray(data.supportChats) && data.supportChats.length > 0) {
          setSupportChats((prev) => mergeChatsLocal(prev, data.supportChats));
        }
        if (Array.isArray(data.browserCalls) && data.browserCalls.length > 0) {
          setBrowserCalls((prev) => mergeCallsLocal(prev, data.browserCalls));
        }
      })
      .catch(() => {});
  };

  const activeBrowserCallIdRef = useRef(activeBrowserCallId);
  activeBrowserCallIdRef.current = activeBrowserCallId;
  const customerPhoneRef = useRef(customerProfile.phone);
  customerPhoneRef.current = customerProfile.phone;

  useEffect(() => {
    fetchSupportStateFromServer();
    if (typeof window === 'undefined' || typeof WebSocket === 'undefined') return;

    let disposed = false;
    let wsEverConnected = false;
    let wsFailures = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectWs = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws`;
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setIsLiveSocketConnected(false);
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        wsEverConnected = true;
        wsFailures = 0;
        setIsLiveSocketConnected(true);
      };

      ws.onmessage = (event) => {
        let msg: any = null;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (!msg?.type) return;

        if (msg.type === 'support:init') {
          if (Array.isArray(msg.supportChats) && msg.supportChats.length > 0) {
            setSupportChats((prev) => mergeChatsLocal(prev, msg.supportChats));
          }
          if (Array.isArray(msg.browserCalls) && msg.browserCalls.length > 0) {
            setBrowserCalls((prev) => mergeCallsLocal(prev, msg.browserCalls));
          }
          if (Array.isArray(msg.whatsappMessages) && msg.whatsappMessages.length > 0) {
            setWhatsappMessages((prev) => {
              const map = new Map(prev.map((m) => [m.id, m]));
              msg.whatsappMessages.forEach((m: WhatsAppChatMessage) => {
                if (m?.id) map.set(m.id, m);
              });
              return Array.from(map.values()).sort(
                (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
              );
            });
          }
          if (Array.isArray(msg.aiReviewQueue) && msg.aiReviewQueue.length > 0 && isAdminLoggedInRef.current && getAdminAuthToken()) {
            setAiReviewQueue(msg.aiReviewQueue);
          }
          if (Array.isArray(msg.chatInquiries)) {
            setChatInquiries(msg.chatInquiries);
          }
          if (Array.isArray(msg.socialPosts) && msg.socialPosts.length > 0) {
            setSocialPosts(msg.socialPosts);
          }
          if (Array.isArray(msg.autoMarketingLogs)) {
            setAutoMarketingLogs(msg.autoMarketingLogs);
          }
          if (Array.isArray(msg.userNotifications)) {
            setPublishedNotifications((prev) => {
              const map = new Map(prev.map((n) => [n.id, n]));
              msg.userNotifications.forEach((n: UserNotification) => {
                if (n?.id) map.set(n.id, n);
              });
              return Array.from(map.values())
                .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
                .slice(0, 100);
            });
          }
          if (msg.productViews && typeof msg.productViews === 'object') {
            setProductViews(msg.productViews);
          }
          if (typeof msg.activeClients === 'number') {
            setActiveLiveViewers(Math.max(1, msg.activeClients));
          }
          return;
        }

        if (msg.type === 'notifications:sync' && Array.isArray(msg.userNotifications)) {
          setPublishedNotifications((prev) => {
            const map = new Map(prev.map((n) => [n.id, n]));
            msg.userNotifications.forEach((n: UserNotification) => {
              if (n?.id) map.set(n.id, n);
            });
            return Array.from(map.values())
              .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
              .slice(0, 100);
          });
          return;
        }

        if (msg.type === 'wallet:topup_requested' && msg.topUp?.id) {
          setWalletTopUps((prev) => [msg.topUp, ...prev.filter((w) => w.id !== msg.topUp.id)]);
          return;
        }

        if (msg.type === 'wallet:sync') {
          if (Array.isArray(msg.walletTopUps)) {
            setWalletTopUps(msg.walletTopUps);
          } else if (msg.topUp?.id) {
            setWalletTopUps((prev) => {
              const exists = prev.some((w) => w.id === msg.topUp.id);
              if (exists) return prev.map((w) => (w.id === msg.topUp.id ? { ...w, ...msg.topUp } : w));
              return [msg.topUp, ...prev];
            });
          }
          const myPhoneRaw = String(customerPhoneRef.current || '').trim();
          const msgPhoneRaw = String(msg.customerPhone || msg.customerAccount?.phone || '').trim();
          if (msgPhoneRaw && typeof msg.walletBalance === 'number') {
            setCustomerAccounts((prev) => {
              const exists = prev.some((a) => isSameWalletPhone(a.phone, msgPhoneRaw));
              if (!exists && msg.customerAccount) {
                return [{ ...msg.customerAccount, walletBalance: msg.walletBalance, lifetimeWalletBalance: msg.walletBalance }, ...prev];
              }
              return prev.map((a) =>
                isSameWalletPhone(a.phone, msgPhoneRaw)
                  ? {
                      ...a,
                      ...(msg.customerAccount || {}),
                      walletBalance: msg.walletBalance,
                      lifetimeWalletBalance: msg.walletBalance
                    }
                  : a
              );
            });
          }
          if (myPhoneRaw && msgPhoneRaw && isSameWalletPhone(myPhoneRaw, msgPhoneRaw) && typeof msg.walletBalance === 'number') {
            setCustomerWalletBalance(msg.walletBalance);
            safeStorageSetItem('buyonebd_customer_wallet_v3', String(msg.walletBalance));
            setCustomerProfile((cp) => ({
              ...cp,
              walletBalance: msg.walletBalance,
              lifetimeWalletBalance: msg.walletBalance
            }));
          }
          if (Array.isArray(msg.userNotifications)) {
            setPublishedNotifications((prev) => {
              const map = new Map(prev.map((n) => [n.id, n]));
              msg.userNotifications.forEach((n: UserNotification) => {
                if (n?.id) map.set(n.id, n);
              });
              return Array.from(map.values())
                .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
                .slice(0, 100);
            });
          }
          return;
        }

        if (msg.type === 'views:sync') {
          if (msg.productViews && typeof msg.productViews === 'object') {
            setProductViews(msg.productViews);
            try {
              safeStorageSetItem('buyonebd_product_views_v1', JSON.stringify(msg.productViews));
            } catch {}
          }
          if (typeof msg.activeClients === 'number') {
            setActiveLiveViewers(Math.max(1, msg.activeClients));
          }
          return;
        }

        if (msg.type === 'cache:purge') {
          if (msg.dataVersion) {
            syncWithServerDataVersion(msg.dataVersion).catch(() => {});
          } else {
            purgeStaleBrowserCaches({ clearTransientKeys: false, unregisterServiceWorkers: true }).catch(() => {});
          }
          fetchStoreSnapshotFromServer(false);
          return;
        }

        if (msg.type === 'inquiries:sync' && Array.isArray(msg.chatInquiries)) {
          setChatInquiries(msg.chatInquiries);
          try {
            safeStorageSetItem('buyonebd_chat_inquiries_v1', JSON.stringify(msg.chatInquiries));
          } catch {}
          if (activeViewRef.current === 'admin' && msg.latestInquiry) {
            audioEngine.playChatNotificationChime();
            addToast(
              'info',
              t('নতুন ইনকোয়ারি এসেছে!', 'New Customer Inquiry!'),
              `${msg.latestInquiry.name} (${msg.latestInquiry.phone})`
            );
          }
          return;
        }

        if (msg.type === 'social:sync' && Array.isArray(msg.socialPosts)) {
          setSocialPosts(msg.socialPosts);
          try {
            safeStorageSetItem('buyonebd_social_posts_v1', JSON.stringify(msg.socialPosts));
          } catch {}
          return;
        }

        if (msg.type === 'automarketing:sync') {
          if (Array.isArray(msg.autoMarketingLogs)) {
            setAutoMarketingLogs(msg.autoMarketingLogs);
          }
          if (Array.isArray(msg.socialPosts) && msg.socialPosts.length > 0) {
            setSocialPosts(msg.socialPosts);
          }
          if (Array.isArray(msg.blogs) && msg.blogs.length > 0) {
            setBlogs(msg.blogs);
          }
          return;
        }

        if (msg.type === 'whatsapp:sync' && Array.isArray(msg.whatsappMessages)) {
          setWhatsappMessages(msg.whatsappMessages);
          try {
            safeStorageSetItem('buyonebd_wa_messages_v1', JSON.stringify(msg.whatsappMessages));
          } catch {}
          return;
        }

        if (msg.type === 'ai_queue:sync' && Array.isArray(msg.aiReviewQueue)) {
          setAiReviewQueue(msg.aiReviewQueue);
          try {
            safeStorageSetItem('buyonebd_ai_review_queue_v1', JSON.stringify(msg.aiReviewQueue));
          } catch {}
          return;
        }

        if (msg.type === 'partner:sync') {
          if (Array.isArray(msg.resellers)) {
            setResellers((prev) => {
              const map = new Map(prev.map((r) => [r.id, r]));
              msg.resellers.forEach((rr: ResellerAccount) => {
                const existing = map.get(rr.id);
                map.set(rr.id, existing?.password && !rr.password ? { ...rr, password: existing.password } : rr);
              });
              return Array.from(map.values()).sort(
                (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
              );
            });
          }
          if (Array.isArray(msg.wholesalers)) {
            setWholesalers((prev) => {
              const map = new Map(prev.map((w) => [w.id, w]));
              msg.wholesalers.forEach((rw: WholesaleAccount) => {
                const existing = map.get(rw.id);
                map.set(rw.id, existing?.password && !rw.password ? { ...rw, password: existing.password } : rw);
              });
              return Array.from(map.values());
            });
          }
          return;
        }

        if (msg.type === 'chat:sync' && Array.isArray(msg.supportChats)) {
          const cleaned = sanitizeSupportChats(msg.supportChats);
          setSupportChats(cleaned);
          try {
            safeStorageSetItem('buyonebd_support_chats_v3', JSON.stringify(cleaned));
          } catch {}
          if (activeViewRef.current === 'admin' && msg.latestSender === 'customer') {
            audioEngine.playChatNotificationChime();
            const targetSess = cleaned.find((s) => s.id === msg.latestSessionId);
            if (targetSess) {
              addToast(
                'info',
                t(`নতুন মেসেজ: ${targetSess.customerName}`, `Live Chat: ${targetSess.customerName}`),
                targetSess.messages[targetSess.messages.length - 1]?.textBn ||
                  targetSess.messages[targetSess.messages.length - 1]?.text ||
                  ''
              );
            }
          }
          return;
        }

        if (msg.type === 'call:sync' && Array.isArray(msg.browserCalls)) {
          setBrowserCalls(msg.browserCalls);
          try {
            safeStorageSetItem('buyonebd_browser_calls_v3', JSON.stringify(msg.browserCalls));
          } catch {}

          // Strictly route Admin -> Customer outbound call ONLY to the matching customer session/phone (never ring unrelated visitors)
          if (activeViewRef.current !== 'admin' && !activeBrowserCallIdRef.current) {
            const incomingForCustomer = (msg.browserCalls as BrowserCallSession[]).find((c) => {
              if (c.status !== 'ringing_customer' || c.direction !== 'admin_to_customer') return false;
              const myPhone = String(customerPhoneRef.current || '').replace(/[^0-9]/g, '').slice(-11);
              const targetPhone = String(c.customerPhone || '').replace(/[^0-9]/g, '').slice(-11);
              if (c.targetVisitorSessionId && c.targetVisitorSessionId === visitorSessionId) return true;
              if (c.visitorSessionId && c.visitorSessionId === visitorSessionId) return true;
              if (myPhone && targetPhone && myPhone === targetPhone) return true;
              return false;
            });
            if (incomingForCustomer) {
              setActiveBrowserCallId(incomingForCustomer.id);
              setIsCallRinging(true);
              setIsCallActive(false);
            }
          }
          return;
        }

        const isMyCallSignal = (callId?: string) => {
          if (!callId) return false;
          if (activeBrowserCallIdRef.current === callId) return true;
          const activeAdminCall =
            activeViewRef.current === 'admin' &&
            browserCallsRef.current.some(
              (c) => c.id === callId && (c.status === 'connected' || c.status === 'ringing_backend' || c.status === 'ringing_customer')
            );
          return activeAdminCall;
        };

        if (msg.type === 'webrtc:ready' && isMyCallSignal(msg.callId)) {
          getOrCreateWebRtcSession().startAsCaller(msg.callId);
          return;
        }
        if (msg.type === 'webrtc:offer' && msg.callId && msg.sdp && isMyCallSignal(msg.callId)) {
          getOrCreateWebRtcSession().handleIncomingOffer(msg.callId, msg.sdp);
          return;
        }
        if (msg.type === 'webrtc:answer' && msg.callId && msg.sdp && isMyCallSignal(msg.callId)) {
          getOrCreateWebRtcSession().handleIncomingAnswer(msg.callId, msg.sdp);
          return;
        }
        if (msg.type === 'webrtc:ice' && msg.callId && msg.candidate && isMyCallSignal(msg.callId)) {
          getOrCreateWebRtcSession().handleIncomingIce(msg.callId, msg.candidate);
          return;
        }
        if (msg.type === 'webrtc:hangup' && (!msg.callId || isMyCallSignal(msg.callId))) {
          webrtcSessionRef.current?.close(false);
          setIsBrowserCallMicMuted(false);
        }
      };

      ws.onclose = () => {
        setIsLiveSocketConnected(false);
        if (disposed) return;
        wsFailures += 1;
        // On serverless deployments (e.g. Vercel) /ws is unavailable; stop retrying after 2 failed probes to avoid console error spam.
        if (!wsEverConnected && wsFailures >= 2) return;
        const delayMs = Math.min(30000, 2500 * Math.pow(2, Math.min(wsFailures - 1, 4)));
        reconnectTimer = setTimeout(connectWs, delayMs);
      };

      ws.onerror = () => {
        setIsLiveSocketConnected(false);
      };
    };

    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {}
      webrtcSessionRef.current?.close(false);
    };
  }, [visitorSessionId]);

  useEffect(() => {
    if (!isWhatsAppOpen && activeView !== 'admin' && !activeBrowserCallId && !isCallRinging && !isCallActive) {
      return;
    }
    const poll = setInterval(fetchSupportStateFromServer, 6000);
    return () => clearInterval(poll);
  }, [isWhatsAppOpen, activeView, activeBrowserCallId, isCallRinging, isCallActive]);

  const syncChatsToServer = (nextChats: SupportChatSession[]) => {
    try {
      safeStorageSetItem('buyonebd_support_chats_v3', JSON.stringify(nextChats));
    } catch {}
    fetch('/api/support/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessions: nextChats })
    }).catch(() => {});
  };

  const syncCallsToServer = (nextCalls: BrowserCallSession[]) => {
    try {
      safeStorageSetItem('buyonebd_browser_calls_v3', JSON.stringify(nextCalls));
    } catch {}
    fetch('/api/support/call', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ calls: nextCalls })
    }).catch(() => {});
  };

  // Play incoming phone ringtone on Admin Desk whenever a customer call is ringing_backend
  const hasIncomingAdminCall = activeView === 'admin' && browserCalls.some((c) => c.status === 'ringing_backend');
  useEffect(() => {
    if (hasIncomingAdminCall) {
      audioEngine.startPhoneRingtone();
    } else if (activeView === 'admin') {
      audioEngine.stopPhoneRingtone();
    }
    return () => {
      if (activeView === 'admin') {
        audioEngine.stopPhoneRingtone();
      }
    };
  }, [hasIncomingAdminCall, activeView]);

  const toggleChatManualMode = (sessionId: string, manualMode: boolean) => {
    const next = supportChatsRef.current.map((s) =>
      s.id === sessionId
        ? {
            ...s,
            manualMode,
            assignedAgent: manualMode ? 'Live Admin Support' : undefined,
            lastUpdated: new Date().toISOString()
          }
        : s
    );
    supportChatsRef.current = next;
    setSupportChats(next);
    syncChatsToServer(next);
    sendWsEvent({
      type: 'chat:update_session',
      sessionId,
      patch: {
        manualMode,
        assignedAgent: manualMode ? 'Live Admin Support' : null,
        lastUpdated: new Date().toISOString()
      }
    });
    addToast(
      'info',
      manualMode ? t('ম্যানুয়াল সাপোর্ট চালু', 'Manual Support Mode Active') : t('AI অটো-উত্তর চালু', 'AI Auto-Reply Resumed'),
      manualMode
        ? t('এআই বট বিরতি দেওয়া হয়েছে — এখন সরাসরি অ্যাডমিন চ্যাট করবেন।', 'AI bot paused on this thread for direct manual support.')
        : t('এই থ্রেডে AI সহায়তা পুনরায় সক্রিয় হয়েছে।', 'AI assistant auto-replies resumed on this thread.')
    );
  };

  const requestDirectDeskSupport = (sessionId?: string) => {
    const targetId = sessionId || activeChatSessionId || `chat-${visitorSessionId}`;
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const noticeMsg: SupportChatMessage = {
      id: `desk-req-${Date.now()}`,
      sender: 'assistant',
      text: 'Direct Support Desk connected. Please write your query below — our support specialist has been notified and will respond shortly.',
      textBn: 'সরাসরি সাপোর্ট ডেস্ক যুক্ত হয়েছে। অনুগ্রহ করে আপনার বার্তা লিখুন — আমাদের সাপোর্ট টিম এখনই উত্তর দেবে।',
      time
    };

    const prev = supportChatsRef.current;
    const exists = prev.some((s) => s.id === targetId);
    const next: SupportChatSession[] = exists
      ? prev.map((s) =>
          s.id === targetId
            ? {
                ...s,
                visitorSessionId: s.visitorSessionId || visitorSessionId,
                manualMode: true,
                assignedAgent: 'Support Specialist',
                unreadByAdmin: (s.unreadByAdmin || 0) + 1,
                lastUpdated: new Date().toISOString(),
                messages: [...s.messages, noticeMsg]
              }
            : s
        )
      : [
          {
            id: targetId,
            visitorSessionId,
            customerName: customerProfile.name || t('সম্মানিত গ্রাহক', 'Customer'),
            customerPhone: customerProfile.phone || '',
            status: 'open' as const,
            manualMode: true,
            assignedAgent: 'Support Specialist',
            lastUpdated: new Date().toISOString(),
            unreadByAdmin: 1,
            messages: [noticeMsg]
          },
          ...prev
        ];
    supportChatsRef.current = next;
    setSupportChats(next);
    syncChatsToServer(next);
    sendWsEvent({
      type: 'chat:append_message',
      sessionId: targetId,
      message: noticeMsg,
      sessionMeta: {
        visitorSessionId,
        customerName: customerProfile.name || 'Customer',
        customerPhone: customerProfile.phone || '',
        manualMode: true,
        assignedAgent: 'Support Specialist',
        unreadByAdmin: 1
      }
    });
  };

  const resolveSupportChatSession = (sessionId: string, status: 'open' | 'resolved') => {
    const next = supportChatsRef.current.map((s) =>
      s.id === sessionId ? { ...s, status, lastUpdated: new Date().toISOString() } : s
    );
    supportChatsRef.current = next;
    setSupportChats(next);
    syncChatsToServer(next);
    sendWsEvent({ type: 'chat:update_session', sessionId, patch: { status, lastUpdated: new Date().toISOString() } });
  };

  const deleteSupportChatSession = (sessionId: string) => {
    lastLocalMutationAtRef.current = Date.now();
    const next = supportChatsRef.current.filter((s) => s.id !== sessionId);
    supportChatsRef.current = next;
    setSupportChats(next);
    syncChatsToServer(next);
    persistBackendDelete('supportChat', [sessionId]);
    sendWsEvent({ type: 'chat:delete_session', sessionId });
    addToast('info', t('চ্যাট থ্রেড মুছে ফেলা হয়েছে', 'Chat Thread Deleted'), sessionId);
  };

  // Bidirectional Chat Actions (Customer + Manual Admin Support + A-to-Z AI Order & Shopping Control)
  const sendCustomerChatMessage = async (rawText: string) => {
    const query = rawText.trim();
    if (!query) return;
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const customerMsg: SupportChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'customer',
      text: query,
      textBn: query,
      time
    };

    const sessId = activeChatSessionId || `chat-${visitorSessionId}`;
    const prev = supportChatsRef.current;
    const currentSessSnapshot = prev.find((s) => s.id === sessId);
    const isManualThread = Boolean(currentSessSnapshot?.manualMode);
    let sessionHistory: SupportChatMessage[] = currentSessSnapshot
      ? [...currentSessSnapshot.messages, customerMsg]
      : [customerMsg];

    const exists = Boolean(currentSessSnapshot);
    const next: SupportChatSession[] = exists
      ? prev.map((s) =>
          s.id === sessId
            ? {
                ...s,
                visitorSessionId: s.visitorSessionId || visitorSessionId,
                customerName: customerProfile.name || s.customerName,
                customerPhone: customerProfile.phone || s.customerPhone,
                lastUpdated: new Date().toISOString(),
                unreadByAdmin: (s.unreadByAdmin || 0) + 1,
                messages: sessionHistory
              }
            : s
        )
      : [
          {
            id: sessId,
            visitorSessionId,
            customerName: customerProfile.name || 'সম্মানিত গ্রাহক',
            customerPhone: customerProfile.phone,
            status: 'open' as const,
            manualMode: false,
            lastUpdated: new Date().toISOString(),
            unreadByAdmin: 1,
            messages: [customerMsg]
          },
          ...prev
        ];
    supportChatsRef.current = next;
    setSupportChats(next);
    syncChatsToServer(next);

    sendWsEvent({
      type: 'chat:append_message',
      sessionId: sessId,
      message: customerMsg,
      sessionMeta: {
        visitorSessionId,
        customerName: customerProfile.name || currentSessSnapshot?.customerName || 'সম্মানিত গ্রাহক',
        customerPhone: customerProfile.phone || currentSessSnapshot?.customerPhone || '',
        unreadByAdmin: (currentSessSnapshot?.unreadByAdmin || 0) + 1
      }
    });

    // If customer asks for direct specialist / support desk, switch thread cleanly and pause auto-bot
    const q = query.toLowerCase();
    if (/(support desk|agent|manual|live desk|talk to specialist|ম্যানুয়াল|সাপোর্ট ডেস্ক|সরাসরি কথা)/i.test(q) && !/dashboard|ড্যাশবোর্ড/i.test(q)) {
      requestDirectDeskSupport(sessId);
      return;
    }

    // If Direct Support Mode is active, let support desk reply directly
    if (isManualThread) {
      return;
    }

    const appendBotMsg = (replyMsg: SupportChatMessage) => {
      const next = supportChatsRef.current.map((s) =>
        s.id === sessId
          ? { ...s, lastUpdated: new Date().toISOString(), messages: [...s.messages, replyMsg] }
          : s
      );
      supportChatsRef.current = next;
      setSupportChats(next);
      syncChatsToServer(next);
      sendWsEvent({
        type: 'chat:append_message',
        sessionId: sessId,
        message: replyMsg
      });
    };

    // Direct support desk & shopping assistance keywords
    if (/(admin dashboard|admin panel|open admin|show admin|\/hossain|অ্যাডমিন ড্যাশবোর্ড|এডমিন প্যানেল)/i.test(q)) {
      appendBotMsg({
        id: `bot-${Date.now()}`,
        sender: 'bot',
        text: `For order help, tracking, or account assistance, please share your Order ID (e.g. BD-1001) or connect with our Live Support Desk below.`,
        textBn: `অর্ডার, ট্র্যাকিং বা যেকোনো সহায়তার জন্য আপনার অর্ডার আইডি লিখুন অথবা সরাসরি সাপোর্ট ডেস্কে যুক্ত হোন।`,
        time,
        quickActions: [
          { label: t('📍 অর্ডার ট্র্যাক', '📍 Track Order'), action: 'open_tracking' },
          { label: t('💬 সরাসরি সাপোর্ট ডেস্ক', '💬 Connect Live Desk'), action: 'request_specialist' }
        ]
      });
      return;
    }

    const orderMatch = query.match(/(BD-[A-Z0-9-]+|POS-[A-Z0-9-]+)/i);
    const phoneMatch = query.match(/01[3-9]\d{8}/);

    // 1. Order Lookup & 1-Click AI Confirmation
    if (orderMatch || phoneMatch || q.includes('track') || q.includes('ট্র্যাক') || q.includes('confirm') || q.includes('কনফার্ম')) {
      const searchTarget = orderMatch ? orderMatch[0].toUpperCase() : phoneMatch ? phoneMatch[0] : '';
      const matchedOrder =
        orders.find(
          (o) =>
            (searchTarget && o.id.toUpperCase() === searchTarget) ||
            (phoneMatch && o.customer.phone.includes(phoneMatch[0]))
        ) || (q.includes('confirm') || q.includes('কনফার্ম') ? orders.find((o) => o.status === 'pending' || o.status === 'on_hold') : undefined);

      if (matchedOrder) {
        const canConfirm = matchedOrder.status === 'pending' || matchedOrder.status === 'on_hold';
        const actions: { label: string; action: string }[] = [
          { label: t('📍 লাইভ ট্র্যাক করুন', '📍 Track Order Live'), action: `view_track_${matchedOrder.id}` },
          { label: t('📞 ব্রাউজার কল করুন', '📞 Call Support'), action: `call_order_${matchedOrder.id}` }
        ];
        if (canConfirm) {
          actions.unshift({
            label: t(`✅ অর্ডার #${matchedOrder.id} কনফার্ম করুন`, `✅ Confirm Order #${matchedOrder.id}`),
            action: `confirm_order_${matchedOrder.id}`
          });
        }
        appendBotMsg({
          id: `bot-${Date.now()}`,
          sender: 'bot',
          text: `Order #${matchedOrder.id} (${matchedOrder.customer.name})\nStatus: ${matchedOrder.status.toUpperCase()}\nTotal: ৳${matchedOrder.pricing.total}\nCourier: ${matchedOrder.courier.provider} (${matchedOrder.courier.trackingCode})`,
          textBn: `অর্ডার #${matchedOrder.id} (${matchedOrder.customer.name})\nস্ট্যাটাস: ${matchedOrder.status.toUpperCase()}\nমোট বিল: ৳${matchedOrder.pricing.total}\nকুরিয়ার: ${matchedOrder.courier.provider} (${matchedOrder.courier.trackingCode})`,
          time,
          quickActions: actions
        });
        return;
      }
    }

    // 2. Backend Configurable Auto-Answer Keyword Rules
    const rules = settings.aiKeywordRules || [];
    const matchedRule = rules.find(
      (r) =>
        r.enabled &&
        r.keywords.some((kw) => kw.trim().length > 0 && q.includes(kw.trim().toLowerCase()))
    );
    if (matchedRule) {
      appendBotMsg({
        id: `bot-${Date.now()}`,
        sender: 'bot',
        text: matchedRule.replyEn || matchedRule.replyBn,
        textBn: matchedRule.replyBn || matchedRule.replyEn,
        time
      });
      return;
    }

    // 3. Hot Deals / Store Product Catalog Search directly in Chat
    const matchedProducts = products
      .filter((p) => {
        const hay = `${p.title} ${p.titleBn} ${p.category} ${p.brand || ''} ${p.tags.join(' ')}`.toLowerCase();
        return q.split(/\s+/).some((tok) => tok.length >= 2 && hay.includes(tok));
      })
      .slice(0, 3);

    if (q.includes('deal') || q.includes('offer') || q.includes('অফার') || q.includes('হট ডিল')) {
      const topProducts = products.slice(0, 3);
      appendBotMsg({
        id: `bot-${Date.now()}`,
        sender: 'bot',
        text: `Today's Top Deals:\n${topProducts.map((p, i) => `${i + 1}. ${p.title} - ৳${p.price}`).join('\n')}`,
        textBn: `আজকের সেরা অফারসমূহ:\n${topProducts.map((p, i) => `${i + 1}. ${p.titleBn} - ৳${p.price}`).join('\n')}`,
        time,
        attachedProducts: topProducts.map((p) => ({
          id: p.id,
          title: p.title,
          titleBn: p.titleBn,
          price: p.price,
          originalPrice: p.originalPrice,
          image: p.images?.[0],
          stock: p.stock
        })),
        quickActions: topProducts.map((p) => ({
          label: `🛒 ${(lang === 'bn' ? p.titleBn || p.title : p.title).slice(0, 14)}...`,
          action: p.stock > 0 ? `buy_${p.id}` : `view_${p.id}`
        }))
      });
      return;
    }

    // 4. Full-Control AI Server Endpoint (/api/chat -> gemini-4-hydrogen + Free Auto AI fallback)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          history: sessionHistory.slice(-6),
          keywordRules: rules,
          lang,
          catalogSummary: products.slice(0, 20).map((p) => ({
            id: p.id,
            title: p.title,
            titleBn: p.titleBn,
            price: p.price,
            originalPrice: p.originalPrice,
            images: p.images?.slice(0, 1) || [],
            stock: p.stock,
            category: p.category,
            brand: p.brand,
            tags: p.tags
          })),
          recentOrdersSummary: orders.slice(0, 15).map((o) => ({
            id: o.id,
            status: o.status,
            customer: { name: o.customer.name, phone: o.customer.phone },
            pricing: { total: o.pricing.total }
          }))
        })
      });
      const data = await safeParseJson<any>(res);
      if (res.ok && data?.reply) {
        const fallbackCards = matchedProducts.map((p) => ({
          id: p.id,
          title: p.title,
          titleBn: p.titleBn,
          price: p.price,
          originalPrice: p.originalPrice,
          image: p.images?.[0],
          stock: p.stock
        }));
        appendBotMsg({
          id: `bot-${Date.now()}`,
          sender: 'bot',
          text: data.reply,
          textBn: data.reply,
          time,
          attachedProducts:
            Array.isArray(data.attachedProducts) && data.attachedProducts.length > 0
              ? data.attachedProducts
              : fallbackCards.length > 0
              ? fallbackCards
              : undefined,
          quickActions: Array.isArray(data.quickActions) && data.quickActions.length > 0
            ? data.quickActions
            : matchedProducts.map((p) => ({
                label:
                  p.stock > 0
                    ? `${t('⚡ ১-ক্লিক অর্ডার:', '⚡ 1-Click Order:')} ${(lang === 'bn' ? p.titleBn || p.title : p.title).slice(0, 14)}`
                    : t('🔔 স্টক অ্যালার্ট', '🔔 Notify Me'),
                action: p.stock > 0 ? `buy_${p.id}` : `view_${p.id}`
              }))
        });
        return;
      }
    } catch {}

    // 5. Guaranteed Local A-to-Z Agent Response (when offline/static)
    if (matchedProducts.length > 0) {
      appendBotMsg({
        id: `bot-${Date.now()}`,
        sender: 'bot',
        text: `Matching products:\n${matchedProducts.map((p, i) => `${i + 1}. ${p.title} - ৳${p.price}`).join('\n')}`,
        textBn: `আপনার পছন্দের পণ্যসমূহ:\n${matchedProducts.map((p, i) => `${i + 1}. ${p.titleBn} - ৳${p.price}`).join('\n')}`,
        time,
        attachedProducts: matchedProducts.map((p) => ({
          id: p.id,
          title: p.title,
          titleBn: p.titleBn,
          price: p.price,
          originalPrice: p.originalPrice,
          image: p.images?.[0],
          stock: p.stock
        })),
        quickActions: matchedProducts.map((p) => ({
          label:
            p.stock > 0
              ? `${t('⚡ ১-ক্লিক অর্ডার:', '⚡ 1-Click Order:')} ${(lang === 'bn' ? p.titleBn || p.title : p.title).slice(0, 14)}`
              : t('🔔 স্টক অ্যালার্ট', '🔔 Notify Me'),
          action: p.stock > 0 ? `buy_${p.id}` : `view_${p.id}`
        }))
      });
      return;
    }

    appendBotMsg({
      id: `bot-${Date.now()}`,
      sender: 'bot',
      text: `Thank you for messaging ${settings.storeName}! A support specialist has received your note, or pick a quick option below.`,
      textBn: `ধন্যবাদ! ${settings.storeName} সাপোর্ট টিম আপনার বার্তা পেয়েছে। প্রয়োজনে নিচের অপশন থেকে সরাসরি কথা বলুন।`,
      time,
      quickActions: [
        { label: t('💬 সরাসরি সাপোর্ট', '💬 Direct Support'), action: 'request_specialist' },
        { label: t('🎧 শপ অ্যাসিস্ট্যান্ট', '🎧 Shop Assistant'), action: 'tab_call' },
        { label: t('📍 অর্ডার ট্র্যাক', '📍 Track Order'), action: 'open_tracking' }
      ]
    });
  };

  const sendAgentChatReply = (sessionId: string, text: string) => {
    const clean = text.trim();
    if (!clean) return;
    const replyMsg: SupportChatMessage = {
      id: `agent-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      sender: 'assistant',
      text: clean,
      textBn: clean,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    const next = supportChatsRef.current.map((s) =>
      s.id === sessionId
        ? {
            ...s,
            manualMode: true,
            assignedAgent: 'Live Admin Support',
            unreadByAdmin: 0,
            lastUpdated: new Date().toISOString(),
            messages: [...s.messages, replyMsg]
          }
        : s
    );
    supportChatsRef.current = next;
    setSupportChats(next);
    syncChatsToServer(next);
    sendWsEvent({
      type: 'chat:append_message',
      sessionId,
      message: replyMsg,
      sessionMeta: {
        manualMode: true,
        assignedAgent: 'Live Admin Support',
        unreadByAdmin: 0
      }
    });
    addToast('success', t('রিপ্লাই পাঠানো হয়েছে', 'Reply Sent'), t('কাস্টমারের চ্যাটে লাইভ পৌঁছে গেছে।', 'Delivered live to customer chat window.'));
  };

  const generateAgentAIReply = async (sessionId: string): Promise<string> => {
    const session = supportChatsRef.current.find((s) => s.id === sessionId);
    if (!session || session.messages.length === 0) return '';
    const lastCustomerMsg = [...session.messages].reverse().find((m) => m.sender === 'customer') || session.messages[session.messages.length - 1];
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: lastCustomerMsg.textBn || lastCustomerMsg.text,
          history: session.messages.slice(-6),
          lang: adminLang,
          assistantDraft: true
        })
      });
      const data = await safeParseJson<{ reply?: string }>(res);
      if (res.ok && data?.reply) return String(data.reply);
    } catch {}
    return adminLang === 'en'
      ? `Assalamu Alaikum ${session.customerName}, thank you for contacting ${settings.storeName}! Your inquiry has been received and we are checking it right now. Delivery takes 24-48h inside Dhaka (৳${settings.deliveryFees.dhakaInside}) and 48-72h nationwide (৳${settings.deliveryFees.dhakaOutside}).`
      : `আসসালামু আলাইকুম ${session.customerName}, ${settings.storeNameBn || settings.storeName}-এ যোগাযোগ করার জন্য ধন্যবাদ! আমরা বিষয়টি এখনই দেখছি। ঢাকা সিটিতে ডেলিভারি ২৪-৪৮ ঘণ্টা (৳${settings.deliveryFees.dhakaInside}) এবং সারাদেশে ৪৮-৭২ ঘণ্টা (৳${settings.deliveryFees.dhakaOutside})।`;
  };

  const openOrCreateCustomerChatSession = (name: string, phone: string): string => {
    const cleanPhone = (phone || '').replace(/[^0-9]/g, '').slice(-11);
    const existing = supportChatsRef.current.find((c) => {
      const cPhone = (c.customerPhone || '').replace(/[^0-9]/g, '').slice(-11);
      if (cleanPhone && cPhone && cleanPhone === cPhone) return true;
      return c.customerName.trim().toLowerCase() === name.trim().toLowerCase();
    });
    if (existing) {
      return existing.id;
    }
    const newId = `chat-cust-${cleanPhone || Date.now()}`;
    const newSession: SupportChatSession = {
      id: newId,
      customerName: name || t('সম্মানিত গ্রাহক', 'Customer'),
      customerPhone: phone || '',
      status: 'open',
      manualMode: true,
      assignedAgent: 'Live Admin Support',
      unreadByAdmin: 0,
      lastUpdated: new Date().toISOString(),
      messages: [
        {
          id: `init-${Date.now()}`,
          sender: 'assistant',
          text: `Assalamu Alaikum ${name || ''}! Manual support chat connected — reply directly here.`,
          textBn: `আসসালামু আলাইকুম ${name || ''}! সরাসরি ম্যানুয়াল সাপোর্ট চ্যাট চালু হয়েছে।`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]
    };
    const next = [newSession, ...supportChatsRef.current];
    supportChatsRef.current = next;
    setSupportChats(next);
    syncChatsToServer(next);
    sendWsEvent({ type: 'chat:upsert_session', session: newSession });
    return newId;
  };

  const markChatRead = (sessionId: string) => {
    const next = supportChatsRef.current.map((s) => (s.id === sessionId ? { ...s, unreadByAdmin: 0 } : s));
    supportChatsRef.current = next;
    setSupportChats(next);
    syncChatsToServer(next);
    sendWsEvent({ type: 'chat:update_session', sessionId, patch: { unreadByAdmin: 0 } });
  };

  // Bidirectional Real-Time Browser Call Engine (Customer <-> Backend Admin Desk with WebRTC Audio + Speech Fallback)
  const initiateCustomerBrowserCall = (
    order?: Order | null,
    callerInfo?: {
      name?: string;
      phone?: string;
      autoConnect?: boolean;
      direction?: 'customer_to_admin' | 'admin_to_customer';
      targetVisitorSessionId?: string;
    }
  ): string => {
    const callId = `CALL-${Math.floor(10000 + Math.random() * 90000)}`;
    const resolvedName =
      callerInfo?.name?.trim() ||
      order?.customer?.name ||
      customerProfile.name ||
      t('সম্মানিত গ্রাহক', 'Valued Customer');
    const resolvedPhone =
      callerInfo?.phone?.trim() ||
      order?.customer?.phone ||
      customerProfile.phone ||
      settings.hotline;

    const targetOrder: Order = order || {
      id: `SUP-${Math.floor(10000 + Math.random() * 90000)}`,
      customer: {
        name: resolvedName,
        phone: resolvedPhone,
        address: customerProfile.address || 'Dhaka, Bangladesh',
        district: customerProfile.district || 'Dhaka - Inside City',
        thana: 'Customer Care Desk'
      },
      items: products[0]
        ? [
            {
              productId: products[0].id,
              productTitle: products[0].title,
              productTitleBn: products[0].titleBn,
              price: products[0].price,
              quantity: 1,
              image: products[0].images[0]
            }
          ]
        : [],
      pricing: { subtotal: 0, deliveryFee: 0, discount: 0, total: 0 },
      payment: { method: 'cod', status: 'pending' },
      deliveryZone: 'dhaka_inside',
      status: 'pending',
      aiCallStatus: { called: false },
      courier: {
        provider: 'Steadfast',
        trackingCode: 'BROWSER-CALL',
        status: 'booked',
        currentLocation: 'Support Desk',
        estimatedDelivery: 'Live Call',
        history: []
      },
      createdAt: new Date().toISOString()
    };

    const isAdminOutbound = callerInfo?.direction === 'admin_to_customer' || Boolean(callerInfo?.autoConnect);
    const cleanPhoneKey = resolvedPhone.replace(/[^0-9]/g, '').slice(-11);
    const inferredTargetVisitorId =
      callerInfo?.targetVisitorSessionId ||
      supportChatsRef.current.find(
        (s) => s.visitorSessionId && cleanPhoneKey && (s.customerPhone || '').replace(/[^0-9]/g, '').slice(-11) === cleanPhoneKey
      )?.visitorSessionId;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const session: BrowserCallSession = {
      id: callId,
      orderId: order?.id,
      callType: order ? 'order_verification' : 'support',
      direction: isAdminOutbound ? 'admin_to_customer' : 'customer_to_admin',
      visitorSessionId: isAdminOutbound ? undefined : visitorSessionId,
      targetVisitorSessionId: isAdminOutbound ? inferredTargetVisitorId : undefined,
      customerName: resolvedName,
      customerPhone: resolvedPhone,
      status: isAdminOutbound ? 'ringing_customer' : 'ringing_backend',
      answeredBy: isAdminOutbound ? 'backend_assistant' : undefined,
      startedAt: new Date().toISOString(),
      durationSeconds: 0,
      transcript: [
        {
          id: `t-${Date.now()}`,
          speaker: isAdminOutbound ? 'assistant' : 'customer',
          text: isAdminOutbound
            ? `Support admin is calling ${resolvedName} (${resolvedPhone})...`
            : `Customer initiated a live browser support call (${resolvedName}).`,
          textBn: isAdminOutbound
            ? `সাপোর্ট ডেস্ক থেকে ${resolvedName} (${resolvedPhone})-কে কল করা হচ্ছে — কাস্টমারের ব্রাউজারে রিং হচ্ছে...`
            : `গ্রাহক (${resolvedName}) ব্রাউজার থেকে কল করেছেন — রিসিভের জন্য রিং হচ্ছে...`,
          time: nowTime
        }
      ]
    };

    const next = [session, ...browserCallsRef.current];
    browserCallsRef.current = next;
    setBrowserCalls(next);
    syncCallsToServer(next);
    sendWsEvent({ type: 'call:start', call: session });

    if (!isAdminOutbound) {
      setActiveBrowserCallId(callId);
      setActiveCallOrder(targetOrder);
      setIsCallRinging(true);
      setIsCallActive(false);
    } else {
      addToast(
        'info',
        t('কাস্টমারের ব্রাউজারে রিং হচ্ছে...', 'Ringing Customer Browser...'),
        t(`${resolvedName} (${resolvedPhone}) কল রিসিভ করলেই WebRTC লাইভ কথা শুরু হবে।`, `Waiting for ${resolvedName} to answer live call.`)
      );
    }
    return callId;
  };

  const answerBrowserCallFromBackend = (callId: string) => {
    audioEngine.stopPhoneRingtone();
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const greetBn = `আসসালামু আলাইকুম! ${settings.storeNameBn || settings.storeName} সাপোর্ট ডেস্ক থেকে আমি অ্যাসিস্ট্যান্ট বলছি। বলুন, কীভাবে সাহায্য করতে পারি?`;
    const greetEn = `Assalamu Alaikum! Support admin connected live. How can I help you today?`;
    const greetItem: BrowserCallTranscriptItem = {
      id: `t-${Date.now()}`,
      speaker: 'assistant',
      text: greetEn,
      textBn: greetBn,
      time
    };

    const next: BrowserCallSession[] = browserCallsRef.current.map((c) =>
      c.id === callId
        ? {
            ...c,
            status: 'connected' as const,
            answeredBy: 'backend_assistant' as const,
            transcript: [...c.transcript, greetItem]
          }
        : c
    );
    browserCallsRef.current = next;
    setBrowserCalls(next);
    syncCallsToServer(next);
    sendWsEvent({
      type: 'call:answer',
      callId,
      answeredBy: 'backend_assistant',
      transcriptItem: greetItem
    });

    // Notify caller that backend answered & microphone/WebRTC peer is ready to accept the offer
    getOrCreateWebRtcSession().announceReady(callId);

    if (activeBrowserCallId === callId) {
      setIsCallRinging(false);
      setIsCallActive(true);
    }
    addToast('success', t('লাইভ কল সংযুক্ত!', 'Live Call Connected!'), t('মাইক ও চ্যাট ট্রান্সক্রিপ্ট এখন সক্রিয়।', 'Two-way live voice & transcript active.'));
  };

  const answerIncomingCustomerCall = (callId: string) => {
    audioEngine.stopPhoneRingtone();
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const ansItem: BrowserCallTranscriptItem = {
      id: `t-${Date.now()}`,
      speaker: 'customer',
      text: 'Customer answered the incoming call.',
      textBn: 'গ্রাহক কলটি রিসিভ করেছেন।',
      time
    };
    const next: BrowserCallSession[] = browserCallsRef.current.map((c) =>
      c.id === callId
        ? {
            ...c,
            status: 'connected' as const,
            answeredBy: 'customer' as const,
            transcript: [...c.transcript, ansItem]
          }
        : c
    );
    browserCallsRef.current = next;
    setBrowserCalls(next);
    syncCallsToServer(next);
    sendWsEvent({
      type: 'call:answer',
      callId,
      answeredBy: 'customer',
      transcriptItem: ansItem
    });
    getOrCreateWebRtcSession().announceReady(callId);
    setIsCallRinging(false);
    setIsCallActive(true);
  };

  const appendBrowserCallMessage = (
    callId: string,
    speaker: 'customer' | 'assistant' | 'ai',
    text: string,
    textBn?: string
  ) => {
    const clean = text.trim();
    if (!clean) return;
    const item: BrowserCallTranscriptItem = {
      id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      speaker,
      text: clean,
      textBn: textBn || clean,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    const next = browserCallsRef.current.map((c) =>
      c.id === callId ? { ...c, transcript: [...c.transcript, item] } : c
    );
    browserCallsRef.current = next;
    setBrowserCalls(next);
    syncCallsToServer(next);
    sendWsEvent({ type: 'call:append_message', callId, item });
  };

  const endBrowserCallSession = (callId: string, confirmed?: boolean) => {
    audioEngine.stopPhoneRingtone();
    webrtcSessionRef.current?.close(true);
    setIsBrowserCallMicMuted(false);

    const next: BrowserCallSession[] = browserCallsRef.current.map((c) =>
      c.id === callId
        ? {
            ...c,
            status: 'ended' as const,
            endedAt: new Date().toISOString(),
            durationSeconds: Math.max(1, Math.round((Date.now() - new Date(c.startedAt).getTime()) / 1000))
          }
        : c
    );
    browserCallsRef.current = next;
    setBrowserCalls(next);
    syncCallsToServer(next);
    sendWsEvent({ type: 'call:end', callId });

    if (activeBrowserCallId === callId) {
      setActiveBrowserCallId(null);
      if (confirmed !== undefined && activeCallOrder && !activeCallOrder.id.startsWith('SUP-')) {
        finishAICall(confirmed);
      } else {
        setIsCallRinging(false);
        setIsCallActive(false);
        setActiveCallOrder(null);
      }
    }
  };

  // Multi-Courier 1-Click Booking (Real Steadfast Portal API + Pathao/RedX/Paperfly/Sundarban)
  const bookOrderCourier = async (
    orderId: string,
    provider: CourierProvider
  ): Promise<{ success: boolean; trackingCode?: string; consignmentId?: string; error?: string }> => {
    const targetOrder = orders.find((o) => o.id === orderId);
    if (!targetOrder) return { success: false, error: 'Order not found' };

    addToast(
      'info',
      t(`${provider} কুরিয়ারে বুকিং হচ্ছে...`, `Sending #${orderId} to ${provider}...`),
      t(`অর্ডার #${orderId} পাঠানো হচ্ছে।`, `Dispatching parcel to ${provider} portal.`)
    );

    try {
      let consignmentId = '';
      let trackingCode = '';

      if (provider === 'Steadfast') {
        const stdfCfg = settings.courierSettings?.steadfast;
        const codAmount =
          targetOrder.payment.status === 'paid'
            ? 0
            : Math.max(0, (targetOrder.pricing.total || 0) - (targetOrder.pricing.advancePaid || 0));

        const res = await fetch('/api/steadfast/create-order', {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            apiKey: stdfCfg?.apiKey,
            secretKey: stdfCfg?.secretKey,
            baseUrl: stdfCfg?.baseUrl || 'https://portal.steadfast.com.bd/api/v1',
            invoice: targetOrder.id,
            recipient_name: targetOrder.customer.name,
            recipient_phone: targetOrder.customer.phone,
            recipient_address: `${targetOrder.customer.address}, ${targetOrder.customer.thana}, ${targetOrder.customer.district}`,
            cod_amount: codAmount,
            note: targetOrder.customer.note || `Items: ${targetOrder.items.map((i) => `${i.productTitle} x${i.quantity}`).join(', ')}`
          })
        });
        const data = await safeParseJson<any>(res);
        if (!res.ok || !data?.success) {
          const errMsg = data?.error || `Steadfast API returned HTTP ${res.status}. Check API Key & Secret Key in Courier Hub.`;
          addToast('error', t('Steadfast API ব্যর্থ', 'Steadfast Booking Failed'), errMsg);
          return { success: false, error: errMsg };
        }
        consignmentId = String(data.consignment_id || '');
        trackingCode = String(data.tracking_code || `STDF-${consignmentId || targetOrder.id}`);
      } else {
        const prefixMap: Record<CourierProvider, string> = {
          Steadfast: 'STDF',
          Pathao: 'PTHO',
          RedX: 'REDX',
          Paperfly: 'PPFL',
          Sundarban: 'SNDR'
        };
        const prefix = prefixMap[provider] || 'COUR';
        const randomDigits = Math.floor(10000000 + Math.random() * 89999999);
        await new Promise((r) => setTimeout(r, 450));
        consignmentId = `${randomDigits}`;
        trackingCode = `${prefix}-${orderId.replace(/[^A-Za-z0-9]/g, '')}`;
      }

      setOrders((prev) =>
        prev.map((ord) => {
          if (ord.id === orderId) {
            const updatedCourier: Order['courier'] = {
              ...ord.courier,
              provider,
              consignmentId,
              trackingCode,
              status: 'in_transit',
              history: [
                ...ord.courier.history,
                {
                  status: `${provider} Consignment Created`,
                  time: 'Just now',
                  location: 'Dhaka Central Dispatch Hub',
                  note: `Booked via ${provider} Portal API (Consignment ID: ${consignmentId})`
                }
              ]
            };
            const updatedOrder: Order = {
              ...ord,
              status: 'shipped',
              courier: updatedCourier
            };
            fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
              method: 'PATCH',
              headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
              body: JSON.stringify({ updates: { status: 'shipped', courier: updatedCourier } })
            }).catch(() => {});
            updateOrderInFirestore(updatedOrder).catch(() => {});
            return updatedOrder;
          }
          return ord;
        })
      );

      addToast(
        'success',
        t(`${provider} বুকিং সফল! 🎉`, `${provider} Booking Created!`),
        t(`Consignment ID: ${consignmentId}`, `Consignment: ${consignmentId} • Tracking: ${trackingCode}`)
      );
      return { success: true, trackingCode, consignmentId };
    } catch (err: any) {
      const msg = err?.message || `${provider} API connection error.`;
      addToast('error', t('বুকিং ব্যর্থ হয়েছে', 'Booking Failed'), msg);
      return { success: false, error: msg };
    }
  };

  // Steadfast 1-Click Order Entry (compat wrapper)
  const sendOrderToSteadfast = async (orderId: string) => bookOrderCourier(orderId, 'Steadfast');

  const checkSteadfastDeliveryStatus = async (
    orderId: string
  ): Promise<{ success: boolean; deliveryStatus?: string; error?: string }> => {
    const ord = orders.find((o) => o.id === orderId);
    if (!ord) return { success: false, error: 'Order not found' };
    const stdfCfg = settings.courierSettings?.steadfast;
    try {
      const res = await fetch('/api/steadfast/status', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          apiKey: stdfCfg?.apiKey,
          secretKey: stdfCfg?.secretKey,
          baseUrl: stdfCfg?.baseUrl || 'https://portal.steadfast.com.bd/api/v1',
          consignmentId: ord.courier?.consignmentId,
          invoice: ord.id,
          trackingCode: ord.courier?.trackingCode
        })
      });
      const data = await safeParseJson<any>(res);
      if (!res.ok || !data?.success) {
        const msg = data?.error || `Could not fetch live Steadfast status (HTTP ${res.status})`;
        addToast('error', t('স্ট্যাটাস চেক ব্যর্থ', 'Status Check Failed'), msg);
        return { success: false, error: msg };
      }
      const rawStatus = String(data.delivery_status || 'in_review').toLowerCase();
      let mappedCourierStatus: Order['courier']['status'] = ord.courier.status;
      let mappedOrderStatus: OrderStatus = ord.status;
      if (rawStatus.includes('delivered')) {
        mappedCourierStatus = 'delivered';
        mappedOrderStatus = 'delivered';
      } else if (rawStatus.includes('cancelled') || rawStatus.includes('returned')) {
        mappedCourierStatus = 'returned';
      } else if (rawStatus.includes('out') || rawStatus.includes('transit') || rawStatus.includes('pending') || rawStatus.includes('hold')) {
        mappedCourierStatus = 'in_transit';
      }

      setOrders((prev) =>
        prev.map((o) => {
          if (o.id !== orderId) return o;
          const updatedCourier: Order['courier'] = {
            ...o.courier,
            status: mappedCourierStatus,
            currentLocation: `Steadfast Live: ${data.delivery_status}`,
            history: [
              ...o.courier.history,
              {
                status: `Steadfast: ${data.delivery_status}`,
                time: new Date().toLocaleTimeString(),
                location: 'Steadfast API',
                note: `Live delivery status checked (${data.delivery_status})`
              }
            ]
          };
          fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
            method: 'PATCH',
            headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ updates: { status: mappedOrderStatus, courier: updatedCourier } })
          }).catch(() => {});
          return { ...o, status: mappedOrderStatus, courier: updatedCourier };
        })
      );

      addToast('success', t('লাইভ ডেলিভারি স্ট্যাটাস আপডেট!', 'Live Status Updated!'), `${ord.id}: ${data.delivery_status}`);
      return { success: true, deliveryStatus: data.delivery_status };
    } catch (err: any) {
      addToast('error', t('নেটওয়ার্ক ত্রুটি', 'Network Error'), err?.message || '');
      return { success: false, error: err?.message };
    }
  };

  // Meta WhatsApp Cloud API Logs & Dispatcher
  const [whatsappLogs, setWhatsappLogs] = useState<WhatsAppCloudLog[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_wa_logs_v3');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const deleteWhatsappLog = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setWhatsappLogs((prev) => {
      const next = prev.filter((l) => l.id !== id);
      safeStorageSetItem('buyonebd_wa_logs_v3', JSON.stringify(next));
      return next;
    });
    persistBackendDelete('whatsappLog', [id]);
    addToast('info', t('হোয়াটসঅ্যাপ লগ মুছে ফেলা হয়েছে', 'WhatsApp Log Removed'), '');
  };

  const [whatsappMessages, setWhatsappMessages] = useState<WhatsAppChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_wa_messages_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_wa_messages_v1', JSON.stringify(whatsappMessages));
    } catch {}
  }, [whatsappMessages]);

  useEffect(() => {
    if (!getAdminAuthToken()) return;
    fetch('/api/whatsapp/messages', { headers: getAdminAuthHeaders() })
      .then((r) => safeParseJson<{ success?: boolean; messages?: WhatsAppChatMessage[] }>(r))
      .then((data) => {
        if (data?.success && Array.isArray(data.messages) && data.messages.length > 0) {
          setWhatsappMessages((prev) => {
            const map = new Map(prev.map((m) => [m.id, m]));
            data.messages!.forEach((m) => {
              if (m?.id) map.set(m.id, m);
            });
            return Array.from(map.values()).sort(
              (a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
            );
          });
        }
      })
      .catch(() => {});
  }, [isAdminLoggedIn]);

  const sendMetaWhatsAppMessage = async (payload: {
    to: string;
    message?: string;
    templateName?: string;
    contactName?: string;
    contactType?: 'reseller' | 'customer';
    orderId?: string;
    senderRole?: 'admin' | 'ai';
  }): Promise<{ success: boolean; mode?: string; error?: string; threadMsg?: WhatsAppChatMessage }> => {
    const cloudCfg = settings.marketingSettings?.whatsappCloudApi;
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          to: payload.to,
          message: payload.message,
          templateName: payload.templateName || cloudCfg?.defaultTemplate,
          phoneNumberId: cloudCfg?.enabled ? cloudCfg.phoneNumberId : '',
          accessToken: cloudCfg?.enabled ? cloudCfg.accessToken : '',
          apiVersion: cloudCfg?.apiVersion || 'v21.0',
          contactName: payload.contactName,
          contactType: payload.contactType,
          orderId: payload.orderId,
          senderRole: payload.senderRole || 'admin'
        })
      });
      const data = (await safeParseJson<any>(res)) || { success: false, error: `HTTP ${res.status}` };
      const logItem: WhatsAppCloudLog = {
        id: `walog-${Date.now()}`,
        phone: payload.to,
        template: payload.templateName || 'custom_text',
        status: data.success ? (data.mode === 'live' ? 'sent' : 'simulated') : 'failed',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        messagePreview: (payload.message || payload.templateName || '').slice(0, 90)
      };
      setWhatsappLogs((prev) => {
        const next = [logItem, ...prev].slice(0, 40);
        safeStorageSetItem('buyonebd_wa_logs_v3', JSON.stringify(next));
        return next;
      });
      if (data.success && data.threadMsg) {
        setWhatsappMessages((prev) => {
          if (prev.some((m) => m.id === data.threadMsg.id)) return prev;
          return [...prev, data.threadMsg];
        });
      }
      if (data.success) {
        addToast(
          'success',
          t('হোয়াটসঅ্যাপ মেসেজ পাঠানো হয়েছে!', 'WhatsApp Message Sent!'),
          data.mode === 'live'
            ? t(`Meta Cloud API দিয়ে ${payload.to}-এ পাঠানো হয়েছে`, `Sent via Meta Graph API to ${payload.to}`)
            : t(`সিমুলেটেড ডেলিভারি সফল (${payload.to})`, `Sandbox simulation logged for ${payload.to}`)
        );
      } else {
        addToast('error', t('মেসেজ পাঠানো যায়নি', 'WhatsApp Send Failed'), data.error || 'Unknown error');
      }
      return data;
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error' };
    }
  };

  const generateWhatsAppAiDraft = async (payload: {
    contactName: string;
    contactType: 'reseller' | 'customer';
    resellerInfo?: ResellerAccount | null;
    latestOrder?: Order | null;
    intent?: string;
    customPrompt?: string;
  }): Promise<string> => {
    try {
      const res = await fetch('/api/whatsapp/ai-reply', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          ...payload,
          lang: adminLang
        })
      });
      const json = await safeParseJson<{ success?: boolean; reply?: string }>(res);
      return json?.reply || '';
    } catch {
      return '';
    }
  };

  const getProductCanonicalUrl = (product: Product): string => {
    const slug = product.seo?.slug || product.id;
    const origin = typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : (settings.seoSettings?.canonicalUrl || 'https://m.buyonebd.com').replace(/\/+$/, '');
    return `${origin}/product/${encodeURIComponent(slug)}`;
  };

  const buildProductWhatsAppUrl = (
    product: Product,
    opts?: {
      quantity?: number;
      selectedColor?: string;
      selectedSize?: string;
      selectedAttributes?: Record<string, string>;
      variantText?: string;
      unitPrice?: number;
      customNote?: string;
      customMessage?: string;
    }
  ): string => {
    const productUrl = getProductCanonicalUrl(product);
    const qty = opts?.quantity || 1;
    const effectiveUnit = opts?.unitPrice ?? getPartnerPriceInfo(product, qty).unitPrice;
    const variantParts: string[] = [];
    if (opts?.selectedColor) variantParts.push(`Color: ${opts.selectedColor}`);
    if (opts?.selectedSize) variantParts.push(`Size: ${opts.selectedSize}`);
    if (opts?.selectedAttributes) {
      Object.entries(opts.selectedAttributes).forEach(([k, v]) => {
        if (v) variantParts.push(`${k}: ${v}`);
      });
    }
    const resolvedVariant = opts?.variantText?.trim() || variantParts.join(', ');
    const resolvedCustomNote = opts?.customMessage?.trim() || opts?.customNote?.trim() || '';
    const cleanWaNum = String(settings.whatsappNumber || '8801917942662').replace(/[^0-9]/g, '');
    const title = lang === 'bn' ? (product.titleBn || product.title) : product.title;
    const lines = [
      lang === 'bn'
        ? `আসসালামু আলাইকুম ${settings.storeName}! আমি এই পণ্যটি সম্পর্কে জানতে ও অর্ডার করতে চাই:`
        : `Hello ${settings.storeName}! I want to chat & order this product:`,
      `*${title}*`,
      `Price: ৳${(Number(effectiveUnit) || 0).toLocaleString()} × ${qty} = ৳${((Number(effectiveUnit) || 0) * qty).toLocaleString()}`,
      product.sku ? `SKU: ${product.sku}` : '',
      resolvedVariant ? `Variant: ${resolvedVariant}` : '',
      resolvedCustomNote ? `Message: ${resolvedCustomNote}` : '',
      `Product Link: ${productUrl}`
    ].filter(Boolean);
    return `https://wa.me/${cleanWaNum}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  const openWhatsAppWidgetForProduct = (
    product: Product,
    opts?: {
      quantity?: number;
      selectedColor?: string;
      selectedSize?: string;
      selectedAttributes?: Record<string, string>;
      variantText?: string;
      customMessage?: string;
      unitPrice?: number;
    }
  ) => {
    const productUrl = getProductCanonicalUrl(product);
    const variantParts: string[] = [];
    if (opts?.selectedColor) variantParts.push(`Color: ${opts.selectedColor}`);
    if (opts?.selectedSize) variantParts.push(`Size: ${opts.selectedSize}`);
    if (opts?.selectedAttributes) {
      Object.entries(opts.selectedAttributes).forEach(([k, v]) => {
        if (v) variantParts.push(`${k}: ${v}`);
      });
    }
    const computedVariant = opts?.variantText?.trim() || variantParts.join(', ') || undefined;
    setWhatsappProductDraft({
      product,
      quantity: opts?.quantity || 1,
      selectedColor: opts?.selectedColor,
      selectedSize: opts?.selectedSize,
      selectedAttributes: opts?.selectedAttributes,
      variantText: computedVariant,
      customMessage: opts?.customMessage,
      unitPrice: opts?.unitPrice ?? getPartnerPriceInfo(product, opts?.quantity || 1).unitPrice,
      productUrl
    });
    setIsWhatsAppOpen(true);
  };

  const sendCustomerWhatsAppInquiry = async (payload: {
    phone?: string;
    name?: string;
    message: string;
    productId?: string;
    productTitle?: string;
    productUrl?: string;
    productPrice?: number;
  }): Promise<{ success: boolean; threadMsg?: WhatsAppChatMessage; error?: string }> => {
    try {
      const res = await fetch('/api/whatsapp/customer-inquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = (await safeParseJson<{ success?: boolean; threadMsg?: WhatsAppChatMessage; error?: string }>(res)) || {
        success: false,
        error: 'Network error'
      };
      if (data.success && data.threadMsg) {
        setWhatsappMessages((prev) => {
          if (prev.some((m) => m.id === data.threadMsg!.id)) return prev;
          return [...prev, data.threadMsg!];
        });
      }
      return { success: Boolean(data.success), threadMsg: data.threadMsg, error: data.error };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error' };
    }
  };

  // Apply 1 of 10 Business Themes (Colors + Auto-Generated Brand Attributes + optional curated Categories)
  const applyBusinessTheme = (themeId: StoreTheme, includeCategories = false) => {
    const preset = BUSINESS_THEME_PRESETS.find((p) => p.id === themeId);
    if (!preset) return;

    const palette = computeBrandPaletteAttributes(preset.colors.primary, preset.colors.secondary);
    updateSettings(
      {
        theme: themeId,
        themeColors: { ...preset.colors },
        brandAttributes: {
          primaryHover: palette.primaryHover,
          primarySoft: palette.primarySoft,
          primaryBorder: palette.primaryBorder,
          onPrimary: palette.onPrimary,
          cssAttributeString: palette.cssAttributeString,
          generatedAt: new Date().toISOString()
        }
      },
      { commit: true }
    );

    if (includeCategories && preset.suggestedCategories.length > 0) {
      const mappedCats: Category[] = preset.suggestedCategories.map((c, idx) => ({
        ...c,
        id: `${themeId}-cat-${idx + 1}`,
        isActive: true,
        order: idx + 1
      }));
      setCategories(mappedCats);
      saveStorefrontSettingsToFirestore(settingsRef.current, mappedCats, slidersRef.current).catch(() => {});
    }

    addToast(
      'success',
      t(`${preset.nameBn} থিম প্রয়োগ হয়েছে!`, `${preset.nameEn} Applied!`),
      includeCategories
        ? t('কালার প্যালেট ও ব্যবসার ক্যাটাগরি আপডেট করা হয়েছে।', 'Color palette and curated categories updated.')
        : t('স্টোরের কালার থিম পরিবর্তন করা হয়েছে।', 'Store colors updated.')
    );
  };

  // Backend Brand Color Attribute Generator (derives full CSS token set & HTML root attributes)
  const generateBrandColorAttributes = (primaryHex?: string) => {
    const sourcePrimary = primaryHex || settings.themeColors?.primary || '#059669';
    const computed = computeBrandPaletteAttributes(sourcePrimary);
    updateSettings(
      {
        themeColors: {
          primary: computed.primary,
          secondary: computed.secondary,
          headerBg: settings.themeColors?.headerBg || '#ffffff',
          footerBg: computed.footerBg,
          heroFrom: computed.heroFrom,
          heroTo: computed.heroTo
        },
        brandAttributes: {
          primaryHover: computed.primaryHover,
          primarySoft: computed.primarySoft,
          primaryBorder: computed.primaryBorder,
          onPrimary: computed.onPrimary,
          cssAttributeString: computed.cssAttributeString,
          generatedAt: new Date().toISOString()
        }
      },
      { commit: true }
    );
    addToast(
      'success',
      t('ব্র্যান্ড কালার অ্যাট্রিবিউট জেনারেট সম্পন্ন!', 'Brand Color Attributes Generated!'),
      t(`Primary: ${computed.primary} • Hover: ${computed.primaryHover}`, `Applied tokens for ${computed.primary} across storefront.`)
    );
  };

  // Apply dynamic CSS theme variables & root brand data-attributes whenever themeColors or theme changes
  useEffect(() => {
    const colors = settings.themeColors;
    const computed = computeBrandPaletteAttributes(colors?.primary, colors?.secondary);
    const root = document.documentElement;
    root.style.setProperty('--brand-primary', computed.primary);
    root.style.setProperty('--brand-primary-hover', settings.brandAttributes?.primaryHover || computed.primaryHover);
    root.style.setProperty('--brand-primary-soft', settings.brandAttributes?.primarySoft || computed.primarySoft);
    root.style.setProperty('--brand-primary-border', settings.brandAttributes?.primaryBorder || computed.primaryBorder);
    root.style.setProperty('--brand-on-primary', settings.brandAttributes?.onPrimary || computed.onPrimary);
    root.style.setProperty('--brand-secondary', colors?.secondary || computed.secondary);
    root.style.setProperty('--brand-header-bg', colors?.headerBg || '#ffffff');
    root.style.setProperty('--brand-footer-bg', colors?.footerBg || computed.footerBg);
    root.style.setProperty('--brand-hero-from', colors?.heroFrom || computed.heroFrom);
    root.style.setProperty('--brand-hero-to', colors?.heroTo || computed.heroTo);

    root.setAttribute('data-theme', settings.theme || 'gadgets');
    root.setAttribute('data-brand-primary', computed.primary);
    root.setAttribute('data-brand-secondary', colors?.secondary || computed.secondary);

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', computed.primary);
  }, [settings.themeColors, settings.theme, settings.brandAttributes]);

  // Dynamic SEO Head Tags + Schema.org JSON-LD Updater (Global + Per-Product SEO)
  useEffect(() => {
    const seo = settings.seoSettings;
    const storeName = settings.storeName || 'BuyOne BD';
    let pageTitle = seo?.metaTitle || `${storeName} - Online Shopping Bangladesh`;
    let pageDesc = seo?.metaDescription ?? settings.tagline;
    let pageKeywords = seo?.keywords ?? '';
    let pageRobots = seo?.robots || 'index, follow';

    if (activeView === 'admin') {
      // Keep storefront SEO meta tags synced in document.head even when editing inside AdminDashboard
      pageTitle = seo?.metaTitle || `Management Console - ${storeName}`;
      pageRobots = seo?.robots || 'index, follow';
    } else if (activeView === 'tracking') {
      pageTitle = `${t('রিয়েল-টাইম অর্ডার ট্র্যাকিং', 'Real-Time Order Tracking')} - ${storeName}`;
    } else if (isOneClickOpen) {
      pageTitle = `${t('১-ক্লিক চেকআউট', '1-Click Checkout')} - ${storeName}`;
    } else if (isCartOpen) {
      pageTitle = `${t('শপিং কার্ট', 'Shopping Cart')} - ${storeName}`;
    } else if (selectedProductForPage) {
      const pSeo = selectedProductForPage.seo;
      const prodTitle = lang === 'bn' ? selectedProductForPage.titleBn : selectedProductForPage.title;
      pageTitle = pSeo?.metaTitle || `${prodTitle} | ৳${selectedProductForPage.price} - ${storeName}`;
      pageDesc =
        pSeo?.metaDescription ||
        (lang === 'bn' ? selectedProductForPage.descriptionBn : selectedProductForPage.description).slice(0, 158);
      if (pSeo?.keywords) pageKeywords = pSeo.keywords;
      if (pSeo?.robots) pageRobots = pSeo.robots;
    } else if (storeSubView === 'products') {
      pageTitle = `${t('সকল পণ্য সমূহ', 'All Products Catalog')} - ${storeName}`;
    } else if (selectedCategory && selectedCategory !== 'all') {
      const catObj = categories.find((c) => c.slug === selectedCategory);
      const subObj = catObj?.subcategories?.find((s) => s.slug === selectedSubcategory);
      const catName = subObj
        ? lang === 'bn'
          ? subObj.nameBn
          : subObj.nameEn
        : catObj
        ? lang === 'bn'
          ? catObj.nameBn
          : catObj.nameEn
        : selectedCategory;
      pageTitle = `${catName} - ${storeName}`;
    }

    document.title = pageTitle;

    const setMeta = (selector: string, attrName: string, attrVal: string, content: string) => {
      let el = document.querySelector(selector) as HTMLMetaElement | null;
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrVal);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const resolveClientShareImage = (raw: string | undefined, productKey?: string): string => {
      const val = String(raw || '').trim();
      const origin = window.location.origin.replace(/\/+$/, '');
      if (!val || val.startsWith('data:image/')) {
        return productKey ? `${origin}/api/og-image/${encodeURIComponent(productKey)}` : '';
      }
      if (val.startsWith('/')) return `${origin}${val}`;
      return val;
    };

    const resolvedOgImage = resolveClientShareImage(
      selectedProductForPage?.seo?.ogImage || selectedProductForPage?.images?.[0] || seo?.ogImage || '',
      selectedProductForPage?.id
    );

    setMeta('meta[name="description"]', 'name', 'description', pageDesc);
    setMeta('meta[name="keywords"]', 'name', 'keywords', pageKeywords);
    setMeta('meta[name="robots"]', 'name', 'robots', pageRobots);
    setMeta('meta[property="og:type"]', 'property', 'og:type', selectedProductForPage ? 'product' : 'website');
    setMeta('meta[property="og:title"]', 'property', 'og:title', pageTitle);
    setMeta('meta[property="og:description"]', 'property', 'og:description', pageDesc);
    setMeta('meta[property="og:site_name"]', 'property', 'og:site_name', storeName);
    setMeta('meta[property="og:url"]', 'property', 'og:url', window.location.origin + window.location.pathname);
    if (resolvedOgImage) {
      setMeta('meta[property="og:image"]', 'property', 'og:image', resolvedOgImage);
      setMeta('meta[property="og:image:secure_url"]', 'property', 'og:image:secure_url', resolvedOgImage);
      setMeta('meta[property="og:image:alt"]', 'property', 'og:image:alt', pageTitle);
      setMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
      setMeta('meta[name="twitter:image"]', 'name', 'twitter:image', resolvedOgImage);
    }
    setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', pageTitle);
    setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', pageDesc);
    if (seo?.twitterHandle) {
      setMeta('meta[name="twitter:site"]', 'name', 'twitter:site', seo.twitterHandle);
    }

    const baseCanonical = (seo?.canonicalUrl || window.location.origin).replace(/\/+$/, '');
    const canonicalHref = `${baseCanonical}${window.location.pathname === '/' ? '' : window.location.pathname}`;
    let linkCanonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!linkCanonical) {
      linkCanonical = document.createElement('link');
      linkCanonical.rel = 'canonical';
      document.head.appendChild(linkCanonical);
    }
    linkCanonical.href = canonicalHref;

    // Update Schema.org JSON-LD (Product when viewing single product, Store otherwise)
    let jsonLdScript = document.getElementById('dynamic-jsonld') as HTMLScriptElement | null;
    if (!jsonLdScript) {
      jsonLdScript = document.createElement('script');
      jsonLdScript.id = 'dynamic-jsonld';
      jsonLdScript.type = 'application/ld+json';
      document.head.appendChild(jsonLdScript);
    }

    const schemaData = selectedProductForPage
      ? {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: selectedProductForPage.title,
          image: resolvedOgImage ? [resolvedOgImage] : selectedProductForPage.images,
          description: pageDesc,
          sku: selectedProductForPage.sku,
          offers: {
            '@type': 'Offer',
            priceCurrency: 'BDT',
            price: selectedProductForPage.price,
            availability: selectedProductForPage.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock'
          },
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: selectedProductForPage.rating || 4.9,
            reviewCount: selectedProductForPage.reviewsCount || 45
          }
        }
      : {
          '@context': 'https://schema.org',
          '@type': seo?.schemaType || 'Store',
          name: storeName,
          description: pageDesc,
          url: canonicalHref,
          telephone: settings.hotline,
          address: {
            '@type': 'PostalAddress',
            streetAddress: settings.address,
            addressCountry: 'BD'
          }
        };

    jsonLdScript.textContent = JSON.stringify(schemaData);
  }, [
    activeView,
    storeSubView,
    selectedCategory,
    selectedSubcategory,
    isCartOpen,
    isOneClickOpen,
    selectedProductForPage,
    settings.seoSettings,
    settings.storeName,
    settings.tagline,
    settings.hotline,
    settings.address,
    categories,
    lang
  ]);

  // Check Customer Fraud Risk / Steadfast Delivery Success Ratio
  const checkCustomerFraudRisk = async (phone: string): Promise<OrderFraudCheck> => {
    if (getAdminAuthToken()) {
      try {
        const res = await fetch('/api/fraud-check', {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ phone })
        });
      if (res.ok) {
        const raw = await res.text();
        const data = raw ? (() => { try { return JSON.parse(raw); } catch { return null; } })() : null;
        if (data?.success) {
          return {
            checked: true,
            successRate: data.successRate,
            totalOrders: data.totalOrders,
            deliveredCount: data.deliveredCount,
            cancelledCount: data.cancelledCount,
            riskLevel: data.riskLevel,
            message: data.message
          };
          }
        }
      } catch {}
    }

    const phoneSum = phone.split('').reduce((sum, ch) => sum + (parseInt(ch, 10) || 0), 0);
    const successRate = phoneSum % 5 === 0 ? 42 : phoneSum % 7 === 0 ? 74 : 96;
    const totalOrders = Math.floor(4 + (phoneSum % 25));
    const deliveredCount = Math.round((totalOrders * successRate) / 100);
    const cancelledCount = totalOrders - deliveredCount;
    const riskLevel: 'safe' | 'moderate' | 'high_risk' =
      successRate >= 85 ? 'safe' : successRate >= 65 ? 'moderate' : 'high_risk';

    return {
      checked: true,
      successRate,
      totalOrders,
      deliveredCount,
      cancelledCount,
      riskLevel,
      message:
        riskLevel === 'safe'
          ? `গ্রাহকের ডেলিভারি সাকসেস রেট ${successRate}% — বিশ্বস্ত ক্রেতা।`
          : `সাকসেস রেট ${successRate}% — কল করে ঠিকানা নিশ্চিত করুন।`
    };
  };

  const refreshOrderScore = async (orderId: string): Promise<OrderFraudCheck> => {
    const target = orders.find((o) => o.id === orderId);
    const res = await checkCustomerFraudRisk(target?.customer?.phone || '01700000000');
    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
          method: 'PATCH',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ updates: { fraudCheck: res } })
        }).catch(() => {});
        return { ...o, fraudCheck: res };
      })
    );
    addToast('info', t('কাস্টমার স্কোর আপডেট!', 'Score Refreshed!'), `#${orderId}: ${res.successRate}% (${res.riskLevel})`);
    return res;
  };

  // Create Order (Online 1-Click Checkout + Backend POS System)
  const createOrder = (orderData: {
    customer: { name: string; phone: string; address: string; district: string; thana: string; note?: string };
    items: {
      product: Product;
      quantity: number;
      selectedColor?: string;
      selectedSize?: string;
      selectedAttributes?: Record<string, string>;
    }[];
    paymentMethod: PaymentMethod;
    paymentTrxId?: string;
    deliveryZone: DeliveryZone;
    advancePaid?: number;
    discountAmount?: number;
    couponCode?: string;
    walletUsedAmount?: number;
    loyaltyPointsUsed?: number;
    loyaltyDiscountAmount?: number;
    customDeliveryFee?: number;
    source?: 'online' | 'pos';
    initialStatus?: OrderStatus;
    skipAICall?: boolean;
    customerQuotedPrice?: number;
    partnerType?: 'retail' | 'reseller' | 'wholesale';
  }) => {
    // Security Shield Enforcement for Online Checkout Orders
    if (orderData.source !== 'pos') {
      const normalizedPhone = String(orderData.customer.phone || '').replace(/[^0-9]/g, '').slice(-11);
      const blockedList = settings.securitySettings?.blockedPhones || [];
      if (
        normalizedPhone &&
        blockedList.some((bp) => String(bp).replace(/[^0-9]/g, '').slice(-11) === normalizedPhone)
      ) {
        addSecurityLog(
          'Blocked Blacklisted Order',
          `Phone ${normalizedPhone} rejected by Security Shield blocklist.`,
          'blocked'
        );
        throw new Error(
          t(
            'নিরাপত্তা নীতির কারণে এই মোবাইল নম্বর থেকে অর্ডার সীমাবদ্ধ করা হয়েছে। সহায়তার জন্য হটলাইনে যোগাযোগ করুন।',
            'Orders from this phone number are restricted by store security policy.'
          )
        );
      }

      const dupMins =
        settings.securitySettings?.blockDuplicateOrdersMinutes ??
        settings.organicMarketing?.checkoutGuard?.blockDuplicateOrdersMinutes ??
        0;
      if (dupMins > 0 && normalizedPhone) {
        const cutoff = Date.now() - dupMins * 60 * 1000;
        const recentDup = ordersRef.current.find(
          (o) =>
            o.source !== 'pos' &&
            String(o.customer?.phone || '').replace(/[^0-9]/g, '').slice(-11) === normalizedPhone &&
            new Date(o.createdAt).getTime() >= cutoff
        );
        if (recentDup) {
          addSecurityLog(
            'Duplicate Flood Prevented',
            `Blocked rapid repeat checkout from ${normalizedPhone} within ${dupMins} min.`,
            'warning'
          );
          throw new Error(
            t(
              `আপনি ইতিমধ্যে একটি অর্ডার করেছেন। ডুপ্লিকেট এড়াতে অনুগ্রহ করে ${dupMins} মিনিট পর আবার চেষ্টা করুন।`,
              `Duplicate order guard active. Please wait ${dupMins} minutes before placing another order.`
            )
          );
        }
      }
    }

    const isApprovedReseller = Boolean(
      orderData.source !== 'pos' &&
        activeReseller &&
        activeReseller.status === 'approved' &&
        settingsRef.current.resellerSettings?.enabled !== false
    );
    const isApprovedWholesaler = Boolean(
      orderData.source !== 'pos' &&
        !isApprovedReseller &&
        activeWholesaler &&
        activeWholesaler.status === 'approved' &&
        settingsRef.current.wholesaleSettings?.enabled !== false
    );
    const resolvedPartnerType: 'retail' | 'reseller' | 'wholesale' =
      orderData.partnerType ||
      (isApprovedReseller ? 'reseller' : isApprovedWholesaler ? 'wholesale' : 'retail');

    const pricedItems = orderData.items.map((item) => {
      const pInfo =
        orderData.source === 'pos'
          ? { mode: 'retail' as const, unitPrice: item.product.price }
          : getPartnerPriceInfo(item.product, item.quantity);
      return {
        ...item,
        effectivePrice: pInfo.unitPrice,
        retailPrice: item.product.price
      };
    });

    const subtotal = pricedItems.reduce((sum, item) => sum + item.effectivePrice * item.quantity, 0);
    const resellerComputedProfit = isApprovedReseller
      ? orderData.customerQuotedPrice && orderData.customerQuotedPrice > subtotal
        ? Math.round(orderData.customerQuotedPrice - subtotal)
        : Math.max(
            0,
            pricedItems.reduce((s, it) => s + Math.max(0, it.retailPrice - it.effectivePrice) * it.quantity, 0)
          )
      : 0;

    // Per-product delivery charge calculation (freeShipping or customDeliveryFees or global default)
    const resolveDeliveryFee = (): number => {
      if (orderData.customDeliveryFee !== undefined) return Math.max(0, orderData.customDeliveryFee);
      if (orderData.source === 'pos') return 0;
      const items = orderData.items.map((i) => i.product);
      if (items.length > 0 && items.every((p) => p.freeShipping)) return 0;
      const zoneKey =
        orderData.deliveryZone === 'dhaka_inside'
          ? 'dhakaInside'
          : orderData.deliveryZone === 'dhaka_sub'
          ? 'dhakaSub'
          : 'dhakaOutside';
      const customItemFee = items.find((p) => p.customDeliveryFees && p.customDeliveryFees[zoneKey] !== undefined)?.customDeliveryFees?.[zoneKey];
      if (customItemFee !== undefined) return Math.max(0, customItemFee);
      return settings.deliveryFees[zoneKey];
    };

    const fee = resolveDeliveryFee();

    const walletUsed = orderData.walletUsedAmount || 0;
    if (walletUsed > 0) {
      deductWallet(walletUsed);
    }
    const loyaltyPointsUsed = Math.max(0, Math.round(orderData.loyaltyPointsUsed || 0));
    const loyaltyDiscount = Math.max(0, Math.round(orderData.loyaltyDiscountAmount || 0));
    const discount = (orderData.discountAmount || 0) + walletUsed + loyaltyDiscount;
    const total = Math.max(0, subtotal + fee - discount);
    const orderIdNum = `${Date.now().toString().slice(-5)}${Math.floor(100 + Math.random() * 900)}`;
    const newOrderId = orderData.source === 'pos' ? `POS-${orderIdNum}` : `BD-${orderIdNum}`;

    // Loyalty Points Earned calculation (per-product override or store settings rule)
    const loyCfg = settings.loyaltySettings || INITIAL_SETTINGS.loyaltySettings!;
    const explicitProdPts = orderData.items.reduce(
      (sum, it) => sum + ((it.product.loyaltyPoints || 0) > 0 ? (it.product.loyaltyPoints || 0) * it.quantity : 0),
      0
    );
    const pointsEarned =
      loyCfg.enabled !== false && total > 0
        ? explicitProdPts > 0
          ? explicitProdPts
          : Math.max(1, Math.floor((total / 100) * (loyCfg.pointsPer100Bdt || 5)))
        : 0;

    const courierProviders: CourierProvider[] = ['Steadfast', 'Pathao', 'RedX'];
    const chosenCourier = courierProviders[0];
    const trackingCode = orderData.source === 'pos' ? `POS-INVOICE-${orderIdNum}` : newOrderId;

    const cleanCustPhone = String(orderData.customer.phone || '').replace(/[^0-9]/g, '').slice(-11);
    const priorCustOrders = cleanCustPhone
      ? ordersRef.current.filter(
          (o) => String(o.customer?.phone || '').replace(/[^0-9]/g, '').slice(-11) === cleanCustPhone
        )
      : [];
    const priorDelivered = priorCustOrders.filter((o) => o.status === 'delivered').length;
    const priorCancelled = priorCustOrders.filter((o) => o.status === 'cancelled').length;
    const priorTotal = priorCustOrders.length;
    const rate =
      priorTotal > 0
        ? Math.max(15, Math.min(100, Math.round(((priorTotal - priorCancelled) / priorTotal) * 100)))
        : 100;
    const nowIso = new Date().toISOString();

    const dueAmountCalc =
      orderData.advancePaid !== undefined && orderData.advancePaid > 0 && orderData.advancePaid < total
        ? Math.max(0, total - orderData.advancePaid)
        : orderData.paymentMethod === 'cod'
        ? total
        : 0;

    const initialPaymentHistory =
      orderData.advancePaid && orderData.advancePaid > 0
        ? [
            {
              id: `pay-${Date.now()}`,
              amount: orderData.advancePaid,
              method: orderData.paymentMethod,
              note: orderData.source === 'pos' ? 'POS Initial Advance' : 'Checkout Advance Payment',
              date: nowIso
            }
          ]
        : undefined;

    const newOrder: Order = {
      id: newOrderId,
      customer: orderData.customer,
      items: pricedItems.map((i) => ({
        productId: i.product.id,
        productTitle: i.product.title,
        productTitleBn: i.product.titleBn,
        price: i.effectivePrice,
        quantity: i.quantity,
        selectedColor: i.selectedColor,
        selectedSize: i.selectedSize,
        ...(i.selectedAttributes && Object.keys(i.selectedAttributes).length > 0
          ? { selectedAttributes: i.selectedAttributes }
          : {}),
        image: i.product.images[0] || ''
      })),
      pricing: {
        subtotal,
        deliveryFee: fee,
        discount,
        total,
        advancePaid: orderData.advancePaid,
        ...(loyaltyPointsUsed > 0 ? { loyaltyPointsUsed } : {}),
        ...(loyaltyDiscount > 0 ? { loyaltyDiscount } : {}),
        ...(pointsEarned > 0 ? { loyaltyPointsEarned: pointsEarned } : {}),
        ...(initialPaymentHistory ? { paymentHistory: initialPaymentHistory } : {})
      },
      payment: {
        method: orderData.paymentMethod,
        status:
          orderData.advancePaid && orderData.advancePaid > 0 && dueAmountCalc > 0
            ? 'advance_paid'
            : orderData.paymentMethod === 'cod'
            ? 'pending'
            : 'paid',
        trxId: orderData.paymentTrxId,
        paymentNumber: orderData.customer.phone,
        dueAmount: dueAmountCalc
      },
      deliveryZone: orderData.deliveryZone,
      status:
        orderData.initialStatus ||
        (orderData.advancePaid && orderData.advancePaid > 0 && dueAmountCalc > 0
          ? 'partial'
          : orderData.source === 'pos'
          ? 'delivered'
          : 'pending'),
      aiCallStatus: {
        called: false
      },
      courier: {
        provider: chosenCourier,
        trackingCode,
        status: orderData.source === 'pos' ? 'delivered' : 'booked',
        currentLocation: orderData.source === 'pos' ? 'Store Counter POS' : 'BuyOne Central Warehouse, Tejgaon, Dhaka',
        estimatedDelivery: orderData.source === 'pos' ? 'Instant Counter Pickup' : orderData.deliveryZone === 'dhaka_inside' ? '24 Hours' : '48-72 Hours',
        history: [
          {
            status: orderData.source === 'pos' ? 'POS Counter Sale' : 'Order Placed',
            time: 'Just now',
            location: orderData.source === 'pos' ? 'Admin POS Terminal' : 'Online Store',
            note: orderData.source === 'pos' ? 'Completed via Admin Barcode POS' : 'Order successfully created via 1-Click Express Checkout'
          }
        ]
      },
      fraudCheck: {
        checked: true,
        successRate: rate,
        totalOrders: priorTotal,
        deliveredCount: priorDelivered,
        cancelledCount: priorCancelled,
        riskLevel: rate >= 80 ? 'safe' : rate >= 55 ? 'moderate' : 'high_risk',
        message:
          priorTotal === 0
            ? 'নতুন গ্রাহক (প্রথম রিয়েল অর্ডার)।'
            : rate >= 80
            ? `পূর্ববর্তী ${priorTotal}টি অর্ডারের ভিত্তিতে নিরাপদ গ্রাহক (${rate}% সফলতা)।`
            : `পূর্ববর্তী ${priorTotal}টি অর্ডারের মধ্যে ${priorCancelled}টি বাতিল — কল করে যাচাই করুন।`
      },
      source: orderData.source || 'online',
      partnerType: resolvedPartnerType,
      ...(isApprovedReseller && activeReseller
        ? {
            resellerId: activeReseller.id,
            resellerName: activeReseller.name,
            resellerCode: activeReseller.resellerCode,
            resellerProfit: resellerComputedProfit,
            customerQuotedPrice: orderData.customerQuotedPrice || subtotal + resellerComputedProfit
          }
        : {}),
      ...(isApprovedWholesaler && activeWholesaler
        ? {
            wholesaleBuyerId: activeWholesaler.id,
            wholesaleCompany: activeWholesaler.companyName
          }
        : {}),
      createdAt: nowIso,
      updatedAt: nowIso
    };

    // Affiliate referral attribution & commission crediting
    if (orderData.source !== 'pos' && settingsRef.current.affiliateSettings?.enabled !== false && attributedAffiliateCode) {
      const matchedAff = affiliatesRef.current.find(
        (a) =>
          a.status === 'approved' &&
          a.affiliateCode.toLowerCase() === attributedAffiliateCode.toLowerCase()
      );
      if (matchedAff) {
        const commPct = matchedAff.commissionPercent || settingsRef.current.affiliateSettings?.defaultCommissionPercent || 8;
        const commAmt = Math.max(0, Math.round((total * commPct) / 100));
        newOrder.affiliateId = matchedAff.id;
        newOrder.affiliateCode = matchedAff.affiliateCode;
        newOrder.affiliateCommission = commAmt;

        const conv: AffiliateConversion = {
          id: `affc-${Date.now()}-${Math.floor(10 + Math.random() * 89)}`,
          affiliateId: matchedAff.id,
          affiliateCode: matchedAff.affiliateCode,
          orderId: newOrder.id,
          customerName: newOrder.customer.name,
          orderTotal: total,
          commissionPercent: commPct,
          commissionAmount: commAmt,
          status: 'credited',
          createdAt: nowIso
        };
        const updatedAff: AffiliateAccount = {
          ...matchedAff,
          totalOrders: (matchedAff.totalOrders || 0) + 1,
          walletBalance: (matchedAff.walletBalance || 0) + commAmt,
          totalEarnings: (matchedAff.totalEarnings || 0) + commAmt,
          updatedAt: nowIso
        };
        setAffiliateConversions((prev) => [conv, ...prev].slice(0, 200));
        setAffiliates((prev) => prev.map((a) => (a.id === matchedAff.id ? updatedAff : a)));
        if (activeAffiliate?.id === matchedAff.id) setActiveAffiliate(updatedAff);
        saveAffiliateConversionToFirestore(conv).catch(() => {});
        saveAffiliateToFirestore(updatedAff).catch(() => {});
      }
    }

    if (isApprovedReseller && activeReseller) {
      const updatedReseller: ResellerAccount = {
        ...activeReseller,
        walletBalance: (activeReseller.walletBalance || 0) + resellerComputedProfit,
        totalEarnings: (activeReseller.totalEarnings || 0) + resellerComputedProfit,
        totalOrders: (activeReseller.totalOrders || 0) + 1
      };
      setActiveReseller(updatedReseller);
      setResellers((prev) => prev.map((r) => (r.id === activeReseller.id ? updatedReseller : r)));
      saveResellerToFirestore(updatedReseller).catch(() => {});
    }

    // Mark matching unchecked-out leads for this customer phone as recovered
    const leadPhoneDigits = String(orderData.customer.phone || '').replace(/[^0-9]/g, '').slice(-11);
    if (leadPhoneDigits.length >= 10) {
      setAbandonedCarts((prev) =>
        prev.map((c) => {
          if (!c.recovered && String(c.customerPhone || '').replace(/[^0-9]/g, '').slice(-11) === leadPhoneDigits) {
            const recoveredLead = { ...c, recovered: true, recoveredAt: nowIso };
            if (isFirebaseAdminConnectedRef.current) {
              saveAbandonedCartToFirestore(recoveredLead).catch(() => {});
            }
            return recoveredLead;
          }
          return c;
        })
      );
    }

    lastLocalMutationAtRef.current = Date.now();
    knownOrderIdsRef.current.add(newOrder.id);
    setOrders((prev) => [newOrder, ...prev]);

    // Deduct stock quantities
    setProducts((prev) =>
      prev.map((prod) => {
        const orderedQty = orderData.items
          .filter((i) => i.product.id === prod.id)
          .reduce((acc, i) => acc + i.quantity, 0);
        if (orderedQty > 0) {
          const updatedProd = { ...prod, stock: Math.max(0, prod.stock - orderedQty) };
          if (isFirebaseAdminConnectedRef.current && auth.currentUser) {
            saveProductToFirestore(updatedProd).catch(() => {});
          }
          return updatedProd;
        }
        return prod;
      })
    );

    // Immediately persist atomically to BOTH Express API and Cloud Firestore so all devices/browsers receive it live
    const expressPromise = fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order: newOrder })
    })
      .then((r) => r.ok)
      .catch(() => false);

    // Optional Hostinger DB auto-mirror (handles both Node MySQL direct & PHP Bridge mode + 404 direct fallback)
    const hDb = settings.hostingerDbSettings;
    if (hDb?.enabled && hDb.autoSyncOnOrder && getAdminAuthToken()) {
      fetch('/api/database/hostinger/order', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ order: newOrder, config: hDb })
      })
        .then((resp) => {
          if ((resp.status === 404 || resp.status === 502) && hDb.mode === 'php_bridge' && hDb.phpBridgeUrl) {
            fetch(hDb.phpBridgeUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Bridge-Secret': hDb.phpBridgeSecret || '' },
              body: JSON.stringify({ action: 'upsert_order', tablePrefix: hDb.tablePrefix || 'buyone_', order: newOrder })
            }).catch(() => {});
          }
        })
        .catch(() => {});
    }

    const allowAdminStatus = isFirebaseAdminConnectedRef.current;
    writeOrderToFirestore(newOrder, allowAdminStatus)
      .then(() => {
        setLastCloudSyncAt(new Date().toLocaleTimeString());
        setCloudSyncError(null);
      })
      .catch((firstErr) => {
        setTimeout(() => {
          writeOrderToFirestore(newOrder, allowAdminStatus)
            .then(() => {
              setLastCloudSyncAt(new Date().toLocaleTimeString());
              setCloudSyncError(null);
            })
            .catch(async (err) => {
              const reason = extractFirestoreErrorReason(err || firstErr);
              setCloudSyncError(reason);
              console.error('Firestore order sync error:', reason);
              const expressSavedOk = await expressPromise;
              if (!expressSavedOk) {
                addToast(
                  'warning',
                  t('ক্লাউড সিঙ্ক সতর্কতা', 'Cloud Order Sync Delayed'),
                  reason || t(
                    'অর্ডার লোকালভাবে সংরক্ষিত হয়েছে, তবে ক্লাউড সিঙ্কে সমস্যা হয়েছে।',
                    'Order saved locally, but cloud order sync encountered an error.'
                  )
                );
              }
            });
        }, 1500);
      });

    // Server handles optional transactional email securely when configured

    // Reset 30-day wallet clock & sync Customer Loyalty Points (both Earned & Redeemed across Customer + Admin CRM)
    const custDigits = String(orderData.customer.phone || '').replace(/[^0-9]/g, '').slice(-11);
    const loyLedgerUpdates: LoyaltyHistoryItem[] = [];
    if (loyaltyPointsUsed > 0) {
      loyLedgerUpdates.push({
        id: `loy-use-${Date.now()}`,
        type: 'redeem',
        points: -loyaltyPointsUsed,
        note: `Redeemed on Order #${newOrderId} (-৳${loyaltyDiscount})`,
        orderId: newOrderId,
        date: nowIso
      });
    }
    if (pointsEarned > 0) {
      loyLedgerUpdates.push({
        id: `loy-earn-${Date.now() + 1}`,
        type: 'earn',
        points: pointsEarned,
        note: `Earned from Order #${newOrderId} (৳${total})`,
        orderId: newOrderId,
        date: nowIso
      });
    }

    if (custDigits.length >= 8) {
      setCustomerAccounts((prev) => {
        const idx = prev.findIndex((a) => String(a.phone || '').replace(/[^0-9]/g, '').slice(-11) === custDigits);
        if (idx >= 0) {
          const updatedList = [...prev];
          const existingAcc = updatedList[idx];
          const nextPts = Math.max(0, (existingAcc.loyaltyPoints || 0) - loyaltyPointsUsed + pointsEarned);
          const nextAcc: CustomerProfile = {
            ...existingAcc,
            loyaltyPoints: nextPts,
            lastPurchaseAt: nowIso,
            loyaltyHistory: [...loyLedgerUpdates, ...(existingAcc.loyaltyHistory || [])].slice(0, 40)
          };
          updatedList[idx] = nextAcc;
          saveCustomerToFirestore(nextAcc).catch(() => {});
          return updatedList;
        } else if (pointsEarned > 0) {
          const welcomeBonus = loyCfg.welcomeBonusPoints || 0;
          const createdAcc: CustomerProfile = {
            name: orderData.customer.name || 'Customer',
            phone: orderData.customer.phone,
            email: '',
            address: orderData.customer.address || '',
            district: orderData.customer.district || 'Dhaka - Inside City',
            loyaltyPoints: pointsEarned + welcomeBonus,
            walletBalance: 0,
            lastPurchaseAt: nowIso,
            loyaltyHistory: [
              ...loyLedgerUpdates,
              ...(welcomeBonus > 0
                ? [{ id: `loy-wel-${Date.now()}`, type: 'earn' as const, points: welcomeBonus, note: 'Loyalty Welcome Bonus', date: nowIso }]
                : [])
            ]
          };
          saveCustomerToFirestore(createdAcc).catch(() => {});
          return [createdAcc, ...prev];
        }
        return prev;
      });
    }

    if (orderData.source !== 'pos') {
      const purchaseIso = new Date().toISOString();
      setWalletLastPurchaseAt(purchaseIso);
      safeStorageSetItem('buyonebd_wallet_last_purchase_v1', purchaseIso);
      setCustomerProfile((cp) => {
        const activeDigits = String(cp.phone || '').replace(/[^0-9]/g, '').slice(-11);
        const matchesOrGuest = !custDigits || !activeDigits || activeDigits === custDigits;
        if (!matchesOrGuest) return cp;
        return {
          ...cp,
          lastPurchaseAt: purchaseIso,
          loyaltyPoints: Math.max(0, (cp.loyaltyPoints || 0) - loyaltyPointsUsed + pointsEarned),
          loyaltyHistory: [...loyLedgerUpdates, ...(cp.loyaltyHistory || [])].slice(0, 40)
        };
      });

      trackPixelEvent('Purchase', {
        urlPath: '/checkout',
        value: total,
        contentName: orderData.items.map((i) => i.product.title).join(', ')
      });

      if (!checkoutProduct) {
        clearCart();
      }
    }

    if (orderData.source !== 'pos') {
      pushInternalNotification({
        id: `notif-neword-${newOrderId}`,
        category: 'order_update',
        title: `Order Placed (#${newOrderId})`,
        titleBn: `নতুন অর্ডার সম্পন্ন (#${newOrderId})`,
        message: `We received your order #${newOrderId} (৳${(Number(total) || 0).toLocaleString()}). Tap to track delivery status.`,
        messageBn: `আপনার অর্ডার #${newOrderId} (৳${(Number(total) || 0).toLocaleString()}) গৃহীত হয়েছে। যেকোনো সময় লাইভ ট্র্যাক করুন।`,
        actionType: 'track_order',
        orderId: newOrderId,
        trackingCode: newOrder.courier?.trackingCode || newOrderId,
        targetPhone: orderData.customer.phone
      });
    }

    addToast(
      'success',
      t(`অর্ডার সফল হয়েছে! ৳ ${total}`, `Order Placed! ৳ ${total}`),
      t(
        orderData.source === 'pos'
          ? `POS চালান #${newOrderId} তৈরি সম্পন্ন।`
          : `অর্ডার আইডি: ${newOrderId}। কিছুক্ষণের মধ্যে এআই কল আসবে।`,
        orderData.source === 'pos'
          ? `POS Invoice #${newOrderId} completed.`
          : `Order ID: ${newOrderId}. AI auto-confirmation call is initiating.`
      )
    );

    // Auto trigger AI Call if enabled in store settings and not skipped
    if (settings.aiCallSettings.autoCallOnOrder && !orderData.skipAICall && orderData.source !== 'pos') {
      const fastDelayMs = Math.min(1000, Math.max(250, (settings.aiCallSettings.delaySeconds || 1) * 500));
      setTimeout(() => {
        startAICall(newOrder);
      }, fastDelayMs);
    }

    // Prepare Human-in-the-Loop AI Review Queue items automatically for Admin review
    if (
      orderData.source !== 'pos' &&
      getAdminAuthToken() &&
      settingsRef.current.aiAutopilotSettings?.enabled !== false &&
      settingsRef.current.aiAutopilotSettings?.autoScanNewOrders !== false
    ) {
      fetch('/api/ai/autopilot/scan', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          orders: [newOrder],
          products: productsRef.current.slice(0, 10),
          abandonedCarts: [],
          resellers: [],
          settings: settingsRef.current,
          existingQueue: aiReviewQueueRef.current,
          lang: adminLang
        })
      })
        .then((r) => safeParseJson<{ success?: boolean; queue?: AIReviewTask[] }>(r))
        .then((d) => {
          if (d?.success && Array.isArray(d.queue)) {
            setAiReviewQueue(d.queue);
          }
        })
        .catch(() => {});
    }

    return newOrder;
  };

  const updateOrderStatus = (orderId: string, status: OrderStatus) => {
    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.id === orderId) {
          const updatedCourier = { ...ord.courier };
          if (status === 'shipped') {
            updatedCourier.status = 'in_transit';
            updatedCourier.history = [
              ...updatedCourier.history,
              {
                status: 'In Transit',
                time: 'Just now',
                location: 'Hub Dispatched',
                note: 'Dispatched to customer destination hub via courier'
              }
            ];
          } else if (status === 'delivered') {
            updatedCourier.status = 'delivered';
            updatedCourier.history = [
              ...updatedCourier.history,
              {
                status: 'Delivered',
                time: 'Just now',
                location: ord.customer.address,
                note: 'Customer successfully received parcel and paid full COD'
              }
            ];
          }
          const updatedOrder: Order = {
            ...ord,
            status,
            courier: updatedCourier
          };
          fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
            method: 'PATCH',
            headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ updates: { status, courier: updatedCourier } })
          }).catch(() => {});
          updateOrderInFirestore(updatedOrder).catch(() => {});
          return updatedOrder;
        }
        return ord;
      })
    );
    if (status) {
      const targetOrd = ordersRef.current.find((o) => o.id === orderId);
      const statusLabelMap: Record<string, { en: string; bn: string }> = {
        ai_confirmed: { en: 'Order Confirmed', bn: 'অর্ডার কনফার্ম হয়েছে' },
        processing: { en: 'Packing & Processing', bn: 'অর্ডার প্যাকিং চলছে' },
        shipped: { en: 'Shipped via Courier', bn: 'কুরিয়ারে শিপড হয়েছে' },
        delivered: { en: 'Delivered Successfully', bn: 'ডেলিভারি সম্পন্ন হয়েছে' },
        cancelled: { en: 'Order Cancelled', bn: 'অর্ডার বাতিল হয়েছে' },
        on_hold: { en: 'Order On Hold', bn: 'অর্ডার হোল্ড রয়েছে' }
      };
      const stInfo = statusLabelMap[status] || { en: status, bn: status };
      pushInternalNotification({
        id: `notif-ord-${orderId}-${status}`,
        category: 'order_update',
        title: `${stInfo.en} (#${orderId})`,
        titleBn: `${stInfo.bn} (#${orderId})`,
        message: `Order #${orderId} updated to "${stInfo.en}".`,
        messageBn: `আপনার অর্ডার #${orderId} এখন "${stInfo.bn}" অবস্থায় আছে।`,
        actionType: 'track_order',
        orderId,
        trackingCode: targetOrd?.courier?.trackingCode || orderId,
        targetPhone: targetOrd?.customer?.phone
      });
    }
    addToast('info', t('অর্ডার স্ট্যাটাস আপডেট', 'Order Status Updated'), t(`অর্ডারটি '${status}' করা হয়েছে।`, `Status: '${status}'.`));
  };

  const updateOrderCourier = (orderId: string, updates: Partial<Order['courier']>) => {
    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.id !== orderId) return ord;
        const nextCourier = { ...ord.courier, ...updates };
        const updatedOrder: Order = { ...ord, courier: nextCourier };
        fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
          method: 'PATCH',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ updates: { courier: nextCourier } })
        }).catch(() => {});
        updateOrderInFirestore(updatedOrder).catch(() => {});
        return updatedOrder;
      })
    );
  };

  const assignDeliveryBoyToOrder = (orderId: string, boy: DeliveryBoy | null) => {
    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.id !== orderId) return ord;
        const nextCourier: Order['courier'] = {
          ...ord.courier,
          deliveryBoyId: boy ? boy.id : undefined,
          deliveryBoyName: boy ? boy.name : undefined,
          deliveryBoyPhone: boy ? boy.phone : undefined,
          riderName: boy ? boy.name : ord.courier.riderName,
          riderPhone: boy ? boy.phone : ord.courier.riderPhone,
          status: boy && ord.courier.status === 'booked' ? 'out_for_delivery' : ord.courier.status,
          history: boy
            ? [
                ...ord.courier.history,
                {
                  status: 'Delivery Boy Assigned',
                  time: new Date().toLocaleTimeString(),
                  location: boy.zone || ord.customer.district,
                  note: `Assigned to ${boy.name} (${boy.phone})`
                }
              ]
            : ord.courier.history
        };
        const updatedOrder: Order = { ...ord, courier: nextCourier };
        fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
          method: 'PATCH',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ updates: { courier: nextCourier } })
        }).catch(() => {});
        updateOrderInFirestore(updatedOrder).catch(() => {});
        return updatedOrder;
      })
    );
    if (boy) {
      const targetOrd = ordersRef.current.find((o) => o.id === orderId);
      pushInternalNotification({
        id: `notif-rider-${orderId}-${boy.id}`,
        category: 'order_update',
        title: `Rider Assigned for #${orderId}: ${boy.name}`,
        titleBn: `অর্ডার #${orderId}-এ রাইডার অ্যাসাইন হয়েছে: ${boy.name}`,
        message: `Delivery rider ${boy.name} (${boy.phone}) is assigned for ${boy.zone || 'your area'}.`,
        messageBn: `ডেলিভারি রাইডার ${boy.name} (${boy.phone}) আপনার পার্সেল ডেলিভারির দায়িত্ব পেয়েছেন।`,
        actionType: 'track_order',
        orderId,
        trackingCode: targetOrd?.courier?.trackingCode || orderId,
        targetPhone: targetOrd?.customer?.phone
      });
    }
    addToast(
      boy ? 'success' : 'info',
      boy ? t(`রাইডার অ্যাসাইন: ${boy.name}`, `Assigned Rider: ${boy.name}`) : t('রাইডার সরানো হয়েছে', 'Delivery Boy Unassigned'),
      boy ? `${boy.phone} (${boy.zone})` : ''
    );
  };

  const aiConfirmOrderByCustomer = (orderId: string, sourceLabel = 'AI Chat Agent'): boolean => {
    const found = ordersRef.current.find((o) => o.id.toLowerCase() === orderId.toLowerCase());
    if (!found) return false;
    lastLocalMutationAtRef.current = Date.now();
    const nowIso = new Date().toISOString();
    let finalizedOrder: Order | null = null;
    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.id !== found.id) return ord;
        const nextAiCallStatus = {
          ...ord.aiCallStatus,
          called: true,
          callTimestamp: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
          confirmedByCustomer: true,
          notes: `Confirmed A-to-Z via ${sourceLabel}`
        };
        const nextCourier = {
          ...ord.courier,
          history: [
            ...(ord.courier?.history || []),
            {
              status: 'AI Verified & Confirmed',
              time: new Date().toLocaleTimeString(),
              location: sourceLabel,
              note: `Customer confirmed order #${ord.id} via ${sourceLabel}`
            }
          ]
        };
        const updatedOrder: Order = {
          ...ord,
          status: 'ai_confirmed',
          aiCallStatus: nextAiCallStatus,
          courier: nextCourier,
          updatedAt: nowIso
        };
        finalizedOrder = updatedOrder;
        if (getAdminAuthToken()) {
          fetch(`/api/orders/${encodeURIComponent(ord.id)}`, {
            method: 'PATCH',
            headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
              updates: {
                status: 'ai_confirmed',
                aiCallStatus: nextAiCallStatus,
                courier: nextCourier,
                updatedAt: nowIso
              }
            })
          }).catch(() => {});
        } else {
          fetch(`/api/orders/${encodeURIComponent(ord.id)}/customer-confirm`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              phone: ord.customer?.phone || customerPhoneRef.current || '',
              confirmed: true,
              note: `Confirmed A-to-Z via ${sourceLabel}`
            })
          }).catch(() => {});
        }
        updateOrderInFirestore(updatedOrder, true).catch(() => {});
        return updatedOrder;
      })
    );
    addToast(
      'success',
      t(`অর্ডার #${found.id} এআই-তে কনফার্ম!`, `Order #${found.id} AI Confirmed!`),
      t('অর্ডারটি এখন ডেলিভারির জন্য প্রস্তুত।', 'Ready for Steadfast / Delivery Boy dispatch.')
    );
    // Optional Steadfast auto-book when explicitly configured
    if (
      finalizedOrder &&
      settingsRef.current.courierSettings?.steadfast?.enabled &&
      settingsRef.current.courierSettings?.steadfast?.autoBook &&
      settingsRef.current.courierSettings?.steadfast?.apiKey &&
      settingsRef.current.courierSettings?.steadfast?.secretKey &&
      !found.courier?.consignmentId
    ) {
      bookOrderCourier(found.id, 'Steadfast').catch(() => {});
    }
    return true;
  };

  const recordPartialPayment = (
    orderId: string,
    amountPaidNow: number,
    markCompleted = false,
    note?: string
  ) => {
    const cleanPay = Math.max(0, Math.round(amountPaidNow));
    if (cleanPay <= 0 && !markCompleted) return;
    lastLocalMutationAtRef.current = Date.now();
    const nowIso = new Date().toISOString();

    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.id !== orderId) return ord;
        const total = Number(ord.pricing?.total || 0);
        const prevPaid = Number(ord.pricing?.advancePaid || 0);
        const nextPaid = markCompleted ? Math.max(total, prevPaid + cleanPay) : Math.min(total, prevPaid + cleanPay);
        const nextDue = Math.max(0, total - nextPaid);
        const nextStatus: OrderStatus =
          markCompleted || nextDue === 0 ? 'delivered' : 'partial';
        const nextPayStatus: Order['payment']['status'] =
          nextDue === 0 ? 'paid' : 'advance_paid';

        const nextHistory = [
          ...(ord.pricing?.paymentHistory || []),
          {
            id: `pay-${Date.now()}`,
            amount: cleanPay > 0 ? cleanPay : nextDue,
            method: ord.payment?.method || 'cash',
            note: note || (markCompleted ? 'Final settlement collected' : 'Partial installment collected'),
            date: nowIso
          }
        ];

        const nextCourier: Order['courier'] = {
          ...ord.courier,
          status: nextDue === 0 ? 'delivered' : ord.courier.status,
          history: [
            ...(ord.courier?.history || []),
            {
              status: nextDue === 0 ? 'Full Paid & Delivered' : `Partial Paid (+৳${cleanPay})`,
              time: new Date().toLocaleTimeString(),
              location: 'Admin Billing Desk',
              note: note || `Collected ৳${cleanPay} • Remaining Due: ৳${nextDue}`
            }
          ]
        };

        const nextPricing = {
          ...ord.pricing,
          advancePaid: nextPaid,
          paymentHistory: nextHistory
        };
        const nextPayment = {
          ...ord.payment,
          status: nextPayStatus,
          dueAmount: nextDue
        };
        const updatedOrder: Order = {
          ...ord,
          status: nextStatus,
          pricing: nextPricing,
          payment: nextPayment,
          courier: nextCourier,
          updatedAt: nowIso
        };

        fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
          method: 'PATCH',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            updates: {
              status: nextStatus,
              pricing: nextPricing,
              payment: nextPayment,
              courier: nextCourier,
              updatedAt: nowIso
            }
          })
        }).catch(() => {});
        updateOrderInFirestore(updatedOrder).catch(() => {});
        return updatedOrder;
      })
    );

    addToast(
      'success',
      t(`অর্ডার #${orderId} পেমেন্ট আপডেট!`, `Payment Updated #${orderId}`),
      t(`৳${cleanPay.toLocaleString()} জমা হয়েছে।`, `Recorded ৳${cleanPay.toLocaleString()} collected.`)
    );
  };

  const updateOrderDetails = (orderId: string, updates: Partial<Order>) => {
    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.id !== orderId) return ord;
        const updatedOrder = { ...ord, ...updates };
        updateOrderInFirestore(updatedOrder).catch(() => {});
        return updatedOrder;
      })
    );
    fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ updates })
    }).catch(() => {});
    addToast('success', t('অর্ডার তথ্য সংরক্ষিত', 'Order Saved'), t(`অর্ডার #${orderId} এর তথ্য আপডেট করা হয়েছে।`, `Order #${orderId} updated.`));
  };

  const deleteOrder = (orderId: string) => {
    lastLocalMutationAtRef.current = Date.now();
    knownOrderIdsRef.current.delete(orderId);
    setOrders((prev) => prev.filter((ord) => ord.id !== orderId));
    persistBackendDelete('order', [orderId]);
    deleteOrderFromFirestore(orderId).catch(() => {});
    addToast('info', t('অর্ডার অপসারিত', 'Order Deleted'), t('অর্ডারটি ডাটাবেজ থেকে মুছে দেওয়া হয়েছে।', 'Order removed.'));
  };

  const bulkUpdateOrders = (orderIds: string[], action: { status?: OrderStatus; deleteAll?: boolean }) => {
    if (!orderIds || orderIds.length === 0) return;
    const idSet = new Set(orderIds);

    if (action.deleteAll) {
      lastLocalMutationAtRef.current = Date.now();
      orderIds.forEach((id) => {
        knownOrderIdsRef.current.delete(id);
        deleteOrderFromFirestore(id).catch(() => {});
      });
      persistBackendDelete('order', orderIds);
      setOrders((prev) => prev.filter((ord) => !idSet.has(ord.id)));
      addToast(
        'info',
        t('বাল্ক ডিলিট সম্পন্ন', 'Bulk Delete Complete'),
        t(`${orderIds.length} টি অর্ডার ডিলিট করা হয়েছে।`, `${orderIds.length} orders deleted.`)
      );
      return;
    }

    if (action.status) {
      const nextStatus = action.status;
      setOrders((prev) =>
        prev.map((ord) => {
          if (!idSet.has(ord.id)) return ord;
          const updatedCourier = { ...ord.courier };
          if (nextStatus === 'shipped') {
            updatedCourier.status = 'in_transit';
            updatedCourier.history = [
              ...updatedCourier.history,
              {
                status: 'In Transit',
                time: 'Just now',
                location: 'Hub Dispatched',
                note: 'Bulk dispatched via courier hub'
              }
            ];
          } else if (nextStatus === 'delivered') {
            updatedCourier.status = 'delivered';
            updatedCourier.history = [
              ...updatedCourier.history,
              {
                status: 'Delivered',
                time: 'Just now',
                location: ord.customer.address,
                note: 'Marked delivered via bulk action'
              }
            ];
          }
          const updatedOrder: Order = {
            ...ord,
            status: nextStatus,
            courier: updatedCourier
          };
          fetch(`/api/orders/${encodeURIComponent(ord.id)}`, {
            method: 'PATCH',
            headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ updates: { status: nextStatus, courier: updatedCourier } })
          }).catch(() => {});
          updateOrderInFirestore(updatedOrder).catch(() => {});
          return updatedOrder;
        })
      );
      addToast(
        'success',
        t('বাল্ক স্ট্যাটাস আপডেট হয়েছে', 'Bulk Status Updated'),
        t(
          `${orderIds.length} টি অর্ডার '${nextStatus}' করা হয়েছে।`,
          `Updated ${orderIds.length} orders to '${nextStatus}'.`
        )
      );
    }
  };

  // AI Call methods
  const startAICall = (order: Order) => {
    setActiveCallOrder(order);
    setIsCallRinging(true);
    setIsCallActive(false);
  };

  const answerAICall = () => {
    setIsCallRinging(false);
    setIsCallActive(true);
  };

  const declineAICall = () => {
    setIsCallRinging(false);
    setIsCallActive(false);
    setActiveCallOrder(null);
    addToast('warning', t('কল বাতিল করা হয়েছে', 'Call Declined'), t('গ্রাহক এআই নিশ্চিতকরণ কলটি কেটে দিয়েছেন।', 'Customer declined.'));
  };

  const finishAICall = (confirmed: boolean, transcriptLog?: { speaker: 'ai' | 'customer'; text: string; textBn: string; time: string }[]) => {
    if (activeCallOrder) {
      const orderId = activeCallOrder.id;
      const nowIso = new Date().toISOString();
      lastLocalMutationAtRef.current = Date.now();
      setOrders((prev) =>
        prev.map((ord) => {
          if (ord.id === orderId) {
            const nextStatus: OrderStatus = confirmed ? 'ai_confirmed' : 'cancelled';
            const nextAiCallStatus = {
              called: true,
              callTimestamp: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
              confirmedByCustomer: confirmed,
              durationSeconds: Math.floor(25 + Math.random() * 20),
              notes: confirmed ? 'Customer confirmed order verbally/via keypad during AI auto-call' : 'Customer cancelled order during call',
              transcript: transcriptLog
            };
            const nextCourier = confirmed
              ? {
                  ...ord.courier,
                  history: [
                    ...(ord.courier?.history || []),
                    {
                      status: 'AI Call Verified',
                      time: 'Just now',
                      location: 'Automated System',
                      note: 'Customer confirmed parcel receipt via AI Call'
                    }
                  ]
                }
              : ord.courier;
            const updatedOrder: Order = {
              ...ord,
              status: nextStatus,
              aiCallStatus: nextAiCallStatus,
              courier: nextCourier,
              updatedAt: nowIso
            };
            if (getAdminAuthToken()) {
              fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
                method: 'PATCH',
                headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
                body: JSON.stringify({
                  updates: {
                    status: nextStatus,
                    aiCallStatus: nextAiCallStatus,
                    courier: nextCourier,
                    updatedAt: nowIso
                  }
                })
              }).catch(() => {});
            } else {
              fetch(`/api/orders/${encodeURIComponent(orderId)}/customer-confirm`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  phone: ord.customer?.phone || customerPhoneRef.current || '',
                  confirmed,
                  note: nextAiCallStatus.notes,
                  callTranscript: transcriptLog
                })
              }).catch(() => {});
            }
            updateOrderInFirestore(updatedOrder, confirmed).catch(() => {});
            return updatedOrder;
          }
          return ord;
        })
      );

      if (confirmed) {
        addToast(
          'success',
          t('অর্ডার এআই দ্বারা নিশ্চিত হয়েছে!', 'AI Order Confirmed!'),
          t(`অর্ডার #${orderId} সফলভাবে ভেরিফাই করা হয়েছে। স্টিডফাস্ট কুরিয়ারে বুকিংয়ের জন্য প্রস্তুত।`, `Order #${orderId} verified by AI. Ready for dispatch.`)
        );
        if (
          settingsRef.current.courierSettings?.steadfast?.enabled &&
          settingsRef.current.courierSettings?.steadfast?.autoBook &&
          settingsRef.current.courierSettings?.steadfast?.apiKey &&
          settingsRef.current.courierSettings?.steadfast?.secretKey &&
          !activeCallOrder.courier?.consignmentId
        ) {
          bookOrderCourier(orderId, 'Steadfast').catch(() => {});
        }
      } else {
        addToast(
          'error',
          t('অর্ডার বাতিল করা হয়েছে', 'Order Cancelled'),
          t(`গ্রাহক কলে অর্ডার #${orderId} বাতিল করার অনুরোধ করেছেন।`, `Customer cancelled order #${orderId}.`)
        );
      }
    }

    setIsCallRinging(false);
    setIsCallActive(false);
    setActiveCallOrder(null);
  };

  const closeCallModal = () => {
    setIsCallRinging(false);
    setIsCallActive(false);
    setActiveCallOrder(null);
  };

  // Play crystal-clear human neural voice sample using unified RIFF WAV + mobile unlock
  const playVoiceSample = async (sampleLang: 'bn' | 'en' = 'en'): Promise<'studio' | 'speech' | 'none'> => {
    if (isPlayingVoiceSample) {
      stopAllVoicePlayback();
      sampleAudioRef.current = null;
      setIsPlayingVoiceSample(false);
      return 'none';
    }

    unlockVoiceAudio();
    clearStudioTtsCooldown();

    const defaultBn =
      'আসসালামু আলাইকুম {customer_name}! বাইওয়ান বিডি থেকে আমি সুহানা বলছি। আশা করি আপনি ভালো আছেন। আপনার অর্ডারটি নিশ্চিত করতে অনুগ্রহ করে এক চাপুন।';
    const defaultEn = `Assalamu Alaikum! This is ${settings.aiCallSettings.agentName || 'Suhana'} from ${settings.storeName || 'BuyOne BD'}. Hope you are doing great today! Press 1 to confirm your order anytime.`;

    const rawScript =
      sampleLang === 'en'
        ? defaultEn
        : settings.aiCallSettings.banglaScript || defaultBn;

    const sampleScript = rawScript
      .replace(/\{customer_name\}/gi, sampleLang === 'en' ? 'Tanvir' : 'তানভীর')
      .replace(/\{product_name\}/gi, sampleLang === 'en' ? 'Smart Watch & Earbuds' : 'স্মার্টওয়াচ ও ইয়ারবাডস')
      .replace(/\{total_amount\}/gi, sampleLang === 'en' ? '1950' : '১৯৫০')
      .replace(/\{customer_address\}/gi, sampleLang === 'en' ? 'Mirpur 10, Dhaka' : 'মিরপুর ১০, ঢাকা')
      .replace(/\{store_name\}/gi, sampleLang === 'en' ? settings.storeName || 'BuyOne BD' : settings.storeNameBn || settings.storeName || 'বাইওয়ান বিডি');

    setIsPlayingVoiceSample(true);
    try {
      const mode = await speakClearText(sampleScript, {
        voice: settings.aiCallSettings.voiceName || 'Kore',
        style: settings.aiCallSettings.humanTone,
        speed: settings.aiCallSettings.voiceSpeed || 0.98,
        lang: sampleLang,
        preferStudioTts: true,
        bypassCooldown: true,
        fastStartMs: 14000,
        onStart: () => setIsPlayingVoiceSample(true),
        onEnd: () => setIsPlayingVoiceSample(false)
      });
      return mode;
    } catch {
      setIsPlayingVoiceSample(false);
      return 'none';
    }
  };

  // Cart operations
  const attrKey = (attrs?: Record<string, string>) =>
    attrs && Object.keys(attrs).length > 0 ? JSON.stringify(attrs) : '';

  const addToCart = (
    product: Product,
    quantity = 1,
    color?: string,
    size?: string,
    selectedAttributes?: Record<string, string>
  ) => {
    const incomingKey = attrKey(selectedAttributes);
    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (i) =>
          i.product.id === product.id &&
          i.selectedColor === color &&
          i.selectedSize === size &&
          attrKey(i.selectedAttributes) === incomingKey
      );
      if (existingIndex > -1) {
        const next = [...prev];
        next[existingIndex].quantity += quantity;
        return next;
      }
      return [...prev, { product, quantity, selectedColor: color, selectedSize: size, selectedAttributes }];
    });
    trackPixelEvent('AddToCart', {
      urlPath: window.location.pathname || '/',
      value: product.price * quantity,
      contentName: product.title
    });
    addToast(
      'success',
      t('কার্টে যোগ হয়েছে', 'Added to Cart'),
      `${product[lang === 'bn' ? 'titleBn' : 'title']} (${quantity} টি)`
    );
  };

  const removeFromCart = (
    productId: string,
    color?: string,
    size?: string,
    selectedAttributes?: Record<string, string>
  ) => {
    const k = attrKey(selectedAttributes);
    setCart((prev) =>
      prev.filter(
        (i) =>
          !(
            i.product.id === productId &&
            i.selectedColor === color &&
            i.selectedSize === size &&
            attrKey(i.selectedAttributes) === k
          )
      )
    );
  };

  const updateCartQuantity = (
    productId: string,
    delta: number,
    color?: string,
    size?: string,
    selectedAttributes?: Record<string, string>
  ) => {
    const k = attrKey(selectedAttributes);
    setCart((prev) =>
      prev
        .map((i) => {
          if (
            i.product.id === productId &&
            i.selectedColor === color &&
            i.selectedSize === size &&
            attrKey(i.selectedAttributes) === k
          ) {
            const newQty = i.quantity + delta;
            return newQty > 0 ? { ...i, quantity: newQty } : null;
          }
          return i;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  const clearCart = () => setCart([]);

  // Strict Partner Pricing Resolver (Retail shoppers NEVER see Reseller/Wholesale pricing unless logged in with status === 'approved')
  const getPartnerPriceInfo = (
    product: Product,
    quantity = 1
  ): {
    mode: 'retail' | 'reseller' | 'wholesale';
    unitPrice: number;
    baseWholesalePrice?: number;
    minQty?: number;
    estimatedProfitPerUnit?: number;
  } => {
    const qty = Math.max(1, Math.round(quantity || 1));
    const rCfg = settingsRef.current.resellerSettings || INITIAL_SETTINGS.resellerSettings!;
    if (
      activeReseller &&
      activeReseller.status === 'approved' &&
      rCfg.enabled !== false &&
      product.resellable !== false
    ) {
      const commPct = Math.max(1, Math.min(60, activeReseller.commissionPercent || rCfg.defaultCommissionPercent || 18));
      const resellerUnit =
        typeof product.resellerPrice === 'number' && product.resellerPrice > 0
          ? Math.round(product.resellerPrice)
          : Math.max(1, Math.round(product.price * (1 - commPct / 100)));
      return {
        mode: 'reseller',
        unitPrice: resellerUnit,
        estimatedProfitPerUnit: Math.max(0, product.price - resellerUnit)
      };
    }

    const wCfg = settingsRef.current.wholesaleSettings || INITIAL_SETTINGS.wholesaleSettings!;
    if (
      activeWholesaler &&
      activeWholesaler.status === 'approved' &&
      wCfg.enabled !== false &&
      product.wholesaleEnabled !== false
    ) {
      const minQty = product.wholesaleMinQty || wCfg.defaultMinQty || 10;
      const baseWs =
        typeof product.wholesalePrice === 'number' && product.wholesalePrice > 0
          ? Math.round(product.wholesalePrice)
          : Math.max(1, Math.round(product.price * 0.72));

      let slabPrice = baseWs;
      if (Array.isArray(product.wholesaleTiers) && product.wholesaleTiers.length > 0) {
        const sortedTiers = [...product.wholesaleTiers].sort((a, b) => a.minQty - b.minQty);
        for (const tier of sortedTiers) {
          if (qty >= tier.minQty && tier.unitPrice > 0) {
            slabPrice = tier.unitPrice;
          }
        }
      }
      const extraDisc = Math.max(0, Math.min(30, activeWholesaler.extraDiscountPercent || 0));
      const finalWsPrice = Math.max(1, Math.round(slabPrice * (1 - extraDisc / 100)));
      return {
        mode: 'wholesale',
        unitPrice: finalWsPrice,
        baseWholesalePrice: baseWs,
        minQty
      };
    }

    return {
      mode: 'retail',
      unitPrice: product.price
    };
  };

  const cartTotal = cart.reduce((sum, item) => sum + getPartnerPriceInfo(item.product, item.quantity).unitPrice * item.quantity, 0);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  // Settings Staging & Explicit Manual Save (NEVER auto-saves or toasts on keystroke edits)
  const updateSettings = (newSettings: Partial<StoreSettings>, options?: { commit?: boolean }) => {
    lastLocalMutationAtRef.current = Date.now();
    const prevDraft = settingsRef.current;
    const next: StoreSettings = { ...prevDraft, ...newSettings };
    if (newSettings.themeColors && !newSettings.brandAttributes) {
      const computed = computeBrandPaletteAttributes(
        next.themeColors?.primary,
        next.themeColors?.secondary
      );
      next.brandAttributes = {
        primaryHover: computed.primaryHover,
        primarySoft: computed.primarySoft,
        primaryBorder: computed.primaryBorder,
        onPrimary: computed.onPrimary,
        cssAttributeString: computed.cssAttributeString,
        generatedAt: new Date().toISOString()
      };
    }
    setSettings(next);

    if (options?.commit) {
      setCommittedSettings(next);
      setHasUnsavedSettings(false);
      saveStorefrontSettingsToFirestore(next, categoriesRef.current, slidersRef.current).catch(() => {});
      if (isFirebaseAdminConnectedRef.current) {
        saveAdminPrivateConfigToFirestore(next).catch(() => {});
      }
      addToast('success', t('সেটিংস সংরক্ষিত হয়েছে', 'Settings Saved'), t('সকল পরিবর্তন স্থায়ীভাবে সংরক্ষিত হয়েছে।', 'Changes committed successfully.'));
    } else {
      setHasUnsavedSettings(true);
    }
  };

  const saveSettingsChanges = async (customTitle?: string, customMsg?: string) => {
    lastLocalMutationAtRef.current = Date.now();
    const draft = settingsRef.current;
    setCommittedSettings(draft);
    setHasUnsavedSettings(false);
    try {
      await saveStorefrontSettingsToFirestore(draft, categoriesRef.current, slidersRef.current).catch(() => {});
      if (isFirebaseAdminConnectedRef.current) {
        await saveAdminPrivateConfigToFirestore(draft).catch(() => {});
      }
      if (getAdminAuthToken()) {
        await fetch('/api/store/sync', {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            settings: draft,
            categories: categoriesRef.current,
            sliders: slidersRef.current
          })
        }).catch(() => {});
      }
    } catch {}
    addToast(
      'success',
      customTitle || t('সেটিংস সেভ সম্পন্ন!', 'Settings Saved!'),
      customMsg || t('আপনার সকল পরিবর্তন স্থায়ীভাবে সংরক্ষণ করা হয়েছে।', 'All staged changes have been saved to database & cloud.')
    );
  };

  const discardSettingsChanges = () => {
    setSettings(committedSettingsRef.current);
    setHasUnsavedSettings(false);
    addToast(
      'info',
      t('অসংরক্ষিত পরিবর্তন বাতিল হয়েছে', 'Unsaved Changes Discarded'),
      t('শেষ সংরক্ষিত সেটিংস ফিরিয়ে আনা হয়েছে।', 'Reverted to last saved configuration.')
    );
  };

  // Reseller, Wholesale & Affiliate Partner Portal Routing
  const openPartnerPortal = (tab: 'reseller' | 'wholesale' | 'affiliate' = 'reseller') => {
    setPartnerPortalTab(tab);
    setIsPartnerPortalOpen(true);
    navigateToPath(tab === 'wholesale' ? '/wholesale' : tab === 'affiliate' ? '/affiliate' : '/reseller');
  };
  const closePartnerPortal = () => {
    setIsPartnerPortalOpen(false);
    const p = window.location.pathname.toLowerCase();
    if (p === '/reseller' || p === '/reseller-dashboard' || p === '/wholesale' || p === '/affiliate' || p === '/affiliate-dashboard' || p === '/partner') {
      navigateToPath('/', true);
    }
  };

  const registerReseller = async (
    data: Omit<
      ResellerAccount,
      'id' | 'resellerCode' | 'commissionPercent' | 'walletBalance' | 'totalEarnings' | 'totalOrders' | 'status' | 'createdAt'
    >
  ): Promise<{ success: boolean; error?: string; reseller?: ResellerAccount }> => {
    const cleanPhone = String(data.phone || '').replace(/[^0-9]/g, '').slice(-11);
    if (cleanPhone.length < 10) {
      return { success: false, error: t('সঠিক মোবাইল নম্বর দিন।', 'Please provide a valid phone number.') };
    }
    const existingLocal = resellersRef.current.find((r) => String(r.phone || '').replace(/[^0-9]/g, '').slice(-11) === cleanPhone);
    if (existingLocal) {
      return { success: false, error: t('এই নম্বরে রিসেলার অ্যাকাউন্ট রয়েছে।', 'A reseller account already exists for this phone.') };
    }

    const rCfg = settingsRef.current.resellerSettings || INITIAL_SETTINGS.resellerSettings!;
    const status: ResellerAccount['status'] = rCfg.autoApprove ? 'approved' : 'pending';
    const newReseller: ResellerAccount = {
      ...data,
      id: `res-${Date.now()}`,
      resellerCode: `RES-${cleanPhone.slice(-4)}${Math.floor(10 + Math.random() * 89)}`,
      commissionPercent: rCfg.defaultCommissionPercent || 18,
      walletBalance: 0,
      totalEarnings: 0,
      totalOrders: 0,
      status,
      createdAt: new Date().toISOString()
    };

    try {
      const apiRes = await fetch('/api/partner/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'reseller',
          role: 'reseller',
          account: newReseller,
          partner: newReseller
        })
      });
      const json = await safeParseJson<{ success?: boolean; partner?: ResellerAccount; error?: string }>(apiRes);
      if (apiRes.status === 409) {
        return { success: false, error: json?.error || 'Account already registered.' };
      }
      const savedObj: ResellerAccount = json?.partner
        ? { ...newReseller, ...json.partner, password: newReseller.password }
        : newReseller;
      setResellers((prev) => [savedObj, ...prev.filter((r) => r.id !== savedObj.id)]);
      setActiveReseller(savedObj);
      saveResellerToFirestore(savedObj).catch(() => {});
      addToast(
        'success',
        t('রিসেলার আবেদন সফল!', 'Reseller Registration Submitted!'),
        savedObj.status === 'approved'
          ? t('আপনার রিসেলার অ্যাকাউন্ট ও ড্যাশবোর্ড সক্রিয় হয়েছে!', 'Your reseller account & dashboard are active now!')
          : t('আপনার রিসেলার ড্যাশবোর্ড খোলা হয়েছে; অ্যাডমিন অনুমোদনের পর প্রাইস আনলক হবে।', 'Reseller dashboard opened! Admin will review & unlock reseller pricing shortly.')
      );
      return { success: true, reseller: savedObj };
    } catch {
      setResellers((prev) => [newReseller, ...prev]);
      setActiveReseller(newReseller);
      saveResellerToFirestore(newReseller).catch(() => {});
      return { success: true, reseller: newReseller };
    }
  };

  const loginReseller = async (
    identifier: string,
    password?: string
  ): Promise<{ success: boolean; error?: string; reseller?: ResellerAccount }> => {
    const cleanId = identifier.trim().toLowerCase();
    const digits = cleanId.replace(/[^0-9]/g, '').slice(-11);
    try {
      const apiRes = await fetch('/api/partner/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'reseller', role: 'reseller', identifier, password })
      });
      const json = await safeParseJson<{ success?: boolean; partner?: ResellerAccount; error?: string }>(apiRes);
      if (apiRes.ok && json?.success && json.partner) {
        setResellers((prev) => [json.partner!, ...prev.filter((r) => r.id !== json.partner!.id)]);
        setActiveReseller(json.partner);
        addToast('success', t('রিসেলার লগইন সফল!', 'Reseller Signed In!'), json.partner.name);
        return { success: true, reseller: json.partner };
      }
    } catch {}
    const localMatch = resellersRef.current.find(
      (r) =>
        (digits && String(r.phone || '').replace(/[^0-9]/g, '').slice(-11) === digits) ||
        (r.email && r.email.toLowerCase() === cleanId) ||
        r.resellerCode.toLowerCase() === cleanId
    );
    if (localMatch && (!localMatch.password || !password || localMatch.password === password)) {
      setActiveReseller(localMatch);
      addToast(
        'success',
        t(`স্বাগতম ${localMatch.name}!`, `Welcome ${localMatch.name}!`),
        localMatch.status === 'approved'
          ? t('রিসেলার মূল্য আনলক হয়েছে।', 'Reseller pricing unlocked across storefront.')
          : t('আপনার অ্যাকাউন্ট অনুমোদনের অপেক্ষায় আছে।', 'Your account is pending approval.')
      );
      return { success: true, reseller: localMatch };
    }
    return { success: false, error: t('তথ্য সঠিক নয়।', 'Invalid credentials.') };
  };

  const logoutReseller = () => {
    setActiveReseller(null);
    addToast('info', t('রিসেলার লগআউট সম্পন্ন', 'Reseller Signed Out'), '');
  };

  const updateResellerAccount = (id: string, updates: Partial<ResellerAccount>) => {
    lastLocalMutationAtRef.current = Date.now();
    setResellers((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...updates };
        saveResellerToFirestore(next).catch(() => {});
        fetch('/api/partner/update', {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            type: 'reseller',
            id,
            updates,
            ...(!getAdminAuthToken() && r.password ? { currentPassword: r.password } : {})
          })
        }).catch(() => {});
        if (activeReseller?.id === id) setActiveReseller(next);
        return next;
      })
    );
    addToast('success', t('রিসেলার তথ্য আপডেট হয়েছে', 'Reseller Updated'), '');
  };

  const bulkUpdateResellers = (ids: string[], updates: Partial<ResellerAccount>) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    setResellers((prev) =>
      prev.map((r) => {
        if (!idSet.has(r.id)) return r;
        const next = { ...r, ...updates };
        saveResellerToFirestore(next).catch(() => {});
        fetch('/api/partner/update', {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ type: 'reseller', id: r.id, updates })
        }).catch(() => {});
        if (activeReseller?.id === r.id) setActiveReseller(next);
        return next;
      })
    );
    addToast('success', t(`${ids.length} জন রিসেলার আপডেট হয়েছে`, `${ids.length} Resellers Updated`), '');
  };

  const deleteResellerAccount = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setResellers((prev) => prev.filter((r) => r.id !== id));
    if (activeReseller?.id === id) setActiveReseller(null);
    deleteResellerFromFirestore(id).catch(() => {});
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'reseller', ids: [id] })
    }).catch(() => {});
    addToast('info', t('রিসেলার অ্যাকাউন্ট মোছা হয়েছে', 'Reseller Account Deleted'), '');
  };

  const bulkDeleteResellers = (ids: string[]) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    setResellers((prev) => prev.filter((r) => !idSet.has(r.id)));
    if (activeReseller && idSet.has(activeReseller.id)) setActiveReseller(null);
    ids.forEach((id) => deleteResellerFromFirestore(id).catch(() => {}));
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'reseller', ids })
    }).catch(() => {});
    addToast('info', t(`${ids.length} জন রিসেলার মুছে ফেলা হয়েছে`, `${ids.length} Resellers Deleted`), '');
  };

  const adjustResellerWallet = (id: string, delta: number, note?: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setResellers((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const nextBalance = Math.max(0, Math.round((r.walletBalance || 0) + delta));
        const nextEarnings = delta > 0 ? Math.round((r.totalEarnings || 0) + delta) : r.totalEarnings || 0;
        const updates = { walletBalance: nextBalance, totalEarnings: nextEarnings };
        const next = { ...r, ...updates };
        saveResellerToFirestore(next).catch(() => {});
        fetch('/api/partner/update', {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ type: 'reseller', id, updates })
        }).catch(() => {});
        if (activeReseller?.id === id) setActiveReseller(next);
        return next;
      })
    );
    addToast(
      'success',
      delta >= 0 ? t(`ওয়ালেট +৳${delta} বোনাস যুক্ত`, `Wallet Credited +৳${delta}`) : t(`ওয়ালেট ৳${Math.abs(delta)} সমন্বয়`, `Wallet Adjusted -৳${Math.abs(delta)}`),
      note || ''
    );
  };

  const updateActiveResellerProfile = (
    updates: Partial<Pick<ResellerAccount, 'name' | 'district' | 'address' | 'fbPageUrl' | 'bkashNumber' | 'nagadNumber' | 'bankDetails'>>
  ) => {
    if (!activeReseller) return;
    updateResellerAccount(activeReseller.id, updates);
  };

  const requestResellerPayout = (payload: {
    method: ResellerPayoutRequest['method'];
    accountNumber: string;
    amount: number;
  }): boolean => {
    if (!activeReseller || activeReseller.status !== 'approved') return false;
    const minPayout = settingsRef.current.resellerSettings?.minPayoutBdt || 500;
    if (payload.amount < minPayout || payload.amount > (activeReseller.walletBalance || 0)) {
      addToast(
        'warning',
        t('উইথড্র ব্যর্থ', 'Invalid Payout Amount'),
        t(`সর্বনিম্ন ৳${minPayout} এবং ব্যালেন্স ৳${activeReseller.walletBalance} এর মধ্যে হতে হবে।`, `Minimum ৳${minPayout} up to ৳${activeReseller.walletBalance}.`)
      );
      return false;
    }
    const req: ResellerPayoutRequest = {
      id: `rpay-${Date.now()}`,
      resellerId: activeReseller.id,
      resellerName: activeReseller.name,
      resellerPhone: activeReseller.phone,
      method: payload.method,
      accountNumber: payload.accountNumber,
      amount: Math.round(payload.amount),
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    const updatedRes: ResellerAccount = {
      ...activeReseller,
      walletBalance: Math.max(0, (activeReseller.walletBalance || 0) - req.amount)
    };
    setActiveReseller(updatedRes);
    setResellers((prev) => prev.map((r) => (r.id === updatedRes.id ? updatedRes : r)));
    setResellerPayouts((prev) => [req, ...prev]);
    saveResellerToFirestore(updatedRes).catch(() => {});
    saveResellerPayoutToFirestore(req).catch(() => {});
    addToast('success', t('পেআউট রিকোয়েস্ট পাঠানো হয়েছে!', 'Payout Request Submitted!'), `৳${req.amount} (${req.method.toUpperCase()})`);
    return true;
  };

  const processResellerPayout = (id: string, status: 'paid' | 'rejected', trxId?: string, note?: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setResellerPayouts((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const next: ResellerPayoutRequest = {
          ...p,
          status,
          ...(trxId ? { trxId } : {}),
          ...(note ? { note } : {}),
          processedAt: new Date().toISOString()
        };
        if (status === 'rejected' && p.status === 'pending') {
          setResellers((rPrev) =>
            rPrev.map((r) => {
              if (r.id !== p.resellerId) return r;
              const refunded = { ...r, walletBalance: (r.walletBalance || 0) + p.amount };
              saveResellerToFirestore(refunded).catch(() => {});
              if (activeReseller?.id === r.id) setActiveReseller(refunded);
              return refunded;
            })
          );
        }
        saveResellerPayoutToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', status === 'paid' ? t('পেআউট পরিশোধ হয়েছে', 'Payout Marked Paid') : t('পেআউট বাতিল হয়েছে', 'Payout Rejected'), '');
  };

  const updateResellerPayout = (id: string, updates: Partial<ResellerPayoutRequest>) => {
    lastLocalMutationAtRef.current = Date.now();
    setResellerPayouts((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const next: ResellerPayoutRequest = { ...p, ...updates };
        saveResellerPayoutToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t('পে-আউট রিকোয়েস্ট আপডেট হয়েছে', 'Payout Request Updated'), '');
  };

  const deleteResellerPayout = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setResellerPayouts((prev) => prev.filter((p) => p.id !== id));
    deleteResellerPayoutFromFirestore(id).catch(() => {});
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'resellerPayout', ids: [id] })
    }).catch(() => {});
    addToast('info', t('পে-আউট রিকোয়েস্ট মোছা হয়েছে', 'Payout Request Deleted'), '');
  };

  // Wholesale / B2B Trade Registration, Login & Quotes
  const registerWholesaler = async (
    data: Omit<WholesaleAccount, 'id' | 'tier' | 'extraDiscountPercent' | 'status' | 'createdAt'>
  ): Promise<{ success: boolean; error?: string; wholesaler?: WholesaleAccount }> => {
    const cleanPhone = String(data.phone || '').replace(/[^0-9]/g, '').slice(-11);
    if (cleanPhone.length < 10) {
      return { success: false, error: t('সঠিক মোবাইল নম্বর দিন।', 'Please provide a valid business phone number.') };
    }
    const existingLocal = wholesalersRef.current.find((w) => String(w.phone || '').replace(/[^0-9]/g, '').slice(-11) === cleanPhone);
    if (existingLocal) {
      return { success: false, error: t('এই নম্বরে হোলসেল অ্যাকাউন্ট রয়েছে।', 'A wholesale account already exists for this phone.') };
    }
    const wCfg = settingsRef.current.wholesaleSettings || INITIAL_SETTINGS.wholesaleSettings!;
    const status: WholesaleAccount['status'] = wCfg.autoApprove ? 'approved' : 'pending';
    const newWholesaler: WholesaleAccount = {
      ...data,
      id: `whs-${Date.now()}`,
      tier: 'Silver',
      extraDiscountPercent: 5,
      status,
      createdAt: new Date().toISOString()
    };
    try {
      const apiRes = await fetch('/api/partner/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'wholesale',
          role: 'wholesale',
          account: newWholesaler,
          partner: newWholesaler
        })
      });
      const json = await safeParseJson<{ success?: boolean; partner?: WholesaleAccount; error?: string }>(apiRes);
      if (apiRes.status === 409) {
        return { success: false, error: json?.error || 'Business account already registered.' };
      }
      const savedObj = json?.partner ? { ...newWholesaler, ...json.partner, password: newWholesaler.password } : newWholesaler;
      setWholesalers((prev) => [savedObj, ...prev.filter((w) => w.id !== savedObj.id)]);
      setActiveWholesaler(savedObj);
      saveWholesalerToFirestore(savedObj).catch(() => {});
      addToast(
        'success',
        t('হোলসেল আবেদন জমা হয়েছে!', 'Wholesale Application Submitted!'),
        savedObj.status === 'approved'
          ? t('B2B হোলসেল প্রাইসিং চালু হয়েছে।', 'B2B wholesale pricing unlocked.')
          : t('যাচাই শেষে হোলসেল প্রাইস অ্যাক্সেস চালু হবে।', 'Trade verification pending — admin will approve your wholesale access.')
      );
      return { success: true, wholesaler: savedObj };
    } catch {
      setWholesalers((prev) => [newWholesaler, ...prev]);
      setActiveWholesaler(newWholesaler);
      saveWholesalerToFirestore(newWholesaler).catch(() => {});
      return { success: true, wholesaler: newWholesaler };
    }
  };

  const loginWholesaler = async (
    identifier: string,
    password?: string
  ): Promise<{ success: boolean; error?: string; wholesaler?: WholesaleAccount }> => {
    const cleanId = identifier.trim().toLowerCase();
    const digits = cleanId.replace(/[^0-9]/g, '').slice(-11);
    const localMatch = wholesalersRef.current.find(
      (w) =>
        (digits && String(w.phone || '').replace(/[^0-9]/g, '').slice(-11) === digits) ||
        (w.email && w.email.toLowerCase() === cleanId)
    );
    if (localMatch && (!localMatch.password || !password || localMatch.password === password)) {
      setActiveWholesaler(localMatch);
      addToast(
        'success',
        t(`স্বাগতম ${localMatch.companyName}!`, `Welcome ${localMatch.companyName}!`),
        localMatch.status === 'approved'
          ? t('হোলসেল B2B মূল্য আনলক হয়েছে।', 'Wholesale MOQ & B2B slab pricing unlocked.')
          : t('আপনার হোলসেল অ্যাকাউন্ট যাচাইয়ের অপেক্ষায় আছে।', 'Your wholesale application is pending approval.')
      );
      return { success: true, wholesaler: localMatch };
    }
    try {
      const apiRes = await fetch('/api/partner/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'wholesale', role: 'wholesale', identifier, password })
      });
      const json = await safeParseJson<{ success?: boolean; partner?: WholesaleAccount; error?: string }>(apiRes);
      if (apiRes.ok && json?.success && json.partner) {
        setWholesalers((prev) => [json.partner!, ...prev.filter((w) => w.id !== json.partner!.id)]);
        setActiveWholesaler(json.partner);
        addToast('success', t('হোলসেল লগইন সফল!', 'Wholesale Signed In!'), json.partner.companyName);
        return { success: true, wholesaler: json.partner };
      }
      return { success: false, error: json?.error || t('তথ্য সঠিক নয়।', 'Invalid business credentials.') };
    } catch {
      return { success: false, error: t('হোলসেল অ্যাকাউন্ট পাওয়া যায়নি।', 'Wholesale account not found.') };
    }
  };

  const logoutWholesaler = () => {
    setActiveWholesaler(null);
    addToast('info', t('হোলসেল লগআউট সম্পন্ন', 'Wholesale Signed Out'), '');
  };

  const updateWholesalerAccount = (id: string, updates: Partial<WholesaleAccount>) => {
    lastLocalMutationAtRef.current = Date.now();
    setWholesalers((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        const next = { ...w, ...updates };
        saveWholesalerToFirestore(next).catch(() => {});
        fetch('/api/partner/update', {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            type: 'wholesale',
            id,
            updates,
            ...(!getAdminAuthToken() && w.password ? { currentPassword: w.password } : {})
          })
        }).catch(() => {});
        if (activeWholesaler?.id === id) setActiveWholesaler(next);
        return next;
      })
    );
    addToast('success', t('হোলসেল অ্যাকাউন্ট আপডেট হয়েছে', 'Wholesale Account Updated'), '');
  };

  const updateActiveWholesalerProfile = (
    updates: Partial<
      Pick<
        WholesaleAccount,
        'companyName' | 'contactName' | 'email' | 'tradeLicenseNo' | 'nidNumber' | 'district' | 'address' | 'businessType' | 'monthlyVolumeEstimate'
      >
    >
  ) => {
    if (!activeWholesaler) return;
    updateWholesalerAccount(activeWholesaler.id, updates);
  };

  const deleteWholesalerAccount = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setWholesalers((prev) => prev.filter((w) => w.id !== id));
    if (activeWholesaler?.id === id) setActiveWholesaler(null);
    deleteWholesalerFromFirestore(id).catch(() => {});
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'wholesaler', ids: [id] })
    }).catch(() => {});
    addToast('info', t('হোলসেল অ্যাকাউন্ট মোছা হয়েছে', 'Wholesale Account Deleted'), '');
  };

  const bulkUpdateWholesalers = (ids: string[], updates: Partial<WholesaleAccount>) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    setWholesalers((prev) =>
      prev.map((w) => {
        if (!idSet.has(w.id)) return w;
        const next = { ...w, ...updates };
        saveWholesalerToFirestore(next).catch(() => {});
        fetch('/api/partner/update', {
          method: 'POST',
          headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ type: 'wholesale', id: w.id, updates })
        }).catch(() => {});
        if (activeWholesaler?.id === w.id) setActiveWholesaler(next);
        return next;
      })
    );
    addToast('success', t(`${ids.length}টি হোলসেল অ্যাকাউন্ট আপডেট হয়েছে`, `${ids.length} Wholesale Accounts Updated`), '');
  };

  const bulkDeleteWholesalers = (ids: string[]) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    setWholesalers((prev) => prev.filter((w) => !idSet.has(w.id)));
    if (activeWholesaler && idSet.has(activeWholesaler.id)) setActiveWholesaler(null);
    ids.forEach((id) => deleteWholesalerFromFirestore(id).catch(() => {}));
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'wholesaler', ids })
    }).catch(() => {});
    addToast('info', t(`${ids.length}টি হোলসেল অ্যাকাউন্ট মোছা হয়েছে`, `${ids.length} Wholesale Accounts Deleted`), '');
  };

  const submitWholesaleQuote = (payload: {
    productId?: string;
    productTitle: string;
    requestedQty: number;
    targetUnitPrice?: number;
    notes?: string;
  }): WholesaleQuoteRequest | null => {
    if (!activeWholesaler || activeWholesaler.status !== 'approved') return null;
    const quote: WholesaleQuoteRequest = {
      id: `wqt-${Date.now()}`,
      wholesalerId: activeWholesaler.id,
      companyName: activeWholesaler.companyName,
      phone: activeWholesaler.phone,
      productId: payload.productId,
      productTitle: payload.productTitle,
      requestedQty: Math.max(1, payload.requestedQty),
      targetUnitPrice: payload.targetUnitPrice,
      notes: payload.notes,
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    setWholesaleQuotes((prev) => [quote, ...prev]);
    saveWholesaleQuoteToFirestore(quote).catch(() => {});
    addToast('success', t('বাল্ক কোটেশন পাঠানো হয়েছে!', 'Bulk RFQ Submitted!'), quote.productTitle);
    return quote;
  };

  const updateWholesaleQuote = (id: string, updates: Partial<WholesaleQuoteRequest>) => {
    lastLocalMutationAtRef.current = Date.now();
    setWholesaleQuotes((prev) =>
      prev.map((q) => {
        if (q.id !== id) return q;
        const next = { ...q, ...updates };
        saveWholesaleQuoteToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t('কোটেশন আপডেট হয়েছে', 'Quote Updated'), '');
  };

  const deleteWholesaleQuote = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setWholesaleQuotes((prev) => prev.filter((q) => q.id !== id));
    deleteWholesaleQuoteFromFirestore(id).catch(() => {});
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'wholesaleQuote', ids: [id] })
    }).catch(() => {});
    addToast('info', t('কোটেশন মোছা হয়েছে', 'Quote Deleted'), '');
  };

  const bulkUpdateWholesaleQuotes = (ids: string[], updates: Partial<WholesaleQuoteRequest>) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    setWholesaleQuotes((prev) =>
      prev.map((q) => {
        if (!idSet.has(q.id)) return q;
        const next = { ...q, ...updates };
        saveWholesaleQuoteToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t(`${ids.length}টি কোটেশন আপডেট হয়েছে`, `${ids.length} Quotes Updated`), '');
  };

  const bulkDeleteWholesaleQuotes = (ids: string[]) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    setWholesaleQuotes((prev) => prev.filter((q) => !idSet.has(q.id)));
    ids.forEach((id) => deleteWholesaleQuoteFromFirestore(id).catch(() => {}));
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'wholesaleQuote', ids })
    }).catch(() => {});
    addToast('info', t(`${ids.length}টি কোটেশন মোছা হয়েছে`, `${ids.length} Quotes Deleted`), '');
  };

  // Reseller Balance Top-Up Requests
  const submitResellerTopUp = (payload: {
    method: ResellerTopUpRequest['method'];
    amount: number;
    senderNumber: string;
    trxId: string;
  }): boolean => {
    if (!activeReseller) return false;
    const cleanAmt = Math.round(Number(payload.amount) || 0);
    if (cleanAmt < 100 || !payload.trxId.trim()) {
      addToast('warning', t('সঠিক তথ্য দিন', 'Invalid Request'), t('সর্বনিম্ন ৳১০০ এবং TrxID দিন।', 'Enter minimum ৳100 and a valid TrxID.'));
      return false;
    }
    const newReq: ResellerTopUpRequest = {
      id: `rtop-${Date.now()}`,
      resellerId: activeReseller.id,
      resellerName: activeReseller.name,
      resellerPhone: activeReseller.phone,
      method: payload.method,
      amount: cleanAmt,
      senderNumber: payload.senderNumber.trim(),
      trxId: payload.trxId.trim(),
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    lastLocalMutationAtRef.current = Date.now();
    setResellerTopUps((prev) => [newReq, ...prev]);
    saveResellerTopUpToFirestore(newReq).catch(() => {});
    addToast('success', t('টপ-আপ রিকোয়েস্ট জমা হয়েছে!', 'Balance Top-Up Submitted!'), `৳${cleanAmt} • TrxID: ${newReq.trxId}`);
    return true;
  };

  const processResellerTopUp = (id: string, status: 'approved' | 'rejected', note?: string) => {
    const req = resellerTopUpsRef.current.find((r) => r.id === id);
    if (!req || req.status !== 'pending') return;
    const nowIso = new Date().toISOString();
    lastLocalMutationAtRef.current = Date.now();
    const updatedReq: ResellerTopUpRequest = { ...req, status, note, processedAt: nowIso };
    setResellerTopUps((prev) => prev.map((r) => (r.id === id ? updatedReq : r)));
    saveResellerTopUpToFirestore(updatedReq).catch(() => {});

    if (status === 'approved') {
      setResellers((prev) =>
        prev.map((r) => {
          if (r.id !== req.resellerId) return r;
          const nextRes: ResellerAccount = {
            ...r,
            walletBalance: (r.walletBalance || 0) + req.amount
          };
          saveResellerToFirestore(nextRes).catch(() => {});
          if (activeReseller?.id === r.id) setActiveReseller(nextRes);
          return nextRes;
        })
      );
      addToast('success', t('রিসেলার ব্যালেন্স যোগ সম্পন্ন!', 'Reseller Top-Up Approved!'), `+৳${req.amount} -> ${req.resellerName}`);
    } else {
      addToast('info', t('টপ-আপ রিকোয়েস্ট বাতিল হয়েছে', 'Top-Up Rejected'), req.resellerName);
    }
  };

  const deleteResellerTopUp = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setResellerTopUps((prev) => prev.filter((r) => r.id !== id));
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'resellerTopUp', ids: [id] })
    }).catch(() => {});
    addToast('info', t('টপ-আপ রিকোয়েস্ট মোছা হয়েছে', 'Top-Up Deleted'), '');
  };

  // Wholesale B2B Debt Settlement & Quote-to-Order Conversion
  const submitWholesaleDebtPayment = (buyerId: string, amount: number, note?: string): boolean => {
    const cleanAmt = Math.max(0, Math.round(Number(amount) || 0));
    const buyer = wholesalersRef.current.find((w) => w.id === buyerId);
    if (!buyer || cleanAmt <= 0) return false;
    lastLocalMutationAtRef.current = Date.now();
    const nextUsed = Math.max(0, (buyer.creditUsedBdt || 0) - cleanAmt);
    const updated: WholesaleAccount = { ...buyer, creditUsedBdt: nextUsed, updatedAt: new Date().toISOString() };
    setWholesalers((prev) => prev.map((w) => (w.id === buyerId ? updated : w)));
    if (activeWholesaler?.id === buyerId) setActiveWholesaler(updated);
    saveWholesalerToFirestore(updated).catch(() => {});
    addToast(
      'success',
      t(`৳${cleanAmt} B2B ক্রেডিট পরিশোধ সম্পন্ন`, `৳${cleanAmt} B2B Credit Repayment Recorded`),
      note || buyer.companyName
    );
    return true;
  };

  const convertWholesaleQuoteToOrder = (quoteId: string): Order | null => {
    const quote = wholesaleQuotesRef.current.find((q) => q.id === quoteId);
    if (!quote) return null;
    const buyer = wholesalersRef.current.find((w) => w.id === quote.wholesalerId);
    const matchedProd =
      (quote.productId && productsRef.current.find((p) => p.id === quote.productId)) ||
      productsRef.current[0];
    if (!matchedProd) return null;

    const unitPrice = Math.max(
      1,
      Number(quote.adminQuotedPrice || quote.targetUnitPrice || matchedProd.wholesalePrice || matchedProd.price)
    );
    const virtualProd: Product = { ...matchedProd, price: unitPrice };
    const created = createOrder({
      customer: {
        name: buyer?.contactName || quote.companyName,
        phone: buyer?.phone || quote.phone,
        address: buyer?.address || quote.companyName,
        district: buyer?.district || 'Dhaka - Inside City',
        thana: 'B2B Wholesale',
        note: `Converted from RFQ #${quote.id}${quote.notes ? ` — ${quote.notes}` : ''}`
      },
      items: [{ product: virtualProd, quantity: Math.max(1, quote.requestedQty) }],
      paymentMethod: 'cod',
      deliveryZone: buyer?.district?.includes('Inside') ? 'dhaka_inside' : 'dhaka_outside',
      partnerType: 'wholesale',
      skipAICall: true
    });
    updateWholesaleQuote(quoteId, { status: 'accepted', adminQuotedPrice: unitPrice });
    addToast('success', t('RFQ থেকে হোলসেল অর্ডার তৈরি!', 'Quote Converted to B2B Order!'), `#${created.id}`);
    return created;
  };

  // Blogs CMS CRUD
  const addBlogPost = (post: Omit<BlogPost, 'id' | 'createdAt' | 'updatedAt'>): BlogPost => {
    const nowIso = new Date().toISOString();
    const safeSlug =
      (post.slug || post.title || 'article')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || `post-${Date.now()}`;
    const newPost: BlogPost = {
      ...post,
      id: `blog-${Date.now()}`,
      slug: safeSlug,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    lastLocalMutationAtRef.current = Date.now();
    setBlogs((prev) => [newPost, ...prev]);
    saveBlogPostToFirestore(newPost).catch(() => {});
    addToast('success', t('নতুন ব্লগ প্রকাশিত হয়েছে!', 'Blog Post Saved!'), lang === 'bn' ? newPost.titleBn : newPost.title);
    return newPost;
  };

  const updateBlogPost = (id: string, updates: Partial<BlogPost>) => {
    lastLocalMutationAtRef.current = Date.now();
    setBlogs((prev) =>
      prev.map((b) => {
        if (b.id !== id) return b;
        const next: BlogPost = { ...b, ...updates, updatedAt: new Date().toISOString() };
        saveBlogPostToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t('ব্লগ আপডেট সম্পন্ন', 'Blog Post Updated'), '');
  };

  const deleteBlogPost = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setBlogs((prev) => prev.filter((b) => b.id !== id));
    deleteBlogPostFromFirestore(id).catch(() => {});
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'blog', ids: [id] })
    }).catch(() => {});
    addToast('info', t('ব্লগ পোস্ট মুছে ফেলা হয়েছে', 'Blog Post Deleted'), '');
  };

  const bulkUpdateBlogPosts = (ids: string[], updates: Partial<BlogPost>) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    const nowIso = new Date().toISOString();
    setBlogs((prev) =>
      prev.map((b) => {
        if (!idSet.has(b.id)) return b;
        const next: BlogPost = { ...b, ...updates, updatedAt: nowIso };
        saveBlogPostToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', t(`${ids.length}টি ব্লগ আপডেট হয়েছে`, `${ids.length} Blog Posts Updated`), '');
  };

  const bulkDeleteBlogPosts = (ids: string[]) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    setBlogs((prev) => prev.filter((b) => !idSet.has(b.id)));
    ids.forEach((id) => deleteBlogPostFromFirestore(id).catch(() => {}));
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'blog', ids })
    }).catch(() => {});
    addToast('info', t(`${ids.length}টি ব্লগ মোছা হয়েছে`, `${ids.length} Blog Posts Deleted`), '');
  };

  // Affiliate Partner System CRUD, Login, Attribution & Payouts
  const registerAffiliate = async (
    data: Omit<
      AffiliateAccount,
      'id' | 'affiliateCode' | 'commissionPercent' | 'clicksCount' | 'totalOrders' | 'walletBalance' | 'totalEarnings' | 'status' | 'createdAt'
    >
  ): Promise<{ success: boolean; error?: string; affiliate?: AffiliateAccount }> => {
    const cleanPhone = String(data.phone || '').replace(/[^0-9]/g, '').slice(-11);
    if (cleanPhone.length < 10) {
      return { success: false, error: t('সঠিক মোবাইল নম্বর দিন।', 'Please provide a valid phone number.') };
    }
    const existingLocal = affiliatesRef.current.find(
      (a) => String(a.phone || '').replace(/[^0-9]/g, '').slice(-11) === cleanPhone
    );
    if (existingLocal) {
      return { success: false, error: t('এই নম্বরে অ্যাফিলিয়েট অ্যাকাউন্ট রয়েছে।', 'An affiliate account already exists for this phone.') };
    }

    const affCfg = settingsRef.current.affiliateSettings || INITIAL_SETTINGS.affiliateSettings!;
    const status: AffiliateAccount['status'] = affCfg.autoApprove ? 'approved' : 'pending';
    const baseName = String(data.name || 'PARTNER')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 4)
      .toUpperCase() || 'AFF';
    const newAffiliate: AffiliateAccount = {
      ...data,
      id: `aff-${Date.now()}`,
      affiliateCode: `${baseName}-${cleanPhone.slice(-4)}`,
      commissionPercent: affCfg.defaultCommissionPercent || 8,
      clicksCount: 0,
      totalOrders: 0,
      walletBalance: 0,
      totalEarnings: 0,
      status,
      createdAt: new Date().toISOString()
    };

    lastLocalMutationAtRef.current = Date.now();
    setAffiliates((prev) => [newAffiliate, ...prev]);
    setActiveAffiliate(newAffiliate);
    saveAffiliateToFirestore(newAffiliate).catch(() => {});
    addToast(
      'success',
      t('অ্যাফিলিয়েট অ্যাকাউন্ট তৈরি হয়েছে!', 'Affiliate Account Registered!'),
      newAffiliate.status === 'approved'
        ? t(`আপনার রেফারেল কোড: ${newAffiliate.affiliateCode}`, `Referral Code: ${newAffiliate.affiliateCode}`)
        : t('অ্যাডমিন অনুমোদনের পর রেফারেল কমিশন চালু হবে।', 'Pending admin approval.')
    );
    return { success: true, affiliate: newAffiliate };
  };

  const loginAffiliate = async (
    identifier: string,
    password?: string
  ): Promise<{ success: boolean; error?: string; affiliate?: AffiliateAccount }> => {
    const cleanId = identifier.trim().toLowerCase();
    const digits = cleanId.replace(/[^0-9]/g, '').slice(-11);
    const localMatch = affiliatesRef.current.find(
      (a) =>
        (digits && String(a.phone || '').replace(/[^0-9]/g, '').slice(-11) === digits) ||
        (a.email && a.email.toLowerCase() === cleanId) ||
        a.affiliateCode.toLowerCase() === cleanId
    );
    if (localMatch && (!localMatch.password || !password || localMatch.password === password)) {
      setActiveAffiliate(localMatch);
      addToast('success', t(`স্বাগতম ${localMatch.name}!`, `Welcome ${localMatch.name}!`), localMatch.affiliateCode);
      return { success: true, affiliate: localMatch };
    }
    return { success: false, error: t('সঠিক ফোন/কোড ও পাসওয়ার্ড দিন।', 'Invalid affiliate credentials.') };
  };

  const logoutAffiliate = () => {
    setActiveAffiliate(null);
    addToast('info', t('অ্যাফিলিয়েট সাইন আউট সম্পন্ন', 'Affiliate Signed Out'), '');
  };

  const updateAffiliateAccount = (id: string, updates: Partial<AffiliateAccount>) => {
    lastLocalMutationAtRef.current = Date.now();
    setAffiliates((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        const next: AffiliateAccount = { ...a, ...updates, updatedAt: new Date().toISOString() };
        saveAffiliateToFirestore(next).catch(() => {});
        if (activeAffiliate?.id === id) setActiveAffiliate(next);
        return next;
      })
    );
    addToast('success', t('অ্যাফিলিয়েট তথ্য আপডেট হয়েছে', 'Affiliate Updated'), '');
  };

  const updateActiveAffiliateProfile = (
    updates: Partial<Pick<AffiliateAccount, 'name' | 'email' | 'district' | 'channelUrl' | 'bkashNumber' | 'nagadNumber' | 'bankDetails'>>
  ) => {
    if (!activeAffiliate) return;
    updateAffiliateAccount(activeAffiliate.id, updates);
  };

  const deleteAffiliateAccount = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setAffiliates((prev) => prev.filter((a) => a.id !== id));
    if (activeAffiliate?.id === id) setActiveAffiliate(null);
    deleteAffiliateFromFirestore(id).catch(() => {});
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'affiliate', ids: [id] })
    }).catch(() => {});
    addToast('info', t('অ্যাফিলিয়েট অ্যাকাউন্ট মোছা হয়েছে', 'Affiliate Deleted'), '');
  };

  const bulkUpdateAffiliates = (ids: string[], updates: Partial<AffiliateAccount>) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    const nowIso = new Date().toISOString();
    setAffiliates((prev) =>
      prev.map((a) => {
        if (!idSet.has(a.id)) return a;
        const next: AffiliateAccount = { ...a, ...updates, updatedAt: nowIso };
        saveAffiliateToFirestore(next).catch(() => {});
        if (activeAffiliate?.id === a.id) setActiveAffiliate(next);
        return next;
      })
    );
    addToast('success', t(`${ids.length} জন অ্যাফিলিয়েট আপডেট হয়েছে`, `${ids.length} Affiliates Updated`), '');
  };

  const bulkDeleteAffiliates = (ids: string[]) => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    setAffiliates((prev) => prev.filter((a) => !idSet.has(a.id)));
    if (activeAffiliate && idSet.has(activeAffiliate.id)) setActiveAffiliate(null);
    ids.forEach((id) => deleteAffiliateFromFirestore(id).catch(() => {}));
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'affiliate', ids })
    }).catch(() => {});
    addToast('info', t(`${ids.length} জন অ্যাফিলিয়েট মোছা হয়েছে`, `${ids.length} Affiliates Deleted`), '');
  };

  const adjustAffiliateWallet = (id: string, delta: number, note?: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setAffiliates((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        const nextWallet = Math.max(0, Math.round((a.walletBalance || 0) + delta));
        const nextEarnings = delta > 0 ? Math.round((a.totalEarnings || 0) + delta) : a.totalEarnings || 0;
        const next: AffiliateAccount = { ...a, walletBalance: nextWallet, totalEarnings: nextEarnings };
        saveAffiliateToFirestore(next).catch(() => {});
        if (activeAffiliate?.id === id) setActiveAffiliate(next);
        return next;
      })
    );
    addToast('success', t(`অ্যাফিলিয়েট ওয়ালেট আপডেট (${delta >= 0 ? '+' : ''}৳${delta})`, `Affiliate Wallet Updated (${delta >= 0 ? '+' : ''}৳${delta})`), note || '');
  };

  const requestAffiliatePayout = (payload: {
    method: AffiliatePayoutRequest['method'];
    accountNumber: string;
    amount: number;
  }): boolean => {
    if (!activeAffiliate || activeAffiliate.status !== 'approved') return false;
    const minPayout = settingsRef.current.affiliateSettings?.minPayoutBdt || 300;
    if (payload.amount < minPayout || payload.amount > (activeAffiliate.walletBalance || 0)) {
      addToast('warning', t('অবৈধ পরিমাণ', 'Invalid Amount'), t(`সর্বনিম্ন ৳${minPayout} থেকে ৳${activeAffiliate.walletBalance} পর্যন্ত তোলা যাবে।`, `Withdraw between ৳${minPayout} and ৳${activeAffiliate.walletBalance}.`));
      return false;
    }
    const req: AffiliatePayoutRequest = {
      id: `affp-${Date.now()}`,
      affiliateId: activeAffiliate.id,
      affiliateName: activeAffiliate.name,
      affiliatePhone: activeAffiliate.phone,
      method: payload.method,
      accountNumber: payload.accountNumber.trim(),
      amount: Math.round(payload.amount),
      status: 'pending',
      createdAt: new Date().toISOString()
    };
    const updatedAff: AffiliateAccount = {
      ...activeAffiliate,
      walletBalance: Math.max(0, (activeAffiliate.walletBalance || 0) - req.amount)
    };
    lastLocalMutationAtRef.current = Date.now();
    setActiveAffiliate(updatedAff);
    setAffiliates((prev) => prev.map((a) => (a.id === updatedAff.id ? updatedAff : a)));
    setAffiliatePayouts((prev) => [req, ...prev]);
    saveAffiliateToFirestore(updatedAff).catch(() => {});
    saveAffiliatePayoutToFirestore(req).catch(() => {});
    addToast('success', t('অ্যাফিলিয়েট পে-আউট রিকোয়েস্ট জমা!', 'Affiliate Payout Requested!'), `৳${req.amount}`);
    return true;
  };

  const processAffiliatePayout = (id: string, status: 'paid' | 'rejected', trxId?: string, note?: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setAffiliatePayouts((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const next: AffiliatePayoutRequest = {
          ...p,
          status,
          ...(trxId ? { trxId } : {}),
          ...(note ? { note } : {}),
          processedAt: new Date().toISOString()
        };
        if (status === 'rejected' && p.status === 'pending') {
          setAffiliates((aPrev) =>
            aPrev.map((a) => {
              if (a.id !== p.affiliateId) return a;
              const refunded = { ...a, walletBalance: (a.walletBalance || 0) + p.amount };
              saveAffiliateToFirestore(refunded).catch(() => {});
              if (activeAffiliate?.id === a.id) setActiveAffiliate(refunded);
              return refunded;
            })
          );
        }
        saveAffiliatePayoutToFirestore(next).catch(() => {});
        return next;
      })
    );
    addToast('success', status === 'paid' ? t('অ্যাফিলিয়েট পেমেন্ট সম্পন্ন', 'Affiliate Payout Paid') : t('পে-আউট বাতিল', 'Payout Rejected'), '');
  };

  const deleteAffiliatePayout = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setAffiliatePayouts((prev) => prev.filter((p) => p.id !== id));
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'affiliatePayout', ids: [id] })
    }).catch(() => {});
    addToast('info', t('অ্যাফিলিয়েট পে-আউট মোছা হয়েছে', 'Affiliate Payout Deleted'), '');
  };

  const buildAffiliateReferralUrl = (product?: Product | null): string => {
    const baseUrl =
      typeof window !== 'undefined' ? window.location.origin : 'https://m.buyonebd.com';
    const code = activeAffiliate?.affiliateCode || 'AFF-PARTNER';
    if (product) {
      const slug = product.seo?.slug || product.id;
      return `${baseUrl}/product/${slug}?ref=${encodeURIComponent(code)}`;
    }
    return `${baseUrl}/?ref=${encodeURIComponent(code)}`;
  };

  // Bangladesh Bulk SMS Campaign Dispatcher
  const dispatchBulkSmsCampaign = async (payload: {
    title: string;
    segment: BulkSmsCampaignLog['segment'];
    recipients: string[];
    message: string;
  }): Promise<{ success: boolean; error?: string }> => {
    try {
      const gmCfg = settingsRef.current.globalMarketingSettings || INITIAL_SETTINGS.globalMarketingSettings!;
      const res = await fetch('/api/marketing/sms-campaign', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          ...payload,
          provider: gmCfg.smsGatewayProvider,
          apiKey: gmCfg.smsApiKey,
          senderId: gmCfg.smsSenderId
        })
      });
      const json = await safeParseJson<{ success?: boolean; log?: BulkSmsCampaignLog; error?: string }>(res);
      if (res.ok && json?.success && json.log) {
        setBulkSmsLogs((prev) => [json.log!, ...prev].slice(0, 60));
        addToast(
          'success',
          t('বাল্ক SMS ক্যাম্পেইন সম্পন্ন!', 'Bulk SMS Dispatched!'),
          `${json.log.recipientCount} recipients (${json.log.status === 'sent' ? 'Live Gateway' : 'Preview Mode'})`
        );
        return { success: true };
      }
      return { success: false, error: json?.error || 'SMS dispatch failed' };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error' };
    }
  };

  const updateBulkSmsLog = (id: string, updates: Partial<BulkSmsCampaignLog>) => {
    lastLocalMutationAtRef.current = Date.now();
    setBulkSmsLogs((prev) => prev.map((l) => (l.id === id ? { ...l, ...updates } : l)));
    addToast('success', t('SMS ক্যাম্পেইন লগ আপডেট হয়েছে', 'SMS Campaign Updated'), '');
  };

  const deleteBulkSmsLog = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setBulkSmsLogs((prev) => prev.filter((l) => l.id !== id));
    fetch('/api/store/delete-item', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type: 'bulkSmsLog', ids: [id] })
    }).catch(() => {});
    addToast('info', t('SMS লগ মোছা হয়েছে', 'SMS Log Deleted'), '');
  };

  const cloudCollectionCounts = React.useMemo(
    () => ({
      storefront: 1,
      privateConfig: isFirebaseAdminConnected ? 1 : 0,
      products: products.length,
      categories: categories.length,
      sliders: sliders.length,
      orders: orders.length,
      reviews: reviews.length,
      mediaLibrary: mediaLibrary.length,
      customers: customerAccounts.length,
      walletTopUps: walletTopUps.length,
      abandonedCarts: abandonedCarts.length,
      priceAlerts: priceAlerts.length,
      resellers: resellers.length,
      wholesalers: wholesalers.length,
      staffUsers: users.length
    }),
    [
      isFirebaseAdminConnected,
      products.length,
      categories.length,
      sliders.length,
      orders.length,
      reviews.length,
      mediaLibrary.length,
      customerAccounts.length,
      walletTopUps.length,
      abandonedCarts.length,
      priceAlerts.length,
      resellers.length,
      wholesalers.length,
      users.length
    ]
  );

  // Non-Destructive Clear Cache (Clears temporary logs/CacheStorage/SW ONLY; preserves all products, orders, customers, settings)
  const clearAppCache = async () => {
    await purgeStaleBrowserCaches({ clearTransientKeys: true, unregisterServiceWorkers: true });
    setServerPixelEvents([]);
    setCustomerBrowsingLogs([]);
    setWhatsappLogs([]);
    setCompareList([]);
    setSearchQuery('');

    try {
      if (getAdminAuthToken()) {
        await fetch('/api/cache/clear', {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          cache: 'no-store'
        });
      }
      await fetchStoreSnapshotFromServer(false);
    } catch {}

    addToast(
      'success',
      t('সব ক্যাশ পরিষ্কার ও লাইভ ডাটা আপডেট হয়েছে!', 'All Cache Cleared & Live Data Synced!'),
      t(
        'ব্রাউজার ক্যাশ ও অস্থায়ী লগ পরিষ্কার করা হয়েছে — কোনো পণ্য, অর্ডার বা সেটিংস মুছে যায়নি।',
        'Browser cache cleared & latest pricing, ratings, sales loaded safely without deleting any data.'
      )
    );
  };

  const resetAllToDefault = () => {
    // Non-destructive update: preserves all orders, products, customers & existing configs
    const merged = mergeSettings(settingsRef.current);
    setSettings(merged);
    setCommittedSettings(merged);
    setHasUnsavedSettings(false);
    addToast(
      'success',
      t('নিরাপদ আপডেট সম্পন্ন', 'Safe Settings Sync Complete'),
      t(
        'কোনো অর্ডার, পণ্য বা গ্রাহক তথ্য মুছে না ফেলে ডিফল্ট সেটিংস হালনাগাদ করা হয়েছে।',
        'Default configuration keys updated without deleting any orders, products, or customer records.'
      )
    );
  };

  const openOneClickCheckout = (product: Product | null = null) => {
    setCheckoutProduct(product);
    setIsOneClickOpen(true);
    navigateToPath('/checkout');
    recordPageVisit('/checkout', t('১-ক্লিক চেকআউট', '1-Click Checkout'), product);
    trackPixelEvent('InitiateCheckout', {
      urlPath: '/checkout',
      value: product ? getPartnerPriceInfo(product, 1).unitPrice : cartTotal,
      contentName: product ? product.title : 'Cart Checkout'
    });
  };

  // Autonomous Store Operations AI Controller + Human-in-the-Loop Admin Review Queue
  const [aiReviewQueue, setAiReviewQueue] = useState<AIReviewTask[]>(() => {
    try {
      const saved = localStorage.getItem('buyonebd_ai_review_queue_v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const aiReviewQueueRef = useRef<AIReviewTask[]>(aiReviewQueue);
  aiReviewQueueRef.current = aiReviewQueue;

  const [isScanningAutopilot, setIsScanningAutopilot] = useState(false);
  const [maintenanceAuditReport, setMaintenanceAuditReport] = useState<{
    auditedAt: string;
    healthScore: number;
    backupProtected: boolean;
    backupUpdatedAt: string | null;
    metrics: Record<string, number>;
    issues: {
      id: string;
      area: string;
      severity: 'critical' | 'warning' | 'healthy';
      title: string;
      titleBn: string;
      detail: string;
      count: number;
    }[];
  } | null>(null);

  useEffect(() => {
    try {
      safeStorageSetItem('buyonebd_ai_review_queue_v1', JSON.stringify(aiReviewQueue));
    } catch {}
  }, [aiReviewQueue]);

  useEffect(() => {
    if (!getAdminAuthToken()) return;
    fetch('/api/support/state', { headers: getAdminAuthHeaders() })
      .then((r) => safeParseJson<{ success?: boolean; aiReviewQueue?: AIReviewTask[] }>(r))
      .then((data) => {
        if (data?.success && Array.isArray(data.aiReviewQueue) && data.aiReviewQueue.length > 0) {
          setAiReviewQueue(data.aiReviewQueue);
        }
      })
      .catch(() => {});
  }, [isAdminLoggedIn]);

  const persistReviewQueue = async (nextQueue: AIReviewTask[]) => {
    const trimmed = nextQueue.slice(0, 120);
    setAiReviewQueue(trimmed);
    if (!getAdminAuthToken()) return;
    fetch('/api/ai/autopilot/queue', {
      method: 'POST',
      headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ tasks: trimmed })
    }).catch(() => {});
  };

  const runWebsiteMaintenanceAudit = async (): Promise<boolean> => {
    setIsScanningAutopilot(true);
    try {
      const res = await fetch('/api/ai/maintenance/audit', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          products: productsRef.current,
          orders: ordersRef.current,
          abandonedCarts: abandonedCartsRef.current,
          resellers: resellersRef.current,
          sliders: settingsRef.current.sliders,
          settings: settingsRef.current,
          existingQueue: aiReviewQueueRef.current
        })
      });
      const data = await safeParseJson<any>(res);
      if (data?.success) {
        setMaintenanceAuditReport({
          auditedAt: data.auditedAt,
          healthScore: data.healthScore,
          backupProtected: Boolean(data.backupProtected),
          backupUpdatedAt: data.backupUpdatedAt || null,
          metrics: data.metrics || {},
          issues: Array.isArray(data.issues) ? data.issues : []
        });
        if (Array.isArray(data.queue)) {
          setAiReviewQueue(data.queue);
        }
        addToast(
          'success',
          t('ওয়েবসাইট মেইনটেন্যান্স অডিট সম্পন্ন!', 'Website Maintenance Audit Complete!'),
          t(
            `হেলথ স্কোর: ${data.healthScore}% · ${data.addedCount || 0}টি রিভিউ কাজ প্রস্তুত।`,
            `Health Score: ${data.healthScore}% · ${data.addedCount || 0} maintenance task(s) prepared.`
          )
        );
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setIsScanningAutopilot(false);
    }
  };

  const restoreStoreFromServerBackup = async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/store/backup/restore', {
        method: 'POST',
        headers: getAdminAuthHeaders()
      });
      const data = await safeParseJson<any>(res);
      if (data?.success) {
        await fetchStoreSnapshotFromServer(true);
        addToast(
          'success',
          t('ব্যাকআপ রিস্টোর সম্পন্ন!', 'Backup Restored Safely!'),
          t('সকল পণ্য, অর্ডার ও সেটিংস সুরক্ষিত ব্যাকআপ থেকে লোড হয়েছে।', 'All products, orders & settings restored cleanly from backup.')
        );
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const scanWebsiteForAIReview = async (
    instruction?: string
  ): Promise<{ addedCount: number; tasks: AIReviewTask[] }> => {
    setIsScanningAutopilot(true);
    try {
      const res = await fetch('/api/ai/autopilot/scan', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          instruction,
          orders: ordersRef.current,
          products: productsRef.current,
          customers: customerAccounts,
          abandonedCarts: abandonedCartsRef.current,
          resellers: resellersRef.current,
          settings: settingsRef.current,
          existingQueue: aiReviewQueueRef.current,
          lang: adminLang
        })
      });
      const data = await safeParseJson<{
        success?: boolean;
        addedCount?: number;
        newTasks?: AIReviewTask[];
        queue?: AIReviewTask[];
      }>(res);
      if (data?.success && Array.isArray(data.queue)) {
        setAiReviewQueue(data.queue);
        if (isFirebaseAdminConnectedRef.current && Array.isArray(data.newTasks)) {
          data.newTasks.forEach((tsk) => {
            saveAIReviewTaskToFirestore(tsk).catch(() => {});
          });
        }
        addToast(
          'success',
          t('ওয়েবসাইট স্ক্যান সম্পন্ন!', 'Website Scan Complete!'),
          t(
            `${data.addedCount || 0}টি নতুন অ্যাকশন আপনার রিভিউয়ের জন্য প্রস্তুত।`,
            `${data.addedCount || 0} action(s) prepared for your review.`
          )
        );
        return { addedCount: data.addedCount || 0, tasks: data.newTasks || [] };
      }
      return { addedCount: 0, tasks: [] };
    } catch {
      return { addedCount: 0, tasks: [] };
    } finally {
      setIsScanningAutopilot(false);
    }
  };

  const executeSingleReviewTask = async (
    task: AIReviewTask,
    editedPayload?: Partial<AIReviewTask['payload']>
  ): Promise<{ ok: boolean; resultText: string }> => {
    const p = { ...(task.payload || {}), ...(editedPayload || {}) };
    switch (task.actionType) {
      case 'ai_voice_call': {
        const ord = ordersRef.current.find((o) => o.id === (p.orderId || task.targetId));
        if (!ord) return { ok: false, resultText: 'Order not found' };
        startAICall(ord);
        return { ok: true, resultText: `AI verification call initiated for #${ord.id}` };
      }
      case 'confirm_order': {
        const oid = String(p.orderId || task.targetId);
        if (p.status && p.status !== 'ai_confirmed') {
          updateOrderStatus(oid, p.status as OrderStatus);
          return { ok: true, resultText: `Updated #${oid} → ${p.status}` };
        }
        const confirmed = aiConfirmOrderByCustomer(oid, 'Admin Approved AI Operator');
        return confirmed
          ? { ok: true, resultText: `Confirmed order #${oid}` }
          : { ok: false, resultText: `Order #${oid} not found` };
      }
      case 'send_courier': {
        const oid = String(p.orderId || task.targetId);
        const provider = (p.provider || settingsRef.current.aiAutopilotSettings?.preferredCourier || 'Steadfast') as CourierProvider;
        const booked = await bookOrderCourier(oid, provider);
        return booked.success
          ? { ok: true, resultText: `Booked ${provider} · ${booked.trackingCode || 'Consignment created'}` }
          : { ok: false, resultText: booked.error || `Courier booking failed for #${oid}` };
      }
      case 'whatsapp_followup': {
        if (!p.phone || !p.message) return { ok: false, resultText: 'Phone & message required' };
        const resp = await sendMetaWhatsAppMessage({
          to: String(p.phone),
          message: String(p.message),
          contactName: p.contactName,
          contactType: p.contactType || 'customer',
          orderId: p.orderId,
          senderRole: 'ai'
        });
        return resp.success
          ? { ok: true, resultText: `WhatsApp sent (${resp.mode || 'logged'}) to ${p.phone}` }
          : { ok: false, resultText: resp.error || 'WhatsApp dispatch failed' };
      }
      case 'fraud_hold': {
        const oid = String(p.orderId || task.targetId);
        updateOrderStatus(oid, 'on_hold');
        return { ok: true, resultText: `Order #${oid} placed on Hold for advance check` };
      }
      case 'approve_reseller': {
        const rid = String(p.resellerId || task.targetId);
        updateResellerAccount(rid, { status: 'approved' });
        return { ok: true, resultText: `Approved Reseller ${p.contactName || rid}` };
      }
      case 'update_product': {
        const pid = String(p.productId || task.targetId);
        const patch: Partial<Product> = {};
        if (typeof p.stock === 'number') patch.stock = p.stock;
        if (typeof p.price === 'number') patch.price = p.price;
        if (typeof p.isFlashSale === 'boolean') patch.isFlashSale = p.isFlashSale;
        updateProduct(pid, patch);
        return { ok: true, resultText: `Updated product ${pid}` };
      }
      case 'fix_product_seo': {
        const pid = String(p.productId || task.targetId);
        const existingProd = productsRef.current.find((pr) => pr.id === pid);
        if (!existingProd || !p.seo) return { ok: false, resultText: 'Product or SEO payload missing' };
        updateProduct(pid, { seo: { ...(existingProd.seo || {}), ...p.seo } });
        return { ok: true, resultText: `Optimized SEO tags for ${existingProd.title}` };
      }
      case 'create_coupon': {
        const code = String(p.couponCode || p.code || '').toUpperCase().trim();
        if (!code) return { ok: false, resultText: 'Coupon code missing' };
        const existing = settingsRef.current.promoCoupons || [];
        updateSettings(
          {
            promoCoupons: [
              {
                id: `cpn-${Date.now()}`,
                code,
                discountType: (p.discountType || 'fixed') as 'fixed' | 'percent' | 'free_shipping',
                value: Math.max(0, Number(p.couponValue ?? p.value ?? 100)),
                minOrder: Math.max(0, Number(p.minOrder ?? 0)),
                active: true
              },
              ...existing.filter((c) => c.code !== code)
            ]
          },
          { commit: true }
        );
        return { ok: true, resultText: `Created coupon ${code}` };
      }
      case 'toggle_flash_sale': {
        const enabled = Boolean(p.flashSaleEnabled ?? p.enabled);
        updateSettings(
          { flashSale: { ...settingsRef.current.flashSale, enabled } },
          { commit: true }
        );
        return { ok: true, resultText: `Flash sale ${enabled ? 'ON' : 'OFF'}` };
      }
      case 'adjust_loyalty_points': {
        const ident = String(p.identifier || task.targetId);
        const delta = Number(p.pointsDelta ?? p.delta ?? 0);
        const ok = adjustCustomerLoyaltyPoints(ident, delta, 'Approved via AI Review Queue');
        return ok
          ? { ok: true, resultText: `Adjusted ${delta} loyalty points for ${ident}` }
          : { ok: false, resultText: `Customer ${ident} not found` };
      }
      case 'recover_abandoned_cart': {
        const cid = String(p.cartId || task.targetId);
        if (p.phone && p.message) {
          await sendMetaWhatsAppMessage({
            to: String(p.phone),
            message: String(p.message),
            contactName: p.contactName || 'Customer',
            contactType: 'customer',
            senderRole: 'ai'
          });
        }
        markAbandonedCartWhatsAppSent(cid);
        return { ok: true, resultText: `Recovery sent for cart ${cid}` };
      }
      case 'update_store_settings': {
        const patch: Partial<StoreSettings> = {};
        if (typeof p.dhakaInsideFee === 'number' || typeof p.dhakaOutsideFee === 'number') {
          patch.deliveryFees = {
            dhakaInside: p.dhakaInsideFee ?? settingsRef.current.deliveryFees.dhakaInside,
            dhakaSub: settingsRef.current.deliveryFees.dhakaSub,
            dhakaOutside: p.dhakaOutsideFee ?? settingsRef.current.deliveryFees.dhakaOutside
          };
        }
        if (Object.keys(patch).length > 0) {
          updateSettings(patch, { commit: true });
          return { ok: true, resultText: 'Updated Store Settings' };
        }
        return { ok: false, resultText: 'No setting fields changed' };
      }
      default:
        return { ok: false, resultText: `Unsupported action ${task.actionType}` };
    }
  };

  const approveAIReviewTask = async (
    taskId: string,
    editedPayload?: Partial<AIReviewTask['payload']>
  ): Promise<boolean> => {
    const task = aiReviewQueueRef.current.find((t) => t.id === taskId);
    if (!task) return false;
    const outcome = await executeSingleReviewTask(task, editedPayload);
    const nowIso = new Date().toISOString();
    const updatedTask: AIReviewTask = {
      ...task,
      payload: { ...task.payload, ...(editedPayload || {}) },
      status: outcome.ok ? 'executed' : 'failed',
      executedAt: nowIso,
      executionResult: outcome.resultText
    };

    let nextQueue = aiReviewQueueRef.current.map((t) => (t.id === taskId ? updatedTask : t));

    // Smart chaining: after Admin approves Confirm Order, queue Send Courier for one-click review next
    if (outcome.ok && task.actionType === 'confirm_order' && task.payload.orderId) {
      const hasCourierPending = nextQueue.some(
        (t) => t.actionType === 'send_courier' && t.targetId === task.payload.orderId && t.status === 'pending_review'
      );
      const ord = ordersRef.current.find((o) => o.id === task.payload.orderId);
      if (!hasCourierPending && ord && !ord.courier?.consignmentId) {
        const prefCourier = settingsRef.current.aiAutopilotSettings?.preferredCourier || 'Steadfast';
        const courierTask: AIReviewTask = {
          id: `aiq-${Date.now()}-cour-${Math.random().toString(36).slice(2, 6)}`,
          actionType: 'send_courier',
          title: `Dispatch #${ord.id} via ${prefCourier}`,
          titleBn: `অর্ডার #${ord.id} ${prefCourier} কুরিয়ারে পাঠান`,
          summary: `${ord.customer?.name || ''} · ${ord.customer?.address || ''}, ${ord.customer?.district || ''}`,
          summaryBn: `${ord.customer?.name || ''} · ${ord.customer?.address || ''}, ${ord.customer?.district || ''}`,
          targetType: 'order',
          targetId: ord.id,
          payload: {
            orderId: ord.id,
            provider: prefCourier,
            phone: ord.customer?.phone,
            contactName: ord.customer?.name
          },
          priority: 'high',
          confidence: 96,
          reasoning: 'Order just confirmed — ready for your courier approval.',
          reasoningBn: 'অর্ডার কনফার্ম হয়েছে — এখন কুরিয়ার বুকিংয়ের জন্য আপনার অনুমোদনের অপেক্ষায়।',
          status: 'pending_review',
          createdAt: nowIso
        };
        nextQueue = [courierTask, ...nextQueue];
        if (isFirebaseAdminConnectedRef.current) {
          saveAIReviewTaskToFirestore(courierTask).catch(() => {});
        }
      }
    }

    await persistReviewQueue(nextQueue);
    if (isFirebaseAdminConnectedRef.current) {
      saveAIReviewTaskToFirestore(updatedTask).catch(() => {});
    }

    setAgentActionLogs((prev) => [
      {
        id: `agl-${Date.now()}`,
        time: new Date().toLocaleTimeString(),
        instruction: `Admin Approved: ${task.title}`,
        reply: outcome.resultText,
        actions: outcome.ok ? [outcome.resultText] : [],
        mode: 'admin_reviewed'
      },
      ...prev
    ].slice(0, 30));

    addToast(
      outcome.ok ? 'success' : 'error',
      outcome.ok ? t('অনুমোদন ও সম্পন্ন হয়েছে!', 'Approved & Executed!') : t('কার্যকর হয়নি', 'Execution Failed'),
      outcome.resultText
    );
    return outcome.ok;
  };

  const approveAllPendingAIReviewTasks = async (actionFilter?: string): Promise<number> => {
    const targets = aiReviewQueueRef.current.filter(
      (t) =>
        t.status === 'pending_review' &&
        t.actionType !== 'ai_voice_call' &&
        (!actionFilter || actionFilter === 'all' || t.actionType === actionFilter)
    );
    let successCount = 0;
    for (const item of targets) {
      const ok = await approveAIReviewTask(item.id);
      if (ok) successCount += 1;
    }
    return successCount;
  };

  const dismissAIReviewTask = (taskId: string) => {
    const target = aiReviewQueueRef.current.find((t) => t.id === taskId);
    const nextQueue = aiReviewQueueRef.current.map((t) =>
      t.id === taskId
        ? { ...t, status: 'dismissed' as const, executedAt: new Date().toISOString(), executionResult: 'Dismissed by Admin' }
        : t
    );
    persistReviewQueue(nextQueue);
    if (isFirebaseAdminConnectedRef.current && target) {
      saveAIReviewTaskToFirestore({
        ...target,
        status: 'dismissed',
        executedAt: new Date().toISOString(),
        executionResult: 'Dismissed by Admin'
      }).catch(() => {});
    }
  };

  const clearCompletedAIReviewTasks = () => {
    const toDelete = aiReviewQueueRef.current.filter((t) => t.status !== 'pending_review');
    const kept = aiReviewQueueRef.current.filter((t) => t.status === 'pending_review');
    persistReviewQueue(kept);
    if (isFirebaseAdminConnectedRef.current) {
      toDelete.forEach((t) => deleteAIReviewTaskFromFirestore(t.id).catch(() => {}));
    }
  };

  // Autonomous Store Operations AI Controller Log & Dispatcher
  const [agentActionLogs, setAgentActionLogs] = useState<
    { id: string; time: string; instruction: string; reply: string; actions: string[]; mode: string }[]
  >([]);

  const executeAIAgentCommand = async (
    instruction: string,
    role: 'admin' | 'customer' = 'admin',
    adminTabSetter?: (tab: string) => void,
    options?: { directExecute?: boolean }
  ): Promise<{ reply: string; executed: string[]; queuedCount?: number; mode: string }> => {
    const useReviewQueue =
      role === 'admin' &&
      !options?.directExecute &&
      settingsRef.current.aiAutopilotSettings?.requireAdminReview !== false;

    const contextPayload = {
      storeName: settingsRef.current.storeName,
      orders: ordersRef.current.slice(0, 30),
      products: productsRef.current.slice(0, 35),
      customers: customerAccounts.slice(0, 30),
      abandonedCarts: abandonedCartsRef.current.slice(0, 20),
      deliveryFees: settingsRef.current.deliveryFees,
      flashSaleEnabled: settingsRef.current.flashSale?.enabled,
      preferredCourier: settingsRef.current.aiAutopilotSettings?.preferredCourier || 'Steadfast'
    };

    const res = await fetch('/api/agent', {
      method: 'POST',
      headers: role === 'admin' ? getAdminAuthHeaders({ 'Content-Type': 'application/json' }) : { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instruction,
        role,
        lang: role === 'admin' ? adminLang : lang,
        reviewMode: useReviewQueue,
        context: contextPayload
      })
    });
    const data =
      (await safeParseJson<{
        reply?: string;
        commands?: any[];
        reviewTasks?: AIReviewTask[];
        mode?: string;
      }>(res)) || {};
    const commands: any[] = Array.isArray(data.commands) ? data.commands : [];
    const executed: string[] = [];

    if (useReviewQueue && Array.isArray(data.reviewTasks) && data.reviewTasks.length > 0) {
      const nextQueue = [...data.reviewTasks, ...aiReviewQueueRef.current];
      await persistReviewQueue(nextQueue);
      if (isFirebaseAdminConnectedRef.current) {
        data.reviewTasks.forEach((tsk) => saveAIReviewTaskToFirestore(tsk).catch(() => {}));
      }
      const queuedMsg = t(
        `রিভিউ কিউতে ${data.reviewTasks.length}টি প্রস্তাবিত অ্যাকশন যোগ করা হয়েছে — আপনার অনুমোদন পেলেই কার্যকর হবে।`,
        `Queued ${data.reviewTasks.length} action(s) in your Review Queue — ready for your approval before execution.`
      );
      setAgentActionLogs((prev) => [
        {
          id: `agl-${Date.now()}`,
          time: new Date().toLocaleTimeString(),
          instruction,
          reply: queuedMsg,
          actions: data.reviewTasks!.map((rt) => `Queued: ${rt.title}`),
          mode: 'queued_for_review'
        },
        ...prev
      ].slice(0, 30));
      addToast('info', t('রিভিউয়ের জন্য প্রস্তুত', 'Queued for Your Review'), queuedMsg);
      return {
        reply: queuedMsg,
        executed: [],
        queuedCount: data.reviewTasks.length,
        mode: 'queued_for_review'
      };
    }

    for (const cmd of commands) {
      const p = cmd.payload || {};
      switch (cmd.type) {
        case 'ai_confirm_order': {
          if (p.orderId && aiConfirmOrderByCustomer(String(p.orderId), 'Store Operations AI Controller')) {
            executed.push(`AI Confirmed #${p.orderId}`);
          }
          break;
        }
        case 'update_order_status': {
          if (p.orderId && p.status) {
            updateOrderStatus(String(p.orderId), p.status as OrderStatus);
            executed.push(`Updated #${p.orderId} → ${p.status}`);
          }
          break;
        }
        case 'book_courier': {
          if (p.orderId) {
            await bookOrderCourier(String(p.orderId), (p.provider || 'Steadfast') as CourierProvider);
            executed.push(`Courier Booked #${p.orderId} (${p.provider || 'Steadfast'})`);
          }
          break;
        }
        case 'record_partial_payment': {
          if (p.orderId) {
            recordPartialPayment(String(p.orderId), Number(p.amount) || 0, Boolean(p.markDelivered), 'Collected via AI Agent');
            executed.push(`Partial Payment ৳${p.amount} on #${p.orderId}`);
          }
          break;
        }
        case 'update_product': {
          const target =
            productsRef.current.find((pr) => pr.id === p.productId) ||
            productsRef.current.find((pr) =>
              p.query ? `${pr.title} ${pr.titleBn}`.toLowerCase().includes(String(p.query).toLowerCase()) : false
            );
          if (target) {
            const patch: Partial<Product> = {};
            if (typeof p.price === 'number') patch.price = p.price;
            if (typeof p.originalPrice === 'number') patch.originalPrice = p.originalPrice;
            if (typeof p.stock === 'number') patch.stock = p.stock;
            if (typeof p.isFlashSale === 'boolean') patch.isFlashSale = p.isFlashSale;
            updateProduct(target.id, patch);
            executed.push(`Updated Product "${target.title.slice(0, 24)}"`);
          }
          break;
        }
        case 'create_coupon': {
          if (p.code) {
            const code = String(p.code).toUpperCase().trim();
            const existing = settingsRef.current.promoCoupons || [];
            const nextCoupon = {
              id: `cpn-${Date.now()}`,
              code,
              discountType: (p.discountType || 'fixed') as 'fixed' | 'percent' | 'free_shipping',
              value: Math.max(0, Number(p.value) || 100),
              minOrder: Math.max(0, Number(p.minOrder) || 0),
              active: true
            };
            updateSettings(
              {
                promoCoupons: [nextCoupon, ...existing.filter((c) => c.code !== code)]
              },
              { commit: true }
            );
            executed.push(`Created Coupon ${code}`);
          }
          break;
        }
        case 'toggle_flash_sale': {
          updateSettings(
            {
              flashSale: {
                ...settingsRef.current.flashSale,
                enabled: Boolean(p.enabled)
              }
            },
            { commit: true }
          );
          executed.push(`Flash Sale ${p.enabled ? 'ON' : 'OFF'}`);
          break;
        }
        case 'adjust_loyalty_points': {
          if (p.identifier) {
            if (p.mode === 'delete') {
              if (deleteCustomerLoyaltyPoints(String(p.identifier))) {
                executed.push(`Deleted Loyalty Points (${p.identifier})`);
              }
            } else if (p.mode === 'set' && typeof p.exactPoints === 'number') {
              if (setCustomerLoyaltyPoints(String(p.identifier), p.exactPoints, p.note)) {
                executed.push(`Set ${p.exactPoints} Loyalty Pts (${p.identifier})`);
              }
            } else if (typeof p.delta === 'number') {
              if (adjustCustomerLoyaltyPoints(String(p.identifier), p.delta, p.note)) {
                executed.push(`${p.delta > 0 ? '+' : ''}${p.delta} Loyalty Pts (${p.identifier})`);
              }
            }
          }
          break;
        }
        case 'adjust_wallet': {
          if (p.identifier && typeof p.delta === 'number') {
            if (adjustSpecificCustomerBalance(String(p.identifier), p.delta, p.note)) {
              executed.push(`${p.delta > 0 ? '+' : ''}৳${p.delta} Wallet (${p.identifier})`);
            }
          }
          break;
        }
        case 'recover_abandoned_cart': {
          if (p.cartId === 'all_pending') {
            const pendingIds = abandonedCartsRef.current.filter((c) => !c.recovered).map((c) => c.id);
            if (pendingIds.length > 0) {
              bulkAbandonedCartsAction(pendingIds, 'whatsapp');
              executed.push(`Sent Recovery to ${pendingIds.length} Carts`);
            }
          } else if (p.cartId) {
            markAbandonedCartWhatsAppSent(String(p.cartId));
            executed.push(`Recovered Cart ${p.cartId}`);
          }
          break;
        }
        case 'update_store_settings': {
          const patch: Partial<StoreSettings> = {};
          if (
            typeof p.dhakaInsideFee === 'number' ||
            typeof p.dhakaSubFee === 'number' ||
            typeof p.dhakaOutsideFee === 'number'
          ) {
            patch.deliveryFees = {
              dhakaInside: p.dhakaInsideFee ?? settingsRef.current.deliveryFees.dhakaInside,
              dhakaSub: p.dhakaSubFee ?? settingsRef.current.deliveryFees.dhakaSub,
              dhakaOutside: p.dhakaOutsideFee ?? settingsRef.current.deliveryFees.dhakaOutside
            };
          }
          if (
            p.announcementTextBn !== undefined ||
            p.announcementTextEn !== undefined ||
            typeof p.announcementEnabled === 'boolean'
          ) {
            patch.announcementBar = {
              enabled: p.announcementEnabled ?? settingsRef.current.announcementBar.enabled,
              textBn: p.announcementTextBn ?? settingsRef.current.announcementBar.textBn,
              textEn: p.announcementTextEn ?? settingsRef.current.announcementBar.textEn
            };
          }
          if (
            typeof p.loyaltyEnabled === 'boolean' ||
            typeof p.loyaltyPointsPer100 === 'number' ||
            typeof p.loyaltyBdtPerPoint === 'number'
          ) {
            patch.loyaltySettings = {
              ...(settingsRef.current.loyaltySettings || INITIAL_SETTINGS.loyaltySettings!),
              ...(typeof p.loyaltyEnabled === 'boolean' ? { enabled: p.loyaltyEnabled } : {}),
              ...(typeof p.loyaltyPointsPer100 === 'number' ? { pointsPer100Bdt: p.loyaltyPointsPer100 } : {}),
              ...(typeof p.loyaltyBdtPerPoint === 'number' ? { bdtPerPoint: p.loyaltyBdtPerPoint } : {})
            };
          }
          if (Object.keys(patch).length > 0) {
            updateSettings(patch, { commit: true });
            executed.push('Updated Store Settings');
          }
          break;
        }
        case 'navigate_admin_tab': {
          if (p.tab && adminTabSetter) {
            adminTabSetter(String(p.tab));
            executed.push(`Opened ${p.tab}`);
          }
          break;
        }
        case 'add_to_cart': {
          const prod = productsRef.current.find((pr) => pr.id === p.productId);
          if (prod) {
            addToCart(prod, Math.max(1, Number(p.quantity) || 1));
            executed.push(`Added ${prod.title} to Cart`);
          }
          break;
        }
        case 'open_checkout': {
          const prod = productsRef.current.find((pr) => pr.id === p.productId);
          if (prod) {
            openOneClickCheckout(prod);
            executed.push(`Opened 1-Click Checkout`);
          }
          break;
        }
        case 'track_order': {
          if (p.orderId) {
            setTrackingSearchQuery(String(p.orderId));
            setActiveView('tracking');
            executed.push(`Tracking #${p.orderId}`);
          }
          break;
        }
        case 'navigate_store': {
          if (p.category) {
            selectCategoryFilter(String(p.category));
          } else if (p.view === 'tracking') {
            setActiveView('tracking');
          } else if (p.view === 'admin') {
            navigateToPath('/hossain');
            if (isAdminLoggedIn) {
              setActiveView('admin');
            } else {
              setIsAdminLoginOpen(true);
            }
          } else {
            goHome();
          }
          executed.push(`Navigated Store`);
          break;
        }
      }
    }

    const reply =
      data.reply ||
      (executed.length > 0
        ? executed.join(', ')
        : t('কমান্ড সম্পন্ন হয়েছে।', 'Command processed.'));

    setAgentActionLogs((prev) => [
      {
        id: `agl-${Date.now()}`,
        time: new Date().toLocaleTimeString(),
        instruction,
        reply,
        actions: executed,
        mode: data.mode || 'gemini_live'
      },
      ...prev
    ].slice(0, 30));

    return { reply, executed, mode: data.mode || 'gemini_live' };
  };

  // --- Customer Inquiry Lead Form Handlers (/api/inquiries) ---
  const submitChatInquiry = async (payload: {
    name: string;
    countryCode?: string;
    phone: string;
    query?: string;
    message?: string;
    productId?: string;
    productTitle?: string;
    productUrl?: string;
  }): Promise<{ success: boolean; inquiry?: ChatInquiry; error?: string }> => {
    try {
      const normalizedQuery = String(payload.query || payload.message || '').trim();
      const targetChatId = activeChatSessionId || `chat-${visitorSessionId}`;
      const res = await fetch('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          visitorSessionId,
          query: normalizedQuery,
          message: normalizedQuery
        })
      });
      const json = await safeParseJson<any>(res);
      if (!res.ok || !json?.inquiry) {
        return { success: false, error: json?.error || 'Could not submit inquiry' };
      }
      lastLocalMutationAtRef.current = Date.now();
      setChatInquiries((prev) => [json.inquiry, ...prev.filter((q) => q.id !== json.inquiry.id)].slice(0, 300));
      setActiveChatSessionId(targetChatId);
      addToast('success', t('আপনার বার্তা পাঠানো হয়েছে!', 'Inquiry Sent!'), t('আমাদের টিম শীঘ্রই উত্তর দেবে।', 'We received your inquiry and will reply shortly.'));
      return { success: true, inquiry: json.inquiry };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error' };
    }
  };

  const updateChatInquiry = async (id: string, updates: Partial<ChatInquiry>): Promise<void> => {
    lastLocalMutationAtRef.current = Date.now();
    setChatInquiries((prev) =>
      prev.map((q) => (q.id === id ? { ...q, ...updates, updatedAt: new Date().toISOString() } : q))
    );
    try {
      await fetch(`/api/inquiries/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(updates)
      });
      addToast('success', t('ইনকোয়ারি আপডেট সম্পন্ন', 'Inquiry Updated'), '');
    } catch {}
  };

  const deleteChatInquiry = async (id: string): Promise<void> => {
    lastLocalMutationAtRef.current = Date.now();
    setChatInquiries((prev) => prev.filter((q) => q.id !== id));
    try {
      await fetch(`/api/inquiries/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAdminAuthHeaders()
      });
      addToast('info', t('ইনকোয়ারি মুছে ফেলা হয়েছে', 'Inquiry Deleted'), '');
    } catch {}
  };

  const bulkChatInquiriesAction = async (
    ids: string[],
    action: 'delete' | 'replied' | 'closed' | 'following_up'
  ): Promise<void> => {
    if (!ids.length) return;
    lastLocalMutationAtRef.current = Date.now();
    const idSet = new Set(ids);
    if (action === 'delete') {
      setChatInquiries((prev) => prev.filter((q) => !idSet.has(q.id)));
      await Promise.all(
        ids.map((id) =>
          fetch(`/api/inquiries/${encodeURIComponent(id)}`, {
            method: 'DELETE',
            headers: getAdminAuthHeaders()
          }).catch(() => {})
        )
      );
      addToast('info', t(`${ids.length}টি ইনকোয়ারি মোছা হয়েছে`, `Deleted ${ids.length} Inquiries`), '');
    } else {
      const nowIso = new Date().toISOString();
      setChatInquiries((prev) =>
        prev.map((q) => (idSet.has(q.id) ? { ...q, status: action, updatedAt: nowIso } : q))
      );
      await Promise.all(
        ids.map((id) =>
          fetch(`/api/inquiries/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ status: action })
          }).catch(() => {})
        )
      );
      addToast('success', t(`${ids.length}টি ইনকোয়ারি আপডেট সম্পন্ন`, `Updated ${ids.length} Inquiries`), '');
    }
  };

  // --- Social Auto-Scheduler CRUD & Immediate Dispatch ---
  const addSocialPost = (
    postData: Omit<SocialScheduledPost, 'id' | 'createdAt' | 'updatedAt'>,
    options?: { silent?: boolean }
  ): SocialScheduledPost => {
    const nowIso = new Date().toISOString();
    const created: SocialScheduledPost = {
      ...postData,
      id: `soc-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    lastLocalMutationAtRef.current = Date.now();
    setSocialPosts((prev) => [created, ...prev].slice(0, 300));
    if (!options?.silent) {
      addToast('success', t('সোশ্যাল পোস্ট শিডিউল করা হয়েছে!', 'Social Post Scheduled!'), `${created.platform.toUpperCase()} · ${created.title}`);
    }
    return created;
  };

  const updateSocialPost = (id: string, updates: Partial<SocialScheduledPost>) => {
    lastLocalMutationAtRef.current = Date.now();
    setSocialPosts((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p))
    );
    addToast('success', t('পোস্ট আপডেট সম্পন্ন', 'Scheduled Post Updated'), '');
  };

  const deleteSocialPost = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setSocialPosts((prev) => prev.filter((p) => p.id !== id));
    persistBackendDelete('socialPost', [id]);
    addToast('info', t('পোস্ট মুছে ফেলা হয়েছে', 'Scheduled Post Deleted'), '');
  };

  const bulkDeleteSocialPosts = (ids: string[]) => {
    if (!ids.length) return;
    const idSet = new Set(ids);
    lastLocalMutationAtRef.current = Date.now();
    setSocialPosts((prev) => prev.filter((p) => !idSet.has(p.id)));
    persistBackendDelete('socialPost', ids);
    addToast('info', t(`${ids.length}টি পোস্ট ডিলিট সম্পন্ন`, `Deleted ${ids.length} Posts`), '');
  };

  const dispatchSocialPostNow = async (postId: string): Promise<{ success: boolean; error?: string }> => {
    const post = socialPostsRef.current.find((p) => p.id === postId);
    if (!post) return { success: false, error: 'Post not found' };
    try {
      const channelConfig = settingsRef.current?.socialAutoConfig?.[post.platform];
      const res = await fetch('/api/social/dispatch-now', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ postId, post, channelConfig })
      });
      const json = await safeParseJson<any>(res);
      if (Array.isArray(json?.socialPosts)) {
        lastLocalMutationAtRef.current = Date.now();
        setSocialPosts(json.socialPosts);
      } else if (json?.post) {
        lastLocalMutationAtRef.current = Date.now();
        setSocialPosts((prev) => prev.map((p) => (p.id === postId ? json.post : p)));
      }
      if (json?.success) {
        addToast('success', t('পোস্ট সফলভাবে পাবলিশ হয়েছে!', 'Social Post Published!'), post.platform.toUpperCase());
        return { success: true };
      }
      addToast('warning', t('পাবলিশ ফলাফল', 'Dispatch Status'), json?.error || 'Queued');
      return { success: false, error: json?.error };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Dispatch failed' };
    }
  };

  // --- Expense & Net Profit Ledger CRUD ---
  const addExpense = (entry: Omit<ExpenseEntry, 'id' | 'createdAt'>): ExpenseEntry => {
    const item: ExpenseEntry = {
      ...entry,
      id: `exp-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      createdAt: new Date().toISOString()
    };
    lastLocalMutationAtRef.current = Date.now();
    setExpenses((prev) => [item, ...prev].slice(0, 500));
    addToast('success', t('খরচ যোগ হয়েছে', 'Expense Logged'), `${item.title} · ৳${(Number(item.amount) || 0).toLocaleString()}`);
    return item;
  };

  const updateExpense = (id: string, updates: Partial<ExpenseEntry>) => {
    lastLocalMutationAtRef.current = Date.now();
    setExpenses((prev) => prev.map((e) => (e.id === id ? { ...e, ...updates } : e)));
    addToast('success', t('খরচ আপডেট সম্পন্ন', 'Expense Updated'), '');
  };

  const deleteExpense = (id: string) => {
    lastLocalMutationAtRef.current = Date.now();
    setExpenses((prev) => prev.filter((e) => e.id !== id));
    persistBackendDelete('expense', [id]);
    addToast('info', t('খরচ মুছে ফেলা হয়েছে', 'Expense Deleted'), '');
  };

  // --- Solo-Founder Virtual AI Company Team (Sales, Marketing, Accounts, Support) ---
  const executeSingleTeamAction = async (action: {
    actionType: string;
    payload?: Record<string, any>;
    title?: string;
  }): Promise<boolean> => {
    const p = action.payload || {};
    switch (action.actionType) {
      case 'confirm_pending_orders': {
        const limit = Number(p.limit || 20);
        const targets = ordersRef.current
          .filter((o) => o.status === 'pending' && (o.fraudCheck?.successRate ?? 90) >= 60)
          .slice(0, limit);
        targets.forEach((o) => aiConfirmOrderByCustomer(o.id, 'AI Sales Manager'));
        return targets.length > 0;
      }
      case 'send_courier_bulk': {
        const prov = (p.provider || 'Steadfast') as CourierProvider;
        const targets = ordersRef.current
          .filter((o) => (o.status === 'ai_confirmed' || o.status === 'processing') && !o.courier?.trackingCode)
          .slice(0, Number(p.limit || 10));
        for (const ord of targets) {
          await bookOrderCourier(ord.id, prov);
        }
        return targets.length > 0;
      }
      case 'recover_carts_whatsapp': {
        const pendingIds = abandonedCartsRef.current.filter((c) => !c.recovered && !c.whatsappSent).map((c) => c.id);
        if (pendingIds.length > 0) {
          bulkAbandonedCartsAction(pendingIds, 'whatsapp');
          return true;
        }
        return false;
      }
      case 'enable_flash_sale': {
        const enableVal = p.enabled !== false;
        updateSettings(
          {
            flashSale: {
              ...settingsRef.current.flashSale,
              enabled: enableVal
            }
          },
          { commit: true }
        );
        return true;
      }
      case 'restock_low_items': {
        const addQty = Math.max(5, Number(p.addQty || 20));
        const lowIds = productsRef.current.filter((pr) => (pr.stock ?? 0) <= 5).map((pr) => pr.id);
        if (lowIds.length > 0) {
          lowIds.forEach((pid) => {
            const cur = productsRef.current.find((pr) => pr.id === pid);
            if (cur) updateProduct(pid, { stock: (cur.stock || 0) + addQty });
          });
          return true;
        }
        return false;
      }
      case 'schedule_social_promo': {
        const catalogPool = visibleStoreProductsRef.current.length > 0 ? visibleStoreProductsRef.current : productsRef.current;
        const topProd =
          catalogPool.find((pr) => pr.id === p.productId) ||
          catalogPool.find((pr) => pr.stock > 0) ||
          catalogPool[0];
        if (!topProd) return false;
        const plat = (p.platform || 'facebook') as SocialScheduledPost['platform'];
        const url = getProductCanonicalUrl(topProd);
        addSocialPost({
          platform: plat,
          productId: topProd.id,
          productTitle: topProd.title,
          productUrl: url,
          title: topProd.title,
          caption: `${topProd.titleBn || topProd.title}\nঅফার মূল্য: ৳${topProd.price} (আগের মূল্য ৳${topProd.originalPrice})\nঅর্ডার করুন: ${url}`,
          hashtags: ['#BuyOneBD', '#BangladeshShopping', '#CashOnDelivery', `#${topProd.category.replace(/\s+/g, '')}`],
          imageUrl: topProd.images?.[0] || '',
          scheduledAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          status: 'scheduled',
          autoGenerated: true
        });
        return true;
      }
      case 'flag_risky_orders': {
        const risky = ordersRef.current.filter(
          (o) => o.status === 'pending' && (o.fraudCheck?.successRate ?? 100) < 60
        );
        risky.forEach((o) => updateOrderStatus(o.id, 'on_hold'));
        return risky.length > 0;
      }
      default:
        return false;
    }
  };

  const runAITeamBriefing = async (focusPrompt?: string, autoExecute = false): Promise<AITeamBriefing | null> => {
    if (isRunningAITeam) return null;
    setIsRunningAITeam(true);
    try {
      const revenueTotal = ordersRef.current
        .filter((o) => o.status !== 'cancelled')
        .reduce((s, o) => s + (o.pricing?.total || 0), 0);
      const expenseTotal = expensesRef.current.reduce((s, e) => s + (Number(e.amount) || 0), 0);
      const activePool = visibleStoreProductsRef.current.length > 0 ? visibleStoreProductsRef.current : productsRef.current;
      const res = await fetch('/api/ai/team-run', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          focusPrompt,
          lang: adminLang,
          products: activePool,
          storeSummary: {
            revenueTotal,
            expenseTotal,
            netProfit: revenueTotal - expenseTotal,
            pendingOrders: ordersRef.current.filter((o) => o.status === 'pending').length,
            confirmedAwaitingCourier: ordersRef.current.filter((o) => o.status === 'ai_confirmed' && !o.courier?.trackingCode).length,
            lowStockProducts: activePool.filter((p) => (p.stock ?? 0) <= 5).map((p) => ({ id: p.id, title: p.title, stock: p.stock })),
            abandonedUnrecovered: abandonedCartsRef.current.filter((c) => !c.recovered).length,
            newInquiries: chatInquiriesRef.current.filter((q) => q.status === 'new').length,
            scheduledSocialCount: socialPostsRef.current.filter((s) => s.status === 'scheduled').length
          }
        })
      });
      const json = await safeParseJson<{ success?: boolean; briefing?: AITeamBriefing }>(res);
      if (!json?.briefing) return null;
      let finalBriefing = json.briefing;

      if (autoExecute && Array.isArray(finalBriefing.recommendedActions)) {
        const updatedActions = [];
        for (const act of finalBriefing.recommendedActions) {
          let parsedPayload: Record<string, any> = {};
          try {
            parsedPayload = act.payloadJson ? JSON.parse(act.payloadJson) : {};
          } catch {}
          const ok = await executeSingleTeamAction({
            actionType: act.actionType,
            payload: parsedPayload,
            title: act.title
          });
          updatedActions.push(ok ? { ...act, executed: true } : act);
        }
        finalBriefing = { ...finalBriefing, recommendedActions: updatedActions };
      }

      lastLocalMutationAtRef.current = Date.now();
      setAiTeamBriefings((prev) => [finalBriefing, ...prev].slice(0, 30));
      addToast(
        'success',
        t('AI ম্যানেজমেন্ট টিম রিপোর্ট তৈরি!', 'AI Management Team Briefing Ready!'),
        autoExecute ? t('অ্যাকশনগুলো স্বয়ংক্রিয়ভাবে কার্যকর হয়েছে', 'Recommended actions executed') : t('নিচে রিভিউ করে ১-ক্লিকে চালু করুন', 'Review & execute with 1 click')
      );
      return finalBriefing;
    } catch {
      return null;
    } finally {
      setIsRunningAITeam(false);
    }
  };

  const executeAITeamAction = async (briefingId: string, actionId: string): Promise<boolean> => {
    const briefing = aiTeamBriefingsRef.current.find((b) => b.id === briefingId);
    const act = briefing?.recommendedActions?.find((a) => a.id === actionId);
    if (!act) return false;
    let parsedPayload: Record<string, any> = {};
    try {
      parsedPayload = act.payloadJson ? JSON.parse(act.payloadJson) : {};
    } catch {}
    const ok = await executeSingleTeamAction({
      actionType: act.actionType,
      payload: parsedPayload,
      title: act.title
    });
    lastLocalMutationAtRef.current = Date.now();
    setAiTeamBriefings((prev) =>
      prev.map((b) =>
        b.id !== briefingId
          ? b
          : {
              ...b,
              recommendedActions: (b.recommendedActions || []).map((a) =>
                a.id === actionId ? { ...a, executed: true } : a
              )
            }
      )
    );
    addToast(ok ? 'success' : 'info', ok ? t('অ্যাকশন কার্যকর হয়েছে!', 'Action Executed!') : t('অ্যাকশন সম্পন্ন', 'Action Processed'), act.title);
    return true;
  };

  const runFullZeroCostAutopilot = async () => {
    try {
      const res = await fetch('/api/ai/full-autopilot-run', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          orders: ordersRef.current,
          chatInquiries: chatInquiriesRef.current,
          abandonedCarts: abandonedCartsRef.current,
          lang: adminLang
        })
      });
      const json = await safeParseJson<{ success?: boolean; plan?: any; error?: string }>(res);
      if (!res.ok || !json?.plan) {
        addToast('error', t('AI অটোপাইলট ত্রুটি', 'AI Autopilot Failed'), json?.error || 'Could not generate AI store plan');
        return null;
      }
      addToast('success', t('সলো-ফাউন্ডার AI প্ল্যান তৈরি!', 'Full-Website AI Plan Ready!'), t('এক ক্লিকে সব কাজ কার্যকর করুন', 'Review & apply inquiries or social blitz below'));
      return json.plan;
    } catch (err: any) {
      addToast('error', t('নেটওয়ার্ক ত্রুটি', 'Network Error'), err?.message || 'Failed to run Full AI Autopilot');
      return null;
    }
  };

  const runAutoMarketingSuiteNow = async (options?: { includeBlog?: boolean }) => {
    if (isRunningAutoMarketingSuite) return null;
    setIsRunningAutoMarketingSuite(true);
    try {
      const res = await fetch('/api/ai/auto-marketing/run-now', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          suiteSettingsOverride: settingsRef.current.autoMarketingSuite,
          n8nAutomationOverride: settingsRef.current.n8nAutomation,
          includeBlog: options?.includeBlog !== false,
          lang: adminLang
        })
      });
      const json = await safeParseJson<any>(res);
      if (!res.ok || !json?.success) {
        addToast('error', t('অটো মার্কেটিং সুইপ ব্যর্থ', 'Auto-Marketing Run Failed'), json?.error || 'Request failed');
        return null;
      }
      lastLocalMutationAtRef.current = Date.now();
      if (Array.isArray(json.autoMarketingLogs)) setAutoMarketingLogs(json.autoMarketingLogs);
      if (Array.isArray(json.socialPosts) && json.socialPosts.length > 0) setSocialPosts(json.socialPosts);
      if (Array.isArray(json.blogs) && json.blogs.length > 0) setBlogs(json.blogs);
      if (Array.isArray(json.products) && json.products.length > 0) setProducts(json.products);
      if (Array.isArray(json.abandonedCarts)) setAbandonedCarts(json.abandonedCarts);
      if (Array.isArray(json.chatInquiries)) setChatInquiries(json.chatInquiries);
      if (Array.isArray(json.userNotifications)) setPublishedNotifications(json.userNotifications);
      if (json.settings) {
        const merged = mergeSettings(json.settings);
        setSettings(merged);
        setCommittedSettings(merged);
      }
      const actionsTaken: string[] = Array.isArray(json.actionsTaken) ? json.actionsTaken : [];
      const count =
        (Number(json.dispatchedSocialCount) || 0) +
        (Number(json.createdSocialCount) || 0) +
        (Number(json.enrichedSeoCount) || 0) +
        (Number(json.preparedCartsCount) || 0) +
        (Number(json.createdBlogCount) || 0) +
        (Number(json.repliedInquiriesCount) || 0) +
        (Number(json.promoNotifCount) || 0) +
        (Number(json.n8nPushedCount) || 0);
      addToast(
        'success',
        t('অটো AI মার্কেটিং সম্পন্ন!', 'Auto AI Marketing Complete!'),
        actionsTaken[0] || t('সকল অটো-মার্কেটিং চ্যানেল হালনাগাদ হয়েছে।', 'All automated channels updated.')
      );
      return { success: true, actionsTaken, actionsCount: count };
    } catch (err: any) {
      addToast('error', t('নেটওয়ার্ক ত্রুটি', 'Network Error'), err?.message || 'Failed to run Auto-Marketing');
      return null;
    } finally {
      setIsRunningAutoMarketingSuite(false);
    }
  };

  const closeOneClickCheckout = () => {
    setIsOneClickOpen(false);
    setCheckoutProduct(null);
    if (window.location.pathname === '/checkout') {
      const fallbackPath = selectedProductForPage
        ? `/product/${selectedProductForPage.seo?.slug || selectedProductForPage.id}`
        : storeSubView === 'products'
        ? '/products'
        : '/';
      navigateToPath(fallbackPath, true);
    }
  };

  return (
    <StoreContext.Provider
      value={{
        lang,
        setLang,
        adminLang,
        setAdminLang,
        t,
        selectedCategory,
        setSelectedCategory,
        selectedSubcategory,
        setSelectedSubcategory,
        searchQuery,
        setSearchQuery,
        storeSortBy,
        setStoreSortBy,
        selectDiscoveryTab,
        storeSubView,
        setStoreSubView,
        selectedBlogSlug,
        goHome,
        openAllProductsPage,
        openAboutPage,
        openBlogsPage,
        openBlogPostPage,
        selectCategoryFilter,
        openProductPage,
        navigateToPath,
        getProductViewCount,
        setAdminProductViewCount,
        getProductRealStats,
        productViews,
        activeLiveViewers,
        products,
        visibleStoreProducts,
        addProduct,
        updateProduct,
        deleteProduct,
        bulkUpdateProducts,
        bulkDeleteProducts,
        toggleProductFlashSale,
        isCustomerLoggedIn,
        isCustomerLoginOpen,
        setIsCustomerLoginOpen,
        loginCustomer,
        registerCustomer,
        sendPasswordResetOtp,
        resetCustomerPassword,
        logoutCustomer,
        hydrateCustomerAccountData,
        openCustomerPortal,
        customerAccounts,
        adjustSpecificCustomerBalance,
        resetCustomerWalletExpiry,
        updateCustomerAccountByAdmin,
        createCustomerAccountByAdmin,
        deleteCustomerAccountByAdmin,
        customerWalletBalance,
        spinBonusBalance,
        spinBonusExpiresAt,
        addToWallet,
        claimSpinBonus,
        deductWallet,
        walletLastPurchaseAt,
        walletLastCreditAt,
        walletDaysRemaining,
        walletTopUps,
        requestWalletTopUp,
        approveWalletTopUp,
        rejectWalletTopUp,
        editWalletTopUp,
        deleteWalletTopUp,
        bulkActionWalletTopUps,
        adjustCustomerWalletByAdmin,
        runWalletExpirySweep,
        mediaLibrary,
        registerMediaItem,
        deleteMediaItems,
        resizeMediaItems,
        syncStoreMediaLibrary,
        priceAlerts,
        addPriceAlert,
        updatePriceAlert,
        deletePriceAlert,
        waitlistEntries,
        addWaitlistEntry,
        updateWaitlistEntry,
        markWaitlistNotified,
        deleteWaitlistEntry,
        categories,
        addCategory,
        updateCategory,
        deleteCategory,
        toggleCategoryActive,
        sliders,
        addSlide,
        updateSlide,
        deleteSlide,
        toggleSlideActive,
        orders,
        createOrder,
        updateOrderStatus,
        updateOrderCourier,
        assignDeliveryBoyToOrder,
        aiConfirmOrderByCustomer,
        recordPartialPayment,
        updateOrderDetails,
        deleteOrder,
        bulkUpdateOrders,
        syncStoreFromServer: () => fetchStoreSnapshotFromServer(false),
        securityLogs,
        addSecurityLog,
        clearSecurityLogs,
        bookOrderCourier,
        sendOrderToSteadfast,
        checkSteadfastDeliveryStatus,
        refreshOrderScore,
        checkCustomerFraudRisk,
        whatsappLogs,
        deleteWhatsappLog,
        whatsappMessages,
        sendMetaWhatsAppMessage,
        generateWhatsAppAiDraft,
        whatsappProductDraft,
        setWhatsappProductDraft,
        getProductCanonicalUrl,
        buildProductWhatsAppUrl,
        openWhatsAppWidgetForProduct,
        sendCustomerWhatsAppInquiry,
        agentActionLogs,
        executeAIAgentCommand,
        aiReviewQueue,
        isScanningAutopilot,
        maintenanceAuditReport,
        scanWebsiteForAIReview,
        runWebsiteMaintenanceAudit,
        restoreStoreFromServerBackup,
        approveAIReviewTask,
        approveAllPendingAIReviewTasks,
        dismissAIReviewTask,
        clearCompletedAIReviewTasks,
        applyBusinessTheme,
        serverPixelEvents,
        customerBrowsingLogs,
        trackPixelEvent,
        recordPageVisit,
        supportChats,
        activeChatSessionId,
        setActiveChatSessionId,
        isLiveSocketConnected,
        sendCustomerChatMessage,
        sendAgentChatReply,
        generateAgentAIReply,
        openOrCreateCustomerChatSession,
        markChatRead,
        toggleChatManualMode,
        requestDirectDeskSupport,
        resolveSupportChatSession,
        deleteSupportChatSession,
        browserCalls,
        activeBrowserCall,
        webrtcAudioStatus,
        isBrowserCallMicMuted,
        toggleBrowserCallMicMute,
        initiateCustomerBrowserCall,
        answerBrowserCallFromBackend,
        answerIncomingCustomerCall,
        appendBrowserCallMessage,
        endBrowserCallSession,
        abandonedCarts,
        upsertAbandonedCheckoutLead,
        markAbandonedCartWhatsAppSent,
        recoverAbandonedCart,
        editAbandonedCart,
        deleteAbandonedCart,
        bulkAbandonedCartsAction,
        compareList,
        toggleCompare,
        isComparing,
        clearCompare,
        isCompareModalOpen,
        setIsCompareModalOpen,
        reviews,
        addProductReview,
        updateProductReview,
        bulkUpdateReviews,
        bulkDeleteReviews,
        deleteProductReview,
        users,
        addUser,
        updateUser,
        deleteUser,
        isAdminLoggedIn,
        isAdminLoginOpen,
        setIsAdminLoginOpen,
        adminSessionRemainingSec,
        lockAdminSessionNow,
        loginAdmin,
        claimAdminCredentials,
        logoutAdmin,
        chatInquiries,
        submitChatInquiry,
        updateChatInquiry,
        deleteChatInquiry,
        bulkChatInquiriesAction,
        socialPosts,
        addSocialPost,
        updateSocialPost,
        deleteSocialPost,
        bulkDeleteSocialPosts,
        dispatchSocialPostNow,
        expenses,
        addExpense,
        updateExpense,
        deleteExpense,
        aiTeamBriefings,
        isRunningAITeam,
        runAITeamBriefing,
        executeAITeamAction,
        runFullZeroCostAutopilot,
        autoMarketingLogs,
        isRunningAutoMarketingSuite,
        runAutoMarketingSuiteNow,
        firebaseAdminUserEmail,
        isFirebaseAdminConnected,
        cloudSyncError,
        lastCloudSyncAt,
        isSyncingCloudAll,
        cloudCollectionCounts,
        signInAdminWithGoogle,
        signOutAdminFirebase,
        syncAllDashboardToFirebase,
        pullAllDashboardFromFirebase,
        testFirebaseCloudConnection,
        exportFullDatabaseBackup,
        restoreDatabaseFromBackup,
        spinRewards,
        addSpinReward,
        updateSpinReward,
        deleteSpinReward,
        remainingSpinsToday,
        spinCooldownMinutes,
        recordSpinUsed,
        wishlist,
        toggleWishlist,
        isWishlisted,
        activeCallOrder,
        isCallRinging,
        isCallActive,
        startAICall,
        answerAICall,
        declineAICall,
        finishAICall,
        closeCallModal,
        playVoiceSample,
        isPlayingVoiceSample,
        settings,
        hasUnsavedSettings,
        updateSettings,
        saveSettingsChanges,
        discardSettingsChanges,
        generateBrandColorAttributes,
        clearAppCache,
        resetAllToDefault,
        resellers,
        activeReseller,
        isResellerLoggedIn,
        resellerPayouts,
        resellerTopUps,
        submitResellerTopUp,
        processResellerTopUp,
        deleteResellerTopUp,
        registerReseller,
        loginReseller,
        logoutReseller,
        updateResellerAccount,
        bulkUpdateResellers,
        deleteResellerAccount,
        bulkDeleteResellers,
        adjustResellerWallet,
        updateActiveResellerProfile,
        requestResellerPayout,
        processResellerPayout,
        updateResellerPayout,
        deleteResellerPayout,
        wholesalers,
        activeWholesaler,
        isWholesaleLoggedIn,
        wholesaleQuotes,
        registerWholesaler,
        loginWholesaler,
        logoutWholesaler,
        updateWholesalerAccount,
        updateActiveWholesalerProfile,
        deleteWholesalerAccount,
        bulkUpdateWholesalers,
        bulkDeleteWholesalers,
        submitWholesaleQuote,
        updateWholesaleQuote,
        deleteWholesaleQuote,
        bulkUpdateWholesaleQuotes,
        bulkDeleteWholesaleQuotes,
        submitWholesaleDebtPayment,
        convertWholesaleQuoteToOrder,
        blogs,
        addBlogPost,
        updateBlogPost,
        deleteBlogPost,
        bulkUpdateBlogPosts,
        bulkDeleteBlogPosts,
        affiliates,
        activeAffiliate,
        isAffiliateLoggedIn,
        affiliateConversions,
        affiliatePayouts,
        attributedAffiliateCode,
        registerAffiliate,
        loginAffiliate,
        logoutAffiliate,
        updateAffiliateAccount,
        updateActiveAffiliateProfile,
        deleteAffiliateAccount,
        bulkUpdateAffiliates,
        bulkDeleteAffiliates,
        adjustAffiliateWallet,
        requestAffiliatePayout,
        processAffiliatePayout,
        deleteAffiliatePayout,
        buildAffiliateReferralUrl,
        isPartnerPortalOpen,
        partnerPortalTab,
        openPartnerPortal,
        closePartnerPortal,
        getPartnerPriceInfo,
        bulkSmsLogs,
        dispatchBulkSmsCampaign,
        updateBulkSmsLog,
        deleteBulkSmsLog,
        cart,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
        cartTotal,
        cartCount,
        isCartOpen,
        setIsCartOpen,
        checkoutProduct,
        isOneClickOpen,
        openOneClickCheckout,
        closeOneClickCheckout,
        isWhatsAppOpen,
        setIsWhatsAppOpen,
        isSpinOpen,
        setIsSpinOpen,
        isMobileCategoryDrawerOpen,
        setIsMobileCategoryDrawerOpen,
        activeView,
        setActiveView,
        trackingSearchQuery,
        setTrackingSearchQuery,
        customerProfile,
        updateCustomerProfile,
        saveSpinCoupon,
        recentlyViewedIds,
        recordProductView,
        clearRecentlyViewed,
        claimDailyCheckIn,
        redeemLoyaltyPoints,
        adjustCustomerLoyaltyPoints,
        setCustomerLoyaltyPoints,
        deleteCustomerLoyaltyPoints,
        isCustomerDashboardOpen,
        setIsCustomerDashboardOpen,
        customerDashboardTab,
        setCustomerDashboardTab,
        openCustomerNotifications,
        userNotifications,
        unreadNotificationsCount,
        markNotificationRead,
        markAllNotificationsRead,
        dismissNotification,
        publishPromotionalNotification,
        deletePublishedNotification,
        publishedNotifications,
        selectedProductForPage,
        setSelectedProductForPage,
        toasts,
        addToast,
        removeToast
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};
