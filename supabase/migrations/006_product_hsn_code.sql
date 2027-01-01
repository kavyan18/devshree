-- =========================================================================
-- Devshree Hardware: Admin-Only Product HSN Code Column (Migration 006)
-- Idempotent & non-destructive — safe to run in Supabase SQL Editor.
-- Storefront queries intentionally omit this column so only Admin sees it.
-- =========================================================================

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS hsn_code TEXT;

CREATE INDEX IF NOT EXISTS idx_products_hsn_code
  ON public.products (hsn_code)
  WHERE hsn_code IS NOT NULL;
