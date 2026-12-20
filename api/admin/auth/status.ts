import { loadStoreData } from '../../_lib/storeAuth.js';

export default async function handler(_req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const saved = loadStoreData() || {};
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
    const claimConfigured = Boolean(saved?.adminCredentials?.passwordHash);
    const isServerless = Boolean(process.env.VERCEL);
    const sec = saved?.settings?.securitySettings || {};
    const envPinConfigured = Boolean(process.env.ADMIN_PIN && process.env.ADMIN_PIN.trim());
    const pinConfigured = envPinConfigured || Boolean(String(sec.adminPinHash || '').trim() || String(sec.adminPin || '').trim());

    return res.status(200).json({
      success: true,
      isConfigured: envConfigured || claimConfigured,
      envConfigured,
      claimAllowed: !isServerless && !envConfigured && !claimConfigured,
      isServerless,
      pinRequired: Boolean(sec.adminPinEnabled && pinConfigured)
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Unable to load admin auth status.'
    });
  }
}
