import { initializeApp, getApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  collection,
  query,
  where,
  limit,
  type Firestore
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { DEFAULT_PRODUCT_IMAGE } from './assets/defaultAssets';
import {
  AbandonedCart,
  Category,
  CustomerProfile,
  HomeSlide,
  MediaItem,
  Order,
  PriceAlert,
  Product,
  ProductReview,
  ResellerAccount,
  ResellerPayoutRequest,
  StoreSettings,
  UserStaff,
  WaitlistEntry,
  WalletTopUpRequest,
  WholesaleAccount,
  WholesaleQuoteRequest,
  AIReviewTask,
  BlogPost,
  ResellerTopUpRequest,
  AffiliateAccount,
  AffiliateConversion,
  AffiliatePayoutRequest
} from './types';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  const dbId = firebaseConfig.firestoreDatabaseId;
  if (typeof window !== 'undefined') {
    const g = globalThis as unknown as { __buyoneFirestoreDb?: Firestore };
    if (g.__buyoneFirestoreDb) {
      return g.__buyoneFirestoreDb;
    }
    try {
      const instance = initializeFirestore(
        app,
        {
          experimentalForceLongPolling: true,
          localCache: memoryLocalCache(),
          ignoreUndefinedProperties: true
        },
        dbId
      );
      g.__buyoneFirestoreDb = instance;
      return instance;
    } catch {
      const fallback = getFirestore(app, dbId);
      g.__buyoneFirestoreDb = fallback;
      return fallback;
    }
  }
  return getFirestore(app, dbId);
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isTransientFirestoreOfflineError(error: unknown): boolean {
  if (!error) return false;
  const code = String((error as any)?.code || '').toLowerCase();
  if (
    code === 'permission-denied' ||
    code === 'unauthenticated' ||
    code === 'invalid-argument' ||
    code === 'failed-precondition' ||
    code === 'already-exists' ||
    code === 'not-found'
  ) {
    return false;
  }
  if (code === 'unavailable' || code === 'deadline-exceeded' || code === 'aborted' || code === 'cancelled') {
    return true;
  }
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (msg.includes('missing or insufficient permissions') || msg.includes('permission-denied')) {
    return false;
  }
  return (
    msg.includes('client is offline') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('could not reach cloud firestore backend') ||
    msg.includes('the operation could not be completed') ||
    msg.includes('network error') ||
    msg.includes('failed to fetch')
  );
}

const FIRESTORE_OFFLINE_COOLDOWN_MS = 20000;
const FIRESTORE_QUOTA_COOLDOWN_MS = 30 * 60 * 1000;
const FIRESTORE_QUOTA_STORAGE_KEY = 'buyone_fs_quota_until';
const ADMIN_ROLE_CACHE_TTL_MS = 60000;
let firestoreConnectionPromise: Promise<boolean> | null = null;
let firestoreLastOfflineAt = 0;
let firestoreQuotaBlockedUntil = 0;
let cachedInitialStorefrontData: { data: Record<string, any> | null; fetchedAt: number } | null = null;
let cachedAdminCheck: { uid: string; isAdmin: boolean; checkedAt: number } | null = null;

export function isFirestoreQuotaExceededError(error: unknown): boolean {
  if (!error) return false;
  const code = String((error as any)?.code || '').toLowerCase();
  if (code === 'resource-exhausted') return true;
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return (
    msg.includes('resource_exhausted') ||
    msg.includes('resource-exhausted') ||
    msg.includes('quota exceeded') ||
    msg.includes('quota limit exceeded') ||
    msg.includes('free daily read units') ||
    msg.includes('free daily write units')
  );
}

export function markFirestoreQuotaExceeded(): void {
  firestoreQuotaBlockedUntil = Date.now() + FIRESTORE_QUOTA_COOLDOWN_MS;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(FIRESTORE_QUOTA_STORAGE_KEY, String(firestoreQuotaBlockedUntil));
    }
  } catch {}
}

export function isFirestoreInQuotaCooldown(): boolean {
  if (firestoreQuotaBlockedUntil > Date.now()) return true;
  try {
    if (typeof sessionStorage !== 'undefined') {
      const saved = Number(sessionStorage.getItem(FIRESTORE_QUOTA_STORAGE_KEY) || 0);
      if (saved > Date.now()) {
        firestoreQuotaBlockedUntil = saved;
        return true;
      }
    }
  } catch {}
  return false;
}

async function canCurrentUserAdministerFirestore(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) {
    cachedAdminCheck = null;
    return false;
  }
  if (user.email?.toLowerCase() === 'buyonebd@gmail.com' && user.emailVerified) {
    cachedAdminCheck = { uid: user.uid, isAdmin: true, checkedAt: Date.now() };
    return true;
  }
  if (
    cachedAdminCheck &&
    cachedAdminCheck.uid === user.uid &&
    Date.now() - cachedAdminCheck.checkedAt < ADMIN_ROLE_CACHE_TTL_MS
  ) {
    return cachedAdminCheck.isAdmin;
  }
  try {
    const admSnap = await getDoc(doc(db, 'admins', user.uid));
    const isAdmin = admSnap.exists();
    cachedAdminCheck = { uid: user.uid, isAdmin, checkedAt: Date.now() };
    return isAdmin;
  } catch {
    cachedAdminCheck = { uid: user.uid, isAdmin: false, checkedAt: Date.now() };
    return false;
  }
}

function isIgnorableGuestFirestoreError(err: unknown): boolean {
  const msg = String((err as any)?.message || (err as any)?.code || err || '').toLowerCase();
  return (
    msg.includes('permission') ||
    msg.includes('insufficient') ||
    msg.includes('already-exists') ||
    isTransientFirestoreOfflineError(err)
  );
}

function isFirestoreSdkInOfflineCooldown(): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  return firestoreLastOfflineAt > 0 && Date.now() - firestoreLastOfflineAt < FIRESTORE_OFFLINE_COOLDOWN_MS;
}

function decodeFirestoreRestValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    const arr = Array.isArray(val.arrayValue?.values) ? val.arrayValue.values : [];
    return arr.map((item: any) => decodeFirestoreRestValue(item));
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreRestValue(v);
    }
    return out;
  }
  return undefined;
}

function decodeFirestoreRestDoc(docJson: any): { id: string; data: Record<string, any> } | null {
  if (!docJson || typeof docJson !== 'object' || !docJson.fields) return null;
  const fullName = String(docJson.name || '');
  const parts = fullName.split('/');
  const docId = parts[parts.length - 1] || '';
  const data: Record<string, any> = {};
  for (const [k, v] of Object.entries(docJson.fields)) {
    data[k] = decodeFirestoreRestValue(v);
  }
  return { id: docId, data };
}

async function fetchFirestoreRestDoc(docPath: string): Promise<Record<string, any> | null> {
  if (isFirestoreInQuotaCooldown()) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents/${docPath}`;
    const url = firebaseConfig.apiKey ? `${base}?key=${encodeURIComponent(firebaseConfig.apiKey)}` : base;
    const res = await fetch(url, { method: 'GET' });
    if (res.status === 429) {
      markFirestoreQuotaExceeded();
      return null;
    }
    if (!res.ok) return null;
    const json = await res.json();
    const decoded = decodeFirestoreRestDoc(json);
    return decoded ? decoded.data : null;
  } catch {
    return null;
  }
}

async function fetchFirestoreRestCollection(collectionPath: string): Promise<Array<{ id: string; data: Record<string, any> }>> {
  if (isFirestoreInQuotaCooldown()) return [];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return [];
  try {
    // Use :runQuery (POST) instead of GET /documents/<col> because Enterprise rules enforce query evaluation on runQuery
    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIREBASE_DATABASE_ID)}/documents:runQuery`;
    const url = firebaseConfig.apiKey ? `${base}?key=${encodeURIComponent(firebaseConfig.apiKey)}` : base;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: collectionPath }],
          limit: 100
        }
      })
    });
    if (res.status === 429) {
      markFirestoreQuotaExceeded();
      return [];
    }
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    const out: Array<{ id: string; data: Record<string, any> }> = [];
    for (const row of rows) {
      const parsed = decodeFirestoreRestDoc(row?.document);
      if (parsed) out.push(parsed);
    }
    return out;
  } catch {
    return [];
  }
}

async function testFirestoreConnection(): Promise<boolean> {
  if (typeof window === 'undefined') return true;
  if (isFirestoreInQuotaCooldown()) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    firestoreLastOfflineAt = Date.now();
    return false;
  }
  if (firestoreConnectionPromise) return firestoreConnectionPromise;

  firestoreConnectionPromise = (async () => {
    try {
      const snap = await getDocFromServer(doc(db, 'storefront', 'public'));
      firestoreLastOfflineAt = 0;
      cachedInitialStorefrontData = {
        data: snap.exists() ? (snap.data() as Record<string, any>) : null,
        fetchedAt: Date.now()
      };
      return true;
    } catch (error) {
      if (isFirestoreQuotaExceededError(error)) {
        markFirestoreQuotaExceeded();
        return false;
      }
      if (isTransientFirestoreOfflineError(error)) {
        firestoreLastOfflineAt = Date.now();
      }
      // Graceful fallback: store sync continues via Express / Vercel API
      return false;
    }
  })();

  return firestoreConnectionPromise;
}

export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    // Preserve Firestore sentinels (serverTimestamp / FieldValue), Timestamp, Date, etc.
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

// Public settings only (secrets are strictly isolated in /admin_config/private)
const ALLOWED_PUBLIC_SETTINGS_KEYS = [
  'storeName', 'storeNameBn', 'logoUrl', 'faviconUrl', 'logoMode', 'tagline', 'taglineBn',
  'hotline', 'whatsappNumber', 'supportEmail', 'address', 'deliveryFees',
  'paymentSettings', 'aiCallSettings', 'announcementBar', 'theme', 'themeColors',
  'cmsTexts', 'spinSettings', 'whatsappTemplates', 'marketingTemplates',
  'aiSettings', 'seoSettings', 'flashSale', 'footerSettings', 'singleProductCms',
  'organicMarketing', 'walletSettings', 'promoCoupons', 'deliveryBoys', 'brandAttributes',
  'loyaltySettings', 'resellerSettings', 'wholesaleSettings', 'globalMarketingSettings', 'aiAutopilotSettings', 'invoiceSettings',
  'viewerCounter', 'affiliateSettings'
] as const;

const ALLOWED_PRODUCT_KEYS = [
  'id', 'title', 'titleBn', 'description', 'descriptionBn', 'brand', 'brandBn', 'price', 'originalPrice',
  'stock', 'category', 'categoryBn', 'subcategory', 'tags', 'images', 'sku',
  'barcode', 'freeShipping', 'customDeliveryFees', 'rating', 'reviewsCount',
  'soldCount', 'loyaltyPoints', 'isFlashSale', 'colors', 'sizes', 'attributes', 'features',
  'featuresBn', 'videoUrl', 'warrantyInfo', 'warrantyInfoBn', 'seo',
  'resellable', 'resellerPrice', 'wholesaleEnabled', 'wholesalePrice', 'wholesaleMinQty', 'wholesaleTiers'
] as const;

function safeNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export function sanitizeFirestoreId(raw: string, prefix = 'doc'): string {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80);
  return clean.length >= 1 ? clean : `${prefix}-${Date.now()}`;
}

export function getCustomerFirestoreId(customer: Pick<CustomerProfile, 'phone' | 'username' | 'email'>): string {
  const digits = String(customer.phone || '').replace(/[^0-9]/g, '');
  const base = digits.length >= 6 ? digits : String(customer.username || customer.email || Date.now());
  return sanitizeFirestoreId(`cust-${base}`, 'cust');
}

export function extractFirestoreErrorReason(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Firestore error');
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.error) {
      return `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
    }
  } catch {}
  return raw;
}

// ======================= ORDERS =======================
function sanitizeOrderForFirestore(order: Order) {
  const cleanItems = (order.items || [])
    .filter(Boolean)
    .slice(0, 50)
    .map((it) => ({
      ...stripUndefinedDeep(it),
      productId: String(it.productId || 'prod-item').slice(0, 80),
      productTitle: String(it.productTitle || 'Product').slice(0, 200),
      productTitleBn: String(it.productTitleBn || it.productTitle || 'পণ্য').slice(0, 240),
      price: safeNum(it.price, 0),
      quantity: Math.max(1, Math.round(safeNum(it.quantity, 1))),
      image: it.image && (!it.image.startsWith('data:') || it.image.length < 35000) ? it.image : ''
    }));

  if (cleanItems.length === 0) {
    cleanItems.push({
      productId: 'item-1',
      productTitle: 'Store Order Item',
      productTitleBn: 'স্টোর পণ্য',
      price: safeNum(order.pricing?.total, 0),
      quantity: 1,
      image: ''
    });
  }

  const rawPhone = String(order.customer?.phone || '').trim();
  const safePhone = (rawPhone.length >= 6 ? rawPhone : '01700000000').slice(0, 32);
  const safeName = (String(order.customer?.name || '').trim() || 'Customer').slice(0, 120);
  const safeAddress = (String(order.customer?.address || '').trim() || 'Bangladesh').slice(0, 400);
  const safeDistrict = (String(order.customer?.district || '').trim() || 'Dhaka').slice(0, 120);
  const safeThana = String(order.customer?.thana || '').trim().slice(0, 120);
  const safeNote = String(order.customer?.note || '').trim().slice(0, 300);

  const validZone =
    order.deliveryZone === 'dhaka_inside' ||
    order.deliveryZone === 'dhaka_sub' ||
    order.deliveryZone === 'dhaka_outside'
      ? order.deliveryZone
      : 'dhaka_inside';

  const pricingClean = stripUndefinedDeep({
    subtotal: safeNum(order.pricing?.subtotal, 0),
    deliveryFee: safeNum(order.pricing?.deliveryFee, 0),
    discount: safeNum(order.pricing?.discount, 0),
    total: safeNum(order.pricing?.total, 0),
    ...(order.pricing?.advancePaid !== undefined ? { advancePaid: safeNum(order.pricing.advancePaid, 0) } : {}),
    ...(order.pricing?.loyaltyPointsUsed !== undefined ? { loyaltyPointsUsed: safeNum(order.pricing.loyaltyPointsUsed, 0) } : {}),
    ...(order.pricing?.loyaltyDiscount !== undefined ? { loyaltyDiscount: safeNum(order.pricing.loyaltyDiscount, 0) } : {}),
    ...(order.pricing?.loyaltyPointsEarned !== undefined ? { loyaltyPointsEarned: safeNum(order.pricing.loyaltyPointsEarned, 0) } : {}),
    ...(Array.isArray(order.pricing?.paymentHistory) ? { paymentHistory: order.pricing.paymentHistory.slice(0, 30) } : {})
  });

  const paymentClean = stripUndefinedDeep({
    ...(order.payment || {}),
    method: String(order.payment?.method || 'cod').slice(0, 30),
    status: String(order.payment?.status || 'pending').slice(0, 30),
    ...(order.payment?.dueAmount !== undefined ? { dueAmount: safeNum(order.payment.dueAmount, 0) } : {})
  });

  const cleanId = sanitizeFirestoreId(order.id || `BD-${Date.now()}`, 'BD').slice(0, 64);

  return {
    id: cleanId,
    customer: {
      name: safeName,
      phone: safePhone,
      address: safeAddress,
      district: safeDistrict,
      ...(safeThana ? { thana: safeThana } : {}),
      ...(safeNote ? { note: safeNote } : {})
    },
    items: cleanItems,
    pricing: pricingClean,
    payment: paymentClean,
    deliveryZone: validZone,
    status: order.status || 'pending',
    aiCallStatus: stripUndefinedDeep(order.aiCallStatus || { called: false }),
    courier: stripUndefinedDeep(
      order.courier || {
        provider: 'Steadfast',
        trackingCode: '',
        status: 'booked',
        currentLocation: 'Warehouse',
        estimatedDelivery: '24-72h',
        history: []
      }
    ),
    fraudCheck: stripUndefinedDeep(
      order.fraudCheck || {
        checked: true,
        successRate: 90,
        totalOrders: 1,
        deliveredCount: 1,
        cancelledCount: 0,
        riskLevel: 'safe',
        message: ''
      }
    ),
    source: order.source === 'pos' ? 'pos' : 'online',
    ...(order.partnerType ? { partnerType: order.partnerType } : {}),
    ...(order.resellerId ? { resellerId: String(order.resellerId).slice(0, 80) } : {}),
    ...(order.resellerName ? { resellerName: String(order.resellerName).slice(0, 120) } : {}),
    ...(order.resellerCode ? { resellerCode: String(order.resellerCode).slice(0, 40) } : {}),
    ...(order.resellerProfit !== undefined ? { resellerProfit: safeNum(order.resellerProfit, 0) } : {}),
    ...(order.customerQuotedPrice !== undefined ? { customerQuotedPrice: safeNum(order.customerQuotedPrice, 0) } : {}),
    ...(order.wholesaleBuyerId ? { wholesaleBuyerId: String(order.wholesaleBuyerId).slice(0, 80) } : {}),
    ...(order.wholesaleCompany ? { wholesaleCompany: String(order.wholesaleCompany).slice(0, 160) } : {}),
    ...(order.affiliateId ? { affiliateId: String(order.affiliateId).slice(0, 80) } : {}),
    ...(order.affiliateCode ? { affiliateCode: String(order.affiliateCode).slice(0, 40) } : {}),
    ...(order.affiliateCommission !== undefined ? { affiliateCommission: safeNum(order.affiliateCommission, 0) } : {}),
    createdAt: String(order.createdAt || new Date().toISOString()).slice(0, 64)
  };
}

export async function writeOrderToFirestore(order: Order, allowAdminStatus = false): Promise<void> {
  const base = sanitizeOrderForFirestore(order);
  const path = `orders/${base.id}`;
  try {
    const canUseAdminStatus = allowAdminStatus && (await canCurrentUserAdministerFirestore());
    const safeStatus =
      base.status === 'pending' || base.status === 'partial' || canUseAdminStatus ? base.status : 'pending';
    const payload = stripUndefinedDeep({
      ...base,
      status: safeStatus,
      serverCreatedAt: serverTimestamp()
    });
    await setDoc(doc(db, 'orders', base.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOrderInFirestore(
  order: Order,
  allowCustomerAiConfirm = false
): Promise<void> {
  const base = sanitizeOrderForFirestore(order);
  const path = `orders/${base.id}`;
  const orderRef = doc(db, 'orders', base.id);
  const isAdmin = await canCurrentUserAdministerFirestore();

  if (!isAdmin) {
    if (!allowCustomerAiConfirm || base.status !== 'ai_confirmed') return;
    try {
      await updateDoc(orderRef, {
        status: 'ai_confirmed',
        aiCallStatus: stripUndefinedDeep({
          ...base.aiCallStatus,
          confirmedByCustomer: true
        }),
        courier: base.courier,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
    return;
  }

  try {
    const snap = await getDoc(orderRef);
    if (!snap.exists()) {
      await setDoc(
        orderRef,
        stripUndefinedDeep({
          ...base,
          serverCreatedAt: serverTimestamp()
        })
      );
      return;
    }
    const existingData = snap.data();
    const payload = stripUndefinedDeep({
      ...base,
      createdAt: existingData.createdAt || base.createdAt,
      serverCreatedAt: existingData.serverCreatedAt,
      updatedAt: serverTimestamp()
    });
    await setDoc(orderRef, payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteOrderFromFirestore(orderId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(orderId, 'BD');
  const path = `orders/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'orders', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchOrdersFromFirestore(): Promise<Order[]> {
  if (isFirestoreInQuotaCooldown()) return [];
  if (!(await canCurrentUserAdministerFirestore())) return [];
  const path = 'orders';
  try {
    const snap = await getDocs(query(collection(db, 'orders'), limit(200)));
    return snap.docs.map((d) => ({ ...d.data(), id: d.id } as Order));
  } catch (error) {
    if (isFirestoreQuotaExceededError(error)) {
      markFirestoreQuotaExceeded();
      return [];
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ======================= STOREFRONT SETTINGS (PUBLIC) =======================
export async function saveStorefrontSettingsToFirestore(
  settings: StoreSettings,
  categoriesOverride?: Category[],
  slidersOverride?: HomeSlide[]
): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const path = 'storefront/public';
  try {
    const picked: Record<string, any> = {};
    for (const key of ALLOWED_PUBLIC_SETTINGS_KEYS) {
      const val = (settings as any)[key];
      if (val !== undefined) {
        if ((key === 'logoUrl' || key === 'faviconUrl') && typeof val === 'string' && val.startsWith('data:') && val.length > 200000) {
          continue;
        }
        if (key === 'aiSettings' && val && typeof val === 'object') {
          // Strip AI provider API keys before saving public settings doc
          picked.aiSettings = stripUndefinedDeep({
            ...val,
            geminiApiKey: '',
            openaiApiKey: '',
            claudeApiKey: ''
          });
          continue;
        }
        if (key === 'aiCallSettings' && val && typeof val === 'object') {
          const av = String(val.assistantAvatarUrl || '');
          picked.aiCallSettings = stripUndefinedDeep({
            ...val,
            assistantAvatarUrl: av.startsWith('data:') && av.length > 120000 ? '' : av
          });
          continue;
        }
        picked[key] = stripUndefinedDeep(val);
      }
    }
    if (
      picked.seoSettings?.ogImage &&
      typeof picked.seoSettings.ogImage === 'string' &&
      picked.seoSettings.ogImage.startsWith('data:') &&
      picked.seoSettings.ogImage.length > 150000
    ) {
      picked.seoSettings = { ...picked.seoSettings, ogImage: '' };
    }

    const rawCats = categoriesOverride || settings.categories || [];
    if (Array.isArray(rawCats)) {
      picked.categories = stripUndefinedDeep(
        rawCats.slice(0, 60).map((cat) => ({
          ...cat,
          iconImage:
            cat.iconImage && cat.iconImage.startsWith('data:') && cat.iconImage.length > 50000
              ? ''
              : cat.iconImage
        }))
      );
    }

    const rawSliders = slidersOverride || settings.sliders || [];
    if (Array.isArray(rawSliders)) {
      picked.sliders = stripUndefinedDeep(
        rawSliders.slice(0, 30).map((slide) => ({
          ...slide,
          image:
            slide.image && slide.image.startsWith('data:') && slide.image.length > 80000
              ? ''
              : slide.image
        }))
      );
    }

    picked.storeName = (picked.storeName || 'BuyOne BD').slice(0, 120);
    picked.theme = (picked.theme || 'gadgets').slice(0, 40);
    picked.updatedAt = serverTimestamp();
    await setDoc(doc(db, 'storefront', 'public'), picked, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchStorefrontSettingsFromFirestore(): Promise<Record<string, any> | null> {
  const path = 'storefront/public';
  if (isFirestoreInQuotaCooldown()) return null;
  if (typeof window !== 'undefined') {
    await testFirestoreConnection();
    if (isFirestoreInQuotaCooldown()) return null;
    if (
      cachedInitialStorefrontData &&
      Date.now() - cachedInitialStorefrontData.fetchedAt < 10000
    ) {
      const cached = cachedInitialStorefrontData.data;
      cachedInitialStorefrontData = null;
      return cached;
    }
    if (isFirestoreSdkInOfflineCooldown()) {
      return await fetchFirestoreRestDoc(path);
    }
  }
  try {
    const snap = await getDoc(doc(db, 'storefront', 'public'));
    firestoreLastOfflineAt = 0;
    return snap.exists() ? (snap.data() as Record<string, any>) : null;
  } catch (error) {
    if (isFirestoreQuotaExceededError(error)) {
      markFirestoreQuotaExceeded();
      return null;
    }
    if (isTransientFirestoreOfflineError(error)) {
      firestoreLastOfflineAt = Date.now();
      return await fetchFirestoreRestDoc(path);
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// ======================= PRIVATE ADMIN CONFIG VAULT =======================
export async function saveAdminPrivateConfigToFirestore(settings: StoreSettings): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const path = 'admin_config/private';
  try {
    const payload = stripUndefinedDeep({
      ...(settings.smtpSettings ? { smtpSettings: settings.smtpSettings } : {}),
      ...(settings.courierSettings ? { courierSettings: settings.courierSettings } : {}),
      ...(settings.marketingSettings ? { marketingSettings: settings.marketingSettings } : {}),
      ...(settings.aiSettings ? { aiSettings: settings.aiSettings } : {}),
      ...(settings.hostingerDbSettings ? { hostingerDbSettings: settings.hostingerDbSettings } : {}),
      ...(settings.securitySettings ? { securitySettings: settings.securitySettings } : {}),
      ...(Array.isArray(settings.aiKeywordRules)
        ? { aiKeywordRules: settings.aiKeywordRules.slice(0, 100) }
        : {}),
      updatedByEmail: String(auth.currentUser?.email || '').slice(0, 160),
      updatedAt: serverTimestamp()
    });
    await setDoc(doc(db, 'admin_config', 'private'), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAdminPrivateConfigFromFirestore(): Promise<Record<string, any> | null> {
  if (!(await canCurrentUserAdministerFirestore())) return null;
  const path = 'admin_config/private';
  try {
    const snap = await getDoc(doc(db, 'admin_config', 'private'));
    return snap.exists() ? (snap.data() as Record<string, any>) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// ======================= PRODUCTS =======================
export async function saveProductToFirestore(product: Product): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(product.id, 'prod');
  const path = `products/${cleanId}`;
  try {
    const picked: Record<string, any> = {};
    for (const key of ALLOWED_PRODUCT_KEYS) {
      const val = (product as any)[key];
      if (val !== undefined) {
        picked[key] = stripUndefinedDeep(val);
      }
    }
    picked.id = cleanId;
    const cleanImages = (product.images || [])
      .filter((u) => typeof u === 'string' && (!u.startsWith('data:') || u.length < 250000))
      .slice(0, 8);
    picked.images =
      cleanImages.length > 0
        ? cleanImages
        : [DEFAULT_PRODUCT_IMAGE];
    if (
      picked.seo?.ogImage &&
      typeof picked.seo.ogImage === 'string' &&
      picked.seo.ogImage.startsWith('data:') &&
      picked.seo.ogImage.length > 150000
    ) {
      picked.seo = { ...picked.seo, ogImage: '' };
    }
    picked.title = String(picked.title || 'Product').slice(0, 200);
    picked.price = Math.max(0, Number(picked.price) || 0);
    picked.stock = Math.max(0, Number(picked.stock) || 0);
    picked.updatedAt = serverTimestamp();
    await setDoc(doc(db, 'products', cleanId), picked, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProductFromFirestore(productId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(productId, 'prod');
  const path = `products/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'products', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchProductsFromFirestore(): Promise<Product[]> {
  const path = 'products';
  if (isFirestoreInQuotaCooldown()) return [];
  if (typeof window !== 'undefined') {
    await testFirestoreConnection();
    if (isFirestoreInQuotaCooldown()) return [];
    if (isFirestoreSdkInOfflineCooldown()) {
      const docs = await fetchFirestoreRestCollection(path);
      return docs.map((d) => ({ ...d.data, id: d.id } as Product));
    }
  }
  try {
    const snap = await getDocs(query(collection(db, 'products'), limit(100)));
    firestoreLastOfflineAt = 0;
    return snap.docs.map((d) => ({ ...d.data(), id: d.id } as Product));
  } catch (error) {
    if (isFirestoreQuotaExceededError(error)) {
      markFirestoreQuotaExceeded();
      return [];
    }
    if (isTransientFirestoreOfflineError(error)) {
      firestoreLastOfflineAt = Date.now();
      const docs = await fetchFirestoreRestCollection(path);
      return docs.map((d) => ({ ...d.data, id: d.id } as Product));
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ======================= REVIEWS =======================
function sanitizeReviewBase(review: ProductReview) {
  return stripUndefinedDeep({
    id: sanitizeFirestoreId(review.id, 'rev'),
    productId: String(review.productId || 'prod-1').slice(0, 80),
    customerName: (String(review.customerName || '').trim() || 'Customer').slice(0, 120),
    rating: Math.min(5, Math.max(1, Number(review.rating) || 5)),
    comment: (String(review.comment || '').trim() || 'Great product!').slice(0, 1500),
    date: String(review.date || new Date().toLocaleDateString()).slice(0, 64),
    verifiedPurchase: Boolean(review.verifiedPurchase),
    isApproved: review.isApproved !== false
  });
}

export async function saveReviewToFirestore(review: ProductReview): Promise<void> {
  const base = sanitizeReviewBase(review);
  const path = `reviews/${base.id}`;
  try {
    const ref = doc(db, 'reviews', base.id);
    if (!(await canCurrentUserAdministerFirestore())) {
      try {
        await setDoc(ref, { ...base, createdAt: serverTimestamp() });
      } catch (guestErr) {
        if (isIgnorableGuestFirestoreError(guestErr)) return;
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...base, createdAt: serverTimestamp() });
    } else {
      await setDoc(
        ref,
        {
          ...base,
          createdAt: existingSnap.data().createdAt,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteReviewFromFirestore(reviewId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(reviewId, 'rev');
  const path = `reviews/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'reviews', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchApprovedReviewsFromFirestore(): Promise<ProductReview[]> {
  const path = 'reviews';
  if (isFirestoreInQuotaCooldown()) return [];
  if (typeof window !== 'undefined') {
    await testFirestoreConnection();
    if (isFirestoreInQuotaCooldown()) return [];
    if (isFirestoreSdkInOfflineCooldown()) {
      const docs = await fetchFirestoreRestCollection(path);
      return docs
        .map((d) => mapFirestoreDocToReview(d.id, d.data))
        .filter((r) => r.isApproved !== false);
    }
  }
  try {
    const q = query(collection(db, 'reviews'), where('isApproved', '==', true), limit(100));
    const snap = await getDocs(q);
    firestoreLastOfflineAt = 0;
    return snap.docs.map((d) => mapFirestoreDocToReview(d.id, d.data()));
  } catch (error) {
    if (isFirestoreQuotaExceededError(error)) {
      markFirestoreQuotaExceeded();
      return [];
    }
    if (isTransientFirestoreOfflineError(error)) {
      firestoreLastOfflineAt = Date.now();
      const docs = await fetchFirestoreRestCollection(path);
      return docs
        .map((d) => mapFirestoreDocToReview(d.id, d.data))
        .filter((r) => r.isApproved !== false);
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllReviewsFromFirestore(): Promise<ProductReview[]> {
  if (!(await canCurrentUserAdministerFirestore())) return [];
  const path = 'reviews';
  try {
    const snap = await getDocs(collection(db, 'reviews'));
    return snap.docs.map((d) => mapFirestoreDocToReview(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function mapFirestoreDocToReview(id: string, data: Record<string, any>): ProductReview {
  return {
    id: data.id || id,
    productId: String(data.productId || ''),
    customerName: String(data.customerName || 'Customer'),
    rating: Number(data.rating) || 5,
    comment: String(data.comment || ''),
    date: String(data.date || new Date().toLocaleDateString()),
    verifiedPurchase: Boolean(data.verifiedPurchase),
    isApproved: data.isApproved !== false
  };
}

// ======================= MEDIA LIBRARY =======================
export async function saveMediaItemToFirestore(item: MediaItem): Promise<boolean> {
  if (!(await canCurrentUserAdministerFirestore())) return false;
  if (!item.url || (item.url.startsWith('data:') && item.url.length > 240000)) {
    return false;
  }
  const cleanId = sanitizeFirestoreId(item.id, 'med');
  const path = `media_library/${cleanId}`;
  try {
    const payload = stripUndefinedDeep({
      id: cleanId,
      name: (String(item.name || '').trim() || 'Media Item').slice(0, 160),
      url: item.url,
      source: String(item.source || 'upload').slice(0, 40),
      width: Math.max(1, Number(item.width) || 600),
      height: Math.max(1, Number(item.height) || 600),
      sizeKb: Math.max(1, Number(item.sizeKb) || 10),
      mimeType: String(item.mimeType || 'image/jpeg').slice(0, 80),
      createdAt: String(item.createdAt || new Date().toISOString()).slice(0, 64),
      updatedAt: serverTimestamp()
    });
    await setDoc(doc(db, 'media_library', cleanId), payload, { merge: true });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteMediaItemFromFirestore(mediaId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(mediaId, 'med');
  const path = `media_library/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'media_library', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchMediaLibraryFromFirestore(): Promise<MediaItem[]> {
  const path = 'media_library';
  if (typeof window !== 'undefined') {
    await testFirestoreConnection();
    if (isFirestoreSdkInOfflineCooldown()) {
      const docs = await fetchFirestoreRestCollection(path);
      return docs.map((d) => mapFirestoreDocToMedia(d.id, d.data));
    }
  }
  try {
    const snap = await getDocs(collection(db, 'media_library'));
    firestoreLastOfflineAt = 0;
    return snap.docs.map((d) => mapFirestoreDocToMedia(d.id, d.data()));
  } catch (error) {
    if (isTransientFirestoreOfflineError(error)) {
      firestoreLastOfflineAt = Date.now();
      const docs = await fetchFirestoreRestCollection(path);
      return docs.map((d) => mapFirestoreDocToMedia(d.id, d.data));
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function mapFirestoreDocToMedia(id: string, data: Record<string, any>): MediaItem {
  return {
    id: data.id || id,
    name: String(data.name || 'Media'),
    url: String(data.url || ''),
    source: (data.source || 'upload') as MediaItem['source'],
    width: Number(data.width) || 600,
    height: Number(data.height) || 600,
    sizeKb: Number(data.sizeKb) || 50,
    mimeType: String(data.mimeType || 'image/jpeg'),
    createdAt: String(data.createdAt || new Date().toISOString())
  };
}

// ======================= CUSTOMERS & WALLETS (ADMIN-ONLY PII) =======================
export async function saveCustomerToFirestore(customer: CustomerProfile): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = getCustomerFirestoreId(customer);
  const path = `customers/${cleanId}`;
  const rawPhone = String(customer.phone || '').trim();
  const safePhone = (rawPhone.length >= 6 ? rawPhone : '01700000000').slice(0, 32);
  try {
    // Password & browser checkIn state intentionally excluded from Firestore
    const payload = stripUndefinedDeep({
      id: cleanId,
      name: (String(customer.name || '').trim() || 'Customer').slice(0, 120),
      ...(customer.username ? { username: String(customer.username).trim().slice(0, 80) } : {}),
      phone: safePhone,
      email: String(customer.email || '').trim().slice(0, 160),
      address: String(customer.address || '').trim().slice(0, 400),
      district: String(customer.district || 'Dhaka - Inside City').trim().slice(0, 120),
      loyaltyPoints: safeNum(customer.loyaltyPoints, 0),
      walletBalance: safeNum(customer.walletBalance, 0),
      ...(customer.spinBonusBalance !== undefined ? { spinBonusBalance: safeNum(customer.spinBonusBalance, 0) } : {}),
      ...(customer.spinBonusExpiresAt ? { spinBonusExpiresAt: String(customer.spinBonusExpiresAt).slice(0, 64) } : {}),
      ...(customer.lastPurchaseAt ? { lastPurchaseAt: String(customer.lastPurchaseAt).slice(0, 64) } : {}),
      ...(customer.lastWalletCreditAt
        ? { lastWalletCreditAt: String(customer.lastWalletCreditAt).slice(0, 64) }
        : {}),
      browsingHistory: Array.isArray(customer.browsingHistory)
        ? customer.browsingHistory.slice(0, 20)
        : [],
      savedCoupons: Array.isArray(customer.savedCoupons)
        ? customer.savedCoupons.slice(0, 30)
        : [],
      loyaltyHistory: Array.isArray(customer.loyaltyHistory)
        ? customer.loyaltyHistory.slice(0, 40)
        : [],
      updatedAt: serverTimestamp()
    });
    await setDoc(doc(db, 'customers', cleanId), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCustomerFromFirestore(customer: Pick<CustomerProfile, 'phone' | 'email' | 'username'>): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = getCustomerFirestoreId(customer as CustomerProfile);
  const path = `customers/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'customers', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCustomersFromFirestore(): Promise<CustomerProfile[]> {
  if (!(await canCurrentUserAdministerFirestore())) return [];
  const path = 'customers';
  try {
    const snap = await getDocs(collection(db, 'customers'));
    return snap.docs.map((d) => mapFirestoreDocToCustomer(d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function mapFirestoreDocToCustomer(data: Record<string, any>): CustomerProfile {
  return {
    name: String(data.name || 'Customer'),
    username: data.username ? String(data.username) : undefined,
    phone: String(data.phone || ''),
    email: String(data.email || ''),
    address: String(data.address || ''),
    district: String(data.district || 'Dhaka - Inside City'),
    loyaltyPoints: Number(data.loyaltyPoints) || 0,
    walletBalance: Number(data.walletBalance) || 0,
    spinBonusBalance: data.spinBonusBalance !== undefined ? Number(data.spinBonusBalance) || 0 : 0,
    spinBonusExpiresAt: data.spinBonusExpiresAt ? String(data.spinBonusExpiresAt) : undefined,
    lastPurchaseAt: data.lastPurchaseAt ? String(data.lastPurchaseAt) : undefined,
    lastWalletCreditAt: data.lastWalletCreditAt ? String(data.lastWalletCreditAt) : undefined,
    browsingHistory: Array.isArray(data.browsingHistory) ? data.browsingHistory : [],
    savedCoupons: Array.isArray(data.savedCoupons) ? data.savedCoupons : [],
    loyaltyHistory: Array.isArray(data.loyaltyHistory) ? data.loyaltyHistory : []
  };
}

// ======================= WALLET MFS TOP-UPS =======================
function sanitizeWalletTopUpBase(req: WalletTopUpRequest) {
  const safePhone = (String(req.customerPhone || '').trim().length >= 6
    ? String(req.customerPhone).trim()
    : '01700000000'
  ).slice(0, 32);
  const safeSender = (String(req.senderNumber || '').trim().length >= 6
    ? String(req.senderNumber).trim()
    : safePhone
  ).slice(0, 32);
  const safeTrx = (String(req.trxId || '').trim().length >= 2
    ? String(req.trxId).trim()
    : 'TRX00'
  ).slice(0, 80);
  const validMethod =
    req.method === 'bkash' || req.method === 'nagad' || req.method === 'rocket' || req.method === 'upay'
      ? req.method
      : 'bkash';

  return stripUndefinedDeep({
    id: sanitizeFirestoreId(req.id, 'TOPUP'),
    customerName: (String(req.customerName || '').trim() || 'Customer').slice(0, 120),
    customerPhone: safePhone,
    method: validMethod,
    amount: Math.min(500000, Math.max(1, Number(req.amount) || 1)),
    senderNumber: safeSender,
    trxId: safeTrx,
    status:
      req.status === 'approved' || req.status === 'rejected' || req.status === 'pending'
        ? req.status
        : 'pending',
    submittedAt: String(req.createdAt || new Date().toISOString()).slice(0, 64),
    ...(req.processedAt ? { reviewedAt: String(req.processedAt).slice(0, 64) } : {}),
    ...(req.adminNote ? { note: String(req.adminNote).slice(0, 300) } : {}),
    ...(Array.isArray(req.activityLog) ? { activityLog: req.activityLog.slice(0, 50) } : {})
  });
}

export async function saveWalletTopUpToFirestore(req: WalletTopUpRequest): Promise<void> {
  const base = sanitizeWalletTopUpBase(req);
  const path = `wallet_topups/${base.id}`;
  try {
    const ref = doc(db, 'wallet_topups', base.id);
    if (!(await canCurrentUserAdministerFirestore())) {
      try {
        await setDoc(ref, {
          ...base,
          status: 'pending',
          createdAt: serverTimestamp()
        });
      } catch (guestErr) {
        if (isIgnorableGuestFirestoreError(guestErr)) return;
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...base, createdAt: serverTimestamp() });
    } else {
      await setDoc(
        ref,
        {
          ...base,
          createdAt: existingSnap.data().createdAt,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteWalletTopUpFromFirestore(topUpId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(topUpId, 'TOPUP');
  const path = `wallet_topups/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'wallet_topups', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchWalletTopUpsFromFirestore(): Promise<WalletTopUpRequest[]> {
  if (!(await canCurrentUserAdministerFirestore())) return [];
  const path = 'wallet_topups';
  try {
    const snap = await getDocs(collection(db, 'wallet_topups'));
    return snap.docs.map((d) => mapFirestoreDocToWalletTopUp(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function mapFirestoreDocToWalletTopUp(id: string, data: Record<string, any>): WalletTopUpRequest {
  return {
    id: data.id || id,
    customerName: String(data.customerName || 'Customer'),
    customerPhone: String(data.customerPhone || ''),
    method: (data.method || 'bkash') as WalletTopUpRequest['method'],
    amount: Number(data.amount) || 0,
    senderNumber: String(data.senderNumber || ''),
    trxId: String(data.trxId || ''),
    status: (data.status || 'pending') as WalletTopUpRequest['status'],
    adminNote: data.note ? String(data.note) : undefined,
    createdAt: String(data.submittedAt || new Date().toISOString()),
    processedAt: data.reviewedAt ? String(data.reviewedAt) : undefined,
    activityLog: Array.isArray(data.activityLog) ? data.activityLog : undefined
  };
}

// ======================= ABANDONED CARTS =======================
function sanitizeAbandonedCartBase(cart: AbandonedCart) {
  const safePhone = (String(cart.customerPhone || '').trim().length >= 6
    ? String(cart.customerPhone).trim()
    : '01700000000'
  ).slice(0, 32);

  const safeItems = (cart.items || []).slice(0, 40).map((it) => ({
    quantity: Math.max(1, Number(it.quantity) || 1),
    ...(it.selectedColor ? { selectedColor: String(it.selectedColor).slice(0, 40) } : {}),
    ...(it.selectedSize ? { selectedSize: String(it.selectedSize).slice(0, 40) } : {}),
    product: stripUndefinedDeep({
      id: sanitizeFirestoreId(it.product?.id || 'prod', 'prod'),
      title: String(it.product?.title || 'Product').slice(0, 180),
      titleBn: String(it.product?.titleBn || it.product?.title || 'পণ্য').slice(0, 200),
      price: safeNum(it.product?.price, 0),
      originalPrice: safeNum(it.product?.originalPrice, safeNum(it.product?.price, 0)),
      images: (it.product?.images || [])
        .filter((u) => typeof u === 'string' && (!u.startsWith('data:') || u.length < 25000))
        .slice(0, 2)
    })
  }));

  return stripUndefinedDeep({
    id: sanitizeFirestoreId(cart.id, 'cart'),
    ...(cart.customerName ? { customerName: String(cart.customerName).slice(0, 120) } : {}),
    customerPhone: safePhone,
    ...(cart.customerAddress ? { customerAddress: String(cart.customerAddress).slice(0, 400) } : {}),
    ...(cart.customerDistrict ? { customerDistrict: String(cart.customerDistrict).slice(0, 120) } : {}),
    items: safeItems.length > 0 ? safeItems : [{ quantity: 1, product: { id: 'item-1', title: 'Cart Item', price: safeNum(cart.total, 0) } }],
    totalValue: safeNum(cart.total, 0),
    abandonedAt: String(cart.createdAt || new Date().toISOString()).slice(0, 64),
    whatsappSent: Boolean(cart.whatsappSent),
    recovered: Boolean(cart.recovered),
    ...(cart.recoveredAt ? { recoveredAt: String(cart.recoveredAt).slice(0, 64) } : {})
  });
}

const guestCreatedAbandonedCartIds = new Set<string>();

export async function saveAbandonedCartToFirestore(cart: AbandonedCart): Promise<void> {
  const base = sanitizeAbandonedCartBase(cart);
  const path = `abandoned_carts/${base.id}`;
  try {
    const ref = doc(db, 'abandoned_carts', base.id);
    const isAdminAuth = await canCurrentUserAdministerFirestore();
    if (!isAdminAuth) {
      // Guest / non-admin browsers only have Firestore `create` permission; skip repeat overwrites
      if (guestCreatedAbandonedCartIds.has(base.id)) return;
      guestCreatedAbandonedCartIds.add(base.id);
      try {
        await setDoc(ref, { ...base, createdAt: serverTimestamp() });
      } catch (guestErr: any) {
        const msg = String(guestErr?.message || guestErr?.code || '').toLowerCase();
        if (msg.includes('permission') || msg.includes('insufficient')) {
          return;
        }
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...base, createdAt: serverTimestamp() });
    } else {
      await setDoc(
        ref,
        {
          ...base,
          createdAt: existingSnap.data().createdAt,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAbandonedCartFromFirestore(cartId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(cartId, 'cart');
  const path = `abandoned_carts/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'abandoned_carts', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchAbandonedCartsFromFirestore(): Promise<AbandonedCart[]> {
  if (!(await canCurrentUserAdministerFirestore())) return [];
  const path = 'abandoned_carts';
  try {
    const snap = await getDocs(collection(db, 'abandoned_carts'));
    return snap.docs.map((d) => mapFirestoreDocToAbandonedCart(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function mapFirestoreDocToAbandonedCart(id: string, data: Record<string, any>): AbandonedCart {
  return {
    id: data.id || id,
    customerName: data.customerName ? String(data.customerName) : undefined,
    customerPhone: String(data.customerPhone || ''),
    customerAddress: data.customerAddress ? String(data.customerAddress) : undefined,
    customerDistrict: data.customerDistrict ? String(data.customerDistrict) : undefined,
    items: Array.isArray(data.items) ? data.items : [],
    total: Number(data.totalValue) || 0,
    createdAt: String(data.abandonedAt || new Date().toISOString()),
    recovered: Boolean(data.recovered),
    recoveredAt: data.recoveredAt ? String(data.recoveredAt) : undefined,
    whatsappSent: Boolean(data.whatsappSent)
  };
}

// ======================= PRICE ALERTS =======================
function sanitizePriceAlertBase(alert: PriceAlert) {
  return stripUndefinedDeep({
    id: sanitizeFirestoreId(alert.id, 'alert'),
    productId: String(alert.productId || 'prod-1').slice(0, 80),
    productTitle: String(alert.productTitle || '').slice(0, 200),
    productTitleBn: String(alert.productTitleBn || '').slice(0, 240),
    currentPrice: safeNum(alert.currentPrice, 0),
    contact: (String(alert.contact || '').trim() || '01700000000').slice(0, 160),
    targetPrice: Math.max(1, Number(alert.targetPrice) || 1),
    dateLabel: String(alert.createdAt || new Date().toLocaleDateString()).slice(0, 64),
    status: alert.status === 'notified' ? 'notified' : 'active'
  });
}

export async function savePriceAlertToFirestore(alert: PriceAlert): Promise<void> {
  const base = sanitizePriceAlertBase(alert);
  const path = `price_alerts/${base.id}`;
  try {
    const ref = doc(db, 'price_alerts', base.id);
    if (!(await canCurrentUserAdministerFirestore())) {
      try {
        await setDoc(ref, { ...base, createdAt: serverTimestamp() });
      } catch (guestErr) {
        if (isIgnorableGuestFirestoreError(guestErr)) return;
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...base, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...base, createdAt: existingSnap.data().createdAt }, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePriceAlertFromFirestore(alertId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(alertId, 'alert');
  try {
    await deleteDoc(doc(db, 'price_alerts', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `price_alerts/${cleanId}`);
  }
}

export async function fetchPriceAlertsFromFirestore(): Promise<PriceAlert[]> {
  if (!(await canCurrentUserAdministerFirestore())) return [];
  const path = 'price_alerts';
  try {
    const snap = await getDocs(collection(db, 'price_alerts'));
    return snap.docs.map((d) => mapFirestoreDocToPriceAlert(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function mapFirestoreDocToPriceAlert(id: string, data: Record<string, any>): PriceAlert {
  return {
    id: data.id || id,
    productId: String(data.productId || ''),
    productTitle: String(data.productTitle || ''),
    productTitleBn: String(data.productTitleBn || ''),
    contact: String(data.contact || ''),
    currentPrice: Number(data.currentPrice) || 0,
    targetPrice: Number(data.targetPrice) || 0,
    createdAt: String(data.dateLabel || new Date().toLocaleDateString()),
    status: data.status === 'notified' ? 'notified' : 'active'
  };
}

// ======================= OUT-OF-STOCK WAITLIST ('Waitlist' collection) =======================
export async function saveWaitlistEntryToFirestore(entry: WaitlistEntry): Promise<void> {
  const cleanId = sanitizeFirestoreId(entry.id, 'wait');
  const path = `Waitlist/${cleanId}`;
  try {
    const ref = doc(db, 'Waitlist', cleanId);
    const base = stripUndefinedDeep({
      id: cleanId,
      productId: String(entry.productId || 'prod-1').slice(0, 80),
      productTitle: String(entry.productTitle || '').slice(0, 200),
      productTitleBn: String(entry.productTitleBn || '').slice(0, 240),
      contact: String(entry.contact || '').trim().slice(0, 160),
      contactType: entry.contactType === 'email' ? 'email' : 'phone',
      status: entry.status === 'notified' ? 'notified' : 'waiting'
    });
    if (!(await canCurrentUserAdministerFirestore())) {
      try {
        await setDoc(ref, { ...base, status: 'waiting', createdAt: serverTimestamp() });
      } catch (guestErr) {
        if (isIgnorableGuestFirestoreError(guestErr)) return;
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...base, status: 'waiting', createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...base, createdAt: existingSnap.data().createdAt }, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchWaitlistFromFirestore(): Promise<WaitlistEntry[]> {
  if (!(await canCurrentUserAdministerFirestore())) return [];
  const path = 'Waitlist';
  try {
    const snap = await getDocs(collection(db, 'Waitlist'));
    return snap.docs.map((d) => mapFirestoreDocToWaitlist(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteWaitlistEntryFromFirestore(id: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(id, 'wait');
  const path = `Waitlist/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'Waitlist', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function mapFirestoreDocToWaitlist(id: string, data: Record<string, any>): WaitlistEntry {
  const createdTs = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : undefined;
  return {
    id: data.id || id,
    productId: String(data.productId || ''),
    productTitle: String(data.productTitle || ''),
    productTitleBn: String(data.productTitleBn || ''),
    contact: String(data.contact || ''),
    contactType: data.contactType === 'email' ? 'email' : 'phone',
    status: data.status === 'notified' ? 'notified' : 'waiting',
    createdAt: createdTs || String(data.createdAt || new Date().toISOString())
  };
}

// ======================= STAFF USERS =======================
export async function saveStaffUserToFirestore(user: UserStaff): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(user.id, 'usr');
  const path = `staff_users/${cleanId}`;
  try {
    const payload = stripUndefinedDeep({
      id: cleanId,
      name: (String(user.name || '').trim() || 'Staff User').slice(0, 120),
      email: (String(user.email || '').trim() || 'staff@buyonebd.com').slice(0, 160),
      ...(user.phone ? { phone: String(user.phone).trim().slice(0, 32) } : {}),
      role: user.role || 'order_manager',
      status: user.isActive ? 'active' : 'inactive',
      createdAtLabel: String(user.createdAt || new Date().toISOString()).slice(0, 64),
      updatedAt: serverTimestamp()
    });
    await setDoc(doc(db, 'staff_users', cleanId), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteStaffUserFromFirestore(userId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(userId, 'usr');
  const path = `staff_users/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'staff_users', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchStaffUsersFromFirestore(): Promise<UserStaff[]> {
  if (!(await canCurrentUserAdministerFirestore())) return [];
  const path = 'staff_users';
  try {
    const snap = await getDocs(collection(db, 'staff_users'));
    return snap.docs.map((d) => mapFirestoreDocToStaffUser(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function mapFirestoreDocToStaffUser(id: string, data: Record<string, any>): UserStaff {
  return {
    id: data.id || id,
    name: String(data.name || 'Staff'),
    email: String(data.email || ''),
    phone: data.phone ? String(data.phone) : undefined,
    role: (data.role || 'order_manager') as UserStaff['role'],
    isActive: data.status !== 'inactive',
    createdAt: String(data.createdAtLabel || new Date().toISOString())
  };
}

// ======================= ADMINS =======================
export async function ensureAdminDocInFirestore(): Promise<void> {
  const u = auth.currentUser;
  if (!u || !u.email) return;
  try {
    await setDoc(
      doc(db, 'admins', u.uid),
      {
        uid: u.uid,
        email: u.email,
        createdAt: serverTimestamp()
      },
      { merge: true }
    );
  } catch {
    // non-fatal if non-admin user probes
  }
}

// ======================= RESELLER & WHOLESALE B2B =======================
export async function saveResellerToFirestore(reseller: ResellerAccount): Promise<void> {
  const cleanId = sanitizeFirestoreId(reseller.id, 'res');
  const path = `resellers/${cleanId}`;
  try {
    const ref = doc(db, 'resellers', cleanId);
    const payload = stripUndefinedDeep({
      id: cleanId,
      name: (String(reseller.name || '').trim() || 'Reseller').slice(0, 120),
      phone: (String(reseller.phone || '').trim() || '01700000000').slice(0, 32),
      ...(reseller.email ? { email: String(reseller.email).trim().slice(0, 160) } : {}),
      district: String(reseller.district || 'Dhaka - Inside City').slice(0, 120),
      ...(reseller.address ? { address: String(reseller.address).slice(0, 400) } : {}),
      ...(reseller.fbPageUrl ? { fbPageUrl: String(reseller.fbPageUrl).slice(0, 240) } : {}),
      ...(reseller.bkashNumber ? { bkashNumber: String(reseller.bkashNumber).slice(0, 32) } : {}),
      ...(reseller.nagadNumber ? { nagadNumber: String(reseller.nagadNumber).slice(0, 32) } : {}),
      ...(reseller.bankDetails ? { bankDetails: String(reseller.bankDetails).slice(0, 300) } : {}),
      resellerCode: String(reseller.resellerCode || `RES-${cleanId.slice(-4)}`).slice(0, 40),
      commissionPercent: safeNum(reseller.commissionPercent, 18),
      walletBalance: safeNum(reseller.walletBalance, 0),
      totalEarnings: safeNum(reseller.totalEarnings, 0),
      totalOrders: Math.max(0, Math.round(Number(reseller.totalOrders) || 0)),
      status: reseller.status === 'approved' || reseller.status === 'suspended' ? reseller.status : 'pending'
    });
    if (!(await canCurrentUserAdministerFirestore())) {
      try {
        await setDoc(ref, { ...payload, status: 'pending', createdAt: serverTimestamp() });
      } catch (guestErr) {
        if (isIgnorableGuestFirestoreError(guestErr)) return;
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: existingSnap.data().createdAt, updatedAt: serverTimestamp() }, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchResellersFromFirestore(): Promise<ResellerAccount[]> {
  if (!(await canCurrentUserAdministerFirestore())) return [];
  try {
    const snap = await getDocs(collection(db, 'resellers'));
    return snap.docs.map((d) => {
      const data = d.data();
      const createdTs = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : undefined;
      return {
        id: data.id || d.id,
        name: String(data.name || ''),
        phone: String(data.phone || ''),
        email: data.email ? String(data.email) : undefined,
        district: String(data.district || 'Dhaka - Inside City'),
        address: data.address ? String(data.address) : undefined,
        fbPageUrl: data.fbPageUrl ? String(data.fbPageUrl) : undefined,
        bkashNumber: data.bkashNumber ? String(data.bkashNumber) : undefined,
        nagadNumber: data.nagadNumber ? String(data.nagadNumber) : undefined,
        bankDetails: data.bankDetails ? String(data.bankDetails) : undefined,
        resellerCode: String(data.resellerCode || ''),
        commissionPercent: Number(data.commissionPercent) || 18,
        walletBalance: Number(data.walletBalance) || 0,
        totalEarnings: Number(data.totalEarnings) || 0,
        totalOrders: Number(data.totalOrders) || 0,
        status: (data.status || 'pending') as ResellerAccount['status'],
        createdAt: createdTs || String(data.createdAt || new Date().toISOString())
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'resellers');
  }
}

export async function saveResellerPayoutToFirestore(payout: ResellerPayoutRequest): Promise<void> {
  const cleanId = sanitizeFirestoreId(payout.id, 'pay');
  const path = `reseller_payouts/${cleanId}`;
  try {
    const ref = doc(db, 'reseller_payouts', cleanId);
    const payload = stripUndefinedDeep({
      id: cleanId,
      resellerId: String(payout.resellerId || '').slice(0, 80),
      resellerName: String(payout.resellerName || 'Reseller').slice(0, 120),
      resellerPhone: String(payout.resellerPhone || '').slice(0, 32),
      method: payout.method || 'bkash',
      accountNumber: String(payout.accountNumber || '').slice(0, 160),
      amount: Math.max(1, safeNum(payout.amount, 1)),
      status: payout.status || 'pending',
      ...(payout.trxId ? { trxId: String(payout.trxId).slice(0, 80) } : {}),
      ...(payout.note ? { note: String(payout.note).slice(0, 300) } : {}),
      submittedAt: String(payout.createdAt || new Date().toISOString()).slice(0, 64),
      ...(payout.processedAt ? { processedAt: String(payout.processedAt).slice(0, 64) } : {})
    });
    if (!(await canCurrentUserAdministerFirestore())) {
      try {
        await setDoc(ref, { ...payload, status: 'pending', createdAt: serverTimestamp() });
      } catch (guestErr) {
        if (isIgnorableGuestFirestoreError(guestErr)) return;
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: existingSnap.data().createdAt, updatedAt: serverTimestamp() }, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchResellerPayoutsFromFirestore(): Promise<ResellerPayoutRequest[]> {
  if (!(await canCurrentUserAdministerFirestore())) return [];
  try {
    const snap = await getDocs(collection(db, 'reseller_payouts'));
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id || d.id,
        resellerId: String(data.resellerId || ''),
        resellerName: String(data.resellerName || ''),
        resellerPhone: String(data.resellerPhone || ''),
        method: (data.method || 'bkash') as ResellerPayoutRequest['method'],
        accountNumber: String(data.accountNumber || ''),
        amount: Number(data.amount) || 0,
        status: (data.status || 'pending') as ResellerPayoutRequest['status'],
        trxId: data.trxId ? String(data.trxId) : undefined,
        note: data.note ? String(data.note) : undefined,
        createdAt: String(data.submittedAt || new Date().toISOString()),
        processedAt: data.processedAt ? String(data.processedAt) : undefined
      } as ResellerPayoutRequest;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'reseller_payouts');
  }
}

export async function saveWholesalerToFirestore(buyer: WholesaleAccount): Promise<void> {
  const cleanId = sanitizeFirestoreId(buyer.id, 'whs');
  const path = `wholesalers/${cleanId}`;
  try {
    const ref = doc(db, 'wholesalers', cleanId);
    const payload = stripUndefinedDeep({
      id: cleanId,
      contactName: (String(buyer.contactName || '').trim() || 'Buyer').slice(0, 120),
      companyName: (String(buyer.companyName || '').trim() || 'Company').slice(0, 160),
      phone: (String(buyer.phone || '').trim() || '01700000000').slice(0, 32),
      ...(buyer.email ? { email: String(buyer.email).trim().slice(0, 160) } : {}),
      ...(buyer.tradeLicenseNo ? { tradeLicenseNo: String(buyer.tradeLicenseNo).slice(0, 80) } : {}),
      ...(buyer.nidNumber ? { nidNumber: String(buyer.nidNumber).slice(0, 40) } : {}),
      district: String(buyer.district || 'Dhaka - Inside City').slice(0, 120),
      address: String(buyer.address || 'Bangladesh').slice(0, 400),
      businessType: buyer.businessType || 'Retail Shop',
      ...(buyer.monthlyVolumeEstimate ? { monthlyVolumeEstimate: String(buyer.monthlyVolumeEstimate).slice(0, 80) } : {}),
      tier: buyer.tier === 'Gold' || buyer.tier === 'Platinum' ? buyer.tier : 'Silver',
      extraDiscountPercent: safeNum(buyer.extraDiscountPercent, 5),
      ...(buyer.creditLimitBdt !== undefined ? { creditLimitBdt: safeNum(buyer.creditLimitBdt, 0) } : {}),
      ...(buyer.creditUsedBdt !== undefined ? { creditUsedBdt: safeNum(buyer.creditUsedBdt, 0) } : {}),
      ...(buyer.paymentTerms ? { paymentTerms: String(buyer.paymentTerms).slice(0, 40) } : {}),
      status: buyer.status === 'approved' || buyer.status === 'suspended' ? buyer.status : 'pending'
    });
    if (!(await canCurrentUserAdministerFirestore())) {
      try {
        await setDoc(ref, { ...payload, status: 'pending', createdAt: serverTimestamp() });
      } catch (guestErr) {
        if (isIgnorableGuestFirestoreError(guestErr)) return;
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: existingSnap.data().createdAt, updatedAt: serverTimestamp() }, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchWholesalersFromFirestore(): Promise<WholesaleAccount[]> {
  if (!(await canCurrentUserAdministerFirestore())) return [];
  try {
    const snap = await getDocs(collection(db, 'wholesalers'));
    return snap.docs.map((d) => {
      const data = d.data();
      const createdTs = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : undefined;
      return {
        id: data.id || d.id,
        contactName: String(data.contactName || ''),
        companyName: String(data.companyName || ''),
        phone: String(data.phone || ''),
        email: data.email ? String(data.email) : undefined,
        tradeLicenseNo: data.tradeLicenseNo ? String(data.tradeLicenseNo) : undefined,
        nidNumber: data.nidNumber ? String(data.nidNumber) : undefined,
        district: String(data.district || 'Dhaka - Inside City'),
        address: String(data.address || ''),
        businessType: (data.businessType || 'Retail Shop') as WholesaleAccount['businessType'],
        monthlyVolumeEstimate: data.monthlyVolumeEstimate ? String(data.monthlyVolumeEstimate) : undefined,
        tier: (data.tier || 'Silver') as WholesaleAccount['tier'],
        extraDiscountPercent: Number(data.extraDiscountPercent) || 5,
        creditLimitBdt: data.creditLimitBdt !== undefined ? Number(data.creditLimitBdt) : undefined,
        creditUsedBdt: data.creditUsedBdt !== undefined ? Number(data.creditUsedBdt) : undefined,
        paymentTerms: data.paymentTerms ? (String(data.paymentTerms) as WholesaleAccount['paymentTerms']) : undefined,
        status: (data.status || 'pending') as WholesaleAccount['status'],
        createdAt: createdTs || String(data.createdAt || new Date().toISOString())
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'wholesalers');
  }
}

export async function saveWholesaleQuoteToFirestore(quote: WholesaleQuoteRequest): Promise<void> {
  const cleanId = sanitizeFirestoreId(quote.id, 'qt');
  const path = `wholesale_quotes/${cleanId}`;
  try {
    const ref = doc(db, 'wholesale_quotes', cleanId);
    const payload = stripUndefinedDeep({
      id: cleanId,
      wholesalerId: String(quote.wholesalerId || '').slice(0, 80),
      companyName: String(quote.companyName || 'Company').slice(0, 160),
      phone: String(quote.phone || '').slice(0, 32),
      ...(quote.productId ? { productId: String(quote.productId).slice(0, 80) } : {}),
      productTitle: String(quote.productTitle || 'Bulk Order').slice(0, 200),
      requestedQty: Math.max(1, Math.round(Number(quote.requestedQty) || 1)),
      ...(quote.targetUnitPrice !== undefined ? { targetUnitPrice: safeNum(quote.targetUnitPrice, 0) } : {}),
      ...(quote.adminQuotedPrice !== undefined ? { adminQuotedPrice: safeNum(quote.adminQuotedPrice, 0) } : {}),
      ...(quote.notes ? { notes: String(quote.notes).slice(0, 500) } : {}),
      status: quote.status || 'pending',
      submittedAt: String(quote.createdAt || new Date().toISOString()).slice(0, 64)
    });
    if (!(await canCurrentUserAdministerFirestore())) {
      try {
        await setDoc(ref, { ...payload, status: 'pending', createdAt: serverTimestamp() });
      } catch (guestErr) {
        if (isIgnorableGuestFirestoreError(guestErr)) return;
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: existingSnap.data().createdAt, updatedAt: serverTimestamp() }, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteResellerFromFirestore(resellerId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(resellerId, 'res');
  try {
    await deleteDoc(doc(db, 'resellers', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `resellers/${cleanId}`);
  }
}

export async function deleteResellerPayoutFromFirestore(payoutId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(payoutId, 'pay');
  try {
    await deleteDoc(doc(db, 'reseller_payouts', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `reseller_payouts/${cleanId}`);
  }
}

export async function deleteWholesalerFromFirestore(wholesalerId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(wholesalerId, 'whs');
  try {
    await deleteDoc(doc(db, 'wholesalers', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `wholesalers/${cleanId}`);
  }
}

export async function deleteWholesaleQuoteFromFirestore(quoteId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(quoteId, 'qt');
  try {
    await deleteDoc(doc(db, 'wholesale_quotes', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `wholesale_quotes/${cleanId}`);
  }
}

// ======================= AI REVIEW QUEUE =======================
export async function saveAIReviewTaskToFirestore(task: AIReviewTask) {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(task.id, 'aiq');
  const path = `ai_review_queue/${cleanId}`;
  try {
    const cleanPayload = stripUndefinedDeep({
      id: cleanId,
      actionType: String(task.actionType || 'confirm_order').slice(0, 60),
      title: String(task.title || 'AI Task').slice(0, 200),
      ...(task.titleBn ? { titleBn: String(task.titleBn).slice(0, 240) } : {}),
      ...(task.summary ? { summary: String(task.summary).slice(0, 500) } : {}),
      ...(task.summaryBn ? { summaryBn: String(task.summaryBn).slice(0, 500) } : {}),
      targetType: String(task.targetType || 'order').slice(0, 40),
      targetId: String(task.targetId || cleanId).slice(0, 120),
      payload: stripUndefinedDeep(task.payload || {}),
      priority: task.priority || 'medium',
      confidence: Number.isFinite(task.confidence) ? Number(task.confidence) : 90,
      ...(task.reasoning ? { reasoning: String(task.reasoning).slice(0, 500) } : {}),
      ...(task.reasoningBn ? { reasoningBn: String(task.reasoningBn).slice(0, 500) } : {}),
      status: task.status || 'pending_review',
      createdAt: String(task.createdAt || new Date().toISOString()).slice(0, 64),
      ...(task.executedAt ? { executedAt: String(task.executedAt).slice(0, 64) } : {}),
      ...(task.executionResult ? { executionResult: String(task.executionResult).slice(0, 300) } : {}),
      updatedAt: serverTimestamp()
    });
    await setDoc(doc(db, 'ai_review_queue', cleanId), cleanPayload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAIReviewTaskFromFirestore(taskId: string) {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(taskId, 'aiq');
  try {
    await deleteDoc(doc(db, 'ai_review_queue', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `ai_review_queue/${cleanId}`);
  }
}

export async function fetchAIReviewQueueFromFirestore(): Promise<AIReviewTask[]> {
  if (!(await canCurrentUserAdministerFirestore())) return [];
  try {
    const snap = await getDocs(collection(db, 'ai_review_queue'));
    return snap.docs.map((d) => d.data() as AIReviewTask);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ai_review_queue');
    return [];
  }
}

// ======================= BLOG POSTS =======================
export async function saveBlogPostToFirestore(post: BlogPost): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(post.id, 'blog');
  const path = `blog_posts/${cleanId}`;
  try {
    const cleanCover =
      post.coverImage && (!post.coverImage.startsWith('data:') || post.coverImage.length < 240000)
        ? post.coverImage
        : '';
    const payload = stripUndefinedDeep({
      id: cleanId,
      title: (String(post.title || '').trim() || 'Untitled Article').slice(0, 240),
      titleBn: String(post.titleBn || post.title || '').slice(0, 240),
      slug: sanitizeFirestoreId(post.slug || cleanId, 'article').slice(0, 160),
      excerpt: String(post.excerpt || '').slice(0, 600),
      excerptBn: String(post.excerptBn || '').slice(0, 600),
      content: String(post.content || '').slice(0, 30000),
      contentBn: String(post.contentBn || '').slice(0, 30000),
      category: String(post.category || 'Shopping Guide').slice(0, 80),
      categoryBn: String(post.categoryBn || 'শপিং গাইড').slice(0, 80),
      coverImage: cleanCover,
      author: String(post.author || 'BuyOne Editorial').slice(0, 120),
      tags: Array.isArray(post.tags) ? post.tags.slice(0, 25) : [],
      ...(post.seoTitle ? { seoTitle: String(post.seoTitle).slice(0, 240) } : {}),
      ...(post.seoDescription ? { seoDescription: String(post.seoDescription).slice(0, 500) } : {}),
      readTimeMinutes: Math.max(1, Number(post.readTimeMinutes) || 3),
      viewsCount: Math.max(0, Number(post.viewsCount) || 0),
      isPublished: post.isPublished !== false,
      publishedAt: String(post.publishedAt || new Date().toISOString()).slice(0, 64),
      createdAt: String(post.createdAt || new Date().toISOString()).slice(0, 64),
      updatedAt: serverTimestamp()
    });
    await setDoc(doc(db, 'blog_posts', cleanId), payload, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteBlogPostFromFirestore(blogId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(blogId, 'blog');
  try {
    await deleteDoc(doc(db, 'blog_posts', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `blog_posts/${cleanId}`);
  }
}

export async function fetchBlogPostsFromFirestore(publishedOnly = true): Promise<BlogPost[]> {
  if (isFirestoreInQuotaCooldown()) return [];
  if (typeof window !== 'undefined') {
    await testFirestoreConnection();
    if (isFirestoreInQuotaCooldown()) return [];
    if (isFirestoreSdkInOfflineCooldown()) {
      const docs = await fetchFirestoreRestCollection('blog_posts');
      const mapped = docs.map((d) => ({ ...d.data, id: d.id } as BlogPost));
      return publishedOnly ? mapped.filter((b) => b.isPublished !== false) : mapped;
    }
  }
  try {
    const col = collection(db, 'blog_posts');
    const isAdmin = !publishedOnly ? await canCurrentUserAdministerFirestore() : false;
    const q = isAdmin ? query(col, limit(100)) : query(col, where('isPublished', '==', true), limit(100));
    const snap = await getDocs(q);
    firestoreLastOfflineAt = 0;
    return snap.docs.map((d) => ({ ...d.data(), id: d.id } as BlogPost));
  } catch (error) {
    if (isFirestoreQuotaExceededError(error)) {
      markFirestoreQuotaExceeded();
      return [];
    }
    if (isTransientFirestoreOfflineError(error)) {
      firestoreLastOfflineAt = Date.now();
      const docs = await fetchFirestoreRestCollection('blog_posts');
      const mapped = docs.map((d) => ({ ...d.data, id: d.id } as BlogPost));
      return publishedOnly ? mapped.filter((b) => b.isPublished !== false) : mapped;
    }
    handleFirestoreError(error, OperationType.LIST, 'blog_posts');
    return [];
  }
}

// ======================= RESELLER TOP-UPS =======================
export async function saveResellerTopUpToFirestore(topUp: ResellerTopUpRequest): Promise<void> {
  const cleanId = sanitizeFirestoreId(topUp.id, 'rtop');
  const path = `reseller_topups/${cleanId}`;
  try {
    const ref = doc(db, 'reseller_topups', cleanId);
    const base = stripUndefinedDeep({
      id: cleanId,
      resellerId: String(topUp.resellerId || '').slice(0, 80),
      resellerName: String(topUp.resellerName || 'Reseller').slice(0, 120),
      resellerPhone: String(topUp.resellerPhone || '').slice(0, 32),
      method: topUp.method || 'bkash',
      amount: Math.min(500000, Math.max(1, safeNum(topUp.amount, 1))),
      senderNumber: String(topUp.senderNumber || '').slice(0, 32),
      trxId: (String(topUp.trxId || '').trim() || 'TRX00').slice(0, 80),
      status: topUp.status === 'approved' || topUp.status === 'rejected' ? topUp.status : 'pending',
      ...(topUp.note ? { note: String(topUp.note).slice(0, 300) } : {}),
      submittedAt: String(topUp.createdAt || new Date().toISOString()).slice(0, 64),
      ...(topUp.processedAt ? { processedAt: String(topUp.processedAt).slice(0, 64) } : {})
    });
    if (!(await canCurrentUserAdministerFirestore())) {
      try {
        await setDoc(ref, { ...base, status: 'pending', createdAt: serverTimestamp() });
      } catch (guestErr) {
        if (isIgnorableGuestFirestoreError(guestErr)) return;
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...base, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...base, createdAt: existingSnap.data().createdAt, updatedAt: serverTimestamp() }, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ======================= AFFILIATE SYSTEM =======================
export async function saveAffiliateToFirestore(affiliate: AffiliateAccount): Promise<void> {
  const cleanId = sanitizeFirestoreId(affiliate.id, 'aff');
  const path = `affiliates/${cleanId}`;
  try {
    const ref = doc(db, 'affiliates', cleanId);
    const payload = stripUndefinedDeep({
      id: cleanId,
      name: (String(affiliate.name || '').trim() || 'Affiliate').slice(0, 120),
      phone: (String(affiliate.phone || '').trim() || '01700000000').slice(0, 32),
      ...(affiliate.email ? { email: String(affiliate.email).trim().slice(0, 160) } : {}),
      ...(affiliate.district ? { district: String(affiliate.district).slice(0, 120) } : {}),
      ...(affiliate.channelUrl ? { channelUrl: String(affiliate.channelUrl).slice(0, 240) } : {}),
      ...(affiliate.bkashNumber ? { bkashNumber: String(affiliate.bkashNumber).slice(0, 32) } : {}),
      ...(affiliate.nagadNumber ? { nagadNumber: String(affiliate.nagadNumber).slice(0, 32) } : {}),
      ...(affiliate.bankDetails ? { bankDetails: String(affiliate.bankDetails).slice(0, 300) } : {}),
      affiliateCode: String(affiliate.affiliateCode || `AFF-${cleanId.slice(-4)}`).slice(0, 40),
      commissionPercent: safeNum(affiliate.commissionPercent, 8),
      clicksCount: Math.max(0, Math.round(Number(affiliate.clicksCount) || 0)),
      totalOrders: Math.max(0, Math.round(Number(affiliate.totalOrders) || 0)),
      walletBalance: safeNum(affiliate.walletBalance, 0),
      totalEarnings: safeNum(affiliate.totalEarnings, 0),
      status: affiliate.status === 'approved' || affiliate.status === 'suspended' ? affiliate.status : 'pending'
    });
    if (!(await canCurrentUserAdministerFirestore())) {
      try {
        await setDoc(ref, { ...payload, status: 'pending', createdAt: serverTimestamp() });
      } catch (guestErr) {
        if (isIgnorableGuestFirestoreError(guestErr)) return;
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: existingSnap.data().createdAt, updatedAt: serverTimestamp() }, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAffiliateFromFirestore(affiliateId: string): Promise<void> {
  if (!(await canCurrentUserAdministerFirestore())) return;
  const cleanId = sanitizeFirestoreId(affiliateId, 'aff');
  try {
    await deleteDoc(doc(db, 'affiliates', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `affiliates/${cleanId}`);
  }
}

export async function saveAffiliateConversionToFirestore(conv: AffiliateConversion): Promise<void> {
  const cleanId = sanitizeFirestoreId(conv.id, 'affc');
  const path = `affiliate_conversions/${cleanId}`;
  try {
    const ref = doc(db, 'affiliate_conversions', cleanId);
    const payload = stripUndefinedDeep({
      id: cleanId,
      affiliateId: String(conv.affiliateId || '').slice(0, 80),
      affiliateCode: String(conv.affiliateCode || '').slice(0, 40),
      orderId: String(conv.orderId || '').slice(0, 80),
      customerName: String(conv.customerName || 'Customer').slice(0, 120),
      orderTotal: safeNum(conv.orderTotal, 0),
      commissionPercent: safeNum(conv.commissionPercent, 8),
      commissionAmount: safeNum(conv.commissionAmount, 0),
      status: conv.status === 'credited' || conv.status === 'cancelled' ? conv.status : 'pending',
      submittedAt: String(conv.createdAt || new Date().toISOString()).slice(0, 64)
    });
    if (!(await canCurrentUserAdministerFirestore())) {
      try {
        await setDoc(ref, { ...payload, status: 'pending', createdAt: serverTimestamp() });
      } catch (guestErr) {
        if (isIgnorableGuestFirestoreError(guestErr)) return;
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: existingSnap.data().createdAt, updatedAt: serverTimestamp() }, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveAffiliatePayoutToFirestore(payout: AffiliatePayoutRequest): Promise<void> {
  const cleanId = sanitizeFirestoreId(payout.id, 'affp');
  const path = `affiliate_payouts/${cleanId}`;
  try {
    const ref = doc(db, 'affiliate_payouts', cleanId);
    const payload = stripUndefinedDeep({
      id: cleanId,
      affiliateId: String(payout.affiliateId || '').slice(0, 80),
      affiliateName: String(payout.affiliateName || 'Affiliate').slice(0, 120),
      affiliatePhone: String(payout.affiliatePhone || '').slice(0, 32),
      method: payout.method || 'bkash',
      accountNumber: String(payout.accountNumber || '').slice(0, 160),
      amount: Math.max(1, safeNum(payout.amount, 1)),
      status: payout.status === 'paid' || payout.status === 'rejected' ? payout.status : 'pending',
      ...(payout.trxId ? { trxId: String(payout.trxId).slice(0, 80) } : {}),
      ...(payout.note ? { note: String(payout.note).slice(0, 300) } : {}),
      submittedAt: String(payout.createdAt || new Date().toISOString()).slice(0, 64),
      ...(payout.processedAt ? { processedAt: String(payout.processedAt).slice(0, 64) } : {})
    });
    if (!(await canCurrentUserAdministerFirestore())) {
      try {
        await setDoc(ref, { ...payload, status: 'pending', createdAt: serverTimestamp() });
      } catch (guestErr) {
        if (isIgnorableGuestFirestoreError(guestErr)) return;
        throw guestErr;
      }
      return;
    }
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...payload, createdAt: existingSnap.data().createdAt, updatedAt: serverTimestamp() }, { merge: true });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ======================= UNIFIED ALL-SETTINGS SYNC & DIAGNOSTICS =======================
export interface FullCloudSyncPayload {
  settings: StoreSettings;
  categories: Category[];
  sliders: HomeSlide[];
  products: Product[];
  orders: Order[];
  reviews: ProductReview[];
  mediaLibrary: MediaItem[];
  customerAccounts: CustomerProfile[];
  walletTopUps: WalletTopUpRequest[];
  abandonedCarts: AbandonedCart[];
  priceAlerts: PriceAlert[];
  waitlist?: WaitlistEntry[];
  resellers?: ResellerAccount[];
  resellerPayouts?: ResellerPayoutRequest[];
  resellerTopUps?: ResellerTopUpRequest[];
  wholesalers?: WholesaleAccount[];
  wholesaleQuotes?: WholesaleQuoteRequest[];
  blogs?: BlogPost[];
  affiliates?: AffiliateAccount[];
  affiliateConversions?: AffiliateConversion[];
  affiliatePayouts?: AffiliatePayoutRequest[];
  users: UserStaff[];
}

export interface FullCloudSyncResult {
  ok: boolean;
  counts: Record<string, number>;
  errors: string[];
}

export async function syncAllAdminDataToFirestore(
  payload: FullCloudSyncPayload
): Promise<FullCloudSyncResult> {
  const counts: Record<string, number> = {
    storefront: 0,
    privateConfig: 0,
    products: 0,
    orders: 0,
    reviews: 0,
    media: 0,
    customers: 0,
    walletTopUps: 0,
    abandonedCarts: 0,
    priceAlerts: 0,
    staffUsers: 0
  };
  const errors: string[] = [];

  if (!(await canCurrentUserAdministerFirestore())) {
    return { ok: false, counts, errors: ['Not signed in with Firebase Admin Google account.'] };
  }

  try {
    await saveStorefrontSettingsToFirestore(payload.settings, payload.categories, payload.sliders);
    counts.storefront = 1;
  } catch (err) {
    errors.push(`storefront/public: ${extractFirestoreErrorReason(err)}`);
  }

  try {
    await saveAdminPrivateConfigToFirestore(payload.settings);
    counts.privateConfig = 1;
  } catch (err) {
    errors.push(`admin_config/private: ${extractFirestoreErrorReason(err)}`);
  }

  for (const prod of payload.products) {
    try {
      await saveProductToFirestore(prod);
      counts.products += 1;
    } catch (err) {
      errors.push(`product ${prod.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const ord of payload.orders) {
    try {
      await updateOrderInFirestore(ord);
      counts.orders += 1;
    } catch (err) {
      errors.push(`order ${ord.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const rev of payload.reviews) {
    try {
      await saveReviewToFirestore(rev);
      counts.reviews += 1;
    } catch (err) {
      errors.push(`review ${rev.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const med of payload.mediaLibrary) {
    try {
      const saved = await saveMediaItemToFirestore(med);
      if (saved) counts.media += 1;
    } catch (err) {
      errors.push(`media ${med.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const cust of payload.customerAccounts) {
    try {
      await saveCustomerToFirestore(cust);
      counts.customers += 1;
    } catch (err) {
      errors.push(`customer ${cust.phone}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const topup of payload.walletTopUps) {
    try {
      await saveWalletTopUpToFirestore(topup);
      counts.walletTopUps += 1;
    } catch (err) {
      errors.push(`wallet_topup ${topup.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const cart of payload.abandonedCarts) {
    try {
      await saveAbandonedCartToFirestore(cart);
      counts.abandonedCarts += 1;
    } catch (err) {
      errors.push(`abandoned_cart ${cart.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const alert of payload.priceAlerts) {
    try {
      await savePriceAlertToFirestore(alert);
      counts.priceAlerts += 1;
    } catch (err) {
      errors.push(`price_alert ${alert.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const w of payload.waitlist || []) {
    try {
      await saveWaitlistEntryToFirestore(w);
      counts.waitlist = (counts.waitlist || 0) + 1;
    } catch (err) {
      errors.push(`waitlist ${w.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const r of payload.resellers || []) {
    try {
      await saveResellerToFirestore(r);
      counts.resellers = (counts.resellers || 0) + 1;
    } catch (err) {
      errors.push(`reseller ${r.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const p of payload.resellerPayouts || []) {
    try {
      await saveResellerPayoutToFirestore(p);
      counts.resellerPayouts = (counts.resellerPayouts || 0) + 1;
    } catch (err) {
      errors.push(`reseller_payout ${p.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const w of payload.wholesalers || []) {
    try {
      await saveWholesalerToFirestore(w);
      counts.wholesalers = (counts.wholesalers || 0) + 1;
    } catch (err) {
      errors.push(`wholesaler ${w.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const q of payload.wholesaleQuotes || []) {
    try {
      await saveWholesaleQuoteToFirestore(q);
      counts.wholesaleQuotes = (counts.wholesaleQuotes || 0) + 1;
    } catch (err) {
      errors.push(`wholesale_quote ${q.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const u of payload.users) {
    try {
      await saveStaffUserToFirestore(u);
      counts.staffUsers += 1;
    } catch (err) {
      errors.push(`staff ${u.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const b of payload.blogs || []) {
    try {
      await saveBlogPostToFirestore(b);
      counts.blogs = (counts.blogs || 0) + 1;
    } catch (err) {
      errors.push(`blog ${b.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const rt of payload.resellerTopUps || []) {
    try {
      await saveResellerTopUpToFirestore(rt);
      counts.resellerTopUps = (counts.resellerTopUps || 0) + 1;
    } catch (err) {
      errors.push(`reseller_topup ${rt.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const aff of payload.affiliates || []) {
    try {
      await saveAffiliateToFirestore(aff);
      counts.affiliates = (counts.affiliates || 0) + 1;
    } catch (err) {
      errors.push(`affiliate ${aff.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const conv of payload.affiliateConversions || []) {
    try {
      await saveAffiliateConversionToFirestore(conv);
      counts.affiliateConversions = (counts.affiliateConversions || 0) + 1;
    } catch (err) {
      errors.push(`affiliate_conversion ${conv.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  for (const ap of payload.affiliatePayouts || []) {
    try {
      await saveAffiliatePayoutToFirestore(ap);
      counts.affiliatePayouts = (counts.affiliatePayouts || 0) + 1;
    } catch (err) {
      errors.push(`affiliate_payout ${ap.id}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  return { ok: errors.length === 0, counts, errors };
}

export interface FirebaseDiagnosticStep {
  step: string;
  ok: boolean;
  message: string;
}

export async function runFirebaseDiagnostics(): Promise<{
  ok: boolean;
  details: FirebaseDiagnosticStep[];
}> {
  const details: FirebaseDiagnosticStep[] = [];

  try {
    const snap = await getDocFromServer(doc(db, 'storefront', 'public'));
    details.push({
      step: 'Public Storefront (storefront/public)',
      ok: true,
      message: snap.exists()
        ? `Connected • Loaded theme "${snap.data()?.theme || 'default'}" (${(snap.data()?.categories || []).length} categories, ${(snap.data()?.sliders || []).length} sliders)`
        : 'Connected to server, document storefront/public not created yet (click Push All Settings to initialize).'
    });
  } catch (err) {
    details.push({
      step: 'Public Storefront (storefront/public)',
      ok: false,
      message: extractFirestoreErrorReason(err)
    });
  }

  try {
    const prodSnap = await getDocs(collection(db, 'products'));
    details.push({
      step: 'Catalog Products (/products)',
      ok: true,
      message: `Readable • ${prodSnap.size} product(s) stored in Firestore.`
    });
  } catch (err) {
    details.push({
      step: 'Catalog Products (/products)',
      ok: false,
      message: extractFirestoreErrorReason(err)
    });
  }

  const user = auth.currentUser;
  if (!user) {
    details.push({
      step: 'Admin Google Auth Session',
      ok: false,
      message: 'Not signed in yet. Click "Connect Firebase Admin" to authenticate buyonebd@gmail.com.'
    });
    return { ok: false, details };
  }

  details.push({
    step: 'Admin Google Auth Session',
    ok: Boolean(user.email),
    message: `Signed in as ${user.email} (verified: ${user.emailVerified ? 'yes' : 'no'})`
  });

  try {
    const privSnap = await getDocFromServer(doc(db, 'admin_config', 'private'));
    details.push({
      step: 'Private Settings Vault (admin_config/private)',
      ok: true,
      message: privSnap.exists()
        ? `Accessible • SMTP, Courier & Marketing keys encrypted & synced.`
        : 'Accessible • Ready for first write.'
    });
  } catch (err) {
    details.push({
      step: 'Private Settings Vault (admin_config/private)',
      ok: false,
      message: extractFirestoreErrorReason(err)
    });
  }

  try {
    const ordSnap = await getDocs(collection(db, 'orders'));
    details.push({
      step: 'Cross-Device Orders Read (/orders)',
      ok: true,
      message: `Live • ${ordSnap.size} cloud order(s) accessible.`
    });
  } catch (err) {
    details.push({
      step: 'Cross-Device Orders Read (/orders)',
      ok: false,
      message: extractFirestoreErrorReason(err)
    });
  }

  // Verify live order write + cleanup when signed in as Admin
  const diagOrderId = `DIAG-PING-${Date.now()}`;
  try {
    await setDoc(doc(db, 'orders', diagOrderId), {
      id: diagOrderId,
      customer: {
        name: 'Diagnostics Ping',
        phone: '01700000000',
        address: 'Dhaka',
        district: 'Dhaka - Inside City'
      },
      items: [
        {
          productId: 'diag-item',
          productTitle: 'Health Check Item',
          productTitleBn: 'ডায়াগনস্টিক চেক',
          price: 100,
          quantity: 1,
          image: ''
        }
      ],
      pricing: { subtotal: 100, deliveryFee: 0, discount: 0, total: 100 },
      payment: { method: 'cod', status: 'pending', dueAmount: 100 },
      deliveryZone: 'dhaka_inside',
      status: 'pending',
      source: 'online',
      createdAt: new Date().toISOString(),
      serverCreatedAt: serverTimestamp()
    });
    await deleteDoc(doc(db, 'orders', diagOrderId)).catch(() => {});
    details.push({
      step: 'Live Order Write Test (/orders)',
      ok: true,
      message: 'Verified • New order writes & serverTimestamp rules pass cleanly.'
    });
  } catch (err) {
    details.push({
      step: 'Live Order Write Test (/orders)',
      ok: false,
      message: extractFirestoreErrorReason(err)
    });
  }

  return {
    ok: details.every((d) => d.ok),
    details
  };
}

export async function exportAllFirestoreCollectionsForBackup(): Promise<{
  projectId: string;
  databaseId: string;
  exportedAt: string;
  isAdminAuthenticated: boolean;
  collections: Record<string, any>;
  errors: string[];
}> {
  const collections: Record<string, any> = {};
  const errors: string[] = [];
  const isAdmin = await canCurrentUserAdministerFirestore();

  try {
    const sfSnap = await getDoc(doc(db, 'storefront', 'public')).catch((err) => {
      handleFirestoreError(err, OperationType.GET, 'storefront/public');
    });
    collections.storefront_public = sfSnap && sfSnap.exists() ? sfSnap.data() : null;
  } catch (err) {
    errors.push(`storefront/public: ${extractFirestoreErrorReason(err)}`);
  }

  const publicCollections = ['products', 'reviews', 'media_library', 'blog_posts'] as const;
  for (const colName of publicCollections) {
    try {
      const snap = await getDocs(collection(db, colName)).catch((err) => {
        handleFirestoreError(err, OperationType.LIST, colName);
      });
      collections[colName] = snap ? snap.docs.map((d) => ({ _docId: d.id, ...d.data() })) : [];
    } catch (err) {
      errors.push(`${colName}: ${extractFirestoreErrorReason(err)}`);
    }
  }

  if (isAdmin) {
    try {
      const privSnap = await getDoc(doc(db, 'admin_config', 'private')).catch((err) => {
        handleFirestoreError(err, OperationType.GET, 'admin_config/private');
      });
      collections.admin_config_private = privSnap && privSnap.exists() ? privSnap.data() : null;
    } catch (err) {
      errors.push(`admin_config/private: ${extractFirestoreErrorReason(err)}`);
    }

    const adminCollections = [
      'orders',
      'customers',
      'wallet_topups',
      'abandoned_carts',
      'price_alerts',
      'waitlist',
      'resellers',
      'reseller_payouts',
      'reseller_topups',
      'wholesalers',
      'wholesale_quotes',
      'affiliates',
      'affiliate_conversions',
      'affiliate_payouts',
      'staff_users',
      'ai_review_queue'
    ] as const;

    for (const colName of adminCollections) {
      try {
        const snap = await getDocs(collection(db, colName)).catch((err) => {
          handleFirestoreError(err, OperationType.LIST, colName);
        });
        collections[colName] = snap ? snap.docs.map((d) => ({ _docId: d.id, ...d.data() })) : [];
      } catch (err) {
        errors.push(`${colName}: ${extractFirestoreErrorReason(err)}`);
      }
    }
  } else {
    errors.push(
      'Private admin Firestore collections require Google Admin sign-in (buyonebd@gmail.com). Public Firestore collections + Express databases were exported cleanly.'
    );
  }

  return {
    projectId: FIREBASE_PROJECT_ID,
    databaseId: FIREBASE_DATABASE_ID,
    exportedAt: new Date().toISOString(),
    isAdminAuthenticated: isAdmin,
    collections,
    errors
  };
}

export { collection, doc, query, where };
