/**
 * DEVSHREE — REUSABLE UX HELPERS (ux-helpers.js)
 * Zero-dependency helpers for:
 *  1. Skeleton Loaders (matching real card/table/catalog/subcategory dimensions)
 *  2. Optimistic UI (instant update, duplicate guard, subtle sync pill, auto-rollback)
 *  3. Professional Empty States (minimal SVG icons + clear action CTAs)
 *  4. Smooth page reveal helpers
 */

import { escapeHTML } from './utils.js';

const EMPTY_ICONS = {
  products: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>`,
  cart: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>`,
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>`,
  orders: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect><path d="M9 14l2 2 4-4"></path></svg>`,
  customers: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg>`,
  notifications: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>`,
  catalogs: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line></svg>`,
  inbox: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg>`
};

/**
 * Generate skeleton product cards matching .befurbe-card dimensions
 * @param {number} count
 * @returns {string}
 */
export function renderProductGridSkeletons(count = 5) {
  return Array.from({ length: count }).map(() => `
    <div class="ds-skeleton-product-card" aria-hidden="true">
      <div class="ds-skeleton ds-skeleton-product-img"></div>
      <div class="ds-skeleton-product-body">
        <div class="ds-skeleton ds-skeleton-line short"></div>
        <div class="ds-skeleton ds-skeleton-line title"></div>
        <div class="ds-skeleton ds-skeleton-line medium"></div>
        <div class="ds-skeleton ds-skeleton-line price" style="margin-top:4px;"></div>
      </div>
    </div>
  `).join('');
}

/**
 * Generate skeleton subcategory cards matching .cat-subcats-photo-grid.subcats-only-grid
 * @param {number} count
 * @returns {string}
 */
export function renderSubcatGridSkeletons(count = 6) {
  return Array.from({ length: count }).map(() => `
    <div class="ds-skeleton-subcat-card" aria-hidden="true">
      <div class="ds-skeleton ds-skeleton-subcat-img"></div>
      <div class="ds-skeleton ds-skeleton-line medium" style="height:16px;"></div>
      <div class="ds-skeleton ds-skeleton-line short" style="height:11px;"></div>
    </div>
  `).join('');
}

/**
 * Generate skeleton table rows for Admin Products, Orders, Customers tables
 * @param {number} cols
 * @param {number} rows
 * @returns {string}
 */
export function renderTableSkeletonRows(cols = 6, rows = 5) {
  return Array.from({ length: rows }).map(() => `
    <tr class="ds-skeleton-row" aria-hidden="true">
      ${Array.from({ length: cols }).map((_, i) => i === 0 ? `
        <td>
          <div class="ds-skeleton-row-flex">
            <div class="ds-skeleton ds-skeleton-thumb"></div>
            <div style="flex:1;min-width:80px;display:flex;flex-direction:column;gap:6px;">
              <div class="ds-skeleton ds-skeleton-line medium"></div>
              <div class="ds-skeleton ds-skeleton-line short" style="height:10px;"></div>
            </div>
          </div>
        </td>
      ` : `
        <td><div class="ds-skeleton ds-skeleton-line ${i === cols - 1 ? 'short' : 'medium'}"></div></td>
      `).join('')}
    </tr>
  `).join('');
}

/**
 * Generate skeleton lookbook catalog cards
 * @param {number} count
 * @returns {string}
 */
export function renderCatalogCardSkeletons(count = 6) {
  return Array.from({ length: count }).map(() => `
    <div class="ds-skeleton-catalog-card" aria-hidden="true">
      <div class="ds-skeleton ds-skeleton-catalog-cover"></div>
      <div class="ds-skeleton-catalog-body">
        <div class="ds-skeleton ds-skeleton-line short"></div>
        <div class="ds-skeleton ds-skeleton-line title"></div>
        <div class="ds-skeleton ds-skeleton-line medium"></div>
        <div style="display:flex;gap:8px;margin-top:6px;">
          <div class="ds-skeleton" style="flex:1;height:36px;border-radius:8px;"></div>
          <div class="ds-skeleton" style="width:90px;height:36px;border-radius:8px;"></div>
        </div>
      </div>
    </div>
  `).join('');
}

/**
 * Render a polished, reusable Empty State HTML block
 * @param {Object} opts
 * @returns {string}
 */
export function renderEmptyStateHtml({
  icon = 'inbox',
  title = 'Nothing here yet',
  description = 'Try adjusting your filters or check back shortly.',
  actionLabel = '',
  actionHref = '',
  actionId = '',
  secondaryLabel = '',
  secondaryId = '',
  compact = false
} = {}) {
  const svg = EMPTY_ICONS[icon] || EMPTY_ICONS.inbox;
  const primaryBtn = actionLabel
    ? (actionHref
        ? `<a href="${escapeHTML(actionHref)}" class="ds-empty-btn" ${actionId ? `id="${escapeHTML(actionId)}"` : ''}>${escapeHTML(actionLabel)}</a>`
        : `<button type="button" class="ds-empty-btn" ${actionId ? `id="${escapeHTML(actionId)}"` : ''}>${escapeHTML(actionLabel)}</button>`)
    : '';
  const secondaryBtn = secondaryLabel
    ? `<button type="button" class="ds-empty-btn secondary" ${secondaryId ? `id="${escapeHTML(secondaryId)}"` : ''}>${escapeHTML(secondaryLabel)}</button>`
    : '';

  return `
    <div class="ds-empty-state ${compact ? 'compact' : ''}" role="status" aria-live="polite">
      <div class="ds-empty-icon" aria-hidden="true">${svg}</div>
      <h3 class="ds-empty-title">${escapeHTML(title)}</h3>
      <p class="ds-empty-desc">${escapeHTML(description)}</p>
      ${(primaryBtn || secondaryBtn) ? `<div class="ds-empty-actions">${primaryBtn}${secondaryBtn}</div>` : ''}
    </div>
  `;
}

// =========================================================================
// Optimistic UI Engine (Instant Updates + Duplicate Guard + Auto Rollback)
// =========================================================================
const inFlightKeys = new Set();
let activeSyncCount = 0;
let syncPillEl = null;

function ensureSyncPill() {
  if (typeof document === 'undefined') return null;
  if (syncPillEl) return syncPillEl;
  syncPillEl = document.createElement('div');
  syncPillEl.className = 'ds-sync-pill';
  syncPillEl.setAttribute('role', 'status');
  syncPillEl.setAttribute('aria-live', 'polite');
  syncPillEl.innerHTML = `<span class="ds-sync-pill-dot" aria-hidden="true"></span><span class="ds-sync-pill-text">Saving changes...</span>`;
  document.body.appendChild(syncPillEl);
  return syncPillEl;
}

function setSyncPill(delta, label = 'Saving changes...') {
  activeSyncCount = Math.max(0, activeSyncCount + delta);
  const el = ensureSyncPill();
  if (!el) return;
  const textEl = el.querySelector('.ds-sync-pill-text');
  if (textEl && label) textEl.textContent = label;
  el.classList.toggle('visible', activeSyncCount > 0);
}

/**
 * Execute a mutation optimistically:
 *  - Guards against duplicate clicks / conflicting updates with `key`
 *  - Immediately calls `applyOptimistic()`
 *  - Runs `request()` in background with subtle pending indicator
 *  - Automatically calls `rollback()` + `onError(err)` on failure
 */
export async function withOptimisticUpdate({
  key,
  label = 'Saving changes...',
  applyOptimistic,
  request,
  rollback,
  onSuccess,
  onError,
  pendingEl = null,
  buttonEl = null
}) {
  if (key && inFlightKeys.has(key)) {
    return { skipped: true };
  }
  if (key) inFlightKeys.add(key);

  if (pendingEl) pendingEl.classList.add('ds-is-pending');
  if (buttonEl) {
    buttonEl.classList.add('ds-btn-loading');
    buttonEl.setAttribute('aria-busy', 'true');
  }
  setSyncPill(1, label);

  try {
    if (typeof applyOptimistic === 'function') applyOptimistic();
    const result = typeof request === 'function' ? await request() : undefined;
    if (typeof onSuccess === 'function') onSuccess(result);
    return { ok: true, result };
  } catch (err) {
    if (typeof rollback === 'function') {
      try { rollback(err); } catch (_) {}
    }
    if (typeof onError === 'function') onError(err);
    return { ok: false, error: err };
  } finally {
    if (key) inFlightKeys.delete(key);
    if (pendingEl) pendingEl.classList.remove('ds-is-pending');
    if (buttonEl) {
      buttonEl.classList.remove('ds-btn-loading');
      buttonEl.removeAttribute('aria-busy');
    }
    setSyncPill(-1);
  }
}
