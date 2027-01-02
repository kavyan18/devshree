/**
 * DEVSHREE — HOMEPAGE CONTROLLER
 * Renders the 4 main categories, product showcases, quick view modal,
 * mini-cart slide-over drawer, reviews, search, and interactions.
 */

import { MOCK_CATEGORIES, MOCK_PRODUCTS, STORE_INFO } from './mock-data.js';
import { formatINR, calculateDiscount, escapeHTML, showToast, getStorage, setStorage } from './utils.js';
import { getDisplayBasePrice } from './pricing-engine.js?v=2.9.16';
import { renderCustomerFeedback, initFeedbackSystem, openFeedbackModal } from './feedback.js';
import {
  addToCart,
  getCart,
  updateQuantity,
  removeFromCart,
  getCartCount,
  getCartTotals,
  clearCart,
  initCartBadge,
  initStoreShippingSync,
  updateStorefrontShippingElements,
  formatCartItemSummary
} from './cart.js?v=2.9.16';
import { openQuickOptionsModal } from './quick-options-modal.js';
import { renderEmptyStateHtml, renderProductGridSkeletons } from './ux-helpers.js';
import { toggleWishlist, isInWishlist, getWishlistCount, initWishlistBadge } from './wishlist.js';
import {
  registerCustomer,
  loginCustomer,
  loginWithGoogle,
  logoutCustomer,
  resetPassword,
  getCurrentUser,
  listenAuthState,
  requireAuth,
  openAuthModal,
  closeAuthModal,
  switchAuthTab,
  updateHeaderAuthUI,
  isAdminEmail,
  checkIsUserAdmin,
  notifyAuthChange
} from './auth.js';
import {
  createOrderAndInvoice,
  openUserInvoicesModal,
  openInvoiceViewer,
  openOrderTrackingModal
} from './orders.js?v=2.9.16';
import { openCheckoutModal, closeCheckoutModal } from './checkout.js?v=2.9.16';
import {
  fetchCategories,
  fetchProducts,
  getProductById,
  getAllAvailableProducts,
  fetchProductFullDetails,
  seedFirestoreCatalog,
  isCatalogSeeded
} from './products.js';
export { getAllAvailableProducts };
import { setupOrderNotificationsListener } from './order-notifications.js';
import {
  DEVSHREE_CATALOGS,
  DEVSHREE_CATEGORIES,
  getActiveCatalogs,
  fetchActiveCatalogs,
  openPdfViewerModal,
  closePdfViewerModal
} from './catalogs-data.js';
import {
  DEFAULT_OFFERS,
  getActiveOffers
} from './offers-data.js';
import {
  getActiveCategories,
  getVisibleStorefrontCategories,
  getSubcategoriesForCategory,
  fetchAllCategoriesLive,
  fetchAllSubcategoriesLive,
  formatCategoryName,
  formatSubcategoryName
} from './categories-data.js?v=2.9.14';

// Helper to get all available products imported from products.js

/**
 * Handle mobile catalog synchronization via query string or hash
 */
function checkCatalogSyncUrl() {
  try {
    const url = new URL(window.location.href);
    const syncParam = url.searchParams.get('devshree_sync_catalog') || (url.hash.includes('devshree_sync_catalog=') ? new URLSearchParams(url.hash.substring(1)).get('devshree_sync_catalog') : null);
    if (syncParam) {
      const jsonStr = decodeURIComponent(escape(atob(syncParam)));
      const incomingProducts = JSON.parse(jsonStr);
      if (Array.isArray(incomingProducts) && incomingProducts.length > 0) {
        const existing = getStorage('devshree_cached_products', []);
        const map = new Map();
        existing.forEach(p => map.set(String(p.id), p));
        incomingProducts.forEach(p => map.set(String(p.id), p));
        const combined = Array.from(map.values());
        setStorage('devshree_cached_products', combined);
        showToast(`Store catalog synced! ${incomingProducts.length} product(s) added to your mobile store.`, 'success');

        url.searchParams.delete('devshree_sync_catalog');
        window.history.replaceState({}, document.title, url.pathname + (url.searchParams.toString() ? '?' + url.searchParams.toString() : ''));
      }
    }
  } catch (err) {
    console.warn('[Devshree] Catalog sync parameter error:', err);
  }
}

let currentCatalogOptions = {
  categoryId: '',
  subcategoryId: '',
  sortBy: 'featured',
  inStockOnly: false
};

async function initDevshreeHome() {
  // If we are not on the homepage (e.g. on category.html, catalogs.html), do not initialize homepage components
  if (!document.getElementById('bestsellers-grid') && !document.getElementById('top-categories-scroll')) {
    return;
  }

  // 1. Initialize all interactive UI controls immediately on 0ms first paint
  try { checkCatalogSyncUrl(); } catch (e) { }
  try { initHeaderAndNavigation(); } catch (e) { }
  try { initHeaderCategoryNav(); } catch (e) { }
  try { initSearchUI(); } catch (e) { }
  try { initAuthUI(); } catch (e) { }
  try { initTopCategoriesBar(); } catch (e) { }
  try { initCatalogToolbar(); } catch (e) { }
  try { renderSubcategorySidebar('', ''); } catch (e) { }
  try { initShopByCategoryRail(); } catch (e) { }
  try { initOffersCarousel(); } catch (e) { }
  try { initHomeCatalogsCarousel(); } catch (e) { }
  try { initSyncButton(); } catch (e) { }
  try { initQuickViewModal(); } catch (e) { }
  try { initCartDrawer(); } catch (e) { }
  try { initTrackingAndCheckoutModals(); } catch (e) { }
  try { initNewsletterForm(); } catch (e) { }

  // 2. Load live categories & subcategories FIRST (fast ~150ms) so new departments appear immediately
  // without waiting for the full product catalog download.
  const liveCatsPromise = fetchAllCategoriesLive().then(() => {
    try { initHeaderCategoryNav(); } catch (e) { }
    try { initTopCategoriesBar(); } catch (e) { }
    try { renderAllCategoriesMegaMenu(); } catch (e) { }
  }).catch(() => {});
  const liveSubcatsPromise = fetchAllSubcategoriesLive().then(() => {
    try { initHeaderCategoryNav(); } catch (e) { }
    try { renderAllCategoriesMegaMenu(); } catch (e) { }
  }).catch(() => {});

  // 3. Load catalog, product sections, and shipping sync in parallel
  await Promise.allSettled([
    liveCatsPromise,
    liveSubcatsPromise,
    renderCatalogGrid(),
    renderProductSections(),
    initStoreShippingSync()
  ]);
  try { initHeaderCategoryNav(); } catch (e) { }
  try { initTopCategoriesBar(); } catch (e) { }
  try { initShopByCategoryRail(); } catch (e) { }
  try { renderAllCategoriesMegaMenu(); } catch (e) { }
  try { renderCategories(); } catch (e) { }
  try { renderReviews(); } catch (e) { }
  try { initFeedbackSystem(); } catch (e) { }
  try { initCartBadge(); } catch (e) { }
  try { initWishlistBadge(); } catch (e) { }
  try { setupOrderNotificationsListener(); } catch (e) { }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initDevshreeHome);
} else {
  initDevshreeHome();
}

/**
 * Initialize Header, Mobile Drawer, and Search
 */
function initHeaderAndNavigation() {
  const menuBtn = document.getElementById('mobile-menu-btn');
  const drawer = document.getElementById('mobile-drawer');
  const overlay = document.getElementById('mobile-drawer-overlay');
  const closeBtn = document.getElementById('mobile-drawer-close');

  const openDrawer = () => {
    drawer?.classList.add('active');
    overlay?.classList.add('active');
    document.body.style.overflow = 'hidden';
  };

  const closeDrawer = () => {
    drawer?.classList.remove('active');
    overlay?.classList.remove('active');
    document.body.style.overflow = '';
  };

  menuBtn?.addEventListener('click', openDrawer);
  closeBtn?.addEventListener('click', closeDrawer);
  overlay?.addEventListener('click', closeDrawer);

  // Close mobile drawer when clicking a link
  drawer?.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', closeDrawer);
  });

  // Search forms fallback
  const bindSearch = (formId) => {
    const form = document.getElementById(formId);
    if (!form) return;

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = form.querySelector('input[type="search"]') || form.querySelector('input[name="q"]');
      const query = input?.value.trim();
      const catSelect = form.querySelector('select[name="category"]');
      const category = catSelect ? catSelect.value : '';

      if (!query && !category) {
        showToast('Please enter a product name, brand, or SKU to search.', 'info');
        return;
      }

      filterProductsByQuery(query, category);
    });
  };

  bindSearch('header-search-form');
  bindSearch('mobile-search-form');

  // Header wishlist button
  document.getElementById('header-wishlist-btn')?.addEventListener('click', () => {
    const count = getWishlistCount();
    if (count === 0) {
      showToast('Your wishlist is empty. Click the heart icon on any product to save it.', 'info');
    } else {
      showToast(`You have ${count} saved item(s) in your wishlist.`, 'info');
      document.getElementById('bestsellers-section')?.scrollIntoView({ behavior: 'smooth' });
    }
  });
}

/**
 * Initialize Master Search Experience
 * Includes live debounced autocomplete, category switching, popular suggestions,
 * keyboard navigation (Esc, Ctrl+K), and highlight matching.
 */
function initSearchUI() {
  const form = document.getElementById('master-search-form');
  const input = document.getElementById('master-search-input');
  const catSelect = document.getElementById('search-cat-select');
  const catLabel = document.getElementById('search-cat-label');
  const clearBtn = document.getElementById('search-clear-btn');
  const dropdown = document.getElementById('search-dropdown-panel');
  const headerSearchToggle = document.getElementById('header-search-toggle-btn');
  const searchSection = document.getElementById('site-search-section');

  if (!input || !dropdown) return;

  // Sync category select label
  const updateCatLabel = () => {
    if (!catSelect || !catLabel) return;
    const selectedOption = catSelect.options[catSelect.selectedIndex];
    catLabel.textContent = selectedOption ? selectedOption.text.replace(/^[0-9.]+\s*/, '') : 'All Categories';
  };
  catSelect?.addEventListener('change', () => {
    updateCatLabel();
    renderLiveSuggestions(input.value.trim());
  });
  updateCatLabel();

  // Highlight matching text in string
  const highlightMatch = (text, query) => {
    if (!query) return escapeHTML(text);
    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(${escapedQuery})`, 'gi');
    return escapeHTML(text).replace(regex, '<mark class="search-highlight">$1</mark>');
  };

  // Popular search items & category quick links for initial empty state
  const popularSearches = [
    { label: 'Godrej Brass Padlock', query: 'Brass Padlock', cat: 'cat-hardware' },
    { label: 'Havells Modular Switch', query: 'Modular Switch', cat: 'cat-electric' },
    { label: 'Astral CPVC Pipe', query: 'CPVC', cat: 'cat-plumbing' },
    { label: 'Asian Paints Royale', query: 'Royale', cat: 'cat-paints' },
    { label: 'Anchor 16A Socket', query: 'Socket', cat: 'cat-electric' },
    { label: 'Brass Ball Valve', query: 'Ball Valve', cat: 'cat-plumbing' }
  ];

  const quickCategories = [
    { id: 'cat-hardware', name: 'Hardware', count: '38 items', icon: '🔩' },
    { id: 'cat-electric', name: 'Electric', count: '42 items', icon: '⚡' },
    { id: 'cat-plumbing', name: 'Plumbing', count: '29 items', icon: '🚰' },
    { id: 'cat-paints', name: 'Paints', count: '34 items', icon: '🎨' },
    { id: 'cat-lamination', name: 'Lamination', count: '24 items', icon: '🪵' }
  ];

  // Render initial discovery state (Popular tags + Categories)
  const renderDiscoveryState = () => {
    dropdown.innerHTML = `
      <div class="search-dropdown-inner">
        <div class="search-dropdown-section">
          <div class="search-dropdown-heading">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
            </svg>
            <span>Trending Searches</span>
          </div>
          <div class="search-tags-row">
            ${popularSearches.map(item => `
              <button type="button" class="search-tag-chip" data-search-tag="${escapeHTML(item.query)}" data-search-cat="${item.cat}">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"></polyline>
                  <polyline points="17 6 23 6 23 12"></polyline>
                </svg>
                <span>${escapeHTML(item.label)}</span>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="search-dropdown-divider"></div>

        <div class="search-dropdown-section">
          <div class="search-dropdown-heading">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="7" height="7"></rect>
              <rect x="14" y="3" width="7" height="7"></rect>
              <rect x="14" y="14" width="7" height="7"></rect>
              <rect x="3" y="14" width="7" height="7"></rect>
            </svg>
            <span>Browse 4 Core Categories</span>
          </div>
          <div class="search-quick-cats-grid">
            ${quickCategories.map((c, idx) => `
              <button type="button" class="search-quick-cat-btn" data-category-filter="${c.id}">
                <span class="search-quick-cat-num">0${idx + 1}</span>
                <span class="search-quick-cat-icon">${c.icon}</span>
                <div class="search-quick-cat-info">
                  <span class="search-quick-cat-name">${escapeHTML(c.name)}</span>
                  <span class="search-quick-cat-count">${c.count}</span>
                </div>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="9 18 15 12 9 6"></polyline>
                </svg>
              </button>
            `).join('')}
          </div>
        </div>

        <div class="search-dropdown-footer">
          <span>Pro tip: Press <kbd>Esc</kbd> to close &bull; <kbd>Ctrl+K</kbd> to search anytime</span>
        </div>
      </div>
    `;

    // Bind chip clicks
    dropdown.querySelectorAll('[data-search-tag]').forEach(btn => {
      btn.addEventListener('click', () => {
        const query = btn.dataset.searchTag;
        const cat = btn.dataset.searchCat || '';
        input.value = query;
        if (catSelect && cat) {
          catSelect.value = cat;
          updateCatLabel();
        }
        updateClearBtn();
        closeDropdown();
        filterProductsByQuery(query, cat);
      });
    });

    dropdown.querySelectorAll('[data-category-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        const catId = btn.dataset.categoryFilter;
        closeDropdown();
        setCatalogCategoryFilter(catId);
      });
    });
  };

  // Render live products matching query
  const renderLiveSuggestions = (query) => {
    const trimmed = (query || '').trim();
    const selectedCat = catSelect ? catSelect.value : '';

    if (!trimmed) {
      renderDiscoveryState();
      return;
    }

    const lowerQuery = trimmed.toLowerCase();
    const allProds = getAllAvailableProducts();
    const matched = allProds.filter(p => {
      const matchCat = !selectedCat || p.categoryId === selectedCat;
      const matchText =
        p.name.toLowerCase().includes(lowerQuery) ||
        (p.brand && p.brand.toLowerCase().includes(lowerQuery)) ||
        (p.sku && p.sku.toLowerCase().includes(lowerQuery)) ||
        (p.description && p.description.toLowerCase().includes(lowerQuery));
      return matchCat && matchText;
    });

    if (matched.length === 0) {
      dropdown.innerHTML = `
        <div class="search-dropdown-inner">
          <div class="search-empty-state">
            <div class="search-empty-icon">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                <line x1="8" y1="11" x2="14" y2="11"></line>
              </svg>
            </div>
            <h4>No products found for "${escapeHTML(trimmed)}"</h4>
            <p>Try searching with broader terms like <strong>Switch</strong>, <strong>Padlock</strong>, <strong>CPVC</strong>, or <strong>Paint</strong>.</p>
            ${selectedCat ? `<button type="button" class="btn btn-outline btn-sm" id="search-clear-cat-btn" style="margin-top:0.75rem;">Search All Categories Instead</button>` : ''}
          </div>
        </div>
      `;

      dropdown.querySelector('#search-clear-cat-btn')?.addEventListener('click', () => {
        if (catSelect) {
          catSelect.value = '';
          updateCatLabel();
          renderLiveSuggestions(input.value.trim());
        }
      });
      return;
    }

    const topMatches = matched.slice(0, 5);
    const catNameMap = {
      'cat-hardware': 'Hardware',
      'cat-electrical': 'Electrical',
      'cat-plumbing': 'Plumbing',
      'cat-paints': 'Paints'
    };

    dropdown.innerHTML = `
      <div class="search-dropdown-inner">
        <div class="search-results-header">
          <span class="search-results-count">
            Found <strong>${matched.length}</strong> product${matched.length === 1 ? '' : 's'}
            ${selectedCat ? `<span class="search-cat-active-pill">${catNameMap[selectedCat] || ''}</span>` : ''}
          </span>
          <span class="search-results-hint">Click item to view details</span>
        </div>

        <div class="search-results-list">
          ${topMatches.map(product => {
      return `
              <div class="search-result-row" data-product-id="${product.id}" tabindex="0">
                <div class="search-result-thumb">
                  <img src="${product.image}" alt="${escapeHTML(product.name)}" loading="lazy" />
                </div>
                <div class="search-result-body">
                  <div class="search-result-title">${highlightMatch(product.name, trimmed)}</div>
                  <div class="search-result-meta">
                    <span class="search-meta-brand">${escapeHTML(product.brand || '')}</span>
                    <span class="search-meta-bullet">&bull;</span>
                    <span class="search-meta-cat">${catNameMap[product.categoryId] || 'Devshree'}</span>
                    <span class="search-meta-bullet">&bull;</span>
                    <span class="search-meta-sku">SKU: ${escapeHTML(product.sku)}</span>
                  </div>
                </div>
                <div class="search-result-right">
                  <div class="search-result-price-box">
                    <span class="search-result-price">${formatINR(product.price)}</span>
                    ${product.compareAtPrice ? `<span class="search-result-orig-price">${formatINR(product.compareAtPrice)}</span>` : ''}
                  </div>
                  <button type="button" class="search-result-quick-add" data-quick-add-id="${product.id}" title="Add to cart" aria-label="Add to cart">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                      <line x1="12" y1="5" x2="12" y2="19"></line>
                      <line x1="5" y1="12" x2="19" y2="12"></line>
                    </svg>
                  </button>
                </div>
              </div>
            `;
    }).join('')}
        </div>

        <div class="search-dropdown-action-bar">
          <button type="button" class="search-see-all-btn" id="search-see-all-btn">
            <span>View all ${matched.length} product${matched.length === 1 ? '' : 's'} in catalog</span>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <line x1="5" y1="12" x2="19" y2="12"></line>
              <polyline points="12 5 19 12 12 19"></polyline>
            </svg>
          </button>
        </div>
      </div>
    `;

    // Row click -> opens Quick View modal
    dropdown.querySelectorAll('.search-result-row').forEach(row => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('.search-result-quick-add')) return;
        const pid = row.dataset.productId;
        if (pid) {
          closeDropdown();
          openQuickView(pid);
        }
      });
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const pid = row.dataset.productId;
          if (pid) {
            closeDropdown();
            openQuickView(pid);
          }
        }
      });
    });

    // Quick add to cart button inside search row
    dropdown.querySelectorAll('[data-quick-add-id]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const pid = btn.dataset.quickAddId;
        const allProds = getAllAvailableProducts();
        const p = allProds.find(item => String(item.id) === String(pid));
        if (p) {
          addToCart(p.id, 1, p);
          btn.innerHTML = `
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#22C55E" stroke-width="2.5">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          `;
          btn.classList.add('added');
          setTimeout(() => {
            btn.innerHTML = `
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <line x1="12" y1="5" x2="12" y2="19"></line>
                <line x1="5" y1="12" x2="19" y2="12"></line>
              </svg>
            `;
            btn.classList.remove('added');
          }, 1500);
        }
      });
    });

    // See all in catalog button
    dropdown.querySelector('#search-see-all-btn')?.addEventListener('click', () => {
      closeDropdown();
      filterProductsByQuery(trimmed, selectedCat);
    });
  };

  const openDropdown = () => {
    dropdown.style.display = 'block';
    dropdown.classList.add('active');
    input.setAttribute('aria-expanded', 'true');
    renderLiveSuggestions(input.value.trim());
  };

  const closeDropdown = () => {
    dropdown.classList.remove('active');
    dropdown.style.display = 'none';
    input.setAttribute('aria-expanded', 'false');
  };

  const updateClearBtn = () => {
    if (!clearBtn) return;
    clearBtn.style.display = input.value.trim() ? 'flex' : 'none';
  };

  let debounceTimer = null;
  let searchAbortCtrl = null;
  let lastAutocompleteKey = '';
  let searchRequestSeq = 0;

  const ensureSearchSpinner = () => {
    let sp = form.querySelector('.ds-search-spinner');
    if (!sp) {
      sp = document.createElement('span');
      sp.className = 'ds-search-spinner';
      sp.setAttribute('aria-hidden', 'true');
      sp.style.cssText = 'display:none;width:15px;height:15px;border:2px solid #E5E7EB;border-top-color:#ED2024;border-radius:50%;animation:dsSpin 0.65s linear infinite;flex-shrink:0;margin-right:6px;';
      const clearParent = clearBtn?.parentNode || form;
      if (clearBtn) clearParent.insertBefore(sp, clearBtn);
      else form.appendChild(sp);
    }
    return sp;
  };

  input.addEventListener('input', () => {
    updateClearBtn();
    clearTimeout(debounceTimer);
    const val = input.value.trim();
    const cat = catSelect ? catSelect.value : '';
    const key = `${cat}::${val.toLowerCase()}`;
    if (key === lastAutocompleteKey && val.length > 0) return;

    const sp = ensureSearchSpinner();
    sp.style.display = val.length > 0 ? 'inline-block' : 'none';

    // Cancel any in-flight remote autocomplete request when user keeps typing
    if (searchAbortCtrl) {
      try { searchAbortCtrl.abort(); } catch (_) {}
      searchAbortCtrl = null;
    }

    debounceTimer = setTimeout(async () => {
      const seq = ++searchRequestSeq;
      lastAutocompleteKey = key;
      openDropdown();

      // Only hit paginated server API when local catalog doesn't already satisfy or query is 2+ chars
      const localCount = getAllAvailableProducts().length;
      if (val.length >= 2 && localCount >= 100 && typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
        searchAbortCtrl = new AbortController();
        try {
          const qs = new URLSearchParams({ search: val, limit: '12', page: '1' });
          if (cat && cat !== 'all') qs.set('category', cat);
          const res = await fetch(`/api/public/products?${qs.toString()}`, { signal: searchAbortCtrl.signal });
          if (seq !== searchRequestSeq || !res.ok) return;
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }
      if (seq === searchRequestSeq) {
        sp.style.display = 'none';
      }
    }, 350);
  });

  input.addEventListener('focus', () => {
    openDropdown();
  });

  clearBtn?.addEventListener('click', () => {
    input.value = '';
    updateClearBtn();
    input.focus();
    openDropdown();
  });

  // Close dropdown on click outside
  document.addEventListener('click', (e) => {
    if (!form.contains(e.target) && !dropdown.contains(e.target) && e.target !== headerSearchToggle) {
      closeDropdown();
    }
  });

  // Keyboard shortcut Ctrl+K or / to search
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      focusSearch();
    } else if (e.key === '/' && document.activeElement !== input && !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) {
      e.preventDefault();
      focusSearch();
    } else if (e.key === 'Escape' && dropdown.classList.contains('active')) {
      closeDropdown();
      input.blur();
    }
  });

  const focusSearch = () => {
    if (searchSection) {
      searchSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    input.focus();
    openDropdown();
    form.classList.add('search-spotlight-pulse');
    setTimeout(() => form.classList.remove('search-spotlight-pulse'), 1200);
  };

  headerSearchToggle?.addEventListener('click', (e) => {
    e.preventDefault();
    focusSearch();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const query = input.value.trim();
    const category = catSelect ? catSelect.value : '';
    closeDropdown();

    if (!query && !category) {
      showToast('Please enter a product name, brand, or SKU to search.', 'info');
      return;
    }

    filterProductsByQuery(query, category);
  });
}

/**
 * Filter products on the page according to search criteria
 */
function filterProductsByQuery(query, category) {
  const lowerQuery = (query || '').toLowerCase();
  const allProds = getAllAvailableProducts();
  const matched = allProds.filter(p => {
    const matchCat = !category || p.categoryId === category;
    const matchText = !query ||
      p.name.toLowerCase().includes(lowerQuery) ||
      p.brand.toLowerCase().includes(lowerQuery) ||
      p.sku.toLowerCase().includes(lowerQuery) ||
      p.description.toLowerCase().includes(lowerQuery);
    return matchCat && matchText;
  });

  // Sync category toolbar tab if category specified
  if (category) {
    currentCatalogOptions.categoryId = category;
    document.querySelectorAll('[data-catalog-cat]').forEach(tab => {
      tab.classList.toggle('active', tab.dataset.catalogCat === category);
    });
  }

  const section = document.getElementById('bestsellers-grid');
  if (section) {
    if (matched.length === 0) {
      section.innerHTML = `<div style="grid-column: 1 / -1;">${renderEmptyStateHtml({
        icon: 'search',
        title: `No products found matching "${query}"`,
        description: 'Try searching for terms like "Switch", "Padlock", "Valve", or "Emulsion".',
        actionLabel: 'Clear Search & Filters',
        actionId: 'reset-search-btn'
      })}</div>`;
      document.getElementById('reset-search-btn')?.addEventListener('click', () => {
        const input = document.getElementById('master-search-input');
        const catSelect = document.getElementById('search-cat-select');
        const catLabel = document.getElementById('search-cat-label');
        if (input) input.value = '';
        if (catSelect) catSelect.value = '';
        if (catLabel) catLabel.textContent = 'All Categories';
        document.getElementById('search-clear-btn')?.setAttribute('style', 'display:none;');
        currentCatalogOptions.categoryId = '';
        document.querySelectorAll('[data-catalog-cat]').forEach(tab => {
          tab.classList.toggle('active', tab.dataset.catalogCat === '');
        });
        renderProductSections();
      });
    } else {
      section.innerHTML = matched.map(createProductCardHtml).join('');
      bindProductCardEvents(section);
      showToast(`Found ${matched.length} product(s) matching your search.`, 'info');
    }

    document.getElementById('bestsellers-section')?.scrollIntoView({ behavior: 'smooth' });
  }
}

/**
 * Render the 4 Core Product Categories in Exact Specified Order:
 * 1. Hardware, 2. Electrical, 3. Plumbing, 4. Paints
 */
async function renderCategories() {
  const grid = document.getElementById('categories-grid');
  if (!grid) return;

  // Exactly 4 circular categories in customer-requested order:
  // 1. Hardware, 2. Electrical, 3. Plumbing, 4. Paints
  const circularItems = [
    { id: 'cat-hardware', name: 'Hardware', count: '38+ items', img: 'assets/images/cat_hardware.jpg', order: '01' },
    { id: 'cat-electrical', name: 'Electrical', count: '42+ items', img: 'assets/images/cat_electrical.jpg', order: '02' },
    { id: 'cat-plumbing', name: 'Plumbing', count: '29+ items', img: 'assets/images/cat_plumbing.jpg', order: '03' },
    { id: 'cat-paints', name: 'Paints', count: '34+ items', img: 'assets/images/cat_paints.jpg', order: '04' }
  ];

  grid.innerHTML = circularItems.map(item => `
    <a href="#bestsellers-section" class="category-circle-item" data-category-filter="${item.id}" title="${escapeHTML(item.name)} Products">
      <div class="category-circle-thumb">
        <span class="category-circle-order-badge">${item.order}</span>
        <img src="${item.img}" alt="${escapeHTML(item.name)}" loading="lazy" />
      </div>
      <span class="category-circle-name">${escapeHTML(item.name)}</span>
      <span class="category-circle-count">${escapeHTML(item.count)}</span>
    </a>
  `).join('');

  // Category card click filters the catalog grid
  document.querySelectorAll('[data-category-filter]').forEach(elem => {
    elem.addEventListener('click', (e) => {
      e.preventDefault();
      const catId = elem.dataset.categoryFilter;
      setCatalogCategoryFilter(catId);
    });
  });
}

/**
 * Create reusable HTML for a single product card (Befurbe-Inspired Clean Layout)
 */
export function createProductCardHtml(product) {
  const activeVars = Array.isArray(product.variants) ? product.variants.filter(v => v.isAvailable !== false) : [];
  const variantCount = product.variantCount > 0 ? product.variantCount : activeVars.length;
  const hasVariants = variantCount > 0;
  const effectivePrice = (hasVariants && product.minVariantPrice != null) ? Number(product.minVariantPrice) : getDisplayBasePrice(product);
  const rawCompare = (hasVariants && product.minVariantComparePrice != null) ? Number(product.minVariantComparePrice) : product.compareAtPrice;
  const discount = calculateDiscount(effectivePrice, rawCompare, product.discountPercentage);
  const inWishlist = isInWishlist(product.id);
  const comparePrice = rawCompare || (discount > 0 ? Math.round(effectivePrice / (1 - discount / 100)) : null);
  const productUrl = `product.html?id=${encodeURIComponent(product.id)}`;

  let badgeHtml = '';
  if (discount > 0) {
    badgeHtml += `<span class="badge badge-discount">${discount}% OFF</span>`;
  }
  if (product.isBestseller) {
    badgeHtml += `<span class="badge badge-bestseller">BESTSELLER</span>`;
  } else if (product.isNew) {
    badgeHtml += `<span class="badge badge-new">NEW</span>`;
  }

  return `
    <article class="product-card befurbe-card" data-product-id="${escapeHTML(product.id)}">
      <div class="product-img-wrap">
        <div class="product-badge-stack">
          ${badgeHtml}
        </div>
        <button 
          class="product-wishlist-btn ${inWishlist ? 'active' : ''}" 
          data-wishlist-btn 
          data-product-id="${escapeHTML(product.id)}"
          title="${inWishlist ? 'Remove from wishlist' : 'Add to wishlist'}"
          aria-label="${inWishlist ? 'Remove from wishlist' : 'Add to wishlist'}"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="${inWishlist ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
          </svg>
        </button>
        <a href="${productUrl}" class="product-img-link" aria-label="${escapeHTML(product.name)}">
          <img 
            src="${escapeHTML(product.image || 'assets/images/logo.png')}" 
            alt="${escapeHTML(product.name)}" 
            class="product-img" 
            loading="lazy"
            decoding="async"
          />
        </a>
      </div>

      <div class="product-body">
        <div class="product-category-brand">
          <span class="product-brand">${escapeHTML(product.brand || 'DEVSHREE')}</span>
          ${hasVariants ? `<span class="price-options-hint">${variantCount} options</span>` : ''}
        </div>

        <h3 class="product-title">
          <a href="${productUrl}">
            ${escapeHTML(product.name)}
          </a>
        </h3>

        <div class="product-price-block">
          <span class="price-current">${hasVariants ? `<span class="price-from-prefix">From </span>` : ''}${formatINR(effectivePrice)}</span>
          ${comparePrice && comparePrice > effectivePrice ? `<span class="price-original">${formatINR(comparePrice)}</span>` : ''}
        </div>
      </div>
    </article>
  `;
}

/**
 * Render SVG star rating
 */
function renderStars(rating) {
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
 * Render Product Grids (Live Firestore Catalog, New Arrivals, Special Offers)
 */
async function renderProductSections() {
  await renderCatalogGrid();

  const newArrivalsGrid = document.getElementById('new-arrivals-grid');
  const dealsGrid = document.getElementById('deals-grid');

  if (newArrivalsGrid) {
    let newItems = await fetchProducts({ sortBy: 'newest' });
    if (!newItems || newItems.length === 0) {
      newItems = (await fetchProducts()).slice(0, 4);
    }
    newArrivalsGrid.innerHTML = newItems.slice(0, 4).map(createProductCardHtml).join('');
    bindProductCardEvents(newArrivalsGrid);
  }

  if (dealsGrid) {
    const allProducts = await fetchProducts();
    let deals = allProducts.filter(p => calculateDiscount(p.price, p.compareAtPrice, p.discountPercentage) >= 10).slice(0, 4);
    if (!deals || deals.length === 0) {
      deals = allProducts.slice(0, 4);
    }
    dealsGrid.innerHTML = deals.map(createProductCardHtml).join('');
    bindProductCardEvents(dealsGrid);
  }
}

/**
 * Render the main interactive catalog grid
 */
async function renderCatalogGrid() {
  const bestsellersGrid = document.getElementById('bestsellers-grid');
  if (!bestsellersGrid) return;

  // 1. Immediately bind events to any pre-rendered cards in DOM
  bindProductCardEvents(bestsellersGrid);

  // 2. If the grid has no cards yet, immediately populate from local products (0ms instant render)
  if (!bestsellersGrid.querySelector('.product-card')) {
    const instantProds = getAllAvailableProducts();
    if (instantProds && instantProds.length > 0) {
      bestsellersGrid.innerHTML = instantProds.slice(0, 8).map(createProductCardHtml).join('');
      bindProductCardEvents(bestsellersGrid);
    }
  }

  // 3. Fetch latest products from database / catalog service
  try {
    const products = await fetchProducts(currentCatalogOptions);

    if (products.length === 0) {
      bestsellersGrid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 3rem 1rem; background: #FFF; border-radius: var(--radius-md); border: 1px dashed var(--color-border);">
          <p style="font-size: 1.1rem; color: var(--color-navy); font-weight: 600; margin-bottom: 0.5rem;">No products match the selected filters.</p>
          <button id="reset-catalog-filter-btn" class="btn btn-outline btn-sm">Clear Filters</button>
        </div>
      `;
      bestsellersGrid.querySelector('#reset-catalog-filter-btn')?.addEventListener('click', () => {
        setCatalogCategoryFilter('');
      });
    } else {
      bestsellersGrid.innerHTML = products.map(createProductCardHtml).join('');
      bindProductCardEvents(bestsellersGrid);
    }
  } catch (err) {
    console.warn('[Devshree] Catalog grid fetch error, preserving existing cards:', err);
  }
}

/**
 * Bind click events for Add to Cart, Buy Now, Wishlist, and Quick View
 */
function bindProductCardEvents(container) {
  if (!container) return;

  container.querySelectorAll('[data-add-cart-btn]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pid = btn.dataset.productId;
      if (pid) {
        const allProds = getAllAvailableProducts();
        const p = allProds.find(item => String(item.id) === String(pid));
        if (p && (Number(p.variantCount || 0) > 0 || (Array.isArray(p.variants) && p.variants.length > 0))) {
          openQuickOptionsModal(p);
          return;
        }
        addToCart(pid, 1, p || null);
        openCartDrawer();
      }
    });
  });

  container.querySelectorAll('[data-buy-now-btn]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pid = btn.dataset.productId;
      if (pid) {
        const allProds = getAllAvailableProducts();
        const p = allProds.find(item => String(item.id) === String(pid));
        addToCart(pid, 1, p || null);
        handleInstantCheckout();
      }
    });
  });

  container.querySelectorAll('[data-wishlist-btn]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const pid = btn.dataset.productId;
      if (pid) toggleWishlist(pid);
    });
  });

  container.querySelectorAll('[data-open-options-id]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const pid = btn.dataset.openOptionsId;
      if (pid) openQuickOptionsModal(pid);
    });
  });

  container.querySelectorAll('[data-quick-view-btn]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const pid = btn.dataset.productId;
      if (pid) openQuickView(pid);
    });
  });

  container.querySelectorAll('.btn-product-review-trigger').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const pid = btn.dataset.reviewProductId;
      const pname = btn.dataset.reviewProductName || '';
      openFeedbackModal(pid, pname);
    });
  });
}

/**
 * Instant Checkout Flow ("Buy Now")
 * Opens the interactive multi-step checkout modal with real address & payment
 */
function handleInstantCheckout() {
  openCheckoutModal();
}

/**
 * Initialize Stage 3 Interactive Catalog Controls
 */
function initCatalogToolbar() {
  const tabs = document.querySelectorAll('[data-catalog-cat]');
  const sortSelect = document.getElementById('catalog-sort-select');
  const sizeFilterEl = document.getElementById('catalog-size-filter');
  const priceFilterEl = document.getElementById('catalog-price-filter');
  const stockFilterEl = document.getElementById('catalog-stock-filter');
  const stockCheckbox = document.getElementById('catalog-stock-checkbox');

  // Populate dynamic Size options from available product variants
  if (sizeFilterEl) {
    const sizesSet = new Set();
    getAllAvailableProducts().forEach(p => {
      (p.variants || []).forEach(v => {
        if (v.isAvailable === false) return;
        if (v.attributes && v.attributes.Size) sizesSet.add(String(v.attributes.Size));
        else if (v.label) sizesSet.add(String(v.label));
      });
    });
    if (sizesSet.size > 0) {
      sizeFilterEl.innerHTML = `<option value="all">Size: All</option>` +
        Array.from(sizesSet).slice(0, 30).map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join('');
    }
    sizeFilterEl.addEventListener('change', (e) => {
      currentCatalogOptions.sizeFilter = e.target.value;
      renderCatalogGrid();
    });
  }

  priceFilterEl?.addEventListener('change', (e) => {
    const val = e.target.value;
    if (val === 'all') {
      delete currentCatalogOptions.minPrice;
      delete currentCatalogOptions.maxPrice;
    } else {
      const [minP, maxP] = val.split('-').map(Number);
      currentCatalogOptions.minPrice = minP;
      currentCatalogOptions.maxPrice = maxP;
    }
    renderCatalogGrid();
  });

  stockFilterEl?.addEventListener('change', (e) => {
    const val = e.target.value;
    if (val === 'all') delete currentCatalogOptions.stockFilter;
    else currentCatalogOptions.stockFilter = val;
    renderCatalogGrid();
  });
  const clearFilterBtn = document.getElementById('btn-clear-active-filter');

  tabs.forEach(btn => {
    btn.addEventListener('click', () => {
      const catId = btn.dataset.catalogCat;
      setCatalogCategoryFilter(catId);
    });
  });

  clearFilterBtn?.addEventListener('click', () => {
    setCatalogCategoryFilter('');
    const activeChip = document.getElementById('catalog-active-filter-indicator');
    if (activeChip) activeChip.style.display = 'none';
  });

  sortSelect?.addEventListener('change', () => {
    currentCatalogOptions.sortBy = sortSelect.value;
    renderCatalogGrid();
  });

  stockCheckbox?.addEventListener('change', () => {
    currentCatalogOptions.inStockOnly = stockCheckbox.checked;
    renderCatalogGrid();
  });
}

/**
 * Initialize Top Categories Horizontal Scrollbar (Flipkart/Amazon Reference Style)
 */
function getCategoryProductCount(catId, allProds = []) {
  return allProds.filter(p => {
    const pCat = String(p.categoryId || '').toLowerCase();
    const target = String(catId || '').toLowerCase();
    if (pCat === target) return true;
    if ((target === 'cat-electric' || target === 'cat-electrical') && (pCat === 'cat-electric' || pCat === 'cat-electrical')) return true;
    return false;
  }).length;
}

function renderAllCategoriesMegaMenu() {
  const wrap = document.getElementById('all-categories-mega-wrap');
  const btn = document.getElementById('btn-all-categories-mega');
  const leftEl = document.getElementById('all-cats-mega-left');
  const rightEl = document.getElementById('all-cats-mega-right');
  if (!wrap || !btn || !leftEl || !rightEl) return;

  const cats = getVisibleStorefrontCategories();
  const allProds = getAllAvailableProducts() || [];

  if (cats.length === 0) {
    leftEl.innerHTML = `<div style="padding:1rem;font-size:0.82rem;color:#6E685F;">No categories available yet. Add categories in Admin.</div>`;
    rightEl.innerHTML = '';
    return;
  }

  let activeCatId = cats[0].id;

  const renderRightPane = (catId) => {
    const cat = cats.find(c => c.id === catId) || cats[0];
    if (!cat) return;
    const subcats = getSubcategoriesForCategory(cat.id);
    const catProducts = allProds.filter(p => {
      const pCat = String(p.categoryId || '').toLowerCase();
      const target = String(cat.id || '').toLowerCase();
      if (pCat === target) return true;
      if ((target === 'cat-electric' || target === 'cat-electrical') && (pCat === 'cat-electric' || pCat === 'cat-electrical')) return true;
      return false;
    });
    const count = catProducts.length;
    const previewProds = catProducts.slice(0, 4);

    rightEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;border-bottom:1px solid #E5E7EB;padding-bottom:0.65rem;">
        <div>
          <div style="font-size:1rem;font-weight:800;color:#111111;">${escapeHTML(cat.icon || '📦')} ${escapeHTML(cat.name)}</div>
          <div style="font-size:0.78rem;color:#6E685F;">${escapeHTML(cat.description || 'Verified Devshree supplies')}</div>
        </div>
        <a href="category.html?cat=${encodeURIComponent(cat.id)}" class="btn btn-primary btn-sm" style="white-space:nowrap;font-size:0.78rem;">
          See all (${count}) &rarr;
        </a>
      </div>
      <div class="all-cats-mega-subgrid">
        ${subcats.length > 0 ? subcats.map(sub => `
          <a href="category.html?cat=${encodeURIComponent(cat.id)}&subcat=${encodeURIComponent(sub.id)}" class="all-cats-mega-sublink">
            <span>${escapeHTML(sub.name)}</span>
            <span style="color:#ED2024;">&rsaquo;</span>
          </a>
        `).join('') : `<div style="grid-column:1/-1;font-size:0.82rem;color:#6E685F;">Browse all ${escapeHTML(cat.name)} products</div>`}
      </div>
      ${previewProds.length > 0 ? `
        <div class="mega-preview-section">
          <div class="mega-preview-heading">Popular in ${escapeHTML(cat.name)}</div>
          <div class="mega-preview-grid">
            ${previewProds.map(p => {
              const pPrice = (p.minVariantPrice != null && Number(p.variantCount || 0) > 0) ? Number(p.minVariantPrice) : getDisplayBasePrice(p);
              return `
                <a href="product.html?id=${encodeURIComponent(p.id)}" class="mega-preview-card">
                  <div class="mega-preview-img-wrap">
                    <img src="${escapeHTML(p.image || 'assets/images/logo.png')}" alt="${escapeHTML(p.name)}" loading="lazy" decoding="async" />
                  </div>
                  <div class="mega-preview-title">${escapeHTML(p.name)}</div>
                  <div class="mega-preview-price">${formatINR(pPrice)}</div>
                </a>
              `;
            }).join('')}
          </div>
        </div>
      ` : ''}
    `;
  };

  leftEl.innerHTML = cats.map((cat, idx) => {
    const count = getCategoryProductCount(cat.id, allProds);
    return `
      <button type="button" class="all-cats-mega-cat-btn ${idx === 0 ? 'active' : ''}" data-mega-cat="${escapeHTML(cat.id)}">
        <span style="display:flex;align-items:center;gap:8px;min-width:0;">
          <span>${escapeHTML(cat.icon || '📦')}</span>
          <span>${escapeHTML(cat.name)}</span>
        </span>
        <span class="all-cats-mega-count">${count}</span>
      </button>
    `;
  }).join('');

  renderRightPane(activeCatId);

  leftEl.querySelectorAll('[data-mega-cat]').forEach(catBtn => {
    const activate = () => {
      activeCatId = catBtn.dataset.megaCat;
      leftEl.querySelectorAll('[data-mega-cat]').forEach(b => b.classList.remove('active'));
      catBtn.classList.add('active');
      renderRightPane(activeCatId);
    };
    catBtn.addEventListener('mouseenter', activate);
    catBtn.addEventListener('click', () => {
      window.location.href = `category.html?cat=${encodeURIComponent(catBtn.dataset.megaCat)}`;
    });
  });

  if (!btn.dataset.megaBound) {
    btn.dataset.megaBound = '1';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = wrap.classList.toggle('open');
      btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });
    document.addEventListener('click', (e) => {
      if (!wrap.contains(e.target)) {
        wrap.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
      }
    });
  }
}

function initTopCategoriesBar() {
  const container = document.getElementById('top-categories-scroll');
  const prevBtn = document.getElementById('top-cat-scroll-prev');
  const nextBtn = document.getElementById('top-cat-scroll-next');
  if (!container) return;

  // Ensure sibling extra-cards grid exists directly below the 5-box hero Bento grid
  let extraGrid = document.getElementById('top-categories-extra-grid');
  if (!extraGrid && container.parentElement) {
    extraGrid = document.createElement('div');
    extraGrid.id = 'top-categories-extra-grid';
    extraGrid.className = 'bento-categories-extra-grid';
    extraGrid.style.display = 'none';
    container.insertAdjacentElement('afterend', extraGrid);
  }

  const cats = getVisibleStorefrontCategories();
  const allProds = getAllAvailableProducts() || [];

  const defaultSubs = {
    'cat-hardware': 'Handles, Locks, Hinges & Fittings',
    'cat-electric': 'Switches, Wires & LED',
    'cat-electrical': 'Switches, Wires & LED',
    'cat-plumbing': 'Pipes, Valves & Taps',
    'cat-paints': 'Emulsions, Putty & Shades',
    'cat-lamination': 'Mica, Acrylic & Edge Bands'
  };

  const buildBentoCardHtml = (cat, idx, isFeatured) => {
    const rawImg = cat.imageUrl || cat.image || '';
    const isFallback = !rawImg || rawImg.includes('placeholder.webp') || rawImg.includes('logo.png');
    const imgSrc = isFallback ? 'assets/images/logo.png' : rawImg;
    const catProds = allProds.filter(p => {
      const pCat = String(p.categoryId || '').toLowerCase();
      const target = String(cat.id || '').toLowerCase();
      if (pCat === target) return true;
      if ((target === 'cat-electric' || target === 'cat-electrical') && (pCat === 'cat-electric' || pCat === 'cat-electrical')) return true;
      return false;
    });

    const subText = catProds.length > 0
      ? `${catProds.length} product${catProds.length === 1 ? '' : 's'} available`
      : (defaultSubs[cat.id] || cat.description || 'Explore range');

    const toneClass = `bento-tone-${(idx % 5) + 1}`;
    const featuredClass = isFeatured ? 'bento-cat-card--featured' : '';
    const imgClass = isFallback ? 'bento-cat-img bento-cat-img--fallback' : 'bento-cat-img';

    return `
      <a href="category.html?cat=${encodeURIComponent(cat.id)}" class="bento-cat-card ${featuredClass} ${toneClass}" data-top-cat="${escapeHTML(cat.id)}" data-catalog-cat="${escapeHTML(cat.id)}" title="${escapeHTML(cat.name)}">
        <div class="bento-cat-media">
          ${isFeatured ? `<span class="bento-cat-popular-pill">⭐ Popular</span>` : ''}
          <img src="${escapeHTML(imgSrc)}" alt="${escapeHTML(cat.name)}" class="${imgClass}" loading="eager" decoding="async" />
        </div>
        <div class="bento-cat-footer">
          <div>
            <span class="bento-cat-name">${escapeHTML(cat.name)}</span>
            <span class="bento-cat-sub">${escapeHTML(subText)}</span>
          </div>
          <span class="bento-cat-cta">Shop now &rarr;</span>
        </div>
      </a>
    `;
  };

  if (cats.length === 0) {
    container.innerHTML = `<div style="padding:1rem;color:#6E685F;font-size:0.86rem;">No categories configured yet. Add categories in Admin Console.</div>`;
    if (extraGrid) {
      extraGrid.style.display = 'none';
      extraGrid.innerHTML = '';
    }
  } else {
    const primaryCats = cats.slice(0, 5);
    const extraCats = cats.slice(5);
    container.innerHTML = primaryCats.map((cat, idx) => buildBentoCardHtml(cat, idx, idx === 0)).join('');
    if (extraGrid) {
      if (extraCats.length > 0) {
        extraGrid.dataset.extraCount = String(extraCats.length);
        extraGrid.style.display = 'grid';
        extraGrid.innerHTML = extraCats.map((cat, i) => buildBentoCardHtml(cat, 5 + i, false)).join('');
      } else {
        extraGrid.style.display = 'none';
        extraGrid.innerHTML = '';
        delete extraGrid.dataset.extraCount;
      }
    }
  }

  // Desktop Scroll Controls (if present)
  if (prevBtn && !prevBtn.dataset.bound) {
    prevBtn.dataset.bound = '1';
    prevBtn.addEventListener('click', () => container.scrollBy({ left: -240, behavior: 'smooth' }));
  }
  if (nextBtn && !nextBtn.dataset.bound) {
    nextBtn.dataset.bound = '1';
    nextBtn.addEventListener('click', () => container.scrollBy({ left: 240, behavior: 'smooth' }));
  }

  // "See All" header link
  const viewAllBtn = document.getElementById('top-cat-view-all');
  if (viewAllBtn && !viewAllBtn.dataset.bound) {
    viewAllBtn.dataset.bound = '1';
    viewAllBtn.addEventListener('click', (e) => {
      e.preventDefault();
      window.location.href = 'category.html?cat=all';
    });
  }
}

/**
 * Initialize Visual "Shop by Category" Showcase Rail (Positioned Under Second Bar)
 */
function initShopByCategoryRail() {
  const container = document.getElementById('category-cards-rail-track');
  const seeAllBtn = document.getElementById('shop-by-cat-see-all');

  if (seeAllBtn) {
    seeAllBtn.addEventListener('click', (e) => {
      e.preventDefault();
      // Clear filters and reset to all products
      setCatalogCategoryFilter('');
      const input = document.getElementById('master-search-input');
      if (input) input.value = '';
      const clearBtn = document.getElementById('search-clear-btn');
      if (clearBtn) clearBtn.style.display = 'none';

      const cards = container ? container.querySelectorAll('.cat-rail-card') : [];
      cards.forEach(c => c.classList.remove('active'));

      renderProductSections();
      document.getElementById('bestsellers-section')?.scrollIntoView({ behavior: 'smooth' });
    });
  }

  if (!container) return;

  const cards = container.querySelectorAll('.cat-rail-card');
  cards.forEach(card => {
    card.addEventListener('click', (e) => {
      e.preventDefault();
      cards.forEach(c => c.classList.remove('active'));
      card.classList.add('active');

      const keyword = (card.dataset.keyword || '').trim();
      const catFilter = card.dataset.catFilter || 'cat-hardware';
      const cardTitle = card.querySelector('.cat-rail-card-title')?.textContent?.trim() || 'Category';

      // Check if keyword matches products in current inventory
      const allProds = getAllAvailableProducts();
      const keywordLower = keyword.toLowerCase();
      const matchingProds = allProds.filter(p => {
        const nameMatch = p.name && p.name.toLowerCase().includes(keywordLower);
        const descMatch = p.description && p.description.toLowerCase().includes(keywordLower);
        const catMatch = p.categoryName && p.categoryName.toLowerCase().includes(keywordLower);
        return nameMatch || descMatch || catMatch;
      });

      if (matchingProds.length > 0) {
        filterProductsByQuery(keyword, catFilter);
      } else {
        // Fallback gracefully to category filter with informative message
        setCatalogCategoryFilter(catFilter);
        showToast(`Showing hardware & building supplies for ${cardTitle}.`, 'info');
      }

      document.getElementById('bestsellers-section')?.scrollIntoView({ behavior: 'smooth' });
    });
  });
}

/**
 * Auto-Scrolling Offers Banner Carousel (Matches Reference Photo with dots & touch support)
 * Dynamically rendered from active offers configured by store admin or default campaigns.
 */
let _offersAutoTimer = null;

function initOffersCarousel() {
  const container = document.getElementById('offers-carousel-container');
  const track = document.getElementById('offers-carousel-track');
  const dotsContainer = document.getElementById('offers-carousel-dots');
  const prevBtn = document.getElementById('offers-carousel-prev');
  const nextBtn = document.getElementById('offers-carousel-next');

  if (!container || !track) return;

  // Retrieve dynamic offers from offers-data.js or localStorage
  const offersList = (typeof getActiveOffers === 'function')
    ? getActiveOffers().filter(o => o && o.active !== false)
    : [];

  if (offersList.length > 0) {
    track.innerHTML = offersList.map((offer, idx) => `
      <article class="offer-slide offer-slide-${idx + 1}" data-slide-index="${idx}">
        <div class="offer-slide-backdrop">
          <img src="${escapeHTML(offer.image || 'assets/images/cat_hardware.jpg')}" alt="${escapeHTML(offer.title)}" class="offer-slide-bg-img" />
          <div class="offer-slide-overlay"></div>
        </div>
        <div class="offer-slide-content">
          <div class="offer-badge-row">
            ${offer.tagBadge ? `<span class="offer-tag-badge">${escapeHTML(offer.tagBadge)}</span>` : ''}
            ${offer.tagSpec ? `<span class="offer-tag-spec">${escapeHTML(offer.tagSpec)}</span>` : ''}
          </div>
          <h2 class="offer-slide-title">${escapeHTML(offer.title)}</h2>
          ${offer.description ? `<p class="offer-slide-desc">${escapeHTML(offer.description)}</p>` : ''}
          <div class="offer-slide-perks">
            ${(offer.perks || []).filter(Boolean).map(perk => `<span class="offer-perk">${escapeHTML(perk)}</span>`).join('')}
          </div>
          <div class="offer-slide-actions">
            <a href="${escapeHTML(offer.ctaLink || '#bestsellers-section')}" class="btn btn-offer-cta" ${offer.categoryFilter ? `data-category-filter="${escapeHTML(offer.categoryFilter)}"` : ''}>
              ${escapeHTML(offer.ctaText || 'Shop Deals')}
            </a>
            ${offer.subtext ? `<span class="offer-subtext">${escapeHTML(offer.subtext)}</span>` : ''}
          </div>
        </div>
      </article>
    `).join('');

    if (dotsContainer) {
      dotsContainer.innerHTML = offersList.map((_, idx) => `
        <button type="button" class="offers-dot ${idx === 0 ? 'active' : ''}" data-slide-to="${idx}" aria-label="Slide ${idx + 1}"></button>
      `).join('');
    }
  }

  const slides = track.querySelectorAll('.offer-slide');
  const totalSlides = slides.length;
  if (totalSlides === 0) return;

  let currentSlide = 0;
  const INTERVAL = 3500; // 3.5s per slide

  function updateDots() {
    if (!dotsContainer) return;
    const dots = dotsContainer.querySelectorAll('.offers-dot');
    dots.forEach((dot, idx) => {
      dot.classList.toggle('active', idx === currentSlide);
    });
  }

  function goToSlide(index) {
    currentSlide = (index + totalSlides) % totalSlides;
    track.style.transform = `translateX(-${currentSlide * 100}%)`;
    updateDots();
  }

  function nextSlide() {
    goToSlide(currentSlide + 1);
  }

  function prevSlide() {
    goToSlide(currentSlide - 1);
  }

  function startAutoPlay() {
    stopAutoPlay();
    _offersAutoTimer = setInterval(nextSlide, INTERVAL);
  }

  function stopAutoPlay() {
    if (_offersAutoTimer) {
      clearInterval(_offersAutoTimer);
      _offersAutoTimer = null;
    }
  }

  // Dots click events
  if (dotsContainer) {
    dotsContainer.querySelectorAll('.offers-dot').forEach((dot, idx) => {
      dot.addEventListener('click', (e) => {
        e.preventDefault();
        goToSlide(idx);
        startAutoPlay();
      });
    });
  }

  // Prev / Next button clicks
  prevBtn?.replaceWith(prevBtn.cloneNode(true));
  nextBtn?.replaceWith(nextBtn.cloneNode(true));
  const newPrevBtn = document.getElementById('offers-carousel-prev');
  const newNextBtn = document.getElementById('offers-carousel-next');

  newPrevBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    prevSlide();
    startAutoPlay();
  });

  newNextBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    nextSlide();
    startAutoPlay();
  });

  // Pause on hover
  container.addEventListener('mouseenter', stopAutoPlay);
  container.addEventListener('mouseleave', startAutoPlay);

  // Touch Swipe Gesture Detection for Mobile
  let startX = 0;
  let startY = 0;
  let isSwiping = false;

  container.addEventListener('touchstart', (e) => {
    if (!e.touches || e.touches.length === 0) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    isSwiping = true;
    stopAutoPlay();
  }, { passive: true });

  container.addEventListener('touchmove', (e) => {
    if (!isSwiping || !e.touches || e.touches.length === 0) return;
    const diffX = e.touches[0].clientX - startX;
    const diffY = e.touches[0].clientY - startY;
    if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 10) {
      // Horizontal swipe detected
    }
  }, { passive: true });

  container.addEventListener('touchend', (e) => {
    if (!isSwiping || !e.changedTouches || e.changedTouches.length === 0) return;
    const diffX = e.changedTouches[0].clientX - startX;
    const diffY = e.changedTouches[0].clientY - startY;
    isSwiping = false;

    if (Math.abs(diffX) > 40 && Math.abs(diffX) > Math.abs(diffY)) {
      if (diffX < 0) {
        nextSlide();
      } else {
        prevSlide();
      }
    }
    startAutoPlay();
  }, { passive: true });

  // Slide CTA clicks
  slides.forEach(slide => {
    slide.querySelectorAll('[data-category-filter]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const catId = btn.dataset.categoryFilter;
        if (catId) {
          setCatalogCategoryFilter(catId);
        }
      });
    });
  });

  // Start autoplay
  startAutoPlay();
}

// Live sync listener for offers updates from admin console
if (typeof window !== 'undefined' && !window._devshreeOffersListenerBound) {
  window._devshreeOffersListenerBound = true;
  window.addEventListener('devshree:offers-updated', () => initOffersCarousel());
  window.addEventListener('storage', (e) => {
    if (e.key === 'devshree_custom_offers') initOffersCarousel();
  });
}

/**
 * Render the Under-Autoscrolling Product Rail Shelf (Reference Photo Purple Container)
 * Prioritizes Regular Hardware Deals explicitly marked by store admin.
 */
async function renderDealsRail() {
  const track = document.getElementById('deals-rail-track');
  if (!track) return;

  const allProducts = getAllAvailableProducts();
  if (!allProducts || allProducts.length === 0) return;

  // Regular Hardware Deals explicitly flagged in Admin take top priority
  const regularDeals = allProducts.filter(p => !!p.isRegularDeal);
  const otherDeals = allProducts.filter(p => {
    if (p.isRegularDeal) return false;
    const disc = calculateDiscount(p.price, p.compareAtPrice, p.discountPercentage);
    return disc >= 10 || p.isBestseller || p.isFeatured;
  });

  let dealItems = [...regularDeals, ...otherDeals];
  if (dealItems.length === 0) {
    dealItems = allProducts.slice(0, 8);
  } else if (dealItems.length > 12) {
    dealItems = dealItems.slice(0, 12);
  }

  track.innerHTML = dealItems.map(p => {
    const activeVars = Array.isArray(p.variants) ? p.variants.filter(v => v.isAvailable !== false) : [];
    const hasVariants = (p.variantCount > 0) || activeVars.length > 0;
    const effectivePrice = (hasVariants && p.minVariantPrice != null) ? Number(p.minVariantPrice) : getDisplayBasePrice(p);
    const rawCompare = (hasVariants && p.minVariantComparePrice != null) ? Number(p.minVariantComparePrice) : p.compareAtPrice;
    const disc = calculateDiscount(effectivePrice, rawCompare, p.discountPercentage);
    const comparePrice = rawCompare || (disc > 0 ? Math.round(effectivePrice / (1 - disc / 100)) : null);

    let discBadge = disc > 0 ? `${disc}% OFF` : (p.isBestseller ? 'BESTSELLER' : 'DEAL');
    if (p.isRegularDeal) {
      discBadge = disc > 0 ? `${disc}% OFF • DEAL` : 'REGULAR DEAL';
    }

    const catObj = (typeof MOCK_CATEGORIES !== 'undefined' && Array.isArray(MOCK_CATEGORIES))
      ? MOCK_CATEGORIES.find(c => c.id === p.categoryId)
      : null;
    const catLabel = p.brand || (catObj ? catObj.name.split(' ')[0] : 'Hardware');

    return `
      <article class="deals-rail-card" data-product-id="${escapeHTML(p.id)}">
        <div class="deals-rail-card-img-wrap">
          <a href="product.html?id=${encodeURIComponent(p.id)}" style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;text-decoration:none;" aria-label="${escapeHTML(p.name)}">
            <span class="deals-rail-discount-chip ${p.isRegularDeal ? 'regular-deal-chip' : ''}">${escapeHTML(discBadge)}</span>
            <img src="${escapeHTML(p.image || 'assets/images/logo.png')}" alt="${escapeHTML(p.name)}" class="deals-rail-card-img" loading="lazy" decoding="async" />
          </a>
        </div>
        <div class="deals-rail-card-body">
          <span class="deals-rail-card-cat">${escapeHTML(catLabel)}</span>
          <h3 class="deals-rail-card-title" title="${escapeHTML(p.name)}">
            <a href="product.html?id=${encodeURIComponent(p.id)}" style="color:inherit;text-decoration:none;">
              ${escapeHTML(p.name)}
            </a>
          </h3>
          <div class="deals-rail-card-price-row">
            <span class="deals-rail-current-price">${hasVariants ? '<span class="price-from-prefix">From </span>' : ''}${formatINR(effectivePrice)}</span>
            ${comparePrice && comparePrice > effectivePrice ? `<span class="deals-rail-compare-price">${formatINR(comparePrice)}</span>` : ''}
          </div>
        </div>
      </article>
    `;
  }).join('');

  bindProductCardEvents(track);
}

/**
 * Filter the catalog grid by a category ID and optional subcategory ID
 */
function setCatalogCategoryFilter(catId, subcatId = '', shouldScroll = true) {
  currentCatalogOptions.categoryId = catId;
  currentCatalogOptions.subcategoryId = subcatId;

  // Sync Header Category Strip active state
  const headerCatItems = document.querySelectorAll('.header-cat-item');
  headerCatItems.forEach(item => {
    const itemCat = item.dataset.cat;
    const isMatch = itemCat && (itemCat === (catId || '') || ((catId === 'cat-electric' || catId === 'cat-electrical') && (itemCat === 'cat-electric' || itemCat === 'cat-electrical')));
    item.classList.toggle('active', Boolean(isMatch));
  });

  // Sync legacy tabs if present
  const tabs = document.querySelectorAll('[data-catalog-cat]');
  tabs.forEach(tab => {
    tab.classList.toggle('active', tab.dataset.catalogCat === (catId || ''));
  });

  // Sync Top Category Horizontal Scrollbar active state
  const topItems = document.querySelectorAll('#top-categories-scroll .top-cat-square-item, #top-categories-scroll .top-cat-item');
  topItems.forEach(item => {
    const itemCat = item.dataset.topCat || item.dataset.catalogCat || '';
    const isMatch = itemCat === (catId || '') || ((catId === 'cat-electric' || catId === 'cat-electrical') && (itemCat === 'cat-electric' || itemCat === 'cat-electrical'));
    item.classList.toggle('active', isMatch);
  });

  // Render / Update the Dedicated Left Subcategory Sidebar Rail & Breadcrumbs
  renderSubcategorySidebar(catId, subcatId);

  // Render / Update the Subcategory Showcase Rail
  renderCategorySubcategoryBar(catId, subcatId);

  // Sync Active Filter Indicator in catalog toolbar
  const activeChip = document.getElementById('catalog-active-filter-indicator');
  const activeName = document.getElementById('catalog-active-filter-name');
  if (activeChip && activeName) {
    if (catId) {
      const activeItem = document.querySelector(`#top-categories-scroll [data-top-cat="${catId}"], #top-categories-scroll [data-catalog-cat="${catId}"]`);
      const catLabel = activeItem?.querySelector('.top-cat-square-label')?.textContent?.trim() || formatCategoryName(catId);
      if (subcatId) {
        const subName = formatSubcategoryName(subcatId) || subcatId;
        activeName.textContent = `${catLabel} › ${subName}`;
      } else {
        activeName.textContent = catLabel;
      }
      activeChip.style.display = 'inline-flex';
    } else {
      activeChip.style.display = 'none';
    }
  }

  // Sync Shop by Category Rail active state
  const railCards = document.querySelectorAll('.cat-rail-card');
  railCards.forEach(card => {
    if (!catId) card.classList.remove('active');
  });

  renderCatalogGrid();
  if (shouldScroll) {
    document.getElementById('bestsellers-section')?.scrollIntoView({ behavior: 'smooth' });
  }
}

/**
 * High-resolution visual thumbnail mappings for left-side vertical subcategory sidebar
 */
export const SUBCATEGORY_SIDEBAR_THUMBNAILS = {
  // Hardware Subcategories
  'subcat-hw-handles': 'assets/images/cat_hardware.jpg',
  'subcat-hw-aldrops': 'assets/images/products/prod-1793888265596.webp',
  'subcat-hw-hinges': 'assets/images/categories/cat_cabinet_hardware.jpg',
  'subcat-hw-locks': 'assets/images/catalogs/catalog_godrej_hardware.jpg',
  'subcat-hw-closers': 'assets/images/cat_hardware.jpg',
  'subcat-hw-fasteners': 'assets/images/categories/cat_nails_screws.jpg',
  'subcat-hw-drawer': 'assets/images/products/prod-1793886256682.webp',

  // Electric Subcategories
  'subcat-el-switches': 'assets/images/collection_elec.jpg',
  'subcat-el-wires': 'assets/images/cat_electrical.jpg',
  'subcat-el-lighting': 'assets/images/inspire_elec.jpg',
  'subcat-el-mcb': 'assets/images/cat_electrical.jpg',
  'subcat-el-conduit': 'assets/images/collection_elec.jpg',
  'subcat-el-accessories': 'assets/images/inspire_elec.jpg',

  // Plumbing Subcategories
  'subcat-pl-pipes': 'assets/images/cat_plumbing.jpg',
  'subcat-pl-valves': 'assets/images/cat_plumbing.jpg',
  'subcat-pl-taps': 'assets/images/inspire_plumb.jpg',
  'subcat-pl-sanitary': 'assets/images/inspire_plumb.jpg',
  'subcat-pl-cements': 'assets/images/cat_plumbing.jpg',
  'subcat-pl-drainage': 'assets/images/cat_plumbing.jpg',

  // Paints Subcategories
  'subcat-pa-interior': 'assets/images/cat_paints.jpg',
  'subcat-pa-exterior': 'assets/images/inspire_paint.jpg',
  'subcat-pa-primers': 'assets/images/inspire_paint.jpg',
  'subcat-pa-enamels': 'assets/images/cat_paints.jpg',
  'subcat-pa-wood': 'assets/images/cat_paints.jpg',
  'subcat-pa-tools': 'assets/images/inspire_paint.jpg',

  // Lamination Subcategories
  'subcat-la-decorative': 'assets/images/categories/cat_laminates_liners.jpg',
  'subcat-la-acrylic': 'assets/images/catalogs/catalog_acrysoft_genoa.jpg',
  'subcat-la-edgeband': 'assets/images/banners/laminates_hero_banner.jpg',
  'subcat-la-pvc': 'assets/images/categories/cat_panels_mouldings.jpg',
  'subcat-la-adhesives': 'assets/images/categories/cat_adhesive.jpg'
};

/**
 * Render the dedicated left-side vertical subcategory sidebar rail & breadcrumbs
 * matching the user reference video with squircle image thumbnails and terracotta active indicator.
 */
function renderSubcategorySidebar(catId, activeSubcatId = '') {
  const sidebar = document.getElementById('catalog-subcat-sidebar');
  if (sidebar) {
    sidebar.style.display = 'none';
  }
  const sidebarTrack = document.getElementById('subcat-sidebar-track');
  const sidebarTitle = document.getElementById('subcat-sidebar-title');
  const resetBtn = document.getElementById('btn-subcat-reset');
  const breadcrumbRoot = document.getElementById('catalog-breadcrumb-root');
  const breadcrumbDeptItem = document.getElementById('catalog-breadcrumb-dept-item');
  const breadcrumbDeptLink = document.getElementById('catalog-breadcrumb-dept-link');
  const breadcrumbSubcatItem = document.getElementById('catalog-breadcrumb-subcat-item');
  const breadcrumbSubcatText = document.getElementById('catalog-breadcrumb-subcat-text');
  const headerTitle = document.getElementById('catalog-header-title');
  const headerCount = document.getElementById('catalog-header-count');

  if (!sidebarTrack) return;

  // Root breadcrumb click resets all filters
  if (breadcrumbRoot) {
    breadcrumbRoot.onclick = (e) => {
      e.preventDefault();
      setCatalogCategoryFilter('');
    };
  }

  const allCategories = getActiveCategories();
  const allProds = getAllAvailableProducts();

  // CASE 1: Specific trade department selected
  if (catId) {
    const currentCat = allCategories.find(c => c.id === catId || ((catId === 'cat-electric' || catId === 'cat-electrical') && (c.id === 'cat-electric' || c.id === 'cat-electrical'))) || {
      id: catId,
      name: formatCategoryName(catId),
      icon: '🏷️',
      image: 'assets/images/cat_hardware.jpg'
    };

    const subcategories = getSubcategoriesForCategory(catId);
    const catProds = allProds.filter(p => {
      const pCat = p.categoryId || p.category_id || '';
      return pCat === catId || ((catId === 'cat-electric' || catId === 'cat-electrical') && (pCat === 'cat-electric' || pCat === 'cat-electrical'));
    });

    if (sidebarTitle) sidebarTitle.textContent = currentCat.name;
    if (resetBtn) {
      resetBtn.style.display = 'inline-block';
      resetBtn.onclick = (e) => {
        e.preventDefault();
        setCatalogCategoryFilter('');
      };
    }

    // Update Breadcrumbs
    if (breadcrumbDeptItem && breadcrumbDeptLink) {
      breadcrumbDeptItem.style.display = 'inline-flex';
      breadcrumbDeptLink.textContent = currentCat.name;
      breadcrumbDeptLink.onclick = (e) => {
        e.preventDefault();
        setCatalogCategoryFilter(catId, '', false);
      };
    }

    if (activeSubcatId) {
      const activeSubObj = subcategories.find(s => s.id === activeSubcatId || s.name.toLowerCase() === activeSubcatId.toLowerCase());
      const subName = activeSubObj ? activeSubObj.name : formatSubcategoryName(activeSubcatId);
      const subTarget = activeSubcatId.toLowerCase();
      const subNameTarget = subName.toLowerCase();
      const matchCount = catProds.filter(p => {
        const pSub = String(p.subcategoryId || p.subcategory_id || '').toLowerCase();
        const pSubName = String(p.subcategoryName || p.subcategory_name || '').toLowerCase();
        return pSub === subTarget || pSubName === subNameTarget || pSubName.includes(subNameTarget);
      }).length;

      if (breadcrumbSubcatItem && breadcrumbSubcatText) {
        breadcrumbSubcatItem.style.display = 'inline-flex';
        breadcrumbSubcatText.textContent = subName;
      }
      if (headerTitle) headerTitle.textContent = `${subName}`;
      if (headerCount) headerCount.textContent = `Showing ${matchCount} verified ${currentCat.name} item${matchCount === 1 ? '' : 's'}`;
    } else {
      if (breadcrumbSubcatItem) breadcrumbSubcatItem.style.display = 'none';
      if (headerTitle) headerTitle.textContent = `${currentCat.name} Supplies`;
      if (headerCount) headerCount.textContent = `${catProds.length} Products Available in Department`;
    }

    // Build vertical rail items:
    // 1. "All [Category]" item
    let railHtml = `
      <button 
        type="button" 
        class="subcat-vrail-item ${!activeSubcatId ? 'active' : ''}" 
        data-vrail-cat="${escapeHTML(currentCat.id)}" 
        data-vrail-subcat="" 
        title="View all ${escapeHTML(currentCat.name)} products"
        role="tab"
        aria-selected="${!activeSubcatId ? 'true' : 'false'}"
      >
        <div class="subcat-vrail-thumb">
          <img src="${escapeHTML(currentCat.image || currentCat.imageUrl || 'assets/images/cat_hardware.jpg')}" alt="All ${escapeHTML(currentCat.name)}" class="subcat-vrail-img" loading="eager" />
        </div>
        <span class="subcat-vrail-label">All ${escapeHTML(currentCat.name)}</span>
        <span class="subcat-vrail-count">${catProds.length}</span>
      </button>
    `;

    // 2. Each subcategory item with squircle thumbnail
    subcategories.forEach(sub => {
      const isSubActive = String(activeSubcatId).toLowerCase() === String(sub.id).toLowerCase() || String(activeSubcatId).toLowerCase() === String(sub.name).toLowerCase();
      const subTarget = String(sub.id).toLowerCase();
      const subNameTarget = String(sub.name).toLowerCase();
      const count = catProds.filter(p => {
        const pSub = String(p.subcategoryId || p.subcategory_id || '').toLowerCase();
        const pSubName = String(p.subcategoryName || p.subcategory_name || '').toLowerCase();
        return pSub === subTarget || pSubName === subNameTarget || pSubName.includes(subNameTarget);
      }).length;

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
          ${count > 0 ? `<span class="subcat-vrail-count">${count}</span>` : ''}
        </button>
      `;
    });

    sidebarTrack.innerHTML = railHtml;

    // Attach click listeners to vertical rail items
    sidebarTrack.querySelectorAll('.subcat-vrail-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const targetSubcat = btn.dataset.vrailSubcat || '';
        setCatalogCategoryFilter(catId, targetSubcat, false);
      });
    });

  } else {
    // CASE 2: No specific category filtered (Showing all departments)
    if (sidebarTitle) sidebarTitle.textContent = 'Departments';
    if (resetBtn) resetBtn.style.display = 'none';
    if (breadcrumbDeptItem) breadcrumbDeptItem.style.display = 'none';
    if (breadcrumbSubcatItem) breadcrumbSubcatItem.style.display = 'none';
    if (headerTitle) headerTitle.textContent = 'Verified Hardware & Full Catalog';
    if (headerCount) headerCount.textContent = 'Verified ISI Supplies • Fast Pan-India Dispatch';

    let allDeptsHtml = '';
    allCategories.forEach(cat => {
      const catCount = allProds.filter(p => {
        const pCat = p.categoryId || p.category_id || '';
        return pCat === cat.id || ((cat.id === 'cat-electric' || cat.id === 'cat-electrical') && (pCat === 'cat-electric' || pCat === 'cat-electrical'));
      }).length;

      allDeptsHtml += `
        <button 
          type="button" 
          class="subcat-vrail-item" 
          data-vrail-cat="${escapeHTML(cat.id)}" 
          data-vrail-subcat="" 
          title="Browse ${escapeHTML(cat.name)}"
          role="tab"
        >
          <div class="subcat-vrail-thumb">
            <img src="${escapeHTML(cat.image || cat.imageUrl || 'assets/images/cat_hardware.jpg')}" alt="${escapeHTML(cat.name)}" class="subcat-vrail-img" loading="lazy" />
          </div>
          <span class="subcat-vrail-label">${escapeHTML(cat.name)}</span>
          ${catCount > 0 ? `<span class="subcat-vrail-count">${catCount}</span>` : ''}
        </button>
      `;
    });

    sidebarTrack.innerHTML = allDeptsHtml;

    sidebarTrack.querySelectorAll('.subcat-vrail-item').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const targetCat = btn.dataset.vrailCat;
        if (targetCat) {
          setCatalogCategoryFilter(targetCat, '', false);
        }
      });
    });
  }
}

/**
 * Render the dedicated Subcategory Showcase Rail above the products grid
 * when a trade department is selected.
 */
function renderCategorySubcategoryBar(catId, activeSubcatId = '') {
  const showcaseCard = document.getElementById('catalog-subcat-showcase-card');
  const pillsTrack = document.getElementById('catalog-subcat-pills-track');
  if (!showcaseCard || !pillsTrack) return;

  if (!catId) {
    showcaseCard.style.display = 'none';
    pillsTrack.innerHTML = '';
    return;
  }

  // Fetch active categories & current department info
  const allCategories = getActiveCategories();
  const currentCat = allCategories.find(c => c.id === catId || ((catId === 'cat-electric' || catId === 'cat-electrical') && (c.id === 'cat-electric' || c.id === 'cat-electrical'))) || {
    id: catId,
    name: formatCategoryName(catId),
    icon: '🏷️',
    description: 'Browse specialized trade subcategories or select all products:'
  };

  const subcategories = getSubcategoriesForCategory(catId);

  // Update Department Header & Badges
  const deptBadge = document.getElementById('catalog-subcat-dept-badge');
  const deptTitle = document.getElementById('catalog-subcat-dept-title');
  const countPill = document.getElementById('catalog-subcat-count-pill');
  const deptDesc = document.getElementById('catalog-subcat-dept-desc');

  if (deptBadge) deptBadge.textContent = `${currentCat.icon || '🏷️'} ${currentCat.name}`;
  if (deptTitle) deptTitle.textContent = `${currentCat.name} Department`;
  if (deptDesc) deptDesc.textContent = currentCat.description || `Browse specialized ${currentCat.name} supplies or filter by specific subcategory:`;

  // Calculate live product count for this category and each subcategory
  const allProds = getAllAvailableProducts();
  const catProds = allProds.filter(p => {
    const pCat = p.categoryId || p.category_id || '';
    return pCat === catId || ((catId === 'cat-electric' || catId === 'cat-electrical') && (pCat === 'cat-electric' || pCat === 'cat-electrical'));
  });

  if (countPill) {
    if (activeSubcatId) {
      const activeSubObj = subcategories.find(s => s.id === activeSubcatId || s.name.toLowerCase() === activeSubcatId.toLowerCase());
      const subName = activeSubObj ? activeSubObj.name : formatSubcategoryName(activeSubcatId);
      const subTarget = activeSubcatId.toLowerCase();
      const subNameTarget = subName.toLowerCase();
      const matchCount = catProds.filter(p => {
        const pSub = String(p.subcategoryId || p.subcategory_id || '').toLowerCase();
        const pSubName = String(p.subcategoryName || p.subcategory_name || '').toLowerCase();
        return pSub === subTarget || pSubName === subNameTarget || pSubName.includes(subNameTarget);
      }).length;
      countPill.textContent = `${subName} (${matchCount} item${matchCount === 1 ? '' : 's'})`;
    } else {
      countPill.textContent = `${catProds.length} Products Available`;
    }
  }

  // Build pill buttons:
  // 1. "All [Category]" pill
  let pillsHtml = `
    <button 
      type="button" 
      class="subcat-pill-btn ${!activeSubcatId ? 'active' : ''}" 
      data-subcat-pill="" 
      title="View all ${escapeHTML(currentCat.name)} products"
      role="tab"
      aria-selected="${!activeSubcatId ? 'true' : 'false'}"
    >
      <span>All ${escapeHTML(currentCat.name)}</span>
      <span class="subcat-pill-count">${catProds.length}</span>
    </button>
  `;

  // 2. Each subcategory pill
  subcategories.forEach(sub => {
    const isSubActive = String(activeSubcatId).toLowerCase() === String(sub.id).toLowerCase() || String(activeSubcatId).toLowerCase() === String(sub.name).toLowerCase();
    const subTarget = String(sub.id).toLowerCase();
    const subNameTarget = String(sub.name).toLowerCase();
    const count = catProds.filter(p => {
      const pSub = String(p.subcategoryId || p.subcategory_id || '').toLowerCase();
      const pSubName = String(p.subcategoryName || p.subcategory_name || '').toLowerCase();
      return pSub === subTarget || pSubName === subNameTarget || pSubName.includes(subNameTarget);
    }).length;

    pillsHtml += `
      <button 
        type="button" 
        class="subcat-pill-btn ${isSubActive ? 'active' : ''}" 
        data-subcat-pill="${escapeHTML(sub.id)}" 
        title="Filter by ${escapeHTML(sub.name)}"
        role="tab"
        aria-selected="${isSubActive ? 'true' : 'false'}"
      >
        <span>${escapeHTML(sub.name)}</span>
        ${count > 0 ? `<span class="subcat-pill-count">${count}</span>` : ''}
      </button>
    `;
  });

  pillsTrack.innerHTML = pillsHtml;
  showcaseCard.style.display = 'block';

  // Attach event listeners to subcategory pills
  pillsTrack.querySelectorAll('[data-subcat-pill]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const subId = btn.dataset.subcatPill || '';
      setCatalogCategoryFilter(catId, subId, false);
    });
  });

  // Attach event listener to "Show All Departments" reset button
  const resetDeptBtn = document.getElementById('btn-reset-dept-filter');
  if (resetDeptBtn) {
    resetDeptBtn.onclick = (e) => {
      e.preventDefault();
      setCatalogCategoryFilter('');
    };
  }
}

/**
 * Initialize Header Category Navigation Strip & Hover Dropdowns (Directly Under Search Bar)
 */
function initHeaderCategoryNav() {
  const strip = document.getElementById('header-category-strip');
  if (!strip) return;

  renderAllCategoriesMegaMenu();

  // Sync top header department strip with Admin's enabled & ordered categories
  const catListEl = document.getElementById('header-cat-list');
  if (catListEl) {
    const visibleCats = getVisibleStorefrontCategories();
    const visibleSet = new Set(visibleCats.map(c => c.id));
    catListEl.querySelectorAll('.header-cat-item[data-cat]').forEach(li => {
      li.style.display = visibleSet.has(li.dataset.cat) ? '' : 'none';
    });
    // Append any custom Admin-created categories not in static HTML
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
        const lookbooksItem = catListEl.querySelector('a[href="catalogs.html"]')?.closest('li');
        if (lookbooksItem) catListEl.insertBefore(li, lookbooksItem);
        else catListEl.appendChild(li);
      }
    });
  }

  // Dynamically populate subcategories for any custom departments added by admin
  try {
    const grids = strip.querySelectorAll('[data-subcat-grid]');
    grids.forEach(grid => {
      const catId = grid.dataset.subcatGrid;
      if (!catId) return;
      const subcats = getSubcategoriesForCategory(catId);
      if (subcats && subcats.length > 0) {
        grid.innerHTML = subcats.map(sub => `
          <li><a href="#bestsellers-section" class="dropdown-subcat-link" data-cat-id="${escapeHTML(catId)}" data-subcat-id="${escapeHTML(sub.id)}">${escapeHTML(sub.name)}</a></li>
        `).join('');
      }
    });
  } catch (err) {
    console.warn('[Devshree] Header subcat grid population warning:', err);
  }

  // Category item links in the header strip
  const catLinks = strip.querySelectorAll('.header-cat-link[data-cat-id]');
  catLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      const catId = link.dataset.catId;
      if (catId) {
        e.preventDefault();
        window.location.href = `category.html?cat=${encodeURIComponent(catId)}`;
      }
    });
  });

  // Subcategory links inside the hover dropdown card
  const subcatLinks = strip.querySelectorAll('.dropdown-subcat-link[data-cat-id]');
  subcatLinks.forEach(subLink => {
    subLink.addEventListener('click', (e) => {
      e.preventDefault();
      const catId = subLink.dataset.catId;
      const subcatId = subLink.dataset.subcatId;
      if (catId) {
        const url = subcatId
          ? `category.html?cat=${encodeURIComponent(catId)}&subcat=${encodeURIComponent(subcatId)}`
          : `category.html?cat=${encodeURIComponent(catId)}`;
        window.location.href = url;
      }
    });
  });

  // "View All Products →" links in dropdown footer
  const allBtns = strip.querySelectorAll('.dropdown-dept-all-btn[data-cat-id]');
  allBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const catId = btn.dataset.catId;
      if (catId) {
        window.location.href = `category.html?cat=${encodeURIComponent(catId)}`;
      }
    });
  });

  // Mobile Drawer category links (auto-append any custom Admin-created categories)
  const mobileDrawerNav = document.querySelector('#mobile-drawer .mobile-drawer-nav');
  if (mobileDrawerNav) {
    const visibleCats = getVisibleStorefrontCategories();
    const lookbooksLink = mobileDrawerNav.querySelector('a[href="catalogs.html"]');
    visibleCats.forEach(cat => {
      if (!mobileDrawerNav.querySelector(`.mobile-drawer-link[data-category-filter="${CSS.escape(cat.id)}"]`)) {
        const a = document.createElement('a');
        a.href = `category.html?cat=${encodeURIComponent(cat.id)}`;
        a.className = 'mobile-drawer-link';
        a.dataset.categoryFilter = cat.id;
        a.textContent = `${cat.icon || '📦'} ${cat.name}`;
        if (lookbooksLink) mobileDrawerNav.insertBefore(a, lookbooksLink);
        else mobileDrawerNav.appendChild(a);
      }
    });
  }
  const drawerLinks = document.querySelectorAll('.mobile-drawer-link[data-category-filter]');
  drawerLinks.forEach(mLink => {
    mLink.addEventListener('click', (e) => {
      e.preventDefault();
      const catId = mLink.dataset.categoryFilter;
      document.getElementById('mobile-drawer')?.classList.remove('active');
      document.getElementById('mobile-drawer-overlay')?.classList.remove('active');
      document.body.style.overflow = '';
      if (catId) {
        window.location.href = `category.html?cat=${encodeURIComponent(catId)}`;
      }
    });
  });
}

/**
 * One-click Firestore database sync/seeding button
 */
function initSyncButton() {
  const syncBtn = document.getElementById('sync-firestore-btn');
  if (!syncBtn) return;

  syncBtn.addEventListener('click', async () => {
    syncBtn.disabled = true;
    const originalHtml = syncBtn.innerHTML;
    syncBtn.innerHTML = `
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#F28C28" stroke-width="2.5" style="animation: spin 1s linear infinite;">
        <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
      </svg>
      <span style="color:#F28C28;">Syncing...</span>
    `;

    try {
      const res = await seedFirestoreCatalog();
      if (res && res.success) {
        syncBtn.innerHTML = `
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#22C55E" stroke-width="2.5">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          <span style="color:#22C55E;">Synced ✓</span>
        `;
        // Refresh categories and product catalog
        await renderCategories();
        await renderProductSections();
      } else {
        syncBtn.innerHTML = originalHtml;
      }
    } catch (err) {
      console.error('[Devshree] Sync error:', err);
      syncBtn.innerHTML = originalHtml;
    } finally {
      syncBtn.disabled = false;
    }
  });
}

/**
 * Quick View Modal Setup
 */
function initQuickViewModal() {
  const backdrop = document.getElementById('quick-view-modal');
  const closeBtn = document.getElementById('modal-close-btn');

  const closeModal = () => {
    backdrop?.classList.remove('active');
    document.body.style.overflow = '';
  };

  closeBtn?.addEventListener('click', closeModal);
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && backdrop?.classList.contains('active')) {
      closeModal();
    }
  });
}

/**
 * Populate and Open Quick View Modal
 */
async function openQuickView(productId) {
  let product = await fetchProductFullDetails(productId) || await getProductById(productId);
  if (!product) {
    const allProds = getAllAvailableProducts();
    product = allProds.find(p => String(p.id) === String(productId));
  }
  if (!product) return;

  const modal = document.getElementById('quick-view-modal');
  const body = document.getElementById('modal-dynamic-body');
  if (!modal || !body) return;

  const variants = Array.isArray(product.variants) ? product.variants.filter(v => v.isAvailable !== false) : [];
  let selectedVariant = variants.find(v => Number(v.stock || 0) > 0) || variants[0] || null;
  const displayPrice = selectedVariant ? Number(selectedVariant.price) : getDisplayBasePrice(product);
  const displayCompare = selectedVariant ? (selectedVariant.compareAtPrice ? Number(selectedVariant.compareAtPrice) : null) : product.compareAtPrice;
  const discount = calculateDiscount(displayPrice, displayCompare, selectedVariant ? null : product.discountPercentage);
  const inWishlist = isInWishlist(product.id);
  const comparePrice = displayCompare || (discount > 0 ? Math.round(displayPrice / (1 - discount / 100)) : null);
  const stockLimit = (typeof product.stock === 'number' && !isNaN(product.stock))
    ? product.stock
    : (parseInt(product.stock, 10) || 50);

  // Technical Specs Chips
  let specsHtml = '';
  if (product.specifications && Object.keys(product.specifications).length > 0) {
    const specEntries = Object.entries(product.specifications);
    specsHtml = `
      <div class="modal-specs-section">
        <div class="modal-specs-header">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="9 11 12 14 22 4"></polyline>
            <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"></path>
          </svg>
          <h4>Verified Trade Specifications</h4>
        </div>
        <div class="modal-specs-grid">
          ${specEntries.map(([key, val]) => `
            <div class="spec-chip">
              <span class="spec-label">${escapeHTML(key)}</span>
              <span class="spec-val">${escapeHTML(String(val))}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Visual Badges
  let badgesHtml = '';
  if (product.isBestseller) {
    badgesHtml += `<span class="badge badge-bestseller">BESTSELLER</span>`;
  }
  if (product.isNew) {
    badgesHtml += `<span class="badge badge-new">NEW</span>`;
  }
  if (discount > 0) {
    badgesHtml += `<span class="badge badge-discount">${discount}% OFF</span>`;
  }

  body.innerHTML = `
    <div class="modal-product-layout">
      <!-- Left Visual Gallery -->
      <div class="modal-gallery">
        <div class="modal-main-img-wrap">
          <div class="modal-badge-stack">
            ${badgesHtml}
          </div>

          <button type="button" class="modal-gallery-wishlist-btn ${inWishlist ? 'active' : ''}" id="modal-wishlist-toggle" aria-label="Toggle Wishlist" title="${inWishlist ? 'Remove from wishlist' : 'Save to wishlist'}">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="${inWishlist ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
            </svg>
          </button>

          <div class="modal-img-container">
            <img src="${product.image}" alt="${escapeHTML(product.name)}" class="modal-main-img" id="modal-primary-img" />
          </div>

          <div class="modal-zoom-hint">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              <line x1="11" y1="8" x2="11" y2="14"></line>
              <line x1="8" y1="11" x2="14" y2="11"></line>
            </svg>
            <span>High-Definition Trade Standard</span>
          </div>
        </div>

        <div class="modal-trust-strip">
          <div class="trust-strip-item">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
            </svg>
            <span>100% Genuine</span>
          </div>
          <div class="trust-strip-item">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
              <polyline points="14 2 14 8 20 8"></polyline>
              <line x1="16" y1="13" x2="8" y2="13"></line>
              <line x1="16" y1="17" x2="8" y2="17"></line>
            </svg>
            <span>Official Bill</span>
          </div>
          <div class="trust-strip-item">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="8" r="7"></circle>
              <polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"></polyline>
            </svg>
            <span>Brand Warranty</span>
          </div>
        </div>
      </div>

      <!-- Right Details & Purchasing Column -->
      <div class="modal-details">
        <div class="modal-header-meta">
          <span class="modal-brand-tag">${escapeHTML(product.brand || 'Devshree')}</span>
          <span class="modal-meta-dot">&bull;</span>
          <span class="modal-cat-name">${escapeHTML(product.categoryName || 'Supplies')}</span>
          <span class="modal-sku-chip">SKU: ${escapeHTML(product.sku || product.id.slice(0, 8).toUpperCase())}</span>
        </div>

        <h2 class="modal-title" id="modal-title">${escapeHTML(product.name)}</h2>

        <div class="modal-rating-stock-row">
          <div class="modal-stars-rating">
            ${(product.reviewCount && product.reviewCount > 0 && product.rating > 0) ? `
              <div class="rating-stars">${renderStars(product.rating)}</div>
              <span class="rating-score">${Number(product.rating).toFixed(1)}</span>
              <span class="rating-count">(${product.reviewCount} customer review${product.reviewCount === 1 ? '' : 's'})</span>
            ` : `
              <span class="rating-no-reviews" style="color:var(--color-text-secondary); font-size:0.85rem;">☆ No customer reviews yet</span>
            `}
            <button type="button" class="btn btn-outline btn-xs btn-modal-write-review" data-prod-id="${product.id}" data-prod-name="${escapeHTML(product.name)}" style="margin-left:8px; padding:3px 10px; font-size:0.78rem; border-radius:12px; cursor:pointer;">
              ✍️ Review Product
            </button>
          </div>
        </div>

        <div class="modal-pricing-box">
          <div class="modal-price-main">
            <span class="modal-price-current" id="qv-price-current">${formatINR(displayPrice)}</span>
            <span class="modal-price-mrp" id="qv-price-mrp" style="${comparePrice ? '' : 'display:none;'}">${comparePrice ? formatINR(comparePrice) : ''}</span>
            <span class="modal-savings-tag" id="qv-savings-tag" style="${discount > 0 && comparePrice ? '' : 'display:none;'}">${discount > 0 && comparePrice ? `Save ${formatINR(comparePrice - displayPrice)} (${discount}% OFF)` : ''}</span>
          </div>
          <div class="modal-gst-note">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="16" x2="12" y2="12"></line>
              <line x1="12" y1="8" x2="12.01" y2="8"></line>
            </svg>
            <span>Best trade pricing &bull; Official bill included</span>
          </div>
        </div>

        ${variants.length > 0 ? `
          <div id="qv-size-options" style="margin: 0.35rem 0 0.75rem;">
            <div style="font-size:0.75rem;font-weight:800;letter-spacing:0.06em;color:var(--color-text-secondary);text-transform:uppercase;margin-bottom:0.45rem;">SIZE</div>
            <div style="display:flex;flex-wrap:wrap;gap:0.45rem;">
              ${variants.map(v => {
    const isSoldOut = Number(v.stock || 0) <= 0;
    const isActive = selectedVariant && String(selectedVariant.id) === String(v.id);
    return `
                  <button type="button" class="pdp-option-card ${isActive ? 'active' : ''} ${isSoldOut ? 'sold-out' : ''}" data-qv-var-id="${escapeHTML(v.id)}" style="padding:0.42rem 0.85rem;">
                    <span class="opt-title">${escapeHTML(v.label)}</span>
                    ${isSoldOut ? `<span class="opt-sub" style="color:#DC2626;font-size:0.65rem;">Sold Out</span>` : ''}
                  </button>
                `;
  }).join('')}
            </div>
          </div>
        ` : ''}

        <div class="modal-description-text">
          ${escapeHTML(product.description || 'Premium architectural-grade hardware and trade supplies carefully curated for longevity and superior performance.')}
        </div>

        ${specsHtml}

        <div class="modal-purchase-footer">
          <div class="modal-qty-wrapper">
            <label for="modal-qty-input" class="modal-qty-label">Quantity</label>
            <div class="qty-counter modal-qty-counter">
              <button type="button" class="qty-btn" id="modal-qty-minus" aria-label="Decrease quantity">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="5" y1="12" x2="19" y2="12"></line></svg>
              </button>
              <input type="number" id="modal-qty-input" class="qty-input" value="1" min="1" max="999" readonly />
              <button type="button" class="qty-btn" id="modal-qty-plus" aria-label="Increase quantity">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
              </button>
            </div>
          </div>

          <div class="modal-cta-buttons">
            <button type="button" class="btn btn-primary modal-btn-cart" id="modal-add-cart-btn">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path>
                <line x1="3" y1="6" x2="21" y2="6"></line>
                <path d="M16 10a4 4 0 0 1-8 0"></path>
              </svg>
              <span>Add to Cart</span>
            </button>

            <button type="button" class="btn modal-btn-buy" id="modal-buy-now-btn">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
              </svg>
              <span>Instant Buy</span>
            </button>
          </div>
        </div>

        <div class="modal-shipping-banner">
          <div class="shipping-banner-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="1" y="3" width="15" height="13"></rect>
              <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>
              <circle cx="5.5" cy="18.5" r="2.5"></circle>
              <circle cx="18.5" cy="18.5" r="2.5"></circle>
            </svg>
          </div>
          <div class="shipping-banner-text">
            <strong>Free Dispatch Across India</strong> on orders ₹1,999+ &bull; Ships within 24h
          </div>
        </div>

        <div style="margin-top: 1rem; text-align: center; border-top: 1px dashed var(--color-border); padding-top: 0.75rem;">
          <a href="product.html?id=${encodeURIComponent(product.id)}" class="view-all-link" style="font-size: 0.85rem; display: inline-flex; align-items: center; gap: 6px; font-weight: 700; color: var(--color-terracotta);">
            <span>Configure Sizes / Paint / Bulk Specs</span> &rarr;
          </a>
        </div>
      </div>
    </div>
  `;

  const qtyInput = document.getElementById('modal-qty-input');
  const minusBtn = document.getElementById('modal-qty-minus');
  const plusBtn = document.getElementById('modal-qty-plus');

  minusBtn?.addEventListener('click', () => {
    let current = parseInt(qtyInput.value, 10) || 1;
    if (current > 1) qtyInput.value = current - 1;
  });

  plusBtn?.addEventListener('click', () => {
    let current = parseInt(qtyInput.value, 10) || 1;
    qtyInput.value = current + 1;
  });

  const syncQvVariantUI = () => {
    const addBtn = document.getElementById('modal-add-cart-btn');
    const buyBtn = document.getElementById('modal-buy-now-btn');
    if (!selectedVariant) return;
    const p = Number(selectedVariant.price);
    const mrp = selectedVariant.compareAtPrice ? Number(selectedVariant.compareAtPrice) : null;
    const disc = mrp && mrp > p ? Math.round(((mrp - p) / mrp) * 100) : 0;
    const pEl = document.getElementById('qv-price-current');
    const mrpEl = document.getElementById('qv-price-mrp');
    const savEl = document.getElementById('qv-savings-tag');
    const skuEl = body.querySelector('.modal-sku-chip');
    if (pEl) pEl.textContent = formatINR(p);
    if (mrpEl) {
      mrpEl.textContent = mrp && mrp > p ? formatINR(mrp) : '';
      mrpEl.style.display = mrp && mrp > p ? '' : 'none';
    }
    if (savEl) {
      savEl.textContent = disc > 0 ? `Save ${formatINR(mrp - p)} (${disc}% OFF)` : '';
      savEl.style.display = disc > 0 ? '' : 'none';
    }
    if (skuEl && selectedVariant.sku) skuEl.textContent = `SKU: ${selectedVariant.sku}`;

    const soldOut = Number(selectedVariant.stock || 0) <= 0;
    if (addBtn) {
      addBtn.disabled = soldOut;
      addBtn.querySelector('span').textContent = soldOut ? 'Out of Stock' : 'Add to Cart';
    }
    if (buyBtn) buyBtn.disabled = soldOut;
  };
  syncQvVariantUI();

  body.querySelectorAll('[data-qv-var-id]').forEach(btn => {
    btn.addEventListener('click', () => {
      const vid = btn.dataset.qvVarId;
      selectedVariant = variants.find(v => String(v.id) === String(vid)) || selectedVariant;
      body.querySelectorAll('[data-qv-var-id]').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      syncQvVariantUI();
    });
  });

  const buildQvCartConfig = () => selectedVariant ? {
    unitPrice: Number(selectedVariant.price),
    configuration: {
      variantId: selectedVariant.id,
      variantLabel: selectedVariant.label,
      size: selectedVariant.label,
      attributes: selectedVariant.attributes || { Size: selectedVariant.label }
    }
  } : null;

  document.getElementById('modal-add-cart-btn')?.addEventListener('click', () => {
    if (selectedVariant && Number(selectedVariant.stock || 0) <= 0) return;
    const qty = parseInt(qtyInput.value, 10) || 1;
    addToCart(product.id, qty, product, buildQvCartConfig());
    modal.classList.remove('active');
    document.body.style.overflow = '';
    openCartDrawer();
  });

  document.getElementById('modal-buy-now-btn')?.addEventListener('click', () => {
    if (selectedVariant && Number(selectedVariant.stock || 0) <= 0) return;
    const qty = parseInt(qtyInput.value, 10) || 1;
    addToCart(product.id, qty, product, buildQvCartConfig());
    modal.classList.remove('active');
    document.body.style.overflow = '';
    handleInstantCheckout();
  });

  body.querySelector('.btn-modal-write-review')?.addEventListener('click', (e) => {
    e.preventDefault();
    modal.classList.remove('active');
    document.body.style.overflow = '';
    openFeedbackModal(product.id, product.name);
  });

  const modalWishBtn = document.getElementById('modal-wishlist-toggle');
  modalWishBtn?.addEventListener('click', () => {
    const isNowIn = toggleWishlist(product.id);
    modalWishBtn.classList.toggle('active', isNowIn);
    const svgPath = modalWishBtn.querySelector('path');
    if (svgPath) {
      modalWishBtn.querySelector('svg').setAttribute('fill', isNowIn ? 'currentColor' : 'none');
    }
  });

  modal.classList.add('active');
  document.body.style.overflow = 'hidden';
}

/**
 * Slide-Over Mini Cart Drawer Management
 */
function initCartDrawer() {
  const backdrop = document.getElementById('cart-drawer-backdrop');
  const closeBtn = document.getElementById('cart-drawer-close');
  const headerCartBtn = document.getElementById('header-cart-btn');
  const continueBtn = document.getElementById('cart-continue-btn');
  const checkoutBtn = document.getElementById('cart-checkout-btn');
  const clearAllBtn = document.getElementById('cart-drawer-clear-all');

  const closeCart = () => {
    backdrop?.classList.remove('active');
    document.body.style.overflow = '';
  };

  headerCartBtn?.addEventListener('click', () => {
    renderCartDrawerContent();
    backdrop?.classList.add('active');
    document.body.style.overflow = 'hidden';
  });

  clearAllBtn?.addEventListener('click', () => {
    clearCart();
    renderCartDrawerContent();
  });

  closeBtn?.addEventListener('click', closeCart);
  continueBtn?.addEventListener('click', closeCart);
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) closeCart();
  });

  checkoutBtn?.addEventListener('click', () => {
    const count = getCartCount();
    if (count === 0) {
      showToast('Your cart is empty. Add products before checkout.', 'info');
      return;
    }
    openCheckoutModal();
  });

  window.addEventListener('devshree:cart-updated', () => {
    renderCartDrawerContent();
  });

  // Auto-open Checkout if navigated from PDP/Category via #checkout
  if (typeof window !== 'undefined' && window.location.hash === '#checkout') {
    setTimeout(() => {
      if (getCartCount() > 0) {
        openCheckoutModal();
      } else {
        renderCartDrawerContent();
        backdrop?.classList.add('active');
        document.body.style.overflow = 'hidden';
      }
      try {
        window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
      } catch (_) {}
    }, 120);
  }
}

/**
 * Setup modal controls for Checkout, Razorpay Simulation, and Order Tracking
 */
function initTrackingAndCheckoutModals() {
  document.getElementById('checkout-modal-close-btn')?.addEventListener('click', closeCheckoutModal);
  document.getElementById('checkout-modal')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('checkout-modal')) closeCheckoutModal();
  });

  document.getElementById('track-order-close-btn')?.addEventListener('click', () => {
    document.getElementById('track-order-modal')?.classList.remove('active');
    document.body.style.overflow = '';
  });
  document.getElementById('track-order-modal')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('track-order-modal')) {
      document.getElementById('track-order-modal')?.classList.remove('active');
      document.body.style.overflow = '';
    }
  });

  // Track Order links in header & announcement bar
  document.getElementById('header-track-order-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    openOrderTrackingModal();
  });

  // Razorpay simulation nav pills toggle
  document.querySelectorAll('.rzp-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.rzp-pill').forEach(p => p.classList.remove('active'));
      document.querySelectorAll('.rzp-tab-pane').forEach(pane => pane.style.display = 'none');
      pill.classList.add('active');

      if (pill.id === 'rzp-pill-upi') {
        const pane = document.getElementById('rzp-pane-upi');
        if (pane) pane.style.display = 'block';
      } else if (pill.id === 'rzp-pill-cards') {
        const pane = document.getElementById('rzp-pane-cards');
        if (pane) pane.style.display = 'block';
      } else if (pill.id === 'rzp-pill-netbanking') {
        const pane = document.getElementById('rzp-pane-netbanking');
        if (pane) pane.style.display = 'block';
      }
    });
  });
}

export function openCartDrawer() {
  renderCartDrawerContent();
  const backdrop = document.getElementById('cart-drawer-backdrop');
  backdrop?.classList.add('active');
  document.body.style.overflow = 'hidden';
}

function renderCartDrawerContent() {
  const itemsContainer = document.getElementById('cart-drawer-items');
  const countEl = document.getElementById('cart-drawer-count');
  const clearAllBtn = document.getElementById('cart-drawer-clear-all');
  const mrpRow = document.getElementById('cart-drawer-mrp-row');
  const mrpEl = document.getElementById('cart-drawer-mrp');
  const exclGstEl = document.getElementById('cart-drawer-excl-gst');
  const gstEl = document.getElementById('cart-drawer-gst');
  const subtotalEl = document.getElementById('cart-drawer-subtotal');
  const shippingEl = document.getElementById('cart-drawer-shipping');
  const totalEl = document.getElementById('cart-drawer-total');
  const meterText = document.getElementById('shipping-meter-text');
  const meterFill = document.getElementById('shipping-meter-fill');

  const cart = getCart();
  const totals = getCartTotals();
  const count = getCartCount();

  if (countEl) countEl.textContent = count;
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
  if (subtotalEl) subtotalEl.textContent = formatINR(totals.subtotal);
  if (shippingEl) shippingEl.textContent = totals.shipping === 0 ? (totals.subtotal > 0 ? 'FREE' : '₹0') : formatINR(totals.shipping);
  if (totalEl) totalEl.textContent = formatINR(totals.total);

  // Free shipping progress bar
  if (meterText && meterFill) {
    if (totals.shippingMode === 'free' || totals.shippingFee === 0) {
      meterText.innerHTML = `🎉 <strong>100% FREE Express Delivery</strong> on all orders!`;
      meterFill.style.width = '100%';
    } else if (totals.shippingMode === 'flat') {
      meterText.innerHTML = `🚚 Express Delivery: <strong>${formatINR(totals.shippingFee)}</strong> flat rate across India`;
      meterFill.style.width = '100%';
    } else {
      if (totals.subtotal >= totals.freeShippingThreshold) {
        meterText.innerHTML = `🎉 <strong>Congratulations!</strong> You have unlocked FREE Express Delivery!`;
        meterFill.style.width = '100%';
      } else {
        const remaining = totals.freeShippingThreshold - totals.subtotal;
        const pct = Math.min(100, Math.round((totals.subtotal / totals.freeShippingThreshold) * 100));
        meterText.innerHTML = `Add <strong>${formatINR(remaining)}</strong> more to qualify for <strong>FREE Delivery</strong>!`;
        meterFill.style.width = `${pct}%`;
      }
    }
  }

  if (!itemsContainer) return;

  if (cart.length === 0) {
    itemsContainer.innerHTML = renderEmptyStateHtml({
      icon: 'cart',
      title: 'Your Cart is Empty',
      description: 'Explore top hardware fittings, electrical switches, pipes, paints, and laminates.',
      actionLabel: 'Continue Shopping',
      actionHref: '#top-categories-bar-section',
      actionId: 'cart-drawer-shop-now',
      compact: true
    });
    itemsContainer.querySelector('#cart-drawer-shop-now')?.addEventListener('click', () => {
      document.getElementById('cart-drawer-backdrop')?.classList.remove('active');
      document.body.style.overflow = '';
    });
    return;
  }

  itemsContainer.innerHTML = cart.map(item => {
    const itemKey = item.configKey || item.productId;
    const specSummary = formatCartItemSummary(item);
    const paintHex = item.configuration?.paint?.hexCode;
    return `
    <div class="cart-item" data-cart-item-id="${escapeHTML(itemKey)}">
      <div class="cart-item-img-box">
        <img src="${item.productSnapshot?.image || ''}" alt="${escapeHTML(item.productSnapshot?.name || '')}" style="max-width:100%;max-height:100%;object-fit:contain;" />
      </div>
      <div class="cart-item-details">
        <h4 class="cart-item-name">${escapeHTML(item.productSnapshot?.name || '')}</h4>
        ${specSummary ? `
          <div class="cart-item-specs" style="font-size:0.75rem;color:var(--color-text-secondary);margin:2px 0 4px;display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            ${paintHex ? `<span style="display:inline-block;width:11px;height:11px;border-radius:50%;background:${escapeHTML(paintHex)};border:1px solid rgba(0,0,0,0.2);flex-shrink:0;"></span>` : ''}
            <span>${escapeHTML(specSummary)}</span>
          </div>
        ` : ''}
        <div class="cart-item-price">${formatINR(item.productSnapshot?.price || 0)}</div>
        <div class="cart-item-stepper">
          <div class="qty-counter" style="height:30px;">
            <button type="button" class="qty-btn" data-cart-minus="${escapeHTML(itemKey)}" style="width:28px;height:30px;font-size:0.9rem;">-</button>
            <span style="width:32px;display:flex;align-items:center;justify-content:center;font-size:0.85rem;font-weight:700;">${item.quantity}</span>
            <button type="button" class="qty-btn" data-cart-plus="${escapeHTML(itemKey)}" style="width:28px;height:30px;font-size:0.9rem;">+</button>
          </div>
          <button type="button" class="cart-item-remove-btn" data-cart-remove="${escapeHTML(itemKey)}">Remove</button>
        </div>
      </div>
    </div>
  `;
  }).join('');

  // Bind Stepper & Remove inside Cart Drawer
  itemsContainer.querySelectorAll('[data-cart-minus]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.cartMinus;
      const current = cart.find(i => (i.configKey || String(i.productId)) === key)?.quantity || 1;
      updateQuantity(key, current - 1);
    });
  });

  itemsContainer.querySelectorAll('[data-cart-plus]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.cartPlus;
      const current = cart.find(i => (i.configKey || String(i.productId)) === key)?.quantity || 1;
      updateQuantity(key, current + 1);
    });
  });

  itemsContainer.querySelectorAll('[data-cart-remove]').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.cartRemove;
      removeFromCart(key);
    });
  });
}

/**
 * Render Customer Reviews & Feedback
 */
function renderReviews() {
  renderCustomerFeedback('reviews-grid');
}

/**
 * Newsletter Form Validation and Feedback
 */
function initNewsletterForm() {
  const form = document.getElementById('newsletter-form');
  if (!form) return;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const emailInput = form.querySelector('input[type="email"]');
    const email = emailInput?.value.trim();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showToast('Please provide a valid email address.', 'error');
      emailInput?.focus();
      return;
    }

    showToast('Thank you for subscribing! We will notify you about contractor discounts and offers.', 'success');
    form.reset();
  });
}

/**
 * Initialize Authentication, Account Dropdown, and Modal Controls
 */
function initAuthUI() {
  // Listen for live auth state changes
  listenAuthState((user) => {
    updateAccountModalProfile(user);
  });

  window.addEventListener('devshree:auth-state-changed', (e) => {
    updateAccountModalProfile(e.detail?.user || null);
  });

  window.addEventListener('devshree:review-submitted', (e) => {
    const { productId, rating, reviewCount } = e.detail || {};
    if (!productId) return;
    document.querySelectorAll(`[data-product-rating-box="${productId}"]`).forEach(box => {
      box.innerHTML = `
        <div class="rating-stars" aria-label="${rating} out of 5 stars">
          ${renderStars(rating)}
        </div>
        <span class="rating-score">${Number(rating).toFixed(1)}</span>
        <span class="rating-count">(${reviewCount})</span>
        <button type="button" class="btn-product-review-trigger" data-review-product-id="${productId}" data-review-product-name="" title="Add your review">
          + Review
        </button>
      `;
      box.querySelector('.btn-product-review-trigger')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        openFeedbackModal(productId);
      });
    });
  });

  // Account button in header
  const accountBtn = document.getElementById('header-account-btn');
  accountBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    const user = getCurrentUser();
    if (user) {
      updateAccountModalProfile(user);
      openUserInvoicesModal();
    } else {
      openAuthModal('login');
    }
  });

  // Account button in mobile drawer
  document.getElementById('mobile-account-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    document.getElementById('mobile-drawer')?.classList.remove('active');
    document.getElementById('mobile-drawer-overlay')?.classList.remove('active');
    document.body.style.overflow = '';
    const user = getCurrentUser();
    if (user) {
      updateAccountModalProfile(user);
      openUserInvoicesModal();
    } else {
      openAuthModal('login');
    }
  });

  // Close buttons for modals
  document.getElementById('auth-modal-close-btn')?.addEventListener('click', closeAuthModal);
  document.getElementById('auth-modal')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('auth-modal')) closeAuthModal();
  });

  document.getElementById('invoices-modal-close-btn')?.addEventListener('click', () => {
    document.getElementById('invoices-list-modal')?.classList.remove('active');
    document.body.style.overflow = '';
  });
  document.getElementById('invoices-list-modal')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('invoices-list-modal')) {
      document.getElementById('invoices-list-modal')?.classList.remove('active');
      document.body.style.overflow = '';
    }
  });

  document.getElementById('tax-invoice-close-btn')?.addEventListener('click', () => {
    document.getElementById('tax-invoice-modal')?.classList.remove('active');
    document.body.style.overflow = '';
  });
  document.getElementById('tax-invoice-modal')?.addEventListener('click', (e) => {
    if (e.target === document.getElementById('tax-invoice-modal')) {
      document.getElementById('tax-invoice-modal')?.classList.remove('active');
      document.body.style.overflow = '';
    }
  });

  // Switch Auth Tabs
  document.getElementById('tab-btn-login')?.addEventListener('click', () => switchAuthTab('login'));
  document.getElementById('tab-btn-register')?.addEventListener('click', () => switchAuthTab('register'));
  document.getElementById('switch-to-register')?.addEventListener('click', () => switchAuthTab('register'));
  document.getElementById('switch-to-login')?.addEventListener('click', () => switchAuthTab('login'));
  document.getElementById('link-to-forgot')?.addEventListener('click', () => switchAuthTab('forgot'));
  document.getElementById('forgot-back-to-login')?.addEventListener('click', () => switchAuthTab('login'));

  // Sign out button
  document.getElementById('user-signout-btn')?.addEventListener('click', async (e) => {
    e?.preventDefault();
    const modal = document.getElementById('invoices-list-modal');
    if (modal) modal.classList.remove('active');
    document.body.style.overflow = '';
    updateAccountModalProfile(null);
    try {
      await logoutCustomer();
    } catch (err) {
      console.warn('[Home] Sign out error:', err);
    }
  });

  // Sign in form submit
  const loginForm = document.getElementById('auth-login-form');
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email')?.value.trim();
    const password = document.getElementById('login-password')?.value;

    if (!email || !password) {
      showToast('Please enter both your email address and password.', 'error');
      return;
    }

    const submitBtn = document.getElementById('login-submit-btn');
    const originalText = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) {
      submitBtn.textContent = 'Signing in...';
      submitBtn.disabled = true;
    }

    try {
      const user = await loginCustomer(email, password);
      closeAuthModal();
      loginForm.reset();
      const isAdmin = user && (user.role === 'admin' || isAdminEmail(user.email));
      if (isAdmin) {
        showToast('Admin access verified! Opening Admin Console...', 'success');
      }
    } catch (err) {
      console.warn('[Devshree] Login attempt failed:', err);
    } finally {
      if (submitBtn) {
        submitBtn.textContent = originalText;
        submitBtn.disabled = false;
      }
    }
  });

  // Register form submit
  const registerForm = document.getElementById('auth-register-form');
  registerForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('reg-name')?.value.trim();
    const email = document.getElementById('reg-email')?.value.trim();
    const phone = document.getElementById('reg-phone')?.value.trim();
    const password = document.getElementById('reg-password')?.value;
    const confirmPassword = document.getElementById('reg-confirm-password')?.value;

    if (!name || !email || !password) {
      showToast('Please fill in your name, email, and password.', 'error');
      return;
    }

    if (password.length < 6) {
      showToast('Password must be at least 6 characters long.', 'error');
      return;
    }

    if (password !== confirmPassword) {
      showToast('Passwords do not match. Please re-enter carefully.', 'error');
      return;
    }

    const submitBtn = document.getElementById('register-submit-btn');
    const originalText = submitBtn ? submitBtn.textContent : '';
    if (submitBtn) {
      submitBtn.textContent = 'Creating account...';
      submitBtn.disabled = true;
    }

    try {
      await registerCustomer(name, email, phone, password);
      closeAuthModal();
      registerForm.reset();
    } catch (err) {
      console.warn('[Devshree] Register attempt failed:', err);
    } finally {
      if (submitBtn) {
        submitBtn.textContent = originalText;
        submitBtn.disabled = false;
      }
    }
  });

  // Forgot password form submit
  const forgotForm = document.getElementById('auth-forgot-form');
  forgotForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('forgot-email')?.value.trim();
    if (!email) {
      showToast('Please enter your email address.', 'error');
      return;
    }
    await resetPassword(email);
    switchAuthTab('login');
  });

  // Google sign-in
  document.getElementById('google-signin-btn')?.addEventListener('click', async () => {
    try {
      await loginWithGoogle();
      closeAuthModal();
    } catch (err) {
      console.warn('[Devshree] Google sign-in error:', err);
    }
  });

  // Instant Guest Access button (for quick browsing / fallback)
  document.getElementById('auth-demo-guest-btn')?.addEventListener('click', () => {
    const demoGuest = {
      uid: 'guest-' + Date.now().toString(36),
      displayName: 'Valued Customer',
      email: 'customer@devshree.in',
      phone: '+91 98765 43210',
      role: 'customer'
    };
    setStorage('devshree_current_user', demoGuest);
    notifyAuthChange(demoGuest);
    showToast('Signed in as Guest Customer! You can now place orders & generate GST bills.', 'success');
    closeAuthModal();
  });
}

async function updateAccountModalProfile(user) {
  const nameEl = document.getElementById('user-display-name');
  const emailEl = document.getElementById('user-display-email');
  const initialEl = document.getElementById('user-avatar-initial');
  const roleBadge = document.getElementById('user-role-badge');
  const quickActions = document.getElementById('admin-profile-quick-actions');
  if (!user) {
    if (nameEl) nameEl.textContent = 'Customer Account';
    if (emailEl) emailEl.textContent = 'user@devshree.in';
    if (initialEl) initialEl.textContent = 'U';
    if (roleBadge) {
      roleBadge.textContent = 'Verified Customer';
      roleBadge.style.background = '';
      roleBadge.style.color = '';
    }
    if (quickActions) quickActions.innerHTML = '';
    return;
  }

  const displayName = user.displayName || user.email?.split('@')[0] || 'Customer';
  if (nameEl) nameEl.textContent = displayName;
  if (emailEl) emailEl.textContent = user.email || '';
  if (initialEl) initialEl.textContent = displayName.charAt(0).toUpperCase();

  const isAdmin = await checkIsUserAdmin(user);
  if (isAdmin) {
    if (roleBadge) {
      roleBadge.textContent = 'Store Administrator';
      roleBadge.style.background = '#ED2024';
      roleBadge.style.color = '#FFFFFF';
    }
    if (quickActions) {
      quickActions.innerHTML = '';
    }
  } else {
    if (roleBadge) {
      roleBadge.textContent = 'Verified Customer';
      roleBadge.style.background = '';
      roleBadge.style.color = '';
    }
    if (quickActions) {
      quickActions.innerHTML = '';
    }
  }
}



/**
 * Initialize Home Page Catalogs Carousel Track & View Pill Handlers
 * Matches reference photo with direct PDF downloads and in-browser modal viewing
 */
/**
 * Initialize Home Page Official Brand PDF Catalogs Rail & View / Download Handlers
 * Matches Devshree's Scandinavian architectural library aesthetic with modal previews and direct downloads.
 */
function initHomeCatalogsCarousel() {
  const track = document.getElementById('home-pdf-catalogs-track') || document.getElementById('home-catalogs-track');
  const prevBtn = document.getElementById('pdf-catalogs-prev');
  const nextBtn = document.getElementById('pdf-catalogs-next') || document.getElementById('home-catalogs-next');
  if (!track) return;

  const renderTrackItems = (sourceCatalogs) => {
    if (!sourceCatalogs || sourceCatalogs.length === 0) {
      track.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:40px 20px;color:#78716C;">
          <p style="font-size:1.05rem;font-weight:600;margin-bottom:6px;">No brand lookbooks published yet.</p>
          <p style="font-size:0.875rem;">New factory catalogs and datasheets added by admin will appear here automatically.</p>
        </div>
      `;
      return;
    }

    track.innerHTML = sourceCatalogs.map(c => `
      <article class="pdf-catalog-card" data-catalog-id="${escapeHTML(c.id)}">
        <div class="pdf-card-cover-wrap">
          <img src="${escapeHTML(c.coverImage || 'assets/images/catalogs/catalog_acrysoft_genoa.jpg')}" alt="${escapeHTML(c.title)}" class="pdf-card-cover-img" loading="lazy" />
          <span class="pdf-brand-badge">${escapeHTML(c.brand)}</span>
          <span class="pdf-type-badge">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8" fill="none" stroke="#FFF" stroke-width="2"></polyline></svg>
            PDF
          </span>
        </div>
        <div class="pdf-card-body">
          <span class="pdf-card-cat">${escapeHTML(c.category)}</span>
          <h3 class="pdf-card-title">${escapeHTML(c.title)}</h3>
          <p class="pdf-card-desc">${escapeHTML(c.description || '')}</p>
          <div class="pdf-card-meta">
            <span class="pdf-meta-pill">${c.pages || 1} Pages</span>
            <span class="pdf-meta-pill">${escapeHTML(c.size || 'PDF')}</span>
          </div>
          <div class="pdf-card-actions">
            <button type="button" class="btn-pdf-view" data-view-pdf="${escapeHTML(c.pdfUrl)}" data-title="${escapeHTML(c.title)}" data-filename="${escapeHTML(c.filename || 'catalog.pdf')}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
              <span>View PDF</span>
            </button>
            <a href="${escapeHTML(c.pdfUrl)}" download="${escapeHTML(c.filename || 'catalog.pdf')}" class="btn-pdf-download" title="Download ${escapeHTML(c.title)} PDF">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
              <span>Download</span>
            </a>
            <a href="https://wa.me/?text=${encodeURIComponent('Check out the ' + c.brand + ' catalog (' + c.title + ') on Devshree: ' + window.location.origin + '/catalogs.html?q=' + encodeURIComponent(c.brand))}" target="_blank" rel="noopener noreferrer" class="btn-pdf-download" style="background:#F0FDF4;color:#15803D;border-color:#BBF7D0;padding:6px 9px;" title="Share with client on WhatsApp">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2c-5.46 0-9.91 4.45-9.91 9.91 0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.816 9.816 0 0 0 12.04 2zm.01 1.67c2.2 0 4.26.86 5.82 2.42a8.225 8.225 0 0 1 2.41 5.83c0 4.54-3.7 8.24-8.24 8.24-1.48 0-2.93-.4-4.2-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.196 8.196 0 0 1-1.26-4.38c0-4.54 3.7-8.24 8.24-8.24zm4.52 11.53c-.25-.13-1.47-.72-1.7-.81-.23-.08-.39-.13-.56.13-.17.25-.64.81-.79.97-.14.17-.29.19-.54.06-.25-.13-1.06-.39-2.02-1.25-.75-.67-1.26-1.5-1.41-1.75-.15-.25-.02-.39.11-.51.11-.11.25-.29.38-.44.13-.14.17-.25.25-.42.08-.17.04-.31-.02-.44-.06-.13-.56-1.35-.77-1.85-.2-.49-.41-.42-.56-.43h-.48c-.17 0-.44.06-.67.31-.23.25-.88.86-.88 2.1 0 1.24.9 2.45 1.03 2.62.13.17 1.77 2.71 4.29 3.8.6.26 1.07.41 1.44.53.61.19 1.16.17 1.6.1 1.02-.15 1.47-.83 1.68-1.16.21-.34.21-.63.15-.76-.07-.13-.25-.2-.5-.33z"/></svg>
              <span>Share</span>
            </a>
          </div>
        </div>
      </article>
    `).join('');

    // Modal PDF Viewer Binding for in-browser inspection
    track.querySelectorAll('.btn-pdf-view, .btn-catalog-view-pill').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const pdf = btn.dataset.viewPdf || btn.getAttribute('href');
        const title = btn.dataset.title || 'Brand Catalog Lookbook';
        const filename = btn.dataset.filename || 'catalog.pdf';
        const catalogId = btn.closest('[data-catalog-id]')?.dataset.catalogId || '';
        if (typeof openPdfViewerModal === 'function') {
          e.preventDefault();
          openPdfViewerModal(pdf, title, filename, catalogId);
        }
      });
    });
  };

  // Retrieve dynamic catalogs from catalogs-data.js or localStorage
  const initialCatalogs = (typeof getActiveCatalogs === 'function')
    ? getActiveCatalogs()
    : (typeof DEVSHREE_CATALOGS !== 'undefined' ? DEVSHREE_CATALOGS : []);

  renderTrackItems(initialCatalogs);

  // Asynchronous sync with Firestore so reloads and mobile visits display current catalogs
  if (typeof fetchActiveCatalogs === 'function') {
    fetchActiveCatalogs().then(fresh => {
      if (Array.isArray(fresh) && JSON.stringify(fresh.map(c => c.id)) !== JSON.stringify(initialCatalogs.map(c => c.id))) {
        renderTrackItems(fresh);
      }
    }).catch(() => { });
  }

  // Next / Prev Smooth Horizontal Scrolling
  prevBtn?.replaceWith(prevBtn.cloneNode(true));
  nextBtn?.replaceWith(nextBtn.cloneNode(true));
  const newPrevBtn = document.getElementById('pdf-catalogs-prev');
  const newNextBtn = document.getElementById('pdf-catalogs-next') || document.getElementById('home-catalogs-next');

  newPrevBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    track.scrollBy({ left: -340, behavior: 'smooth' });
  });

  newNextBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    track.scrollBy({ left: 340, behavior: 'smooth' });
  });
}

// Live sync listener for catalogs & products updates from admin console
if (typeof window !== 'undefined' && !window._devshreeHomeCatalogsBound) {
  window._devshreeHomeCatalogsBound = true;
  window.addEventListener('devshree:catalogs-updated', () => initHomeCatalogsCarousel());
  window.addEventListener('storage', (e) => {
    if (e.key === 'devshree_custom_catalogs') initHomeCatalogsCarousel();
    if (e.key === 'devshree_cached_products') {
      renderProductSections();
    }
  });
  window.addEventListener('devshree:products-updated', () => {
    renderProductSections();
  });
}
