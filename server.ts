import express from 'express';
import http from 'http';
import https from 'https';
import crypto from 'crypto';
import dns from 'dns';
import net from 'net';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import os from 'os';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import nodemailer from 'nodemailer';
import mysql from 'mysql2/promise';
import JSZip from 'jszip';
import { runAICommander, transcribeCommanderAudio } from './api/_lib/aiCommander.js';
import {
  calculateSeoScore,
  computeNextRunIso,
  ensureSeoAgentState,
  runAutonomousSeoAgent,
  sanitizeSeoAgentConfig
} from './api/_lib/aiSeoAgent.js';

dotenv.config();

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const GENERATED_MEDIA_DIR = path.join(__dirname, 'data', 'generated-media');
if (!fs.existsSync(GENERATED_MEDIA_DIR)) {
  fs.mkdirSync(GENERATED_MEDIA_DIR, { recursive: true });
}

const app = express();
app.disable('x-powered-by');
app.use('/generated-media', express.static(GENERATED_MEDIA_DIR, {
  maxAge: '30d',
  immutable: true,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.avif')) {
      res.setHeader('Content-Type', 'image/avif');
    } else if (filePath.endsWith('.webp')) {
      res.setHeader('Content-Type', 'image/webp');
    }
  }
}));
const PUBLIC_GENERATED_MEDIA_DIR = path.join(__dirname, 'public', 'generated-media');
if (fs.existsSync(PUBLIC_GENERATED_MEDIA_DIR)) {
  app.use('/generated-media', express.static(PUBLIC_GENERATED_MEDIA_DIR, {
    maxAge: '30d',
    immutable: true,
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.avif')) {
        res.setHeader('Content-Type', 'image/avif');
      } else if (filePath.endsWith('.webp')) {
        res.setHeader('Content-Type', 'image/webp');
      }
    }
  }));
}
const isProd = process.env.NODE_ENV === 'production';
const nginxPort = process.env.NGINX_PORT ? parseInt(process.env.NGINX_PORT, 10) : NaN;
const envPort = process.env.PORT ? parseInt(process.env.PORT, 10) : NaN;
const port =
  isProd && Number.isNaN(nginxPort) && !Number.isNaN(envPort)
    ? envPort
    : !Number.isNaN(envPort) && envPort !== nginxPort && envPort !== 8080
    ? envPort
    : parseInt(process.env.DEFAULT_APP_PORT || '3000', 10);

// Security Headers Middleware (iframe-compatible for preview & hardened for production)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

app.use(express.json({ limit: '15mb' }));

let lastObservedPublicOrigin = '';
app.use((req, _res, next) => {
  try {
    const fwdHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
    const host = fwdHost || req.get('host') || '';
    const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
    const proto = fwdProto || req.protocol || 'https';
    if (host && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
      lastObservedPublicOrigin = `${proto}://${host}`.replace(/\/+$/, '');
    }
  } catch {}
  next();
});

// Lightweight native gzip compression for /api JSON payloads >= 1KB
app.use('/api', (req, res, next) => {
  const acceptEnc = String(req.headers['accept-encoding'] || '');
  if (!acceptEnc.includes('gzip')) return next();
  const origJson = res.json.bind(res);
  res.json = ((body: any) => {
    try {
      const jsonStr = JSON.stringify(body);
      if (jsonStr.length < 1024) {
        return origJson(body);
      }
      const compressed = zlib.gzipSync(Buffer.from(jsonStr, 'utf-8'));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      return res.send(compressed);
    } catch {
      return origJson(body);
    }
  }) as any;
  next();
});

// Recursive XSS / Script Sanitizer Helper for public form & inquiry payloads
function sanitizeInput<T>(value: T): T {
  if (typeof value === 'string') {
    return value
      .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
      .replace(/javascript\s*:/gi, '')
      .replace(/on\w+\s*=/gi, '') as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeInput(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = sanitizeInput(v);
    }
    return out as T;
  }
  return value;
}

function getClientIp(req: express.Request): string {
  return String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
}

// Sliding-Window In-Memory Rate Limiter for Sensitive API Endpoints
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();
function createRateLimiter(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = getClientIp(req);
    const key = `${bucketName}:${ip}`;
    const now = Date.now();
    const entry = rateLimitBuckets.get(key);
    if (!entry || now > entry.resetAt) {
      rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (entry.count >= maxRequests) {
      return res.status(429).json({
        success: false,
        error: 'Too many requests. Please wait a moment and try again.'
      });
    }
    entry.count += 1;
    return next();
  };
}

// Strict no-store cache headers + O(1) In-Memory IP Firewall Middleware for /api routes
let inMemoryStoreCache: any = null;
let inMemoryBlockedIps = new Set<string>();

app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  if (req.method === 'GET' && !req.path.startsWith('/admin')) return next();
  try {
    const ip = getClientIp(req);
    if (inMemoryBlockedIps.has(ip)) {
      return res.status(403).json({
        success: false,
        error: 'Access denied by store IP firewall.'
      });
    }
  } catch {}
  next();
});

app.use('/api/orders', createRateLimiter('orders', 40, 60 * 1000));
app.use('/api/inquiries', createRateLimiter('inquiries', 30, 60 * 1000));
app.use('/api/email', createRateLimiter('email', 25, 60 * 1000));
app.use('/api/database', createRateLimiter('database', 30, 60 * 1000));
app.use('/api/steadfast', createRateLimiter('steadfast', 45, 60 * 1000));
app.use('/api/chat', createRateLimiter('chat', 50, 60 * 1000));
app.use('/api/tts', createRateLimiter('tts', 40, 60 * 1000));
app.use('/api/store/sync', createRateLimiter('store_sync', 90, 60 * 1000));
app.use('/api/ai', createRateLimiter('ai_endpoints', 35, 60 * 1000));
app.use('/api/agent', createRateLimiter('agent', 40, 60 * 1000));
app.use('/api/admin', createRateLimiter('admin_auth', 25, 60 * 1000));
app.use('/api/wallet', createRateLimiter('wallet', 35, 60 * 1000));

const ADMIN_SESSION_SECRET =
  (process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.trim()) ||
  crypto.randomBytes(32).toString('hex');

const FIREBASE_APPLET_CONFIG = (() => {
  try {
    const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      return JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    }
  } catch {}
  return {};
})();

function hashAdminPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPasswordScrypt(password: string, stored: string): boolean {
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

function safeEqualStrings(a: string, b: string): boolean {
  const hA = crypto.createHash('sha256').update(String(a)).digest();
  const hB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hA, hB);
}

function signAdminSessionToken(email: string, ttlMs: number): string {
  const payload = JSON.stringify({ email, exp: Date.now() + ttlMs });
  const encoded = Buffer.from(payload).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAdminSessionToken(token: string): { email: string; exp: number } | null {
  try {
    const raw = String(token || '').trim();
    const parts = raw.split('.');
    if (parts.length !== 2) return null;
    const [encoded, providedSig] = parts;
    if (!encoded || !providedSig) return null;
    const expectedSig = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(encoded).digest('base64url');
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

function extractAdminToken(req: express.Request): string {
  const auth = String(req.headers.authorization || '').trim();
  if (/^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, '').trim();
  }
  const hdr = req.headers['x-admin-token'];
  return typeof hdr === 'string' ? hdr.trim() : '';
}

function isVerifiedAdminRequest(req: express.Request): boolean {
  const token = extractAdminToken(req);
  if (!token) return false;
  return Boolean(verifyAdminSessionToken(token));
}

function requireAdminAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!isVerifiedAdminRequest(req)) {
    return res.status(401).json({
      success: false,
      error: 'Admin authentication required.'
    });
  }
  return next();
}

function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = String(ipRaw || '').trim().replace(/^::ffff:/i, '').toLowerCase();
  if (!ip) return true;
  if (ip === 'localhost' || ip === '::1' || ip === '::' || ip === '0.0.0.0') return true;
  const v4Match = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4Match) {
    const [a, b] = [Number(v4Match[1]), Number(v4Match[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('::1')) {
    return true;
  }
  return false;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error('Invalid external URL.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP/HTTPS external URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URLs are not allowed.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Restricted internal or local destination URL is blocked.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private or loopback IP addresses are blocked.');
    }
    return parsed;
  }
  try {
    const records = await dns.promises.lookup(host, { all: true });
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error('Destination resolves to a private or restricted IP address.');
      }
    }
  } catch (err: any) {
    if (err?.message && err.message.includes('restricted')) throw err;
  }
  return parsed;
}

// Initialize GoogleGenAI server-side client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1alpha',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for Gemini 3.8 Neural TTS (speechMetadata & speechConfig require v1beta)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Server-side storage for full e-commerce persistence
const DATA_DIR = path.join(__dirname, 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const STORE_BACKUP_FILE = path.join(DATA_DIR, 'store.backup.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function externalizeBase64ImageString(val: string, prefix = 'asset'): string {
  if (typeof val !== 'string' || !val.startsWith('data:image/')) return val;
  const match = val.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return val;
  try {
    const rawExt = match[1].toLowerCase().replace('jpeg', 'jpg').replace('svg+xml', 'svg');
    const ext = ['png', 'jpg', 'webp', 'gif', 'svg'].includes(rawExt) ? rawExt : 'png';
    const buf = Buffer.from(match[2], 'base64');
    const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
    const filename = `${prefix}-${hash}.${ext}`;
    const outPath = path.join(GENERATED_MEDIA_DIR, filename);
    if (!fs.existsSync(outPath)) {
      fs.writeFileSync(outPath, buf);
    }
    return `/generated-media/${filename}`;
  } catch {
    return val;
  }
}

function externalizeStoreMediaDeep(node: any, prefix = 'media'): any {
  if (typeof node === 'string') return externalizeBase64ImageString(node, prefix);
  if (Array.isArray(node)) return node.map((item) => externalizeStoreMediaDeep(item, prefix));
  if (node && typeof node === 'object') {
    for (const k of Object.keys(node)) {
      node[k] = externalizeStoreMediaDeep(node[k], prefix);
    }
  }
  return node;
}

function loadStoreData() {
  if (inMemoryStoreCache) {
    return inMemoryStoreCache;
  }
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      let hydrated = false;
      if (parsed && typeof parsed === 'object') {
        parsed.settings = parsed.settings || {};
        parsed.settings.socialAutoConfig = parsed.settings.socialAutoConfig || {};
        const fb = parsed.settings.socialAutoConfig.facebook || {};
        if (!String(fb.pageUrl || '').trim() || !String(fb.pageOrChannelId || '').trim()) {
          parsed.settings.socialAutoConfig.facebook = {
            enabled: true,
            ...fb,
            accountName: fb.accountName && fb.accountName !== 'BuyOne BD Official Page' ? fb.accountName : 'BuyOne BD (buyonebdscom)',
            pageOrChannelId: String(fb.pageOrChannelId || '').trim() || 'https://www.facebook.com/buyonebdscom',
            pageUrl: String(fb.pageUrl || '').trim() || 'https://www.facebook.com/buyonebdscom',
            autoPostEnabled: true,
            intervalHours: fb.intervalHours || 4
          };
          hydrated = true;
        }
        const deletedProdSet = new Set<string>([
          ...REMOVED_TEST_PRODUCT_IDS,
          ...(Array.isArray(parsed.deletedProductIds) ? parsed.deletedProductIds : []).map((x: any) => String(x || ''))
        ]);
        if (Array.isArray(parsed.products)) {
          const filteredProds = parsed.products.filter(
            (p: any) => p && !deletedProdSet.has(String(p.id || '')) && !isLiteralTestProduct(p)
          );
          if (filteredProds.length !== parsed.products.length) {
            parsed.products = filteredProds;
            parsed.deletedProductIds = Array.from(deletedProdSet).slice(0, 300);
            hydrated = true;
          }
        }
        if (Array.isArray(parsed.mediaLibrary)) {
          const cleanMedia = parsed.mediaLibrary.filter(
            (m: any) => m && typeof m.url === 'string' && m.url.trim().length > 0
          );
          if (cleanMedia.length !== parsed.mediaLibrary.length) {
            parsed.mediaLibrary = cleanMedia;
            hydrated = true;
          }
        }
      }
      inMemoryStoreCache = parsed;
      inMemoryBlockedIps = new Set<string>(parsed?.settings?.securitySettings?.blockedIps || []);
      if (hydrated) {
        try {
          fs.writeFileSync(STORE_FILE, JSON.stringify(parsed), 'utf-8');
        } catch {}
      }
      return parsed;
    }
  } catch (err) {
    console.error('Error reading store data:', err);
  }
  return null;
}

function saveStoreData(data: any) {
  try {
    inMemoryStoreCache = data;
    inMemoryBlockedIps = new Set<string>(data?.settings?.securitySettings?.blockedIps || []);
    const serialized = JSON.stringify(data);
    fs.writeFileSync(STORE_FILE, serialized, 'utf-8');
    // Maintain a rolling non-empty backup snapshot ("Not data delete, please")
    const hasCoreData =
      (Array.isArray(data?.products) && data.products.length > 0) ||
      (Array.isArray(data?.orders) && data.orders.length > 0);
    if (hasCoreData) {
      fs.writeFileSync(STORE_BACKUP_FILE, serialized, 'utf-8');
    }
  } catch (err) {
    console.error('Error saving store data:', err);
  }
}

const STARTER_DEMO_PRODUCT_IDS = new Set([
  'prod-001',
  'prod-002',
  'prod-003',
  'prod-004',
  'prod-005',
  'prod-006',
  'prod-007',
  'prod-008'
]);

const REMOVED_TEST_PRODUCT_IDS = new Set([
  'prod-39414',
  'prod-92667',
  'prod-001',
  'prod-002',
  'prod-003',
  'prod-004',
  'prod-005',
  'prod-006',
  'prod-007',
  'prod-008'
]);
function isLiteralTestProduct(p: any): boolean {
  if (!p) return false;
  if (REMOVED_TEST_PRODUCT_IDS.has(String(p.id || ''))) return true;
  const t = String(p.title || '').trim();
  const tb = String(p.titleBn || '').trim();
  return /^test(\s*(product|#)?\s*\d*)?$/i.test(t) || /^test(\s*(product|#)?\s*\d*)?$/i.test(tb);
}

function getVisibleCatalogProducts(saved: any): any[] {
  const allProducts: any[] = Array.isArray(saved?.products) ? saved.products : [];
  const onlyOwn = saved?.settings?.onlyShowMyProducts === true;
  const hasOwnerAdded = allProducts.some(
    (p: any) => p?.id && !STARTER_DEMO_PRODUCT_IDS.has(String(p.id)) && !isLiteralTestProduct(p)
  );
  const hideStarters = onlyOwn && hasOwnerAdded;
  return allProducts.filter((p: any) => {
    if (!p || p.isHiddenOnStorefront || isLiteralTestProduct(p)) return false;
    if (hideStarters && STARTER_DEMO_PRODUCT_IDS.has(String(p.id)) && !p.forceShowOnStorefront) return false;
    return true;
  });
}

// Wrap raw headerless PCM (audio/L16) from Gemini TTS in a valid 44-byte RIFF WAV header
function pcmL16ToWavBuffer(rawBuf: Buffer, sampleRate = 24000): Buffer {
  const safeRate = Math.max(8000, Math.min(48000, Math.round(sampleRate || 24000)));
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = safeRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataSize = rawBuf.length;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM subchunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(safeRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, rawBuf]);
}

function ensureWavBuffer(base64Data: string, mimeType = ''): { buffer: Buffer; mime: string } {
  const cleanMime = String(mimeType || '').toLowerCase();
  const rawBuf = Buffer.from(base64Data, 'base64');
  if (rawBuf.length >= 12 && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
    return { buffer: rawBuf, mime: 'audio/wav' };
  }
  if (cleanMime.includes('mp3') || cleanMime.includes('mpeg')) {
    return { buffer: rawBuf, mime: 'audio/mpeg' };
  }
  if (cleanMime.includes('ogg')) {
    return { buffer: rawBuf, mime: 'audio/ogg' };
  }
  const rateMatch = cleanMime.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
  return { buffer: pcmL16ToWavBuffer(rawBuf, sampleRate), mime: 'audio/wav' };
}

// Bounded LRU in-memory audio cache for instant voice playback
const audioCache = new Map<string, string>();
function setBoundedAudioCache(key: string, val: string) {
  if (audioCache.size >= 200) {
    const oldestKey = audioCache.keys().next().value;
    if (oldestKey) audioCache.delete(oldestKey);
  }
  audioCache.set(key, val);
}

// Bengali & English phonetic cleanup helper for warm, human conversational speech
function cleanBanglaForTTS(rawText: string): string {
  let text = String(rawText || '');

  // Strip URLs, markdown tokens, emojis, and symbolic noise that cause robotic stalls
  text = text.replace(/https?:\/\/\S+/g, ' ');
  text = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ');
  text = text.replace(/[#*_`~•👉📘🛒🚚💬✅❌🔊🎧]/g, ' ');
  text = text.replace(/[()[\]{}|]/g, ', ');

  // Normalize comma-formatted BDT amounts e.g. ৳1,250 -> 1250 টাকা
  text = text.replace(/৳\s*([\d,]+(?:\.\d+)?)/g, (_m, amt) => `${String(amt).replace(/,/g, '')} টাকা`);
  text = text.replace(/\bBDT\s*([\d,]+)/gi, (_m, amt) => `${String(amt).replace(/,/g, '')} টাকা`);
  text = text.replace(/([\d,]+)\s*BDT\b/gi, (_m, amt) => `${String(amt).replace(/,/g, '')} টাকা`);
  text = text.replace(/\bBDT\b/gi, 'টাকা');

  // Transliterate brand & common e-commerce terms to crisp Dhaka Bengali phonetics
  text = text.replace(/buyonebd\.vercel\.app/gi, 'বাইওয়ান বিডি');
  text = text.replace(/buyonebd\.com/gi, 'বাইওয়ান বিডি');
  text = text.replace(/BuyOne\s*BD/gi, 'বাইওয়ান বিডি');
  text = text.replace(/BuyOne/gi, 'বাইওয়ান');
  text = text.replace(/2-in-1|2 in 1/gi, 'টু ইন ওয়ান');
  text = text.replace(/3-in-1|3 in 1/gi, 'থ্রি ইন ওয়ান');
  text = text.replace(/Cash on Delivery/gi, 'ক্যাশ অন ডেলিভারি');
  text = text.replace(/\bCOD\b/gi, 'ক্যাশ অন ডেলিভারি');
  text = text.replace(/\bFree\s*Shipping\b/gi, 'ফ্রি ডেলিভারি');
  text = text.replace(/\bSteadfast\b/gi, 'স্টিডফাস্ট');
  text = text.replace(/\bPathao\b/gi, 'পাঠাও');
  text = text.replace(/\bbKash\b/gi, 'বিকাশ');
  text = text.replace(/\bNagad\b/gi, 'নগদ');
  text = text.replace(/\bRocket\b/gi, 'রকেট');
  text = text.replace(/(\d+)\s*%/g, '$1 শতাংশ');
  text = text.replace(/\s*&\s*/g, ' এবং ');

  // Conversational keypad phrasing
  text = text.replace(/১\s*বাটন/g, 'এক বাটন');
  text = text.replace(/১\s*চাপুন/g, 'এক চাপুন');
  text = text.replace(/২\s*বাটন/g, 'দুই বাটন');
  text = text.replace(/২\s*চাপুন/g, 'দুই চাপুন');
  text = text.replace(/৩\s*বাটন/g, 'তিন বাটন');
  text = text.replace(/৩\s*চাপুন/g, 'তিন চাপুন');
  text = text.replace(/\b1\s*press\b/gi, 'এক চাপুন');
  text = text.replace(/\b2\s*press\b/gi, 'দুই চাপুন');
  text = text.replace(/\b3\s*press\b/gi, 'তিন চাপুন');

  // Convert line breaks / separators into natural breathing pauses
  text = text.replace(/\s*[—–|]+\s*/g, ', ');
  text = text.replace(/\n+/g, '। ');
  text = text.replace(/([।!?])\s*,/g, '$1 ');
  text = text.replace(/\s+/g, ' ');

  return text.trim().slice(0, 1200);
}

const VALID_GEMINI_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr', 'Aoede']);
const ttsModelCooldownUntil = new Map<string, number>();
const ttsModelTimeoutUntil = new Map<string, number>();
const ttsModelLastFailAt = new Map<string, number>();
let lastTtsQuotaWarnAt = 0;

function isTtsQuotaOrRateLimitError(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  if (status === 429) return true;
  const msg = String(err?.message || err || '');
  return /429|RESOURCE_EXHAUSTED|quota|rate[- ]?limit/i.test(msg);
}

function isTtsTimeoutError(err: any): boolean {
  const name = String(err?.name || '');
  const msg = String(err?.message || err || '');
  return name === 'AbortError' || /TTS timeout|timed? ?out|ETIMEDOUT|ECONNRESET|deadline/i.test(msg);
}

function extractRetryDelaySeconds(err: any): number {
  const msg = String(err?.message || err || '');
  const match = msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i) || msg.match(/retry in\s+(\d+)s/i);
  const isDailyExhausted = /RequestsPerDay|PerDayPerProject/i.test(msg);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) {
      return isDailyExhausted ? Math.min(1800, Math.max(120, parsed)) : Math.min(180, Math.max(60, parsed));
    }
  }
  return isDailyExhausted ? 900 : 65;
}

async function runGeminiTtsAttempt(opts: {
  model: string;
  text: string;
  style: string;
  language: 'bn-BD' | 'en-US';
  voice: string;
  stream: boolean;
  timeoutMs: number;
}): Promise<{ buffer: Buffer; mime: string } | null> {
  const requestPayload: any = {
    model: opts.model,
    input: [
      {
        type: 'text',
        text: opts.text,
        annotations: [
          {
            type: 'speech_metadata',
            style: opts.style,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: opts.language,
          voice: opts.voice,
        },
      ],
    },
    store: false,
  };

  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    if (!opts.stream) {
      const response: any = await Promise.race([
        ttsAi.interactions.create(requestPayload),
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`TTS timeout (${opts.model})`)),
            opts.timeoutMs
          );
        }),
      ]);
      const outputAudio = response?.output_audio;
      if (outputAudio?.data) {
        return ensureWavBuffer(outputAudio.data, outputAudio?.mime_type || 'audio/wav');
      }
      return null;
    }

    // Streaming fallback: collects headerless raw L16 PCM (24kHz mono 16-bit LE) deltas with faster TTFB
    const pcmChunks: Buffer[] = [];
    let detectedMime = 'audio/l16;rate=24000';
    const streamTask = (async () => {
      const eventStream: any = await ttsAi.interactions.create({
        ...requestPayload,
        stream: true,
      });
      for await (const event of eventStream) {
        if (event?.event_type === 'step.delta' && event?.delta?.type === 'audio' && event?.delta?.data) {
          if (event?.delta?.mime_type) detectedMime = String(event.delta.mime_type);
          pcmChunks.push(Buffer.from(event.delta.data, 'base64'));
        } else if (event?.event_type === 'error' && event?.error) {
          throw new Error(String(event.error?.message || event.error));
        }
      }
    })();

    await Promise.race([
      streamTask,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`TTS timeout (${opts.model} stream)`)),
          opts.timeoutMs
        );
      }),
    ]);

    if (pcmChunks.length === 0) return null;
    const rawCombined = Buffer.concat(pcmChunks);
    if (rawCombined.length >= 12 && rawCombined.subarray(0, 4).toString('ascii') === 'RIFF') {
      return { buffer: rawCombined, mime: 'audio/wav' };
    }
    const rateMatch = detectedMime.toLowerCase().match(/rate=(\d+)/);
    const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
    return { buffer: pcmL16ToWavBuffer(rawCombined, sampleRate), mime: 'audio/wav' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function synthesizeHumanVoiceAudio(params: {
  text: string;
  voice?: string;
  style?: string;
  lang?: 'bn' | 'en';
  forceRetry?: boolean;
  isWarmup?: boolean;
  timeoutMs?: number;
}): Promise<{
  audioUrl: string | null;
  model: string;
  cached: boolean;
  fallbackBrowserTts?: boolean;
  quotaExceeded?: boolean;
  timedOut?: boolean;
  retryAfterSeconds?: number;
  error?: string;
}> {
  const cleanedText = cleanBanglaForTTS(params.text);
  const requestedVoice = String(params.voice || 'Aoede').trim();
  const safeVoice = VALID_GEMINI_VOICES.has(requestedVoice) ? requestedVoice : 'Aoede';
  const isBangla = params.lang === 'bn' || (params.lang !== 'en' && /[\u0980-\u09FF]/.test(cleanedText));

  const humanStylePrompt =
    params.style && params.style.trim().length > 10
      ? params.style.trim().slice(0, 260)
      : isBangla
      ? 'Smart, warm, smiling 23-year-old Bangladeshi woman in Dhaka speaking fluent native Bengali with crystal-clear pronunciation, crisp consonants, gentle natural pauses, and close-mic studio clarity.'
      : 'Smart, warm, smiling 23-year-old Bangladeshi woman speaking crisp, clear conversational English with gentle natural pauses and studio clarity.';

  const cacheKey = `v7_${safeVoice}_${isBangla ? 'bn' : 'en'}_${cleanedText}`;
  if (audioCache.has(cacheKey)) {
    return { audioUrl: audioCache.get(cacheKey)!, model: 'cache', cached: true };
  }

  if (!process.env.GEMINI_API_KEY) {
    return {
      audioUrl: null,
      model: 'browser-fallback',
      cached: false,
      fallbackBrowserTts: true,
      quotaExceeded: false,
      error: 'GEMINI_API_KEY not configured'
    };
  }

  const language: 'bn-BD' | 'en-US' = isBangla ? 'bn-BD' : 'en-US';
  const perAttemptTimeout = Math.max(4500, Math.min(20000, params.timeoutMs ?? (params.isWarmup ? 10000 : 6500)));
  const overallDeadline = Date.now() + (params.isWarmup ? 15000 : Math.max(10500, perAttemptTimeout + 4500));
  // Prefer ultra-fast Lite unary, then Lite stream (faster TTFB), then Flash unary only if time remains
  const attemptPlan: Array<{ model: string; stream: boolean; timeoutMs: number }> = [
    { model: 'gemini-3.8-flash-lite-tts', stream: false, timeoutMs: perAttemptTimeout },
    { model: 'gemini-3.8-flash-lite-tts', stream: true, timeoutMs: Math.min(perAttemptTimeout, 5500) },
    { model: 'gemini-3.8-flash-tts', stream: false, timeoutMs: 6500 },
  ];

  let lastError: any = null;
  let sawQuota = false;
  let sawTimeout = false;
  let retryAfterSeconds = 0;
  const skippedQuotaModels = new Set<string>();

  for (const step of attemptPlan) {
    if (skippedQuotaModels.has(step.model)) continue;
    const remainingMs = overallDeadline - Date.now();
    if (remainingMs < 1500) break;
    const now = Date.now();
    const quotaUntil = ttsModelCooldownUntil.get(step.model) || 0;
    const timeoutUntil = ttsModelTimeoutUntil.get(step.model) || 0;
    const lastFailAt = ttsModelLastFailAt.get(step.model) || 0;
    const canBypassQuota = Boolean(params.forceRetry && now - lastFailAt > 45_000);

    if (now < quotaUntil && !canBypassQuota) {
      sawQuota = true;
      skippedQuotaModels.add(step.model);
      retryAfterSeconds = Math.max(retryAfterSeconds, Math.ceil((quotaUntil - now) / 1000));
      continue;
    }
    if (now < timeoutUntil && !params.forceRetry && !step.stream) {
      sawTimeout = true;
      continue;
    }

    try {
      const audio = await runGeminiTtsAttempt({
        model: step.model,
        text: cleanedText,
        style: humanStylePrompt,
        language,
        voice: safeVoice,
        stream: step.stream,
        timeoutMs: Math.min(step.timeoutMs, remainingMs),
      });

      if (audio?.buffer?.length) {
        ttsModelCooldownUntil.delete(step.model);
        ttsModelTimeoutUntil.delete(step.model);
        const audioUrl = `data:${audio.mime};base64,${audio.buffer.toString('base64')}`;
        setBoundedAudioCache(cacheKey, audioUrl);
        return { audioUrl, model: step.stream ? `${step.model}:stream` : step.model, cached: false };
      }
    } catch (err: any) {
      lastError = err;
      const errMsg = String(err?.message || '');
      if (isTtsQuotaOrRateLimitError(err)) {
        sawQuota = true;
        skippedQuotaModels.add(step.model);
        const delaySecs = extractRetryDelaySeconds(err);
        retryAfterSeconds = Math.max(retryAfterSeconds, delaySecs);
        ttsModelLastFailAt.set(step.model, Date.now());
        ttsModelCooldownUntil.set(step.model, Date.now() + delaySecs * 1000);
        continue;
      }
      if (isTtsTimeoutError(err)) {
        sawTimeout = true;
        if (!params.isWarmup) {
          // Short 12s timeout guard (never poisons quota status)
          ttsModelTimeoutUntil.set(step.model, Date.now() + 12 * 1000);
        }
        console.warn(`[TTS] ${step.model}${step.stream ? ' (stream)' : ''} timed out after ${step.timeoutMs}ms`);
        continue;
      }
      console.warn(`[TTS] ${step.model} unavailable:`, errMsg || 'Unknown error');
    }
  }

  if (sawQuota && !sawTimeout) {
    if (Date.now() - lastTtsQuotaWarnAt > 15 * 60 * 1000) {
      lastTtsQuotaWarnAt = Date.now();
      console.warn('[TTS] Gemini TTS quota limit reached; using instant browser voice synthesis fallback.');
    }
    return {
      audioUrl: null,
      model: 'browser-fallback',
      cached: false,
      fallbackBrowserTts: true,
      quotaExceeded: true,
      timedOut: false,
      retryAfterSeconds: retryAfterSeconds || 65,
      error: 'Gemini TTS rate limit reached; using browser voice fallback.'
    };
  }

  return {
    audioUrl: null,
    model: 'browser-fallback',
    cached: false,
    fallbackBrowserTts: true,
    quotaExceeded: sawQuota,
    timedOut: sawTimeout,
    error: sawTimeout
      ? 'Gemini TTS timed out — falling back to browser voice.'
      : lastError?.message || 'No audio returned from Gemini TTS'
  };
}

// TTS Endpoint for ultra-realistic human phone-call voice
app.post('/api/tts', async (req, res) => {
  try {
    const { text, voice = 'Aoede', style, lang, forceRetry } = req.body || {};

    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'Text is required for TTS' });
    }

    const result = await synthesizeHumanVoiceAudio({
      text,
      voice,
      style,
      lang: lang === 'en' ? 'en' : lang === 'bn' ? 'bn' : undefined,
      forceRetry: Boolean(forceRetry)
    });

    if (result.audioUrl) {
      return res.json({
        audioUrl: result.audioUrl,
        format: 'wav',
        sampleRate: 24000,
        model: result.model,
        cached: result.cached
      });
    }

    return res.status(200).json({
      fallbackBrowserTts: true,
      quotaExceeded: Boolean(result.quotaExceeded),
      retryAfterSeconds: result.retryAfterSeconds,
      audioUrl: null,
      error: result.error || 'TTS unavailable'
    });
  } catch (err: any) {
    console.warn('TTS fallback triggered:', err?.message || 'Unknown error');
    return res.status(200).json({
      fallbackBrowserTts: true,
      quotaExceeded: isTtsQuotaOrRateLimitError(err),
      audioUrl: null,
      error: err?.message || 'TTS unavailable'
    });
  }
});

// Sample preview for instant voice test in Admin Dashboard & Call preview
async function handleTtsSample(req: any, res: any) {
  try {
    const reqVoice = String(req.query?.voice || 'Aoede');
    const reqGender = String(req.query?.gender || '').toLowerCase();
    const forceRetry = req.query?.force === '1' || req.query?.force === 'true';
    const chosenVoice = VALID_GEMINI_VOICES.has(reqVoice)
      ? reqVoice
      : reqGender === 'male'
      ? 'Puck'
      : 'Aoede';
    const sampleText =
      reqGender === 'male'
        ? 'আসসালামু আলাইকুম ভাই! বাইওয়ান বিডি থেকে বলছি, কেমন আছেন? আপনার অর্ডারটি কনফার্ম করতে চাইলে অনুগ্রহ করে এক চাপুন।'
        : 'আসসালামু আলাইকুম আপু ও ভাইয়া! বাইওয়ান বিডি থেকে আমি সুমনা বলছি। আশা করি আপনি ভালো আছেন। আপনার অর্ডারটি নিশ্চিত করতে অনুগ্রহ করে এক চাপুন।';

    const result = await synthesizeHumanVoiceAudio({
      text: sampleText,
      voice: chosenVoice,
      lang: 'bn',
      forceRetry
    });
    if (result.audioUrl) {
      if (!forceRetry) res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.json({ audioUrl: result.audioUrl, model: result.model, cached: result.cached });
    }
    return res.status(200).json({
      fallbackBrowserTts: true,
      quotaExceeded: Boolean(result.quotaExceeded),
      retryAfterSeconds: result.retryAfterSeconds,
      audioUrl: null,
      error: result.error
    });
  } catch (err: any) {
    return res.status(200).json({
      fallbackBrowserTts: true,
      quotaExceeded: isTtsQuotaOrRateLimitError(err),
      audioUrl: null,
      error: err?.message || 'TTS unavailable'
    });
  }
}

app.get('/api/tts/sample', handleTtsSample);
app.get('/api/tts', handleTtsSample);

// Serve favicon cleanly to prevent browser /favicon.ico 404 console errors
app.get('/favicon.ico', (_req, res) => {
  const favCandidates = [
    path.join(__dirname, 'public', 'generated-media', 'brand-favicon-81ee0c410325f397.png'),
    path.join(GENERATED_MEDIA_DIR, 'brand-favicon-81ee0c410325f397.png'),
    path.join(__dirname, 'public', 'favicon.ico')
  ];
  for (const cand of favCandidates) {
    if (fs.existsSync(cand)) {
      res.setHeader('Content-Type', cand.endsWith('.png') ? 'image/png' : 'image/x-icon');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.sendFile(cand);
    }
  }
  return res.status(204).end();
});

// Ensure customer-facing chat/AI replies remain polite, brand-aligned, and never mention internal/prohibited terms
function sanitizeCustomerFacingReply(text: string): string {
  return String(text || '')
    .replace(/\bhuman\s+support\b/gi, 'Support Desk')
    .replace(/\bhuman\s+agent\b/gi, 'Support Representative')
    .replace(/\bhumans?\b/gi, 'support team')
    .replace(/হিউম্যান/g, 'সাপোর্ট ডেস্ক')
    .replace(/মানুষ/g, 'প্রতিনিধি')
    .replace(/\badmin\s+portal\b/gi, 'Support Desk')
    .replace(/\/hossain\b/gi, '');
}

// Smart A-to-Z Local AI Fallback (Free Auto AI — always responds accurately even without external API keys)
function buildSmartLocalChatReply(params: {
  message: string;
  lang: string;
  storeName: string;
  hotline: string;
  products: any[];
  orders: any[];
  assistantDraft?: boolean;
}) {
  const { message, lang, storeName, hotline, products, orders, assistantDraft } = params;
  const q = String(message || '').trim().toLowerCase();
  const isEn = lang === 'en';

  if (assistantDraft) {
    return {
      reply: isEn
        ? `Hello! Thank you for contacting ${storeName}. Cash on Delivery is available across all 64 districts (Dhaka ৳70, Sub-Dhaka ৳100, Outside ৳130). Please share your preferred product name or order ID so we can confirm right away!`
        : `আসসালামু আলাইকুম! ${storeName}-এ যোগাযোগ করার জন্য ধন্যবাদ। সারা বাংলাদেশে ক্যাশ অন ডেলিভারি সুবিধা রয়েছে (ঢাকা ৳৭০, সাব-ঢাকা ৳১০০, ঢাকার বাইরে ৳১৩০)। আপনার পছন্দের পণ্যের নাম বা অর্ডার আইডি দিন, আমরা এখনই কনফার্ম করে দিচ্ছি!`,
      quickActions: []
    };
  }

  // Order ID lookup (e.g., BD-..., POS-...)
  const orderMatch = String(message || '').match(/(BD-[A-Z0-9-]+|POS-[A-Z0-9-]+)/i);
  if (orderMatch && Array.isArray(orders)) {
    const ord = orders.find((o: any) => String(o?.id || '').toLowerCase() === orderMatch[1].toLowerCase());
    if (ord) {
      const quickActions: any[] = [
        { label: isEn ? `📍 Track #${ord.id}` : `📍 ট্র্যাক #${ord.id}`, action: `track_${ord.id}` }
      ];
      if (ord.status === 'pending' || ord.status === 'on_hold') {
        quickActions.unshift({
          label: isEn ? `✅ Confirm #${ord.id} Now` : `✅ #${ord.id} এখনই কনফার্ম করুন`,
          action: `confirm_order_${ord.id}`
        });
      }
      return {
        reply: isEn
          ? `Order #${ord.id} (${ord.customer?.name}) — Status: ${String(ord.status || 'pending').toUpperCase()}, Total: ৳${ord.pricing?.total || 0}. Tap below to confirm or track live!`
          : `অর্ডার #${ord.id} (${ord.customer?.name}) — বর্তমান অবস্থা: ${String(ord.status || 'pending').toUpperCase()}, মোট বিল: ৳${ord.pricing?.total || 0}। নিচের বাটনে ক্লিক করে কনফার্ম বা লাইভ ট্র্যাক করুন!`,
        quickActions
      };
    }
  }

  // Confirm order intent
  if (/confirm|নিশ্চিত|কনফার্ম|ok order|approve/i.test(q) && Array.isArray(orders) && orders.length > 0) {
    const pendingOrd = orders.find((o: any) => o && (o.status === 'pending' || o.status === 'on_hold'));
    if (pendingOrd) {
      return {
        reply: isEn
          ? `Found your pending order #${pendingOrd.id} (৳${pendingOrd.pricing?.total}). Tap below to verify & confirm immediately for dispatch!`
          : `আপনার পেন্ডিং অর্ডার #${pendingOrd.id} (মোট ৳${pendingOrd.pricing?.total}) পাওয়া গেছে। ডিসপ্যাচের জন্য নিচের বাটনে ক্লিক করে এক ক্লিকে কনফার্ম করুন!`,
        quickActions: [
          { label: isEn ? `✅ Confirm Order #${pendingOrd.id}` : `✅ অর্ডার #${pendingOrd.id} কনফার্ম করুন`, action: `confirm_order_${pendingOrd.id}` },
          { label: isEn ? `📍 Track Parcel` : `📍 পার্সেল ট্র্যাক`, action: `track_${pendingOrd.id}` }
        ]
      };
    }
  }

  // Product matching
  const matchedProducts = Array.isArray(products)
    ? products
        .filter((p: any) => {
          const hay = `${p.title || ''} ${p.titleBn || ''} ${p.category || ''} ${p.brand || ''} ${(p.tags || []).join(' ')}`.toLowerCase();
          return q.split(/\s+/).some((tok) => tok.length >= 2 && hay.includes(tok));
        })
        .slice(0, 3)
    : [];

  if (matchedProducts.length > 0) {
    const lines = matchedProducts
      .map((p: any, idx: number) => `${idx + 1}. ${isEn ? p.title : p.titleBn || p.title} — ৳${p.price} ${p.stock > 0 ? (isEn ? '(In Stock)' : '(স্টকে আছে)') : (isEn ? '(Out of Stock)' : '(স্টক শেষ)')}`)
      .join('\n');
    const quickActions = matchedProducts.flatMap((p: any) =>
      p.stock > 0
        ? [{ label: isEn ? `⚡ 1-Click Order: ${p.title.slice(0, 18)}` : `⚡ ১-ক্লিক অর্ডার: ${(p.titleBn || p.title).slice(0, 18)}`, action: `buy_${p.id}` }]
        : [{ label: isEn ? `🔔 Notify Stock: ${p.title.slice(0, 16)}` : `🔔 স্টক অ্যালার্ট`, action: `view_${p.id}` }]
    );
    const attachedProducts = matchedProducts.map((p: any) => ({
      id: p.id,
      title: p.title,
      titleBn: p.titleBn || p.title,
      price: Number(p.price) || 0,
      originalPrice: Number(p.originalPrice) || undefined,
      image: Array.isArray(p.images) ? p.images[0] : undefined,
      stock: Number(p.stock) || 0
    }));
    return {
      reply: isEn
        ? `Here are top matching products at ${storeName}:\n${lines}\nTap a product card below to view details or buy in 1-click!`
        : `${storeName}-এ আপনার পছন্দের সেরা পণ্যসমূহ:\n${lines}\nনিচের প্রোডাক্ট কার্ড থেকে বিস্তারিত দেখুন অথবা ১-ক্লিক অর্ডার করুন!`,
      quickActions,
      attachedProducts
    };
  }

  if (/delivery|charge|shipping|ডেলিভারি|চার্জ|কুরিয়ার|courier/i.test(q)) {
    return {
      reply: isEn
        ? `Delivery Charges: Dhaka City ৳80 (24h), Sub-Dhaka ৳100, Outside Dhaka ৳130 (48-72h) via Steadfast & Pathao Cash on Delivery. Free shipping items require ৳0 delivery fee!`
        : `ডেলিভারি চার্জ: ঢাকা সিটি ৳৮০ (২৪ ঘণ্টা), সাব-ঢাকা ৳১০০, সারা বাংলাদেশ ৳১৩০ (৪৮-৭২ ঘণ্টা)। সম্পূর্ণ ক্যাশ অন ডেলিভারি ও আনবক্সিং চেক সুবিধা রয়েছে!`,
      quickActions: [{ label: isEn ? '🛍️ Browse Products' : '🛍️ সব পণ্য দেখুন', action: 'browse_all' }]
    };
  }

  return {
    reply: isEn
      ? `Welcome to ${storeName} AI Assistant! I can help you find products, calculate delivery fees, place 1-click orders, confirm pending orders, or track parcels live. Hotline: ${hotline}.`
      : `স্বাগতম ${storeName} এআই অ্যাসিস্ট্যান্টে! আমি আপনাকে পণ্য খুঁজতে, ১-ক্লিক অর্ডার করতে, পেন্ডিং অর্ডার কনফার্ম করতে এবং পার্সেল ট্র্যাক করতে সাহায্য করতে পারি। হটলাইন: ${hotline}।`,
    quickActions: [
      { label: isEn ? '🛍️ View All Products' : '🛍️ সব পণ্য দেখুন', action: 'browse_all' },
      { label: isEn ? '📍 Track My Order' : '📍 অর্ডার ট্র্যাক করুন', action: 'open_tracking' }
    ]
  };
}

// WhatsApp & Storefront Full-Control A-to-Z AI Chat Endpoint
app.post('/api/chat', async (req, res) => {
  try {
    const {
      message,
      history = [],
      keywordRules = [],
      lang = 'bn',
      assistantDraft = false,
      catalogSummary,
      recentOrdersSummary,
      callMode,
      orderContext,
      agentName
    } = req.body || {};

    if (!message) {
      return res.status(400).json({ error: 'Message is required' });
    }

    const cleanSpokenReply = (txt: string): string => {
      const base = sanitizeCustomerFacingReply(txt);
      if (!callMode) return base;
      return base
        .replace(/[*_`#>•]/g, ' ')
        .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
    };

    // 1. Check backend auto-answer keyword rules first for customer queries
    if (!assistantDraft && !callMode && Array.isArray(keywordRules) && keywordRules.length > 0) {
      const lowerMsg = String(message).toLowerCase();
      const matchedRule = keywordRules.find(
        (rule: any) =>
          rule &&
          rule.enabled !== false &&
          Array.isArray(rule.keywords) &&
          rule.keywords.some((kw: string) => kw && lowerMsg.includes(String(kw).trim().toLowerCase()))
      );
      if (matchedRule) {
        const matchedReply = lang === 'en' ? matchedRule.replyEn || matchedRule.replyBn : matchedRule.replyBn || matchedRule.replyEn;
        if (matchedReply) {
          return res.json({ reply: cleanSpokenReply(matchedReply), matchedKeyword: true, quickActions: [] });
        }
      }
    }

    const saved = loadStoreData() || {};
    const storeName = saved?.settings?.storeName || 'BuyOne BD';
    const hotline = saved?.settings?.hotline || '+8801917942662';
    const resolvedAgent = String(agentName || saved?.settings?.aiCallSettings?.agentName || 'সুমনা (Sumana)').trim();
    const visibleSavedProducts = getVisibleCatalogProducts(saved);
    const productsList = Array.isArray(catalogSummary) ? catalogSummary : visibleSavedProducts;
    const ordersList = Array.isArray(recentOrdersSummary) ? recentOrdersSummary : Array.isArray(saved?.orders) ? saved.orders : [];

    // Free Auto AI Local fallback if GEMINI_API_KEY is not configured
    if (!process.env.GEMINI_API_KEY) {
      const localResult = buildSmartLocalChatReply({
        message: String(message),
        lang,
        storeName,
        hotline,
        products: productsList,
        orders: ordersList,
        assistantDraft
      });
      return res.json({ ...localResult, reply: cleanSpokenReply(localResult.reply), mode: 'free_auto_local' });
    }

    const compactCatalog = productsList
      .slice(0, 20)
      .map((p: any) => `[id:${p.id}] ${p.titleBn || p.title} (${p.title}) - ৳${p.price} (stock:${p.stock ?? 0})`)
      .join(' | ');

    const orderSummaryLine = orderContext
      ? `Active Order On Call -> ID: #${orderContext.id || 'N/A'}, Customer: ${orderContext.customerName || 'Valued Customer'}, Items: ${orderContext.itemsSummary || 'Order item'}, Total Payable: ${orderContext.total || 0} BDT, Payment Method: ${orderContext.paymentMethod || 'Cash on Delivery'}, Delivery Address: ${orderContext.deliveryAddress || 'Bangladesh'}, Current Status: ${orderContext.status || 'pending'}.`
      : '';

    const systemInstruction = callMode
      ? `You are ${resolvedAgent}, a senior, courteous, executive customer concierge at "${storeName}" speaking directly with a customer on a live verification or support phone call.
Reply in natural spoken ${lang === 'en' ? 'English' : 'formal yet warm Bengali (বাংলা)'}.
VOICE OUTPUT RULES: Respond in 1 to 2 crisp, polite sentences suitable for instant voice playback. Do NOT use emojis, bullet points, markdown symbols (*, #), or URLs.
NEVER use the word "human" / "হিউম্যান" / "মানুষ" and NEVER mention internal dashboards or "/hossain". Refer to assistance teams only as "Support Desk" or "সাপোর্ট ডেস্ক".
${orderSummaryLine}
Delivery Policy: Dhaka City 24h (৳70-৳80), Outside Dhaka 48-72h (৳120-৳130) via Steadfast/Pathao Cash on Delivery. 7-day easy replacement warranty. Hotline: ${hotline}.
Live Catalog Reference: ${compactCatalog}`
      : assistantDraft
      ? `You are drafting a helpful, concise customer care reply on behalf of a live support executive at "${storeName}" in Bangladesh. Reply in ${lang === 'en' ? 'English' : 'polite Bengali (বাংলা)'} matching the customer's question. Never mention admin portals or internal routes. Available catalog: ${compactCatalog}`
      : `You are ${resolvedAgent}, a professional A-to-Z Senior E-Commerce Shopping & Order Assistant for "${storeName}" in Bangladesh.
Communicate naturally in ${lang === 'en' ? 'English' : 'Bengali (বাংলা)'}.
Strict style rules: NEVER use the word "human" / "হিউম্যান" / "মানুষ" and NEVER mention "Admin Portal" or "/hossain". Refer to assistance teams only as "Support Desk" or "সাপোর্ট ডেস্ক".
Live Product Catalog: ${compactCatalog || 'Smartwatch, AirPods, Earbuds, Neckband, Charger'}.
Policies:
- Nationwide Cash on Delivery via Steadfast & Pathao across 64 districts.
- Dhaka City ৳70 (24h), Sub-Dhaka ৳100, Outside Dhaka ৳130 (48-72h).
- Payment: Cash on Delivery, bKash/Nagad/Rocket (${hotline}), Store Wallet.
- Hotline: ${hotline}.
Be helpful, concise, and guide customers smoothly from browsing to 1-click checkout or order confirmation.`;

    const contents = [
      ...history.slice(-8).map((h: any) => ({
        role: h.sender === 'user' || h.sender === 'customer' ? 'user' : 'model',
        parts: [{ text: h.textBn || h.text }]
      })),
      {
        role: 'user',
        parts: [{ text: String(message) }]
      }
    ];

    try {
      const localHints = buildSmartLocalChatReply({
        message: String(message),
        lang,
        storeName,
        hotline,
        products: productsList,
        orders: ordersList,
        assistantDraft
      });

      let liveReplyText = '';
      let usedModel = '';
      for (const chatModel of ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']) {
        try {
          const response = await Promise.race([
            ttsAi.models.generateContent({
              model: chatModel,
              contents,
              config: {
                systemInstruction
              }
            }),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('chat_timeout')), 8000))
          ]);
          const txt = String((response as any)?.text || '').trim();
          if (txt) {
            liveReplyText = txt;
            usedModel = chatModel;
            break;
          }
        } catch {
          // try failover model
        }
      }

      return res.json({
        reply: cleanSpokenReply(liveReplyText || localHints.reply),
        quickActions: localHints.quickActions,
        attachedProducts: (localHints as any).attachedProducts || [],
        mode: liveReplyText ? `gemini_live:${usedModel}` : 'free_auto_fallback'
      });
    } catch {
      const localResult = buildSmartLocalChatReply({
        message: String(message),
        lang,
        storeName,
        hotline,
        products: productsList,
        orders: ordersList,
        assistantDraft
      });
      return res.json({ ...localResult, reply: cleanSpokenReply(localResult.reply), mode: 'free_auto_fallback' });
    }
  } catch (err: any) {
    console.error('Chat endpoint safe recovery:', err?.message || err);
    const bodyLang = req.body?.lang === 'en' ? 'en' : 'bn';
    const savedSafe = loadStoreData() || {};
    const localSafe = buildSmartLocalChatReply({
      message: String(req.body?.message || ''),
      lang: bodyLang,
      storeName: savedSafe?.settings?.storeName || 'BuyOne BD',
      hotline: savedSafe?.settings?.hotline || '+8801917942662',
      products: getVisibleCatalogProducts(savedSafe),
      orders: Array.isArray(savedSafe?.orders) ? savedSafe.orders : [],
      assistantDraft: Boolean(req.body?.assistantDraft)
    });
    return res.json({
      ...localSafe,
      reply: sanitizeCustomerFacingReply(localSafe.reply),
      mode: 'safe_recovery'
    });
  }
});

// Helper: Match visible store products accurately for Shop Assistant voice/text queries
const ASSISTANT_STOP_WORDS = new Set([
  'হ্যালো', 'হাই', 'সালাম', 'আমি', 'আপনি', 'আপনার', 'আপনাকে', 'আমাদের', 'আমার', 'কি', 'কী', 'কেমন', 'কত',
  'কবে', 'কোথায়', 'কেন', 'কীভাবে', 'কিভাবে', 'হবে', 'হয়', 'আছে', 'নেই', 'পাওয়া', 'যায়', 'যাবে', 'করতে', 'চাই',
  'জানতে', 'বলেন', 'বলুন', 'বলো', 'দেখান', 'দেখাও', 'দিন', 'দেন', 'নেব', 'নিব', 'কিনব', 'কিনতে', 'অর্ডার',
  'দাম', 'টাকা', 'টাকার', 'ডেলিভারি', 'চার্জ', 'কুরিয়ার', 'খরচ', 'ভাড়া', 'পেমেন্ট', 'ক্যাশ', 'বিকাশ', 'নগদ',
  'পণ্য', 'প্রোডাক্ট', 'জিনিস', 'গুলোর', 'এটা', 'সেটা', 'কোন', 'কোনো', 'একটু', 'ভালো', 'থেকে', 'জন্য', 'সাথে',
  'hello', 'hi', 'hey', 'what', 'how', 'much', 'many', 'cost', 'price', 'delivery', 'charge', 'charges',
  'shipping', 'courier', 'cash', 'payment', 'order', 'buy', 'show', 'tell', 'want', 'need', 'have', 'has',
  'there', 'any', 'some', 'good', 'best', 'product', 'products', 'items', 'item', 'from', 'with', 'about', 'for', 'the', 'and', 'you'
]);

function matchCatalogProductsForAssistant(query: string, catalog: any[]): any[] {
  if (!Array.isArray(catalog) || catalog.length === 0) return [];
  const q = String(query || '').trim().toLowerCase();

  // Check for budget ceiling queries e.g. "under 1000", "৫০০ টাকার মধ্যে", "1000 এর নিচে"
  const bnDigitsMap: Record<string, string> = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
  const normalizedDigitsQ = q.replace(/[০-৯]/g, (d) => bnDigitsMap[d] || d);
  const maxPriceMatch = normalizedDigitsQ.match(/(?:under|below|within|max|নিচে|মধ্যে|কম|ভিতরে)\s*(?:৳|tk|bdt|টাকা)?\s*(\d{2,6})|(\d{2,6})\s*(?:৳|tk|bdt|টাকার?)?\s*(?:নিচে|মধ্যে|ভিতরে|কম|under|below)/i);
  const maxBudget = maxPriceMatch ? Number(maxPriceMatch[1] || maxPriceMatch[2]) : 0;

  // Common Banglish / Bengali -> English category aliases so voice transcription in Bangla matches English product names too
  const aliasPairs: [RegExp, string[]][] = [
    [/(স্মার্টওয়াচ|স্মার্ট ওয়াচ|ঘড়ি|watch)/i, ['watch', 'smartwatch', 'স্মার্টওয়াচ', 'ঘড়ি']],
    [/(ইয়ারবাড|হেডফোন|এয়ারপড|বাডস|earbud|airpod|headphone|tws|neckband|নেকব্যান্ড)/i, ['earbud', 'airpod', 'tws', 'headphone', 'neckband', 'ইয়ারবাড', 'হেডফোন']],
    [/(পাওয়ার ব্যাংক|পাওয়ারব্যাংক|চার্জার|ক্যাবল|power\s*bank|charger|adapter)/i, ['power bank', 'charger', 'cable', 'adapter', 'চার্জার']],
    [/(স্পিকার|সাউন্ড|speaker|bluetooth)/i, ['speaker', 'bluetooth', 'audio', 'স্পিকার']],
    [/(লাইট|ল্যাম্প|light|lamp|torch|মশা|mosquito)/i, ['light', 'lamp', 'led', 'লাইট', 'mosquito', 'মশা']],
    [/(কিচেন|রান্না|অয়েল|স্প্রে|ব্লেন্ডার|চপার|kitchen|oil|chopper|slicer)/i, ['kitchen', 'oil', 'chopper', 'slicer', 'blender', 'কিচেন']],
    [/(ফ্যান|fan|কুলার|cooler)/i, ['fan', 'cooler', 'ফ্যান']],
    [/(ট্রিমার|শেভার|trimmer|shaver)/i, ['trimmer', 'shaver', 'grooming', 'ট্রিমার']],
    [/(ব্যাগ|ব্যাকপ্যাক|bag|backpack)/i, ['bag', 'backpack', 'ব্যাগ']],
    [/(অফার|ফ্ল্যাশ|সেল|ডিসকাউন্ট|flash|deal|discount|promo)/i, ['flash', 'discount', 'deal']]
  ];

  const expandedTokens = new Set(
    normalizedDigitsQ
      .split(/[\s,?!।]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2 && !ASSISTANT_STOP_WORDS.has(t))
  );
  for (const [rx, terms] of aliasPairs) {
    if (rx.test(normalizedDigitsQ)) {
      terms.forEach((t) => expandedTokens.add(t));
    }
  }

  const scored = catalog.map((p: any) => {
    let score = 0;
    const title = String(p.title || '').toLowerCase();
    const titleBn = String(p.titleBn || '').toLowerCase();
    const category = String(p.category || '').toLowerCase();
    const categoryBn = String(p.categoryBn || '').toLowerCase();
    const brand = String(p.brand || '').toLowerCase();
    const desc = String(p.description || p.descriptionBn || '').toLowerCase();
    const tags = Array.isArray(p.tags) ? p.tags.join(' ').toLowerCase() : '';
    const price = Number(p.price) || 0;

    if (maxBudget > 0 && price > 0 && price <= maxBudget) score += 6;
    for (const tok of expandedTokens) {
      if (title.includes(tok) || titleBn.includes(tok)) score += 8;
      else if (category.includes(tok) || categoryBn.includes(tok) || brand.includes(tok)) score += 5;
      else if (tags.includes(tok) || desc.includes(tok)) score += 3;
    }
    if (/offer|discount|flash|অফার|ছাড়|সেরা|best|popular|trending|ভালো/i.test(q) && (p.isFlashSale || (Number(p.originalPrice) || 0) > price)) {
      score += 4;
    }
    if (/ফ্রি\s*ডেলিভারি|free\s*delivery|free\s*shipping/i.test(q) && (p.freeShipping || Number(p.price) >= 1500)) {
      score += 7;
    }
    if (Number(p.stock) > 0) score += 1;
    return { product: p, score, price };
  });

  const directHits = scored
    .filter((s) => s.score >= 3 && (maxBudget <= 0 || s.price <= maxBudget))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((s) => s.product);

  if (directHits.length > 0) return directHits;

  if (maxBudget > 0) {
    const budgetHits = catalog
      .filter((p: any) => Number(p.price) > 0 && Number(p.price) <= maxBudget)
      .sort((a: any, b: any) => (Number(b.soldCount || 0) - Number(a.soldCount || 0)))
      .slice(0, 4);
    if (budgetHits.length > 0) return budgetHits;
  }

  if (/(সব\s*পণ্য|সব\s*প্রোডাক্ট|প্রোডাক্ট\s*দেখাও|পণ্য\s*দেখাও|কি\s*কি\s*আছে|কি\s*পাওয়া\s*যায়|show\s*products|all\s*products|catalog|best\s*seller|top\s*product|দেখান|দেখাও)/i.test(q)) {
    return [...catalog]
      .sort((a, b) => (Number(b.soldCount || 0) - Number(a.soldCount || 0)) || ((b.isFlashSale ? 1 : 0) - (a.isFlashSale ? 1 : 0)))
      .slice(0, 4);
  }

  return [];
}

const assistantModelCooldownUntil = new Map<string, number>();
let lastAssistantErrors: Record<string, string> = {};

app.get('/api/shop-assistant/health', (_req, res) => {
  const now = Date.now();
  const cooldowns: Record<string, number> = {};
  for (const [k, v] of assistantModelCooldownUntil.entries()) {
    if (v > now) cooldowns[k] = Math.ceil((v - now) / 1000);
  }
  res.json({
    ok: true,
    hasKey: Boolean(process.env.GEMINI_API_KEY),
    cooldowns,
    lastAssistantErrors
  });
});

async function generateAssistantStructuredReply(params: {
  systemInstruction: string;
  contents: any[];
}): Promise<{ parsed: any; model: string } | null> {
  const candidateModels = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];
  const callStructured = async (modelName: string, timeoutMs = 6500) => {
    const response: any = await Promise.race([
      ttsAi.models.generateContent({
        model: modelName,
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              replyText: { type: Type.STRING },
              spokenText: { type: Type.STRING },
              matchedProductIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              quickFollowUps: {
                type: Type.ARRAY,
                items: { type: Type.STRING }
              },
              assistantAction: {
                type: Type.OBJECT,
                properties: {
                  type: {
                    type: Type.STRING,
                    enum: [
                      'none',
                      'add_to_cart',
                      'open_checkout',
                      'open_cart',
                      'open_product',
                      'open_tracking',
                      'open_all_products',
                      'open_reseller',
                      'open_spin',
                      'copy_coupon'
                    ]
                  },
                  productId: { type: Type.STRING },
                  quantity: { type: Type.NUMBER },
                  orderId: { type: Type.STRING },
                  couponCode: { type: Type.STRING }
                }
              }
            },
            required: ['replyText', 'spokenText', 'matchedProductIds']
          }
        }
      }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`assistant_timeout_${modelName}`)), timeoutMs))
    ]);
    const rawJsonText = String(response?.text || '').replace(/^```json\s*|```$/gi, '').trim();
    let parsed: any = null;
    if (rawJsonText) {
      try {
        parsed = JSON.parse(rawJsonText);
      } catch {
        const objMatch = rawJsonText.match(/\{[\s\S]*\}/);
        if (objMatch) {
          try {
            parsed = JSON.parse(objMatch[0]);
          } catch {}
        }
      }
    }
    return { parsed, rawJsonText };
  };

  for (const modelName of candidateModels) {
    const cooldownUntil = assistantModelCooldownUntil.get(modelName) || 0;
    if (Date.now() < cooldownUntil) continue;
    try {
      const { parsed, rawJsonText } = await callStructured(modelName);
      if (parsed && parsed.replyText) {
        delete lastAssistantErrors[modelName];
        return { parsed, model: modelName };
      }
      lastAssistantErrors[modelName] = `unparseable:${rawJsonText.slice(0, 140)}`;
    } catch (err: any) {
      const status = Number(err?.status || err?.code || 0);
      const msg = String(err?.message || err || '');
      lastAssistantErrors[modelName] = `${status}:${msg.slice(0, 220)}`;
      const isTransient503 = status === 503 || /503|UNAVAILABLE|high demand/i.test(msg);
      if (isTransient503) {
        // Immediate short backoff retry for transient 503 demand spike — never lock out the model
        await new Promise((r) => setTimeout(r, 350));
        try {
          const { parsed: retryParsed } = await callStructured(modelName, 7500);
          if (retryParsed && retryParsed.replyText) {
            delete lastAssistantErrors[modelName];
            return { parsed: retryParsed, model: modelName };
          }
        } catch (retry503Err: any) {
          lastAssistantErrors[`${modelName}:503retry`] = String(retry503Err?.message || '').slice(0, 180);
        }
      } else if (status === 429 || /429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
        const isDaily = /RequestsPerDay|PerDayPerProject/i.test(msg);
        assistantModelCooldownUntil.set(modelName, Date.now() + (isDaily ? 60 * 60_000 : 45_000));
      }
    }
  }

  // Secondary safety retry using gemini-3.5-flash-lite schema-free JSON (runs unless 429 cooldown active)
  const flashLiteCooldown = assistantModelCooldownUntil.get('gemini-3.5-flash-lite') || 0;
  if (Date.now() >= flashLiteCooldown) {
    try {
      await new Promise((r) => setTimeout(r, 250));
      const retryResp: any = await Promise.race([
        ttsAi.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: params.contents,
          config: {
            systemInstruction: `${params.systemInstruction}\nReturn valid JSON object with keys: replyText, spokenText, matchedProductIds (array of strings), quickFollowUps (array of strings), assistantAction ({type, productId, quantity, orderId, couponCode}).`,
            responseMimeType: 'application/json'
          }
        }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('assistant_retry_timeout')), 7500))
      ]);
      const rawTxt = String(retryResp?.text || '').replace(/^```json\s*|```$/gi, '').trim();
      const objMatch = rawTxt.match(/\{[\s\S]*\}/);
      const parsed = rawTxt ? JSON.parse(objMatch ? objMatch[0] : rawTxt) : null;
      if (parsed && parsed.replyText) {
        delete lastAssistantErrors['gemini-3.5-flash-lite'];
        return { parsed, model: 'gemini-3.5-flash-lite' };
      }
    } catch (retryErr: any) {
      lastAssistantErrors['gemini-3.5-flash-lite:retry'] = String(retryErr?.message || retryErr || '').slice(0, 220);
    }
  }
  return null;
}

// Gemini 3.5 Audio Transcription endpoint for universal Safari/Mobile/iFrame voice questions
app.post('/api/shop-assistant/transcribe', async (req, res) => {
  try {
    const { audioBase64, mimeType = 'audio/webm', lang = 'bn' } = req.body || {};
    const cleanB64 = String(audioBase64 || '').replace(/^data:audio\/[^;]+;base64,/i, '').trim();
    if (!cleanB64 || cleanB64.length < 120) {
      return res.status(400).json({ error: 'Audio data required' });
    }
    if (cleanB64.length > 7_000_000) {
      return res.status(413).json({ error: 'Audio clip too large' });
    }
    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({ error: 'GEMINI_API_KEY not configured' });
    }

    const safeMimeType = String(mimeType || 'audio/webm').split(';')[0].trim().toLowerCase() || 'audio/webm';
    const promptText =
      lang === 'en'
        ? 'Transcribe ONLY the real spoken human words in this audio for buyonebd.com support (English or Bengali). If the audio contains only silence, static, or no clear human voice, output strictly NO_SPEECH and nothing else. Never guess or invent sentences.'
        : 'এই অডিওতে মানুষ স্পষ্টভাবে যা বলেছেন শুধুমাত্র সেটিই লিখুন (বাংলা বা ইংরেজি)। অডিওতে কোনো মানুষের কথা না থাকলে বা শুধু নীরবতা/নয়েজ থাকলে শুধুমাত্র NO_SPEECH লিখুন, অনুমান করে বা বানিয়ে কোনো বাক্য লিখবেন না।';

    const cleanTranscript = (raw: string) => {
      const t = String(raw || '').replace(/^["'\s]+|["'\s]+$/g, '').trim();
      if (!t || /^(?:00:00|NO_SPEECH|__SILENCE__|silence|\[silence\]|\(silence\)|none|n\/a|\.+)$/i.test(t)) {
        return '';
      }
      return t;
    };

    // Primary: gemini-3.5-transcribe via v1beta Interactions API
    try {
      const interaction: any = await Promise.race([
        ttsAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: cleanB64,
              mime_type: safeMimeType
            },
            {
              type: 'text',
              text: promptText
            }
          ],
          store: false
        } as any),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('transcribe_timeout')), 12000))
      ]);
      const transcript = cleanTranscript(interaction?.output_text || '');
      if (transcript) {
        return res.json({ transcript, model: 'gemini-3.5-transcribe' });
      }
      // If model explicitly returned NO_SPEECH or empty, return empty cleanly
      const rawOut = String(interaction?.output_text || '').trim();
      if (/NO_SPEECH|SILENCE/i.test(rawOut)) {
        return res.json({ transcript: '', model: 'gemini-3.5-transcribe' });
      }
    } catch (err: any) {
      console.warn('[Transcribe] gemini-3.5-transcribe:', err?.message || err);
    }

    // Fallback: gemini-3.5-flash-lite multimodal transcription
    for (const modelName of ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']) {
      try {
        const resp: any = await Promise.race([
          ttsAi.models.generateContent({
            model: modelName,
            contents: {
              parts: [
                { inlineData: { mimeType: safeMimeType, data: cleanB64 } },
                { text: promptText }
              ]
            }
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('transcribe_fallback_timeout')), 10000))
        ]);
        const transcript = cleanTranscript(resp?.text || '');
        return res.json({ transcript, model: modelName });
      } catch (err: any) {
        console.warn(`[Transcribe] ${modelName}:`, err?.message || err);
      }
    }

    return res.json({ transcript: '', model: 'empty' });
  } catch (err: any) {
    console.warn('[Transcribe] Safe recovery:', err?.message || err);
    return res.json({ transcript: '', model: 'empty' });
  }
});

// Live Shop Assistant AI Endpoint (Connected Gemini + Full buyonebd.com Training + Inline Crystal-Clear Voice)
app.post('/api/shop-assistant/ask', async (req, res) => {
  try {
    const {
      message,
      history = [],
      lang = 'bn',
      catalogSummary,
      storeConfig,
      cartSummary,
      customerPhone,
      currentProductId,
      includeAudio = false,
      voice = 'Kore',
      voiceStyle
    } = req.body || {};

    const cleanQuery = String(message || '').trim();
    if (!cleanQuery) {
      return res.status(400).json({ error: 'Message is required' });
    }

    const saved = loadStoreData() || {};
    const liveSettings = saved?.settings || {};
    const storeName = liveSettings.storeName || storeConfig?.storeName || 'BuyOne BD';
    const hotline = liveSettings.hotline || storeConfig?.hotline || '+8801917942662';
    const deliveryFees = liveSettings.deliveryFees || storeConfig?.deliveryFees || { dhakaInside: 80, dhakaSub: 100, dhakaOutside: 130 };
    const dhakaInside = Number(deliveryFees.dhakaInside ?? 80);
    const dhakaSub = Number(deliveryFees.dhakaSub ?? 100);
    const dhakaOutside = Number(deliveryFees.dhakaOutside ?? 130);
    const freeShipCfg = liveSettings.organicMarketing?.freeShippingBar || storeConfig?.freeShippingBar;
    const promoPopupCfg = liveSettings.organicMarketing?.promoPopup || storeConfig?.promoPopup;
    const activeCoupons = Array.isArray(liveSettings.promoCoupons || storeConfig?.promoCoupons)
      ? (liveSettings.promoCoupons || storeConfig?.promoCoupons).filter((c: any) => c && c.active !== false)
      : [];

    const visibleSavedProducts = getVisibleCatalogProducts(saved);
    const fullCatalog =
      visibleSavedProducts.length > 0
        ? visibleSavedProducts
        : Array.isArray(catalogSummary)
        ? catalogSummary
        : [];

    const toProductCard = (p: any) => ({
      id: String(p.id),
      title: String(p.title || ''),
      titleBn: String(p.titleBn || p.title || ''),
      price: Number(p.price) || 0,
      originalPrice: Number(p.originalPrice) || undefined,
      stock: Number(p.stock ?? 0),
      image: Array.isArray(p.images) ? p.images[0] : p.image || '',
      category: String(p.category || ''),
      categoryBn: String(p.categoryBn || p.category || ''),
      freeShipping: Boolean(p.freeShipping)
    });

    const currentContextProduct = currentProductId
      ? fullCatalog.find((p: any) => String(p.id) === String(currentProductId))
      : null;

    const primaryPromoCoupon = promoPopupCfg?.couponCode
      ? {
          code: String(promoPopupCfg.couponCode).trim().toUpperCase(),
          discountTextBn: `৳${promoPopupCfg.discountAmount || 100} তাৎক্ষণিক ডিসকাউন্ট`,
          discountTextEn: `৳${promoPopupCfg.discountAmount || 100} Instant Discount`,
          minOrder: Number(promoPopupCfg.minOrder || 0)
        }
      : activeCoupons[0]
      ? {
          code: String(activeCoupons[0].code).trim().toUpperCase(),
          discountTextBn:
            activeCoupons[0].discountType === 'free_shipping'
              ? 'ফ্রি ডেলিভারি কুপন'
              : activeCoupons[0].discountType === 'percent'
              ? `${activeCoupons[0].value}% স্পেশাল ছাড়`
              : `৳${activeCoupons[0].value} ডিসকাউন্ট`,
          discountTextEn:
            activeCoupons[0].discountType === 'free_shipping'
              ? 'Free Shipping Coupon'
              : activeCoupons[0].discountType === 'percent'
              ? `${activeCoupons[0].value}% OFF`
              : `৳${activeCoupons[0].value} OFF`,
          minOrder: Number(activeCoupons[0].minOrder || 0)
        }
      : {
          code: 'WELCOME100',
          discountTextBn: '৳১০০ তাৎক্ষণিক ডিসকাউন্ট',
          discountTextEn: '৳100 Instant Discount',
          minOrder: 0
        };

    // Order Tracking detection (Order ID BD-xxx or phone match when tracking requested)
    const orderStatusLabels: Record<string, { bn: string; en: string }> = {
      pending: { bn: 'অপেক্ষমাণ (Pending)', en: 'Pending Verification' },
      ai_confirmed: { bn: 'কনফার্ম হয়েছে (Confirmed)', en: 'Confirmed' },
      processing: { bn: 'প্যাকেজিং চলছে (Processing)', en: 'Processing' },
      shipped: { bn: 'কুরিয়ারে পাঠানো হয়েছে (Shipped)', en: 'Shipped' },
      delivered: { bn: 'ডেলিভারি সম্পন্ন (Delivered)', en: 'Delivered' },
      cancelled: { bn: 'বাতিল হয়েছে (Cancelled)', en: 'Cancelled' },
      on_hold: { bn: 'হোল্ডে রয়েছে (On Hold)', en: 'On Hold' }
    };

    const orderIdMatch = cleanQuery.match(/\b(BD-\d{3,10})\b/i);
    const phoneInQueryMatch = cleanQuery.match(/(?:\+?88)?(01[3-9]\d{8,9})/);
    const isOrderTrackIntent = /(অর্ডার\s*ট্র্যাক|অর্ডার\s*অবস্থা|অর্ডার\s*কোথায়|আমার\s*অর্ডার|অর্ডার\s*স্ট্যাটাস|track\s*order|order\s*status|where\s*is\s*my\s*order|tracking)/i.test(cleanQuery) || Boolean(orderIdMatch);
    let matchedOrderOut: any = null;
    if (isOrderTrackIntent && Array.isArray(saved.orders)) {
      const targetOrderId = orderIdMatch ? orderIdMatch[1].toUpperCase() : '';
      const targetPhoneRaw = phoneInQueryMatch ? phoneInQueryMatch[1] : String(customerPhone || '').trim();
      const targetDigits = targetPhoneRaw.replace(/[^0-9]/g, '').replace(/^88(?=01)/, '');
      let foundOrd: any = null;
      if (targetOrderId) {
        foundOrd = saved.orders.find((o: any) => String(o?.id || '').toUpperCase() === targetOrderId);
      } else if (targetDigits.length >= 10) {
        foundOrd = saved.orders.find((o: any) => {
          const oDigits = String(o?.customer?.phone || '').replace(/[^0-9]/g, '').replace(/^88(?=01)/, '');
          return oDigits.length >= 10 && (oDigits === targetDigits || oDigits.slice(-10) === targetDigits.slice(-10));
        });
      }
      if (foundOrd) {
        const stKey = String(foundOrd.status || 'pending');
        const stLabel = orderStatusLabels[stKey] || { bn: stKey, en: stKey };
        const itemsList = Array.isArray(foundOrd.items) ? foundOrd.items : [];
        const itemsSummary = itemsList
          .slice(0, 2)
          .map((it: any) => `${it.productTitleBn || it.productTitle || it.title || it.product?.title || 'Item'} ×${it.quantity || 1}`)
          .join(', ');
        matchedOrderOut = {
          id: String(foundOrd.id),
          status: stKey,
          statusLabelBn: stLabel.bn,
          statusLabelEn: stLabel.en,
          total: Number(foundOrd.pricing?.total ?? foundOrd.total ?? 0),
          itemsSummary: itemsSummary || 'BuyOne BD Order',
          courierProvider: foundOrd.courier?.provider ? String(foundOrd.courier.provider) : undefined,
          trackingCode: foundOrd.courier?.consignmentId
            ? String(foundOrd.courier.consignmentId)
            : foundOrd.courier?.trackingCode
            ? String(foundOrd.courier.trackingCode)
            : undefined,
          createdAt: foundOrd.createdAt
        };
      }
    }

    const asksCurrentProduct = Boolean(
      currentContextProduct &&
        /(এই\s*পণ্য|এই\s*প্রোডাক্ট|এটা|এটার|এইটার|this\s*product|this\s*item|details|features|দাম\s*কত)/i.test(cleanQuery)
    );

    const deterministicRaw = matchCatalogProductsForAssistant(cleanQuery, fullCatalog);
    const deterministicProducts =
      deterministicRaw.length > 0
        ? deterministicRaw
        : asksCurrentProduct && currentContextProduct
        ? [currentContextProduct]
        : [];

    const asksDiscountCoupon = /discount|coupon|offer|promo|off|ছাড়|ডিসকাউন্ট|কুপন|অফার/i.test(cleanQuery);

    const buildLocalShopAssistantReply = () => {
      const q = cleanQuery.toLowerCase();
      const askEn = lang === 'en' && !/[\u0980-\u09FF]/.test(cleanQuery);
      const promoLineBn = primaryPromoCoupon
        ? ` এখন "${primaryPromoCoupon.code}" কোড ব্যবহার করলে ${primaryPromoCoupon.discountTextBn} পাবেন!`
        : '';
      const promoLineEn = primaryPromoCoupon
        ? ` Use code "${primaryPromoCoupon.code}" at checkout for ${primaryPromoCoupon.discountTextEn}!`
        : '';

      if (isOrderTrackIntent) {
        if (matchedOrderOut) {
          const courierNoteBn = matchedOrderOut.trackingCode
            ? ` (${matchedOrderOut.courierProvider || 'Courier'}: ${matchedOrderOut.trackingCode})`
            : '';
          const courierNoteEn = matchedOrderOut.trackingCode
            ? ` (${matchedOrderOut.courierProvider || 'Courier'}: ${matchedOrderOut.trackingCode})`
            : '';
          return {
            replyText: askEn
              ? `Order #${matchedOrderOut.id} status is "${matchedOrderOut.statusLabelEn}" (Total: ৳${matchedOrderOut.total.toLocaleString()}).${courierNoteEn}`
              : `আপনার অর্ডার #${matchedOrderOut.id}-এর বর্তমান অবস্থা: ${matchedOrderOut.statusLabelBn}। মোট বিল: ৳${matchedOrderOut.total.toLocaleString()}।${courierNoteBn}`,
            spokenText: askEn
              ? `Your order ${matchedOrderOut.id} is currently ${matchedOrderOut.statusLabelEn}, for a total of ${matchedOrderOut.total} taka.`
              : `আপনার অর্ডার ${matchedOrderOut.id} বর্তমানে ${matchedOrderOut.statusLabelBn} অবস্থায় আছে। মোট মূল্য ${matchedOrderOut.total} টাকা।`,
            recommendedProducts: [],
            matchedOrder: matchedOrderOut,
            quickFollowUps: askEn
              ? ['Show top products', 'Delivery charges?', 'Any discount code?']
              : ['আজকের সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?']
          };
        }
        return {
          replyText: askEn
            ? `Please share your Order ID (e.g. BD-1042) or 11-digit phone number so I can check your live order status right away!`
            : `আপনার অর্ডার ট্র্যাক করতে অনুগ্রহ করে অর্ডার আইডি (যেমন: BD-1042) অথবা অর্ডার করার মোবাইল নম্বরটি লিখুন বা বলুন — আমি এখনই লাইভ স্ট্যাটাস দেখিয়ে দিচ্ছি!`,
          spokenText: askEn
            ? `Please tell me your order ID or mobile number so I can check your live order status right away.`
            : `আপনার অর্ডার নম্বর অথবা মোবাইল নম্বরটি বলুন, আমি এক্ষুনি অর্ডারের বর্তমান অবস্থা জানিয়ে দিচ্ছি।`,
          recommendedProducts: [],
          quickFollowUps: askEn
            ? ['Show top products', 'Delivery charges?']
            : ['ডেলিভারি চার্জ কত?', 'আজকের সেরা প্রোডাক্ট দেখাও']
        };
      }

      if (/delivery|charge|shipping|courier|ডেলিভারি|চার্জ|কুরিয়ার|ভাড়া|খরচ/i.test(q) && deterministicProducts.length === 0) {
        const freeNoteBn = freeShipCfg?.enabled && freeShipCfg?.thresholdBdt
          ? ` আর ৳${freeShipCfg.thresholdBdt} বা তার বেশি অর্ডারে ডেলিভারি একদম ফ্রি!`
          : '';
        const freeNoteEn = freeShipCfg?.enabled && freeShipCfg?.thresholdBdt
          ? ` Orders of ৳${freeShipCfg.thresholdBdt}+ get FREE delivery!`
          : '';
        return {
          replyText: askEn
            ? `At BuyOne BD, Dhaka City delivery is ৳${dhakaInside} (24-48h), Sub-Dhaka is ৳${dhakaSub}, and Outside Dhaka is ৳${dhakaOutside} (48-72h) via Steadfast & Pathao Cash on Delivery.${freeNoteEn}`
            : `BuyOne BD-এ ডেলিভারি চার্জ: ঢাকা সিটির ভেতরে ৳${dhakaInside} (২৪-৪৮ ঘণ্টা), সাব-ঢাকা ৳${dhakaSub} এবং ঢাকার বাইরে সারাদেশে ৳${dhakaOutside} (৪৮-৭২ ঘণ্টা)।${freeNoteBn} পণ্য হাতে পেয়ে চেক করে পেমেন্ট করতে পারবেন!`,
          spokenText: askEn
            ? `Our delivery charge is ${dhakaInside} taka inside Dhaka City, ${dhakaSub} taka for Sub-Dhaka, and ${dhakaOutside} taka outside Dhaka across all 64 districts with Cash on Delivery.`
            : `আমাদের ডেলিভারি চার্জ ঢাকা সিটির ভেতরে ${dhakaInside} টাকা, সাব-ঢাকায় ${dhakaSub} টাকা এবং ঢাকার বাইরে সারাদেশে মাত্র ${dhakaOutside} টাকা। আপনি পণ্য হাতে পেয়ে চেক করে তারপর টাকা পরিশোধ করতে পারবেন।`,
          recommendedProducts: [],
          quickFollowUps: askEn
            ? ['Show top products', 'Discount offers?', 'Track my order']
            : ['সেরা প্রোডাক্ট দেখাও', 'ডিসকাউন্ট কোড কী?', 'অর্ডার ট্র্যাক করুন']
        };
      }

      if (/স্পিন|spin|চাকা|wheel|পুরস্কার/i.test(q)) {
        return {
          replyText: askEn
            ? `Sure! Opening the Spin-to-Win Wheel on BuyOne BD right now — spin to win instant discounts and bonus rewards!`
            : `অবশ্যই! আমি এখনই BuyOne BD-এর স্পিন হুইল ওপেন করে দিচ্ছি — ঘুরে দেখে তাৎক্ষণিক ডিসকাউন্ট ও বোনাস জিতে নিন!`,
          spokenText: askEn
            ? `Opening the Spin to Win reward wheel on BuyOne BD right now. Good luck!`
            : `অবশ্যই! আপনার জন্য বাইওয়ান বিডি এর স্পিন হুইল ওপেন করে দিচ্ছি, ডিসকাউন্ট জিতে নিন!`,
          recommendedProducts: [],
          assistantAction: { type: 'open_spin' },
          quickFollowUps: askEn
            ? ['Show top products', 'Delivery charges?', 'Open my cart']
            : ['সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?']
        };
      }

      if (/রিসেলার|reseller|wholesale|হোলসেল|পাইকারি|ব্যবসা/i.test(q)) {
        return {
          replyText: askEn
            ? `Opening our Reseller & Wholesale B2B portal! You can sell buyonebd.com products at your own profit margin and withdraw commissions via bKash or Nagad.`
            : `আমাদের রিসেলার ও হোলসেল পোর্টাল ওপেন করে দিচ্ছি! আপনি buyonebd.com-এর পণ্য নিজের লাভে বিক্রি করে বিকাশ বা নগদে সরাসরি আয় করতে পারবেন।`,
          spokenText: askEn
            ? `I am opening the buyonebd.com Reseller and Wholesale portal for you right now.`
            : `অবশ্যই! আমি এখনই বাইওয়ান বিডি ডট কম এর রিসেলার ও হোলসেল পোর্টাল ওপেন করে দিচ্ছি।`,
          recommendedProducts: [],
          assistantAction: { type: 'open_reseller' },
          quickFollowUps: askEn
            ? ['Show top products', 'Delivery charges?']
            : ['সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?']
        };
      }

      if (/(কার্ট\s*দেখা|কার্টে\s*কি|কার্টে\s*কত|open\s*cart|view\s*cart|my\s*cart)/i.test(q)) {
        const cartSubtotalVal = Number(cartSummary?.subtotal || 0);
        const cartCountVal = Number(cartSummary?.itemCount || 0);
        return {
          replyText: askEn
            ? cartCountVal > 0
              ? `Your cart currently has ${cartCountVal} item(s) totaling ৳${cartSubtotalVal}. Opening your cart right now so you can checkout!`
              : `Your shopping cart is currently empty. Tell me what product you'd like to add!`
            : cartCountVal > 0
            ? `আপনার কার্টে বর্তমানে ${cartCountVal}টি পণ্য রয়েছে, মোট বিল ৳${cartSubtotalVal}। আমি এখনই কার্ট ওপেন করে দিচ্ছি!`
            : `আপনার কার্ট এখন খালি রয়েছে। কোন পণ্যটি দেখতে বা কার্টে যোগ করতে চান আমাকে বলুন!`,
          spokenText: askEn
            ? cartCountVal > 0
              ? `You have ${cartCountVal} items in your cart totaling ${cartSubtotalVal} taka. Opening your cart right now.`
              : `Your shopping cart is currently empty. Tell me which product you are looking for.`
            : cartCountVal > 0
            ? `আপনার কার্টে ${cartCountVal} টি পণ্য আছে যার মোট মূল্য ${cartSubtotalVal} টাকা। আমি কার্টটি খুলে দিচ্ছি।`
            : `আপনার কার্টটি এখন খালি আছে, আপনি কোন পণ্যটি দেখতে চান আমাকে বলুন।`,
          recommendedProducts: [],
          assistantAction: cartCountVal > 0 ? { type: 'open_cart' } : undefined,
          quickFollowUps: askEn
            ? ['Show top products', 'Any discount code?']
            : ['আজকের সেরা প্রোডাক্ট দেখাও', 'ডিসকাউন্ট কোড আছে?']
        };
      }

      const asksWarrantyReturn = /return|replace|warranty|guarantee|exchange|রিটার্ন|রিপ্লেস|ওয়ারেন্টি|গ্যারান্টি|নষ্ট|ফেরত/i.test(q);
      if (asksWarrantyReturn && deterministicProducts.length === 0) {
        return {
          replyText: askEn
            ? `At buyonebd.com, every order comes with a hassle-free 7-day easy replacement & return guarantee if any item arrives defective, damaged, or wrong. Plus, you can open & check your parcel in front of the delivery rider before paying!`
            : `buyonebd.com-এ প্রতিটি পণ্যে রয়েছে ৭ দিনের সহজ রিপ্লেসমেন্ট ও রিটার্ন গ্যারান্টি। কোনো পণ্য নষ্ট বা ভুল পেলে খুব সহজেই পরিবর্তন বা রিটার্ন করতে পারবেন। পাশাপাশি ডেলিভারি ম্যানের সামনে পার্সেল খুলে চেক করে পেমেন্ট করার সুবিধাও রয়েছে!`,
          spokenText: askEn
            ? `At buyonebd.com, we offer a 7-day easy replacement and return guarantee if any item arrives defective or mismatched, and you can inspect your parcel before paying.`
            : `বাইওয়ান বিডি ডট কমে প্রতিটি পণ্যে থাকছে সাত দিনের সহজ রিপ্লেসমেন্ট ও রিটার্ন গ্যারান্টি। ডেলিভারি ম্যানের সামনে পণ্য চেক করে তারপর টাকা পরিশোধ করতে পারবেন।`,
          recommendedProducts: [],
          quickFollowUps: askEn
            ? ['Show top products', 'Delivery charges?', 'Any discount code?']
            : ['সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?', 'ডিসকাউন্ট কোড আছে?']
        };
      }

      if (/(bkash|nagad|rocket|বিকাশ|নগদ|রকেট|payment|পেমেন্ট|cash\s*on|ক্যাশ\s*অন)/i.test(q) && deterministicProducts.length === 0) {
        return {
          replyText: askEn
            ? `At buyonebd.com, you can pay 100% Cash on Delivery across all 64 districts after checking your parcel, OR pay digitally via bKash, Nagad, and Rocket!`
            : `buyonebd.com-এ সারা বাংলাদেশে ১০০% ক্যাশ অন ডেলিভারিতে পণ্য হাতে পেয়ে চেক করে পেমেন্ট করতে পারবেন, পাশাপাশি বিকাশ, নগদ ও রকেটেও পেমেন্ট করা যায়!`,
          spokenText: askEn
            ? `You can pay Cash on Delivery nationwide after checking your parcel, or use bKash, Nagad, and Rocket.`
            : `আপনি সারা বাংলাদেশে ক্যাশ অন ডেলিভারিতে পণ্য চেক করে পেমেন্ট করতে পারবেন, অথবা বিকাশ, নগদ ও রকেটেও পেমেন্ট করতে পারবেন।`,
          recommendedProducts: [],
          quickFollowUps: askEn
            ? ['Show top products', 'Delivery charges?']
            : ['সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?']
        };
      }

      if (deterministicProducts.length > 0) {
        const listBn = deterministicProducts
          .map((p: any, i: number) => `${i + 1}. ${p.titleBn || p.title} — ৳${p.price}${p.stock > 0 ? ' (স্টকে আছে)' : ' (স্টক শেষ)'}`)
          .join('\n');
        const listEn = deterministicProducts
          .map((p: any, i: number) => `${i + 1}. ${p.title} — ৳${p.price}${p.stock > 0 ? ' (In Stock)' : ' (Out of Stock)'}`)
          .join('\n');
        const topProd = deterministicProducts[0];
        const wantsAddToCart = /কার্টে\s*যোগ|কার্টে\s*রাখ|add\s*to\s*cart/i.test(q);
        const wantsCheckout = /এখনই\s*অর্ডার|অর্ডার\s*করতে|অর্ডার\s*দাও|buy\s*now|order\s*now/i.test(q);
        const fallbackAction = wantsAddToCart
          ? { type: 'add_to_cart', productId: String(topProd.id), quantity: 1 }
          : wantsCheckout
          ? { type: 'open_checkout', productId: String(topProd.id) }
          : undefined;
        const warrantyPrefixEn = asksWarrantyReturn ? `Every buyonebd.com product has a 7-day replacement & return guarantee! ` : '';
        const warrantyPrefixBn = asksWarrantyReturn ? `buyonebd.com-এ প্রতিটি পণ্যে ৭ দিনের সহজ রিপ্লেসমেন্ট গ্যারান্টি রয়েছে। ` : '';
        return {
          replyText: askEn
            ? `${warrantyPrefixEn}Here are great matching products from buyonebd.com:\n${listEn}\nDelivery is ৳${dhakaInside} inside Dhaka and ৳${dhakaOutside} nationwide.${promoLineEn}`
            : `${warrantyPrefixBn}buyonebd.com থেকে আপনার পছন্দের পণ্যগুলো নিচে দেখানো হলো:\n${listBn}\nসারা দেশে ক্যাশ অন ডেলিভারি সুবিধা রয়েছে (ঢাকা ৳${dhakaInside}, বাইরে ৳${dhakaOutside})।${promoLineBn}`,
          spokenText: askEn
            ? `${warrantyPrefixEn}I found ${deterministicProducts.length} great products for you, starting with ${topProd.title} at ${topProd.price} taka.`
            : `${warrantyPrefixBn}আপনার জন্য বাইওয়ান বিডি ডট কম থেকে চমৎকার প্রোডাক্ট বের করেছি। যেমন ${topProd.titleBn || topProd.title} এর দাম ${topProd.price} টাকা।`,
          recommendedProducts: deterministicProducts.map(toProductCard),
          matchedCoupon: asksDiscountCoupon ? primaryPromoCoupon : undefined,
          assistantAction: fallbackAction,
          quickFollowUps: askEn
            ? ['Delivery charges?', 'Any discount code?', 'Cash on delivery available?']
            : ['ডেলিভারি চার্জ কত?', 'কোনো ডিসকাউন্ট কোড আছে?', 'সেরা অফারের পণ্য দেখাও']
        };
      }

      if (asksDiscountCoupon) {
        return {
          replyText: askEn
            ? `Great news!${promoLineEn} Tap Copy below to apply the promo code directly at 1-click checkout!`
            : `দারুণ খবর!${promoLineBn} নিচের কার্ড থেকে কোডটি কপি করে চেকআউটে বসালেই সাথে সাথে ডিসকাউন্ট পাবেন!`,
          spokenText: askEn
            ? `Yes!${promoLineEn} I have placed your active promo coupon card on the screen right now.`
            : `জি অবশ্যই!${promoLineBn} আমি স্ক্রিনে আপনার জন্য কুপন কার্ড দিয়েছি, এক ক্লিকে কপি করে ব্যবহার করতে পারবেন।`,
          recommendedProducts: fullCatalog.slice(0, 3).map(toProductCard),
          matchedCoupon: primaryPromoCoupon,
          quickFollowUps: askEn
            ? ['Show top products', 'Delivery charges?', 'Cash on delivery?']
            : ['আজকের সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?']
        };
      }

      if (/(সালাম|হ্যালো|হাই|কেমন|পরিচয়|hello|hi|hey|who are you)/i.test(q)) {
        return {
          replyText: askEn
            ? `Hello! I am the Shop Assistant from buyonebd.com, how can I help you? Ask me about any product, price, delivery charges, order tracking, or offers!`
            : `আমি buyonebd.com এর শপ অ্যাসিস্ট্যান্ট বলছি, আপনাকে কীভাবে সাহায্য করতে পারি? যেকোনো পণ্যের দাম, ডেলিভারি চার্জ, অর্ডার ট্র্যাকিং বা অফার সম্পর্কে জিজ্ঞাসা করতে পারেন!`,
          spokenText: askEn
            ? `Hello! I am the Shop Assistant from buyonebd.com, how can I help you today?`
            : `আমি বাইওয়ান বিডি ডট কম এর শপ অ্যাসিস্ট্যান্ট বলছি, আপনাকে কীভাবে সাহায্য করতে পারি?`,
          recommendedProducts: [],
          quickFollowUps: askEn
            ? ['Show top products', 'Delivery charges?', 'Any discount code?']
            : ['আজকের সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?', 'কোনো ডিসকাউন্ট আছে?']
        };
      }

      return {
        replyText: askEn
          ? `I'm the buyonebd.com Shop Assistant! Tell me which product you're looking for, ask about delivery charges (৳${dhakaInside} Dhaka / ৳${dhakaOutside} Outside), or check today's deals. Hotline: ${hotline}.`
          : `আমি buyonebd.com এর শপ অ্যাসিস্ট্যান্ট বলছি! আপনি কোন ধরনের পণ্য খুঁজছেন বলুন — আমি সাথে সাথেই দামসহ দেখিয়ে দেব। ঢাকায় ডেলিভারি ৳${dhakaInside} এবং সারাদেশে ৳${dhakaOutside}। হটলাইন: ${hotline}।`,
        spokenText: askEn
          ? `I am the Shop Assistant from buyonebd.com! Please tell me which product you would like to see, or ask about our delivery charges and discounts.`
          : `আমি বাইওয়ান বিডি ডট কম এর শপ অ্যাসিস্ট্যান্ট বলছি! আপনি কোন প্রোডাক্টটি খুঁজছেন বলুন, আমি দামসহ সরাসরি দেখিয়ে দিচ্ছি।`,
        recommendedProducts: deterministicProducts.map(toProductCard),
        quickFollowUps: askEn
          ? ['Show top products', 'Delivery charges?', 'Any discount?']
          : ['সেরা প্রোডাক্ট দেখাও', 'ডেলিভারি চার্জ কত?', 'ডিসকাউন্ট অফার']
      };
    };

    const maybeSynthesizeInlineAudio = async (spoken: string, targetLang: 'bn' | 'en') => {
      if (!includeAudio || !spoken.trim()) return null;
      try {
        const ttsRes = await Promise.race([
          synthesizeHumanVoiceAudio({
            text: spoken,
            voice: String(voice || 'Aoede'),
            style: typeof voiceStyle === 'string' ? voiceStyle : undefined,
            lang: targetLang
          }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 6500))
        ]);
        return ttsRes?.audioUrl || null;
      } catch {
        return null;
      }
    };

    if (matchedOrderOut || !process.env.GEMINI_API_KEY) {
      const localPayload = buildLocalShopAssistantReply();
      const targetLang: 'bn' | 'en' = lang === 'en' && !/[\u0980-\u09FF]/.test(localPayload.spokenText || '') ? 'en' : 'bn';
      const audioUrl = await maybeSynthesizeInlineAudio(localPayload.spokenText || localPayload.replyText, targetLang);
      return res.json({
        ...localPayload,
        audioUrl,
        mode: matchedOrderOut ? 'order_tracker_live' : 'smart_catalog_local'
      });
    }

    const catalogLines = fullCatalog
      .slice(0, 100)
      .map((p: any) => {
        const desc = String(p.descriptionBn || p.description || '').replace(/\s+/g, ' ').slice(0, 120);
        return `ID:${p.id} | EN:${p.title} | BN:${p.titleBn || p.title} | Cat:${p.categoryBn || p.category || ''} | Price:৳${p.price}${p.originalPrice ? ` (was ৳${p.originalPrice})` : ''} | Stock:${p.stock ?? 0}${p.freeShipping ? ' | FreeShip' : ''}${p.isFlashSale ? ' | FlashSale' : ''}${desc ? ` | Info:${desc}` : ''}`;
      })
      .join('\n');

    const categoryNames = Array.from(
      new Set(
        fullCatalog
          .map((p: any) => String(p.categoryBn || p.category || '').trim())
          .filter(Boolean)
      )
    ).slice(0, 25);

    const paymentCfg = liveSettings.paymentSettings || {};
    const mfsNumbersLine = [
      paymentCfg.bkashMerchant ? `bKash: ${paymentCfg.bkashMerchant}` : '',
      paymentCfg.nagadMerchant ? `Nagad: ${paymentCfg.nagadMerchant}` : '',
      paymentCfg.rocketMerchant ? `Rocket: ${paymentCfg.rocketMerchant}` : ''
    ].filter(Boolean).join(', ');

    const keywordFaqLines = Array.isArray(liveSettings.aiKeywordRules)
      ? liveSettings.aiKeywordRules
          .filter((r: any) => r && r.active !== false && r.keyword && (r.replyBn || r.replyEn))
          .slice(0, 20)
          .map((r: any) => `- If asked about "${r.keyword}": ${r.replyBn || r.replyEn}`)
          .join('\n')
      : '';

    let customerOrderContextLine = '';
    if (customerPhone && Array.isArray(saved.orders)) {
      const targetDigits = String(customerPhone).replace(/[^0-9]/g, '').replace(/^88(?=01)/, '');
      if (targetDigits.length >= 10) {
        const myOrders = saved.orders
          .filter((o: any) => {
            const d = String(o?.customer?.phone || '').replace(/[^0-9]/g, '').replace(/^88(?=01)/, '');
            return d.length >= 10 && (d === targetDigits || d.slice(-10) === targetDigits.slice(-10));
          })
          .slice(0, 3);
        if (myOrders.length > 0) {
          customerOrderContextLine = `\nLogged-in Customer Recent Orders: ${myOrders.map((o: any) => `#${o.id} (${o.status}, ৳${o.total || o.pricing?.total || 0})`).join('; ')}`;
        }
      }
    }

    const currentProdLine = currentContextProduct
      ? `\nCurrently Viewed Product by Customer: ID:${currentContextProduct.id} | ${currentContextProduct.titleBn || currentContextProduct.title} | Price:৳${currentContextProduct.price} | Stock:${currentContextProduct.stock ?? 0}`
      : '';

    const cartItemsArr = Array.isArray(cartSummary?.items) ? cartSummary.items : [];
    const cartSummaryLine =
      cartItemsArr.length > 0
        ? `\nCustomer's Live Cart (${cartItemsArr.length} item types, Subtotal ৳${Number(cartSummary?.subtotal || 0)}): ${cartItemsArr
            .slice(0, 6)
            .map((ci: any) => `${ci.title || 'Item'} ×${ci.quantity || 1} (৳${ci.unitPrice || 0})`)
            .join(', ')}`
        : `\nCustomer's Live Cart: Empty (0 items)`;

    const couponSummary = [
      promoPopupCfg?.couponCode
        ? `Welcome Offer Code "${promoPopupCfg.couponCode}" = ৳${promoPopupCfg.discountAmount || 100} OFF${promoPopupCfg.minOrder ? ` (min order ৳${promoPopupCfg.minOrder})` : ''}`
        : '',
      ...activeCoupons.map((c: any) => `Code "${c.code}": ${c.discountType === 'free_shipping' ? 'Free Shipping' : c.discountType === 'percent' ? `${c.value}% OFF` : `৳${c.value} OFF`} (min ৳${c.minOrder || 0})`)
    ].filter(Boolean).join('; ');

    const agentPersonaName = liveSettings.aiCallSettings?.agentName || 'সুমনা (Sumana)';
    const systemInstruction = `You are "${agentPersonaName}", the dedicated, super-smart, warm Bangladeshi female AI Shop Assistant ("শপ অ্যাসিস্ট্যান্ট") for buyonebd.com (${storeName}) in Dhaka, Bangladesh.
Your warm introduction is: "আমি buyonebd.com এর শপ অ্যাসিস্ট্যান্ট বলছি, আপনাকে কীভাবে সাহায্য করতে পারি?"

Core Conversation & Action Abilities ("Listen to Everything, Answer Everything & Do Everything"):
- ALWAYS answer ANY question the customer asks — specific products, prices in ৳, stock, comparisons ("কোনটা ভালো?"), how-to-use & care instructions, gift ideas, budget filtering, live cart total & free shipping status, nationwide delivery fees/times, Cash on Delivery unboxing policy, bKash/Nagad/Rocket MFS, 7-day easy replacement/return warranty, Reseller/Wholesale B2B, Spin-to-Win rewards, order tracking, coupons, weather/greeting/casual conversation, general knowledge, advice, OR follow-up questions — with genuine intelligence and natural Bangladeshi warmth!
- When the customer asks you to DO an action (add something to cart, checkout/order now, open cart, view a product, browse all products, track an order, open reseller portal, spin the wheel, or apply a coupon), perform it via "assistantAction" AND confirm warmly!
- Language: If the customer speaks or writes in Bengali or Banglish (e.g., "dam koto", "order korbo", "kemon achen"), reply in warm, crystal-clear polite Dhaka Bengali ("আপনি" সহ সহজ বাংলা). If the customer writes/speaks full English (e.g., "Tell me about...", "What is the price..."), reply strictly in warm, crisp conversational English.
- NEVER refuse a polite question, NEVER claim you cannot answer general questions, and NEVER say you are a robot or expose admin links/secrets.
- If a product isn't found by exact name, suggest the closest relevant products from the catalog AND still answer the user's underlying question helpfully.

Complete Training Knowledge Base for buyonebd.com (${storeName}):
- Website & Brand: https://m.buyonebd.com — Trusted Bangladesh online store for gadgets, electronics, kitchen & home solutions, lifestyle accessories, and everyday essentials.
- Hotline & WhatsApp: ${hotline}${liveSettings.whatsappNumber ? ` | WhatsApp: ${liveSettings.whatsappNumber}` : ''}.
- Categories: ${categoryNames.length > 0 ? categoryNames.join(', ') : 'Gadgets, Electronics, Kitchen & Home, Lifestyle & Personal Care'}.
- Delivery Fees & ETA: Inside Dhaka City ৳${dhakaInside} (24–48h), Sub-Dhaka (Savar, Gazipur, Narayanganj, Keraniganj) ৳${dhakaSub} (24–48h), Outside Dhaka all 64 districts ৳${dhakaOutside} (48–72h) via Steadfast & Pathao home delivery.
- Free Shipping Policy: ${freeShipCfg?.enabled ? `Orders of ৳${freeShipCfg.thresholdBdt || 1500}+ unlock FREE nationwide delivery` : 'Products marked Free Delivery ship for ৳0'}.
- Payment & Trust Guarantee: 100% Cash on Delivery across Bangladesh — customer opens and checks the parcel in front of the rider before paying ("ডেলিভারি ম্যানের সামনে পণ্য চেক করে পেমেন্ট"). Digital MFS: ${mfsNumbersLine || 'bKash, Nagad & Rocket'}. Wallet balance & Spin-to-Win bonus usable at checkout.
- 7-Day Replacement & Return Policy: Hassle-free 7-day replacement/return guarantee if defective, damaged, or wrong item ("নষ্ট বা ভুল পণ্য পেলে ৭ দিনের মধ্যে সহজ রিপ্লেসমেন্ট ও রিটার্ন").
- Ordering & Tracking: 1-Click Checkout directly from any product card or right here in chat/voice. Order tracking available via Order ID (BD-xxx) or mobile number.
- Reseller & Wholesale B2B: Members can sell products at custom margin, earn commissions to bKash/Nagad, or request bulk wholesale pricing.
- Active Promo Coupons: ${couponSummary || 'Code WELCOME100 = ৳100 OFF'}.${currentProdLine}${cartSummaryLine}${customerOrderContextLine}
${keywordFaqLines ? `\nCustom Store FAQ Rules:\n${keywordFaqLines}` : ''}

Full Live Product Catalog (${fullCatalog.length} total visible items, top ${Math.min(100, fullCatalog.length)} shown below — ONLY use IDs from this exact list):
${catalogLines || 'No catalog items loaded'}

JSON Output Rules:
1. "replyText": Complete, helpful, scannable answer with exact prices in ৳ and concrete details (2-5 sentences).
2. "spokenText": Natural plain-text speech written specifically to sound crystal-clear aloud in a sweet female Bangladeshi voice (2-4 smooth sentences; NO emojis, NO markdown asterisks/bullets, NO URLs; speak Taka amounts naturally like "৫৯৯ টাকা"; write "buyonebd.com" as "বাইওয়ান বিডি ডট কম" in Bengali).
3. "matchedProductIds": 1 to 4 exact IDs from the catalog above whenever recommending, adding, checking out, or comparing products; [] if none apply.
4. "quickFollowUps": 2-3 short follow-up suggestions in the customer's language.
5. "assistantAction": Execute a storefront action if clearly requested by the customer:
   - "add_to_cart" (set productId, optional quantity) when user asks to add/put an item in cart
   - "open_checkout" (set productId) when user says they want to order/buy a specific product right now
   - "open_cart" when user wants to view or checkout their cart
   - "open_product" (set productId) when user asks to open/see a specific product page
   - "open_tracking" (optional orderId) when user asks to open tracking page
   - "open_all_products" when user asks to browse the full shop catalog
   - "open_reseller" when user asks to open Reseller/Wholesale portal
   - "open_spin" when user asks to play/spin the Spin-to-Win reward wheel
   - "copy_coupon" (set couponCode) when user asks for/to apply the discount code
   - "none" for normal Q&A`;

    const contents = [
      ...history.slice(-8).map((h: any) => ({
        role: h.role === 'user' || h.sender === 'customer' ? 'user' : 'model',
        parts: [{ text: String(h.text || h.textBn || '') }]
      })),
      {
        role: 'user',
        parts: [{ text: cleanQuery }]
      }
    ];

    const aiRes = await generateAssistantStructuredReply({ systemInstruction, contents });
    if (aiRes && aiRes.parsed?.replyText) {
      const parsed = aiRes.parsed;
      const catalogById = new Map<string, any>(fullCatalog.map((p: any) => [String(p.id), p]));
      const aiMatched = (Array.isArray(parsed.matchedProductIds) ? parsed.matchedProductIds : [])
        .map((id: any) => catalogById.get(String(id).trim()))
        .filter(Boolean)
        .slice(0, 4);

      const finalProducts = aiMatched.length > 0 ? aiMatched : deterministicProducts;
      const finalReplyText = sanitizeCustomerFacingReply(String(parsed.replyText));
      const finalSpokenText = sanitizeCustomerFacingReply(String(parsed.spokenText || parsed.replyText));
      const detectedLang: 'bn' | 'en' = /[\u0980-\u09FF]/.test(finalSpokenText) ? 'bn' : lang === 'en' ? 'en' : 'bn';
      const audioUrl = await maybeSynthesizeInlineAudio(finalSpokenText, detectedLang);

      const rawAction = parsed.assistantAction && typeof parsed.assistantAction === 'object' ? parsed.assistantAction : null;
      const safeAction =
        rawAction && rawAction.type && rawAction.type !== 'none'
          ? {
              type: String(rawAction.type),
              productId: rawAction.productId ? String(rawAction.productId) : undefined,
              quantity: rawAction.quantity ? Math.max(1, Number(rawAction.quantity) || 1) : 1,
              orderId: rawAction.orderId ? String(rawAction.orderId) : undefined,
              couponCode: rawAction.couponCode ? String(rawAction.couponCode) : undefined
            }
          : undefined;

      return res.json({
        replyText: finalReplyText,
        spokenText: finalSpokenText,
        audioUrl,
        recommendedProducts: finalProducts.map(toProductCard),
        matchedCoupon: asksDiscountCoupon || safeAction?.type === 'copy_coupon' ? primaryPromoCoupon : undefined,
        quickFollowUps: Array.isArray(parsed.quickFollowUps) ? parsed.quickFollowUps.slice(0, 3) : [],
        assistantAction: safeAction,
        mode: `gemini_live:${aiRes.model}`
      });
    }

    const fallbackPayload = buildLocalShopAssistantReply();
    const fbLang: 'bn' | 'en' = /[\u0980-\u09FF]/.test(fallbackPayload.spokenText || '') ? 'bn' : 'en';
    const fbAudio = await maybeSynthesizeInlineAudio(fallbackPayload.spokenText || fallbackPayload.replyText, fbLang);
    return res.json({ ...fallbackPayload, audioUrl: fbAudio, mode: 'smart_catalog_fallback' });
  } catch (err: any) {
    console.warn('Shop assistant safe recovery triggered:', err?.message || err);
    const savedSafe = loadStoreData() || {};
    const feesSafe = savedSafe?.settings?.deliveryFees || { dhakaInside: 70, dhakaSub: 100, dhakaOutside: 130 };
    const safeProds = getVisibleCatalogProducts(savedSafe).slice(0, 3).map((p: any) => ({
      id: String(p.id),
      title: String(p.title || ''),
      titleBn: String(p.titleBn || p.title || ''),
      price: Number(p.price) || 0,
      originalPrice: Number(p.originalPrice) || undefined,
      stock: Number(p.stock ?? 0),
      image: Array.isArray(p.images) ? p.images[0] : p.image || '',
      category: String(p.category || ''),
      categoryBn: String(p.categoryBn || p.category || ''),
      freeShipping: Boolean(p.freeShipping)
    }));
    const askEnSafe = req.body?.lang === 'en' && !/[\u0980-\u09FF]/.test(String(req.body?.message || ''));
    return res.status(200).json({
      replyText: askEnSafe
        ? `At buyonebd.com, Dhaka delivery is ৳${feesSafe.dhakaInside ?? 70}, Sub-Dhaka ৳${feesSafe.dhakaSub ?? 100}, and nationwide delivery is ৳${feesSafe.dhakaOutside ?? 130} with Cash on Delivery and a 7-day easy replacement guarantee. Browse our top items below!`
        : `buyonebd.com-এ ঢাকা সিটির ভেতরে ডেলিভারি ৳${feesSafe.dhakaInside ?? 70}, সাব-ঢাকা ৳${feesSafe.dhakaSub ?? 100} ও সারাদেশে ৳${feesSafe.dhakaOutside ?? 130}। হাতে পেয়ে চেক করে ক্যাশ অন ডেলিভারিতে পেমেন্ট ও ৭ দিনের রিপ্লেসমেন্ট সুবিধা রয়েছে!`,
      spokenText: askEnSafe
        ? `At buyonebd.com, delivery starts from ${feesSafe.dhakaInside ?? 70} taka with Cash on Delivery and 7-day replacement guarantee.`
        : `বাইওয়ান বিডি ডট কমে ঢাকায় ডেলিভারি ${feesSafe.dhakaInside ?? 70} টাকা এবং সারাদেশে ${feesSafe.dhakaOutside ?? 130} টাকা। হাতে পেয়ে চেক করে পেমেন্ট করতে পারবেন।`,
      recommendedProducts: safeProds,
      quickFollowUps: askEnSafe
        ? ['Show top products', 'Delivery charges?', 'Any discount code?']
        : ['সব প্রোডাক্ট দেখাও', 'ডিসকাউন্ট কুপন আছে?'],
      mode: 'safe_recovery'
    });
  }
});

// Full E-commerce Persistence REST Endpoints (Cross-Device Sync)
const ORDER_STAGE_PRIORITY: Record<string, number> = {
  pending: 1,
  on_hold: 2,
  partial: 3,
  ai_confirmed: 4,
  processing: 5,
  shipped: 6,
  delivered: 7,
  cancelled: 7
};

function mergeSingleOrder(existing: any, incoming: any) {
  if (!existing) return incoming;
  if (!incoming) return existing;
  const exTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
  const inTime = new Date(incoming.updatedAt || incoming.createdAt || 0).getTime();
  const exStage = ORDER_STAGE_PRIORITY[existing.status] || 0;
  const inStage = ORDER_STAGE_PRIORITY[incoming.status] || 0;

  // Never downgrade an already AI-confirmed/processing/shipped/delivered order back to pending
  const preferIncoming =
    inTime > exTime + 500 ||
    (inTime === exTime && inStage >= exStage) ||
    (inStage > exStage && existing.status === 'pending');

  const winner = preferIncoming ? incoming : existing;
  const loser = preferIncoming ? existing : incoming;

  const confirmedByCustomer =
    Boolean(winner?.aiCallStatus?.confirmedByCustomer) || Boolean(loser?.aiCallStatus?.confirmedByCustomer);

  return {
    ...loser,
    ...winner,
    status:
      winner.status === 'pending' && confirmedByCustomer
        ? 'ai_confirmed'
        : winner.status,
    aiCallStatus: {
      ...(loser.aiCallStatus || {}),
      ...(winner.aiCallStatus || {}),
      confirmedByCustomer
    },
    courier: {
      ...(loser.courier || {}),
      ...(winner.courier || {})
    }
  };
}

const DEMO_FAKE_ORDER_IDS = new Set(['BD-89210', 'BD-89211']);
const DEMO_FAKE_ABANDONED_CART_IDS = new Set(['cart-ab-01', 'cart-ab-02']);

function mergeOrdersById(primary: any[] = [], secondary: any[] = [], deletedIds: string[] = []) {
  const deletedSet = new Set([...(deletedIds || []), ...DEMO_FAKE_ORDER_IDS]);
  const map = new Map<string, any>();
  [...secondary, ...primary].forEach((ord) => {
    if (ord && ord.id && !deletedSet.has(ord.id)) {
      map.set(ord.id, mergeSingleOrder(map.get(ord.id), ord));
    }
  });
  return Array.from(map.values()).sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );
}

// Autonomous Human-Like Website Controller AI Agent Endpoint (/api/agent)
function buildLocalAgentPlan(params: {
  instruction: string;
  role: 'admin' | 'customer';
  lang: string;
  context: any;
}) {
  const { instruction, role, lang, context } = params;
  const raw = String(instruction || '').trim();
  const q = raw.toLowerCase();
  const isEn = lang === 'en';
  const orders: any[] = Array.isArray(context?.orders) ? context.orders : [];
  const products: any[] = Array.isArray(context?.products) ? context.products : [];
  const customers: any[] = Array.isArray(context?.customers) ? context.customers : [];
  const commands: any[] = [];
  const summaryLines: string[] = [];

  const orderMatch = raw.match(/(BD-[A-Z0-9-]+|POS-[A-Z0-9-]+)/i);
  const phoneMatch = raw.match(/(01[3-9][0-9]{8})/);
  const numberMatches = raw.match(/\d+/g)?.map((n) => Number(n)) || [];

  if (role === 'admin') {
    // 1. Confirm orders
    if (/confirm|approve|কনফার্ম|অনুমোদন/i.test(q)) {
      if (/all pending|সব পেন্ডিং|সকল পেন্ডিং/i.test(q)) {
        const pending = orders.filter((o) => o.status === 'pending' || o.status === 'on_hold');
        const maxAmt = /under|নিচে|কম/i.test(q) && numberMatches.length > 0 ? numberMatches[0] : Infinity;
        const targets = pending.filter((o) => Number(o.total || o.pricing?.total || 0) <= maxAmt);
        targets.forEach((o) => commands.push({ type: 'ai_confirm_order', payload: { orderId: o.id } }));
        summaryLines.push(
          isEn
            ? `Confirmed ${targets.length} pending order(s) via AI Confirm.`
            : `${targets.length}টি পেন্ডিং অর্ডার এআই কনফার্ম করা হয়েছে।`
        );
      } else if (orderMatch) {
        commands.push({ type: 'ai_confirm_order', payload: { orderId: orderMatch[1].toUpperCase() } });
        summaryLines.push(isEn ? `Confirmed order #${orderMatch[1]}.` : `অর্ডার #${orderMatch[1]} কনফার্ম করা হয়েছে।`);
      }
    }

    // 2. Order status update / courier book / partial payment
    if (orderMatch && /ship|deliver|cancel|process|hold|শিপ|ডেলিভার|বাতিল|প্রসেস/i.test(q)) {
      let nextStatus = 'processing';
      if (/ship|শিপ|পাঠাও/i.test(q)) nextStatus = 'shipped';
      else if (/deliver|কমপ্লিট|সম্পন্ন|ডেলিভার/i.test(q)) nextStatus = 'delivered';
      else if (/cancel|বাতিল/i.test(q)) nextStatus = 'cancelled';
      else if (/hold|হোল্ড/i.test(q)) nextStatus = 'on_hold';
      commands.push({ type: 'update_order_status', payload: { orderId: orderMatch[1].toUpperCase(), status: nextStatus } });
      summaryLines.push(isEn ? `Updated #${orderMatch[1]} to ${nextStatus}.` : `#${orderMatch[1]} স্ট্যাটাস ${nextStatus} করা হয়েছে।`);
    }

    if (orderMatch && /courier|steadfast|কুরিয়ার|বুক/i.test(q)) {
      const provider = /pathao/i.test(q) ? 'Pathao' : /redx/i.test(q) ? 'RedX' : 'Steadfast';
      commands.push({ type: 'book_courier', payload: { orderId: orderMatch[1].toUpperCase(), provider } });
      summaryLines.push(isEn ? `Booked #${orderMatch[1]} on ${provider}.` : `#${orderMatch[1]} ${provider} কুরিয়ারে বুকিং করা হয়েছে।`);
    }

    if (orderMatch && /partial|payment|collect|আংশিক|বাকি|টাকা জমা/i.test(q)) {
      const amt = numberMatches.find((n) => n >= 50) || 0;
      if (amt > 0) {
        commands.push({
          type: 'record_partial_payment',
          payload: { orderId: orderMatch[1].toUpperCase(), amount: amt, markDelivered: /deliver|full|সম্পন্ন/i.test(q) }
        });
        summaryLines.push(isEn ? `Recorded ৳${amt} partial payment on #${orderMatch[1]}.` : `#${orderMatch[1]}-এ ৳${amt} আংশিক পেমেন্ট যুক্ত করা হয়েছে।`);
      }
    }

    // 3. Loyalty Points adjust / set / delete
    if (/point|loyalty|লয়্যালটি|পয়েন্ট/i.test(q)) {
      const identifier = phoneMatch ? phoneMatch[1] : customers[0]?.phone || '';
      if (/delete|reset|remove|মুছে|রিসেট|শূন্য/i.test(q)) {
        commands.push({ type: 'adjust_loyalty_points', payload: { identifier, mode: 'delete', note: 'AI Agent Reset' } });
        summaryLines.push(isEn ? `Reset loyalty points for ${identifier || 'customer'}.` : `${identifier || 'গ্রাহকের'} লয়্যালটি পয়েন্ট রিসেট করা হয়েছে।`);
      } else if (numberMatches.length > 0) {
        const pts = numberMatches[phoneMatch ? 1 : 0] ?? numberMatches[0];
        if (pts !== undefined && identifier) {
          const isSet = /set|fix|exact|সেট/i.test(q);
          const isSub = /deduct|minus|subtract|কমা/i.test(q);
          commands.push({
            type: 'adjust_loyalty_points',
            payload: {
              identifier,
              mode: isSet ? 'set' : 'adjust',
              exactPoints: isSet ? pts : undefined,
              delta: isSet ? undefined : isSub ? -pts : pts,
              note: raw.slice(0, 80)
            }
          });
          summaryLines.push(
            isEn
              ? `${isSet ? 'Set' : isSub ? 'Deducted' : 'Added'} ${pts} loyalty points for ${identifier}.`
              : `${identifier}-এর অ্যাকাউন্টে ${pts} পয়েন্ট ${isSet ? 'সেট' : 'আপডেট'} করা হয়েছে।`
          );
        }
      }
    }

    // 4. Flash Sale toggle
    if (/flash\s?sale|ফ্ল্যাশ\s?সেল/i.test(q)) {
      const disable = /off|disable|stop|বন্ধ/i.test(q);
      commands.push({ type: 'toggle_flash_sale', payload: { enabled: !disable } });
      summaryLines.push(isEn ? `Flash Sale ${!disable ? 'enabled' : 'disabled'}.` : `ফ্ল্যাশ সেল ${!disable ? 'চালু' : 'বন্ধ'} করা হয়েছে।`);
    }

    // 5. Coupon creation
    if (/coupon|voucher|কুপন/i.test(q)) {
      const codeMatch = raw.match(/\b([A-Z0-9]{4,14})\b/);
      const code = codeMatch ? codeMatch[1] : `SAVE${numberMatches[0] || 100}`;
      const val = numberMatches[0] || 100;
      const isPercent = /%|percent|শতাংশ/i.test(q);
      commands.push({
        type: 'create_coupon',
        payload: {
          code,
          discountType: isPercent ? 'percent' : 'fixed',
          value: val,
          minOrder: numberMatches[1] || 500
        }
      });
      summaryLines.push(isEn ? `Created coupon ${code} (${val}${isPercent ? '%' : ' BDT'} off).` : `নতুন কুপন ${code} তৈরি করা হয়েছে।`);
    }

    // 6. Delivery fees update
    if (/delivery|shipping|ডেলিভারি/i.test(q) && numberMatches.length > 0) {
      const fee = numberMatches[0];
      if (/outside|বাইরে/i.test(q)) {
        commands.push({ type: 'update_store_settings', payload: { dhakaOutsideFee: fee } });
      } else {
        commands.push({ type: 'update_store_settings', payload: { dhakaInsideFee: fee } });
      }
      summaryLines.push(isEn ? `Updated delivery charge to ৳${fee}.` : `ডেলিভারি চার্জ ৳${fee} সেট করা হয়েছে।`);
    }

    // 7. Abandoned cart recovery
    if (/abandoned|cart|পরিত্যক্ত/i.test(q)) {
      commands.push({ type: 'recover_abandoned_cart', payload: { cartId: 'all_pending' } });
      summaryLines.push(isEn ? `Triggered recovery on pending abandoned carts.` : `সকল পেন্ডিং কার্ট রিকভারি মেসেজ পাঠানো হয়েছে।`);
    }

    // 8. Navigation shortcut
    if (/open|go to|show|দেখাও|যাও|pos|পস|partial|আংশিক|loyalty|অর্ডার/i.test(q) && commands.length === 0) {
      let tab = 'orders';
      if (/pos|পস/i.test(q)) tab = 'pos_system';
      else if (/partial|আংশিক/i.test(q)) tab = 'partial_orders';
      else if (/abandoned|পরিত্যক্ত/i.test(q)) tab = 'abandoned_carts';
      else if (/loyalty|customer|গ্রাহক/i.test(q)) tab = 'users';
      else if (/product|পণ্য/i.test(q)) tab = 'products';
      else if (/marketing|মার্কেটিং/i.test(q)) tab = 'marketing_hub';
      commands.push({ type: 'navigate_admin_tab', payload: { tab } });
      summaryLines.push(isEn ? `Opened ${tab.replace('_', ' ')} panel.` : `${tab} সেকশন খোলা হয়েছে।`);
    }

    return {
      reply:
        summaryLines.length > 0
          ? summaryLines.join(' ')
          : isEn
          ? 'Ready! Tell me what to manage: e.g., "Confirm all pending orders", "Give 100 loyalty points to 01917942662", "Create coupon EID150", "Turn on flash sale", or "Open POS".'
          : 'আমি সম্পূর্ণ ওয়েবসাইট পরিচালনা করতে প্রস্তুত! যেমন বলুন: "সব পেন্ডিং অর্ডার কনফার্ম করো", "01917942662 নম্বরে ১০০ পয়েন্ট দাও", "EID150 কুপন তৈরি করো", বা "আংশিক অর্ডার দেখাও"।',
      commands
    };
  }

  // CUSTOMER ROLE PLAN
  if (orderMatch && /confirm|কনফার্ম/i.test(q)) {
    commands.push({ type: 'ai_confirm_order', payload: { orderId: orderMatch[1].toUpperCase() } });
    return {
      reply: isEn ? `Confirming your order #${orderMatch[1]} right now!` : `আপনার অর্ডার #${orderMatch[1]} কনফার্ম করা হচ্ছে!`,
      commands
    };
  }
  if (orderMatch) {
    commands.push({ type: 'track_order', payload: { orderId: orderMatch[1].toUpperCase() } });
    return {
      reply: isEn ? `Opening live tracking for #${orderMatch[1]}.` : `অর্ডার #${orderMatch[1]}-এর লাইভ ট্র্যাকিং খোলা হচ্ছে।`,
      commands
    };
  }
  const prodMatch = products.find((p) => {
    const h = `${p.title || ''} ${p.titleBn || ''} ${p.category || ''}`.toLowerCase();
    return q.split(/\s+/).some((w) => w.length >= 2 && h.includes(w));
  });
  if (prodMatch) {
    if (/buy|order|অর্ডার|কিন/i.test(q)) {
      commands.push({ type: 'open_checkout', payload: { productId: prodMatch.id } });
    } else {
      commands.push({ type: 'add_to_cart', payload: { productId: prodMatch.id, quantity: 1 } });
    }
    return {
      reply: isEn
        ? `Selected ${prodMatch.title} (৳${prodMatch.price}) for you!`
        : `${prodMatch.titleBn || prodMatch.title} (৳${prodMatch.price}) সিলেক্ট করা হয়েছে!`,
      commands
    };
  }
  return {
    reply: isEn
      ? 'I can help you browse products, add items to cart, open 1-click checkout, confirm your order, or track parcels live!'
      : 'আমি আপনাকে পণ্য খুঁজতে, কার্টে যোগ করতে, ১-ক্লিক অর্ডার করতে ও পার্সেল ট্র্যাক করতে সরাসরি সাহায্য করতে পারি!',
    commands
  };
}

app.post('/api/agent', async (req, res) => {
  try {
    const { instruction, role = 'admin', lang = 'bn', context = {} } = req.body || {};
    if (role !== 'customer' && !isVerifiedAdminRequest(req)) {
      return res.status(401).json({ success: false, error: 'Admin authentication required.' });
    }
    if (!instruction || !String(instruction).trim()) {
      return res.status(400).json({ success: false, error: 'instruction is required' });
    }

    const fallback = buildLocalAgentPlan({ instruction: String(instruction), role, lang, context });
    if (!process.env.GEMINI_API_KEY) {
      return res.json({ success: true, ...fallback, mode: 'free_auto_local' });
    }

    try {
      const compactContext = {
        storeName: context.storeName || 'BuyOne BD',
        orders: (context.orders || []).slice(0, 25).map((o: any) => ({
          id: o.id,
          name: o.customer?.name || o.name,
          phone: o.customer?.phone || o.phone,
          status: o.status,
          total: o.pricing?.total ?? o.total,
          due: o.payment?.dueAmount ?? o.due ?? 0
        })),
        products: (context.products || []).slice(0, 30).map((p: any) => ({
          id: p.id,
          title: p.title,
          titleBn: p.titleBn,
          price: p.price,
          stock: p.stock,
          isFlashSale: p.isFlashSale
        })),
        customers: (context.customers || []).slice(0, 25).map((c: any) => ({
          name: c.name,
          phone: c.phone,
          loyaltyPoints: c.loyaltyPoints,
          walletBalance: c.walletBalance
        })),
        abandonedCarts: (context.abandonedCarts || []).slice(0, 15).map((c: any) => ({
          id: c.id,
          phone: c.customerPhone,
          total: c.total,
          recovered: c.recovered
        })),
        deliveryFees: context.deliveryFees,
        flashSaleEnabled: context.flashSaleEnabled
      };

      const systemPrompt =
        role === 'admin'
          ? `You are the Autonomous Store Operator AI for "${compactContext.storeName}" e-commerce website.
You control the entire website like a skilled store operations manager.
Interpret the Admin's instruction (in Bengali or English) and return JSON with a natural helpful "reply" (in ${lang === 'en' ? 'English' : 'polite Bengali'}) and an array of "commands" to execute immediately against live store state.
Available command types and payload fields (use payloadJson as a JSON string representing the command payload):
1. "ai_confirm_order": { "orderId": "BD-..." } (you may emit multiple commands for multiple matching orders)
2. "update_order_status": { "orderId": "BD-...", "status": "pending"|"ai_confirmed"|"processing"|"on_hold"|"shipped"|"delivered"|"partial"|"cancelled" }
3. "book_courier": { "orderId": "BD-...", "provider": "Steadfast"|"Pathao"|"RedX" }
4. "update_product": { "productId": "...", "price": number?, "originalPrice": number?, "stock": number?, "isFlashSale": boolean? }
5. "create_coupon": { "code": "SAVE100", "discountType": "fixed"|"percent"|"free_shipping", "value": number, "minOrder": number }
6. "toggle_flash_sale": { "enabled": boolean }
7. "adjust_loyalty_points": { "identifier": "phone_or_name", "mode": "adjust"|"set"|"delete", "delta": number?, "exactPoints": number?, "note": "..." }
8. "adjust_wallet": { "identifier": "phone_or_name", "delta": number, "note": "..." }
9. "recover_abandoned_cart": { "cartId": "cart_id_or_all_pending" }
10. "record_partial_payment": { "orderId": "BD-...", "amount": number, "markDelivered": boolean? }
11. "update_store_settings": { "dhakaInsideFee": number?, "dhakaSubFee": number?, "dhakaOutsideFee": number?, "announcementTextBn": string?, "announcementTextEn": string?, "announcementEnabled": boolean?, "loyaltyEnabled": boolean?, "loyaltyPointsPer100": number?, "loyaltyBdtPerPoint": number? }
12. "navigate_admin_tab": { "tab": "overview"|"orders"|"partial_orders"|"pos_system"|"products"|"abandoned_carts"|"users"|"ai_operator"|"marketing_hub" }
Only emit commands clearly requested. Live state: ${JSON.stringify(compactContext)}`
          : `You are an A-to-Z Shopping Assistant for "${compactContext.storeName}". Help the customer shop smoothly and professionally.
NEVER use the word "human", "হিউম্যান", "মানুষ", "Admin Portal", or "/hossain" in replies.
Return JSON with "reply" (${lang === 'en' ? 'English' : 'Bengali'}) and optional "commands" using payloadJson strings:
1. "add_to_cart": { "productId": "...", "quantity": 1 }
2. "open_checkout": { "productId": "..." }
3. "ai_confirm_order": { "orderId": "BD-..." }
4. "track_order": { "orderId": "BD-..." }
5. "navigate_store": { "category": "all"|slug, "view": "store"|"tracking"|"flash_sale" }
Live catalog & recent orders: ${JSON.stringify(compactContext)}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: String(instruction),
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              commands: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    type: { type: Type.STRING },
                    payloadJson: { type: Type.STRING }
                  },
                  required: ['type', 'payloadJson']
                }
              }
            },
            required: ['reply', 'commands']
          }
        }
      });

      const parsed = JSON.parse(response.text || '{}');
      const normalizedCommands = Array.isArray(parsed.commands)
        ? parsed.commands.map((c: any) => {
            let payload: any = {};
            try {
              payload = typeof c.payloadJson === 'string' ? JSON.parse(c.payloadJson) : c.payload || {};
            } catch {
              payload = {};
            }
            return { type: String(c.type || ''), payload };
          }).filter((c: any) => c.type)
        : [];

      const rawReply = parsed.reply || fallback.reply;
      const finalCommands = normalizedCommands.length > 0 ? normalizedCommands : fallback.commands;
      const reviewTasks = req.body?.reviewMode && role === 'admin'
        ? convertCommandsToReviewTasks(finalCommands, context, lang)
        : [];
      return res.json({
        success: true,
        reply: role === 'customer' ? sanitizeCustomerFacingReply(rawReply) : rawReply,
        commands: finalCommands,
        reviewTasks,
        mode: 'gemini_live'
      });
    } catch (geminiErr: any) {
      console.warn('Gemini /api/agent fallback used:', geminiErr?.message || geminiErr);
      const reviewTasks = req.body?.reviewMode && role === 'admin'
        ? convertCommandsToReviewTasks(fallback.commands, context, lang)
        : [];
      return res.json({
        success: true,
        ...fallback,
        reply: role === 'customer' ? sanitizeCustomerFacingReply(fallback.reply) : fallback.reply,
        reviewTasks,
        mode: 'free_auto_fallback'
      });
    }
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Agent request failed' });
  }
});

function convertCommandsToReviewTasks(commands: any[], context: any, lang = 'bn') {
  const orders: any[] = Array.isArray(context?.orders) ? context.orders : [];
  const preferredCourier = context?.preferredCourier || 'Steadfast';
  const nowIso = new Date().toISOString();
  return (commands || [])
    .filter((c) => c && c.type && c.type !== 'navigate_admin_tab')
    .map((c, idx) => {
      const p = c.payload || {};
      const ord = p.orderId ? orders.find((o) => o.id === p.orderId) : null;
      let actionType: string = c.type;
      let title = `AI Task: ${c.type}`;
      let titleBn = `AI কাজ: ${c.type}`;
      let summary = JSON.stringify(p);
      let summaryBn = summary;
      let targetType = 'store';
      let targetId = String(p.orderId || p.productId || p.identifier || p.cartId || p.code || `task-${idx}`);
      const payload: Record<string, any> = { ...p };

      if (c.type === 'ai_confirm_order') {
        actionType = 'confirm_order';
        targetType = 'order';
        title = `Confirm Order #${p.orderId}`;
        titleBn = `অর্ডার #${p.orderId} কনফার্ম করুন`;
        summary = ord
          ? `${ord.customer?.name || 'Customer'} · ৳${ord.pricing?.total || 0} (${ord.customer?.district || 'BD'})`
          : `Confirm pending order #${p.orderId}`;
        summaryBn = summary;
      } else if (c.type === 'book_courier') {
        actionType = 'send_courier';
        targetType = 'order';
        payload.provider = p.provider || preferredCourier;
        title = `Send #${p.orderId} to ${payload.provider}`;
        titleBn = `অর্ডার #${p.orderId} ${payload.provider} কুরিয়ারে পাঠান`;
        summary = ord ? `${ord.customer?.name || ''} · ${ord.customer?.address || ''} · COD ৳${ord.payment?.dueAmount ?? ord.pricing?.total ?? 0}` : `Dispatch #${p.orderId}`;
        summaryBn = summary;
      } else if (c.type === 'update_order_status') {
        actionType = 'confirm_order';
        targetType = 'order';
        title = `Update #${p.orderId} → ${p.status}`;
        titleBn = `#${p.orderId} স্ট্যাটাস → ${p.status}`;
      } else if (c.type === 'update_product') {
        targetType = 'product';
        title = `Update Product ${p.productId || p.query || ''}`;
        titleBn = `পণ্য আপডেট করুন (${p.productId || p.query || ''})`;
      } else if (c.type === 'create_coupon') {
        payload.couponCode = p.code;
        payload.couponValue = p.value;
        title = `Create Coupon ${p.code}`;
        titleBn = `নতুন কুপন তৈরি: ${p.code}`;
      } else if (c.type === 'toggle_flash_sale') {
        payload.flashSaleEnabled = Boolean(p.enabled);
        title = `${p.enabled ? 'Enable' : 'Pause'} Flash Sale`;
        titleBn = `ফ্ল্যাশ সেল ${p.enabled ? 'চালু' : 'বন্ধ'} করুন`;
      } else if (c.type === 'adjust_loyalty_points') {
        targetType = 'customer';
        payload.pointsDelta = p.delta ?? p.exactPoints ?? 0;
        title = `Adjust Loyalty Points (${p.identifier})`;
        titleBn = `লয়্যালটি পয়েন্ট আপডেট (${p.identifier})`;
      } else if (c.type === 'recover_abandoned_cart') {
        targetType = 'cart';
        title = `Send Cart Recovery Follow-up`;
        titleBn = `পরিত্যক্ত কার্ট রিকভারি মেসেজ পাঠান`;
      } else if (c.type === 'update_store_settings') {
        targetType = 'store';
        title = `Update Store Settings`;
        titleBn = `স্টোর সেটিংস আপডেট করুন`;
      }

      return {
        id: `aiq-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        actionType,
        title,
        titleBn,
        summary,
        summaryBn,
        targetType,
        targetId,
        payload,
        priority: actionType === 'fraud_hold' || actionType === 'send_courier' ? 'high' : 'medium',
        confidence: 92,
        reasoning: lang === 'en' ? 'Prepared from Admin AI command for your review & approval.' : 'অ্যাডমিন কমান্ড থেকে রিভিউ ও অনুমোদনের জন্য প্রস্তুত করা হয়েছে।',
        reasoningBn: 'অ্যাডমিন কমান্ড থেকে রিভিউ ও অনুমোদনের জন্য প্রস্তুত করা হয়েছে।',
        status: 'pending_review',
        createdAt: nowIso
      };
    });
}

// Full Website Control AI: Autonomous Store Scanner & Review Queue Persistence
function buildAutopilotReviewTasks(input: any) {
  const {
    orders = [],
    products = [],
    abandonedCarts = [],
    resellers = [],
    settings = {},
    existingQueue = []
  } = input || {};

  const autoCfg = settings?.aiAutopilotSettings || {};
  const preferredCourier = autoCfg.preferredCourier || 'Steadfast';
  const pendingExistingKeys = new Set(
    (Array.isArray(existingQueue) ? existingQueue : [])
      .filter((t: any) => t && t.status === 'pending_review')
      .map((t: any) => `${t.actionType}:${t.targetId}`)
  );

  const storeName = settings?.storeName || 'BuyOne BD';
  const generated: any[] = [];
  const nowIso = new Date().toISOString();

  const pushTask = (task: any) => {
    const key = `${task.actionType}:${task.targetId}`;
    if (pendingExistingKeys.has(key)) return;
    pendingExistingKeys.add(key);
    generated.push({
      ...task,
      id: `aiq-${Date.now()}-${generated.length}-${Math.random().toString(36).slice(2, 6)}`,
      status: 'pending_review',
      createdAt: nowIso
    });
  };

  // 1. Scan Orders: AI Voice Call, Risk/Hold, Confirm Order, Send Courier, WhatsApp Tracking
  (Array.isArray(orders) ? orders : []).slice(0, 40).forEach((ord: any) => {
    if (!ord || !ord.id) return;
    const custName = ord.customer?.name || 'Customer';
    const custPhone = ord.customer?.phone || '';
    const district = ord.customer?.district || 'Bangladesh';
    const total = Number(ord.pricing?.total || 0);
    const itemsText = Array.isArray(ord.items)
      ? ord.items.map((i: any) => `${i.productTitleBn || i.productTitle} x${i.quantity}`).join(', ')
      : 'Order items';

    if (ord.status === 'pending' || ord.status === 'on_hold') {
      const isHighRisk = ord.fraudCheck?.riskLevel === 'high_risk' || (typeof ord.fraudCheck?.successRate === 'number' && ord.fraudCheck.successRate < 50);

      if (isHighRisk && ord.status !== 'on_hold') {
        pushTask({
          actionType: 'fraud_hold',
          title: `Hold High-Risk Order #${ord.id} (${ord.fraudCheck?.successRate ?? 45}% Success Rate)`,
          titleBn: `উচ্চ ঝুঁকিপূর্ণ অর্ডার #${ord.id} হোল্ড ও ভেরিফাই করুন`,
          summary: `${custName} (${custPhone}) · ৳${total} · Risk: ${ord.fraudCheck?.riskLevel || 'high_risk'}`,
          summaryBn: `${custName} (${custPhone}) · ৳${total} · ডেলিভারি সফলতা ${ord.fraudCheck?.successRate ?? 45}%`,
          targetType: 'order',
          targetId: ord.id,
          payload: {
            orderId: ord.id,
            phone: custPhone,
            contactName: custName,
            riskLevel: 'high_risk',
            status: 'on_hold'
          },
          priority: 'high',
          confidence: 95,
          reasoning: 'Low historical delivery success score detected. Recommend holding or requiring advance delivery fee before dispatch.',
          reasoningBn: 'কাস্টমারের পূর্ববর্তী ডেলিভারি সফলতার হার কম। কুরিয়ার পাঠানোর আগে কল করে ঠিকানা ও অগ্রিম যাচাই করার পরামর্শ দেওয়া হচ্ছে।'
        });
      }

      if (autoCfg.autoPrepareCall !== false && !ord.aiCallStatus?.called) {
        pushTask({
          actionType: 'ai_voice_call',
          title: `AI Voice Verification Call for #${ord.id}`,
          titleBn: `অর্ডার #${ord.id}-এ AI ভয়েস কনফার্মেশন কল করুন`,
          summary: `Call ${custName} (${custPhone}) in ${district} · ৳${total} (${itemsText})`,
          summaryBn: `${custName} (${custPhone}), ${district} · ৳${total} (${itemsText})`,
          targetType: 'order',
          targetId: ord.id,
          payload: {
            orderId: ord.id,
            phone: custPhone,
            contactName: custName,
            script: `আসসালামু আলাইকুম ${custName}! ${storeName} থেকে আপনার অর্ডার #${ord.id} (${itemsText}, মোট ৳${total}) নিশ্চিত করতে কল করা হয়েছে।`
          },
          priority: 'high',
          confidence: 94,
          reasoning: 'New COD order has not received an AI verification call yet.',
          reasoningBn: 'নতুন ক্যাশ-অন-ডেলিভারি অর্ডারটিতে এখনো এআই কনফার্মেশন কল করা হয়নি।'
        });
      }

      if (autoCfg.autoPrepareConfirm !== false && !isHighRisk) {
        pushTask({
          actionType: 'confirm_order',
          title: `Approve & Confirm Order #${ord.id}`,
          titleBn: `অর্ডার #${ord.id} কনফার্ম করুন`,
          summary: `${custName} (${custPhone}) · ৳${total} · Delivery score ${ord.fraudCheck?.successRate ?? 92}%`,
          summaryBn: `${custName} (${custPhone}) · ৳${total} · ডেলিভারি স্কোর ${ord.fraudCheck?.successRate ?? 92}%`,
          targetType: 'order',
          targetId: ord.id,
          payload: {
            orderId: ord.id,
            phone: custPhone,
            contactName: custName,
            status: 'ai_confirmed'
          },
          priority: 'high',
          confidence: 91,
          reasoning: 'Safe customer profile & valid Bangladesh shipping details ready for confirmation.',
          reasoningBn: 'গ্রাহকের ঠিকানা ও ডেলিভারি স্কোর নিরাপদ। কনফার্ম করলে সাথে সাথেই কুরিয়ার বুকিংয়ের জন্য প্রস্তুত হবে।'
        });
      }
    }

    const needsCourierDispatch =
      (ord.status === 'ai_confirmed' || ord.status === 'processing') &&
      !ord.courier?.consignmentId &&
      (!ord.courier?.trackingCode || /^STDF-BD-|^POS-INVOICE-/.test(String(ord.courier?.trackingCode || '')));

    if (autoCfg.autoPrepareCourier !== false && needsCourierDispatch) {
      pushTask({
        actionType: 'send_courier',
        title: `Dispatch #${ord.id} via ${preferredCourier}`,
        titleBn: `অর্ডার #${ord.id} ${preferredCourier} কুরিয়ারে পাঠান`,
        summary: `${custName} · ${ord.customer?.address || ''}, ${district} · COD ৳${ord.payment?.dueAmount ?? total}`,
        summaryBn: `${custName} · ${ord.customer?.address || ''}, ${district} · COD ৳${ord.payment?.dueAmount ?? total}`,
        targetType: 'order',
        targetId: ord.id,
        payload: {
          orderId: ord.id,
          provider: preferredCourier,
          phone: custPhone,
          contactName: custName
        },
        priority: 'high',
        confidence: 96,
        reasoning: 'Confirmed order is awaiting real courier parcel booking.',
        reasoningBn: 'কনফার্মড অর্ডারটি কুরিয়ার পিকআপ বুকিংয়ের জন্য অপেক্ষমাণ রয়েছে।'
      });
    }

    if (autoCfg.autoPrepareWhatsapp !== false && ord.status === 'shipped' && ord.courier?.trackingCode) {
      pushTask({
        actionType: 'whatsapp_followup',
        title: `Send Tracking Update on WhatsApp (#${ord.id})`,
        titleBn: `#${ord.id} কুরিয়ার ট্র্যাকিং লিংক WhatsApp-এ পাঠান`,
        summary: `To ${custName} (${custPhone}) · Code: ${ord.courier.trackingCode}`,
        summaryBn: `${custName} (${custPhone}) · ট্র্যাকিং: ${ord.courier.trackingCode}`,
        targetType: 'order',
        targetId: ord.id,
        payload: {
          orderId: ord.id,
          phone: custPhone,
          contactName: custName,
          contactType: 'customer',
          message: `আসসালামু আলাইকুম ${custName}, ${storeName}-এ আপনার অর্ডার #${ord.id} কুরিয়ারে (${ord.courier.provider || preferredCourier}) বুকিং হয়েছে। ট্র্যাকিং কোড: ${ord.courier.trackingCode}। যেকোনো সহায়তায় মেসেজ করুন!`
        },
        priority: 'medium',
        confidence: 89,
        reasoning: 'Proactive WhatsApp tracking notification reduces courier return/cancellation rate.',
        reasoningBn: 'শিপড অর্ডারে গ্রাহককে WhatsApp-এ ট্র্যাকিং কোড পাঠালে কুরিয়ার রিটার্ন কমে।'
      });
    }
  });

  // 2. Scan Abandoned Carts
  if (autoCfg.autoPrepareWhatsapp !== false) {
    (Array.isArray(abandonedCarts) ? abandonedCarts : [])
      .filter((c: any) => c && !c.recovered && !c.whatsappSent && c.customerPhone)
      .slice(0, 8)
      .forEach((cart: any) => {
        const cName = cart.customerName || 'Customer';
        pushTask({
          actionType: 'recover_abandoned_cart',
          title: `Recover Abandoned Cart (${cName} · ৳${cart.total || 0})`,
          titleBn: `অসম্পূর্ণ কার্ট রিকভারি (${cName} · ৳${cart.total || 0})`,
          summary: `Send WhatsApp comeback coupon WELCOME100 to ${cart.customerPhone}`,
          summaryBn: `${cart.customerPhone} নম্বরে WhatsApp ডিসকাউন্ট রিমাইন্ডার পাঠান`,
          targetType: 'cart',
          targetId: cart.id,
          payload: {
            cartId: cart.id,
            phone: cart.customerPhone,
            contactName: cName,
            contactType: 'customer',
            message: `আসসালামু আলাইকুম ${cName}! ${storeName}-এ আপনার পছন্দের পণ্যটি কার্টে রয়েছে (মোট ৳${cart.total || 0})। আজই অর্ডার করলে WELCOME100 কুপনে ৳১০০ ছাড় পাবেন!`
          },
          priority: 'medium',
          confidence: 88,
          reasoning: 'Unrecovered abandoned cart with valid Bangladesh phone number ready for WhatsApp conversion.',
          reasoningBn: 'গ্রাহকের মোবাইল নম্বর পাওয়া গেছে — WhatsApp রিকভারি পাঠালে অর্ডার কনভার্ট হতে পারে।'
        });
      });
  }

  // 3. Scan Pending Resellers
  (Array.isArray(resellers) ? resellers : [])
    .filter((r: any) => r && r.status === 'pending')
    .slice(0, 6)
    .forEach((reseller: any) => {
      pushTask({
        actionType: 'approve_reseller',
        title: `Approve Reseller: ${reseller.name} (${reseller.district || 'BD'})`,
        titleBn: `রিসেলার অনুমোদন: ${reseller.name} (${reseller.resellerCode})`,
        summary: `Phone: ${reseller.phone} · Default Margin: ${reseller.commissionPercent || 18}%`,
        summaryBn: `মোবাইল: ${reseller.phone} · কমিশন: ${reseller.commissionPercent || 18}%`,
        targetType: 'reseller',
        targetId: reseller.id,
        payload: {
          resellerId: reseller.id,
          phone: reseller.phone,
          contactName: reseller.name
        },
        priority: 'medium',
        confidence: 90,
        reasoning: 'New reseller registration waiting for admin review.',
        reasoningBn: 'নতুন রিসেলার আবেদন অ্যাডমিন রিভিউয়ের জন্য অপেক্ষমাণ রয়েছে।'
      });
    });

  // 4. Scan Low Stock Products (<= 5 units)
  (Array.isArray(products) ? products : [])
    .filter((p: any) => p && typeof p.stock === 'number' && p.stock <= 5)
    .slice(0, 4)
    .forEach((prod: any) => {
      pushTask({
        actionType: 'update_product',
        title: `Restock Low Inventory: ${prod.title}`,
        titleBn: `স্টক সতর্কতা ও রিস্টক: ${prod.titleBn || prod.title}`,
        summary: `Only ${prod.stock} unit(s) left · Suggest restocking +25 units`,
        summaryBn: `মাত্র ${prod.stock}টি বাকি আছে — +২৫ পিস স্টক আপডেট করুন`,
        targetType: 'product',
        targetId: prod.id,
        payload: {
          productId: prod.id,
          stock: Math.max(25, Number(prod.stock || 0) + 25)
        },
        priority: 'low',
        confidence: 85,
        reasoning: 'Product stock dropped to 5 units or below.',
        reasoningBn: 'পণ্যের স্টক ৫ পিসের নিচে নেমে এসেছে।'
      });
    });

  return generated;
}

app.post('/api/ai/autopilot/scan', requireAdminAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const current = loadStoreData() || {};
    const existingQueue = Array.isArray(body.existingQueue)
      ? body.existingQueue
      : Array.isArray(current.aiReviewQueue)
      ? current.aiReviewQueue
      : [];

    const heuristicTasks = buildAutopilotReviewTasks({
      orders: Array.isArray(body.orders) ? body.orders : current.orders || [],
      products: Array.isArray(body.products) ? body.products : current.products || [],
      abandonedCarts: Array.isArray(body.abandonedCarts) ? body.abandonedCarts : current.abandonedCarts || [],
      resellers: Array.isArray(body.resellers) ? body.resellers : current.resellers || [],
      settings: body.settings || current.settings || {},
      existingQueue
    });

    let instructionTasks: any[] = [];
    if (body.instruction && String(body.instruction).trim()) {
      const plan = buildLocalAgentPlan({
        instruction: String(body.instruction),
        role: 'admin',
        lang: body.lang || 'bn',
        context: {
          orders: Array.isArray(body.orders) ? body.orders : current.orders || [],
          products: Array.isArray(body.products) ? body.products : current.products || [],
          customers: Array.isArray(body.customers) ? body.customers : current.customerAccounts || []
        }
      });
      instructionTasks = convertCommandsToReviewTasks(
        plan.commands,
        {
          orders: Array.isArray(body.orders) ? body.orders : current.orders || [],
          preferredCourier: body.settings?.aiAutopilotSettings?.preferredCourier || 'Steadfast'
        },
        body.lang || 'bn'
      );
    }

    const newTasks = [...instructionTasks, ...heuristicTasks];
    const mergedQueue = [...newTasks, ...existingQueue].slice(0, 120);
    current.aiReviewQueue = mergedQueue;
    saveStoreData(current);
    broadcastWs({ type: 'ai_queue:sync', aiReviewQueue: mergedQueue });

    return res.json({
      success: true,
      addedCount: newTasks.length,
      newTasks,
      queue: mergedQueue
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'AI Autopilot scan failed' });
  }
});

app.post('/api/ai/autopilot/queue', requireAdminAuth, (req, res) => {
  try {
    const { tasks } = req.body || {};
    if (!Array.isArray(tasks)) {
      return res.status(400).json({ success: false, error: 'tasks array required' });
    }
    const current = loadStoreData() || {};
    current.aiReviewQueue = tasks.slice(0, 120);
    saveStoreData(current);
    broadcastWs({ type: 'ai_queue:sync', aiReviewQueue: current.aiReviewQueue });
    return res.json({ success: true, queue: current.aiReviewQueue });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to update AI review queue' });
  }
});

// Full Website Maintenance & Health Audit AI Endpoint
app.post('/api/ai/maintenance/audit', requireAdminAuth, (req, res) => {
  try {
    const body = req.body || {};
    const current = loadStoreData() || {};
    const products: any[] = Array.isArray(body.products) ? body.products : (current.products || []);
    const orders: any[] = Array.isArray(body.orders) ? body.orders : (current.orders || []);
    const abandonedCarts: any[] = Array.isArray(body.abandonedCarts) ? body.abandonedCarts : (current.abandonedCarts || []);
    const resellers: any[] = Array.isArray(body.resellers) ? body.resellers : (current.resellers || []);
    const sliders: any[] = Array.isArray(body.sliders) ? body.sliders : (current.sliders || []);
    const settings: any = body.settings || current.settings || {};
    const existingQueue: any[] = Array.isArray(body.existingQueue)
      ? body.existingQueue
      : Array.isArray(current.aiReviewQueue)
      ? current.aiReviewQueue
      : [];

    const nowIso = new Date().toISOString();
    const pendingKeys = new Set(
      existingQueue.filter((t: any) => t?.status === 'pending_review').map((t: any) => `${t.actionType}:${t.targetId}`)
    );

    const issues: {
      id: string;
      area: 'seo' | 'inventory' | 'orders' | 'media' | 'backup' | 'resellers';
      severity: 'critical' | 'warning' | 'healthy';
      title: string;
      titleBn: string;
      detail: string;
      count: number;
    }[] = [];

    const maintenanceTasks: any[] = [];
    const addTask = (task: any) => {
      const k = `${task.actionType}:${task.targetId}`;
      if (pendingKeys.has(k)) return;
      pendingKeys.add(k);
      maintenanceTasks.push({
        ...task,
        id: `aiq-maint-${Date.now()}-${maintenanceTasks.length}-${Math.random().toString(36).slice(2, 6)}`,
        status: 'pending_review',
        createdAt: nowIso
      });
    };

    // 1. SEO & Slug audit on products
    const missingSeoProds = products.filter(
      (p) => p && (!p.seo?.slug || !p.seo?.metaTitle || !p.seo?.metaDescription || !p.seo?.keywords)
    );
    if (missingSeoProds.length > 0) {
      issues.push({
        id: 'audit-seo-prods',
        area: 'seo',
        severity: missingSeoProds.length > 3 ? 'critical' : 'warning',
        title: `${missingSeoProds.length} product(s) missing SEO meta title/description/slug`,
        titleBn: `${missingSeoProds.length}টি পণ্যে SEO মেটা টাইটেল/স্লাগ অসম্পূর্ণ`,
        detail: 'Prepared auto-generated Bangla & English SEO metadata tasks for review.',
        count: missingSeoProds.length
      });
      missingSeoProds.slice(0, 6).forEach((p) => {
        const cleanSlug = String(p.seo?.slug || p.title || p.id || 'product')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 64);
        addTask({
          actionType: 'fix_product_seo',
          title: `Auto-Optimize SEO: ${p.title}`,
          titleBn: `SEO ফিক্স করুন: ${p.titleBn || p.title}`,
          summary: `Slug: /product/${cleanSlug} · Meta title + keywords ready`,
          summaryBn: `লিংক: /product/${cleanSlug} · সম্পূর্ণ বাংলা ও ইংরেজি মেটা ট্যাগ`,
          targetType: 'product',
          targetId: p.id,
          payload: {
            productId: p.id,
            seo: {
              slug: cleanSlug,
              metaTitle: `${p.title} Price in Bangladesh | ${settings.storeName || 'BuyOne BD'}`,
              metaDescription: `Buy ${p.title} at ৳${p.price} with 24-72h Cash on Delivery across 64 districts in Bangladesh.`,
              keywords: `${p.title}, ${p.category || 'Bangladesh Online Shop'}, Cash on Delivery BD`,
              robots: 'index, follow'
            }
          },
          priority: 'medium',
          confidence: 95,
          reasoning: 'Incomplete product SEO reduces Google search visibility and social sharing previews.',
          reasoningBn: 'পণ্যটির SEO স্লাগ বা মেটা ট্যাগ অসম্পূর্ণ থাকায় সার্চ র‍্যাংকিং কমতে পারে।'
        });
      });
    }

    // 2. Inventory low/out-of-stock check
    const lowStockProds = products.filter((p) => p && Number(p.stock || 0) <= 5);
    if (lowStockProds.length > 0) {
      issues.push({
        id: 'audit-stock',
        area: 'inventory',
        severity: lowStockProds.some((p) => Number(p.stock || 0) === 0) ? 'critical' : 'warning',
        title: `${lowStockProds.length} product(s) out of stock or critically low (≤5)`,
        titleBn: `${lowStockProds.length}টি পণ্যের স্টক শেষ বা খুবই কম (≤৫টি)`,
        detail: 'Prepared restock tasks (+30 qty) awaiting your review.',
        count: lowStockProds.length
      });
      lowStockProds.slice(0, 6).forEach((p) => {
        addTask({
          actionType: 'update_product',
          title: `Restock Inventory: ${p.title} (Now: ${p.stock ?? 0})`,
          titleBn: `স্টক রিস্টক: ${p.titleBn || p.title} (বর্তমান: ${p.stock ?? 0})`,
          summary: `Set safe buffer stock to ${Math.max(30, Number(p.stock || 0) + 30)} units`,
          summaryBn: `নিরাপদ স্টক ${Math.max(30, Number(p.stock || 0) + 30)} পিসে আপডেট করুন`,
          targetType: 'product',
          targetId: p.id,
          payload: { productId: p.id, stock: Math.max(30, Number(p.stock || 0) + 30) },
          priority: Number(p.stock || 0) === 0 ? 'high' : 'medium',
          confidence: 90,
          reasoning: 'Prevent lost checkout sales due to zero/low stock.',
          reasoningBn: 'স্টক কম থাকায় অর্ডার মিস হওয়া রোধ করতে রিস্টক সাজেশন।'
        });
      });
    }

    // 3. Broken images & inactive sliders audit
    const missingImgProds = products.filter((p) => p && (!Array.isArray(p.images) || p.images.length === 0 || !p.images[0]));
    const brokenSliders = sliders.filter((s) => s && !s.image);
    if (missingImgProds.length + brokenSliders.length > 0) {
      issues.push({
        id: 'audit-media',
        area: 'media',
        severity: 'warning',
        title: `${missingImgProds.length} product(s) & ${brokenSliders.length} slider(s) need image URLs`,
        titleBn: `${missingImgProds.length}টি পণ্য ও ${brokenSliders.length}টি স্লাইডারে ছবি নেই`,
        detail: 'Use Media Gallery picker in Products or Sliders tab to attach crisp photos.',
        count: missingImgProds.length + brokenSliders.length
      });
    }

    // 4. Orders & Autopilot review
    const operationalTasks = buildAutopilotReviewTasks({
      orders,
      products,
      abandonedCarts,
      resellers,
      settings,
      existingQueue: [...existingQueue, ...maintenanceTasks]
    });
    const combinedNew = [...maintenanceTasks, ...operationalTasks];

    const pendingOrdersCount = orders.filter((o) => o && (o.status === 'pending' || o.status === 'on_hold')).length;
    if (pendingOrdersCount > 0) {
      issues.push({
        id: 'audit-orders',
        area: 'orders',
        severity: pendingOrdersCount > 5 ? 'critical' : 'warning',
        title: `${pendingOrdersCount} pending/hold order(s) awaiting call or confirmation`,
        titleBn: `${pendingOrdersCount}টি পেন্ডিং/হোল্ড অর্ডার কল ও কনফার্মেশনের অপেক্ষায়`,
        detail: 'Review tasks added to AI Control Queue.',
        count: pendingOrdersCount
      });
    }

    const pendingResellersCount = resellers.filter((r) => r && r.status === 'pending').length;
    if (pendingResellersCount > 0) {
      issues.push({
        id: 'audit-resellers',
        area: 'resellers',
        severity: 'warning',
        title: `${pendingResellersCount} reseller application(s) waiting for approval`,
        titleBn: `${pendingResellersCount}টি রিসেলার আবেদন অনুমোদনের অপেক্ষায়`,
        detail: 'One-click approval tasks generated.',
        count: pendingResellersCount
      });
    }

    const backupExists = fs.existsSync(STORE_BACKUP_FILE);
    const backupUpdatedAt = backupExists ? fs.statSync(STORE_BACKUP_FILE).mtime.toISOString() : null;
    if (products.length > 0 && !backupExists) {
      saveStoreData(current);
    }

    const mergedQueue = [...combinedNew, ...existingQueue].slice(0, 120);
    current.aiReviewQueue = mergedQueue;
    saveStoreData(current);
    broadcastWs({ type: 'ai_queue:sync', aiReviewQueue: mergedQueue });

    const penalty = issues.reduce((acc, it) => acc + (it.severity === 'critical' ? 14 : it.severity === 'warning' ? 7 : 0), 0);
    const healthScore = Math.max(42, Math.min(100, 100 - penalty));

    return res.json({
      success: true,
      auditedAt: nowIso,
      healthScore,
      backupProtected: fs.existsSync(STORE_BACKUP_FILE),
      backupUpdatedAt: fs.existsSync(STORE_BACKUP_FILE) ? fs.statSync(STORE_BACKUP_FILE).mtime.toISOString() : backupUpdatedAt,
      metrics: {
        totalProducts: products.length,
        totalOrders: orders.length,
        pendingOrders: pendingOrdersCount,
        lowStockCount: lowStockProds.length,
        missingSeoCount: missingSeoProds.length,
        unrecoveredCarts: abandonedCarts.filter((c) => c && !c.recovered).length,
        pendingResellers: pendingResellersCount
      },
      issues,
      addedCount: combinedNew.length,
      queue: mergedQueue
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Website maintenance audit failed' });
  }
});

// AI RFM Audience Segment & Campaign Generator
app.post('/api/ai/marketing/campaign', requireAdminAuth, async (req, res) => {
  try {
    const { lang = 'bn', segment = 'vip_buyers', goal = 'repeat_order' } = req.body || {};
    const saved = loadStoreData() || {};
    const orders: any[] = Array.isArray(saved.orders) ? saved.orders : [];
    const customers: any[] = Array.isArray(saved.customerAccounts) ? saved.customerAccounts : [];
    const products: any[] = Array.isArray(saved.products) ? saved.products : [];
    const storeName = saved?.settings?.storeName || 'BuyOne BD';
    const topProd = products[0] || { title: 'Trending Gadget', titleBn: 'ট্রেন্ডিং গ্যাজেট', price: 990 };

    // Build real RFM customer stats
    const spendByPhone = new Map<string, { name: string; phone: string; orders: number; totalSpent: number }>();
    orders.forEach((o) => {
      const phone = String(o?.customer?.phone || '').trim();
      if (!phone || o.status === 'cancelled') return;
      const cur = spendByPhone.get(phone) || { name: o?.customer?.name || 'Customer', phone, orders: 0, totalSpent: 0 };
      cur.orders += 1;
      cur.totalSpent += Number(o?.pricing?.total || 0);
      spendByPhone.set(phone, cur);
    });
    customers.forEach((c) => {
      if (c?.phone && !spendByPhone.has(c.phone)) {
        spendByPhone.set(c.phone, { name: c.name || 'Customer', phone: c.phone, orders: 0, totalSpent: 0 });
      }
    });

    const allBuyers = Array.from(spendByPhone.values());
    const vipBuyers = allBuyers.filter((b) => b.totalSpent >= 3000 || b.orders >= 2);
    const inactiveLeads = allBuyers.filter((b) => b.orders === 0);
    const repeatCodBuyers = allBuyers.filter((b) => b.orders === 1);

    const targetList =
      segment === 'vip_buyers'
        ? vipBuyers
        : segment === 'inactive_leads'
        ? inactiveLeads
        : repeatCodBuyers;

    const isEn = lang === 'en';
    const fallbackCampaign = {
      segmentTitle:
        segment === 'vip_buyers'
          ? isEn ? 'VIP Repeat Shoppers' : 'VIP প্রিমিয়াম ক্রেতা'
          : segment === 'inactive_leads'
          ? isEn ? 'Warm Cart / Registered Leads' : 'ওয়ার্ম লিডস ও অসম্পূর্ণ অর্ডার'
          : isEn ? 'First-Time Buyers (Repeat Boost)' : 'নতুন ক্রেতা (রিপিট অফার)',
      whatsappBroadcast: isEn
        ? `Assalamu Alaikum from ${storeName}! Exclusive VIP reward: use code BUYONE15 on ${topProd.title} (৳${topProd.price}) today & get 15% OFF + priority Cash on Delivery.`
        : `আসসালামু আলাইকুম! ${storeName} থেকে স্পেশাল গিফট—আমাদের জনপ্রিয় ${topProd.titleBn || topProd.title} (৳${topProd.price}) অর্ডারে আজই BUYONE15 কুপনে পাচ্ছেন ১৫% বিশেষ ছাড় ও দ্রুত ক্যাশ অন ডেলিভারি!`,
      smsText: `${storeName}: Special 15% OFF on ${topProd.title}. Use BUYONE15 today! COD across BD. Hotline +8801917942662`,
      subject: isEn ? `${storeName} VIP Offer: 15% OFF Inside!` : `${storeName} স্পেশাল ১৫% ছাড় আপনার জন্য!`,
      suggestedCouponCode: 'BUYONE15'
    };

    if (process.env.GEMINI_API_KEY) {
      try {
        const resp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Create a high-converting Bangladesh e-commerce retention campaign in ${isEn ? 'English' : 'Bengali'} for "${storeName}". Target segment: ${segment} (${targetList.length} contacts), Goal: ${goal}, Featured item: ${topProd.title} (৳${topProd.price}). Return JSON with whatsappBroadcast, smsText (max 150 chars), subject, suggestedCouponCode.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                whatsappBroadcast: { type: Type.STRING },
                smsText: { type: Type.STRING },
                subject: { type: Type.STRING },
                suggestedCouponCode: { type: Type.STRING }
              }
            }
          }
        });
        const parsed = JSON.parse(resp?.text || '{}');
        Object.assign(fallbackCampaign, parsed);
      } catch {}
    }

    return res.json({
      success: true,
      segments: {
        totalContacts: allBuyers.length,
        vipCount: vipBuyers.length,
        repeatReadyCount: repeatCodBuyers.length,
        leadsCount: inactiveLeads.length
      },
      recipients: targetList.slice(0, 50),
      campaign: fallbackCampaign
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Campaign generation failed' });
  }
});

function redactSensitiveSettingsForPublic(rawData: any) {
  if (!rawData || typeof rawData !== 'object') return rawData;
  const clone = JSON.parse(JSON.stringify(rawData));
  if (clone.settings && typeof clone.settings === 'object') {
    const s = clone.settings;
    if (s.smtpSettings) {
      s.smtpSettings = { ...s.smtpSettings, pass: '' };
    }
    if (s.courierSettings?.steadfast) {
      s.courierSettings.steadfast = { ...s.courierSettings.steadfast, apiKey: '', secretKey: '' };
    }
    if (s.courierSettings?.pathao) {
      s.courierSettings.pathao = { ...s.courierSettings.pathao, clientSecret: '', password: '' };
    }
    if (s.courierSettings?.redx) {
      s.courierSettings.redx = { ...s.courierSettings.redx, token: '' };
    }
    if (s.courierSettings?.paperfly) {
      s.courierSettings.paperfly = { ...s.courierSettings.paperfly, apiKey: '', password: '' };
    }
    if (s.courierSettings?.sundarban) {
      s.courierSettings.sundarban = { ...s.courierSettings.sundarban, apiKey: '' };
    }
    if (s.marketingSettings?.facebookPixel) {
      s.marketingSettings.facebookPixel = { ...s.marketingSettings.facebookPixel, accessToken: '' };
    }
    if (s.marketingSettings?.whatsappCloudApi) {
      s.marketingSettings.whatsappCloudApi = { ...s.marketingSettings.whatsappCloudApi, accessToken: '', verifyToken: '' };
    }
    if (s.aiSettings) {
      s.aiSettings = { ...s.aiSettings, geminiApiKey: '', openaiApiKey: '', claudeApiKey: '' };
    }
    if (s.n8nAutomation) {
      s.n8nAutomation = { ...s.n8nAutomation, webhookSecret: '', webhookUrl: '' };
    }
    if (s.hostingerDbSettings) {
      s.hostingerDbSettings = {
        ...s.hostingerDbSettings,
        password: '',
        phpBridgeSecret: ''
      };
    }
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
    if (s.globalMarketingSettings) {
      s.globalMarketingSettings = {
        ...s.globalMarketingSettings,
        smsApiKey: ''
      };
    }
    if (s.socialAutoConfig && typeof s.socialAutoConfig === 'object') {
      const redactedSocial: Record<string, any> = {};
      for (const [k, ch] of Object.entries<any>(s.socialAutoConfig)) {
        redactedSocial[k] = ch ? { ...ch, accessToken: '', webhookUrl: '', verifyToken: '' } : ch;
      }
      s.socialAutoConfig = redactedSocial;
    }
  }
  if (Array.isArray(clone.resellers)) {
    clone.resellers = clone.resellers.map((r: any) => ({ ...r, password: '' }));
  }
  if (Array.isArray(clone.wholesalers)) {
    clone.wholesalers = clone.wholesalers.map((w: any) => ({ ...w, password: '' }));
  }
  if (Array.isArray(clone.affiliates)) {
    clone.affiliates = clone.affiliates.map((a: any) => ({ ...a, password: '' }));
  }
  return clone;
}

function stripAdminOnlyBlobsForStorefront(data: any) {
  if (!data || typeof data !== 'object') return data;
  const {
    adminCredentials: _adminCredentials,
    securityLogs: _securityLogs,
    socialPosts: _socialPosts,
    mediaLibrary: _mediaLibrary,
    visitorLogs: _visitorLogs,
    bulkSmsLogs: _bulkSmsLogs,
    aiTeamBriefings: _aiTeamBriefings,
    autoMarketingLogs: _autoMarketingLogs,
    expenses: _expenses,
    customerAccounts: _customerAccounts,
    abandonedCarts: _abandonedCarts,
    walletTopUps: _walletTopUps,
    resellerPayouts: _resellerPayouts,
    resellerTopUps: _resellerTopUps,
    wholesaleQuotes: _wholesaleQuotes,
    affiliateConversions: _affiliateConversions,
    affiliatePayouts: _affiliatePayouts,
    aiReviewQueue: _aiReviewQueue,
    chatInquiries: _chatInquiries,
    whatsappMessages: _whatsappMessages,
    marketingLeads: _marketingLeads,
    messengerContacts: _messengerContacts,
    messengerMessages: _messengerMessages,
    socialInboxMessages: _socialInboxMessages,
    userNotifications: _userNotifications,
    supportChats: _supportChats,
    browserCalls: _browserCalls,
    ...storefrontCore
  } = data;
  return storefrontCore;
}

function redactOrderForPublic(o: any) {
  if (!o || typeof o !== 'object') return o;
  return {
    id: o.id,
    status: o.status,
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    items: Array.isArray(o.items)
      ? o.items.map((it: any) => ({
          productId: it?.productId,
          quantity: Math.max(1, Number(it?.quantity) || 1)
        }))
      : [],
    customer: {
      name: 'Verified Buyer',
      phone: '',
      district: o.customer?.district || '',
      address: '',
      thana: '',
      note: ''
    }
  };
}

app.get('/api/store/sync', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const data = loadStoreData();
  const activeClients = Math.max(1, activeWsClients.size);
  const sinceVersion = Number(req.query?.sinceVersion || 0);
  const currentVersion = Number(data?.storeDataVersion || 0);
  const isAdminSession = isVerifiedAdminRequest(req);
  if (sinceVersion > 0 && currentVersion > 0 && sinceVersion === currentVersion) {
    return res.json({
      success: true,
      unchanged: true,
      storeDataVersion: currentVersion,
      activeClients
    });
  }
  const shouldMask = data?.settings?.securitySettings?.maskPublicSecrets !== false;
  let responseData = !isAdminSession && shouldMask ? redactSensitiveSettingsForPublic(data) : data;
  if (!isAdminSession) {
    responseData = stripAdminOnlyBlobsForStorefront(responseData);
  }
  const rawCleanOrders = Array.isArray(responseData?.orders)
    ? responseData.orders.filter((o: any) => o && o.id && !DEMO_FAKE_ORDER_IDS.has(String(o.id)))
    : [];
  const cleanOrders = isAdminSession ? rawCleanOrders : rawCleanOrders.map(redactOrderForPublic);
  const cleanAbandoned = Array.isArray(responseData?.abandonedCarts)
    ? responseData.abandonedCarts.filter((c: any) => c && c.id && !DEMO_FAKE_ABANDONED_CART_IDS.has(String(c.id)))
    : [];
  const activeOrigin = resolvePublicOrigin(req, data);
  const normalizedSocialPosts = Array.isArray(responseData?.socialPosts)
    ? responseData.socialPosts.map((p: any) => normalizeSocialPostMediaUrls(p, activeOrigin))
    : responseData?.socialPosts;
  return res.json({
    success: true,
    data: {
      ...(responseData || {}),
      socialPosts: normalizedSocialPosts,
      orders: cleanOrders,
      abandonedCarts: isAdminSession ? cleanAbandoned : [],
      productViews: data?.productViews || {},
      storeDataVersion: data?.storeDataVersion || Date.now(),
      activeClients
    }
  });
});

// Backend Product Reviews API (Unique per-product verified reviews persisted on server)
app.get('/api/reviews', (req, res) => {
  const saved = loadStoreData() || {};
  const productId = String(req.query?.productId || '').trim();
  const allReviews = Array.isArray(saved.reviews) ? saved.reviews : [];
  const filtered = productId
    ? allReviews.filter((r: any) => r && r.productId === productId && r.isApproved !== false)
    : allReviews.filter((r: any) => r && r.isApproved !== false);
  const prod = productId ? (saved.products || []).find((p: any) => p.id === productId) : null;
  return res.json({
    success: true,
    reviews: filtered,
    reviewsCount: prod ? Number(prod.reviewsCount) || filtered.length : filtered.length,
    soldCount: prod ? Number(prod.soldCount) || 0 : undefined
  });
});

app.post('/api/reviews', (req, res) => {
  try {
    const clean = sanitizeInput(req.body || {});
    const productId = String(clean.productId || '').trim();
    const customerName = String(clean.customerName || '').trim().slice(0, 120);
    const comment = String(clean.comment || '').trim().slice(0, 1500);
    const rating = Math.min(5, Math.max(1, Math.round(Number(clean.rating) || 5)));
    if (!productId || !customerName || !comment) {
      return res.status(400).json({ success: false, error: 'productId, customerName, and comment are required.' });
    }
    const saved = loadStoreData() || {};
    const newReview = {
      id: clean.id || `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId,
      customerName,
      rating,
      comment,
      date: clean.date || new Date().toLocaleDateString(),
      verifiedPurchase: true,
      isApproved: true
    };
    const prevReviews = Array.isArray(saved.reviews) ? saved.reviews : [];
    saved.reviews = [newReview, ...prevReviews.filter((r: any) => r?.id !== newReview.id)];
    saved.storeDataVersion = Date.now();
    saved.lastUpdated = new Date().toISOString();
    saveStoreData(saved);
    broadcastWs({ type: 'cache:purge', dataVersion: saved.storeDataVersion, reason: 'review_added' });
    return res.json({ success: true, review: newReview, storeDataVersion: saved.storeDataVersion });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to save review' });
  }
});

app.post('/api/store/sync', requireAdminAuth, (req, res) => {
  const {
    products,
    orders,
    settings,
    spinRewards,
    categories,
    sliders,
    customerAccounts,
    walletTopUps,
    abandonedCarts,
    reviews,
    priceAlerts,
    waitlist,
    resellers,
    resellerPayouts,
    resellerTopUps,
    wholesalers,
    wholesaleQuotes,
    blogs,
    affiliates,
    affiliateConversions,
    affiliatePayouts,
    bulkSmsLogs,
    users,
    mediaLibrary
  } = req.body || {};

  const current = loadStoreData() || {};
  const deletedIds: string[] = Array.isArray(current.deletedOrderIds) ? current.deletedOrderIds : [];
  const mergedOrders = Array.isArray(orders)
    ? mergeOrdersById(orders, Array.isArray(current.orders) ? current.orders : [], deletedIds)
    : current.orders;

  let mergedSettings = settings !== undefined ? settings : current.settings;
  if (settings && current.settings) {
    // Preserve server-side secrets if an incoming storefront sync passed masked empty strings
    mergedSettings = {
      ...settings,
      smtpSettings: {
        ...(current.settings.smtpSettings || {}),
        ...(settings.smtpSettings || {}),
        pass: settings.smtpSettings?.pass || current.settings.smtpSettings?.pass || ''
      },
      hostingerDbSettings: {
        ...(current.settings.hostingerDbSettings || {}),
        ...(settings.hostingerDbSettings || {}),
        password: settings.hostingerDbSettings?.password || current.settings.hostingerDbSettings?.password || '',
        phpBridgeSecret:
          settings.hostingerDbSettings?.phpBridgeSecret ||
          current.settings.hostingerDbSettings?.phpBridgeSecret ||
          ''
      },
      securitySettings: (() => {
        const curSec = current.settings.securitySettings || {};
        const incSec = settings.securitySettings || {};
        const rawNewPin = typeof incSec.adminPin === 'string' ? incSec.adminPin.trim() : '';
        const nextHash = rawNewPin
          ? hashAdminPassword(rawNewPin)
          : curSec.adminPinHash || '';
        const nextLegacyPin = rawNewPin ? '' : curSec.adminPin || '';
        return {
          ...curSec,
          ...incSec,
          adminPin: nextLegacyPin,
          adminPinHash: nextHash,
          adminPinConfigured: Boolean(nextHash || nextLegacyPin)
        };
      })(),
      globalMarketingSettings: {
        ...(current.settings.globalMarketingSettings || {}),
        ...(settings.globalMarketingSettings || {}),
        smsApiKey:
          settings.globalMarketingSettings?.smsApiKey ||
          current.settings.globalMarketingSettings?.smsApiKey ||
          ''
      },
      courierSettings: {
        ...(current.settings.courierSettings || {}),
        ...(settings.courierSettings || {}),
        steadfast: {
          ...(current.settings.courierSettings?.steadfast || {}),
          ...(settings.courierSettings?.steadfast || {}),
          apiKey: settings.courierSettings?.steadfast?.apiKey || current.settings.courierSettings?.steadfast?.apiKey || '',
          secretKey: settings.courierSettings?.steadfast?.secretKey || current.settings.courierSettings?.steadfast?.secretKey || ''
        },
        pathao: {
          ...(current.settings.courierSettings?.pathao || {}),
          ...(settings.courierSettings?.pathao || {}),
          clientSecret: settings.courierSettings?.pathao?.clientSecret || current.settings.courierSettings?.pathao?.clientSecret || '',
          password: settings.courierSettings?.pathao?.password || current.settings.courierSettings?.pathao?.password || ''
        },
        redx: {
          ...(current.settings.courierSettings?.redx || {}),
          ...(settings.courierSettings?.redx || {}),
          token: settings.courierSettings?.redx?.token || current.settings.courierSettings?.redx?.token || ''
        },
        paperfly: {
          ...(current.settings.courierSettings?.paperfly || {}),
          ...(settings.courierSettings?.paperfly || {}),
          apiKey: settings.courierSettings?.paperfly?.apiKey || current.settings.courierSettings?.paperfly?.apiKey || '',
          password: settings.courierSettings?.paperfly?.password || current.settings.courierSettings?.paperfly?.password || ''
        },
        sundarban: {
          ...(current.settings.courierSettings?.sundarban || {}),
          ...(settings.courierSettings?.sundarban || {}),
          apiKey: settings.courierSettings?.sundarban?.apiKey || current.settings.courierSettings?.sundarban?.apiKey || ''
        }
      },
      marketingSettings: {
        ...(current.settings.marketingSettings || {}),
        ...(settings.marketingSettings || {}),
        facebookPixel: {
          ...(current.settings.marketingSettings?.facebookPixel || {}),
          ...(settings.marketingSettings?.facebookPixel || {}),
          accessToken:
            settings.marketingSettings?.facebookPixel?.accessToken ||
            current.settings.marketingSettings?.facebookPixel?.accessToken ||
            ''
        },
        whatsappCloudApi: {
          ...(current.settings.marketingSettings?.whatsappCloudApi || {}),
          ...(settings.marketingSettings?.whatsappCloudApi || {}),
          accessToken:
            settings.marketingSettings?.whatsappCloudApi?.accessToken ||
            current.settings.marketingSettings?.whatsappCloudApi?.accessToken ||
            '',
          verifyToken:
            settings.marketingSettings?.whatsappCloudApi?.verifyToken ||
            current.settings.marketingSettings?.whatsappCloudApi?.verifyToken ||
            ''
        }
      },
      aiSettings: {
        ...(current.settings.aiSettings || {}),
        ...(settings.aiSettings || {}),
        geminiApiKey: settings.aiSettings?.geminiApiKey || current.settings.aiSettings?.geminiApiKey || '',
        openaiApiKey: settings.aiSettings?.openaiApiKey || current.settings.aiSettings?.openaiApiKey || '',
        claudeApiKey: settings.aiSettings?.claudeApiKey || current.settings.aiSettings?.claudeApiKey || ''
      },
      n8nAutomation: {
        ...(current.settings.n8nAutomation || {}),
        ...(settings.n8nAutomation || {}),
        webhookSecret:
          settings.n8nAutomation?.webhookSecret || current.settings.n8nAutomation?.webhookSecret || '',
        webhookUrl:
          settings.n8nAutomation?.webhookUrl || current.settings.n8nAutomation?.webhookUrl || ''
      },
      socialAutoConfig: (() => {
        const nextCfg: Record<string, any> = {
          ...(current.settings.socialAutoConfig || {}),
          ...(settings.socialAutoConfig || {})
        };
        for (const k of Object.keys(nextCfg)) {
          const curCh = current.settings.socialAutoConfig?.[k] || {};
          const incCh = settings.socialAutoConfig?.[k] || {};
          nextCfg[k] = {
            ...curCh,
            ...incCh,
            accessToken: incCh.accessToken || curCh.accessToken || '',
            webhookUrl: incCh.webhookUrl || curCh.webhookUrl || '',
            verifyToken: incCh.verifyToken || curCh.verifyToken || ''
          };
        }
        return nextCfg;
      })()
    };
  }

  const preservePasswords = (incomingList: any[], prevList: any[]) =>
    incomingList.map((item) => {
      if (!item || item.password) return item;
      const old = Array.isArray(prevList) ? prevList.find((x) => x && x.id === item.id) : null;
      return old?.password ? { ...item, password: old.password } : item;
    });

  const unionMergePartners = (incomingList: any[], currentList: any[]) => {
    const map = new Map<string, any>();
    (Array.isArray(currentList) ? currentList : []).forEach((item) => {
      if (item && item.id) map.set(item.id, item);
    });
    (Array.isArray(incomingList) ? incomingList : []).forEach((item) => {
      if (!item || !item.id) return;
      const prev = map.get(item.id);
      if (!prev) {
        map.set(item.id, item);
        return;
      }
      const prevTs = new Date(prev.updatedAt || prev.createdAt || 0).getTime();
      const incTs = new Date(item.updatedAt || item.createdAt || 0).getTime();
      const winner = incTs >= prevTs ? { ...prev, ...item } : { ...item, ...prev };
      if (!winner.password && prev.password) winner.password = prev.password;
      map.set(item.id, winner);
    });
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
  };

  const unionMergeById = (incomingList: any[], currentList: any[]) => {
    const map = new Map<string, any>();
    (Array.isArray(currentList) ? currentList : []).forEach((item) => {
      if (item && item.id) map.set(item.id, item);
    });
    (Array.isArray(incomingList) ? incomingList : []).forEach((item) => {
      if (!item || !item.id) return;
      const prev = map.get(item.id);
      map.set(item.id, prev ? { ...prev, ...item } : item);
    });
    return Array.from(map.values());
  };

  const allowEmptyOverwrite = Boolean(req.body?.allowEmptyOverwrite);
  const preserveNonEmpty = <T,>(incoming: T[] | undefined, existing: T[] | undefined): T[] | undefined => {
    if (incoming === undefined) return existing;
    if (Array.isArray(incoming) && incoming.length === 0 && Array.isArray(existing) && existing.length > 0 && !allowEmptyOverwrite) {
      return existing;
    }
    return incoming;
  };

  const deletedProductSet = new Set<string>([
    ...REMOVED_TEST_PRODUCT_IDS,
    ...(Array.isArray(current.deletedProductIds) ? current.deletedProductIds : []).map((x: any) => String(x || ''))
  ]);
  const buildTombstoneSet = (key: string) =>
    new Set<string>((Array.isArray(current[key]) ? current[key] : []).map((x: any) => String(x || '')).filter(Boolean));
  const filterTombstoned = (list: any[] | undefined, tombstones: Set<string>) =>
    Array.isArray(list) ? list.filter((item: any) => item && !tombstones.has(String(item.id || ''))) : list;

  const delCatSet = buildTombstoneSet('deletedCategoryIds');
  const delSliderSet = buildTombstoneSet('deletedSliderIds');
  const delMediaSet = buildTombstoneSet('deletedMediaIds');
  const delBlogSet = buildTombstoneSet('deletedBlogIds');
  const delReviewSet = buildTombstoneSet('deletedReviewIds');
  const delUserSet = buildTombstoneSet('deletedUserIds');
  const delPartnerSet = buildTombstoneSet('deletedPartnerIds');
  const delSocialSet = buildTombstoneSet('deletedSocialPostIds');
  const delExpenseSet = buildTombstoneSet('deletedExpenseIds');
  const delWaitlistSet = buildTombstoneSet('deletedWaitlistIds');
  const delCartSet = buildTombstoneSet('deletedCartIds');
  const delSpinSet = buildTombstoneSet('deletedSpinRewardIds');
  const delTopUpSet = buildTombstoneSet('deletedWalletTopUpIds');
  const delAlertSet = buildTombstoneSet('deletedPriceAlertIds');
  const delSmsSet = buildTombstoneSet('deletedSmsLogIds');
  const delInquirySet = buildTombstoneSet('deletedInquiryIds');
  const delLeadSet = buildTombstoneSet('deletedLeadIds');
  const delSupportSet = buildTombstoneSet('deletedSupportChatIds');
  const delWaSet = buildTombstoneSet('deletedWhatsappLogIds');

  const sanitizedIncomingProducts = Array.isArray(products)
    ? products.filter((p: any) => p && !deletedProductSet.has(String(p.id || '')) && !isLiteralTestProduct(p))
    : products;
  const sanitizedCurrentProducts = Array.isArray(current.products)
    ? current.products.filter((p: any) => p && !deletedProductSet.has(String(p.id || '')) && !isLiteralTestProduct(p))
    : current.products;

  const externalizedProducts = Array.isArray(sanitizedIncomingProducts)
    ? sanitizedIncomingProducts.map((p: any) => ({
        ...p,
        images: Array.isArray(p?.images)
          ? p.images.map((im: string) => externalizeBase64ImageString(im, `prod-${String(p.id || 'item').replace(/[^a-z0-9]/gi, '')}`))
          : p?.images
      }))
    : sanitizedIncomingProducts;

  const cleanIncomingMedia = Array.isArray(mediaLibrary)
    ? mediaLibrary.filter((m: any) => m && typeof m.url === 'string' && m.url.trim().length > 0 && !delMediaSet.has(String(m.id || '')))
    : undefined;
  const cleanCurrentMedia = Array.isArray(current.mediaLibrary)
    ? current.mediaLibrary.filter((m: any) => m && typeof m.url === 'string' && m.url.trim().length > 0 && !delMediaSet.has(String(m.id || '')))
    : current.mediaLibrary;

  const updated = externalizeStoreMediaDeep({
    ...current,
    deletedProductIds: Array.from(deletedProductSet).slice(0, 300),
    products: preserveNonEmpty(externalizedProducts, sanitizedCurrentProducts),
    orders: mergedOrders,
    settings: mergedSettings,
    spinRewards: filterTombstoned(preserveNonEmpty(spinRewards, current.spinRewards), delSpinSet),
    categories: filterTombstoned(preserveNonEmpty(categories, current.categories), delCatSet),
    sliders: filterTombstoned(preserveNonEmpty(sliders, current.sliders), delSliderSet),
    customerAccounts: Array.isArray(customerAccounts)
      ? unionMergePartners(
          preservePasswords(
            customerAccounts.map((acc: any) =>
              acc && typeof acc === 'object'
                ? {
                    ...acc,
                    lifetimeWalletBalance: Number(acc.lifetimeWalletBalance ?? acc.walletBalance ?? 0)
                  }
                : acc
            ),
            current.customerAccounts
          ),
          current.customerAccounts
        )
      : current.customerAccounts,
    walletTopUps: filterTombstoned(walletTopUps !== undefined ? walletTopUps : current.walletTopUps, delTopUpSet),
    abandonedCarts: filterTombstoned(
      (abandonedCarts !== undefined ? abandonedCarts : current.abandonedCarts || []).filter(
        (c: any) => c && c.id && !DEMO_FAKE_ABANDONED_CART_IDS.has(String(c.id))
      ),
      delCartSet
    ),
    reviews: filterTombstoned(preserveNonEmpty(reviews, current.reviews), delReviewSet),
    priceAlerts: filterTombstoned(priceAlerts !== undefined ? priceAlerts : current.priceAlerts, delAlertSet),
    waitlist: filterTombstoned(waitlist !== undefined ? waitlist : current.waitlist, delWaitlistSet),
    resellers: Array.isArray(resellers)
      ? filterTombstoned(unionMergePartners(preservePasswords(resellers, current.resellers), current.resellers), delPartnerSet)
      : filterTombstoned(current.resellers, delPartnerSet),
    resellerPayouts: Array.isArray(resellerPayouts)
      ? filterTombstoned(unionMergeById(resellerPayouts, current.resellerPayouts), delPartnerSet)
      : filterTombstoned(current.resellerPayouts, delPartnerSet),
    resellerTopUps: Array.isArray(resellerTopUps)
      ? filterTombstoned(unionMergeById(resellerTopUps, current.resellerTopUps), delPartnerSet)
      : filterTombstoned(current.resellerTopUps, delPartnerSet),
    wholesalers: Array.isArray(wholesalers)
      ? filterTombstoned(unionMergePartners(preservePasswords(wholesalers, current.wholesalers), current.wholesalers), delPartnerSet)
      : filterTombstoned(current.wholesalers, delPartnerSet),
    wholesaleQuotes: Array.isArray(wholesaleQuotes)
      ? filterTombstoned(unionMergeById(wholesaleQuotes, current.wholesaleQuotes), delPartnerSet)
      : filterTombstoned(current.wholesaleQuotes, delPartnerSet),
    blogs: blogs !== undefined ? filterTombstoned(preserveNonEmpty(blogs, current.blogs), delBlogSet) : filterTombstoned(current.blogs, delBlogSet),
    affiliates: Array.isArray(affiliates)
      ? filterTombstoned(unionMergePartners(preservePasswords(affiliates, current.affiliates), current.affiliates), delPartnerSet)
      : filterTombstoned(current.affiliates, delPartnerSet),
    affiliateConversions: Array.isArray(affiliateConversions)
      ? unionMergeById(affiliateConversions, current.affiliateConversions)
      : current.affiliateConversions,
    affiliatePayouts: Array.isArray(affiliatePayouts)
      ? filterTombstoned(unionMergeById(affiliatePayouts, current.affiliatePayouts), delPartnerSet)
      : filterTombstoned(current.affiliatePayouts, delPartnerSet),
    bulkSmsLogs: filterTombstoned(bulkSmsLogs !== undefined ? bulkSmsLogs : current.bulkSmsLogs, delSmsSet),
    whatsappMessages: Array.isArray(req.body?.whatsappMessages)
      ? filterTombstoned(unionMergeById(req.body.whatsappMessages, current.whatsappMessages), delWaSet)
      : filterTombstoned(current.whatsappMessages, delWaSet),
    aiReviewQueue: Array.isArray(req.body?.aiReviewQueue)
      ? unionMergeById(req.body.aiReviewQueue, current.aiReviewQueue)
      : current.aiReviewQueue,
    chatInquiries: Array.isArray(req.body?.chatInquiries)
      ? filterTombstoned(unionMergeById(req.body.chatInquiries, current.chatInquiries), delInquirySet)
      : filterTombstoned(current.chatInquiries || [], delInquirySet),
    socialPosts: Array.isArray(req.body?.socialPosts)
      ? filterTombstoned(unionMergeById(req.body.socialPosts, current.socialPosts), delSocialSet)
      : filterTombstoned(current.socialPosts || [], delSocialSet),
    expenses: Array.isArray(req.body?.expenses)
      ? filterTombstoned(unionMergeById(req.body.expenses, current.expenses), delExpenseSet)
      : filterTombstoned(current.expenses || [], delExpenseSet),
    supportChats: filterTombstoned(current.supportChats, delSupportSet),
    aiTeamBriefings: Array.isArray(req.body?.aiTeamBriefings)
      ? unionMergeById(req.body.aiTeamBriefings, current.aiTeamBriefings)
      : current.aiTeamBriefings || [],
    autoMarketingLogs: Array.isArray(req.body?.autoMarketingLogs)
      ? unionMergeById(req.body.autoMarketingLogs, current.autoMarketingLogs)
      : current.autoMarketingLogs || [],
    userNotifications: Array.isArray(req.body?.userNotifications)
      ? unionMergeById(req.body.userNotifications, current.userNotifications)
          .sort((a: any, b: any) => new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime())
          .slice(0, 120)
      : current.userNotifications || [],
    users: filterTombstoned(preserveNonEmpty(users, current.users), delUserSet),
    mediaLibrary: preserveNonEmpty(cleanIncomingMedia, cleanCurrentMedia),
    marketingLeads: Array.isArray(req.body?.marketingLeads)
      ? filterTombstoned(unionMergeById(req.body.marketingLeads, current.marketingLeads), delLeadSet)
      : filterTombstoned(current.marketingLeads || [], delLeadSet),
    messengerContacts: Array.isArray(req.body?.messengerContacts)
      ? unionMergeById(req.body.messengerContacts, current.messengerContacts)
      : current.messengerContacts || [],
    messengerMessages: Array.isArray(req.body?.messengerMessages)
      ? unionMergeById(req.body.messengerMessages, current.messengerMessages)
      : current.messengerMessages || [],
    socialInboxMessages: Array.isArray(req.body?.socialInboxMessages)
      ? unionMergeById(req.body.socialInboxMessages, current.socialInboxMessages)
      : current.socialInboxMessages || [],
    productViews: current.productViews || {},
    storeDataVersion: Date.now(),
    lastUpdated: new Date().toISOString()
  }, 'sync');
  saveStoreData(updated);
  broadcastWs({
    type: 'cache:purge',
    dataVersion: updated.storeDataVersion,
    reason: 'store_sync'
  });
  const isAdminSession = isVerifiedAdminRequest(req);
  const shouldMask = updated?.settings?.securitySettings?.maskPublicSecrets !== false;
  let payloadOut = !isAdminSession && shouldMask ? redactSensitiveSettingsForPublic(updated) : updated;
  if (!isAdminSession) payloadOut = stripAdminOnlyBlobsForStorefront(payloadOut);
  return res.json({
    success: true,
    message: 'Store synchronized',
    data: {
      ...payloadOut,
      productViews: updated.productViews || {},
      storeDataVersion: updated.storeDataVersion,
      activeClients: Math.max(1, activeWsClients.size)
    }
  });
});

// Safe Rolling Backup & Restore Endpoints (Guarantees No Data Loss)
app.get('/api/store/backup', requireAdminAuth, (_req, res) => {
  try {
    const hasBackup = fs.existsSync(STORE_BACKUP_FILE);
    const hasMain = fs.existsSync(STORE_FILE);
    const backup = hasBackup ? JSON.parse(fs.readFileSync(STORE_BACKUP_FILE, 'utf-8')) : loadStoreData();
    return res.json({
      success: true,
      hasBackup: hasBackup || hasMain,
      backupUpdatedAt: hasBackup
        ? fs.statSync(STORE_BACKUP_FILE).mtime.toISOString()
        : hasMain
        ? fs.statSync(STORE_FILE).mtime.toISOString()
        : null,
      counts: {
        products: Array.isArray(backup?.products) ? backup.products.length : 0,
        orders: Array.isArray(backup?.orders) ? backup.orders.length : 0,
        customers: Array.isArray(backup?.customerAccounts) ? backup.customerAccounts.length : 0,
        resellers: Array.isArray(backup?.resellers) ? backup.resellers.length : 0,
        sliders: Array.isArray(backup?.sliders) ? backup.sliders.length : 0
      },
      snapshot: backup ? redactSensitiveSettingsForPublic(backup) : null
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Backup inspect failed' });
  }
});

app.post('/api/store/backup/restore', requireAdminAuth, (_req, res) => {
  try {
    if (!fs.existsSync(STORE_BACKUP_FILE)) {
      const current = loadStoreData();
      if (!current) {
        return res.status(404).json({ success: false, error: 'No backup file exists yet.' });
      }
      saveStoreData(current);
      return res.json({ success: true, restored: true, data: redactSensitiveSettingsForPublic(current) });
    }
    const backup = JSON.parse(fs.readFileSync(STORE_BACKUP_FILE, 'utf-8'));
    fs.writeFileSync(STORE_FILE, JSON.stringify(backup, null, 2), 'utf-8');
    return res.json({ success: true, restored: true, data: redactSensitiveSettingsForPublic(backup) });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Backup restore failed' });
  }
});

function escapeSqlLiteral(val: any): string {
  if (val === null || val === undefined) return 'NULL';
  const str = String(val)
    .replace(/\\/g, '\\\\')
    .replace(/\0/g, '\\0')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/'/g, "''");
  return `'${str}'`;
}

function buildFullSqlDump(saved: any, rawPrefix = 'buyone_'): string {
  const p = String(rawPrefix || 'buyone_').replace(/[^a-zA-Z0-9_]/g, '') || 'buyone_';
  const lines: string[] = [
    `-- BuyOne BD Complete Database SQL Backup (Schema + All Data Records)`,
    `-- Generated At: ${new Date().toISOString()}`,
    `SET NAMES utf8mb4;`,
    `SET FOREIGN_KEY_CHECKS = 0;`,
    ``,
    `CREATE TABLE IF NOT EXISTS \`${p}store_kv\` (`,
    `  \`kv_key\` VARCHAR(100) NOT NULL PRIMARY KEY,`,
    `  \`kv_value\` LONGTEXT NOT NULL,`,
    `  \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`,
    `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    ``,
    `CREATE TABLE IF NOT EXISTS \`${p}orders\` (`,
    `  \`id\` VARCHAR(64) NOT NULL PRIMARY KEY,`,
    `  \`customer_name\` VARCHAR(160) NOT NULL,`,
    `  \`customer_phone\` VARCHAR(32) NOT NULL,`,
    `  \`district\` VARCHAR(120) NOT NULL,`,
    `  \`total\` DECIMAL(12,2) NOT NULL DEFAULT 0,`,
    `  \`status\` VARCHAR(32) NOT NULL DEFAULT 'pending',`,
    `  \`source\` VARCHAR(16) NOT NULL DEFAULT 'online',`,
    `  \`payload_json\` LONGTEXT NOT NULL,`,
    `  \`created_at\` VARCHAR(64) NOT NULL,`,
    `  \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`,
    `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    ``,
    `CREATE TABLE IF NOT EXISTS \`${p}products\` (`,
    `  \`id\` VARCHAR(64) NOT NULL PRIMARY KEY,`,
    `  \`title\` VARCHAR(255) NOT NULL,`,
    `  \`category\` VARCHAR(120) DEFAULT '',`,
    `  \`price\` DECIMAL(12,2) NOT NULL DEFAULT 0,`,
    `  \`stock\` INT NOT NULL DEFAULT 0,`,
    `  \`barcode\` VARCHAR(120) DEFAULT '',`,
    `  \`payload_json\` LONGTEXT NOT NULL,`,
    `  \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`,
    `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    ``,
    `CREATE TABLE IF NOT EXISTS \`${p}customers\` (`,
    `  \`phone\` VARCHAR(32) NOT NULL PRIMARY KEY,`,
    `  \`name\` VARCHAR(160) NOT NULL,`,
    `  \`email\` VARCHAR(160) DEFAULT '',`,
    `  \`wallet_balance\` DECIMAL(12,2) DEFAULT 0,`,
    `  \`loyalty_points\` INT DEFAULT 0,`,
    `  \`payload_json\` LONGTEXT NOT NULL,`,
    `  \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`,
    `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`,
    ``
  ];

  const kvCollections: [string, any][] = [
    ['full_backup_json', saved || {}],
    ['settings_json', saved?.settings || {}],
    ['categories_json', saved?.categories || []],
    ['sliders_json', saved?.sliders || []],
    ['reviews_json', saved?.reviews || []],
    ['resellers_json', saved?.resellers || []],
    ['wholesalers_json', saved?.wholesalers || []],
    ['affiliates_json', saved?.affiliates || []],
    ['blogs_json', saved?.blogs || []],
    ['waitlist_json', saved?.waitlist || []],
    ['abandoned_carts_json', saved?.abandonedCarts || []],
    ['expenses_json', saved?.expenses || []],
    ['chat_inquiries_json', saved?.chatInquiries || []]
  ];

  for (const [k, v] of kvCollections) {
    lines.push(
      `INSERT INTO \`${p}store_kv\` (\`kv_key\`, \`kv_value\`) VALUES (${escapeSqlLiteral(k)}, ${escapeSqlLiteral(
        JSON.stringify(v)
      )}) ON DUPLICATE KEY UPDATE \`kv_value\` = VALUES(\`kv_value\`);`
    );
  }
  lines.push('');

  const ordersArr: any[] = Array.isArray(saved?.orders) ? saved.orders : [];
  for (const ord of ordersArr) {
    if (!ord?.id) continue;
    lines.push(
      `INSERT INTO \`${p}orders\` (\`id\`, \`customer_name\`, \`customer_phone\`, \`district\`, \`total\`, \`status\`, \`source\`, \`payload_json\`, \`created_at\`) VALUES (${escapeSqlLiteral(
        String(ord.id)
      )}, ${escapeSqlLiteral(String(ord.customer?.name || 'Customer').slice(0, 160))}, ${escapeSqlLiteral(
        String(ord.customer?.phone || '').slice(0, 32)
      )}, ${escapeSqlLiteral(String(ord.customer?.district || '').slice(0, 120))}, ${Number(
        ord.pricing?.total || 0
      )}, ${escapeSqlLiteral(String(ord.status || 'pending').slice(0, 32))}, ${escapeSqlLiteral(
        String(ord.source || 'online').slice(0, 16)
      )}, ${escapeSqlLiteral(JSON.stringify(ord))}, ${escapeSqlLiteral(
        String(ord.createdAt || new Date().toISOString()).slice(0, 64)
      )}) ON DUPLICATE KEY UPDATE \`status\` = VALUES(\`status\`), \`total\` = VALUES(\`total\`), \`payload_json\` = VALUES(\`payload_json\`);`
    );
  }
  lines.push('');

  const prodsArr: any[] = Array.isArray(saved?.products) ? saved.products : [];
  for (const prod of prodsArr) {
    if (!prod?.id) continue;
    lines.push(
      `INSERT INTO \`${p}products\` (\`id\`, \`title\`, \`category\`, \`price\`, \`stock\`, \`barcode\`, \`payload_json\`) VALUES (${escapeSqlLiteral(
        String(prod.id)
      )}, ${escapeSqlLiteral(String(prod.title || 'Product').slice(0, 255))}, ${escapeSqlLiteral(
        String(prod.category || '').slice(0, 120)
      )}, ${Number(prod.price || 0)}, ${Math.round(Number(prod.stock || 0))}, ${escapeSqlLiteral(
        String(prod.barcode || prod.sku || '').slice(0, 120)
      )}, ${escapeSqlLiteral(
        JSON.stringify(prod)
      )}) ON DUPLICATE KEY UPDATE \`title\` = VALUES(\`title\`), \`price\` = VALUES(\`price\`), \`stock\` = VALUES(\`stock\`), \`payload_json\` = VALUES(\`payload_json\`);`
    );
  }
  lines.push('');

  const custArr: any[] = Array.isArray(saved?.customerAccounts) ? saved.customerAccounts : [];
  for (const cust of custArr) {
    if (!cust?.phone) continue;
    lines.push(
      `INSERT INTO \`${p}customers\` (\`phone\`, \`name\`, \`email\`, \`wallet_balance\`, \`loyalty_points\`, \`payload_json\`) VALUES (${escapeSqlLiteral(
        String(cust.phone).slice(0, 32)
      )}, ${escapeSqlLiteral(String(cust.name || 'Customer').slice(0, 160))}, ${escapeSqlLiteral(
        String(cust.email || '').slice(0, 160)
      )}, ${Number(cust.walletBalance || 0)}, ${Math.round(Number(cust.loyaltyPoints || 0))}, ${escapeSqlLiteral(
        JSON.stringify(cust)
      )}) ON DUPLICATE KEY UPDATE \`name\` = VALUES(\`name\`), \`wallet_balance\` = VALUES(\`wallet_balance\`), \`loyalty_points\` = VALUES(\`loyalty_points\`), \`payload_json\` = VALUES(\`payload_json\`);`
    );
  }

  lines.push('', `SET FOREIGN_KEY_CHECKS = 1;`, '');
  return lines.join('\n');
}

function addDirectoryToZip(zipFolder: JSZip | null, diskDir: string, excludeNames: Set<string>): number {
  if (!zipFolder || !fs.existsSync(diskDir)) return 0;
  let added = 0;
  const entries = fs.readdirSync(diskDir, { withFileTypes: true });
  for (const entry of entries) {
    if (excludeNames.has(entry.name) || entry.name.startsWith('.env')) continue;
    const fullPath = path.join(diskDir, entry.name);
    if (entry.isDirectory()) {
      added += addDirectoryToZip(zipFolder.folder(entry.name), fullPath, excludeNames);
    } else if (entry.isFile()) {
      try {
        const stat = fs.statSync(fullPath);
        if (stat.size <= 30 * 1024 * 1024) {
          zipFolder.file(entry.name, fs.readFileSync(fullPath));
          added += 1;
        }
      } catch {}
    }
  }
  return added;
}

app.get('/api/store/backup/sql-dump', requireAdminAuth, (req, res) => {
  try {
    const saved = loadStoreData() || (fs.existsSync(STORE_BACKUP_FILE) ? JSON.parse(fs.readFileSync(STORE_BACKUP_FILE, 'utf-8')) : {});
    const prefix = String(req.query?.prefix || saved?.settings?.hostingerDbSettings?.tablePrefix || 'buyone_');
    const sql = buildFullSqlDump(saved, prefix);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="buyonebd-database-full-${stamp}.sql"`);
    return res.status(200).send(sql);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'SQL backup failed' });
  }
});

app.get('/api/store/backup/full-archive', requireAdminAuth, async (req, res) => {
  try {
    const zip = new JSZip();
    const stamp = new Date().toISOString().slice(0, 10);
    const saved = loadStoreData() || {};
    const prefix = String(saved?.settings?.hostingerDbSettings?.tablePrefix || 'buyone_');

    // 1. All Databases Folder
    const dbFolder = zip.folder('databases');
    if (fs.existsSync(STORE_FILE)) {
      dbFolder?.file('store-primary.json', fs.readFileSync(STORE_FILE, 'utf-8'));
    } else {
      dbFolder?.file('store-primary.json', JSON.stringify(saved, null, 2));
    }
    if (fs.existsSync(STORE_BACKUP_FILE)) {
      dbFolder?.file('store-rolling-backup.json', fs.readFileSync(STORE_BACKUP_FILE, 'utf-8'));
    }
    dbFolder?.file('buyonebd-database-full.sql', buildFullSqlDump(saved, prefix));

    // Optional live Hostinger MySQL snapshot if configured
    const hostCfg = resolveHostingerConfig(saved?.settings?.hostingerDbSettings);
    let hostingerStatus: any = { configured: false };
    if (hostCfg.mode === 'mysql_direct' && hostCfg.host && hostCfg.database && hostCfg.user && hostCfg.password) {
      let conn: mysql.Connection | null = null;
      try {
        conn = await openHostingerMysqlConnection(hostCfg);
        const [kvRows] = await conn.query(`SELECT kv_key, updated_at FROM \`${hostCfg.tablePrefix}store_kv\``).catch(() => [[]]);
        const [ordRows] = await conn.query(`SELECT payload_json FROM \`${hostCfg.tablePrefix}orders\``).catch(() => [[]]);
        const [prodRows] = await conn.query(`SELECT payload_json FROM \`${hostCfg.tablePrefix}products\``).catch(() => [[]]);
        const [custRows] = await conn.query(`SELECT payload_json FROM \`${hostCfg.tablePrefix}customers\``).catch(() => [[]]);
        hostingerStatus = {
          configured: true,
          mode: 'mysql_direct',
          database: hostCfg.database,
          counts: {
            kv: Array.isArray(kvRows) ? kvRows.length : 0,
            orders: Array.isArray(ordRows) ? ordRows.length : 0,
            products: Array.isArray(prodRows) ? prodRows.length : 0,
            customers: Array.isArray(custRows) ? custRows.length : 0
          },
          orders: Array.isArray(ordRows) ? (ordRows as any[]).map((r) => JSON.parse(r.payload_json)) : [],
          products: Array.isArray(prodRows) ? (prodRows as any[]).map((r) => JSON.parse(r.payload_json)) : [],
          customers: Array.isArray(custRows) ? (custRows as any[]).map((r) => JSON.parse(r.payload_json)) : []
        };
      } catch (hErr: any) {
        hostingerStatus = { configured: true, reachable: false, error: hErr?.message || 'Hostinger query skipped' };
      } finally {
        if (conn) await conn.end().catch(() => {});
      }
    }
    dbFolder?.file('hostinger-mysql-live.json', JSON.stringify(hostingerStatus, null, 2));

    // 2. Full Website Codebase & Media Folder (excluding node_modules, dist, .git, .env secrets)
    const webFolder = zip.folder('website');
    const rootFiles = [
      'index.html',
      'package.json',
      'package-lock.json',
      'tsconfig.json',
      'vite.config.ts',
      'firestore.rules',
      'firebase-blueprint.json',
      'firebase-applet-config.json',
      'metadata.json',
      'server.ts',
      '.env.example'
    ];
    let websiteFileCount = 0;
    for (const fname of rootFiles) {
      const fpath = path.join(__dirname, fname);
      if (fs.existsSync(fpath) && fs.statSync(fpath).isFile()) {
        webFolder?.file(fname, fs.readFileSync(fpath));
        websiteFileCount += 1;
      }
    }

    const skipDirs = new Set(['node_modules', '.git', 'dist', '.aistudio', '.next', '.cache']);
    websiteFileCount += addDirectoryToZip(webFolder?.folder('src') || null, path.join(__dirname, 'src'), skipDirs);
    websiteFileCount += addDirectoryToZip(webFolder?.folder('public') || null, path.join(__dirname, 'public'), skipDirs);
    websiteFileCount += addDirectoryToZip(
      webFolder?.folder('data')?.folder('generated-media') || null,
      GENERATED_MEDIA_DIR,
      skipDirs
    );

    const originUrl = resolvePublicOrigin(req, saved);
    dbFolder?.file(
      'backup-manifest.json',
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          originUrl,
          websiteFilesCount: websiteFileCount,
          counts: {
            products: Array.isArray(saved?.products) ? saved.products.length : 0,
            orders: Array.isArray(saved?.orders) ? saved.orders.length : 0,
            customers: Array.isArray(saved?.customerAccounts) ? saved.customerAccounts.length : 0,
            reviews: Array.isArray(saved?.reviews) ? saved.reviews.length : 0,
            categories: Array.isArray(saved?.categories) ? saved.categories.length : 0,
            sliders: Array.isArray(saved?.sliders) ? saved.sliders.length : 0,
            resellers: Array.isArray(saved?.resellers) ? saved.resellers.length : 0,
            wholesalers: Array.isArray(saved?.wholesalers) ? saved.wholesalers.length : 0,
            affiliates: Array.isArray(saved?.affiliates) ? saved.affiliates.length : 0
          }
        },
        null,
        2
      )
    );

    zip.file(
      'RESTORE_README.txt',
      [
        'BuyOne BD Complete Disaster-Recovery Archive',
        `Exported: ${new Date().toISOString()}`,
        '',
        'Contents:',
        '1. /databases/store-primary.json        -> Full Express JSON store snapshot (Admin Import compatible)',
        '2. /databases/store-rolling-backup.json -> Rolling backup JSON snapshot',
        '3. /databases/buyonebd-database-full.sql-> Full MySQL/phpMyAdmin SQL schema + all data INSERT rows',
        '4. /databases/hostinger-mysql-live.json -> Hostinger MySQL live table status/dump',
        '5. /databases/firestore-cloud-live.json -> (Appended by Admin Dashboard when Firebase Admin is connected)',
        '6. /website/                            -> Complete storefront, Express server, React src, public assets & generated media',
        '',
        'How to Restore:',
        '- To restore store data in the web dashboard: go to Admin -> Cloud Hosting or Security -> Import / Restore Backup and upload this .zip or databases/store-primary.json.',
        '- To restore MySQL on Hostinger/cPanel: open phpMyAdmin -> Import -> select databases/buyonebd-database-full.sql.',
        '- To run the website on any Node.js VPS: copy /website/ to server, configure .env from .env.example, place databases/store-primary.json at data/store.json, run `npm install && npm run build && npm start`.'
      ].join('\n')
    );

    const archiveBuf = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 }
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="buyonebd-full-website-and-databases-${stamp}.zip"`);
    res.setHeader('Content-Length', String(archiveBuf.length));
    return res.status(200).send(archiveBuf);
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Full archive backup failed' });
  }
});

// Partner Portal (Reseller & Wholesale) Cross-Device Registration, Update & Authentication
app.post('/api/partner/register', (req, res) => {
  const body = req.body || {};
  const partnerType = body.type || body.role;
  const rawAcc = body.account || body.partner;
  if (!partnerType || !rawAcc || !rawAcc.phone) {
    return res.status(400).json({ success: false, error: 'Partner type and account details required.' });
  }
  const {
    status: _ignoreStatus,
    walletBalance: _ignoreWallet,
    totalEarnings: _ignoreEarnings,
    totalOrders: _ignoreOrders,
    tier: _ignoreTier,
    commissionPercent: _ignoreComm,
    ...safeAccount
  } = rawAcc;
  const current = loadStoreData() || {};
  const cleanPhone = String(rawAcc.phone || '').replace(/[^0-9]/g, '').slice(-11);
  if (cleanPhone.length < 10) {
    return res.status(400).json({ success: false, error: 'Valid phone number is required.' });
  }
  if (partnerType === 'reseller') {
    const list: any[] = Array.isArray(current.resellers) ? current.resellers : [];
    const dup = list.find((r) => String(r.phone || '').replace(/[^0-9]/g, '').slice(-11) === cleanPhone);
    if (dup) {
      return res.status(409).json({ success: false, error: 'A reseller account with this phone number already exists.' });
    }
    const autoApprove = Boolean(current?.settings?.resellerSettings?.autoApprove);
    const created = {
      ...safeAccount,
      id: rawAcc.id || `res-${Date.now()}`,
      status: autoApprove ? 'approved' : 'pending',
      walletBalance: 0,
      totalEarnings: 0,
      totalOrders: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    current.resellers = [created, ...list];
    saveStoreData(current);
    broadcastWs({ type: 'partner:sync', resellers: current.resellers.map((r: any) => ({ ...r, password: '' })) });
    return res.json({ success: true, partner: { ...created, password: '' } });
  }
  if (partnerType === 'wholesale') {
    const list: any[] = Array.isArray(current.wholesalers) ? current.wholesalers : [];
    const dup = list.find((w) => String(w.phone || '').replace(/[^0-9]/g, '').slice(-11) === cleanPhone);
    if (dup) {
      return res.status(409).json({ success: false, error: 'A wholesale account with this phone number already exists.' });
    }
    const autoApprove = Boolean(current?.settings?.wholesaleSettings?.autoApprove);
    const created = {
      ...safeAccount,
      id: rawAcc.id || `whs-${Date.now()}`,
      status: autoApprove ? 'approved' : 'pending',
      totalOrders: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    current.wholesalers = [created, ...list];
    saveStoreData(current);
    broadcastWs({ type: 'partner:sync', wholesalers: current.wholesalers.map((w: any) => ({ ...w, password: '' })) });
    return res.json({ success: true, partner: { ...created, password: '' } });
  }
  if (partnerType === 'affiliate') {
    const list: any[] = Array.isArray(current.affiliates) ? current.affiliates : [];
    const dup = list.find((a) => String(a.phone || '').replace(/[^0-9]/g, '').slice(-11) === cleanPhone);
    if (dup) {
      return res.status(409).json({ success: false, error: 'An affiliate account with this phone number already exists.' });
    }
    const autoApprove = Boolean(current?.settings?.affiliateSettings?.autoApprove);
    const defaultComm = Number(current?.settings?.affiliateSettings?.defaultCommissionPercent) || 8;
    const created = {
      ...safeAccount,
      id: rawAcc.id || `aff-${Date.now()}`,
      status: autoApprove ? 'approved' : 'pending',
      walletBalance: 0,
      totalEarnings: 0,
      totalOrders: 0,
      commissionPercent: defaultComm,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    current.affiliates = [created, ...list];
    saveStoreData(current);
    broadcastWs({ type: 'partner:sync', affiliates: current.affiliates.map((a: any) => ({ ...a, password: '' })) });
    return res.json({ success: true, partner: { ...created, password: '' } });
  }
  return res.status(400).json({ success: false, error: 'Invalid partner type.' });
});

app.post('/api/partner/update', (req, res) => {
  const body = req.body || {};
  const partnerType = body.type || body.role || 'reseller';
  const id = String(body.id || '').trim();
  const rawUpdates = body.updates || body.account || body.partner || {};
  const currentPassword = String(body.currentPassword || body.password || '');
  if (!id) {
    return res.status(400).json({ success: false, error: 'Partner id is required.' });
  }
  const isAdmin = isVerifiedAdminRequest(req);
  const current = loadStoreData() || {};
  const filterPartnerSelfUpdates = (u: any) => {
    const allowed = [
      'name', 'district', 'address', 'fbPageUrl', 'bkashNumber', 'nagadNumber',
      'bankDetails', 'companyName', 'contactName', 'email', 'tradeLicenseNo',
      'nidNumber', 'businessType', 'monthlyVolumeEstimate', 'channelUrl'
    ];
    const cleanOut: Record<string, any> = {};
    for (const k of allowed) {
      if (u[k] !== undefined) cleanOut[k] = u[k];
    }
    return cleanOut;
  };
  const applyPartnerUpdate = (listKey: 'resellers' | 'wholesalers' | 'affiliates', wsField: string, notFoundMsg: string) => {
    const list: any[] = Array.isArray(current[listKey]) ? current[listKey] : [];
    const idx = list.findIndex((item) => item && item.id === id);
    if (idx === -1) {
      return res.status(404).json({ success: false, error: notFoundMsg });
    }
    const existing = list[idx];
    if (!isAdmin) {
      if (!existing.password || !currentPassword || String(existing.password) !== currentPassword) {
        return res.status(401).json({ success: false, error: 'Authentication required to update partner profile.' });
      }
    }
    const safeUpdates = isAdmin ? rawUpdates : filterPartnerSelfUpdates(rawUpdates);
    const updatedAcc = { ...existing, ...safeUpdates, id, updatedAt: new Date().toISOString() };
    list[idx] = updatedAcc;
    current[listKey] = list;
    saveStoreData(current);
    broadcastWs({ type: 'partner:sync', [wsField]: list.map((x: any) => ({ ...x, password: '' })) });
    return res.json({ success: true, partner: { ...updatedAcc, password: '' } });
  };
  if (partnerType === 'reseller') return applyPartnerUpdate('resellers', 'resellers', 'Reseller not found.');
  if (partnerType === 'wholesale') return applyPartnerUpdate('wholesalers', 'wholesalers', 'Wholesaler not found.');
  if (partnerType === 'affiliate') return applyPartnerUpdate('affiliates', 'affiliates', 'Affiliate not found.');
  return res.status(400).json({ success: false, error: 'Invalid partner type.' });
});

app.post('/api/store/delete-item', requireAdminAuth, (req, res) => {
  const { type, ids } = req.body || {};
  const idList = (Array.isArray(ids) ? ids : []).map((x) => String(x || '').trim()).filter(Boolean);
  const idSet = new Set(idList);
  if (!type || idSet.size === 0) {
    return res.status(400).json({ success: false, error: 'type and ids are required.' });
  }
  const current = loadStoreData() || {};
  const filterList = (list: any[]) =>
    Array.isArray(list) ? list.filter((item) => item && !idSet.has(String(item.id || ''))) : [];
  const recordTombstone = (key: string, maxKeep = 400) => {
    const prev = Array.isArray(current[key]) ? current[key] : [];
    current[key] = Array.from(new Set([...idList, ...prev.map((x: any) => String(x || ''))])).slice(0, maxKeep);
  };
  const commitDelete = (extraBroadcast?: Record<string, any>) => {
    current.storeDataVersion = Date.now();
    current.lastUpdated = new Date().toISOString();
    saveStoreData(current);
    if (extraBroadcast) broadcastWs(extraBroadcast);
    broadcastWs({
      type: 'cache:purge',
      dataVersion: current.storeDataVersion,
      reason: `delete_${type}`
    });
    return res.json({ success: true, type, deletedIds: idList, storeDataVersion: current.storeDataVersion });
  };

  if (type === 'reseller') {
    current.resellers = filterList(current.resellers);
    recordTombstone('deletedPartnerIds');
    return commitDelete({ type: 'partner:sync', resellers: current.resellers.map((r: any) => ({ ...r, password: '' })) });
  }
  if (type === 'wholesaler') {
    current.wholesalers = filterList(current.wholesalers);
    recordTombstone('deletedPartnerIds');
    return commitDelete({ type: 'partner:sync', wholesalers: current.wholesalers.map((w: any) => ({ ...w, password: '' })) });
  }
  if (type === 'affiliate') {
    current.affiliates = filterList(current.affiliates);
    recordTombstone('deletedPartnerIds');
    return commitDelete({ type: 'partner:sync', affiliates: current.affiliates.map((a: any) => ({ ...a, password: '' })) });
  }
  if (type === 'affiliatePayout') {
    current.affiliatePayouts = filterList(current.affiliatePayouts);
    recordTombstone('deletedPartnerIds');
    return commitDelete();
  }
  if (type === 'blog') {
    current.blogs = filterList(current.blogs);
    recordTombstone('deletedBlogIds');
    return commitDelete();
  }
  if (type === 'resellerTopUp') {
    current.resellerTopUps = filterList(current.resellerTopUps);
    recordTombstone('deletedPartnerIds');
    return commitDelete();
  }
  if (type === 'resellerPayout') {
    current.resellerPayouts = filterList(current.resellerPayouts);
    recordTombstone('deletedPartnerIds');
    return commitDelete();
  }
  if (type === 'wholesaleQuote') {
    current.wholesaleQuotes = filterList(current.wholesaleQuotes);
    recordTombstone('deletedPartnerIds');
    return commitDelete();
  }
  if (type === 'bulkSmsLog') {
    current.bulkSmsLogs = filterList(current.bulkSmsLogs);
    recordTombstone('deletedSmsLogIds');
    return commitDelete();
  }
  if (type === 'priceAlert') {
    current.priceAlerts = filterList(current.priceAlerts);
    recordTombstone('deletedPriceAlertIds');
    return commitDelete();
  }
  if (type === 'product') {
    current.products = filterList(current.products);
    recordTombstone('deletedProductIds');
    return commitDelete();
  }
  if (type === 'order') {
    current.orders = filterList(current.orders);
    recordTombstone('deletedOrderIds');
    return commitDelete();
  }
  if (type === 'category') {
    current.categories = filterList(current.categories);
    recordTombstone('deletedCategoryIds');
    return commitDelete();
  }
  if (type === 'slider') {
    current.sliders = filterList(current.sliders);
    if (current.settings && Array.isArray(current.settings.sliders)) {
      current.settings.sliders = filterList(current.settings.sliders);
    }
    recordTombstone('deletedSliderIds');
    return commitDelete();
  }
  if (type === 'review') {
    current.reviews = filterList(current.reviews);
    recordTombstone('deletedReviewIds');
    return commitDelete();
  }
  if (type === 'mediaItem') {
    const removedUrls = new Set(
      (Array.isArray(current.mediaLibrary) ? current.mediaLibrary : [])
        .filter((m: any) => m && idSet.has(String(m.id || '')))
        .map((m: any) => String(m.url || '').trim())
        .filter(Boolean)
    );
    current.mediaLibrary = filterList(current.mediaLibrary);
    recordTombstone('deletedMediaIds');
    if (removedUrls.size > 0 && Array.isArray(current.products)) {
      current.products = current.products.map((p: any) => {
        if (!p || !Array.isArray(p.images)) return p;
        const remaining = p.images.filter((u: string) => !removedUrls.has(String(u || '').trim()));
        if (remaining.length === p.images.length) return p;
        return { ...p, images: remaining.length > 0 ? remaining : p.images.slice(0, 1) };
      });
    }
    if (current.settings?.logoUrl && removedUrls.has(String(current.settings.logoUrl).trim())) {
      current.settings.logoUrl = '';
    }
    return commitDelete();
  }
  if (type === 'user') {
    current.users = filterList(current.users);
    recordTombstone('deletedUserIds');
    return commitDelete();
  }
  if (type === 'spinReward') {
    current.spinRewards = filterList(current.spinRewards);
    if (current.settings?.spinSettings && Array.isArray(current.settings.spinSettings.rewards)) {
      current.settings.spinSettings.rewards = filterList(current.settings.spinSettings.rewards);
    }
    recordTombstone('deletedSpinRewardIds');
    return commitDelete();
  }
  if (type === 'abandonedCart') {
    current.abandonedCarts = filterList(current.abandonedCarts);
    recordTombstone('deletedCartIds');
    return commitDelete();
  }
  if (type === 'waitlist') {
    current.waitlist = filterList(current.waitlist);
    recordTombstone('deletedWaitlistIds');
    return commitDelete();
  }
  if (type === 'socialPost') {
    current.socialPosts = filterList(current.socialPosts);
    recordTombstone('deletedSocialPostIds');
    return commitDelete();
  }
  if (type === 'expense') {
    current.expenses = filterList(current.expenses);
    recordTombstone('deletedExpenseIds');
    return commitDelete();
  }
  if (type === 'notification') {
    current.userNotifications = filterList(current.userNotifications);
    return commitDelete({ type: 'notifications:sync', userNotifications: current.userNotifications });
  }
  if (type === 'chatInquiry') {
    current.chatInquiries = filterList(current.chatInquiries);
    recordTombstone('deletedInquiryIds');
    return commitDelete({ type: 'inquiries:sync', chatInquiries: current.chatInquiries });
  }
  if (type === 'marketingLead') {
    current.marketingLeads = filterList(current.marketingLeads);
    recordTombstone('deletedLeadIds');
    return commitDelete({ type: 'marketingLeads:sync', marketingLeads: current.marketingLeads });
  }
  if (type === 'supportChat') {
    current.supportChats = filterList(current.supportChats);
    recordTombstone('deletedSupportChatIds');
    return commitDelete();
  }
  if (type === 'whatsappLog') {
    current.whatsappMessages = filterList(current.whatsappMessages);
    recordTombstone('deletedWhatsappLogIds');
    return commitDelete();
  }
  if (type === 'customerAccount') {
    const cleanKey = (s: string) => String(s || '').trim().toLowerCase();
    current.customerAccounts = Array.isArray(current.customerAccounts)
      ? current.customerAccounts.filter((acc: any) => {
          const phoneDigits = String(acc?.phone || '').replace(/[^0-9]/g, '').slice(-11);
          return !(
            idSet.has(cleanKey(acc?.phone)) ||
            (phoneDigits && idSet.has(phoneDigits)) ||
            idSet.has(cleanKey(acc?.email)) ||
            idSet.has(cleanKey(acc?.username))
          );
        })
      : [];
    return commitDelete();
  }
  if (type === 'walletTopUp') {
    current.walletTopUps = filterList(current.walletTopUps);
    recordTombstone('deletedWalletTopUpIds');
    return commitDelete({ type: 'wallet:sync', walletTopUps: current.walletTopUps });
  }
  return res.status(400).json({ success: false, error: 'Unsupported delete item type.' });
});

app.post('/api/partner/login', (req, res) => {
  const body = req.body || {};
  const partnerType = body.type || body.role || 'reseller';
  const { identifier, password } = body;
  const rawIdent = String(identifier || '').trim().toLowerCase();
  const phoneIdent = rawIdent.replace(/[^0-9]/g, '').slice(-11);
  const current = loadStoreData() || {};
  const list: any[] = partnerType === 'wholesale'
    ? (Array.isArray(current.wholesalers) ? current.wholesalers : [])
    : partnerType === 'affiliate'
    ? (Array.isArray(current.affiliates) ? current.affiliates : [])
    : (Array.isArray(current.resellers) ? current.resellers : []);

  const matched = list.find((acc) => {
    const accPhone = String(acc.phone || '').replace(/[^0-9]/g, '').slice(-11);
    const accEmail = String(acc.email || '').trim().toLowerCase();
    const accCode = String(acc.resellerCode || acc.affiliateCode || '').trim().toLowerCase();
    return (
      (phoneIdent && accPhone === phoneIdent) ||
      (accEmail && accEmail === rawIdent) ||
      (accCode && accCode === rawIdent)
    );
  });

  if (!matched) {
    return res.status(404).json({ success: false, error: 'Account not found. Please register first.' });
  }
  if (matched.password && String(matched.password) !== String(password || '')) {
    return res.status(401).json({ success: false, error: 'Incorrect password / PIN.' });
  }
  return res.json({ success: true, partner: { ...matched, password: '' } });
});

// Atomic Cross-Device Order Endpoints (with Blocklist, Duplicate Flood Protection & Hostinger MySQL auto-mirror)
app.post('/api/orders', async (req, res) => {
  const rawOrder = req.body?.order;
  if (!rawOrder || !rawOrder.id) {
    return res.status(400).json({ success: false, error: 'Order payload with id is required.' });
  }
  if (!Array.isArray(rawOrder.items) || rawOrder.items.length === 0) {
    return res.status(400).json({ success: false, error: 'Order must contain at least one item.' });
  }
  const customerName = String(rawOrder?.customer?.name || '').trim();
  const cleanPhone = String(rawOrder?.customer?.phone || '').replace(/[^0-9]/g, '').slice(-11);
  if (!customerName || cleanPhone.length < 10) {
    return res.status(400).json({ success: false, error: 'Customer name and valid phone number are required.' });
  }

  const isAdmin = isVerifiedAdminRequest(req);
  const current = loadStoreData() || {};
  const secCfg = current?.settings?.securitySettings || {};

  if (rawOrder.source !== 'pos' && Array.isArray(secCfg.blockedPhones) && cleanPhone) {
    const isBlocked = secCfg.blockedPhones.some(
      (bp: string) => String(bp).replace(/[^0-9]/g, '').slice(-11) === cleanPhone
    );
    if (isBlocked) {
      return res.status(403).json({
        success: false,
        blocked: true,
        error: 'This phone number is restricted from placing orders due to security policy.'
      });
    }
  }

  const order = {
    ...rawOrder,
    status: isAdmin ? (rawOrder.status || 'pending') : 'pending'
  };

  const existingOrders: any[] = Array.isArray(current.orders) ? current.orders : [];
  const nextOrders = [order, ...existingOrders.filter((o) => o && o.id !== order.id)];
  current.orders = nextOrders;
  if (Array.isArray(current.deletedOrderIds)) {
    current.deletedOrderIds = current.deletedOrderIds.filter((id: string) => id !== order.id);
  }
  try {
    const newTasks = buildAutopilotReviewTasks({
      orders: nextOrders,
      products: current.products || [],
      abandonedCarts: current.abandonedCarts || [],
      resellers: current.resellers || [],
      settings: current.settings || {},
      existingQueue: current.aiReviewQueue || []
    });
    if (newTasks.length > 0) {
      current.aiReviewQueue = [...newTasks, ...(Array.isArray(current.aiReviewQueue) ? current.aiReviewQueue : [])].slice(0, 120);
      broadcastWs({ type: 'ai_queue:sync', aiReviewQueue: current.aiReviewQueue });
    }
  } catch {}
  current.lastUpdated = new Date().toISOString();
  saveStoreData(current);

  const hCfg = resolveHostingerConfig();
  if (hCfg.enabled && hCfg.mode === 'mysql_direct' && hCfg.autoSyncOnOrder && hCfg.database && hCfg.user) {
    upsertOrderToHostingerMysql(hCfg, order).catch((err) => {
      console.error('Hostinger MySQL auto-order sync error:', err?.message || err);
    });
  }

  try {
    const smtpCfg = current?.settings?.smtpSettings;
    const customerEmail = String(order?.customer?.email || '').trim();
    if (smtpCfg?.host && smtpCfg?.user && smtpCfg?.pass && customerEmail.includes('@')) {
      const { transporter, fromHeader } = createSmtpTransporter(smtpCfg);
      transporter
        .sendMail({
          from: fromHeader,
          to: customerEmail,
          subject: `Order Confirmed #${order.id} — ${current?.settings?.storeName || 'BuyOne BD'}`,
          text: `Thank you ${customerName}! Your order #${order.id} (Total: BDT ${order?.pricing?.total || 0}) has been received and is pending verification.`
        })
        .catch(() => {});
    }
  } catch {}

  return res.json({ success: true, order, totalOrders: nextOrders.length });
});

app.get('/api/orders/track', (req, res) => {
  const idParam = String(req.query?.id || '').trim();
  const trackingParam = String(req.query?.trackingCode || '').trim();
  const phoneDigits = String(req.query?.phone || '').replace(/[^0-9]/g, '').slice(-11);
  if (!idParam && !trackingParam && phoneDigits.length < 10) {
    return res.status(400).json({ success: false, error: 'Order id, trackingCode, or valid phone number is required.' });
  }
  const saved = loadStoreData() || {};
  const delIds = new Set(Array.isArray(saved.deletedOrderIds) ? saved.deletedOrderIds.map(String) : []);
  const allOrders: any[] = Array.isArray(saved.orders) ? saved.orders : [];
  const matches = allOrders.filter((o) => {
    if (!o || !o.id || delIds.has(String(o.id)) || DEMO_FAKE_ORDER_IDS.has(String(o.id))) return false;
    if (idParam && String(o.id).toLowerCase() === idParam.toLowerCase()) return true;
    if (trackingParam && String(o?.courier?.trackingCode || '').toLowerCase() === trackingParam.toLowerCase()) return true;
    if (phoneDigits.length >= 10) {
      const ordPhone = String(o?.customer?.phone || '').replace(/[^0-9]/g, '').slice(-11);
      if (ordPhone && ordPhone === phoneDigits) return true;
    }
    return false;
  });
  return res.json({ success: true, orders: matches });
});

app.post('/api/orders/:id/customer-confirm', (req, res) => {
  const { id } = req.params;
  const { phone, confirmed = true, note = '', callTranscript = [] } = req.body || {};
  const cleanPhone = String(phone || '').replace(/[^0-9]/g, '').slice(-11);
  if (!id || cleanPhone.length < 10) {
    return res.status(400).json({ success: false, error: 'Valid order id and customer phone are required.' });
  }
  const current = loadStoreData() || {};
  const list: any[] = Array.isArray(current.orders) ? current.orders : [];
  const target = list.find((o) => o && o.id === id);
  if (!target) {
    return res.status(404).json({ success: false, error: 'Order not found.' });
  }
  const targetPhone = String(target?.customer?.phone || '').replace(/[^0-9]/g, '').slice(-11);
  if (!targetPhone || targetPhone !== cleanPhone) {
    return res.status(403).json({ success: false, error: 'Phone number does not match this order.' });
  }
  const nowIso = new Date().toISOString();
  const nextStatus = confirmed ? 'ai_confirmed' : 'on_hold';
  const updatedOrder = {
    ...target,
    status: nextStatus,
    updatedAt: nowIso,
    aiCallStatus: {
      ...(target.aiCallStatus || {}),
      attempted: true,
      customerConfirmed: Boolean(confirmed),
      lastCallAt: nowIso,
      ...(note ? { notes: String(note).slice(0, 400) } : {}),
      ...(Array.isArray(callTranscript) && callTranscript.length > 0 ? { transcript: callTranscript.slice(0, 30) } : {})
    }
  };
  current.orders = list.map((o) => (o && o.id === id ? updatedOrder : o));
  current.lastUpdated = nowIso;
  saveStoreData(current);
  return res.json({ success: true, order: updatedOrder });
});

app.patch('/api/orders/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const updates = req.body?.updates || req.body || {};
  const current = loadStoreData() || {};
  const existingOrders: any[] = Array.isArray(current.orders) ? current.orders : [];
  let updatedOrder: any = null;
  let prevOrderStatus = '';
  const nowIso = new Date().toISOString();
  current.orders = existingOrders.map((o) => {
    if (o && o.id === id) {
      prevOrderStatus = o.status || '';
      updatedOrder = {
        ...o,
        ...updates,
        updatedAt: updates.updatedAt || nowIso,
        aiCallStatus: updates.aiCallStatus ? { ...(o.aiCallStatus || {}), ...updates.aiCallStatus } : o.aiCallStatus,
        courier: updates.courier ? { ...(o.courier || {}), ...updates.courier } : o.courier,
        customer: updates.customer ? { ...(o.customer || {}), ...updates.customer } : o.customer,
        pricing: updates.pricing ? { ...(o.pricing || {}), ...updates.pricing } : o.pricing,
        payment: updates.payment ? { ...(o.payment || {}), ...updates.payment } : o.payment
      };
      return updatedOrder;
    }
    return o;
  });
  if (updatedOrder && updates.status && updates.status !== prevOrderStatus) {
    const statusMap: Record<string, { en: string; bn: string }> = {
      ai_confirmed: { en: 'Order Confirmed', bn: 'অর্ডার কনফার্ম হয়েছে' },
      processing: { en: 'Order Processing & Packing', bn: 'অর্ডার প্যাকিং চলছে' },
      shipped: { en: 'Order Shipped via Courier', bn: 'কুরিয়ারে শিপড হয়েছে' },
      delivered: { en: 'Order Delivered Successfully', bn: 'অর্ডার সফলভাবে ডেলিভার্ড হয়েছে' },
      cancelled: { en: 'Order Cancelled', bn: 'অর্ডার বাতিল করা হয়েছে' },
      on_hold: { en: 'Order On Hold', bn: 'অর্ডার হোল্ডে রয়েছে' }
    };
    const stInfo = statusMap[String(updates.status)] || {
      en: `Order Status: ${String(updates.status).replace('_', ' ')}`,
      bn: `অর্ডার স্ট্যাটাস: ${String(updates.status)}`
    };
    const notif = {
      id: `notif-ord-${updatedOrder.id}-${updates.status}-${Date.now()}`,
      category: 'order_update',
      title: `${stInfo.en} (#${updatedOrder.id})`,
      titleBn: `${stInfo.bn} (#${updatedOrder.id})`,
      message: `Your order #${updatedOrder.id} (৳${updatedOrder.pricing?.total || 0}) is now ${String(updates.status).replace('_', ' ')}.`,
      messageBn: `আপনার অর্ডার #${updatedOrder.id} (৳${updatedOrder.pricing?.total || 0}) এখন "${stInfo.bn}" পর্যায়ে আছে।`,
      createdAt: nowIso,
      actionType: 'track_order',
      orderId: updatedOrder.id,
      trackingCode: updatedOrder.courier?.trackingCode || updatedOrder.id,
      targetPhone: updatedOrder.customer?.phone || ''
    };
    current.userNotifications = [notif, ...(Array.isArray(current.userNotifications) ? current.userNotifications : [])].slice(0, 120);
    broadcastWs({ type: 'notifications:sync', userNotifications: current.userNotifications });
  }
  current.lastUpdated = nowIso;
  saveStoreData(current);
  return res.json({ success: true, order: updatedOrder });
});

app.post('/api/notifications/publish', requireAdminAuth, (req, res) => {
  const {
    category = 'promo',
    title,
    titleBn,
    message,
    messageBn,
    actionType = 'none',
    productId,
    couponCode,
    orderId,
    trackingCode,
    badgeText,
    oldPrice,
    newPrice,
    targetPhone
  } = req.body || {};

  if (!title && !titleBn) {
    return res.status(400).json({ success: false, error: 'Notification title is required.' });
  }
  const current = loadStoreData() || {};
  const nowIso = new Date().toISOString();
  const notif = {
    id: `notif-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
    category: ['order_update', 'promo', 'price_drop'].includes(category) ? category : 'promo',
    title: String(title || titleBn).trim(),
    titleBn: String(titleBn || title).trim(),
    message: String(message || messageBn || '').trim(),
    messageBn: String(messageBn || message || '').trim(),
    createdAt: nowIso,
    actionType,
    ...(productId ? { productId } : {}),
    ...(couponCode ? { couponCode } : {}),
    ...(orderId ? { orderId } : {}),
    ...(trackingCode ? { trackingCode } : {}),
    ...(badgeText ? { badgeText } : {}),
    ...(typeof oldPrice === 'number' ? { oldPrice } : {}),
    ...(typeof newPrice === 'number' ? { newPrice } : {}),
    ...(targetPhone ? { targetPhone } : {})
  };
  current.userNotifications = [notif, ...(Array.isArray(current.userNotifications) ? current.userNotifications : [])].slice(0, 120);
  current.lastUpdated = nowIso;
  saveStoreData(current);
  broadcastWs({ type: 'notifications:sync', userNotifications: current.userNotifications });
  return res.json({ success: true, notification: notif, userNotifications: current.userNotifications });
});

app.delete('/api/notifications/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const current = loadStoreData() || {};
  current.userNotifications = (Array.isArray(current.userNotifications) ? current.userNotifications : []).filter(
    (n: any) => n && n.id !== id
  );
  current.storeDataVersion = Date.now();
  current.lastUpdated = new Date().toISOString();
  saveStoreData(current);
  broadcastWs({ type: 'notifications:sync', userNotifications: current.userNotifications });
  broadcastWs({ type: 'cache:purge', dataVersion: current.storeDataVersion, reason: 'delete_notification' });
  return res.json({ success: true, userNotifications: current.userNotifications, storeDataVersion: current.storeDataVersion });
});

app.delete('/api/orders/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const current = loadStoreData() || {};
  const existingOrders: any[] = Array.isArray(current.orders) ? current.orders : [];
  current.orders = existingOrders.filter((o) => o && o.id !== id);
  const delIds: string[] = Array.isArray(current.deletedOrderIds) ? current.deletedOrderIds : [];
  current.deletedOrderIds = Array.from(new Set([id, ...delIds])).slice(0, 400);
  current.storeDataVersion = Date.now();
  current.lastUpdated = new Date().toISOString();
  saveStoreData(current);
  broadcastWs({ type: 'cache:purge', dataVersion: current.storeDataVersion, reason: 'delete_order' });
  return res.json({ success: true, storeDataVersion: current.storeDataVersion });
});

// Non-Destructive Cache Clear & Global Storefront Auto-Refresh Endpoint (Preserves all products, orders, settings, customers, media)
app.post('/api/cache/clear', requireAdminAuth, (_req, res) => {
  const clearedAudioEntries = audioCache.size;
  audioCache.clear();
  ttsModelCooldownUntil.clear();
  lastTtsQuotaWarnAt = 0;
  const current = loadStoreData() || {};
  current.pixelEvents = [];
  current.browsingHistory = [];
  current.storeDataVersion = Date.now();
  saveStoreData(current);
  broadcastWs({
    type: 'cache:purge',
    dataVersion: current.storeDataVersion,
    reason: 'manual_or_auto_purge'
  });
  return res.json({
    success: true,
    clearedAudioEntries,
    dataVersion: current.storeDataVersion,
    message: 'Temporary server caches cleared without altering products, orders, customers, or settings.'
  });
});

app.post('/api/cache/purge', requireAdminAuth, (_req, res) => {
  audioCache.clear();
  const current = loadStoreData() || {};
  current.storeDataVersion = Date.now();
  saveStoreData(current);
  broadcastWs({
    type: 'cache:purge',
    dataVersion: current.storeDataVersion,
    reason: 'price_rating_sales_update'
  });
  return res.json({ success: true, dataVersion: current.storeDataVersion });
});

// Strict Manual Admin Approval MFS Wallet Top-Up Endpoints (Zero Auto-Approve)
app.post('/api/wallet/topup', (req, res) => {
  try {
    const clean = sanitizeInput(req.body || {});
    const senderNumber = String(clean.senderNumber || '').trim();
    const customerPhoneRaw = String(clean.customerPhone || senderNumber || '').trim();
    const phoneDigits = (customerPhoneRaw.replace(/[^0-9]/g, '') || senderNumber.replace(/[^0-9]/g, '')).slice(-11);
    const amount = Math.round(Number(clean.amount) || 0);
    const trxId = String(clean.trxId || '').trim().toUpperCase();
    const method = ['bkash', 'nagad', 'rocket', 'upay'].includes(clean.method) ? clean.method : 'bkash';

    if (phoneDigits.length < 10) {
      return res.status(400).json({ success: false, error: 'Valid customer phone number is required.' });
    }
    const current = loadStoreData() || {};
    const wCfg = current?.settings?.walletSettings || {};
    if (wCfg.enabled === false) {
      return res.status(403).json({ success: false, error: 'Wallet top-up is currently disabled by admin.' });
    }
    const minAmt = Math.max(10, Number(wCfg.minTopUp ?? 50) || 50);
    const maxAmt = Math.min(500000, Number(wCfg.maxTopUp ?? 50000) || 50000);
    if (!Number.isFinite(amount) || amount < minAmt || amount > maxAmt) {
      return res.status(400).json({ success: false, error: `Top-up amount must be between ৳${minAmt} and ৳${maxAmt}.` });
    }
    if (!senderNumber || senderNumber.replace(/[^0-9]/g, '').length < 10 || !trxId || trxId.length < 4) {
      return res.status(400).json({ success: false, error: 'Valid sender mobile number and Transaction ID (min 4 chars) are required.' });
    }

    const list: any[] = Array.isArray(current.walletTopUps) ? current.walletTopUps : [];
    const dupTrx = list.find(
      (w) => w && String(w.trxId || '').trim().toUpperCase() === trxId && w.status !== 'rejected'
    );
    if (dupTrx) {
      return res.status(409).json({ success: false, error: `Transaction ID "${trxId}" has already been submitted (${dupTrx.status}).` });
    }

    const nowIso = new Date().toISOString();
    const topUp = {
      id: `mfs-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      customerPhone: customerPhoneRaw || senderNumber,
      customerName: String(clean.customerName || 'Customer').slice(0, 120),
      method,
      amount,
      senderNumber: senderNumber.slice(0, 32),
      trxId: trxId.slice(0, 64),
      status: 'pending' as const,
      createdAt: nowIso
    };
    current.walletTopUps = [topUp, ...list].slice(0, 300);

    // Ensure matching customer account exists in store.json so Admin Customer Wallets stays populated
    const accountsList: any[] = Array.isArray(current.customerAccounts) ? [...current.customerAccounts] : [];
    const hasAccount = accountsList.some(
      (a) => a && (isMatchingWalletPhone(a.phone, topUp.customerPhone) || isMatchingWalletPhone(a.phone, topUp.senderNumber))
    );
    if (!hasAccount) {
      const normPhone = normalizeBdPhone(topUp.customerPhone || topUp.senderNumber);
      accountsList.unshift({
        name: topUp.customerName || 'Customer',
        username: normPhone || `cust${Date.now()}`,
        phone: topUp.customerPhone || topUp.senderNumber,
        email: `${normPhone || 'customer'}@buyonebd.com`,
        address: '',
        district: 'Dhaka - Inside City',
        loyaltyPoints: 0,
        walletBalance: 0,
        lifetimeWalletBalance: 0,
        promoBalance: 0,
        createdAt: nowIso,
        updatedAt: nowIso
      });
      current.customerAccounts = accountsList;
    }

    current.lastUpdated = nowIso;
    saveStoreData(current);
    broadcastWs({ type: 'wallet:topup_requested', topUp });

    return res.json({
      success: true,
      topUp,
      message: 'Top-up request submitted and awaiting manual admin approval.'
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to submit wallet top-up' });
  }
});

function normalizeBdPhone(raw: unknown): string {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  return digits.replace(/^88(?=01)/, '');
}

function isMatchingWalletPhone(a: unknown, b: unknown): boolean {
  const na = normalizeBdPhone(a);
  const nb = normalizeBdPhone(b);
  if (na.length < 10 || nb.length < 10) return false;
  return na === nb || na.slice(-11) === nb.slice(-11) || na.slice(-10) === nb.slice(-10);
}

app.get('/api/wallet/topups', (req, res) => {
  const saved = loadStoreData() || {};
  const list: any[] = Array.isArray(saved.walletTopUps) ? saved.walletTopUps : [];
  if (isVerifiedAdminRequest(req)) {
    return res.json({ success: true, topUps: list });
  }
  const rawPhone = String(req.query?.phone || '').trim();
  const phoneDigits = normalizeBdPhone(rawPhone);
  if (phoneDigits.length < 10) {
    return res.status(400).json({ success: false, error: 'Valid phone parameter is required.' });
  }
  const matchedTopUps = list.filter(
    (w) => w && (isMatchingWalletPhone(w.customerPhone, rawPhone) || isMatchingWalletPhone(w.senderNumber, rawPhone))
  );
  const accounts: any[] = Array.isArray(saved.customerAccounts) ? saved.customerAccounts : [];
  const acc = accounts.find((a) => a && isMatchingWalletPhone(a.phone, rawPhone));
  const lifetimeBal = acc ? Math.max(0, Number(acc.lifetimeWalletBalance ?? acc.walletBalance ?? 0)) : 0;
  const promoBal = acc ? Math.max(0, Number(acc.promoBalance ?? 0)) : 0;
  return res.json({
    success: true,
    accountFound: Boolean(acc),
    topUps: matchedTopUps,
    walletBalance: lifetimeBal,
    lifetimeWalletBalance: lifetimeBal,
    promoBalance: promoBal,
    promoExpiresAt: acc?.promoExpiresAt || null,
    customer: acc
      ? {
          name: acc.name,
          username: acc.username,
          phone: acc.phone,
          email: acc.email,
          address: acc.address || '',
          district: acc.district || 'Dhaka - Inside City',
          loyaltyPoints: Number(acc.loyaltyPoints || 0),
          walletBalance: lifetimeBal,
          lifetimeWalletBalance: lifetimeBal,
          promoBalance: promoBal,
          lastWalletCreditAt: acc.lastWalletCreditAt,
          savedCoupons: Array.isArray(acc.savedCoupons) ? acc.savedCoupons : [],
          browsingHistory: Array.isArray(acc.browsingHistory) ? acc.browsingHistory : []
        }
      : null
  });
});

app.post('/api/wallet/topup/:id/decision', requireAdminAuth, (req, res) => {
  try {
    const { id } = req.params;
    const { decision, reason = '', topUp: rawFallbackTopUp } = req.body || {};
    if (decision !== 'approved' && decision !== 'rejected') {
      return res.status(400).json({ success: false, error: "decision must be 'approved' or 'rejected'." });
    }
    const current = loadStoreData() || {};
    const list: any[] = Array.isArray(current.walletTopUps) ? [...current.walletTopUps] : [];
    let idx = list.findIndex((w) => w && w.id === id);

    // If the top-up request was synced from Firestore or client fallback and isn't in store.json yet,
    // accept a validated topUp payload so Admin Approve / Reject never returns 404.
    if (idx === -1 && rawFallbackTopUp && typeof rawFallbackTopUp === 'object') {
      const cleanFb = sanitizeInput(rawFallbackTopUp);
      const fbAmount = Math.round(Number(cleanFb.amount) || 0);
      const fbPhone = String(cleanFb.customerPhone || cleanFb.senderNumber || '').trim().slice(0, 32);
      const fbSender = String(cleanFb.senderNumber || fbPhone).trim().slice(0, 32);
      const fbTrxId = String(cleanFb.trxId || '').trim().toUpperCase().slice(0, 64);
      const fbMethod = ['bkash', 'nagad', 'rocket', 'upay'].includes(String(cleanFb.method || '').toLowerCase())
        ? String(cleanFb.method).toLowerCase()
        : 'bkash';
      if (fbAmount >= 1 && fbAmount <= 500000 && (fbPhone || fbTrxId)) {
        const syncedEntry = {
          id,
          customerPhone: fbPhone || fbSender,
          customerName: String(cleanFb.customerName || 'Customer').trim().slice(0, 120),
          method: fbMethod,
          amount: fbAmount,
          senderNumber: fbSender,
          trxId: fbTrxId || `SYNC-${Date.now()}`,
          status: 'pending' as const,
          createdAt: String(cleanFb.createdAt || new Date().toISOString())
        };
        list.unshift(syncedEntry);
        idx = 0;
      }
    }

    if (idx === -1) {
      return res.status(404).json({ success: false, error: 'Wallet top-up request not found.' });
    }
    const existing = list[idx];
    if (existing.status !== 'pending') {
      return res.status(409).json({
        success: false,
        error: `Top-up request is already ${existing.status} and cannot be processed twice.`
      });
    }
    const nowIso = new Date().toISOString();
    const prevLog: any[] = Array.isArray(existing.activityLog) ? existing.activityLog : [];
    const updatedTopUp = {
      ...existing,
      status: decision,
      decidedAt: nowIso,
      processedAt: nowIso,
      rejectionReason: decision === 'rejected' ? String(reason || '').slice(0, 240) : undefined,
      activityLog: [
        {
          time: nowIso,
          actor: 'Admin',
          action: decision === 'approved' ? 'Approved' : 'Rejected',
          note:
            decision === 'approved'
              ? `Credited ৳${Number(existing.amount || 0)} via ${String(existing.method || 'mfs').toUpperCase()}`
              : String(reason || 'Rejected by Admin').slice(0, 200)
        },
        ...prevLog
      ].slice(0, 30)
    };
    list[idx] = updatedTopUp;
    current.walletTopUps = list.slice(0, 300);

    let updatedWalletBalance: number | undefined;
    let updatedCustomerAccount: any = null;
    if (decision === 'approved') {
      const targetPhoneRaw = String(existing.customerPhone || existing.senderNumber || '').trim();
      const targetNormDigits = normalizeBdPhone(targetPhoneRaw);
      const accounts: any[] = Array.isArray(current.customerAccounts) ? [...current.customerAccounts] : [];
      let accIdx = accounts.findIndex(
        (a) =>
          a &&
          (isMatchingWalletPhone(a.phone, existing.customerPhone) ||
            isMatchingWalletPhone(a.phone, existing.senderNumber))
      );
      if (accIdx === -1 && existing.customerName) {
        const cleanCustName = String(existing.customerName || '').trim().toLowerCase();
        if (cleanCustName && cleanCustName !== 'customer' && cleanCustName !== 'গ্রাহক') {
          const nameMatches = accounts.filter(
            (a) => a && String(a.name || '').trim().toLowerCase() === cleanCustName
          );
          if (nameMatches.length === 1) {
            accIdx = accounts.indexOf(nameMatches[0]);
          }
        }
      }

      const creditAmount = Math.max(0, Number(existing.amount) || 0);
      const clientPriorBal = Math.max(0, Number(req.body?.customerCurrentBalance) || 0);
      if (accIdx !== -1) {
        const acc = accounts[accIdx];
        const baseBal = Math.max(0, Number(acc.lifetimeWalletBalance ?? acc.walletBalance ?? 0), clientPriorBal);
        const nextLifetime = baseBal + creditAmount;
        updatedCustomerAccount = {
          ...acc,
          lifetimeWalletBalance: nextLifetime,
          walletBalance: nextLifetime,
          lastWalletCreditAt: acc.lastWalletCreditAt || nowIso,
          updatedAt: nowIso
        };
        accounts[accIdx] = updatedCustomerAccount;
        updatedWalletBalance = nextLifetime;
      } else {
        const ordersList: any[] = Array.isArray(current.orders) ? current.orders : [];
        const matchedOrder = ordersList.find(
          (o) =>
            o?.customer?.phone &&
            (isMatchingWalletPhone(o.customer.phone, existing.customerPhone) ||
              isMatchingWalletPhone(o.customer.phone, existing.senderNumber))
        );
        const nextBal = clientPriorBal + creditAmount;
        updatedWalletBalance = nextBal;
        updatedCustomerAccount = {
          phone: targetPhoneRaw || existing.senderNumber,
          name: matchedOrder?.customer?.name || existing.customerName || 'Customer',
          username: targetNormDigits || `cust${Date.now()}`,
          email: matchedOrder?.customer?.email || `${targetNormDigits || 'customer'}@buyonebd.com`,
          address: matchedOrder?.customer?.address || '',
          district: matchedOrder?.customer?.district || 'Dhaka - Inside City',
          lifetimeWalletBalance: nextBal,
          walletBalance: nextBal,
          promoBalance: 0,
          loyaltyPoints: 0,
          lastWalletCreditAt: nowIso,
          createdAt: nowIso,
          updatedAt: nowIso
        };
        accounts.unshift(updatedCustomerAccount);
      }
      current.customerAccounts = accounts;
    }

    const methodUpper = String(existing.method || 'MFS').toUpperCase();
    const notif = {
      id: `notif-wallet-${id}-${decision}-${Date.now()}`,
      category: 'promo',
      title:
        decision === 'approved'
          ? `Wallet Top-Up Approved (+৳${Number(existing.amount || 0).toLocaleString()})`
          : `Wallet Top-Up Rejected (৳${Number(existing.amount || 0).toLocaleString()})`,
      titleBn:
        decision === 'approved'
          ? `ওয়ালেট টপ-আপ অনুমোদিত (+৳${Number(existing.amount || 0).toLocaleString()})`
          : `ওয়ালেট টপ-আপ বাতিল হয়েছে (৳${Number(existing.amount || 0).toLocaleString()})`,
      message:
        decision === 'approved'
          ? `৳${Number(existing.amount || 0).toLocaleString()} added to your Lifetime Wallet (${methodUpper} TrxID: ${existing.trxId}).`
          : `Your ${methodUpper} request (TrxID: ${existing.trxId}) was rejected.${reason ? ` Reason: ${reason}` : ''}`,
      messageBn:
        decision === 'approved'
          ? `আপনার লাইফটাইম ওয়ালেটে ৳${Number(existing.amount || 0).toLocaleString()} যোগ করা হয়েছে (${methodUpper} TrxID: ${existing.trxId})।`
          : `আপনার ${methodUpper} টপ-আপ অনুরোধটি (TrxID: ${existing.trxId}) বাতিল করা হয়েছে।${reason ? ` কারণ: ${reason}` : ''}`,
      createdAt: nowIso,
      actionType: 'open_wallet',
      targetPhone: existing.customerPhone || existing.senderNumber
    };
    current.userNotifications = [notif, ...(Array.isArray(current.userNotifications) ? current.userNotifications : [])].slice(0, 120);
    current.lastUpdated = nowIso;
    saveStoreData(current);
    const safeAccOut = updatedCustomerAccount
      ? (() => {
          const { password: _pw, ...rest } = updatedCustomerAccount;
          return rest;
        })()
      : null;
    broadcastWs({
      type: 'wallet:sync',
      topUp: updatedTopUp,
      customerPhone: updatedCustomerAccount?.phone || existing.customerPhone || existing.senderNumber,
      walletBalance: updatedWalletBalance,
      customerAccount: safeAccOut,
      userNotifications: current.userNotifications
    });

    return res.json({
      success: true,
      topUp: updatedTopUp,
      walletBalance: updatedWalletBalance,
      customerAccount: safeAccOut
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Wallet decision failed' });
  }
});

// Edit an existing or synced wallet top-up request
app.post('/api/wallet/topup/:id/edit', requireAdminAuth, (req, res) => {
  try {
    const { id } = req.params;
    const clean = sanitizeInput(req.body || {});
    const current = loadStoreData() || {};
    const list: any[] = Array.isArray(current.walletTopUps) ? [...current.walletTopUps] : [];
    const idx = list.findIndex((w) => w && w.id === id);
    const updates = clean.updates && typeof clean.updates === 'object' ? clean.updates : clean;
    const base = idx !== -1 ? list[idx] : clean.topUp && typeof clean.topUp === 'object' ? { ...clean.topUp, id } : null;
    if (!base) {
      return res.status(404).json({ success: false, error: 'Wallet top-up request not found.' });
    }
    const nowIso = new Date().toISOString();
    const nextItem = {
      ...base,
      ...(updates.amount !== undefined ? { amount: Math.max(1, Math.round(Number(updates.amount) || base.amount)) } : {}),
      ...(updates.trxId !== undefined ? { trxId: String(updates.trxId).trim().toUpperCase().slice(0, 64) } : {}),
      ...(updates.senderNumber !== undefined ? { senderNumber: String(updates.senderNumber).trim().slice(0, 32) } : {}),
      ...(updates.customerPhone !== undefined ? { customerPhone: String(updates.customerPhone).trim().slice(0, 32) } : {}),
      ...(updates.customerName !== undefined ? { customerName: String(updates.customerName).trim().slice(0, 120) } : {}),
      ...(updates.adminNote !== undefined ? { adminNote: String(updates.adminNote).trim().slice(0, 240) } : {}),
      updatedAt: nowIso
    };
    if (idx !== -1) list[idx] = nextItem;
    else list.unshift(nextItem);
    current.walletTopUps = list.slice(0, 300);
    current.lastUpdated = nowIso;
    saveStoreData(current);
    broadcastWs({ type: 'wallet:sync', topUp: nextItem });
    return res.json({ success: true, topUp: nextItem });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to edit wallet top-up' });
  }
});

// Admin Direct Single-User Wallet Balance Adjustment & Expiry Action
app.post('/api/wallet/adjust', requireAdminAuth, (req, res) => {
  try {
    const clean = sanitizeInput(req.body || {});
    const identifier = String(clean.identifier || '').trim();
    const action = String(clean.action || 'adjust').trim().toLowerCase();
    const delta = Math.round(Number(clean.delta) || 0);
    const reason = String(clean.reason || '').trim().slice(0, 200);
    const fallbackName = String(clean.name || '').trim().slice(0, 120);
    const fallbackEmail = String(clean.email || '').trim().toLowerCase().slice(0, 160);

    if (!identifier || (action === 'adjust' && (!Number.isFinite(delta) || delta === 0))) {
      return res.status(400).json({ success: false, error: 'Valid customer identifier and non-zero delta or action are required.' });
    }

    const cleanId = identifier.toLowerCase();
    const idDigits = normalizeBdPhone(identifier);
    const current = loadStoreData() || {};
    const accounts: any[] = Array.isArray(current.customerAccounts) ? [...current.customerAccounts] : [];
    const ordersList: any[] = Array.isArray(current.orders) ? current.orders : [];
    const nowIso = new Date().toISOString();

    let accIdx = accounts.findIndex((a) => {
      if (!a) return false;
      const aUser = String(a.username || '').trim().toLowerCase();
      const aEmail = String(a.email || '').trim().toLowerCase();
      return (
        isMatchingWalletPhone(a.phone, identifier) ||
        (aUser && aUser === cleanId) ||
        (aEmail && aEmail === cleanId)
      );
    });

    if (accIdx === -1) {
      const matchedOrder = ordersList.find((o) => {
        const oEmail = String(o?.customer?.email || '').trim().toLowerCase();
        return isMatchingWalletPhone(o?.customer?.phone, identifier) || (oEmail && oEmail === cleanId);
      });
      if (!matchedOrder && idDigits.length < 10 && !fallbackName) {
        return res.status(404).json({ success: false, error: 'Customer profile not found.' });
      }
      const orderPhone = String(matchedOrder?.customer?.phone || identifier).trim();
      const orderDigits = normalizeBdPhone(orderPhone);
      const newAccount = {
        name: matchedOrder?.customer?.name || fallbackName || 'Customer',
        username: (orderDigits || cleanId || `cust${Date.now()}`).slice(0, 24),
        phone: orderPhone,
        email: matchedOrder?.customer?.email || fallbackEmail || `${orderDigits || 'customer'}@buyonebd.com`,
        address: matchedOrder?.customer?.address || '',
        district: matchedOrder?.customer?.district || 'Dhaka - Inside City',
        loyaltyPoints: 0,
        walletBalance: 0,
        lifetimeWalletBalance: 0,
        promoBalance: 0,
        createdAt: nowIso,
        updatedAt: nowIso
      };
      accounts.unshift(newAccount);
      accIdx = 0;
    }

    const target = accounts[accIdx];
    const currentLifetime = Math.max(0, Number(target.lifetimeWalletBalance ?? target.walletBalance ?? 0));
    let nextLifetime = currentLifetime;
    let updatedAcc: any = { ...target, updatedAt: nowIso };

    if (action === 'expire_zero') {
      nextLifetime = 0;
      updatedAcc = {
        ...updatedAcc,
        lifetimeWalletBalance: 0,
        walletBalance: 0
      };
    } else if (action === 'reset_expiry') {
      nextLifetime = currentLifetime;
      updatedAcc = {
        ...updatedAcc,
        lastPurchaseAt: nowIso,
        lastWalletCreditAt: nowIso
      };
    } else {
      nextLifetime = Math.max(0, currentLifetime + delta);
      updatedAcc = {
        ...updatedAcc,
        lifetimeWalletBalance: nextLifetime,
        walletBalance: nextLifetime,
        lastWalletCreditAt: delta > 0 ? target.lastWalletCreditAt || nowIso : target.lastWalletCreditAt
      };
    }
    accounts[accIdx] = updatedAcc;
    current.customerAccounts = accounts;

    const absDelta = Math.abs(delta);
    const notif = {
      id: `notif-wallet-adj-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      category: 'promo',
      title:
        action === 'expire_zero'
          ? 'Wallet Balance Expired'
          : action === 'reset_expiry'
          ? 'Wallet Validity Extended (+30 Days)'
          : delta > 0
          ? `Wallet Credited (+৳${absDelta.toLocaleString()})`
          : `Wallet Adjusted (-৳${absDelta.toLocaleString()})`,
      titleBn:
        action === 'expire_zero'
          ? 'ওয়ালেট ব্যালেন্স মেয়াদোত্তীর্ণ হয়েছে'
          : action === 'reset_expiry'
          ? 'ওয়ালেট মেয়াদ ৩০ দিন বাড়ানো হয়েছে'
          : delta > 0
          ? `ওয়ালেটে +৳${absDelta.toLocaleString()} যোগ হয়েছে`
          : `ওয়ালেট থেকে ৳${absDelta.toLocaleString()} সমন্বয় হয়েছে`,
      message: `${reason ? `${reason} · ` : ''}Updated Lifetime Wallet Balance: ৳${nextLifetime.toLocaleString()}.`,
      messageBn: `${reason ? `${reason} · ` : ''}আপনার বর্তমান লাইফটাইম ওয়ালেট ব্যালেন্স: ৳${nextLifetime.toLocaleString()}।`,
      createdAt: nowIso,
      actionType: 'open_wallet',
      targetPhone: updatedAcc.phone
    };
    current.userNotifications = [notif, ...(Array.isArray(current.userNotifications) ? current.userNotifications : [])].slice(0, 120);
    current.lastUpdated = nowIso;
    saveStoreData(current);

    const { password: _pw, ...safeAccOut } = updatedAcc;
    broadcastWs({
      type: 'wallet:sync',
      customerPhone: updatedAcc.phone,
      walletBalance: nextLifetime,
      customerAccount: safeAccOut,
      userNotifications: current.userNotifications
    });

    return res.json({
      success: true,
      walletBalance: nextLifetime,
      customerAccount: safeAccOut
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to adjust customer wallet balance' });
  }
});

// Storefront Public Customer Registration, Login & Profile Sync
app.post('/api/customer/register', (req, res) => {
  try {
    const clean = sanitizeInput(req.body || {});
    const name = String(clean.name || '').trim().slice(0, 120);
    const username = String(clean.username || '').trim().toLowerCase().slice(0, 60);
    const phone = String(clean.phone || '').trim().slice(0, 32);
    const phoneDigits = phone.replace(/[^0-9]/g, '').slice(-11);
    const emailRaw = String(clean.email || '').trim().toLowerCase().slice(0, 160);
    const password = String(req.body?.password || '').slice(0, 120);

    if (!name || phoneDigits.length < 10 || !username || password.length < 4) {
      return res.status(400).json({
        success: false,
        error: 'Name, username, valid 11-digit phone number, and password (min 4 chars) are required.'
      });
    }

    const current = loadStoreData() || {};
    const accounts: any[] = Array.isArray(current.customerAccounts) ? [...current.customerAccounts] : [];
    const dup = accounts.find((a) => {
      if (!a) return false;
      const aDigits = String(a.phone || '').replace(/[^0-9]/g, '').slice(-11);
      const aUser = String(a.username || '').trim().toLowerCase();
      return (aUser && aUser === username) || (phoneDigits && aDigits === phoneDigits);
    });
    if (dup) {
      return res.status(409).json({
        success: false,
        error: 'An account with this phone number or username already exists.'
      });
    }

    const nowIso = new Date().toISOString();
    const newAcc = {
      name,
      username,
      phone,
      email: emailRaw || `${username}@buyonebd.com`,
      address: String(clean.address || '').trim().slice(0, 260),
      district: String(clean.district || 'Dhaka - Inside City').trim().slice(0, 80),
      password,
      loyaltyPoints: 0,
      walletBalance: 0,
      lifetimeWalletBalance: 0,
      promoBalance: 0,
      browsingHistory: [],
      savedCoupons: [],
      createdAt: nowIso,
      updatedAt: nowIso
    };
    current.customerAccounts = [newAcc, ...accounts];
    current.lastUpdated = nowIso;
    saveStoreData(current);

    const { password: _pw, ...safeAcc } = newAcc;
    return res.json({ success: true, customer: safeAcc });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Registration failed' });
  }
});

app.post('/api/customer/login', (req, res) => {
  try {
    const identifier = String(req.body?.identifier || '').trim().toLowerCase();
    const idDigits = identifier.replace(/[^0-9]/g, '').slice(-11);
    const password = String(req.body?.password || '');

    if (!identifier || !password) {
      return res.status(400).json({ success: false, error: 'Identifier and password are required.' });
    }

    const current = loadStoreData() || {};
    const accounts: any[] = Array.isArray(current.customerAccounts) ? current.customerAccounts : [];
    const matched = accounts.find((a) => {
      if (!a) return false;
      const aDigits = String(a.phone || '').replace(/[^0-9]/g, '').slice(-11);
      const aUser = String(a.username || '').trim().toLowerCase();
      const aEmail = String(a.email || '').trim().toLowerCase();
      const idMatch =
        (aUser && aUser === identifier) ||
        (aEmail && aEmail === identifier) ||
        (idDigits.length >= 10 && aDigits === idDigits);
      if (!idMatch) return false;
      return String(a.password || '123456') === password;
    });

    if (!matched) {
      return res.status(401).json({ success: false, error: 'Invalid username, phone, email, or password.' });
    }

    const bal = Math.max(0, Number(matched.lifetimeWalletBalance ?? matched.walletBalance ?? 0));
    const { password: _pw, ...safeMatched } = matched;
    return res.json({
      success: true,
      customer: {
        ...safeMatched,
        walletBalance: bal,
        lifetimeWalletBalance: bal
      }
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Login failed' });
  }
});

app.post('/api/customer/profile', (req, res) => {
  try {
    const clean = sanitizeInput(req.body || {});
    const originalPhone = String(clean.originalPhone || clean.phone || '').replace(/[^0-9]/g, '').slice(-11);
    const originalUsername = String(clean.originalUsername || clean.username || '').trim().toLowerCase();
    if (originalPhone.length < 10 && !originalUsername) {
      return res.status(400).json({ success: false, error: 'Customer phone or username is required.' });
    }

    const current = loadStoreData() || {};
    const accounts: any[] = Array.isArray(current.customerAccounts) ? [...current.customerAccounts] : [];
    const idx = accounts.findIndex((a) => {
      if (!a) return false;
      const aDigits = String(a.phone || '').replace(/[^0-9]/g, '').slice(-11);
      const aUser = String(a.username || '').trim().toLowerCase();
      return (originalPhone.length >= 10 && aDigits === originalPhone) || (originalUsername && aUser === originalUsername);
    });
    if (idx === -1) {
      return res.status(404).json({ success: false, error: 'Customer profile not found.' });
    }

    const existing = accounts[idx];
    const nowIso = new Date().toISOString();
    const updatedAcc = {
      ...existing,
      name: clean.name ? String(clean.name).trim().slice(0, 120) : existing.name,
      username: clean.username ? String(clean.username).trim().toLowerCase().slice(0, 60) : existing.username,
      phone: clean.phone ? String(clean.phone).trim().slice(0, 32) : existing.phone,
      email: clean.email !== undefined ? String(clean.email).trim().toLowerCase().slice(0, 160) : existing.email,
      address: clean.address !== undefined ? String(clean.address).trim().slice(0, 260) : existing.address,
      district: clean.district ? String(clean.district).trim().slice(0, 80) : existing.district,
      updatedAt: nowIso
    };
    accounts[idx] = updatedAcc;
    current.customerAccounts = accounts;
    current.lastUpdated = nowIso;
    saveStoreData(current);

    const { password: _pw, ...safeAcc } = updatedAcc;
    return res.json({ success: true, customer: safeAcc });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to update profile' });
  }
});

// Storefront Public Customer Price Alerts & Password Reset OTP
app.post('/api/price-alerts', (req, res) => {
  try {
    const clean = sanitizeInput(req.body || {});
    const productId = String(clean.productId || '').trim();
    const contact = String(clean.contact || '').trim();
    const targetPrice = Math.max(1, Math.round(Number(clean.targetPrice) || 0));
    if (!productId || !contact) {
      return res.status(400).json({ success: false, error: 'productId and contact are required.' });
    }
    const current = loadStoreData() || {};
    const alert = {
      id: `pa-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      productId,
      contact: contact.slice(0, 160),
      targetPrice,
      notified: false,
      createdAt: new Date().toISOString()
    };
    current.priceAlerts = [alert, ...(Array.isArray(current.priceAlerts) ? current.priceAlerts : [])].slice(0, 300);
    saveStoreData(current);
    return res.json({ success: true, alert });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to save price alert' });
  }
});

app.post('/api/customer/forgot-password', async (req, res) => {
  try {
    const identifier = String(req.body?.identifier || '').trim().toLowerCase();
    const digits = identifier.replace(/[^0-9]/g, '').slice(-11);
    if (!identifier) {
      return res.status(400).json({ success: false, error: 'Phone number or email is required.' });
    }
    const current = loadStoreData() || {};
    const accounts: any[] = Array.isArray(current.customerAccounts) ? current.customerAccounts : [];
    const matched = accounts.find((a) => {
      const p = String(a?.phone || '').replace(/[^0-9]/g, '').slice(-11);
      const em = String(a?.email || '').trim().toLowerCase();
      return (digits.length >= 10 && p === digits) || (em && em === identifier);
    });
    if (matched) {
      const otpCode = String(crypto.randomInt(100000, 999999));
      const smtpCfg = current?.settings?.smtpSettings;
      if (smtpCfg?.host && smtpCfg?.user && smtpCfg?.pass && matched.email?.includes('@')) {
        try {
          const { transporter, fromHeader } = createSmtpTransporter(smtpCfg);
          await transporter.sendMail({
            from: fromHeader,
            to: matched.email,
            subject: 'BuyOne BD Password Reset Code',
            text: `Your BuyOne BD verification code is ${otpCode}. Valid for 15 minutes.`
          });
        } catch {}
      }
      current.securityLogs = [
        {
          id: `sec-otp-${Date.now()}`,
          event: 'Customer Password Reset Requested',
          detail: `OTP issued for customer ${matched.name || matched.phone}`,
          severity: 'info',
          timestamp: new Date().toISOString()
        },
        ...(Array.isArray(current.securityLogs) ? current.securityLogs : [])
      ].slice(0, 150);
      saveStoreData(current);
    }
    return res.json({
      success: true,
      message: 'If a matching customer account exists, password reset instructions have been processed.'
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Reset request failed' });
  }
});

// Real Steadfast Portal API v1 Proxy (https://portal.steadfast.com.bd/api/v1)
function resolveSteadfastCreds(bodyInput?: any) {
  const saved = loadStoreData();
  const stdf = saved?.settings?.courierSettings?.steadfast || {};
  const apiKey = String(bodyInput?.apiKey || stdf.apiKey || process.env.STEADFAST_API_KEY || '').trim();
  const secretKey = String(bodyInput?.secretKey || stdf.secretKey || process.env.STEADFAST_SECRET_KEY || '').trim();
  let baseUrl = String(bodyInput?.baseUrl || stdf.baseUrl || 'https://portal.steadfast.com.bd/api/v1')
    .trim()
    .replace(/\/+$/, '');
  if (!baseUrl) {
    baseUrl = 'https://portal.steadfast.com.bd/api/v1';
  } else if (/steadfast\.com\.bd/i.test(baseUrl) && !/\/api\/v1$/i.test(baseUrl)) {
    baseUrl = `${baseUrl}/api/v1`;
  }
  return { apiKey, secretKey, baseUrl };
}

async function steadfastHttpRequest(
  endpointUrl: string,
  options: { method: 'GET' | 'POST'; apiKey: string; secretKey: string; body?: any }
): Promise<{ statusCode: number; parsed: any; rawText: string; isHtmlError: boolean }> {
  const parsedUrl = await assertSafeExternalUrl(endpointUrl);
  return new Promise((resolve, reject) => {
    const payloadStr = options.body !== undefined ? JSON.stringify(options.body) : '';
    const isHttps = parsedUrl.protocol === 'https:';
    const mod = isHttps ? https : http;

    const req = mod.request(
      {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port ? Number(parsedUrl.port) : isHttps ? 443 : 80,
        path: `${parsedUrl.pathname}${parsedUrl.search}`,
        method: options.method,
        family: 4, // Enforce IPv4 for reliable Cloud Run -> Steadfast Portal routing
        timeout: 15000,
        headers: {
          'Api-Key': options.apiKey,
          'Secret-Key': options.secretKey,
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'User-Agent': 'BuyOneBD-Courier-Client/1.0',
          ...(payloadStr ? { 'Content-Length': Buffer.byteLength(payloadStr) } : {})
        }
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          const rawText = Buffer.concat(chunks).toString('utf-8');
          const trimmed = rawText.trim();
          let parsed: any = null;
          let isHtmlError = false;
          try {
            parsed = JSON.parse(trimmed);
          } catch {
            isHtmlError = /^<!doctype|<html|the page could not be found/i.test(trimmed);
            const stripped = trimmed
              .replace(/<style[\s\S]*?<\/style>/gi, ' ')
              .replace(/<script[\s\S]*?<\/script>/gi, ' ')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            parsed = {
              message: stripped
                ? stripped.slice(0, 180)
                : `Steadfast returned non-JSON response (HTTP ${res.statusCode || 502})`,
              raw: trimmed.slice(0, 300)
            };
          }
          resolve({
            statusCode: res.statusCode || 500,
            parsed,
            rawText,
            isHtmlError
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Steadfast API request timed out (15s)'));
    });

    req.on('error', (err: any) => {
      const code = err?.code || err?.cause?.code || '';
      reject(new Error(`${err?.message || 'Network error'}${code ? ` (${code})` : ''}`));
    });

    if (payloadStr) {
      req.write(payloadStr);
    }
    req.end();
  });
}

app.post('/api/steadfast/balance', requireAdminAuth, async (req, res) => {
  try {
    const { apiKey, secretKey, baseUrl } = resolveSteadfastCreds(req.body);
    if (!apiKey || !secretKey) {
      return res.status(400).json({ ok: false, success: false, error: 'Steadfast API Key and Secret Key are required.' });
    }
    const { statusCode, parsed, isHtmlError } = await steadfastHttpRequest(`${baseUrl}/get_balance`, {
      method: 'GET',
      apiKey,
      secretKey
    });

    if (statusCode < 200 || statusCode >= 300 || isHtmlError || (parsed?.status && parsed.status !== 200)) {
      const hint = isHtmlError
        ? ` Endpoint returned webpage instead of API JSON (${baseUrl}/get_balance). Ensure Base URL ends with /api/v1 and your API Key/Secret Key are active.`
        : '';
      return res.status(400).json({
        ok: false,
        success: false,
        error: `${parsed?.message || parsed?.error || `Steadfast API returned HTTP ${statusCode}`}${hint}`,
        details: parsed
      });
    }
    const balanceVal = parsed?.current_balance ?? parsed?.balance ?? 0;
    return res.json({
      ok: true,
      success: true,
      balance: balanceVal,
      current_balance: balanceVal,
      data: parsed
    });
  } catch (err: any) {
    const isBlocked = /Invalid external|Only HTTP|restricted|Private or loopback|Embedded credentials/i.test(err?.message || '');
    return res.status(isBlocked ? 400 : 502).json({
      ok: false,
      success: false,
      error: err?.message || 'Failed to connect to Steadfast Portal API'
    });
  }
});

app.post('/api/steadfast/create-order', requireAdminAuth, async (req, res) => {
  try {
    const { invoice, recipient_name, recipient_phone, recipient_address, cod_amount, note } = req.body || {};
    const { apiKey, secretKey, baseUrl } = resolveSteadfastCreds(req.body);
    if (!apiKey || !secretKey) {
      return res.status(400).json({ success: false, error: 'Steadfast API Key & Secret Key are missing.' });
    }
    if (!invoice || !recipient_name || !recipient_phone || !recipient_address) {
      return res.status(400).json({ success: false, error: 'invoice, recipient_name, recipient_phone, recipient_address are required.' });
    }

    const cleanPhone = String(recipient_phone).replace(/[^0-9]/g, '').replace(/^880/, '0').slice(-11);
    const payload = {
      invoice: String(invoice),
      recipient_name: String(recipient_name),
      recipient_phone: cleanPhone,
      recipient_address: String(recipient_address),
      cod_amount: Math.max(0, Math.round(Number(cod_amount) || 0)),
      note: note ? String(note) : ''
    };

    const { statusCode, parsed, isHtmlError } = await steadfastHttpRequest(`${baseUrl}/create_order`, {
      method: 'POST',
      apiKey,
      secretKey,
      body: payload
    });

    if (statusCode < 200 || statusCode >= 300 || isHtmlError || (parsed?.status && parsed.status !== 200)) {
      const errDetail = parsed?.errors
        ? Object.values(parsed.errors).flat().join(', ')
        : parsed?.message || parsed?.error || `Steadfast HTTP ${statusCode}`;
      return res.status(400).json({
        success: false,
        error: isHtmlError ? `${errDetail} (Check Steadfast Base URL: ${baseUrl})` : errDetail,
        details: parsed
      });
    }

    const consignment = parsed?.consignment || parsed?.data || {};
    return res.json({
      success: true,
      consignment_id: String(consignment.consignment_id || parsed?.consignment_id || ''),
      tracking_code: String(consignment.tracking_code || parsed?.tracking_code || ''),
      status: String(consignment.status || 'in_review'),
      data: parsed
    });
  } catch (err: any) {
    return res.status(502).json({
      success: false,
      error: err?.message || 'Steadfast create_order network request failed'
    });
  }
});

app.post('/api/steadfast/status', requireAdminAuth, async (req, res) => {
  try {
    const { consignmentId, invoice, trackingCode } = req.body || {};
    const { apiKey, secretKey, baseUrl } = resolveSteadfastCreds(req.body);
    if (!apiKey || !secretKey) {
      return res.status(400).json({ success: false, error: 'Steadfast API credentials required.' });
    }

    let endpoint = '';
    if (consignmentId && /^\d+$/.test(String(consignmentId).trim())) {
      endpoint = `${baseUrl}/status_by_cid/${encodeURIComponent(String(consignmentId).trim())}`;
    } else if (invoice) {
      endpoint = `${baseUrl}/status_by_invoice/${encodeURIComponent(String(invoice).trim())}`;
    } else if (trackingCode) {
      endpoint = `${baseUrl}/status_by_trackingcode/${encodeURIComponent(String(trackingCode).trim())}`;
    } else {
      return res.status(400).json({ success: false, error: 'consignmentId or invoice is required.' });
    }

    const { statusCode, parsed, isHtmlError } = await steadfastHttpRequest(endpoint, {
      method: 'GET',
      apiKey,
      secretKey
    });

    if (statusCode < 200 || statusCode >= 300 || isHtmlError || (parsed?.status && parsed.status !== 200)) {
      return res.status(400).json({
        success: false,
        error: parsed?.message || parsed?.error || `Steadfast status HTTP ${statusCode}`,
        details: parsed
      });
    }
    return res.json({
      success: true,
      delivery_status: parsed?.delivery_status || 'unknown',
      data: parsed
    });
  } catch (err: any) {
    return res.status(502).json({
      success: false,
      error: err?.message || 'Steadfast status check failed'
    });
  }
});

app.post('/api/fraud-check', requireAdminAuth, (req, res) => {
  const { phone } = req.body || {};
  const cleanPhone = String(phone || '').replace(/[^0-9]/g, '').slice(-11);
  if (!cleanPhone) {
    return res.status(400).json({ success: false, error: 'Valid phone required' });
  }
  const saved = loadStoreData();
  const storeOrders: any[] = Array.isArray(saved?.orders) ? saved.orders : [];
  const customerHistory = storeOrders.filter(
    (o) => String(o?.customer?.phone || '').replace(/[^0-9]/g, '').slice(-11) === cleanPhone
  );
  const delivered = customerHistory.filter((o) => o.status === 'delivered').length;
  const cancelled = customerHistory.filter((o) => o.status === 'cancelled').length;
  const totalOrders = customerHistory.length;
  const successRate =
    totalOrders > 0
      ? Math.max(15, Math.min(100, Math.round(((totalOrders - cancelled) / totalOrders) * 100)))
      : 100;
  const riskLevel = successRate >= 80 ? 'safe' : successRate >= 55 ? 'moderate' : 'high_risk';
  return res.json({
    success: true,
    checked: true,
    successRate,
    totalOrders,
    deliveredCount: delivered,
    cancelledCount: cancelled,
    riskLevel,
    message:
      totalOrders === 0
        ? 'নতুন গ্রাহক নম্বর — পূর্ববর্তী কোনো বাতিল অর্ডার রেকর্ড নেই।'
        : riskLevel === 'safe'
        ? `পূর্ববর্তী ${totalOrders}টি রিয়েল অর্ডারে সফলতা ${successRate}% — নিরাপদ COD অর্ডার।`
        : riskLevel === 'moderate'
        ? `সফলতা ${successRate}% — কল করে ঠিকানা যাচাই বা আংশিক অগ্রিম নেওয়া উত্তম।`
        : `সফলতা ${successRate}% — উচ্চ বাতিলের ঝুঁকি! অগ্রিম ডেলিভারি চার্জ নিন।`
  });
});

// Working SMTP Email Transport & Campaign / Test Endpoints
function createSmtpTransporter(smtpInput?: any) {
  const saved = loadStoreData();
  const cfg = { ...(saved?.settings?.smtpSettings || {}), ...(smtpInput || {}) };

  const host = String(cfg.host || process.env.SMTP_HOST || 'smtp.titan.email').trim();
  const port = Number(cfg.port || process.env.SMTP_PORT || 465);
  const secure = cfg.secure !== undefined ? Boolean(cfg.secure) : String(process.env.SMTP_SECURE || 'true') !== 'false' && port === 465;
  const user = String(cfg.user || process.env.SMTP_USER || '').trim();
  const pass = String(cfg.pass || process.env.SMTP_PASS || '').trim();
  const fromName = String(cfg.fromName || saved?.settings?.storeName || 'BuyOne BD').trim();
  const fromEmail = String(cfg.fromEmail || process.env.SMTP_FROM_EMAIL || user || 'agent@m.buyonebd.com').trim();

  if (!host || !user || !pass) {
    throw new Error('SMTP Host, Username, and Password are required to connect to your mail server.');
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    tls: { minVersion: 'TLSv1.2' },
    connectionTimeout: 12000,
    greetingTimeout: 10000
  });

  return { transporter, fromHeader: `"${fromName}" <${fromEmail}>`, host, port };
}

app.post('/api/email/test', requireAdminAuth, async (req, res) => {
  try {
    const { smtp, toEmail } = req.body || {};
    const recipient = String(toEmail || smtp?.fromEmail || smtp?.user || '').trim();
    if (!recipient || !recipient.includes('@')) {
      return res.status(400).json({ success: false, error: 'Valid recipient email address is required.' });
    }

    const { transporter, fromHeader, host, port } = createSmtpTransporter(smtp);
    await transporter.verify();

    const info = await transporter.sendMail({
      from: fromHeader,
      to: recipient,
      subject: 'BuyOne BD SMTP Test - Connection Verified ✅',
      text: 'Congratulations! Your BuyOne BD Email SMTP configuration is active and verified.',
      html: `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px">
        <h2 style="color:#059669;margin:0 0 8px">BuyOne BD SMTP Verified ✅</h2>
        <p style="color:#334155;font-size:14px">Your mail server <b>${host}:${port}</b> is connected and ready to deliver automated order confirmations and email campaigns.</p>
        <p style="color:#64748b;font-size:12px;margin-top:16px">Sent at ${new Date().toLocaleString()}</p>
      </div>`
    });

    return res.json({
      success: true,
      messageId: info.messageId,
      accepted: info.accepted,
      message: `Test email sent to ${recipient}`
    });
  } catch (err: any) {
    console.error('SMTP test error:', err);
    return res.status(400).json({
      success: false,
      error: err?.message || 'SMTP connection/authentication failed'
    });
  }
});

app.post('/api/email/send', requireAdminAuth, async (req, res) => {
  try {
    const { smtp, to, toList, subject, text, html } = req.body || {};
    const recipients = Array.isArray(toList) && toList.length > 0
      ? toList.filter((e: any) => typeof e === 'string' && e.includes('@'))
      : typeof to === 'string' && to.includes('@')
      ? [to]
      : [];

    if (recipients.length === 0) {
      return res.status(400).json({ success: false, error: 'At least one valid recipient email is required.' });
    }
    if (!subject || (!text && !html)) {
      return res.status(400).json({ success: false, error: 'Subject and message body are required.' });
    }

    const { transporter, fromHeader } = createSmtpTransporter(smtp);
    let sentCount = 0;
    const errors: string[] = [];

    for (const addr of recipients.slice(0, 100)) {
      try {
        await transporter.sendMail({
          from: fromHeader,
          to: addr,
          subject: String(subject),
          text: String(text || ''),
          html: html ? String(html) : `<div style="font-family:sans-serif;line-height:1.6;color:#1e293b">${String(text || '').replace(/\n/g, '<br/>')}</div>`
        });
        sentCount += 1;
      } catch (sendErr: any) {
        errors.push(`${addr}: ${sendErr?.message || 'failed'}`);
      }
    }

    if (sentCount === 0) {
      return res.status(400).json({ success: false, error: errors[0] || 'Failed to send email' });
    }

    return res.json({
      success: true,
      sentCount,
      failedCount: recipients.length - sentCount,
      errors
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Email dispatch failed' });
  }
});

// Dynamic robots.txt served from backend SEO settings
app.get('/robots.txt', (req, res) => {
  const saved = loadStoreData();
  const host = `${req.protocol}://${req.get('host')}`;
  const customRobots = saved?.settings?.seoSettings?.robotsTxt;
  const fallbackRobots = `User-agent: *\nAllow: /\nDisallow: /hossain\n\nSitemap: ${host}/sitemap.xml\n`;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  return res.send(customRobots && customRobots.trim().length > 0 ? customRobots : fallbackRobots);
});

// Dynamic XML sitemap served from current catalog & categories
app.get('/sitemap.xml', (req, res) => {
  const saved = loadStoreData();
  const sitemapEnabled = saved?.settings?.seoSettings?.sitemapEnabled !== false;
  if (!sitemapEnabled) {
    return res.status(404).send('Sitemap disabled');
  }
  const baseUrl = (saved?.settings?.seoSettings?.canonicalUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const now = new Date().toISOString().split('T')[0];

  const staticPaths = ['/', '/products', '/blog', '/about', '/tracking'];
  const cats: any[] = saved?.categories || saved?.settings?.categories || [];
  const catPaths = cats.filter((c) => c?.isActive !== false && c?.slug).map((c) => `/category/${c.slug}`);
  const prods: any[] = saved?.products || [];
  const prodPaths = prods.map((p) => `/product/${p?.seo?.slug || p?.id}`);
  const blogs: any[] = saved?.blogs || [];
  const blogPaths = blogs
    .filter((b) => (typeof b?.isPublished === 'boolean' ? b.isPublished : b?.published !== false) && (b?.slug || b?.id))
    .map((b) => `/blog/${b.slug || b.id}`);

  const escXml = (s: string) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

  const allPaths = Array.from(new Set([...staticPaths, ...catPaths, ...prodPaths, ...blogPaths]));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${allPaths
    .map(
      (p) =>
        `  <url>\n    <loc>${escXml(baseUrl + p)}</loc>\n    <lastmod>${now}</lastmod>\n    <changefreq>${p === '/' || p === '/blog' ? 'daily' : 'weekly'}</changefreq>\n    <priority>${p === '/' ? '1.0' : p.startsWith('/product/') ? '0.9' : p.startsWith('/blog/') ? '0.85' : '0.8'}</priority>\n  </url>`
    )
    .join('\n')}\n</urlset>`;

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.send(xml);
});

// Server-Side Meta Pixel / Conversions API (CAPI) Endpoint
app.get('/api/tracking/pixel', (_req, res) => {
  return res.json({ success: true, active: true, endpoint: '/api/tracking/pixel' });
});

app.post('/api/tracking/pixel', async (req, res) => {
  try {
    const {
      eventName = 'PageView',
      urlPath = '/',
      sourceUrl = '',
      value,
      currency = 'BDT',
      contentName,
      pixelId: bodyPixelId,
      accessToken: bodyAccessToken,
      testEventCode
    } = req.body || {};

    const saved = loadStoreData() || {};
    const fbCfg = saved?.settings?.marketingSettings?.facebookPixel || {};
    const pixelId = bodyPixelId || fbCfg.pixelId || '';
    const accessToken = bodyAccessToken || fbCfg.accessToken || '';

    let status: 'sent_capi' | 'logged_server' = 'logged_server';
    let capiResponse: any = null;

    if (pixelId && accessToken) {
      try {
        const capiPayload: any = {
          data: [
            {
              event_name: eventName,
              event_time: Math.floor(Date.now() / 1000),
              action_source: 'website',
              event_source_url: sourceUrl || urlPath,
              user_data: {
                client_ip_address: req.ip,
                client_user_agent: req.get('user-agent') || 'BuyOneBD'
              },
              custom_data: {
                currency,
                ...(value !== undefined ? { value: Number(value) } : {}),
                ...(contentName ? { content_name: contentName } : {}),
                url_path: urlPath
              }
            }
          ],
          ...(testEventCode || fbCfg.testEventCode ? { test_event_code: testEventCode || fbCfg.testEventCode } : {})
        };

        const fbRes = await fetch(`https://graph.facebook.com/v21.0/${pixelId}/events?access_token=${encodeURIComponent(accessToken)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(capiPayload)
        });
        capiResponse = await fbRes.json().catch(() => null);
        if (fbRes.ok) {
          status = 'sent_capi';
        }
      } catch {
        status = 'logged_server';
      }
    }

    const eventRecord = {
      id: `px-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      eventName,
      urlPath,
      sourceUrl: sourceUrl || urlPath,
      pixelId: pixelId || undefined,
      value,
      currency,
      contentName,
      status,
      timestamp: new Date().toISOString()
    };

    const existingEvents = Array.isArray(saved.pixelEvents) ? saved.pixelEvents : [];
    saved.pixelEvents = [eventRecord, ...existingEvents].slice(0, 120);
    saveStoreData(saved);

    return res.json({ success: true, event: eventRecord, capiResponse });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Pixel log failed' });
  }
});

app.get('/api/tracking/events', requireAdminAuth, (_req, res) => {
  const saved = loadStoreData() || {};
  return res.json({ success: true, events: saved.pixelEvents || [] });
});

// Bidirectional Support Desk API (Customer Browsing Logs, Live Support Chats, Backend Browser Calls)
app.get('/api/support/state', (req, res) => {
  const saved = loadStoreData() || {};
  if (isVerifiedAdminRequest(req)) {
    return res.json({
      success: true,
      browsingHistory: saved.browsingHistory || [],
      supportChats: saved.supportChats || [],
      browserCalls: saved.browserCalls || [],
      whatsappMessages: saved.whatsappMessages || [],
      aiReviewQueue: saved.aiReviewQueue || [],
      pixelEvents: saved.pixelEvents || []
    });
  }
  const visitorSessionId = String(req.query?.visitorSessionId || '').trim();
  const supportChats = visitorSessionId
    ? (Array.isArray(saved.supportChats) ? saved.supportChats : []).filter(
        (c: any) => c && String(c.visitorSessionId || '') === visitorSessionId
      )
    : [];
  const browserCalls = visitorSessionId
    ? (Array.isArray(saved.browserCalls) ? saved.browserCalls : []).filter(
        (c: any) => c && String(c.visitorSessionId || '') === visitorSessionId
      )
    : [];
  return res.json({
    success: true,
    browsingHistory: [],
    supportChats,
    browserCalls,
    whatsappMessages: [],
    aiReviewQueue: [],
    pixelEvents: []
  });
});

app.post('/api/support/browsing', (req, res) => {
  const event = req.body;
  if (!event || !event.urlPath) {
    return res.status(400).json({ success: false, error: 'Missing urlPath' });
  }
  const saved = loadStoreData() || {};
  const existing = Array.isArray(saved.browsingHistory) ? saved.browsingHistory : [];
  saved.browsingHistory = [event, ...existing].slice(0, 150);
  saveStoreData(saved);
  return res.json({ success: true });
});

// Visitor Telemetry (Real IP, Device, Browser, OS, Country)
function parseVisitorUserAgent(ua: string) {
  const s = ua || '';
  const device = /ipad|tablet|playbook|silk/i.test(s)
    ? 'Tablet'
    : /mobi|android|iphone|ipod|blackberry|iemobile|opera mini/i.test(s)
    ? 'Mobile'
    : 'Desktop';
  let browser = 'Other';
  if (/edg\//i.test(s)) browser = 'Edge';
  else if (/opr\//i.test(s) || /opera/i.test(s)) browser = 'Opera';
  else if (/chrome|crios/i.test(s) && !/edg/i.test(s)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(s)) browser = 'Firefox';
  else if (/safari/i.test(s) && !/chrome|crios/i.test(s)) browser = 'Safari';

  let os = 'Other';
  if (/windows nt/i.test(s)) os = 'Windows';
  else if (/android/i.test(s)) os = 'Android';
  else if (/iphone|ipad|ipod/i.test(s)) os = 'iOS';
  else if (/mac os x|macintosh/i.test(s)) os = 'macOS';
  else if (/linux/i.test(s)) os = 'Linux';

  return { device, browser, os };
}

function resolveVisitorCountry(req: express.Request, timezone?: string): string {
  const cfCountry = String(req.headers['cf-ipcountry'] || req.headers['x-vercel-ip-country'] || req.headers['x-appengine-country'] || '').trim().toUpperCase();
  if (cfCountry && cfCountry !== 'XX' && cfCountry !== 'ZZ') {
    if (cfCountry === 'BD') return 'Bangladesh (BD)';
    return cfCountry;
  }
  if (timezone && /dhaka/i.test(timezone)) return 'Bangladesh (BD)';
  const langHdr = String(req.headers['accept-language'] || '').toLowerCase();
  if (langHdr.includes('bn-bd') || langHdr.startsWith('bn')) return 'Bangladesh (BD)';
  return 'Bangladesh (BD)';
}

app.post('/api/analytics/visit', (req, res) => {
  try {
    const { urlPath, path: reqPath, pageTitle = 'BuyOne BD', timezone = '', customerName = '', customerPhone = '' } = req.body || {};
    const finalPath = String(urlPath || reqPath || '/');
    const rawIp =
      String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || req.ip || '127.0.0.1')
        .split(',')[0]
        .trim()
        .replace(/^::ffff:/, '');
    const ua = String(req.headers['user-agent'] || '');
    const { device, browser, os } = parseVisitorUserAgent(ua);
    const country = resolveVisitorCountry(req, timezone);

    const record = {
      id: `vis-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ip: rawIp || 'Unknown',
      device,
      browser,
      os,
      country,
      path: finalPath,
      urlPath: finalPath,
      pageTitle: String(pageTitle || 'BuyOne BD'),
      customerName: customerName ? String(customerName) : undefined,
      customerPhone: customerPhone ? String(customerPhone) : undefined,
      timestamp: new Date().toISOString()
    };

    const saved = loadStoreData() || {};
    const list: any[] = Array.isArray(saved.visitorLogs) ? saved.visitorLogs : [];
    saved.visitorLogs = [record, ...list].slice(0, 300);
    saveStoreData(saved);
    return res.json({ ok: true, success: true, visit: record });
  } catch (err: any) {
    return res.status(500).json({ ok: false, success: false, error: err?.message || 'Telemetry error' });
  }
});

app.get('/api/analytics/visitors', requireAdminAuth, (_req, res) => {
  const saved = loadStoreData() || {};
  const visitors: any[] = (Array.isArray(saved.visitorLogs) ? saved.visitorLogs : []).map((v: any) => ({
    ...v,
    path: v.path || v.urlPath || '/'
  }));
  return res.json({ ok: true, success: true, visitors, activeClients: Math.max(1, activeWsClients.size) });
});

app.post('/api/analytics/product-view', (req, res) => {
  try {
    const productId = String(req.body?.productId || '').trim();
    if (!productId) {
      return res.status(400).json({ ok: false, error: 'productId is required' });
    }
    const saved = loadStoreData() || {};
    const viewsMap: Record<string, number> = { ...(saved.productViews || {}) };
    viewsMap[productId] = (Number(viewsMap[productId]) || 0) + 1;
    saved.productViews = viewsMap;
    saveStoreData(saved);
    const activeClients = Math.max(1, activeWsClients.size);
    broadcastWs({ type: 'views:sync', productViews: viewsMap, activeClients });
    return res.json({
      ok: true,
      productId,
      count: viewsMap[productId],
      productViews: viewsMap,
      activeClients
    });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Failed to record view' });
  }
});

app.post('/api/analytics/product-view/set', requireAdminAuth, (req, res) => {
  try {
    const { productId, count } = req.body || {};
    const saved = loadStoreData() || {};
    const viewsMap: Record<string, number> = { ...(saved.productViews || {}) };
    if (productId === '__all__') {
      Object.keys(viewsMap).forEach((k) => {
        viewsMap[k] = Math.max(0, Number(count) || 0);
      });
    } else if (productId) {
      viewsMap[String(productId)] = Math.max(0, Number(count) || 0);
    }
    saved.productViews = viewsMap;
    saveStoreData(saved);
    const activeClients = Math.max(1, activeWsClients.size);
    broadcastWs({ type: 'views:sync', productViews: viewsMap, activeClients });
    return res.json({ ok: true, productViews: viewsMap, activeClients });
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || 'Failed to update views' });
  }
});

// Fast Google & Search Engine Indexing via IndexNow Protocol
app.post(['/api/seo/indexnow', '/api/admin/seo/indexnow'], requireAdminAuth, async (req, res) => {
  try {
    const saved = loadStoreData() || {};
    const canonicalBase = (
      saved?.settings?.seoSettings?.canonicalUrl ||
      `${req.protocol}://${req.get('host')}`
    ).replace(/\/+$/, '');
    let hostName = 'm.buyonebd.com';
    try {
      hostName = new URL(canonicalBase).hostname;
    } catch {}

    const productsList: any[] = Array.isArray(saved?.products) ? saved.products : [];
    const defaultUrls = [
      `${canonicalBase}/`,
      `${canonicalBase}/products`,
      `${canonicalBase}/about`,
      `${canonicalBase}/tracking`,
      ...productsList.slice(0, 20).map((p) => `${canonicalBase}/product/${p?.seo?.slug || p?.id}`)
    ];
    const urlList = Array.isArray(req.body?.urls) && req.body.urls.length > 0 ? req.body.urls : defaultUrls;

    const indexKey = process.env.INDEXNOW_KEY || 'buyonebd777indexnowkey2026';
    const payload = {
      host: hostName,
      key: indexKey,
      urlList
    };

    let pingStatus = 'submitted';
    let httpStatus = 200;
    try {
      const idxRes = await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(3500)
      });
      httpStatus = idxRes.status;
      if (!idxRes.ok && idxRes.status !== 202) {
        pingStatus = `queued_http_${idxRes.status}`;
      }
    } catch {
      pingStatus = 'local_prepared';
    }

    return res.json({
      ok: true,
      success: true,
      status: pingStatus,
      httpStatus,
      indexedCount: urlList.length,
      sitemapUrl: `${canonicalBase}/sitemap.xml`,
      submittedUrls: urlList.slice(0, 10),
      timestamp: new Date().toLocaleTimeString()
    });
  } catch (err: any) {
    return res.status(500).json({ ok: false, success: false, error: err?.message || 'IndexNow ping failed' });
  }
});

// =====================================================================
// AUTONOMOUS 24/7 AI SEO AGENT ("Works While You Sleep")
// =====================================================================
let seoAgentRunInFlight = false;

app.get('/api/admin/seo-agent/status', requireAdminAuth, (_req, res) => {
  const saved = loadStoreData() || {};
  const state = ensureSeoAgentState(saved);
  const breakdown = calculateSeoScore(saved);
  return res.json({
    success: true,
    state,
    breakdown,
    serverlessMode: false
  });
});

app.post('/api/admin/seo-agent/config', requireAdminAuth, (req, res) => {
  const saved = loadStoreData() || {};
  const state = ensureSeoAgentState(saved);
  state.config = sanitizeSeoAgentConfig(req.body, state.config);
  state.nextRunAt = computeNextRunIso(state.config);
  saved.seoAgentState = state;
  saved.storeDataVersion = Number(saved.storeDataVersion || 0) + 1;
  saved.lastUpdated = new Date().toISOString();
  saveStoreData(saved);
  return res.json({
    success: true,
    state,
    breakdown: calculateSeoScore(saved),
    serverlessMode: false
  });
});

app.post('/api/admin/seo-agent/run', requireAdminAuth, async (req, res) => {
  if (seoAgentRunInFlight) {
    return res.status(409).json({ success: false, error: 'AI SEO Agent is already running. Please wait a few seconds.' });
  }
  seoAgentRunInFlight = true;
  try {
    const saved = loadStoreData() || {};
    const rawAction = String(req.body?.action || 'full');
    const action = (['full', 'keywords', 'blog', 'products', 'issues', 'index'].includes(rawAction)
      ? rawAction
      : 'full') as 'full' | 'keywords' | 'blog' | 'products' | 'issues' | 'index';
    const result = await runAutonomousSeoAgent({
      storeData: saved,
      trigger: 'manual',
      action,
      forceAll: Boolean(req.body?.forceAll),
      useAi: req.body?.useAi !== false
    });
    saveStoreData(saved);
    return res.json({
      success: true,
      run: result.run,
      state: result.state,
      before: result.before,
      after: result.after,
      changed: result.changed,
      createdBlog: result.run.blogCreatedTitle && Array.isArray(saved?.blogs) ? saved.blogs[0] || null : null,
      serverlessMode: false
    });
  } catch (err: any) {
    console.error('[AI SEO Agent] Run error:', err?.message || err);
    return res.status(500).json({ success: false, error: err?.message || 'AI SEO Agent run failed.' });
  } finally {
    seoAgentRunInFlight = false;
  }
});

// Live Google Merchant Center XML Feed & Meta / TikTok Catalog CSV Feed
app.get('/api/feeds/google-merchant.xml', (req, res) => {
  const saved = loadStoreData() || {};
  const products: any[] = getVisibleCatalogProducts(saved);
  const storeName = saved?.settings?.storeName || 'BuyOne BD';
  const canonicalBase =
    String(saved?.settings?.seoSettings?.canonicalUrl || '').trim().replace(/\/+$/, '') ||
    `${req.protocol}://${req.get('host')}`;

  const escXml = (v: unknown) =>
    String(v || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  const itemsXml = products
    .slice(0, 500)
    .map((p) => {
      const link = `${canonicalBase}/?product=${encodeURIComponent(p.seo?.slug || p.id)}`;
      const img = Array.isArray(p.images) && p.images[0] && !String(p.images[0]).startsWith('data:') ? p.images[0] : '';
      return `    <item>
      <g:id>${escXml(p.sku || p.id)}</g:id>
      <g:title>${escXml(p.title || p.titleBn)}</g:title>
      <g:description>${escXml(p.description || p.title)}</g:description>
      <g:link>${escXml(link)}</g:link>
      ${img ? `<g:image_link>${escXml(img)}</g:image_link>` : ''}
      <g:condition>new</g:condition>
      <g:availability>${Number(p.stock) > 0 ? 'in_stock' : 'out_of_stock'}</g:availability>
      <g:price>${Number(p.price) || 0} BDT</g:price>
      <g:brand>${escXml(p.brand || storeName)}</g:brand>
      <g:google_product_category>${escXml(p.category || 'Shopping')}</g:google_product_category>
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
  <channel>
    <title>${escXml(storeName)} Product Catalog Feed</title>
    <link>${escXml(canonicalBase)}</link>
    <description>Live Google Merchant Center XML feed for Bangladesh &amp; Global E-Commerce</description>
${itemsXml}
  </channel>
</rss>`;

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  return res.status(200).send(xml);
});

app.get('/api/feeds/meta-catalog.csv', (req, res) => {
  const saved = loadStoreData() || {};
  const products: any[] = getVisibleCatalogProducts(saved);
  const storeName = saved?.settings?.storeName || 'BuyOne BD';
  const canonicalBase =
    String(saved?.settings?.seoSettings?.canonicalUrl || '').trim().replace(/\/+$/, '') ||
    `${req.protocol}://${req.get('host')}`;

  const escCsv = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const headers = ['id', 'title', 'description', 'availability', 'condition', 'price', 'link', 'image_link', 'brand'];
  const rows = products.slice(0, 500).map((p) => {
    const link = `${canonicalBase}/?product=${encodeURIComponent(p.seo?.slug || p.id)}`;
    const img = Array.isArray(p.images) && p.images[0] && !String(p.images[0]).startsWith('data:') ? p.images[0] : '';
    return [
      escCsv(p.sku || p.id),
      escCsv(p.title || p.titleBn),
      escCsv(p.description || p.title),
      escCsv(Number(p.stock) > 0 ? 'in stock' : 'out of stock'),
      escCsv('new'),
      escCsv(`${Number(p.price) || 0} BDT`),
      escCsv(link),
      escCsv(img),
      escCsv(p.brand || storeName)
    ].join(',');
  });

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'inline; filename="buyonebd-meta-catalog.csv"');
  return res.status(200).send([headers.join(','), ...rows].join('\n'));
});

// Zero-Cost Social Posts JSON Feed for n8n / Make.com / Zapier / IFTTT Polling
app.get('/api/feeds/social-queue.json', (req, res) => {
  const saved = loadStoreData() || {};
  const posts: any[] = Array.isArray(saved.socialPosts) ? saved.socialPosts : [];
  const platformFilter = String(req.query?.platform || '').trim().toLowerCase();
  const statusFilter = String(req.query?.status || '').trim().toLowerCase();
  const filtered = posts.filter((p) => {
    if (platformFilter && String(p.platform).toLowerCase() !== platformFilter) return false;
    if (statusFilter && String(p.status).toLowerCase() !== statusFilter) return false;
    return true;
  });
  const originUrl = resolvePublicOrigin(req, saved);
  return res.json({
    store: saved?.settings?.storeName || 'BuyOne BD',
    callbackUrl: `${originUrl}/api/n8n/callback`,
    updatedAt: new Date().toISOString(),
    count: filtered.length,
    items: filtered.slice(0, 50).map((rawPost) => {
      const p = normalizeSocialPostMediaUrls(rawPost, originUrl);
      return {
        id: p.id,
        platform: p.platform,
        status: p.status,
        productId: p.productId || '',
        productTitle: p.productTitle || p.title,
        title: p.title,
        viralHook: p.viralHook || '',
        caption: p.caption,
        hashtags: p.hashtags || [],
        hashtagsString: Array.isArray(p.hashtags) ? p.hashtags.join(' ') : '',
        productUrl: p.productUrl || '',
        imageUrl: p.bannerUrl || p.imageUrl || '',
        rawImageUrl: p.imageUrl || '',
        bannerUrl: p.bannerUrl || p.imageUrl || '',
        verticalBannerUrl: p.verticalBannerUrl || p.bannerUrl || p.imageUrl || '',
        videoUrl: p.videoUrl || '',
        mediaType: p.mediaType || (p.videoUrl ? 'video' : p.bannerUrl ? 'banner' : 'image'),
        scheduledAt: p.scheduledAt,
        publishedAt: p.publishedAt || null
      };
    })
  });
});

// BD Bulk SMS Campaign Dispatch Endpoint
app.post('/api/marketing/sms-campaign', requireAdminAuth, async (req, res) => {
  const { title = 'Promo Campaign', segment = 'all_customers', recipients = [], message, provider, apiKey, senderId } = req.body || {};
  if (!message || !String(message).trim()) {
    return res.status(400).json({ success: false, error: 'SMS message body is required.' });
  }
  const saved = loadStoreData() || {};
  const gms = saved?.settings?.globalMarketingSettings || {};
  const effectiveKey = String(apiKey || gms.smsApiKey || '').trim();
  const effectiveSender = String(senderId || gms.smsSenderId || 'BUYONEBD').trim();
  const effectiveProvider = String(provider || gms.smsGatewayProvider || 'ssl_wireless');
  const cleanPhones = Array.from(
    new Set(
      (Array.isArray(recipients) ? recipients : [])
        .map((p) => String(p || '').replace(/[^0-9]/g, ''))
        .filter((p) => p.length >= 10)
    )
  );
  const count = cleanPhones.length;
  const parts = Math.max(1, Math.ceil(String(message).length / 160));
  const estimatedCostBdt = Number((count * parts * 0.45).toFixed(2));
  let status: 'sent' | 'simulated' | 'failed' = effectiveKey && count > 0 ? 'sent' : 'simulated';

  if (effectiveKey && count > 0 && effectiveProvider === 'bulksmsbd') {
    try {
      const r = await fetch('https://bulksmsbd.net/api/smsapi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: effectiveKey,
          senderid: effectiveSender,
          number: cleanPhones.slice(0, 100).join(','),
          message: String(message)
        })
      });
      if (!r.ok) status = 'simulated';
    } catch {
      status = 'simulated';
    }
  }

  const logEntry = {
    id: `sms-${Date.now()}`,
    title: String(title).slice(0, 120),
    segment,
    recipientCount: count,
    message: String(message).slice(0, 500),
    status,
    estimatedCostBdt,
    createdAt: new Date().toISOString()
  };

  saved.bulkSmsLogs = [logEntry, ...(Array.isArray(saved.bulkSmsLogs) ? saved.bulkSmsLogs : [])].slice(0, 50);
  saveStoreData(saved);
  return res.json({ success: true, log: logEntry, logs: saved.bulkSmsLogs });
});

// AI Marketing Copy, Reels Script, Worldwide/Probashi & SEO Metadata Generator
app.post('/api/ai/marketing', requireAdminAuth, async (req, res) => {
  const {
    productTitle = 'BuyOne BD Featured Collection',
    category = 'General',
    price = 990,
    goal = 'conversion',
    lang = 'bn',
    mode = 'ad_copy',
    targetRegion = 'bangladesh',
    currency = 'BDT'
  } = req.body || {};
  const cleanTitle = String(productTitle || 'BuyOne BD Product').trim();
  const cleanPrice = Number(price) || 990;
  const saved = loadStoreData() || {};
  const rates = saved?.settings?.globalMarketingSettings?.exchangeRates || {
    USD: 120,
    GBP: 152,
    EUR: 130,
    AED: 32.7,
    SAR: 32,
    MYR: 26.8
  };
  const rate = currency !== 'BDT' && rates[currency] ? Number(rates[currency]) : 1;
  const convertedPrice = currency === 'BDT' ? `৳${cleanPrice}` : `${currency} ${(cleanPrice / rate).toFixed(2)} (৳${cleanPrice})`;
  const isProbashi = String(targetRegion || 'bangladesh') !== 'bangladesh';

  const buildLocalFallback = () => ({
    headline: isProbashi
      ? lang === 'en'
        ? `🌍 Send ${cleanTitle} to Family in Bangladesh — Only ${convertedPrice}!`
        : `🌍 প্রবাস থেকে দেশে প্রিয়জনকে উপহার দিন ${cleanTitle} — মাত্র ${convertedPrice}!`
      : lang === 'en'
      ? `⚡ Flash Deal: ${cleanTitle} Only ${convertedPrice}!`
      : `⚡ ধামাকা অফার: ${cleanTitle} এখন মাত্র ${convertedPrice}!`,
    subtext: isProbashi
      ? `Gift Delivery Across All 64 Districts in Bangladesh · Order from Abroad · Hotline +8801917942662`
      : lang === 'en'
      ? `100% Authentic · Cash on Delivery All 64 Districts · Hotline +8801917942662`
      : `১০০% অরিজিনাল · সারা বাংলাদেশ ক্যাশ অন ডেলিভারি · হটলাইন +8801917942662`,
    adCopy: isProbashi
      ? `Living abroad (${targetRegion})? Surprise your parents & family anywhere in all 64 districts of Bangladesh with ${cleanTitle} (${convertedPrice})! Fast doorstep gift delivery + WhatsApp photo confirmation via +8801917942662.`
      : lang === 'en'
      ? `Upgrade your lifestyle with ${cleanTitle}! Special price ${convertedPrice} with fast 24-72h delivery across all 64 districts of Bangladesh. Inspect before paying! Order now at BuyOne BD or call +8801917942662.`
      : `সেরা মানের ${cleanTitle} এখন বিশেষ ছাড়ে মাত্র ${convertedPrice}! সারা বাংলাদেশের ৬৪ জেলায় ২৪-৭২ ঘণ্টায় ক্যাশ অন ডেলিভারি। হাতে পেয়ে দেখে পেমেন্ট করুন। অর্ডার করতে ইনবক্স করুন বা কল করুন +8801917942662।`,
    reelScript: lang === 'en'
      ? `[0-3s Hook] Stop scrolling! Need ${cleanTitle}?\n[4-9s Value] Premium quality at ${convertedPrice} with open-box COD across Bangladesh.\n[10-15s CTA] Tap Order Now at BuyOne BD or dial +8801917942662!`
      : `[০-৩ সেকেন্ড হুক] দারুণ কিছু খুঁজছেন? দেখুন ${cleanTitle}!\n[৪-৯ সেকেন্ড ফিচার] প্রিমিয়াম কোয়ালিটি মাত্র ${convertedPrice}—পাচ্ছেন আনবক্সিং চেক ও ক্যাশ অন ডেলিভারি।\n[১০-১৫ সেকেন্ড CTA] স্টক শেষ হওয়ার আগেই BuyOne BD থেকে ১-ক্লিকে অর্ডার করুন!`,
    keywords: `${cleanTitle}, BuyOne BD, Cash on Delivery Bangladesh, ${category}, ${isProbashi ? 'Bangladesh Gift Delivery Worldwide, Probashi Online Shop BD' : 'Best Price BD'}`,
    seoTitle: `${cleanTitle} Price in Bangladesh (${convertedPrice}) | BuyOne BD`,
    seoDescription: `Buy ${cleanTitle} at ${convertedPrice} from BuyOne BD. Fast 24-72h Cash on Delivery across all 64 districts of Bangladesh. Hotline +8801917942662.`
  });

  const formatNormalized = (payload: ReturnType<typeof buildLocalFallback>, provider: string) => ({
    ok: true,
    success: true,
    provider,
    mode,
    targetRegion,
    currency,
    ...payload,
    result: {
      headline: mode === 'seo' ? payload.seoTitle : payload.headline,
      body: mode === 'seo' ? payload.seoDescription : mode === 'reel_script' ? payload.reelScript : payload.adCopy,
      hashtags:
        mode === 'seo'
          ? payload.keywords
          : `#BuyOneBD #CashOnDelivery #BangladeshShopping #${isProbashi ? 'ProbashiBangladesh #SendGiftBD ' : ''}#${category.replace(/[^a-zA-Z0-9]/g, '') || 'TopDeals'}`
    }
  });

  if (!process.env.GEMINI_API_KEY) {
    return res.json(formatNormalized(buildLocalFallback(), 'local_engine'));
  }

  try {
    const response: any = await Promise.race([
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Generate high-converting Bangladeshi & Worldwide Probashi e-commerce marketing assets and SEO metadata for "${cleanTitle}" (Category: ${category}, Price: ${convertedPrice}, Goal: ${goal}, Mode: ${mode}, Target Region: ${targetRegion}, Preferred Language: ${lang === 'en' ? 'English' : 'Bengali & English mix'}). Store is BuyOne BD, Whole Bangladesh 64-district Cash on Delivery & global diaspora gift orders, hotline +8801917942662.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              subtext: { type: Type.STRING },
              adCopy: { type: Type.STRING },
              reelScript: { type: Type.STRING },
              keywords: { type: Type.STRING },
              seoTitle: { type: Type.STRING },
              seoDescription: { type: Type.STRING }
            }
          }
        }
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Gemini timeout')), 5500))
    ]);
    const parsed = JSON.parse((response?.text || '{}').trim());
    return res.json(formatNormalized({ ...buildLocalFallback(), ...parsed }, 'gemini_ai'));
  } catch {
    return res.json(formatNormalized(buildLocalFallback(), 'local_fallback'));
  }
});

const activeWsClients = new Set<WebSocket>();

function broadcastWs(payload: any, excludeSocket?: WebSocket) {
  const msg = JSON.stringify(payload);
  activeWsClients.forEach((client) => {
    if (client !== excludeSocket && client.readyState === WebSocket.OPEN) {
      try {
        client.send(msg);
      } catch {
        // ignore closed client
      }
    }
  });
}

function mergeSupportChatSessions(existingList: any[], incomingList: any[]): any[] {
  const map = new Map<string, any>();
  for (const s of Array.isArray(existingList) ? existingList : []) {
    if (s?.id) map.set(s.id, s);
  }
  for (const s of Array.isArray(incomingList) ? incomingList : []) {
    if (!s?.id) continue;
    const prev = map.get(s.id);
    if (!prev) {
      map.set(s.id, s);
      continue;
    }
    const msgMap = new Map<string, any>();
    for (const m of Array.isArray(prev.messages) ? prev.messages : []) {
      if (m?.id) msgMap.set(m.id, m);
    }
    for (const m of Array.isArray(s.messages) ? s.messages : []) {
      if (m?.id) msgMap.set(m.id, m);
    }
    const prevTime = new Date(prev.lastUpdated || 0).getTime();
    const incTime = new Date(s.lastUpdated || 0).getTime();
    const newer = incTime >= prevTime ? s : prev;
    map.set(s.id, {
      ...prev,
      ...newer,
      visitorSessionId: newer.visitorSessionId || prev.visitorSessionId,
      messages: Array.from(msgMap.values())
    });
  }
  return Array.from(map.values())
    .sort((a, b) => new Date(b.lastUpdated || 0).getTime() - new Date(a.lastUpdated || 0).getTime())
    .slice(0, 60);
}

function mergeBrowserCallSessions(existingList: any[], incomingList: any[]): any[] {
  const map = new Map<string, any>();
  for (const c of Array.isArray(existingList) ? existingList : []) {
    if (c?.id) map.set(c.id, c);
  }
  for (const c of Array.isArray(incomingList) ? incomingList : []) {
    if (!c?.id) continue;
    const prev = map.get(c.id);
    if (!prev) {
      map.set(c.id, c);
      continue;
    }
    const txMap = new Map<string, any>();
    for (const t of Array.isArray(prev.transcript) ? prev.transcript : []) {
      if (t?.id) txMap.set(t.id, t);
    }
    for (const t of Array.isArray(c.transcript) ? c.transcript : []) {
      if (t?.id) txMap.set(t.id, t);
    }
    const statusRank = (st: string) => (st === 'ended' ? 3 : st === 'connected' ? 2 : 1);
    const chosenStatus = statusRank(c.status) >= statusRank(prev.status) ? c.status : prev.status;
    map.set(c.id, {
      ...prev,
      ...c,
      visitorSessionId: c.visitorSessionId || prev.visitorSessionId,
      targetVisitorSessionId: c.targetVisitorSessionId || prev.targetVisitorSessionId,
      status: chosenStatus,
      answeredBy: c.answeredBy || prev.answeredBy,
      endedAt: c.endedAt || prev.endedAt,
      durationSeconds: Math.max(Number(prev.durationSeconds) || 0, Number(c.durationSeconds) || 0),
      transcript: Array.from(txMap.values())
    });
  }
  return Array.from(map.values())
    .sort((a, b) => new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime())
    .slice(0, 60);
}

type SocialInboxChannel =
  | 'chat'
  | 'whatsapp'
  | 'messenger'
  | 'instagram'
  | 'tiktok'
  | 'youtube'
  | 'telegram'
  | 'facebook'
  | 'inquiry';

function isChannelAutoReplyEnabled(saved: any, channel: SocialInboxChannel): boolean {
  const suite = saved?.settings?.autoMarketingSuite || {};
  if (channel === 'whatsapp') return suite.autoInquiryResponder !== false && suite.autoWhatsAppReply !== false;
  if (channel === 'messenger' || channel === 'facebook') return suite.autoMessengerReply !== false;
  if (channel === 'instagram') return suite.autoInstagramReply !== false;
  if (channel === 'tiktok') return suite.autoTikTokReply !== false;
  if (channel === 'youtube') return suite.autoYouTubeReply !== false;
  if (channel === 'telegram') return suite.autoTelegramReply !== false;
  return suite.autoInquiryResponder !== false;
}

function recordSocialInboxPair(
  saved: any,
  opts: {
    platform: SocialInboxChannel;
    senderId: string;
    senderName: string;
    inboundText: string;
    replyText?: string;
    replyStatus?: 'sent' | 'queued' | 'failed';
    productId?: string;
  }
) {
  const list: any[] = Array.isArray(saved.socialInboxMessages) ? [...saved.socialInboxMessages] : [];
  const nowIso = new Date().toISOString();
  const baseUid = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  list.push({
    id: `sin-${baseUid}`,
    platform: opts.platform,
    senderId: String(opts.senderId || 'guest').slice(0, 80),
    senderName: String(opts.senderName || 'Customer').slice(0, 80),
    direction: 'inbound',
    sender: 'user',
    text: String(opts.inboundText || '').slice(0, 1200),
    status: 'received',
    ...(opts.productId ? { productId: opts.productId } : {}),
    timestamp: nowIso
  });
  if (opts.replyText) {
    list.push({
      id: `sout-${baseUid}`,
      platform: opts.platform,
      senderId: String(opts.senderId || 'guest').slice(0, 80),
      senderName: String(opts.senderName || 'Customer').slice(0, 80),
      direction: 'outbound',
      sender: 'ai',
      text: String(opts.replyText).slice(0, 1800),
      status: opts.replyStatus || 'queued',
      ...(opts.productId ? { productId: opts.productId } : {}),
      timestamp: new Date(Date.now() + 50).toISOString()
    });
  }
  saved.socialInboxMessages = list.slice(-500);
}

// Shared Website-Backed AI Catalog Auto-Responder for Chat, Inquiries, WhatsApp, Messenger & All Social Media
async function generateWebsiteCatalogAutoReply(
  saved: any,
  incomingText: string,
  opts: { customerName?: string; productId?: string; originUrl?: string; channel?: SocialInboxChannel; lang?: 'bn' | 'en' } = {}
): Promise<string> {
  const originUrl = (opts.originUrl || saved?.settings?.seoSettings?.canonicalUrl || 'https://m.buyonebd.com').replace(/\/+$/, '');
  const storeName = saved?.settings?.storeName || 'BuyOne BD';
  const fbPageUrl = saved?.settings?.socialAutoConfig?.facebook?.pageUrl || 'https://www.facebook.com/buyonebdscom';
  const customGreeting = String(saved?.settings?.autoMarketingSuite?.autoReplyGreeting || '').trim();
  const query = String(incomingText || '').trim();
  const queryLower = query.toLowerCase();

  // 1. Check custom keyword auto-reply rules configured in Admin
  const kwRules: any[] = Array.isArray(saved?.settings?.aiKeywordRules) ? saved.settings.aiKeywordRules : [];
  for (const rule of kwRules) {
    if (!rule || rule.enabled === false) continue;
    const words = String(rule.keywords || '')
      .split(/[,|]+/)
      .map((s: string) => s.trim().toLowerCase())
      .filter(Boolean);
    if (words.some((w: string) => queryLower.includes(w)) && rule.replyText) {
      return String(rule.replyText).trim();
    }
  }

  // 2. Match matching products from live website catalog
  const catalog = getVisibleCatalogProducts(saved).filter((p: any) => Number(p.stock ?? 0) > 0);
  const allProducts = catalog.length > 0 ? catalog : getVisibleCatalogProducts(saved);

  let matched: any[] = [];
  if (opts.productId) {
    const exact = allProducts.find((p: any) => p.id === opts.productId);
    if (exact) matched.push(exact);
  }
  const tokens = queryLower.split(/[\s,?.!]+/).filter((t) => t.length >= 2);
  const scored = allProducts
    .map((p: any) => {
      const hay = `${p.title || ''} ${p.titleBn || ''} ${p.category || ''} ${p.categoryBn || ''} ${(p.tags || []).join(' ')} ${p.description || ''}`.toLowerCase();
      let score = 0;
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 2;
      }
      if (p.originalPrice && p.originalPrice > p.price) score += 0.5;
      return { p, score };
    })
    .sort((a, b) => b.score - a.score);

  for (const item of scored) {
    if (matched.length >= 3) break;
    if (!matched.some((m) => m.id === item.p.id) && (item.score > 0 || matched.length < 2)) {
      matched.push(item.p);
    }
  }
  if (matched.length === 0) matched = allProducts.slice(0, 3);

  const productSummaries = matched.map((p: any) => {
    const slug = p.seo?.slug || p.id;
    const link = `${originUrl}/?product=${encodeURIComponent(slug)}&utm_source=${opts.channel || 'auto_reply'}&utm_medium=auto`;
    return `• ${p.titleBn || p.title} — ৳${Number(p.price || 0).toLocaleString()} 👉 ${link}`;
  });

  const greetingLine = customGreeting
    ? customGreeting
    : `আসসালামু আলাইকুম${opts.customerName ? ` ${opts.customerName}` : ''}! ${storeName}-এ মেসেজ করার জন্য ধন্যবাদ।`;
  const fallbackReply = `${greetingLine}\n\nআমাদের ওয়েবসাইটের সেরা পণ্য ও অফার মূল্য:\n${productSummaries.join('\n')}\n\n🚚 সারা বাংলাদেশের ৬৪ জেলায় ক্যাশ অন ডেলিভারি (প্রোডাক্ট হাতে পেয়ে চেক করে পেমেন্ট)।\n🛒 সব পণ্য দেখুন: ${originUrl}\n📘 আমাদের Facebook Page: ${fbPageUrl}`;

  const apiKey = String(process.env.GEMINI_API_KEY || saved?.settings?.aiSettings?.geminiApiKey || '').trim();
  const inCooldown = Number(saved?.settings?.autoMarketingSuite?.lastGoogleLeadCooldownUntil || 0) > Date.now();
  if (!apiKey || inCooldown) {
    return fallbackReply;
  }

  try {
    const genClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1alpha',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });
    const prompt = `You are the live sales assistant of "${storeName}" (${originUrl}) in Bangladesh.
Reply politely and concisely (3-5 short lines) in natural Bangladeshi Bengali (matching English if the customer wrote strictly in English).
${customGreeting ? `Opening note preference: "${customGreeting.slice(0, 180)}"\n` : ''}Customer (${opts.customerName || 'Guest'}) via ${opts.channel || 'website'} wrote:
"${query.slice(0, 400)}"

Live matching products from our website (MUST include exact prices & links):
${matched
  .map((p: any) => {
    const slug = p.seo?.slug || p.id;
    return `- ${p.titleBn || p.title} | Price: ৳${p.price} | Stock: ${p.stock} | Link: ${originUrl}/?product=${encodeURIComponent(slug)}`;
  })
  .join('\n')}

Mention 64-district Cash on Delivery (0 advance) and full store URL ${originUrl}. Return plain text only.`;
    const aiResp = await genClient.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt
    });
    const text = String(aiResp.text || '').trim();
    return text || fallbackReply;
  } catch {
    return fallbackReply;
  }
}

app.post('/api/support/chat', async (req, res) => {
  const { sessions } = req.body || {};
  if (!Array.isArray(sessions)) {
    return res.status(400).json({ success: false, error: 'sessions array required' });
  }
  const saved = loadStoreData() || {};
  let merged = mergeSupportChatSessions(saved.supportChats || [], sessions);

  // Instant Website Auto-Reply when a customer sends a new message in live chat
  if (saved?.settings?.autoMarketingSuite?.autoInquiryResponder !== false) {
    const originUrl = resolvePublicOrigin(req, saved);
    for (let i = 0; i < merged.length; i++) {
      const sess = merged[i];
      if (!sess || sess.aiPaused || !Array.isArray(sess.messages) || sess.messages.length === 0) continue;
      const lastMsg = sess.messages[sess.messages.length - 1];
      const alreadyReplied = sess.messages.some((m: any) => m.id === `ai-reply-${lastMsg?.id}`);
      if ((lastMsg?.sender === 'customer' || lastMsg?.sender === 'user') && !alreadyReplied && String(lastMsg.text || '').trim()) {
        const replyText = await generateWebsiteCatalogAutoReply(saved, lastMsg.text, {
          customerName: sess.customerName,
          originUrl,
          channel: 'chat'
        });
        const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        merged[i] = {
          ...sess,
          lastUpdated: new Date().toISOString(),
          messages: [
            ...sess.messages,
            {
              id: `ai-reply-${lastMsg.id}`,
              sender: 'ai',
              text: replyText,
              textBn: replyText,
              time: nowTime
            }
          ]
        };
      }
    }
  }

  saved.supportChats = merged;
  saveStoreData(saved);
  broadcastWs({ type: 'chat:sync', supportChats: saved.supportChats });
  return res.json({ success: true, supportChats: saved.supportChats });
});

app.post('/api/support/call', (req, res) => {
  const { calls } = req.body || {};
  if (!Array.isArray(calls)) {
    return res.status(400).json({ success: false, error: 'calls array required' });
  }
  const saved = loadStoreData() || {};
  saved.browserCalls = mergeBrowserCallSessions(saved.browserCalls || [], calls);
  saveStoreData(saved);
  broadcastWs({ type: 'call:sync', browserCalls: saved.browserCalls });
  return res.json({ success: true, browserCalls: saved.browserCalls });
});

// Meta WhatsApp Cloud API Webhook Verification
app.get('/api/whatsapp/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const savedStore = loadStoreData();
  const expectedToken =
    savedStore?.settings?.marketingSettings?.whatsappCloudApi?.verifyToken ||
    process.env.WHATSAPP_VERIFY_TOKEN ||
    'buyonebd_meta_verify_2026';

  if (mode === 'subscribe' && token === expectedToken) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// Incoming Meta WhatsApp Cloud API Messages Webhook (with Instant Website-Catalog Auto-Reply)
app.post('/api/whatsapp/webhook', async (req, res) => {
  try {
    const entry = req.body?.entry?.[0];
    const change = entry?.changes?.[0]?.value;
    const incomingMsgs = Array.isArray(change?.messages) ? change.messages : [];
    const contacts = Array.isArray(change?.contacts) ? change.contacts : [];
    if (incomingMsgs.length > 0) {
      const saved = loadStoreData() || {};
      const existing: any[] = Array.isArray(saved.whatsappMessages) ? saved.whatsappMessages : [];
      const resellersList: any[] = Array.isArray(saved.resellers) ? saved.resellers : [];
      const cloudCfg = saved?.settings?.marketingSettings?.whatsappCloudApi;
      const originUrl = resolvePublicOrigin(req, saved);

      for (const m of incomingMsgs) {
        const fromDigits = String(m.from || '').replace(/[^0-9]/g, '');
        const last11 = fromDigits.slice(-11);
        const matchedReseller = resellersList.find(
          (r) => String(r.phone || '').replace(/[^0-9]/g, '').slice(-11) === last11
        );
        const profileName = contacts[0]?.profile?.name || matchedReseller?.name || `+${fromDigits}`;
        const textBody = m?.text?.body || m?.button?.text || `[${m.type || 'message'}]`;
        const nextMsg = {
          id: m.id || `wamsg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          phone: last11 || fromDigits,
          contactName: profileName,
          contactType: matchedReseller ? 'reseller' : 'customer',
          direction: 'inbound',
          sender: 'contact',
          text: String(textBody),
          mode: 'webhook',
          status: 'received',
          messageId: m.id,
          timestamp: new Date().toISOString()
        };
        if (!existing.some((x) => x.id === nextMsg.id)) {
          existing.push(nextMsg);
          // Send automatic website-catalog reply on WhatsApp
          if (isChannelAutoReplyEnabled(saved, 'whatsapp')) {
            const replyText = await generateWebsiteCatalogAutoReply(saved, String(textBody), {
              customerName: profileName,
              originUrl,
              channel: 'whatsapp'
            });
            let replyStatus: 'sent' | 'simulated' | 'failed' = 'simulated';
            let outMsgId = `auto_wa_${Date.now()}`;
            if (cloudCfg?.enabled && cloudCfg?.phoneNumberId && cloudCfg?.accessToken && fromDigits) {
              try {
                const waResp = await fetch(`https://graph.facebook.com/v21.0/${cloudCfg.phoneNumberId}/messages`, {
                  method: 'POST',
                  headers: {
                    Authorization: `Bearer ${cloudCfg.accessToken}`,
                    'Content-Type': 'application/json'
                  },
                  body: JSON.stringify({
                    messaging_product: 'whatsapp',
                    recipient_type: 'individual',
                    to: fromDigits,
                    type: 'text',
                    text: { preview_url: true, body: replyText }
                  })
                });
                const waJson: any = await waResp.json().catch(() => ({}));
                if (waResp.ok) {
                  replyStatus = 'sent';
                  outMsgId = waJson?.messages?.[0]?.id || outMsgId;
                } else {
                  replyStatus = 'failed';
                }
              } catch {
                replyStatus = 'failed';
              }
            }
            existing.push({
              id: `wa-autoreply-${nextMsg.id}`,
              phone: last11 || fromDigits,
              contactName: profileName,
              contactType: matchedReseller ? 'reseller' : 'customer',
              direction: 'outbound',
              sender: 'ai',
              text: replyText,
              mode: replyStatus === 'sent' ? 'live' : 'simulated',
              status: replyStatus,
              messageId: outMsgId,
              timestamp: new Date().toISOString()
            });
            recordSocialInboxPair(saved, {
              platform: 'whatsapp',
              senderId: last11 || fromDigits,
              senderName: profileName,
              inboundText: String(textBody),
              replyText,
              replyStatus: replyStatus === 'sent' ? 'sent' : replyStatus === 'failed' ? 'failed' : 'queued'
            });
          } else {
            recordSocialInboxPair(saved, {
              platform: 'whatsapp',
              senderId: last11 || fromDigits,
              senderName: profileName,
              inboundText: String(textBody)
            });
          }
        }
      }
      saved.whatsappMessages = existing.slice(-400);
      saveStoreData(saved);
      broadcastWs({ type: 'whatsapp:sync', whatsappMessages: saved.whatsappMessages });
      broadcastWs({ type: 'socialInbox:sync', socialInboxMessages: saved.socialInboxMessages });
    }
    return res.sendStatus(200);
  } catch (err) {
    console.error('WhatsApp webhook error:', err);
    return res.sendStatus(200);
  }
});

// Get WhatsApp Conversation Thread History
app.get('/api/whatsapp/messages', requireAdminAuth, (_req, res) => {
  const saved = loadStoreData() || {};
  return res.json({
    success: true,
    messages: Array.isArray(saved.whatsappMessages) ? saved.whatsappMessages : []
  });
});

// Storefront Customer Inquiry -> Direct Admin WhatsApp Support Thread + Instant Auto-Reply
app.post('/api/whatsapp/customer-inquiry', async (req, res) => {
  try {
    const {
      phone,
      name,
      message,
      productId,
      productTitle,
      productUrl,
      productPrice
    } = req.body || {};

    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, error: 'Message text is required.' });
    }

    const cleanDigits = String(phone || '').replace(/[^0-9]/g, '');
    const shortPhone = cleanDigits.length >= 6 ? cleanDigits.slice(-11) : `web-${Date.now().toString().slice(-6)}`;
    const senderName = String(name || '').trim() || shortPhone;
    const saved = loadStoreData() || {};
    const existing: any[] = Array.isArray(saved.whatsappMessages) ? saved.whatsappMessages : [];
    const resellersList: any[] = Array.isArray(saved.resellers) ? saved.resellers : [];
    const matchedRes = resellersList.find((r) => String(r.phone || '').replace(/[^0-9]/g, '').slice(-11) === shortPhone);

    const productContext = productTitle
      ? `[Product: ${productTitle}${productPrice ? ` (৳${productPrice})` : ''}${productId ? ` #${productId}` : ''}${productUrl ? `\nLink: ${productUrl}` : ''}]\n`
      : '';

    const threadMsg = {
      id: `wa-cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      phone: shortPhone,
      contactName: matchedRes?.name || senderName,
      contactType: matchedRes ? 'reseller' : 'customer',
      direction: 'inbound',
      sender: 'contact',
      text: `${productContext}${String(message).trim()}`,
      mode: 'live',
      status: 'received',
      timestamp: new Date().toISOString()
    };

    const nextThread = [...existing, threadMsg];
    let autoReplyMsg: any = null;
    if (saved?.settings?.autoMarketingSuite?.autoInquiryResponder !== false) {
      const originUrl = resolvePublicOrigin(req, saved);
      const replyText = await generateWebsiteCatalogAutoReply(saved, String(message).trim(), {
        customerName: senderName,
        productId,
        originUrl,
        channel: 'whatsapp'
      });
      autoReplyMsg = {
        id: `wa-autoreply-${threadMsg.id}`,
        phone: shortPhone,
        contactName: matchedRes?.name || senderName,
        contactType: matchedRes ? 'reseller' : 'customer',
        direction: 'outbound',
        sender: 'ai',
        text: replyText,
        mode: 'live',
        status: 'sent',
        timestamp: new Date().toISOString()
      };
      nextThread.push(autoReplyMsg);
    }

    saved.whatsappMessages = nextThread.slice(-400);
    saveStoreData(saved);
    broadcastWs({ type: 'whatsapp:sync', whatsappMessages: saved.whatsappMessages });

    return res.json({ success: true, threadMsg, autoReplyMsg });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Failed to submit WhatsApp inquiry' });
  }
});

// Meta WhatsApp Cloud API Live / Simulated Message Sender (Persists to Thread & Broadcasts Live)
app.post('/api/whatsapp/send', requireAdminAuth, async (req, res) => {
  try {
    const {
      to,
      message,
      templateName,
      phoneNumberId,
      accessToken,
      apiVersion = 'v21.0',
      contactName,
      contactType,
      orderId,
      senderRole = 'admin'
    } = req.body || {};

    if (!to || (!message && !templateName)) {
      return res.status(400).json({ success: false, error: 'Recipient phone and message or template are required.' });
    }

    const cleanPhone = String(to).replace(/[^0-9]/g, '');
    const formattedPhone = cleanPhone.startsWith('88') ? cleanPhone : `88${cleanPhone}`;
    const shortPhone = cleanPhone.slice(-11) || cleanPhone;
    const saved = loadStoreData() || {};
    const cloudCfg = saved?.settings?.marketingSettings?.whatsappCloudApi;
    const activePhoneId = phoneNumberId || (cloudCfg?.enabled ? cloudCfg.phoneNumberId : '');
    const activeToken = accessToken || (cloudCfg?.enabled ? cloudCfg.accessToken : '');

    const appendToThread = (status: 'sent' | 'simulated' | 'failed', mode: 'live' | 'simulated', messageId?: string) => {
      const existing: any[] = Array.isArray(saved.whatsappMessages) ? saved.whatsappMessages : [];
      const resellersList: any[] = Array.isArray(saved.resellers) ? saved.resellers : [];
      const matchedRes = resellersList.find((r) => String(r.phone || '').replace(/[^0-9]/g, '').slice(-11) === shortPhone);
      const item = {
        id: `wa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        phone: shortPhone,
        contactName: contactName || matchedRes?.name || shortPhone,
        contactType: contactType || (matchedRes ? 'reseller' : 'customer'),
        direction: 'outbound',
        sender: senderRole === 'ai' ? 'ai' : 'admin',
        text: String(message || `[Template: ${templateName}]`),
        templateName: templateName || undefined,
        orderId: orderId || undefined,
        mode,
        status,
        messageId,
        timestamp: new Date().toISOString()
      };
      saved.whatsappMessages = [...existing, item].slice(-300);
      saveStoreData(saved);
      broadcastWs({ type: 'whatsapp:sync', whatsappMessages: saved.whatsappMessages });
      return item;
    };

    // If Meta Cloud API credentials are configured, send real Graph API request
    if (activePhoneId && activeToken) {
      const endpoint = `https://graph.facebook.com/${apiVersion}/${activePhoneId}/messages`;
      const payload = templateName && !message
        ? {
            messaging_product: 'whatsapp',
            to: formattedPhone,
            type: 'template',
            template: { name: templateName, language: { code: 'bn' } }
          }
        : {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: formattedPhone,
            type: 'text',
            text: { preview_url: false, body: String(message) }
          };

      const metaRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken || activeToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const metaJson: any = await metaRes.json().catch(() => ({}));
      if (metaRes.ok) {
        const msgId = metaJson?.messages?.[0]?.id || `wamid.${Date.now()}`;
        const threadMsg = appendToThread('sent', 'live', msgId);
        return res.json({
          success: true,
          mode: 'live',
          messageId: msgId,
          to: formattedPhone,
          threadMsg,
          data: metaJson
        });
      }

      return res.status(metaRes.status).json({
        success: false,
        mode: 'live_error',
        error: metaJson?.error?.message || 'Meta Graph API returned an error',
        details: metaJson
      });
    }

    // Demo / Sandbox fallback when credentials are not yet entered
    const msgId = `sim_wamid_${Date.now()}`;
    const threadMsg = appendToThread('simulated', 'simulated', msgId);
    return res.json({
      success: true,
      mode: 'simulated',
      messageId: msgId,
      to: formattedPhone,
      threadMsg,
      preview: String(message || templateName)
    });
  } catch (err: any) {
    console.error('WhatsApp Cloud API send error:', err);
    return res.status(500).json({ success: false, error: err?.message || 'WhatsApp dispatch failed' });
  }
});

// AI Draft Assistant for WhatsApp Reseller & Customer Support (Admin Dashboard)
app.post('/api/whatsapp/ai-reply', requireAdminAuth, async (req, res) => {
  try {
    const {
      contactName = 'Partner',
      contactType = 'customer',
      resellerInfo,
      latestOrder,
      intent = 'general',
      lang = 'bn',
      customPrompt = ''
    } = req.body || {};

    const saved = loadStoreData() || {};
    const storeName = saved?.settings?.storeName || 'BuyOne BD';
    const hotline = saved?.settings?.hotline || '+8801917942662';
    const isBn = lang !== 'en';

    const buildSmartDraft = () => {
      if (contactType === 'reseller') {
        const code = resellerInfo?.resellerCode || 'RES-PARTNER';
        const comm = resellerInfo?.commissionPercent || 18;
        const bal = resellerInfo?.walletBalance ?? 0;
        const st = resellerInfo?.status || 'pending';

        if (intent === 'approval' || st === 'approved') {
          return isBn
            ? `আসসালামু আলাইকুম ${contactName} ভাই/আপু! 🎉 ${storeName}-এ আপনার রিসেলার একাউন্ট (${code}) এখন অ্যাক্টিভ হয়েছে (কমিশন ${comm}%)। এখন লগইন করেই সব পণ্যের গোপন রিসেলার প্রাইস দেখে কাস্টমারের জন্য অর্ডার করতে পারবেন। ড্যাশবোর্ডে বর্তমান ব্যালেন্স: ৳${bal}। হেল্পলাইন: ${hotline}`
            : `Hello ${contactName}! Your ${storeName} Reseller Account (${code}) is active (${comm}% margin). Sign in to unlock exclusive reseller rates, share catalog links, and place customer COD orders with custom margins. Current wallet: ৳${bal}.`;
        }
        if (intent === 'payout') {
          return isBn
            ? `আসসালামু আলাইকুম ${contactName}, আপনার ${storeName} রিসেলার (${code}) পে-আউট ওয়ালেট ব্যালেন্স এখন ৳${bal}। সর্বনিম্ন ৳${saved?.settings?.resellerSettings?.minPayoutBdt || 500} হলেই পার্টনার পোর্টাল থেকে bKash/Nagad-এ উত্তোলনের রিকোয়েস্ট দিতে পারবেন। কোনো সহায়তা লাগলে এখানেই মেসেজ করুন!`
            : `Hi ${contactName}, your ${storeName} reseller (${code}) wallet balance is ৳${bal}. Submit a withdrawal request anytime via the Partner Portal once above ৳${saved?.settings?.resellerSettings?.minPayoutBdt || 500}.`;
        }
        if (intent === 'order' && latestOrder) {
          return isBn
            ? `প্রিয় রিসেলার ${contactName} (${code}), অর্ডার #${latestOrder.id} (${latestOrder.customer?.name || ''}) এর বর্তমান স্ট্যাটাস: ${latestOrder.status}${latestOrder.courier?.trackingCode ? ` · কুরিয়ার ট্র্যাকিং: ${latestOrder.courier.trackingCode}` : ''}। মোট বিল: ৳${latestOrder.pricing?.total || 0}, আপনার প্রফিট: ৳${latestOrder.resellerProfit || 0}।`
            : `Hi ${contactName} (${code}), Order #${latestOrder.id} status is ${latestOrder.status}${latestOrder.courier?.trackingCode ? ` (Tracking: ${latestOrder.courier.trackingCode})` : ''}. Total: ৳${latestOrder.pricing?.total || 0}, Reseller Profit: ৳${latestOrder.resellerProfit || 0}.`;
        }
        return isBn
          ? `আসসালামু আলাইকুম ${contactName} (${code}), ${storeName} রিসেলার সাপোর্ট ডেস্ক থেকে বলছি! রিসেলিং, কাস্টমার প্রাইস সেটিং, অর্ডার ট্র্যাকিং বা পে-আউট সংক্রান্ত যেকোনো সহায়তার জন্য জানান। আপনার বর্তমান কমিশন হার ${comm}% এবং ওয়ালেট ব্যালেন্স ৳${bal}।`
          : `Hello ${contactName} (${code}) from ${storeName} Reseller Support Desk! How can we assist you today with reseller pricing, customer orders, or payouts? Current balance: ৳${bal}.`;
      }

      // Customer draft
      if (latestOrder) {
        const itemsText = Array.isArray(latestOrder.items)
          ? latestOrder.items.map((i: any) => `${i.productTitleBn || i.productTitle} x${i.quantity}`).join(', ')
          : '';
        return isBn
          ? `আসসালামু আলাইকুম ${contactName}, ${storeName}-এ আপনার অর্ডার #${latestOrder.id} (${itemsText}) এর বর্তমান স্ট্যাটাস: ${latestOrder.status}। মোট বিল: ৳${latestOrder.pricing?.total || 0}${latestOrder.courier?.trackingCode ? ` · Steadfast ট্র্যাকিং: ${latestOrder.courier.trackingCode}` : ''}। বিস্তারিত সহায়তায় ${hotline}।`
          : `Hello ${contactName}, your ${storeName} order #${latestOrder.id} (${itemsText}) is currently ${latestOrder.status}. Total: ৳${latestOrder.pricing?.total || 0}${latestOrder.courier?.trackingCode ? ` (Tracking: ${latestOrder.courier.trackingCode})` : ''}. Helpline: ${hotline}.`;
      }
      return isBn
        ? `আসসালামু আলাইকুম ${contactName}! ${storeName}-এ স্বাগতম। সারা বাংলাদেশে ২৪-৭২ ঘন্টায় ক্যাশ অন ডেলিভারি সুবিধা রয়েছে। আপনার পছন্দের পণ্যের নাম বা অর্ডার নম্বর দিলে এখনই সহায়তা করছি। হটলাইন: ${hotline}`
        : `Hello ${contactName}! Welcome to ${storeName}. We offer 24-72h Cash on Delivery across all 64 districts of Bangladesh. Let us know your product or order ID for instant assistance!`;
    };

    const geminiKey = saved?.settings?.aiSettings?.geminiApiKey || process.env.GEMINI_API_KEY;
    if (geminiKey) {
      try {
        const genClient = new GoogleGenAI({
          apiKey: geminiKey,
          apiVersion: 'v1alpha',
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
        });
        const contextStr = JSON.stringify({
          storeName,
          hotline,
          contactName,
          contactType,
          intent,
          resellerInfo: resellerInfo ? { code: resellerInfo.resellerCode, status: resellerInfo.status, commissionPercent: resellerInfo.commissionPercent, walletBalance: resellerInfo.walletBalance } : null,
          latestOrder: latestOrder ? { id: latestOrder.id, status: latestOrder.status, total: latestOrder.pricing?.total, tracking: latestOrder.courier?.trackingCode } : null
        });
        const resp = await genClient.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `You are ${storeName}'s WhatsApp Support Desk Assistant. Write a concise, helpful WhatsApp reply in ${isBn ? 'Bengali' : 'English'} (2-4 sentences, warm e-commerce tone). Strict rule: NEVER use the word "human", "হিউম্যান", "মানুষ", "Admin Portal", or "/hossain". Context: ${contextStr}. Extra instruction: ${customPrompt || intent}`
                }
              ]
            }
          ]
        });
        const aiText = sanitizeCustomerFacingReply(resp?.text || '');
        if (aiText.trim().length > 10) {
          return res.json({ success: true, draft: aiText.trim(), provider: 'gemini' });
        }
      } catch {
        // fall through to smart fallback
      }
    }

    return res.json({ success: true, draft: sanitizeCustomerFacingReply(buildSmartDraft()), provider: 'smart_auto' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'AI draft generation failed' });
  }
});

// ============================================================================
// HOSTINGER MYSQL DATABASE & SHARED-HOSTING PHP BRIDGE INTEGRATION ENDPOINTS
// ============================================================================
function sanitizeSqlPrefix(raw?: string): string {
  const clean = String(raw || 'buyone_').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 20);
  return clean || 'buyone_';
}

function resolveHostingerConfig(input?: any) {
  const saved = loadStoreData();
  const h = { ...(saved?.settings?.hostingerDbSettings || {}), ...(input || {}) };
  return {
    enabled: Boolean(h.enabled),
    mode: h.mode === 'php_bridge' ? ('php_bridge' as const) : ('mysql_direct' as const),
    host: String(h.host || process.env.HOSTINGER_DB_HOST || 'localhost').trim(),
    port: Number(h.port || process.env.HOSTINGER_DB_PORT || 3306) || 3306,
    database: String(h.database || process.env.HOSTINGER_DB_NAME || '').trim(),
    user: String(h.username || h.user || process.env.HOSTINGER_DB_USER || '').trim(),
    password: String(h.password || process.env.HOSTINGER_DB_PASS || ''),
    tablePrefix: sanitizeSqlPrefix(h.tablePrefix || process.env.HOSTINGER_DB_PREFIX),
    ssl: Boolean(h.ssl),
    autoSyncOnOrder: h.autoSyncOnOrder !== false,
    phpBridgeUrl: String(h.phpBridgeUrl || '').trim(),
    phpBridgeSecret: String(h.phpBridgeSecret || '').trim()
  };
}

async function openHostingerMysqlConnection(cfg: ReturnType<typeof resolveHostingerConfig>) {
  if (!cfg.host || !cfg.database || !cfg.user) {
    throw new Error('Hostinger MySQL Host, Database Name, and Username are required.');
  }
  if (cfg.host === 'localhost' || cfg.host === '127.0.0.1') {
    throw new Error(
      'Cannot reach localhost:3306 from cloud preview server. Enter your Hostinger Remote MySQL hostname (e.g. srvXXXX.hstgr.io) and allow remote access in hPanel, or use Shared Hosting PHP Bridge mode.'
    );
  }
  return mysql.createConnection({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    ssl: cfg.ssl ? { minVersion: 'TLSv1.2' } : undefined,
    connectTimeout: 5000
  });
}

async function ensureHostingerMysqlSchema(conn: mysql.Connection, prefix: string) {
  const tables = {
    kv: `${prefix}store_kv`,
    orders: `${prefix}orders`,
    products: `${prefix}products`,
    customers: `${prefix}customers`
  };

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${tables.kv}\` (
      \`kv_key\` VARCHAR(80) NOT NULL PRIMARY KEY,
      \`kv_value\` LONGTEXT NOT NULL,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${tables.orders}\` (
      \`id\` VARCHAR(64) NOT NULL PRIMARY KEY,
      \`customer_name\` VARCHAR(160) NOT NULL,
      \`customer_phone\` VARCHAR(32) NOT NULL,
      \`district\` VARCHAR(120) DEFAULT '',
      \`total\` DECIMAL(12,2) DEFAULT 0,
      \`status\` VARCHAR(32) DEFAULT 'pending',
      \`source\` VARCHAR(16) DEFAULT 'online',
      \`payload_json\` LONGTEXT NOT NULL,
      \`created_at\` VARCHAR(64) DEFAULT '',
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX \`idx_phone\` (\`customer_phone\`),
      INDEX \`idx_status\` (\`status\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${tables.products}\` (
      \`id\` VARCHAR(64) NOT NULL PRIMARY KEY,
      \`title\` VARCHAR(255) NOT NULL,
      \`category\` VARCHAR(120) DEFAULT '',
      \`price\` DECIMAL(12,2) DEFAULT 0,
      \`stock\` INT DEFAULT 0,
      \`barcode\` VARCHAR(120) DEFAULT '',
      \`payload_json\` LONGTEXT NOT NULL,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await conn.query(`
    CREATE TABLE IF NOT EXISTS \`${tables.customers}\` (
      \`phone\` VARCHAR(32) NOT NULL PRIMARY KEY,
      \`name\` VARCHAR(160) NOT NULL,
      \`email\` VARCHAR(160) DEFAULT '',
      \`wallet_balance\` DECIMAL(12,2) DEFAULT 0,
      \`loyalty_points\` INT DEFAULT 0,
      \`payload_json\` LONGTEXT NOT NULL,
      \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  return Object.values(tables);
}

async function upsertOrderToHostingerMysql(cfg: ReturnType<typeof resolveHostingerConfig>, order: any) {
  let conn: mysql.Connection | null = null;
  try {
    conn = await openHostingerMysqlConnection(cfg);
    await ensureHostingerMysqlSchema(conn, cfg.tablePrefix);
    await conn.query(
      `INSERT INTO \`${cfg.tablePrefix}orders\` (id, customer_name, customer_phone, district, total, status, source, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         customer_name = VALUES(customer_name),
         customer_phone = VALUES(customer_phone),
         district = VALUES(district),
         total = VALUES(total),
         status = VALUES(status),
         payload_json = VALUES(payload_json)`,
      [
        String(order.id),
        String(order.customer?.name || 'Customer').slice(0, 160),
        String(order.customer?.phone || '').slice(0, 32),
        String(order.customer?.district || '').slice(0, 120),
        Number(order.pricing?.total || 0),
        String(order.status || 'pending').slice(0, 32),
        String(order.source || 'online').slice(0, 16),
        JSON.stringify(order),
        String(order.createdAt || new Date().toISOString()).slice(0, 64)
      ]
    );
  } finally {
    if (conn) await conn.end().catch(() => {});
  }
}

app.post('/api/database/hostinger/test', requireAdminAuth, async (req, res) => {
  const cfg = resolveHostingerConfig(req.body?.config);
  if (cfg.mode === 'php_bridge') {
    if (!cfg.phpBridgeUrl) {
      return res.status(400).json({ success: false, error: 'Hostinger PHP Bridge URL is required.' });
    }
    try {
      await assertSafeExternalUrl(cfg.phpBridgeUrl);
      const resp = await fetch(cfg.phpBridgeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Bridge-Secret': cfg.phpBridgeSecret
        },
        body: JSON.stringify({ action: 'ping' })
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        return res.status(400).json({
          success: false,
          error: data?.error || `PHP Bridge returned HTTP ${resp.status}`
        });
      }
      return res.json({
        success: true,
        mode: 'php_bridge',
        version: data.mysqlVersion || 'Hostinger PHP+MySQL Bridge Connected',
        tables: data.tables || []
      });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message || 'Failed to reach PHP Bridge URL' });
    }
  }

  let conn: mysql.Connection | null = null;
  try {
    conn = await openHostingerMysqlConnection(cfg);
    const [rows] = await conn.query('SELECT VERSION() AS version, DATABASE() AS dbName');
    const [tableRows] = await conn.query('SHOW TABLES');
    const info = Array.isArray(rows) && rows[0] ? (rows[0] as any) : {};
    const tableNames = Array.isArray(tableRows) ? tableRows.map((r: any) => Object.values(r)[0]) : [];
    return res.json({
      success: true,
      mode: 'mysql_direct',
      version: info.version || 'MySQL Connected',
      database: info.dbName || cfg.database,
      tables: tableNames
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Hostinger MySQL connection failed'
    });
  } finally {
    if (conn) await conn.end().catch(() => {});
  }
});

app.post('/api/database/hostinger/init-schema', requireAdminAuth, async (req, res) => {
  const cfg = resolveHostingerConfig(req.body?.config);
  if (cfg.mode === 'php_bridge') {
    if (!cfg.phpBridgeUrl) {
      return res.status(400).json({ success: false, error: 'Hostinger PHP Bridge URL is required.' });
    }
    try {
      await assertSafeExternalUrl(cfg.phpBridgeUrl);
      const resp = await fetch(cfg.phpBridgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Bridge-Secret': cfg.phpBridgeSecret },
        body: JSON.stringify({ action: 'init_schema', tablePrefix: cfg.tablePrefix })
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        return res.status(400).json({ success: false, error: data?.error || `HTTP ${resp.status}` });
      }
      return res.json({ success: true, tables: data.tables || [] });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message || 'PHP Bridge schema init failed' });
    }
  }

  let conn: mysql.Connection | null = null;
  try {
    conn = await openHostingerMysqlConnection(cfg);
    const tables = await ensureHostingerMysqlSchema(conn, cfg.tablePrefix);
    return res.json({ success: true, tables });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Schema creation failed' });
  } finally {
    if (conn) await conn.end().catch(() => {});
  }
});

app.post('/api/database/hostinger/sync-push', requireAdminAuth, async (req, res) => {
  const cfg = resolveHostingerConfig(req.body?.config);
  const payload = req.body?.payload || loadStoreData() || {};

  if (cfg.mode === 'php_bridge') {
    if (!cfg.phpBridgeUrl) {
      return res.status(400).json({ success: false, error: 'Hostinger PHP Bridge URL is required.' });
    }
    try {
      await assertSafeExternalUrl(cfg.phpBridgeUrl);
      const resp = await fetch(cfg.phpBridgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Bridge-Secret': cfg.phpBridgeSecret },
        body: JSON.stringify({ action: 'sync_push', tablePrefix: cfg.tablePrefix, payload })
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        return res.status(400).json({ success: false, error: data?.error || `HTTP ${resp.status}` });
      }
      return res.json({ success: true, counts: data.counts || {}, syncedAt: new Date().toISOString() });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'PHP Bridge push failed' });
    }
  }

  let conn: mysql.Connection | null = null;
  try {
    conn = await openHostingerMysqlConnection(cfg);
    await ensureHostingerMysqlSchema(conn, cfg.tablePrefix);

    const p = cfg.tablePrefix;
    const kvEntries: [string, any][] = [
      ['full_backup_json', payload],
      ['settings_json', payload.settings || {}],
      ['categories_json', payload.categories || []],
      ['sliders_json', payload.sliders || []],
      ['reviews_json', payload.reviews || []]
    ];
    for (const [k, v] of kvEntries) {
      await conn.query(
        `INSERT INTO \`${p}store_kv\` (kv_key, kv_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE kv_value = VALUES(kv_value)`,
        [k, JSON.stringify(v)]
      );
    }

    const ordersArr: any[] = Array.isArray(payload.orders) ? payload.orders : [];
    for (const ord of ordersArr) {
      if (!ord?.id) continue;
      await conn.query(
        `INSERT INTO \`${p}orders\` (id, customer_name, customer_phone, district, total, status, source, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           customer_name = VALUES(customer_name),
           customer_phone = VALUES(customer_phone),
           district = VALUES(district),
           total = VALUES(total),
           status = VALUES(status),
           payload_json = VALUES(payload_json)`,
        [
          String(ord.id),
          String(ord.customer?.name || 'Customer').slice(0, 160),
          String(ord.customer?.phone || '').slice(0, 32),
          String(ord.customer?.district || '').slice(0, 120),
          Number(ord.pricing?.total || 0),
          String(ord.status || 'pending').slice(0, 32),
          String(ord.source || 'online').slice(0, 16),
          JSON.stringify(ord),
          String(ord.createdAt || new Date().toISOString()).slice(0, 64)
        ]
      );
    }

    const prodsArr: any[] = Array.isArray(payload.products) ? payload.products : [];
    for (const prod of prodsArr) {
      if (!prod?.id) continue;
      await conn.query(
        `INSERT INTO \`${p}products\` (id, title, category, price, stock, barcode, payload_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           title = VALUES(title),
           category = VALUES(category),
           price = VALUES(price),
           stock = VALUES(stock),
           barcode = VALUES(barcode),
           payload_json = VALUES(payload_json)`,
        [
          String(prod.id),
          String(prod.title || 'Product').slice(0, 255),
          String(prod.category || '').slice(0, 120),
          Number(prod.price || 0),
          Number(prod.stock || 0),
          String(prod.barcode || prod.sku || '').slice(0, 120),
          JSON.stringify(prod)
        ]
      );
    }

    const custArr: any[] = Array.isArray(payload.customerAccounts) ? payload.customerAccounts : [];
    for (const cust of custArr) {
      if (!cust?.phone) continue;
      await conn.query(
        `INSERT INTO \`${p}customers\` (phone, name, email, wallet_balance, loyalty_points, payload_json)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           name = VALUES(name),
           email = VALUES(email),
           wallet_balance = VALUES(wallet_balance),
           loyalty_points = VALUES(loyalty_points),
           payload_json = VALUES(payload_json)`,
        [
          String(cust.phone).slice(0, 32),
          String(cust.name || 'Customer').slice(0, 160),
          String(cust.email || '').slice(0, 160),
          Number(cust.walletBalance || 0),
          Number(cust.loyaltyPoints || 0),
          JSON.stringify(cust)
        ]
      );
    }

    return res.json({
      success: true,
      counts: {
        orders: ordersArr.length,
        products: prodsArr.length,
        customers: custArr.length
      },
      syncedAt: new Date().toISOString()
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Hostinger MySQL push failed' });
  } finally {
    if (conn) await conn.end().catch(() => {});
  }
});

app.post('/api/database/hostinger/sync-pull', requireAdminAuth, async (req, res) => {
  const cfg = resolveHostingerConfig(req.body?.config);
  if (cfg.mode === 'php_bridge') {
    if (!cfg.phpBridgeUrl) {
      return res.status(400).json({ success: false, error: 'Hostinger PHP Bridge URL is required.' });
    }
    try {
      await assertSafeExternalUrl(cfg.phpBridgeUrl);
      const resp = await fetch(cfg.phpBridgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Bridge-Secret': cfg.phpBridgeSecret },
        body: JSON.stringify({ action: 'sync_pull', tablePrefix: cfg.tablePrefix })
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data?.success) {
        return res.status(400).json({ success: false, error: data?.error || `HTTP ${resp.status}` });
      }
      return res.json({ success: true, payload: data.payload });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message || 'PHP Bridge pull failed' });
    }
  }

  let conn: mysql.Connection | null = null;
  try {
    conn = await openHostingerMysqlConnection(cfg);
    const p = cfg.tablePrefix;
    const [kvRows] = await conn.query(`SELECT kv_key, kv_value FROM \`${p}store_kv\``);
    let snapshot: any = {};
    if (Array.isArray(kvRows)) {
      const backupRow = (kvRows as any[]).find((r) => r.kv_key === 'full_backup_json');
      if (backupRow?.kv_value) {
        snapshot = JSON.parse(backupRow.kv_value);
      }
    }
    const [ordRows] = await conn.query(`SELECT payload_json FROM \`${p}orders\` ORDER BY updated_at DESC`);
    const [prodRows] = await conn.query(`SELECT payload_json FROM \`${p}products\``);
    const [custRows] = await conn.query(`SELECT payload_json FROM \`${p}customers\``);

    if (Array.isArray(ordRows) && ordRows.length > 0) {
      snapshot.orders = (ordRows as any[]).map((r) => JSON.parse(r.payload_json));
    }
    if (Array.isArray(prodRows) && prodRows.length > 0) {
      snapshot.products = (prodRows as any[]).map((r) => JSON.parse(r.payload_json));
    }
    if (Array.isArray(custRows) && custRows.length > 0) {
      snapshot.customerAccounts = (custRows as any[]).map((r) => JSON.parse(r.payload_json));
    }

    return res.json({ success: true, payload: snapshot });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Hostinger MySQL pull failed' });
  } finally {
    if (conn) await conn.end().catch(() => {});
  }
});

app.post('/api/database/hostinger/order', requireAdminAuth, async (req, res) => {
  const { order, config } = req.body || {};
  if (!order?.id) {
    return res.status(400).json({ success: false, error: 'Order payload required.' });
  }
  const cfg = resolveHostingerConfig(config);
  if (cfg.mode === 'php_bridge') {
    if (!cfg.phpBridgeUrl) {
      return res.status(400).json({ success: false, error: 'PHP Bridge URL not set.' });
    }
    try {
      await assertSafeExternalUrl(cfg.phpBridgeUrl);
      const resp = await fetch(cfg.phpBridgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Bridge-Secret': cfg.phpBridgeSecret },
        body: JSON.stringify({ action: 'upsert_order', tablePrefix: cfg.tablePrefix, order })
      });
      const data = await resp.json().catch(() => null);
      return res.status(resp.ok ? 200 : 400).json(data || { success: resp.ok });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message || 'Bridge order sync failed' });
    }
  }
  try {
    await upsertOrderToHostingerMysql(cfg, order);
    return res.json({ success: true, orderId: order.id });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Hostinger order sync failed' });
  }
});

app.post('/api/database/hostinger/orders', requireAdminAuth, async (req, res) => {
  const cfg = resolveHostingerConfig(req.body?.config);
  if (cfg.mode === 'php_bridge') {
    if (!cfg.phpBridgeUrl) {
      return res.status(400).json({ success: false, error: 'PHP Bridge URL not set.' });
    }
    try {
      await assertSafeExternalUrl(cfg.phpBridgeUrl);
      const resp = await fetch(cfg.phpBridgeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Bridge-Secret': cfg.phpBridgeSecret },
        body: JSON.stringify({ action: 'list_orders', tablePrefix: cfg.tablePrefix })
      });
      const data = await resp.json().catch(() => null);
      return res.status(resp.ok ? 200 : 400).json(data || { success: false, orders: [] });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err?.message || 'Bridge orders pull failed' });
    }
  }
  let conn: mysql.Connection | null = null;
  try {
    conn = await openHostingerMysqlConnection(cfg);
    await ensureHostingerMysqlSchema(conn, cfg.tablePrefix);
    const [ordRows] = await conn.query(`SELECT payload_json FROM \`${cfg.tablePrefix}orders\` ORDER BY updated_at DESC LIMIT 200`);
    const orders = Array.isArray(ordRows) ? (ordRows as any[]).map((r) => JSON.parse(r.payload_json)) : [];
    return res.json({ success: true, orders });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Hostinger orders pull failed' });
  } finally {
    if (conn) await conn.end().catch(() => {});
  }
});

// Out-of-Stock Waitlist REST Fallback Endpoints
app.get('/api/waitlist', requireAdminAuth, (_req, res) => {
  const saved = loadStoreData() || {};
  return res.json({ success: true, entries: Array.isArray(saved.waitlist) ? saved.waitlist : [] });
});

app.post('/api/waitlist', (req, res) => {
  const entry = req.body?.entry || req.body;
  if (!entry?.productId || !entry?.contact) {
    return res.status(400).json({ success: false, error: 'productId and contact required.' });
  }
  const saved = loadStoreData() || {};
  const list: any[] = Array.isArray(saved.waitlist) ? saved.waitlist : [];
  const nextEntry = {
    ...entry,
    id: entry.id || `wait-${Date.now()}`,
    status: entry.status || 'waiting',
    createdAt: entry.createdAt || new Date().toISOString()
  };
  saved.waitlist = [nextEntry, ...list.filter((w) => w && w.id !== nextEntry.id)].slice(0, 500);
  saveStoreData(saved);
  return res.json({ success: true, entry: nextEntry });
});

function escapeHtmlAttr(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function findProductForSeoRequest(saved: any, reqUrl?: string): any | null {
  const rawUrl = String(reqUrl || '').trim();
  if (!rawUrl || !saved || !Array.isArray(saved.products)) return null;
  let candidate = '';
  try {
    const parsed = new URL(rawUrl, 'https://m.buyonebd.com');
    const qSlug = parsed.searchParams.get('product') || parsed.searchParams.get('p') || '';
    if (qSlug) {
      candidate = decodeURIComponent(qSlug).trim();
    } else {
      const m = parsed.pathname.match(/^\/products?\/([^/?#]+)/i);
      if (m && m[1]) {
        candidate = decodeURIComponent(m[1]).trim();
      }
    }
  } catch {
    const m = rawUrl.match(/\/products?\/([^/?#]+)/i);
    if (m && m[1]) candidate = decodeURIComponent(m[1]).trim();
  }
  if (!candidate) return null;
  const target = candidate.toLowerCase();
  const slugify = (s: string) =>
    String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  return (
    saved.products.find((p: any) => {
      if (!p) return false;
      const pSlug = String(p.seo?.slug || '').trim().toLowerCase();
      const pId = String(p.id || '').trim().toLowerCase();
      const pSku = String(p.sku || '').trim().toLowerCase();
      const pTitleSlug = slugify(p.title || '');
      return (pSlug && pSlug === target) || pId === target || (pSku && pSku === target) || (pTitleSlug && pTitleSlug === target);
    }) || null
  );
}

function resolveAbsoluteSeoImageUrl(rawImage: string, originUrl: string, fallbackProductKey?: string): string {
  const trimmed = String(rawImage || '').trim();
  const cleanOrigin = String(originUrl || '').replace(/\/+$/, '');
  if (!trimmed) {
    return fallbackProductKey && cleanOrigin
      ? `${cleanOrigin}/api/og-image/${encodeURIComponent(fallbackProductKey)}`
      : 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=1200';
  }
  if (trimmed.startsWith('data:image/')) {
    return fallbackProductKey && cleanOrigin
      ? `${cleanOrigin}/api/og-image/${encodeURIComponent(fallbackProductKey)}`
      : 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=1200';
  }
  if (trimmed.startsWith('/generated-media/')) {
    return normalizeGeneratedMediaUrl(trimmed, cleanOrigin);
  }
  if (trimmed.startsWith('/')) {
    return cleanOrigin ? `${cleanOrigin}${trimmed}` : trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return cleanOrigin ? `${cleanOrigin}/${trimmed.replace(/^\/+/, '')}` : trimmed;
}

function upsertHtmlMetaTag(html: string, attrKey: 'name' | 'property', attrVal: string, content: string): string {
  const safeContent = escapeHtmlAttr(content);
  const tag = `<meta ${attrKey}="${attrVal}" content="${safeContent}" />`;
  const regex = new RegExp(`<meta\\s+${attrKey}=["']${attrVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*\\/?>`, 'i');
  if (regex.test(html)) {
    return html.replace(regex, tag);
  }
  return html.replace('</head>', `  ${tag}\n</head>`);
}

function readLocalSeoImageMeta(rawImage: string): { width?: number; height?: number; mime?: string } {
  const match = String(rawImage || '').match(/\/generated-media\/([a-zA-Z0-9._-]+)(?:\?.*)?$/);
  if (!match) return {};
  const fname = path.basename(match[1]);
  const diskPath = path.join(GENERATED_MEDIA_DIR, fname);
  if (!diskPath.startsWith(GENERATED_MEDIA_DIR + path.sep) || !fs.existsSync(diskPath)) return {};
  const ext = path.extname(fname).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
  try {
    const buf = fs.readFileSync(diskPath);
    if (ext === '.png' && buf.length >= 24) {
      return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), mime };
    }
    if (ext === '.jpg' || ext === '.jpeg') {
      let i = 2;
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) {
          i += 1;
          continue;
        }
        const marker = buf.readUInt16BE(i);
        if (marker === 0xffc0 || marker === 0xffc2) {
          return { width: buf.readUInt16BE(i + 7), height: buf.readUInt16BE(i + 5), mime };
        }
        const len = buf.readUInt16BE(i + 2);
        if (len < 2) break;
        i += 2 + len;
      }
    }
  } catch {}
  return { mime };
}

function removeHtmlMetaTag(html: string, attrKey: 'name' | 'property', attrVal: string): string {
  const regex = new RegExp(`\\s*<meta\\s+${attrKey}=["']${attrVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*\\/?>`, 'gi');
  return html.replace(regex, '');
}

function injectDynamicSeoIntoHtml(html: string, reqUrl?: string, req?: express.Request): string {
  const saved = loadStoreData();
  const seo = saved?.settings?.seoSettings;
  const originUrl = resolvePublicOrigin(req, saved);
  const matchedProduct = findProductForSeoRequest(saved, reqUrl);

  if (!seo && !saved?.settings?.storeName && !matchedProduct) return html;
  let out = html;
  const storeName = String(saved?.settings?.storeName || 'BuyOne BD').trim();
  const storeBaseUrl = String(seo?.canonicalUrl || originUrl || 'https://m.buyonebd.com').replace(/\/+$/, '');

  let title = String(seo?.metaTitle || storeName || '').trim();
  let desc = String(seo?.metaDescription || '').trim();
  let keywords = String(seo?.keywords || '').trim();
  let canonicalUrl = storeBaseUrl;
  let ogType = 'website';
  let resolvedOgImage = resolveAbsoluteSeoImageUrl(String(seo?.ogImage || '').trim(), originUrl);
  let ogImageAlt = title || storeName;

  if (matchedProduct) {
    const prodTitle = String(matchedProduct.seo?.metaTitle || matchedProduct.title || matchedProduct.titleBn || storeName).trim();
    const prodPrice = Number(matchedProduct.price || 0);
    const prodSlug = String(matchedProduct.seo?.slug || matchedProduct.id).trim();
    title = matchedProduct.seo?.metaTitle
      ? prodTitle
      : `${prodTitle} | ৳${prodPrice.toLocaleString()} - ${storeName}`;
    const rawProdDesc = String(
      matchedProduct.seo?.metaDescription ||
        matchedProduct.description ||
        matchedProduct.descriptionBn ||
        `${prodTitle} — ৳${prodPrice.toLocaleString()} (Cash on Delivery across Bangladesh)`
    )
      .replace(/\s+/g, ' ')
      .trim();
    desc = rawProdDesc.slice(0, 220);
    if (matchedProduct.seo?.keywords) {
      keywords = String(matchedProduct.seo.keywords).trim();
    } else if (Array.isArray(matchedProduct.tags) && matchedProduct.tags.length > 0) {
      keywords = [matchedProduct.title, matchedProduct.category, ...matchedProduct.tags, storeName].filter(Boolean).join(', ');
    }
    const rawProdImg = String(
      matchedProduct.seo?.ogImage ||
        (Array.isArray(matchedProduct.images) ? matchedProduct.images[0] : '') ||
        seo?.ogImage ||
        ''
    ).trim();
    resolvedOgImage = resolveAbsoluteSeoImageUrl(rawProdImg, originUrl, matchedProduct.id);
    canonicalUrl = `${originUrl || storeBaseUrl}/product/${encodeURIComponent(prodSlug)}`;
    ogType = 'product';
    ogImageAlt = `${prodTitle} — ${storeName}`;
  }

  if (title) {
    out = out.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtmlAttr(title)}</title>`);
    out = upsertHtmlMetaTag(out, 'property', 'og:title', title);
    out = upsertHtmlMetaTag(out, 'name', 'twitter:title', title);
  }
  if (desc) {
    out = upsertHtmlMetaTag(out, 'name', 'description', desc);
    out = upsertHtmlMetaTag(out, 'property', 'og:description', desc);
    out = upsertHtmlMetaTag(out, 'name', 'twitter:description', desc);
  }
  if (keywords !== undefined) {
    out = upsertHtmlMetaTag(out, 'name', 'keywords', keywords);
  }

  const ogImgMeta = readLocalSeoImageMeta(
    matchedProduct
      ? String(
          matchedProduct.seo?.ogImage ||
            (Array.isArray(matchedProduct.images) ? matchedProduct.images[0] : '') ||
            matchedProduct.image ||
            ''
        ).trim()
      : String(seo?.ogImage || '').trim()
  );

  out = upsertHtmlMetaTag(out, 'property', 'og:type', ogType);
  out = upsertHtmlMetaTag(out, 'property', 'og:site_name', storeName);
  out = upsertHtmlMetaTag(out, 'property', 'og:url', canonicalUrl);
  out = upsertHtmlMetaTag(out, 'property', 'og:image', resolvedOgImage);
  out = upsertHtmlMetaTag(out, 'property', 'og:image:secure_url', resolvedOgImage);
  out = upsertHtmlMetaTag(out, 'property', 'og:image:alt', ogImageAlt);
  if (ogImgMeta.mime) {
    out = upsertHtmlMetaTag(out, 'property', 'og:image:type', ogImgMeta.mime);
  }
  if (ogImgMeta.width && ogImgMeta.height) {
    out = upsertHtmlMetaTag(out, 'property', 'og:image:width', String(ogImgMeta.width));
    out = upsertHtmlMetaTag(out, 'property', 'og:image:height', String(ogImgMeta.height));
  } else {
    out = removeHtmlMetaTag(out, 'property', 'og:image:width');
    out = removeHtmlMetaTag(out, 'property', 'og:image:height');
  }
  out = upsertHtmlMetaTag(out, 'name', 'twitter:card', 'summary_large_image');
  out = upsertHtmlMetaTag(out, 'name', 'twitter:image', resolvedOgImage);
  out = upsertHtmlMetaTag(out, 'name', 'twitter:image:alt', ogImageAlt);

  if (matchedProduct) {
    out = upsertHtmlMetaTag(out, 'property', 'product:price:amount', String(Number(matchedProduct.price || 0)));
    out = upsertHtmlMetaTag(out, 'property', 'product:price:currency', 'BDT');
    out = upsertHtmlMetaTag(
      out,
      'property',
      'product:availability',
      Number(matchedProduct.stock ?? 1) > 0 ? 'in stock' : 'out of stock'
    );
  }

  if (canonicalUrl) {
    if (/<link\s+rel="canonical"/i.test(out)) {
      out = out.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`);
    } else {
      out = out.replace('</head>', `  <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />\n</head>`);
    }
  }
  const googleVerif = String(seo?.googleSiteVerification || '').trim();
  if (googleVerif && !out.includes('google-site-verification')) {
    out = out.replace('</head>', `  <meta name="google-site-verification" content="${escapeHtmlAttr(googleVerif)}" />\n</head>`);
  }

  const structuredData = matchedProduct
    ? {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: matchedProduct.title || matchedProduct.titleBn || storeName,
        image: [
          resolvedOgImage,
          ...(Array.isArray(matchedProduct.images)
            ? matchedProduct.images
                .filter((u: any) => typeof u === 'string' && !u.startsWith('data:image/'))
                .map((u: string) => resolveAbsoluteSeoImageUrl(u, originUrl, matchedProduct.id))
            : [])
        ].filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx),
        description: desc || matchedProduct.title,
        sku: matchedProduct.sku || matchedProduct.id,
        brand: {
          '@type': 'Brand',
          name: matchedProduct.brand || storeName
        },
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          priceCurrency: 'BDT',
          price: Number(matchedProduct.price || 0),
          availability: Number(matchedProduct.stock ?? 1) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock'
        }
      }
    : {
        '@context': 'https://schema.org',
        '@type': 'OnlineStore',
        name: storeName,
        description: desc || 'Bangladesh E-Commerce Store with Nationwide 64-District Cash on Delivery',
        telephone: String(saved?.settings?.hotline || '+8801917942662'),
        areaServed: 'BD',
        potentialAction: {
          '@type': 'SearchAction',
          target: `${storeBaseUrl}/?q={search_term_string}`,
          'query-input': 'required name=search_term_string'
        }
      };

  const jsonLdTag = `<script id="dynamic-jsonld" type="application/ld+json">${JSON.stringify(structuredData).replace(/</g, '\\u003c')}</script>`;
  if (/<script[^>]*id=["']dynamic-jsonld["'][^>]*>[\s\S]*?<\/script>/i.test(out)) {
    out = out.replace(/<script[^>]*id=["']dynamic-jsonld["'][^>]*>[\s\S]*?<\/script>/i, jsonLdTag);
  } else if (!out.includes('application/ld+json')) {
    out = out.replace('</head>', `  ${jsonLdTag}\n</head>`);
  }
  return out;
}

// Security Auth Lockout, Customer Chat Inquiries, Social Auto-Scheduler & AI Company Team APIs
const adminLoginAttempts = new Map<string, { failures: number; lockedUntil: number }>();

function appendServerSecurityEvent(event: string, detail: string, severity: 'info' | 'warning' | 'blocked') {
  try {
    const saved = loadStoreData() || {};
    const list: any[] = Array.isArray(saved.securityLogs) ? saved.securityLogs : [];
    const entry = {
      id: `sec-srv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      event,
      detail,
      severity,
      timestamp: new Date().toISOString()
    };
    saved.securityLogs = [entry, ...list].slice(0, 150);
    saveStoreData(saved);
  } catch {}
}

app.get('/api/admin/auth/status', (_req, res) => {
  const saved = loadStoreData() || {};
  const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
  const claimConfigured = Boolean(saved?.adminCredentials?.passwordHash);
  const sec = saved?.settings?.securitySettings || {};
  const envPinConfigured = Boolean(process.env.ADMIN_PIN && process.env.ADMIN_PIN.trim());
  const pinConfigured = envPinConfigured || Boolean(String(sec.adminPinHash || '').trim() || String(sec.adminPin || '').trim());
  return res.json({
    success: true,
    isConfigured: envConfigured || claimConfigured,
    envConfigured,
    claimAllowed: !envConfigured && !claimConfigured,
    pinRequired: Boolean(sec.adminPinEnabled && pinConfigured)
  });
});

app.post('/api/admin/auth/claim', (req, res) => {
  const ip = getClientIp(req);
  const saved = loadStoreData() || {};
  const envPass = String(process.env.ADMIN_PASSCODE || '').trim();
  if (envPass || saved?.adminCredentials?.passwordHash) {
    return res.status(403).json({
      success: false,
      error: 'Admin credentials are already configured.'
    });
  }
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !email.includes('@')) {
    return res.status(400).json({ success: false, error: 'Valid admin email is required.' });
  }
  if (password.length < 8) {
    return res.status(400).json({ success: false, error: 'Admin password must be at least 8 characters.' });
  }
  const sec = saved?.settings?.securitySettings || {};
  const idleMinutes = Math.max(5, Number(sec.idleLogoutMinutes) || 60);
  saved.adminCredentials = {
    email,
    passwordHash: hashAdminPassword(password),
    claimedAt: new Date().toISOString(),
    claimedFromIp: ip
  };
  saveStoreData(saved);
  const token = signAdminSessionToken(email, idleMinutes * 60 * 1000);
  appendServerSecurityEvent('Admin Credentials Claimed', `First-run admin account configured for ${email}`, 'info');
  return res.json({ success: true, token, email, expiresInMinutes: idleMinutes });
});

app.post('/api/admin/auth/login', (req, res) => {
  const ip = getClientIp(req);
  const saved = loadStoreData() || {};
  const sec = saved?.settings?.securitySettings || {};
  const maxAttempts = Math.max(2, Number(sec.maxLoginAttempts) || 5);
  const lockoutMs = Math.max(1, Number(sec.lockoutMinutes) || 15) * 60 * 1000;
  const idleMinutes = Math.max(5, Number(sec.idleLogoutMinutes) || 60);

  const attempt = adminLoginAttempts.get(ip) || { failures: 0, lockedUntil: 0 };
  if (sec.loginLockoutEnabled !== false && attempt.lockedUntil > Date.now()) {
    const waitSec = Math.ceil((attempt.lockedUntil - Date.now()) / 1000);
    appendServerSecurityEvent('Brute-Force Blocked', `Blocked locked IP ${ip} (${waitSec}s left)`, 'blocked');
    return res.status(423).json({ success: false, locked: true, waitSeconds: waitSec, error: `Locked for ${waitSec}s after too many failed attempts.` });
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const pin = String(req.body?.pin || '').trim();

  const envPass = String(process.env.ADMIN_PASSCODE || '').trim();
  const claimed = saved?.adminCredentials;
  if (!envPass && !claimed?.passwordHash) {
    return res.status(403).json({
      success: false,
      claimRequired: true,
      error: 'Admin password has not been claimed yet. Complete first-run setup to set your password.'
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
    const nextFailures = attempt.failures + 1;
    const lockedUntil = nextFailures >= maxAttempts ? Date.now() + lockoutMs : 0;
    adminLoginAttempts.set(ip, { failures: nextFailures, lockedUntil });
    appendServerSecurityEvent(
      lockedUntil ? 'Admin IP Locked' : 'Admin Login Failed',
      `Failed login for ${email || 'unknown'} from IP ${ip} (attempt ${nextFailures}/${maxAttempts})`,
      lockedUntil ? 'blocked' : 'warning'
    );
    const reasonMsg =
      emailAndPassOk && !pinOk
        ? 'Invalid 2-Step Security PIN.'
        : 'Invalid admin email or password.';
    return res.status(401).json({
      success: false,
      pinRequired: pinRequiredNow,
      pinInvalid: emailAndPassOk && !pinOk,
      error: lockedUntil
        ? `Too many failed attempts. Locked for ${Math.ceil(lockoutMs / 60000)} minutes.`
        : reasonMsg
    });
  }

  adminLoginAttempts.delete(ip);
  const token = signAdminSessionToken(email, idleMinutes * 60 * 1000);
  appendServerSecurityEvent('Admin Authenticated', `Verified server session for ${email} from IP ${ip}`, 'info');
  return res.json({ success: true, token, expiresInMinutes: idleMinutes });
});

app.post('/api/admin/auth/firebase-session', async (req, res) => {
  try {
    const idToken = String(req.body?.idToken || '').trim();
    const apiKey = String(process.env.VITE_FIREBASE_API_KEY || FIREBASE_APPLET_CONFIG?.apiKey || '').trim();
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
    if (!authorized && isVerified && FIREBASE_APPLET_CONFIG?.projectId && FIREBASE_APPLET_CONFIG?.firestoreDatabaseId) {
      try {
        const fsUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_APPLET_CONFIG.projectId)}/databases/${encodeURIComponent(FIREBASE_APPLET_CONFIG.firestoreDatabaseId)}/documents/admins/${encodeURIComponent(fbUser.localId)}`;
        const fsRes = await fetch(fsUrl, { headers: { Authorization: `Bearer ${idToken}` } });
        if (fsRes.ok) authorized = true;
      } catch {}
    }
    if (!authorized) {
      return res.status(403).json({ success: false, error: 'Account is not authorized for admin access.' });
    }
    adminLoginAttempts.delete(getClientIp(req));
    const saved = loadStoreData() || {};
    const idleMinutes = Math.max(5, Number(saved?.settings?.securitySettings?.idleLogoutMinutes) || 60);
    const token = signAdminSessionToken(email, idleMinutes * 60 * 1000);
    appendServerSecurityEvent('Admin Firebase Verified', `Verified Google session for ${email}`, 'info');
    return res.status(200).json({ success: true, token, email, expiresInMinutes: idleMinutes });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Firebase session verification failed' });
  }
});

app.get('/api/security/logs', requireAdminAuth, (_req, res) => {
  const saved = loadStoreData() || {};
  return res.json({ success: true, securityLogs: saved.securityLogs || [] });
});

app.post('/api/security/block-ip', requireAdminAuth, (req, res) => {
  const ip = String(req.body?.ip || '').trim();
  const action = String(req.body?.action || 'block').trim().toLowerCase();
  if (!ip) return res.status(400).json({ success: false, error: 'IP required' });
  const saved = loadStoreData() || {};
  saved.settings = saved.settings || {};
  saved.settings.securitySettings = saved.settings.securitySettings || {};
  const list: string[] = Array.isArray(saved.settings.securitySettings.blockedIps) ? saved.settings.securitySettings.blockedIps : [];
  if (action === 'unblock') {
    if (list.includes(ip)) {
      saved.settings.securitySettings.blockedIps = list.filter((x) => x !== ip);
      saveStoreData(saved);
      appendServerSecurityEvent('Firewall IP Unblocked', `Admin unblocked IP ${ip}`, 'info');
    }
  } else if (!list.includes(ip)) {
    saved.settings.securitySettings.blockedIps = [ip, ...list];
    saveStoreData(saved);
    appendServerSecurityEvent('Firewall IP Blocked', `Admin blocked IP ${ip}`, 'blocked');
  }
  return res.json({ success: true, blockedIps: saved.settings.securitySettings.blockedIps });
});

// Chat Inquiries CRUD API (/api/inquiries)
app.get('/api/inquiries', requireAdminAuth, (_req, res) => {
  const saved = loadStoreData() || {};
  return res.json({ success: true, inquiries: saved.chatInquiries || [] });
});

app.post('/api/inquiries', async (req, res) => {
  const clean = sanitizeInput(req.body || {});
  const name = String(clean.name || '').trim();
  const countryCode = String(clean.countryCode || '+880').trim() || '+880';
  const phone = String(clean.phone || '').trim();
  const queryText = String(clean.query || clean.message || '').trim();

  if (!name || !phone || !queryText) {
    return res.status(400).json({ success: false, error: 'Name, mobile number, and query are required.' });
  }

  const saved = loadStoreData() || {};
  const list: any[] = Array.isArray(saved.chatInquiries) ? saved.chatInquiries : [];
  const fullPhone = phone.startsWith('+') ? phone : `${countryCode}${phone.replace(/^0+/, '')}`;
  const originUrl = resolvePublicOrigin(req, saved);
  const autoReplyEnabled = saved?.settings?.autoMarketingSuite?.autoInquiryResponder !== false;
  const instantAutoReply = autoReplyEnabled
    ? await generateWebsiteCatalogAutoReply(saved, queryText, {
        customerName: name,
        productId: clean.productId ? String(clean.productId) : undefined,
        originUrl,
        channel: 'inquiry'
      })
    : '';

  const nowIso = new Date().toISOString();
  const item = {
    id: clean.id || `inq-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
    visitorSessionId: clean.visitorSessionId ? String(clean.visitorSessionId) : undefined,
    name,
    countryCode,
    phone,
    query: queryText,
    productId: clean.productId ? String(clean.productId) : undefined,
    productTitle: clean.productTitle ? String(clean.productTitle) : undefined,
    productUrl: clean.productUrl ? String(clean.productUrl) : undefined,
    status: instantAutoReply ? 'replied' : 'new',
    adminReply: instantAutoReply || undefined,
    repliedAt: instantAutoReply ? nowIso : undefined,
    aiAutoReplied: Boolean(instantAutoReply),
    createdAt: nowIso,
    updatedAt: nowIso
  };

  saved.chatInquiries = [item, ...list].slice(0, 500);

  // Also mirror every inquiry into live supportChats so Admin Inbox & Call Desk immediately displays it
  const targetSessionId =
    (clean.visitorSessionId ? `chat-${clean.visitorSessionId}` : '') ||
    `chat-phone-${String(fullPhone).replace(/[^0-9]/g, '').slice(-11)}`;
  const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const mirroredMsgs: any[] = [
    {
      id: `inq-msg-${item.id}`,
      sender: 'customer',
      text: item.productTitle ? `[Inquiry · ${item.productTitle}]\n${queryText}` : `[Inquiry Form] ${queryText}`,
      textBn: item.productTitle ? `[ইনকোয়ারি · ${item.productTitle}]\n${queryText}` : `[ইনকোয়ারি] ${queryText}`,
      time: nowTime
    }
  ];
  if (instantAutoReply) {
    mirroredMsgs.push({
      id: `ai-reply-${item.id}`,
      sender: 'ai',
      text: instantAutoReply,
      textBn: instantAutoReply,
      time: nowTime
    });
  }
  const existingChats: any[] = Array.isArray(saved.supportChats) ? saved.supportChats : [];
  const prevSess = existingChats.find((s) => s.id === targetSessionId);
  const nextSess = prevSess
    ? {
        ...prevSess,
        visitorSessionId: clean.visitorSessionId || prevSess.visitorSessionId,
        customerName: name || prevSess.customerName,
        customerPhone: fullPhone || prevSess.customerPhone,
        status: 'open',
        manualMode: !instantAutoReply,
        unreadByAdmin: (prevSess.unreadByAdmin || 0) + 1,
        lastUpdated: nowIso,
        messages: [...(prevSess.messages || []), ...mirroredMsgs]
      }
    : {
        id: targetSessionId,
        visitorSessionId: clean.visitorSessionId ? String(clean.visitorSessionId) : undefined,
        customerName: name,
        customerPhone: fullPhone,
        status: 'open',
        manualMode: !instantAutoReply,
        lastUpdated: nowIso,
        unreadByAdmin: 1,
        messages: mirroredMsgs
      };
  saved.supportChats = mergeSupportChatSessions(existingChats, [nextSess]);

  saveStoreData(saved);
  broadcastWs({ type: 'inquiries:sync', chatInquiries: saved.chatInquiries, latestInquiry: item });
  broadcastWs({
    type: 'chat:sync',
    supportChats: saved.supportChats,
    latestSessionId: targetSessionId,
    latestSender: instantAutoReply ? 'ai' : 'customer'
  });
  return res.json({ success: true, inquiry: item, inquiries: saved.chatInquiries, supportChats: saved.supportChats });
});

app.patch('/api/inquiries/:id', requireAdminAuth, (req, res) => {
  const clean = sanitizeInput(req.body || {});
  const id = req.params.id;
  const saved = loadStoreData() || {};
  const list: any[] = Array.isArray(saved.chatInquiries) ? saved.chatInquiries : [];
  const updatedList = list.map((it) =>
    it.id === id ? { ...it, ...clean, updatedAt: new Date().toISOString() } : it
  );
  saved.chatInquiries = updatedList;
  saveStoreData(saved);
  broadcastWs({ type: 'inquiries:sync', chatInquiries: saved.chatInquiries });
  return res.json({ success: true, inquiries: saved.chatInquiries });
});

app.delete('/api/inquiries/:id', requireAdminAuth, (req, res) => {
  const id = req.params.id;
  const saved = loadStoreData() || {};
  const list: any[] = Array.isArray(saved.chatInquiries) ? saved.chatInquiries : [];
  saved.chatInquiries = list.filter((it) => it.id !== id);
  const delInq: string[] = Array.isArray(saved.deletedInquiryIds) ? saved.deletedInquiryIds : [];
  saved.deletedInquiryIds = Array.from(new Set([id, ...delInq])).slice(0, 400);
  saved.storeDataVersion = Date.now();
  saved.lastUpdated = new Date().toISOString();
  saveStoreData(saved);
  broadcastWs({ type: 'inquiries:sync', chatInquiries: saved.chatInquiries });
  broadcastWs({ type: 'cache:purge', dataVersion: saved.storeDataVersion, reason: 'delete_inquiry' });
  return res.json({ success: true, inquiries: saved.chatInquiries, storeDataVersion: saved.storeDataVersion });
});

function resolvePublicOrigin(req?: any, saved?: any): string {
  if (req) {
    const fwdHost = String(req.headers?.['x-forwarded-host'] || '').split(',')[0].trim();
    const host = fwdHost || (typeof req.get === 'function' ? req.get('host') : '');
    const fwdProto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
    const proto = fwdProto || req.protocol || 'https';
    if (host) return `${proto}://${host}`.replace(/\/+$/, '');
  }
  if (lastObservedPublicOrigin) return lastObservedPublicOrigin;
  const canonical = String(saved?.settings?.seoSettings?.canonicalUrl || process.env.APP_URL || '').trim();
  if (canonical && /^https?:\/\//i.test(canonical)) return canonical.replace(/\/+$/, '');
  return `http://localhost:${port}`;
}

function normalizeGeneratedMediaUrl(rawUrl: string | undefined, originUrl: string): string {
  const val = String(rawUrl || '').trim();
  if (!val) return '';
  const match = val.match(/\/generated-media\/([a-zA-Z0-9._-]+)(?:\?.*)?$/);
  if (!match) return val;
  const fname = path.basename(match[1]);
  const diskPath = path.join(GENERATED_MEDIA_DIR, fname);
  if (!diskPath.startsWith(GENERATED_MEDIA_DIR + path.sep) || !fs.existsSync(diskPath)) {
    return val;
  }
  const cleanBase = String(originUrl || '').replace(/\/+$/, '');
  return cleanBase ? `${cleanBase}/generated-media/${fname}` : `/generated-media/${fname}`;
}

function normalizeSocialPostMediaUrls(post: any, originUrl: string): any {
  if (!post || typeof post !== 'object') return post;
  return {
    ...post,
    bannerUrl: post.bannerUrl ? normalizeGeneratedMediaUrl(post.bannerUrl, originUrl) : post.bannerUrl,
    verticalBannerUrl: post.verticalBannerUrl
      ? normalizeGeneratedMediaUrl(post.verticalBannerUrl, originUrl)
      : post.verticalBannerUrl,
    videoUrl: post.videoUrl ? normalizeGeneratedMediaUrl(post.videoUrl, originUrl) : post.videoUrl
  };
}

function sanitizeAsciiBannerText(input: string, maxLen = 42): string {
  const ascii = String(input || '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (ascii || 'BUYONE BD FLASH OFFER').slice(0, maxLen);
}

async function generateViralMediaAssetsForProduct(
  product: any,
  storeName: string,
  originUrl: string,
  options: { generateBanner?: boolean; generateVideo?: boolean; hookHeadline?: string } = {}
): Promise<{
  squareBannerUrl: string;
  verticalBannerUrl: string;
  videoUrl: string;
  rawImageUrl: string;
  generatedFiles: string[];
}> {
  const rawImageUrl = String(product?.images?.[0] || '').trim();
  const wantBanner = options.generateBanner !== false;
  const wantVideo = options.generateVideo !== false;
  let squareBannerUrl = rawImageUrl;
  let verticalBannerUrl = rawImageUrl;
  let videoUrl = '';
  const generatedFiles: string[] = [];

  if (!wantBanner && !wantVideo) {
    return { squareBannerUrl, verticalBannerUrl, videoUrl, rawImageUrl, generatedFiles };
  }

  const ts = Date.now();
  const safeSlug = String(product?.id || 'prod')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 24) || 'prod';
  const tempSrcPath = path.join(GENERATED_MEDIA_DIR, `tmp-${safeSlug}-${ts}.jpg`);
  const sqName = `banner-sq-${safeSlug}-${ts}.png`;
  const sqPath = path.join(GENERATED_MEDIA_DIR, sqName);
  const reelBannerName = `banner-reel-${safeSlug}-${ts}.png`;
  const reelBannerPath = path.join(GENERATED_MEDIA_DIR, reelBannerName);
  const videoName = `viral-reel-${safeSlug}-${ts}.mp4`;
  const videoPath = path.join(GENERATED_MEDIA_DIR, videoName);

  try {
    // Keep generated-media directory bounded (~150 newest files) without ever touching store data
    try {
      const existing = fs
        .readdirSync(GENERATED_MEDIA_DIR)
        .filter((f) => !f.startsWith('tmp-'))
        .map((f) => ({ name: f, mtime: fs.statSync(path.join(GENERATED_MEDIA_DIR, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      if (existing.length > 150) {
        for (const old of existing.slice(150)) {
          fs.unlink(path.join(GENERATED_MEDIA_DIR, old.name), () => {});
        }
      }
    } catch {}

    // Fetch real product photo locally so ImageMagick & FFmpeg composite without network stalls
    let hasLocalProductImg = false;
    if (rawImageUrl) {
      if (rawImageUrl.startsWith('data:image/')) {
        const b64 = rawImageUrl.split(',')[1];
        if (b64) {
          fs.writeFileSync(tempSrcPath, Buffer.from(b64, 'base64'));
          hasLocalProductImg = true;
        }
      } else if (/^https?:\/\//i.test(rawImageUrl)) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        try {
          await assertSafeExternalUrl(rawImageUrl);
          const imgRes = await fetch(rawImageUrl, { signal: ctrl.signal });
          if (imgRes.ok) {
            const arrBuf = await imgRes.arrayBuffer();
            if (arrBuf.byteLength > 256) {
              fs.writeFileSync(tempSrcPath, Buffer.from(arrBuf));
              hasLocalProductImg = true;
            }
          }
        } finally {
          clearTimeout(timer);
        }
      } else if (rawImageUrl.startsWith('/')) {
        const localPublic = path.join(__dirname, 'public', rawImageUrl.replace(/^\/+/, ''));
        if (fs.existsSync(localPublic)) {
          fs.copyFileSync(localPublic, tempSrcPath);
          hasLocalProductImg = true;
        }
      }
    }

    if (!hasLocalProductImg) {
      await execFileAsync('convert', [
        '-size',
        '760x620',
        'xc:#0f172a',
        '-fill',
        '#10b981',
        '-font',
        '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
        '-pointsize',
        '42',
        '-gravity',
        'center',
        '-annotate',
        '+0+0',
        sanitizeAsciiBannerText(storeName, 24),
        tempSrcPath
      ]);
      hasLocalProductImg = fs.existsSync(tempSrcPath);
    }

    const price = Number(product?.price || 0);
    const orig = Number(product?.originalPrice || price);
    const discountPct = orig > price ? Math.round(((orig - price) / orig) * 100) : 0;
    const brandText = sanitizeAsciiBannerText(storeName || 'BUYONE BD', 24).toUpperCase();
    const titleLine = sanitizeAsciiBannerText(product?.title || 'Trending BD Deal', 34);
    const hookText = sanitizeAsciiBannerText(
      options.hookHeadline || (discountPct >= 10 ? `FLASH DEAL • ${discountPct}% OFF` : 'VIRAL BEST SELLER • ORDER NOW'),
      36
    ).toUpperCase();
    const priceLabel = `ONLY BDT ${price.toLocaleString()}${discountPct > 0 ? `  (SAVE ${discountPct}%)` : ''}`;
    const fontPath = '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf';

    // 1. 1080x1080 Square Promotional Banner PNG (Facebook, Instagram, Telegram)
    await execFileAsync('convert', [
      '-size',
      '1080x1080',
      'gradient:#062c22-#040d1a',
      // Top gold viral header pill
      '-fill',
      '#f59e0b',
      '-draw',
      'roundrectangle 48,42 1032,124 22,22',
      '-fill',
      '#090d16',
      '-font',
      fontPath,
      '-pointsize',
      '34',
      '-gravity',
      'north',
      '-annotate',
      '+0+62',
      hookText,
      // Center white card frame
      '-fill',
      '#ffffff',
      '-draw',
      'roundrectangle 84,154 996,812 28,28',
      // Composite product photo inside center card
      '(',
      tempSrcPath,
      '-auto-orient',
      '-resize',
      '860x600>',
      ')',
      '-gravity',
      'center',
      '-geometry',
      '+0-58',
      '-composite',
      // Discount corner badge if discounted
      ...(discountPct > 0
        ? [
            '-fill',
            '#e11d48',
            '-draw',
            'roundrectangle 750,176 972,248 18,18',
            '-fill',
            '#ffffff',
            '-font',
            fontPath,
            '-pointsize',
            '30',
            '-gravity',
            'northeast',
            '-annotate',
            '+132+194',
            `-${discountPct}% OFF`
          ]
        : []),
      // Bottom Title + Price + COD Bar
      '-fill',
      '#e2e8f0',
      '-font',
      fontPath,
      '-pointsize',
      '32',
      '-gravity',
      'south',
      '-annotate',
      '+0+200',
      titleLine,
      '-fill',
      '#10b981',
      '-draw',
      'roundrectangle 64,904 1016,994 20,20',
      '-fill',
      '#ffffff',
      '-font',
      fontPath,
      '-pointsize',
      '40',
      '-gravity',
      'south',
      '-annotate',
      '+0+104',
      priceLabel,
      '-fill',
      '#94a3b8',
      '-font',
      fontPath,
      '-pointsize',
      '22',
      '-gravity',
      'south',
      '-annotate',
      '+0+44',
      `${brandText}  •  64-DISTRICT CASH ON DELIVERY (0 ADVANCE)`,
      sqPath
    ]);

    if (fs.existsSync(sqPath)) {
      squareBannerUrl = `${originUrl}/generated-media/${sqName}`;
      generatedFiles.push(sqPath);
    }

    // 2. 1080x1920 Vertical TikTok / IG Reels / YT Shorts Cover Banner PNG
    await execFileAsync('convert', [
      '-size',
      '1080x1920',
      'gradient:#042f2e-#020617',
      // Top Viral Banner Strip
      '-fill',
      '#10b981',
      '-draw',
      'roundrectangle 56,88 1024,186 24,24',
      '-fill',
      '#020617',
      '-font',
      fontPath,
      '-pointsize',
      '36',
      '-gravity',
      'north',
      '-annotate',
      '+0+114',
      brandText,
      '-fill',
      '#fbbf24',
      '-font',
      fontPath,
      '-pointsize',
      '42',
      '-gravity',
      'north',
      '-annotate',
      '+0+236',
      hookText,
      // Center Product Frame
      '-fill',
      '#ffffff',
      '-draw',
      'roundrectangle 74,350 1006,1330 34,34',
      '(',
      tempSrcPath,
      '-auto-orient',
      '-resize',
      '880x920>',
      ')',
      '-gravity',
      'center',
      '-geometry',
      '+0-120',
      '-composite',
      ...(discountPct > 0
        ? [
            '-fill',
            '#e11d48',
            '-draw',
            'roundrectangle 720,382 976,472 20,20',
            '-fill',
            '#ffffff',
            '-font',
            fontPath,
            '-pointsize',
            '34',
            '-gravity',
            'northeast',
            '-annotate',
            '+132+406',
            `-${discountPct}% OFF`
          ]
        : []),
      '-fill',
      '#f8fafc',
      '-font',
      fontPath,
      '-pointsize',
      '38',
      '-gravity',
      'south',
      '-annotate',
      '+0+465',
      titleLine,
      '-fill',
      '#f59e0b',
      '-draw',
      'roundrectangle 74,1510 1006,1640 28,28',
      '-fill',
      '#020617',
      '-font',
      fontPath,
      '-pointsize',
      '46',
      '-gravity',
      'south',
      '-annotate',
      '+0+312',
      priceLabel,
      '-fill',
      '#10b981',
      '-draw',
      'roundrectangle 110,1688 970,1796 28,28',
      '-fill',
      '#ffffff',
      '-font',
      fontPath,
      '-pointsize',
      '32',
      '-gravity',
      'south',
      '-annotate',
      '+0+156',
      'ORDER NOW • 64 DISTRICTS COD',
      reelBannerPath
    ]);

    if (fs.existsSync(reelBannerPath)) {
      verticalBannerUrl = `${originUrl}/generated-media/${reelBannerName}`;
      generatedFiles.push(reelBannerPath);
    }

    // 3. Real 6-Second 720x1280 H.264 MP4 Promo Reel Video (TikTok, IG Reels, YT Shorts, FB Reels, Telegram)
    if (wantVideo && fs.existsSync(reelBannerPath)) {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-loop',
          '1',
          '-i',
          reelBannerPath,
          '-f',
          'lavfi',
          '-i',
          'anullsrc=r=44100:cl=stereo',
          '-vf',
          "scale=720:1280,zoompan=z='min(zoom+0.0012,1.10)':d=144:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=720x1280:fps=24",
          '-t',
          '6',
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-shortest',
          '-movflags',
          '+faststart',
          videoPath
        ],
        { timeout: 35000 }
      );
      if (fs.existsSync(videoPath)) {
        videoUrl = `${originUrl}/generated-media/${videoName}`;
        generatedFiles.push(videoPath);
      }
    }
  } catch (err: any) {
    console.warn('Creative asset render warning:', err?.message || err);
  } finally {
    if (fs.existsSync(tempSrcPath)) {
      fs.unlink(tempSrcPath, () => {});
    }
  }

  return {
    squareBannerUrl,
    verticalBannerUrl,
    videoUrl,
    rawImageUrl,
    generatedFiles
  };
}

// Convert recorded Creative Studio canvas video into Ultra Resolution H.264 MP4 (yuv420p + faststart)
app.post(
  '/api/admin/creative/convert-mp4',
  requireAdminAuth,
  express.raw({ type: ['video/webm', 'video/mp4', 'application/octet-stream'], limit: '150mb' }),
  async (req, res) => {
    const rawBuf = Buffer.isBuffer(req.body) ? req.body : null;
    if (!rawBuf || rawBuf.length < 1024) {
      return res.status(400).json({ error: 'Valid video binary payload is required.' });
    }

    const qQuality = String(req.query.quality || '4k').toLowerCase();
    const qualityTag = qQuality === '1080p' || qQuality === '2k' || qQuality === '4k' ? qQuality : '4k';
    const fpsRaw = Number(req.query.fps || 30);
    const targetFps = Number.isFinite(fpsRaw) ? Math.max(24, Math.min(60, Math.round(fpsRaw))) : 30;
    const rawW = Number(req.query.w || 0);
    const rawH = Number(req.query.h || 0);
    const makeEven = (n: number, minVal: number, maxVal: number) => {
      const clamped = Math.max(minVal, Math.min(maxVal, Math.round(n)));
      return clamped % 2 === 0 ? clamped : clamped - 1;
    };
    const hasExplicitDim = Number.isFinite(rawW) && Number.isFinite(rawH) && rawW >= 320 && rawH >= 320;
    const targetW = hasExplicitDim ? makeEven(rawW, 320, 4096) : 0;
    const targetH = hasExplicitDim ? makeEven(rawH, 320, 4096) : 0;

    const uid = crypto.randomUUID();
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const inExt = contentType.includes('mp4') ? 'mp4' : 'webm';
    const inputPath = path.join(os.tmpdir(), `buyone-in-${uid}.${inExt}`);
    const outputPath = path.join(os.tmpdir(), `buyone-out-${uid}.mp4`);

    try {
      await fs.promises.writeFile(inputPath, rawBuf);

      const scaleFilter = hasExplicitDim
        ? `scale=${targetW}:${targetH}:flags=lanczos,setsar=1,format=yuv420p`
        : 'scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos,setsar=1,format=yuv420p';

      const crf = qualityTag === '4k' ? '16' : qualityTag === '2k' ? '17' : '18';
      const h264Level = qualityTag === '4k' ? '5.1' : '4.2';

      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          inputPath,
          '-f',
          'lavfi',
          '-i',
          'anullsrc=channel_layout=stereo:sample_rate=44100',
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-vf',
          scaleFilter,
          '-r',
          String(targetFps),
          '-c:v',
          'libx264',
          '-profile:v',
          'high',
          '-level:v',
          h264Level,
          '-preset',
          'veryfast',
          '-crf',
          crf,
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-shortest',
          '-movflags',
          '+faststart',
          outputPath
        ],
        { timeout: 180000, maxBuffer: 16 * 1024 * 1024 }
      );

      if (!fs.existsSync(outputPath)) {
        return res.status(500).json({ error: 'MP4 encoding failed to generate output file.' });
      }

      const stat = await fs.promises.stat(outputPath);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', `attachment; filename="buyone-ultra-${qualityTag}.mp4"`);
      res.setHeader('X-Video-Quality', qualityTag);
      if (hasExplicitDim) {
        res.setHeader('X-Video-Width', String(targetW));
        res.setHeader('X-Video-Height', String(targetH));
      }

      await new Promise<void>((resolve, reject) => {
        const readStream = fs.createReadStream(outputPath);
        readStream.on('error', reject);
        readStream.on('end', resolve);
        readStream.pipe(res);
      });
    } catch (err: any) {
      console.error('[Creative MP4 Transcode] Error:', err?.message || err);
      if (!res.headersSent) {
        return res.status(500).json({ error: 'Ultra MP4 encoding failed on server.' });
      }
    } finally {
      fs.promises.unlink(inputPath).catch(() => {});
      fs.promises.unlink(outputPath).catch(() => {});
    }
  }
);

// =====================================================================
// AI PRODUCT VIDEO & VOICE STUDIO (Backend Admin APIs — No Paid Key Needed)
// - Script Writer: gemini-3.5-flash-lite / gemini-helium via Interactions API
// - Neural Voiceover: gemini-3.8-flash-lite-tts / gemini-3.8-flash-tts (v1beta)
// - Custom Voice Upload: MP3/WAV/WebM/M4A/OGG -> normalized 48kHz stereo WAV
// - Video Composer: FFmpeg H.264 MP4 (yuv420p, +faststart) + AAC voiceover + optional music bed
// =====================================================================

const AI_VIDEO_LIBRARY_FILE = path.join(DATA_DIR, 'ai-videos.json');
const SAFE_VO_BASENAME_RE = /^ai-vo-[a-zA-Z0-9_-]{4,64}\.(wav|mp3|m4a)$/;
const SAFE_VID_ID_RE = /^vid-[a-zA-Z0-9_-]{4,48}$/;

interface AiVideoLibraryEntry {
  id: string;
  productId: string;
  productName: string;
  title: string;
  videoUrl: string;
  filename: string;
  voiceoverUrl?: string;
  aspectRatio: '9:16' | '1:1' | '16:9';
  quality: '720p' | '1080p' | '2k' | '4k';
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  fileSizeBytes: number;
  hasVoiceover: boolean;
  bgMusic: string;
  socialCaption?: string;
  scriptText?: string;
  createdAt: string;
}

function readAiVideoLibrary(): AiVideoLibraryEntry[] {
  try {
    if (!fs.existsSync(AI_VIDEO_LIBRARY_FILE)) return [];
    const raw = fs.readFileSync(AI_VIDEO_LIBRARY_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAiVideoLibrary(entries: AiVideoLibraryEntry[]): void {
  try {
    fs.writeFileSync(AI_VIDEO_LIBRARY_FILE, JSON.stringify(entries.slice(0, 120), null, 2), 'utf-8');
  } catch (err) {
    console.warn('[AI Video Library] Write error:', err);
  }
}

function resolveSafeGeneratedMediaFile(basenameOrUrl: string): string | null {
  if (!basenameOrUrl || typeof basenameOrUrl !== 'string') return null;
  const cleaned = path.basename(basenameOrUrl.trim().replace(/^\/generated-media\//, ''));
  if (!SAFE_VO_BASENAME_RE.test(cleaned)) return null;
  const baseDir = path.resolve(GENERATED_MEDIA_DIR);
  const fullPath = path.resolve(baseDir, cleaned);
  if (!fullPath.startsWith(baseDir + path.sep)) return null;
  return fs.existsSync(fullPath) ? fullPath : null;
}

async function probeMediaDurationSec(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        filePath
      ],
      { timeout: 15000 }
    );
    const val = Number(String(stdout || '').trim());
    return Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : 0;
  } catch {
    return 0;
  }
}

function buildAmbientMusicExpr(preset: string): string | null {
  switch (preset) {
    case 'upbeat':
      // Bright C-major warm shimmer pulse
      return '0.20*sin(2*PI*261.63*t)*(0.6+0.4*sin(2*PI*2*t))+0.14*sin(2*PI*329.63*t)*(0.6+0.4*cos(2*PI*2*t))+0.10*sin(2*PI*392.00*t)+0.06*sin(2*PI*523.25*t)';
    case 'luxury':
      // Smooth slow editorial pad (A minor 9th feel)
      return '0.22*sin(2*PI*110*t)+0.16*sin(2*PI*164.81*t)+0.12*sin(2*PI*220*t)*(0.7+0.3*sin(2*PI*0.35*t))+0.08*sin(2*PI*246.94*t)';
    case 'energetic':
      // Punchy flash-sale rhythmic pulse
      return '0.22*sin(2*PI*146.83*t)*(0.5+0.5*sin(2*PI*4*t))+0.14*sin(2*PI*220*t)*(0.5+0.5*cos(2*PI*2*t))+0.10*sin(2*PI*293.66*t)+0.07*sin(2*PI*369.99*t)';
    case 'warm':
      // Soft inviting acoustic-style chord swell
      return '0.20*sin(2*PI*196.00*t)+0.15*sin(2*PI*246.94*t)*(0.75+0.25*sin(2*PI*0.5*t))+0.12*sin(2*PI*293.66*t)+0.07*sin(2*PI*392.00*t)';
    case 'corporate':
      // Clean modern tech/business pulse (D major airy triad)
      return '0.18*sin(2*PI*146.83*t)*(0.7+0.3*sin(2*PI*1.5*t))+0.13*sin(2*PI*220.00*t)+0.10*sin(2*PI*293.66*t)*(0.6+0.4*cos(2*PI*3*t))+0.06*sin(2*PI*369.99*t)';
    case 'islamic':
      // Serene calm warm harmonic drone & gentle fifths (great for books, Ramadan, modest gifts)
      return '0.22*sin(2*PI*130.81*t)*(0.82+0.18*sin(2*PI*0.25*t))+0.16*sin(2*PI*196.00*t)*(0.78+0.22*cos(2*PI*0.2*t))+0.09*sin(2*PI*261.63*t)*(0.5+0.5*sin(2*PI*0.4*t))';
    case 'festive':
      // Bright celebratory Eid/festival pentatonic chime bounce
      return '0.18*sin(2*PI*261.63*t)*(0.55+0.45*sin(2*PI*2.5*t))+0.14*sin(2*PI*329.63*t)*(0.55+0.45*sin(2*PI*3.5*t))+0.11*sin(2*PI*392.00*t)+0.08*sin(2*PI*440.00*t)*(0.5+0.5*cos(2*PI*2*t))+0.06*sin(2*PI*523.25*t)';
    case 'lofi':
      // Chill relaxed mellow Rhodes-style chord bed (F major 7)
      return '0.19*sin(2*PI*174.61*t)*(0.8+0.2*sin(2*PI*0.6*t))+0.14*sin(2*PI*220.00*t)+0.11*sin(2*PI*261.63*t)*(0.7+0.3*sin(2*PI*1.1*t))+0.07*sin(2*PI*329.63*t)';
    case 'cinematic':
      // Dramatic deep rising swell (C minor hero feel)
      return '0.24*sin(2*PI*98.00*t)*(0.7+0.3*sin(2*PI*0.3*t))+0.15*sin(2*PI*146.83*t)*(0.6+0.4*sin(2*PI*0.45*t))+0.10*sin(2*PI*196.00*t)+0.07*sin(2*PI*233.08*t)*(0.5+0.5*cos(2*PI*0.6*t))';
    case 'minimal':
      // Ultra-soft airy studio background pad
      return '0.14*sin(2*PI*220.00*t)*(0.85+0.15*sin(2*PI*0.3*t))+0.10*sin(2*PI*329.63*t)*(0.85+0.15*cos(2*PI*0.25*t))+0.06*sin(2*PI*440.00*t)';
    default:
      return null;
  }
}

// 1) AI Video Script & Scene Writer (Gemini Interactions API — free-tier compatible)
app.post('/api/admin/ai-video/script', requireAdminAuth, async (req, res) => {
  try {
    const productName = String(req.body?.productName || '').trim().slice(0, 160);
    if (!productName) {
      return res.status(400).json({ error: 'Product name is required.' });
    }
    const category = String(req.body?.category || 'General').trim().slice(0, 80);
    const description = String(req.body?.description || '').trim().slice(0, 800);
    const price = Number(req.body?.price || 0);
    const offerPrice = Number(req.body?.offerPrice || 0);
    const rawLang = String(req.body?.lang || 'bn').toLowerCase();
    const lang: 'bn' | 'en' | 'mix' = rawLang === 'en' ? 'en' : rawLang === 'mix' ? 'mix' : 'bn';
    const rawDuration = Number(req.body?.durationSec || 15);
    const durationSec = Math.max(6, Math.min(60, Math.round(Number.isFinite(rawDuration) ? rawDuration : 15)));
    const rawScenes = Number(req.body?.sceneCount || 3);
    const sceneCount = Math.max(1, Math.min(6, Math.round(Number.isFinite(rawScenes) ? rawScenes : 3)));
    const tone = String(req.body?.tone || 'energetic').trim().slice(0, 40);
    const aspectRatio = String(req.body?.aspectRatio || '9:16').trim();

    const effectivePrice = offerPrice > 0 && offerPrice < price ? offerPrice : price;
    const discountPct =
      price > 0 && offerPrice > 0 && offerPrice < price
        ? Math.round(((price - offerPrice) / price) * 100)
        : 0;
    const approxWords = Math.max(14, Math.min(110, Math.round(durationSec * 2.2)));

    const buildLocalFallbackScript = () => {
      const priceTextBn = effectivePrice > 0 ? `মাত্র ${effectivePrice} টাকা` : 'সেরা অফার প্রাইস';
      const priceTextEn = effectivePrice > 0 ? `only ৳${effectivePrice.toLocaleString()}` : 'our best offer price';
      const discTextBn = discountPct > 0 ? ` ${discountPct}% ছাড়ে` : '';
      const discTextEn = discountPct > 0 ? ` (${discountPct}% OFF)` : '';
      const badge = discountPct > 0 ? `${discountPct}% OFF` : tone === 'urgent' ? 'FLASH DEAL' : 'HOT DEAL';

      const sceneTemplatesBn = [
        {
          headline: productName.slice(0, 42),
          subline: effectivePrice > 0 ? `৳${effectivePrice.toLocaleString()}${discountPct > 0 ? ` · ${discountPct}% ছাড়` : ''}` : 'সেরা মানের পণ্য',
          caption: `${productName} — এখন BuyOne BD-তে!`
        },
        {
          headline: tone === 'luxury' ? 'প্রিমিয়াম ডিজাইন ও ফিনিশ' : '১০০% অরিজিনাল কোয়ালিটি',
          subline: 'যাচাইকৃত স্টক · নিশ্চিন্ত কেনাকাটা',
          caption: 'হাতে পেয়ে দেখে তারপর পেমেন্ট করুন'
        },
        {
          headline: 'সারাদেশে দ্রুত ডেলিভারি',
          subline: '৬৪ জেলায় ক্যাশ অন ডেলিভারি',
          caption: 'ঢাকায় ২৪ ঘন্টায়, বাইরে ৪৮-৭২ ঘন্টায়'
        },
        {
          headline: 'স্টক সীমিত — আজই অর্ডার করুন',
          subline: priceTextBn,
          caption: 'ইনবক্স করুন অথবা ওয়েবসাইটে অর্ডার করুন'
        }
      ];

      const sceneTemplatesMix = [
        {
          headline: `${productName.slice(0, 38)}`,
          subline: effectivePrice > 0 ? `Only ৳${effectivePrice.toLocaleString()}${discTextEn}` : 'Best Deal Alert!',
          caption: `BuyOne BD থেকে Best Deal!`
        },
        {
          headline: '100% Original Quality',
          subline: 'Premium Finish & Checked Stock',
          caption: 'প্রিমিয়াম কোয়ালিটি গ্যারান্টি'
        },
        {
          headline: 'Cash on Delivery Nationwide',
          subline: '64 Districts Fast Shipping',
          caption: 'হাতে পেয়ে টাকা দিন!'
        },
        {
          headline: 'Limited Stock — Order Now',
          subline: 'Fast Checkout at m.buyonebd.com',
          caption: 'এখনই অর্ডার করুন BuyOne BD-তে!'
        }
      ];

      const sceneTemplatesEn = [
        {
          headline: productName.slice(0, 42),
          subline: effectivePrice > 0 ? `Now ৳${effectivePrice.toLocaleString()}${discTextEn}` : 'Featured Best Seller',
          caption: `Discover ${productName} at BuyOne BD`
        },
        {
          headline: '100% Authentic Quality',
          subline: 'Quality-Checked Before Dispatch',
          caption: 'Premium craftsmanship you can trust'
        },
        {
          headline: 'Cash on Delivery Across BD',
          subline: 'Fast 64-District Delivery',
          caption: 'Pay only when it arrives at your door'
        },
        {
          headline: 'Order Before Stock Ends',
          subline: `Shop at m.buyonebd.com`,
          caption: 'Limited offer available today!'
        }
      ];

      const baseScenes =
        lang === 'en' ? sceneTemplatesEn : lang === 'mix' ? sceneTemplatesMix : sceneTemplatesBn;
      const scenes = Array.from({ length: sceneCount }, (_, idx) => baseScenes[idx % baseScenes.length]);

      if (lang === 'en') {
        return {
          hookLine: discountPct > 0 ? `Stop scrolling — ${discountPct}% OFF today!` : `Upgrade your day with ${productName.slice(0, 34)}!`,
          voiceoverScript: `Meet ${productName} from BuyOne BD. Get authentic ${category} quality for ${priceTextEn}${discTextEn}, with fast Cash on Delivery across all 64 districts in Bangladesh. Order now at BuyOne BD before stock runs out!`,
          badgeText: badge,
          ctaText: 'Order Now — Cash on Delivery',
          scenes,
          socialCaption: `🔥 ${productName} — ${priceTextEn}${discTextEn}!\n✅ 100% Original Quality\n🚚 Cash on Delivery (64 Districts)\n🛒 Order now: https://m.buyonebd.com\n#BuyOneBD #OnlineShoppingBD #CashOnDelivery #Bangladesh`
        };
      }
      if (lang === 'mix') {
        return {
          hookLine: discountPct > 0 ? `Best Deal! আজকে ${discountPct}% OFF!` : `${productName.slice(0, 36)} — Best Deal!`,
          voiceoverScript: `BuyOne BD-তে চলে এলো ${productName}! অরিজিনাল কোয়ালিটি এখন পাচ্ছেন ${priceTextBn}${discTextBn}। সারাদেশে ৬৪ জেলায় fast Cash on Delivery। স্টক শেষ হওয়ার আগেই এখনই Order Now করুন!`,
          badgeText: badge,
          ctaText: 'Order Now — ক্যাশ অন ডেলিভারি',
          scenes,
          socialCaption: `🔥 ${productName} — ${priceTextBn}${discTextBn}!\n✅ 100% Original Guarantee\n🚚 64 Districts Cash on Delivery\n🛒 Order: https://m.buyonebd.com\n#BuyOneBD #OnlineShopBD #SmartDealsBD`
        };
      }
      return {
        hookLine: discountPct > 0 ? `দারুণ অফার! আজকে ${discountPct}% ছাড়!` : `${productName.slice(0, 38)} — সেরা অফার!`,
        voiceoverScript: `বাইওয়ান বিডি থেকে নিয়ে এলাম ${productName}। প্রিমিয়াম কোয়ালিটির এই পণ্যটি এখন পাচ্ছেন ${priceTextBn}${discTextBn}। ঢাকার ভেতরে ২৪ ঘন্টা এবং সারাদেশে দ্রুত ক্যাশ অন ডেলিভারি সুবিধা। স্টক শেষ হওয়ার আগেই এখনই অর্ডার করুন!`,
        badgeText: badge,
        ctaText: 'এখনই অর্ডার করুন — ক্যাশ অন ডেলিভারি',
        scenes,
        socialCaption: `🔥 ${productName} — ${priceTextBn}${discTextBn}!\n✅ ১০০% অরিজিনাল কোয়ালিটি\n🚚 সারাদেশে ক্যাশ অন ডেলিভারি\n🛒 অর্ডার করুন: https://m.buyonebd.com\n#BuyOneBD #OnlineShoppingBD #Bangladesh`
      };
    };

    if (!process.env.GEMINI_API_KEY) {
      return res.json({
        model: 'smart-local-script',
        fallback: true,
        script: buildLocalFallbackScript()
      });
    }

    const langDirective =
      lang === 'bn'
        ? 'Write ALL text (hookLine, voiceoverScript, ctaText, badgeText, scenes, socialCaption) in natural, modern Bangladeshi Bengali script (বাংলা) suitable for spoken Dhaka commercial voiceover. Keep brand name "BuyOne BD" and price digits clear.'
        : lang === 'mix'
        ? 'Write natural Banglish / Bangla-English mix widely used by top Bangladeshi e-commerce creators (Bangla script with crisp English product/offer keywords like "Best Deal", "Order Now", "Cash on Delivery").'
        : 'Write crisp, high-converting commercial English suited for Bangladeshi e-commerce shoppers (mention Taka ৳ price and Cash on Delivery).';

    const prompt = [
      `Create a high-converting ${durationSec}-second ${aspectRatio} product video ad script for BuyOne BD (Bangladesh e-commerce).`,
      `Product: ${productName}`,
      `Category: ${category}`,
      effectivePrice > 0 ? `Price: ৳${effectivePrice}${discountPct > 0 ? ` (was ৳${price}, ${discountPct}% OFF)` : ''}` : '',
      description ? `Details: ${description}` : '',
      `Tone: ${tone}`,
      `Number of visual scenes: ${sceneCount}`,
      `Target spoken length: ~${approxWords} words so it fits comfortably inside ${durationSec} seconds.`,
      langDirective,
      'Do NOT include stage directions, brackets, emojis, or timestamps inside voiceoverScript — only clean words that sound natural when read aloud by a voice actor.'
    ]
      .filter(Boolean)
      .join('\n');

    const schema = {
      type: 'object',
      properties: {
        hookLine: { type: 'string', description: 'Short punchy 0-3s opening hook line.' },
        voiceoverScript: { type: 'string', description: 'Clean spoken narration only, no brackets or emojis.' },
        badgeText: { type: 'string', description: 'Short 2-3 word promo sticker text.' },
        ctaText: { type: 'string', description: 'Short closing call-to-action button text.' },
        scenes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              headline: { type: 'string', description: 'Short bold on-screen headline (3-6 words).' },
              subline: { type: 'string', description: 'Short supporting caption (4-9 words).' },
              caption: { type: 'string', description: 'Subtitle line synced with this scene.' }
            },
            required: ['headline', 'subline', 'caption']
          }
        },
        socialCaption: { type: 'string', description: 'Facebook/Instagram/TikTok/YouTube caption with hashtags.' }
      },
      required: ['hookLine', 'voiceoverScript', 'badgeText', 'ctaText', 'scenes', 'socialCaption']
    };

    const candidateModels = ['gemini-3.5-flash-lite', 'gemini-helium'];
    for (const modelName of candidateModels) {
      try {
        const interaction: any = await Promise.race([
          ai.interactions.create({
            model: modelName,
            system_instruction:
              'You are a top Bangladeshi e-commerce video ad scriptwriter. Return clean JSON matching the requested schema.',
            input: prompt,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema
            },
            store: false
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('script_timeout')), 14000))
        ]);
        const rawText = interaction?.output_text?.trim() || '';
        if (rawText) {
          const parsed = JSON.parse(rawText);
          return res.json({
            model: modelName,
            script: {
              hookLine: String(parsed.hookLine || '').slice(0, 120),
              voiceoverScript: String(parsed.voiceoverScript || '').slice(0, 1200),
              badgeText: String(parsed.badgeText || (discountPct > 0 ? `${discountPct}% OFF` : 'HOT DEAL')).slice(0, 40),
              ctaText: String(parsed.ctaText || (lang === 'en' ? 'Order Now — COD' : 'এখনই অর্ডার করুন')).slice(0, 80),
              scenes: Array.isArray(parsed.scenes)
                ? parsed.scenes.slice(0, sceneCount).map((s: any) => ({
                    headline: String(s?.headline || '').slice(0, 90),
                    subline: String(s?.subline || '').slice(0, 120),
                    caption: String(s?.caption || '').slice(0, 140)
                  }))
                : [],
              socialCaption: String(parsed.socialCaption || '').slice(0, 1200)
            }
          });
        }
      } catch (err: any) {
        console.warn(`[AI Video Script] ${modelName} error:`, err?.message || err);
      }
    }

    // Never fail the user workflow — gracefully deliver a polished local BD ad script
    return res.json({
      model: 'smart-local-script',
      fallback: true,
      script: buildLocalFallbackScript()
    });
  } catch (err: any) {
    console.error('[AI Video Script] Fatal:', err?.message || err);
    return res.status(500).json({ error: err?.message || 'Failed to generate video script.' });
  }
});

// 2) AI Neural Voiceover Generator (saves valid RIFF WAV cleanly inside data/generated-media/)
app.post('/api/admin/ai-video/voiceover', requireAdminAuth, async (req, res) => {
  try {
    const rawText = String(req.body?.text || '').trim().slice(0, 1200);
    if (!rawText) {
      return res.status(400).json({ error: 'Voiceover script text is required.' });
    }
    const requestedVoice = String(req.body?.voice || 'Kore').trim();
    const safeVoice = VALID_GEMINI_VOICES.has(requestedVoice) ? requestedVoice : 'Kore';
    const rawLang = String(req.body?.lang || 'bn').toLowerCase();
    const isBangla = rawLang !== 'en' && (rawLang === 'bn' || /[\u0980-\u09FF]/.test(rawText));
    const stylePreset = String(req.body?.style || 'energetic').trim().toLowerCase();
    const modelPref = String(req.body?.modelPreference || 'auto').trim().toLowerCase();
    const forceRetry = Boolean(req.body?.forceRetry);

    const styleMap: Record<string, string> = {
      energetic: isBangla
        ? 'Energetic, smiling, confident young Bangladeshi commercial voice actor in Dhaka speaking crisp fluent Bengali with lively pacing, clear product highlights, and studio broadcast quality.'
        : 'Energetic, upbeat, confident commercial narrator speaking crisp English with lively pacing and broadcast studio clarity.',
      warm: isBangla
        ? 'Warm, friendly, trustworthy Bangladeshi host speaking clear conversational Bengali like recommending a favorite product to a friend.'
        : 'Warm, friendly, authentic narrator speaking clear conversational English with natural pauses and inviting tone.',
      luxury: isBangla
        ? 'Calm, refined, premium luxury brand narrator speaking poised, velvety Bangladeshi Bengali with crisp articulation and studio depth.'
        : 'Calm, refined luxury brand voiceover speaking smooth, poised English with cinematic studio warmth.',
      urgent: isBangla
        ? 'Exciting flash-sale Bangladeshi announcer with crisp high energy, clear numbers and pricing, building immediate excitement without shouting.'
        : 'Exciting flash-sale commercial announcer with crisp energy, clear pricing emphasis, and engaging momentum.',
      storytelling: isBangla
        ? 'Gentle, captivating Bangladeshi storyteller speaking natural expressive Bengali with smooth rhythm and emotional warmth.'
        : 'Gentle, captivating storyteller narrator speaking warm expressive English with natural pacing.'
    };
    const styleInstruction = styleMap[stylePreset] || styleMap.energetic;

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Upload or record your own voiceover audio below.',
        quotaExceeded: false,
        timedOut: false
      });
    }

    const cleanedText = cleanBanglaForTTS(rawText);
    const language: 'bn-BD' | 'en-US' = isBangla ? 'bn-BD' : 'en-US';

    // Smart attempt plan with streaming L16 PCM fallback so long Bangla scripts never stall out
    const attemptPlan: Array<{ model: string; stream: boolean; timeoutMs: number }> =
      modelPref === 'lite'
        ? [
            { model: 'gemini-3.8-flash-lite-tts', stream: false, timeoutMs: 24000 },
            { model: 'gemini-3.8-flash-lite-tts', stream: true, timeoutMs: 28000 }
          ]
        : modelPref === 'flash'
        ? [
            { model: 'gemini-3.8-flash-tts', stream: false, timeoutMs: 28000 },
            { model: 'gemini-3.8-flash-tts', stream: true, timeoutMs: 32000 },
            { model: 'gemini-3.8-flash-lite-tts', stream: true, timeoutMs: 24000 }
          ]
        : [
            { model: 'gemini-3.8-flash-lite-tts', stream: false, timeoutMs: 22000 },
            { model: 'gemini-3.8-flash-lite-tts', stream: true, timeoutMs: 26000 },
            { model: 'gemini-3.8-flash-tts', stream: false, timeoutMs: 28000 },
            { model: 'gemini-3.8-flash-tts', stream: true, timeoutMs: 30000 }
          ];

    let lastError: any = null;
    let sawQuota = false;
    let sawTimeout = false;
    let retryAfterSeconds = 0;
    const skippedQuotaModels = new Set<string>();

    for (const step of attemptPlan) {
      if (skippedQuotaModels.has(step.model)) continue;
      const now = Date.now();
      const quotaUntil = ttsModelCooldownUntil.get(step.model) || 0;
      const lastFailAt = ttsModelLastFailAt.get(step.model) || 0;
      const canBypassQuota = forceRetry && now - lastFailAt > 25_000;
      if (now < quotaUntil && !canBypassQuota) {
        sawQuota = true;
        skippedQuotaModels.add(step.model);
        retryAfterSeconds = Math.max(retryAfterSeconds, Math.ceil((quotaUntil - now) / 1000));
        continue;
      }

      try {
        const audio = await runGeminiTtsAttempt({
          model: step.model,
          text: cleanedText,
          style: styleInstruction,
          language,
          voice: safeVoice,
          stream: step.stream,
          timeoutMs: step.timeoutMs
        });

        if (audio?.buffer?.length) {
          ttsModelCooldownUntil.delete(step.model);
          ttsModelTimeoutUntil.delete(step.model);
          const hash = crypto.createHash('sha1').update(audio.buffer).digest('hex').slice(0, 14);
          const filename = `ai-vo-${hash}.wav`;
          const outPath = path.join(GENERATED_MEDIA_DIR, filename);
          await fs.promises.writeFile(outPath, audio.buffer);
          const durationSec = await probeMediaDurationSec(outPath);
          return res.json({
            audioUrl: `/generated-media/${filename}`,
            filename,
            model: step.stream ? `${step.model} (stream)` : step.model,
            voice: safeVoice,
            durationSec: durationSec || Math.max(3, Math.round(cleanedText.split(/\s+/).length / 2.2))
          });
        }
      } catch (err: any) {
        lastError = err;
        const errMsg = String(err?.message || '');
        if (isTtsQuotaOrRateLimitError(err)) {
          sawQuota = true;
          skippedQuotaModels.add(step.model);
          const delaySecs = extractRetryDelaySeconds(err);
          retryAfterSeconds = Math.max(retryAfterSeconds, delaySecs);
          ttsModelLastFailAt.set(step.model, Date.now());
          ttsModelCooldownUntil.set(step.model, Date.now() + delaySecs * 1000);
          continue;
        }
        if (isTtsTimeoutError(err)) {
          sawTimeout = true;
          console.warn(`[AI Video Voiceover] ${step.model}${step.stream ? ' (stream)' : ''} timed out after ${step.timeoutMs}ms`);
          continue;
        }
        console.warn(`[AI Video Voiceover] ${step.model} error:`, errMsg);
      }
    }

    if (sawQuota && !sawTimeout) {
      return res.status(429).json({
        error:
          'Gemini TTS Free Tier limit reached. You can retry shortly, record your own voice, or upload an MP3/WAV file below.',
        quotaExceeded: true,
        timedOut: false,
        retryAfterSeconds: retryAfterSeconds || 65
      });
    }

    if (sawTimeout) {
      return res.status(504).json({
        error:
          'AI voice service took too long to respond (timeout). Click Retry, switch to "Lite (Fastest)", shorten the script, or use Record Mic / Upload Audio.',
        quotaExceeded: false,
        timedOut: true
      });
    }

    return res.status(502).json({
      error: lastError?.message || 'Voiceover generation failed. You can upload or record your own voice below.',
      quotaExceeded: false,
      timedOut: false
    });
  } catch (err: any) {
    console.error('[AI Video Voiceover] Fatal:', err?.message || err);
    return res.status(500).json({ error: err?.message || 'Failed to generate AI voiceover.' });
  }
});

// 3) Upload or Record Custom Voiceover Audio (MP3/WAV/M4A/WebM/OGG -> normalized 48kHz stereo WAV)
app.post(
  '/api/admin/ai-video/upload-voice',
  requireAdminAuth,
  express.raw({
    type: ['audio/*', 'video/webm', 'application/octet-stream'],
    limit: '25mb'
  }),
  async (req, res) => {
    const rawBuf = Buffer.isBuffer(req.body) ? req.body : null;
    if (!rawBuf || rawBuf.length < 256) {
      return res.status(400).json({ error: 'Valid audio file is required.' });
    }
    const uid = crypto.randomUUID().slice(0, 12);
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    const ext = ct.includes('mpeg') || ct.includes('mp3')
      ? 'mp3'
      : ct.includes('wav')
      ? 'wav'
      : ct.includes('ogg')
      ? 'ogg'
      : ct.includes('mp4') || ct.includes('m4a') || ct.includes('aac')
      ? 'm4a'
      : 'webm';
    const tmpIn = path.join(os.tmpdir(), `buyone-vo-in-${uid}.${ext}`);
    const outFilename = `ai-vo-custom-${uid}.wav`;
    const outPath = path.join(GENERATED_MEDIA_DIR, outFilename);

    try {
      await fs.promises.writeFile(tmpIn, rawBuf);
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-i',
          tmpIn,
          '-vn',
          '-ac',
          '2',
          '-ar',
          '48000',
          '-c:a',
          'pcm_s16le',
          '-t',
          '90',
          outPath
        ],
        { timeout: 60000, maxBuffer: 8 * 1024 * 1024 }
      );
      if (!fs.existsSync(outPath)) {
        return res.status(500).json({ error: 'Failed to process uploaded voiceover audio.' });
      }
      const durationSec = await probeMediaDurationSec(outPath);
      return res.json({
        audioUrl: `/generated-media/${outFilename}`,
        filename: outFilename,
        durationSec
      });
    } catch (err: any) {
      console.error('[AI Video Upload Voice] Error:', err?.message || err);
      fs.promises.unlink(outPath).catch(() => {});
      return res.status(400).json({ error: 'Unsupported or corrupted audio file. Please upload MP3, WAV, M4A, or WebM.' });
    } finally {
      fs.promises.unlink(tmpIn).catch(() => {});
    }
  }
);

// 4) Render Final H.264 MP4 Product Video with Voiceover + Optional Ambient Music Bed
app.post(
  '/api/admin/ai-video/render',
  requireAdminAuth,
  express.raw({ type: ['video/webm', 'video/mp4', 'application/octet-stream'], limit: '150mb' }),
  async (req, res) => {
    const rawBuf = Buffer.isBuffer(req.body) ? req.body : null;
    if (!rawBuf || rawBuf.length < 1024) {
      return res.status(400).json({ error: 'Valid recorded video payload is required.' });
    }

    const qQuality = String(req.query.quality || '1080p').toLowerCase();
    const qualityTag: '720p' | '1080p' | '2k' | '4k' =
      qQuality === '720p' || qQuality === '2k' || qQuality === '4k' ? qQuality : '1080p';
    const rawRatio = String(req.query.aspectRatio || '9:16');
    const aspectRatio: '9:16' | '1:1' | '16:9' =
      rawRatio === '1:1' || rawRatio === '16:9' ? rawRatio : '9:16';
    const fpsRaw = Number(req.query.fps || 30);
    const targetFps = Number.isFinite(fpsRaw) ? Math.max(24, Math.min(60, Math.round(fpsRaw))) : 30;
    const rawW = Number(req.query.w || 1080);
    const rawH = Number(req.query.h || 1920);
    const makeEven = (n: number, minVal: number, maxVal: number) => {
      const clamped = Math.max(minVal, Math.min(maxVal, Math.round(n)));
      return clamped % 2 === 0 ? clamped : clamped - 1;
    };
    const targetW = makeEven(Number.isFinite(rawW) ? rawW : 1080, 320, 4096);
    const targetH = makeEven(Number.isFinite(rawH) ? rawH : 1920, 320, 4096);
    const durRaw = Number(req.query.durationSec || 15);
    const approxDur = Number.isFinite(durRaw) ? Math.max(3, Math.min(90, durRaw)) : 15;

    const productId = String(req.query.productId || '').trim().slice(0, 80);
    const productName = String(req.query.productName || 'Product Video').trim().slice(0, 140);
    const title = String(req.query.title || productName).trim().slice(0, 160);
    const bgMusic = String(req.query.bgMusic || 'upbeat').trim().toLowerCase();
    const voiceoverFileParam = String(req.query.voiceoverFile || '').trim();
    const voiceoverPath = voiceoverFileParam ? resolveSafeGeneratedMediaFile(voiceoverFileParam) : null;
    const musicVolRaw = Number(req.query.musicVolume ?? 0.14);
    const musicVolume = Number.isFinite(musicVolRaw) ? Math.max(0.02, Math.min(0.45, musicVolRaw)) : 0.14;
    const voiceVolRaw = Number(req.query.voiceVolume ?? 1.15);
    const voiceVolume = Number.isFinite(voiceVolRaw) ? Math.max(0.3, Math.min(2.0, voiceVolRaw)) : 1.15;

    const decodeHeaderMeta = (hdr: unknown): string => {
      if (typeof hdr !== 'string' || !hdr) return '';
      try {
        return Buffer.from(hdr, 'base64').toString('utf-8').slice(0, 1200);
      } catch {
        return '';
      }
    };
    const scriptText = decodeHeaderMeta(req.headers['x-video-script']);
    const socialCaption = decodeHeaderMeta(req.headers['x-video-caption']);

    const vidId = `vid-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    const inExt = contentType.includes('mp4') ? 'mp4' : 'webm';
    const tmpIn = path.join(os.tmpdir(), `buyone-aivid-in-${vidId}.${inExt}`);
    const outFilename = `ai-${vidId}.mp4`;
    const outPath = path.join(GENERATED_MEDIA_DIR, outFilename);

    try {
      await fs.promises.writeFile(tmpIn, rawBuf);
      const videoDuration = (await probeMediaDurationSec(tmpIn)) || approxDur;
      const voiceDuration = voiceoverPath ? await probeMediaDurationSec(voiceoverPath) : 0;
      const rawTargetDur = Math.max(videoDuration, voiceDuration || 0);
      const clampedDur = Math.max(3, Math.min(90, Math.round(rawTargetDur * 100) / 100));
      const padVideoSec =
        voiceDuration > videoDuration + 0.15
          ? Math.min(30, Math.round((clampedDur - videoDuration) * 100) / 100)
          : 0;

      const musicExpr = buildAmbientMusicExpr(bgMusic);
      const ffmpegArgs: string[] = ['-y', '-i', tmpIn];

      let nextInputIdx = 1;
      let voiceInputIdx = -1;
      let musicInputIdx = -1;

      if (voiceoverPath) {
        ffmpegArgs.push('-i', voiceoverPath);
        voiceInputIdx = nextInputIdx++;
      }
      if (musicExpr) {
        ffmpegArgs.push(
          '-f',
          'lavfi',
          '-i',
          `aevalsrc=${musicExpr}:s=44100:d=${clampedDur.toFixed(2)}`
        );
        musicInputIdx = nextInputIdx++;
      } else if (voiceInputIdx === -1) {
        ffmpegArgs.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
        musicInputIdx = nextInputIdx++;
      }

      const scaleFilter =
        padVideoSec > 0
          ? `tpad=stop_mode=clone:stop_duration=${padVideoSec.toFixed(2)},scale=${targetW}:${targetH}:flags=lanczos,setsar=1,format=yuv420p`
          : `scale=${targetW}:${targetH}:flags=lanczos,setsar=1,format=yuv420p`;
      const crf = qualityTag === '4k' ? '18' : qualityTag === '2k' ? '19' : qualityTag === '1080p' ? '20' : '22';
      const h264Level = qualityTag === '4k' ? '5.1' : '4.2';

      if (voiceInputIdx >= 0 && musicExpr && musicInputIdx >= 0) {
        const fadeOutStart = Math.max(0.5, clampedDur - 1.2).toFixed(2);
        const filterComplex = [
          `[${voiceInputIdx}:a]apad=whole_dur=${clampedDur.toFixed(2)},volume=${voiceVolume.toFixed(2)},aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[vo]`,
          `[${musicInputIdx}:a]volume=${musicVolume.toFixed(2)},afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.1,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[bg]`,
          `[vo][bg]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.95[aout]`
        ].join(';');
        ffmpegArgs.push('-filter_complex', filterComplex, '-map', '0:v:0', '-map', '[aout]');
      } else if (voiceInputIdx >= 0) {
        const filterComplex = `[${voiceInputIdx}:a]apad=whole_dur=${clampedDur.toFixed(2)},volume=${voiceVolume.toFixed(2)},alimiter=limit=0.95,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[aout]`;
        ffmpegArgs.push('-filter_complex', filterComplex, '-map', '0:v:0', '-map', '[aout]');
      } else if (musicExpr && musicInputIdx >= 0) {
        const fadeOutStart = Math.max(0.5, clampedDur - 1.2).toFixed(2);
        const filterComplex = `[${musicInputIdx}:a]volume=${Math.max(0.18, musicVolume * 1.8).toFixed(2)},afade=t=in:st=0:d=0.5,afade=t=out:st=${fadeOutStart}:d=1.1,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[aout]`;
        ffmpegArgs.push('-filter_complex', filterComplex, '-map', '0:v:0', '-map', '[aout]');
      } else {
        ffmpegArgs.push('-map', '0:v:0', '-map', `${musicInputIdx}:a:0`);
      }

      ffmpegArgs.push(
        '-vf',
        scaleFilter,
        '-r',
        String(targetFps),
        '-c:v',
        'libx264',
        '-profile:v',
        'high',
        '-level:v',
        h264Level,
        '-preset',
        'veryfast',
        '-crf',
        crf,
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-t',
        clampedDur.toFixed(2),
        '-movflags',
        '+faststart',
        outPath
      );

      await execFileAsync('ffmpeg', ffmpegArgs, {
        timeout: 240000,
        maxBuffer: 16 * 1024 * 1024
      });

      if (!fs.existsSync(outPath)) {
        return res.status(500).json({ error: 'Video rendering failed to produce MP4 output.' });
      }

      const stat = await fs.promises.stat(outPath);
      const finalDuration = (await probeMediaDurationSec(outPath)) || clampedDur;

      const entry: AiVideoLibraryEntry = {
        id: vidId,
        productId,
        productName,
        title,
        videoUrl: `/generated-media/${outFilename}`,
        filename: outFilename,
        voiceoverUrl: voiceoverPath ? `/generated-media/${path.basename(voiceoverPath)}` : undefined,
        aspectRatio,
        quality: qualityTag,
        width: targetW,
        height: targetH,
        fps: targetFps,
        durationSec: Math.round(finalDuration * 10) / 10,
        fileSizeBytes: stat.size,
        hasVoiceover: Boolean(voiceoverPath),
        bgMusic,
        socialCaption,
        scriptText,
        createdAt: new Date().toISOString()
      };

      const library = readAiVideoLibrary();
      library.unshift(entry);
      writeAiVideoLibrary(library);

      return res.json({ video: entry });
    } catch (err: any) {
      console.error('[AI Video Render] Error:', err?.message || err);
      fs.promises.unlink(outPath).catch(() => {});
      return res.status(500).json({ error: err?.message || 'MP4 video rendering failed on server.' });
    } finally {
      fs.promises.unlink(tmpIn).catch(() => {});
    }
  }
);

// 5) AI Video Library (List & Delete)
app.get('/api/admin/ai-video/library', requireAdminAuth, (_req, res) => {
  const entries = readAiVideoLibrary().filter((item) => {
    const p = path.resolve(GENERATED_MEDIA_DIR, path.basename(item.filename || ''));
    return p.startsWith(path.resolve(GENERATED_MEDIA_DIR) + path.sep) && fs.existsSync(p);
  });
  return res.json({ videos: entries });
});

app.delete('/api/admin/ai-video/library/:id', requireAdminAuth, (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!SAFE_VID_ID_RE.test(id)) {
    return res.status(400).json({ error: 'Invalid video ID.' });
  }
  const library = readAiVideoLibrary();
  const target = library.find((v) => v.id === id);
  if (!target) {
    return res.status(404).json({ error: 'Video not found.' });
  }
  const baseDir = path.resolve(GENERATED_MEDIA_DIR);
  const fullPath = path.resolve(baseDir, path.basename(target.filename || ''));
  if (fullPath.startsWith(baseDir + path.sep) && fs.existsSync(fullPath)) {
    fs.promises.unlink(fullPath).catch(() => {});
  }
  writeAiVideoLibrary(library.filter((v) => v.id !== id));
  return res.json({ ok: true, id });
});

// =====================================================================
// DATABASE USAGE & STORAGE MAINTENANCE APIS (Admin Only)
// =====================================================================
function scanMediaFolderStats(dirPath: string) {
  let fileCount = 0;
  let totalBytes = 0;
  const files: Array<{ name: string; bytes: number }> = [];
  try {
    if (!fs.existsSync(dirPath)) return { fileCount, totalBytes, files };
    for (const entry of fs.readdirSync(dirPath)) {
      const full = path.join(dirPath, entry);
      try {
        const st = fs.statSync(full);
        if (st.isFile()) {
          fileCount++;
          totalBytes += st.size;
          files.push({ name: entry, bytes: st.size });
        }
      } catch {}
    }
  } catch {}
  return { fileCount, totalBytes, files };
}

function findCleanupCandidates(storeRaw: string) {
  const dataMedia = scanMediaFolderStats(GENERATED_MEDIA_DIR);
  const tmpFiles: Array<{ name: string; bytes: number }> = [];
  const dupLibFiles: Array<{ name: string; bytes: number }> = [];
  const uniqueUnlinked: Array<{ name: string; bytes: number }> = [];
  const names = new Set(dataMedia.files.map((f) => f.name));

  for (const f of dataMedia.files) {
    if (storeRaw.includes(f.name)) continue;
    if (f.name.startsWith('tmp-')) {
      tmpFiles.push(f);
      continue;
    }
    if (f.name.startsWith('lib-')) {
      const hash = f.name.replace(/^lib-/, '').split('.')[0];
      const hasProdCopy = [...names].some((o) => !o.startsWith('lib-') && o.includes(hash));
      if (hasProdCopy) {
        dupLibFiles.push(f);
        continue;
      }
      uniqueUnlinked.push(f);
    }
  }

  return { dataMedia, tmpFiles, dupLibFiles, uniqueUnlinked };
}

app.get('/api/admin/database/usage', requireAdminAuth, (_req, res) => {
  try {
    const storeBytes = fs.existsSync(STORE_FILE) ? fs.statSync(STORE_FILE).size : 0;
    const backupBytes = fs.existsSync(STORE_BACKUP_FILE) ? fs.statSync(STORE_BACKUP_FILE).size : 0;
    const data = loadStoreData() || {};
    const compactRaw = JSON.stringify(data);
    const compactBytes = Buffer.byteLength(compactRaw, 'utf-8');
    const storeSavingsBytes = Math.max(0, storeBytes - compactBytes);

    const collectionKeys = Object.keys(data);
    const collections = collectionKeys
      .map((key) => {
        const val = data[key];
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
    const { dataMedia, tmpFiles, dupLibFiles, uniqueUnlinked } = findCleanupCandidates(compactRaw);
    const publicMediaDir = path.join(__dirname, 'public', 'generated-media');
    const publicMedia = scanMediaFolderStats(publicMediaDir);
    const aiVideoEntries = readAiVideoLibrary();
    const aiVideoBytes = aiVideoEntries.reduce((sum, v) => sum + (Number(v.fileSizeBytes) || 0), 0);

    const reclaimableTempBytes = tmpFiles.reduce((s, f) => s + f.bytes, 0);
    const reclaimableDupBytes = dupLibFiles.reduce((s, f) => s + f.bytes, 0);

    const logCounts = {
      visitorLogs: Array.isArray(data.visitorLogs) ? data.visitorLogs.length : 0,
      securityLogs: Array.isArray(data.securityLogs) ? data.securityLogs.length : 0,
      autoMarketingLogs: Array.isArray(data.autoMarketingLogs) ? data.autoMarketingLogs.length : 0,
      pixelEvents: Array.isArray(data.pixelEvents) ? data.pixelEvents.length : 0
    };

    return res.json({
      generatedAt: new Date().toISOString(),
      store: {
        fileBytes: storeBytes,
        compactBytes,
        backupBytes,
        savingsBytes: storeSavingsBytes,
        version: Number(data.storeDataVersion || 0),
        lastUpdated: data.lastUpdated || null,
        totalRecords,
        totalCollections: collections.length
      },
      collections,
      media: {
        dataCount: dataMedia.fileCount,
        dataBytes: dataMedia.totalBytes,
        publicCount: publicMedia.fileCount,
        publicBytes: publicMedia.totalBytes,
        tmpCount: tmpFiles.length,
        tmpBytes: reclaimableTempBytes,
        dupCount: dupLibFiles.length,
        dupBytes: reclaimableDupBytes,
        uniqueUnlinkedCount: uniqueUnlinked.length,
        uniqueUnlinkedFiles: uniqueUnlinked.map((f) => f.name)
      },
      aiVideos: {
        count: aiVideoEntries.length,
        bytes: aiVideoBytes
      },
      logs: logCounts,
      reclaimableTotalBytes: storeSavingsBytes + reclaimableTempBytes + reclaimableDupBytes,
      firestore: {
        projectId: 'vital-compass-gmn89',
        databaseId: 'ai-studio-buyonebdecommerc-a1b62e5b-8854-4b1d-8906-5fbaa39d4372',
        tier: 'Spark Free Tier (Enterprise Edition)',
        dailyReadUnitCap: 50000,
        dailyWriteUnitCap: 40000,
        dailyRealtimeUpdateCap: 50000,
        consoleUrl:
          'https://console.firebase.google.com/project/vital-compass-gmn89/firestore/databases/ai-studio-buyonebdecommerc-a1b62e5b-8854-4b1d-8906-5fbaa39d4372/data?openUpgradeDialog=true',
        pricingUrl: 'https://firebase.google.com/pricing#cloud-firestore'
      },
      hostinger: {
        configured: Boolean(data?.settings?.hostingerDbSettings?.host && data?.settings?.hostingerDbSettings?.database),
        enabled: Boolean(data?.settings?.hostingerDbSettings?.enabled),
        mode: data?.settings?.hostingerDbSettings?.mode || 'mysql'
      },
      runtime: {
        nodeVersion: process.version,
        uptimeSec: Math.round(process.uptime()),
        rssBytes: process.memoryUsage().rss,
        heapUsedBytes: process.memoryUsage().heapUsed
      }
    });
  } catch (err: any) {
    console.error('[Database Usage] Error:', err?.message || err);
    return res.status(500).json({ error: err?.message || 'Failed to compute database usage.' });
  }
});

app.post('/api/admin/database/optimize', requireAdminAuth, (req, res) => {
  try {
    const action = String(req.body?.action || '').trim();
    const data = loadStoreData() || {};
    const baseDir = path.resolve(GENERATED_MEDIA_DIR);
    const publicBaseDir = path.resolve(__dirname, 'public', 'generated-media');

    const safeDeleteFromMediaDirs = (filename: string) => {
      const cleaned = path.basename(filename);
      let freed = 0;
      const targets = [path.resolve(baseDir, cleaned), path.resolve(publicBaseDir, cleaned)];
      targets.forEach((full, idx) => {
        const root = idx === 0 ? baseDir : publicBaseDir;
        if (full.startsWith(root + path.sep) && fs.existsSync(full)) {
          try {
            if (idx === 0) freed += fs.statSync(full).size;
            fs.unlinkSync(full);
          } catch {}
        }
      });
      return freed;
    };

    if (action === 'compact_store') {
      const before = fs.existsSync(STORE_FILE) ? fs.statSync(STORE_FILE).size : 0;
      const compactJson = JSON.stringify(data);
      fs.writeFileSync(STORE_FILE, compactJson, 'utf-8');
      fs.writeFileSync(STORE_BACKUP_FILE, compactJson, 'utf-8');
      const after = fs.statSync(STORE_FILE).size;
      return res.json({
        ok: true,
        action,
        freedBytes: Math.max(0, before - after),
        message: `Store JSON compacted (${Math.round(before / 1024)} KB → ${Math.round(after / 1024)} KB).`
      });
    }

    if (action === 'prune_logs') {
      let removed = 0;
      const before = Buffer.byteLength(JSON.stringify(data), 'utf-8');
      const cap = 60;
      for (const k of ['visitorLogs', 'securityLogs', 'autoMarketingLogs', 'pixelEvents']) {
        if (Array.isArray(data[k]) && data[k].length > cap) {
          removed += data[k].length - cap;
          data[k] = data[k].slice(-cap);
        }
      }
      const compactJson = JSON.stringify(data);
      fs.writeFileSync(STORE_FILE, compactJson, 'utf-8');
      fs.writeFileSync(STORE_BACKUP_FILE, compactJson, 'utf-8');
      const after = Buffer.byteLength(compactJson, 'utf-8');
      return res.json({
        ok: true,
        action,
        removedCount: removed,
        freedBytes: Math.max(0, before - after),
        message: removed > 0 ? `Pruned ${removed} old log entries safely.` : 'Logs are already compact.'
      });
    }

    if (action === 'clean_temp_media' || action === 'clean_duplicate_media') {
      const compactRaw = JSON.stringify(data);
      const { tmpFiles, dupLibFiles } = findCleanupCandidates(compactRaw);
      const list = action === 'clean_temp_media' ? tmpFiles : dupLibFiles;
      let freedBytes = 0;
      let removedCount = 0;
      for (const f of list) {
        freedBytes += safeDeleteFromMediaDirs(f.name);
        removedCount++;
      }
      return res.json({
        ok: true,
        action,
        removedCount,
        freedBytes,
        message:
          removedCount > 0
            ? `Removed ${removedCount} ${action === 'clean_temp_media' ? 'temporary' : 'duplicate'} media file(s), freed ${Math.round(freedBytes / 1024)} KB.`
            : 'No unused files found to clean.'
      });
    }

    return res.status(400).json({ error: 'Unknown optimization action.' });
  } catch (err: any) {
    console.error('[Database Optimize] Error:', err?.message || err);
    return res.status(500).json({ error: err?.message || 'Optimization failed.' });
  }
});

// Full-Control Admin AI Website Commander (Voice + Text, Function Calling, Bangla + English)
app.post('/api/admin/commander', requireAdminAuth, async (req, res) => {
  try {
    const command = String(req.body?.command || '').trim();
    const lang = req.body?.lang === 'bn' ? 'bn' : 'en';
    const confirmedAction = req.body?.confirmedAction;
    const history = Array.isArray(req.body?.history) ? req.body.history : [];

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
        saveStoreData,
        canPersistDisk: true,
        getDatabaseUsageSummary: () => {
          const data = loadStoreData() || {};
          const compactRaw = JSON.stringify(data);
          const compactBytes = Buffer.byteLength(compactRaw, 'utf-8');
          const { tmpFiles, dupLibFiles } = findCleanupCandidates(compactRaw);
          return {
            store: {
              compactBytes,
              totalRecords:
                (Array.isArray(data.products) ? data.products.length : 0) +
                (Array.isArray(data.orders) ? data.orders.length : 0) +
                (Array.isArray(data.customerAccounts) ? data.customerAccounts.length : 0)
            },
            tmpCount: tmpFiles.length,
            dupCount: dupLibFiles.length
          };
        },
        runDatabaseOptimize: (action: string) => {
          const data = loadStoreData() || {};
          if (action === 'compact_store') {
            const before = fs.existsSync(STORE_FILE) ? fs.statSync(STORE_FILE).size : 0;
            const compactJson = JSON.stringify(data);
            fs.writeFileSync(STORE_FILE, compactJson, 'utf-8');
            fs.writeFileSync(STORE_BACKUP_FILE, compactJson, 'utf-8');
            const after = fs.statSync(STORE_FILE).size;
            return {
              ok: true,
              freedBytes: Math.max(0, before - after),
              message: `Store compacted safely (${Math.round(before / 1024)} KB → ${Math.round(after / 1024)} KB).`
            };
          }
          if (action === 'prune_logs') {
            let removed = 0;
            const cap = 60;
            for (const key of ['visitorLogs', 'securityLogs', 'autoMarketingLogs', 'pixelEvents']) {
              if (Array.isArray(data[key]) && data[key].length > cap) {
                removed += data[key].length - cap;
                data[key] = data[key].slice(0, cap);
              }
            }
            saveStoreData(data);
            return {
              ok: true,
              message: removed > 0 ? `Pruned ${removed} old log entries safely.` : 'Logs are already compact.'
            };
          }
          if (action === 'clean_temp_media' || action === 'clean_duplicate_media') {
            const baseDir = path.resolve(GENERATED_MEDIA_DIR);
            const publicBaseDir = path.resolve(__dirname, 'public', 'generated-media');
            const { tmpFiles, dupLibFiles } = findCleanupCandidates(JSON.stringify(data));
            const list = action === 'clean_temp_media' ? tmpFiles : dupLibFiles;
            let freedBytes = 0;
            let removedCount = 0;
            for (const f of list) {
              const cleaned = path.basename(f.name);
              [path.resolve(baseDir, cleaned), path.resolve(publicBaseDir, cleaned)].forEach((full, idx) => {
                const root = idx === 0 ? baseDir : publicBaseDir;
                if (full.startsWith(root + path.sep) && fs.existsSync(full)) {
                  try {
                    if (idx === 0) freedBytes += fs.statSync(full).size;
                    fs.unlinkSync(full);
                  } catch {}
                }
              });
              removedCount++;
            }
            return {
              ok: true,
              freedBytes,
              message:
                removedCount > 0
                  ? `Removed ${removedCount} unused file(s), freed ${Math.round(freedBytes / 1024)} KB.`
                  : 'No unused temporary or duplicate media files found.'
            };
          }
          return { ok: false, message: `Unknown optimization action: ${action}` };
        },
        sendTestEmail: async () => {
          try {
            const data = loadStoreData() || {};
            const smtpCfg = data?.settings?.smtpSettings || {};
            const recipient = String(smtpCfg.fromEmail || smtpCfg.user || '').trim();
            if (!recipient || !recipient.includes('@')) {
              return { ok: false, message: 'No SMTP recipient email is configured yet.' };
            }
            const { transporter, fromHeader, host, port } = createSmtpTransporter(smtpCfg);
            await transporter.verify();
            await transporter.sendMail({
              from: fromHeader,
              to: recipient,
              subject: 'BuyOne BD AI Commander — SMTP Test Verified ✅',
              text: 'Your BuyOne BD SMTP server is live and working.'
            });
            return { ok: true, message: `Test email sent to ${recipient} via ${host}:${port}.` };
          } catch (err: any) {
            return { ok: false, message: err?.message || 'SMTP test failed.' };
          }
        }
      }
    });

    return res.json(result);
  } catch (err: any) {
    console.error('[AI Commander] Error:', err?.message || err);
    return res.status(500).json({ success: false, error: err?.message || 'AI Commander failed.' });
  }
});

app.post('/api/admin/commander/transcribe', requireAdminAuth, async (req, res) => {
  try {
    const audioBase64 = String(req.body?.audioBase64 || '').trim();
    const mimeType = String(req.body?.mimeType || 'audio/webm').trim();
    const lang = req.body?.lang === 'bn' ? 'bn' : 'en';

    if (!audioBase64 || audioBase64.length < 120) {
      return res.status(400).json({ success: false, error: 'Audio data required.' });
    }
    if (audioBase64.length > 7_000_000) {
      return res.status(413).json({ success: false, error: 'Audio clip too large.' });
    }

    const result = await transcribeCommanderAudio({ audioBase64, mimeType, lang });
    return res.json({ success: true, ...result });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Transcription failed.' });
  }
});

// Helper to build structured viral caption + hashtags via Gemini 4 Hydrogen
async function generateSocialCaptionWithGemini(product: any, platform: string, lang: 'bn' | 'en', storeName: string, originUrl: string) {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  const slug = product?.seo?.slug || product?.id || '';
  const productUrl = `${originUrl}/?product=${encodeURIComponent(slug)}&utm_source=${encodeURIComponent(platform)}&utm_medium=ai_viral_auto`;
  const title = lang === 'bn' ? (product.titleBn || product.title) : (product.title || product.titleBn);
  const price = product.price || 0;
  const orig = product.originalPrice || price;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Write an ultra-viral, scroll-stopping ${platform.toUpperCase()} post in ${lang === 'bn' ? 'Natural Bangladeshi Bengali' : 'English'} for "${storeName}" designed for maximum organic shares & orders without paid ads.
Product: ${title}
Price: ৳${price}${orig > price ? ` (Regular ৳${orig})` : ''}
Category: ${product.category || 'general'}
Description: ${String(product.descriptionBn || product.description || '').slice(0, 320)}
Product URL: ${productUrl}
Requirements:
- viralHook: Short punchy 1-line curiosity/FOMO hook in uppercase or bold style (under 70 chars)
- title: Catchy post headline with emoji
- caption: Persuasive social post copy with bullet highlights, 64-district Cash on Delivery (১ টাকাও অগ্রিম ছাড়া প্রোডাক্ট হাতে পেয়ে চেক করে পেমেন্ট), and clear CTA link
- hashtags: 8 to 10 high-reach viral Bangladesh hashtags tailored to this product & ${platform} (each starting with #).`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          viralHook: { type: Type.STRING },
          title: { type: Type.STRING },
          caption: { type: Type.STRING },
          hashtags: { type: Type.ARRAY, items: { type: Type.STRING } }
        },
        required: ['viralHook', 'title', 'caption', 'hashtags']
      }
    }
  });
  const parsed = JSON.parse(response.text || '{}');
  return {
    viralHook: String(parsed.viralHook || (orig > price ? `FLASH OFFER — SAVE ৳${orig - price}!` : `VIRAL TRENDING BD DEAL`)),
    title: String(parsed.title || title),
    caption: String(parsed.caption || `${title} — Only ৳${price}! Order now: ${productUrl}`),
    hashtags: Array.isArray(parsed.hashtags) && parsed.hashtags.length > 0
      ? parsed.hashtags.map((h: any) => String(h).replace(/^#*/, '#'))
      : ['#BuyOneBD', '#ViralBD', '#CashOnDeliveryBD', '#BangladeshShopping', `#${platform}BD`, '#DhakaDeals'],
    productUrl
  };
}

app.post('/api/ai/social-caption', requireAdminAuth, async (req, res) => {
  try {
    const { product, platform = 'facebook', lang = 'bn', storeName = 'BuyOne BD', originUrl } = req.body || {};
    if (!product) return res.status(400).json({ success: false, error: 'Product is required' });
    const resolvedOrigin = originUrl || resolvePublicOrigin(req);
    const generated = await generateSocialCaptionWithGemini(product, platform, lang === 'en' ? 'en' : 'bn', storeName, resolvedOrigin);
    return res.json({ success: true, ...generated });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Social caption generation failed' });
  }
});

// Helper to push a single post OR multi-platform batch to n8n Master Automation Webhook
async function pushBatchToN8nWebhook(
  posts: any[],
  n8nCfg: any,
  originUrl: string,
  storeName: string,
  channelsCfg?: any
): Promise<{ ok: boolean; status?: number; message: string }> {
  const url = String(n8nCfg?.masterWebhookUrl || '').trim();
  if (!url || !/^https?:\/\//i.test(url)) {
    return { ok: false, message: 'No n8n Master Webhook URL configured.' };
  }
  try {
    await assertSafeExternalUrl(url);
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(n8nCfg?.webhookSecret ? { 'x-buyonebd-secret': String(n8nCfg.webhookSecret) } : {})
      },
      body: JSON.stringify({
        event: 'buyonebd_viral_social_autopilot',
        storeName,
        originUrl,
        callbackUrl: `${originUrl}/api/n8n/callback`,
        secret: n8nCfg?.webhookSecret || '',
        triggeredAt: new Date().toISOString(),
        channelTargets: channelsCfg || {},
        count: posts.length,
        posts: posts.map((rawPost) => {
          const p = normalizeSocialPostMediaUrls(rawPost, originUrl);
          return {
            postId: p.id,
            platform: p.platform,
            productId: p.productId || '',
            productTitle: p.productTitle || p.title,
            title: p.title,
            viralHook: p.viralHook || '',
            caption: p.caption,
            hashtags: p.hashtags || [],
            hashtagsString: Array.isArray(p.hashtags) ? p.hashtags.join(' ') : '',
            fullMessage: `${p.title ? `${p.title}\n\n` : ''}${p.caption || ''}${
              Array.isArray(p.hashtags) && p.hashtags.length > 0 ? `\n\n${p.hashtags.join(' ')}` : ''
            }${p.productUrl ? `\n\n🛒 অর্ডার লিংক / Order Now: ${p.productUrl}` : ''}`.trim(),
            productUrl: p.productUrl || '',
            imageUrl: p.bannerUrl || p.imageUrl || '',
            rawImageUrl: p.imageUrl || '',
            bannerUrl: p.bannerUrl || p.imageUrl || '',
            verticalBannerUrl: p.verticalBannerUrl || p.bannerUrl || p.imageUrl || '',
            videoUrl: p.videoUrl || '',
            mediaType: p.mediaType || (p.videoUrl ? 'video' : p.bannerUrl ? 'banner' : 'image'),
            scheduledAt: p.scheduledAt
          };
        })
      })
    });
    const txt = await resp.text().catch(() => '');
    if (!resp.ok) {
      return { ok: false, status: resp.status, message: `n8n HTTP ${resp.status}: ${txt.slice(0, 120)}` };
    }
    return { ok: true, status: resp.status, message: `n8n HTTP ${resp.status} OK (${posts.length} posts pushed)` };
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Failed to reach n8n Webhook URL' };
  }
}

// Extract Facebook page slug/ID from URLs like https://www.facebook.com/buyonebdscom
function extractFacebookTargetId(rawIdOrUrl?: string, fallbackPageUrl?: string): string {
  const candidates = [String(rawIdOrUrl || '').trim(), String(fallbackPageUrl || '').trim()].filter(Boolean);
  for (const val of candidates) {
    if (/^\d+$/.test(val)) return val;
    const cleaned = val.replace(/^@/, '').trim();
    if (/^https?:\/\//i.test(cleaned) || /facebook\.com|fb\.com/i.test(cleaned)) {
      try {
        const u = new URL(/^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`);
        const idParam = u.searchParams.get('id');
        if (idParam && /^\d+$/.test(idParam)) return idParam;
        const segs = u.pathname.split('/').map((s) => s.trim()).filter(Boolean);
        if (segs.length > 0 && !['share', 'sharer', 'pages', 'watch', 'reel'].includes(segs[0].toLowerCase())) {
          return segs[0];
        }
        if (segs[0]?.toLowerCase() === 'pages' && segs[2]) return segs[2];
      } catch {}
    }
    return cleaned;
  }
  return '';
}

async function resolveFacebookNumericPageId(target: string, token: string): Promise<string> {
  if (!target || /^\d+$/.test(target) || !token) return target;
  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(target)}?fields=id,name&access_token=${encodeURIComponent(token)}`
    );
    const json: any = await res.json().catch(() => ({}));
    if (res.ok && json?.id) return String(json.id);
  } catch {}
  return target;
}

function normalizeBdMobileNumber(raw?: string): { valid: boolean; local: string; wa: string } {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  let local = '';
  if (/^8801[3-9]\d{8}$/.test(digits)) local = digits.slice(2);
  else if (/^01[3-9]\d{8}$/.test(digits)) local = digits;
  else if (/^1[3-9]\d{8}$/.test(digits)) local = `0${digits}`;
  if (!/^01[3-9]\d{8}$/.test(local)) {
    return { valid: false, local: '', wa: '' };
  }
  return { valid: true, local, wa: `88${local}` };
}

function extractStoreCustomerWaContacts(saved: any): any[] {
  const byWa = new Map<string, any>();
  const addContact = (name: string, phoneRaw: string, kind: string, district = '', sourceLabel = '') => {
    const norm = normalizeBdMobileNumber(phoneRaw);
    if (!norm.valid) return;
    const prev = byWa.get(norm.wa);
    if (prev) {
      if (!prev.district && district) prev.district = district;
      return;
    }
    byWa.set(norm.wa, {
      id: `cust-${norm.wa}`,
      name: String(name || 'Valued Buyer').trim() || 'Valued Buyer',
      phone: norm.local,
      waNumber: norm.wa,
      district: String(district || '').trim(),
      kind,
      sourceLabel: sourceLabel || kind,
      optOut: false,
      createdAt: new Date().toISOString()
    });
  };

  for (const o of Array.isArray(saved?.orders) ? saved.orders : []) {
    addContact(o?.customer?.name, o?.customer?.phone, 'customer', o?.customer?.district, 'Store Order');
  }
  for (const c of Array.isArray(saved?.customerAccounts) ? saved.customerAccounts : []) {
    addContact(c?.name, c?.phone, 'customer', c?.district, 'Customer Account');
  }
  for (const r of Array.isArray(saved?.resellers) ? saved.resellers : []) {
    addContact(r?.name, r?.phone, 'reseller', r?.district, 'Reseller Partner');
  }
  for (const w of Array.isArray(saved?.wholesalers) ? saved.wholesalers : []) {
    addContact(w?.companyName || w?.name, w?.phone, 'wholesaler', w?.district, 'Wholesale Partner');
  }
  for (const a of Array.isArray(saved?.affiliates) ? saved.affiliates : []) {
    addContact(a?.name, a?.phone, 'customer', a?.district, 'Affiliate Partner');
  }
  for (const q of Array.isArray(saved?.chatInquiries) ? saved.chatInquiries : []) {
    addContact(q?.name, q?.phone, 'inquiry', '', 'Chat Inquiry');
  }
  for (const cart of Array.isArray(saved?.abandonedCarts) ? saved.abandonedCarts : []) {
    addContact(cart?.customerName, cart?.customerPhone, 'customer', cart?.district, 'Checkout Cart');
  }
  for (const pa of Array.isArray(saved?.priceAlerts) ? saved.priceAlerts : []) {
    addContact('Price Alert Buyer', pa?.phone, 'customer', '', 'Price Drop Alert');
  }
  for (const wl of Array.isArray(saved?.waitlist) ? saved.waitlist : []) {
    addContact('Waitlist Buyer', wl?.phone, 'customer', '', 'Restock Waitlist');
  }
  for (const wm of Array.isArray(saved?.whatsappMessages) ? saved.whatsappMessages : []) {
    addContact(wm?.contactName, wm?.phone, wm?.contactType || 'customer', '', 'WhatsApp Thread');
  }

  return Array.from(byWa.values());
}

// Dispatch a single social post to Webhook, n8n, Facebook Graph API, Instagram Graph API, or Telegram Bot API
async function dispatchSocialPostItem(
  post: any,
  channelCfg: any,
  n8nCfg?: any,
  originUrl = 'https://m.buyonebd.com',
  storeName = 'BuyOne BD'
): Promise<{ ok: boolean; error?: string; externalPostId?: string; dispatchLog?: string }> {
  const preferredImage = post.bannerUrl || post.imageUrl || '';
  const fbPageUrl = channelCfg?.pageUrl || (String(channelCfg?.pageOrChannelId || '').includes('facebook.com') ? channelCfg.pageOrChannelId : 'https://www.facebook.com/buyonebdscom');
  const fullMessage = `${post.title ? `${post.title}\n\n` : ''}${post.caption || ''}${
    Array.isArray(post.hashtags) && post.hashtags.length > 0 ? `\n\n${post.hashtags.join(' ')}` : ''
  }${post.productUrl ? `\n\n🛒 অর্ডার লিংক / Order Now: ${post.productUrl}` : ''}${
    post.platform === 'facebook' && fbPageUrl ? `\n📘 Page: ${fbPageUrl}` : ''
  }`.trim();

  // 1. Channel-specific Webhook (Make / Zapier / n8n / Custom Server)
  if (channelCfg?.webhookUrl && /^https?:\/\//i.test(channelCfg.webhookUrl)) {
    try {
      await assertSafeExternalUrl(channelCfg.webhookUrl);
      const resp = await fetch(channelCfg.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(channelCfg.accessToken ? { Authorization: `Bearer ${channelCfg.accessToken}` } : {})
        },
        body: JSON.stringify({
          postId: post.id,
          platform: post.platform,
          pageOrChannelId: channelCfg.pageOrChannelId || '',
          pageUrl: channelCfg.pageUrl || fbPageUrl,
          title: post.title,
          viralHook: post.viralHook || '',
          caption: fullMessage,
          imageUrl: preferredImage,
          rawImageUrl: post.imageUrl || '',
          bannerUrl: post.bannerUrl || preferredImage,
          verticalBannerUrl: post.verticalBannerUrl || preferredImage,
          videoUrl: post.videoUrl || '',
          mediaType: post.mediaType || (post.videoUrl ? 'video' : post.bannerUrl ? 'banner' : 'image'),
          productUrl: post.productUrl,
          hashtags: post.hashtags || [],
          callbackUrl: `${originUrl}/api/n8n/callback`,
          publishedAt: new Date().toISOString()
        })
      });
      const respText = await resp.text().catch(() => '');
      if (!resp.ok) {
        return {
          ok: false,
          error: `Webhook HTTP ${resp.status}`,
          dispatchLog: `Webhook HTTP ${resp.status}: ${respText.slice(0, 120)}`
        };
      }
      let extId = '';
      try {
        const parsed = JSON.parse(respText);
        extId = String(parsed?.id || parsed?.post_id || '');
      } catch {}
      return {
        ok: true,
        externalPostId: extId || undefined,
        dispatchLog: `Webhook HTTP ${resp.status} OK`
      };
    } catch (err: any) {
      return {
        ok: false,
        error: err?.message || 'Webhook dispatch failed',
        dispatchLog: err?.message || 'Webhook error'
      };
    }
  }

  // 2. Direct Facebook Page Graph API v21.0 (Supports URL/Slug Resolution + AI Video Reel OR Promo Banner PNG/Photo)
  if (post.platform === 'facebook' && (channelCfg?.pageOrChannelId || channelCfg?.pageUrl) && channelCfg?.accessToken) {
    try {
      const token = String(channelCfg.accessToken).trim();
      const rawTarget = extractFacebookTargetId(channelCfg.pageOrChannelId, channelCfg.pageUrl || 'https://www.facebook.com/buyonebdscom');
      const resolvedPageId = await resolveFacebookNumericPageId(rawTarget, token);
      const pageId = encodeURIComponent(resolvedPageId);
      const hasVideo = Boolean(post.videoUrl && /^https?:\/\//i.test(post.videoUrl) && !post.videoUrl.includes('localhost'));
      const hasImage = Boolean(preferredImage && /^https?:\/\//i.test(preferredImage) && !preferredImage.includes('localhost'));
      const endpoint = hasVideo
        ? `https://graph.facebook.com/v21.0/${pageId}/videos`
        : hasImage
        ? `https://graph.facebook.com/v21.0/${pageId}/photos`
        : `https://graph.facebook.com/v21.0/${pageId}/feed`;
      const payload = hasVideo
        ? { file_url: post.videoUrl, description: fullMessage, title: post.title, access_token: token }
        : hasImage
        ? { url: preferredImage, caption: fullMessage, access_token: token }
        : { message: fullMessage, link: post.productUrl || undefined, access_token: token };
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json: any = await resp.json().catch(() => ({}));
      if (!resp.ok || json?.error) {
        const msg = json?.error?.message || `Facebook Graph HTTP ${resp.status}`;
        return { ok: false, error: msg, dispatchLog: `FB Graph Error: ${msg}` };
      }
      return {
        ok: true,
        externalPostId: String(json?.post_id || json?.id || ''),
        dispatchLog: `Published ${hasVideo ? 'Reel Video' : hasImage ? 'Banner' : 'Post'} to Facebook Page (${rawTarget}: ${json?.post_id || json?.id || 'OK'})`
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'FB Graph error', dispatchLog: err?.message || 'FB Graph error' };
    }
  }

  // 3. Direct Instagram Graph API v21.0 (Supports Reels MP4 Video OR Promo Banner PNG)
  if (post.platform === 'instagram' && channelCfg?.pageOrChannelId && channelCfg?.accessToken) {
    try {
      const igId = encodeURIComponent(String(channelCfg.pageOrChannelId).trim());
      const token = String(channelCfg.accessToken).trim();
      const hasPublicVideo = Boolean(post.videoUrl && /^https:\/\//i.test(post.videoUrl));
      const hasPublicImage = Boolean(preferredImage && /^https:\/\//i.test(preferredImage));
      if (!hasPublicVideo && !hasPublicImage) {
        return { ok: false, error: 'Instagram Graph API requires a public HTTPS image or video URL.', dispatchLog: 'Missing HTTPS media URL' };
      }
      const mediaPayload = hasPublicVideo
        ? { media_type: 'REELS', video_url: post.videoUrl, caption: fullMessage, access_token: token }
        : { image_url: preferredImage, caption: fullMessage, access_token: token };
      const createRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mediaPayload)
      });
      const createJson: any = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !createJson?.id) {
        const msg = createJson?.error?.message || `IG Media HTTP ${createRes.status}`;
        return { ok: false, error: msg, dispatchLog: `IG Create Error: ${msg}` };
      }
      const pubRes = await fetch(`https://graph.facebook.com/v21.0/${igId}/media_publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creation_id: createJson.id, access_token: token })
      });
      const pubJson: any = await pubRes.json().catch(() => ({}));
      if (!pubRes.ok || pubJson?.error) {
        const msg = pubJson?.error?.message || `IG Publish HTTP ${pubRes.status}`;
        return { ok: false, error: msg, dispatchLog: `IG Publish Error: ${msg}` };
      }
      return {
        ok: true,
        externalPostId: String(pubJson?.id || createJson.id),
        dispatchLog: `Published to Instagram (${pubJson?.id || 'OK'})`
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'IG Graph error', dispatchLog: err?.message || 'IG Graph error' };
    }
  }

  // 4. Direct Telegram Bot API (Supports Promo Video Reel sendVideo OR Promo Banner sendPhoto)
  if (post.platform === 'telegram' && channelCfg?.pageOrChannelId && channelCfg?.accessToken) {
    try {
      const botToken = String(channelCfg.accessToken).trim();
      const chatId = String(channelCfg.pageOrChannelId).trim();
      const hasVideo = Boolean(post.videoUrl && /^https?:\/\//i.test(post.videoUrl) && !post.videoUrl.includes('localhost'));
      const hasImage = Boolean(preferredImage && /^https?:\/\//i.test(preferredImage) && !preferredImage.includes('localhost'));
      const tgText = fullMessage.slice(0, hasVideo || hasImage ? 1000 : 4000);
      const replyMarkup =
        post.productUrl && /^https?:\/\//i.test(post.productUrl)
          ? { inline_keyboard: [[{ text: '🛒 Order Now (64-District COD)', url: post.productUrl }]] }
          : undefined;
      const endpoint = hasVideo
        ? `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendVideo`
        : hasImage
        ? `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendPhoto`
        : `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
      const payload = hasVideo
        ? { chat_id: chatId, video: post.videoUrl, caption: tgText, reply_markup: replyMarkup }
        : hasImage
        ? { chat_id: chatId, photo: preferredImage, caption: tgText, reply_markup: replyMarkup }
        : { chat_id: chatId, text: tgText, reply_markup: replyMarkup };

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const json: any = await resp.json().catch(() => ({}));
      if (!resp.ok || !json?.ok) {
        const msg = json?.description || `Telegram Bot HTTP ${resp.status}`;
        return { ok: false, error: msg, dispatchLog: `Telegram Error: ${msg}` };
      }
      const msgId = json?.result?.message_id ? `tg-${json.result.message_id}` : '';
      return {
        ok: true,
        externalPostId: msgId || undefined,
        dispatchLog: `Published ${hasVideo ? 'Reel Video' : 'Promo Banner'} to Telegram ${chatId}`
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Telegram Bot error', dispatchLog: err?.message || 'Telegram Bot error' };
    }
  }

  // 5. Fallback to Master n8n Webhook when configured (routes FB / IG / TikTok / YouTube / Telegram via n8n)
  if (n8nCfg?.enabled && n8nCfg?.masterWebhookUrl && /^https?:\/\//i.test(n8nCfg.masterWebhookUrl)) {
    const n8nRes = await pushBatchToN8nWebhook([post], n8nCfg, originUrl, storeName);
    if (n8nRes.ok) {
      return {
        ok: true,
        dispatchLog: `Dispatched to n8n Workflow (${n8nRes.message})`
      };
    }
    return {
      ok: false,
      error: n8nRes.message,
      dispatchLog: `n8n Error: ${n8nRes.message}`
    };
  }

  // 6. Local Queue Publication (Ready in JSON Feed & for 1-click browser share / download)
  return {
    ok: true,
    dispatchLog: 'Published to Local Feed Queue (Connect n8n Webhook, Telegram Bot, or Graph API Token for external auto-push)'
  };
}

app.post('/api/social/test-channel', requireAdminAuth, async (req, res) => {
  try {
    const { platform = 'facebook', config = {} } = req.body || {};
    const saved = loadStoreData() || {};
    const n8nCfg = saved?.settings?.n8nAutomation;
    if (config.webhookUrl && /^https?:\/\//i.test(config.webhookUrl)) {
      await assertSafeExternalUrl(config.webhookUrl);
      const resp = await fetch(config.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(config.accessToken ? { Authorization: `Bearer ${config.accessToken}` } : {})
        },
        body: JSON.stringify({
          type: 'buyonebd_social_ping',
          platform,
          pageOrChannelId: config.pageOrChannelId || '',
          timestamp: new Date().toISOString()
        })
      });
      return res.json({
        success: resp.ok,
        mode: 'webhook',
        status: resp.status,
        message: resp.ok
          ? `Webhook endpoint responded HTTP ${resp.status} OK`
          : `Webhook endpoint returned HTTP ${resp.status}`
      });
    }
    if ((platform === 'facebook' || platform === 'instagram') && (config.pageOrChannelId || config.pageUrl) && config.accessToken) {
      const fields = platform === 'facebook' ? 'id,name' : 'id,username';
      const targetId =
        platform === 'facebook'
          ? extractFacebookTargetId(config.pageOrChannelId, config.pageUrl || 'https://www.facebook.com/buyonebdscom')
          : String(config.pageOrChannelId).trim();
      const resp = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(targetId)}?fields=${fields}&access_token=${encodeURIComponent(String(config.accessToken).trim())}`
      );
      const json: any = await resp.json().catch(() => ({}));
      if (!resp.ok || json?.error) {
        return res.json({
          success: false,
          mode: 'graph_api',
          message: json?.error?.message || `Graph API HTTP ${resp.status}`
        });
      }
      return res.json({
        success: true,
        mode: 'graph_api',
        message: `Connected to ${json.name || json.username || json.id} (ID: ${json.id})`
      });
    }
    if (platform === 'telegram' && config.pageOrChannelId && config.accessToken) {
      const botToken = String(config.accessToken).trim();
      const chatId = String(config.pageOrChannelId).trim();
      const meResp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/getMe`);
      const meJson: any = await meResp.json().catch(() => ({}));
      if (!meResp.ok || !meJson?.ok) {
        return res.json({
          success: false,
          mode: 'telegram_bot',
          message: meJson?.description || `Invalid Telegram Bot Token (HTTP ${meResp.status})`
        });
      }
      const chatResp = await fetch(
        `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getChat?chat_id=${encodeURIComponent(chatId)}`
      );
      const chatJson: any = await chatResp.json().catch(() => ({}));
      if (!chatResp.ok || !chatJson?.ok) {
        return res.json({
          success: false,
          mode: 'telegram_bot',
          message: chatJson?.description || `Bot @${meJson.result?.username} could not access ${chatId}. Add bot as Admin in your channel.`
        });
      }
      return res.json({
        success: true,
        mode: 'telegram_bot',
        message: `Bot @${meJson.result?.username} connected to ${chatJson.result?.title || chatId}`
      });
    }

    const handleOrUrl = String(config.pageOrChannelId || config.pageUrl || config.accountName || '').trim();
    if (handleOrUrl) {
      const hasN8n = Boolean(n8nCfg?.enabled && n8nCfg?.masterWebhookUrl && /^https?:\/\//i.test(n8nCfg.masterWebhookUrl));
      return res.json({
        success: true,
        mode: hasN8n ? 'n8n_ready' : 'queue_ready',
        message: hasN8n
          ? `Ready via Master n8n Webhook + Auto-Scheduler for ${handleOrUrl}`
          : `Ready! Auto-Schedule, JSON Feed & 1-Click Share active for ${handleOrUrl}`
      });
    }

    return res.json({
      success: false,
      message: 'Enter your Page URL or @handle (e.g. @buyonebd) above to activate this channel.'
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Test request failed' });
  }
});

// 1-Click Easy Social Auto-Scheduler Setup across Facebook, Instagram, TikTok, YouTube & Telegram
app.post('/api/social/easy-setup', requireAdminAuth, async (req, res) => {
  try {
    const clean = sanitizeInput(req.body || {});
    const {
      facebookUrl = 'https://www.facebook.com/buyonebdscom',
      instagramHandle = '',
      tiktokHandle = '',
      youtubeHandle = '',
      telegramHandle = '',
      whatsappChannel = '',
      threadsHandle = '',
      pinterestHandle = '',
      xHandle = '',
      linkedinHandle = '',
      universalWebhookUrl = '',
      intervalHours = 6
    } = clean;

    const trimmedWebhook = String(universalWebhookUrl || '').trim();
    if (trimmedWebhook) {
      if (!/^https?:\/\//i.test(trimmedWebhook)) {
        return res.status(400).json({ success: false, error: 'Universal Webhook URL must start with http:// or https://' });
      }
      await assertSafeExternalUrl(trimmedWebhook);
    }

    const saved = loadStoreData() || {};
    const existingCfg = saved?.settings?.socialAutoConfig || {};
    const safeHours = Math.max(1, Math.min(48, Number(intervalHours) || 6));

    const normHandle = (v: string, fallback: string) => {
      const t = String(v || '').trim();
      return t || fallback;
    };

    const nextSocialCfg = {
      facebook: {
        ...(existingCfg.facebook || {}),
        enabled: true,
        autoPostEnabled: true,
        accountName: existingCfg.facebook?.accountName || 'BuyOne BD (buyonebdscom)',
        pageUrl: normHandle(facebookUrl, existingCfg.facebook?.pageUrl || 'https://www.facebook.com/buyonebdscom'),
        pageOrChannelId: normHandle(facebookUrl, existingCfg.facebook?.pageOrChannelId || 'https://www.facebook.com/buyonebdscom'),
        verifyToken: existingCfg.facebook?.verifyToken || 'buyonebd_messenger_verify_2026',
        webhookUrl: trimmedWebhook || existingCfg.facebook?.webhookUrl || '',
        intervalHours: safeHours,
        defaultHashtags: existingCfg.facebook?.defaultHashtags || '#BuyOneBD #buyonebdscom #BangladeshShopping #CashOnDelivery'
      },
      instagram: {
        ...(existingCfg.instagram || {}),
        enabled: true,
        autoPostEnabled: true,
        accountName: normHandle(instagramHandle, existingCfg.instagram?.accountName || '@buyonebd.official'),
        pageOrChannelId: normHandle(instagramHandle, existingCfg.instagram?.pageOrChannelId || '@buyonebd.official'),
        webhookUrl: trimmedWebhook || existingCfg.instagram?.webhookUrl || '',
        intervalHours: safeHours,
        defaultHashtags: existingCfg.instagram?.defaultHashtags || '#BuyOneBD #BDStyle #CashOnDelivery'
      },
      tiktok: {
        ...(existingCfg.tiktok || {}),
        enabled: true,
        autoPostEnabled: true,
        accountName: normHandle(tiktokHandle, existingCfg.tiktok?.accountName || '@buyonebd'),
        pageOrChannelId: normHandle(tiktokHandle, existingCfg.tiktok?.pageOrChannelId || '@buyonebd'),
        webhookUrl: trimmedWebhook || existingCfg.tiktok?.webhookUrl || '',
        intervalHours: safeHours,
        defaultHashtags: existingCfg.tiktok?.defaultHashtags || '#BuyOneBD #TikTokBD #ViralBD'
      },
      youtube: {
        ...(existingCfg.youtube || {}),
        enabled: true,
        autoPostEnabled: true,
        accountName: normHandle(youtubeHandle, existingCfg.youtube?.accountName || '@BuyOneBDShorts'),
        pageOrChannelId: normHandle(youtubeHandle, existingCfg.youtube?.pageOrChannelId || '@BuyOneBDShorts'),
        webhookUrl: trimmedWebhook || existingCfg.youtube?.webhookUrl || '',
        intervalHours: safeHours,
        defaultHashtags: existingCfg.youtube?.defaultHashtags || '#BuyOneBD #ShortsBD #CashOnDelivery'
      },
      telegram: {
        ...(existingCfg.telegram || {}),
        enabled: true,
        autoPostEnabled: true,
        accountName: normHandle(telegramHandle, existingCfg.telegram?.accountName || '@BuyOneBDDeals'),
        pageOrChannelId: normHandle(telegramHandle, existingCfg.telegram?.pageOrChannelId || '@BuyOneBDDeals'),
        webhookUrl: trimmedWebhook || existingCfg.telegram?.webhookUrl || '',
        intervalHours: safeHours,
        defaultHashtags: existingCfg.telegram?.defaultHashtags || '#BuyOneBD #DealsBD #CashOnDelivery'
      },
      whatsapp: {
        ...(existingCfg.whatsapp || {}),
        enabled: true,
        autoPostEnabled: true,
        accountName: normHandle(whatsappChannel, existingCfg.whatsapp?.accountName || 'BuyOne BD WhatsApp Channel'),
        pageOrChannelId: normHandle(whatsappChannel, existingCfg.whatsapp?.pageOrChannelId || saved?.settings?.whatsappNumber || '+8801917942662'),
        webhookUrl: trimmedWebhook || existingCfg.whatsapp?.webhookUrl || '',
        intervalHours: safeHours,
        defaultHashtags: existingCfg.whatsapp?.defaultHashtags || '#BuyOneBD #COD #DhakaDelivery'
      },
      threads: {
        ...(existingCfg.threads || {}),
        enabled: true,
        autoPostEnabled: true,
        accountName: normHandle(threadsHandle, existingCfg.threads?.accountName || '@buyonebd.official'),
        pageOrChannelId: normHandle(threadsHandle, existingCfg.threads?.pageOrChannelId || '@buyonebd.official'),
        webhookUrl: trimmedWebhook || existingCfg.threads?.webhookUrl || '',
        intervalHours: safeHours,
        defaultHashtags: existingCfg.threads?.defaultHashtags || '#BuyOneBD #TrendingBD'
      },
      pinterest: {
        ...(existingCfg.pinterest || {}),
        enabled: true,
        autoPostEnabled: true,
        accountName: normHandle(pinterestHandle, existingCfg.pinterest?.accountName || 'BuyOne BD Catalog'),
        pageOrChannelId: normHandle(pinterestHandle, existingCfg.pinterest?.pageOrChannelId || 'buyonebd'),
        webhookUrl: trimmedWebhook || existingCfg.pinterest?.webhookUrl || '',
        intervalHours: Math.max(safeHours, 12),
        defaultHashtags: existingCfg.pinterest?.defaultHashtags || '#BuyOneBD #BangladeshShopping'
      },
      x: {
        ...(existingCfg.x || {}),
        enabled: true,
        autoPostEnabled: true,
        accountName: normHandle(xHandle, existingCfg.x?.accountName || '@buyonebd'),
        pageOrChannelId: normHandle(xHandle, existingCfg.x?.pageOrChannelId || '@buyonebd'),
        webhookUrl: trimmedWebhook || existingCfg.x?.webhookUrl || '',
        intervalHours: Math.max(safeHours, 12),
        defaultHashtags: existingCfg.x?.defaultHashtags || '#BuyOneBD #FlashSaleBD'
      },
      linkedin: {
        ...(existingCfg.linkedin || {}),
        enabled: true,
        autoPostEnabled: Boolean(linkedinHandle || existingCfg.linkedin?.autoPostEnabled),
        accountName: normHandle(linkedinHandle, existingCfg.linkedin?.accountName || 'BuyOne BD Corporate & Bulk'),
        pageOrChannelId: normHandle(linkedinHandle, existingCfg.linkedin?.pageOrChannelId || 'buyonebd'),
        webhookUrl: trimmedWebhook || existingCfg.linkedin?.webhookUrl || '',
        intervalHours: 24,
        defaultHashtags: existingCfg.linkedin?.defaultHashtags || '#BuyOneBD #CorporateGiftsBD #WholesaleBD'
      }
    };

    saved.settings = {
      ...(saved.settings || {}),
      socialAutoConfig: nextSocialCfg
    };
    if (trimmedWebhook) {
      saved.settings.n8nAutomation = {
        ...(saved.settings.n8nAutomation || {}),
        enabled: true,
        masterWebhookUrl: trimmedWebhook
      };
    }
    saved.storeDataVersion = Date.now();
    saveStoreData(saved);
    broadcastWs({ type: 'cache:purge', dataVersion: saved.storeDataVersion, reason: 'social_easy_setup' });

    return res.json({
      success: true,
      socialAutoConfig: nextSocialCfg,
      message: 'All social channels enabled & configured for instant scheduling and sharing!'
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, error: err?.message || 'Easy setup failed' });
  }
});

app.post('/api/social/run-cycle-now', requireAdminAuth, async (req, res) => {
  try {
    const platformParam =
      typeof req.body?.platform === 'string' && req.body.platform.trim()
        ? req.body.platform.trim().toLowerCase()
        : '';
    const saved = loadStoreData() || {};
    if (req.body?.channelsOverride && typeof req.body.channelsOverride === 'object') {
      saved.settings = {
        ...(saved.settings || {}),
        socialAutoConfig: {
          ...(saved.settings?.socialAutoConfig || {}),
          ...req.body.channelsOverride
        }
      };
    }
    const channels = saved.settings?.socialAutoConfig || {};
    const posts: any[] = Array.isArray(saved.socialPosts) ? [...saved.socialPosts] : [];
    const nowMs = Date.now();
    let dispatchedCount = 0;
    let createdCount = 0;

    for (let i = 0; i < posts.length; i++) {
      if (posts[i]?.status === 'scheduled' && new Date(posts[i].scheduledAt).getTime() <= nowMs) {
        const resDisp = await dispatchSocialPostItem(posts[i], channels[posts[i].platform]);
        posts[i] = {
          ...posts[i],
          status: resDisp.ok ? 'published' : 'failed',
          publishedAt: resDisp.ok ? new Date().toISOString() : posts[i].publishedAt,
          errorNote: resDisp.error || '',
          externalPostId: resDisp.externalPostId || posts[i].externalPostId,
          dispatchLog: resDisp.dispatchLog || posts[i].dispatchLog
        };
        dispatchedCount++;
      }
    }

    const catalog: any[] = getVisibleCatalogProducts(saved).filter((p: any) => (p.stock ?? 0) > 0);
    const platformsToRun = platformParam
      ? [platformParam]
      : ['facebook', 'instagram', 'tiktok', 'youtube', 'telegram', 'whatsapp', 'threads', 'pinterest', 'x', 'linkedin'].filter(
          (pl) => channels[pl]?.enabled && channels[pl]?.autoPostEnabled
        );

    if (catalog.length > 0 && platformsToRun.length > 0) {
      for (const pl of platformsToRun) {
        const ch = channels[pl] || {};
        const pick = catalog[Math.floor(Math.random() * catalog.length)];
        const slug = pick.seo?.slug || pick.id;
        const baseOrigin = (saved.settings?.seoSettings?.canonicalUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
        const productUrl = `${baseOrigin}/?product=${encodeURIComponent(slug)}&utm_source=${pl}&utm_medium=social_auto`;
        let gen = {
          title: pick.titleBn || pick.title,
          caption: `🔥 ${pick.titleBn || pick.title}\n💰 স্পেশাল দাম: মাত্র ৳${pick.price}!\n🚚 সারা বাংলাদেশের ৬৪ জেলায় ক্যাশ অন ডেলিভারি।\n👉 অর্ডার লিংক: ${productUrl}`,
          hashtags: ['#BuyOneBD', '#BangladeshShopping', '#CashOnDelivery', `#${pl}`],
          productUrl
        };
        if (process.env.GEMINI_API_KEY) {
          try {
            gen = await generateSocialCaptionWithGemini(
              pick,
              pl,
              'bn',
              saved.settings?.storeName || 'BuyOne BD',
              baseOrigin
            );
          } catch {}
        }
        const newPost: any = {
          id: `soc-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
          platform: pl,
          productId: pick.id,
          productTitle: pick.title,
          title: gen.title,
          caption: gen.caption,
          hashtags: gen.hashtags,
          productUrl: gen.productUrl,
          imageUrl: pick.images?.[0] || '',
          scheduledAt: new Date().toISOString(),
          status: 'scheduled',
          autoGenerated: true,
          createdAt: new Date().toISOString()
        };
        const disp = await dispatchSocialPostItem(newPost, ch);
        newPost.status = disp.ok ? 'published' : 'failed';
        newPost.publishedAt = disp.ok ? new Date().toISOString() : undefined;
        newPost.errorNote = disp.error || '';
        newPost.externalPostId = disp.externalPostId || '';
        newPost.dispatchLog = disp.dispatchLog || '';
        posts.unshift(newPost);
        if (saved.settings?.socialAutoConfig?.[pl]) {
          saved.settings.socialAutoConfig[pl].lastAutoPostedAt = new Date().toISOString();
        }
        dispatchedCount++;
        createdCount++;
      }
    }

    saved.socialPosts = posts.slice(0, 300);
    saveStoreData(saved);
    broadcastWs({ type: 'social:sync', socialPosts: saved.socialPosts });
    return res.json({ success: true, dispatchedCount, createdCount, socialPosts: saved.socialPosts });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Auto-poster cycle failed' });
  }
});

app.post('/api/social/dispatch-now', requireAdminAuth, async (req, res) => {
  const { postId, post: incomingPost, channelConfig } = req.body || {};
  const saved = loadStoreData() || {};
  const posts: any[] = Array.isArray(saved.socialPosts) ? [...saved.socialPosts] : [];
  let target = posts.find((p) => p.id === postId);
  if (!target && incomingPost && incomingPost.id === postId) {
    target = incomingPost;
    posts.unshift(target);
  }
  if (!target) return res.status(404).json({ success: false, error: 'Scheduled post not found' });

  const chCfg = channelConfig || saved?.settings?.socialAutoConfig?.[target.platform];
  const n8nCfg = saved?.settings?.n8nAutomation;
  const originUrl = resolvePublicOrigin(req, saved);
  const storeName = saved?.settings?.storeName || 'BuyOne BD';
  const result = await dispatchSocialPostItem(target, chCfg, n8nCfg, originUrl, storeName);
  const nowIso = new Date().toISOString();
  saved.socialPosts = posts.map((p) =>
    p.id === postId
      ? {
          ...p,
          status: result.ok ? 'published' : 'failed',
          publishedAt: result.ok ? nowIso : p.publishedAt,
          errorNote: result.error || '',
          externalPostId: result.externalPostId || p.externalPostId,
          dispatchLog: result.dispatchLog || p.dispatchLog
        }
      : p
  );
  saveStoreData(saved);
  broadcastWs({ type: 'social:sync', socialPosts: saved.socialPosts });
  return res.json({ success: result.ok, error: result.error, dispatchLog: result.dispatchLog, socialPosts: saved.socialPosts });
});

// Turnkey Importable n8n Workflow JSON Generator
function buildN8nWorkflowTemplate(originUrl: string, storeName: string, n8nCfg: any) {
  const secret = String(n8nCfg?.webhookSecret || 'buyonebd-n8n-secret');
  const cronHours = Math.max(1, Number(n8nCfg?.autoPushCronHours || 4));
  return {
    name: `${storeName} - Full 5-Channel Viral Social Auto-Poster (FB, IG, TikTok, YT Shorts, Telegram)`,
    nodes: [
      {
        parameters: {
          httpMethod: 'POST',
          path: 'buyonebd-social-autopost',
          responseMode: 'onReceived',
          options: {}
        },
        id: 'node-webhook-trigger',
        name: '1a. Instant BuyOne BD Webhook',
        type: 'n8n-nodes-base.webhook',
        typeVersion: 2,
        position: [180, 220]
      },
      {
        parameters: {
          rule: {
            interval: [{ field: 'hours', hoursInterval: cronHours }]
          }
        },
        id: 'node-schedule-trigger',
        name: `1b. Auto-Poll Every ${cronHours}h`,
        type: 'n8n-nodes-base.scheduleTrigger',
        typeVersion: 1.2,
        position: [180, 440]
      },
      {
        parameters: {
          url: `${originUrl}/api/feeds/social-queue.json?status=scheduled`,
          options: {}
        },
        id: 'node-fetch-queue',
        name: '2. Fetch Viral Queue + Banners + Videos',
        type: 'n8n-nodes-base.httpRequest',
        typeVersion: 4.2,
        position: [440, 440]
      },
      {
        parameters: {
          jsCode: `const incoming = $input.all().map(i => i.json);\nconst out = [];\nfor (const item of incoming) {\n  const list = Array.isArray(item.body?.posts) ? item.body.posts : Array.isArray(item.posts) ? item.posts : Array.isArray(item.items) ? item.items : [item];\n  for (const p of list) {\n    if (p && (p.platform || p.title)) out.push({ json: p });\n  }\n}\nreturn out;`
        },
        id: 'node-split-posts',
        name: '3. Normalize Multi-Channel Viral Posts',
        type: 'n8n-nodes-base.code',
        typeVersion: 2,
        position: [700, 320]
      },
      {
        parameters: {
          rules: {
            values: [
              { conditions: { options: { caseSensitive: false }, conditions: [{ leftValue: '={{ $json.platform }}', rightValue: 'facebook', operator: { type: 'string', operation: 'equals' } }] }, renameOutput: true, outputKey: 'Facebook' },
              { conditions: { options: { caseSensitive: false }, conditions: [{ leftValue: '={{ $json.platform }}', rightValue: 'instagram', operator: { type: 'string', operation: 'equals' } }] }, renameOutput: true, outputKey: 'Instagram' },
              { conditions: { options: { caseSensitive: false }, conditions: [{ leftValue: '={{ $json.platform }}', rightValue: 'tiktok', operator: { type: 'string', operation: 'equals' } }] }, renameOutput: true, outputKey: 'TikTok' },
              { conditions: { options: { caseSensitive: false }, conditions: [{ leftValue: '={{ $json.platform }}', rightValue: 'youtube', operator: { type: 'string', operation: 'equals' } }] }, renameOutput: true, outputKey: 'YouTube' },
              { conditions: { options: { caseSensitive: false }, conditions: [{ leftValue: '={{ $json.platform }}', rightValue: 'telegram', operator: { type: 'string', operation: 'equals' } }] }, renameOutput: true, outputKey: 'Telegram' }
            ]
          }
        },
        id: 'node-switch-platform',
        name: '4. Route Platform',
        type: 'n8n-nodes-base.switch',
        typeVersion: 3.2,
        position: [960, 320]
      },
      {
        parameters: {
          method: 'POST',
          url: '=https://graph.facebook.com/v21.0/YOUR_FB_PAGE_ID/{{ $json.videoUrl ? "videos" : "photos" }}',
          sendBody: true,
          specifyBody: 'json',
          jsonBody: '={{ JSON.stringify({ url: $json.bannerUrl || $json.imageUrl, file_url: $json.videoUrl || undefined, caption: $json.fullMessage || ($json.title + "\\n\\n" + $json.caption + "\\n\\n" + $json.hashtagsString), description: $json.fullMessage, access_token: "YOUR_META_PAGE_TOKEN" }) }}',
          options: {}
        },
        id: 'node-facebook-post',
        name: '5a. Auto-Post Facebook Banner/Reel',
        type: 'n8n-nodes-base.httpRequest',
        typeVersion: 4.2,
        position: [1260, 60]
      },
      {
        parameters: {
          method: 'POST',
          url: 'https://graph.facebook.com/v21.0/YOUR_IG_BUSINESS_ID/media',
          sendBody: true,
          specifyBody: 'json',
          jsonBody: '={{ JSON.stringify({ image_url: $json.videoUrl ? undefined : ($json.bannerUrl || $json.imageUrl), video_url: $json.videoUrl || undefined, media_type: $json.videoUrl ? "REELS" : undefined, caption: $json.fullMessage || ($json.title + "\\n\\n" + $json.caption + "\\n\\n" + $json.hashtagsString), access_token: "YOUR_META_PAGE_TOKEN" }) }}',
          options: {}
        },
        id: 'node-instagram-post',
        name: '5b. Auto-Post Instagram Reel/Banner',
        type: 'n8n-nodes-base.httpRequest',
        typeVersion: 4.2,
        position: [1260, 210]
      },
      {
        parameters: {
          method: 'POST',
          url: 'https://open.tiktokapis.com/v2/post/publish/video/init/',
          sendHeaders: true,
          headerParameters: {
            parameters: [{ name: 'Authorization', value: 'Bearer YOUR_TIKTOK_ACCESS_TOKEN' }]
          },
          sendBody: true,
          specifyBody: 'json',
          jsonBody: '={{ JSON.stringify({ post_info: { title: ($json.title + " " + $json.hashtagsString).slice(0, 150), privacy_level: "PUBLIC_TO_EVERYONE" }, source_info: { source: "PULL_FROM_URL", video_url: $json.videoUrl } }) }}',
          options: {}
        },
        id: 'node-tiktok-post',
        name: '5c. Auto-Post TikTok Viral Video',
        type: 'n8n-nodes-base.httpRequest',
        typeVersion: 4.2,
        position: [1260, 350]
      },
      {
        parameters: {
          method: 'POST',
          url: 'https://hook.make.com/OPTIONAL_YOUTUBE_UPLOAD_OR_OAUTH_NODE',
          sendBody: true,
          specifyBody: 'json',
          jsonBody: '={{ JSON.stringify({ title: $json.title, description: $json.fullMessage, hashtags: $json.hashtags, videoUrl: $json.videoUrl, coverUrl: $json.verticalBannerUrl, productUrl: $json.productUrl }) }}',
          options: {}
        },
        id: 'node-youtube-post',
        name: '5d. Auto-Post YouTube Shorts',
        type: 'n8n-nodes-base.httpRequest',
        typeVersion: 4.2,
        position: [1260, 490]
      },
      {
        parameters: {
          method: 'POST',
          url: '=https://api.telegram.org/botYOUR_TELEGRAM_BOT_TOKEN/{{ $json.videoUrl ? "sendVideo" : "sendPhoto" }}',
          sendBody: true,
          specifyBody: 'json',
          jsonBody: '={{ JSON.stringify({ chat_id: "@YOUR_CHANNEL", video: $json.videoUrl || undefined, photo: $json.videoUrl ? undefined : ($json.bannerUrl || $json.imageUrl), caption: ($json.fullMessage || $json.caption).slice(0, 1000) }) }}',
          options: {}
        },
        id: 'node-telegram-post',
        name: '5e. Auto-Post Telegram Channel',
        type: 'n8n-nodes-base.httpRequest',
        typeVersion: 4.2,
        position: [1260, 640]
      },
      {
        parameters: {
          method: 'POST',
          url: `${originUrl}/api/n8n/callback`,
          sendBody: true,
          specifyBody: 'json',
          jsonBody: `={{ JSON.stringify({ secret: "${secret}", postId: $json.postId || $json.id, platform: $json.platform, status: "published", externalPostId: $json.id || $json.post_id || "n8n-ok" }) }}`,
          options: {}
        },
        id: 'node-callback-sync',
        name: '6. Sync Status Back to BuyOne BD',
        type: 'n8n-nodes-base.httpRequest',
        typeVersion: 4.2,
        position: [1580, 320]
      }
    ],
    connections: {
      '1a. Instant BuyOne BD Webhook': { main: [[{ node: '3. Normalize Multi-Channel Viral Posts', type: 'main', index: 0 }]] },
      '1b. Auto-Poll Every 4h': { main: [[{ node: '2. Fetch Viral Queue + Banners + Videos', type: 'main', index: 0 }]] },
      '2. Fetch Viral Queue + Banners + Videos': { main: [[{ node: '3. Normalize Multi-Channel Viral Posts', type: 'main', index: 0 }]] },
      '3. Normalize Multi-Channel Viral Posts': { main: [[{ node: '4. Route Platform', type: 'main', index: 0 }]] },
      '4. Route Platform': {
        main: [
          [{ node: '5a. Auto-Post Facebook Banner/Reel', type: 'main', index: 0 }],
          [{ node: '5b. Auto-Post Instagram Reel/Banner', type: 'main', index: 0 }],
          [{ node: '5c. Auto-Post TikTok Viral Video', type: 'main', index: 0 }],
          [{ node: '5d. Auto-Post YouTube Shorts', type: 'main', index: 0 }],
          [{ node: '5e. Auto-Post Telegram Channel', type: 'main', index: 0 }]
        ]
      },
      '5a. Auto-Post Facebook Banner/Reel': { main: [[{ node: '6. Sync Status Back to BuyOne BD', type: 'main', index: 0 }]] },
      '5b. Auto-Post Instagram Reel/Banner': { main: [[{ node: '6. Sync Status Back to BuyOne BD', type: 'main', index: 0 }]] },
      '5c. Auto-Post TikTok Viral Video': { main: [[{ node: '6. Sync Status Back to BuyOne BD', type: 'main', index: 0 }]] },
      '5d. Auto-Post YouTube Shorts': { main: [[{ node: '6. Sync Status Back to BuyOne BD', type: 'main', index: 0 }]] },
      '5e. Auto-Post Telegram Channel': { main: [[{ node: '6. Sync Status Back to BuyOne BD', type: 'main', index: 0 }]] }
    },
    active: false,
    settings: { executionOrder: 'v1' }
  };
}

app.get('/api/n8n/workflow.json', requireAdminAuth, (req, res) => {
  const saved = loadStoreData() || {};
  const originUrl = resolvePublicOrigin(req, saved);
  const storeName = saved?.settings?.storeName || 'BuyOne BD';
  const workflow = buildN8nWorkflowTemplate(originUrl, storeName, saved?.settings?.n8nAutomation || {});
  if (req.query?.download === '1' || req.query?.download === 'true') {
    res.setHeader('Content-Disposition', 'attachment; filename="buyonebd-n8n-social-autopilot.json"');
  }
  return res.json(workflow);
});

app.post('/api/n8n/test', requireAdminAuth, async (req, res) => {
  try {
    const saved = loadStoreData() || {};
    const originUrl = resolvePublicOrigin(req, saved);
    const storeName = saved?.settings?.storeName || 'BuyOne BD';
    const n8nCfg = { ...(saved?.settings?.n8nAutomation || {}), ...(req.body?.n8nAutomation || {}) };
    if (!n8nCfg.masterWebhookUrl || !/^https?:\/\//i.test(n8nCfg.masterWebhookUrl)) {
      return res.json({ success: false, message: 'Enter a valid n8n Webhook URL (https://.../webhook/...)' });
    }
    const sampleProd = getVisibleCatalogProducts(saved)[0] || (Array.isArray(saved.products) ? saved.products[0] : null);
    const testResult = await pushBatchToN8nWebhook(
      [
        {
          id: `n8n-test-${Date.now()}`,
          platform: 'facebook',
          productId: sampleProd?.id || 'test-prod',
          productTitle: sampleProd?.title || 'BuyOne BD Viral Test',
          title: `TEST PING: ${sampleProd?.titleBn || sampleProd?.title || storeName}`,
          viralHook: 'LIVE N8N CONNECTION VERIFIED',
          caption: `n8n Full Social Automation Ping from ${storeName} at ${new Date().toISOString()}`,
          hashtags: ['#BuyOneBD', '#n8nAutomation', '#CashOnDeliveryBD'],
          productUrl: `${originUrl}/`,
          imageUrl: sampleProd?.images?.[0] || `${originUrl}/favicon.ico`,
          bannerUrl: sampleProd?.images?.[0] || `${originUrl}/favicon.ico`,
          verticalBannerUrl: sampleProd?.images?.[0] || `${originUrl}/favicon.ico`,
          videoUrl: '',
          mediaType: 'banner',
          scheduledAt: new Date().toISOString()
        }
      ],
      n8nCfg,
      originUrl,
      storeName,
      saved?.settings?.socialAutoConfig
    );
    return res.json({ success: testResult.ok, message: testResult.message });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'n8n test failed' });
  }
});

app.post('/api/n8n/callback', (req, res) => {
  try {
    const saved = loadStoreData() || {};
    const configuredSecret = String(saved?.settings?.n8nAutomation?.webhookSecret || '').trim();
    const providedSecret = String(req.headers['x-buyonebd-secret'] || req.body?.secret || '').trim();
    if (configuredSecret && configuredSecret !== providedSecret) {
      return res.status(403).json({ success: false, error: 'Invalid webhook secret.' });
    }
    if (!configuredSecret && !isVerifiedAdminRequest(req)) {
      return res.status(401).json({ success: false, error: 'Webhook secret not configured or missing admin authentication.' });
    }
    const { postId, status = 'published', externalPostId = '', errorNote = '' } = req.body || {};
    const nowIso = new Date().toISOString();
    const posts: any[] = Array.isArray(saved.socialPosts) ? [...saved.socialPosts] : [];
    let updated = false;
    if (postId) {
      saved.socialPosts = posts.map((p) => {
        if (p.id !== postId) return p;
        updated = true;
        return {
          ...p,
          status: status === 'failed' ? 'failed' : 'published',
          publishedAt: status === 'failed' ? p.publishedAt : nowIso,
          externalPostId: externalPostId || p.externalPostId,
          errorNote: errorNote || '',
          n8nDispatchedAt: nowIso,
          dispatchLog: `Synced from n8n (${externalPostId || status})`
        };
      });
    }
    saved.settings = saved.settings || {};
    saved.settings.n8nAutomation = {
      ...(saved.settings.n8nAutomation || {}),
      lastCallbackAt: nowIso,
      lastStatusMessage: postId ? `n8n callback synced post ${postId} (${status})` : `n8n callback received`
    };
    saveStoreData(saved);
    if (updated) {
      broadcastWs({ type: 'social:sync', socialPosts: saved.socialPosts });
    }
    broadcastWs({ type: 'settings:sync', settings: saved.settings });
    return res.json({ success: true, updated, syncedAt: nowIso });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'n8n callback failed' });
  }
});

// 1-Click Full AI Viral Auto-Post Studio (Generates Promo Banner PNG + Reel MP4 Video + Viral Hashtags + Pushes All Social & n8n)
app.post('/api/ai/viral-autopilot-post', requireAdminAuth, async (req, res) => {
  try {
    const saved = loadStoreData() || {};
    const originUrl = resolvePublicOrigin(req, saved);
    const storeName = saved?.settings?.storeName || 'BuyOne BD';
    const visibleCatalog = getVisibleCatalogProducts(saved);
    const inStockCatalog = visibleCatalog.filter((p: any) => Number(p.stock ?? 0) > 0);
    const catalog = inStockCatalog.length > 0 ? inStockCatalog : visibleCatalog;
    const {
      productIds,
      productId,
      allProducts = false,
      forceRegenerate = false,
      platforms = ['facebook', 'instagram', 'tiktok', 'youtube', 'telegram'],
      generateBanner = true,
      generateVideo = true,
      dispatchNow = true,
      pushToN8n = true,
      lang = 'bn',
      n8nOverride
    } = req.body || {};

    const n8nCfg = { ...(saved?.settings?.n8nAutomation || {}), ...(n8nOverride || {}) };
    const requestedIds: string[] = Array.isArray(productIds) && productIds.length > 0 ? productIds : productId ? [productId] : [];
    const targets = allProducts
      ? catalog.slice(0, 50)
      : requestedIds.length > 0
      ? catalog.filter((p: any) => requestedIds.includes(p.id))
      : catalog.slice(0, 1);

    if (targets.length === 0) {
      const anyProd = Array.isArray(saved.products) && saved.products.length > 0 ? [saved.products[0]] : [];
      if (anyProd.length === 0) {
        return res.status(400).json({ success: false, error: 'No own product available to generate viral media.' });
      }
      targets.push(anyProd[0]);
    }

    const activePlatforms: string[] = Array.isArray(platforms) && platforms.length > 0
      ? platforms
      : ['facebook', 'instagram', 'tiktok', 'youtube', 'telegram'];
    const channels = saved?.settings?.socialAutoConfig || {};
    const posts: any[] = Array.isArray(saved.socialPosts) ? [...saved.socialPosts] : [];
    const createdBatch: any[] = [];
    const generatedMediaSummaries: any[] = [];
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    for (let tIdx = 0; tIdx < targets.length; tIdx++) {
      const prod = targets[tIdx];
      let firstViralHook = '';

      // Pre-generate platform captions + viral hashtags first so hook feeds banner
      const genPerPlatform: Record<string, any> = {};
      for (const pl of activePlatforms) {
        const slug = prod.seo?.slug || prod.id;
        const utmUrl = `${originUrl}/?product=${encodeURIComponent(slug)}&utm_source=${encodeURIComponent(pl)}&utm_medium=ai_viral_auto`;
        let gen = {
          viralHook: prod.originalPrice && prod.originalPrice > prod.price
            ? `FLASH OFFER • SAVE ৳${prod.originalPrice - prod.price}`
            : `VIRAL TRENDING BD DEAL`,
          title: `🔥 ${prod.titleBn || prod.title}`,
          caption: `🔥 ${prod.titleBn || prod.title}\n💰 অফার মূল্য: মাত্র ৳${Number(prod.price || 0).toLocaleString()}\n🚚 সারাদেশের ৬৪ জেলায় ১ টাকাও অগ্রিম ছাড়া ক্যাশ অন ডেলিভারি।\n👉 অর্ডার লিংক: ${utmUrl}`,
          hashtags: ['#BuyOneBD', '#buyonebdscom', '#ViralBD', '#CashOnDeliveryBD', '#BangladeshShopping', `#${pl}BD`, '#DhakaDeals', '#FlashSaleBD'],
          productUrl: utmUrl
        };
        // For bulk full-catalog runs > 5 items, call Gemini on first 5 products or when key exists cleanly without blocking timeout
        if (process.env.GEMINI_API_KEY && (targets.length <= 5 || tIdx < 5)) {
          try {
            gen = await generateSocialCaptionWithGemini(prod, pl, lang === 'en' ? 'en' : 'bn', storeName, originUrl);
          } catch {}
        }
        if (!firstViralHook) firstViralHook = gen.viralHook;
        genPerPlatform[pl] = gen;
      }

      // Reuse already-rendered Reel/Banner files on disk for bulk speed unless forceRegenerate is set
      const existingMediaPost = !forceRegenerate
        ? posts.find((p) => p.productId === prod.id && p.bannerUrl && p.videoUrl)
        : null;
      let media: any;
      if (existingMediaPost) {
        media = {
          squareBannerUrl: normalizeGeneratedMediaUrl(existingMediaPost.bannerUrl, originUrl),
          verticalBannerUrl: normalizeGeneratedMediaUrl(existingMediaPost.verticalBannerUrl || existingMediaPost.bannerUrl, originUrl),
          videoUrl: normalizeGeneratedMediaUrl(existingMediaPost.videoUrl, originUrl),
          rawImageUrl: existingMediaPost.imageUrl || prod.images?.[0] || ''
        };
      } else {
        media = await generateViralMediaAssetsForProduct(prod, storeName, originUrl, {
          generateBanner: Boolean(generateBanner),
          generateVideo: Boolean(generateVideo),
          hookHeadline: firstViralHook
        });
      }
      generatedMediaSummaries.push({
        productId: prod.id,
        productTitle: prod.title,
        ...media
      });

      for (let pIdx = 0; pIdx < activePlatforms.length; pIdx++) {
        const pl = activePlatforms[pIdx];
        const gen = genPerPlatform[pl];
        const newPost: any = {
          id: `soc-viral-${nowMs}-${tIdx}-${pIdx}-${Math.floor(10 + Math.random() * 89)}`,
          platform: pl,
          productId: prod.id,
          productTitle: prod.title,
          viralHook: gen.viralHook,
          title: gen.title,
          caption: gen.caption,
          hashtags: gen.hashtags,
          productUrl: gen.productUrl,
          imageUrl: media.rawImageUrl || prod.images?.[0] || '',
          bannerUrl: media.squareBannerUrl,
          verticalBannerUrl: media.verticalBannerUrl,
          videoUrl: media.videoUrl || undefined,
          mediaType: media.videoUrl ? 'video' : generateBanner ? 'banner' : 'image',
          scheduledAt: nowIso,
          status: 'scheduled',
          autoGenerated: true,
          createdAt: nowIso,
          updatedAt: nowIso
        };

        if (dispatchNow) {
          const disp = await dispatchSocialPostItem(newPost, channels[pl], undefined, originUrl, storeName);
          newPost.status = disp.ok ? 'published' : 'failed';
          newPost.publishedAt = disp.ok ? nowIso : undefined;
          newPost.errorNote = disp.error || '';
          newPost.externalPostId = disp.externalPostId || '';
          newPost.dispatchLog = disp.dispatchLog || '';
        }

        posts.unshift(newPost);
        createdBatch.push(newPost);
      }
    }

    let n8nPushResult: { ok: boolean; message: string } | null = null;
    if (pushToN8n && n8nCfg?.enabled && n8nCfg?.masterWebhookUrl) {
      n8nPushResult = await pushBatchToN8nWebhook(createdBatch, n8nCfg, originUrl, storeName, channels);
      if (n8nPushResult.ok) {
        const pushedIds = new Set(createdBatch.map((b) => b.id));
        for (const item of posts) {
          if (pushedIds.has(item.id)) {
            item.n8nDispatchedAt = nowIso;
            item.dispatchLog = `${item.dispatchLog ? `${item.dispatchLog} · ` : ''}Pushed to n8n`;
          }
        }
        saved.settings = saved.settings || {};
        saved.settings.n8nAutomation = {
          ...(saved.settings.n8nAutomation || {}),
          ...n8nCfg,
          lastPushedAt: nowIso,
          lastStatusMessage: n8nPushResult.message
        };
      }
    }

    saved.socialPosts = posts.slice(0, 400);
    saved.autoMarketingLogs = [
      {
        id: `amlog-viral-${nowMs}`,
        trigger: 'manual_sweep',
        summary: `AI Viral Studio generated ${generatedMediaSummaries.length} media kit(s) (Banner + Reel MP4) & scheduled ${createdBatch.length} posts${n8nPushResult?.ok ? ' + Pushed to n8n' : ''}`,
        details: createdBatch.slice(0, 20).map((p) => `${p.platform.toUpperCase()}: ${p.title}`),
        actionsCount: createdBatch.length + (n8nPushResult?.ok ? 1 : 0),
        timestamp: nowIso
      },
      ...(Array.isArray(saved.autoMarketingLogs) ? saved.autoMarketingLogs : [])
    ].slice(0, 60);

    saveStoreData(saved);
    broadcastWs({ type: 'social:sync', socialPosts: saved.socialPosts });
    broadcastWs({ type: 'settings:sync', settings: saved.settings });
    broadcastWs({
      type: 'automarketing:sync',
      autoMarketingLogs: saved.autoMarketingLogs,
      socialPosts: saved.socialPosts,
      settings: saved.settings
    });

    return res.json({
      success: true,
      productsProcessed: targets.length,
      createdCount: createdBatch.length,
      createdPosts: createdBatch,
      mediaKits: generatedMediaSummaries,
      n8nPushResult,
      socialPosts: saved.socialPosts,
      settings: saved.settings
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Viral autopilot generation failed' });
  }
});

app.post('/api/n8n/trigger-all', requireAdminAuth, async (req, res) => {
  try {
    const saved = loadStoreData() || {};
    const originUrl = resolvePublicOrigin(req, saved);
    const storeName = saved?.settings?.storeName || 'BuyOne BD';
    const n8nCfg = { ...(saved?.settings?.n8nAutomation || {}), ...(req.body?.n8nAutomation || {}) };
    if (!n8nCfg.masterWebhookUrl || !/^https?:\/\//i.test(n8nCfg.masterWebhookUrl)) {
      return res.status(400).json({ success: false, error: 'Please paste your n8n Master Webhook URL first.' });
    }
    let postsToPush: any[] = Array.isArray(saved.socialPosts)
      ? saved.socialPosts.filter((p: any) => p.status === 'scheduled').slice(0, 10)
      : [];
    if (postsToPush.length === 0 && Array.isArray(saved.socialPosts) && saved.socialPosts.length > 0) {
      postsToPush = saved.socialPosts.slice(0, 5);
    }
    const nowIso = new Date().toISOString();
    const pushRes = await pushBatchToN8nWebhook(postsToPush, n8nCfg, originUrl, storeName, saved?.settings?.socialAutoConfig);
    saved.settings = saved.settings || {};
    saved.settings.n8nAutomation = {
      ...(saved.settings.n8nAutomation || {}),
      ...n8nCfg,
      lastPushedAt: pushRes.ok ? nowIso : saved.settings?.n8nAutomation?.lastPushedAt,
      lastStatusMessage: pushRes.message
    };
    saveStoreData(saved);
    broadcastWs({ type: 'settings:sync', settings: saved.settings });
    return res.json({ success: pushRes.ok, message: pushRes.message, pushedCount: postsToPush.length, settings: saved.settings });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'n8n trigger failed' });
  }
});

// Zero-Cost AI 4-Platform Organic Viral Marketing Blitz (/api/ai/free-social-blitz)
app.post('/api/ai/free-social-blitz', requireAdminAuth, async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ success: false, error: 'GEMINI_API_KEY is not configured on the server.' });
    }
    const { product, storeName = 'BuyOne BD', productUrl = '', lang = 'bn' } = req.body || {};
    if (!product?.title) {
      return res.status(400).json({ success: false, error: 'Product information is required.' });
    }
    const targetLang = lang === 'en' ? 'English' : 'Natural Bangladeshi Bengali + clear e-commerce terms';
    const prompt = `You are a top Zero-Ad-Spend Growth Strategist for "${storeName}" in Bangladesh.
Create a complete ৳0 organic viral marketing kit for this product:
- Title: ${product.titleBn || product.title} (${product.title})
- Price: ৳${product.price} (Original: ৳${product.originalPrice || product.price})
- Category: ${product.category}
- Product URL: ${productUrl}
- Fulfillment: 64 Districts Cash on Delivery (Zero Advance Required), Check before payment.

Generate copy in ${targetLang} tailored for each free channel (no paid ads).`;

    const aiResp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            facebookPost: { type: Type.STRING },
            messengerClosingScript: { type: Type.STRING },
            instagramCaption: { type: Type.STRING },
            instagramHashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
            tiktokVideoHook: { type: Type.STRING },
            tiktokSpokenScript: { type: Type.STRING },
            youtubeShortsTitle: { type: Type.STRING },
            youtubeShortsDescription: { type: Type.STRING },
            youtubePinnedComment: { type: Type.STRING },
            fbMarketplaceTitle: { type: Type.STRING },
            fbMarketplaceDescription: { type: Type.STRING },
            whatsappTeaserMsg: { type: Type.STRING }
          },
          required: [
            'facebookPost',
            'messengerClosingScript',
            'instagramCaption',
            'instagramHashtags',
            'tiktokVideoHook',
            'tiktokSpokenScript',
            'youtubeShortsTitle',
            'youtubeShortsDescription',
            'youtubePinnedComment',
            'fbMarketplaceTitle',
            'fbMarketplaceDescription',
            'whatsappTeaserMsg'
          ]
        }
      }
    });

    const kit = JSON.parse(aiResp.text || '{}');
    return res.json({ success: true, kit });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'AI Free Marketing generation failed' });
  }
});

// Multi-Channel Zero-Ad-Spend All-Bangladesh Free Traffic Pack (/api/ai/free-channel-pack)
app.post('/api/ai/free-channel-pack', requireAdminAuth, async (req, res) => {
  try {
    const {
      product: rawProduct,
      productId,
      storeName: bodyStoreName,
      productUrl = '',
      whatsapp: bodyWhatsapp,
      lang = 'bn'
    } = req.body || {};
    const saved = loadStoreData() || {};
    const product =
      rawProduct?.title
        ? rawProduct
        : getVisibleCatalogProducts(saved).find((p: any) => p.id === productId) ||
          (Array.isArray(saved.products) ? saved.products.find((p: any) => p.id === productId) : null);
    const storeName = bodyStoreName || saved.settings?.storeName || 'BuyOne BD';
    const whatsapp = bodyWhatsapp || saved.settings?.whatsappNumber || '+8801917942662';
    if (!product?.title) {
      return res.status(400).json({ success: false, error: 'Product details required.' });
    }
    const baseName = product.titleBn || product.title;
    const priceStr = `৳${Number(product.price || 0).toLocaleString()}`;
    const cleanUrl = productUrl || 'https://m.buyonebd.com';
    const fallbackPack = {
      bikroyAdTitle: `${baseName} - Brand New Original | ${priceStr} (COD All BD)`,
      bikroyAdBody: `${baseName}\nPrice: ${priceStr}\nCondition: 100% Brand New & Authentic\nDelivery: 64 Districts Cash on Delivery (0 Advance).\nOrder Directly: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=bikroy&utm_medium=free_listing\nWhatsApp: ${whatsapp}`,
      facebookMarketplaceListing: `🔥 ${baseName} — মাত্র ${priceStr}\n📍 Dhaka & All 64 Districts Home Delivery (Cash on Delivery)\n✅ ১ টাকাও অগ্রিম ছাড়া প্রোডাক্ট হাতে পেয়ে চেক করে পেমেন্ট\n👉 সরাসরি অর্ডার: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=fb_marketplace&utm_medium=organic\n📞 WhatsApp: ${whatsapp}`,
      facebookReelsHook: `১ টাকাও অগ্রিম না দিয়ে হাতে পেয়ে চেক করে নিন ${baseName} মাত্র ${priceStr}-এ! আজই অর্ডার করুন: ${cleanUrl}`,
      instagramReelsCaption: `✨ ${baseName} এখন ${storeName}-এ!\n💰 স্পেশাল দাম: ${priceStr}\n🚚 ৬৪ জেলায় ক্যাশ অন ডেলিভারি\n👉 অর্ডার লিংক বায়োতে: ${cleanUrl}\n#BuyOneBD #BangladeshShopping #DhakaDeals #CashOnDelivery`,
      tiktokViralHookScript: `[0-3s HOOK]: "ঢাকা বা সারাদেশে কেউ কি অগ্রিম টাকা ছাড়া এই ${baseName} খুঁজছেন?"\n[4-15s BODY]: দেখুন একদম অরিজিনাল কোয়ালিটি মাত্র ${priceStr} টাকায়, ৭ দিনের রিপ্লেসমেন্ট গ্যারান্টিসহ!\n[CTA]: অর্ডার করতে বায়োর লিংকে ক্লিক করুন অথবা WhatsApp করুন: ${whatsapp}`,
      youtubeShortsPost: `TITLE: ${baseName} Price in Bangladesh (${priceStr}) | 64-District COD #Shorts\nDESCRIPTION: Order ${baseName} online at ${storeName} for ${priceStr}. Check before paying!\nPINNED COMMENT: 🛒 Order Link: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=youtube_shorts&utm_medium=organic`,
      whatsappChannelPost: `🔥 *আজকের ফ্ল্যাশ অফার — ${storeName}*\n✅ *${baseName}*\n💥 অফার মূল্য: *${priceStr}*\n🚚 ৬৪ জেলায় ক্যাশ অন ডেলিভারি (প্রোডাক্ট দেখে পেমেন্ট)\n👉 সরাসরি অর্ডার: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=wa_channel&utm_medium=organic`,
      telegramChannelPost: `⚡ **${baseName}**\n💰 Price: **${priceStr}**\n🛡 7-Day Replacement Warranty + All BD Home Delivery\n🛒 Order Now: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=telegram&utm_medium=free_channel`,
      fbGroupVariant1: `আসসালামু আলাইকুম, যাদের "${baseName}" প্রয়োজন, কোনো অগ্রিম টাকা ছাড়াই মাত্র ${priceStr}-এ হাতে পেয়ে চেক করে নিতে পারেন! ইনবক্স করুন অথবা সরাসরি দেখুন: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=fb_group&utm_medium=organic`,
      fbGroupVariant2: `ঢাকা সহ সারাদেশে হোম ডেলিভারিতে পাচ্ছেন অরিজিনাল ${baseName} মাত্র ${priceStr}! কমেন্টে "PRICE" বা "ORDER" লিখলেই লিংক ও ডেলিভারি ডিটেইলস দিয়ে দিচ্ছি।`,
      messengerCloserScript: `আসসালামু আলাইকুম! "${baseName}" এখন স্টকে আছে — অফার মূল্য মাত্র ${priceStr}। ডেলিভারির জন্য আপনার নাম, সম্পূর্ণ ঠিকানা ও মোবাইল নম্বরটি দিলে আজই পার্সেল পাঠিয়ে দিচ্ছি (হাতে পেয়ে টাকা দেবেন)। অথবা ১ মিনিটে অর্ডার করুন: ${cleanUrl}`,
      googleBusinessUpdate: `${baseName} now available at ${storeName} for ${priceStr} with fast Cash on Delivery across Dhaka & all 64 districts of Bangladesh. Order online or via WhatsApp: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=google_gbp&utm_medium=organic`,
      commentToOrderReply: `ধন্যবাদ কমেন্টের জন্য! "${baseName}" এর অফার মূল্য মাত্র ${priceStr}। ৬৪ জেলায় ক্যাশ অন ডেলিভারি পেতে এই লিংকে ক্লিক করে ১ মিনিটে অর্ডার কনফার্ম করুন: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=fb_comment&utm_medium=organic`,
      seoBlogGuideSnippet: `${product.title} Price in Bangladesh (${priceStr}) — Buy original ${product.title} in Dhaka, Chattogram, Sylhet & all 64 districts with zero advance Cash on Delivery at ${storeName}.`,
      quoraPinterestPinText: `Best ${product.title} Price in Bangladesh (${priceStr}) — Genuine quality reviewed & verified with 64-district Cash on Delivery at ${storeName}: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=pinterest_seo&utm_medium=organic`,
      microCreatorBarterDm: `হ্যালো! আপনার কন্টেন্ট আমাদের খুব ভালো লেগেছে। ${storeName} থেকে আমাদের সেরা "${baseName}" আপনাকে সম্পূর্ণ ফ্রি গিফট পাঠাতে চাই একটি ছোট আনবক্সিং Reel/TikTok রিভিউর বিনিময়ে + আপনার কোডে প্রতিটি অর্ডারে লাইফটাইম কমিশন! আগ্রহী হলে জানাবেন।`,
      threadsDropPost: `🔥 মাত্র ${priceStr}-এ পাচ্ছেন অরিজিনাল ${baseName}! কোনো অগ্রিম টাকা ছাড়াই ঢাকা ও ৬৪ জেলায় ক্যাশ অন ডেলিভারি।\nঅর্ডার লিংক 👉 ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=threads&utm_medium=organic\n#BuyOneBD #DhakaDeals`,
      xTwitterDealPost: `⚡ Flash Deal in BD: ${product.title} now only ${priceStr} at ${storeName}! 64-district Cash on Delivery & 7-day warranty. Grab yours: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=x&utm_medium=organic #Bangladesh #BuyOneBD`,
      linkedinB2BPost: `Corporate Gifting & Wholesale Sourcing in Bangladesh: ${product.title} available for team gifts & retail partners at ${priceStr} (Bulk discounts ready via ${storeName}). Direct catalog link: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=linkedin&utm_medium=organic`,
      imoViberBroadcast: `✨ ${storeName} স্পেশাল ডিল!\n${baseName} এখন মাত্র ${priceStr} টাকায় স্টকে আছে। প্রোডাক্ট হাতে পেয়ে চেক করে পেমেন্ট (COD)!\nঅর্ডার করুন: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=imo_viber&utm_medium=broadcast\nহটলাইন/ইমো/হোয়াটসঅ্যাপ: ${whatsapp}`,
      emailNewsletterPost: `SUBJECT: আজকের স্পেশাল অফার: ${baseName} মাত্র ${priceStr} (COD ফ্রি ডেলিভারি সুযোগ)\n\nপ্রিয় গ্রাহক,\n${storeName}-এ স্টকে এসেছে জনপ্রিয় ${baseName} মাত্র ${priceStr} টাকায়! ৬৪ জেলায় ক্যাশ অন ডেলিভারিতে এখনই অর্ডার করতে ক্লিক করুন: ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=email_blast&utm_medium=newsletter`,
      redditQuoraDealPost: `Verified Bangladesh Store Deal (${storeName}): ${product.title} at ${priceStr} with nationwide COD (check parcel before paying) & 7-day replacement guarantee — ${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}utm_source=reddit_quora&utm_medium=organic`
    };

    if (!process.env.GEMINI_API_KEY) {
      return res.json({ success: true, pack: fallbackPack, source: 'template' });
    }

    const targetLang = lang === 'en' ? 'English' : 'Natural Bangladeshi Bengali mixed with crisp e-commerce terms';
    const prompt = `You are a Zero-Budget Organic E-Commerce Growth Expert in Bangladesh for "${storeName}".
Generate ready-to-post copy (spending ৳0 on ads) covering ALL free Bangladesh & global social sales channels for this product:
Product: ${baseName} (${product.title})
Price: ${priceStr} (Regular: ৳${product.originalPrice || product.price})
URL: ${cleanUrl}
WhatsApp: ${whatsapp}
Terms: Cash on Delivery across 64 districts of Bangladesh, check product before paying, 7-day replacement warranty.
Language: ${targetLang}. Make Facebook Group variants natural & non-spammy, Threads & X crisp, LinkedIn B2B-friendly, TikTok script punchy, and preserve the product link with UTM query tags (?utm_source=...).`;

    try {
      const aiResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              bikroyAdTitle: { type: Type.STRING },
              bikroyAdBody: { type: Type.STRING },
              facebookMarketplaceListing: { type: Type.STRING },
              facebookReelsHook: { type: Type.STRING },
              instagramReelsCaption: { type: Type.STRING },
              tiktokViralHookScript: { type: Type.STRING },
              youtubeShortsPost: { type: Type.STRING },
              whatsappChannelPost: { type: Type.STRING },
              telegramChannelPost: { type: Type.STRING },
              fbGroupVariant1: { type: Type.STRING },
              fbGroupVariant2: { type: Type.STRING },
              messengerCloserScript: { type: Type.STRING },
              googleBusinessUpdate: { type: Type.STRING },
              commentToOrderReply: { type: Type.STRING },
              seoBlogGuideSnippet: { type: Type.STRING },
              quoraPinterestPinText: { type: Type.STRING },
              microCreatorBarterDm: { type: Type.STRING },
              threadsDropPost: { type: Type.STRING },
              xTwitterDealPost: { type: Type.STRING },
              linkedinB2BPost: { type: Type.STRING },
              imoViberBroadcast: { type: Type.STRING },
              emailNewsletterPost: { type: Type.STRING },
              redditQuoraDealPost: { type: Type.STRING }
            },
            required: [
              'bikroyAdTitle',
              'bikroyAdBody',
              'facebookMarketplaceListing',
              'facebookReelsHook',
              'instagramReelsCaption',
              'tiktokViralHookScript',
              'youtubeShortsPost',
              'whatsappChannelPost',
              'telegramChannelPost',
              'fbGroupVariant1',
              'fbGroupVariant2',
              'messengerCloserScript',
              'googleBusinessUpdate',
              'commentToOrderReply',
              'seoBlogGuideSnippet',
              'quoraPinterestPinText',
              'microCreatorBarterDm',
              'threadsDropPost',
              'xTwitterDealPost',
              'linkedinB2BPost',
              'imoViberBroadcast',
              'emailNewsletterPost',
              'redditQuoraDealPost'
            ]
          }
        }
      });
      const pack = JSON.parse(aiResp.text || '{}');
      return res.json({ success: true, pack: { ...fallbackPack, ...pack }, source: 'ai' });
    } catch {
      return res.json({ success: true, pack: fallbackPack, source: 'fallback' });
    }
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Free channel generation failed' });
  }
});

// 1-Click All-Bangladesh Free Channels AI Auto-Poster (/api/ai/bd-free-channels-autopost)
app.post('/api/ai/bd-free-channels-autopost', requireAdminAuth, async (req, res) => {
  try {
    const saved = loadStoreData() || {};
    const visibleProducts = getVisibleCatalogProducts(saved).filter((p: any) => Number(p.stock ?? 0) > 0);
    const {
      productId,
      dispatchImmediately = true,
      broadcastInAppNotif = true,
      lang = 'bn'
    } = req.body || {};

    const product =
      visibleProducts.find((p: any) => p.id === productId) ||
      visibleProducts[0] ||
      (Array.isArray(saved.products) ? saved.products[0] : null);
    if (!product) {
      return res.status(400).json({ success: false, error: 'No in-stock own product available to auto-post.' });
    }

    const baseOrigin = (saved.settings?.seoSettings?.canonicalUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    const storeName = saved.settings?.storeName || 'BuyOne BD';
    const slug = product.seo?.slug || product.id;
    const baseProductUrl = `${baseOrigin}/?product=${encodeURIComponent(slug)}`;
    const channels = saved.settings?.socialAutoConfig || {};
    const posts: any[] = Array.isArray(saved.socialPosts) ? [...saved.socialPosts] : [];
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const targetPlatforms = ['facebook', 'instagram', 'tiktok', 'youtube', 'telegram', 'whatsapp', 'threads', 'pinterest', 'x', 'linkedin'];
    const createdPosts: any[] = [];

    for (let idx = 0; idx < targetPlatforms.length; idx++) {
      const pl = targetPlatforms[idx];
      const chCfg = channels[pl] || { enabled: true };
      if (chCfg.enabled === false) continue;

      const utmUrl = `${baseProductUrl}&utm_source=${pl}&utm_medium=bd_free_autopost`;
      let gen = {
        title: `${product.titleBn || product.title} — ৳${product.price}`,
        caption: `🔥 ${product.titleBn || product.title}\n💰 অফার মূল্য: মাত্র ৳${product.price}!\n🚚 ৬৪ জেলায় ক্যাশ অন ডেলিভারি (প্রোডাক্ট দেখে পেমেন্ট)।\n👉 অর্ডার: ${utmUrl}`,
        hashtags: ['#BuyOneBD', '#BangladeshShopping', '#CashOnDelivery', `#${pl}`],
        productUrl: utmUrl
      };
      if (process.env.GEMINI_API_KEY) {
        try {
          gen = await generateSocialCaptionWithGemini(product, pl, lang === 'en' ? 'en' : 'bn', storeName, baseOrigin);
          gen.productUrl = utmUrl;
        } catch {}
      }

      const postObj: any = {
        id: `soc-bd-${nowMs}-${idx}-${Math.floor(10 + Math.random() * 89)}`,
        platform: pl,
        productId: product.id,
        productTitle: product.title,
        title: gen.title,
        caption: gen.caption,
        hashtags: gen.hashtags,
        productUrl: gen.productUrl,
        imageUrl: product.images?.[0] || '',
        scheduledAt: dispatchImmediately ? nowIso : new Date(nowMs + idx * 30 * 60 * 1000).toISOString(),
        status: 'scheduled',
        autoGenerated: true,
        createdAt: nowIso
      };

      if (dispatchImmediately) {
        const disp = await dispatchSocialPostItem(postObj, chCfg);
        postObj.status = disp.ok ? 'published' : 'failed';
        postObj.publishedAt = disp.ok ? nowIso : undefined;
        postObj.errorNote = disp.error || '';
        postObj.externalPostId = disp.externalPostId || '';
        postObj.dispatchLog = disp.dispatchLog || '';
      }

      posts.unshift(postObj);
      createdPosts.push(postObj);
      saved.settings = saved.settings || {};
      saved.settings.socialAutoConfig = saved.settings.socialAutoConfig || {};
      saved.settings.socialAutoConfig[pl] = {
        ...(saved.settings.socialAutoConfig[pl] || { enabled: true }),
        lastAutoPostedAt: nowIso
      };
    }

    saved.socialPosts = posts.slice(0, 300);

    // Optional Free In-App Notification Center Push
    let pushedNotif: any = null;
    if (broadcastInAppNotif) {
      pushedNotif = {
        id: `notif-autofree-${nowMs}`,
        category: product.originalPrice && product.originalPrice > product.price ? 'price_drop' : 'promo',
        title: `Flash Deal: ${product.title} — Only ৳${Number(product.price || 0).toLocaleString()}`,
        titleBn: `ফ্ল্যাশ অফার: ${product.titleBn || product.title} — মাত্র ৳${Number(product.price || 0).toLocaleString()}`,
        message: `Order now with 64-district Cash on Delivery & 7-day replacement warranty!`,
        messageBn: `কোনো অগ্রিম ছাড়াই ৬৪ জেলায় ক্যাশ অন ডেলিভারিতে অর্ডার করুন!`,
        createdAt: nowIso,
        actionType: 'view_product',
        productId: product.id,
        oldPrice: product.originalPrice,
        newPrice: product.price,
        badgeText: 'FREE COD DEAL'
      };
      saved.userNotifications = [pushedNotif, ...(Array.isArray(saved.userNotifications) ? saved.userNotifications : [])].slice(0, 80);
    }

    const logEntry = {
      id: `amlog-bdfree-${nowMs}`,
      trigger: 'manual_sweep',
      summary: `AI Auto-Posted "${product.title}" across ${createdPosts.length} channels (${targetPlatforms.join(', ')}) + In-App Alert`,
      details: createdPosts.map((p) => `${p.platform.toUpperCase()}: ${p.status}`),
      actionsCount: createdPosts.length + (pushedNotif ? 1 : 0),
      timestamp: nowIso
    };
    saved.autoMarketingLogs = [logEntry, ...(Array.isArray(saved.autoMarketingLogs) ? saved.autoMarketingLogs : [])].slice(0, 60);
    saveStoreData(saved);
    broadcastWs({ type: 'social:sync', socialPosts: saved.socialPosts });
    if (pushedNotif) {
      broadcastWs({ type: 'notifications:sync', userNotifications: saved.userNotifications });
    }
    broadcastWs({
      type: 'automarketing:sync',
      autoMarketingLogs: saved.autoMarketingLogs,
      socialPosts: saved.socialPosts,
      settings: saved.settings
    });

    return res.json({
      success: true,
      createdCount: createdPosts.length,
      productTitle: product.title,
      socialPosts: saved.socialPosts,
      userNotifications: saved.userNotifications,
      autoMarketingLogs: saved.autoMarketingLogs
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'All-BD free auto-post failed' });
  }
});

// Solo-Founder Full Website AI Autopilot Command (/api/ai/full-autopilot-run)
app.post('/api/ai/full-autopilot-run', requireAdminAuth, async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ success: false, error: 'GEMINI_API_KEY is not configured on the server.' });
    }
    const saved = loadStoreData() || {};
    const visibleProducts = getVisibleCatalogProducts(saved);
    const {
      orders = saved.orders || [],
      chatInquiries = saved.chatInquiries || [],
      abandonedCarts = saved.abandonedCarts || [],
      lang = 'bn'
    } = req.body || {};

    const pendingOrders = orders.filter((o: any) => o.status === 'pending' || o.status === 'on_hold').slice(0, 8);
    const openInquiries = chatInquiries.filter((q: any) => q.status === 'new' || q.status === 'following_up').slice(0, 8);
    const openCarts = abandonedCarts.filter((c: any) => !c.recovered).slice(0, 8);
    const baseOrigin = (saved.settings?.seoSettings?.canonicalUrl || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');

    const contextPayload = {
      storeName: saved.settings?.storeName || 'BuyOne BD',
      ownProducts: visibleProducts.slice(0, 12).map((p: any) => ({
        id: p.id,
        title: p.titleBn || p.title,
        price: p.price,
        stock: p.stock ?? 0,
        url: `${baseOrigin}/?product=${encodeURIComponent(p.seo?.slug || p.id)}`
      })),
      pendingOrders: pendingOrders.map((o: any) => ({
        id: o.id,
        customer: o.customer?.name,
        total: o.pricing?.total,
        district: o.customer?.district
      })),
      openInquiries: openInquiries.map((q: any) => ({
        id: q.id,
        name: q.name,
        query: q.query
      })),
      openCartsCount: openCarts.length
    };

    const aiResp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `You are the Solo-Founder Autonomous Store Manager AI for ${contextPayload.storeName}.
Analyze ONLY the store's own products and live pending work:
1. Draft helpful polite ${lang === 'en' ? 'English' : 'Bengali'} replies for each open customer inquiry (inquiryReplies).
2. Recommend safe COD order verifications & zero-cost organic marketing actions (marketingPlan).
3. Generate 1 ready-to-post zero-ad-spend social promo caption for the best in-stock own product across Facebook, Instagram, TikTok, and YouTube Shorts (featuredProductId, promoTitle, promoCaption, promoHashtags).
Data:
${JSON.stringify(contextPayload)}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummary: { type: Type.STRING },
            inquiryReplies: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  inquiryId: { type: Type.STRING },
                  replyText: { type: Type.STRING }
                },
                required: ['inquiryId', 'replyText']
              }
            },
            featuredProductId: { type: Type.STRING },
            promoTitle: { type: Type.STRING },
            promoCaption: { type: Type.STRING },
            promoHashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
            zeroCostActions: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ['executiveSummary', 'inquiryReplies', 'featuredProductId', 'promoTitle', 'promoCaption', 'promoHashtags', 'zeroCostActions']
        }
      }
    });

    const plan = JSON.parse(aiResp.text || '{}');
    return res.json({ success: true, plan });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Full AI Autopilot run failed' });
  }
});

// Autonomous AI Company Team Briefing (/api/ai/team-run) using Gemini 4 Hydrogen
app.post('/api/ai/team-run', requireAdminAuth, async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({ success: false, error: 'GEMINI_API_KEY is not configured on the server.' });
    }
    const saved = loadStoreData() || {};
    const {
      orders = saved.orders || [],
      products: incomingProducts = saved.products || [],
      abandonedCarts = saved.abandonedCarts || [],
      chatInquiries = saved.chatInquiries || [],
      expenses = saved.expenses || [],
      socialPosts = saved.socialPosts || [],
      lang = 'bn'
    } = req.body || {};
    const products = getVisibleCatalogProducts({ products: incomingProducts, settings: saved.settings });

    const validOrders = orders.filter((o: any) => o.status !== 'cancelled');
    const totalRevenue = validOrders.reduce((s: number, o: any) => s + Number(o?.pricing?.total || 0), 0);
    const totalExpenses = expenses.reduce((s: number, e: any) => s + Number(e?.amount || 0), 0);
    const pendingOrders = orders.filter((o: any) => o.status === 'pending' || o.status === 'on_hold');
    const unbookedConfirmed = orders.filter((o: any) => (o.status === 'ai_confirmed' || o.status === 'processing') && !o?.courier?.trackingCode);
    const lowStock = products.filter((p: any) => Number(p.stock || 0) <= 10);
    const openInquiries = chatInquiries.filter((q: any) => q.status === 'new' || q.status === 'following_up');
    const unrecoveredCarts = abandonedCarts.filter((c: any) => !c.recovered);

    const metricsSummary = {
      totalOrders: orders.length,
      pendingOrdersCount: pendingOrders.length,
      pendingOrderIds: pendingOrders.slice(0, 5).map((o: any) => o.id),
      unbookedConfirmedIds: unbookedConfirmed.slice(0, 5).map((o: any) => o.id),
      totalRevenueBdt: totalRevenue,
      totalExpensesBdt: totalExpenses,
      netProfitEstimateBdt: totalRevenue - totalExpenses,
      lowStockProducts: lowStock.slice(0, 6).map((p: any) => ({ id: p.id, title: p.title, stock: p.stock })),
      unrecoveredCartsCount: unrecoveredCarts.length,
      openChatInquiriesCount: openInquiries.length,
      scheduledSocialPostsCount: socialPosts.filter((p: any) => p.status === 'scheduled').length
    };

    const targetLang = lang === 'en' ? 'English' : 'Bengali (simple clear Bangla mixed with e-commerce terms)';
    const aiResp = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `You are the executive AI Management Team running BuyOne BD (a solo-founder Bangladesh COD e-commerce brand).
Analyze the live store metrics below and deliver concise department briefings for:
1. salesSummary (AI Sales Manager)
2. marketingSummary (AI Marketing Director)
3. accountsSummary (AI Accounts & Finance Officer)
4. opsSummary (AI Support & Fulfillment Agent)
And recommend 3-6 executable actions using ONLY actionType values from: "confirm_pending_orders", "send_courier_bulk", "recover_carts_whatsapp", "schedule_social_promo", "restock_low_items", "enable_flash_sale".
Write ALL text in ${targetLang}.
Live metrics JSON:
${JSON.stringify(metricsSummary)}`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            salesSummary: { type: Type.STRING },
            marketingSummary: { type: Type.STRING },
            accountsSummary: { type: Type.STRING },
            opsSummary: { type: Type.STRING },
            recommendedActions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  role: { type: Type.STRING, enum: ['sales', 'marketing', 'accounts', 'ops'] },
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                  actionType: { type: Type.STRING },
                  payloadJson: { type: Type.STRING }
                },
                required: ['id', 'role', 'title', 'detail', 'actionType', 'payloadJson']
              }
            }
          },
          required: ['headline', 'salesSummary', 'marketingSummary', 'accountsSummary', 'opsSummary', 'recommendedActions']
        }
      }
    });

    const parsed = JSON.parse(aiResp.text || '{}');
    const briefing = {
      id: `brief-${Date.now()}`,
      generatedAt: new Date().toISOString(),
      headline: parsed.headline || 'AI Team Daily Executive Briefing',
      salesSummary: parsed.salesSummary || '',
      marketingSummary: parsed.marketingSummary || '',
      accountsSummary: parsed.accountsSummary || '',
      opsSummary: parsed.opsSummary || '',
      recommendedActions: Array.isArray(parsed.recommendedActions) ? parsed.recommendedActions : []
    };

    const prevBriefs: any[] = Array.isArray(saved.aiTeamBriefings) ? saved.aiTeamBriefings : [];
    saved.aiTeamBriefings = [briefing, ...prevBriefs].slice(0, 20);
    saveStoreData(saved);
    return res.json({ success: true, briefing, metrics: metricsSummary });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'AI Team briefing failed' });
  }
});

// Autonomous Zero-Employee AI Marketing & Support Sweep Engine
let isAutoMarketingSweepRunning = false;
async function runAutonomousMarketingSweep(
  saved: any,
  options: { trigger?: 'background_daemon' | 'manual_sweep'; forceAll?: boolean; includeBlog?: boolean; lang?: 'bn' | 'en' } = {}
): Promise<{
  changed: boolean;
  actionsTaken: string[];
  dispatchedSocialCount: number;
  createdSocialCount: number;
  enrichedSeoCount: number;
  preparedCartsCount: number;
  createdBlogCount: number;
  repliedInquiriesCount: number;
  promoNotifCount: number;
  collectedLeadsCount?: number;
  autoAllMarketingDispatched?: number;
  logEntry?: any;
}> {
  if (isAutoMarketingSweepRunning) {
    return {
      changed: false,
      actionsTaken: [],
      dispatchedSocialCount: 0,
      createdSocialCount: 0,
      enrichedSeoCount: 0,
      preparedCartsCount: 0,
      createdBlogCount: 0,
      repliedInquiriesCount: 0,
      promoNotifCount: 0,
      collectedLeadsCount: 0,
      autoAllMarketingDispatched: 0
    };
  }
  isAutoMarketingSweepRunning = true;
  const actionsTaken: string[] = [];
  let changed = false;
  let dispatchedSocialCount = 0;
  let createdSocialCount = 0;
  let enrichedSeoCount = 0;
  let preparedCartsCount = 0;
  let createdBlogCount = 0;
  let repliedInquiriesCount = 0;
  let promoNotifCount = 0;

  try {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    saved.settings = saved.settings || {};
    const suiteCfg = {
      enabled: true,
      autoSocialDailyPoster: true,
      autoNewProductLaunchBlitz: true,
      autoAbandonedCartWinback: true,
      autoPriceDropAndRestockAlerts: true,
      autoSeoProductEnricher: true,
      autoWeeklyBlogPublisher: true,
      autoReviewSocialProofPromo: true,
      autoInquiryResponder: true,
      autoPromoNotificationBroadcaster: true,
      cycleIntervalHours: 6,
      ...(saved.settings.autoMarketingSuite || {})
    };
    const channels = saved.settings?.socialAutoConfig || {};
    const baseOrigin = resolvePublicOrigin(undefined, saved);
    const storeName = saved.settings?.storeName || 'BuyOne BD';
    const lang = options.lang === 'en' ? 'en' : 'bn';

    // 1. Always dispatch overdue scheduled social posts
    const posts: any[] = Array.isArray(saved.socialPosts) ? [...saved.socialPosts] : [];
    for (let i = 0; i < posts.length; i++) {
      const post = posts[i];
      if (post?.status === 'scheduled' && new Date(post.scheduledAt).getTime() <= nowMs) {
        const resDisp = await dispatchSocialPostItem(post, channels[post.platform]);
        posts[i] = {
          ...post,
          status: resDisp.ok ? 'published' : 'failed',
          publishedAt: resDisp.ok ? nowIso : post.publishedAt,
          errorNote: resDisp.error || '',
          externalPostId: resDisp.externalPostId || post.externalPostId,
          dispatchLog: resDisp.dispatchLog || post.dispatchLog
        };
        dispatchedSocialCount++;
        changed = true;
      }
    }
    if (dispatchedSocialCount > 0) {
      actionsTaken.push(`Dispatched ${dispatchedSocialCount} due social posts`);
    }

    const suiteActive = Boolean(suiteCfg.enabled) || Boolean(options.forceAll);
    const catalog: any[] = getVisibleCatalogProducts(saved).filter((p: any) => Number(p.stock ?? 0) > 0);

    // 2. Recurring or Master Auto Daily 5-Platform Social Poster (FB, IG, TikTok, YT, Telegram) + Full Catalog Reels Rotation
    if (catalog.length > 0 && (suiteActive || saved.settings?.socialAutoConfig)) {
      const sweepIntervalMs = Math.max(1, Number(suiteCfg.cycleIntervalHours) || 6) * 3600 * 1000;
      const lastSuiteSocialMs = suiteCfg.lastAutoSweepAt ? new Date(suiteCfg.lastAutoSweepAt).getTime() : 0;
      const isSuiteSocialDue =
        Boolean(options.forceAll) || (suiteActive && suiteCfg.autoSocialDailyPoster && nowMs - lastSuiteSocialMs >= sweepIntervalMs);

      const suiteCfgAll = {
        autoGenerateViralMedia: true,
        autoPushToN8n: true,
        autoAllCatalogReels: true,
        ...suiteCfg
      };
      const n8nCfg = saved.settings?.n8nAutomation;
      const autoGeneratedBatch: any[] = [];
      const cachedProductMedia: Record<string, { squareBannerUrl: string; verticalBannerUrl: string; videoUrl: string; rawImageUrl: string }> = {};

      // Persistent round-robin cursor across ALL in-stock products so regular cycles promote every item + Reels
      const roundRobinLimit = suiteCfgAll.autoAllCatalogReels && options.forceAll ? Math.min(3, catalog.length) : 1;
      const startCursor = Math.max(0, Number((suiteCfgAll as any).catalogMarketingCursor || 0)) % Math.max(1, catalog.length);
      for (let rr = 0; rr < roundRobinLimit; rr++) {
        const pick = catalog[(startCursor + rr) % catalog.length];
        for (const platform of ['facebook', 'instagram', 'tiktok', 'youtube', 'telegram']) {
          const ch = channels[platform] || { enabled: true };
          const chIntervalMs = Math.max(1, Number(ch.intervalHours) || 6) * 3600 * 1000;
          const chLastMs = ch.lastAutoPostedAt ? new Date(ch.lastAutoPostedAt).getTime() : 0;
          const perChannelDue = Boolean(ch.enabled && ch.autoPostEnabled && nowMs - chLastMs >= chIntervalMs);
          if (rr === 0 && !isSuiteSocialDue && !perChannelDue) continue;
          if (rr > 0 && !options.forceAll) continue;
          if (options.forceAll && ch.enabled === false) continue;

          const slug = pick.seo?.slug || pick.id;
          const productUrl = `${baseOrigin}/?product=${encodeURIComponent(slug)}&utm_source=${platform}&utm_medium=auto_ai`;

          let gen = {
            viralHook: pick.originalPrice && pick.originalPrice > pick.price ? `FLASH DEAL • SAVE ৳${pick.originalPrice - pick.price}` : 'VIRAL BEST SELLER',
            title: pick.titleBn || pick.title,
            caption: `🔥 ${pick.titleBn || pick.title}\n💰 স্পেশাল দাম: মাত্র ৳${pick.price}!\n🚚 সারা বাংলাদেশের ৬৪ জেলায় ক্যাশ অন ডেলিভারি।\n👉 অর্ডার লিংক: ${productUrl}`,
            hashtags: ['#BuyOneBD', '#buyonebdscom', '#ViralBD', '#BangladeshShopping', '#CashOnDelivery', `#${platform}`],
            productUrl
          };
          if (process.env.GEMINI_API_KEY && rr === 0) {
            try {
              gen = await generateSocialCaptionWithGemini(pick, platform, lang, storeName, baseOrigin);
            } catch {}
          }

          if (suiteCfgAll.autoGenerateViralMedia !== false && !cachedProductMedia[pick.id]) {
            const existingWithVideo = posts.find((p) => p.productId === pick.id && p.bannerUrl && p.videoUrl);
            if (existingWithVideo) {
              cachedProductMedia[pick.id] = {
                squareBannerUrl: normalizeGeneratedMediaUrl(existingWithVideo.bannerUrl, baseOrigin),
                verticalBannerUrl: normalizeGeneratedMediaUrl(existingWithVideo.verticalBannerUrl || existingWithVideo.bannerUrl, baseOrigin),
                videoUrl: normalizeGeneratedMediaUrl(existingWithVideo.videoUrl, baseOrigin),
                rawImageUrl: existingWithVideo.imageUrl || pick.images?.[0] || ''
              };
            } else {
              cachedProductMedia[pick.id] = await generateViralMediaAssetsForProduct(pick, storeName, baseOrigin, {
                generateBanner: true,
                generateVideo: true,
                hookHeadline: gen.viralHook
              });
            }
          }
          const renderedMedia = cachedProductMedia[pick.id];

          const newPost: any = {
            id: `soc-${Date.now()}-${rr}-${Math.floor(100 + Math.random() * 899)}`,
            platform,
            productId: pick.id,
            productTitle: pick.title,
            viralHook: gen.viralHook,
            title: gen.title,
            caption: gen.caption,
            hashtags: gen.hashtags,
            productUrl: gen.productUrl,
            imageUrl: pick.images?.[0] || '',
            bannerUrl: renderedMedia?.squareBannerUrl || pick.images?.[0] || '',
            verticalBannerUrl: renderedMedia?.verticalBannerUrl || pick.images?.[0] || '',
            videoUrl: renderedMedia?.videoUrl || undefined,
            mediaType: renderedMedia?.videoUrl ? 'video' : renderedMedia?.squareBannerUrl ? 'banner' : 'image',
            scheduledAt: nowIso,
            status: 'scheduled',
            autoGenerated: true,
            createdAt: nowIso
          };
          const disp = await dispatchSocialPostItem(newPost, ch, n8nCfg, baseOrigin, storeName);
          newPost.status = disp.ok ? 'published' : 'failed';
          newPost.publishedAt = disp.ok ? nowIso : undefined;
          newPost.errorNote = disp.error || '';
          newPost.externalPostId = disp.externalPostId || '';
          newPost.dispatchLog = disp.dispatchLog || '';
          posts.unshift(newPost);
          autoGeneratedBatch.push(newPost);
          saved.settings.socialAutoConfig = saved.settings.socialAutoConfig || {};
          saved.settings.socialAutoConfig[platform] = {
            ...(saved.settings.socialAutoConfig[platform] || { enabled: true }),
            lastAutoPostedAt: nowIso
          };
          createdSocialCount++;
          changed = true;
        }
      }
      if (
        autoGeneratedBatch.length > 0 &&
        suiteCfgAll.autoPushToN8n !== false &&
        n8nCfg?.enabled &&
        n8nCfg?.masterWebhookUrl
      ) {
        const pushRes = await pushBatchToN8nWebhook(autoGeneratedBatch, n8nCfg, baseOrigin, storeName, channels);
        if (pushRes.ok) {
          saved.settings.n8nAutomation = {
            ...(saved.settings.n8nAutomation || {}),
            lastPushedAt: nowIso,
            lastStatusMessage: pushRes.message
          };
          actionsTaken.push(`Synced ${autoGeneratedBatch.length} viral banner+video posts to n8n`);
        }
      }
      if (createdSocialCount > 0) {
        (suiteCfg as any).catalogMarketingCursor = (startCursor + roundRobinLimit) % Math.max(1, catalog.length);
        actionsTaken.push(`Auto-created & posted ${createdSocialCount} viral promo + Reel posts`);
      }
    }
    saved.socialPosts = posts.slice(0, 400);

    // 3. Autonomous Abandoned Cart AI Recovery Message Preparation
    if (suiteActive && suiteCfg.autoAbandonedCartWinback && Array.isArray(saved.abandonedCarts)) {
      const carts: any[] = [...saved.abandonedCarts];
      for (let i = 0; i < carts.length && preparedCartsCount < 3; i++) {
        const cart = carts[i];
        if (!cart || cart.recovered || cart.aiRecoveryMessage) continue;
        const ageMs = nowMs - new Date(cart.createdAt || nowMs).getTime();
        if (!options.forceAll && ageMs < 15 * 60 * 1000) continue;

        const firstItemTitle = cart.items?.[0]?.product?.titleBn || cart.items?.[0]?.product?.title || 'আপনার পছন্দের পণ্য';
        let recoveryText = `আসসালামু আলাইকুম ${cart.customerName || 'স্যার/ম্যাম'}, ${storeName}-এ "${firstItemTitle}" অর্ডারটি অসম্পূর্ণ রয়েছে। এখনই অর্ডার করলে কোড WELCOME100 দিয়ে ৳১০০ ছাড় + সারাদেশে ক্যাশ অন ডেলিভারি পাবেন!`;
        if (process.env.GEMINI_API_KEY) {
          try {
            const aiResp = await ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: `Write a friendly 2-sentence Bengali WhatsApp checkout recovery message for customer "${cart.customerName || 'Valued Buyer'}" who left "${firstItemTitle}" (Total: ৳${cart.total || 0}) in cart at ${storeName}. Include coupon WELCOME100 and Cash on Delivery across 64 districts. Return plain text only.`
            });
            if (aiResp.text?.trim()) recoveryText = aiResp.text.trim();
          } catch {}
        }
        carts[i] = {
          ...cart,
          aiRecoveryMessage: recoveryText,
          aiRecoveryPreparedAt: nowIso
        };
        preparedCartsCount++;
        changed = true;
      }
      if (preparedCartsCount > 0) {
        saved.abandonedCarts = carts;
        actionsTaken.push(`Prepared AI win-back copy for ${preparedCartsCount} abandoned checkouts`);
      }
    }

    // 4. Autonomous Product SEO Enricher (fills missing metaTitle / metaDescription without modifying price/stock, works with or without GEMINI_API_KEY)
    if (suiteActive && suiteCfg.autoSeoProductEnricher && Array.isArray(saved.products)) {
      const missingSeo = catalog.filter(
        (p) => !p?.seo?.metaTitle?.trim() || !p?.seo?.metaDescription?.trim()
      ).slice(0, 3);
      for (const prod of missingSeo) {
        let seoObj: any = {
          metaTitle: `${prod.title} Price in BD — Buy Original | ${storeName}`.slice(0, 75),
          metaDescription: `Order ${prod.title} at ৳${Number(prod.price || 0).toLocaleString()} from ${storeName}. Fast 64-district Cash on Delivery across Bangladesh with 7-day replacement guarantee.`.slice(0, 165),
          keywords: `${prod.title}, ${prod.category || 'deals'}, BuyOne BD, Cash on Delivery Bangladesh`
        };
        if (process.env.GEMINI_API_KEY) {
          try {
            const aiResp = await ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: `Generate high-CTR Google SEO metadata for Bangladesh e-commerce store "${storeName}":
Product: ${prod.title} (${prod.titleBn || ''})
Price: ৳${prod.price}
Category: ${prod.category}
Description: ${String(prod.description || prod.descriptionBn || '').slice(0, 300)}`,
              config: {
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    metaTitle: { type: Type.STRING },
                    metaDescription: { type: Type.STRING },
                    keywords: { type: Type.STRING }
                  },
                  required: ['metaTitle', 'metaDescription', 'keywords']
                }
              }
            });
            const parsedSeo = JSON.parse(aiResp.text || '{}');
            if (parsedSeo.metaTitle) seoObj = parsedSeo;
          } catch {}
        }
        if (seoObj.metaTitle) {
          const slugBase = String(prod.seo?.slug || prod.title || prod.id)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '') || prod.id;
          saved.products = saved.products.map((item: any) =>
            item.id === prod.id
              ? {
                  ...item,
                  seo: {
                    ...(item.seo || {}),
                    slug: item.seo?.slug || slugBase,
                    metaTitle: String(seoObj.metaTitle).slice(0, 75),
                    metaDescription: String(seoObj.metaDescription || '').slice(0, 165),
                    keywords: String(seoObj.keywords || '')
                  }
                }
              : item
          );
          enrichedSeoCount++;
          changed = true;
        }
      }
      if (enrichedSeoCount > 0) {
        actionsTaken.push(`Optimized Google SEO tags for ${enrichedSeoCount} products`);
      }
    }

    // 5. Autonomous SEO Buying-Guide Blog Publisher (drives free organic search traffic, zero-key template fallback supported)
    if (suiteActive && suiteCfg.autoWeeklyBlogPublisher && catalog.length > 0) {
      const lastBlogMs = suiteCfg.lastBlogAutoAt ? new Date(suiteCfg.lastBlogAutoAt).getTime() : 0;
      const blogIntervalMs = 72 * 3600 * 1000;
      const shouldRunBlog =
        (nowMs - lastBlogMs >= blogIntervalMs) ||
        (Boolean(options.forceAll) && options.includeBlog !== false && nowMs - lastBlogMs >= 12 * 3600 * 1000);
      if (shouldRunBlog) {
        try {
          const featured = catalog[Math.floor(Math.random() * catalog.length)];
          const featTitleEn = featured.title || 'Featured Product';
          const featTitleBn = featured.titleBn || featTitleEn;
          const featPrice = Number(featured.price || 0).toLocaleString();
          let b: any = {
            title: `${featTitleEn} Price in Bangladesh — Complete Buying Guide`,
            titleBn: `${featTitleBn} দাম ও ব্যবহার গাইড — বাংলাদেশে অরিজিনাল পণ্য`,
            excerpt: `Discover why ${featTitleEn} (৳${featPrice}) is trending across Dhaka & all 64 districts with Cash on Delivery.`,
            excerptBn: `মাত্র ৳${featPrice} টাকায় অরিজিনাল ${featTitleBn} কিনুন কোনো অগ্রিম ছাড়াই ৬৪ জেলায় ক্যাশ অন ডেলিভারিতে।`,
            content: `${featTitleEn} stands out in ${featured.category || 'daily essentials'} for its reliable performance and verified build quality. At ${storeName}, you can order for ৳${featPrice} with zero advance payment across all 64 districts of Bangladesh and a 7-day easy replacement guarantee.`,
            contentBn: `${featTitleBn} বর্তমানে বাংলাদেশের ক্রেতাদের কাছে অত্যন্ত জনপ্রিয় একটি পণ্য। ${storeName} থেকে মাত্র ৳${featPrice} টাকায় অরিজিনাল পণ্যটি অর্ডার করতে পারবেন কোনো অগ্রিম পেমেন্ট ছাড়াই। দেশের ৬৪ জেলায় দ্রুত হোম ডেলিভারি এবং ৭ দিনের সহজ রিপ্লেসমেন্ট সুবিধা রয়েছে।`,
            seoDescription: `Order original ${featTitleEn} at ৳${featPrice} from ${storeName} with fast Cash on Delivery across Bangladesh.`
          };
          if (process.env.GEMINI_API_KEY) {
            try {
              const aiResp = await ai.models.generateContent({
                model: 'gemini-4-hydrogen',
                contents: `Write a helpful SEO e-commerce buying guide article for ${storeName} in Bangladesh featuring "${featTitleBn}" (Price ৳${featured.price}, Category: ${featured.category}). Provide bilingual English and Bengali fields so customers find us on Google Search.`,
                config: {
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      titleBn: { type: Type.STRING },
                      excerpt: { type: Type.STRING },
                      excerptBn: { type: Type.STRING },
                      content: { type: Type.STRING },
                      contentBn: { type: Type.STRING },
                      seoDescription: { type: Type.STRING }
                    },
                    required: ['title', 'titleBn', 'excerpt', 'excerptBn', 'content', 'contentBn']
                  }
                }
              });
              const parsedBlog = JSON.parse(aiResp.text || '{}');
              if (parsedBlog.title && parsedBlog.content) b = parsedBlog;
            } catch {}
          }
          if (b.title && b.content) {
            const slug = `${String(b.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 48)}-${Date.now().toString().slice(-4)}`;
            const newBlog = {
              id: `blog-${Date.now()}`,
              title: b.title,
              titleBn: b.titleBn || b.title,
              slug,
              excerpt: b.excerpt || '',
              excerptBn: b.excerptBn || b.excerpt || '',
              content: b.content,
              contentBn: b.contentBn || b.content,
              category: featured.category || 'Shopping Guide',
              categoryBn: featured.categoryBn || 'শপিং গাইড',
              coverImage: featured.images?.[0] || '',
              author: `${storeName} Editorial`,
              tags: ['BuyOneBD', 'Bangladesh', featured.category || 'Guide'],
              seoTitle: b.title,
              seoDescription: b.seoDescription || b.excerpt || '',
              readTimeMinutes: 3,
              viewsCount: 1,
              isPublished: true,
              publishedAt: nowIso,
              createdAt: nowIso,
              updatedAt: nowIso
            };
            saved.blogs = [newBlog, ...(Array.isArray(saved.blogs) ? saved.blogs : [])].slice(0, 120);
            suiteCfg.lastBlogAutoAt = nowIso;
            createdBlogCount++;
            changed = true;
            actionsTaken.push(`Published organic SEO buying guide: "${newBlog.title}"`);
          }
        } catch {}
      }
    }

    // 6. Zero-Employee AI Customer Inquiry Auto-Responder (handles chatInquiries automatically without staff)
    if (suiteActive && suiteCfg.autoInquiryResponder !== false && Array.isArray(saved.chatInquiries)) {
      const inquiries: any[] = [...saved.chatInquiries];
      for (let i = 0; i < inquiries.length && repliedInquiriesCount < 3; i++) {
        const q = inquiries[i];
        if (!q || q.status !== 'new' || (q.adminReply && String(q.adminReply).trim())) continue;
        const prodMatch = q.productId ? catalog.find((p) => p.id === q.productId) : catalog[0];
        const prodLink = prodMatch ? `${baseOrigin}/?product=${encodeURIComponent(prodMatch.seo?.slug || prodMatch.id)}` : baseOrigin;
        let autoReply = `আসসালামু আলাইকুম ${q.name || 'স্যার/ম্যাম'}, আপনার প্রশ্নের জন্য ধন্যবাদ! ${prodMatch ? `"${prodMatch.titleBn || prodMatch.title}" এর অফার মূল্য মাত্র ৳${prodMatch.price}। ` : ''}সারা বাংলাদেশের ৬৪ জেলায় ক্যাশ অন ডেলিভারিতে অর্ডার করতে পারেন। বিস্তারিত ও অর্ডার লিংক: ${prodLink}`;
        if (process.env.GEMINI_API_KEY) {
          try {
            const aiResp = await ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: `You are an autonomous customer care & sales closer at "${storeName}" in Bangladesh (no human team needed).
Reply politely in 2-3 clear sentences in ${lang === 'en' ? 'English' : 'Bangladeshi Bengali'} to customer "${q.name || 'Buyer'}".
Customer Query: "${String(q.query || '').slice(0, 350)}"
${prodMatch ? `Relevant Product: ${prodMatch.titleBn || prodMatch.title} (Price: ৳${prodMatch.price}, Link: ${prodLink})` : `Store URL: ${baseOrigin}`}
Mention 64-district Cash on Delivery & 7-day replacement warranty. Return plain text only.`
            });
            if (aiResp.text?.trim()) autoReply = aiResp.text.trim();
          } catch {}
        }
        inquiries[i] = {
          ...q,
          adminReply: autoReply,
          status: 'replied',
          repliedAt: nowIso,
          updatedAt: nowIso,
          aiAutoReplied: true
        };
        repliedInquiriesCount++;
        changed = true;
      }
      if (repliedInquiriesCount > 0) {
        saved.chatInquiries = inquiries;
        actionsTaken.push(`Auto-replied to ${repliedInquiriesCount} customer inquiries (zero staff)`);
        broadcastWs({ type: 'inquiries:sync', chatInquiries: saved.chatInquiries });
      }
    }

    // 7. Zero-Employee Automatic Customer Notification Center Promo Broadcaster
    if (suiteActive && suiteCfg.autoPromoNotificationBroadcaster !== false && catalog.length > 0) {
      const lastNotifMs = suiteCfg.lastAutoNotifAt ? new Date(suiteCfg.lastAutoNotifAt).getTime() : 0;
      const notifIntervalMs = 18 * 3600 * 1000;
      const notifDue = nowMs - lastNotifMs >= notifIntervalMs || (Boolean(options.forceAll) && nowMs - lastNotifMs >= 4 * 3600 * 1000);
      if (notifDue) {
        const discounted = catalog.filter((p) => p.originalPrice && p.originalPrice > p.price);
        const pick = (discounted.length > 0 ? discounted : catalog)[Math.floor(Math.random() * (discounted.length > 0 ? discounted.length : catalog.length))];
        const newNotif = {
          id: `notif-auto-${nowMs}`,
          category: pick.originalPrice && pick.originalPrice > pick.price ? 'price_drop' : 'promo',
          title: `Today's AI Deal: ${pick.title} — ৳${Number(pick.price || 0).toLocaleString()}`,
          titleBn: `আজকের ফ্ল্যাশ অফার: ${pick.titleBn || pick.title} — মাত্র ৳${Number(pick.price || 0).toLocaleString()}`,
          message: `64-District Cash on Delivery available with zero advance. Tap to order now!`,
          messageBn: `অগ্রিম পেমেন্ট ছাড়াই ৬৪ জেলায় হোম ডেলিভারি। এখনই অর্ডার করুন!`,
          createdAt: nowIso,
          actionType: 'view_product',
          productId: pick.id,
          oldPrice: pick.originalPrice,
          newPrice: pick.price,
          badgeText: 'AUTO DEAL'
        };
        saved.userNotifications = [newNotif, ...(Array.isArray(saved.userNotifications) ? saved.userNotifications : [])].slice(0, 80);
        suiteCfg.lastAutoNotifAt = nowIso;
        promoNotifCount++;
        changed = true;
        actionsTaken.push(`Broadcasted in-app deal alert for "${pick.title}"`);
        broadcastWs({ type: 'notifications:sync', userNotifications: saved.userNotifications });
      }
    }

    // 8. Automatic Background Multi-Platform BD Lead Collector (Facebook Pages, YouTube BD Creators & Google Search + Quota Guard)
    let collectedLeadsCount = 0;
    if (suiteActive && suiteCfg.autoGoogleLeadCollector !== false) {
      const leadIntervalMs = Math.max(1, Number(suiteCfg.googleLeadIntervalHours) || 6) * 3600 * 1000;
      const lastLeadMs = suiteCfg.lastGoogleLeadAt ? new Date(suiteCfg.lastGoogleLeadAt).getTime() : 0;
      const cooldownUntil = Number((suiteCfg as any).lastGoogleLeadCooldownUntil || 0);
      const isDue = (nowMs - lastLeadMs >= leadIntervalMs || (Boolean(options.forceAll) && nowMs - lastLeadMs >= 15 * 60 * 1000)) && nowMs >= cooldownUntil;
      if (isDue) {
        const keywords = Array.isArray(suiteCfg.googleLeadKeywords) && suiteCfg.googleLeadKeywords.length > 0
          ? suiteCfg.googleLeadKeywords
          : [
              'site:facebook.com women boutique fashion skincare lifestyle shop Bangladesh WhatsApp 01',
              'site:youtube.com gadget tech unboxing review creator Bangladesh business WhatsApp 01',
              'gadget electronics mobile accessories wholesaler Dhaka Bangladesh WhatsApp contact number',
              'site:facebook.com online watch jewelry gift shop Bangladesh WhatsApp number',
              'corporate gift wholesale retailer Chattogram Sylhet Bangladesh WhatsApp'
            ];
        const idx = Number((suiteCfg as any).googleLeadRotationIdx || 0) % keywords.length;
        const rotQuery = keywords[idx];
        const rotSource: 'facebook' | 'youtube' | 'google' = /facebook\.com/i.test(rotQuery)
          ? 'facebook'
          : /youtube\.com|youtuber/i.test(rotQuery)
          ? 'youtube'
          : 'google';
        const gRes = await runGoogleBdLeadCollection(saved, {
          query: rotQuery,
          sourceType: rotSource,
          category:
            rotSource === 'facebook'
              ? 'Auto Facebook BD Page Lead'
              : rotSource === 'youtube'
              ? 'Auto YouTube BD Creator Lead'
              : 'Auto Google BD Shop Lead',
          district: 'Bangladesh',
          maxResults: 12
        });
        suiteCfg.lastGoogleLeadAt = nowIso;
        (suiteCfg as any).googleLeadRotationIdx = (idx + 1) % keywords.length;
        if (gRes.ok) {
          suiteCfg.lastGoogleLeadError = '';
          collectedLeadsCount = gRes.addedCount || 0;
          if (collectedLeadsCount > 0) {
            actionsTaken.push(`Auto-collected ${collectedLeadsCount} BD leads (${rotSource.toUpperCase()})`);
          }
        } else {
          suiteCfg.lastGoogleLeadError = gRes.error || '';
          if (gRes.status === 429) {
            (suiteCfg as any).lastGoogleLeadCooldownUntil = nowMs + 30 * 60 * 1000;
          }
        }
        changed = true;
      }
    }

    // 9. Autonomous Recurring All-Catalog Marketing Dispatch (WhatsApp Cloud API / Messenger Subscribers / n8n / Ready WA Queue)
    let autoAllMarketingDispatched = 0;
    const allMktIntervalMs = Math.max(1, Number(suiteCfg.cycleIntervalHours) || 6) * 3600 * 1000;
    const lastAllMktMs = suiteCfg.lastAllCatalogMarketingAt ? new Date(suiteCfg.lastAllCatalogMarketingAt).getTime() : 0;
    const isAllCatalogDue =
      suiteActive &&
      suiteCfg.autoAllCatalogMarketing !== false &&
      catalog.length > 0 &&
      (createdSocialCount > 0 || options.forceAll || nowMs - lastAllMktMs >= allMktIntervalMs);

    if (isAllCatalogDue) {
      const fbCfg = saved.settings?.socialAutoConfig?.facebook || {};
      const cloudCfg = saved.settings?.marketingSettings?.whatsappCloudApi;
      const n8nCfg = saved.settings?.n8nAutomation;
      const fbPageUrl = fbCfg.pageUrl || 'https://www.facebook.com/buyonebdscom';
      const batchCursor = Math.max(0, Number((suiteCfg as any).allCatalogMsgCursor || 0)) % catalog.length;
      const rotatingBatch: any[] = [];
      for (let i = 0; i < Math.min(6, catalog.length); i++) {
        rotatingBatch.push(catalog[(batchCursor + i) % catalog.length]);
      }
      const topLines = rotatingBatch.map((p: any, i: number) => {
        const slug = p.seo?.slug || p.id;
        return `${i + 1}. *${p.titleBn || p.title}* — ৳${Number(p.price || 0).toLocaleString()} 👉 ${baseOrigin}/?product=${encodeURIComponent(slug)}&utm_source=auto_marketing`;
      });
      const featuredReel = (Array.isArray(saved.socialPosts) ? saved.socialPosts : []).find((sp: any) => sp.videoUrl);
      const allCatalogMsg = `🔥 *${storeName} রেগুলার ক্যাটালগ অফার!*\n৬৪ জেলায় ক্যাশ অন ডেলিভারি:\n\n${topLines.join('\n')}${
        featuredReel?.videoUrl ? `\n\n🎬 Reels ভিডিও: ${normalizeGeneratedMediaUrl(featuredReel.videoUrl, baseOrigin)}` : ''
      }\n📘 Facebook Page: ${fbPageUrl}\n🛒 সব পণ্য: ${baseOrigin}`;

      const waRecipients = [
        ...extractStoreCustomerWaContacts(saved),
        ...(Array.isArray(saved.marketingLeads) ? saved.marketingLeads.filter((l: any) => !l.optOut) : [])
      ].slice(0, 40);

      if (cloudCfg?.enabled && cloudCfg?.phoneNumberId && cloudCfg?.accessToken && waRecipients.length > 0) {
        for (const r of waRecipients.slice(0, 15)) {
          try {
            const waResp = await fetch(`https://graph.facebook.com/v21.0/${cloudCfg.phoneNumberId}/messages`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${cloudCfg.accessToken}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: r.waNumber,
                type: 'text',
                text: { preview_url: true, body: allCatalogMsg }
              })
            });
            if (waResp.ok) autoAllMarketingDispatched++;
          } catch {}
        }
        if (autoAllMarketingDispatched > 0) {
          actionsTaken.push(`Auto-sent all-product offer to ${autoAllMarketingDispatched} WhatsApp contacts`);
        }
      }

      // Auto-send to opted-in Facebook Messenger 24h subscribers when Page Access Token is set
      const messengerList: any[] = Array.isArray(saved.messengerContacts) ? saved.messengerContacts : [];
      if (fbCfg?.accessToken && messengerList.length > 0) {
        let mSent = 0;
        for (const mc of messengerList.filter((m) => m.psid && !m.optOut && m.canAutoReply).slice(0, 15)) {
          try {
            const mResp = await fetch(
              `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(String(fbCfg.accessToken).trim())}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  recipient: { id: mc.psid },
                  message: { text: allCatalogMsg },
                  messaging_type: 'RESPONSE'
                })
              }
            );
            if (mResp.ok) mSent++;
          } catch {}
        }
        if (mSent > 0) {
          autoAllMarketingDispatched += mSent;
          actionsTaken.push(`Auto-sent all-product offer to ${mSent} Messenger contacts`);
        }
      }

      // Push recurring all-catalog campaign payload to n8n webhook if configured
      if (n8nCfg?.enabled && n8nCfg?.masterWebhookUrl && /^https?:\/\//i.test(n8nCfg.masterWebhookUrl)) {
        try {
          await assertSafeExternalUrl(n8nCfg.masterWebhookUrl);
          await fetch(n8nCfg.masterWebhookUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(n8nCfg.webhookSecret ? { 'x-buyonebd-secret': String(n8nCfg.webhookSecret) } : {})
            },
            body: JSON.stringify({
              event: 'buyonebd_regular_all_catalog_campaign',
              storeName,
              originUrl: baseOrigin,
              facebookPageUrl: fbPageUrl,
              message: allCatalogMsg,
              videoUrl: featuredReel?.videoUrl ? normalizeGeneratedMediaUrl(featuredReel.videoUrl, baseOrigin) : '',
              products: rotatingBatch.map((p) => ({
                id: p.id,
                title: p.titleBn || p.title,
                price: p.price,
                url: `${baseOrigin}/?product=${encodeURIComponent(p.seo?.slug || p.id)}`
              })),
              recipients: waRecipients.slice(0, 30).map((r) => ({
                name: r.name,
                phone: r.phone,
                waNumber: r.waNumber,
                waUrl: `https://wa.me/${r.waNumber}?text=${encodeURIComponent(allCatalogMsg)}`
              })),
              triggeredAt: nowIso
            })
          });
          actionsTaken.push('Synced regular all-catalog campaign batch to n8n');
        } catch {}
      }

      suiteCfg.lastAllCatalogMarketingAt = nowIso;
      (suiteCfg as any).allCatalogMsgCursor = (batchCursor + 3) % catalog.length;
      changed = true;
    }

    let logEntry: any = null;
    if (changed || options.forceAll) {
      suiteCfg.lastAutoSweepAt = nowIso;
      saved.settings.autoMarketingSuite = suiteCfg;
      const totalActions =
        dispatchedSocialCount +
        createdSocialCount +
        enrichedSeoCount +
        preparedCartsCount +
        createdBlogCount +
        repliedInquiriesCount +
        promoNotifCount +
        collectedLeadsCount +
        autoAllMarketingDispatched;
      logEntry = {
        id: `amlog-${Date.now()}-${Math.floor(10 + Math.random() * 89)}`,
        trigger: options.trigger || 'background_daemon',
        summary:
          actionsTaken.length > 0
            ? actionsTaken.join(' · ')
            : 'Checked all auto-marketing, Google leads & support queues — everything up to date.',
        details: actionsTaken,
        actionsCount: totalActions,
        timestamp: nowIso
      };
      saved.autoMarketingLogs = [logEntry, ...(Array.isArray(saved.autoMarketingLogs) ? saved.autoMarketingLogs : [])].slice(0, 60);
      saveStoreData(saved);
      broadcastWs({
        type: 'automarketing:sync',
        autoMarketingLogs: saved.autoMarketingLogs,
        socialPosts: saved.socialPosts,
        blogs: saved.blogs,
        marketingLeads: saved.marketingLeads,
        settings: saved.settings
      });
      if (dispatchedSocialCount > 0 || createdSocialCount > 0) {
        broadcastWs({ type: 'social:sync', socialPosts: saved.socialPosts });
      }
    }

    return {
      changed,
      actionsTaken,
      dispatchedSocialCount,
      createdSocialCount,
      enrichedSeoCount,
      preparedCartsCount,
      createdBlogCount,
      repliedInquiriesCount,
      promoNotifCount,
      collectedLeadsCount,
      autoAllMarketingDispatched,
      logEntry
    };
  } finally {
    isAutoMarketingSweepRunning = false;
  }
}

app.get('/api/ai/auto-marketing/logs', requireAdminAuth, (_req, res) => {
  const saved = loadStoreData() || {};
  return res.json({ success: true, logs: saved.autoMarketingLogs || [] });
});

app.post('/api/ai/auto-marketing/run-now', requireAdminAuth, async (req, res) => {
  try {
    const saved = loadStoreData() || {};
    if (req.body?.suiteSettingsOverride && typeof req.body.suiteSettingsOverride === 'object') {
      saved.settings = {
        ...(saved.settings || {}),
        autoMarketingSuite: {
          ...(saved.settings?.autoMarketingSuite || {}),
          ...req.body.suiteSettingsOverride
        }
      };
    }
    if (req.body?.n8nAutomationOverride && typeof req.body.n8nAutomationOverride === 'object') {
      saved.settings = {
        ...(saved.settings || {}),
        n8nAutomation: {
          ...(saved.settings?.n8nAutomation || {}),
          ...req.body.n8nAutomationOverride
        }
      };
    }
    const result = await runAutonomousMarketingSweep(saved, {
      trigger: 'manual_sweep',
      forceAll: true,
      includeBlog: req.body?.includeBlog !== false,
      lang: req.body?.lang === 'en' ? 'en' : 'bn'
    });
    const latest = loadStoreData() || saved;
    return res.json({
      success: true,
      ...result,
      autoMarketingLogs: latest.autoMarketingLogs || [],
      socialPosts: latest.socialPosts || [],
      blogs: latest.blogs || [],
      products: latest.products || [],
      abandonedCarts: latest.abandonedCarts || [],
      chatInquiries: latest.chatInquiries || [],
      userNotifications: latest.userNotifications || [],
      settings: latest.settings || {}
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Autonomous marketing sweep failed' });
  }
});

// Unified Audience: Store Customers + Bangladesh Google/Directory WhatsApp Leads
app.get('/api/marketing/bd-leads', requireAdminAuth, (_req, res) => {
  const saved = loadStoreData() || {};
  const customers = extractStoreCustomerWaContacts(saved);
  const storedLeads: any[] = Array.isArray(saved.marketingLeads) ? saved.marketingLeads : [];
  return res.json({
    success: true,
    customers,
    leads: storedLeads,
    counts: {
      customers: customers.length,
      googleLeads: storedLeads.filter((l) => !l.optOut).length,
      totalReachable: customers.length + storedLeads.filter((l) => !l.optOut).length
    }
  });
});

// Reusable Multi-Source Google Search Grounding Bangladesh Lead Collector (Facebook Pages, YouTube Channels & Google BD Directory)
async function runGoogleBdLeadCollection(
  saved: any,
  params: {
    query?: string;
    category?: string;
    district?: string;
    maxResults?: number;
    sourceType?: 'all' | 'facebook' | 'youtube' | 'google';
  } = {}
): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  addedCount: number;
  addedPagesCount?: number;
  discovered: any[];
  leads: any[];
  groundingSources: { title: string; url: string }[];
  rawSummary?: string;
}> {
  const {
    query = 'gadget electronics wholesaler shop Bangladesh WhatsApp contact number',
    category = 'Gadgets & Electronics',
    district = 'Dhaka',
    maxResults = 15,
    sourceType = 'all'
  } = params;

  const apiKey = String(process.env.GEMINI_API_KEY || saved?.settings?.aiSettings?.geminiApiKey || '').trim();
  const existingLeads: any[] = Array.isArray(saved.marketingLeads) ? [...saved.marketingLeads] : [];
  if (!apiKey) {
    return {
      ok: false,
      status: 400,
      error: 'GEMINI_API_KEY is required on the server to query Google Search grounding for public Bangladesh leads.',
      addedCount: 0,
      discovered: [],
      leads: existingLeads,
      groundingSources: []
    };
  }

  try {
    const genClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1alpha',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });
    const baseQ = String(query || `${category} ${district} Bangladesh WhatsApp contact phone`).trim();
    const scopedQuery =
      sourceType === 'facebook' && !/facebook\.com/i.test(baseQ)
        ? `site:facebook.com ${baseQ} Bangladesh WhatsApp 01`
        : sourceType === 'youtube' && !/youtube\.com/i.test(baseQ)
        ? `site:youtube.com ${baseQ} Bangladesh business WhatsApp 01`
        : sourceType === 'all' && !/facebook\.com|youtube\.com/i.test(baseQ)
        ? `${baseQ} Bangladesh WhatsApp 01 (facebook.com OR youtube.com OR shop)`
        : baseQ;

    const targetDescription =
      sourceType === 'facebook'
        ? 'public Bangladesh Facebook Pages, boutiques, shops, and brand pages'
        : sourceType === 'youtube'
        ? 'public Bangladesh YouTube channels, tech/gadget/lifestyle creators, and product review channels'
        : sourceType === 'google'
        ? 'public Bangladesh businesses, wholesalers, retail shops, and Google directory listings'
        : 'public Bangladesh businesses, Facebook Pages, YouTube channels, wholesalers, and online shops';

    const prompt = `Search Google for real, publicly listed ${targetDescription} matching: "${scopedQuery}" (City/District focus: ${district}, Category: ${category}).
List up to ${Math.min(25, Math.max(5, Number(maxResults) || 15))} real public listings that visibly display a Bangladesh mobile/WhatsApp number (01XXXXXXXXX or +8801XXXXXXXXX).
STRICT RULES:
- ONLY include phone numbers that genuinely appear in the Google Search results you retrieved.
- NEVER invent, guess, or fabricate phone numbers. If a listing has no public phone number in the search results, omit it.
- Output one entry per line in exact format:
  Business or Channel Name | 01XXXXXXXXX | District | Platform or Source URL`;

    const aiResp = await genClient.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }]
      }
    });

    const rawText = String(aiResp.text || '').trim();
    const chunks = aiResp.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const groundingSources = chunks
      .map((c: any) => ({
        title: String(c?.web?.title || '').trim(),
        url: String(c?.web?.uri || '').trim()
      }))
      .filter((s: any) => /^https?:\/\//i.test(s.url));

    const existingCustomers = extractStoreCustomerWaContacts(saved);
    const seenWa = new Set<string>([
      ...existingLeads.map((l) => String(l.waNumber || '')),
      ...existingCustomers.map((c) => String(c.waNumber || ''))
    ]);

    const discovered: any[] = [];
    const nowIso = new Date().toISOString();
    const lines = rawText.split(/\r?\n/);

    for (const line of lines) {
      const matches = line.match(/(?:\+?88[-\s]?)?(01[3-9]\d{2}[-\s]?\d{6})/g);
      if (!matches) continue;
      for (const m of matches) {
        const norm = normalizeBdMobileNumber(m);
        if (!norm.valid || seenWa.has(norm.wa)) continue;
        seenWa.add(norm.wa);

        const parts = line.split('|').map((s) => s.trim()).filter(Boolean);
        const rawName = (parts[0] || '').replace(/^[-*\d.)\s]+/, '').trim();
        const bizDistrict = parts[2] || district || 'Bangladesh';
        const srcHint = parts[3] || '';
        const matchedSource =
          groundingSources.find((gs: any) =>
            srcHint && (gs.url.toLowerCase().includes(srcHint.toLowerCase()) || gs.title.toLowerCase().includes(srcHint.toLowerCase()))
          ) || groundingSources[0];

        const hintUrlCombined = `${srcHint} ${matchedSource?.url || ''}`.toLowerCase();
        const inferredPlatform: 'facebook' | 'youtube' | 'google' = /facebook\.com|fb\.com/.test(hintUrlCombined)
          ? 'facebook'
          : /youtube\.com|youtu\.be/.test(hintUrlCombined)
          ? 'youtube'
          : sourceType === 'facebook' || sourceType === 'youtube'
          ? sourceType
          : 'google';

        discovered.push({
          id: `glead-${norm.wa}-${Date.now().toString(36)}`,
          name: rawName && !/^\+?88?01/.test(rawName) ? rawName.slice(0, 90) : `${category} Contact (${norm.local})`,
          phone: norm.local,
          waNumber: norm.wa,
          district: bizDistrict.slice(0, 60),
          category,
          kind: 'google_lead',
          platformSource: inferredPlatform,
          sourceLabel:
            matchedSource?.title ||
            srcHint ||
            (inferredPlatform === 'facebook'
              ? 'Facebook Public Page'
              : inferredPlatform === 'youtube'
              ? 'YouTube BD Channel'
              : 'Google Search Grounding'),
          sourceUrl: matchedSource?.url || (/^https?:\/\//i.test(srcHint) ? srcHint : undefined),
          optOut: false,
          createdAt: nowIso
        });
      }
    }

    // Record discovered public Facebook pages into messengerContacts for outreach tracking
    const contacts: any[] = Array.isArray(saved.messengerContacts) ? [...saved.messengerContacts] : [];
    const existingFbUrls = new Set(contacts.map((c) => String(c.profileUrl || '')));
    let addedPagesCount = 0;
    for (const src of groundingSources) {
      if (/facebook\.com/i.test(src.url) && !existingFbUrls.has(src.url)) {
        existingFbUrls.add(src.url);
        contacts.unshift({
          id: `fbpage-${Date.now().toString(36)}-${addedPagesCount}`,
          psid: '',
          name: src.title || 'Public Bangladesh Facebook Page',
          segment: /women|fashion|boutique|beauty|skincare|ladies|saree|jewelry/i.test(baseQ) ? 'women_fashion_buyer' : 'boutique_page',
          profileUrl: src.url,
          source: 'google_women_niche',
          lastInteractionAt: nowIso,
          canAutoReply: false
        });
        addedPagesCount++;
      }
    }

    if (discovered.length > 0 || addedPagesCount > 0) {
      if (discovered.length > 0) {
        saved.marketingLeads = [...discovered, ...existingLeads].slice(0, 1000);
        saved.autoMarketingLogs = [
          {
            id: `amlog-glead-${Date.now()}`,
            trigger: 'manual_sweep',
            summary: `${sourceType.toUpperCase()} BD Search discovered ${discovered.length} public WhatsApp lead(s) for "${baseQ}"`,
            details: discovered.slice(0, 10).map((d) => `${d.name} (${d.phone}) [${d.platformSource}]`),
            actionsCount: discovered.length,
            timestamp: nowIso
          },
          ...(Array.isArray(saved.autoMarketingLogs) ? saved.autoMarketingLogs : [])
        ].slice(0, 60);
      }
      if (addedPagesCount > 0) {
        saved.messengerContacts = contacts.slice(0, 500);
      }
      saveStoreData(saved);
      if (discovered.length > 0) broadcastWs({ type: 'marketingLeads:sync', marketingLeads: saved.marketingLeads });
    }

    return {
      ok: true,
      status: 200,
      addedCount: discovered.length,
      addedPagesCount,
      discovered,
      leads: saved.marketingLeads || existingLeads,
      groundingSources,
      rawSummary: rawText
    };
  } catch (err: any) {
    const rawMsg = String(err?.message || 'Google BD lead search failed');
    const isQuota = /429|RESOURCE_EXHAUSTED|quota/i.test(rawMsg);
    return {
      ok: false,
      status: isQuota ? 429 : 500,
      error: isQuota
        ? 'Gemini Google Search quota temporarily reached (HTTP 429). Please retry in a moment or paste/import public BD numbers below.'
        : rawMsg.slice(0, 260),
      addedCount: 0,
      discovered: [],
      leads: existingLeads,
      groundingSources: []
    };
  }
}

// Collect Real Public Bangladesh Business/Channel WhatsApp & Contact Numbers via Multi-Source Google Search Grounding (FB, YouTube & Google)
app.post('/api/marketing/bd-leads/collect-google', requireAdminAuth, async (req, res) => {
  const saved = loadStoreData() || {};
  const result = await runGoogleBdLeadCollection(saved, req.body || {});
  if (!result.ok) {
    return res.status(result.status).json({ success: false, error: result.error });
  }
  return res.json({
    success: true,
    addedCount: result.addedCount,
    discovered: result.discovered,
    leads: result.leads,
    groundingSources: result.groundingSources,
    rawSummary: result.rawSummary
  });
});

// Meta Facebook Page Messenger Webhook Verification (buyonebdscom)
app.get('/api/facebook/messenger-webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const savedStore = loadStoreData() || {};
  const expectedToken =
    savedStore?.settings?.socialAutoConfig?.facebook?.verifyToken ||
    process.env.META_VERIFY_TOKEN ||
    'buyonebd_messenger_verify_2026';

  if (mode === 'subscribe' && token === expectedToken) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// Meta Facebook Page Messenger + Instagram DM Incoming Webhook -> Instant Auto-Reply from Website Catalog
app.post('/api/facebook/messenger-webhook', async (req, res) => {
  try {
    const body = req.body || {};
    if (body.object !== 'page' && body.object !== 'instagram') {
      return res.sendStatus(200);
    }
    const isInstagram = body.object === 'instagram';
    const platformKey: SocialInboxChannel = isInstagram ? 'instagram' : 'messenger';
    const saved = loadStoreData() || {};
    const fbCfg = saved?.settings?.socialAutoConfig?.facebook || {};
    const igCfg = saved?.settings?.socialAutoConfig?.instagram || {};
    const originUrl = resolvePublicOrigin(req, saved);
    const contacts: any[] = Array.isArray(saved.messengerContacts) ? [...saved.messengerContacts] : [];
    const messages: any[] = Array.isArray(saved.messengerMessages) ? [...saved.messengerMessages] : [];
    const pageToken = String((isInstagram ? igCfg.accessToken : '') || fbCfg.accessToken || '').trim();
    const autoReplyOn = isChannelAutoReplyEnabled(saved, platformKey);

    for (const entry of Array.isArray(body.entry) ? body.entry : []) {
      for (const ev of Array.isArray(entry.messaging) ? entry.messaging : []) {
        const senderId = String(ev?.sender?.id || '').trim();
        const textBody = String(ev?.message?.text || ev?.postback?.title || '').trim();
        if (!senderId || ev?.message?.is_echo || !textBody) continue;

        let senderName = `${isInstagram ? 'IG User' : 'FB User'} ${senderId.slice(-6)}`;
        if (pageToken) {
          try {
            const profRes = await fetch(
              `https://graph.facebook.com/v21.0/${encodeURIComponent(senderId)}?fields=first_name,last_name,name,username&access_token=${encodeURIComponent(pageToken)}`
            );
            const profJson: any = await profRes.json().catch(() => ({}));
            if (profRes.ok && (profJson?.name || profJson?.username || profJson?.first_name)) {
              senderName = String(profJson.name || profJson.username || `${profJson.first_name || ''} ${profJson.last_name || ''}`).trim();
            }
          } catch {}
        }

        const isWomenNiche = /women|female|ladies|girl|saree|kurti|hijab|bag|beauty|skincare|gift|মেয়ে|মহিলা|শাড়ি|ব্যাগ|বিউটি/i.test(textBody);
        const nowIso = new Date().toISOString();
        const existingIdx = contacts.findIndex((c) => c.psid === senderId);
        const contactEntry = {
          id: `msg-psid-${senderId}`,
          psid: senderId,
          name: senderName,
          segment: isWomenNiche ? 'women_fashion_buyer' : 'general_buyer',
          source: 'messenger_webhook',
          lastInteractionAt: nowIso,
          lastMessageText: textBody.slice(0, 200),
          canAutoReply: true,
          optOut: existingIdx >= 0 ? Boolean(contacts[existingIdx].optOut) : false
        };
        if (existingIdx >= 0) contacts[existingIdx] = contactEntry;
        else contacts.unshift(contactEntry);

        const inboundEntry = {
          id: `m-in-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          psid: senderId,
          senderName,
          direction: 'inbound',
          sender: 'user',
          text: textBody,
          status: 'received',
          timestamp: nowIso
        };
        messages.push(inboundEntry);

        if (autoReplyOn && !contactEntry.optOut) {
          const replyText = await generateWebsiteCatalogAutoReply(saved, textBody, {
            customerName: senderName,
            originUrl,
            channel: platformKey
          });
          let replyStatus: 'sent' | 'queued' | 'failed' = 'queued';
          if (pageToken) {
            try {
              const sendRes = await fetch(
                `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(pageToken)}`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    recipient: { id: senderId },
                    message: { text: replyText },
                    messaging_type: 'RESPONSE'
                  })
                }
              );
              replyStatus = sendRes.ok ? 'sent' : 'failed';
            } catch {
              replyStatus = 'failed';
            }
          }
          messages.push({
            id: `m-out-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            psid: senderId,
            senderName,
            direction: 'outbound',
            sender: 'ai',
            text: replyText,
            status: replyStatus,
            timestamp: new Date().toISOString()
          });
          recordSocialInboxPair(saved, {
            platform: platformKey,
            senderId,
            senderName,
            inboundText: textBody,
            replyText,
            replyStatus
          });
        } else {
          recordSocialInboxPair(saved, {
            platform: platformKey,
            senderId,
            senderName,
            inboundText: textBody
          });
        }
      }
    }

    saved.messengerContacts = contacts.slice(0, 500);
    saved.messengerMessages = messages.slice(-500);
    saveStoreData(saved);
    broadcastWs({
      type: 'messenger:sync',
      messengerContacts: saved.messengerContacts,
      messengerMessages: saved.messengerMessages
    });
    broadcastWs({ type: 'socialInbox:sync', socialInboxMessages: saved.socialInboxMessages });
    return res.sendStatus(200);
  } catch (err) {
    console.error('Messenger/IG webhook error:', err);
    return res.sendStatus(200);
  }
});

// Telegram Bot Incoming Webhook -> Instant Auto-Reply from Website Catalog
app.get('/api/telegram/webhook', (_req, res) => {
  return res.json({ success: true, status: 'Telegram Bot Auto-Reply Webhook Active' });
});

app.post('/api/telegram/webhook', async (req, res) => {
  try {
    const clean = sanitizeInput(req.body || {});
    const msg = clean?.message || clean?.edited_message;
    const chatId = msg?.chat?.id ? String(msg.chat.id) : '';
    const textBody = String(msg?.text || msg?.caption || '').trim();
    if (!chatId || !textBody || msg?.from?.is_bot) {
      return res.sendStatus(200);
    }
    const senderName =
      [msg?.from?.first_name, msg?.from?.last_name].filter(Boolean).join(' ').trim() ||
      (msg?.from?.username ? `@${msg.from.username}` : `Telegram ${chatId}`);

    const saved = loadStoreData() || {};
    const originUrl = resolvePublicOrigin(req, saved);
    const tgToken = String(saved?.settings?.socialAutoConfig?.telegram?.accessToken || '').trim();

    if (isChannelAutoReplyEnabled(saved, 'telegram')) {
      const replyText = await generateWebsiteCatalogAutoReply(saved, textBody, {
        customerName: senderName,
        originUrl,
        channel: 'telegram'
      });
      let replyStatus: 'sent' | 'queued' | 'failed' = 'queued';
      if (tgToken) {
        try {
          const tgResp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(tgToken)}/sendMessage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: replyText,
              disable_web_page_preview: false
            })
          });
          replyStatus = tgResp.ok ? 'sent' : 'failed';
        } catch {
          replyStatus = 'failed';
        }
      }
      recordSocialInboxPair(saved, {
        platform: 'telegram',
        senderId: chatId,
        senderName,
        inboundText: textBody,
        replyText,
        replyStatus
      });
    } else {
      recordSocialInboxPair(saved, {
        platform: 'telegram',
        senderId: chatId,
        senderName,
        inboundText: textBody
      });
    }

    saveStoreData(saved);
    broadcastWs({ type: 'socialInbox:sync', socialInboxMessages: saved.socialInboxMessages });
    return res.json({ success: true });
  } catch {
    return res.sendStatus(200);
  }
});

// Universal Omnichannel Social Auto-Reply Webhook (TikTok, YouTube, Instagram, Messenger, WhatsApp, Telegram via Make/n8n/Zapier)
app.post('/api/social/inbox-webhook', async (req, res) => {
  try {
    const clean = sanitizeInput(req.body || {});
    const rawPlat = String(clean.platform || 'tiktok').trim().toLowerCase();
    const allowedPlats: SocialInboxChannel[] = ['facebook', 'messenger', 'instagram', 'tiktok', 'youtube', 'telegram', 'whatsapp', 'chat'];
    const platform: SocialInboxChannel = (allowedPlats.includes(rawPlat as SocialInboxChannel) ? rawPlat : 'tiktok') as SocialInboxChannel;

    const saved = loadStoreData() || {};
    const expectedSecret = String(saved?.settings?.n8nAutomation?.webhookSecret || '').trim();
    const providedSecret = String(req.headers['x-webhook-secret'] || req.query?.secret || clean.secret || '').trim();
    if (providedSecret && expectedSecret && providedSecret !== expectedSecret) {
      return res.status(403).json({ success: false, error: 'Invalid webhook secret' });
    }

    const senderId = String(clean.senderId || clean.from || clean.psid || clean.handle || 'social_user').trim();
    const senderName = String(clean.senderName || clean.author || clean.username || senderId).trim();
    const incomingText = String(clean.text || clean.message || clean.comment || '').trim();
    const productId = clean.productId ? String(clean.productId).trim() : undefined;
    const callbackUrl = String(clean.callbackUrl || clean.replyWebhookUrl || '').trim();

    if (!incomingText) {
      return res.status(400).json({ success: false, error: 'Incoming message text is required.' });
    }

    const originUrl = resolvePublicOrigin(req, saved);
    let replyText = '';
    let replyStatus: 'sent' | 'queued' | 'failed' = 'queued';

    if (isChannelAutoReplyEnabled(saved, platform)) {
      replyText = await generateWebsiteCatalogAutoReply(saved, incomingText, {
        customerName: senderName,
        productId,
        originUrl,
        channel: platform
      });

      if (callbackUrl && /^https?:\/\//i.test(callbackUrl)) {
        try {
          await assertSafeExternalUrl(callbackUrl);
          const cbResp = await fetch(callbackUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ platform, senderId, senderName, replyText, timestamp: new Date().toISOString() })
          });
          replyStatus = cbResp.ok ? 'sent' : 'failed';
        } catch {
          replyStatus = 'failed';
        }
      } else if ((platform === 'messenger' || platform === 'instagram' || platform === 'facebook') && senderId) {
        const token = String(
          (platform === 'instagram' ? saved?.settings?.socialAutoConfig?.instagram?.accessToken : '') ||
            saved?.settings?.socialAutoConfig?.facebook?.accessToken ||
            ''
        ).trim();
        if (token) {
          try {
            const sendRes = await fetch(`https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(token)}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ recipient: { id: senderId }, message: { text: replyText }, messaging_type: 'RESPONSE' })
            });
            replyStatus = sendRes.ok ? 'sent' : 'failed';
          } catch {
            replyStatus = 'failed';
          }
        }
      } else if (platform === 'telegram' && senderId) {
        const tgToken = String(saved?.settings?.socialAutoConfig?.telegram?.accessToken || '').trim();
        if (tgToken) {
          try {
            const tgRes = await fetch(`https://api.telegram.org/bot${encodeURIComponent(tgToken)}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chat_id: senderId, text: replyText })
            });
            replyStatus = tgRes.ok ? 'sent' : 'failed';
          } catch {
            replyStatus = 'failed';
          }
        }
      } else if (platform === 'whatsapp' && senderId) {
        const cloudCfg = saved?.settings?.marketingSettings?.whatsappCloudApi;
        const waDigits = senderId.replace(/[^0-9]/g, '');
        if (cloudCfg?.enabled && cloudCfg?.phoneNumberId && cloudCfg?.accessToken && waDigits.length >= 10) {
          try {
            const waResp = await fetch(`https://graph.facebook.com/v21.0/${cloudCfg.phoneNumberId}/messages`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${cloudCfg.accessToken}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                messaging_product: 'whatsapp',
                recipient_type: 'individual',
                to: waDigits,
                type: 'text',
                text: { preview_url: true, body: replyText }
              })
            });
            replyStatus = waResp.ok ? 'sent' : 'failed';
          } catch {
            replyStatus = 'failed';
          }
        }
      } else {
        const chWebhook = String(saved?.settings?.socialAutoConfig?.[platform]?.webhookUrl || saved?.settings?.n8nAutomation?.masterWebhookUrl || '').trim();
        if (chWebhook && /^https?:\/\//i.test(chWebhook)) {
          try {
            await assertSafeExternalUrl(chWebhook);
            const chResp = await fetch(chWebhook, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'buyonebd_social_autoreply',
                platform,
                senderId,
                senderName,
                incomingText,
                replyText,
                timestamp: new Date().toISOString()
              })
            });
            replyStatus = chResp.ok ? 'sent' : 'failed';
          } catch {
            replyStatus = 'failed';
          }
        }
      }

      recordSocialInboxPair(saved, {
        platform,
        senderId,
        senderName,
        inboundText: incomingText,
        replyText,
        replyStatus,
        productId
      });
    } else {
      recordSocialInboxPair(saved, {
        platform,
        senderId,
        senderName,
        inboundText: incomingText,
        productId
      });
    }

    saveStoreData(saved);
    broadcastWs({ type: 'socialInbox:sync', socialInboxMessages: saved.socialInboxMessages });
    return res.json({
      success: true,
      platform,
      autoReplied: Boolean(replyText),
      status: replyStatus,
      replyText,
      socialInboxMessages: saved.socialInboxMessages || []
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Social inbox webhook failed' });
  }
});

// Admin: Get Unified Omnichannel Auto-Reply Inbox & Webhook URLs
app.get('/api/social/inbox', requireAdminAuth, (req, res) => {
  const saved = loadStoreData() || {};
  const originUrl = resolvePublicOrigin(req, saved);
  return res.json({
    success: true,
    messages: Array.isArray(saved.socialInboxMessages) ? saved.socialInboxMessages : [],
    webhooks: {
      messengerAndIg: `${originUrl}/api/facebook/messenger-webhook`,
      whatsapp: `${originUrl}/api/whatsapp/webhook`,
      telegram: `${originUrl}/api/telegram/webhook`,
      universalSocial: `${originUrl}/api/social/inbox-webhook`
    }
  });
});

// Admin: Test Instant Auto-Reply Across Any Social Channel (Messenger, WhatsApp, IG, TikTok, YouTube, Telegram)
app.post('/api/social/test-autoreply', requireAdminAuth, async (req, res) => {
  try {
    const clean = sanitizeInput(req.body || {});
    const rawPlat = String(clean.platform || 'messenger').trim().toLowerCase();
    const allowedPlats: SocialInboxChannel[] = ['facebook', 'messenger', 'instagram', 'tiktok', 'youtube', 'telegram', 'whatsapp', 'chat'];
    const platform: SocialInboxChannel = (allowedPlats.includes(rawPlat as SocialInboxChannel) ? rawPlat : 'messenger') as SocialInboxChannel;
    const incomingText = String(clean.message || 'ভাইয়া প্রোডাক্টের দাম কত? ডেলিভারি চার্জ কেমন?').trim();
    const senderName = String(clean.senderName || 'Test Customer').trim();
    const saveToInbox = clean.saveToInbox !== false;

    const saved = loadStoreData() || {};
    const originUrl = resolvePublicOrigin(req, saved);
    const replyText = await generateWebsiteCatalogAutoReply(saved, incomingText, {
      customerName: senderName,
      productId: clean.productId ? String(clean.productId).trim() : undefined,
      originUrl,
      channel: platform
    });

    if (saveToInbox) {
      recordSocialInboxPair(saved, {
        platform,
        senderId: `test-${platform}`,
        senderName,
        inboundText: incomingText,
        replyText,
        replyStatus: 'queued'
      });
      saveStoreData(saved);
      broadcastWs({ type: 'socialInbox:sync', socialInboxMessages: saved.socialInboxMessages });
    }

    return res.json({
      success: true,
      platform,
      replyText,
      messages: Array.isArray(saved.socialInboxMessages) ? saved.socialInboxMessages : []
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Test auto-reply failed' });
  }
});

// Admin: Get Messenger Contacts, Threads & Webhook URL
app.get('/api/facebook/messenger-audience', requireAdminAuth, (req, res) => {
  const saved = loadStoreData() || {};
  const originUrl = resolvePublicOrigin(req, saved);
  const fbCfg = saved?.settings?.socialAutoConfig?.facebook || {};
  return res.json({
    success: true,
    contacts: Array.isArray(saved.messengerContacts) ? saved.messengerContacts : [],
    messages: Array.isArray(saved.messengerMessages) ? saved.messengerMessages : [],
    fbPageUrl: fbCfg.pageUrl || 'https://www.facebook.com/buyonebdscom',
    webhookUrl: `${originUrl}/api/facebook/messenger-webhook`,
    verifyTokenConfigured: Boolean(fbCfg.verifyToken),
    pageTokenConfigured: Boolean(fbCfg.accessToken)
  });
});

// Admin: Discover Public Bangladesh Women's Niche Facebook Pages, Boutiques & Business WhatsApp Contacts via Google Search Grounding
app.post('/api/facebook/women-niche/discover', requireAdminAuth, async (req, res) => {
  const {
    niche = 'women fashion boutique skincare jewelry gift shop Bangladesh Facebook page WhatsApp',
    district = 'Dhaka'
  } = req.body || {};
  const saved = loadStoreData() || {};
  const gRes = await runGoogleBdLeadCollection(saved, {
    query: `${niche} site:facebook.com OR WhatsApp 01`,
    category: "Women's Fashion & Boutiques (FB/BD)",
    district,
    maxResults: 15
  });

  if (!gRes.ok) {
    return res.status(gRes.status).json({
      success: false,
      error: gRes.error,
      groundingSources: []
    });
  }

  // Also record any genuine public Facebook page URLs found in groundingChunks into messengerContacts (boutique_page segment)
  const contacts: any[] = Array.isArray(saved.messengerContacts) ? [...saved.messengerContacts] : [];
  const existingUrls = new Set(contacts.map((c) => String(c.profileUrl || '')));
  let pagesAdded = 0;
  for (const src of gRes.groundingSources) {
    if (/facebook\.com/i.test(src.url) && !existingUrls.has(src.url)) {
      existingUrls.add(src.url);
      contacts.unshift({
        id: `fbpage-${Date.now().toString(36)}-${pagesAdded}`,
        psid: '',
        name: src.title || 'Public Bangladesh Boutique Page',
        segment: 'boutique_page',
        profileUrl: src.url,
        source: 'google_women_niche',
        lastInteractionAt: new Date().toISOString(),
        canAutoReply: false
      });
      pagesAdded++;
    }
  }
  if (pagesAdded > 0) {
    saved.messengerContacts = contacts.slice(0, 500);
    saveStoreData(saved);
  }

  return res.json({
    success: true,
    addedLeadsCount: gRes.addedCount,
    addedPagesCount: pagesAdded,
    discoveredLeads: gRes.discovered,
    leads: gRes.leads,
    contacts: saved.messengerContacts || contacts,
    groundingSources: gRes.groundingSources
  });
});

// Admin: Auto-Send All Catalog Products to Active Facebook Page Messenger Contacts (within Meta policy + n8n fallback)
app.post('/api/facebook/messenger-broadcast', requireAdminAuth, async (req, res) => {
  try {
    const { customMessage = '', allProducts = true, productId } = req.body || {};
    const saved = loadStoreData() || {};
    const originUrl = resolvePublicOrigin(req, saved);
    const storeName = saved?.settings?.storeName || 'BuyOne BD';
    const fbCfg = saved?.settings?.socialAutoConfig?.facebook || {};
    const fbPageUrl = fbCfg.pageUrl || 'https://www.facebook.com/buyonebdscom';
    const catalog = getVisibleCatalogProducts(saved).filter((p: any) => Number(p.stock ?? 0) > 0);
    const prod = catalog.find((p: any) => p.id === productId) || catalog[0];

    let textMsg = String(customMessage || '').trim();
    if (!textMsg) {
      if (allProducts && catalog.length > 0) {
        const lines = catalog.slice(0, 6).map((p: any, i: number) => {
          const slug = p.seo?.slug || p.id;
          return `${i + 1}. ${p.titleBn || p.title} — ৳${Number(p.price || 0).toLocaleString()} 👉 ${originUrl}/?product=${encodeURIComponent(slug)}&utm_source=messenger&utm_medium=auto`;
        });
        textMsg = `🔥 ${storeName} স্পেশাল অফার! ৬৪ জেলায় ক্যাশ অন ডেলিভারি:\n\n${lines.join('\n')}\n\n📘 Page: ${fbPageUrl}`;
      } else if (prod) {
        const slug = prod.seo?.slug || prod.id;
        textMsg = `🔥 ${prod.titleBn || prod.title} — মাত্র ৳${Number(prod.price || 0).toLocaleString()}!\n👉 অর্ডার লিংক: ${originUrl}/?product=${encodeURIComponent(slug)}\n📘 ${fbPageUrl}`;
      } else {
        textMsg = `🔥 ${storeName}: ${originUrl} | Page: ${fbPageUrl}`;
      }
    }

    const contacts: any[] = Array.isArray(saved.messengerContacts) ? saved.messengerContacts : [];
    const activeSubscribers = contacts.filter((c) => c.psid && !c.optOut && c.canAutoReply);
    const pageToken = String(fbCfg.accessToken || '').trim();
    const messages: any[] = Array.isArray(saved.messengerMessages) ? [...saved.messengerMessages] : [];

    let sentCount = 0;
    let failedCount = 0;
    const nowIso = new Date().toISOString();

    for (const c of activeSubscribers.slice(0, 50)) {
      let status: 'sent' | 'queued' | 'failed' = 'queued';
      if (pageToken) {
        try {
          const resp = await fetch(
            `https://graph.facebook.com/v21.0/me/messages?access_token=${encodeURIComponent(pageToken)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                recipient: { id: c.psid },
                message: { text: textMsg },
                messaging_type: 'RESPONSE'
              })
            }
          );
          if (resp.ok) {
            status = 'sent';
            sentCount++;
          } else {
            status = 'failed';
            failedCount++;
          }
        } catch {
          status = 'failed';
          failedCount++;
        }
      }
      messages.push({
        id: `m-bcast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        psid: c.psid,
        senderName: c.name,
        direction: 'outbound',
        sender: 'admin',
        text: textMsg,
        status,
        timestamp: nowIso
      });
    }

    saved.messengerMessages = messages.slice(-500);
    saveStoreData(saved);
    broadcastWs({ type: 'messenger:sync', messengerMessages: saved.messengerMessages });

    return res.json({
      success: true,
      subscriberCount: activeSubscribers.length,
      sentCount,
      failedCount,
      pageTokenConfigured: Boolean(pageToken),
      messageText: textMsg,
      fbPageUrl,
      messengerInboxUrl: 'https://business.facebook.com/latest/inbox/messenger'
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Messenger broadcast failed' });
  }
});

// Import / Paste Public Directory or Business Card Numbers cleanly (BD 01XXXXXXXXX validation)
app.post('/api/marketing/bd-leads/import', requireAdminAuth, (req, res) => {
  try {
    const { rawText = '', category = 'Imported BD Directory', district = 'Bangladesh', sourceLabel = 'Manual BD Directory' } = req.body || {};
    const saved = loadStoreData() || {};
    const existingLeads: any[] = Array.isArray(saved.marketingLeads) ? [...saved.marketingLeads] : [];
    const seenWa = new Set<string>(existingLeads.map((l) => String(l.waNumber || '')));
    const added: any[] = [];
    const nowIso = new Date().toISOString();

    for (const line of String(rawText || '').split(/\r?\n/)) {
      const matches = line.match(/(?:\+?88[-\s]?)?(01[3-9]\d{2}[-\s]?\d{6})/g);
      if (!matches) continue;
      for (const m of matches) {
        const norm = normalizeBdMobileNumber(m);
        if (!norm.valid || seenWa.has(norm.wa)) continue;
        seenWa.add(norm.wa);
        const nameGuess = line
          .replace(m, '')
          .replace(/[,|;\t]+/g, ' ')
          .trim()
          .slice(0, 80);
        added.push({
          id: `dlead-${norm.wa}-${Date.now().toString(36)}`,
          name: nameGuess || `BD Contact (${norm.local})`,
          phone: norm.local,
          waNumber: norm.wa,
          district,
          category,
          kind: 'directory',
          sourceLabel,
          optOut: false,
          createdAt: nowIso
        });
      }
    }

    saved.marketingLeads = [...added, ...existingLeads].slice(0, 1000);
    saveStoreData(saved);
    broadcastWs({ type: 'marketingLeads:sync', marketingLeads: saved.marketingLeads });
    return res.json({ success: true, addedCount: added.length, added, leads: saved.marketingLeads });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'Import failed' });
  }
});

app.post('/api/marketing/bd-leads/toggle-optout', requireAdminAuth, (req, res) => {
  const { id, optOut } = req.body || {};
  const saved = loadStoreData() || {};
  saved.marketingLeads = (Array.isArray(saved.marketingLeads) ? saved.marketingLeads : []).map((l: any) =>
    l.id === id ? { ...l, optOut: Boolean(optOut) } : l
  );
  saveStoreData(saved);
  broadcastWs({ type: 'marketingLeads:sync', marketingLeads: saved.marketingLeads });
  return res.json({ success: true, leads: saved.marketingLeads });
});

app.delete('/api/marketing/bd-leads/:id', requireAdminAuth, (req, res) => {
  const { id } = req.params;
  const saved = loadStoreData() || {};
  saved.marketingLeads = (Array.isArray(saved.marketingLeads) ? saved.marketingLeads : []).filter((l: any) => l.id !== id);
  const delLeads: string[] = Array.isArray(saved.deletedLeadIds) ? saved.deletedLeadIds : [];
  saved.deletedLeadIds = Array.from(new Set([id, ...delLeads])).slice(0, 400);
  saved.storeDataVersion = Date.now();
  saved.lastUpdated = new Date().toISOString();
  saveStoreData(saved);
  broadcastWs({ type: 'marketingLeads:sync', marketingLeads: saved.marketingLeads });
  broadcastWs({ type: 'cache:purge', dataVersion: saved.storeDataVersion, reason: 'delete_lead' });
  return res.json({ success: true, leads: saved.marketingLeads, storeDataVersion: saved.storeDataVersion });
});

// Viral Product + Reel + Facebook Page WhatsApp Customer & BD Lead Broadcast
app.post('/api/marketing/whatsapp/broadcast-viral', requireAdminAuth, async (req, res) => {
  try {
    const {
      targetGroup = 'all', // 'customers' | 'google_leads' | 'all' | 'selected'
      selectedPhones = [],
      productId,
      allProducts = false,
      customMessage = '',
      includeFacebookPage = true,
      dispatchViaCloudApi = true
    } = req.body || {};

    const saved = loadStoreData() || {};
    const originUrl = resolvePublicOrigin(req, saved);
    const storeName = saved?.settings?.storeName || 'BuyOne BD';
    const fbCfg = saved?.settings?.socialAutoConfig?.facebook || {};
    const fbPageUrl = fbCfg.pageUrl || (String(fbCfg.pageOrChannelId || '').includes('facebook.com') ? fbCfg.pageOrChannelId : 'https://www.facebook.com/buyonebdscom');
    const visibleCatalog = getVisibleCatalogProducts(saved);
    const activeCatalog = visibleCatalog.filter((p: any) => Number(p.stock ?? 0) > 0);
    const catalog = activeCatalog.length > 0 ? activeCatalog : visibleCatalog;
    const prod = catalog.find((p: any) => p.id === productId) || catalog[0];

    const matchingReelPost = prod
      ? (Array.isArray(saved.socialPosts) ? saved.socialPosts : []).find((p: any) => p.productId === prod.id && (p.videoUrl || p.bannerUrl))
      : null;

    let finalMessage = String(customMessage || '').trim();
    if (!finalMessage) {
      if (allProducts && catalog.length > 1) {
        const topLines = catalog.slice(0, 6).map((p: any, idx: number) => {
          const slug = p.seo?.slug || p.id;
          return `${idx + 1}. *${p.titleBn || p.title}* — ৳${Number(p.price || 0).toLocaleString()} 👉 ${originUrl}/?product=${encodeURIComponent(slug)}&utm_source=whatsapp&utm_medium=viral_catalog`;
        });
        finalMessage = `🔥 *${storeName} ভাইরাল ক্যাটালগ অফার!*\nঅগ্রিম টাকা ছাড়াই ৬৪ জেলায় ক্যাশ অন ডেলিভারি:\n\n${topLines.join('\n')}${includeFacebookPage ? `\n\n📘 আমাদের Facebook Page (Reels ও অফার): ${fbPageUrl}` : ''}`;
      } else if (prod) {
        const slug = prod.seo?.slug || prod.id;
        const pUrl = `${originUrl}/?product=${encodeURIComponent(slug)}&utm_source=whatsapp&utm_medium=viral_broadcast`;
        finalMessage = `🔥 *${prod.titleBn || prod.title}* — মাত্র *৳${Number(prod.price || 0).toLocaleString()}*!\n🚚 ৬৪ জেলায় ক্যাশ অন ডেলিভারি (প্রোডাক্ট হাতে পেয়ে চেক করে পেমেন্ট)।\n👉 সরাসরি অর্ডার: ${pUrl}${matchingReelPost?.videoUrl ? `\n🎬 Reels ভিডিও দেখুন: ${matchingReelPost.videoUrl}` : ''}${includeFacebookPage ? `\n📘 Facebook Page: ${fbPageUrl}` : ''}`;
      } else {
        finalMessage = `🔥 *${storeName}* — সেরা দামে অরিজিনাল পণ্য কিনুন ৬৪ জেলায় ক্যাশ অন ডেলিভারিতে!\n🛒 ${originUrl}${includeFacebookPage ? `\n📘 ${fbPageUrl}` : ''}`;
      }
    }

    const customers = extractStoreCustomerWaContacts(saved);
    const leads: any[] = (Array.isArray(saved.marketingLeads) ? saved.marketingLeads : []).filter((l: any) => !l.optOut);
    const selectedSet = new Set(
      (Array.isArray(selectedPhones) ? selectedPhones : [])
        .map((p) => normalizeBdMobileNumber(p).wa)
        .filter(Boolean)
    );

    const recipientsMap = new Map<string, any>();
    if (targetGroup === 'customers' || targetGroup === 'all') {
      customers.forEach((c) => recipientsMap.set(c.waNumber, c));
    }
    if (targetGroup === 'google_leads' || targetGroup === 'all') {
      leads.forEach((l: any) => {
        if (!recipientsMap.has(l.waNumber)) recipientsMap.set(l.waNumber, l);
      });
    }
    if (targetGroup === 'selected' && selectedSet.size > 0) {
      [...customers, ...leads].forEach((r) => {
        if (selectedSet.has(r.waNumber)) recipientsMap.set(r.waNumber, r);
      });
      selectedSet.forEach((wa) => {
        if (!recipientsMap.has(wa)) {
          recipientsMap.set(wa, { id: `sel-${wa}`, name: wa.slice(-11), phone: wa.slice(-11), waNumber: wa, kind: 'directory' });
        }
      });
    }

    const recipients = Array.from(recipientsMap.values()).slice(0, 100);
    const cloudCfg = saved?.settings?.marketingSettings?.whatsappCloudApi;
    const cloudReady = Boolean(dispatchViaCloudApi && cloudCfg?.enabled && cloudCfg?.phoneNumberId && cloudCfg?.accessToken);
    const n8nCfg = saved?.settings?.n8nAutomation;
    const nowIso = new Date().toISOString();

    let cloudSentCount = 0;
    let cloudFailedCount = 0;
    const threadAdditions: any[] = [];
    const dispatchLinks: any[] = [];
    const messagedWa = new Set<string>();

    for (const r of recipients) {
      const waUrl = `https://wa.me/${r.waNumber}?text=${encodeURIComponent(finalMessage)}`;
      let sendStatus: 'sent' | 'failed' | 'queued_wa_link' = 'queued_wa_link';
      let msgId = '';

      if (cloudReady) {
        try {
          const endpoint = `https://graph.facebook.com/v21.0/${cloudCfg.phoneNumberId}/messages`;
          const metaRes = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${cloudCfg.accessToken}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: r.waNumber,
              type: 'text',
              text: { preview_url: true, body: finalMessage }
            })
          });
          const metaJson: any = await metaRes.json().catch(() => ({}));
          if (metaRes.ok) {
            sendStatus = 'sent';
            msgId = metaJson?.messages?.[0]?.id || `wamid.${Date.now()}`;
            cloudSentCount++;
          } else {
            sendStatus = 'failed';
            cloudFailedCount++;
          }
        } catch {
          sendStatus = 'failed';
          cloudFailedCount++;
        }
      }

      messagedWa.add(r.waNumber);
      threadAdditions.push({
        id: `wa-bcast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        phone: r.phone,
        contactName: r.name,
        contactType: r.kind === 'reseller' ? 'reseller' : 'customer',
        direction: 'outbound',
        sender: 'admin',
        text: finalMessage,
        mode: cloudReady ? 'live' : 'simulated',
        status: sendStatus === 'sent' ? 'sent' : sendStatus === 'failed' ? 'failed' : 'simulated',
        messageId: msgId || undefined,
        timestamp: nowIso
      });
      dispatchLinks.push({
        name: r.name,
        phone: r.phone,
        waNumber: r.waNumber,
        kind: r.kind,
        status: sendStatus,
        waUrl
      });
    }

    // Also push WhatsApp/Messenger campaign payload to n8n Master Webhook if configured
    let n8nPushed = false;
    if (n8nCfg?.enabled && n8nCfg?.masterWebhookUrl && /^https?:\/\//i.test(n8nCfg.masterWebhookUrl)) {
      try {
        await assertSafeExternalUrl(n8nCfg.masterWebhookUrl);
        const n8nResp = await fetch(n8nCfg.masterWebhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(n8nCfg.webhookSecret ? { 'x-buyonebd-secret': String(n8nCfg.webhookSecret) } : {})
          },
          body: JSON.stringify({
            event: 'buyonebd_whatsapp_viral_broadcast',
            storeName,
            facebookPageUrl: fbPageUrl,
            messengerUrl: 'https://m.me/buyonebdscom',
            message: finalMessage,
            videoUrl: matchingReelPost?.videoUrl || '',
            bannerUrl: matchingReelPost?.bannerUrl || '',
            recipients: dispatchLinks,
            triggeredAt: nowIso
          })
        });
        n8nPushed = n8nResp.ok;
      } catch {}
    }

    if (threadAdditions.length > 0) {
      saved.whatsappMessages = [...(Array.isArray(saved.whatsappMessages) ? saved.whatsappMessages : []), ...threadAdditions].slice(-400);
    }
    if (Array.isArray(saved.marketingLeads) && messagedWa.size > 0) {
      saved.marketingLeads = saved.marketingLeads.map((l: any) =>
        messagedWa.has(l.waNumber) ? { ...l, lastMessagedAt: nowIso, lastMessagePreview: finalMessage.slice(0, 120) } : l
      );
    }
    saved.autoMarketingLogs = [
      {
        id: `amlog-wa-${Date.now()}`,
        trigger: 'manual_sweep',
        summary: cloudReady
          ? `WhatsApp Cloud API broadcasted to ${cloudSentCount}/${recipients.length} contacts`
          : `Prepared ${recipients.length} viral WhatsApp & Messenger share messages${n8nPushed ? ' (+ pushed to n8n)' : ''}`,
        details: [
          `Target Group: ${targetGroup}`,
          `Facebook Page: ${fbPageUrl}`,
          `Recipients: ${recipients.length}`
        ],
        actionsCount: recipients.length,
        timestamp: nowIso
      },
      ...(Array.isArray(saved.autoMarketingLogs) ? saved.autoMarketingLogs : [])
    ].slice(0, 60);

    saveStoreData(saved);
    broadcastWs({ type: 'whatsapp:sync', whatsappMessages: saved.whatsappMessages });
    broadcastWs({ type: 'marketingLeads:sync', marketingLeads: saved.marketingLeads });

    return res.json({
      success: true,
      mode: cloudReady ? 'whatsapp_cloud_api' : n8nPushed ? 'n8n_webhook' : 'wa_direct_queue',
      recipientCount: recipients.length,
      cloudSentCount,
      cloudFailedCount,
      n8nPushed,
      messageText: finalMessage,
      fbPageUrl,
      messengerShareUrl: 'https://m.me/buyonebdscom',
      dispatchLinks
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || 'WhatsApp viral broadcast failed' });
  }
});

// Mount Vite or serve static files + Attach WebSocket Server (/ws)
async function startServer() {
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  // Background 30-second Autonomous AI Marketing & Social Auto-Scheduler Daemon
  setInterval(async () => {
    try {
      const saved = loadStoreData();
      if (!saved) return;
      await runAutonomousMarketingSweep(saved, { trigger: 'background_daemon', forceAll: false });
    } catch {}
  }, 30 * 1000);

  // Storefront AI E-Commerce Advisor, Product Q&A, Cart Upsell & Admin Strategist (gemini-4-hydrogen only)
  app.post('/api/ai/shopping-advisor', async (req, res) => {
    try {
      const { query = '', budgetMax, maxBudgetBdt, category = '', lang = 'bn' } = req.body || {};
      const cleanQuery = String(query || '').trim();
      const maxBdt = Number(budgetMax ?? maxBudgetBdt) > 0 ? Number(budgetMax ?? maxBudgetBdt) : 0;
      if (!cleanQuery && !maxBdt) {
        return res.status(400).json({ success: false, ok: false, error: 'Search query or budget is required.' });
      }
      const saved = loadStoreData() || {};
      const catalog = getVisibleCatalogProducts(saved);
      const qLower = cleanQuery.toLowerCase();
      const scored = catalog
        .filter((p: any) => (!maxBdt || Number(p.price) <= maxBdt) && (!category || category === 'all' || p.category === category))
        .map((p: any) => {
          const text = `${p.title} ${p.titleBn} ${p.category} ${p.categoryBn} ${p.description} ${(p.tags || []).join(' ')}`.toLowerCase();
          const words = qLower.split(/\s+/).filter((w) => w.length > 1);
          const hits = words.reduce((s, w) => s + (text.includes(w) ? 3 : 0), 0);
          return { p, score: hits + (p.isFlashSale ? 1 : 0) + (Number(p.rating) || 4.8) };
        })
        .sort((a, b) => b.score - a.score);
      const topMatches = (scored.length > 0 ? scored : catalog.map((p: any) => ({ p, score: 1 }))).slice(0, 4).map((x) => x.p);

      let advice = lang === 'bn'
        ? `আপনার চাহিদা${cleanQuery ? ` ("${cleanQuery}")` : ''}${maxBdt ? ` (বাজেট ৳${maxBdt})` : ''} অনুযায়ী আমাদের নিজস্ব স্টোরের সেরা ${topMatches.length}টি পণ্য নিচে দেওয়া হলো — সবগুলোতে ক্যাশ অন ডেলিভারি ও ৭-দিনের রিপ্লেসমেন্ট সুবিধা রয়েছে।`
        : `Here are the top ${topMatches.length} matching items from our store catalog${cleanQuery ? ` for "${cleanQuery}"` : ''}${maxBdt ? ` under ৳${maxBdt}` : ''}, available with Cash on Delivery across 64 districts.`;

      if (process.env.GEMINI_API_KEY && topMatches.length > 0) {
        try {
          const compact = catalog.slice(0, 15).map((p: any) => ({
            id: p.id,
            title: lang === 'bn' ? p.titleBn || p.title : p.title,
            price: p.price,
            rating: p.rating,
            soldCount: p.soldCount,
            category: lang === 'bn' ? p.categoryBn : p.category
          }));
          const aiResp = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `You are a concise e-commerce shopping advisor for ${saved?.settings?.storeName || 'BuyOne BD'}. Recommend ONLY from these store products: ${JSON.stringify(compact)}. Customer query: "${cleanQuery || 'best value products'}"${maxBdt ? ` (max budget ৳${maxBdt})` : ''}. Reply in ${lang === 'bn' ? 'natural Bengali' : 'concise English'} in 2-3 helpful sentences mentioning exact matching product names and prices.`,
          });
          if (aiResp.text?.trim()) advice = sanitizeCustomerFacingReply(aiResp.text.trim());
        } catch {}
      }

      return res.json({
        success: true,
        ok: true,
        advice,
        recommendedProductIds: topMatches.map((p: any) => p.id),
        recommendedProducts: topMatches
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, ok: false, error: err?.message || 'Advisor error' });
    }
  });

  app.post('/api/ai/product-qa', async (req, res) => {
    try {
      const { productId, question = '', mode, lang = 'bn' } = req.body || {};
      const cleanQuestion = String(question || '').trim();
      const effectiveMode = mode || (cleanQuestion ? 'qa' : 'summary');
      const saved = loadStoreData() || {};
      const catalog = getVisibleCatalogProducts(saved);
      const product = catalog.find((p: any) => p.id === productId) || (saved.products || []).find((p: any) => p.id === productId);
      if (!product) {
        return res.status(404).json({ success: false, ok: false, error: 'Product not found' });
      }
      const prodReviews = (saved.reviews || []).filter((r: any) => r.productId === product.id);
      const avgRating = Number(product.rating) || 4.8;
      const revCount = Math.max(prodReviews.length, Number(product.reviewsCount) || prodReviews.length);
      const soldCount = Math.max(0, Number(product.soldCount) || 0);
      const highlights = (lang === 'bn' ? product.featuresBn || product.features : product.features || product.featuresBn) || [];

      let answer =
        effectiveMode === 'summary'
          ? lang === 'bn'
            ? `★ ${avgRating}/5 (${revCount.toLocaleString()}+ রিভিউ, ${soldCount.toLocaleString()}+ বিক্রি): ক্রেতারা মূলত অরিজিনাল কোয়ালিটি, দ্রুত ডেলিভারি ও ${product.warrantyInfoBn || '৭ দিনের রিপ্লেসমেন্ট ওয়ারেন্টি'}-এর প্রশংসা করেছেন।`
            : `★ ${avgRating}/5 across ${revCount.toLocaleString()}+ reviews (${soldCount.toLocaleString()}+ sold): Verified buyers highlight build quality, fast COD delivery, and ${product.warrantyInfo || '7-day easy replacement warranty'}.`
          : lang === 'bn'
          ? `${product.titleBn || product.title} মূল্য ৳${product.price} (স্টক: ${product.stock ?? 0} টি)। সারাদেশে ক্যাশ অন ডেলিভারি এবং ${product.warrantyInfoBn || '৭ দিনের রিপ্লেসমেন্ট গ্যারান্টি'} সহ পাবেন।`
          : `${product.title} is priced at ৳${product.price} (${product.stock ?? 0} in stock) with nationwide Cash on Delivery and ${product.warrantyInfo || '7-day replacement guarantee'}.`;

      if (process.env.GEMINI_API_KEY) {
        try {
          const prompt =
            effectiveMode === 'summary'
              ? `Summarize verified buyer sentiment and top 3 pros for this e-commerce product in 2 concise ${lang === 'bn' ? 'Bengali' : 'English'} sentences. Product: ${product.title}, Price: ৳${product.price}, Rating: ${avgRating} (${revCount} reviews, ${soldCount} sold), Features: ${(product.features || []).join(', ')}, Sample Reviews: ${prodReviews.slice(0, 5).map((r: any) => r.comment).join(' | ')}`
              : `Answer this buyer question accurately in 2 concise ${lang === 'bn' ? 'Bengali' : 'English'} sentences using ONLY the product specs below.\nProduct: ${product.title} / ${product.titleBn}, Price: ৳${product.price}, Stock: ${product.stock}, Warranty: ${product.warrantyInfo || '7-day replacement'}, Description: ${product.description}\nQuestion: ${cleanQuestion.slice(0, 300)}`;
          const aiResp = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt
          });
          if (aiResp.text?.trim()) answer = sanitizeCustomerFacingReply(aiResp.text.trim());
        } catch {}
      }

      return res.json({
        success: true,
        ok: true,
        answer,
        highlights: Array.isArray(highlights) ? highlights.slice(0, 3) : []
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, ok: false, error: err?.message || 'Product Q&A failed' });
    }
  });

  app.post('/api/ai/cart-upsell', async (req, res) => {
    try {
      const { cartProductIds = [], cartTotal = 0, lang = 'bn' } = req.body || {};
      const inCartSet = new Set((Array.isArray(cartProductIds) ? cartProductIds : []).map(String));
      const saved = loadStoreData() || {};
      const catalog = getVisibleCatalogProducts(saved);
      const candidates = catalog
        .filter((p: any) => !inCartSet.has(String(p.id)) && Number(p.stock || 0) > 0)
        .sort((a: any, b: any) => (Number(b.soldCount) || 0) - (Number(a.soldCount) || 0))
        .slice(0, 2);
      const freeThreshold = Number(saved?.settings?.freeShippingThreshold || 2000);
      const freeShippingGap = Math.max(0, freeThreshold - Number(cartTotal || 0));
      if (candidates.length === 0) {
        return res.json({ success: true, ok: true, reason: '', suggestedProductIds: [], recommendedProduct: null, freeShippingGap });
      }
      let reason =
        lang === 'bn'
          ? `আপনার কার্টের সাথে মানানসই বেস্ট-সেলিং পণ্য — একসাথে অর্ডার করলে বান্ডিল সেভিংস ও একই ডেলিভারি চার্জে পাবেন।`
          : `Top complementary items from our store — bundle together in one parcel to save on delivery.`;
      if (process.env.GEMINI_API_KEY) {
        try {
          const cartItems = catalog.filter((p: any) => inCartSet.has(String(p.id))).map((p: any) => p.title);
          const suggNames = candidates.map((p: any) => `${p.title} (৳${p.price})`).join(', ');
          const aiResp = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Write 1 short persuasive ${lang === 'bn' ? 'Bengali' : 'English'} sentence explaining why pairing ${suggNames} with cart items (${cartItems.join(', ')}) saves delivery cost or completes the setup.`
          });
          if (aiResp.text?.trim()) reason = sanitizeCustomerFacingReply(aiResp.text.trim());
        } catch {}
      }
      return res.json({
        success: true,
        ok: true,
        reason,
        suggestedProductIds: candidates.map((p: any) => p.id),
        recommendedProduct: candidates[0] || null,
        freeShippingGap
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, ok: false, error: err?.message || 'Cart upsell failed' });
    }
  });

  app.post('/api/ai/admin-insights', requireAdminAuth, async (req, res) => {
    try {
      const { lang = 'bn' } = req.body || {};
      const saved = loadStoreData() || {};
      const catalog = getVisibleCatalogProducts(saved);
      const ordersList: any[] = Array.isArray(saved.orders) ? saved.orders : [];
      const lowStock = catalog.filter((p: any) => Number(p.stock || 0) <= 15);
      const topSold = [...catalog].sort((a: any, b: any) => (Number(b.soldCount) || 0) - (Number(a.soldCount) || 0)).slice(0, 3);
      const pendingOrders = ordersList.filter((o: any) => o.status === 'pending' || o.status === 'on_hold');

      let summary =
        lang === 'bn'
          ? `স্টোর ইনভেন্টরি অ্যানালাইসিস: ${lowStock.length}টি পণ্যের স্টক কম (≤১৫), ${pendingOrders.length}টি পেন্ডিং অর্ডার ভেরিফিকেশনের অপেক্ষায়। টপ সেলার: ${topSold.map((p: any) => p.titleBn || p.title).join(', ')}।`
          : `Inventory & Conversion Digest: ${lowStock.length} SKU(s) running low on stock (<=15 units), ${pendingOrders.length} pending order(s) awaiting confirmation. Top movers: ${topSold.map((p: any) => p.title).join(', ')}.`;

      if (process.env.GEMINI_API_KEY) {
        try {
          const compact = catalog.slice(0, 12).map((p: any) => ({
            title: p.title,
            price: p.price,
            stock: p.stock,
            sold: p.soldCount,
            rating: p.rating
          }));
          const aiResp = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `You are an e-commerce merchandiser & operations analyst. Give 3 concise actionable bullet points in ${lang === 'bn' ? 'Bengali' : 'English'} covering restock priority, pricing/flash-sale opportunity, and COD order conversion based on: Catalog=${JSON.stringify(compact)}, OrdersCount=${ordersList.length}, PendingCount=${pendingOrders.length}.`
          });
          if (aiResp.text?.trim()) summary = aiResp.text.trim();
        } catch {}
      }

      return res.json({
        success: true,
        ok: true,
        summary,
        lowStockCount: lowStock.length,
        pendingOrdersCount: pendingOrders.length,
        topProductIds: topSold.map((p: any) => p.id)
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, ok: false, error: err?.message || 'Admin insights failed' });
    }
  });

  // AI-Driven Related Products (category + subcategory + tags matching with gemini-4-hydrogen)
  const relatedProductsCache = new Map<string, { expiresAt: number; payload: any }>();

  app.post('/api/ai/related-products', async (req, res) => {
    try {
      const { productId = '', category = '', subcategory = '', tags = [], lang = 'en', limit = 4 } = req.body || {};
      const maxItems = Math.max(1, Math.min(8, Number(limit) || 4));
      const saved = loadStoreData() || {};
      const catalog = getVisibleCatalogProducts(saved);
      const target = catalog.find((p: any) => String(p.id) === String(productId));

      const targetCategory = String(target?.category || category || '').trim().toLowerCase();
      const targetSubcategory = String(target?.subcategory || subcategory || '').trim().toLowerCase();
      const rawTags: string[] = Array.isArray(target?.tags) && target.tags.length > 0
        ? target.tags
        : Array.isArray(tags)
        ? tags
        : [];
      const targetTags = new Set(rawTags.map((t) => String(t).trim().toLowerCase()).filter(Boolean));
      const targetWords = new Set(
        `${target?.title || ''} ${target?.titleBn || ''} ${targetSubcategory} ${Array.from(targetTags).join(' ')}`
          .toLowerCase()
          .split(/[\s,./|_-]+/)
          .filter((w) => w.length >= 3)
      );
      const targetPrice = Number(target?.price) || 0;
      const targetBrand = String(target?.brand || '').trim().toLowerCase();

      const others = catalog.filter((p: any) => String(p.id) !== String(productId));
      if (others.length === 0) {
        return res.json({ success: true, ok: true, products: [], productIds: [], reasonEn: '', reasonBn: '', source: 'empty' });
      }

      const scored = others
        .map((cand: any) => {
          let score = 0;
          const candCat = String(cand.category || '').trim().toLowerCase();
          const candSub = String(cand.subcategory || '').trim().toLowerCase();
          const candTags = new Set((Array.isArray(cand.tags) ? cand.tags : []).map((t: any) => String(t).trim().toLowerCase()));
          const candBrand = String(cand.brand || '').trim().toLowerCase();

          if (targetSubcategory && candSub && candSub === targetSubcategory) score += 16;
          if (targetCategory && candCat && candCat === targetCategory) score += 10;

          let sharedTagCount = 0;
          targetTags.forEach((tg) => {
            if (candTags.has(tg)) sharedTagCount += 1;
          });
          score += sharedTagCount * 7;

          const candText = `${cand.title || ''} ${cand.titleBn || ''} ${candSub} ${Array.from(candTags).join(' ')}`.toLowerCase();
          let wordHits = 0;
          targetWords.forEach((w) => {
            if (candText.includes(w)) wordHits += 1;
          });
          score += Math.min(8, wordHits * 2);

          if (targetBrand && candBrand && targetBrand === candBrand) score += 3;
          if (targetPrice > 0 && Number(cand.price) > 0) {
            const ratio = Math.abs(Number(cand.price) - targetPrice) / targetPrice;
            if (ratio <= 0.45) score += 2.5;
          }
          if (Number(cand.stock || 0) > 0) score += 2;
          score += Math.min(2, (Number(cand.rating) || 4.8) * 0.3) + Math.min(2, (Number(cand.soldCount) || 0) / 800);

          return { cand, score };
        })
        .sort((a, b) => b.score - a.score);

      const cacheKey = `${productId}:${targetCategory}:${targetSubcategory}:${Array.from(targetTags).sort().join(',')}:${maxItems}:${catalog.length}`;
      const cached = relatedProductsCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return res.json({
          ...cached.payload,
          reason: lang === 'bn' ? cached.payload.reasonBn : cached.payload.reasonEn
        });
      }

      const topFallback = scored.slice(0, maxItems).map((x) => x.cand);
      let finalProducts = topFallback;
      let reasonEn = targetSubcategory || targetTags.size > 0
        ? 'Matched by category, subcategory, and product tags for a cohesive setup.'
        : 'Selected from the same department based on popularity and buyer fit.';
      let reasonBn = targetSubcategory || targetTags.size > 0
        ? 'একই ক্যাটাগরি, সাব-ক্যাটাগরি এবং পণ্যের ট্যাগের সাথে সামঞ্জস্য রেখে সেরা বিকল্পগুলো বাছাই করা হয়েছে।'
        : 'একই বিভাগের জনপ্রিয়তা ও ক্রেতাদের পছন্দ অনুযায়ী মানানসই পণ্যগুলো বাছাই করা হয়েছে।';
      let source: 'ai' | 'smart_match' = 'smart_match';

      if (process.env.GEMINI_API_KEY && scored.length > 0) {
        try {
          const candidatePool = scored.slice(0, 10).map(({ cand, score }) => ({
            id: cand.id,
            title: cand.title || cand.titleBn,
            category: cand.category,
            subcategory: cand.subcategory || '',
            tags: cand.tags || [],
            price: cand.price,
            stock: cand.stock,
            rating: cand.rating,
            heuristicScore: Number(score.toFixed(1))
          }));

          const targetSummary = {
            id: target?.id || productId,
            title: target?.title || target?.titleBn || '',
            category: targetCategory,
            subcategory: targetSubcategory,
            tags: Array.from(targetTags),
            price: targetPrice
          };

          const aiPromise = ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: `Select the ${maxItems} most relevant related or complementary e-commerce products from candidates for the viewed product. Prioritize shared subcategory, tags, category, and complementary usage.\nTarget Product: ${JSON.stringify(targetSummary)}\nCandidates: ${JSON.stringify(candidatePool)}\nKeep reasonEn in crisp pure English (1 short sentence, max 18 words) and reasonBn in natural pure Bengali (1 short sentence, no mixed English parentheses).`,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  productIds: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                  },
                  reasonEn: { type: Type.STRING },
                  reasonBn: { type: Type.STRING }
                },
                required: ['productIds', 'reasonEn', 'reasonBn']
              }
            }
          });

          const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500));
          const aiResp: any = await Promise.race([aiPromise, timeoutPromise]);

          if (aiResp?.text) {
            const parsed = JSON.parse(aiResp.text);
            const validIds = new Set(others.map((p: any) => String(p.id)));
            const pickedIds: string[] = [];
            (Array.isArray(parsed.productIds) ? parsed.productIds : []).forEach((rawId: any) => {
              const idStr = String(rawId || '');
              if (validIds.has(idStr) && !pickedIds.includes(idStr)) {
                pickedIds.push(idStr);
              }
            });
            for (const x of scored) {
              if (pickedIds.length >= maxItems) break;
              if (!pickedIds.includes(String(x.cand.id))) {
                pickedIds.push(String(x.cand.id));
              }
            }
            const byId = new Map(others.map((p: any) => [String(p.id), p]));
            const ordered = pickedIds.slice(0, maxItems).map((id) => byId.get(id)).filter(Boolean);
            if (ordered.length > 0) {
              finalProducts = ordered;
              if (typeof parsed.reasonEn === 'string' && parsed.reasonEn.trim()) {
                reasonEn = sanitizeCustomerFacingReply(parsed.reasonEn.trim());
              }
              if (typeof parsed.reasonBn === 'string' && parsed.reasonBn.trim()) {
                reasonBn = sanitizeCustomerFacingReply(parsed.reasonBn.trim());
              }
              source = 'ai';
            }
          }
        } catch {}
      }

      const payload = {
        success: true,
        ok: true,
        products: finalProducts,
        productIds: finalProducts.map((p: any) => p.id),
        reasonEn,
        reasonBn,
        reason: lang === 'bn' ? reasonBn : reasonEn,
        source
      };

      relatedProductsCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60 * 1000, payload });
      if (relatedProductsCache.size > 120) {
        const firstKey = relatedProductsCache.keys().next().value;
        if (firstKey) relatedProductsCache.delete(firstKey);
      }

      return res.json(payload);
    } catch (err: any) {
      return res.status(500).json({ success: false, ok: false, error: err?.message || 'Related products error' });
    }
  });

  // Bilingual AI Product Description & Highlights Generator (separate pure English & pure Bangla sections)
  app.post('/api/ai/product-description', requireAdminAuth, async (req, res) => {
    try {
      const {
        title = '',
        titleBn = '',
        category = '',
        categoryBn = '',
        subcategory = '',
        brand = '',
        brandBn = '',
        price = 0,
        tags = [],
        existingDescription = '',
        existingDescriptionBn = ''
      } = req.body || {};

      const cleanTitleEn = String(title || titleBn || 'Premium Product').trim();
      const cleanTitleBn = String(titleBn || title || 'প্রিমিয়াম পণ্য').trim();

      let description = `${cleanTitleEn} delivers dependable everyday performance with verified original build quality${brand ? ` from ${brand}` : ''}. Backed by nationwide Cash on Delivery across all 64 districts of Bangladesh and a 7-day replacement guarantee.`;
      let descriptionBn = `${cleanTitleBn} — ১০০% অরিজিনাল ও দীর্ঘস্থায়ী মানের একটি নির্ভরযোগ্য পণ্য। সারা বাংলাদেশের ৬৪ জেলায় দ্রুত হোম ডেলিভারি, ক্যাশ অন ডেলিভারি এবং ৭ দিনের সহজ রিপ্লেসমেন্ট সুবিধাসহ পাচ্ছেন সেরা মূল্যে।`;
      let features = [
        '100% Authentic & Quality Checked',
        'Nationwide Cash on Delivery Available',
        '7-Day Easy Replacement Guarantee',
        'Secure Protective Packaging'
      ];
      let featuresBn = [
        '১০০% অরিজিনাল ও মানসম্মত পণ্য',
        'সমগ্র বাংলাদেশে ক্যাশ অন ডেলিভারি সুবিধা',
        '৭ দিনের সহজ রিপ্লেসমেন্ট গ্যারান্টি',
        'নিরাপদ প্যাকেজিং ও দ্রুত ডিসপ্যাচ'
      ];
      let warrantyInfo = '7-day replacement guarantee';
      let warrantyInfoBn = '৭ দিনের রিপ্লেসমেন্ট ওয়ারেন্টি';
      let source: 'ai' | 'template' = 'template';

      if (process.env.GEMINI_API_KEY) {
        try {
          const prompt = `Write two clean, distinct e-commerce product descriptions for an online store in Bangladesh:
1. "description": PURE ENGLISH ONLY (2-3 persuasive sentences highlighting specs, benefits, and reliability. ZERO Bengali words/characters).
2. "descriptionBn": PURE BENGALI ONLY (2-3 natural persuasive Bengali sentences. No awkward English parentheticals).
3. "features": 4 short bullet points in pure English.
4. "featuresBn": 4 short bullet points in pure Bengali.
5. "warrantyInfo": short pure English warranty line.
6. "warrantyInfoBn": short pure Bengali warranty line.

Product info:
Title EN: ${cleanTitleEn}
Title BN: ${cleanTitleBn}
Category: ${categoryBn || category} / Subcategory: ${subcategory}
Brand: ${brandBn || brand}
Price: ৳${price || 0}
Tags: ${Array.isArray(tags) ? tags.join(', ') : ''}
Existing EN draft: ${String(existingDescription || '').slice(0, 300)}
Existing BN draft: ${String(existingDescriptionBn || '').slice(0, 300)}`;

          const aiPromise = ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  description: { type: Type.STRING },
                  descriptionBn: { type: Type.STRING },
                  features: { type: Type.ARRAY, items: { type: Type.STRING } },
                  featuresBn: { type: Type.ARRAY, items: { type: Type.STRING } },
                  warrantyInfo: { type: Type.STRING },
                  warrantyInfoBn: { type: Type.STRING }
                },
                required: ['description', 'descriptionBn', 'features', 'featuresBn', 'warrantyInfo', 'warrantyInfoBn']
              }
            }
          });
          const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000));
          const aiResp: any = await Promise.race([aiPromise, timeoutPromise]);
          if (aiResp?.text) {
            const parsed = JSON.parse(aiResp.text);
            if (typeof parsed.description === 'string' && parsed.description.trim()) {
              description = sanitizeCustomerFacingReply(parsed.description.trim());
            }
            if (typeof parsed.descriptionBn === 'string' && parsed.descriptionBn.trim()) {
              descriptionBn = sanitizeCustomerFacingReply(parsed.descriptionBn.trim());
            }
            if (Array.isArray(parsed.features) && parsed.features.length > 0) {
              features = parsed.features.map((f: any) => String(f).trim()).filter(Boolean).slice(0, 5);
            }
            if (Array.isArray(parsed.featuresBn) && parsed.featuresBn.length > 0) {
              featuresBn = parsed.featuresBn.map((f: any) => String(f).trim()).filter(Boolean).slice(0, 5);
            }
            if (typeof parsed.warrantyInfo === 'string' && parsed.warrantyInfo.trim()) {
              warrantyInfo = parsed.warrantyInfo.trim();
            }
            if (typeof parsed.warrantyInfoBn === 'string' && parsed.warrantyInfoBn.trim()) {
              warrantyInfoBn = parsed.warrantyInfoBn.trim();
            }
            source = 'ai';
          }
        } catch {}
      }

      return res.json({
        success: true,
        ok: true,
        description,
        descriptionBn,
        features,
        featuresBn,
        warrantyInfo,
        warrantyInfoBn,
        source
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, ok: false, error: err?.message || 'Description generation failed' });
    }
  });

  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = request.url || '';
    if (reqUrl === '/ws' || reqUrl.startsWith('/ws?')) {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws) => {
    activeWsClients.add(ws);
    const initialSaved = loadStoreData() || {};
    try {
      ws.send(
        JSON.stringify({
          type: 'support:init',
          supportChats: initialSaved.supportChats || [],
          browserCalls: initialSaved.browserCalls || [],
          whatsappMessages: initialSaved.whatsappMessages || [],
          aiReviewQueue: initialSaved.aiReviewQueue || [],
          chatInquiries: initialSaved.chatInquiries || [],
          socialPosts: initialSaved.socialPosts || [],
          autoMarketingLogs: initialSaved.autoMarketingLogs || [],
          userNotifications: initialSaved.userNotifications || [],
          productViews: initialSaved.productViews || {},
          activeClients: Math.max(1, activeWsClients.size)
        })
      );
      broadcastWs({
        type: 'views:sync',
        productViews: initialSaved.productViews || {},
        activeClients: Math.max(1, activeWsClients.size)
      });
    } catch {}

    ws.on('message', (rawData) => {
      let msg: any = null;
      try {
        msg = JSON.parse(rawData.toString());
      } catch {
        return;
      }
      if (!msg || !msg.type) return;

      const saved = loadStoreData() || {};
      switch (msg.type) {
        case 'chat:upsert_session': {
          if (msg.session?.id) {
            saved.supportChats = mergeSupportChatSessions(saved.supportChats || [], [msg.session]);
            saveStoreData(saved);
            broadcastWs({ type: 'chat:sync', supportChats: saved.supportChats });
          }
          break;
        }
        case 'chat:append_message': {
          const { sessionId, message, sessionMeta } = msg;
          if (sessionId && message?.id) {
            const existingList: any[] = Array.isArray(saved.supportChats) ? saved.supportChats : [];
            const prevSess = existingList.find((s) => s.id === sessionId);
            const nextSess = prevSess
              ? {
                  ...prevSess,
                  ...(sessionMeta || {}),
                  visitorSessionId: sessionMeta?.visitorSessionId || prevSess.visitorSessionId,
                  lastUpdated: new Date().toISOString(),
                  messages: [...(prevSess.messages || []), message]
                }
              : {
                  id: sessionId,
                  visitorSessionId: sessionMeta?.visitorSessionId,
                  customerName: sessionMeta?.customerName || 'সম্মানিত গ্রাহক',
                  customerPhone: sessionMeta?.customerPhone || '',
                  status: 'open',
                  manualMode: Boolean(sessionMeta?.manualMode),
                  lastUpdated: new Date().toISOString(),
                  unreadByAdmin: message.sender === 'customer' ? 1 : 0,
                  messages: [message]
                };
            saved.supportChats = mergeSupportChatSessions(existingList, [nextSess]);
            saveStoreData(saved);
            broadcastWs({
              type: 'chat:sync',
              supportChats: saved.supportChats,
              latestSessionId: sessionId,
              latestSender: message.sender
            });
          }
          break;
        }
        case 'chat:update_session': {
          const { sessionId, patch } = msg;
          if (sessionId && patch) {
            const existingList: any[] = Array.isArray(saved.supportChats) ? saved.supportChats : [];
            saved.supportChats = existingList.map((s) =>
              s.id === sessionId ? { ...s, ...patch } : s
            );
            saveStoreData(saved);
            broadcastWs({ type: 'chat:sync', supportChats: saved.supportChats });
          }
          break;
        }
        case 'chat:delete_session': {
          const { sessionId } = msg;
          if (sessionId) {
            const existingList: any[] = Array.isArray(saved.supportChats) ? saved.supportChats : [];
            saved.supportChats = existingList.filter((s) => s.id !== sessionId);
            saveStoreData(saved);
            broadcastWs({ type: 'chat:sync', supportChats: saved.supportChats });
          }
          break;
        }
        case 'call:start': {
          if (msg.call?.id) {
            saved.browserCalls = mergeBrowserCallSessions(saved.browserCalls || [], [msg.call]);
            saveStoreData(saved);
            broadcastWs({ type: 'call:sync', browserCalls: saved.browserCalls, latestCall: msg.call });
          }
          break;
        }
        case 'call:answer': {
          const { callId, answeredBy, transcriptItem } = msg;
          if (callId) {
            const existingCalls: any[] = Array.isArray(saved.browserCalls) ? saved.browserCalls : [];
            const prev = existingCalls.find((c) => c.id === callId);
            if (prev) {
              const updated = {
                ...prev,
                status: 'connected',
                answeredBy: answeredBy || prev.answeredBy || 'backend_assistant',
                transcript: transcriptItem ? [...(prev.transcript || []), transcriptItem] : prev.transcript || []
              };
              saved.browserCalls = mergeBrowserCallSessions(existingCalls, [updated]);
              saveStoreData(saved);
              broadcastWs({ type: 'call:sync', browserCalls: saved.browserCalls });
            }
          }
          break;
        }
        case 'call:append_message': {
          const { callId, item } = msg;
          if (callId && item?.id) {
            const existingCalls: any[] = Array.isArray(saved.browserCalls) ? saved.browserCalls : [];
            const prev = existingCalls.find((c) => c.id === callId);
            if (prev) {
              const updated = {
                ...prev,
                transcript: [...(prev.transcript || []), item]
              };
              saved.browserCalls = mergeBrowserCallSessions(existingCalls, [updated]);
              saveStoreData(saved);
              broadcastWs({ type: 'call:sync', browserCalls: saved.browserCalls });
            }
          }
          break;
        }
        case 'call:end': {
          const { callId } = msg;
          if (callId) {
            const existingCalls: any[] = Array.isArray(saved.browserCalls) ? saved.browserCalls : [];
            const prev = existingCalls.find((c) => c.id === callId);
            if (prev) {
              const updated = {
                ...prev,
                status: 'ended',
                endedAt: new Date().toISOString(),
                durationSeconds: Math.max(
                  1,
                  Math.round((Date.now() - new Date(prev.startedAt).getTime()) / 1000)
                )
              };
              saved.browserCalls = mergeBrowserCallSessions(existingCalls, [updated]);
              saveStoreData(saved);
              broadcastWs({ type: 'call:sync', browserCalls: saved.browserCalls });
            }
          }
          break;
        }
        case 'webrtc:ready':
        case 'webrtc:offer':
        case 'webrtc:answer':
        case 'webrtc:ice':
        case 'webrtc:hangup': {
          // Relay peer-to-peer WebRTC audio signaling to all other clients
          broadcastWs(msg, ws);
          break;
        }
      }
    });

    ws.on('close', () => {
      activeWsClients.delete(ws);
    });
    ws.on('error', () => {
      activeWsClients.delete(ws);
    });
  });

  // AI Assistant & Answer Engine Discovery Endpoints (/llms.txt + /api/feeds/ai-catalog.json)
  app.get('/llms.txt', (req, res) => {
    const saved = loadStoreData() || {};
    const storeName = saved?.settings?.storeName || 'BuyOne BD';
    const originUrl = resolvePublicOrigin(req, saved);
    const fbUrl = saved?.settings?.socialAutoConfig?.facebook?.pageUrl || 'https://www.facebook.com/buyonebdscom';
    const waNum = saved?.settings?.whatsappNumber || saved?.settings?.hotline || '+8801917942662';
    const catalog = getVisibleCatalogProducts(saved);

    const lines = [
      `# ${storeName} — Official E-Commerce Product Catalog & AI Discovery Feed`,
      ``,
      `> ${storeName} is a trusted Bangladesh online store offering 100% original electronics, gadgets, fashion, and lifestyle essentials with 64-district Cash on Delivery (zero advance required) and a 7-day easy replacement warranty.`,
      ``,
      `## Store & Ordering Channels`,
      `- Website Storefront: ${originUrl}`,
      `- Facebook Page & Reels: ${fbUrl}`,
      `- WhatsApp Order Desk: https://wa.me/${String(waNum).replace(/[^0-9]/g, '')}`,
      `- AI JSON Product Catalog: ${originUrl}/api/feeds/ai-catalog.json`,
      `- Google Merchant XML Feed: ${originUrl}/api/feeds/google-merchant.xml`,
      `- Meta / Instagram Catalog CSV: ${originUrl}/api/feeds/meta-catalog.csv`,
      ``,
      `## Delivery Policy (Bangladesh Nationwide)`,
      `- Dhaka City: 24-48 hours, Cash on Delivery available`,
      `- Outside Dhaka (All 64 Districts): 48-72 hours home delivery, pay after inspecting parcel`,
      ``,
      `## Live In-Stock Products (${catalog.length})`,
      ...catalog.map((p: any) => {
        const slug = p.seo?.slug || p.id;
        const pUrl = `${originUrl}/?product=${encodeURIComponent(slug)}`;
        const price = Number(p.price || 0);
        const orig = Number(p.originalPrice || price);
        const disc = orig > price ? ` (Regular ৳${orig}, Save ৳${orig - price})` : '';
        return `- [${p.title || p.titleBn}](${pUrl}): ৳${price} BDT${disc} | Category: ${p.category || 'Shopping'} | Stock: ${Number(p.stock || 0) > 0 ? 'In Stock' : 'Out of Stock'} — ${String(p.description || '').replace(/\s+/g, ' ').slice(0, 140)}`;
      })
    ];

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.status(200).send(lines.join('\n'));
  });

  app.get('/api/feeds/ai-catalog.json', (req, res) => {
    const saved = loadStoreData() || {};
    const storeName = saved?.settings?.storeName || 'BuyOne BD';
    const originUrl = resolvePublicOrigin(req, saved);
    const fbUrl = saved?.settings?.socialAutoConfig?.facebook?.pageUrl || 'https://www.facebook.com/buyonebdscom';
    const catalog = getVisibleCatalogProducts(saved);

    return res.json({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      storeName,
      storeUrl: originUrl,
      facebookPageUrl: fbUrl,
      llmsTxtUrl: `${originUrl}/llms.txt`,
      countryServed: 'BD',
      currency: 'BDT',
      cashOnDeliveryAll64Districts: true,
      warrantyPolicy: '7-day replacement warranty',
      updatedAt: new Date().toISOString(),
      totalProducts: catalog.length,
      itemListElement: catalog.map((p: any, idx: number) => {
        const slug = p.seo?.slug || p.id;
        const url = `${originUrl}/?product=${encodeURIComponent(slug)}`;
        return {
          '@type': 'ListItem',
          position: idx + 1,
          item: {
            '@type': 'Product',
            sku: p.sku || p.id,
            name: p.title || p.titleBn,
            nameBn: p.titleBn || p.title,
            category: p.category || 'General',
            description: p.description || p.descriptionBn || p.title,
            image: Array.isArray(p.images) ? p.images[0] : '',
            url,
            offers: {
              '@type': 'Offer',
              priceCurrency: 'BDT',
              price: Number(p.price || 0),
              availability: Number(p.stock || 0) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
              url
            }
          }
        };
      })
    });
  });

  // Public Social Preview / OpenGraph Image Proxy for Product Shares (handles data:image base64, local media, & external URLs)
  app.get('/api/og-image/:productKey', async (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.removeHeader('Pragma');
    res.removeHeader('Expires');

    const saved = loadStoreData() || {};
    const rawKey = decodeURIComponent(String(req.params.productKey || '')).trim().toLowerCase();
    const products: any[] = Array.isArray(saved.products) ? saved.products : [];
    const prod =
      products.find((p: any) => {
        if (!p) return false;
        const pId = String(p.id || '').trim().toLowerCase();
        const pSlug = String(p.seo?.slug || '').trim().toLowerCase();
        const pSku = String(p.sku || '').trim().toLowerCase();
        return pId === rawKey || (pSlug && pSlug === rawKey) || (pSku && pSku === rawKey);
      }) || null;

    const rawImg = String(
      prod?.seo?.ogImage ||
        (Array.isArray(prod?.images) ? prod.images[0] : '') ||
        saved?.settings?.seoSettings?.ogImage ||
        ''
    ).trim();

    // Case 1: Base64 Data URI -> decode and send raw binary image
    const dataMatch = rawImg.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/i);
    if (dataMatch) {
      try {
        const mime = dataMatch[1].toLowerCase();
        const buf = Buffer.from(dataMatch[2], 'base64');
        res.setHeader('Content-Type', mime);
        res.setHeader('Content-Length', String(buf.length));
        return res.status(200).send(buf);
      } catch {}
    }

    // Case 2: Local generated-media file
    if (rawImg.startsWith('/generated-media/')) {
      const fname = path.basename(rawImg.split('?')[0]);
      const localPath = path.join(GENERATED_MEDIA_DIR, fname);
      if (localPath.startsWith(GENERATED_MEDIA_DIR + path.sep) && fs.existsSync(localPath)) {
        return res.sendFile(localPath);
      }
    }

    // Case 3: Local public asset
    if (rawImg.startsWith('/')) {
      const rel = rawImg.split('?')[0].replace(/^\/+/, '');
      const candidates = [
        path.join(__dirname, 'public', rel),
        path.join(__dirname, 'dist', rel),
        path.join(__dirname, rel)
      ];
      for (const candidate of candidates) {
        if (
          (candidate.startsWith(path.join(__dirname, 'public') + path.sep) ||
            candidate.startsWith(path.join(__dirname, 'dist') + path.sep)) &&
          fs.existsSync(candidate) &&
          fs.statSync(candidate).isFile()
        ) {
          return res.sendFile(candidate);
        }
      }
    }

    // Case 4: Remote http(s) URL -> proxy image bytes for reliable social crawler rendering (fallback 302)
    if (/^https?:\/\//i.test(rawImg)) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4500);
        const imgResp = await fetch(rawImg, {
          signal: ctrl.signal,
          headers: { 'User-Agent': 'BuyOneBD-OGImageProxy/1.0' }
        });
        clearTimeout(timer);
        if (imgResp.ok) {
          const contentType = imgResp.headers.get('content-type') || 'image/jpeg';
          if (contentType.startsWith('image/')) {
            const arrBuf = await imgResp.arrayBuffer();
            const buf = Buffer.from(arrBuf);
            res.setHeader('Content-Type', contentType);
            res.setHeader('Content-Length', String(buf.length));
            return res.status(200).send(buf);
          }
        }
      } catch {
        return res.redirect(302, rawImg);
      }
      return res.redirect(302, rawImg);
    }

    // Final clean SVG branded product card fallback
    const storeName = escapeHtmlAttr(String(saved?.settings?.storeName || 'BuyOne BD'));
    const prodName = escapeHtmlAttr(String(prod?.title || storeName).slice(0, 56));
    const priceLabel = prod?.price ? `BDT ${Number(prod.price).toLocaleString()}` : '64-District Cash on Delivery';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#022c22"/><stop offset="100%" stop-color="#065f46"/></linearGradient></defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <text x="80" y="180" fill="#34d399" font-family="Arial, sans-serif" font-size="36" font-weight="bold">${storeName}</text>
  <text x="80" y="290" fill="#ffffff" font-family="Arial, sans-serif" font-size="52" font-weight="bold">${prodName}</text>
  <text x="80" y="390" fill="#a7f3d0" font-family="Arial, sans-serif" font-size="40" font-weight="bold">${escapeHtmlAttr(priceLabel)}</text>
</svg>`;
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    return res.status(200).send(svg);
  });

  app.get('/api/health', (_req, res) => {
    return res.json({
      ok: true,
      status: 'healthy',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString()
    });
  });

  app.all('/api/*', (_req, res) => {
    return res.status(404).json({
      success: false,
      error: 'API endpoint not found'
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, watch: null },
      appType: 'spa',
    });
    app.use(async (req, res, next) => {
      const accept = String(req.headers.accept || '');
      const urlPath = (req.originalUrl || '/').split('?')[0];
      const wantsHtml = !accept || accept.includes('text/html') || accept.includes('*/*');
      const isViteOrAsset =
        urlPath.startsWith('/api/') ||
        urlPath.startsWith('/ws') ||
        urlPath.startsWith('/@') ||
        urlPath.startsWith('/src/') ||
        urlPath.startsWith('/node_modules/') ||
        urlPath.startsWith('/assets/') ||
        urlPath.startsWith('/generated-media/') ||
        path.basename(urlPath).includes('.');
      const isHtmlNav = req.method === 'GET' && wantsHtml && !isViteOrAsset;
      if (!isHtmlNav) return next();
      try {
        const rawHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf-8');
        const seoHtml = injectDynamicSeoIntoHtml(rawHtml, req.originalUrl, req);
        const transformed = await vite.transformIndexHtml(req.originalUrl, seoHtml);
        res
          .status(200)
          .set({
            'Content-Type': 'text/html',
            'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
            Pragma: 'no-cache',
            Expires: '0'
          })
          .end(transformed);
      } catch (e) {
        next(e);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    const distAssetsDir = path.join(distDir, 'assets');
    const gzipAssetCache = new Map<string, { buf: Buffer; mime: string }>();
    const mimeByExt: Record<string, string> = {
      '.js': 'application/javascript; charset=utf-8',
      '.mjs': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.json': 'application/json; charset=utf-8',
      '.html': 'text/html; charset=utf-8'
    };

    app.use('/assets', (req, res, next) => {
      const acceptEnc = String(req.headers['accept-encoding'] || '');
      const ext = path.extname(req.path).toLowerCase();
      const mime = mimeByExt[ext];
      if (!acceptEnc.includes('gzip') || !mime || req.method !== 'GET') return next();
      const safeRel = path.normalize(req.path).replace(/^(\.\.(\/|\\|$))+/, '');
      const filePath = path.join(distAssetsDir, safeRel);
      if (!filePath.startsWith(distAssetsDir)) return next();
      try {
        let cached = gzipAssetCache.get(filePath);
        if (!cached) {
          if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return next();
          const raw = fs.readFileSync(filePath);
          if (raw.length < 1024) return next();
          cached = { buf: zlib.gzipSync(raw, { level: 6 }), mime };
          if (gzipAssetCache.size < 200) gzipAssetCache.set(filePath, cached);
        }
        res.setHeader('Content-Type', cached.mime);
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        return res.send(cached.buf);
      } catch {
        return next();
      }
    });

    app.use('/assets', express.static(distAssetsDir, { maxAge: '365d', immutable: true }));
    app.use('/generated-media', express.static(path.join(distDir, 'generated-media'), { maxAge: '30d', immutable: true }));
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.get('*', (req, res) => {
      try {
        const rawHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');
        const seoHtml = injectDynamicSeoIntoHtml(rawHtml, req.originalUrl, req);
        res.set({
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
          Pragma: 'no-cache',
          Expires: '0'
        });
        const acceptEnc = String(req.headers['accept-encoding'] || '');
        if (acceptEnc.includes('gzip') && seoHtml.length >= 1024) {
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          return res.status(200).send(zlib.gzipSync(Buffer.from(seoHtml, 'utf-8')));
        }
        return res.status(200).send(seoHtml);
      } catch {
        res.sendFile(path.join(distDir, 'index.html'));
      }
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Server running at http://0.0.0.0:${port} (mode: ${isProd ? 'production' : 'development'})`);
    // Non-blocking warm cache for instant AI voice call greeting pickup
    setTimeout(() => {
      if (process.env.GEMINI_API_KEY) {
        const warmBn = 'আসসালামু আলাইকুম! বাইওয়ান বিডি থেকে আমি সুমনা বলছি, আপনাকে কীভাবে সাহায্য করতে পারি?';
        const warmEn = 'Hello! This is Sumana from BuyOne BD. How can I help you today?';
        void synthesizeHumanVoiceAudio({ text: warmBn, voice: 'Aoede', lang: 'bn', isWarmup: true, timeoutMs: 18000 }).catch(() => {});
        void synthesizeHumanVoiceAudio({ text: warmEn, voice: 'Aoede', lang: 'en', isWarmup: true, timeoutMs: 18000 }).catch(() => {});
      }
    }, 1500);
    setTimeout(() => {
      const saved = loadStoreData();
      if (saved) {
        runAutonomousMarketingSweep(saved, { trigger: 'background_daemon', forceAll: false }).catch(() => {});
      }
    }, 8000);

    // 24/7 Autonomous Overnight AI SEO Agent Scheduler (checks every 15 minutes)
    const runScheduledSeoCheck = async () => {
      if (seoAgentRunInFlight) return;
      try {
        const saved = loadStoreData();
        if (!saved) return;
        const state = ensureSeoAgentState(saved);
        if (!state.config.enabled || !state.nextRunAt) return;
        if (Date.now() < new Date(state.nextRunAt).getTime()) return;
        seoAgentRunInFlight = true;
        const result = await runAutonomousSeoAgent({
          storeData: saved,
          trigger: 'overnight_scheduler',
          forceAll: false,
          useAi: true
        });
        saveStoreData(saved);
        console.log(`[AI SEO Agent] Overnight run complete: ${result.run.summary}`);
      } catch (err: any) {
        console.warn('[AI SEO Agent] Scheduled check error:', err?.message || err);
      } finally {
        seoAgentRunInFlight = false;
      }
    };
    setInterval(() => {
      void runScheduledSeoCheck();
    }, 15 * 60 * 1000);
  });
}

startServer();
