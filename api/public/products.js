/**
 * Public Endpoint: GET /api/public/products
 * Production-ready, paginated, cached catalog API built for 7,000+ products.
 *
 * Features:
 * 1. Cache-aside layer (Upstash Redis REST when configured, bounded in-memory TTL fallback).
 * 2. Edge CDN caching: Cache-Control: public, s-maxage=60, stale-while-revalidate=300.
 * 3. Server-side pagination: default limit=24 (max 48), supports both page/offset and keyset cursor.
 * 4. Strict column projection + automatic fallback if extended variation columns aren't migrated yet.
 * 5. Safe filtering (category, subcategory, brand, search on name/brand/sku) and sorting.
 * 6. Protected by strict schema validation & sliding-window rate limiting.
 */
import { createClient } from '@supabase/supabase-js';
import { withRateLimit } from '../_lib/rate-limiter.js';
import { withStrictSchema, ProductsQuerySchema } from '../_lib/schema-validator.js';
import { withErrorHandler } from '../_lib/error-handler.js';
import { getOrSetCache } from '../_lib/cache.js';

const DEFAULT_SUPABASE_URL = 'https://kbdjezowhuteumywjoep.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtiZGplem93aHV0ZXVteXdqb2VwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ4MDk3MzcsImV4cCI6MjExMDM4NTczN30.HYi_-O3k3eRgtoHqRctbAY8g6lG1ESnGTrrsxZdHV64';

const EXTENDED_COLS = 'id,name,category_id,subcategory_id,subcategory_name,brand,sku,price,compare_at_price,base_price,discount_percentage,gst_rate,stock,is_in_stock,is_featured,is_bestseller,is_new,rating,review_count,image_url,pricing_method,min_variant_price,min_variant_compare_price,variant_count,created_at';
const BASE_COLS = 'id,name,category_id,subcategory_id,subcategory_name,brand,sku,price,compare_at_price,base_price,discount_percentage,gst_rate,stock,is_in_stock,is_featured,is_bestseller,is_new,rating,review_count,image_url,created_at';

const LIST_CACHE_TTL_SECONDS = 120; // 2 min TTL balances speed & fresh pricing/stock

let cachedClient = null;
function getDb() {
  if (cachedClient) return cachedClient;
  const url = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
  const key = (process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY).trim();
  cachedClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cachedClient;
}

function sanitizeIlike(val) {
  return String(val || '').replace(/[%_,()]/g, ' ').trim();
}

function isMissingColumnError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return code === '42703' || code === 'PGRST204' || msg.includes('does not exist') || msg.includes('schema cache');
}

function formatRow(d) {
  return {
    id: d.id,
    name: d.name,
    categoryId: d.category_id,
    subcategoryId: d.subcategory_id || null,
    subcategoryName: d.subcategory_name || null,
    brand: d.brand || 'Devshree',
    sku: d.sku || '',
    price: Number(d.price),
    basePrice: d.base_price != null ? Number(d.base_price) : undefined,
    compareAtPrice: d.compare_at_price != null ? Number(d.compare_at_price) : null,
    discountPercentage: d.discount_percentage != null ? Number(d.discount_percentage) : null,
    gstRate: Number(d.gst_rate || 18),
    stock: Number(d.stock || 0),
    isInStock: Boolean(d.is_in_stock),
    isFeatured: Boolean(d.is_featured),
    isBestseller: Boolean(d.is_bestseller),
    isNew: Boolean(d.is_new),
    rating: Number(d.rating || 4.8),
    reviewCount: Number(d.review_count || 1),
    imageUrl: d.image_url || '',
    pricingMethod: d.pricing_method || 'per_piece',
    minVariantPrice: d.min_variant_price != null ? Number(d.min_variant_price) : null,
    minVariantComparePrice: d.min_variant_compare_price != null ? Number(d.min_variant_compare_price) : null,
    variantCount: Number(d.variant_count || 0),
    createdAt: d.created_at || null
  };
}

function applyFiltersAndSort(query, { category, subcategory, brand, search, sort, cursor }) {
  if (category && category !== 'all') {
    if (category === 'cat-electric' || category === 'cat-electrical') {
      query = query.in('category_id', ['cat-electric', 'cat-electrical']);
    } else {
      query = query.eq('category_id', category);
    }
  }
  if (subcategory && subcategory !== 'all') {
    query = query.eq('subcategory_id', subcategory);
  }
  if (brand && brand !== 'all') {
    query = query.ilike('brand', sanitizeIlike(brand));
  }
  if (search) {
    const clean = sanitizeIlike(search);
    if (clean) {
      query = query.or(`name.ilike.%${clean}%,brand.ilike.%${clean}%,sku.ilike.%${clean}%`);
    }
  }
  if (cursor) {
    // Keyset cursor pagination on created_at descending (fast O(log N) on indexed column)
    query = query.lt('created_at', cursor);
  }

  switch (sort) {
    case 'price-low':
      return query.order('price', { ascending: true }).order('id', { ascending: true });
    case 'price-high':
      return query.order('price', { ascending: false }).order('id', { ascending: true });
    case 'newest':
      return query.order('created_at', { ascending: false }).order('id', { ascending: false });
    case 'featured':
    default:
      return query.order('is_featured', { ascending: false }).order('created_at', { ascending: false });
  }
}

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const startedAt = Date.now();
  const q = req.validatedQuery || req.query || {};
  const category = q.category || '';
  const subcategory = q.subcategory || '';
  const brand = q.brand || '';
  const search = q.search || '';
  const sort = q.sort || 'featured';
  const cursor = q.cursor || '';
  const limit = Math.max(1, Math.min(48, Number(q.limit) || 24));
  const page = cursor ? 1 : Math.max(1, Number(q.page) || 1);
  const offset = (page - 1) * limit;

  // Deterministic public cache key (never includes user/auth identifiers)
  const cacheKey = `products:v1:c=${category}|sc=${subcategory}|b=${brand}|s=${search.toLowerCase()}|sort=${sort}|cur=${cursor}|p=${page}|l=${limit}`;

  const { value: payload, hit, backend } = await getOrSetCache(cacheKey, LIST_CACHE_TTL_SECONDS, async () => {
    const db = getDb();

    const execute = async (cols) => {
      let query = db.from('products').select(cols, { count: 'exact' });
      query = applyFiltersAndSort(query, { category, subcategory, brand, search, sort, cursor });
      if (cursor) {
        query = query.limit(limit);
      } else {
        query = query.range(offset, offset + limit - 1);
      }
      return query;
    };

    let { data, error, count } = await execute(EXTENDED_COLS);
    if (error && isMissingColumnError(error)) {
      ({ data, error, count } = await execute(BASE_COLS));
    }
    if (error) {
      throw new Error(`Supabase query failed: ${error.message}`);
    }

    const rows = Array.isArray(data) ? data.map(formatRow) : [];
    const total = typeof count === 'number' ? count : rows.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const nextCursor = rows.length === limit && rows[rows.length - 1]?.createdAt ? rows[rows.length - 1].createdAt : null;

    return {
      data: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: cursor ? Boolean(nextCursor) : page < totalPages,
        hasPrevPage: !cursor && page > 1,
        nextCursor
      }
    };
  });

  const elapsed = Date.now() - startedAt;
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  res.setHeader('X-Cache', hit ? 'HIT' : 'MISS');
  res.setHeader('X-Cache-Backend', backend);
  res.setHeader('X-Response-Time-Ms', String(elapsed));

  return res.status(200).json({
    success: true,
    total: payload.pagination.total,
    page: payload.pagination.page,
    limit: payload.pagination.limit,
    pagination: payload.pagination,
    cache: {
      status: hit ? 'HIT' : 'MISS',
      backend,
      ttlSeconds: LIST_CACHE_TTL_SECONDS
    },
    responseTimeMs: elapsed,
    data: payload.data
  });
}

export default withErrorHandler(
  withRateLimit(withStrictSchema(handler, { query: ProductsQuerySchema }), 'public'),
  '/api/public/products'
);
