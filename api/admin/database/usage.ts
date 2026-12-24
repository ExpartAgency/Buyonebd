import fs from 'fs';
import path from 'path';
import { isVerifiedAdminRequestAsync, loadFirebaseAppletConfig, loadStoreData } from '../../_lib/storeAuth.js';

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

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) {
    return res.status(401).json({ success: false, error: 'Admin authentication required.' });
  }

  try {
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
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to read database usage.' });
  }
}
