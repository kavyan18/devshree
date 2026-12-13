-- ============================================================================
-- DEVSHREE — OPTION GROUPS & LISTING SUMMARY MIGRATION (003)
-- Non-destructive additive migration for multi-option variants (1-3+ groups)
-- Safe & Idempotent: Preserves all existing products, variants, and orders.
-- ============================================================================

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS option_groups JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS min_variant_price NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS min_variant_compare_price NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS variant_count INT NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_products_variant_count ON public.products(variant_count);
CREATE INDEX IF NOT EXISTS idx_products_min_variant_price ON public.products(min_variant_price);

-- Backfill variant summary on existing products that already have variants (non-destructive)
UPDATE public.products p
SET
  variant_count = sub.cnt,
  min_variant_price = sub.min_p,
  min_variant_compare_price = sub.min_cp
FROM (
  SELECT
    product_id,
    COUNT(*)::int AS cnt,
    MIN(price) FILTER (WHERE is_available = TRUE) AS min_p,
    MIN(compare_at_price) FILTER (WHERE is_available = TRUE AND compare_at_price IS NOT NULL) AS min_cp
  FROM public.product_variants
  GROUP BY product_id
) sub
WHERE p.id = sub.product_id;
