/**
 * DEVSHREE BRASS — DEDICATED CATEGORY & SUBCATEGORY CONTROLLER (category.js)
 * Matching the exact visual architecture from the reference screen recording:
 * 1. Dedicated 2-column layout (Left: Circular Subcategories Rail, Right: Products Grid).
 * 2. 52px circular subcategory thumbnails with terracotta active indicator & circular ring border.
 * 3. Dynamic breadcrumb synchronization: Home › [Department] › [Subcategory].
 * 4. Instant 0ms client-side product filtering & sorting.
 * 5. Full shopping capabilities: Quick View modal, Cart Drawer, Wishlist, WhatsApp alerts.
 */

import { getAllAvailableProducts, getProductById, fetchProductFullDetails } from './products.js';
import { getActiveCategories, getSubcategoriesForCategory, DEFAULT_CATEGORIES } from './categories-data.js';
import { addToCart, clearCart, formatCartItemSummary, initCartBadge, getCart, getCartCount, getCartTotals, updateQuantity, removeFromCart, initStoreShippingSync } from './cart.js';
import { initWishlistBadge, isInWishlist, toggleWishlist } from './wishlist.js';
import {
  formatINR,
  calculateDiscount,
  escapeHTML,
  showToast
} from './utils.js';
import { SUBCATEGORY_SIDEBAR_THUMBNAILS, createProductCardHtml } from './home.js';
import { openQuickOptionsModal } from './quick-options-modal.js';

// Department naming and icon fallbacks
const DEPT_META = {
  'cat-hardware': { name: 'Hardware', title: 'Hardware Supplies', icon: '🔩', image: 'assets/images/cat_hardware.jpg' },
  'cat-electric': { name: 'Electric', title: 'Electric Supplies', icon: '⚡', image: 'assets/images/cat_electrical.jpg' },
  'cat-electrical': { name: 'Electric', title: 'Electric Supplies', icon: '⚡', image: 'assets/images/cat_electrical.jpg' },
  'cat-plumbing': { name: 'Plumbing', title: 'Plumbing Supplies', icon: '🚰', image: 'assets/images/cat_plumbing.jpg' },
  'cat-paints': { name: 'Paints', title: 'Paints & Wall Putty', icon: '🎨', image: 'assets/images/cat_paints.jpg' },
  'cat-lamination': { name: 'Lamination', title: 'Laminates & Panels', icon: '🪵', image: 'assets/images/categories/cat_laminates_liners.jpg' },
};

// Current active state on category page
let activeCatId = 'cat-hardware';
let activeSubcatId = '';
let currentSort = 'featured';
let currentSearchQuery = '';
let currentSizeFilter = 'all';
let currentPriceFilter = 'all';
let currentStockFilter = 'all';

/**
 * Initialize Category Page
 */
export async function initCategoryPage() {
  const urlParams = new URLSearchParams(window.location.search);
  const paramCat = urlParams.get('cat') || urlParams.get('dept') || 'cat-hardware';
  const paramSubcat = urlParams.get('subcat') || '';

  activeCatId = !paramCat ? 'cat-hardware' : paramCat;
  activeSubcatId = paramSubcat;

  // Initialize UI subsystems
  initCartDrawer();
  initCartBadge();
  initWishlistBadge();
  initMobileDrawer();
  initHeaderCatStrip();
  initSearchAndSort();
  initViewAllButton();
  try { initStoreShippingSync(); } catch (_) { }

  // Render Category Subsystem
  renderCategoryView(activeCatId, activeSubcatId);

  // Handle browser back / forward navigation
  window.addEventListener('popstate', () => {
    const p = new URLSearchParams(window.location.search);
    activeCatId = p.get('cat') || 'cat-hardware';
    activeSubcatId = p.get('subcat') || '';
    renderCategoryView(activeCatId, activeSubcatId, false);
  });
}

/**
 * Render Complete Category View: Sidebar, Breadcrumbs, Banner & Products
 */
function renderCategoryView(catId, subcatId = '', updateUrl = true) {
  activeCatId = catId;
  activeSubcatId = subcatId;

  if (updateUrl) {
    const url = new URL(window.location);
    url.searchParams.set('cat', catId);
    if (subcatId) {
      url.searchParams.set('subcat', subcatId);
    } else {
      url.searchParams.delete('subcat');
    }
    window.history.pushState({}, '', url);
  }

  // 1. Render Left Dedicated Circular Subcategories Rail
  renderSubcategorySidebar(catId, subcatId);

  // 2. Render Breadcrumb Navigation
  renderBreadcrumbs(catId, subcatId);

  // 3. Render Header Banner Title & Count
  renderHeaderBanner(catId, subcatId);

  // 4. Render Products Grid
  renderProductsGrid(catId, subcatId);

  // 5. Update Active State in Header Category Strip & Department Switcher
  syncHeaderCategoryStrip(catId);
  const deptSwitcher = document.getElementById('category-dept-switcher');
  if (deptSwitcher) deptSwitcher.value = catId || 'all';
}

/**
 * Render Left Column: Dedicated Circular Subcategories Rail (Matching Reference Video)
 */
function renderSubcategorySidebar(catId, selectedSubcatId) {
  const railTrack = document.getElementById('category-subcat-rail-track');
  if (!railTrack) return;

  const allCategories = getActiveCategories();

  if (catId === 'all') {
    let railHtml = `
      <button type="button" class="subcat-vrail-item active" data-vrail-cat="all" data-vrail-subcat="" title="All Products" role="tab" aria-selected="true">
        <div class="subcat-vrail-thumb">
          <img src="assets/images/cat_hardware.jpg" alt="All Departments" class="subcat-vrail-img" loading="eager" />
        </div>
        <span class="subcat-vrail-label">All Items</span>
      </button>
    `;
    allCategories.forEach(c => {
      const thumbImg = c.imageUrl || c.image || DEPT_META[c.id]?.image || 'assets/images/cat_hardware.jpg';
      railHtml += `
        <button type="button" class="subcat-vrail-item" data-vrail-cat="${escapeHTML(c.id)}" data-vrail-subcat="" title="Browse ${escapeHTML(c.name)}" role="tab" aria-selected="false">
          <div class="subcat-vrail-thumb">
            <img src="${escapeHTML(thumbImg)}" alt="${escapeHTML(c.name)}" class="subcat-vrail-img" loading="lazy" />
          </div>
          <span class="subcat-vrail-label">${escapeHTML(c.name)}</span>
        </button>
      `;
    });
    railTrack.innerHTML = railHtml;
    railTrack.querySelectorAll('.subcat-vrail-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        renderCategoryView(btn.dataset.vrailCat || 'all', '', true);
      });
    });
    const subGrid = document.getElementById('category-subcats-photo-grid');
    if (subGrid) { subGrid.style.display = 'none'; subGrid.innerHTML = ''; }
    return;
  }

  const currentCat = allCategories.find(c => c.id === catId || ((catId === 'cat-electric' || catId === 'cat-electrical') && (c.id === 'cat-electric' || c.id === 'cat-electrical'))) || DEPT_META[catId] || {
    id: catId,
    name: 'Hardware',
    image: 'assets/images/cat_hardware.jpg'
  };

  const subcategories = getSubcategoriesForCategory(catId);
  const allProds = getAllAvailableProducts();
  const catProds = allProds.filter(p => {
    const pCat = p.categoryId || p.category_id || '';
    return pCat === catId || ((catId === 'cat-electric' || catId === 'cat-electrical') && (pCat === 'cat-electric' || pCat === 'cat-electrical'));
  });

  // 1. "All [Department]" Button (Circular thumbnail with department image)
  let railHtml = `
    <button 
      type="button" 
      class="subcat-vrail-item ${!selectedSubcatId ? 'active' : ''}" 
      data-vrail-cat="${escapeHTML(currentCat.id)}" 
      data-vrail-subcat="" 
      title="View all ${escapeHTML(currentCat.name)} products"
      role="tab"
      aria-selected="${!selectedSubcatId ? 'true' : 'false'}"
    >
      <div class="subcat-vrail-thumb">
        <img src="${escapeHTML(currentCat.image || currentCat.imageUrl || 'assets/images/cat_hardware.jpg')}" alt="All ${escapeHTML(currentCat.name)}" class="subcat-vrail-img" loading="eager" />
      </div>
      <span class="subcat-vrail-label">All ${escapeHTML(currentCat.name)}</span>
    </button>
  `;

  // 2. Each Subcategory Button with 52px Circular Thumbnail (Matching Video Reference)
  subcategories.forEach(sub => {
    const isSubActive = String(selectedSubcatId).toLowerCase() === String(sub.id).toLowerCase() ||
      String(selectedSubcatId).toLowerCase() === String(sub.name).toLowerCase();
    const thumbImg = SUBCATEGORY_SIDEBAR_THUMBNAILS[sub.id] || currentCat.image || currentCat.imageUrl || 'assets/images/cat_hardware.jpg';

    railHtml += `
      <button 
        type="button" 
        class="subcat-vrail-item ${isSubActive ? 'active' : ''}" 
        data-vrail-cat="${escapeHTML(currentCat.id)}" 
        data-vrail-subcat="${escapeHTML(sub.id)}" 
        title="Filter by ${escapeHTML(sub.name)}"
        role="tab"
        aria-selected="${isSubActive ? 'true' : 'false'}"
      >
        <div class="subcat-vrail-thumb">
          <img src="${escapeHTML(thumbImg)}" alt="${escapeHTML(sub.name)}" class="subcat-vrail-img" loading="lazy" />
        </div>
        <span class="subcat-vrail-label">${escapeHTML(sub.name)}</span>
      </button>
    `;
  });

  railTrack.innerHTML = railHtml;

  // Attach click listeners to circular rail items
  railTrack.querySelectorAll('.subcat-vrail-item').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const targetSubcat = btn.dataset.vrailSubcat || '';
      renderCategoryView(catId, targetSubcat, true);
    });
  });

  // Also render big Subcategory Photo Grid (Photo + Name only, no price)
  const subGrid = document.getElementById('category-subcats-photo-grid');
  if (subGrid) {
    if (subcategories.length === 0) {
      subGrid.style.display = 'none';
      subGrid.innerHTML = '';
    } else {
      subGrid.style.display = 'grid';
      subGrid.innerHTML = subcategories.map(sub => {
        const isSubActive = String(selectedSubcatId).toLowerCase() === String(sub.id).toLowerCase() ||
          String(selectedSubcatId).toLowerCase() === String(sub.name).toLowerCase();
        const thumbImg = sub.image || SUBCATEGORY_SIDEBAR_THUMBNAILS[sub.id] || currentCat.image || currentCat.imageUrl || 'assets/images/cat_hardware.jpg';
        return `
          <button type="button" class="cat-subcat-photo-card ${isSubActive ? 'active' : ''}" data-photo-subcat="${escapeHTML(sub.id)}">
            <div class="cat-subcat-photo-wrap">
              <img src="${escapeHTML(thumbImg)}" alt="${escapeHTML(sub.name)}" loading="lazy" decoding="async" />
            </div>
            <span class="cat-subcat-photo-name">${escapeHTML(sub.name)}</span>
          </button>
        `;
      }).join('');

      subGrid.querySelectorAll('[data-photo-subcat]').forEach(card => {
        card.addEventListener('click', () => {
          renderCategoryView(catId, card.dataset.photoSubcat, true);
        });
      });
    }
  }
}

/**
 * Render Breadcrumb Navigation (Home › Department › Subcategory)
 */
function renderBreadcrumbs(catId, subcatId) {
  const deptItem = document.getElementById('cat-page-crumb-dept-item');
  const deptLink = document.getElementById('cat-page-crumb-dept-link');
  const subcatItem = document.getElementById('cat-page-crumb-subcat-item');
  const subcatText = document.getElementById('cat-page-crumb-subcat-text');

  const allCategories = getActiveCategories();
  const currentCat = catId === 'all'
    ? { name: 'All Departments', title: 'All Hardware & Trade Supplies' }
    : (allCategories.find(c => c.id === catId || ((catId === 'cat-electric' || catId === 'cat-electrical') && (c.id === 'cat-electric' || c.id === 'cat-electrical'))) || DEPT_META[catId] || { name: 'Hardware' });

  if (deptLink) {
    deptLink.textContent = currentCat.name;
    deptLink.onclick = (e) => {
      e.preventDefault();
      renderCategoryView(catId, '', true);
    };
  }

  if (subcatId) {
    const subcategories = getSubcategoriesForCategory(catId);
    const subObj = subcategories.find(s => s.id === subcatId || s.name.toLowerCase() === subcatId.toLowerCase());
    const subName = subObj ? subObj.name : subcatId;

    if (subcatItem && subcatText) {
      subcatItem.style.display = 'inline-flex';
      subcatText.textContent = subName;
    }
  } else {
    if (subcatItem) subcatItem.style.display = 'none';
  }
}

/**
 * Render Category Header Banner (Title & Count)
 */
function renderHeaderBanner(catId, subcatId) {
  const pageTitle = document.getElementById('category-page-title');
  const pageCount = document.getElementById('category-page-count');
  const filterChip = document.getElementById('category-filter-chip');
  const filterChipText = document.getElementById('category-filter-chip-text');

  const allCategories = getActiveCategories();
  const currentCat = catId === 'all'
    ? { name: 'All Departments', title: 'All Hardware & Trade Supplies' }
    : (allCategories.find(c => c.id === catId || ((catId === 'cat-electric' || catId === 'cat-electrical') && (c.id === 'cat-electric' || c.id === 'cat-electrical'))) || DEPT_META[catId] || { name: 'Hardware', title: 'Hardware Supplies' });

  if (subcatId) {
    const subcategories = getSubcategoriesForCategory(catId);
    const subObj = subcategories.find(s => s.id === subcatId || s.name.toLowerCase() === subcatId.toLowerCase());
    const subName = subObj ? subObj.name : subcatId;

    if (pageTitle) pageTitle.textContent = subName;
    if (filterChip && filterChipText) {
      filterChipText.textContent = `${currentCat.name} › ${subName}`;
      filterChip.style.display = 'inline-flex';
    }
  } else {
    if (pageTitle) pageTitle.textContent = currentCat.title || `${currentCat.name} Supplies`;
    if (filterChip) filterChip.style.display = 'none';
  }
}

/**
 * Render Product Cards into 4-Column Grid
 */
function renderProductsGrid(catId, subcatId) {
  const grid = document.getElementById('category-products-grid');
  const emptyState = document.getElementById('category-empty-state');
  const pageCount = document.getElementById('category-page-count');
  if (!grid) return;

  const allProds = getAllAvailableProducts();
  const subcategories = getSubcategoriesForCategory(catId);
  const activeSubObj = subcategories.find(s => s.id === subcatId || s.name.toLowerCase() === subcatId.toLowerCase());
  const subName = activeSubObj ? activeSubObj.name : subcatId;

  // 1. Filter by Department (supports 'all' from Shop by Category -> See All)
  let filtered = (catId === 'all' || !catId)
    ? [...allProds]
    : allProds.filter(p => {
        const pCat = p.categoryId || p.category_id || '';
        return pCat === catId || ((catId === 'cat-electric' || catId === 'cat-electrical') && (pCat === 'cat-electric' || pCat === 'cat-electrical'));
      });

  // 2. Filter by Subcategory if selected
  if (subcatId) {
    const subTarget = subcatId.toLowerCase();
    const subNameTarget = subName.toLowerCase();
    filtered = filtered.filter(p => {
      const pSub = String(p.subcategoryId || p.subcategory_id || '').toLowerCase();
      const pSubName = String(p.subcategoryName || p.subcategory_name || '').toLowerCase();
      const pName = String(p.name || '').toLowerCase();
      return pSub === subTarget || pSubName === subNameTarget || pSubName.includes(subNameTarget) || pName.includes(subNameTarget);
    });
  }

  // 3. Filter by search query if typed
  if (currentSearchQuery) {
    const q = currentSearchQuery.toLowerCase();
    filtered = filtered.filter(p => {
      const pName = String(p.name || '').toLowerCase();
      const pBrand = String(p.brand || '').toLowerCase();
      const pSku = String(p.sku || '').toLowerCase();
      return pName.includes(q) || pBrand.includes(q) || pSku.includes(q);
    });
  }

  // 3B. Filter by Size, Price Range, and Stock Status
  if (currentSizeFilter && currentSizeFilter !== 'all') {
    const tSize = currentSizeFilter.toLowerCase();
    filtered = filtered.filter(p => {
      if (Array.isArray(p.variants) && p.variants.length > 0) {
        return p.variants.some(v => v.isAvailable !== false && (
          String(v.label || '').toLowerCase().includes(tSize) ||
          (v.attributes && Object.values(v.attributes).some(val => String(val).toLowerCase() === tSize))
        ));
      }
      return String(p.name || '').toLowerCase().includes(tSize);
    });
  }

  if (currentPriceFilter && currentPriceFilter !== 'all') {
    const [minP, maxP] = currentPriceFilter.split('-').map(Number);
    filtered = filtered.filter(p => {
      const pVal = Number(p.minVariantPrice ?? p.price ?? 0);
      return pVal >= minP && pVal <= maxP;
    });
  }

  if (currentStockFilter === 'in') {
    filtered = filtered.filter(p => {
      if (Array.isArray(p.variants) && p.variants.length > 0) {
        return p.variants.some(v => v.isAvailable !== false && Number(v.stock || 0) > 0);
      }
      return (p.stock || 0) > 0;
    });
  } else if (currentStockFilter === 'out') {
    filtered = filtered.filter(p => {
      if (Array.isArray(p.variants) && p.variants.length > 0) {
        return p.variants.every(v => v.isAvailable === false || Number(v.stock || 0) <= 0);
      }
      return (p.stock || 0) <= 0;
    });
  }

  // 4. Sort products
  if (currentSort === 'price-low') {
    filtered.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
  } else if (currentSort === 'price-high') {
    filtered.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
  } else if (currentSort === 'name-asc') {
    filtered.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }

  // 5. Update count
  if (pageCount) {
    pageCount.textContent = `${filtered.length} Verified Product${filtered.length === 1 ? '' : 's'} Available`;
  }

  // 6. Handle empty state
  if (filtered.length === 0) {
    grid.innerHTML = '';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';

  // 7. Render Product Cards (Instant 0ms paint)
  grid.innerHTML = filtered.map(product => createCategoryProductCardHtml(product)).join('');

  // Attach button event listeners (Befurbe-inspired instant Cart Drawer on + ADD)
  grid.querySelectorAll('[data-add-cart-btn]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const pid = btn.dataset.productId;
      if (pid) {
        const p = getAllAvailableProducts().find(item => String(item.id) === String(pid));
        if (p && (Number(p.variantCount || 0) > 0 || (Array.isArray(p.variants) && p.variants.length > 0))) {
          openQuickOptionsModal(p);
          return;
        }
        addToCart(pid, 1, p || null);
        initCartBadge();
        btn.textContent = '✓ Added!';
        setTimeout(() => { btn.textContent = '+ ADD'; }, 1200);
        const drawer = document.getElementById('cart-drawer');
        const backdrop = document.getElementById('cart-drawer-backdrop');
        renderCartDrawerItems();
        drawer?.classList.add('active');
        backdrop?.classList.add('active');
        document.body.style.overflow = 'hidden';
      }
    });
  });

  grid.querySelectorAll('[data-open-options-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const pid = btn.dataset.openOptionsId;
      if (pid) openQuickOptionsModal(pid);
    });
  });

  grid.querySelectorAll('[data-quick-view-btn]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const pid = btn.dataset.productId;
      if (pid) openQuickViewModal(pid);
    });
  });

  grid.querySelectorAll('[data-wishlist-btn]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const pid = btn.dataset.productId;
      if (pid) {
        const isNowInWishlist = toggleWishlist(pid);
        btn.classList.toggle('active', isNowInWishlist);
        initWishlistBadge();
      }
    });
  });
}

/**
 * Reusable Product Card HTML Template (Unified Befurbe-Inspired Card)
 */
function createCategoryProductCardHtml(product) {
  return createProductCardHtml(product);
}

function renderRatingStars(rating) {
  let stars = '';
  const fullStars = Math.floor(rating);
  for (let i = 0; i < 5; i++) {
    if (i < fullStars) {
      stars += `<svg width="13" height="13" viewBox="0 0 24 24" fill="#F5A623" stroke="#F5A623" stroke-width="1"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
    } else {
      stars += `<svg width="13" height="13" viewBox="0 0 24 24" fill="#E2E8F0" stroke="#CBD5E1" stroke-width="1"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
    }
  }
  return stars;
}

/**
 * Quick View Modal Launcher
 */
async function openQuickViewModal(productId) {
  const modal = document.getElementById('quick-view-modal');
  const body = document.getElementById('modal-dynamic-body');
  const closeBtn = document.getElementById('modal-close-btn');
  if (!modal || !body) return;

  const product = await fetchProductFullDetails(productId) || await getProductById(productId);
  if (!product) return;

  const variants = Array.isArray(product.variants) ? product.variants.filter(v => v.isAvailable !== false) : [];
  let selectedVariant = variants.find(v => Number(v.stock || 0) > 0) || variants[0] || null;
  const displayPrice = selectedVariant ? Number(selectedVariant.price) : Number(product.price);

  body.innerHTML = `
    <div style="display:flex; gap:1.5rem; flex-wrap:wrap;">
      <div style="flex:1; min-width:260px; text-align:center;">
        <img src="${product.image}" alt="${escapeHTML(product.name)}" style="max-width:100%; max-height:280px; object-fit:contain; border-radius:12px;" />
      </div>
      <div style="flex:1.2; min-width:280px; display:flex; flex-direction:column; gap:0.75rem;">
        <span style="font-size:0.75rem; color:var(--color-accent); font-weight:700; text-transform:uppercase;">${escapeHTML(product.brand || 'Devshree')}</span>
        <h2 style="font-size:1.25rem; font-weight:700; margin:0;">${escapeHTML(product.name)}</h2>
        <div id="cat-qv-price" style="font-size:1.35rem; font-weight:800; color:var(--color-accent);">${formatINR(displayPrice)}</div>
        ${variants.length > 0 ? `
          <div>
            <div style="font-size:0.72rem;font-weight:800;letter-spacing:0.06em;color:var(--color-text-secondary);text-transform:uppercase;margin-bottom:0.35rem;">SIZE</div>
            <div style="display:flex;flex-wrap:wrap;gap:0.4rem;">
              ${variants.map(v => {
    const isSoldOut = Number(v.stock || 0) <= 0;
    const isActive = selectedVariant && String(selectedVariant.id) === String(v.id);
    return `
                  <button type="button" class="pdp-option-card ${isActive ? 'active' : ''} ${isSoldOut ? 'sold-out' : ''}" data-cat-qv-var="${escapeHTML(v.id)}" style="padding:0.38rem 0.75rem;">
                    <span class="opt-title">${escapeHTML(v.label)}</span>
                  </button>
                `;
  }).join('')}
            </div>
          </div>
        ` : ''}
        <p style="font-size:0.85rem; color:var(--color-text-secondary); line-height:1.5;">${escapeHTML(product.description || 'Verified architectural trade hardware item.')}</p>
        <div style="display:flex; gap:0.75rem; margin-top:auto;">
          <button type="button" class="btn btn-primary" id="modal-add-cart-action" style="flex:1;">Add to Cart</button>
          <a href="product.html?id=${encodeURIComponent(product.id)}" class="btn btn-secondary">Full Details</a>
        </div>
      </div>
    </div>
  `;

  modal.classList.add('is-open');

  body.querySelectorAll('[data-cat-qv-var]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedVariant = variants.find(v => String(v.id) === String(btn.dataset.catQvVar)) || selectedVariant;
      body.querySelectorAll('[data-cat-qv-var]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const priceEl = body.querySelector('#cat-qv-price');
      if (priceEl && selectedVariant) priceEl.textContent = formatINR(Number(selectedVariant.price));
    });
  });

  const addAction = body.querySelector('#modal-add-cart-action');
  addAction?.addEventListener('click', () => {
    const cfg = selectedVariant ? {
      unitPrice: Number(selectedVariant.price),
      configuration: {
        variantId: selectedVariant.id,
        variantLabel: selectedVariant.label,
        size: selectedVariant.label,
        attributes: selectedVariant.attributes || { Size: selectedVariant.label }
      }
    } : null;
    addToCart(product.id, 1, product, cfg);
    addAction.textContent = '✓ Added to Cart!';
    setTimeout(() => { modal.classList.remove('is-open'); }, 800);
  });

  closeBtn?.addEventListener('click', () => modal.classList.remove('is-open'));
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.classList.remove('is-open');
  });
}

/**
 * Setup Slide-Over Cart Drawer
 */
function initCartDrawer() {
  const cartBtn = document.getElementById('header-cart-btn');
  const drawer = document.getElementById('cart-drawer');
  const backdrop = document.getElementById('cart-drawer-backdrop');
  const closeBtn = document.getElementById('cart-drawer-close');
  const clearAllBtn = document.getElementById('cart-drawer-clear-all');

  const openDrawer = () => {
    renderCartDrawerItems();
    drawer?.classList.add('active');
    backdrop?.classList.add('active');
    document.body.style.overflow = 'hidden';
  };

  const closeDrawer = () => {
    drawer?.classList.remove('active');
    backdrop?.classList.remove('active');
    document.body.style.overflow = '';
  };

  cartBtn?.addEventListener('click', openDrawer);
  closeBtn?.addEventListener('click', closeDrawer);
  backdrop?.addEventListener('click', closeDrawer);
  clearAllBtn?.addEventListener('click', () => {
    clearCart();
    initCartBadge();
    renderCartDrawerItems();
  });

  window.addEventListener('devshree:cart-updated', () => {
    initCartBadge();
    renderCartDrawerItems();
  });

  window.addEventListener('storage', () => {
    initCartBadge();
    if (drawer?.classList.contains('active')) renderCartDrawerItems();
  });
}

function renderCartDrawerItems() {
  const container = document.getElementById('cart-drawer-items');
  const countEl = document.getElementById('cart-drawer-count');
  const clearAllBtn = document.getElementById('cart-drawer-clear-all');
  const mrpRow = document.getElementById('cart-drawer-mrp-row');
  const mrpEl = document.getElementById('cart-drawer-mrp');
  const exclGstEl = document.getElementById('cart-drawer-excl-gst');
  const gstEl = document.getElementById('cart-drawer-gst');
  const shippingEl = document.getElementById('cart-drawer-shipping');
  const subtotalEl = document.getElementById('cart-subtotal-val');
  if (!container) return;

  const cart = getCart();
  const count = getCartCount();
  const totals = getCartTotals();

  if (countEl) countEl.textContent = `(${count})`;
  if (clearAllBtn) clearAllBtn.style.display = cart.length > 0 ? 'inline-block' : 'none';
  if (mrpRow && mrpEl) {
    if (totals.totalMrp > totals.subtotal) {
      mrpRow.style.display = 'flex';
      mrpEl.textContent = formatINR(totals.totalMrp);
    } else {
      mrpRow.style.display = 'none';
    }
  }
  if (exclGstEl) exclGstEl.textContent = formatINR(totals.priceExclGst);
  if (gstEl) gstEl.textContent = formatINR(totals.gstAmount);
  if (shippingEl) shippingEl.textContent = totals.shipping === 0 ? (totals.subtotal > 0 ? 'FREE' : '₹0') : formatINR(totals.shipping);
  if (subtotalEl) subtotalEl.textContent = formatINR(totals.total);

  if (cart.length === 0) {
    container.innerHTML = `
      <div style="text-align:center; padding:3rem 1rem; color:var(--color-text-secondary);">
        <p style="font-weight:700; font-size:1.05rem; margin-bottom:0.35rem;">Your Cart is Empty</p>
        <p style="font-size:0.85rem;">Browse verified architectural hardware, electric supplies, and laminates.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = cart.map(item => {
    const itemKey = item.configKey || item.productId;
    const specSummary = formatCartItemSummary(item);
    return `
      <div class="cart-item" data-cart-item-id="${escapeHTML(itemKey)}" style="display:flex; gap:0.75rem; padding:0.75rem 0; border-bottom:1px solid #E5E0D8; align-items:center;">
        <div style="width:48px; height:48px; background:#F9FAFB; border-radius:8px; display:flex; align-items:center; justify-content:center; overflow:hidden; flex-shrink:0;">
          <img src="${escapeHTML(item.productSnapshot?.image || 'assets/images/placeholder.webp')}" alt="${escapeHTML(item.productSnapshot?.name || '')}" style="max-width:100%; max-height:100%; object-fit:contain;" />
        </div>
        <div style="flex:1; min-width:0;">
          <h4 style="font-size:0.85rem; font-weight:600; margin:0 0 0.2rem;">${escapeHTML(item.productSnapshot?.name || '')}</h4>
          ${specSummary ? `<div style="font-size:0.73rem;color:var(--color-text-secondary);margin-bottom:0.2rem;">${escapeHTML(specSummary)}</div>` : ''}
          <div style="font-size:0.85rem; font-weight:700; color:var(--color-accent);">${formatINR(item.productSnapshot?.price || 0)}</div>
          <div style="display:flex; align-items:center; gap:0.5rem; margin-top:0.25rem;">
            <button type="button" class="qty-btn" data-cart-minus="${escapeHTML(itemKey)}" style="width:22px; height:22px; border:1px solid #CBD5E1; border-radius:4px; background:#FFF; cursor:pointer;">-</button>
            <span style="font-size:0.8rem; font-weight:700;">${item.quantity}</span>
            <button type="button" class="qty-btn" data-cart-plus="${escapeHTML(itemKey)}" style="width:22px; height:22px; border:1px solid #CBD5E1; border-radius:4px; background:#FFF; cursor:pointer;">+</button>
            <button type="button" class="btn-link" data-cart-remove="${escapeHTML(itemKey)}" style="margin-left:auto; font-size:0.75rem; color:#EF4444; background:none; border:none; cursor:pointer;">Remove</button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  container.querySelectorAll('[data-cart-minus]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.cartMinus;
      const current = cart.find(i => (i.configKey || String(i.productId)) === key)?.quantity || 1;
      updateQuantity(key, current - 1);
      initCartBadge();
      renderCartDrawerItems();
    });
  });

  container.querySelectorAll('[data-cart-plus]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.cartPlus;
      const current = cart.find(i => (i.configKey || String(i.productId)) === key)?.quantity || 1;
      updateQuantity(key, current + 1);
      initCartBadge();
      renderCartDrawerItems();
    });
  });

  container.querySelectorAll('[data-cart-remove]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.cartRemove;
      removeFromCart(key);
      initCartBadge();
      renderCartDrawerItems();
    });
  });
}

/**
 * Setup Header Category Strip Interaction
 */
function initHeaderCatStrip() {
  const links = document.querySelectorAll('.header-cat-link, .dropdown-subcat-link, .dropdown-dept-all-btn');
  links.forEach(link => {
    link.addEventListener('click', (e) => {
      const cat = link.dataset.catId;
      const sub = link.dataset.subcatId || '';
      if (cat) {
        e.preventDefault();
        renderCategoryView(cat, sub, true);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  });
}

function syncHeaderCategoryStrip(catId) {
  document.querySelectorAll('.header-cat-item').forEach(item => {
    const itemCat = item.dataset.cat;
    item.classList.toggle('active', itemCat === catId || ((catId === 'cat-electric' || catId === 'cat-electrical') && (itemCat === 'cat-electric' || itemCat === 'cat-electrical')));
  });
}

/**
 * Setup Search and Sort Handlers
 */
function initSearchAndSort() {
  const searchForm = document.getElementById('category-search-form');
  const searchInput = document.getElementById('category-search-input');
  const sortSelect = document.getElementById('category-sort-select');
  const clearFilterBtn = document.getElementById('category-filter-chip-clear');
  const deptSwitcher = document.getElementById('category-dept-switcher');

  if (deptSwitcher) {
    const cats = getActiveCategories();
    deptSwitcher.innerHTML = `<option value="all">Categories: All</option>` +
      cats.map(c => `<option value="${escapeHTML(c.id)}">${escapeHTML(c.name)}</option>`).join('');
    deptSwitcher.value = activeCatId || 'all';
    deptSwitcher.addEventListener('change', (e) => {
      renderCategoryView(e.target.value, '', true);
    });
  }

  searchForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    currentSearchQuery = searchInput?.value?.trim() || '';
    renderProductsGrid(activeCatId, activeSubcatId);
  });

  searchInput?.addEventListener('input', () => {
    currentSearchQuery = searchInput.value.trim();
    renderProductsGrid(activeCatId, activeSubcatId);
  });

  sortSelect?.addEventListener('change', (e) => {
    currentSort = e.target.value;
    renderProductsGrid(activeCatId, activeSubcatId);
  });

  const sizeEl = document.getElementById('category-size-filter');
  const priceEl = document.getElementById('category-price-filter');
  const stockEl = document.getElementById('category-stock-filter');

  if (sizeEl) {
    const sizesSet = new Set();
    getAllAvailableProducts().forEach(p => {
      (p.variants || []).forEach(v => {
        if (v.isAvailable === false) return;
        if (v.attributes && v.attributes.Size) sizesSet.add(String(v.attributes.Size));
        else if (v.label) sizesSet.add(String(v.label));
      });
    });
    if (sizesSet.size > 0) {
      sizeEl.innerHTML = `<option value="all">Size: All</option>` +
        Array.from(sizesSet).slice(0, 30).map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join('');
    }
    sizeEl.addEventListener('change', (e) => {
      currentSizeFilter = e.target.value;
      renderProductsGrid(activeCatId, activeSubcatId);
    });
  }

  priceEl?.addEventListener('change', (e) => {
    currentPriceFilter = e.target.value;
    renderProductsGrid(activeCatId, activeSubcatId);
  });

  stockEl?.addEventListener('change', (e) => {
    currentStockFilter = e.target.value;
    renderProductsGrid(activeCatId, activeSubcatId);
  });

  clearFilterBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    renderCategoryView(activeCatId, '', true);
  });
}

function initViewAllButton() {
  const btn = document.getElementById('btn-category-view-all');
  btn?.addEventListener('click', (e) => {
    e.preventDefault();
    renderCategoryView(activeCatId, '', true);
  });
}

function initMobileDrawer() {
  const btn = document.getElementById('mobile-menu-btn');
  const close = document.getElementById('mobile-drawer-close');
  const overlay = document.getElementById('mobile-drawer-overlay');
  const drawer = document.getElementById('mobile-drawer');

  btn?.addEventListener('click', () => {
    drawer?.classList.add('is-open');
    overlay?.classList.add('is-open');
  });

  const closeDrawer = () => {
    drawer?.classList.remove('is-open');
    overlay?.classList.remove('is-open');
  };

  close?.addEventListener('click', closeDrawer);
  overlay?.addEventListener('click', closeDrawer);
}

// Auto-run on DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCategoryPage);
} else {
  initCategoryPage();
}
