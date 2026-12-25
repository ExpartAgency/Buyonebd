import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

let ephemeralInstanceSecret = '';

export function safeParseReqBody(req: any): any {
  if (typeof req?.body === 'string') {
    try {
      const parsed = JSON.parse(req.body || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return req?.body && typeof req.body === 'object' ? req.body : {};
}

export function getSessionSecret(): string {
  const envSec = String(process.env.ADMIN_SESSION_SECRET || '').trim();
  if (envSec) return envSec;
  const saved = loadStoreData();
  const seed = String(saved?.adminCredentials?.passwordHash || process.env.ADMIN_PASSCODE || '').trim();
  if (seed) {
    return crypto.createHash('sha256').update(`buyone-session:${seed}`).digest('hex');
  }
  if (!ephemeralInstanceSecret) {
    ephemeralInstanceSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralInstanceSecret;
}

export function loadFirebaseAppletConfig(): Record<string, any> {
  try {
    const cfgPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    }
  } catch {}
  return {};
}

export function loadStoreData(): any {
  const candidates = [
    path.join(process.cwd(), 'data', 'store.json'),
    path.join(process.cwd(), 'data', 'store.backup.json')
  ];
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) {
        return JSON.parse(fs.readFileSync(file, 'utf-8'));
      }
    } catch {}
  }
  return {};
}

export function verifyPasswordScrypt(password: string, stored: string): boolean {
  try {
    const [salt, expectedHex] = String(stored || '').split(':');
    if (!salt || !expectedHex) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function safeEqualStrings(a: string, b: string): boolean {
  const hA = crypto.createHash('sha256').update(String(a)).digest();
  const hB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hA, hB);
}

export function signAdminSessionToken(email: string, ttlMs: number): string {
  const payload = JSON.stringify({ email, exp: Date.now() + ttlMs });
  const encoded = Buffer.from(payload).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAdminSessionToken(token: string): { email: string; exp: number } | null {
  try {
    const raw = String(token || '').trim();
    const parts = raw.split('.');
    if (parts.length !== 2) return null;
    const [encoded, providedSig] = parts;
    if (!encoded || !providedSig) return null;
    const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
    const a = Buffer.from(providedSig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) return null;
    return { email: String(decoded.email || 'admin'), exp: decoded.exp };
  } catch {
    return null;
  }
}

export function isVerifiedAdminRequest(req: any): boolean {
  const auth = String(req?.headers?.authorization || '').trim();
  const bearer = /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, '').trim() : '';
  const hdr = typeof req?.headers?.['x-admin-token'] === 'string' ? req.headers['x-admin-token'].trim() : '';
  const token = bearer || hdr;
  if (!token) return false;
  return Boolean(verifyAdminSessionToken(token));
}

export async function verifyFirebaseAdminIdToken(idToken: string): Promise<{ email: string; uid: string } | null> {
  try {
    const clean = String(idToken || '').trim();
    if (!clean || clean.split('.').length !== 3) return null;
    const fbCfg = loadFirebaseAppletConfig();
    const apiKey = String(process.env.VITE_FIREBASE_API_KEY || fbCfg?.apiKey || '').trim();
    if (!apiKey) return null;

    const lookupRes = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: clean })
    });
    const lookupData: any = await lookupRes.json().catch(() => null);
    const fbUser = Array.isArray(lookupData?.users) ? lookupData.users[0] : null;
    if (!lookupRes.ok || !fbUser?.localId || !fbUser?.email || !fbUser?.emailVerified) return null;

    const email = String(fbUser.email).trim().toLowerCase();
    if (email === 'buyonebd@gmail.com') {
      return { email, uid: String(fbUser.localId) };
    }
    if (fbCfg?.projectId && fbCfg?.firestoreDatabaseId) {
      const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fbCfg.projectId)}/databases/${encodeURIComponent(fbCfg.firestoreDatabaseId)}/documents/admins/${encodeURIComponent(fbUser.localId)}`;
      const fsRes = await fetch(fsUrl, { headers: { Authorization: `Bearer ${clean}` } });
      if (fsRes.ok) return { email, uid: String(fbUser.localId) };
    }
    return null;
  } catch {
    return null;
  }
}

export async function isVerifiedAdminRequestAsync(req: any): Promise<boolean> {
  const auth = String(req?.headers?.authorization || '').trim();
  const bearer = /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, '').trim() : '';
  const hdr = typeof req?.headers?.['x-admin-token'] === 'string' ? req.headers['x-admin-token'].trim() : '';
  const token = bearer || hdr;
  if (!token) return false;
  if (verifyAdminSessionToken(token)) return true;
  if (token.split('.').length === 3) {
    return Boolean(await verifyFirebaseAdminIdToken(token));
  }
  return false;
}

export function redactSensitiveSettingsForPublic(data: any) {
  if (!data || typeof data !== 'object') return data;
  const clone = JSON.parse(JSON.stringify(data));
  if (clone.settings) {
    const s = clone.settings;
    if (s.smtpSettings) s.smtpSettings = { ...s.smtpSettings, pass: '' };
    if (s.courierSettings?.steadfast) s.courierSettings.steadfast = { ...s.courierSettings.steadfast, apiKey: '', secretKey: '' };
    if (s.courierSettings?.pathao) s.courierSettings.pathao = { ...s.courierSettings.pathao, clientSecret: '', password: '' };
    if (s.courierSettings?.redx) s.courierSettings.redx = { ...s.courierSettings.redx, token: '' };
    if (s.courierSettings?.paperfly) s.courierSettings.paperfly = { ...s.courierSettings.paperfly, apiKey: '', password: '' };
    if (s.courierSettings?.sundarban) s.courierSettings.sundarban = { ...s.courierSettings.sundarban, apiKey: '' };
    if (s.marketingSettings?.facebookPixel) s.marketingSettings.facebookPixel = { ...s.marketingSettings.facebookPixel, accessToken: '' };
    if (s.marketingSettings?.whatsappCloudApi) {
      s.marketingSettings.whatsappCloudApi = { ...s.marketingSettings.whatsappCloudApi, accessToken: '', verifyToken: '' };
    }
    if (s.aiSettings) s.aiSettings = { ...s.aiSettings, geminiApiKey: '', openaiApiKey: '', claudeApiKey: '' };
    if (s.n8nAutomation) s.n8nAutomation = { ...s.n8nAutomation, webhookSecret: '', webhookUrl: '' };
    if (s.hostingerDbSettings) s.hostingerDbSettings = { ...s.hostingerDbSettings, password: '', phpBridgeSecret: '' };
    if (s.securitySettings) {
      const hasPin = Boolean(
        String(s.securitySettings.adminPinHash || '').trim() ||
          String(s.securitySettings.adminPin || '').trim() ||
          (process.env.ADMIN_PIN && process.env.ADMIN_PIN.trim())
      );
      s.securitySettings = {
        ...s.securitySettings,
        adminPin: '',
        adminPinHash: '',
        adminPinConfigured: hasPin
      };
    }
    if (s.globalMarketingSettings) s.globalMarketingSettings = { ...s.globalMarketingSettings, smsApiKey: '' };
    if (s.socialAutoConfig && typeof s.socialAutoConfig === 'object') {
      const redactedSocial: Record<string, any> = {};
      for (const [k, ch] of Object.entries<any>(s.socialAutoConfig)) {
        redactedSocial[k] = ch ? { ...ch, accessToken: '', webhookUrl: '', verifyToken: '' } : ch;
      }
      s.socialAutoConfig = redactedSocial;
    }
  }
  if (Array.isArray(clone.resellers)) clone.resellers = clone.resellers.map((r: any) => ({ ...r, password: '' }));
  if (Array.isArray(clone.wholesalers)) clone.wholesalers = clone.wholesalers.map((w: any) => ({ ...w, password: '' }));
  if (Array.isArray(clone.affiliates)) clone.affiliates = clone.affiliates.map((a: any) => ({ ...a, password: '' }));
  return clone;
}
