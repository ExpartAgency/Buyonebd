import { loadStoreData, safeEqualStrings, signAdminSessionToken, verifyPasswordScrypt } from '../../_lib/storeAuth';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const saved = loadStoreData() || {};
  const sec = saved?.settings?.securitySettings || {};
  const idleMinutes = Math.max(5, Number(sec.idleLogoutMinutes) || 60);

  const email = String(body?.email || '').trim().toLowerCase();
  const password = String(body?.password || '');
  const pin = String(body?.pin || '').trim();

  const envPass = String(process.env.ADMIN_PASSCODE || '').trim();
  const claimed = saved?.adminCredentials;
  if (!envPass && !claimed?.passwordHash) {
    return res.status(403).json({
      success: false,
      claimRequired: true,
      error: 'Admin password has not been claimed yet.'
    });
  }

  const envPin = String(process.env.ADMIN_PIN || '').trim();
  const storedPinHash = String(sec.adminPinHash || '').trim();
  const storedLegacyPin = String(sec.adminPin || '').trim();
  const pinConfigured = Boolean(envPin || storedPinHash || storedLegacyPin);
  const pinRequiredNow = Boolean(sec.adminPinEnabled && pinConfigured);

  let pinOk = true;
  if (pinRequiredNow) {
    if (envPin) {
      pinOk = Boolean(pin) && safeEqualStrings(pin, envPin);
    } else if (storedPinHash) {
      pinOk = Boolean(pin) && verifyPasswordScrypt(pin, storedPinHash);
    } else if (storedLegacyPin) {
      pinOk = Boolean(pin) && safeEqualStrings(pin, storedLegacyPin);
    }
  }

  let emailAndPassOk = false;
  if (claimed?.passwordHash) {
    const expectedClaimEmail = String(claimed.email || 'hossain@gmail.com').trim().toLowerCase();
    emailAndPassOk = safeEqualStrings(email, expectedClaimEmail) && verifyPasswordScrypt(password, claimed.passwordHash);
  } else if (envPass) {
    const expectedEnvEmail = String(process.env.ADMIN_EMAIL || claimed?.email || 'hossain@gmail.com').trim().toLowerCase();
    emailAndPassOk = safeEqualStrings(email, expectedEnvEmail) && safeEqualStrings(password, envPass);
  }

  if (emailAndPassOk && !pinOk && !pin) {
    return res.status(401).json({
      success: false,
      pinRequired: true,
      pinMissing: true,
      error: '2-Step Security PIN is required.'
    });
  }

  if (!emailAndPassOk || !pinOk) {
    return res.status(401).json({
      success: false,
      pinRequired: pinRequiredNow,
      pinInvalid: emailAndPassOk && !pinOk,
      error: emailAndPassOk && !pinOk ? 'Invalid 2-Step Security PIN.' : 'Invalid admin email or password.'
    });
  }

  const token = signAdminSessionToken(email, idleMinutes * 60 * 1000);
  return res.status(200).json({ success: true, token, expiresInMinutes: idleMinutes });
}
