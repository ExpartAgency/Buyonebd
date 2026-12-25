import { GoogleGenAI } from '@google/genai';

export type SeoScheduleMode = '6h' | '12h' | 'daily_night' | 'weekly';

export interface SeoAgentConfig {
  enabled: boolean;
  scheduleMode: SeoScheduleMode;
  nightHourBST: number; // 0-23, default 2 (2:00 AM Bangladesh Time)
  autoFixStoreMeta: boolean;
  autoFixProducts: boolean;
  autoGenerateBlogs: boolean;
  autoPublishBlogs: boolean;
  autoIndexPing: boolean;
  preserveCustomMeta: boolean;
}

export interface SeoAgentRunEntry {
  id: string;
  trigger: 'manual' | 'overnight_scheduler' | 'voice_command';
  startedAt: string;
  finishedAt: string;
  mode: 'gemini_ai' | 'smart_local_seo';
  scoreBefore: number;
  scoreAfter: number;
  storeMetaUpdated: boolean;
  productsOptimized: number;
  blogCreatedTitle?: string;
  indexNowStatus: string;
  indexedUrls: number;
  summary: string;
}

export interface SeoAgentState {
  config: SeoAgentConfig;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastScore: number;
  runsHistory: SeoAgentRunEntry[];
}

export interface SeoScoreBreakdown {
  score: number;
  titleScore: number;
  descScore: number;
  keywordsScore: number;
  technicalScore: number;
  productsScore: number;
  blogsScore: number;
  totalProducts: number;
  optimizedProducts: number;
  publishedBlogs: number;
  issues: string[];
  wins: string[];
}

export const DEFAULT_SEO_AGENT_CONFIG: SeoAgentConfig = {
  enabled: true,
  scheduleMode: 'daily_night',
  nightHourBST: 2,
  autoFixStoreMeta: true,
  autoFixProducts: true,
  autoGenerateBlogs: true,
  autoPublishBlogs: true,
  autoIndexPing: true,
  preserveCustomMeta: true
};

export function sanitizeSeoAgentConfig(raw: any, fallback: SeoAgentConfig = DEFAULT_SEO_AGENT_CONFIG): SeoAgentConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const validSchedules: SeoScheduleMode[] = ['6h', '12h', 'daily_night', 'weekly'];
  const scheduleMode: SeoScheduleMode = validSchedules.includes(src.scheduleMode)
    ? src.scheduleMode
    : fallback.scheduleMode;
  const hourRaw = Number(src.nightHourBST);
  const nightHourBST = Number.isFinite(hourRaw) ? Math.max(0, Math.min(23, Math.round(hourRaw))) : fallback.nightHourBST;

  return {
    enabled: typeof src.enabled === 'boolean' ? src.enabled : fallback.enabled,
    scheduleMode,
    nightHourBST,
    autoFixStoreMeta: typeof src.autoFixStoreMeta === 'boolean' ? src.autoFixStoreMeta : fallback.autoFixStoreMeta,
    autoFixProducts: typeof src.autoFixProducts === 'boolean' ? src.autoFixProducts : fallback.autoFixProducts,
    autoGenerateBlogs: typeof src.autoGenerateBlogs === 'boolean' ? src.autoGenerateBlogs : fallback.autoGenerateBlogs,
    autoPublishBlogs: typeof src.autoPublishBlogs === 'boolean' ? src.autoPublishBlogs : fallback.autoPublishBlogs,
    autoIndexPing: typeof src.autoIndexPing === 'boolean' ? src.autoIndexPing : fallback.autoIndexPing,
    preserveCustomMeta: typeof src.preserveCustomMeta === 'boolean' ? src.preserveCustomMeta : fallback.preserveCustomMeta
  };
}

export function computeNextRunIso(config: SeoAgentConfig, fromMs: number = Date.now()): string | null {
  if (!config.enabled) return null;
  if (config.scheduleMode === '6h') {
    return new Date(fromMs + 6 * 3600 * 1000).toISOString();
  }
  if (config.scheduleMode === '12h') {
    return new Date(fromMs + 12 * 3600 * 1000).toISOString();
  }
  if (config.scheduleMode === 'weekly') {
    return new Date(fromMs + 7 * 24 * 3600 * 1000).toISOString();
  }
  // daily_night in BST (UTC+6)
  const utcHour = (config.nightHourBST - 6 + 24) % 24;
  const next = new Date(fromMs);
  next.setUTCHours(utcHour, 0, 0, 0);
  if (next.getTime() <= fromMs + 60_000) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next.toISOString();
}

export function ensureSeoAgentState(storeData: any): SeoAgentState {
  const existing = storeData?.seoAgentState;
  const config = sanitizeSeoAgentConfig(existing?.config, DEFAULT_SEO_AGENT_CONFIG);
  const runsHistory: SeoAgentRunEntry[] = Array.isArray(existing?.runsHistory)
    ? existing.runsHistory.slice(0, 20)
    : [];
  const lastRunAt = typeof existing?.lastRunAt === 'string' ? existing.lastRunAt : null;
  const nextRunAt =
    typeof existing?.nextRunAt === 'string' && config.enabled
      ? existing.nextRunAt
      : computeNextRunIso(config);
  const breakdown = calculateSeoScore(storeData);
  const lastScore =
    typeof existing?.lastScore === 'number' && Number.isFinite(existing.lastScore)
      ? existing.lastScore
      : breakdown.score;

  const state: SeoAgentState = { config, lastRunAt, nextRunAt, lastScore, runsHistory };
  if (storeData && typeof storeData === 'object') {
    storeData.seoAgentState = state;
  }
  return state;
}

function slugifySafe(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 72);
}

function truncateClean(raw: string, maxLen: number): string {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxLen * 0.65 ? cut.slice(0, lastSpace) : cut).trim();
}

function isProductSeoOptimized(p: any): boolean {
  const title = String(p?.seo?.metaTitle || '').trim();
  const desc = String(p?.seo?.metaDescription || '').trim();
  const slug = String(p?.seo?.slug || '').trim();
  return title.length >= 25 && title.length <= 75 && desc.length >= 80 && desc.length <= 180 && slug.length >= 3;
}

export function calculateSeoScore(storeData: any): SeoScoreBreakdown {
  const settings = storeData?.settings || {};
  const seo = settings?.seoSettings || {};
  const products: any[] = Array.isArray(storeData?.products) ? storeData.products : [];
  const blogs: any[] = Array.isArray(storeData?.blogs) ? storeData.blogs : [];

  const issues: string[] = [];
  const wins: string[] = [];

  // 1) Meta Title (20 pts)
  const title = String(seo.metaTitle || '').trim();
  let titleScore = 0;
  if (title.length >= 30 && title.length <= 65) {
    titleScore = 20;
    wins.push(`Meta title length is ideal (${title.length} chars)`);
  } else if (title.length >= 15 && title.length <= 80) {
    titleScore = 12;
    issues.push(`Meta title is ${title.length} chars (target 30–60 chars)`);
  } else {
    titleScore = title.length > 0 ? 5 : 0;
    issues.push('Meta title is missing or poorly sized');
  }

  // 2) Meta Description (20 pts)
  const desc = String(seo.metaDescription || '').trim();
  let descScore = 0;
  if (desc.length >= 110 && desc.length <= 165) {
    descScore = 20;
    wins.push(`Meta description is optimal (${desc.length} chars)`);
  } else if (desc.length >= 60 && desc.length <= 200) {
    descScore = 12;
    issues.push(`Meta description is ${desc.length} chars (target 120–160 chars)`);
  } else {
    descScore = desc.length > 0 ? 5 : 0;
    issues.push('Meta description needs improvement (target 120–160 chars)');
  }

  // 3) Keywords (10 pts)
  const kws = String(seo.keywords || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  let keywordsScore = 0;
  if (kws.length >= 6) {
    keywordsScore = 10;
    wins.push(`${kws.length} target keywords active`);
  } else if (kws.length >= 3) {
    keywordsScore = 6;
    issues.push(`Only ${kws.length} SEO keywords set (add 6+ BD intent keywords)`);
  } else {
    keywordsScore = kws.length > 0 ? 3 : 0;
    issues.push('Storefront keywords are missing');
  }

  // 4) Technical SEO (15 pts): canonical, robots, sitemap, schema
  let technicalScore = 0;
  if (/^https:\/\//i.test(String(seo.canonicalUrl || '').trim())) technicalScore += 4;
  else issues.push('Canonical HTTPS URL is missing');
  if (String(seo.robots || 'index, follow').includes('index')) technicalScore += 4;
  else issues.push('Storefront robots tag is blocking indexing');
  if (seo.sitemapEnabled !== false) technicalScore += 4;
  else issues.push('XML sitemap is disabled');
  if (seo.schemaType) technicalScore += 3;
  else issues.push('Schema.org JSON-LD type is not set');
  if (technicalScore >= 14) wins.push('Canonical, robots, sitemap & Schema.org configured');

  // 5) Product SEO Coverage (25 pts)
  const totalProducts = products.length;
  const optimizedProducts = products.filter(isProductSeoOptimized).length;
  const prodRatio = totalProducts > 0 ? optimizedProducts / totalProducts : 1;
  const productsScore = Math.round(prodRatio * 25);
  if (totalProducts > 0 && optimizedProducts === totalProducts) {
    wins.push(`All ${totalProducts} products have complete SEO tags`);
  } else if (totalProducts > 0) {
    issues.push(`${totalProducts - optimizedProducts} of ${totalProducts} products need SEO optimization`);
  }

  // 6) Blog Content Freshness (10 pts)
  const publishedBlogs = blogs.filter((b) => b && b.published !== false).length;
  const blogsScore = publishedBlogs >= 10 ? 10 : publishedBlogs >= 6 ? 8 : publishedBlogs >= 3 ? 5 : publishedBlogs > 0 ? 3 : 0;
  if (publishedBlogs >= 6) wins.push(`${publishedBlogs} published SEO blog guides live`);
  else issues.push('Publish more buying-guide blog posts for long-tail rankings');

  const score = Math.min(100, titleScore + descScore + keywordsScore + technicalScore + productsScore + blogsScore);

  return {
    score,
    titleScore,
    descScore,
    keywordsScore,
    technicalScore,
    productsScore,
    blogsScore,
    totalProducts,
    optimizedProducts,
    publishedBlogs,
    issues,
    wins
  };
}

function buildDeterministicStoreMeta(storeData: any): {
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  robotsTxt: string;
} {
  const settings = storeData?.settings || {};
  const storeName = String(settings?.storeName || 'BuyOne BD').trim();
  const canonicalBase = String(settings?.seoSettings?.canonicalUrl || 'https://m.buyonebd.com')
    .trim()
    .replace(/\/+$/, '');
  const categories: any[] = Array.isArray(storeData?.categories) ? storeData.categories : [];
  const catNames = categories
    .map((c) => String(c?.name || '').trim())
    .filter(Boolean)
    .slice(0, 4);
  const topCatsText = catNames.length ? catNames.join(', ') : 'Smart Gadgets, Fashion & Home';

  const metaTitle = truncateClean(`${storeName} | Online Shop BD — Cash on Delivery`, 60);
  const metaDescription = truncateClean(
    `Shop authentic ${topCatsText} at ${storeName}. Best prices in Bangladesh, fast 24–48h delivery & Cash on Delivery across 64 districts.`,
    158
  );

  const keywordSet = new Set([
    storeName,
    `${storeName} Bangladesh`,
    'online shopping Bangladesh',
    'best online shop Dhaka',
    'cash on delivery BD',
    'smart gadgets price in Bangladesh',
    'home essentials BD',
    'trusted ecommerce Bangladesh',
    ...catNames.map((c) => `${c} price in Bangladesh`)
  ]);

  const robotsTxt = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /hossain',
    'Disallow: /api/',
    `Sitemap: ${canonicalBase}/sitemap.xml`
  ].join('\n');

  return {
    metaTitle,
    metaDescription,
    keywords: Array.from(keywordSet).slice(0, 14).join(', '),
    robotsTxt
  };
}

function buildDeterministicProductSeo(p: any, storeName: string): {
  metaTitle: string;
  metaDescription: string;
  slug: string;
  keywords: string;
} {
  const rawTitle = String(p?.title || p?.titleBn || 'Quality Product').trim();
  const cleanTitle = rawTitle.replace(/\s+/g, ' ').replace(/price in bangladesh/i, '').trim();
  const price = Number(p?.price || 0);
  const category = String(p?.category || 'Online Shop').replace(/-/g, ' ');
  const pricePart = price > 0 ? ` — ৳${price.toLocaleString()}` : '';

  const metaTitle = truncateClean(`${cleanTitle} Price in BD${pricePart} | ${storeName}`, 60);
  const metaDescription = truncateClean(
    `Buy original ${cleanTitle} in Bangladesh at ${storeName}${price > 0 ? ` for ৳${price.toLocaleString()}` : ''}. Authentic ${category} with fast Cash on Delivery across 64 districts.`,
    158
  );
  const slug = String(p?.seo?.slug || '').trim() || slugifySafe(`${cleanTitle}-${p?.id || ''}`) || String(p?.id || 'product');
  const keywords = [
    `${cleanTitle} price in Bangladesh`,
    `buy ${cleanTitle} Dhaka`,
    `${cleanTitle} BD`,
    `${category} Bangladesh`,
    storeName,
    'cash on delivery BD'
  ].join(', ');

  return { metaTitle, metaDescription, slug, keywords };
}

function buildDeterministicBlogPost(storeData: any, autoPublish: boolean): any {
  const storeName = String(storeData?.settings?.storeName || 'BuyOne BD').trim();
  const canonicalBase = String(storeData?.settings?.seoSettings?.canonicalUrl || 'https://m.buyonebd.com')
    .trim()
    .replace(/\/+$/, '');
  const products: any[] = Array.isArray(storeData?.products) ? storeData.products : [];
  const blogs: any[] = Array.isArray(storeData?.blogs) ? storeData.blogs : [];
  const existingTitles = new Set(blogs.map((b) => String(b?.title || '').toLowerCase()));

  // Pick a product not recently featured in blog titles
  const candidate =
    products.find((p) => {
      const name = String(p?.title || '').slice(0, 22).toLowerCase();
      return name && !Array.from(existingTitles).some((t) => t.includes(name));
    }) || products[0];

  const today = new Date();
  const year = today.getFullYear();
  const monthName = today.toLocaleString('en-US', { month: 'long' });

  const prodName = String(candidate?.title || 'Trending Smart Gadgets').trim();
  const prodPrice = Number(candidate?.price || 0);
  const prodSlug = String(candidate?.seo?.slug || candidate?.id || '');
  const prodCategory = String(candidate?.category || 'smart-gadgets').replace(/-/g, ' ');
  const prodImg = Array.isArray(candidate?.images) && candidate.images[0] ? String(candidate.images[0]) : '';

  const title = truncateClean(
    `${prodName} Buying Guide & Price in Bangladesh (${monthName} ${year})`,
    110
  );
  const titleBn = truncateClean(
    `${String(candidate?.titleBn || prodName)} — দাম, বৈশিষ্ট্য ও কেনার গাইড (${year})`,
    120
  );
  const slug = slugifySafe(`${prodName}-buying-guide-bangladesh-${monthName}-${year}-${Date.now().toString(36).slice(-3)}`);

  const featuredList = products
    .slice(0, 3)
    .map((item) => {
      const t = String(item?.title || 'Featured Item');
      const pr = Number(item?.price || 0);
      const s = String(item?.seo?.slug || item?.id || '');
      return `- **${t}**${pr > 0 ? ` — ৳${pr.toLocaleString()}` : ''} ([View Product](${canonicalBase}/product/${s}))`;
    })
    .join('\n');

  const content = [
    `Looking for the best **${prodName}** price in Bangladesh in ${monthName} ${year}? At **${storeName}**, we test and verify every ${prodCategory} item before shipping to ensure genuine value and fast Cash on Delivery nationwide.`,
    '',
    `## Why Shoppers in Bangladesh Choose ${prodName}`,
    `- Verified quality with careful packaging and parcel inspection`,
    prodPrice > 0 ? `- Honest online price: **৳${prodPrice.toLocaleString()}** (subject to flash sale offers)` : `- Competitive everyday online pricing in BDT`,
    `- Fast 24-hour delivery inside Dhaka and 48–72 hours across all 64 districts`,
    `- Hassle-free Cash on Delivery — inspect first, pay on arrival`,
    '',
    `## Top Trending Picks at ${storeName}`,
    featuredList || `- Explore our latest catalog at ${canonicalBase}`,
    '',
    `## How to Order Safely`,
    `Visit the official [${prodName} product page](${canonicalBase}/product/${prodSlug}), click **Buy Now**, enter your phone number and delivery address, and confirm your order with zero advance payment required on eligible Cash on Delivery items.`,
    '',
    `*Published automatically by ${storeName} SEO Optimization Engine.*`
  ].join('\n');

  return {
    id: `blog-seo-${Date.now()}`,
    title,
    titleBn,
    slug,
    category: 'Buying Guide',
    excerpt: truncateClean(
      `Compare ${prodName} features, updated ${year} BDT price${prodPrice > 0 ? ` (৳${prodPrice.toLocaleString()})` : ''}, and nationwide Cash on Delivery tips from ${storeName}.`,
      160
    ),
    content,
    coverImage: prodImg,
    imageUrl: prodImg,
    author: `${storeName} Editorial`,
    tags: [prodCategory, 'price in Bangladesh', 'buying guide', 'cash on delivery', storeName],
    published: autoPublish,
    seo: {
      metaTitle: truncateClean(`${prodName} Price in BD (${year}) | ${storeName}`, 60),
      metaDescription: truncateClean(
        `Complete ${year} buying guide & price in Bangladesh for ${prodName}${prodPrice > 0 ? ` (৳${prodPrice.toLocaleString()})` : ''}. Order with Cash on Delivery at ${storeName}.`,
        158
      ),
      slug
    },
    createdAt: today.toISOString(),
    updatedAt: today.toISOString()
  };
}

export async function pingIndexNowUrls(storeData: any, customUrls?: string[]): Promise<{
  status: string;
  httpStatus: number;
  indexedUrls: number;
  sitemapUrl: string;
}> {
  const canonicalBase = String(storeData?.settings?.seoSettings?.canonicalUrl || 'https://m.buyonebd.com')
    .trim()
    .replace(/\/+$/, '');
  let hostName = 'm.buyonebd.com';
  try {
    hostName = new URL(canonicalBase).hostname;
  } catch {}

  const products: any[] = Array.isArray(storeData?.products) ? storeData.products : [];
  const blogs: any[] = Array.isArray(storeData?.blogs) ? storeData.blogs : [];
  const defaultUrls = [
    `${canonicalBase}/`,
    `${canonicalBase}/products`,
    `${canonicalBase}/blogs`,
    `${canonicalBase}/about`,
    `${canonicalBase}/tracking`,
    ...products.slice(0, 25).map((p) => `${canonicalBase}/product/${p?.seo?.slug || p?.id}`),
    ...blogs.filter((b) => b?.published !== false).slice(0, 10).map((b) => `${canonicalBase}/blog/${b?.slug || b?.id}`)
  ];
  const urlList = Array.isArray(customUrls) && customUrls.length > 0 ? customUrls : defaultUrls;
  const indexKey = process.env.INDEXNOW_KEY || 'buyonebd777indexnowkey2026';

  let status = 'submitted';
  let httpStatus = 200;
  try {
    const idxRes = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: hostName, key: indexKey, urlList }),
      signal: AbortSignal.timeout(4000)
    });
    httpStatus = idxRes.status;
    if (!idxRes.ok && idxRes.status !== 202) {
      status = `queued_http_${idxRes.status}`;
    }
  } catch {
    status = 'prepared_local';
  }

  return {
    status,
    httpStatus,
    indexedUrls: urlList.length,
    sitemapUrl: `${canonicalBase}/sitemap.xml`
  };
}

async function generateAiSeoPack(storeData: any): Promise<{
  storeMeta?: { metaTitle: string; metaDescription: string; keywords: string };
  productPatches?: Array<{ id: string; metaTitle: string; metaDescription: string; keywords: string }>;
  blogIdea?: { title: string; titleBn: string; excerpt: string; content: string; category: string };
  model?: string;
} | null> {
  if (!process.env.GEMINI_API_KEY) return null;

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });

  const storeName = String(storeData?.settings?.storeName || 'BuyOne BD').trim();
  const products: any[] = Array.isArray(storeData?.products) ? storeData.products : [];
  const sampleProducts = products.slice(0, 8).map((p) => ({
    id: String(p.id),
    title: String(p.title || '').slice(0, 80),
    price: Number(p.price || 0),
    category: String(p.category || 'general')
  }));

  const schema = {
    type: 'object',
    properties: {
      storeMeta: {
        type: 'object',
        properties: {
          metaTitle: { type: 'string', description: 'High-CTR SEO title, strictly 45-60 characters.' },
          metaDescription: { type: 'string', description: 'Compelling meta description, strictly 125-158 characters.' },
          keywords: { type: 'string', description: '10-12 comma-separated high-intent Bangladesh e-commerce SEO keywords.' }
        },
        required: ['metaTitle', 'metaDescription', 'keywords']
      },
      productPatches: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            metaTitle: { type: 'string' },
            metaDescription: { type: 'string' },
            keywords: { type: 'string' }
          },
          required: ['id', 'metaTitle', 'metaDescription', 'keywords']
        }
      },
      blogIdea: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          titleBn: { type: 'string' },
          category: { type: 'string' },
          excerpt: { type: 'string' },
          content: { type: 'string', description: 'Helpful markdown buying guide (220-350 words) tailored for Bangladeshi shoppers.' }
        },
        required: ['title', 'titleBn', 'category', 'excerpt', 'content']
      }
    },
    required: ['storeMeta', 'productPatches', 'blogIdea']
  };

  const prompt = [
    `You are an elite e-commerce SEO specialist optimizing "${storeName}" (https://m.buyonebd.com) for Google Search rankings in Bangladesh.`,
    `Target searches with commercial intent like "price in Bangladesh", "buy online Dhaka", "Cash on Delivery BD".`,
    `Products sample: ${JSON.stringify(sampleProducts)}`,
    `Rules: Keep metaTitle 40–60 chars, metaDescription 120–158 chars, write naturally without keyword stuffing, and mention authentic products + Cash on Delivery across 64 districts.`
  ].join('\n');

  for (const modelName of ['gemini-3.5-flash-lite', 'gemini-helium']) {
    try {
      const interaction: any = await Promise.race([
        ai.interactions.create({
          model: modelName,
          system_instruction: 'Return strictly valid JSON matching the requested SEO schema.',
          input: prompt,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema
          },
          store: false
        } as any),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('seo_ai_timeout')), 14000))
      ]);

      const raw = String(interaction?.output_text || '').trim();
      if (raw) {
        const parsed = JSON.parse(raw);
        return { ...parsed, model: modelName };
      }
    } catch (err: any) {
      console.warn(`[AI SEO Agent] ${modelName} fallback:`, err?.message || err);
    }
  }
  return null;
}

export async function runAutonomousSeoAgent(params: {
  storeData: any;
  trigger: 'manual' | 'overnight_scheduler' | 'voice_command';
  forceAll?: boolean;
  useAi?: boolean;
}): Promise<{
  run: SeoAgentRunEntry;
  state: SeoAgentState;
  before: SeoScoreBreakdown;
  after: SeoScoreBreakdown;
  changed: boolean;
}> {
  const storeData = params.storeData;
  if (!storeData.settings || typeof storeData.settings !== 'object') storeData.settings = {};
  if (!storeData.settings.seoSettings || typeof storeData.settings.seoSettings !== 'object') {
    storeData.settings.seoSettings = {};
  }
  if (!Array.isArray(storeData.products)) storeData.products = [];
  if (!Array.isArray(storeData.blogs)) storeData.blogs = [];

  const startedAt = new Date().toISOString();
  const state = ensureSeoAgentState(storeData);
  const cfg = state.config;
  const before = calculateSeoScore(storeData);
  const storeName = String(storeData.settings?.storeName || 'BuyOne BD').trim();

  let changed = false;
  let storeMetaUpdated = false;
  let productsOptimized = 0;
  let blogCreatedTitle: string | undefined;
  let mode: 'gemini_ai' | 'smart_local_seo' = 'smart_local_seo';

  const aiPack = params.useAi !== false ? await generateAiSeoPack(storeData) : null;
  if (aiPack) mode = 'gemini_ai';

  // 1) Storefront Meta Optimization
  if (cfg.autoFixStoreMeta) {
    const seo = storeData.settings.seoSettings;
    const localMeta = buildDeterministicStoreMeta(storeData);
    const shouldReplaceTitle =
      params.forceAll || !cfg.preserveCustomMeta || !String(seo.metaTitle || '').trim() || seo.metaTitle.length < 30 || seo.metaTitle.length > 65;
    const shouldReplaceDesc =
      params.forceAll || !cfg.preserveCustomMeta || !String(seo.metaDescription || '').trim() || seo.metaDescription.length < 110 || seo.metaDescription.length > 165;
    const shouldReplaceKeywords =
      params.forceAll || !cfg.preserveCustomMeta || String(seo.keywords || '').split(',').filter((k: string) => k.trim()).length < 6;

    if (shouldReplaceTitle) {
      seo.metaTitle = truncateClean(aiPack?.storeMeta?.metaTitle || localMeta.metaTitle, 62);
      storeMetaUpdated = true;
    }
    if (shouldReplaceDesc) {
      seo.metaDescription = truncateClean(aiPack?.storeMeta?.metaDescription || localMeta.metaDescription, 160);
      storeMetaUpdated = true;
    }
    if (shouldReplaceKeywords) {
      seo.keywords = truncateClean(aiPack?.storeMeta?.keywords || localMeta.keywords, 360);
      storeMetaUpdated = true;
    }
    if (!String(seo.canonicalUrl || '').trim() || !/^https:\/\//i.test(String(seo.canonicalUrl))) {
      seo.canonicalUrl = 'https://m.buyonebd.com';
      storeMetaUpdated = true;
    }
    if (!String(seo.robots || '').trim()) {
      seo.robots = 'index, follow';
      storeMetaUpdated = true;
    }
    if (!seo.schemaType) {
      seo.schemaType = 'OnlineStore';
      storeMetaUpdated = true;
    }
    if (seo.sitemapEnabled === undefined) {
      seo.sitemapEnabled = true;
      storeMetaUpdated = true;
    }
    if (!String(seo.robotsTxt || '').trim() || !String(seo.robotsTxt).includes('Disallow: /hossain')) {
      seo.robotsTxt = localMeta.robotsTxt;
      storeMetaUpdated = true;
    }
    if (storeMetaUpdated) changed = true;
  }

  // 2) Product-Level SEO Optimization (NEVER changes prices, stock, images, or IDs!)
  if (cfg.autoFixProducts && storeData.products.length > 0) {
    const aiPatchMap = new Map<string, { metaTitle: string; metaDescription: string; keywords: string }>();
    if (Array.isArray(aiPack?.productPatches)) {
      for (const patch of aiPack.productPatches) {
        if (patch?.id) aiPatchMap.set(String(patch.id), patch);
      }
    }

    for (const p of storeData.products) {
      if (!p || typeof p !== 'object') continue;
      if (!params.forceAll && cfg.preserveCustomMeta && isProductSeoOptimized(p)) {
        continue;
      }
      const aiPatch = aiPatchMap.get(String(p.id));
      const fallback = buildDeterministicProductSeo(p, storeName);
      p.seo = {
        ...(p.seo && typeof p.seo === 'object' ? p.seo : {}),
        metaTitle: truncateClean(aiPatch?.metaTitle || fallback.metaTitle, 64),
        metaDescription: truncateClean(aiPatch?.metaDescription || fallback.metaDescription, 160),
        slug: String(p?.seo?.slug || '').trim() || fallback.slug,
        keywords: truncateClean(aiPatch?.keywords || fallback.keywords, 280)
      };
      productsOptimized += 1;
      changed = true;
    }
  }

  // 3) Autonomous SEO Buying Guide Blog Post (max 1 per run)
  if (cfg.autoGenerateBlogs) {
    const lastBlogAt = storeData.blogs
      .map((b: any) => new Date(b?.createdAt || 0).getTime())
      .reduce((m: number, t: number) => (Number.isFinite(t) && t > m ? t : m), 0);
    const hoursSinceLastBlog = lastBlogAt > 0 ? (Date.now() - lastBlogAt) / 3600_000 : 999;

    // Allow manual runs anytime (capped at 1/run) and scheduled runs if >= 18h since last blog
    if (params.trigger === 'manual' || params.trigger === 'voice_command' || hoursSinceLastBlog >= 18) {
      const localBlog = buildDeterministicBlogPost(storeData, cfg.autoPublishBlogs);
      if (aiPack?.blogIdea?.title && aiPack?.blogIdea?.content) {
        const cleanSlug = slugifySafe(`${aiPack.blogIdea.title}-${Date.now().toString(36).slice(-3)}`);
        localBlog.title = truncateClean(aiPack.blogIdea.title, 110);
        localBlog.titleBn = truncateClean(aiPack.blogIdea.titleBn || localBlog.titleBn, 120);
        localBlog.category = String(aiPack.blogIdea.category || 'Buying Guide').slice(0, 48);
        localBlog.excerpt = truncateClean(aiPack.blogIdea.excerpt || localBlog.excerpt, 160);
        localBlog.content = String(aiPack.blogIdea.content).slice(0, 5000);
        localBlog.slug = cleanSlug;
        localBlog.seo = {
          metaTitle: truncateClean(`${localBlog.title} | ${storeName}`, 62),
          metaDescription: truncateClean(localBlog.excerpt, 158),
          slug: cleanSlug
        };
      }
      storeData.blogs.unshift(localBlog);
      blogCreatedTitle = localBlog.title;
      changed = true;
    }
  }

  // 4) IndexNow Search Engine Ping
  let indexNowStatus = 'skipped';
  let indexedUrls = 0;
  if (cfg.autoIndexPing) {
    const ping = await pingIndexNowUrls(storeData);
    indexNowStatus = ping.status;
    indexedUrls = ping.indexedUrls;
  }

  const after = calculateSeoScore(storeData);
  const finishedAt = new Date().toISOString();

  const summaryParts: string[] = [];
  summaryParts.push(`Score ${before.score} → ${after.score}/100`);
  if (storeMetaUpdated) summaryParts.push('store meta tuned');
  if (productsOptimized > 0) summaryParts.push(`${productsOptimized} product(s) optimized`);
  if (blogCreatedTitle) summaryParts.push('1 new SEO blog guide');
  if (cfg.autoIndexPing) summaryParts.push(`IndexNow: ${indexedUrls} URLs (${indexNowStatus})`);

  const run: SeoAgentRunEntry = {
    id: `seo-run-${Date.now().toString(36)}`,
    trigger: params.trigger,
    startedAt,
    finishedAt,
    mode,
    scoreBefore: before.score,
    scoreAfter: after.score,
    storeMetaUpdated,
    productsOptimized,
    blogCreatedTitle,
    indexNowStatus,
    indexedUrls,
    summary: summaryParts.join(' · ')
  };

  state.lastRunAt = finishedAt;
  state.nextRunAt = computeNextRunIso(cfg);
  state.lastScore = after.score;
  state.runsHistory = [run, ...state.runsHistory].slice(0, 20);
  storeData.seoAgentState = state;

  if (changed) {
    storeData.storeDataVersion = Number(storeData.storeDataVersion || 0) + 1;
    storeData.lastUpdated = finishedAt;
  }

  return { run, state, before, after, changed };
}
