import { isVerifiedAdminRequestAsync } from '../../_lib/storeAuth.js';
import { transcribeCommanderAudio } from '../../../server/aiCommander.js';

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
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Transcription failed.'
    });
  }
}
