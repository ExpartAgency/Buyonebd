import { isVerifiedAdminRequestAsync, loadStoreData, redactSensitiveSettingsForPublic } from '../_lib/storeAuth.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method === 'POST') {
    if (!(await isVerifiedAdminRequestAsync(req))) {
      return res.status(401).json({ success: false, error: 'Admin authentication required.' });
    }
    return res.status(200).json({ success: true, storeDataVersion: Date.now() });
  }

  const data = loadStoreData() || {};
  const DEMO_REMOVED = new Set([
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
  const deletedProdSet = new Set<string>([
    ...DEMO_REMOVED,
    ...(Array.isArray(data?.deletedProductIds) ? data.deletedProductIds : []).map((x: any) => String(x || ''))
  ]);
  const cleanProducts = Array.isArray(data?.products)
    ? data.products.filter((p: any) => p && !deletedProdSet.has(String(p.id || '')))
    : data?.products;
  const cleanMedia = Array.isArray(data?.mediaLibrary)
    ? data.mediaLibrary.filter((m: any) => m && typeof m.url === 'string' && m.url.trim().length > 0)
    : data?.mediaLibrary;

  const isAdminSession = await isVerifiedAdminRequestAsync(req);
  if (isAdminSession) {
    const { adminCredentials: _adminCreds, ...adminSafe } = data;
    return res.status(200).json({
      success: true,
      data: {
        ...adminSafe,
        products: cleanProducts,
        mediaLibrary: cleanMedia,
        deletedProductIds: Array.from(deletedProdSet)
      },
      storeDataVersion: Number(data?.storeDataVersion || 0)
    });
  }

  const redacted = redactSensitiveSettingsForPublic(data);
  const {
    adminCredentials: _adminCredentials,
    securityLogs: _securityLogs,
    expenses: _expenses,
    customerAccounts: _customerAccounts,
    walletTopUps: _walletTopUps,
    abandonedCarts: _abandonedCarts,
    marketingLeads: _marketingLeads,
    messengerContacts: _messengerContacts,
    messengerMessages: _messengerMessages,
    ...publicCore
  } = redacted || {};

  if (Array.isArray(publicCore.orders)) {
    publicCore.orders = publicCore.orders.map((o: any) => ({
      id: o?.id,
      status: o?.status,
      createdAt: o?.createdAt,
      updatedAt: o?.updatedAt,
      items: Array.isArray(o?.items)
        ? o.items.map((it: any) => ({ productId: it?.productId, quantity: Math.max(1, Number(it?.quantity) || 1) }))
        : [],
      customer: {
        name: 'Verified Buyer',
        phone: '',
        district: o?.customer?.district || '',
        address: '',
        thana: '',
        note: ''
      }
    }));
  }

  return res.status(200).json({
    success: true,
    data: {
      ...publicCore,
      products: cleanProducts,
      mediaLibrary: cleanMedia,
      deletedProductIds: Array.from(deletedProdSet)
    },
    storeDataVersion: Number(data?.storeDataVersion || 0)
  });
}
