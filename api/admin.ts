import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import {
  isVerifiedAdminRequestAsync,
  loadFirebaseAppletConfig,
  loadStoreData,
  safeEqualStrings,
  signAdminSessionToken,
  verifyPasswordScrypt
} from './_lib/storeAuth.js';
import { runAICommander, transcribeCommanderAudio } from './_lib/aiCommander.js';
import {
  calculateSeoScore,
  computeNextRunIso,
  ensureSeoAgentState,
  pingIndexNowUrls,
  runAutonomousSeoAgent,
  sanitizeSeoAgentConfig
} from './_lib/aiSeoAgent.js';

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

  const collectionKeys = Object.keys(saved);
  const collections = collectionKeys
    .map((key) => {
      const val = saved[key];
      const bytes = Buffer.byteLength(JSON.stringify(val ?? null), 'utf-8');
      const records = Array.isArray(val)
        ? val.length
        : val && typeof val === 'object'
        ? Object.keys(val).length
        : 1;
      return {
        name: key,
        records,
        bytes,
        pct: compactBytes > 0 ? Math.round((bytes / compactBytes) * 1000) / 10 : 0
      };
    })
    .sort((a, b) => b.bytes - a.bytes);

  const totalRecords = collections.reduce((sum, c) => sum + (c.name === 'settings' ? 1 : c.records), 0);
  const mediaStats = getDirStats(mediaDir);
  const fbCfg = loadFirebaseAppletConfig();
  const mem = process.memoryUsage();
  const hostinger = saved?.settings?.hostingerDbSettings || {};
  const projectId = String(fbCfg.projectId || 'vital-compass-gmn89');
  const databaseId = String(fbCfg.firestoreDatabaseId || 'ai-studio-buyonebdecommerc-a1b62e5b-8854-4b1d-8906-5fbaa39d4372');

  return res.status(200).json({
    generatedAt: new Date().toISOString(),
    store: {
      fileBytes: storeBytes,
      compactBytes,
      backupBytes,
      savingsBytes: Math.max(0, storeBytes - compactBytes),
      version: Number(saved?.storeDataVersion || 0),
      lastUpdated: saved?.lastUpdated || null,
      totalRecords,
      totalCollections: collections.length
    },
    collections,
    media: {
      dataCount: mediaStats.fileCount,
      dataBytes: mediaStats.totalBytes,
      publicCount: 0,
      publicBytes: 0,
      tmpCount: 0,
      tmpBytes: 0,
      dupCount: 0,
      dupBytes: 0,
      uniqueUnlinkedCount: 0,
      uniqueUnlinkedFiles: []
    },
    aiVideos: {
      count: 0,
      bytes: 0
    },
    logs: {
      visitorLogs: Array.isArray(saved.visitorLogs) ? saved.visitorLogs.length : 0,
      securityLogs: Array.isArray(saved.securityLogs) ? saved.securityLogs.length : 0,
      autoMarketingLogs: Array.isArray(saved.autoMarketingLogs) ? saved.autoMarketingLogs.length : 0,
      pixelEvents: Array.isArray(saved.pixelEvents) ? saved.pixelEvents.length : 0
    },
    reclaimableTotalBytes: Math.max(0, storeBytes - compactBytes),
    firestore: {
      projectId,
      databaseId,
      tier: 'Spark Free Tier (Enterprise Edition)',
      dailyReadUnitCap: 50000,
      dailyWriteUnitCap: 40000,
      dailyRealtimeUpdateCap: 50000,
      consoleUrl: `https://console.firebase.google.com/project/${projectId}/firestore/databases/${databaseId}/data?openUpgradeDialog=true`,
      pricingUrl: 'https://firebase.google.com/pricing#cloud-firestore'
    },
    hostinger: {
      configured: Boolean(hostinger.host && hostinger.database),
      enabled: Boolean(hostinger.enabled),
      mode: hostinger.mode || 'mysql'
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

async function handleSeoAgentStatus(req: any, res: any) {
  if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) return res.status(401).json({ success: false, error: 'Admin authentication required.' });

  const saved = loadStoreData() || {};
  const state = ensureSeoAgentState(saved);
  const breakdown = calculateSeoScore(saved);
  return res.status(200).json({
    success: true,
    state,
    breakdown,
    serverlessMode: Boolean(process.env.VERCEL)
  });
}

async function handleSeoAgentConfig(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) return res.status(401).json({ success: false, error: 'Admin authentication required.' });

  const parsed = parseBody(req);
  if (!parsed.ok) return res.status(400).json({ success: false, error: 'Invalid JSON request body.' });

  const saved = loadStoreData() || {};
  const state = ensureSeoAgentState(saved);
  state.config = sanitizeSeoAgentConfig(parsed.body, state.config);
  state.nextRunAt = computeNextRunIso(state.config);
  return res.status(200).json({
    success: true,
    state,
    serverlessMode: Boolean(process.env.VERCEL),
    note: process.env.VERCEL
      ? 'Overnight background cron runs continuously on the Node.js server. Use 1-Click Run Now on Vercel.'
      : undefined
  });
}

async function handleSeoAgentRun(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) return res.status(401).json({ success: false, error: 'Admin authentication required.' });

  const { body } = parseBody(req);
  const saved = loadStoreData() || {};
  const rawAction = String(body?.action || 'full');
  const action = (['full', 'keywords', 'blog', 'products', 'issues', 'index'].includes(rawAction)
    ? rawAction
    : 'full') as 'full' | 'keywords' | 'blog' | 'products' | 'issues' | 'index';
  const result = await runAutonomousSeoAgent({
    storeData: saved,
    trigger: 'manual',
    action,
    forceAll: Boolean(body?.forceAll),
    useAi: body?.useAi !== false
  });

  return res.status(200).json({
    success: true,
    run: result.run,
    state: result.state,
    before: result.before,
    after: result.after,
    changed: result.changed,
    updatedSeoSettings: saved?.settings?.seoSettings || null,
    updatedProductsSeo: Array.isArray(saved?.products)
      ? saved.products.map((p: any) => ({
          id: p.id,
          seo: p.seo,
          description: p.description,
          descriptionBn: p.descriptionBn,
          features: p.features,
          featuresBn: p.featuresBn
        }))
      : [],
    createdBlog:
      result.run.blogCreatedTitle && Array.isArray(saved?.blogs) ? saved.blogs[0] || null : null,
    serverlessMode: Boolean(process.env.VERCEL)
  });
}

async function handleSeoIndexNow(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) return res.status(401).json({ success: false, error: 'Admin authentication required.' });

  const { body } = parseBody(req);
  const saved = loadStoreData() || {};
  const ping = await pingIndexNowUrls(saved, Array.isArray(body?.urls) ? body.urls : undefined);
  return res.status(200).json({
    ok: true,
    success: true,
    status: ping.status,
    httpStatus: ping.httpStatus,
    indexedCount: ping.indexedUrls,
    sitemapUrl: ping.sitemapUrl,
    timestamp: new Date().toLocaleTimeString()
  });
}

const VALID_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr', 'Aoede']);

function cleanBanglaForTts(rawText: string): string {
  return String(rawText || '')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/[#*_`~•]/g, ' ')
    .replace(/৳\s*([\d,]+)/g, (_m, amt) => `${String(amt).replace(/,/g, '')} টাকা`)
    .replace(/\bBDT\s*([\d,]+)/gi, (_m, amt) => `${String(amt).replace(/,/g, '')} টাকা`)
    .replace(/buyonebd\.com|buyonebd\.vercel\.app/gi, 'বাইওয়ান বিডি')
    .replace(/BuyOne\s*BD/gi, 'বাইওয়ান বিডি')
    .replace(/\bCOD\b|Cash on Delivery/gi, 'ক্যাশ অন ডেলিভারি')
    .replace(/(\d+)\s*%/g, '$1 শতাংশ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
}

function pcmToWavBase64(rawBuf: Buffer, mimeType = ''): string {
  if (rawBuf.length >= 12 && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
    return `data:audio/wav;base64,${rawBuf.toString('base64')}`;
  }
  const rateMatch = String(mimeType || '').toLowerCase().match(/rate=(\d+)/);
  const sampleRate = rateMatch ? Math.max(8000, Math.min(48000, parseInt(rateMatch[1], 10))) : 24000;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + rawBuf.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(rawBuf.length, 40);
  return `data:audio/wav;base64,${Buffer.concat([header, rawBuf]).toString('base64')}`;
}

async function handleAiVideoLibrary(req: any, res: any) {
  if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) return res.status(401).json({ success: false, error: 'Admin authentication required.' });
  return res.status(200).json({
    success: true,
    videos: [],
    serverlessMode: true
  });
}

async function handleAiVideoScript(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) return res.status(401).json({ success: false, error: 'Admin authentication required.' });

  const { body } = parseBody(req);
  const productName = String(body?.productName || '').trim().slice(0, 160);
  if (!productName) return res.status(400).json({ error: 'Product name is required.' });

  const price = Number(body?.price || 0);
  const offerPrice = Number(body?.offerPrice || 0);
  const rawLang = String(body?.lang || 'bn').toLowerCase();
  const lang: 'bn' | 'en' | 'mix' = rawLang === 'en' ? 'en' : rawLang === 'mix' ? 'mix' : 'bn';
  const durationSec = Math.max(6, Math.min(60, Math.round(Number(body?.durationSec || 15))));
  const sceneCount = Math.max(1, Math.min(6, Math.round(Number(body?.sceneCount || 3))));
  const effectivePrice = offerPrice > 0 && offerPrice < price ? offerPrice : price;
  const discountPct =
    price > 0 && offerPrice > 0 && offerPrice < price ? Math.round(((price - offerPrice) / price) * 100) : 0;

  const buildFallback = () => {
    const pBn = effectivePrice > 0 ? `মাত্র ${effectivePrice} টাকা` : 'সেরা অফার প্রাইস';
    const pEn = effectivePrice > 0 ? `only ৳${effectivePrice.toLocaleString()}` : 'our best offer price';
    const hookLine =
      lang === 'en'
        ? discountPct > 0
          ? `Save ${discountPct}% today on ${productName.slice(0, 28)}!`
          : `Upgrade your day with ${productName.slice(0, 32)}!`
        : discountPct > 0
        ? `দারুণ অফার! আজকে ${discountPct}% ছাড়!`
        : `${productName.slice(0, 38)} — সেরা অফার!`;
    const voiceoverScript =
      lang === 'en'
        ? `Meet ${productName} from BuyOne BD. Now ${pEn} with fast Cash on Delivery across Bangladesh. Order today before stock runs out!`
        : lang === 'mix'
        ? `BuyOne BD-তে চলে এলো ${productName}! এখন ${pBn}য়। সারাদেশে fast Cash on Delivery সুবিধা। স্টক শেষ হওয়ার আগেই Order Now করুন!`
        : `বাইওয়ান বিডি থেকে নিয়ে এলাম ${productName}। এখন পাচ্ছেন ${pBn}য়! সারাদেশে দ্রুত ক্যাশ অন ডেলিভারি সুবিধা। স্টক শেষ হওয়ার আগেই এখনই অর্ডার করুন!`;
    const scenes = Array.from({ length: sceneCount }, (_, idx) => ({
      headline:
        idx === 0
          ? productName.slice(0, 42)
          : idx === 1
          ? lang === 'en'
            ? 'Premium Quality Finish'
            : 'প্রিমিয়াম কোয়ালিটি'
          : lang === 'en'
          ? 'Fast 64-District Delivery'
          : 'সারাদেশে দ্রুত ডেলিভারি',
      subline: idx === 0 && effectivePrice > 0 ? `৳${effectivePrice.toLocaleString()}` : 'BuyOne BD',
      caption: lang === 'en' ? 'Cash on Delivery across Bangladesh' : 'হাতে পেয়ে টাকা পরিশোধ করুন'
    }));
    return {
      hookLine,
      badgeText: discountPct > 0 ? `${discountPct}% OFF` : 'HOT DEAL',
      voiceoverScript,
      ctaText: lang === 'en' ? 'Order Now — Cash on Delivery' : 'এখনই অর্ডার করুন — ক্যাশ অন ডেলিভারি',
      socialCaption: `${hookLine}\n${productName} — ${effectivePrice > 0 ? `৳${effectivePrice.toLocaleString()}` : 'Best Price'}\n#BuyOneBD #CashOnDelivery`,
      scenes
    };
  };

  if (!process.env.GEMINI_API_KEY) {
    return res.status(200).json({ script: buildFallback(), fallback: true, model: 'template' });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });
    const prompt = `Write a short ${durationSec}-second e-commerce product video ad script in ${lang === 'en' ? 'English' : lang === 'mix' ? 'Banglish' : 'natural Bangladeshi Bangla'} for "${productName}" priced at ৳${effectivePrice}. Return STRICT JSON with keys: hookLine, badgeText, voiceoverScript, ctaText, socialCaption, scenes (array of ${sceneCount} objects with headline, subline, caption).`;
    const resp: any = await Promise.race([
      ai.interactions.create({ model: 'gemini-3.5-flash-lite', input: prompt }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('script_timeout')), 12000))
    ]);
    const text = String(resp?.outputs?.find((o: any) => o?.type === 'text')?.text || resp?.text || '');
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      const parsed = JSON.parse(m[0]);
      if (parsed?.voiceoverScript) {
        return res.status(200).json({ script: parsed, fallback: false, model: 'gemini-3.5-flash-lite' });
      }
    }
  } catch {
    // Graceful fallback below
  }
  return res.status(200).json({ script: buildFallback(), fallback: true, model: 'template' });
}

async function handleAiVideoVoiceover(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) return res.status(401).json({ success: false, error: 'Admin authentication required.' });

  const { body } = parseBody(req);
  const rawText = String(body?.text || '').trim().slice(0, 1200);
  if (!rawText) return res.status(400).json({ error: 'Voiceover script text is required.' });

  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY is not configured. Record your own voice or upload audio below.',
      quotaExceeded: false,
      timedOut: false
    });
  }

  const reqVoice = String(body?.voice || 'Kore').trim();
  const safeVoice = VALID_VOICES.has(reqVoice) ? reqVoice : 'Kore';
  const rawLang = String(body?.lang || 'bn').toLowerCase();
  const isBangla = rawLang !== 'en' && (rawLang === 'bn' || /[\u0980-\u09FF]/.test(rawText));
  const modelPref = String(body?.modelPreference || 'auto').toLowerCase();
  const cleanedText = cleanBanglaForTts(rawText);
  const styleInstruction = isBangla
    ? 'Energetic, warm, smiling Bangladeshi commercial voice actor speaking crisp fluent Bengali with studio clarity.'
    : 'Energetic, warm commercial narrator speaking crisp English with studio broadcast clarity.';

  const ttsAi = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });

  const plan: Array<{ model: string; stream: boolean; timeoutMs: number }> =
    modelPref === 'lite'
      ? [
          { model: 'gemini-3.8-flash-lite-tts', stream: false, timeoutMs: 14000 },
          { model: 'gemini-3.8-flash-lite-tts', stream: true, timeoutMs: 16000 }
        ]
      : modelPref === 'flash'
      ? [
          { model: 'gemini-3.8-flash-tts', stream: false, timeoutMs: 16000 },
          { model: 'gemini-3.8-flash-tts', stream: true, timeoutMs: 18000 }
        ]
      : [
          { model: 'gemini-3.8-flash-lite-tts', stream: false, timeoutMs: 14000 },
          { model: 'gemini-3.8-flash-lite-tts', stream: true, timeoutMs: 16000 },
          { model: 'gemini-3.8-flash-tts', stream: false, timeoutMs: 16000 }
        ];

  let sawQuota = false;
  let sawTimeout = false;

  for (const step of plan) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const payload: any = {
        model: step.model,
        input: [
          {
            type: 'text',
            text: cleanedText,
            annotations: [{ type: 'speech_metadata', style: styleInstruction }]
          }
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ language: isBangla ? 'bn-BD' : 'en-US', voice: safeVoice }]
        },
        store: false
      };

      if (!step.stream) {
        const resp: any = await Promise.race([
          ttsAi.interactions.create(payload),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('tts_timeout')), step.timeoutMs);
          })
        ]);
        const out = resp?.output_audio;
        if (out?.data) {
          const audioUrl = pcmToWavBase64(Buffer.from(out.data, 'base64'), out.mime_type || 'audio/wav');
          return res.status(200).json({
            audioUrl,
            filename: '',
            model: step.model,
            voice: safeVoice,
            durationSec: Math.max(3, Math.round(cleanedText.split(/\s+/).length / 2.2))
          });
        }
      } else {
        const chunks: Buffer[] = [];
        let mime = 'audio/l16;rate=24000';
        const job = (async () => {
          const stream: any = await ttsAi.interactions.create({ ...payload, stream: true });
          for await (const ev of stream) {
            if (ev?.event_type === 'step.delta' && ev?.delta?.type === 'audio' && ev?.delta?.data) {
              if (ev?.delta?.mime_type) mime = String(ev.delta.mime_type);
              chunks.push(Buffer.from(ev.delta.data, 'base64'));
            }
          }
        })();
        await Promise.race([
          job,
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('tts_timeout')), step.timeoutMs);
          })
        ]);
        if (chunks.length > 0) {
          const audioUrl = pcmToWavBase64(Buffer.concat(chunks), mime);
          return res.status(200).json({
            audioUrl,
            filename: '',
            model: `${step.model} (stream)`,
            voice: safeVoice,
            durationSec: Math.max(3, Math.round(cleanedText.split(/\s+/).length / 2.2))
          });
        }
      }
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (Number(err?.status) === 429 || /429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
        sawQuota = true;
      } else if (/tts_timeout|timed? ?out|AbortError/i.test(msg)) {
        sawTimeout = true;
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  if (sawQuota && !sawTimeout) {
    return res.status(429).json({
      error: 'Gemini TTS limit reached. Retry shortly, record your mic, or upload audio below.',
      quotaExceeded: true,
      timedOut: false
    });
  }
  if (sawTimeout) {
    return res.status(504).json({
      error: 'AI voice timed out. Click Retry Fast Lite, shorten the script, or use Record Mic.',
      quotaExceeded: false,
      timedOut: true
    });
  }
  return res.status(502).json({
    error: 'Voiceover generation failed. Use Record Mic or Upload Audio below.',
    quotaExceeded: false,
    timedOut: false
  });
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
      case 'seo-agent/status':
        return await handleSeoAgentStatus(req, res);
      case 'seo-agent/config':
        return await handleSeoAgentConfig(req, res);
      case 'seo-agent/run':
        return await handleSeoAgentRun(req, res);
      case 'seo/indexnow':
        return await handleSeoIndexNow(req, res);
      case 'ai-video/library':
        return await handleAiVideoLibrary(req, res);
      case 'ai-video/script':
        return await handleAiVideoScript(req, res);
      case 'ai-video/voiceover':
        return await handleAiVideoVoiceover(req, res);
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
