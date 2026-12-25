import { GoogleGenAI } from '@google/genai';
import { computeNextRunIso, ensureSeoAgentState, runAutonomousSeoAgent } from './aiSeoAgent.js';

export type CommanderClientAction =
  | { type: 'navigate_admin_tab'; tab: string }
  | { type: 'navigate_store'; view: 'store' | 'tracking' | 'admin'; category?: string }
  | { type: 'book_courier'; orderId: string; provider: 'Steadfast' | 'Pathao' | 'RedX' }
  | { type: 'refresh_store' }
  | { type: 'set_admin_lang'; lang: 'bn' | 'en' }
  | { type: 'set_store_lang'; lang: 'bn' | 'en' }
  | { type: 'toast'; level: 'success' | 'info' | 'warning' | 'error'; title: string; message?: string };

export interface CommanderConfirmation {
  action: 'delete_product' | 'delete_blog' | 'delete_coupon';
  targetId: string;
  label: string;
  promptBn: string;
  promptEn: string;
  originalCommand: string;
}

export interface CommanderActionLog {
  tool: string;
  label: string;
  status: 'ok' | 'warning' | 'needs_confirmation' | 'error';
  detail?: string;
}

export interface CommanderResponse {
  success: boolean;
  replyText: string;
  replyBn: string;
  spokenText: string;
  actionsExecuted: CommanderActionLog[];
  clientActions: CommanderClientAction[];
  storeSnapshotUpdated: boolean;
  needsConfirmation?: CommanderConfirmation;
  mode: 'gemini_interactions' | 'smart_local_engine';
}

export interface CommanderDeps {
  loadStoreData: () => any;
  saveStoreData: (data: any) => void;
  getDatabaseUsageSummary?: () => any;
  runDatabaseOptimize?: (action: string) => { ok: boolean; freedBytes?: number; message: string };
  sendTestEmail?: () => Promise<{ ok: boolean; message: string }>;
  canPersistDisk?: boolean;
}

const VALID_ADMIN_TABS = new Set([
  'overview',
  'ai_operator',
  'support_desk',
  'whatsapp_desk',
  'orders',
  'partial_orders',
  'pos_system',
  'products',
  'media_gallery',
  'categories',
  'abandoned_carts',
  'courier_hub',
  'delivery_fleet',
  'flash_sale',
  'sliders',
  'blogs',
  'wallet_control',
  'resellers',
  'wholesale',
  'affiliates',
  'global_marketing',
  'ai_video_studio',
  'creative_studio',
  'organic_coupons',
  'marketing',
  'social_autopilot',
  'ai_team',
  'seo_metadata',
  'ai_hub',
  'spin_wheel',
  'analytics',
  'reviews',
  'users',
  'design_footer',
  'footer_product_cms',
  'database_usage',
  'firebase_hub',
  'hostinger_mysql',
  'security',
  'settings'
]);

const VALID_ORDER_STATUSES = new Set([
  'pending',
  'ai_confirmed',
  'confirmed',
  'processing',
  'on_hold',
  'shipped',
  'delivered',
  'partial',
  'cancelled'
]);

const COMMANDER_TOOLS = [
  {
    type: 'function' as const,
    name: 'get_store_summary',
    description: 'Get live BuyOne BD store metrics: orders, revenue, today sales, products, low stock, customers, coupons, SMTP status, and database size.',
    parameters: { type: 'object', properties: {} }
  },
  {
    type: 'function' as const,
    name: 'search_products',
    description: 'Search or list products in the catalog by keyword, category, flash sale, or low stock threshold.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Optional keyword to match title/Bangla title/category.' },
        category: { type: 'string', description: 'Optional category slug/name filter.' },
        lowStockOnly: { type: 'boolean', description: 'If true, only return items with stock <= 5.' },
        flashSaleOnly: { type: 'boolean', description: 'If true, only return flash sale items.' }
      }
    }
  },
  {
    type: 'function' as const,
    name: 'create_product',
    description: 'Create a new product in the BuyOne BD store catalog.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Product title in English.' },
        titleBn: { type: 'string', description: 'Optional product title in Bangla.' },
        price: { type: 'number', description: 'Selling price in BDT.' },
        originalPrice: { type: 'number', description: 'Optional regular price before discount.' },
        stock: { type: 'number', description: 'Available stock quantity (default 25).' },
        category: { type: 'string', description: 'Category name or slug (e.g. smart-gadgets, home-kitchen, fashion).' },
        description: { type: 'string', description: 'Short product description.' },
        isFlashSale: { type: 'boolean', description: 'Include in Flash Sale section.' },
        freeShipping: { type: 'boolean', description: 'Offer free shipping.' }
      },
      required: ['title', 'price']
    }
  },
  {
    type: 'function' as const,
    name: 'update_product',
    description: 'Update a single product by ID or name, OR apply a bulk percentage discount across all products or a category.',
    parameters: {
      type: 'object',
      properties: {
        productId: { type: 'string', description: 'Exact product ID if known.' },
        query: { type: 'string', description: 'Product title keyword to find matching product.' },
        title: { type: 'string' },
        titleBn: { type: 'string' },
        price: { type: 'number' },
        originalPrice: { type: 'number' },
        stock: { type: 'number' },
        category: { type: 'string' },
        description: { type: 'string' },
        isFlashSale: { type: 'boolean' },
        freeShipping: { type: 'boolean' },
        bulkDiscountPercent: { type: 'number', description: 'Optional percentage (1-70) to discount all matching products or entire catalog.' },
        applyToAll: { type: 'boolean', description: 'If true with bulkDiscountPercent or isFlashSale, applies to all products.' }
      }
    }
  },
  {
    type: 'function' as const,
    name: 'delete_product',
    description: 'Delete a product from the catalog. NEVER pass confirmed=true unless the user explicitly confirmed deletion.',
    parameters: {
      type: 'object',
      properties: {
        productId: { type: 'string', description: 'Product ID or name to delete.' },
        confirmed: { type: 'boolean', description: 'Must be true only after explicit admin confirmation.' }
      },
      required: ['productId']
    }
  },
  {
    type: 'function' as const,
    name: 'list_orders',
    description: 'List recent customer orders filtered optionally by status or search query.',
    parameters: {
      type: 'object',
      properties: {
        status: { type: 'string', description: 'Optional status filter: pending, confirmed, processing, shipped, delivered, cancelled, on_hold.' },
        query: { type: 'string', description: 'Optional order ID, phone, or customer name.' },
        limit: { type: 'number', description: 'Maximum orders to return (default 10).' }
      }
    }
  },
  {
    type: 'function' as const,
    name: 'update_order_status',
    description: 'Update an order status (or bulk confirm all pending orders).',
    parameters: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'Order ID like BD-1001 or ALL_PENDING.' },
        status: {
          type: 'string',
          description: 'Target status: pending, ai_confirmed, confirmed, processing, on_hold, shipped, delivered, partial, cancelled.'
        }
      },
      required: ['orderId', 'status']
    }
  },
  {
    type: 'function' as const,
    name: 'book_courier',
    description: 'Trigger courier booking in the admin dashboard for an order.',
    parameters: {
      type: 'object',
      properties: {
        orderId: { type: 'string' },
        provider: { type: 'string', description: 'Steadfast, Pathao, or RedX.' }
      },
      required: ['orderId']
    }
  },
  {
    type: 'function' as const,
    name: 'manage_coupons',
    description: 'List, create, toggle active state, or delete promo coupons.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', description: 'list, create, toggle, or delete.' },
        code: { type: 'string', description: 'Coupon code like EID200.' },
        discountType: { type: 'string', description: 'fixed, percent, or free_shipping.' },
        value: { type: 'number', description: 'Discount value in BDT or percent.' },
        minOrder: { type: 'number', description: 'Minimum order amount in BDT.' },
        active: { type: 'boolean' },
        confirmed: { type: 'boolean' }
      },
      required: ['action']
    }
  },
  {
    type: 'function' as const,
    name: 'update_store_settings',
    description: 'Update store branding, contact info, delivery charges, announcement bar, flash sale, theme, language, or SEO metadata.',
    parameters: {
      type: 'object',
      properties: {
        storeName: { type: 'string' },
        tagline: { type: 'string' },
        hotline: { type: 'string' },
        whatsappNumber: { type: 'string' },
        supportEmail: { type: 'string' },
        address: { type: 'string' },
        dhakaInsideFee: { type: 'number' },
        dhakaSubFee: { type: 'number' },
        dhakaOutsideFee: { type: 'number' },
        announcementEnabled: { type: 'boolean' },
        announcementTextEn: { type: 'string' },
        announcementTextBn: { type: 'string' },
        flashSaleEnabled: { type: 'boolean' },
        flashSaleTitle: { type: 'string' },
        metaTitle: { type: 'string' },
        metaDescription: { type: 'string' },
        canonicalUrl: { type: 'string' },
        primaryColor: { type: 'string' },
        darkMode: { type: 'boolean' },
        language: { type: 'string', description: 'en or bn' }
      }
    }
  },
  {
    type: 'function' as const,
    name: 'manage_blog',
    description: 'List, create, publish, or delete blog posts.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', description: 'list, create, or delete.' },
        blogId: { type: 'string' },
        title: { type: 'string' },
        titleBn: { type: 'string' },
        content: { type: 'string' },
        category: { type: 'string' },
        published: { type: 'boolean' },
        confirmed: { type: 'boolean' }
      },
      required: ['action']
    }
  },
  {
    type: 'function' as const,
    name: 'adjust_loyalty_points',
    description: 'Add, deduct, or set customer loyalty points by phone number or name.',
    parameters: {
      type: 'object',
      properties: {
        identifier: { type: 'string', description: 'Customer phone number or name.' },
        mode: { type: 'string', description: 'adjust or set.' },
        points: { type: 'number', description: 'Delta (can be negative) for adjust, or exact value for set.' }
      },
      required: ['identifier', 'points']
    }
  },
  {
    type: 'function' as const,
    name: 'database_action',
    description: 'Inspect database usage or run safe optimization (compact_store, prune_logs, clean_temp_media, clean_duplicate_media). Never deletes products or orders.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          description: 'usage, compact_store, prune_logs, clean_temp_media, or clean_duplicate_media.'
        }
      },
      required: ['action']
    }
  },
  {
    type: 'function' as const,
    name: 'navigate_website',
    description: 'Navigate the admin dashboard to any tab or open storefront views.',
    parameters: {
      type: 'object',
      properties: {
        adminTab: {
          type: 'string',
          description: 'One of: overview, ai_operator, support_desk, whatsapp_desk, orders, partial_orders, pos_system, products, media_gallery, categories, abandoned_carts, courier_hub, delivery_fleet, flash_sale, sliders, blogs, wallet_control, resellers, wholesale, affiliates, global_marketing, ai_video_studio, creative_studio, organic_coupons, marketing, social_autopilot, ai_team, seo_metadata, ai_hub, spin_wheel, analytics, reviews, users, design_footer, footer_product_cms, database_usage, firebase_hub, hostinger_mysql, security, settings.'
        },
        storeView: { type: 'string', description: 'store, tracking, or admin.' },
        category: { type: 'string', description: 'Optional storefront category slug.' }
      }
    }
  },
  {
    type: 'function' as const,
    name: 'send_test_email',
    description: 'Send a live test email via the configured Titan SMTP server to confirm email delivery.',
    parameters: { type: 'object', properties: {} }
  },
  {
    type: 'function' as const,
    name: 'run_seo_agent',
    description: 'Run the autonomous 24/7 AI SEO Agent immediately or toggle overnight auto-ranking on/off.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', description: 'run, enable, or disable.' },
        forceAll: { type: 'boolean', description: 'If true, re-optimizes even previously customized meta tags.' }
      }
    }
  }
];

function sanitizeText(val: unknown, maxLen = 400): string {
  return String(val ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function getOrderTotal(o: any): number {
  const t = Number(o?.pricing?.total ?? o?.total ?? 0);
  return Number.isFinite(t) ? t : 0;
}

function isSameDay(isoOrStr: any, ref: Date): boolean {
  if (!isoOrStr) return false;
  const d = new Date(isoOrStr);
  if (Number.isNaN(d.getTime())) return false;
  return d.getFullYear() === ref.getFullYear() && d.getMonth() === ref.getMonth() && d.getDate() === ref.getDate();
}

export async function runAICommander(params: {
  command: string;
  lang?: 'bn' | 'en';
  confirmedAction?: { action: string; targetId: string };
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  deps: CommanderDeps;
}): Promise<CommanderResponse> {
  const rawCommand = sanitizeText(params.command, 1200);
  const lang: 'bn' | 'en' = params.lang === 'bn' ? 'bn' : 'en';
  const deps = params.deps;
  const canPersist = deps.canPersistDisk !== false;

  const actionsExecuted: CommanderActionLog[] = [];
  const clientActions: CommanderClientAction[] = [];
  let storeSnapshotUpdated = false;
  let needsConfirmation: CommanderConfirmation | undefined;

  const data = deps.loadStoreData() || {};
  if (!Array.isArray(data.products)) data.products = [];
  if (!Array.isArray(data.orders)) data.orders = [];
  if (!Array.isArray(data.blogs)) data.blogs = [];
  if (!Array.isArray(data.customerAccounts)) data.customerAccounts = [];
  if (!data.settings || typeof data.settings !== 'object') data.settings = {};

  const commitStore = () => {
    data.storeDataVersion = Number(data.storeDataVersion || 0) + 1;
    data.lastUpdated = new Date().toISOString();
    if (canPersist) {
      deps.saveStoreData(data);
    }
    storeSnapshotUpdated = true;
  };

  const executeTool = async (name: string, rawArgs: any): Promise<any> => {
    const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};

    switch (name) {
      case 'get_store_summary': {
        const now = new Date();
        const orders = data.orders;
        const todayOrders = orders.filter((o: any) => isSameDay(o.createdAt, now));
        const totalRevenue = orders
          .filter((o: any) => o.status !== 'cancelled')
          .reduce((s: number, o: any) => s + getOrderTotal(o), 0);
        const todayRevenue = todayOrders
          .filter((o: any) => o.status !== 'cancelled')
          .reduce((s: number, o: any) => s + getOrderTotal(o), 0);
        const pendingOrders = orders.filter((o: any) => o.status === 'pending' || o.status === 'on_hold').length;
        const deliveredOrders = orders.filter((o: any) => o.status === 'delivered').length;
        const lowStock = data.products.filter((p: any) => Number(p.stock ?? 0) <= 5);
        const activeCoupons = Array.isArray(data.settings?.promoCoupons)
          ? data.settings.promoCoupons.filter((c: any) => c.active !== false).length
          : 0;
        const dbSummary = deps.getDatabaseUsageSummary ? deps.getDatabaseUsageSummary() : null;
        const smtpConfigured = Boolean(data.settings?.smtpSettings?.user && data.settings?.smtpSettings?.host);

        actionsExecuted.push({
          tool: 'get_store_summary',
          label: 'Loaded live store summary',
          status: 'ok',
          detail: `${orders.length} orders · ${data.products.length} products · ৳${totalRevenue.toLocaleString()}`
        });

        return {
          storeName: data.settings?.storeName || 'BuyOne BD',
          domain: data.settings?.seoSettings?.canonicalUrl || 'https://m.buyonebd.com',
          totalProducts: data.products.length,
          lowStockCount: lowStock.length,
          lowStockItems: lowStock.slice(0, 6).map((p: any) => ({ id: p.id, title: p.title, stock: p.stock ?? 0 })),
          totalOrders: orders.length,
          todayOrders: todayOrders.length,
          todayRevenue,
          totalRevenue,
          pendingOrders,
          deliveredOrders,
          customers: Array.isArray(data.customerAccounts) && data.customerAccounts.length > 0
            ? data.customerAccounts.length
            : Array.isArray(data.users) ? data.users.length : 0,
          activeCoupons,
          flashSaleEnabled: Boolean(data.settings?.flashSale?.enabled),
          smtpConfigured,
          dbSizeKb: dbSummary?.store?.compactBytes ? Math.round(dbSummary.store.compactBytes / 1024) : undefined
        };
      }

      case 'search_products': {
        const q = sanitizeText(args.query, 120).toLowerCase();
        const cat = sanitizeText(args.category, 80).toLowerCase();
        const matches = data.products.filter((p: any) => {
          if (args.lowStockOnly && Number(p.stock ?? 0) > 5) return false;
          if (args.flashSaleOnly && !p.isFlashSale) return false;
          if (cat && !String(p.category || '').toLowerCase().includes(cat)) return false;
          if (q) {
            const hay = `${p.id || ''} ${p.title || ''} ${p.titleBn || ''} ${p.category || ''}`.toLowerCase();
            return hay.includes(q);
          }
          return true;
        });
        actionsExecuted.push({
          tool: 'search_products',
          label: `Found ${matches.length} product(s)`,
          status: 'ok'
        });
        return {
          total: matches.length,
          products: matches.slice(0, 12).map((p: any) => ({
            id: p.id,
            title: p.title,
            price: p.price,
            originalPrice: p.originalPrice,
            stock: p.stock ?? 0,
            category: p.category,
            isFlashSale: Boolean(p.isFlashSale)
          }))
        };
      }

      case 'create_product': {
        const title = sanitizeText(args.title, 180);
        const price = Math.max(1, Math.round(Number(args.price) || 0));
        if (!title || price <= 0) return { error: 'Product title and valid price are required.' };
        const id = `prod-${Date.now().toString().slice(-5)}`;
        const orig = Number(args.originalPrice) > price ? Math.round(Number(args.originalPrice)) : Math.round(price * 1.25);
        const newProduct = {
          id,
          title,
          titleBn: sanitizeText(args.titleBn, 180) || title,
          price,
          originalPrice: orig,
          stock: Math.max(0, Math.round(Number(args.stock ?? 25))),
          category: sanitizeText(args.category, 80) || 'smart-gadgets',
          description: sanitizeText(args.description, 1200) || `${title} — authentic product with Cash on Delivery across Bangladesh.`,
          images: [],
          isFlashSale: Boolean(args.isFlashSale),
          freeShipping: Boolean(args.freeShipping),
          rating: 4.9,
          soldCount: 0,
          isOwnerAdded: true,
          createdAt: new Date().toISOString()
        };
        data.products.unshift(newProduct);
        commitStore();
        actionsExecuted.push({
          tool: 'create_product',
          label: `Created "${title}" (৳${price})`,
          status: 'ok',
          detail: id
        });
        clientActions.push({ type: 'refresh_store' });
        clientActions.push({ type: 'navigate_admin_tab', tab: 'products' });
        return { ok: true, id, title, price, stock: newProduct.stock };
      }

      case 'update_product': {
        const bulkPct = Number(args.bulkDiscountPercent);
        if (Number.isFinite(bulkPct) && bulkPct > 0 && bulkPct <= 70) {
          const cat = sanitizeText(args.category, 80).toLowerCase();
          let updatedCount = 0;
          for (const p of data.products) {
            if (!args.applyToAll && cat && !String(p.category || '').toLowerCase().includes(cat)) continue;
            const base = Math.max(Number(p.originalPrice || 0), Number(p.price || 0));
            if (base > 0) {
              p.originalPrice = base;
              p.price = Math.max(1, Math.round(base * (1 - bulkPct / 100)));
              if (typeof args.isFlashSale === 'boolean') p.isFlashSale = args.isFlashSale;
              updatedCount++;
            }
          }
          if (updatedCount > 0) {
            commitStore();
            clientActions.push({ type: 'refresh_store' });
          }
          actionsExecuted.push({
            tool: 'update_product',
            label: `Applied ${bulkPct}% discount to ${updatedCount} product(s)`,
            status: 'ok'
          });
          return { ok: true, updatedCount, bulkDiscountPercent: bulkPct };
        }

        if (args.applyToAll && typeof args.isFlashSale === 'boolean') {
          data.products.forEach((p: any) => { p.isFlashSale = args.isFlashSale; });
          commitStore();
          clientActions.push({ type: 'refresh_store' });
          actionsExecuted.push({
            tool: 'update_product',
            label: `Set Flash Sale=${args.isFlashSale} on all ${data.products.length} products`,
            status: 'ok'
          });
          return { ok: true, updatedCount: data.products.length };
        }

        const pid = sanitizeText(args.productId, 80).toLowerCase();
        const q = sanitizeText(args.query, 120).toLowerCase();
        const target = data.products.find((p: any) =>
          (pid && String(p.id || '').toLowerCase() === pid) ||
          (q && `${p.title || ''} ${p.titleBn || ''}`.toLowerCase().includes(q))
        );
        if (!target) return { error: 'No matching product found.' };

        const changes: string[] = [];
        if (typeof args.title === 'string' && args.title.trim()) { target.title = sanitizeText(args.title, 180); changes.push('title'); }
        if (typeof args.titleBn === 'string' && args.titleBn.trim()) { target.titleBn = sanitizeText(args.titleBn, 180); changes.push('titleBn'); }
        if (typeof args.price === 'number' && args.price > 0) { target.price = Math.round(args.price); changes.push(`price=৳${target.price}`); }
        if (typeof args.originalPrice === 'number' && args.originalPrice > 0) { target.originalPrice = Math.round(args.originalPrice); changes.push(`regular=৳${target.originalPrice}`); }
        if (typeof args.stock === 'number' && args.stock >= 0) { target.stock = Math.round(args.stock); changes.push(`stock=${target.stock}`); }
        if (typeof args.category === 'string' && args.category.trim()) { target.category = sanitizeText(args.category, 80); changes.push('category'); }
        if (typeof args.description === 'string' && args.description.trim()) { target.description = sanitizeText(args.description, 1500); changes.push('description'); }
        if (typeof args.isFlashSale === 'boolean') { target.isFlashSale = args.isFlashSale; changes.push(`flashSale=${args.isFlashSale}`); }
        if (typeof args.freeShipping === 'boolean') { target.freeShipping = args.freeShipping; changes.push(`freeShipping=${args.freeShipping}`); }

        commitStore();
        clientActions.push({ type: 'refresh_store' });
        actionsExecuted.push({
          tool: 'update_product',
          label: `Updated "${String(target.title).slice(0, 32)}"`,
          status: 'ok',
          detail: changes.join(', ')
        });
        return { ok: true, id: target.id, title: target.title, changes };
      }

      case 'delete_product': {
        const needle = sanitizeText(args.productId, 120).toLowerCase();
        const target = data.products.find((p: any) =>
          String(p.id || '').toLowerCase() === needle ||
          String(p.title || '').toLowerCase().includes(needle)
        );
        if (!target) return { error: 'Product not found.' };

        const isConfirmed =
          args.confirmed === true ||
          (params.confirmedAction?.action === 'delete_product' &&
            params.confirmedAction?.targetId === target.id);

        if (!isConfirmed) {
          needsConfirmation = {
            action: 'delete_product',
            targetId: target.id,
            label: `${target.title} (${target.id})`,
            promptEn: `Are you sure you want to permanently delete "${target.title}"?`,
            promptBn: `আপনি কি নিশ্চিত যে "${target.titleBn || target.title}" পণ্যটি স্থায়ীভাবে মুছে ফেলতে চান?`,
            originalCommand: `Confirm delete product ${target.id}`
          };
          actionsExecuted.push({
            tool: 'delete_product',
            label: `Confirmation required to delete "${String(target.title).slice(0, 30)}"`,
            status: 'needs_confirmation'
          });
          return { needsConfirmation: true, productId: target.id, title: target.title };
        }

        data.products = data.products.filter((p: any) => p.id !== target.id);
        if (!Array.isArray(data.deletedProductIds)) data.deletedProductIds = [];
        if (!data.deletedProductIds.includes(target.id)) data.deletedProductIds.push(target.id);
        commitStore();
        clientActions.push({ type: 'refresh_store' });
        actionsExecuted.push({
          tool: 'delete_product',
          label: `Deleted "${String(target.title).slice(0, 32)}"`,
          status: 'ok'
        });
        return { ok: true, deletedId: target.id, title: target.title };
      }

      case 'list_orders': {
        const statusFilter = sanitizeText(args.status, 40).toLowerCase();
        const q = sanitizeText(args.query, 80).toLowerCase();
        const lim = Math.min(25, Math.max(1, Number(args.limit) || 10));
        const filtered = data.orders.filter((o: any) => {
          if (statusFilter && String(o.status || '').toLowerCase() !== statusFilter) return false;
          if (q) {
            const hay = `${o.id || ''} ${o.customer?.name || ''} ${o.customer?.phone || ''}`.toLowerCase();
            return hay.includes(q);
          }
          return true;
        });
        actionsExecuted.push({
          tool: 'list_orders',
          label: `Listed ${filtered.length} matching order(s)`,
          status: 'ok'
        });
        return {
          total: filtered.length,
          orders: filtered.slice(0, lim).map((o: any) => ({
            id: o.id,
            customer: o.customer?.name || 'Customer',
            phone: o.customer?.phone || '',
            status: o.status,
            total: getOrderTotal(o),
            createdAt: o.createdAt
          }))
        };
      }

      case 'update_order_status': {
        const targetId = sanitizeText(args.orderId, 80).toUpperCase();
        const nextStatus = sanitizeText(args.status, 40).toLowerCase();
        if (!VALID_ORDER_STATUSES.has(nextStatus)) {
          return { error: `Invalid status "${nextStatus}".` };
        }
        if (targetId === 'ALL_PENDING') {
          let count = 0;
          data.orders.forEach((o: any) => {
            if (o.status === 'pending' || o.status === 'on_hold') {
              o.status = nextStatus;
              count++;
            }
          });
          if (count > 0) {
            commitStore();
            clientActions.push({ type: 'refresh_store' });
          }
          actionsExecuted.push({
            tool: 'update_order_status',
            label: `Updated ${count} pending order(s) → ${nextStatus}`,
            status: 'ok'
          });
          return { ok: true, updatedCount: count, status: nextStatus };
        }
        const ord = data.orders.find((o: any) => String(o.id || '').toUpperCase() === targetId);
        if (!ord) return { error: `Order ${targetId} not found.` };
        ord.status = nextStatus;
        commitStore();
        clientActions.push({ type: 'refresh_store' });
        actionsExecuted.push({
          tool: 'update_order_status',
          label: `Order #${ord.id} → ${nextStatus}`,
          status: 'ok'
        });
        return { ok: true, orderId: ord.id, status: nextStatus };
      }

      case 'book_courier': {
        const orderId = sanitizeText(args.orderId, 60).toUpperCase();
        const providerRaw = sanitizeText(args.provider, 30).toLowerCase();
        const provider: 'Steadfast' | 'Pathao' | 'RedX' =
          providerRaw.includes('pathao') ? 'Pathao' : providerRaw.includes('redx') ? 'RedX' : 'Steadfast';
        clientActions.push({ type: 'book_courier', orderId, provider });
        clientActions.push({ type: 'navigate_admin_tab', tab: 'courier_hub' });
        actionsExecuted.push({
          tool: 'book_courier',
          label: `Triggered ${provider} courier booking for #${orderId}`,
          status: 'ok'
        });
        return { ok: true, orderId, provider };
      }

      case 'manage_coupons': {
        if (!Array.isArray(data.settings.promoCoupons)) data.settings.promoCoupons = [];
        const act = sanitizeText(args.action, 20).toLowerCase();
        if (act === 'list') {
          actionsExecuted.push({
            tool: 'manage_coupons',
            label: `Listed ${data.settings.promoCoupons.length} coupon(s)`,
            status: 'ok'
          });
          return { coupons: data.settings.promoCoupons };
        }
        const code = sanitizeText(args.code, 24).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (!code) return { error: 'Valid coupon code is required.' };
        if (act === 'create') {
          const discountType =
            args.discountType === 'percent' || args.discountType === 'free_shipping' ? args.discountType : 'fixed';
          const value = Math.max(0, Math.round(Number(args.value) || 100));
          const minOrder = Math.max(0, Math.round(Number(args.minOrder) || 0));
          const coupon = {
            id: `cpn-${Date.now()}`,
            code,
            discountType,
            value,
            minOrder,
            active: true
          };
          data.settings.promoCoupons = [
            coupon,
            ...data.settings.promoCoupons.filter((c: any) => String(c.code || '').toUpperCase() !== code)
          ];
          commitStore();
          clientActions.push({ type: 'refresh_store' });
          actionsExecuted.push({
            tool: 'manage_coupons',
            label: `Created coupon ${code} (${discountType === 'percent' ? `${value}%` : discountType === 'free_shipping' ? 'Free Shipping' : `৳${value}`})`,
            status: 'ok'
          });
          return { ok: true, coupon };
        }
        if (act === 'toggle') {
          const target = data.settings.promoCoupons.find((c: any) => String(c.code || '').toUpperCase() === code);
          if (!target) return { error: `Coupon ${code} not found.` };
          target.active = typeof args.active === 'boolean' ? args.active : !target.active;
          commitStore();
          clientActions.push({ type: 'refresh_store' });
          actionsExecuted.push({
            tool: 'manage_coupons',
            label: `Coupon ${code} ${target.active ? 'enabled' : 'disabled'}`,
            status: 'ok'
          });
          return { ok: true, code, active: target.active };
        }
        if (act === 'delete') {
          const target = data.settings.promoCoupons.find((c: any) => String(c.code || '').toUpperCase() === code);
          if (!target) return { error: `Coupon ${code} not found.` };
          const isConfirmed =
            args.confirmed === true ||
            (params.confirmedAction?.action === 'delete_coupon' &&
              params.confirmedAction?.targetId === code);
          if (!isConfirmed) {
            needsConfirmation = {
              action: 'delete_coupon',
              targetId: code,
              label: `Coupon ${code}`,
              promptEn: `Delete coupon "${code}"?`,
              promptBn: `কুপন "${code}" মুছে ফেলতে চান?`,
              originalCommand: `Confirm delete coupon ${code}`
            };
            actionsExecuted.push({
              tool: 'manage_coupons',
              label: `Confirmation required to delete coupon ${code}`,
              status: 'needs_confirmation'
            });
            return { needsConfirmation: true, code };
          }
          data.settings.promoCoupons = data.settings.promoCoupons.filter(
            (c: any) => String(c.code || '').toUpperCase() !== code
          );
          commitStore();
          clientActions.push({ type: 'refresh_store' });
          actionsExecuted.push({
            tool: 'manage_coupons',
            label: `Deleted coupon ${code}`,
            status: 'ok'
          });
          return { ok: true, deleted: code };
        }
        return { error: 'Unsupported coupon action.' };
      }

      case 'update_store_settings': {
        const s = data.settings;
        const changes: string[] = [];
        if (typeof args.storeName === 'string' && args.storeName.trim()) { s.storeName = sanitizeText(args.storeName, 80); changes.push('storeName'); }
        if (typeof args.tagline === 'string') { s.tagline = sanitizeText(args.tagline, 180); changes.push('tagline'); }
        if (typeof args.hotline === 'string') { s.hotline = sanitizeText(args.hotline, 40); s.phone = s.hotline; changes.push('hotline'); }
        if (typeof args.whatsappNumber === 'string') { s.whatsappNumber = sanitizeText(args.whatsappNumber, 40); changes.push('whatsapp'); }
        if (typeof args.supportEmail === 'string') { s.supportEmail = sanitizeText(args.supportEmail, 120); changes.push('supportEmail'); }
        if (typeof args.address === 'string') { s.address = sanitizeText(args.address, 260); changes.push('address'); }

        if (
          typeof args.dhakaInsideFee === 'number' ||
          typeof args.dhakaSubFee === 'number' ||
          typeof args.dhakaOutsideFee === 'number'
        ) {
          s.deliveryFees = {
            dhakaInside: Number.isFinite(args.dhakaInsideFee) ? Math.max(0, Math.round(args.dhakaInsideFee)) : Number(s.deliveryFees?.dhakaInside ?? 70),
            dhakaSub: Number.isFinite(args.dhakaSubFee) ? Math.max(0, Math.round(args.dhakaSubFee)) : Number(s.deliveryFees?.dhakaSub ?? 100),
            dhakaOutside: Number.isFinite(args.dhakaOutsideFee) ? Math.max(0, Math.round(args.dhakaOutsideFee)) : Number(s.deliveryFees?.dhakaOutside ?? 130)
          };
          changes.push('deliveryFees');
        }

        if (
          typeof args.announcementEnabled === 'boolean' ||
          typeof args.announcementTextEn === 'string' ||
          typeof args.announcementTextBn === 'string'
        ) {
          s.announcementBar = {
            enabled: typeof args.announcementEnabled === 'boolean' ? args.announcementEnabled : Boolean(s.announcementBar?.enabled ?? true),
            textEn: typeof args.announcementTextEn === 'string' ? sanitizeText(args.announcementTextEn, 240) : String(s.announcementBar?.textEn || ''),
            textBn: typeof args.announcementTextBn === 'string' ? sanitizeText(args.announcementTextBn, 240) : String(s.announcementBar?.textBn || '')
          };
          changes.push('announcementBar');
        }

        if (typeof args.flashSaleEnabled === 'boolean' || typeof args.flashSaleTitle === 'string') {
          s.flashSale = {
            ...(s.flashSale || {}),
            ...(typeof args.flashSaleEnabled === 'boolean' ? { enabled: args.flashSaleEnabled } : {}),
            ...(typeof args.flashSaleTitle === 'string' ? { title: sanitizeText(args.flashSaleTitle, 100) } : {})
          };
          changes.push('flashSale');
        }

        if (typeof args.metaTitle === 'string' || typeof args.metaDescription === 'string' || typeof args.canonicalUrl === 'string') {
          s.seoSettings = {
            ...(s.seoSettings || {}),
            ...(typeof args.metaTitle === 'string' ? { metaTitle: sanitizeText(args.metaTitle, 140) } : {}),
            ...(typeof args.metaDescription === 'string' ? { metaDescription: sanitizeText(args.metaDescription, 280) } : {}),
            ...(typeof args.canonicalUrl === 'string' && /^https?:\/\//i.test(args.canonicalUrl.trim())
              ? { canonicalUrl: sanitizeText(args.canonicalUrl, 200) }
              : {})
          };
          changes.push('seoSettings');
        }

        if (typeof args.primaryColor === 'string' && /^#[0-9a-f]{3,8}$/i.test(args.primaryColor.trim())) {
          s.primaryColor = args.primaryColor.trim();
          changes.push('primaryColor');
        }
        if (typeof args.darkMode === 'boolean') {
          s.darkMode = args.darkMode;
          changes.push('darkMode');
        }
        if (args.language === 'en' || args.language === 'bn') {
          clientActions.push({ type: 'set_store_lang', lang: args.language });
          changes.push(`language=${args.language}`);
        }

        if (changes.length > 0) {
          commitStore();
          clientActions.push({ type: 'refresh_store' });
        }
        actionsExecuted.push({
          tool: 'update_store_settings',
          label: `Updated store settings (${changes.join(', ') || 'no changes'})`,
          status: 'ok'
        });
        return { ok: true, changes };
      }

      case 'manage_blog': {
        const act = sanitizeText(args.action, 20).toLowerCase();
        if (act === 'list') {
          actionsExecuted.push({
            tool: 'manage_blog',
            label: `Listed ${data.blogs.length} blog post(s)`,
            status: 'ok'
          });
          return {
            blogs: data.blogs.slice(0, 10).map((b: any) => ({ id: b.id, title: b.title, published: b.published !== false }))
          };
        }
        if (act === 'create') {
          const title = sanitizeText(args.title, 180);
          if (!title) return { error: 'Blog title is required.' };
          const id = `blog-${Date.now()}`;
          const post = {
            id,
            title,
            titleBn: sanitizeText(args.titleBn, 180) || title,
            content: sanitizeText(args.content, 6000) || `${title}\n\nShop authentic products with Cash on Delivery across Bangladesh at BuyOne BD.`,
            category: sanitizeText(args.category, 60) || 'Tips & Guides',
            published: args.published !== false,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
          data.blogs.unshift(post);
          commitStore();
          clientActions.push({ type: 'refresh_store' });
          clientActions.push({ type: 'navigate_admin_tab', tab: 'blogs' });
          actionsExecuted.push({
            tool: 'manage_blog',
            label: `Created blog "${title.slice(0, 32)}"`,
            status: 'ok'
          });
          return { ok: true, id, title };
        }
        if (act === 'delete') {
          const targetId = sanitizeText(args.blogId, 80);
          const target = data.blogs.find((b: any) => b.id === targetId);
          if (!target) return { error: 'Blog post not found.' };
          const isConfirmed =
            args.confirmed === true ||
            (params.confirmedAction?.action === 'delete_blog' &&
              params.confirmedAction?.targetId === target.id);
          if (!isConfirmed) {
            needsConfirmation = {
              action: 'delete_blog',
              targetId: target.id,
              label: target.title,
              promptEn: `Delete blog post "${target.title}"?`,
              promptBn: `ব্লগ পোস্ট "${target.titleBn || target.title}" মুছে ফেলতে চান?`,
              originalCommand: `Confirm delete blog ${target.id}`
            };
            return { needsConfirmation: true, blogId: target.id };
          }
          data.blogs = data.blogs.filter((b: any) => b.id !== target.id);
          commitStore();
          clientActions.push({ type: 'refresh_store' });
          actionsExecuted.push({ tool: 'manage_blog', label: `Deleted blog "${target.title}"`, status: 'ok' });
          return { ok: true, deletedId: target.id };
        }
        return { error: 'Unsupported blog action.' };
      }

      case 'adjust_loyalty_points': {
        const idStr = sanitizeText(args.identifier, 80).toLowerCase();
        const pts = Math.round(Number(args.points) || 0);
        const list = Array.isArray(data.customerAccounts) ? data.customerAccounts : [];
        const acct = list.find((c: any) =>
          String(c.phone || '').toLowerCase().includes(idStr) ||
          String(c.name || '').toLowerCase().includes(idStr) ||
          String(c.email || '').toLowerCase().includes(idStr)
        );
        if (!acct) return { error: `Customer "${args.identifier}" not found.` };
        if (args.mode === 'set') {
          acct.loyaltyPoints = Math.max(0, pts);
        } else {
          acct.loyaltyPoints = Math.max(0, Number(acct.loyaltyPoints || 0) + pts);
        }
        commitStore();
        clientActions.push({ type: 'refresh_store' });
        actionsExecuted.push({
          tool: 'adjust_loyalty_points',
          label: `Loyalty points for ${acct.name || acct.phone}: ${acct.loyaltyPoints}`,
          status: 'ok'
        });
        return { ok: true, customer: acct.name || acct.phone, loyaltyPoints: acct.loyaltyPoints };
      }

      case 'database_action': {
        const act = sanitizeText(args.action, 40).toLowerCase();
        if (act === 'usage') {
          const usage = deps.getDatabaseUsageSummary ? deps.getDatabaseUsageSummary() : null;
          clientActions.push({ type: 'navigate_admin_tab', tab: 'database_usage' });
          actionsExecuted.push({
            tool: 'database_action',
            label: 'Opened live Database Usage report',
            status: 'ok',
            detail: usage?.store?.compactBytes ? `${Math.round(usage.store.compactBytes / 1024)} KB` : undefined
          });
          return { ok: true, usage };
        }
        if (deps.runDatabaseOptimize) {
          const res = deps.runDatabaseOptimize(act);
          actionsExecuted.push({
            tool: 'database_action',
            label: res.message,
            status: res.ok ? 'ok' : 'warning'
          });
          if (res.ok) clientActions.push({ type: 'refresh_store' });
          return res;
        }
        actionsExecuted.push({
          tool: 'database_action',
          label: 'Disk optimization runs on Node.js server; opened Database Usage tab',
          status: 'warning'
        });
        clientActions.push({ type: 'navigate_admin_tab', tab: 'database_usage' });
        return { ok: false, message: 'Serverless storage is read-only; inspect usage in Firebase Console.' };
      }

      case 'navigate_website': {
        const tab = sanitizeText(args.adminTab, 50).toLowerCase();
        const view = sanitizeText(args.storeView, 20).toLowerCase();
        if (tab && VALID_ADMIN_TABS.has(tab)) {
          clientActions.push({ type: 'navigate_admin_tab', tab });
          actionsExecuted.push({ tool: 'navigate_website', label: `Opened tab: ${tab}`, status: 'ok' });
          return { ok: true, adminTab: tab };
        }
        if (view === 'store' || view === 'tracking' || view === 'admin') {
          clientActions.push({
            type: 'navigate_store',
            view,
            category: args.category ? sanitizeText(args.category, 60) : undefined
          });
          actionsExecuted.push({ tool: 'navigate_website', label: `Navigated storefront → ${view}`, status: 'ok' });
          return { ok: true, storeView: view };
        }
        return { error: 'Unknown navigation target.' };
      }

      case 'send_test_email': {
        if (!deps.sendTestEmail) {
          return { ok: false, message: 'SMTP test is unavailable in this runtime.' };
        }
        const result = await deps.sendTestEmail();
        actionsExecuted.push({
          tool: 'send_test_email',
          label: result.ok ? 'Sent SMTP test email' : 'SMTP test failed',
          status: result.ok ? 'ok' : 'error',
          detail: result.message
        });
        return result;
      }

      case 'run_seo_agent': {
        const act = sanitizeText(args.action || 'run', 20).toLowerCase();
        const seoState = ensureSeoAgentState(data);
        if (act === 'enable' || act === 'disable') {
          seoState.config.enabled = act === 'enable';
          seoState.nextRunAt = computeNextRunIso(seoState.config);
          commitStore();
          clientActions.push({ type: 'refresh_store' });
          clientActions.push({ type: 'navigate_admin_tab', tab: 'seo_metadata' });
          actionsExecuted.push({
            tool: 'run_seo_agent',
            label: `Overnight AI SEO Agent turned ${seoState.config.enabled ? 'ON' : 'OFF'}`,
            status: 'ok'
          });
          return { ok: true, enabled: seoState.config.enabled, nextRunAt: seoState.nextRunAt };
        }
        const result = await runAutonomousSeoAgent({
          storeData: data,
          trigger: 'voice_command',
          forceAll: Boolean(args.forceAll),
          useAi: true
        });
        if (result.changed) commitStore();
        clientActions.push({ type: 'refresh_store' });
        clientActions.push({ type: 'navigate_admin_tab', tab: 'seo_metadata' });
        actionsExecuted.push({
          tool: 'run_seo_agent',
          label: `AI SEO Agent completed (${result.before.score} → ${result.after.score}/100)`,
          status: 'ok',
          detail: result.run.summary
        });
        return { ok: true, summary: result.run.summary, scoreAfter: result.after.score };
      }

      default:
        return { error: `Unknown tool: ${name}` };
    }
  };

  // Direct confirmed-action shortcut
  if (params.confirmedAction?.action && params.confirmedAction?.targetId) {
    const { action, targetId } = params.confirmedAction;
    if (action === 'delete_product') {
      const r = await executeTool('delete_product', { productId: targetId, confirmed: true });
      const msgEn = r.ok ? `Deleted "${r.title}" permanently.` : r.error || 'Could not delete product.';
      const msgBn = r.ok ? `"${r.title}" পণ্যটি স্থায়ীভাবে মুছে ফেলা হয়েছে।` : r.error || 'পণ্যটি মুছে ফেলা যায়নি।';
      return {
        success: Boolean(r.ok),
        replyText: msgEn,
        replyBn: msgBn,
        spokenText: lang === 'bn' ? msgBn : msgEn,
        actionsExecuted,
        clientActions,
        storeSnapshotUpdated,
        mode: 'smart_local_engine'
      };
    }
    if (action === 'delete_coupon') {
      const r = await executeTool('manage_coupons', { action: 'delete', code: targetId, confirmed: true });
      const msgEn = r.ok ? `Deleted coupon "${targetId}".` : r.error || 'Could not delete coupon.';
      const msgBn = r.ok ? `কুপন "${targetId}" মুছে ফেলা হয়েছে।` : r.error || 'কুপন মুছে ফেলা যায়নি।';
      return {
        success: Boolean(r.ok),
        replyText: msgEn,
        replyBn: msgBn,
        spokenText: lang === 'bn' ? msgBn : msgEn,
        actionsExecuted,
        clientActions,
        storeSnapshotUpdated,
        mode: 'smart_local_engine'
      };
    }
    if (action === 'delete_blog') {
      const r = await executeTool('manage_blog', { action: 'delete', blogId: targetId, confirmed: true });
      const msgEn = r.ok ? `Deleted blog post.` : r.error || 'Could not delete blog post.';
      const msgBn = r.ok ? `ব্লগ পোস্টটি মুছে ফেলা হয়েছে।` : r.error || 'ব্লগ পোস্ট মুছে ফেলা যায়নি।';
      return {
        success: Boolean(r.ok),
        replyText: msgEn,
        replyBn: msgBn,
        spokenText: lang === 'bn' ? msgBn : msgEn,
        actionsExecuted,
        clientActions,
        storeSnapshotUpdated,
        mode: 'smart_local_engine'
      };
    }
  }

  // Primary: Gemini Interactions API (gemini-helium -> gemini-3.5-flash-lite) with function calling
  if (process.env.GEMINI_API_KEY) {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });

    const compactState = {
      storeName: data.settings?.storeName || 'BuyOne BD',
      productCount: data.products.length,
      orderCount: data.orders.length,
      pendingOrders: data.orders.filter((o: any) => o.status === 'pending' || o.status === 'on_hold').length,
      flashSaleEnabled: Boolean(data.settings?.flashSale?.enabled),
      deliveryFees: data.settings?.deliveryFees || { dhakaInside: 70, dhakaSub: 100, dhakaOutside: 130 },
      coupons: (data.settings?.promoCoupons || []).map((c: any) => c.code).slice(0, 10)
    };

    const recentHistory = Array.isArray(params.history)
      ? params.history.slice(-6).map((h) => `${h.role === 'user' ? 'Admin' : 'Commander'}: ${sanitizeText(h.text, 220)}`).join('\n')
      : '';

    const systemPrompt = `You are the BuyOne BD Full-Control AI Website Commander.
You understand BOTH Bangla (বাংলা) and English voice/text commands.
You control the entire e-commerce website through the provided tool functions — ALWAYS call the appropriate tool(s) when the admin asks to check, edit, create, navigate, optimize, or configure anything.
Safety rules:
- NEVER delete a product, coupon, or blog without confirmed=true (leave confirmed=false so the UI asks the admin).
- NEVER invent fake data or pretend an action ran if you didn't call the tool.
- Keep your final reply concise, friendly, and clear (1–3 short sentences) in ${lang === 'bn' ? 'polite Bengali (বাংলা)' : 'plain English'}, ready to be read aloud.
Live snapshot: ${JSON.stringify(compactState)}${recentHistory ? `\nRecent conversation:\n${recentHistory}` : ''}`;

    const fullUserInput = `${systemPrompt}\n\nAdmin Command: ${rawCommand}`;

    for (const modelName of ['gemini-helium', 'gemini-3.5-flash-lite']) {
      try {
        let turnInput: any = [
          { type: 'user_input', content: [{ type: 'text', text: fullUserInput }] }
        ];
        const transcriptSteps: any[] = [
          { type: 'user_input', content: [{ type: 'text', text: fullUserInput }] }
        ];
        let finalReply = '';

        // Up to 3 tool-call rounds with store: false (preserving thought signatures in transcriptSteps)
        for (let round = 0; round < 3; round++) {
          const interaction: any = await Promise.race([
            ai.interactions.create({
              model: modelName,
              input: turnInput,
              tools: COMMANDER_TOOLS,
              store: false
            } as any),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('commander_timeout')), 18000))
          ]);

          const steps: any[] = Array.isArray(interaction?.steps) ? interaction.steps : [];
          const fnCalls = steps.filter((s) => s?.type === 'function_call');

          if (fnCalls.length === 0) {
            finalReply = sanitizeText(interaction?.output_text || '', 1200);
            break;
          }

          transcriptSteps.push(...steps);
          const resultSteps: any[] = [];
          for (const call of fnCalls) {
            let parsedArgs = call.arguments || {};
            if (typeof parsedArgs === 'string') {
              try { parsedArgs = JSON.parse(parsedArgs); } catch { parsedArgs = {}; }
            }
            const out = await executeTool(String(call.name || ''), parsedArgs);
            resultSteps.push({
              type: 'function_result',
              call_id: call.id,
              name: call.name,
              result: JSON.stringify(out)
            });
          }
          transcriptSteps.push(...resultSteps);
          turnInput = transcriptSteps;

          if (needsConfirmation) {
            finalReply = lang === 'bn' ? needsConfirmation.promptBn : needsConfirmation.promptEn;
            break;
          }
        }

        if (!finalReply) {
          finalReply = actionsExecuted.length > 0
            ? actionsExecuted.map((a) => a.label).join('. ') + '.'
            : lang === 'bn'
            ? 'কমান্ড সম্পন্ন হয়েছে।'
            : 'Command completed.';
        }

        return {
          success: true,
          replyText: finalReply,
          replyBn: finalReply,
          spokenText: finalReply,
          actionsExecuted,
          clientActions,
          storeSnapshotUpdated,
          needsConfirmation,
          mode: 'gemini_interactions'
        };
      } catch (err: any) {
        console.warn(`[AI Commander] ${modelName} fallback:`, err?.message || err);
        if (actionsExecuted.length > 0) {
          const summary = actionsExecuted.map((a) => a.label).join('. ') + '.';
          return {
            success: true,
            replyText: summary,
            replyBn: summary,
            spokenText: summary,
            actionsExecuted,
            clientActions,
            storeSnapshotUpdated,
            needsConfirmation,
            mode: 'gemini_interactions'
          };
        }
      }
    }
  }

  // Deterministic Smart Bangla + English Fallback Engine (zero errors, works without API key)
  const q = rawCommand.toLowerCase();
  const numMatches = rawCommand.match(/\d+(?:\.\d+)?/g)?.map((n) => Number(n)) || [];
  const orderIdMatch = rawCommand.match(/\b(BD-[A-Z0-9-]+|POS-[A-Z0-9-]+)\b/i);
  const phoneMatch = rawCommand.match(/\b(01[3-9]\d{8})\b/);

  let replyEn = '';
  let replyBn = '';

  if (/today|sales|revenue|summary|report|overview|stats|কত\s?বিক্রি|আজকের|রিপোর্ট|সামারি|হিসাব/i.test(q)) {
    const s = await executeTool('get_store_summary', {});
    replyEn = `BuyOne BD has ${s.totalProducts} products, ${s.totalOrders} total orders (${s.pendingOrders} pending), and ৳${Number(s.totalRevenue).toLocaleString()} total revenue. Today: ${s.todayOrders} order(s) worth ৳${Number(s.todayRevenue).toLocaleString()}.`;
    replyBn = `বাইওয়ান বিডিতে ${s.totalProducts}টি পণ্য, মোট ${s.totalOrders}টি অর্ডার (${s.pendingOrders}টি পেন্ডিং) এবং মোট বিক্রি ৳${Number(s.totalRevenue).toLocaleString()}। আজকে ${s.todayOrders}টি অর্ডার (৳${Number(s.todayRevenue).toLocaleString()})।`;
  } else if (/low\s?stock|out\s?of\s?stock|স্টক\s?কম|স্টক\s?শেষ/i.test(q)) {
    const res = await executeTool('search_products', { lowStockOnly: true });
    clientActions.push({ type: 'navigate_admin_tab', tab: 'products' });
    replyEn = res.total > 0
      ? `Found ${res.total} low-stock item(s): ${res.products.slice(0, 4).map((p: any) => `${p.title} (${p.stock})`).join(', ')}.`
      : 'Great news — all products have healthy stock above 5 units.';
    replyBn = res.total > 0
      ? `${res.total}টি পণ্যের স্টক কম আছে: ${res.products.slice(0, 4).map((p: any) => `${p.title} (${p.stock})`).join(', ')}।`
      : 'দারুণ খবর — সব পণ্যেরই পর্যাপ্ত স্টক রয়েছে।';
  } else if (/database|db\s?usage|optimize|compact|clean\s?up|prune|ডাটাবেজ|ডাটাবেস|ক্লিন|অপ্টিমাইজ/i.test(q)) {
    if (/compact|optimize|clean|prune|অপ্টিমাইজ|ক্লিন/i.test(q)) {
      const res = await executeTool('database_action', { action: 'compact_store' });
      replyEn = res.message || 'Database optimized safely.';
      replyBn = res.ok ? 'ডাটাবেজ নিরাপদে অপ্টিমাইজ করা হয়েছে।' : res.message;
    } else {
      const res = await executeTool('database_action', { action: 'usage' });
      const kb = res.usage?.store?.compactBytes ? Math.round(res.usage.store.compactBytes / 1024) : 0;
      replyEn = `Opened Database Usage. Store snapshot is ${kb} KB across ${res.usage?.store?.totalRecords ?? 0} records.`;
      replyBn = `ডাটাবেজ ইউজেজ খোলা হয়েছে। বর্তমান ডাটাবেজ সাইজ ${kb} KB।`;
    }
  } else if (/test\s?email|smtp\s?test|ইমেইল\s?টেস্ট/i.test(q)) {
    const res = await executeTool('send_test_email', {});
    replyEn = res.message;
    replyBn = res.ok ? 'টেস্ট ইমেইল সফলভাবে পাঠানো হয়েছে!' : res.message;
  } else if (/flash\s?sale|ফ্ল্যাশ\s?সেল/i.test(q)) {
    const disable = /off|disable|stop|বন্ধ/i.test(q);
    await executeTool('update_store_settings', { flashSaleEnabled: !disable });
    replyEn = `Flash Sale turned ${!disable ? 'ON' : 'OFF'}.`;
    replyBn = `ফ্ল্যাশ সেল ${!disable ? 'চালু' : 'বন্ধ'} করা হয়েছে।`;
  } else if (/discount|ছাড়|ছাড়|ডিসকাউন্ট/i.test(q) && numMatches.length > 0 && /%|percent|শতাংশ/i.test(q)) {
    const pct = Math.min(70, Math.max(1, numMatches[0]));
    const res = await executeTool('update_product', {
      bulkDiscountPercent: pct,
      applyToAll: true,
      isFlashSale: /flash/i.test(q) ? true : undefined
    });
    replyEn = `Applied ${pct}% discount across ${res.updatedCount} products.`;
    replyBn = `${res.updatedCount}টি পণ্যে ${pct}% ডিসকাউন্ট প্রয়োগ করা হয়েছে।`;
  } else if (/coupon|voucher|কুপন/i.test(q)) {
    const codeMatch = rawCommand.match(/\b([A-Z0-9]{4,16})\b/);
    const code = codeMatch ? codeMatch[1] : `SAVE${numMatches[0] || 100}`;
    const isPct = /%|percent|শতাংশ/i.test(q);
    await executeTool('manage_coupons', {
      action: 'create',
      code,
      discountType: isPct ? 'percent' : 'fixed',
      value: numMatches[0] || 100,
      minOrder: numMatches[1] || 500
    });
    replyEn = `Created coupon ${code} (${numMatches[0] || 100}${isPct ? '%' : ' BDT'} off).`;
    replyBn = `নতুন কুপন ${code} তৈরি করা হয়েছে।`;
  } else if (/confirm|কনফার্ম/i.test(q) && /all\s?pending|সব\s?পেন্ডিং/i.test(q)) {
    const res = await executeTool('update_order_status', { orderId: 'ALL_PENDING', status: 'confirmed' });
    replyEn = `Confirmed ${res.updatedCount} pending order(s).`;
    replyBn = `${res.updatedCount}টি পেন্ডিং অর্ডার কনফার্ম করা হয়েছে।`;
  } else if (orderIdMatch && /confirm|ship|deliver|cancel|process|hold|কনফার্ম|শিপ|ডেলিভার|বাতিল/i.test(q)) {
    const nextStatus = /ship|শিপ/i.test(q)
      ? 'shipped'
      : /deliver|ডেলিভার/i.test(q)
      ? 'delivered'
      : /cancel|বাতিল/i.test(q)
      ? 'cancelled'
      : /hold|হোল্ড/i.test(q)
      ? 'on_hold'
      : 'confirmed';
    const res = await executeTool('update_order_status', { orderId: orderIdMatch[1].toUpperCase(), status: nextStatus });
    replyEn = res.ok ? `Order #${res.orderId} updated to ${nextStatus}.` : res.error;
    replyBn = res.ok ? `অর্ডার #${res.orderId} এখন ${nextStatus}।` : res.error;
  } else if (orderIdMatch && /courier|steadfast|pathao|redx|কুরিয়ার/i.test(q)) {
    const provider = /pathao/i.test(q) ? 'Pathao' : /redx/i.test(q) ? 'RedX' : 'Steadfast';
    await executeTool('book_courier', { orderId: orderIdMatch[1].toUpperCase(), provider });
    replyEn = `Opened ${provider} courier booking for #${orderIdMatch[1].toUpperCase()}.`;
    replyBn = `#${orderIdMatch[1].toUpperCase()}-এর জন্য ${provider} কুরিয়ার বুকিং চালু করা হয়েছে।`;
  } else if (/delivery|shipping|ডেলিভারি/i.test(q) && numMatches.length > 0) {
    const fee = numMatches[0];
    const patch = /outside|বাইরে/i.test(q)
      ? { dhakaOutsideFee: fee }
      : /sub|সাব/i.test(q)
      ? { dhakaSubFee: fee }
      : { dhakaInsideFee: fee };
    await executeTool('update_store_settings', patch);
    replyEn = `Updated delivery fee to ৳${fee}.`;
    replyBn = `ডেলিভারি চার্জ ৳${fee} আপডেট করা হয়েছে।`;
  } else if (/announcement|banner|নোটিশ|ঘোষণা/i.test(q)) {
    const text = rawCommand.replace(/^(update|set|change|announcement|banner|নোটিশ|ঘোষণা)[:\s-]*/i, '').trim();
    if (text) {
      await executeTool('update_store_settings', { announcementEnabled: true, announcementTextEn: text, announcementTextBn: text });
      replyEn = `Updated announcement bar to: "${text}".`;
      replyBn = `অ্যানাউন্সমেন্ট বার আপডেট হয়েছে: "${text}"।`;
    } else {
      clientActions.push({ type: 'navigate_admin_tab', tab: 'design_footer' });
      replyEn = 'Opened Design & Banner settings.';
      replyBn = 'ডিজাইন ও ব্যানার সেটিংস খোলা হয়েছে।';
    }
  } else if (phoneMatch && /point|loyalty|পয়েন্ট|পয়েন্ট/i.test(q) && numMatches.length > 0) {
    const pts = numMatches.find((n) => n !== Number(phoneMatch[1])) ?? 50;
    const res = await executeTool('adjust_loyalty_points', {
      identifier: phoneMatch[1],
      mode: /set|সেট/i.test(q) ? 'set' : 'adjust',
      points: /minus|deduct|কমা/i.test(q) ? -pts : pts
    });
    replyEn = res.ok ? `Updated loyalty points for ${phoneMatch[1]} to ${res.loyaltyPoints}.` : res.error;
    replyBn = res.ok ? `${phoneMatch[1]}-এর লয়্যালটি পয়েন্ট এখন ${res.loyaltyPoints}।` : res.error;
  } else if (/video|ভিডিও/i.test(q)) {
    await executeTool('navigate_website', { adminTab: 'ai_video_studio' });
    replyEn = 'Opened AI Product Video Studio.';
    replyBn = 'এআই প্রোডাক্ট ভিডিও স্টুডিও খোলা হয়েছে।';
  } else if (/seo|sitemap|robots|এসইও|র‍্যাংক|rank/i.test(q)) {
    if (/run|start|boost|optimi[sz]e|rank|now|চালা|শুরু|অপ্টিমাইজ/i.test(q)) {
      const r = await executeTool('run_seo_agent', { action: 'run' });
      replyEn = `AI SEO Agent finished! ${r.summary || ''}`.trim();
      replyBn = `এআই এসইও এজেন্ট কাজ শেষ করেছে! নতুন স্কোর ${r.scoreAfter}/100।`;
    } else if (/on|enable|auto|sleep|চালু/i.test(q) && /overnight|sleep|auto|night|agent|ঘুম|অটো/i.test(q)) {
      const disable = /off|disable|stop|বন্ধ/i.test(q);
      await executeTool('run_seo_agent', { action: disable ? 'disable' : 'enable' });
      replyEn = `Overnight AI SEO Agent turned ${disable ? 'OFF' : 'ON'}.`;
      replyBn = `অটোমেটিক এআই এসইও এজেন্ট ${disable ? 'বন্ধ' : 'চালু'} করা হয়েছে।`;
    } else {
      await executeTool('navigate_website', { adminTab: 'seo_metadata' });
      replyEn = 'Opened SEO Metadata & AI SEO Agent Studio.';
      replyBn = 'এসইও মেটাডাটা ও এআই এসইও এজেন্ট স্টুডিও খোলা হয়েছে।';
    }
  } else if (/smtp|email\s?settings|setting|সেটিংস/i.test(q)) {
    await executeTool('navigate_website', { adminTab: 'settings' });
    replyEn = 'Opened Store & SMTP Settings.';
    replyBn = 'স্টোর ও ইমেইল সেটিংস খোলা হয়েছে।';
  } else if (/storefront|home|website|স্টোর|হোম/i.test(q)) {
    await executeTool('navigate_website', { storeView: 'store' });
    replyEn = 'Opened the live storefront.';
    replyBn = 'লাইভ স্টোরফ্রন্ট খোলা হয়েছে।';
  } else if (/open|go to|show|খোল|দেখাও|যাও/i.test(q)) {
    let tab = 'overview';
    if (/order|অর্ডার/i.test(q)) tab = /partial|আংশিক/i.test(q) ? 'partial_orders' : 'orders';
    else if (/product|পণ্য/i.test(q)) tab = 'products';
    else if (/pos|পস/i.test(q)) tab = 'pos_system';
    else if (/coupon|কুপন/i.test(q)) tab = 'organic_coupons';
    else if (/blog|ব্লগ/i.test(q)) tab = 'blogs';
    else if (/customer|user|গ্রাহক/i.test(q)) tab = 'users';
    else if (/review|রিভিউ/i.test(q)) tab = 'reviews';
    else if (/analytic|অ্যানালিটিক/i.test(q)) tab = 'analytics';
    else if (/security|pin|সিকিউরিটি/i.test(q)) tab = 'security';
    else if (/support|chat|call|চ্যাট|কল/i.test(q)) tab = 'support_desk';
    else if (/courier|কুরিয়ার/i.test(q)) tab = 'courier_hub';
    else if (/media|image|ছবি/i.test(q)) tab = 'media_gallery';
    else if (/firebase|firestore/i.test(q)) tab = 'firebase_hub';
    else if (/creative|banner/i.test(q)) tab = 'creative_studio';
    else if (/marketing|মার্কেটিং/i.test(q)) tab = 'global_marketing';
    await executeTool('navigate_website', { adminTab: tab });
    replyEn = `Opened ${tab.replace(/_/g, ' ')}.`;
    replyBn = `${tab.replace(/_/g, ' ')} সেকশন খোলা হয়েছে।`;
  } else {
    replyEn = 'I am your BuyOne BD AI Commander. Ask me for sales summaries, low stock, creating/updating products, coupons, order confirmations, announcement bar, database usage, SMTP tests, or opening any page.';
    replyBn = 'আমি আপনার বাইওয়ান বিডি এআই কমান্ডার। আজকের বিক্রি, কম স্টক, পণ্য আপডেট, কুপন তৈরি, অর্ডার কনফার্ম, অ্যানাউন্সমেন্ট, ডাটাবেজ ইউজেজ, ইমেইল টেস্ট বা যেকোনো পেজ খুলতে ভয়েস বা টেক্সটে নির্দেশ দিন।';
  }

  return {
    success: true,
    replyText: replyEn,
    replyBn,
    spokenText: lang === 'bn' ? replyBn : replyEn,
    actionsExecuted,
    clientActions,
    storeSnapshotUpdated,
    needsConfirmation,
    mode: 'smart_local_engine'
  };
}

export async function transcribeCommanderAudio(params: {
  audioBase64: string;
  mimeType?: string;
  lang?: 'bn' | 'en';
}): Promise<{ transcript: string; model: string }> {
  const cleanB64 = String(params.audioBase64 || '').replace(/^data:audio\/[^;]+;base64,/i, '').trim();
  if (!cleanB64 || cleanB64.length < 120) {
    return { transcript: '', model: 'empty' };
  }
  if (!process.env.GEMINI_API_KEY) {
    return { transcript: '', model: 'no_api_key' };
  }

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });

  const safeMimeType = String(params.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase() || 'audio/webm';
  const promptText =
    params.lang === 'bn'
      ? 'এই অডিওতে অ্যাডমিন যে কমান্ডটি বলেছেন শুধুমাত্র সেটি বাংলা বা ইংরেজিতে লিখুন। কোনো কথা না থাকলে শুধু NO_SPEECH লিখুন।'
      : 'Transcribe ONLY the spoken website admin command in this audio (English or Bengali). If silent or unclear, output strictly NO_SPEECH.';

  const cleanOut = (raw: string) => {
    const t = String(raw || '').replace(/^["'\s]+|["'\s]+$/g, '').trim();
    if (!t || /^(?:NO_SPEECH|SILENCE|\[silence\]|none|n\/a|\.+)$/i.test(t)) return '';
    return t;
  };

  try {
    const interaction: any = await Promise.race([
      ai.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          { type: 'audio', data: cleanB64, mime_type: safeMimeType },
          { type: 'text', text: promptText }
        ],
        store: false
      } as any),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('transcribe_timeout')), 12000))
    ]);
    const txt = cleanOut(interaction?.output_text || '');
    return { transcript: txt, model: 'gemini-3.5-transcribe' };
  } catch {
    try {
      const resp: any = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: {
            parts: [
              { inlineData: { mimeType: safeMimeType, data: cleanB64 } },
              { text: promptText }
            ]
          }
        }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('transcribe_fb_timeout')), 10000))
      ]);
      return { transcript: cleanOut(resp?.text || ''), model: 'gemini-3.5-flash-lite' };
    } catch {
      return { transcript: '', model: 'error' };
    }
  }
}
