import { loadStoreData } from './_lib/storeAuth.js';

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export default async function handler(req: any, res: any) {
  const saved = loadStoreData() || {};
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'm.buyonebd.com').split(',')[0].trim();
  const baseUrl = String(saved?.settings?.seoSettings?.canonicalUrl || `${proto}://${host}` || 'https://m.buyonebd.com').replace(/\/+$/, '');

  const rawType = String(req?.query?.__type || '').toLowerCase();
  const urlPath = String(req?.url || '').split('?')[0].toLowerCase();
  const isRobots = rawType === 'robots' || urlPath.endsWith('robots.txt');

  res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');

  if (isRobots) {
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    const defaultTxt = `User-agent: *\nAllow: /\nAllow: /products\nAllow: /product/\nAllow: /category/\nAllow: /tracking\nDisallow: /hossain\nDisallow: /api/\n\nSitemap: ${baseUrl}/sitemap.xml\n`;
    const customTxt = String(saved?.settings?.seoSettings?.robotsTxt || '').trim();
    return res.status(200).send(customTxt || defaultTxt);
  }

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  const now = new Date().toISOString().split('T')[0];

  const urls: Array<{ loc: string; priority: string; changefreq: string }> = [
    { loc: `${baseUrl}/`, priority: '1.0', changefreq: 'daily' },
    { loc: `${baseUrl}/products`, priority: '0.9', changefreq: 'daily' },
    { loc: `${baseUrl}/tracking`, priority: '0.6', changefreq: 'weekly' },
    { loc: `${baseUrl}/blog`, priority: '0.7', changefreq: 'weekly' }
  ];

  for (const cat of saved.categories || []) {
    if (cat?.slug) {
      urls.push({ loc: `${baseUrl}/category/${encodeURIComponent(cat.slug)}`, priority: '0.8', changefreq: 'weekly' });
    }
  }
  for (const p of saved.products || []) {
    const slug = p?.seo?.slug || p?.id;
    if (slug) {
      urls.push({ loc: `${baseUrl}/product/${encodeURIComponent(slug)}`, priority: '0.9', changefreq: 'weekly' });
    }
  }
  for (const b of saved.blogs || []) {
    if (b?.isPublished && (b?.slug || b?.id)) {
      urls.push({ loc: `${baseUrl}/blog/${encodeURIComponent(b.slug || b.id)}`, priority: '0.7', changefreq: 'monthly' });
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${now}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`
    )
    .join('\n')}\n</urlset>`;

  return res.status(200).send(xml);
}
