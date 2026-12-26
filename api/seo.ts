import fs from 'node:fs';
import path from 'node:path';
import { loadStoreData } from './_lib/storeAuth.js';

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeHtmlAttr(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function slugify(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function findProduct(saved: any, rawSlug: string): any | null {
  const target = decodeURIComponent(String(rawSlug || '').split('?')[0].split('#')[0]).trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  if (!target || !Array.isArray(saved?.products)) return null;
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

function resolveProductImage(rawImg: string, originUrl: string, fallbackKey?: string): string {
  const trimmed = String(rawImg || '').trim();
  const cleanOrigin = String(originUrl || '').replace(/\/+$/, '');
  if (!trimmed || trimmed.startsWith('data:image/')) {
    return fallbackKey && cleanOrigin
      ? `${cleanOrigin}/api/og-image/${encodeURIComponent(fallbackKey)}`
      : '';
  }
  if (trimmed.startsWith('/')) {
    return cleanOrigin ? `${cleanOrigin}${trimmed}` : trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return cleanOrigin ? `${cleanOrigin}/${trimmed.replace(/^\/+/, '')}` : trimmed;
}

function readLocalImageMeta(rawImg: string): { width?: number; height?: number; mime?: string } {
  const match = String(rawImg || '').match(/\/generated-media\/([a-zA-Z0-9._-]+)(?:\?.*)?$/);
  if (!match) return {};
  const fname = path.basename(match[1]);
  const candidates = [
    path.join(process.cwd(), 'data', 'generated-media', fname),
    path.join(process.cwd(), 'public', 'generated-media', fname)
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) return {};
  const ext = path.extname(fname).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
  try {
    const buf = fs.readFileSync(filePath);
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

function upsertMeta(html: string, attrKey: 'name' | 'property', attrVal: string, content: string): string {
  const safeContent = escapeHtmlAttr(content);
  const tag = `<meta ${attrKey}="${attrVal}" content="${safeContent}" />`;
  const regex = new RegExp(`<meta\\s+${attrKey}=["']${attrVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*\\/?>`, 'i');
  if (regex.test(html)) return html.replace(regex, tag);
  return html.replace('</head>', `  ${tag}\n</head>`);
}

function removeMeta(html: string, attrKey: 'name' | 'property', attrVal: string): string {
  const regex = new RegExp(`\\s*<meta\\s+${attrKey}=["']${attrVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*\\/?>`, 'gi');
  return html.replace(regex, '');
}

function loadIndexTemplate(): string {
  const candidates = [
    path.join(process.cwd(), 'dist', 'index.html'),
    path.join(process.cwd(), 'index.html')
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return fs.readFileSync(p, 'utf-8');
    } catch {}
  }
  return '<!doctype html><html lang="en"><head><meta charset="UTF-8" /><title>BuyOne BD</title></head><body><div id="root"></div></body></html>';
}

export default async function handler(req: any, res: any) {
  const saved = loadStoreData() || {};
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'm.buyonebd.com').split(',')[0].trim();
  const originUrl = `${proto}://${host}`.replace(/\/+$/, '');
  const baseUrl = String(saved?.settings?.seoSettings?.canonicalUrl || originUrl || 'https://m.buyonebd.com').replace(/\/+$/, '');

  const rawType = String(req?.query?.__type || '').toLowerCase();
  const rawSlug = String(req?.query?.__slug || req?.query?.product || '').trim();
  const urlPath = String(req?.url || '').split('?')[0].toLowerCase();

  // Dynamic OpenGraph image proxy for base64/local product images
  if (rawType === 'og-image' || urlPath.startsWith('/api/og-image/')) {
    const key = rawSlug || urlPath.replace(/^\/api\/og-image\//, '');
    const prod = findProduct(saved, key);
    const rawImg = String(
      prod?.seo?.ogImage ||
        (Array.isArray(prod?.images) ? prod.images[0] : '') ||
        prod?.image ||
        saved?.settings?.seoSettings?.ogImage ||
        ''
    ).trim();

    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
    const dataMatch = rawImg.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/i);
    if (dataMatch) {
      const buf = Buffer.from(dataMatch[2], 'base64');
      res.setHeader('Content-Type', dataMatch[1].toLowerCase());
      return res.status(200).send(buf);
    }
    const targetUrl = resolveProductImage(rawImg, originUrl);
    if (targetUrl) {
      return res.redirect(302, targetUrl);
    }
    return res.status(404).send('Image not found');
  }

  // Product Share HTML with Product-Specific OpenGraph / Twitter Cards / JSON-LD
  if (rawType === 'product' || /^\/products?\//.test(urlPath)) {
    const slug = rawSlug || urlPath.replace(/^\/products?\//, '');
    let html = loadIndexTemplate();
    const matched = findProduct(saved, slug);
    const storeName = String(saved?.settings?.storeName || 'BuyOne BD').trim();

    if (matched) {
      const prodTitle = String(matched.seo?.metaTitle || matched.title || matched.titleBn || storeName).trim();
      const prodPrice = Number(matched.price || 0);
      const prodSlug = String(matched.seo?.slug || matched.id).trim();
      const title = matched.seo?.metaTitle
        ? prodTitle
        : `${prodTitle} | ৳${prodPrice.toLocaleString()} - ${storeName}`;
      const desc = String(
        matched.seo?.metaDescription ||
          matched.description ||
          matched.descriptionBn ||
          `${prodTitle} — ৳${prodPrice.toLocaleString()} (Cash on Delivery across Bangladesh)`
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
      const rawImg = String(
        matched.seo?.ogImage ||
          (Array.isArray(matched.images) ? matched.images[0] : '') ||
          matched.image ||
          ''
      ).trim();
      const ogImage = resolveProductImage(rawImg, originUrl, matched.id);
      const imgMeta = readLocalImageMeta(rawImg);
      const canonicalUrl = `${originUrl || baseUrl}/product/${encodeURIComponent(prodSlug)}`;
      const ogAlt = `${prodTitle} — ${storeName}`;

      html = html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtmlAttr(title)}</title>`);
      html = upsertMeta(html, 'name', 'description', desc);
      html = upsertMeta(html, 'property', 'og:type', 'product');
      html = upsertMeta(html, 'property', 'og:site_name', storeName);
      html = upsertMeta(html, 'property', 'og:title', title);
      html = upsertMeta(html, 'property', 'og:description', desc);
      html = upsertMeta(html, 'property', 'og:url', canonicalUrl);
      if (ogImage) {
        html = upsertMeta(html, 'property', 'og:image', ogImage);
        html = upsertMeta(html, 'property', 'og:image:secure_url', ogImage);
        html = upsertMeta(html, 'property', 'og:image:alt', ogAlt);
        if (imgMeta.mime) html = upsertMeta(html, 'property', 'og:image:type', imgMeta.mime);
        if (imgMeta.width && imgMeta.height) {
          html = upsertMeta(html, 'property', 'og:image:width', String(imgMeta.width));
          html = upsertMeta(html, 'property', 'og:image:height', String(imgMeta.height));
        } else {
          html = removeMeta(html, 'property', 'og:image:width');
          html = removeMeta(html, 'property', 'og:image:height');
        }
        html = upsertMeta(html, 'name', 'twitter:card', 'summary_large_image');
        html = upsertMeta(html, 'name', 'twitter:image', ogImage);
        html = upsertMeta(html, 'name', 'twitter:image:alt', ogAlt);
      }
      html = upsertMeta(html, 'name', 'twitter:title', title);
      html = upsertMeta(html, 'name', 'twitter:description', desc);
      html = upsertMeta(html, 'property', 'product:price:amount', String(prodPrice));
      html = upsertMeta(html, 'property', 'product:price:currency', 'BDT');
      html = upsertMeta(html, 'property', 'product:availability', Number(matched.stock ?? 1) > 0 ? 'in stock' : 'out of stock');

      if (/<link\s+rel="canonical"/i.test(html)) {
        html = html.replace(/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`);
      } else {
        html = html.replace('</head>', `  <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />\n</head>`);
      }

      const structuredData = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: matched.title || matched.titleBn || storeName,
        image: [
          ogImage,
          ...(Array.isArray(matched.images)
            ? matched.images
                .filter((u: any) => typeof u === 'string' && !u.startsWith('data:image/'))
                .map((u: string) => resolveProductImage(u, originUrl, matched.id))
            : [])
        ].filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx),
        description: desc,
        sku: matched.sku || matched.id,
        brand: { '@type': 'Brand', name: matched.brand || storeName },
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          priceCurrency: 'BDT',
          price: prodPrice,
          availability: Number(matched.stock ?? 1) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock'
        }
      };
      const jsonLdTag = `<script id="dynamic-jsonld" type="application/ld+json">${JSON.stringify(structuredData).replace(/</g, '\\u003c')}</script>`;
      if (/<script[^>]*id=["']dynamic-jsonld["'][^>]*>[\s\S]*?<\/script>/i.test(html)) {
        html = html.replace(/<script[^>]*id=["']dynamic-jsonld["'][^>]*>[\s\S]*?<\/script>/i, jsonLdTag);
      } else {
        html = html.replace('</head>', `  ${jsonLdTag}\n</head>`);
      }
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300');
    return res.status(200).send(html);
  }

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
    const isLive = typeof b?.isPublished === 'boolean' ? b.isPublished : b?.published !== false;
    if (isLive && (b?.slug || b?.id)) {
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
