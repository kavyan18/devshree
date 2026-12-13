/**
 * DEVSHREE — KYZO-INSPIRED PRODUCT CONFIGURATOR & 7-STEP WALL PAINT STUDIO
 * Handles:
 *  - Multi-image product gallery
 *  - Category-wise variant & specification cards (Electrical, Plumbing, Hardware, Sheet/Lamination)
 *  - Custom dimension inputs ((Length_in * Width_in) / 144)
 *  - Dedicated 7-Step Wall Paint Customization System (Type -> Brand -> Product -> Official Colour -> Litre -> Qty -> Live GST)
 */

import { formatINR, escapeHTML, showToast } from './utils.js';
import {
  calculateConfiguredPrice,
  calculateAreaSqFt,
  validateDimensions
} from './pricing-engine.js';
import {
  fetchPaintTypes,
  fetchPaintBrands,
  fetchPaintProducts,
  searchPaintColors
} from './products.js';

/**
 * Initialize image gallery thumbnails on PDP
 * @param {Array<{imageUrl: string, altText?: string}>} images
 */
export function renderProductGallery(images = []) {
  const mainImg = document.getElementById('pdp-image');
  const thumbsWrap = document.getElementById('pdp-gallery-thumbs');
  if (!mainImg || !thumbsWrap) return;

  const validImages = (images || []).filter(i => i && i.imageUrl);
  if (validImages.length <= 1) {
    thumbsWrap.style.display = 'none';
    thumbsWrap.innerHTML = '';
    return;
  }

  thumbsWrap.style.display = 'flex';
  thumbsWrap.innerHTML = validImages.map((img, idx) => `
    <button type="button" class="pdp-gallery-thumb ${idx === 0 ? 'active' : ''}" data-img-src="${escapeHTML(img.imageUrl)}" aria-label="View product image ${idx + 1}">
      <img src="${escapeHTML(img.imageUrl)}" alt="${escapeHTML(img.altText || 'Product thumbnail')}" loading="lazy" />
    </button>
  `).join('');

  thumbsWrap.querySelectorAll('.pdp-gallery-thumb').forEach(btn => {
    btn.addEventListener('click', () => {
      thumbsWrap.querySelectorAll('.pdp-gallery-thumb').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      mainImg.src = btn.dataset.imgSrc;
    });
  });
}

/**
 * Initialize the Product Configurator on PDP
 * @param {Object} product - Enriched product with `variants`, `images`, `pricingMethod`, `configType`
 * @param {Object} options
 * @param {Function} options.onPriceChange - Called whenever price/GST/configuration updates
 * @returns {{ getSelection: Function }}
 */
export function initProductConfigurator(product, { onPriceChange } = {}) {
  const mount = document.getElementById('pdp-configurator-mount');
  const qtyInput = document.getElementById('pdp-qty-input');

  const isPaintCategory =
    product.configType === 'paint' ||
    product.categoryId === 'cat-paints';

  const state = {
    selectedVariant: Array.isArray(product.variants) && product.variants.length > 0 ? product.variants[0] : null,
    lengthIn: product.minLengthIn || 48,
    widthIn: product.minWidthIn || 24,
    multiplier: 1,
    quantity: Math.max(1, parseInt(qtyInput?.value, 10) || 1),
    // Paint Studio 7-step state
    paintTypes: [],
    paintBrands: [],
    paintProducts: [],
    paintColors: [],
    selectedPaintType: null,
    selectedPaintBrand: null,
    selectedPaintProduct: null,
    selectedPaintColor: null,
    selectedPaintSize: null,
    colorSearchQuery: ''
  };

  function getCalculation() {
    if (isPaintCategory && state.selectedPaintProduct && state.selectedPaintSize) {
      const calc = calculateConfiguredPrice({
        pricingMethod: 'paint',
        unitPrice: Number(state.selectedPaintSize.price) || 0,
        quantity: state.quantity,
        gstRate: Number(state.selectedPaintProduct.gst_rate ?? product.gstRate ?? 18),
        tintingCharge: Number(state.selectedPaintColor?.tinting_charge || 0)
      });
      return {
        isValid: true,
        calc,
        unitPrice: calc.effectiveUnitPrice,
        sku: state.selectedPaintProduct.id,
        configuration: {
          paint: {
            paintProductId: state.selectedPaintProduct.id,
            paintProductName: state.selectedPaintProduct.name,
            paintType: state.selectedPaintType?.name || '',
            brand: state.selectedPaintBrand?.name || '',
            colorId: state.selectedPaintColor?.id || null,
            colorName: state.selectedPaintColor?.color_name || 'Base White (No Tint)',
            officialCode: state.selectedPaintColor?.official_code || 'BASE',
            hexCode: state.selectedPaintColor?.hex_code || '#FFFFFF',
            tintingCharge: Number(state.selectedPaintColor?.tinting_charge || 0),
            containerSize: state.selectedPaintSize.size_label,
            litres: Number(state.selectedPaintSize.litres)
          }
        }
      };
    }

    const method = product.pricingMethod || 'per_piece';
    const v = state.selectedVariant;
    const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
    const baseUnit = v ? Number(v.price) : Number(product.price || 0);
    const gstRate = Number(product.gstRate ?? 18);

    if (needsVariantMatchFailed()) {
      return {
        isValid: false,
        validationError: 'This combination is not available.',
        isSoldOut: true,
        calc: calculateConfiguredPrice({ pricingMethod: method, unitPrice: 0, quantity: state.quantity, gstRate }),
        unitPrice: 0,
        compareAtPrice: null,
        stock: 0,
        sku: product.sku,
        configuration: null
      };
    }

    function needsVariantMatchFailed() {
      return hasVariants && !v;
    }

    if (method === 'custom_dimensions') {
      const dimCheck = validateDimensions(product, state.lengthIn, state.widthIn);
      const calc = calculateConfiguredPrice({
        pricingMethod: 'custom_dimensions',
        unitPrice: baseUnit,
        quantity: state.quantity,
        gstRate,
        lengthIn: state.lengthIn,
        widthIn: state.widthIn
      });
      return {
        isValid: dimCheck.valid,
        validationError: dimCheck.error,
        calc,
        unitPrice: calc.effectiveUnitPrice,
        sku: v?.sku || product.sku,
        configuration: {
          variantId: v?.id || null,
          variantLabel: v?.label || null,
          size: v?.label || `${state.lengthIn}" × ${state.widthIn}"`,
          dimensions: {
            lengthIn: state.lengthIn,
            widthIn: state.widthIn,
            areaSqFt: calc.areaSqFt
          },
          attributes: v?.attributes || {}
        }
      };
    }

    const calc = calculateConfiguredPrice({
      pricingMethod: method,
      unitPrice: baseUnit,
      quantity: state.quantity,
      gstRate,
      priceIncludesGst: method === 'per_piece' && !v,
      multiplier: state.multiplier
    });

    const variantSoldOut = v ? (v.isAvailable === false || Number(v.stock || 0) <= 0) : false;

    return {
      isValid: v ? !variantSoldOut : true,
      isSoldOut: variantSoldOut,
      validationError: variantSoldOut ? 'Selected option is out of stock or unavailable.' : null,
      calc,
      unitPrice: v ? calc.effectiveUnitPrice : Number(product.price || 0),
      compareAtPrice: v ? (v.compareAtPrice || null) : (product.compareAtPrice || null),
      stock: v ? Number(v.stock || 0) : Number(product.stock || 0),
      sku: v?.sku || product.sku,
      configuration: v ? {
        variantId: v.id,
        variantLabel: v.label,
        size: v.label,
        attributes: v.attributes || {},
        dimensions: v.dimensions || null
      } : null
    };
  }

  function syncPriceUI() {
    const res = getCalculation();
    const { calc } = res;

    const priceEl = document.getElementById('pdp-price');
    const mrpEl = document.getElementById('pdp-mrp');
    const discBadgeEl = document.getElementById('pdp-discount-badge');
    const savingsEl = document.getElementById('pdp-savings-line');
    const stockEl = document.getElementById('pdp-stock-status');
    const baseEl = document.getElementById('pdp-base-price');
    const gstEl = document.getElementById('pdp-gst-amount');
    const finalEl = document.getElementById('pdp-final-price');
    const skuEl = document.getElementById('pdp-sku');
    const addBtn = document.getElementById('pdp-btn-add-cart');
    const buyBtn = document.getElementById('pdp-btn-buy-now');

    if (priceEl) priceEl.textContent = formatINR(calc.finalTotal);
    if (baseEl) baseEl.textContent = formatINR(calc.subtotal);
    if (gstEl) gstEl.textContent = formatINR(calc.gstAmount);
    if (finalEl) finalEl.textContent = formatINR(calc.finalTotal);
    if (skuEl && res.sku) skuEl.textContent = `SKU: ${res.sku}`;

    // Instant Crossed-Out Original Price (MRP), Savings Line & Discount Badge update
    const compareUnit = res.compareAtPrice ? Number(res.compareAtPrice) * state.quantity : null;
    if (mrpEl) {
      if (compareUnit && compareUnit > calc.finalTotal) {
        mrpEl.textContent = formatINR(compareUnit);
        mrpEl.style.display = 'inline';
      } else {
        mrpEl.textContent = '';
        mrpEl.style.display = 'none';
      }
    }
    if (savingsEl) {
      if (compareUnit && compareUnit > calc.finalTotal) {
        const savedAmt = compareUnit - calc.finalTotal;
        const pct = Math.round((savedAmt / compareUnit) * 100);
        savingsEl.textContent = `You save ${formatINR(savedAmt)} (${pct}% off MRP)`;
        savingsEl.style.display = 'block';
      } else {
        savingsEl.textContent = '';
        savingsEl.style.display = 'none';
      }
    }
    if (discBadgeEl) {
      if (compareUnit && compareUnit > calc.finalTotal) {
        const pct = Math.round(((compareUnit - calc.finalTotal) / compareUnit) * 100);
        discBadgeEl.textContent = `${pct}% OFF`;
        discBadgeEl.style.display = 'inline-block';
      } else {
        discBadgeEl.style.display = 'none';
      }
    }

    // Instant Stock Status & Add-to-Cart Blocking for Variant Products
    const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
    if (stockEl && hasVariants) {
      stockEl.style.display = 'inline-flex';
      if (res.isSoldOut || !res.isValid) {
        stockEl.className = 'pdp-stock-pill out';
        stockEl.textContent = '✕ Out of Stock';
      } else if (res.stock <= 5) {
        stockEl.className = 'pdp-stock-pill low';
        stockEl.textContent = `● Low Stock (${res.stock} left)`;
      } else {
        stockEl.className = 'pdp-stock-pill in';
        stockEl.textContent = `✓ In Stock (${res.stock})`;
      }
    } else if (stockEl) {
      stockEl.style.display = 'none';
    }

    if (addBtn) {
      if (hasVariants && (res.isSoldOut || !res.isValid)) {
        addBtn.disabled = true;
        addBtn.textContent = 'Out of Stock';
      } else {
        addBtn.disabled = false;
        addBtn.textContent = 'Add to Cart';
      }
    }
    if (buyBtn) {
      if (hasVariants && (res.isSoldOut || !res.isValid)) {
        buyBtn.disabled = true;
      } else {
        buyBtn.disabled = false;
      }
    }

    // Update Bulk Tier Table dynamically
    const t1 = document.getElementById('tier-1-price');
    const t2 = document.getElementById('tier-2-price');
    const t3 = document.getElementById('tier-3-price');
    if (t1 && calc.effectiveUnitPrice > 0) t1.textContent = `${formatINR(calc.effectiveUnitPrice)} / unit`;
    if (t2 && calc.effectiveUnitPrice > 0) t2.textContent = `${formatINR(calc.effectiveUnitPrice * 0.95)} / unit`;
    if (t3 && calc.effectiveUnitPrice > 0) t3.textContent = `${formatINR(calc.effectiveUnitPrice * 0.90)} / unit`;

    if (onPriceChange) onPriceChange(res);
  }

  // Bind quantity changes so live total updates immediately
  const bindQtyWatch = () => {
    const syncQty = () => {
      state.quantity = Math.max(1, parseInt(qtyInput?.value, 10) || 1);
      syncPriceUI();
    };
    document.getElementById('pdp-qty-minus')?.addEventListener('click', () => setTimeout(syncQty, 0));
    document.getElementById('pdp-qty-plus')?.addEventListener('click', () => setTimeout(syncQty, 0));
    qtyInput?.addEventListener('input', syncQty);
  };
  bindQtyWatch();

  if (!mount) {
    syncPriceUI();
    return { getSelection: getCalculation };
  }

  // ==========================================================================
  // RENDER PAINT STUDIO (7-STEP FLOW)
  // ==========================================================================
  if (isPaintCategory) {
    renderPaintStudio();
  } else {
    renderStandardOrCustomConfigurator();
  }

  async function renderPaintStudio() {
    mount.innerHTML = `
      <div class="pdp-config-section paint-studio-box">
        <div class="pdp-config-header">
          <span class="pdp-config-badge">PAINT CUSTOMIZATION STUDIO</span>
          <span class="pdp-config-hint">Follow Steps 1–7 for exact shade &amp; pack pricing</span>
        </div>

        <div class="paint-step-block">
          <label class="pdp-config-label">Step 1: Select Paint Type</label>
          <div class="pdp-option-cards" id="paint-step1-types">Loading paint types...</div>
        </div>

        <div class="paint-step-block" id="paint-step2-wrap" style="display:none;">
          <label class="pdp-config-label">Step 2: Select Paint Company / Brand</label>
          <div class="pdp-option-cards" id="paint-step2-brands"></div>
        </div>

        <div class="paint-step-block" id="paint-step3-wrap" style="display:none;">
          <label class="pdp-config-label">Step 3: Select Paint Product</label>
          <div class="paint-products-grid" id="paint-step3-products"></div>
        </div>

        <div class="paint-step-block" id="paint-step4-wrap" style="display:none;">
          <label class="pdp-config-label">Step 4: Colour Selection (Official Codes Only)</label>
          <div class="paint-color-toolbar">
            <input type="text" id="paint-color-search" class="pdp-dim-input" placeholder="Search by colour name or official code (e.g. L104, Ivory)..." />
            <button type="button" class="btn btn-outline btn-sm" id="paint-color-lookup-btn">Find Code</button>
          </div>
          <div class="paint-preview-bar" id="paint-selected-preview" style="display:none;"></div>
          <div class="paint-swatch-grid" id="paint-step4-swatches"></div>
        </div>

        <div class="paint-step-block" id="paint-step5-wrap" style="display:none;">
          <label class="pdp-config-label">Step 5: Select Container Size (Litres)</label>
          <div class="pdp-option-cards" id="paint-step5-sizes"></div>
        </div>

        <div class="paint-step-block" id="paint-step7-wrap" style="display:none;">
          <div class="paint-summary-callout" id="paint-step7-summary"></div>
        </div>
      </div>
    `;

    state.paintTypes = await fetchPaintTypes();
    const typesEl = document.getElementById('paint-step1-types');
    if (typesEl) {
      typesEl.innerHTML = state.paintTypes.map(pt => `
        <button type="button" class="pdp-option-card" data-paint-type-id="${escapeHTML(pt.id)}">
          <span class="opt-title">${escapeHTML(pt.name)}</span>
        </button>
      `).join('');

      typesEl.querySelectorAll('[data-paint-type-id]').forEach(btn => {
        btn.addEventListener('click', async () => {
          typesEl.querySelectorAll('.pdp-option-card').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          state.selectedPaintType = state.paintTypes.find(t => String(t.id) === btn.dataset.paintTypeId);
          state.selectedPaintBrand = null;
          state.selectedPaintProduct = null;
          state.selectedPaintColor = null;
          state.selectedPaintSize = null;
          await loadStep2Brands();
        });
      });
    }
    syncPriceUI();
  }

  async function loadStep2Brands() {
    const wrap = document.getElementById('paint-step2-wrap');
    const brandsEl = document.getElementById('paint-step2-brands');
    if (!wrap || !brandsEl || !state.selectedPaintType) return;

    wrap.style.display = 'block';
    brandsEl.innerHTML = '<span class="pdp-loading-inline">Loading compatible brands...</span>';
    document.getElementById('paint-step3-wrap').style.display = 'none';
    document.getElementById('paint-step4-wrap').style.display = 'none';
    document.getElementById('paint-step5-wrap').style.display = 'none';

    state.paintBrands = await fetchPaintBrands(state.selectedPaintType.id);
    brandsEl.innerHTML = state.paintBrands.map(b => `
      <button type="button" class="pdp-option-card" data-paint-brand-id="${escapeHTML(b.id)}">
        <span class="opt-title">${escapeHTML(b.name)}</span>
      </button>
    `).join('');

    brandsEl.querySelectorAll('[data-paint-brand-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        brandsEl.querySelectorAll('.pdp-option-card').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.selectedPaintBrand = state.paintBrands.find(b => String(b.id) === btn.dataset.paintBrandId);
        await loadStep3Products();
      });
    });
  }

  async function loadStep3Products() {
    const wrap = document.getElementById('paint-step3-wrap');
    const prodsEl = document.getElementById('paint-step3-products');
    if (!wrap || !prodsEl || !state.selectedPaintType || !state.selectedPaintBrand) return;

    wrap.style.display = 'block';
    prodsEl.innerHTML = '<span class="pdp-loading-inline">Loading compatible paint products...</span>';

    state.paintProducts = await fetchPaintProducts(state.selectedPaintType.id, state.selectedPaintBrand.id);
    if (state.paintProducts.length === 0) {
      prodsEl.innerHTML = `<div class="pdp-empty-note">No products configured yet for ${escapeHTML(state.selectedPaintBrand.name)} in ${escapeHTML(state.selectedPaintType.name)}. Add them in Admin → Paint Studio.</div>`;
      return;
    }

    prodsEl.innerHTML = state.paintProducts.map(pp => {
      const sizes = Array.isArray(pp.paint_sizes) ? pp.paint_sizes : [];
      const minPrice = sizes.length > 0 ? Math.min(...sizes.map(s => Number(s.price) || 0)) : 0;
      return `
        <button type="button" class="pdp-option-card paint-product-card" data-paint-prod-id="${escapeHTML(pp.id)}">
          ${pp.image_url ? `<img src="${escapeHTML(pp.image_url)}" alt="${escapeHTML(pp.name)}" class="paint-prod-thumb" loading="lazy" />` : ''}
          <div class="paint-prod-info">
            <span class="opt-title">${escapeHTML(pp.name)}</span>
            <span class="opt-sub">Finish: ${escapeHTML(pp.finish || 'Matte')}${pp.coverage_sqft ? ` • ${escapeHTML(pp.coverage_sqft)}` : ''}</span>
            ${minPrice > 0 ? `<span class="opt-price">From ${formatINR(minPrice)}</span>` : ''}
          </div>
        </button>
      `;
    }).join('');

    prodsEl.querySelectorAll('[data-paint-prod-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        prodsEl.querySelectorAll('.pdp-option-card').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.selectedPaintProduct = state.paintProducts.find(p => String(p.id) === btn.dataset.paintProdId);
        await loadStep4And5();
      });
    });
  }

  async function loadStep4And5() {
    const step4 = document.getElementById('paint-step4-wrap');
    const step5 = document.getElementById('paint-step5-wrap');
    const step7 = document.getElementById('paint-step7-wrap');
    if (!step4 || !step5 || !state.selectedPaintProduct) return;

    step4.style.display = 'block';
    step5.style.display = 'block';
    if (step7) step7.style.display = 'block';

    // Step 5: Container Sizes
    const sizesEl = document.getElementById('paint-step5-sizes');
    const sizes = (state.selectedPaintProduct.paint_sizes || [])
      .filter(s => s.is_available !== false)
      .sort((a, b) => Number(a.litres) - Number(b.litres));

    if (sizes.length > 0) {
      state.selectedPaintSize = sizes[0];
      sizesEl.innerHTML = sizes.map((s, idx) => `
        <button type="button" class="pdp-option-card ${idx === 0 ? 'active' : ''}" data-paint-size-id="${escapeHTML(s.id)}">
          <span class="opt-title">${escapeHTML(s.size_label)}</span>
          <span class="opt-price">${formatINR(Number(s.price))}</span>
        </button>
      `).join('');

      sizesEl.querySelectorAll('[data-paint-size-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          sizesEl.querySelectorAll('.pdp-option-card').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          state.selectedPaintSize = sizes.find(s => String(s.id) === btn.dataset.paintSizeId);
          updatePaintSummary();
          syncPriceUI();
        });
      });
    } else {
      sizesEl.innerHTML = `<div class="pdp-empty-note">No container sizes configured for this product.</div>`;
    }

    // Step 4: Colour Swatches (Paginated search)
    const searchInput = document.getElementById('paint-color-search');
    const lookupBtn = document.getElementById('paint-color-lookup-btn');

    const runColorSearch = async (autoSelectExact = false) => {
      const q = (searchInput?.value || '').trim();
      const swatchesEl = document.getElementById('paint-step4-swatches');
      swatchesEl.innerHTML = '<span class="pdp-loading-inline">Searching official colours...</span>';
      state.paintColors = await searchPaintColors(state.selectedPaintBrand.id, q, 40);

      if (state.paintColors.length === 0) {
        swatchesEl.innerHTML = `<div class="pdp-empty-note">Official colour code "${escapeHTML(q)}" not found in database for ${escapeHTML(state.selectedPaintBrand.name)}.</div>`;
        return;
      }

      if (autoSelectExact && q) {
        const exact = state.paintColors.find(c => String(c.official_code).toLowerCase() === q.toLowerCase());
        if (exact) {
          state.selectedPaintColor = exact;
          renderSelectedColorPreview();
          updatePaintSummary();
          syncPriceUI();
        }
      }

      swatchesEl.innerHTML = state.paintColors.map(c => `
        <button type="button" class="paint-swatch-item ${state.selectedPaintColor?.id === c.id ? 'active' : ''}" data-color-id="${escapeHTML(c.id)}" title="${escapeHTML(c.color_name)} (${escapeHTML(c.official_code)})">
          <span class="swatch-chip" style="background:${escapeHTML(c.hex_code)};"></span>
          <span class="swatch-meta">
            <strong class="swatch-name">${escapeHTML(c.color_name)}</strong>
            <span class="swatch-code">${escapeHTML(c.official_code)}</span>
          </span>
        </button>
      `).join('');

      swatchesEl.querySelectorAll('[data-color-id]').forEach(btn => {
        btn.addEventListener('click', () => {
          swatchesEl.querySelectorAll('.paint-swatch-item').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          state.selectedPaintColor = state.paintColors.find(c => String(c.id) === btn.dataset.colorId);
          renderSelectedColorPreview();
          updatePaintSummary();
          syncPriceUI();
        });
      });
    };

    lookupBtn?.addEventListener('click', () => runColorSearch(true));
    searchInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runColorSearch(true);
      }
    });
    searchInput?.addEventListener('input', () => {
      clearTimeout(searchInput._timer);
      searchInput._timer = setTimeout(() => runColorSearch(false), 250);
    });

    await runColorSearch();
    updatePaintSummary();
    syncPriceUI();
  }

  function renderSelectedColorPreview() {
    const previewEl = document.getElementById('paint-selected-preview');
    if (!previewEl) return;
    if (!state.selectedPaintColor) {
      previewEl.style.display = 'none';
      return;
    }
    const c = state.selectedPaintColor;
    previewEl.style.display = 'flex';
    previewEl.innerHTML = `
      <span class="preview-swatch-lg" style="background:${escapeHTML(c.hex_code)};"></span>
      <div>
        <strong>${escapeHTML(c.color_name)}</strong>
        <div style="font-size:0.8rem;color:var(--color-text-secondary);">
          Official Code: <code>${escapeHTML(c.official_code)}</code>
          ${Number(c.tinting_charge) > 0 ? ` • Tinting Charge: ${formatINR(Number(c.tinting_charge))}/can` : ' • Zero extra tinting fee'}
        </div>
      </div>
    `;
  }

  function updatePaintSummary() {
    const sumEl = document.getElementById('paint-step7-summary');
    if (!sumEl) return;
    const res = getCalculation();
    const c = res.calc;
    sumEl.innerHTML = `
      <div><strong>Step 7 — Live Paint Calculation:</strong></div>
      <div style="font-size:0.84rem;margin-top:4px;color:var(--color-text-secondary);">
        Container (${escapeHTML(state.selectedPaintSize?.size_label || '-')}): ${formatINR(c.baseAmount)}
        ${c.tintingTotal > 0 ? ` + Tinting: ${formatINR(c.tintingTotal)}` : ''}
        + GST (${c.gstRate}%): ${formatINR(c.gstAmount)}
        = <strong style="color:var(--color-text-primary);">${formatINR(c.finalTotal)}</strong>
      </div>
    `;
  }

  // ==========================================================================
  // RENDER STANDARD / ELECTRICAL / PLUMBING / HARDWARE / SHEET CONFIGURATOR
  // ==========================================================================
  function renderStandardOrCustomConfigurator() {
    const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
    const needsDimensions = product.pricingMethod === 'custom_dimensions' || product.pricingMethod === 'per_sqft';
    const needsMultiplier = ['per_metre', 'per_litre', 'per_kg'].includes(product.pricingMethod);

    if (!hasVariants && !needsDimensions && !needsMultiplier) {
      const catLabel = (product.configType && product.configType !== 'standard')
        ? product.configType.toUpperCase()
        : (product.categoryId || 'STANDARD').replace('cat-', '').toUpperCase();
      mount.innerHTML = `
        <div class="pdp-config-section">
          <div class="pdp-config-header">
            <span class="pdp-config-badge">${escapeHTML(catLabel)} CONFIGURATION</span>
            <span class="pdp-config-hint">${escapeHTML((product.unitLabel || 'piece').toUpperCase())} PRICING</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:0.65rem;font-size:0.82rem;color:#475569;">
            <span style="background:#FFFFFF;border:1px solid #DDD6CB;border-radius:6px;padding:4px 10px;">
              Pricing Mode: <strong>${escapeHTML((product.pricingMethod || 'per_piece').replace(/_/g, ' '))}</strong>
            </span>
            <span style="background:#FFFFFF;border:1px solid #DDD6CB;border-radius:6px;padding:4px 10px;">
              GST Rate: <strong>${Number(product.gstRate ?? 18)}%</strong>
            </span>
            <span style="background:#FFFFFF;border:1px solid #DDD6CB;border-radius:6px;padding:4px 10px;">
              Brand: <strong>${escapeHTML(product.brand || 'Devshree')}</strong>
            </span>
          </div>
        </div>
      `;
      syncPriceUI();
      return;
    }

    // Build ordered option groups from product.optionGroups or variant attributes (1-3 groups, or none)
    const attrGroups = {};
    if (Array.isArray(product.optionGroups) && product.optionGroups.length > 0) {
      product.optionGroups.forEach(g => {
        if (g.name && Array.isArray(g.values) && g.values.length > 0) {
          attrGroups[g.name] = new Set(g.values.map(String));
        }
      });
    } else if (hasVariants) {
      product.variants.forEach(v => {
        if (v.attributes && typeof v.attributes === 'object') {
          Object.entries(v.attributes).forEach(([k, val]) => {
            if (!val) return;
            if (!attrGroups[k]) attrGroups[k] = new Set();
            attrGroups[k].add(String(val));
          });
        }
      });
    }
    const attrKeys = Object.keys(attrGroups);
    const selectedAttrs = state.selectedVariant?.attributes ? { ...state.selectedVariant.attributes } : {};

    const isOptionValueSoldOut = (groupKey, val) => {
      if (!hasVariants) return false;
      const matching = product.variants.filter(v =>
        v.attributes && String(v.attributes[groupKey] || '') === String(val)
      );
      if (matching.length === 0) return true;
      return matching.every(v => v.isAvailable === false || Number(v.stock || 0) <= 0);
    };

    let html = `<div class="pdp-config-section">`;
    html += `
      <div class="pdp-config-header">
        <span class="pdp-config-badge">SELECT OPTIONS</span>
        <span class="pdp-config-hint">${hasVariants ? `${product.variants.length} combinations` : escapeHTML((product.unitLabel || 'unit').toUpperCase())}</span>
      </div>
    `;

    if (attrKeys.length > 0) {
      attrKeys.forEach(key => {
        const values = Array.from(attrGroups[key]);
        html += `
          <div class="config-block" style="margin-bottom:0.85rem;">
            <label class="pdp-config-label">${escapeHTML(key)}</label>
            <div class="pdp-option-cards" data-attr-group="${escapeHTML(key)}">
              ${values.map(val => {
                const soldOut = isOptionValueSoldOut(key, val);
                return `
                  <button type="button" class="pdp-option-card ${String(selectedAttrs[key] || '') === val ? 'active' : ''} ${soldOut ? 'sold-out' : ''}" data-attr-key="${escapeHTML(key)}" data-attr-val="${escapeHTML(val)}">
                    <span class="opt-title">${escapeHTML(val)}</span>
                    ${soldOut ? `<span class="opt-sub" style="color:#DC2626;font-size:0.68rem;">Sold Out</span>` : ''}
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        `;
      });
    }

    // Only show flat variant cards if product has NO option groups (e.g. single-level size list)
    if (hasVariants && attrKeys.length === 0) {
      html += `
        <div class="config-block">
          <label class="pdp-config-label">Select Size</label>
          <div class="pdp-option-cards" id="pdp-variant-cards">
            ${product.variants.map(v => {
              const soldOut = v.isAvailable === false || Number(v.stock || 0) <= 0;
              return `
                <button type="button" class="pdp-option-card ${state.selectedVariant?.id === v.id ? 'active' : ''} ${soldOut ? 'sold-out' : ''}" data-variant-id="${escapeHTML(v.id)}">
                  <span class="opt-title">${escapeHTML(v.label)}</span>
                  <span class="opt-price">${soldOut ? 'Out of Stock' : formatINR(v.price)}</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }

    if (needsMultiplier && !hasVariants) {
      const unitWord = product.pricingMethod === 'per_metre' ? 'Metres' : product.pricingMethod === 'per_litre' ? 'Litres' : 'Kilograms (kg)';
      html += `
        <div class="config-block" style="margin-top:0.85rem;">
          <label class="pdp-config-label" for="pdp-unit-multiplier">Enter Required ${unitWord}</label>
          <div style="display:flex;align-items:center;gap:0.75rem;">
            <input type="number" id="pdp-unit-multiplier" class="pdp-dim-input" style="max-width:160px;" value="${state.multiplier}" min="0.5" step="0.5" />
            <span style="font-size:0.82rem;color:#64748B;">Rate: <strong>${formatINR(product.price)}</strong> / ${escapeHTML(product.unitLabel || unitWord)}</span>
          </div>
        </div>
      `;
    }

    if (needsDimensions) {
      const area = calculateAreaSqFt(state.lengthIn, state.widthIn);
      html += `
        <div class="config-block" style="margin-top:1rem;">
          <label class="pdp-config-label">Enter Custom Dimensions (Inches)</label>
          <div class="pdp-dim-grid">
            <div>
              <label for="pdp-dim-length" class="pdp-dim-sublabel">Length (inches)</label>
              <input type="number" id="pdp-dim-length" class="pdp-dim-input" value="${state.lengthIn}" min="${product.minLengthIn || 1}" max="${product.maxLengthIn || 500}" step="0.5" />
            </div>
            <div>
              <label for="pdp-dim-width" class="pdp-dim-sublabel">Width (inches)</label>
              <input type="number" id="pdp-dim-width" class="pdp-dim-input" value="${state.widthIn}" min="${product.minWidthIn || 1}" max="${product.maxWidthIn || 500}" step="0.5" />
            </div>
            <div class="pdp-dim-area-box">
              <span>Calculated Area</span>
              <strong id="pdp-dim-area-val">${area} sq.ft</strong>
            </div>
          </div>
          <div id="pdp-dim-error" style="color:#DC2626;font-size:0.8rem;margin-top:4px;display:none;"></div>
        </div>
      `;
    }

    html += `</div>`;
    mount.innerHTML = html;

    // Bind attribute pill selection (resolves matching variant)
    mount.querySelectorAll('[data-attr-key]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.attrKey;
        const val = btn.dataset.attrVal;
        selectedAttrs[key] = val;

        const groupEl = btn.closest('[data-attr-group]');
        groupEl?.querySelectorAll('.pdp-option-card').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        // Find exact matching variant for ALL selected option groups (may be null if combination removed/doesn't exist)
        const exactMatch = product.variants.find(v =>
          attrKeys.every(ak => !selectedAttrs[ak] || (v.attributes && String(v.attributes[ak] || '') === String(selectedAttrs[ak])))
        );
        state.selectedVariant = exactMatch || null;
        syncPriceUI();
      });
    });

    // Bind variant selection cards
    mount.querySelectorAll('[data-variant-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        mount.querySelectorAll('[data-variant-id]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.selectedVariant = product.variants.find(v => String(v.id) === btn.dataset.variantId);
        if (state.selectedVariant?.attributes) {
          Object.entries(state.selectedVariant.attributes).forEach(([ak, av]) => {
            selectedAttrs[ak] = av;
            const grp = mount.querySelector(`[data-attr-group="${CSS.escape(ak)}"]`);
            grp?.querySelectorAll('.pdp-option-card').forEach(ab => {
              ab.classList.toggle('active', ab.dataset.attrVal === String(av));
            });
          });
        }
        syncPriceUI();
      });
    });

    // Bind unit multiplier input
    const multEl = document.getElementById('pdp-unit-multiplier');
    multEl?.addEventListener('input', () => {
      state.multiplier = Math.max(0.1, parseFloat(multEl.value) || 1);
      syncPriceUI();
    });

    // Bind dimension inputs
    const lenEl = document.getElementById('pdp-dim-length');
    const widEl = document.getElementById('pdp-dim-width');
    const areaEl = document.getElementById('pdp-dim-area-val');
    const errEl = document.getElementById('pdp-dim-error');

    const onDimInput = () => {
      state.lengthIn = parseFloat(lenEl?.value) || 0;
      state.widthIn = parseFloat(widEl?.value) || 0;
      const areaVal = calculateAreaSqFt(state.lengthIn, state.widthIn);
      if (areaEl) areaEl.textContent = `${areaVal} sq.ft`;

      const check = validateDimensions(product, state.lengthIn, state.widthIn);
      if (errEl) {
        errEl.style.display = check.valid ? 'none' : 'block';
        errEl.textContent = check.error || '';
      }
      syncPriceUI();
    };

    lenEl?.addEventListener('input', onDimInput);
    widEl?.addEventListener('input', onDimInput);

    syncPriceUI();
  }

  return {
    getSelection: getCalculation
  };
}
