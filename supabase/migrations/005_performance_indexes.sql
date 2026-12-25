-- ============================================================================
-- DEVSHREE HARDWARE — PERFORMANCE INDEXES (Migration 005)
-- Built for 7,000+ products, 500+ daily shoppers, fast pagination & ILIKE search
-- Safe & Idempotent: Uses CREATE EXTENSION/INDEX IF NOT EXISTS.
-- Run in Supabase Dashboard -> SQL Editor (zero data modification).
-- ============================================================================

-- 1. Enable trigram search extension for fast ILIKE '%keyword%' search
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. Trigram GIN indexes (turns full-table scan ILIKE into fast index scan)
CREATE INDEX IF NOT EXISTS idx_products_name_trgm
  ON public.products USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_products_brand_trgm
  ON public.products USING gin (brand gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_products_sku_trgm
  ON public.products USING gin (sku gin_trgm_ops);

-- 3. Composite B-tree indexes for paginated category/subcategory/price/sort queries
CREATE INDEX IF NOT EXISTS idx_products_cat_created
  ON public.products (category_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_products_cat_subcat_created
  ON public.products (category_id, subcategory_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_products_cat_price
  ON public.products (category_id, price ASC);

CREATE INDEX IF NOT EXISTS idx_products_featured_created
  ON public.products (is_featured DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_products_instock_created
  ON public.products (is_in_stock, created_at DESC);

-- 4. Orders & Catalogs pagination/filtering indexes
CREATE INDEX IF NOT EXISTS idx_orders_created_desc
  ON public.orders (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_orders_status_created
  ON public.orders (order_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_subcategories_cat_order
  ON public.subcategories (category_id, display_order ASC);

-- ----------------------------------------------------------------------------
-- OPTIONAL BENCHMARK QUERIES (run separately to measure with EXPLAIN ANALYZE):
-- ----------------------------------------------------------------------------
-- EXPLAIN ANALYZE
-- SELECT id, name, brand, price, image_url
-- FROM public.products
-- WHERE category_id = 'cat-hardware'
-- ORDER BY created_at DESC
-- LIMIT 24 OFFSET 0;
--
-- EXPLAIN ANALYZE
-- SELECT id, name, brand, price
-- FROM public.products
-- WHERE name ILIKE '%fevicol%'
-- LIMIT 24;
