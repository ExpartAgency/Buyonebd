import fs from 'fs';
import path from 'path';
import {
  isVerifiedAdminRequestAsync,
  loadFirebaseAppletConfig,
  loadStoreData,
  safeEqualStrings,
  signAdminSessionToken,
  verifyPasswordScrypt
} from './_lib/storeAuth.js';
import { runAICommander, transcribeCommanderAudio } from '../server/aiCommander.js';

function parseBody(req: any): { ok: boolean; body: any } {
  if (typeof req.body === 'string') {
    try {
      return { ok: true, body: JSON.parse(req.body || '{}') };
    } catch {
      return { ok: false, body: {} };
    }
  }
  return { ok: true, body: req.body && typeof req.body === 'object' ? req.body : {} };
}

function getAdminRoute(req: any): string {
  const qRoute = req?.query?.__route;
  if (typeof qRoute === 'string' && qRoute.trim()) {
    return qRoute.replace(/^\/+|\/+$/g, '').toLowerCase();
  }
  if (Array.isArray(qRoute) && qRoute.length > 0) {
    return qRoute.join('/').replace(/^\/+|\/+$/g, '').toLowerCase();
  }
  const urlPath = String(req?.url || '').split('?')[0];
  return urlPath.replace(/^\/api\/admin\/?/i, '').replace(/\/+$/g, '').toLowerCase();
}

function getDirStats(dirPath: string): { fileCount: number; totalBytes: number } {
  if (!fs.existsSync(dirPath)) return { fileCount: 0, totalBytes: 0 };
  let fileCount = 0;
  let totalBytes = 0;
  for (const name of fs.readdirSync(dirPath)) {
    const full = path.join(dirPath, name);
    try {
      const st = fs.statSync(full);
      if (st.isFile()) {
        fileCount += 1;
        totalBytes += st.size;
      }
    } catch {}
  }
  return { fileCount, totalBytes };
}

async function handleAuthStatus(_req: any, res: any) {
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
}

async function handleAuthLogin(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const parsed = parseBody(req);
  if (!parsed.ok) return res.status(400).json({ success: false, error: 'Invalid JSON request body.' });
  const body = parsed.body;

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
}

async function handleFirebaseSession(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const { body } = parseBody(req);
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
}

async function handleDatabaseUsage(req: any, res: any) {
  if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) return res.status(401).json({ success: false, error: 'Admin authentication required.' });

  const storePath = path.join(process.cwd(), 'data', 'store.json');
  const backupPath = path.join(process.cwd(), 'data', 'store.backup.json');
  const mediaDir = path.join(process.cwd(), 'data', 'generated-media');

  const storeBytes = fs.existsSync(storePath) ? fs.statSync(storePath).size : 0;
  const backupBytes = fs.existsSync(backupPath) ? fs.statSync(backupPath).size : 0;
  const saved = loadStoreData() || {};
  const compactBytes = Buffer.byteLength(JSON.stringify(saved), 'utf8');

  const tables: Array<{ name: string; count: number; bytes: number; sharePct: number }> = [];
  for (const [k, v] of Object.entries(saved)) {
    const bytes = Buffer.byteLength(JSON.stringify(v ?? null), 'utf8');
    const count = Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 1;
    tables.push({
      name: k,
      count,
      bytes,
      sharePct: compactBytes > 0 ? Number(((bytes / compactBytes) * 100).toFixed(1)) : 0
    });
  }
  tables.sort((a, b) => b.bytes - a.bytes);

  const mediaStats = getDirStats(mediaDir);
  const fbCfg = loadFirebaseAppletConfig();
  const mem = process.memoryUsage();
  const hostinger = saved?.settings?.hostingerDbSettings || {};

  return res.status(200).json({
    success: true,
    storage: {
      storeFileBytes: storeBytes,
      storeCompactBytes: compactBytes,
      storeSavingsBytes: Math.max(0, storeBytes - compactBytes),
      backupFileBytes: backupBytes,
      lastUpdated: saved?.lastUpdated || null
    },
    media: {
      dataDirFiles: mediaStats.fileCount,
      dataDirBytes: mediaStats.totalBytes,
      publicDirFiles: 0,
      publicDirBytes: 0,
      tmpCount: 0,
      tmpBytes: 0,
      dupCount: 0,
      dupBytes: 0,
      aiVideoCount: 0,
      aiVideoBytes: 0
    },
    logs: {
      visitorLogs: Array.isArray(saved.visitorLogs) ? saved.visitorLogs.length : 0,
      securityLogs: Array.isArray(saved.securityLogs) ? saved.securityLogs.length : 0,
      autoMarketingLogs: Array.isArray(saved.autoMarketingLogs) ? saved.autoMarketingLogs.length : 0,
      pixelEvents: Array.isArray(saved.pixelEvents) ? saved.pixelEvents.length : 0
    },
    reclaimableTotalBytes: Math.max(0, storeBytes - compactBytes),
    tables,
    firestore: {
      configured: Boolean(fbCfg.projectId && fbCfg.firestoreDatabaseId),
      projectId: fbCfg.projectId || '',
      databaseId: fbCfg.firestoreDatabaseId || '',
      edition: 'Enterprise (Spark Free Tier)',
      dailyLimits: {
        reads: 50000,
        writes: 40000,
        realtimeUpdates: 50000,
        storageGiB: 1
      },
      consoleUrl:
        fbCfg.projectId && fbCfg.firestoreDatabaseId
          ? `https://console.firebase.google.com/project/${fbCfg.projectId}/firestore/databases/${fbCfg.firestoreDatabaseId}/data`
          : '',
      pricingUrl: 'https://firebase.google.com/pricing#cloud-firestore'
    },
    hostinger: {
      enabled: Boolean(hostinger.enabled),
      mode: hostinger.mode || 'mysql',
      host: hostinger.host || '',
      database: hostinger.database || ''
    },
    runtime: {
      nodeVersion: process.version,
      uptimeSec: Math.round(process.uptime()),
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed
    },
    serverlessReadOnly: Boolean(process.env.VERCEL)
  });
}

async function handleDatabaseOptimize(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) return res.status(401).json({ success: false, error: 'Admin authentication required.' });

  return res.status(400).json({
    success: false,
    error: 'Disk cleanup/compaction runs on the Node.js server or local preview. Vercel serverless storage is read-only; manage live cloud records from Firebase Console.'
  });
}

async function handleCommander(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) return res.status(401).json({ success: false, error: 'Admin authentication required.' });

  const { body } = parseBody(req);
  const command = String(body.command || '').trim();
  const lang = body.lang === 'bn' ? 'bn' : 'en';
  const confirmedAction = body.confirmedAction;
  const history = Array.isArray(body.history) ? body.history : [];

  if (!command && !confirmedAction) {
    return res.status(400).json({ success: false, error: 'Command text is required.' });
  }

  const result = await runAICommander({
    command: command || `Confirm ${confirmedAction?.action || ''}`,
    lang,
    confirmedAction,
    history,
    deps: {
      loadStoreData,
      saveStoreData: () => {
        // Vercel serverless storage is read-only; mutations propagate via clientActions + /api/store/sync
      },
      canPersistDisk: false
    }
  });

  return res.status(200).json(result);
}

async function handleCommanderTranscribe(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) return res.status(401).json({ success: false, error: 'Admin authentication required.' });

  const { body } = parseBody(req);
  const audioBase64 = String(body.audioBase64 || '').trim();
  const mimeType = String(body.mimeType || 'audio/webm').trim();
  const lang = body.lang === 'bn' ? 'bn' : 'en';

  if (!audioBase64 || audioBase64.length < 120) {
    return res.status(400).json({ success: false, error: 'Audio data required.' });
  }
  if (audioBase64.length > 7_000_000) {
    return res.status(413).json({ success: false, error: 'Audio clip too large.' });
  }

  const result = await transcribeCommanderAudio({ audioBase64, mimeType, lang });
  return res.status(200).json({ success: true, ...result });
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const route = getAdminRoute(req);
    switch (route) {
      case 'auth/status':
        return await handleAuthStatus(req, res);
      case 'auth/login':
        return await handleAuthLogin(req, res);
      case 'auth/firebase-session':
        return await handleFirebaseSession(req, res);
      case 'database/usage':
        return await handleDatabaseUsage(req, res);
      case 'database/optimize':
        return await handleDatabaseOptimize(req, res);
      case 'commander':
        return await handleCommander(req, res);
      case 'commander/transcribe':
        return await handleCommanderTranscribe(req, res);
      default:
        return res.status(404).json({ success: false, error: `Unknown admin route: ${route || '/'}` });
    }
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Admin API error.'
    });
  }
}
