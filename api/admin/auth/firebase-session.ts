import { loadFirebaseAppletConfig, loadStoreData, signAdminSessionToken } from '../../_lib/storeAuth.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const idToken = String(body?.idToken || '').trim();
    const fbCfg = loadFirebaseAppletConfig();
    const apiKey = String(process.env.VITE_FIREBASE_API_KEY || fbCfg?.apiKey || '').trim();
    if (!idToken || !apiKey) {
      return res.status(400).json({ success: false, error: 'Firebase ID token is required.' });
    }

    const lookupRes = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    });
    const lookupData: any = await lookupRes.json().catch(() => null);
    const fbUser = Array.isArray(lookupData?.users) ? lookupData.users[0] : null;
    if (!lookupRes.ok || !fbUser?.localId || !fbUser?.email) {
      return res.status(401).json({ success: false, error: 'Invalid Firebase authentication token.' });
    }

    const email = String(fbUser.email).trim().toLowerCase();
    const isVerified = Boolean(fbUser.emailVerified);
    let authorized = isVerified && email === 'buyonebd@gmail.com';
    if (!authorized && isVerified && fbCfg?.projectId && fbCfg?.firestoreDatabaseId) {
      try {
        const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fbCfg.projectId)}/databases/${encodeURIComponent(fbCfg.firestoreDatabaseId)}/documents/admins/${encodeURIComponent(fbUser.localId)}`;
        const fsRes = await fetch(fsUrl, { headers: { Authorization: `Bearer ${idToken}` } });
        if (fsRes.ok) authorized = true;
      } catch {}
    }

    if (!authorized) {
      return res.status(403).json({ success: false, error: 'Account is not authorized for admin access.' });
    }

    const saved = loadStoreData() || {};
    const idleMinutes = Math.max(5, Number(saved?.settings?.securitySettings?.idleLogoutMinutes) || 60);
    const hasPersistentSecret = Boolean(
      String(process.env.ADMIN_SESSION_SECRET || '').trim() ||
        String(process.env.ADMIN_PASSCODE || '').trim() ||
        saved?.adminCredentials?.passwordHash
    );
    const token = hasPersistentSecret ? signAdminSessionToken(email, idleMinutes * 60 * 1000) : idToken;
    return res.status(200).json({ success: true, token, email, expiresInMinutes: idleMinutes });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Firebase session verification failed' });
  }
}
