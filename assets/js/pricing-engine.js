/**
 * DEVSHREE — REUSABLE PRODUCT SIZE & DYNAMIC PRICING ENGINE
 * Pure ES Module shared across Frontend PDP, Cart, Checkout, and Server Revalidation.
 *
 * Supported pricing_method values:
 * - 'per_piece'          : unitPrice * quantity
 * - 'per_pack'           : packPrice * quantity
 * - 'per_metre'          : pricePerMetre * lengthMetres * quantity
 * - 'per_litre'          : pricePerLitre * litres * quantity
 * - 'per_kg'             : pricePerKg * weightKg * quantity
 * - 'per_sqft'           : areaSqFt * pricePerSqFt * quantity
 * - 'custom_dimensions'  : ((lengthIn * widthIn) / 144) * pricePerSqFt * quantity
 * - 'paint'              : (containerPrice + tintingChargePerContainer) * quantity
 */

export const PRICING_METHODS = [
  'per_piece',
  'per_pack',
  'per_metre',
  'per_litre',
  'per_kg',
  'per_sqft',
  'custom_dimensions',
  'paint'
];

/**
 * Round currency cleanly to 2 decimal places
 * @param {number} val
 * @returns {number}
 */
export function roundMoney(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Extract GST from a GST-inclusive product price / MRP.
 * Formula: Base Price = MRP / (1 + gstRate / 100)
 *   - 18% GST -> MRP / 1.18
 *   -  5% GST -> MRP / 1.05
 *   - 12% GST -> MRP / 1.12
 *   - 28% GST -> MRP / 1.28
 *   -  0% GST -> MRP / 1.00 (no GST)
 * @param {number} amount - GST-inclusive MRP / selling price
 * @param {number} [gstRate=18]
 * @returns {{baseAmount: number, gstAmount: number, cgstAmount: number, sgstAmount: number, total: number, gstRate: number, divisor: number}}
 */
export function extractGstInclusive(amount, gstRate = 18) {
  const total = roundMoney(Math.max(0, Number(amount) || 0));
  const rate = Math.max(0, Number(gstRate) ?? 18);
  if (!Number.isFinite(rate) || rate <= 0 || total <= 0) {
    return { baseAmount: total, gstAmount: 0, cgstAmount: 0, sgstAmount: 0, total, gstRate: rate > 0 ? rate : 0, divisor: 1 };
  }
  const divisor = roundMoney(1 + rate / 100);
  const baseAmount = roundMoney(total / divisor);
  const gstAmount = roundMoney(total - baseAmount);
  const halfGst = roundMoney(gstAmount / 2);
  return {
    baseAmount,
    gstAmount,
    cgstAmount: halfGst,
    sgstAmount: roundMoney(gstAmount - halfGst),
    total,
    gstRate: rate,
    divisor
  };
}

/**
 * Return the clean GST-exclusive base price extracted from product price using MRP / (1 + gstRate / 100).
 * Prefers explicit `basePrice` / `base_price` when present; otherwise extracts GST from `price`.
 * @param {Object} product
 * @returns {number}
 */
export function getDisplayBasePrice(product) {
  if (!product) return 0;
  const explicitBase = Number(product.basePrice ?? product.base_price);
  if (Number.isFinite(explicitBase) && explicitBase > 0) {
    return roundMoney(explicitBase);
  }
  const rawPrice = Number(product.price) || 0;
  if (rawPrice <= 0) return 0;
  const gstRate = Number(product.gstRate ?? product.gst_rate ?? 18);
  return extractGstInclusive(rawPrice, gstRate).baseAmount;
}

/**
 * Calculate sheet / custom dimension area in square feet from inches
 * Formula: Area (sq.ft) = (Length in inches * Width in inches) / 144
 * @param {number} lengthIn
 * @param {number} widthIn
 * @returns {number}
 */
export function calculateAreaSqFt(lengthIn, widthIn) {
  const l = Number(lengthIn);
  const w = Number(widthIn);
  if (!Number.isFinite(l) || !Number.isFinite(w) || l <= 0 || w <= 0) {
    return 0;
  }
  return roundMoney((l * w) / 144);
}

/**
 * Validate custom dimension bounds if configured on product
 * @param {Object} product
 * @param {number} lengthIn
 * @param {number} widthIn
 * @returns {{valid: boolean, error?: string}}
 */
export function validateDimensions(product, lengthIn, widthIn) {
  const l = Number(lengthIn);
  const w = Number(widthIn);
  if (!Number.isFinite(l) || l <= 0 || !Number.isFinite(w) || w <= 0) {
    return { valid: false, error: 'Length and width must be positive numbers in inches.' };
  }
  if (product?.minLengthIn && l < Number(product.minLengthIn)) {
    return { valid: false, error: `Minimum length is ${product.minLengthIn} inches.` };
  }
  if (product?.maxLengthIn && l > Number(product.maxLengthIn)) {
    return { valid: false, error: `Maximum length is ${product.maxLengthIn} inches.` };
  }
  if (product?.minWidthIn && w < Number(product.minWidthIn)) {
    return { valid: false, error: `Minimum width is ${product.minWidthIn} inches.` };
  }
  if (product?.maxWidthIn && w > Number(product.maxWidthIn)) {
    return { valid: false, error: `Maximum width is ${product.maxWidthIn} inches.` };
  }
  return { valid: true };
}

/**
 * Calculate complete price + GST breakdown for any configured product or paint order
 *
 * @param {Object} params
 * @param {string} [params.pricingMethod='per_piece']
 * @param {number} [params.unitPrice=0] - Base price per piece/pack/metre/litre/kg/sqft or paint container
 * @param {number} [params.quantity=1]
 * @param {number} [params.gstRate=18]
 * @param {boolean} [params.priceIncludesGst=false] - True for legacy flat products whose `price` already includes GST
 * @param {number} [params.lengthIn=0] - For sheet / custom_dimensions
 * @param {number} [params.widthIn=0] - For sheet / custom_dimensions
 * @param {number} [params.multiplier=1] - Length in metres, litres, or kg when using per_metre / per_litre / per_kg
 * @param {number} [params.tintingCharge=0] - Per-container tinting charge for Paint Studio
 * @returns {{
 *   pricingMethod: string,
 *   quantity: number,
 *   areaSqFt: number,
 *   effectiveUnitPrice: number,
 *   baseAmount: number,
 *   tintingTotal: number,
 *   subtotal: number,
 *   gstRate: number,
 *   gstAmount: number,
 *   cgstAmount: number,
 *   sgstAmount: number,
 *   finalTotal: number
 * }}
 */
export function calculateConfiguredPrice({
  pricingMethod = 'per_piece',
  unitPrice = 0,
  quantity = 1,
  gstRate = 18,
  priceIncludesGst = false,
  lengthIn = 0,
  widthIn = 0,
  multiplier = 1,
  tintingCharge = 0
} = {}) {
  const method = PRICING_METHODS.includes(pricingMethod) ? pricingMethod : 'per_piece';
  const safePrice = Math.max(0, Number(unitPrice) || 0);
  const safeQty = Math.max(1, Math.floor(Number(quantity) || 1));
  const safeGstRate = Math.max(0, Number(gstRate) ?? 18);
  const safeTinting = Math.max(0, Number(tintingCharge) || 0);
  const safeMult = Math.max(0.01, Number(multiplier) || 1);

  let areaSqFt = 0;
  let effectiveUnitPrice = safePrice;
  let baseAmount = 0;
  let tintingTotal = 0;

  if (method === 'custom_dimensions' || method === 'per_sqft') {
    areaSqFt = calculateAreaSqFt(lengthIn, widthIn);
    if (areaSqFt > 0) {
      effectiveUnitPrice = roundMoney(areaSqFt * safePrice);
      baseAmount = roundMoney(areaSqFt * safePrice * safeQty);
    } else if (method === 'per_sqft') {
      // Fallback if user entered sq.ft directly via multiplier
      areaSqFt = roundMoney(safeMult);
      effectiveUnitPrice = roundMoney(areaSqFt * safePrice);
      baseAmount = roundMoney(effectiveUnitPrice * safeQty);
    }
  } else if (method === 'per_metre' || method === 'per_litre' || method === 'per_kg') {
    effectiveUnitPrice = roundMoney(safePrice * safeMult);
    baseAmount = roundMoney(effectiveUnitPrice * safeQty);
  } else if (method === 'paint') {
    tintingTotal = roundMoney(safeTinting * safeQty);
    effectiveUnitPrice = roundMoney(safePrice + safeTinting);
    baseAmount = roundMoney(safePrice * safeQty);
  } else {
    // 'per_piece' or 'per_pack'
    effectiveUnitPrice = roundMoney(safePrice);
    baseAmount = roundMoney(safePrice * safeQty);
  }

  let subtotal = roundMoney(baseAmount + tintingTotal);
  let gstAmount = 0;
  let finalTotal = 0;

  if (priceIncludesGst && safeGstRate > 0) {
    // Back-calculate base & GST from GST-inclusive legacy price
    finalTotal = subtotal;
    const preTax = roundMoney(finalTotal / (1 + safeGstRate / 100));
    gstAmount = roundMoney(finalTotal - preTax);
    subtotal = preTax;
  } else {
    gstAmount = roundMoney((subtotal * safeGstRate) / 100);
    finalTotal = roundMoney(subtotal + gstAmount);
  }

  const halfGst = roundMoney(gstAmount / 2);

  return {
    pricingMethod: method,
    quantity: safeQty,
    areaSqFt,
    effectiveUnitPrice,
    baseAmount,
    tintingTotal,
    subtotal,
    gstRate: safeGstRate,
    gstAmount,
    cgstAmount: halfGst,
    sgstAmount: roundMoney(gstAmount - halfGst),
    finalTotal
  };
}

/**
 * Build a deterministic, collision-free cart key for configured items
 * Ensures two different variants, sizes, dimensions, or paint colours stay separate in cart.
 * @param {string} productId
 * @param {Object} [config={}]
 * @returns {string}
 */
export function buildConfigKey(productId, config = {}) {
  const parts = [String(productId || '')];

  if (config.variantId) parts.push(`v:${config.variantId}`);
  if (config.size) parts.push(`s:${config.size}`);

  if (config.dimensions && (config.dimensions.lengthIn || config.dimensions.widthIn)) {
    parts.push(`dim:${config.dimensions.lengthIn || 0}x${config.dimensions.widthIn || 0}`);
  }

  if (config.attributes && typeof config.attributes === 'object') {
    const sortedAttrs = Object.keys(config.attributes)
      .sort()
      .map(k => `${k}=${config.attributes[k]}`)
      .join('|');
    if (sortedAttrs) parts.push(`attr:${sortedAttrs}`);
  }

  if (config.paint) {
    const p = config.paint;
    parts.push(
      `paint:${p.paintProductId || ''}:${p.colorId || p.officialCode || 'base'}:${p.containerSize || ''}`
    );
  }

  return parts.join('::');
}

/**
 * Pure Cartesian combination generator for 1, 2, or 3+ option groups
 * Preserves existing price, MRP, stock, SKU, and active status for unchanged combinations.
 */
export function generateCombinationsFromGroups(optionGroups = [], existingVariants = [], defaultPrice = 0) {
  const validGroups = (optionGroups || []).filter(g => g && g.name && Array.isArray(g.values) && g.values.length > 0);
  if (validGroups.length === 0) return [];

  let combos = [{}];
  for (const grp of validGroups) {
    const next = [];
    for (const prevObj of combos) {
      for (const val of grp.values) {
        next.push({ ...prevObj, [grp.name]: val });
      }
    }
    combos = next;
  }

  const existingByKey = new Map();
  (existingVariants || []).forEach(v => {
    const key = Object.entries(v.attributes || {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, val]) => `${k}=${val}`).join('|');
    if (key) existingByKey.set(key, v);
  });

  return combos.map((attrs, idx) => {
    const key = Object.entries(attrs).sort(([a], [b]) => a.localeCompare(b)).map(([k, val]) => `${k}=${val}`).join('|');
    const prev = existingByKey.get(key);
    const label = validGroups.map(g => attrs[g.name]).join(' · ');
    return {
      id: prev?.id || `var-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
      label,
      attributes: attrs,
      price: prev ? prev.price : (Number(defaultPrice) || ''),
      compareAtPrice: prev?.compareAtPrice ?? '',
      stock: prev ? prev.stock : 25,
      sku: prev?.sku || '',
      isAvailable: prev ? prev.isAvailable !== false : true
    };
  });
}

/**
 * Strict validation for option groups & combination matrix
 * Blocks duplicate group names, duplicate values, negative values, and missing prices.
 */
export function validateOptionGroupsAndVariants(optionGroups = [], variants = []) {
  const groupNames = new Set();
  for (const g of optionGroups) {
    const name = String(g.name || '').trim().toLowerCase();
    if (!name) return { valid: false, error: 'Option group name cannot be empty.' };
    if (groupNames.has(name)) return { valid: false, error: `Duplicate option group "${g.name}".` };
    groupNames.add(name);

    const vals = new Set();
    for (const v of (g.values || [])) {
      const cleanVal = String(v || '').trim().toLowerCase();
      if (!cleanVal) return { valid: false, error: `Empty value in "${g.name}".` };
      if (vals.has(cleanVal)) return { valid: false, error: `Duplicate value "${v}" in "${g.name}".` };
      vals.add(cleanVal);
    }
  }

  for (const v of variants) {
    if (v.isAvailable !== false) {
      if (v.price === '' || v.price == null || isNaN(Number(v.price))) {
        return { valid: false, error: `Missing price for "${v.label}".` };
      }
    }
    if (Number(v.price) < 0) {
      return { valid: false, error: `Price cannot be negative for "${v.label}".` };
    }
    if (v.compareAtPrice !== '' && v.compareAtPrice != null && Number(v.compareAtPrice) < 0) {
      return { valid: false, error: `Original price cannot be negative for "${v.label}".` };
    }
    if (Number(v.stock) < 0 || isNaN(Number(v.stock))) {
      return { valid: false, error: `Stock cannot be negative for "${v.label}".` };
    }
  }
  return { valid: true };
}
