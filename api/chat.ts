import { GoogleGenAI } from '@google/genai';
import { loadStoreData, safeParseReqBody } from './_lib/storeAuth.js';

function getLiveFees() {
  const saved = loadStoreData() || {};
  const df = saved?.settings?.deliveryFees || {};
  return {
    saved,
    dhakaInside: Number(df.dhakaInside ?? 80),
    dhakaSub: Number(df.dhakaSub ?? 100),
    dhakaOutside: Number(df.dhakaOutside ?? 130)
  };
}

function getVisibleProducts(saved: any): any[] {
  const list = Array.isArray(saved?.products) ? saved.products : [];
  return list.filter((p: any) => p && !p.archived && p.status !== 'draft');
}

function buildLocalReply(params: {
  message: string;
  lang: string;
  products: any[];
  orders: any[];
  assistantDraft?: boolean;
}) {
  const { message, lang, products, orders, assistantDraft } = params;
  const q = String(message || '').trim().toLowerCase();
  const isEn = lang === 'en';

  if (assistantDraft) {
    const { dhakaInside, dhakaSub, dhakaOutside } = getLiveFees();
    return {
      reply: isEn
        ? `Hello! Thank you for reaching out. Cash on Delivery is available across all 64 districts (Dhaka ৳${dhakaInside}, Sub-Dhaka ৳${dhakaSub}, Outside ৳${dhakaOutside}). Please let us know how we can confirm your order!`
        : `আসসালামু আলাইকুম! আমাদের সাথে যোগাযোগ করার জন্য ধন্যবাদ। সারা বাংলাদেশে ক্যাশ অন ডেলিভারি সুবিধা রয়েছে (ঢাকা ৳${dhakaInside}, সাব-ঢাকা ৳${dhakaSub}, ঢাকার বাইরে ৳${dhakaOutside})। কীভাবে আপনাকে সাহায্য করতে পারি?`,
      quickActions: []
    };
  }

  const orderMatch = String(message || '').match(/(BD-[A-Z0-9-]+|POS-[A-Z0-9-]+)/i);
  if (orderMatch && Array.isArray(orders)) {
    const ord = orders.find((o: any) => String(o?.id || '').toLowerCase() === orderMatch[1].toLowerCase());
    if (ord) {
      const quickActions: any[] = [
        { label: isEn ? `📍 Track #${ord.id}` : `📍 ট্র্যাক #${ord.id}`, action: `track_${ord.id}` }
      ];
      if (ord.status === 'pending' || ord.status === 'on_hold') {
        quickActions.unshift({
          label: isEn ? `✅ Confirm #${ord.id} Now` : `✅ #${ord.id} কনফার্ম করুন`,
          action: `confirm_order_${ord.id}`
        });
      }
      return {
        reply: isEn
          ? `Order #${ord.id} (${ord.customer?.name}) — Status: ${String(ord.status || 'pending').toUpperCase()}, Total: ৳${ord.pricing?.total || 0}.`
          : `অর্ডার #${ord.id} (${ord.customer?.name}) — অবস্থা: ${String(ord.status || 'pending').toUpperCase()}, মোট বিল: ৳${ord.pricing?.total || 0}।`,
        quickActions
      };
    }
  }

  const matched = Array.isArray(products)
    ? products
        .filter((p: any) => {
          const hay = `${p.title || ''} ${p.titleBn || ''} ${p.category || ''} ${p.brand || ''}`.toLowerCase();
          return q.split(/\s+/).some((tok) => tok.length >= 2 && hay.includes(tok));
        })
        .slice(0, 3)
    : [];

  if (matched.length > 0) {
    const lines = matched
      .map((p: any, i: number) => `${i + 1}. ${isEn ? p.title : p.titleBn || p.title} — ৳${p.price}`)
      .join('\n');
    const quickActions = matched.map((p: any) => ({
      label: p.stock > 0
        ? (isEn ? `⚡ 1-Click Order: ${p.title.slice(0, 18)}` : `⚡ ১-ক্লিক অর্ডার`)
        : (isEn ? `🔔 Notify When Available` : `🔔 স্টক অ্যালার্ট`),
      action: p.stock > 0 ? `buy_${p.id}` : `view_${p.id}`
    }));
    return {
      reply: isEn
        ? `Matching products:\n${lines}\nTap below for 1-click checkout!`
        : `আপনার পছন্দের পণ্য:\n${lines}\nনিচের বাটনে ক্লিক করে অর্ডার করুন!`,
      quickActions
    };
  }

  return {
    reply: isEn
      ? 'Welcome to BuyOne BD AI Agent! Tell me a product name, ask delivery rates, or send an Order ID to confirm & track live.'
      : 'বাইওয়ান বিডি এআই এজেন্টে স্বাগতম! আপনার পছন্দের পণ্যের নাম লিখুন বা অর্ডার আইডি দিয়ে এক ক্লিকে অর্ডার কনফার্ম ও ট্র্যাক করুন।',
    quickActions: [{ label: isEn ? '🛍️ View All Products' : '🛍️ সব পণ্য দেখুন', action: 'browse_all' }]
  };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  try {
    const body = safeParseReqBody(req);
    const route = String(req.query?.__route || '').replace(/^\/+|\/+$/g, '');

    if (route === 'ai/related-products') {
      const { productId = '', category = '', subcategory = '', tags = [], lang = 'en', limit = 4 } = body;
      const maxItems = Math.max(1, Math.min(8, Number(limit) || 4));
      const { saved } = getLiveFees();
      const catalog = getVisibleProducts(saved);
      const target = catalog.find((p: any) => String(p.id) === String(productId));
      const targetCat = String(target?.category || category || '').trim().toLowerCase();
      const targetSub = String(target?.subcategory || subcategory || '').trim().toLowerCase();
      const targetTags = new Set(
        (Array.isArray(target?.tags) && target.tags.length > 0 ? target.tags : Array.isArray(tags) ? tags : [])
          .map((t: any) => String(t).trim().toLowerCase())
          .filter(Boolean)
      );
      const others = catalog.filter((p: any) => String(p.id) !== String(productId));
      const products = others
        .map((cand: any) => {
          let score = 0;
          if (targetSub && String(cand.subcategory || '').trim().toLowerCase() === targetSub) score += 16;
          if (targetCat && String(cand.category || '').trim().toLowerCase() === targetCat) score += 10;
          (Array.isArray(cand.tags) ? cand.tags : []).forEach((t: any) => {
            if (targetTags.has(String(t).trim().toLowerCase())) score += 7;
          });
          if (Number(cand.stock || 0) > 0) score += 2;
          return { cand, score };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, maxItems)
        .map((x) => x.cand);
      const reasonEn = targetSub || targetTags.size > 0
        ? 'Matched by category, subcategory, and product tags for a cohesive setup.'
        : 'Selected from the same department based on popularity and buyer fit.';
      const reasonBn = targetSub || targetTags.size > 0
        ? 'একই ক্যাটাগরি, সাব-ক্যাটাগরি এবং পণ্যের ট্যাগের সাথে সামঞ্জস্য রেখে সেরা বিকল্পগুলো বাছাই করা হয়েছে।'
        : 'একই বিভাগের জনপ্রিয়তা ও ক্রেতাদের পছন্দ অনুযায়ী মানানসই পণ্যগুলো বাছাই করা হয়েছে।';
      return res.status(200).json({
        success: true,
        ok: true,
        products,
        relatedProducts: products,
        productIds: products.map((p: any) => p.id),
        reasonEn,
        reasonBn,
        reason: lang === 'bn' ? reasonBn : reasonEn,
        source: 'smart_match'
      });
    }

    if (route === 'ai/cart-upsell') {
      const { cartProductIds = [], cartTotal = 0, lang = 'bn' } = body;
      const inCartSet = new Set((Array.isArray(cartProductIds) ? cartProductIds : []).map(String));
      const { saved } = getLiveFees();
      const catalog = getVisibleProducts(saved);
      const candidates = catalog
        .filter((p: any) => !inCartSet.has(String(p.id)) && Number(p.stock || 0) > 0)
        .sort((a: any, b: any) => (Number(b.soldCount) || 0) - (Number(a.soldCount) || 0))
        .slice(0, 2);
      const freeThreshold = Number(saved?.settings?.freeShippingThreshold || 2000);
      const freeShippingGap = Math.max(0, freeThreshold - Number(cartTotal || 0));
      const reason =
        lang === 'bn'
          ? 'আপনার কার্টের সাথে মানানসই বেস্ট-সেলিং পণ্য — একসাথে অর্ডার করলে একই ডেলিভারি চার্জে পাবেন।'
          : 'Top complementary items from our store — bundle together in one parcel to save on delivery.';
      return res.status(200).json({
        success: true,
        ok: true,
        reason: candidates.length ? reason : '',
        suggestedProductIds: candidates.map((p: any) => p.id),
        recommendedProduct: candidates[0] || null,
        freeShippingGap
      });
    }

    if (route === 'ai/product-qa') {
      const { productId, question = '', mode, lang = 'bn' } = body;
      const cleanQuestion = String(question || '').trim();
      const effectiveMode = mode || (cleanQuestion ? 'qa' : 'summary');
      const { saved } = getLiveFees();
      const catalog = getVisibleProducts(saved);
      const product =
        catalog.find((p: any) => p.id === productId) ||
        (Array.isArray(saved?.products) ? saved.products : []).find((p: any) => p.id === productId);
      if (!product) {
        return res.status(404).json({ success: false, ok: false, error: 'Product not found' });
      }
      const highlights = (lang === 'bn' ? product.featuresBn || product.features : product.features || product.featuresBn) || [];
      const avgRating = Number(product.rating) || 4.8;
      const revCount = Number(product.reviewsCount) || 0;
      const soldCount = Math.max(0, Number(product.soldCount) || 0);
      const answer =
        effectiveMode === 'summary'
          ? lang === 'bn'
            ? `★ ${avgRating}/5 (${revCount.toLocaleString()}+ রিভিউ, ${soldCount.toLocaleString()}+ বিক্রি): ক্রেতারা মূলত অরিজিনাল কোয়ালিটি, দ্রুত ডেলিভারি ও ${product.warrantyInfoBn || '৭ দিনের রিপ্লেসমেন্ট ওয়ারেন্টি'}-এর প্রশংসা করেছেন।`
            : `★ ${avgRating}/5 across ${revCount.toLocaleString()}+ reviews (${soldCount.toLocaleString()}+ sold): Verified buyers highlight build quality, fast COD delivery, and ${product.warrantyInfo || '7-day easy replacement warranty'}.`
          : lang === 'bn'
          ? `${product.titleBn || product.title} মূল্য ৳${product.price} (স্টক: ${product.stock ?? 0} টি)। সারাদেশে ক্যাশ অন ডেলিভারি এবং ${product.warrantyInfoBn || '৭ দিনের রিপ্লেসমেন্ট গ্যারান্টি'} সহ পাবেন।`
          : `${product.title} is priced at ৳${product.price} (${product.stock ?? 0} in stock) with nationwide Cash on Delivery and ${product.warrantyInfo || '7-day replacement guarantee'}.`;
      return res.status(200).json({
        success: true,
        ok: true,
        answer,
        highlights: Array.isArray(highlights) ? highlights.slice(0, 3) : []
      });
    }

    if (route === 'shop-assistant/ask') {
      const cleanQuery = String(body?.message || '').trim();
      if (!cleanQuery) return res.status(400).json({ error: 'Message is required' });
      const lang = body?.lang === 'en' ? 'en' : 'bn';
      const askEn = lang === 'en' && !/[\u0980-\u09FF]/.test(cleanQuery);
      const { saved, dhakaInside, dhakaSub, dhakaOutside } = getLiveFees();
      const catalog = getVisibleProducts(saved);
      const q = cleanQuery.toLowerCase();
      const matched = catalog
        .filter((p: any) => {
          const hay = `${p.title || ''} ${p.titleBn || ''} ${p.category || ''} ${p.brand || ''}`.toLowerCase();
          return q.split(/\s+/).some((tok) => tok.length >= 2 && hay.includes(tok));
        })
        .slice(0, 4);
      const replyText = /delivery|charge|shipping|ডেলিভারি|চার্জ|কুরিয়ার/i.test(q)
        ? askEn
          ? `Delivery charges: Dhaka City ৳${dhakaInside} (24-48h), Sub-Dhaka ৳${dhakaSub}, Outside Dhaka ৳${dhakaOutside} (48-72h) via Cash on Delivery.`
          : `ডেলিভারি চার্জ: ঢাকা সিটি ৳${dhakaInside} (২৪-৪৮ ঘণ্টা), সাব-ঢাকা ৳${dhakaSub}, ঢাকার বাইরে ৳${dhakaOutside} (৪৮-৭২ ঘণ্টা)। ক্যাশ অন ডেলিভারি সুবিধা রয়েছে!`
        : matched.length > 0
        ? askEn
          ? `Here are matching products: ${matched.map((p: any) => `${p.title} (৳${p.price})`).join(', ')}. Tap any card to order!`
          : `আপনার পছন্দের পণ্য পাওয়া গেছে: ${matched.map((p: any) => `${p.titleBn || p.title} (৳${p.price})`).join(', ')}। যেকোনো কার্ডে ট্যাপ করে অর্ডার করুন!`
        : askEn
        ? `Welcome to BuyOne BD! Delivery is Dhaka ৳${dhakaInside}, Sub-Dhaka ৳${dhakaSub}, Outside ৳${dhakaOutside} (COD). Ask me about any product or share your order ID.`
        : `বাইওয়ান বিডিতে স্বাগতম! ডেলিভারি চার্জ ঢাকা ৳${dhakaInside}, সাব-ঢাকা ৳${dhakaSub}, ঢাকার বাইরে ৳${dhakaOutside} (ক্যাশ অন ডেলিভারি)। পণ্যের নাম বা অর্ডার আইডি বলুন!`;
      return res.status(200).json({
        replyText,
        spokenText: replyText,
        recommendedProducts: matched.map((p: any) => ({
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
        })),
        quickFollowUps: askEn
          ? ['Show top products', 'Delivery charges?', 'Cash on Delivery?']
          : ['আজকের সেরা পণ্য দেখাও', 'ডেলিভারি চার্জ কত?'],
        mode: 'serverless_live'
      });
    }

    const {
      message,
      history = [],
      keywordRules = [],
      lang = 'bn',
      assistantDraft = false,
      catalogSummary = [],
      recentOrdersSummary = []
    } = body;

    if (!message) return res.status(400).json({ error: 'Message is required' });

    if (!assistantDraft && Array.isArray(keywordRules) && keywordRules.length > 0) {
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
        if (matchedReply) return res.status(200).json({ reply: matchedReply, matchedKeyword: true, quickActions: [] });
      }
    }

    const localHints = buildLocalReply({
      message: String(message),
      lang,
      products: catalogSummary,
      orders: recentOrdersSummary,
      assistantDraft
    });

    if (!process.env.GEMINI_API_KEY) {
      return res.status(200).json({ ...localHints, mode: 'free_auto_local' });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        apiVersion: 'v1alpha',
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
      });

      const compactCatalog = Array.isArray(catalogSummary)
        ? catalogSummary.slice(0, 20).map((p: any) => `${p.titleBn || p.title} - ৳${p.price} (stock:${p.stock ?? 0})`).join(' | ')
        : '';

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          ...history.slice(-8).map((h: any) => ({
            role: h.sender === 'user' || h.sender === 'customer' ? 'user' : 'model',
            parts: [{ text: h.textBn || h.text }]
          })),
          { role: 'user', parts: [{ text: String(message) }] }
        ],
        config: {
          systemInstruction: (() => {
            const { dhakaInside, dhakaSub, dhakaOutside } = getLiveFees();
            return `You are Sumana, an A-to-Z Senior E-Commerce AI Sales & Order Verification Executive for BuyOne BD. Reply in ${lang === 'en' ? 'English' : 'polite Bengali (বাংলা)'}. Catalog: ${compactCatalog}. Delivery: Dhaka ৳${dhakaInside}, Sub-Dhaka ৳${dhakaSub}, Outside ৳${dhakaOutside} (COD available nationwide). Be helpful and concise.`;
          })()
        }
      });

      return res.status(200).json({
        reply: response.text || localHints.reply,
        quickActions: localHints.quickActions,
        mode: 'gemini_live'
      });
    } catch {
      return res.status(200).json({ ...localHints, mode: 'free_auto_fallback' });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || 'Chat handler error' });
  }
}
