import { GoogleGenAI } from '@google/genai';

export type SeoScheduleMode = '6h' | '12h' | 'daily_night' | 'weekly';
export type SeoAgentAction = 'full' | 'keywords' | 'blog' | 'products' | 'issues' | 'index';

export interface SeoAgentConfig {
  enabled: boolean;
  scheduleMode: SeoScheduleMode;
  nightHourBST: number; // 0-23, default 2 (2:00 AM Bangladesh Time)
  autoResearchKeywords: boolean;
  autoFixStoreMeta: boolean;
  autoFixProducts: boolean;
  autoOptimizeDescriptions: boolean;
  autoGenerateBlogs: boolean;
  autoPublishBlogs: boolean;
  autoSolveIssues: boolean;
  autoIndexPing: boolean;
  preserveCustomMeta: boolean;
}

export interface KeywordOpportunity {
  keyword: string;
  keywordBn?: string;
  intent: 'transactional' | 'commercial' | 'informational';
  difficulty: 'low' | 'medium' | 'high';
  priority: 'high' | 'medium';
  targetType: 'product' | 'blog' | 'home' | 'category';
  targetPath: string;
  discoveredAt: string;
}

export interface SeoPageScoreItem {
  id: string;
  title: string;
  slug: string;
  score: number;
  targetPath: string;
  issues: string[];
}

export interface SeoAgentRunEntry {
  id: string;
  trigger: 'manual' | 'overnight_scheduler' | 'voice_command';
  action: SeoAgentAction;
  startedAt: string;
  finishedAt: string;
  mode: 'gemini_ai' | 'smart_local_seo';
  scoreBefore: number;
  scoreAfter: number;
  storeMetaUpdated: boolean;
  productsOptimized: number;
  descriptionsUpdated: number;
  keywordsFound: number;
  issuesSolved: string[];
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
  keywordResearch: KeywordOpportunity[];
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
  richDescriptionsCount: number;
  publishedBlogs: number;
  duplicateSlugsCount: number;
  issues: string[];
  wins: string[];
  productRankings: SeoPageScoreItem[];
  blogRankings: SeoPageScoreItem[];
}

export const DEFAULT_SEO_AGENT_CONFIG: SeoAgentConfig = {
  enabled: true,
  scheduleMode: 'daily_night',
  nightHourBST: 2,
  autoResearchKeywords: true,
  autoFixStoreMeta: true,
  autoFixProducts: true,
  autoOptimizeDescriptions: true,
  autoGenerateBlogs: true,
  autoPublishBlogs: true,
  autoSolveIssues: true,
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
    autoResearchKeywords:
      typeof src.autoResearchKeywords === 'boolean' ? src.autoResearchKeywords : fallback.autoResearchKeywords,
    autoFixStoreMeta: typeof src.autoFixStoreMeta === 'boolean' ? src.autoFixStoreMeta : fallback.autoFixStoreMeta,
    autoFixProducts: typeof src.autoFixProducts === 'boolean' ? src.autoFixProducts : fallback.autoFixProducts,
    autoOptimizeDescriptions:
      typeof src.autoOptimizeDescriptions === 'boolean'
        ? src.autoOptimizeDescriptions
        : fallback.autoOptimizeDescriptions,
    autoGenerateBlogs: typeof src.autoGenerateBlogs === 'boolean' ? src.autoGenerateBlogs : fallback.autoGenerateBlogs,
    autoPublishBlogs: typeof src.autoPublishBlogs === 'boolean' ? src.autoPublishBlogs : fallback.autoPublishBlogs,
    autoSolveIssues: typeof src.autoSolveIssues === 'boolean' ? src.autoSolveIssues : fallback.autoSolveIssues,
    autoIndexPing: typeof src.autoIndexPing === 'boolean' ? src.autoIndexPing : fallback.autoIndexPing,
    preserveCustomMeta: typeof src.preserveCustomMeta === 'boolean' ? src.preserveCustomMeta : fallback.preserveCustomMeta
  };
}

export function computeNextRunIso(config: SeoAgentConfig, fromMs: number = Date.now()): string | null {
  if (!config.enabled) return null;
  if (config.scheduleMode === '6h') return new Date(fromMs + 6 * 3600 * 1000).toISOString();
  if (config.scheduleMode === '12h') return new Date(fromMs + 12 * 3600 * 1000).toISOString();
  if (config.scheduleMode === 'weekly') return new Date(fromMs + 7 * 24 * 3600 * 1000).toISOString();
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
    ? existing.runsHistory.slice(0, 25)
    : [];
  const keywordResearch: KeywordOpportunity[] = Array.isArray(existing?.keywordResearch)
    ? existing.keywordResearch.slice(0, 40)
    : [];
  const lastRunAt = typeof existing?.lastRunAt === 'string' ? existing.lastRunAt : null;
  const nextRunAt =
    typeof existing?.nextRunAt === 'string' && config.enabled ? existing.nextRunAt : computeNextRunIso(config);
  const breakdown = calculateSeoScore(storeData);
  const lastScore =
    typeof existing?.lastScore === 'number' && Number.isFinite(existing.lastScore)
      ? existing.lastScore
      : breakdown.score;

  const state: SeoAgentState = { config, lastRunAt, nextRunAt, lastScore, keywordResearch, runsHistory };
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

function isBlogPublished(b: any): boolean {
  if (!b) return false;
  if (typeof b.isPublished === 'boolean') return b.isPublished;
  return b.published !== false;
}

function scoreProductPage(p: any): SeoPageScoreItem {
  const issues: string[] = [];
  let score = 0;
  const title = String(p?.seo?.metaTitle || '').trim();
  const desc = String(p?.seo?.metaDescription || '').trim();
  const slug = String(p?.seo?.slug || '').trim();
  const kws = String(p?.seo?.keywords || '').split(',').map((s) => s.trim()).filter(Boolean);
  const bodyEn = String(p?.description || '').trim();
  const bodyBn = String(p?.descriptionBn || '').trim();
  const feats = Array.isArray(p?.features) ? p.features.filter(Boolean) : [];
  const hasImg = Boolean(p?.seo?.ogImage || (Array.isArray(p?.images) && p.images[0]) || p?.image);

  if (title.length >= 25 && title.length <= 75) score += 20;
  else issues.push('Meta title missing/length');

  if (desc.length >= 80 && desc.length <= 180) score += 20;
  else issues.push('Meta description missing/length');

  if (slug.length >= 3) score += 15;
  else issues.push('Missing SEO slug');

  if (kws.length >= 4) score += 15;
  else issues.push('Need 4+ target keywords');

  if (bodyEn.length >= 120) score += 10;
  else issues.push('Short EN description');

  if (bodyBn.length >= 80) score += 10;
  else issues.push('Short BN description');

  if (feats.length >= 3) score += 5;
  else issues.push('Add 3+ bullet features');

  if (hasImg) score += 5;
  else issues.push('Missing OG image');

  const finalSlug = slug || String(p?.id || '');
  return {
    id: String(p?.id || ''),
    title: String(p?.title || p?.titleBn || 'Product').trim(),
    slug: finalSlug,
    score: Math.min(100, score),
    targetPath: `/product/${encodeURIComponent(finalSlug)}`,
    issues
  };
}

function scoreBlogPage(b: any): SeoPageScoreItem {
  const issues: string[] = [];
  let score = 0;
  const seoTitle = String(b?.seoTitle || b?.seo?.metaTitle || '').trim();
  const seoDesc = String(b?.seoDescription || b?.seo?.metaDescription || '').trim();
  const content = String(b?.content || '').trim();
  const contentBn = String(b?.contentBn || '').trim();
  const tags = Array.isArray(b?.tags) ? b.tags.filter(Boolean) : [];
  const slug = String(b?.slug || b?.id || '').trim();

  if (seoTitle.length >= 25 && seoTitle.length <= 75) score += 20;
  else issues.push('Blog SEO title missing/length');

  if (seoDesc.length >= 80 && seoDesc.length <= 180) score += 20;
  else issues.push('Blog SEO description missing/length');

  if (content.length >= 250) score += 20;
  else issues.push('Expand EN article content');

  if (contentBn.length >= 150) score += 15;
  else issues.push('Add BN article content');

  if (content.includes('/product/')) score += 10;
  else issues.push('Add internal product link');

  if (tags.length >= 3) score += 5;
  else issues.push('Add 3+ tags');

  if (b?.coverImage) score += 5;
  else issues.push('Add cover image');

  if (isBlogPublished(b)) score += 5;
  else issues.push('Draft (not published)');

  return {
    id: String(b?.id || ''),
    title: String(b?.title || b?.titleBn || 'Blog Post').trim(),
    slug,
    score: Math.min(100, score),
    targetPath: `/blog/${encodeURIComponent(slug)}`,
    issues
  };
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

  // 4) Technical SEO (15 pts)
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

  // Check duplicate slugs
  const seenSlugs = new Set<string>();
  let duplicateSlugsCount = 0;
  for (const p of products) {
    const s = String(p?.seo?.slug || '').trim().toLowerCase();
    if (!s) continue;
    if (seenSlugs.has(s)) duplicateSlugsCount += 1;
    else seenSlugs.add(s);
  }
  if (duplicateSlugsCount > 0) {
    issues.push(`${duplicateSlugsCount} duplicate product slug(s) detected`);
  }

  // 5) Product SEO Coverage (25 pts)
  const totalProducts = products.length;
  const optimizedProducts = products.filter(isProductSeoOptimized).length;
  const richDescriptionsCount = products.filter((p) => String(p?.description || '').trim().length >= 120).length;
  const prodRatio = totalProducts > 0 ? optimizedProducts / totalProducts : 1;
  const productsScore = Math.round(prodRatio * 25);
  if (totalProducts > 0 && optimizedProducts === totalProducts) {
    wins.push(`All ${totalProducts} products have complete SEO tags`);
  } else if (totalProducts > 0) {
    issues.push(`${totalProducts - optimizedProducts} of ${totalProducts} products need SEO optimization`);
  }
  if (totalProducts > 0 && richDescriptionsCount < totalProducts) {
    issues.push(`${totalProducts - richDescriptionsCount} product(s) have short/missing descriptions`);
  }

  // 6) Blog Content Freshness (10 pts)
  const publishedBlogs = blogs.filter(isBlogPublished).length;
  const blogsScore = publishedBlogs >= 10 ? 10 : publishedBlogs >= 6 ? 8 : publishedBlogs >= 3 ? 5 : publishedBlogs > 0 ? 3 : 0;
  if (publishedBlogs >= 6) wins.push(`${publishedBlogs} published SEO blog guides live`);
  else issues.push('Publish more buying-guide blog posts for long-tail rankings');

  const productRankings = products
    .filter((p) => p && typeof p === 'object')
    .map(scoreProductPage)
    .sort((a, b) => a.score - b.score);

  const blogRankings = blogs
    .filter((b) => b && typeof b === 'object')
    .map(scoreBlogPage)
    .sort((a, b) => a.score - b.score);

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
    richDescriptionsCount,
    publishedBlogs,
    duplicateSlugsCount,
    issues,
    wins,
    productRankings,
    blogRankings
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
    'Allow: /products',
    'Allow: /product/',
    'Allow: /category/',
    'Allow: /blog/',
    'Allow: /tracking',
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

function buildDeterministicKeywordResearch(storeData: any): KeywordOpportunity[] {
  const products: any[] = Array.isArray(storeData?.products) ? storeData.products : [];
  const categories: any[] = Array.isArray(storeData?.categories) ? storeData.categories : [];
  const storeName = String(storeData?.settings?.storeName || 'BuyOne BD').trim();
  const year = new Date().getFullYear();
  const nowIso = new Date().toISOString();
  const list: KeywordOpportunity[] = [];
  const seen = new Set<string>();

  const pushKw = (item: Omit<KeywordOpportunity, 'discoveredAt'>) => {
    const key = item.keyword.toLowerCase().trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    list.push({ ...item, discoveredAt: nowIso });
  };

  // High-intent product keywords
  for (const p of products.slice(0, 8)) {
    const cleanTitle = String(p?.title || '').replace(/\s*\|\s*buy online.*$/i, '').replace(/price in bangladesh/i, '').trim();
    const cleanBn = String(p?.titleBn || cleanTitle).trim();
    const slug = String(p?.seo?.slug || p?.id || '').trim();
    if (!cleanTitle) continue;
    pushKw({
      keyword: `${cleanTitle} price in Bangladesh`,
      keywordBn: `বাংলাদেশে ${cleanBn} এর দাম`,
      intent: 'transactional',
      difficulty: 'low',
      priority: 'high',
      targetType: 'product',
      targetPath: `/product/${encodeURIComponent(slug)}`
    });
    pushKw({
      keyword: `buy ${cleanTitle} online Dhaka COD`,
      keywordBn: `${cleanBn} অনলাইনে কিনুন ক্যাশ অন ডেলিভারি`,
      intent: 'commercial',
      difficulty: 'low',
      priority: 'high',
      targetType: 'product',
      targetPath: `/product/${encodeURIComponent(slug)}`
    });
  }

  // Category & blog informational keywords
  for (const cat of categories.slice(0, 4)) {
    const name = String(cat?.name || cat?.nameEn || '').trim();
    const slug = String(cat?.slug || slugifySafe(name)).trim();
    if (!name) continue;
    pushKw({
      keyword: `best ${name} in Bangladesh ${year}`,
      keywordBn: `সেরা ${String(cat?.nameBn || name)} ${year}`,
      intent: 'informational',
      difficulty: 'medium',
      priority: 'medium',
      targetType: 'category',
      targetPath: `/category/${encodeURIComponent(slug)}`
    });
  }

  pushKw({
    keyword: `${storeName} cash on delivery Bangladesh`,
    keywordBn: `${storeName} ক্যাশ অন ডেলিভারি`,
    intent: 'transactional',
    difficulty: 'low',
    priority: 'high',
    targetType: 'home',
    targetPath: '/'
  });

  return list.slice(0, 20);
}

function buildDeterministicProductSeo(p: any, storeName: string): {
  metaTitle: string;
  metaDescription: string;
  slug: string;
  keywords: string;
  description: string;
  descriptionBn: string;
  features: string[];
  featuresBn: string[];
} {
  const rawTitle = String(p?.title || p?.titleBn || 'Quality Product').trim();
  const cleanTitle = rawTitle.replace(/\s*\|\s*buy online.*$/i, '').replace(/price in bangladesh/i, '').replace(/\s+/g, ' ').trim();
  const cleanTitleBn = String(p?.titleBn || cleanTitle).trim();
  const price = Number(p?.price || 0);
  const category = String(p?.category || 'Online Shop').replace(/-/g, ' ');
  const warrantyEn = String(p?.warrantyInfo || '7-day easy replacement guarantee').trim();
  const warrantyBn = String(p?.warrantyInfoBn || '৭ দিনের সহজ রিপ্লেসমেন্ট গ্যারান্টি').trim();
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

  const description = [
    `Order genuine ${cleanTitle} online in Bangladesh at ${storeName}${price > 0 ? ` for only ৳${price.toLocaleString()}` : ''}.`,
    `Crafted for reliable daily performance in the ${category} category, every order is inspected before dispatch for quality assurance.`,
    `Enjoy fast 24–48 hour delivery inside Dhaka, 48–72 hour shipping across all 64 districts, ${warrantyEn}, and pay only after inspecting your parcel via Cash on Delivery.`
  ].join(' ');

  const descriptionBn = [
    `${storeName} থেকে অরিজিনাল ${cleanTitleBn} অর্ডার করুন সেরা দামে${price > 0 ? ` (মাত্র ৳${price.toLocaleString()})` : ''}।`,
    `প্রতিটি পণ্য ডেলিভারির আগে কোয়ালিটি চেক করা হয় এবং ${warrantyBn} সহ পাঠানো হয়।`,
    `ঢাকায় ২৪–৪৮ ঘণ্টা এবং সারাদেশের ৬৪ জেলায় ৪৮–৭২ ঘণ্টায় ক্যাশ অন ডেলিভারিতে হাতে পেয়ে চেক করে পেমেন্ট করুন।`
  ].join(' ');

  const features = [
    `Genuine ${cleanTitle} checked before shipping`,
    `Nationwide Cash on Delivery across all 64 districts`,
    `Fast 24–48h Dhaka & 48–72h outside Dhaka courier`,
    `${warrantyEn}`
  ];

  const featuresBn = [
    `অরিজিনাল ${cleanTitleBn} — ডেলিভারির আগে মান যাচাইকৃত`,
    `সারা বাংলাদেশের ৬৪ জেলায় ক্যাশ অন ডেলিভারি`,
    `ঢাকায় ২৪–৪৮ ঘণ্টায় ও ঢাকার বাইরে ৪৮–৭২ ঘণ্টায় দ্রুত ডেলিভারি`,
    `${warrantyBn}`
  ];

  return { metaTitle, metaDescription, slug, keywords, description, descriptionBn, features, featuresBn };
}

function buildDeterministicBlogPost(storeData: any, autoPublish: boolean): any {
  const storeName = String(storeData?.settings?.storeName || 'BuyOne BD').trim();
  const canonicalBase = String(storeData?.settings?.seoSettings?.canonicalUrl || 'https://m.buyonebd.com')
    .trim()
    .replace(/\/+$/, '');
  const products: any[] = Array.isArray(storeData?.products) ? storeData.products : [];
  const blogs: any[] = Array.isArray(storeData?.blogs) ? storeData.blogs : [];
  const existingTitles = new Set(blogs.map((b) => String(b?.title || '').toLowerCase()));

  const candidate =
    products.find((p) => {
      const name = String(p?.title || '').slice(0, 22).toLowerCase();
      return name && !Array.from(existingTitles).some((t) => t.includes(name));
    }) || products[0];

  const today = new Date();
  const year = today.getFullYear();
  const monthName = today.toLocaleString('en-US', { month: 'long' });

  const prodName = String(candidate?.title || 'Trending Smart Gadgets').trim();
  const prodNameBn = String(candidate?.titleBn || prodName).trim();
  const prodPrice = Number(candidate?.price || 0);
  const prodSlug = String(candidate?.seo?.slug || candidate?.id || '');
  const prodCategory = String(candidate?.category || 'smart-gadgets').replace(/-/g, ' ');
  const prodImg = Array.isArray(candidate?.images) && candidate.images[0] ? String(candidate.images[0]) : '';

  const title = truncateClean(`${prodName} Buying Guide & Price in Bangladesh (${monthName} ${year})`, 110);
  const titleBn = truncateClean(`${prodNameBn} — দাম, বৈশিষ্ট্য ও কেনার গাইড (${year})`, 120);
  const slug = slugifySafe(`${prodName}-buying-guide-bd-${monthName}-${year}-${Date.now().toString(36).slice(-3)}`);

  const featuredList = products
    .slice(0, 3)
    .map((item) => {
      const t = String(item?.title || 'Featured Item');
      const pr = Number(item?.price || 0);
      const s = String(item?.seo?.slug || item?.id || '');
      return `- **${t}**${pr > 0 ? ` — ৳${pr.toLocaleString()}` : ''} ([View Product](/product/${s}))`;
    })
    .join('\n');

  const excerpt = truncateClean(
    `Compare ${prodName} features, updated ${year} BDT price${prodPrice > 0 ? ` (৳${prodPrice.toLocaleString()})` : ''}, FAQs, and Cash on Delivery tips from ${storeName}.`,
    160
  );
  const excerptBn = truncateClean(
    `${prodNameBn} এর ${year} সালের আপডেট দাম${prodPrice > 0 ? ` (৳${prodPrice.toLocaleString()})` : ''}, বৈশিষ্ট্য ও ক্যাশ অন ডেলিভারিতে অর্ডার করার সম্পূর্ণ গাইড।`,
    160
  );

  const content = [
    `Looking for the best **${prodName}** price in Bangladesh in ${monthName} ${year}? At **${storeName}**, we inspect every ${prodCategory} item before shipping to ensure genuine quality and fast Cash on Delivery nationwide.`,
    '',
    `## Why Shoppers in Bangladesh Choose ${prodName}`,
    `- Quality-checked authentic item with careful protective packaging`,
    prodPrice > 0 ? `- Transparent online price: **৳${prodPrice.toLocaleString()}**` : `- Competitive everyday online pricing in BDT`,
    `- Fast 24–48 hour delivery inside Dhaka and 48–72 hours across all 64 districts`,
    `- Cash on Delivery — check your parcel upon arrival before paying`,
    '',
    `## Top Trending Picks at ${storeName}`,
    featuredList || `- Browse our full catalog at ${canonicalBase}/products`,
    '',
    `## Frequently Asked Questions`,
    `**Q: What is the price of ${prodName} in Bangladesh?**`,
    `A: ${prodPrice > 0 ? `The current price at ${storeName} is ৳${prodPrice.toLocaleString()} (subject to flash offers).` : `Check the live product page for today's updated BDT price.`}`,
    '',
    `**Q: Is Cash on Delivery available?**`,
    `A: Yes! Order directly from the [${prodName} product page](/product/${prodSlug}) and pay after receiving your parcel anywhere in Bangladesh.`
  ].join('\n');

  const contentBn = [
    `${monthName} ${year}-এ বাংলাদেশে **${prodNameBn}** এর সেরা দাম ও আসল মান খুঁজছেন? **${storeName}** প্রতিটি পণ্য ডেলিভারির আগে যাচাই করে ৬৪ জেলায় দ্রুত ক্যাশ অন ডেলিভারিতে পৌঁছে দেয়।`,
    '',
    `## কেন ${storeName} থেকে কিনবেন?`,
    `- অরিজিনাল ও মান যাচাইকৃত পণ্য`,
    prodPrice > 0 ? `- সেরা অফার মূল্য: **৳${prodPrice.toLocaleString()}**` : `- প্রতিযোগিতামূলক সাশ্রয়ী দাম`,
    `- ঢাকায় ২৪–৪৮ ঘণ্টায় এবং ঢাকার বাইরে ৪৮–৭২ ঘণ্টায় ডেলিভারি`,
    `- পণ্য হাতে পেয়ে চেক করে পেমেন্ট করার সুবিধা`,
    '',
    `## কীভাবে অর্ডার করবেন`,
    `সরাসরি [${prodNameBn} প্রোডাক্ট পেজে](/product/${prodSlug}) গিয়ে **এখনই অর্ডার করুন** বাটনে ক্লিক করে নাম, ফোন ও ঠিকানা দিলেই আপনার অর্ডার কনফার্ম হবে।`
  ].join('\n');

  const seoTitle = truncateClean(`${prodName} Price in BD (${year}) | ${storeName}`, 60);
  const seoDescription = truncateClean(
    `Complete ${year} buying guide & price in Bangladesh for ${prodName}${prodPrice > 0 ? ` (৳${prodPrice.toLocaleString()})` : ''}. Order with Cash on Delivery at ${storeName}.`,
    158
  );

  return {
    id: `blog-seo-${Date.now()}`,
    title,
    titleBn,
    slug,
    category: 'Buying Guide',
    categoryBn: 'কেনার গাইড',
    excerpt,
    excerptBn,
    content,
    contentBn,
    coverImage: prodImg,
    imageUrl: prodImg,
    author: `${storeName} Editorial`,
    tags: [prodCategory, 'price in Bangladesh', 'buying guide', 'cash on delivery', storeName],
    seoTitle,
    seoDescription,
    readTimeMinutes: Math.max(3, Math.round(content.split(/\s+/).length / 180)),
    viewsCount: 0,
    isPublished: autoPublish,
    published: autoPublish,
    publishedAt: today.toISOString(),
    seo: {
      metaTitle: seoTitle,
      metaDescription: seoDescription,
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
  submittedUrls: string[];
}> {
  const canonicalBase = String(storeData?.settings?.seoSettings?.canonicalUrl || 'https://m.buyonebd.com')
    .trim()
    .replace(/\/+$/, '');
  let hostName = 'm.buyonebd.com';
  try {
    hostName = new URL(canonicalBase).hostname;
  } catch {}

  const products: any[] = Array.isArray(storeData?.products) ? storeData.products : [];
  const categories: any[] = Array.isArray(storeData?.categories) ? storeData.categories : [];
  const blogs: any[] = Array.isArray(storeData?.blogs) ? storeData.blogs : [];
  const defaultUrls = [
    `${canonicalBase}/`,
    `${canonicalBase}/products`,
    `${canonicalBase}/blog`,
    `${canonicalBase}/tracking`,
    ...categories.slice(0, 15).map((c) => `${canonicalBase}/category/${encodeURIComponent(c?.slug || c?.id || '')}`).filter((u) => !u.endsWith('/')),
    ...products.slice(0, 50).map((p) => `${canonicalBase}/product/${encodeURIComponent(p?.seo?.slug || p?.id || '')}`),
    ...blogs.filter(isBlogPublished).slice(0, 25).map((b) => `${canonicalBase}/blog/${encodeURIComponent(b?.slug || b?.id || '')}`)
  ];
  const urlList = Array.isArray(customUrls) && customUrls.length > 0 ? customUrls : defaultUrls;
  const uniqueUrls = Array.from(new Set(urlList)).slice(0, 100);
  const indexKey = process.env.INDEXNOW_KEY || 'buyonebd777indexnowkey2026';

  let status = 'submitted';
  let httpStatus = 200;
  try {
    const idxRes = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: hostName, key: indexKey, urlList: uniqueUrls }),
      signal: AbortSignal.timeout(4500)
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
    indexedUrls: uniqueUrls.length,
    sitemapUrl: `${canonicalBase}/sitemap.xml`,
    submittedUrls: uniqueUrls.slice(0, 12)
  };
}

async function generateAiSeoPack(storeData: any, action: SeoAgentAction): Promise<{
  storeMeta?: { metaTitle: string; metaDescription: string; keywords: string };
  keywords?: Array<{
    keyword: string;
    keywordBn?: string;
    intent?: 'transactional' | 'commercial' | 'informational';
    difficulty?: 'low' | 'medium' | 'high';
    priority?: 'high' | 'medium';
    targetPath?: string;
  }>;
  productPatches?: Array<{
    id: string;
    metaTitle: string;
    metaDescription: string;
    keywords: string;
    description?: string;
    descriptionBn?: string;
    features?: string[];
    featuresBn?: string[];
  }>;
  blogIdea?: {
    title: string;
    titleBn: string;
    category: string;
    categoryBn?: string;
    excerpt: string;
    excerptBn?: string;
    content: string;
    contentBn?: string;
    tags?: string[];
  };
  model?: string;
} | null> {
  if (!process.env.GEMINI_API_KEY) return null;
  if (action === 'index' || action === 'issues') return null;

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });

  const storeName = String(storeData?.settings?.storeName || 'BuyOne BD').trim();
  const products: any[] = Array.isArray(storeData?.products) ? storeData.products : [];
  const sampleProducts = products.slice(0, 8).map((p) => ({
    id: String(p.id),
    slug: String(p?.seo?.slug || p.id),
    title: String(p.title || '').slice(0, 80),
    titleBn: String(p.titleBn || '').slice(0, 80),
    price: Number(p.price || 0),
    category: String(p.category || 'general')
  }));

  const schema = {
    type: 'object',
    properties: {
      storeMeta: {
        type: 'object',
        properties: {
          metaTitle: { type: 'string' },
          metaDescription: { type: 'string' },
          keywords: { type: 'string' }
        },
        required: ['metaTitle', 'metaDescription', 'keywords']
      },
      keywords: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            keyword: { type: 'string' },
            keywordBn: { type: 'string' },
            intent: { type: 'string' },
            difficulty: { type: 'string' },
            priority: { type: 'string' },
            targetPath: { type: 'string' }
          },
          required: ['keyword', 'intent', 'difficulty', 'priority', 'targetPath']
        }
      },
      productPatches: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            metaTitle: { type: 'string' },
            metaDescription: { type: 'string' },
            keywords: { type: 'string' },
            description: { type: 'string' },
            descriptionBn: { type: 'string' },
            features: { type: 'array', items: { type: 'string' } },
            featuresBn: { type: 'array', items: { type: 'string' } }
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
          categoryBn: { type: 'string' },
          excerpt: { type: 'string' },
          excerptBn: { type: 'string' },
          content: { type: 'string' },
          contentBn: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } }
        },
        required: ['title', 'titleBn', 'category', 'excerpt', 'content']
      }
    },
    required: ['storeMeta', 'keywords', 'productPatches', 'blogIdea']
  };

  const prompt = [
    `You are an elite e-commerce SEO specialist optimizing "${storeName}" (https://m.buyonebd.com) for Google Search rankings in Bangladesh.`,
    `Requested action focus: ${action}.`,
    `Research 8-12 high-intent long-tail English & Bangla keywords ("price in Bangladesh", "buy online Dhaka", "Cash on Delivery BD").`,
    `Write conversion-focused EN + BN product descriptions (140-260 chars) and 3-4 short bullet features per product.`,
    `Write 1 helpful SEO buying-guide blog post in both English and Bangla (220-350 words EN, 120-220 words BN) with an FAQ section and markdown internal link like [Product](/product/<slug>).`,
    `Products sample: ${JSON.stringify(sampleProducts)}`,
    `Rules: Keep metaTitle 40-60 chars, metaDescription 120-158 chars, write naturally without keyword stuffing, and mention nationwide 64-district Cash on Delivery.`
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
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('seo_ai_timeout')), 16000))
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
  action?: SeoAgentAction;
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
  const action: SeoAgentAction = params.action || 'full';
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
  let descriptionsUpdated = 0;
  let keywordsFound = 0;
  let blogCreatedTitle: string | undefined;
  const issuesSolved: string[] = [];
  let mode: 'gemini_ai' | 'smart_local_seo' = 'smart_local_seo';

  const aiPack = params.useAi !== false ? await generateAiSeoPack(storeData, action) : null;
  if (aiPack) mode = 'gemini_ai';

  const doKeywords = action === 'keywords' || (action === 'full' && cfg.autoResearchKeywords);
  const doStoreMeta = action === 'issues' || (action === 'full' && (cfg.autoFixStoreMeta || cfg.autoSolveIssues));
  const doProducts = action === 'products' || action === 'issues' || (action === 'full' && (cfg.autoFixProducts || cfg.autoSolveIssues));
  const doDescriptions = action === 'products' || (action === 'full' && cfg.autoOptimizeDescriptions);
  const doBlog = action === 'blog' || (action === 'full' && cfg.autoGenerateBlogs);
  const doIssues = action === 'issues' || (action === 'full' && cfg.autoSolveIssues);
  const doIndex = action === 'index' || (action === 'full' && cfg.autoIndexPing);

  // 1) Keyword Research
  if (doKeywords) {
    const localKws = buildDeterministicKeywordResearch(storeData);
    const nowIso = new Date().toISOString();
    const aiKws: KeywordOpportunity[] = Array.isArray(aiPack?.keywords)
      ? aiPack.keywords
          .filter((k) => k && typeof k.keyword === 'string' && k.keyword.trim())
          .map((k) => ({
            keyword: k.keyword.trim().slice(0, 90),
            keywordBn: k.keywordBn ? String(k.keywordBn).trim().slice(0, 100) : undefined,
            intent:
              k.intent === 'transactional' || k.intent === 'commercial' || k.intent === 'informational'
                ? k.intent
                : 'commercial',
            difficulty: k.difficulty === 'low' || k.difficulty === 'medium' || k.difficulty === 'high' ? k.difficulty : 'low',
            priority: k.priority === 'high' || k.priority === 'medium' ? k.priority : 'medium',
            targetType: String(k.targetPath || '').startsWith('/blog')
              ? 'blog'
              : String(k.targetPath || '').startsWith('/category')
              ? 'category'
              : String(k.targetPath || '').startsWith('/product')
              ? 'product'
              : 'home',
            targetPath: String(k.targetPath || '/').trim() || '/',
            discoveredAt: nowIso
          }))
      : [];

    const merged: KeywordOpportunity[] = [];
    const seenKw = new Set<string>();
    for (const kw of [...aiKws, ...localKws]) {
      const key = kw.keyword.toLowerCase();
      if (seenKw.has(key)) continue;
      seenKw.add(key);
      merged.push(kw);
      if (merged.length >= 24) break;
    }
    state.keywordResearch = merged;
    keywordsFound = merged.length;
    changed = true;
    issuesSolved.push(`Researched ${keywordsFound} high-intent BD keywords`);
  }

  // 2) Storefront Meta & Technical Issue Solver
  if (doStoreMeta) {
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
      issuesSolved.push('Optimized storefront meta title (30–60 chars)');
    }
    if (shouldReplaceDesc) {
      seo.metaDescription = truncateClean(aiPack?.storeMeta?.metaDescription || localMeta.metaDescription, 160);
      storeMetaUpdated = true;
      issuesSolved.push('Optimized storefront meta description (120–160 chars)');
    }
    if (shouldReplaceKeywords) {
      seo.keywords = truncateClean(aiPack?.storeMeta?.keywords || localMeta.keywords, 360);
      storeMetaUpdated = true;
      issuesSolved.push('Updated storefront target keywords');
    }
    if (!String(seo.canonicalUrl || '').trim() || !/^https:\/\//i.test(String(seo.canonicalUrl))) {
      seo.canonicalUrl = 'https://m.buyonebd.com';
      storeMetaUpdated = true;
      issuesSolved.push('Set HTTPS canonical URL');
    }
    if (!String(seo.robots || '').trim() || !String(seo.robots).includes('index')) {
      seo.robots = 'index, follow';
      storeMetaUpdated = true;
      issuesSolved.push('Enabled search engine indexing in robots meta');
    }
    if (!seo.schemaType) {
      seo.schemaType = 'OnlineStore';
      storeMetaUpdated = true;
      issuesSolved.push('Enabled OnlineStore Schema.org JSON-LD');
    }
    if (seo.sitemapEnabled === false || seo.sitemapEnabled === undefined) {
      seo.sitemapEnabled = true;
      storeMetaUpdated = true;
      issuesSolved.push('Enabled XML sitemap');
    }
    if (!String(seo.robotsTxt || '').trim() || !String(seo.robotsTxt).includes('Disallow: /hossain')) {
      seo.robotsTxt = localMeta.robotsTxt;
      storeMetaUpdated = true;
      issuesSolved.push('Hardened robots.txt and sitemap link');
    }
    if (storeMetaUpdated) changed = true;
  }

  // 3) Product-Level SEO, Duplicate Slug Repair & Description Upgrade (never alters price, stock, ID, or images!)
  if (doProducts && storeData.products.length > 0) {
    type AiProductPatch = NonNullable<NonNullable<typeof aiPack>['productPatches']>[number];
    const aiPatchMap = new Map<string, AiProductPatch>();
    if (Array.isArray(aiPack?.productPatches)) {
      for (const patch of aiPack.productPatches) {
        if (patch?.id) aiPatchMap.set(String(patch.id), patch);
      }
    }

    const usedSlugs = new Set<string>();
    let dedupCount = 0;
    let ogFixedCount = 0;

    for (const p of storeData.products) {
      if (!p || typeof p !== 'object') continue;
      const fallback = buildDeterministicProductSeo(p, storeName);
      const aiPatch = aiPatchMap.get(String(p.id));

      // Deduplicate & fix missing slugs
      let nextSlug = String(p?.seo?.slug || '').trim() || fallback.slug;
      const normSlug = nextSlug.toLowerCase();
      if (usedSlugs.has(normSlug)) {
        nextSlug = `${nextSlug}-${String(p.id || Date.now().toString(36)).slice(-4).toLowerCase()}`;
        dedupCount += 1;
      }
      usedSlugs.add(nextSlug.toLowerCase());

      // Ensure seo.ogImage points to primary non-data product image
      const existingOg = String(p?.seo?.ogImage || '').trim();
      const firstImg = Array.isArray(p?.images) && typeof p.images[0] === 'string' && !p.images[0].startsWith('data:')
        ? p.images[0].trim()
        : typeof p?.image === 'string' && !p.image.startsWith('data:')
        ? p.image.trim()
        : '';
      const resolvedOg = existingOg || firstImg;
      if (!existingOg && firstImg) ogFixedCount += 1;

      const needsMetaFix = params.forceAll || !cfg.preserveCustomMeta || !isProductSeoOptimized(p) || nextSlug !== String(p?.seo?.slug || '').trim() || (!existingOg && Boolean(firstImg));
      if (needsMetaFix) {
        p.seo = {
          ...(p.seo && typeof p.seo === 'object' ? p.seo : {}),
          metaTitle:
            !params.forceAll && cfg.preserveCustomMeta && String(p?.seo?.metaTitle || '').trim().length >= 25 && String(p?.seo?.metaTitle || '').trim().length <= 75
              ? p.seo.metaTitle
              : truncateClean(aiPatch?.metaTitle || fallback.metaTitle, 64),
          metaDescription:
            !params.forceAll && cfg.preserveCustomMeta && String(p?.seo?.metaDescription || '').trim().length >= 80 && String(p?.seo?.metaDescription || '').trim().length <= 180
              ? p.seo.metaDescription
              : truncateClean(aiPatch?.metaDescription || fallback.metaDescription, 160),
          slug: nextSlug,
          keywords:
            !params.forceAll && cfg.preserveCustomMeta && String(p?.seo?.keywords || '').split(',').filter((x: string) => x.trim()).length >= 4
              ? p.seo.keywords
              : truncateClean(aiPatch?.keywords || fallback.keywords, 280),
          ...(resolvedOg ? { ogImage: resolvedOg } : {})
        };
        productsOptimized += 1;
        changed = true;
      }

      if (doDescriptions) {
        let descChanged = false;
        if (params.forceAll || String(p.description || '').trim().length < 120) {
          p.description = String(aiPatch?.description || fallback.description).trim();
          descChanged = true;
        }
        if (params.forceAll || String(p.descriptionBn || '').trim().length < 80) {
          p.descriptionBn = String(aiPatch?.descriptionBn || fallback.descriptionBn).trim();
          descChanged = true;
        }
        if (params.forceAll || !Array.isArray(p.features) || p.features.filter(Boolean).length < 3) {
          p.features = Array.isArray(aiPatch?.features) && aiPatch.features.length >= 3 ? aiPatch.features.slice(0, 6) : fallback.features;
          descChanged = true;
        }
        if (params.forceAll || !Array.isArray(p.featuresBn) || p.featuresBn.filter(Boolean).length < 3) {
          p.featuresBn =
            Array.isArray(aiPatch?.featuresBn) && aiPatch.featuresBn.length >= 3
              ? aiPatch.featuresBn.slice(0, 6)
              : fallback.featuresBn;
          descChanged = true;
        }
        if (descChanged) {
          descriptionsUpdated += 1;
          changed = true;
        }
      }
    }

    if (dedupCount > 0) issuesSolved.push(`Fixed ${dedupCount} duplicate product slug(s)`);
    if (ogFixedCount > 0) issuesSolved.push(`Linked OG share image on ${ogFixedCount} product(s)`);
    if (descriptionsUpdated > 0) issuesSolved.push(`Upgraded EN/BN descriptions on ${descriptionsUpdated} product(s)`);
  }

  // 4) Repair Existing Blog Posts (isPublished flag, bilingual fields, SEO meta, internal product link)
  if (doIssues && storeData.blogs.length > 0) {
    let blogsRepaired = 0;
    const firstProd = storeData.products[0];
    const firstSlug = String(firstProd?.seo?.slug || firstProd?.id || '').trim();
    const firstProdTitle = String(firstProd?.title || 'Featured Product').trim();
    for (const b of storeData.blogs) {
      if (!b || typeof b !== 'object') continue;
      let fixed = false;
      if (typeof b.isPublished !== 'boolean') {
        b.isPublished = b.published !== false;
        fixed = true;
      }
      if (!b.publishedAt) {
        b.publishedAt = b.createdAt || new Date().toISOString();
        fixed = true;
      }
      if (!b.slug) {
        b.slug = slugifySafe(b.title || b.id || `post-${Date.now()}`);
        fixed = true;
      }
      if (!b.excerptBn && b.excerpt) {
        b.excerptBn = b.excerpt;
        fixed = true;
      }
      if (!b.contentBn && b.content) {
        b.contentBn = b.content;
        fixed = true;
      }
      if (!b.categoryBn) {
        b.categoryBn = 'কেনার গাইড';
        fixed = true;
      }
      if (!b.seoTitle) {
        b.seoTitle = truncateClean(`${b.title || storeName} | ${storeName}`, 60);
        fixed = true;
      }
      if (!b.seoDescription) {
        b.seoDescription = truncateClean(b.excerpt || b.title || storeName, 158);
        fixed = true;
      }
      if (!b.readTimeMinutes || b.readTimeMinutes < 1) {
        b.readTimeMinutes = Math.max(3, Math.round(String(b.content || '').split(/\s+/).length / 180));
        fixed = true;
      }
      if (!b.coverImage && firstProd && Array.isArray(firstProd.images) && firstProd.images[0]) {
        b.coverImage = firstProd.images[0];
        fixed = true;
      }
      if (firstSlug && typeof b.content === 'string' && !b.content.includes('/product/')) {
        b.content = `${b.content}\n\nRelated product: [${firstProdTitle}](/product/${firstSlug})`;
        fixed = true;
      }
      if (fixed) {
        blogsRepaired += 1;
        changed = true;
      }
    }
    if (blogsRepaired > 0) {
      issuesSolved.push(`Repaired SEO/publish fields on ${blogsRepaired} blog post(s)`);
    }
  }

  // 5) Autonomous Bilingual SEO Buying-Guide Blog Post
  if (doBlog) {
    const lastBlogAt = storeData.blogs
      .map((b: any) => new Date(b?.createdAt || 0).getTime())
      .reduce((m: number, t: number) => (Number.isFinite(t) && t > m ? t : m), 0);
    const hoursSinceLastBlog = lastBlogAt > 0 ? (Date.now() - lastBlogAt) / 3600_000 : 999;

    if (action === 'blog' || params.trigger === 'manual' || params.trigger === 'voice_command' || hoursSinceLastBlog >= 18) {
      const localBlog = buildDeterministicBlogPost(storeData, cfg.autoPublishBlogs);
      if (aiPack?.blogIdea?.title && aiPack?.blogIdea?.content) {
        const cleanSlug = slugifySafe(`${aiPack.blogIdea.title}-${Date.now().toString(36).slice(-3)}`);
        localBlog.title = truncateClean(aiPack.blogIdea.title, 110);
        localBlog.titleBn = truncateClean(aiPack.blogIdea.titleBn || localBlog.titleBn, 120);
        localBlog.category = String(aiPack.blogIdea.category || 'Buying Guide').slice(0, 48);
        localBlog.categoryBn = String(aiPack.blogIdea.categoryBn || 'কেনার গাইড').slice(0, 48);
        localBlog.excerpt = truncateClean(aiPack.blogIdea.excerpt || localBlog.excerpt, 160);
        localBlog.excerptBn = truncateClean(aiPack.blogIdea.excerptBn || localBlog.excerptBn, 160);
        localBlog.content = String(aiPack.blogIdea.content).slice(0, 6000);
        localBlog.contentBn = String(aiPack.blogIdea.contentBn || localBlog.contentBn).slice(0, 6000);
        localBlog.tags = Array.isArray(aiPack.blogIdea.tags) && aiPack.blogIdea.tags.length > 0 ? aiPack.blogIdea.tags.slice(0, 8) : localBlog.tags;
        localBlog.slug = cleanSlug;
        localBlog.seoTitle = truncateClean(`${localBlog.title} | ${storeName}`, 60);
        localBlog.seoDescription = truncateClean(localBlog.excerpt, 158);
        localBlog.readTimeMinutes = Math.max(3, Math.round(localBlog.content.split(/\s+/).length / 180));
        localBlog.seo = {
          metaTitle: localBlog.seoTitle,
          metaDescription: localBlog.seoDescription,
          slug: cleanSlug
        };
      }
      storeData.blogs.unshift(localBlog);
      blogCreatedTitle = localBlog.title;
      changed = true;
      issuesSolved.push(`Published new bilingual SEO blog: ${truncateClean(localBlog.title, 48)}`);
    }
  }

  // 6) Search Engine Indexing Submission (IndexNow + Sitemap URL batch)
  let indexNowStatus = 'skipped';
  let indexedUrls = 0;
  if (doIndex) {
    const ping = await pingIndexNowUrls(storeData);
    indexNowStatus = ping.status;
    indexedUrls = ping.indexedUrls;
    issuesSolved.push(`Submitted ${indexedUrls} URLs to IndexNow (${indexNowStatus})`);
  }

  const after = calculateSeoScore(storeData);
  const finishedAt = new Date().toISOString();

  const summaryParts: string[] = [];
  summaryParts.push(`Score ${before.score} → ${after.score}/100`);
  if (keywordsFound > 0) summaryParts.push(`${keywordsFound} keywords`);
  if (storeMetaUpdated) summaryParts.push('store meta fixed');
  if (productsOptimized > 0) summaryParts.push(`${productsOptimized} products SEO`);
  if (descriptionsUpdated > 0) summaryParts.push(`${descriptionsUpdated} descriptions`);
  if (blogCreatedTitle) summaryParts.push('1 new bilingual blog');
  if (doIndex) summaryParts.push(`IndexNow: ${indexedUrls} URLs (${indexNowStatus})`);

  const run: SeoAgentRunEntry = {
    id: `seo-run-${Date.now().toString(36)}`,
    trigger: params.trigger,
    action,
    startedAt,
    finishedAt,
    mode,
    scoreBefore: before.score,
    scoreAfter: after.score,
    storeMetaUpdated,
    productsOptimized,
    descriptionsUpdated,
    keywordsFound,
    issuesSolved,
    blogCreatedTitle,
    indexNowStatus,
    indexedUrls,
    summary: summaryParts.join(' · ')
  };

  state.lastRunAt = finishedAt;
  state.nextRunAt = computeNextRunIso(cfg);
  state.lastScore = after.score;
  state.runsHistory = [run, ...state.runsHistory].slice(0, 25);
  storeData.seoAgentState = state;

  if (changed) {
    storeData.storeDataVersion = Number(storeData.storeDataVersion || 0) + 1;
    storeData.lastUpdated = finishedAt;
  }

  return { run, state, before, after, changed };
}
