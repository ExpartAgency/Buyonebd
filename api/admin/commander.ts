import { isVerifiedAdminRequestAsync, loadStoreData } from '../_lib/storeAuth.js';
import { runAICommander } from '../../server/aiCommander.js';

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

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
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
          // Vercel serverless storage is read-only; mutations propagate cleanly via clientActions + /api/store/sync
        },
        canPersistDisk: false
      }
    });

    return res.status(200).json(result);
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'AI Commander encountered an error.'
    });
  }
}
