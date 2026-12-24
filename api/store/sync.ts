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
  const isAdminSession = await isVerifiedAdminRequestAsync(req);
  if (isAdminSession) {
    const { adminCredentials: _adminCreds, ...adminSafe } = data;
    return res.status(200).json({
      success: true,
      data: adminSafe,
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
    data: publicCore,
    storeDataVersion: Number(data?.storeDataVersion || 0)
  });
}
