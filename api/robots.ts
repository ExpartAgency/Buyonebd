import { loadStoreData } from './_lib/storeAuth.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
  const saved = loadStoreData() || {};
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'm.buyonebd.com').split(',')[0].trim();
  const baseUrl = String(saved?.settings?.seoSettings?.canonicalUrl || `${proto}://${host}` || 'https://m.buyonebd.com').replace(/\/+$/, '');
  const defaultTxt = `User-agent: *\nAllow: /\nAllow: /products\nAllow: /product/\nAllow: /category/\nAllow: /tracking\nDisallow: /hossain\nDisallow: /api/\n\nSitemap: ${baseUrl}/sitemap.xml\n`;
  const customTxt = String(saved?.settings?.seoSettings?.robotsTxt || '').trim();
  return res.status(200).send(customTxt || defaultTxt);
}
