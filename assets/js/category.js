/**
 * DEVSHREE BRASS — DEDICATED CATEGORY & SUBCATEGORY CONTROLLER (category.js)
 * Matching the exact visual architecture from the reference screen recording:
 * 1. Dedicated 2-column layout (Left: Circular Subcategories Rail, Right: Products Grid).
 * 2. 52px circular subcategory thumbnails with terracotta active indicator & circular ring border.
 * 3. Dynamic breadcrumb synchronization: Home › [Department] › [Subcategory].
 * 4. Instant 0ms client-side product filtering & sorting.
 * 5. Full shopping capabilities: Quick View modal, Cart Drawer, Wishlist, WhatsApp alerts.
 */

import { getAllAvailableProducts, getProductById, fetchProductFullDetails, fetchProducts } from './products.js';
import { getActiveCategories, getVisibleStorefrontCategories, getSubcategoriesForCategory, fetchAllCategoriesLive, fetchAllSubcategoriesLive, DEFAULT_CATEGORIES } from './categories-data.js?v=2.9.14';
import { addToCart, clearCart, formatCartItemSummary, initCartBadge, getCart, getCartCount, getCartTotals, updateQuantity, removeFromCart, initStoreShippingSync } from './cart.js?v=2.9.17';
import { initWishlistBadge, isInWishlist, toggleWishlist } from './wishlist.js';
import {
  formatINR,
  calculateDiscount,
  escapeHTML,
  showToast,
  debounce
} from './utils.js';
import { SUBCATEGORY_SIDEBAR_THUMBNAILS, createProductCardHtml } from './home.js?v=2.9.17';
import { openQuickOptionsModal } from './quick-options-modal.js';
import { renderEmptyStateHtml, renderProductGridSkeletons, renderSubcatGridSkeletons } from './ux-helpers.js';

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
let currentPage = 1;
let currentPageSize = 24;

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

  // 1. Instant 0ms render from cache/defaults (show matching skeleton if cache is cold)
  const hasCachedProds = getAllAvailableProducts().length > 0;
  if (!hasCachedProds) {
    const subGridEl = document.getElementById('category-subcats-photo-grid');
    const prodGridEl = document.getElementById('category-products-grid');
    if (activeCatId !== 'all' && !activeSubcatId && subGridEl) {
      subGridEl.style.display = 'grid';
      subGridEl.classList.add('subcats-only-grid');
      subGridEl.innerHTML = renderSubcatGridSkeletons(6);
    } else if (prodGridEl) {
      prodGridEl.innerHTML = renderProductGridSkeletons(8);
    }
  }
  renderCategoryView(activeCatId, activeSubcatId);

  // 2. Non-blocking live sync from Supabase so fresh tabs/devices always show latest Admin categories, subcategories & products
  Promise.allSettled([
    fetchAllCategoriesLive().then(() => {
      syncDynamicCategoryNavigation();
      renderCategoryView(activeCatId, activeSubcatId, false);
    }),
    fetchAllSubcategoriesLive().then(() => {
      renderCategoryView(activeCatId, activeSubcatId, false);
    }),
    fetchProducts()
  ]).then(() => {
    syncDynamicCategoryNavigation();
    renderCategoryView(activeCatId, activeSubcatId, false);
  }).catch(() => {});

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
 * Render Department Subcategories Photo Grid (Left vertical circular rail removed)
 */
function renderSubcategorySidebar(catId, selectedSubcatId) {
  const railTrack = document.getElementById('category-subcat-rail-track');
  if (railTrack) {
    railTrack.innerHTML = '';
  }

  const allCategories = getActiveCategories();
  const subGrid = document.getElementById('category-subcats-photo-grid');

  if (catId === 'all') {
    if (subGrid) { subGrid.style.display = 'none'; subGrid.innerHTML = ''; }
    return;
  }

  const currentCat = allCategories.find(c => c.id === catId || ((catId === 'cat-electric' || catId === 'cat-electrical') && (c.id === 'cat-electric' || c.id === 'cat-electrical'))) || DEPT_META[catId] || {
    id: catId,
    name: 'Hardware',
    image: 'assets/images/cat_hardware.jpg'
  };

  const subcategories = getSubcategoriesForCategory(catId);
  const showSubcatsOnly = catId !== 'all' && !selectedSubcatId && subcategories.length > 0;

  // Render Subcategory Photo Grid (shown ONLY when customer selects a category, before choosing a subcategory)
  if (subGrid) {
    if (!showSubcatsOnly) {
      subGrid.style.display = 'none';
      subGrid.classList.remove('subcats-only-grid');
      subGrid.innerHTML = '';
    } else {
      subGrid.style.display = 'grid';
      subGrid.classList.add('subcats-only-grid');
      subGrid.innerHTML = subcategories.map(sub => {
        const thumbImg = sub.imageUrl || sub.image || SUBCATEGORY_SIDEBAR_THUMBNAILS[sub.id] || currentCat.image || currentCat.imageUrl || 'assets/images/cat_hardware.jpg';
        return `
          <button type="button" class="cat-subcat-photo-card" data-photo-subcat="${escapeHTML(sub.id)}">
            <div class="cat-subcat-photo-wrap">
              <img src="${escapeHTML(thumbImg)}" alt="${escapeHTML(sub.name)}" loading="lazy" decoding="async" />
            </div>
            <span class="cat-subcat-photo-name">${escapeHTML(sub.name)}</span>
            <span class="cat-subcat-photo-cta">Browse &rarr;</span>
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
  const toolbar = document.getElementById('category-toolbar');
  const emptyState = document.getElementById('category-empty-state');
  const pageCount = document.getElementById('category-page-count');
  if (!grid) return;

  const allProds = getAllAvailableProducts();
  const subcategories = getSubcategoriesForCategory(catId);
  const showSubcatsOnly = catId !== 'all' && Boolean(catId) && !subcatId && subcategories.length > 0;

  // When a category is selected (no subcategory chosen yet), show ONLY its subcategories
  if (showSubcatsOnly) {
    if (toolbar) toolbar.style.setProperty('display', 'none', 'important');
    if (emptyState) emptyState.style.display = 'none';
    grid.style.setProperty('display', 'none', 'important');
    grid.innerHTML = '';
    if (pageCount) {
      pageCount.textContent = `${subcategories.length} Subcategor${subcategories.length === 1 ? 'y' : 'ies'} — Select one to view products`;
    }
    return;
  }

  // Otherwise restore toolbar and product grid (inside a subcategory, 'all', or category with 0 subcategories)
  if (toolbar) toolbar.style.removeProperty('display');
  grid.style.removeProperty('display');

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
  const totalMatches = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalMatches / currentPageSize));
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;
  const startIdx = (currentPage - 1) * currentPageSize;
  const pageItems = filtered.slice(startIdx, startIdx + currentPageSize);

  if (pageCount) {
    pageCount.textContent = totalMatches > currentPageSize
      ? `${totalMatches} Verified Products • Showing ${startIdx + 1}–${Math.min(startIdx + currentPageSize, totalMatches)}`
      : `${totalMatches} Verified Product${totalMatches === 1 ? '' : 's'} Available`;
  }

  let pagBar = document.getElementById('category-pagination-bar');

  // 6. Handle empty state
  if (totalMatches === 0) {
    grid.innerHTML = '';
    if (pagBar) pagBar.style.display = 'none';
    if (emptyState) emptyState.style.display = 'block';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';

  // 7. Render Paginated Product Cards (24 per page default for fast DOM & mobile perf)
  grid.innerHTML = pageItems.map(product => createCategoryProductCardHtml(product)).join('');

  // 7B. Render / Update Pagination Bar
  if (!pagBar) {
    pagBar = document.createElement('nav');
    pagBar.id = 'category-pagination-bar';
    pagBar.setAttribute('aria-label', 'Product pagination');
    pagBar.style.cssText = 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.75rem;margin-top:1.5rem;padding:0.85rem 1rem;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:12px;';
    grid.parentNode?.insertBefore(pagBar, grid.nextSibling);
  }
  if (totalMatches > 12) {
    pagBar.style.display = 'flex';
    pagBar.innerHTML = `
      <div style="font-size:0.85rem;color:#4B5563;">
        Page <strong>${currentPage}</strong> of <strong>${totalPages}</strong>
        <span style="color:#9CA3AF;">(${totalMatches} products)</span>
      </div>
      <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
        <label style="font-size:0.8rem;color:#6B7280;display:flex;align-items:center;gap:0.35rem;">
          Per page
          <select id="category-page-size-select" class="sort-select" style="height:34px;padding:0 0.5rem;font-size:0.8rem;">
            ${[12, 24, 36, 48].map(sz => `<option value="${sz}" ${sz === currentPageSize ? 'selected' : ''}>${sz}</option>`).join('')}
          </select>
        </label>
        <button type="button" id="category-page-prev" class="btn btn-secondary btn-sm" style="height:34px;padding:0 0.85rem;" ${currentPage <= 1 ? 'disabled' : ''}>&larr; Prev</button>
        <button type="button" id="category-page-next" class="btn btn-secondary btn-sm" style="height:34px;padding:0 0.85rem;" ${currentPage >= totalPages ? 'disabled' : ''}>Next &rarr;</button>
      </div>
    `;
    pagBar.querySelector('#category-page-prev')?.addEventListener('click', () => {
      if (currentPage > 1) {
        currentPage--;
        renderProductsGrid(activeCatId, activeSubcatId);
        grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    pagBar.querySelector('#category-page-next')?.addEventListener('click', () => {
      if (currentPage < totalPages) {
        currentPage++;
        renderProductsGrid(activeCatId, activeSubcatId);
        grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    pagBar.querySelector('#category-page-size-select')?.addEventListener('change', (e) => {
      currentPageSize = Math.min(48, Math.max(12, Number(e.target.value) || 24));
      currentPage = 1;
      renderProductsGrid(activeCatId, activeSubcatId);
    });
  } else {
    pagBar.style.display = 'none';
  }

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
  const originalLabel = product.defaultSize || product.originalSize || (product.sizeUnit ? `Original (${product.sizeUnit})` : 'Original Size');
  // Default to Original Size (null) when product has its own original price so unchosen size bills original size & price
  let selectedVariant = (Number(product.price || 0) > 0) ? null : (variants.find(v => Number(v.stock || 0) > 0) || variants[0] || null);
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
            <div style="font-size:0.72rem;font-weight:800;letter-spacing:0.06em;color:var(--color-text-secondary);text-transform:uppercase;margin-bottom:0.35rem;">SIZE <span style="font-weight:500;text-transform:none;letter-spacing:0;">(Defaults to ${escapeHTML(originalLabel)})</span></div>
            <div style="display:flex;flex-wrap:wrap;gap:0.4rem;">
              ${Number(product.price || 0) > 0 ? `
                <button type="button" class="pdp-option-card ${!selectedVariant ? 'active' : ''}" data-cat-qv-var="__original__" style="padding:0.38rem 0.75rem;">
                  <span class="opt-title">${escapeHTML(originalLabel)}</span>
                </button>
              ` : ''}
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
      selectedVariant = btn.dataset.catQvVar === '__original__'
        ? null
        : (variants.find(v => String(v.id) === String(btn.dataset.catQvVar)) || null);
      body.querySelectorAll('[data-cat-qv-var]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const priceEl = body.querySelector('#cat-qv-price');
      if (priceEl) priceEl.textContent = formatINR(selectedVariant ? Number(selectedVariant.price) : Number(product.price));
    });
  });

  const addAction = body.querySelector('#modal-add-cart-action');
  addAction?.addEventListener('click', () => {
    const chosenPrice = selectedVariant ? Number(selectedVariant.price) : Number(product.price);
    const snapshot = { ...product, price: chosenPrice };
    const cfg = selectedVariant ? {
      unitPrice: chosenPrice,
      variantId: selectedVariant.id,
      variantLabel: selectedVariant.label,
      size: selectedVariant.label,
      attributes: selectedVariant.attributes || { Size: selectedVariant.label }
    } : (variants.length > 0 ? {
      unitPrice: chosenPrice,
      variantId: null,
      variantLabel: originalLabel,
      size: originalLabel,
      isDefaultSize: true
    } : null);
    addToCart(product.id, 1, snapshot, cfg);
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
    container.innerHTML = renderEmptyStateHtml({
      icon: 'cart',
      title: 'Your Cart is Empty',
      description: 'Browse verified architectural hardware, electric supplies, paints, and laminates.',
      actionLabel: 'Continue Shopping',
      actionHref: 'index.html#top-categories-bar-section',
      compact: true
    });
    return;
  }

  container.innerHTML = cart.map(item => {
    const itemKey = item.configKey || item.productId;
    const specSummary = formatCartItemSummary(item);
    return `
      <div class="cart-item" data-cart-item-id="${escapeHTML(itemKey)}" style="display:flex; gap:0.75rem; padding:0.75rem 0; border-bottom:1px solid #E5E0D8; align-items:center;">
        <div style="width:48px; height:48px; background:#F9FAFB; border-radius:8px; display:flex; align-items:center; justify-content:center; overflow:hidden; flex-shrink:0;">
          <img src="${escapeHTML(item.productSnapshot?.image || 'assets/images/placeholder.webp')}" alt="${escapeHTML(item.productSnapshot?.name || '')}" loading="lazy" decoding="async" style="max-width:100%; max-height:100%; object-fit:contain;" />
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

function syncDynamicCategoryNavigation() {
  const visibleCats = getVisibleStorefrontCategories();
  const catListEl = document.getElementById('header-cat-list');
  if (catListEl) {
    const visibleSet = new Set(visibleCats.map(c => c.id));
    catListEl.querySelectorAll('.header-cat-item[data-cat]').forEach(li => {
      li.style.display = visibleSet.has(li.dataset.cat) ? '' : 'none';
    });
    const lookbooksItem = catListEl.querySelector('a[href="catalogs.html"]')?.closest('li');
    visibleCats.forEach(cat => {
      if (!catListEl.querySelector(`.header-cat-item[data-cat="${CSS.escape(cat.id)}"]`)) {
        const subcats = getSubcategoriesForCategory(cat.id);
        const li = document.createElement('li');
        li.className = 'header-cat-item has-dropdown';
        li.dataset.cat = cat.id;
        li.innerHTML = `
          <a href="category.html?cat=${encodeURIComponent(cat.id)}" class="header-cat-link" data-cat-id="${escapeHTML(cat.id)}">
            <span class="header-cat-icon">${escapeHTML(cat.icon || '📦')}</span>
            <span class="header-cat-name">${escapeHTML(cat.name)}</span>
            <svg class="header-cat-chevron" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"></polyline></svg>
          </a>
          <div class="header-cat-dropdown" id="dropdown-${escapeHTML(cat.id)}">
            <div class="header-cat-dropdown-card">
              <div class="dropdown-dept-head">
                <span class="dropdown-dept-icon">${escapeHTML(cat.icon || '📦')}</span>
                <div class="dropdown-dept-info">
                  <div class="dropdown-dept-name">${escapeHTML(cat.name)}</div>
                  <div class="dropdown-dept-desc">${escapeHTML(cat.description || 'Devshree supplies')}</div>
                </div>
              </div>
              <ul class="dropdown-subcat-grid" data-subcat-grid="${escapeHTML(cat.id)}">
                ${subcats.map(s => `<li><a href="category.html?cat=${encodeURIComponent(cat.id)}&subcat=${encodeURIComponent(s.id)}" class="dropdown-subcat-link" data-cat-id="${escapeHTML(cat.id)}" data-subcat-id="${escapeHTML(s.id)}">${escapeHTML(s.name)}</a></li>`).join('')}
              </ul>
              <a href="category.html?cat=${encodeURIComponent(cat.id)}" class="dropdown-dept-all-btn" data-cat-id="${escapeHTML(cat.id)}">View All ${escapeHTML(cat.name)} &rarr;</a>
            </div>
          </div>
        `;
        if (lookbooksItem) catListEl.insertBefore(li, lookbooksItem);
        else catListEl.appendChild(li);
      }
    });
    initHeaderCatStrip();
  }

  const mobileDrawerNav = document.querySelector('#mobile-drawer .mobile-drawer-nav');
  if (mobileDrawerNav) {
    const lookbooksLink = mobileDrawerNav.querySelector('a[href="catalogs.html"]');
    visibleCats.forEach(cat => {
      const targetHref = `category.html?cat=${encodeURIComponent(cat.id)}`;
      if (!mobileDrawerNav.querySelector(`a[href="${targetHref}"]`)) {
        const a = document.createElement('a');
        a.href = targetHref;
        a.className = 'mobile-drawer-link';
        a.textContent = `${cat.icon || '📦'} ${cat.name}`;
        if (lookbooksLink) mobileDrawerNav.insertBefore(a, lookbooksLink);
        else mobileDrawerNav.appendChild(a);
      }
    });
  }

  const deptSwitcher = document.getElementById('category-dept-switcher');
  if (deptSwitcher) {
    const cats = getActiveCategories();
    deptSwitcher.innerHTML = `<option value="all">Categories: All</option>` +
      cats.map(c => `<option value="${escapeHTML(c.id)}">${escapeHTML(c.name)}</option>`).join('');
    deptSwitcher.value = activeCatId || 'all';
  }
}

/**
 * Setup Header Category Strip Interaction
 */
function initHeaderCatStrip() {
  const links = document.querySelectorAll('.header-cat-link, .dropdown-subcat-link, .dropdown-dept-all-btn');
  links.forEach(link => {
    if (link.dataset.catStripBound) return;
    link.dataset.catStripBound = '1';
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
    currentPage = 1;
    renderProductsGrid(activeCatId, activeSubcatId);
  });

  const debouncedCategorySearch = debounce(() => {
    const nextVal = searchInput?.value?.trim() || '';
    if (nextVal === currentSearchQuery) return;
    currentSearchQuery = nextVal;
    currentPage = 1;
    renderProductsGrid(activeCatId, activeSubcatId);
  }, 350);

  searchInput?.addEventListener('input', debouncedCategorySearch);

  sortSelect?.addEventListener('change', (e) => {
    currentSort = e.target.value;
    currentPage = 1;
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
