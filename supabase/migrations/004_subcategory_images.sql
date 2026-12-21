-- =========================================================================
-- Devshree Hardware: Subcategory Custom Images
-- Idempotent migration — safe to run multiple times in Supabase SQL Editor.
-- =========================================================================

ALTER TABLE public.subcategories
  ADD COLUMN IF NOT EXISTS image_url TEXT;
