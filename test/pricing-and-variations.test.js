/**
 * DEVSHREE — PRODUCT VARIATIONS, DYNAMIC PRICING & PAINT STUDIO TEST SUITE
 */
import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';

// Mock localStorage for Node
const mockStorage = new Map();
global.localStorage = {
  getItem: (k) => mockStorage.get(k) || null,
  setItem: (k, v) => mockStorage.set(k, String(v)),
  removeItem: (k) => mockStorage.delete(k),
  clear: () => mockStorage.clear()
};

const pricing = await import('../assets/js/pricing-engine.js');
const cart = await import('../assets/js/cart.js');

describe('--- 1. PRICING ENGINE & SHEET AREA FORMULAS ---', () => {
  it('calculates fixed per_piece and per_pack pricing with GST', () => {
    const res = pricing.calculateConfiguredPrice({
      pricingMethod: 'per_piece',
      unitPrice: 1000,
      quantity: 3,
      gstRate: 18
    });
    assert.strictEqual(res.subtotal, 3000);
    assert.strictEqual(res.gstAmount, 540);
    assert.strictEqual(res.finalTotal, 3540);
  });

  it('calculates per_metre pricing accurately for Electrical/Plumbing', () => {
    const res = pricing.calculateConfiguredPrice({
      pricingMethod: 'per_metre',
      unitPrice: 40,
      multiplier: 90, // 90m wire coil
      quantity: 2,
      gstRate: 18
    });
    assert.strictEqual(res.effectiveUnitPrice, 3600);
    assert.strictEqual(res.subtotal, 7200);
    assert.strictEqual(res.gstAmount, 1296);
    assert.strictEqual(res.finalTotal, 8496);
  });

  it('calculates sheet area (Length_in * Width_in) / 144 and custom_dimensions total', () => {
    // 48" x 24" = 1152 / 144 = 8 sq.ft
    const area = pricing.calculateAreaSqFt(48, 24);
    assert.strictEqual(area, 8);

    const res = pricing.calculateConfiguredPrice({
      pricingMethod: 'custom_dimensions',
      unitPrice: 150, // ₹150 per sq.ft
      lengthIn: 48,
      widthIn: 24,
      quantity: 2,
      gstRate: 18
    });
    assert.strictEqual(res.areaSqFt, 8);
    assert.strictEqual(res.subtotal, 2400); // 8 * 150 * 2
    assert.strictEqual(res.gstAmount, 432);
    assert.strictEqual(res.finalTotal, 2832);
  });

  it('validates custom dimension min/max bounds', () => {
    const prod = { minLengthIn: 12, maxLengthIn: 120, minWidthIn: 12, maxWidthIn: 96 };
    assert.strictEqual(pricing.validateDimensions(prod, 48, 24).valid, true);
    assert.strictEqual(pricing.validateDimensions(prod, 6, 24).valid, false);
    assert.strictEqual(pricing.validateDimensions(prod, 48, 120).valid, false);
  });

  it('calculates Wall Paint price with container + tinting charge + GST', () => {
    const res = pricing.calculateConfiguredPrice({
      pricingMethod: 'paint',
      unitPrice: 2400, // 4L container
      tintingCharge: 120, // tinting per container
      quantity: 2,
      gstRate: 18
    });
    assert.strictEqual(res.baseAmount, 4800);
    assert.strictEqual(res.tintingTotal, 240);
    assert.strictEqual(res.subtotal, 5040);
    assert.strictEqual(res.gstAmount, 907.2);
    assert.strictEqual(res.finalTotal, 5947.2);
  });
});

describe('--- 2. COMPOSITE CART CONFIGURATION KEYS ---', () => {
  it('keeps different variants & paint colours of the same product separate in cart', () => {
    mockStorage.clear();
    const baseProd = { id: 'prod-wire-1', name: 'Polycab FR Wire', price: 1450, brand: 'Polycab' };

    cart.addToCart('prod-wire-1', 1, { ...baseProd, price: 1450 }, { variantId: 'v-15', variantLabel: '1.5 sq.mm - 90m' });
    cart.addToCart('prod-wire-1', 2, { ...baseProd, price: 2250 }, { variantId: 'v-25', variantLabel: '2.5 sq.mm - 90m' });

    const items = cart.getCart();
    assert.strictEqual(items.length, 2, 'Two variants of same product must be distinct cart items');
    assert.strictEqual(cart.getCartCount(), 3);
    assert.strictEqual(cart.formatCartItemSummary(items[0]), '1.5 sq.mm - 90m');
    assert.strictEqual(cart.formatCartItemSummary(items[1]), '2.5 sq.mm - 90m');
  });

  it('keeps two different paint colours/sizes distinct and formats paint summary', () => {
    mockStorage.clear();
    const paintProd = { id: 'prod-paint-1', name: 'Royale Luxury Emulsion', price: 2520, brand: 'Asian Paints' };

    cart.addToCart('prod-paint-1', 1, paintProd, {
      paint: {
        paintProductId: 'pp-1',
        paintType: 'Interior Emulsion',
        brand: 'Asian Paints',
        colorId: 'c-1',
        colorName: 'Morning Glory',
        officialCode: 'L104',
        hexCode: '#F4ECE1',
        containerSize: '4L'
      }
    });
    cart.addToCart('prod-paint-1', 1, { ...paintProd, price: 650 }, {
      paint: {
        paintProductId: 'pp-1',
        paintType: 'Interior Emulsion',
        brand: 'Asian Paints',
        colorId: 'c-2',
        colorName: 'Ivory Coast',
        officialCode: '7821',
        hexCode: '#EFE6D5',
        containerSize: '1L'
      }
    });

    const items = cart.getCart();
    assert.strictEqual(items.length, 2);
    assert.match(cart.formatCartItemSummary(items[0]), /Morning Glory \(L104\).*4L/);
    assert.match(cart.formatCartItemSummary(items[1]), /Ivory Coast \(7821\).*1L/);
  });

  it('bills selected size price accurately and falls back to Original Size & price when no size is chosen', () => {
    mockStorage.clear();
    const sizedProd = {
      id: 'prod-hinge-1',
      name: 'SS Concealed Hinge',
      price: 295, // GST-inclusive MRP
      basePrice: 250,
      sizeUnit: 'inch',
      gstRate: 18,
      brand: 'Devshree',
      variants: [
        { id: 'v-6', label: '6 inch', price: 400, stock: 20, isAvailable: true },
        { id: 'v-8', label: '8 inch', price: 650, stock: 15, isAvailable: true }
      ]
    };

    // 1. Customer does NOT choose any size -> uses Original Size (inch) & ₹250
    cart.addToCart('prod-hinge-1', 1, sizedProd);
    // 2. Customer chooses 8 inch -> uses 8 inch & ₹650 (even if nested config shape passed)
    cart.addToCart('prod-hinge-1', 2, sizedProd, {
      unitPrice: 650,
      configuration: { variantId: 'v-8', variantLabel: '8 inch', size: '8 inch' }
    });

    const items = cart.getCart();
    assert.strictEqual(items.length, 2, 'Original size and selected size must be separate lines');
    assert.strictEqual(items[0].productSnapshot.price, 295);
    assert.strictEqual(items[0].configuration.isDefaultSize, true);
    assert.match(cart.formatCartItemSummary(items[0]), /Original \(inch\)/);
    assert.strictEqual(items[1].productSnapshot.price, 650);
    assert.strictEqual(items[1].configuration.variantLabel, '8 inch');

    const totals = cart.getCartTotals();
    const expectedSubtotal = 295 + (650 * 2); // 1595 (MRP inclusive of GST)
    assert.strictEqual(totals.subtotal, expectedSubtotal);
    assert.strictEqual(totals.total, expectedSubtotal + totals.shipping);
    assert.strictEqual(totals.billTotal, expectedSubtotal + totals.shipping);
    // 18% GST extracted via MRP / 1.18
    const expectedBase = Math.round((expectedSubtotal / 1.18) * 100) / 100;
    assert.strictEqual(totals.priceExclGst, expectedBase);
    assert.strictEqual(totals.gstAmount, Math.round((expectedSubtotal - expectedBase) * 100) / 100);
  });

  it('extracts GST using MRP / 1.18 for 18%, MRP / 1.05 for 5%, and matching divisors for other rates', () => {
    const r18 = pricing.extractGstInclusive(1180, 18);
    assert.strictEqual(r18.divisor, 1.18);
    assert.strictEqual(r18.baseAmount, 1000);
    assert.strictEqual(r18.gstAmount, 180);
    assert.strictEqual(r18.total, 1180);

    const r5 = pricing.extractGstInclusive(1050, 5);
    assert.strictEqual(r5.divisor, 1.05);
    assert.strictEqual(r5.baseAmount, 1000);
    assert.strictEqual(r5.gstAmount, 50);
    assert.strictEqual(r5.total, 1050);

    const r12 = pricing.extractGstInclusive(1120, 12);
    assert.strictEqual(r12.divisor, 1.12);
    assert.strictEqual(r12.baseAmount, 1000);
    assert.strictEqual(r12.gstAmount, 120);

    const r28 = pricing.extractGstInclusive(1280, 28);
    assert.strictEqual(r28.divisor, 1.28);
    assert.strictEqual(r28.baseAmount, 1000);
    assert.strictEqual(r28.gstAmount, 280);

    const r0 = pricing.extractGstInclusive(500, 0);
    assert.strictEqual(r0.baseAmount, 500);
    assert.strictEqual(r0.gstAmount, 0);
  });
});

describe('--- 3. SCHEMA, PDP & ADMIN INTEGRATION CONTRACTS ---', () => {
  it('contains idempotent SQL migration with all required tables & RLS', () => {
    const sql = fs.readFileSync(path.resolve('supabase/migrations/002_variations_and_paint_system.sql'), 'utf8');
    [
      'product_images',
      'product_attributes',
      'product_attribute_values',
      'product_variants',
      'paint_types',
      'paint_brands',
      'paint_products',
      'paint_colors',
      'paint_sizes',
      'cart_items',
      'ENABLE ROW LEVEL SECURITY'
    ].forEach(token => assert.ok(sql.includes(token), `SQL must include ${token}`));
  });

  it('includes PDP gallery & configurator mount in product.html', () => {
    const pdpHtml = fs.readFileSync(path.resolve('product.html'), 'utf8');
    assert.match(pdpHtml, /id="pdp-gallery-thumbs"/);
    assert.match(pdpHtml, /id="pdp-configurator-mount"/);
  });

  it('includes Admin Variation Builder and inline category-triggered Paint Studio in admin.html', () => {
    const adminHtml = fs.readFileSync(path.resolve('admin.html'), 'utf8');
    assert.match(adminHtml, /id="prod-pricing-method"/);
    assert.match(adminHtml, /id="btn-add-option-group"/);
    assert.match(adminHtml, /id="btn-bulk-apply-prices"/);
    assert.match(adminHtml, /id="btn-add-product-variant"/);
    assert.ok(!adminHtml.includes('id="nav-paint-studio"'), 'Paint Studio sidebar nav must be removed from admin.html');
    assert.ok(!adminHtml.includes('id="view-paint-studio"'), 'Paint Studio view panel must be removed from admin.html');
    assert.match(adminHtml, /id="admin-inline-paint-studio"/);
    assert.match(adminHtml, /id="ips-type-select"/);
    assert.match(adminHtml, /id="ips-brand-select"/);
    assert.match(adminHtml, /id="btn-ips-add-custom-size"/);
  });
});

describe('--- 4. OPTION GROUPS & COMBINATION GENERATOR + VALIDATION ---', () => {
  it('auto-generates Cartesian combinations for 2 and 3 option groups while preserving existing prices', () => {
    const groups2 = [
      { name: 'Thickness', values: ['6mm', '9mm', '12mm', '16mm', '18mm', '25mm'] },
      { name: 'Size', values: ['8ftx4ft', '7ftx4ft'] }
    ];
    const existing = [
      { id: 'v1', attributes: { Thickness: '18mm', Size: '7ftx4ft' }, price: 2150, compareAtPrice: 2600, stock: 12, sku: 'PLY-18-74', isAvailable: true }
    ];
    const combos = pricing.generateCombinationsFromGroups(groups2, existing, 1000);
    assert.strictEqual(combos.length, 12);
    const preserved = combos.find(c => c.attributes.Thickness === '18mm' && c.attributes.Size === '7ftx4ft');
    assert.strictEqual(preserved.price, 2150);
    assert.strictEqual(preserved.sku, 'PLY-18-74');

    const groups3 = [...groups2, { name: 'Calibrated', values: ['Yes', 'No'] }];
    const combos3 = pricing.generateCombinationsFromGroups(groups3, [], 1500);
    assert.strictEqual(combos3.length, 24);
  });

  it('blocks duplicate groups, duplicate values, negative values, and missing prices', () => {
    assert.strictEqual(
      pricing.validateOptionGroupsAndVariants([{ name: 'Size', values: ['A'] }, { name: 'size', values: ['B'] }], []).valid,
      false
    );
    assert.strictEqual(
      pricing.validateOptionGroupsAndVariants([{ name: 'Size', values: ['8ftx4ft', '8ftx4ft'] }], []).valid,
      false
    );
    assert.strictEqual(
      pricing.validateOptionGroupsAndVariants([], [{ label: '18mm', price: -50, stock: 10, isAvailable: true }]).valid,
      false
    );
    assert.strictEqual(
      pricing.validateOptionGroupsAndVariants([], [{ label: '18mm', price: '', stock: 10, isAvailable: true }]).valid,
      false
    );
    assert.strictEqual(
      pricing.validateOptionGroupsAndVariants([{ name: 'Size', values: ['8ftx4ft'] }], [{ label: '8ftx4ft', price: 1200, stock: 5, isAvailable: true }]).valid,
      true
    );
  });
});
