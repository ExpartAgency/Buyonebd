import { isVerifiedAdminRequestAsync } from '../../_lib/storeAuth.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const authorized = await isVerifiedAdminRequestAsync(req);
  if (!authorized) {
    return res.status(401).json({ success: false, error: 'Admin authentication required.' });
  }

  return res.status(400).json({
    success: false,
    error: 'Disk cleanup/compaction runs on the Node.js server or local preview. Vercel serverless storage is read-only; manage live cloud records from Firebase Console.'
  });
}
