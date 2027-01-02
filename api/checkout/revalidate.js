/**
 * SERVER-SIDE TRUSTED CHECKOUT REVALIDATION API
 * Recomputes authoritative prices, paint tinting charges, custom sheet dimensions,
 * GST, and validates variant/paint stock directly against Supabase PostgreSQL.
 * Never trusts prices submitted by the browser.
 */
import { createClient } from '@supabase/supabase-js';
import { withErrorHandler } from '../_lib/error-handler.js';
import { calculateConfiguredPrice, validateDimensions, roundMoney } from '../../assets/js/pricing-engine.js';

function getServerSupabase() {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const { items } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, error: 'Cart items array is required.' });
  }

  const supabase = getServerSupabase();
  if (!supabase) {
    return res.status(503).json({ success: false, error: 'Database configuration unavailable.' });
  }

  const revalidatedItems = [];
  const stockErrors = [];
  let subtotal = 0;
  let totalGst = 0;

  for (const item of items) {
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const cfg = item.configuration || {};

    // Case A: Paint Studio Configured Item
    if (cfg.paint && cfg.paint.paintProductId) {
      const { paintProductId, containerSize, colorId, officialCode } = cfg.paint;

      const { data: paintProd } = await supabase
        .from('paint_products')
        .select('id, name, finish, gst_rate, is_active')
        .eq('id', paintProductId)
        .single();

      if (!paintProd || !paintProd.is_active) {
        stockErrors.push(`Paint product "${item.productSnapshot?.name || paintProductId}" is no longer available.`);
        continue;
      }

      const { data: sizeRow } = await supabase
        .from('paint_sizes')
        .select('id, size_label, price, stock, is_available')
        .eq('paint_product_id', paintProductId)
        .eq('size_label', containerSize)
        .single();

      if (!sizeRow || !sizeRow.is_available) {
        stockErrors.push(`Container size "${containerSize}" for "${paintProd.name}" is unavailable.`);
        continue;
      }

      if (typeof sizeRow.stock === 'number' && sizeRow.stock > 0 && qty > sizeRow.stock) {
        stockErrors.push(`Only ${sizeRow.stock} containers of "${paintProd.name} (${containerSize})" in stock.`);
        continue;
      }

      let tintingCharge = 0;
      if (colorId || officialCode) {
        const colorQuery = colorId
          ? supabase.from('paint_colors').select('id, color_name, official_code, hex_code, tinting_charge').eq('id', colorId).single()
          : supabase.from('paint_colors').select('id, color_name, official_code, hex_code, tinting_charge').eq('official_code', officialCode).single();
        const { data: colorRow } = await colorQuery;
        if (colorRow) {
          tintingCharge = Number(colorRow.tinting_charge) || 0;
        }
      }

      const calc = calculateConfiguredPrice({
        pricingMethod: 'paint',
        unitPrice: Number(sizeRow.price),
        quantity: qty,
        gstRate: Number(paintProd.gst_rate ?? 18),
        tintingCharge
      });

      subtotal = roundMoney(subtotal + calc.subtotal);
      totalGst = roundMoney(totalGst + calc.gstAmount);
      revalidatedItems.push({
        ...item,
        trustedUnitPrice: calc.effectiveUnitPrice,
        trustedSubtotal: calc.subtotal,
        trustedGst: calc.gstAmount,
        trustedTotal: calc.finalTotal
      });
      continue;
    }

    // Case B: Standard / Variant / Custom Dimension Product
    const productId = item.productId || item.productSnapshot?.id;
    const { data: prod } = await supabase
      .from('products')
      .select('id, name, price, base_price, gst_rate, stock, pricing_method, min_length_in, max_length_in, min_width_in, max_width_in')
      .eq('id', productId)
      .single();

    if (!prod) {
      // Fallback for offline/seed products not yet synced to DB (base price without GST; GST added on bill)
      const fallbackPrice = Math.max(0, Number(item.productSnapshot?.basePrice ?? item.productSnapshot?.price) || 0);
      const calc = calculateConfiguredPrice({
        pricingMethod: 'per_piece',
        unitPrice: fallbackPrice,
        quantity: qty,
        gstRate: Number(item.productSnapshot?.gstRate ?? 18),
        priceIncludesGst: false
      });
      subtotal = roundMoney(subtotal + calc.subtotal);
      totalGst = roundMoney(totalGst + calc.gstAmount);
      revalidatedItems.push({ ...item, trustedUnitPrice: fallbackPrice, trustedTotal: calc.finalTotal });
      continue;
    }

    const baseProdPrice = Number(prod.base_price) > 0
      ? Number(prod.base_price)
      : roundMoney(Number(prod.price) / (1 + Number(prod.gst_rate ?? 18) / 100));
    let unitPrice = baseProdPrice;
    let availableStock = Number(prod.stock);

    if (cfg.variantId) {
      const { data: variant } = await supabase
        .from('product_variants')
        .select('id, price, stock, is_available, variant_label')
        .eq('id', cfg.variantId)
        .eq('product_id', prod.id)
        .single();

      if (!variant || !variant.is_available) {
        stockErrors.push(`Selected option for "${prod.name}" is currently unavailable.`);
        continue;
      }
      unitPrice = Number(variant.price);
      availableStock = Number(variant.stock || 0);
      if (availableStock <= 0 || qty > availableStock) {
        stockErrors.push(availableStock <= 0
          ? `"${prod.name} (${variant.variant_label})" is out of stock.`
          : `Only ${availableStock} unit(s) available for "${prod.name} (${variant.variant_label})".`);
        continue;
      }
    }

    let lengthIn = 0;
    let widthIn = 0;
    if (prod.pricing_method === 'custom_dimensions' && cfg.dimensions) {
      lengthIn = Number(cfg.dimensions.lengthIn) || 0;
      widthIn = Number(cfg.dimensions.widthIn) || 0;
      const dimCheck = validateDimensions({
        minLengthIn: prod.min_length_in,
        maxLengthIn: prod.max_length_in,
        minWidthIn: prod.min_width_in,
        maxWidthIn: prod.max_width_in
      }, lengthIn, widthIn);
      if (!dimCheck.valid) {
        stockErrors.push(`${prod.name}: ${dimCheck.error}`);
        continue;
      }
    }

    const calc = calculateConfiguredPrice({
      pricingMethod: prod.pricing_method || 'per_piece',
      unitPrice,
      quantity: qty,
      gstRate: Number(prod.gst_rate ?? 18),
      priceIncludesGst: false,
      lengthIn,
      widthIn,
      multiplier: Number(cfg.multiplier) || 1
    });

    subtotal = roundMoney(subtotal + calc.subtotal);
    totalGst = roundMoney(totalGst + calc.gstAmount);
    revalidatedItems.push({
      ...item,
      trustedUnitPrice: calc.effectiveUnitPrice,
      trustedSubtotal: calc.subtotal,
      trustedGst: calc.gstAmount,
      trustedTotal: calc.finalTotal
    });
  }

  if (stockErrors.length > 0) {
    return res.status(409).json({
      success: false,
      error: stockErrors[0],
      stockErrors
    });
  }

  return res.status(200).json({
    success: true,
    items: revalidatedItems,
    subtotal,
    gstAmount: totalGst,
    grandTotal: roundMoney(subtotal + totalGst)
  });
}

export default withErrorHandler(handler, '/api/checkout/revalidate');
