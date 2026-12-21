/**
 * DEVSHREE — QUICK OPTIONS MODAL (KYZO-INSPIRED VARIANT SELECTOR)
 * Opens from product listing cards ("X options ▾") on index.html & category.html.
 * Supports dynamic option group filter pills (e.g. Size, Thickness, Calibrated),
 * live variant filtering, sold-out blocking, and 1-click ADD to cart.
 */

import { formatINR, escapeHTML, calculateDiscount } from './utils.js';
import { fetchProductFullDetails } from './products.js';
import { addToCart } from './cart.js';

let activeModalEl = null;

function ensureModalDom() {
  if (typeof document === 'undefined') return null;
  if (activeModalEl) return activeModalEl;

  let el = document.getElementById('devshree-quick-options-modal');
  if (!el) {
    el = document.createElement('div');
    el.id = 'devshree-quick-options-modal';
    el.className = 'quick-opts-backdrop';
    el.innerHTML = `
      <div class="quick-opts-dialog" role="dialog" aria-modal="true" aria-labelledby="qo-title">
        <div class="quick-opts-header">
          <div class="quick-opts-prod-info">
            <img id="qo-thumb" src="assets/images/logo.png" alt="" class="quick-opts-thumb" />
            <div>
              <h3 id="qo-title" class="quick-opts-title">Product Options</h3>
              <span id="qo-subtitle" class="quick-opts-sub">Select a size or combination</span>
            </div>
          </div>
          <button type="button" class="quick-opts-close" id="qo-close-btn" aria-label="Close options">&times;</button>
        </div>
        <div class="quick-opts-filters" id="qo-filters"></div>
        <div class="quick-opts-list" id="qo-list">
          <div style="text-align:center;padding:2rem;color:#64748B;">Loading options...</div>
        </div>
      </div>
    `;
    document.body.appendChild(el);

    el.addEventListener('click', (e) => {
      if (e.target === el) closeQuickOptionsModal();
    });
    el.querySelector('#qo-close-btn')?.addEventListener('click', closeQuickOptionsModal);
  }
  activeModalEl = el;
  return el;
}

export function closeQuickOptionsModal() {
  if (!activeModalEl) return;
  activeModalEl.classList.remove('active');
  document.body.style.overflow = '';
}

/**
 * Open the Quick Options Modal for a multi-variant product
 * @param {string|Object} productOrId
 */
export async function openQuickOptionsModal(productOrId) {
  const modal = ensureModalDom();
  if (!modal) return;

  const prodId = typeof productOrId === 'object' ? productOrId.id : productOrId;
  const initialObj = typeof productOrId === 'object' ? productOrId : null;

  const titleEl = modal.querySelector('#qo-title');
  const thumbEl = modal.querySelector('#qo-thumb');
  const filtersEl = modal.querySelector('#qo-filters');
  const listEl = modal.querySelector('#qo-list');

  if (initialObj) {
    titleEl.textContent = initialObj.name || 'Product Options';
    thumbEl.src = initialObj.image || 'assets/images/logo.png';
  }
  filtersEl.innerHTML = '';
  listEl.innerHTML = '<div style="text-align:center;padding:2rem;color:#64748B;">Loading available options...</div>';

  modal.classList.add('active');
  document.body.style.overflow = 'hidden';

  const product = await fetchProductFullDetails(prodId) || initialObj;
  if (!product) {
    listEl.innerHTML = '<div style="text-align:center;padding:2rem;color:#DC2626;">Product not found.</div>';
    return;
  }

  titleEl.textContent = product.name;
  thumbEl.src = product.image || 'assets/images/logo.png';

  const variants = Array.isArray(product.variants) ? product.variants.filter(v => v.isAvailable !== false) : [];
  if (variants.length === 0) {
    listEl.innerHTML = '<div style="text-align:center;padding:2rem;color:#64748B;">No extra size options configured for this product.</div>';
    return;
  }

  // Build filter groups dynamically from optionGroups or variant attributes
  const filterGroups = [];
  if (Array.isArray(product.optionGroups) && product.optionGroups.length > 0) {
    product.optionGroups.forEach(g => {
      if (g.name && Array.isArray(g.values) && g.values.length > 0) {
        filterGroups.push({ name: g.name, values: g.values });
      }
    });
  } else {
    const attrMap = new Map();
    variants.forEach(v => {
      if (v.attributes && typeof v.attributes === 'object') {
        Object.entries(v.attributes).forEach(([k, val]) => {
          if (!val) return;
          if (!attrMap.has(k)) attrMap.set(k, new Set());
          attrMap.get(k).add(String(val));
        });
      }
    });
    attrMap.forEach((set, k) => filterGroups.push({ name: k, values: Array.from(set) }));
  }

  const activeFilters = {}; // { groupName: 'All' | value }
  filterGroups.forEach(g => { activeFilters[g.name] = 'All'; });

  function renderFilterPills() {
    if (filterGroups.length === 0) {
      filtersEl.style.display = 'none';
      return;
    }
    filtersEl.style.display = 'flex';
    filtersEl.innerHTML = filterGroups.map(g => {
      const currentVal = activeFilters[g.name] || 'All';
      return `
        <div class="qo-filter-dropdown-wrap">
          <button type="button" class="qo-filter-pill ${currentVal !== 'All' ? 'filtered' : ''}" data-qo-pill="${escapeHTML(g.name)}">
            <span>${escapeHTML(g.name)}</span>
            <strong class="qo-pill-val">${escapeHTML(currentVal)}</strong>
            <span class="qo-chevron">▾</span>
          </button>
          <div class="qo-dropdown-menu" data-qo-menu="${escapeHTML(g.name)}">
            <button type="button" class="qo-dropdown-opt ${currentVal === 'All' ? 'active' : ''}" data-qo-group="${escapeHTML(g.name)}" data-qo-val="All">All</button>
            ${g.values.map(val => `
              <button type="button" class="qo-dropdown-opt ${currentVal === val ? 'active' : ''}" data-qo-group="${escapeHTML(g.name)}" data-qo-val="${escapeHTML(val)}">${escapeHTML(val)}</button>
            `).join('')}
          </div>
        </div>
      `;
    }).join('');

    filtersEl.querySelectorAll('[data-qo-pill]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const grp = btn.dataset.qoPill;
        const menu = filtersEl.querySelector(`[data-qo-menu="${CSS.escape(grp)}"]`);
        const isOpen = menu?.classList.contains('open');
        filtersEl.querySelectorAll('.qo-dropdown-menu').forEach(m => m.classList.remove('open'));
        if (!isOpen) menu?.classList.add('open');
      });
    });

    filtersEl.querySelectorAll('[data-qo-val]').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        activeFilters[opt.dataset.qoGroup] = opt.dataset.qoVal;
        filtersEl.querySelectorAll('.qo-dropdown-menu').forEach(m => m.classList.remove('open'));
        renderFilterPills();
        renderVariantRows();
      });
    });
  }

  function renderVariantRows() {
    const matched = variants.filter(v => {
      return Object.entries(activeFilters).every(([gName, gVal]) => {
        if (!gVal || gVal === 'All') return true;
        if (v.attributes && v.attributes[gName] != null) {
          return String(v.attributes[gName]) === String(gVal);
        }
        return String(v.label || '').includes(String(gVal));
      });
    });

    if (matched.length === 0) {
      listEl.innerHTML = `<div style="text-align:center;padding:2rem;color:#64748B;">No combinations match the selected filters.</div>`;
      return;
    }

    const originalLabel = product.defaultSize
      || product.originalSize
      || (product.sizeUnit ? `Original (${product.sizeUnit})` : 'Original Size');
    const showOriginalRow = Number(product.price || 0) > 0 && activeFilters && Object.values(activeFilters).every(v => !v || v === 'All');
    const originalPrice = Number(product.price) || 0;
    const originalMrp = product.compareAtPrice && Number(product.compareAtPrice) > originalPrice ? Number(product.compareAtPrice) : null;
    const originalDisc = originalMrp ? calculateDiscount(originalPrice, originalMrp) : 0;

    const originalRowHtml = showOriginalRow ? `
        <div class="qo-variant-row qo-original-row">
          <div class="qo-row-left">
            <img src="${escapeHTML(product.image || 'assets/images/logo.png')}" alt="" class="qo-row-thumb" loading="lazy" />
            <div class="qo-row-meta">
              <div class="qo-row-title">${escapeHTML(originalLabel)} <span style="font-size:0.7rem;font-weight:700;color:#ED2024;background:#FEF2F2;padding:1px 6px;border-radius:999px;margin-left:4px;">Default</span></div>
              <div class="qo-row-badges">
                ${originalDisc > 0 ? `<span class="qo-disc-badge">${originalDisc}% OFF</span>` : ''}
                <span class="qo-stock-tag in">Original Size</span>
              </div>
              <div class="qo-row-prices">
                <strong class="qo-price">${formatINR(originalPrice)}</strong>
                ${originalMrp ? `<span class="qo-mrp">${formatINR(originalMrp)}</span>` : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            class="qo-add-btn"
            data-qo-add-id="__original__"
          >
            ADD
          </button>
        </div>
    ` : '';

    listEl.innerHTML = originalRowHtml + matched.map(v => {
      const price = Number(v.price) || 0;
      const comparePrice = v.compareAtPrice && Number(v.compareAtPrice) > price ? Number(v.compareAtPrice) : null;
      const disc = comparePrice ? calculateDiscount(price, comparePrice) : 0;
      const isSoldOut = Number(v.stock || 0) <= 0 || v.isAvailable === false;
      const displayLabel = v.attributes && Object.keys(v.attributes).length > 0
        ? Object.values(v.attributes).join(' · ')
        : v.label;

      return `
        <div class="qo-variant-row ${isSoldOut ? 'sold-out' : ''}">
          <div class="qo-row-left">
            <img src="${escapeHTML(product.image || 'assets/images/logo.png')}" alt="" class="qo-row-thumb" loading="lazy" />
            <div class="qo-row-meta">
              <div class="qo-row-title">${escapeHTML(displayLabel)}</div>
              <div class="qo-row-badges">
                ${disc > 0 ? `<span class="qo-disc-badge">${disc}% OFF</span>` : ''}
                <span class="qo-stock-tag ${isSoldOut ? 'out' : Number(v.stock) <= 5 ? 'low' : 'in'}">
                  ${isSoldOut ? 'Out of Stock' : Number(v.stock) <= 5 ? `Only ${v.stock} left` : 'In Stock'}
                </span>
              </div>
              <div class="qo-row-prices">
                <strong class="qo-price">${formatINR(price)}</strong>
                ${comparePrice ? `<span class="qo-mrp">${formatINR(comparePrice)}</span>` : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            class="qo-add-btn"
            data-qo-add-id="${escapeHTML(v.id)}"
            ${isSoldOut ? 'disabled' : ''}
          >
            ${isSoldOut ? 'SOLD OUT' : 'ADD'}
          </button>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-qo-add-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const vid = btn.dataset.qoAddId;
        if (vid === '__original__') {
          const snapshot = {
            ...product,
            price: originalPrice,
            compareAtPrice: originalMrp
          };
          const config = {
            variantId: null,
            variantLabel: originalLabel,
            size: originalLabel,
            isDefaultSize: true,
            unitPrice: originalPrice
          };
          addToCart(product.id, 1, snapshot, config);
          btn.textContent = 'ADDED ✓';
          btn.classList.add('added');
          setTimeout(() => {
            btn.textContent = 'ADD';
            btn.classList.remove('added');
          }, 1200);
          return;
        }
        const variant = variants.find(x => String(x.id) === String(vid));
        if (!variant || Number(variant.stock || 0) <= 0 || variant.isAvailable === false) return;

        const snapshot = {
          ...product,
          price: Number(variant.price),
          compareAtPrice: variant.compareAtPrice || null,
          sku: variant.sku || product.sku,
          stock: Number(variant.stock)
        };
        const config = {
          variantId: variant.id,
          variantLabel: variant.label,
          size: variant.label,
          unitPrice: Number(variant.price),
          attributes: variant.attributes || {},
          sku: variant.sku || ''
        };
        addToCart(product.id, 1, snapshot, config);
        btn.textContent = 'ADDED ✓';
        btn.classList.add('added');
        setTimeout(() => {
          btn.textContent = 'ADD';
          btn.classList.remove('added');
        }, 1200);
      });
    });
  }

  renderFilterPills();
  renderVariantRows();
}
