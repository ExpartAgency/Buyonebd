import { loadStoreData, safeEqualStrings, signAdminSessionToken, verifyPasswordScrypt } from '../../_lib/storeAuth.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    let body: any = {};
    if (typeof req.body === 'string') {
      try {
        body = JSON.parse(req.body || '{}');
      } catch {
        return res.status(400).json({ success: false, error: 'Invalid JSON request body.' });
      }
    } else if (req.body && typeof req.body === 'object') {
      body = req.body;
    }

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
        claimRequired: !process.env.VERCEL,
        envMissing: Boolean(process.env.VERCEL),
        error: process.env.VERCEL
          ? 'ADMIN_PASSCODE is not set in Vercel Environment Variables. Add ADMIN_PASSCODE in Vercel or sign in with Google below.'
          : 'Admin password has not been claimed yet.'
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
    if (envPass) {
      const expectedEnvEmail = String(process.env.ADMIN_EMAIL || claimed?.email || 'hossain@gmail.com').trim().toLowerCase();
      emailAndPassOk = safeEqualStrings(email, expectedEnvEmail) && safeEqualStrings(password, envPass);
    } else if (claimed?.passwordHash) {
      const expectedClaimEmail = String(claimed.email || 'hossain@gmail.com').trim().toLowerCase();
      emailAndPassOk = safeEqualStrings(email, expectedClaimEmail) && verifyPasswordScrypt(password, claimed.passwordHash);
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
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Admin login service error.'
    });
  }
}
