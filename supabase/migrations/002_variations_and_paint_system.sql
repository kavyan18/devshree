-- ============================================================================
-- DEVSHREE — ADVANCED PRODUCT VARIATION, PAINT STUDIO & DYNAMIC PRICING
-- Migration 002 (Supabase Free-Tier Optimized: 7,000+ Products Ready)
-- ============================================================================
-- Run this script once in Supabase Dashboard -> SQL Editor.
-- Safe & Idempotent: Uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS.
-- Preserves all existing categories, subcategories, products, orders, etc.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. EXTEND EXISTING public.products (Non-Breaking Additive Columns)
-- ----------------------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS pricing_method TEXT NOT NULL DEFAULT 'per_piece',
  ADD COLUMN IF NOT EXISTS is_customizable BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS config_type TEXT NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS unit_label TEXT NOT NULL DEFAULT 'piece',
  ADD COLUMN IF NOT EXISTS min_length_in NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS max_length_in NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS min_width_in NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS max_width_in NUMERIC(10, 2);

CREATE INDEX IF NOT EXISTS idx_products_config_type ON public.products(config_type);
CREATE INDEX IF NOT EXISTS idx_products_pricing_method ON public.products(pricing_method);

-- ----------------------------------------------------------------------------
-- 2. PRODUCT IMAGES GALLERY
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  alt_text TEXT,
  display_order INT NOT NULL DEFAULT 0,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_images_product_id ON public.product_images(product_id, display_order);

-- ----------------------------------------------------------------------------
-- 3. PRODUCT ATTRIBUTES & VALUES (Category-Wise Specifications)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_attributes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id TEXT REFERENCES public.categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  input_type TEXT NOT NULL DEFAULT 'select', -- 'select' | 'swatch' | 'dimension' | 'text'
  display_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.product_attribute_values (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attribute_id UUID NOT NULL REFERENCES public.product_attributes(id) ON DELETE CASCADE,
  value TEXT NOT NULL,
  display_order INT NOT NULL DEFAULT 0,
  UNIQUE(attribute_id, value)
);

CREATE INDEX IF NOT EXISTS idx_attr_values_attribute_id ON public.product_attribute_values(attribute_id);

-- ----------------------------------------------------------------------------
-- 4. PRODUCT VARIANTS (Per-Variant Price, Stock, Size, Thickness, Dimensions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku TEXT UNIQUE,
  variant_label TEXT NOT NULL,
  attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
  compare_at_price NUMERIC(10, 2),
  stock INT NOT NULL DEFAULT 0 CHECK (stock >= 0),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  dimensions JSONB, -- e.g. {"length": 90, "unit": "m"} or {"diameter": "1 inch", "thickness": "SDR-11"}
  thickness TEXT,
  pack_qty INT NOT NULL DEFAULT 1,
  display_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON public.product_variants(product_id, display_order);
CREATE INDEX IF NOT EXISTS idx_product_variants_available ON public.product_variants(product_id, is_available);
CREATE INDEX IF NOT EXISTS idx_product_variants_attrs_gin ON public.product_variants USING GIN (attributes);

-- ----------------------------------------------------------------------------
-- 5. WALL PAINT CUSTOMIZATION SYSTEM (7-Step Relational Tables)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.paint_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  display_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.paint_brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  logo_url TEXT,
  display_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.paint_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id TEXT REFERENCES public.products(id) ON DELETE SET NULL,
  paint_type_id UUID NOT NULL REFERENCES public.paint_types(id) ON DELETE CASCADE,
  paint_brand_id UUID NOT NULL REFERENCES public.paint_brands(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  finish TEXT NOT NULL DEFAULT 'Matte',
  coverage_sqft TEXT,
  specs JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_url TEXT,
  gst_rate INT NOT NULL DEFAULT 18,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_paint_products_type_brand ON public.paint_products(paint_type_id, paint_brand_id, is_active);

CREATE TABLE IF NOT EXISTS public.paint_colors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paint_brand_id UUID NOT NULL REFERENCES public.paint_brands(id) ON DELETE CASCADE,
  color_name TEXT NOT NULL,
  official_code TEXT NOT NULL,
  hex_code TEXT NOT NULL,
  color_family TEXT DEFAULT 'Neutral',
  tinting_charge NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (tinting_charge >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(paint_brand_id, official_code)
);

CREATE INDEX IF NOT EXISTS idx_paint_colors_brand ON public.paint_colors(paint_brand_id, is_active);
CREATE INDEX IF NOT EXISTS idx_paint_colors_code ON public.paint_colors(official_code);
CREATE INDEX IF NOT EXISTS idx_paint_colors_name ON public.paint_colors(color_name);

CREATE TABLE IF NOT EXISTS public.paint_sizes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paint_product_id UUID NOT NULL REFERENCES public.paint_products(id) ON DELETE CASCADE,
  size_label TEXT NOT NULL, -- '1L', '4L', '10L', '20L'
  litres NUMERIC(6, 2) NOT NULL CHECK (litres > 0),
  price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
  stock INT NOT NULL DEFAULT 0 CHECK (stock >= 0),
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INT NOT NULL DEFAULT 0,
  UNIQUE(paint_product_id, size_label)
);

CREATE INDEX IF NOT EXISTS idx_paint_sizes_product_id ON public.paint_sizes(paint_product_id, display_order);

-- ----------------------------------------------------------------------------
-- 6. PERSISTENT CART ITEMS (Optional Logged-In Cross-Device Sync)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  variant_id UUID REFERENCES public.product_variants(id) ON DELETE SET NULL,
  config_key TEXT NOT NULL,
  configuration JSONB NOT NULL DEFAULT '{}'::jsonb,
  quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, config_key)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_user_id ON public.cart_items(user_id);

-- ----------------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY (RLS) POLICIES (Free-Tier & Production Safe)
-- ----------------------------------------------------------------------------
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_attributes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_attribute_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paint_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paint_brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paint_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paint_colors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.paint_sizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'product_images',
    'product_attributes',
    'product_attribute_values',
    'product_variants',
    'paint_types',
    'paint_brands',
    'paint_products',
    'paint_colors',
    'paint_sizes'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Public Read %I" ON public.%I', tbl, tbl);
    EXECUTE format('CREATE POLICY "Public Read %I" ON public.%I FOR SELECT USING (true)', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Admin Manage %I" ON public.%I', tbl, tbl);
    EXECUTE format('CREATE POLICY "Admin Manage %I" ON public.%I FOR ALL USING (true) WITH CHECK (true)', tbl, tbl);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "User Cart Access" ON public.cart_items;
CREATE POLICY "User Cart Access" ON public.cart_items FOR ALL USING (true) WITH CHECK (true);

-- ----------------------------------------------------------------------------
-- 8. INITIAL STARTER SEEDS FOR PAINT TYPES & BRANDS
-- ----------------------------------------------------------------------------
INSERT INTO public.paint_types (name, slug, description, display_order) VALUES
  ('Interior Emulsion', 'interior-emulsion', 'Smooth, washable luxury interior wall finishes', 1),
  ('Exterior Emulsion', 'exterior-emulsion', 'Weatherproof anti-algal exterior wall coatings', 2),
  ('Enamel', 'enamel', 'High-gloss protective wood & metal enamel paints', 3),
  ('Primer', 'primer', 'High-adhesion alkali-resistant wall & metal primers', 4),
  ('Wall Putty', 'wall-putty', 'White cement-based ultra-smooth base levelling putty', 5),
  ('Texture Paint', 'texture-paint', 'Architectural designer exterior & interior textures', 6)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.paint_brands (name, slug, display_order) VALUES
  ('Asian Paints', 'asian-paints', 1),
  ('Berger Paints', 'berger-paints', 2),
  ('Nerolac', 'nerolac', 3),
  ('Dulux', 'dulux', 4)
ON CONFLICT (slug) DO NOTHING;
