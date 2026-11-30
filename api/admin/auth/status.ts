import { loadStoreData } from '../../_lib/storeAuth';

export default async function handler(_req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const saved = loadStoreData() || {};
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
  const claimConfigured = Boolean(saved?.adminCredentials?.passwordHash);
  const sec = saved?.settings?.securitySettings || {};
  const envPinConfigured = Boolean(process.env.ADMIN_PIN && process.env.ADMIN_PIN.trim());
  const pinConfigured = envPinConfigured || Boolean(String(sec.adminPinHash || '').trim() || String(sec.adminPin || '').trim());

  return res.status(200).json({
    success: true,
    isConfigured: envConfigured || claimConfigured,
    envConfigured,
    claimAllowed: !envConfigured && !claimConfigured,
    pinRequired: Boolean(sec.adminPinEnabled && pinConfigured)
  });
}
