/**
 * DEVSHREE ADMIN — DYNAMIC OPTION GROUPS, AUTO-COMBINATION MATRIX & PAINT STUDIO
 * Supports:
 * - Add, rename, reorder, delete option groups & values (1, 2, 3+ groups, nothing hardcoded)
 * - Automatic Cartesian combination generation preserving existing prices/SKUs/stock
 * - Per-combination Price, Original Price (MRP), Stock, SKU, Active/Inactive, Remove
 * - Bulk Edit Prices (fixed price, % adjustment, MRP)
 * - Strict validation (no duplicate groups/values, no negative values, no missing prices)
 */

import { getSupabaseClient, isSupabaseConfigured } from './supabase-config.js';
import { getStorage, setStorage, showToast, escapeHTML } from './utils.js';
import { fetchPaintTypes, fetchPaintBrands, getPaintStudioConfig, savePaintStudioConfig, fetchRemotePaintStudioConfig } from './products.js';

const LOCAL_VARIANTS_MAP_KEY = 'devshree_product_variants_map';
const LOCAL_OPTION_GROUPS_MAP_KEY = 'devshree_product_option_groups_map';
const LOCAL_PAINT_PRODUCTS_KEY = 'devshree_paint_products_local';
const LOCAL_PAINT_COLORS_KEY = 'devshree_paint_colors_local';

const OPTION_GROUP_PRESETS = {
  'Thickness': ['6mm', '9mm', '12mm', '16mm', '18mm', '25mm'],
  'Size': ['7ftx4ft', '8ftx4ft'],
  'Pipe Size': ['1/2"', '3/4"', '1"', '1.5"', '2"'],
  'Wire Gauge': ['1.0 sqmm', '1.5 sqmm', '2.5 sqmm', '4.0 sqmm'],
  'Pack Size': ['1L', '4L', '10L', '20L'],
  'Hardware Size': ['4 inch', '6 inch', '8 inch', '10 inch'],
  'Calibrated': ['Yes', 'No']
};

const ALLOWED_SIZE_UNITS = ['feet', 'kg', 'inch', 'mm', 'pcs', 'set', 'dozen'];

function detectSizeUnit(variants = []) {
  const firstLabel = String(variants[0]?.label || '').trim().toLowerCase();
  if (!firstLabel) return '';
  for (const u of ALLOWED_SIZE_UNITS) {
    if (firstLabel.endsWith(' ' + u) || firstLabel.endsWith(u)) return u;
  }
  return '';
}

function stripUnitFromLabel(label = '', unit = '') {
  const raw = String(label || '').trim();
  if (!unit) return raw;
  const re = new RegExp(`\\s*${unit}$`, 'i');
  return raw.replace(re, '').trim();
}

export function renderUnitSizesBox() {
  const box = document.getElementById('prod-unit-sizes-box');
  const listEl = document.getElementById('prod-unit-sizes-list');
  const unitLabelEl = document.getElementById('prod-unit-sizes-label');
  const unitSelect = document.getElementById('prod-size-input');
  if (!box || !listEl || !unitSelect) return;

  const unit = unitSelect.value.trim();
  if (!unit || workingOptionGroups.length > 0) {
    box.style.display = 'none';
    listEl.innerHTML = '';
    return;
  }

  box.style.display = 'block';
  if (unitLabelEl) unitLabelEl.textContent = unit;

  if (workingVariants.length === 0) {
    listEl.innerHTML = `<div style="font-size:0.78rem;color:#77746D;">Click <strong>+ Add Size</strong> to add sizes in ${escapeHTML(unit)}.</div>`;
    return;
  }

  listEl.innerHTML = workingVariants.map((v, idx) => {
    const numVal = stripUnitFromLabel(v.label, unit);
    return `
      <div style="display:grid;grid-template-columns:1.2fr auto 1fr 0.8fr auto;gap:0.45rem;align-items:center;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:8px;padding:0.45rem 0.6rem;">
        <input type="text" class="admin-input" data-usize-val="${idx}" value="${escapeHTML(numVal)}" placeholder="Size (e.g. 4, 6, 8)" style="padding:0.38rem 0.55rem;font-size:0.82rem;font-weight:700;" />
        <span style="font-size:0.78rem;font-weight:700;color:#ED2024;background:#FEF2F2;padding:0.35rem 0.55rem;border-radius:6px;">${escapeHTML(unit)}</span>
        <input type="number" class="admin-input" data-usize-price="${idx}" value="${v.price ?? ''}" min="0" step="any" placeholder="Price (₹) *" style="padding:0.38rem 0.55rem;font-size:0.82rem;" />
        <input type="number" class="admin-input" data-usize-stock="${idx}" value="${v.stock ?? 25}" min="0" placeholder="Stock" style="padding:0.38rem 0.55rem;font-size:0.82rem;" />
        <button type="button" data-usize-del="${idx}" title="Remove size" style="border:1px solid #FECACA;background:#FEF2F2;color:#DC2626;border-radius:6px;width:28px;height:28px;font-weight:800;cursor:pointer;">&times;</button>
      </div>
    `;
  }).join('');

  listEl.querySelectorAll('[data-usize-val]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = parseInt(inp.dataset.usizeVal, 10);
      const val = inp.value.trim();
      const fullLabel = val ? `${val} ${unit}` : '';
      workingVariants[idx].label = fullLabel;
      workingVariants[idx].attributes = { Size: fullLabel };
    });
  });

  listEl.querySelectorAll('[data-usize-price]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = parseInt(inp.dataset.usizePrice, 10);
      workingVariants[idx].price = inp.value === '' ? '' : Number(inp.value);
    });
  });

  listEl.querySelectorAll('[data-usize-stock]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = parseInt(inp.dataset.usizeStock, 10);
      workingVariants[idx].stock = inp.value === '' ? 0 : Number(inp.value);
    });
  });

  listEl.querySelectorAll('[data-usize-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.usizeDel, 10);
      workingVariants.splice(idx, 1);
      if (workingVariants.length === 0) {
        unitSelect.value = '';
      }
      renderUnitSizesBox();
    });
  });
}

// Working state for the currently edited/created product
let workingOptionGroups = []; // [{ name: 'Thickness', values: ['6mm', '9mm'] }, ...]
let workingVariants = [];     // [{ id, label, attributes, price, compareAtPrice, stock, sku, isAvailable }]

// Pure Cartesian combination generator (exported for unit tests too)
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
    if (!String(v.label || '').trim()) {
      return { valid: false, error: 'Please enter a size / option name for every row.' };
    }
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

export function getWorkingOptionGroups() {
  return workingOptionGroups;
}

export function getWorkingVariants() {
  return workingVariants;
}

export function getVariantsSummaryPayload() {
  const activeVars = workingVariants.filter(v => v.isAvailable !== false && v.price !== '' && !isNaN(Number(v.price)));
  const minP = activeVars.length > 0 ? Math.min(...activeVars.map(v => Number(v.price))) : null;
  const minVar = activeVars.find(v => Number(v.price) === minP) || null;
  return {
    optionGroups: workingOptionGroups,
    variantCount: activeVars.length,
    minVariantPrice: minP,
    minVariantComparePrice: minVar?.compareAtPrice ? Number(minVar.compareAtPrice) : null
  };
}

export function clearWorkingVariants() {
  workingOptionGroups = [];
  workingVariants = [];
  const unitSelect = document.getElementById('prod-size-input');
  if (unitSelect) unitSelect.value = '';
  const advDetails = document.getElementById('admin-advanced-options-details');
  if (advDetails) advDetails.open = workingOptionGroups.length > 0;

  renderOptionGroupsUI();
  renderWorkingVariantsTable();
  renderUnitSizesBox();
}

export async function loadVariantsForProduct(productId) {
  const localGroupsMap = getStorage(LOCAL_OPTION_GROUPS_MAP_KEY, {});
  const localMap = getStorage(LOCAL_VARIANTS_MAP_KEY, {});
  workingOptionGroups = Array.isArray(localGroupsMap[productId]) ? JSON.parse(JSON.stringify(localGroupsMap[productId])) : [];
  workingVariants = Array.isArray(localMap[productId]) ? JSON.parse(JSON.stringify(localMap[productId])) : [];

  if (isSupabaseConfigured && productId) {
    try {
      const client = await getSupabaseClient();
      if (client) {
        const [{ data: prodRow }, { data: varRows, error }] = await Promise.all([
          client.from('products').select('option_groups').eq('id', productId).maybeSingle(),
          client
            .from('product_variants')
            .select('id,sku,variant_label,attributes,price,compare_at_price,stock,is_available,dimensions,thickness,pack_qty,display_order')
            .eq('product_id', productId)
            .order('display_order')
        ]);

        if (prodRow && Array.isArray(prodRow.option_groups) && prodRow.option_groups.length > 0) {
          workingOptionGroups = prodRow.option_groups;
        }
        if (!error && Array.isArray(varRows) && varRows.length > 0) {
          workingVariants = varRows.map(v => ({
            id: v.id,
            sku: v.sku || '',
            label: v.variant_label,
            attributes: v.attributes || {},
            price: Number(v.price),
            compareAtPrice: v.compare_at_price ? Number(v.compare_at_price) : '',
            stock: Number(v.stock || 0),
            isAvailable: v.is_available !== false
          }));
        }
      }
    } catch (_) {}
  }

  const unitSelect = document.getElementById('prod-size-input');
  if (unitSelect) {
    unitSelect.value = workingOptionGroups.length === 0 ? detectSizeUnit(workingVariants) : '';
  }
  const advDetails = document.getElementById('admin-advanced-options-details');
  if (advDetails) advDetails.open = workingOptionGroups.length > 0;

  renderOptionGroupsUI();
  renderWorkingVariantsTable();
  renderUnitSizesBox();
}

export async function saveVariantsForProduct(productId) {
  if (!productId) return;

  const localGroupsMap = getStorage(LOCAL_OPTION_GROUPS_MAP_KEY, {});
  localGroupsMap[productId] = workingOptionGroups;
  setStorage(LOCAL_OPTION_GROUPS_MAP_KEY, localGroupsMap);

  const localMap = getStorage(LOCAL_VARIANTS_MAP_KEY, {});
  localMap[productId] = workingVariants;
  setStorage(LOCAL_VARIANTS_MAP_KEY, localMap);

  if (typeof sessionStorage !== 'undefined') {
    try { sessionStorage.removeItem('devshree_prod_details_' + productId); } catch (_) {}
  }

  if (isSupabaseConfigured) {
    try {
      const client = await getSupabaseClient();
      if (client) {
        await client.from('product_variants').delete().eq('product_id', productId);
        if (workingVariants.length > 0) {
          const rows = workingVariants.map((v, idx) => ({
            product_id: productId,
            sku: v.sku || `${productId}-V${idx + 1}`,
            variant_label: v.label,
            attributes: v.attributes || {},
            price: Number(v.price) || 0,
            compare_at_price: (v.compareAtPrice !== '' && v.compareAtPrice != null) ? Number(v.compareAtPrice) : null,
            stock: Number(v.stock) || 0,
            is_available: v.isAvailable !== false,
            display_order: idx
          }));
          const { error } = await client.from('product_variants').insert(rows);
          if (error) console.warn('[Admin Variants] Supabase insert notice:', error.message);
        }
      }
    } catch (err) {
      console.warn('[Admin Variants] Sync fallback:', err);
    }
  }
}

function regenerateCombosKeepingExisting() {
  const defaultPrice = parseFloat(document.getElementById('prod-price')?.value) || 0;
  if (workingOptionGroups.some(g => g.values.length > 0)) {
    workingVariants = generateCombinationsFromGroups(workingOptionGroups, workingVariants, defaultPrice);
  }
  renderWorkingVariantsTable();
}

function renderOptionGroupsUI() {
  const container = document.getElementById('admin-option-groups-list');
  if (!container) return;

  if (workingOptionGroups.length === 0) {
    container.innerHTML = `<div style="font-size:0.8rem;color:#64748B;padding:0.4rem 0;">No option groups yet. Add groups like <strong>Thickness</strong> or <strong>Size</strong> above to auto-generate combinations.</div>`;
    return;
  }

  container.innerHTML = workingOptionGroups.map((grp, gIdx) => `
    <div style="background:#FFFFFF;border:1px solid #E5E7EB;border-radius:8px;padding:0.75rem;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;margin-bottom:0.55rem;flex-wrap:wrap;">
        <div style="display:flex;align-items:center;gap:0.45rem;flex:1;min-width:180px;">
          <span style="font-size:0.75rem;font-weight:800;color:#ED2024;">Group ${gIdx + 1}:</span>
          <input type="text" class="admin-input" data-rename-group-idx="${gIdx}" value="${escapeHTML(grp.name)}" style="padding:0.35rem 0.6rem;font-size:0.84rem;font-weight:700;max-width:210px;" />
        </div>
        <div style="display:flex;gap:0.3rem;">
          <button type="button" class="btn-outline-sm" data-move-group-up="${gIdx}" ${gIdx === 0 ? 'disabled' : ''} title="Move Up" style="padding:2px 8px;">↑</button>
          <button type="button" class="btn-outline-sm" data-move-group-down="${gIdx}" ${gIdx === workingOptionGroups.length - 1 ? 'disabled' : ''} title="Move Down" style="padding:2px 8px;">↓</button>
          <button type="button" class="btn-outline-sm" data-del-group="${gIdx}" style="color:#DC2626;border-color:#FECACA;padding:2px 8px;">Delete Group</button>
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:0.4rem;margin-bottom:0.55rem;">
        ${grp.values.map((val, vIdx) => `
          <span style="display:inline-flex;align-items:center;gap:4px;background:#FAF5EF;border:1px solid #E5D5C5;border-radius:999px;padding:3px 10px;font-size:0.8rem;font-weight:600;color:#1E293B;">
            <input type="text" data-rename-val="${gIdx}:${vIdx}" value="${escapeHTML(val)}" style="border:none;background:transparent;font-size:0.8rem;font-weight:600;width:${Math.max(4, val.length + 1)}ch;outline:none;" />
            <button type="button" data-move-val-left="${gIdx}:${vIdx}" ${vIdx === 0 ? 'disabled' : ''} style="border:none;background:none;cursor:pointer;color:#64748B;font-size:0.75rem;padding:0 2px;">‹</button>
            <button type="button" data-move-val-right="${gIdx}:${vIdx}" ${vIdx === grp.values.length - 1 ? 'disabled' : ''} style="border:none;background:none;cursor:pointer;color:#64748B;font-size:0.75rem;padding:0 2px;">›</button>
            <button type="button" data-del-val="${gIdx}:${vIdx}" style="border:none;background:none;cursor:pointer;color:#DC2626;font-weight:800;font-size:0.85rem;padding:0 2px;">&times;</button>
          </span>
        `).join('')}
      </div>

      <div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;">
        <input type="text" class="admin-input" data-add-val-input="${gIdx}" placeholder="Add custom values (e.g. 6mm, 9mm, 12mm)" style="padding:0.38rem 0.65rem;font-size:0.8rem;max-width:280px;" />
        <button type="button" class="btn-outline-sm" data-add-val-btn="${gIdx}" style="padding:0.38rem 0.75rem;font-size:0.78rem;">+ Add Value</button>
      </div>
      ${(() => {
        const presetList = OPTION_GROUP_PRESETS[grp.name] || Object.entries(OPTION_GROUP_PRESETS).find(([k]) => k.toLowerCase() === grp.name.toLowerCase())?.[1];
        if (!presetList) return '';
        return `
          <div style="display:flex;flex-wrap:wrap;gap:0.35rem;align-items:center;margin-top:0.5rem;padding-top:0.45rem;border-top:1px dashed #E5E7EB;">
            <span style="font-size:0.72rem;font-weight:700;color:#64748B;">Quick Pick:</span>
            ${presetList.map(pv => {
              const active = grp.values.some(v => v.toLowerCase() === pv.toLowerCase());
              return `<button type="button" data-quick-toggle-val="${gIdx}:${escapeHTML(pv)}" style="padding:2px 9px;border-radius:999px;font-size:0.73rem;font-weight:700;cursor:pointer;border:1px solid ${active ? '#ED2024' : '#CBD5E1'};background:${active ? '#ED2024' : '#FFFFFF'};color:${active ? '#FFFFFF' : '#334155'};">${active ? '✓ ' : '+ '}${escapeHTML(pv)}</button>`;
            }).join('')}
          </div>
        `;
      })()}
    </div>
  `).join('');

  // Bind group rename (duplicate check)
  container.querySelectorAll('[data-rename-group-idx]').forEach(inp => {
    inp.addEventListener('change', () => {
      const idx = parseInt(inp.dataset.renameGroupIdx, 10);
      const newName = inp.value.trim();
      if (!newName) {
        inp.value = workingOptionGroups[idx].name;
        return showToast('Group name cannot be empty.', 'error');
      }
      if (workingOptionGroups.some((g, i) => i !== idx && g.name.toLowerCase() === newName.toLowerCase())) {
        inp.value = workingOptionGroups[idx].name;
        return showToast(`Group "${newName}" already exists.`, 'error');
      }
      const oldName = workingOptionGroups[idx].name;
      workingOptionGroups[idx].name = newName;
      workingVariants.forEach(v => {
        if (v.attributes && oldName in v.attributes) {
          v.attributes[newName] = v.attributes[oldName];
          delete v.attributes[oldName];
        }
      });
      renderOptionGroupsUI();
      renderWorkingVariantsTable();
    });
  });

  // Reorder & Delete groups
  container.querySelectorAll('[data-move-group-up]').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = parseInt(btn.dataset.moveGroupUp, 10);
      if (i > 0) {
        [workingOptionGroups[i - 1], workingOptionGroups[i]] = [workingOptionGroups[i], workingOptionGroups[i - 1]];
        renderOptionGroupsUI();
        regenerateCombosKeepingExisting();
      }
    });
  });
  container.querySelectorAll('[data-move-group-down]').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = parseInt(btn.dataset.moveGroupDown, 10);
      if (i < workingOptionGroups.length - 1) {
        [workingOptionGroups[i + 1], workingOptionGroups[i]] = [workingOptionGroups[i], workingOptionGroups[i + 1]];
        renderOptionGroupsUI();
        regenerateCombosKeepingExisting();
      }
    });
  });
  container.querySelectorAll('[data-del-group]').forEach(btn => {
    btn.addEventListener('click', () => {
      const i = parseInt(btn.dataset.delGroup, 10);
      workingOptionGroups.splice(i, 1);
      renderOptionGroupsUI();
      if (workingOptionGroups.length === 0) workingVariants = [];
      regenerateCombosKeepingExisting();
    });
  });

  // Add values (supports comma-separated batch)
  container.querySelectorAll('[data-add-val-btn]').forEach(btn => {
    const gIdx = parseInt(btn.dataset.addValBtn, 10);
    const input = container.querySelector(`[data-add-val-input="${gIdx}"]`);
    const doAdd = () => {
      const raw = (input?.value || '').trim();
      if (!raw) return;
      const parts = raw.split(',').map(s => s.trim()).filter(Boolean);
      for (const val of parts) {
        if (workingOptionGroups[gIdx].values.some(v => v.toLowerCase() === val.toLowerCase())) {
          showToast(`Duplicate value "${val}" skipped.`, 'error');
          continue;
        }
        workingOptionGroups[gIdx].values.push(val);
      }
      if (input) input.value = '';
      renderOptionGroupsUI();
      regenerateCombosKeepingExisting();
    };
    btn.addEventListener('click', doAdd);
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); doAdd(); }
    });
  });

  // Rename / Reorder / Delete values
  container.querySelectorAll('[data-rename-val]').forEach(inp => {
    inp.addEventListener('change', () => {
      const [gIdx, vIdx] = inp.dataset.renameVal.split(':').map(Number);
      const newVal = inp.value.trim();
      const grp = workingOptionGroups[gIdx];
      if (!newVal) {
        inp.value = grp.values[vIdx];
        return showToast('Value cannot be empty.', 'error');
      }
      if (grp.values.some((v, i) => i !== vIdx && v.toLowerCase() === newVal.toLowerCase())) {
        inp.value = grp.values[vIdx];
        return showToast(`Duplicate value "${newVal}".`, 'error');
      }
      const oldVal = grp.values[vIdx];
      grp.values[vIdx] = newVal;
      workingVariants.forEach(v => {
        if (v.attributes && v.attributes[grp.name] === oldVal) {
          v.attributes[grp.name] = newVal;
          v.label = workingOptionGroups.map(g => v.attributes[g.name]).filter(Boolean).join(' · ');
        }
      });
      renderOptionGroupsUI();
      renderWorkingVariantsTable();
    });
  });

  container.querySelectorAll('[data-move-val-left]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [gIdx, vIdx] = btn.dataset.moveValLeft.split(':').map(Number);
      const vals = workingOptionGroups[gIdx].values;
      if (vIdx > 0) {
        [vals[vIdx - 1], vals[vIdx]] = [vals[vIdx], vals[vIdx - 1]];
        renderOptionGroupsUI();
        regenerateCombosKeepingExisting();
      }
    });
  });
  container.querySelectorAll('[data-move-val-right]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [gIdx, vIdx] = btn.dataset.moveValRight.split(':').map(Number);
      const vals = workingOptionGroups[gIdx].values;
      if (vIdx < vals.length - 1) {
        [vals[vIdx + 1], vals[vIdx]] = [vals[vIdx], vals[vIdx + 1]];
        renderOptionGroupsUI();
        regenerateCombosKeepingExisting();
      }
    });
  });
  container.querySelectorAll('[data-del-val]').forEach(btn => {
    btn.addEventListener('click', () => {
      const [gIdx, vIdx] = btn.dataset.delVal.split(':').map(Number);
      workingOptionGroups[gIdx].values.splice(vIdx, 1);
      renderOptionGroupsUI();
      regenerateCombosKeepingExisting();
    });
  });

  // Quick-toggle preset chips inside each group
  container.querySelectorAll('[data-quick-toggle-val]').forEach(btn => {
    btn.addEventListener('click', () => {
      const colonIdx = btn.dataset.quickToggleVal.indexOf(':');
      const gIdx = parseInt(btn.dataset.quickToggleVal.slice(0, colonIdx), 10);
      const val = btn.dataset.quickToggleVal.slice(colonIdx + 1);
      const grp = workingOptionGroups[gIdx];
      if (!grp) return;
      const existingIdx = grp.values.findIndex(v => v.toLowerCase() === val.toLowerCase());
      if (existingIdx >= 0) {
        grp.values.splice(existingIdx, 1);
      } else {
        grp.values.push(val);
      }
      renderOptionGroupsUI();
      regenerateCombosKeepingExisting();
    });
  });
}

export function renderWorkingVariantsTable() {
  const tbody = document.getElementById('admin-variants-tbody');
  const countBadge = document.getElementById('admin-combos-count-badge');
  if (countBadge) countBadge.textContent = `(${workingVariants.length})`;
  if (!tbody) return;

  if (workingVariants.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:#64748B;font-size:0.82rem;padding:0.85rem;">Add option groups above to auto-generate combinations, or add a single size.</td></tr>`;
    return;
  }

  const isFreeRowMode = workingOptionGroups.length === 0;
  tbody.innerHTML = workingVariants.map((v, idx) => `
    <tr>
      <td>${isFreeRowMode
        ? `<input type="text" class="admin-input" data-combo-label="${idx}" value="${escapeHTML(v.label || '')}" placeholder="Size (e.g. 12mm or 6 inch)" style="width:165px;padding:0.35rem 0.5rem;font-size:0.82rem;font-weight:700;" />`
        : `<strong>${escapeHTML(v.label)}</strong>`}</td>
      <td><input type="number" class="admin-input" data-combo-price="${idx}" value="${v.price ?? ''}" min="0" step="any" placeholder="Price *" style="width:95px;padding:0.35rem 0.5rem;font-size:0.82rem;" /></td>
      <td><input type="number" class="admin-input" data-combo-mrp="${idx}" value="${v.compareAtPrice ?? ''}" min="0" step="any" placeholder="MRP" style="width:95px;padding:0.35rem 0.5rem;font-size:0.82rem;" /></td>
      <td><input type="number" class="admin-input" data-combo-stock="${idx}" value="${v.stock ?? 0}" min="0" style="width:75px;padding:0.35rem 0.5rem;font-size:0.82rem;" /></td>
      <td><input type="text" class="admin-input" data-combo-sku="${idx}" value="${escapeHTML(v.sku || '')}" placeholder="SKU" style="width:105px;padding:0.35rem 0.5rem;font-size:0.8rem;" /></td>
      <td style="text-align:center;"><input type="checkbox" data-combo-active="${idx}" ${v.isAvailable !== false ? 'checked' : ''} style="width:17px;height:17px;accent-color:#ED2024;cursor:pointer;" /></td>
      <td><button type="button" class="btn-outline-sm" data-combo-remove="${idx}" style="color:#DC2626;border-color:#FECACA;padding:2px 8px;font-size:0.75rem;">Remove</button></td>
    </tr>
  `).join('');

  tbody.querySelectorAll('[data-combo-label]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = parseInt(inp.dataset.comboLabel, 10);
      const val = inp.value;
      workingVariants[idx].label = val;
      workingVariants[idx].attributes = { Size: val.trim() };
    });
  });

  tbody.querySelectorAll('[data-combo-price]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = parseInt(inp.dataset.comboPrice, 10);
      workingVariants[idx].price = inp.value === '' ? '' : Number(inp.value);
    });
  });
  tbody.querySelectorAll('[data-combo-mrp]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = parseInt(inp.dataset.comboMrp, 10);
      workingVariants[idx].compareAtPrice = inp.value === '' ? '' : Number(inp.value);
    });
  });
  tbody.querySelectorAll('[data-combo-stock]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = parseInt(inp.dataset.comboStock, 10);
      workingVariants[idx].stock = inp.value === '' ? 0 : Number(inp.value);
    });
  });
  tbody.querySelectorAll('[data-combo-sku]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = parseInt(inp.dataset.comboSku, 10);
      workingVariants[idx].sku = inp.value.trim();
    });
  });
  tbody.querySelectorAll('[data-combo-active]').forEach(chk => {
    chk.addEventListener('change', () => {
      const idx = parseInt(chk.dataset.comboActive, 10);
      workingVariants[idx].isAvailable = chk.checked;
    });
  });
  tbody.querySelectorAll('[data-combo-remove]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.comboRemove, 10);
      workingVariants.splice(idx, 1);
      renderWorkingVariantsTable();
    });
  });
}

export async function openProductSizesModal(product) {
  if (!product) return;
  // Scroll smoothly right to the unified Option Groups & Combinations section inside Edit Product
  const section = document.getElementById('admin-option-groups-section');
  section?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

export function initAdminVariationsAndPaintStudio() {
  const pricingMethodSel = document.getElementById('prod-pricing-method');
  const dimsBoundsWrap = document.getElementById('admin-custom-dims-bounds');
  const syncDimsVisibility = () => {
    if (!dimsBoundsWrap || !pricingMethodSel) return;
    const val = pricingMethodSel.value;
    dimsBoundsWrap.style.display = (val === 'custom_dimensions' || val === 'per_sqft') ? 'grid' : 'none';
  };
  pricingMethodSel?.addEventListener('change', syncDimsVisibility);
  syncDimsVisibility();

  // Add Option Group button
  const addGrpBtn = document.getElementById('btn-add-option-group');
  const grpNameInp = document.getElementById('new-option-group-name');
  const doAddGroup = () => {
    const name = grpNameInp?.value.trim();
    if (!name) return showToast('Enter an option group name (e.g. Thickness or Size).', 'error');
    if (workingOptionGroups.some(g => g.name.toLowerCase() === name.toLowerCase())) {
      return showToast(`Option group "${name}" already exists.`, 'error');
    }
    workingOptionGroups.push({ name, values: [] });
    if (grpNameInp) grpNameInp.value = '';
    const custChk = document.getElementById('prod-is-customizable');
    if (custChk) custChk.checked = true;
    renderOptionGroupsUI();
  };
  addGrpBtn?.addEventListener('click', doAddGroup);
  grpNameInp?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); doAddGroup(); }
  });

  // 1-Click Preset Templates (Thickness, Size, Pipe Size, Wire Gauge, Paint Pack, etc.)
  document.querySelectorAll('[data-preset-group]').forEach(btn => {
    btn.addEventListener('click', () => {
      const presetName = btn.dataset.presetGroup;
      const presetVals = OPTION_GROUP_PRESETS[presetName] || [];
      if (!presetName || presetVals.length === 0) return;

      let existingGrp = workingOptionGroups.find(g => g.name.toLowerCase() === presetName.toLowerCase());
      if (!existingGrp) {
        existingGrp = { name: presetName, values: [...presetVals] };
        workingOptionGroups.push(existingGrp);
      } else {
        presetVals.forEach(pv => {
          if (!existingGrp.values.some(v => v.toLowerCase() === pv.toLowerCase())) {
            existingGrp.values.push(pv);
          }
        });
      }
      const custChk = document.getElementById('prod-is-customizable');
      if (custChk) custChk.checked = true;
      renderOptionGroupsUI();
      regenerateCombosKeepingExisting();
      showToast(`Added "${presetName}" sizes (${existingGrp.values.length} options).`, 'success');
    });
  });

  // Sync Row-2 "#prod-size-input" unit dropdown (feet, kg, inch, mm, pcs) -> per-size price rows
  const unitSelect = document.getElementById('prod-size-input');
  const addUnitSizeRow = (focusNew = false) => {
    const unit = unitSelect?.value.trim() || '';
    if (!unit) return;
    const defaultPrice = parseFloat(document.getElementById('prod-price')?.value) || '';
    const defaultMrp = parseFloat(document.getElementById('prod-compare-price')?.value) || '';
    const defaultStock = parseInt(document.getElementById('prod-stock')?.value, 10);
    const stockVal = isNaN(defaultStock) ? 25 : Math.max(0, defaultStock);

    workingVariants.push({
      id: `var-${Date.now()}-${workingVariants.length}-${Math.floor(Math.random() * 1000)}`,
      label: '',
      attributes: { Size: '' },
      price: defaultPrice,
      compareAtPrice: defaultMrp,
      stock: stockVal,
      sku: '',
      isAvailable: true
    });
    const custChk = document.getElementById('prod-is-customizable');
    if (custChk) custChk.checked = true;
    renderUnitSizesBox();
    if (focusNew) {
      const inp = document.querySelector(`[data-usize-val="${workingVariants.length - 1}"]`);
      inp?.focus();
    }
  };

  unitSelect?.addEventListener('change', () => {
    const unit = unitSelect.value.trim();
    if (!unit) {
      if (workingOptionGroups.length === 0) workingVariants = [];
      renderUnitSizesBox();
      return;
    }
    if (workingVariants.length === 0) {
      addUnitSizeRow(true);
    } else {
      workingVariants.forEach(v => {
        const bare = stripUnitFromLabel(v.label, ALLOWED_SIZE_UNITS.find(u => v.label?.toLowerCase().endsWith(u)) || '');
        const fullLabel = bare ? `${bare} ${unit}` : '';
        v.label = fullLabel;
        v.attributes = { Size: fullLabel };
      });
      renderUnitSizesBox();
    }
  });

  document.getElementById('btn-add-unit-size-row')?.addEventListener('click', () => addUnitSizeRow(true));

  // Easy "+ Add Size Row" button directly on the table
  document.getElementById('btn-add-blank-size-row')?.addEventListener('click', () => {
    const custChk = document.getElementById('prod-is-customizable');
    if (custChk) custChk.checked = true;
    const defaultPrice = parseFloat(document.getElementById('prod-price')?.value) || '';
    if (workingOptionGroups.length > 0) {
      showToast('Tip: Use Quick Pick chips above or add values in Option Groups to auto-generate rows.', 'info');
      return;
    }
    workingVariants.push({
      id: 'var-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      label: '',
      attributes: { Size: '' },
      price: defaultPrice,
      compareAtPrice: '',
      stock: 25,
      sku: '',
      isAvailable: true
    });
    renderWorkingVariantsTable();
    const lastInput = document.querySelector(`[data-combo-label="${workingVariants.length - 1}"]`);
    lastInput?.focus();
  });

  // Regenerate Combinations button
  document.getElementById('btn-regenerate-combos')?.addEventListener('click', () => {
    regenerateCombosKeepingExisting();
    showToast(`Generated ${workingVariants.length} combinations.`, 'info');
  });

  // Bulk Edit Prices button
  document.getElementById('btn-bulk-apply-prices')?.addEventListener('click', () => {
    if (workingVariants.length === 0) return showToast('No combinations to update.', 'error');
    const mode = document.getElementById('bulk-edit-mode')?.value || 'fixed';
    const val = parseFloat(document.getElementById('bulk-edit-value')?.value);
    if (isNaN(val)) return showToast('Enter a valid number for bulk edit.', 'error');
    if ((mode === 'fixed' || mode === 'mrp') && val < 0) {
      return showToast('Bulk price cannot be negative.', 'error');
    }

    workingVariants.forEach(v => {
      if (mode === 'fixed') {
        v.price = Math.round(val * 100) / 100;
      } else if (mode === 'mrp') {
        v.compareAtPrice = Math.round(val * 100) / 100;
      } else if (mode === 'percent') {
        const curr = Number(v.price) || 0;
        v.price = Math.max(0, Math.round(curr * (1 + val / 100) * 100) / 100);
      }
    });
    renderWorkingVariantsTable();
    showToast(`Updated ${workingVariants.length} combinations!`, 'success');
  });

  // Quick Single-Size Adder (when 0 option groups)
  document.getElementById('btn-add-product-variant')?.addEventListener('click', () => {
    const label = document.getElementById('var-input-label')?.value.trim();
    const price = parseFloat(document.getElementById('var-input-price')?.value);
    const stock = parseInt(document.getElementById('var-input-stock')?.value, 10) || 0;

    if (!label || isNaN(price) || price < 0) {
      return showToast('Enter a valid Size Name and non-negative Price.', 'error');
    }
    if (workingVariants.some(v => v.label.toLowerCase() === label.toLowerCase())) {
      return showToast(`Size "${label}" already exists.`, 'error');
    }

    workingVariants.push({
      id: 'var-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      label,
      attributes: { Size: label },
      price,
      compareAtPrice: '',
      stock: Math.max(0, stock),
      sku: '',
      isAvailable: true
    });

    document.getElementById('var-input-label').value = '';
    document.getElementById('var-input-price').value = '';
    document.getElementById('var-input-stock').value = '25';
    renderWorkingVariantsTable();
  });

  renderOptionGroupsUI();
  initInlinePaintStudio();
}

const LOCAL_PRODUCT_PAINT_MAP_KEY = 'devshree_product_paint_map';
let inlineCustomSizes = [];

function isPaintCategorySelected(catId) {
  const raw = String(catId || document.getElementById('prod-category')?.value || '').toLowerCase();
  if (raw === 'cat-paints' || raw === 'cat-paint' || raw.includes('paint')) return true;
  const sel = document.getElementById('prod-category');
  const txt = sel?.options?.[sel.selectedIndex]?.textContent?.toLowerCase() || '';
  return txt.includes('paint');
}

export function toggleInlinePaintStudio(catId) {
  const panel = document.getElementById('admin-inline-paint-studio');
  if (!panel) return false;
  const show = isPaintCategorySelected(catId);
  panel.style.display = show ? 'block' : 'none';
  if (show) {
    const ctSel = document.getElementById('prod-config-type');
    if (ctSel) ctSel.value = 'paint';
    refreshInlinePaintLookups();
  }
  return show;
}

function getLocalPaintTypesList() {
  const fallback = [
    { id: 'pt-interior', name: 'Interior Emulsion' },
    { id: 'pt-exterior', name: 'Exterior Emulsion' },
    { id: 'pt-enamel', name: 'Enamel' },
    { id: 'pt-primer', name: 'Primer' },
    { id: 'pt-putty', name: 'Wall Putty' },
    { id: 'pt-texture', name: 'Texture Paint' }
  ];
  const cached = getStorage('devshree_paint_types_cache', null);
  return (Array.isArray(cached) && cached.length > 0) ? cached : fallback;
}

function getLocalPaintBrandsList() {
  const fallback = [
    { id: 'pb-asian', name: 'Asian Paints' },
    { id: 'pb-berger', name: 'Berger Paints' },
    { id: 'pb-nerolac', name: 'Nerolac' },
    { id: 'pb-dulux', name: 'Dulux' }
  ];
  const cached = getStorage('devshree_paint_brands_cache', null);
  return (Array.isArray(cached) && cached.length > 0) ? cached : fallback;
}

async function refreshInlinePaintLookups(preferredTypeId = null, preferredBrandId = null) {
  const typeSel = document.getElementById('ips-type-select');
  const brandSel = document.getElementById('ips-brand-select');
  if (!typeSel && !brandSel) return;

  const paintTypes = getLocalPaintTypesList();
  const paintBrands = getLocalPaintBrandsList();

  if (typeSel) {
    const keepType = preferredTypeId || typeSel.value;
    typeSel.innerHTML = paintTypes.map(t => `<option value="${escapeHTML(t.id)}">${escapeHTML(t.name)}</option>`).join('');
    if (keepType && paintTypes.some(t => String(t.id) === String(keepType))) typeSel.value = keepType;
  }
  if (brandSel) {
    const keepBrand = preferredBrandId || brandSel.value;
    brandSel.innerHTML = paintBrands.map(b => `<option value="${escapeHTML(b.id)}">${escapeHTML(b.name)}</option>`).join('');
    if (keepBrand && paintBrands.some(b => String(b.id) === String(keepBrand))) brandSel.value = keepBrand;
  }
}

function renderInlineCustomSizes() {
  const listEl = document.getElementById('ips-custom-sizes-list');
  if (!listEl) return;
  if (inlineCustomSizes.length === 0) {
    listEl.innerHTML = '';
    return;
  }
  listEl.innerHTML = inlineCustomSizes.map((s, idx) => `
    <div style="display:grid;grid-template-columns:1.2fr 1fr auto;gap:0.5rem;align-items:center;">
      <input type="text" class="admin-input" data-ips-csize-label="${idx}" value="${escapeHTML(s.size_label || '')}" placeholder="Size (e.g. 500ml, 2L, 15L)" style="padding:0.42rem 0.65rem;font-size:0.82rem;" />
      <input type="number" class="admin-input" data-ips-csize-price="${idx}" value="${escapeHTML(s.price ?? '')}" placeholder="Price (₹)" min="0" style="padding:0.42rem 0.65rem;font-size:0.82rem;" />
      <button type="button" class="btn-outline-sm" data-ips-csize-del="${idx}" style="color:#DC2626;border-color:#FECACA;padding:0.4rem 0.65rem;">&times;</button>
    </div>
  `).join('');
  listEl.querySelectorAll('[data-ips-csize-label]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = parseInt(inp.dataset.ipsCsizeLabel, 10);
      if (inlineCustomSizes[idx]) inlineCustomSizes[idx].size_label = inp.value;
    });
  });
  listEl.querySelectorAll('[data-ips-csize-price]').forEach(inp => {
    inp.addEventListener('input', () => {
      const idx = parseInt(inp.dataset.ipsCsizePrice, 10);
      if (inlineCustomSizes[idx]) inlineCustomSizes[idx].price = inp.value;
    });
  });
  listEl.querySelectorAll('[data-ips-csize-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.ipsCsizeDel, 10);
      inlineCustomSizes.splice(idx, 1);
      renderInlineCustomSizes();
    });
  });
}

export function initInlinePaintStudio() {
  const catSel = document.getElementById('prod-category');
  if (catSel && !catSel.dataset.inlinePaintBound) {
    catSel.dataset.inlinePaintBound = '1';
    catSel.addEventListener('change', () => {
      toggleInlinePaintStudio(catSel.value);
    });
  }

  const addTypeBtn = document.getElementById('btn-ips-add-type');
  if (addTypeBtn && !addTypeBtn.dataset.bound) {
    addTypeBtn.dataset.bound = '1';
    addTypeBtn.addEventListener('click', async () => {
      const input = document.getElementById('ips-new-type');
      const name = input?.value.trim();
      if (!name) return showToast('Enter a paint type name.', 'error');
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const types = getLocalPaintTypesList().slice();
      const newId = 'pt-' + slug + '-' + Date.now().toString().slice(-4);
      types.push({ id: newId, name, slug, is_active: true });
      setStorage('devshree_paint_types_cache', types);
      if (isSupabaseConfigured) {
        try { const client = await getSupabaseClient(); await client?.from('paint_types').upsert({ name, slug, is_active: true }, { onConflict: 'slug' }); } catch (_) {}
      }
      if (input) input.value = '';
      await refreshInlinePaintLookups(newId, null);
      showToast(`Paint Type "${name}" added!`, 'success');
    });
  }

  const delTypeBtn = document.getElementById('btn-ips-del-type');
  if (delTypeBtn && !delTypeBtn.dataset.bound) {
    delTypeBtn.dataset.bound = '1';
    delTypeBtn.addEventListener('click', async () => {
      const typeSel = document.getElementById('ips-type-select');
      const targetId = typeSel?.value;
      if (!targetId) return;
      const types = getLocalPaintTypesList().slice();
      const removed = types.find(t => String(t.id) === String(targetId));
      const remaining = types.filter(t => String(t.id) !== String(targetId));
      setStorage('devshree_paint_types_cache', remaining);
      if (isSupabaseConfigured && removed?.id) {
        try { const client = await getSupabaseClient(); await client?.from('paint_types').delete().eq('id', removed.id); } catch (_) {}
      }
      await refreshInlinePaintLookups();
      showToast(`Removed paint type "${removed?.name || ''}".`, 'info');
    });
  }

  const addBrandBtn = document.getElementById('btn-ips-add-brand');
  if (addBrandBtn && !addBrandBtn.dataset.bound) {
    addBrandBtn.dataset.bound = '1';
    addBrandBtn.addEventListener('click', async () => {
      const input = document.getElementById('ips-new-brand');
      const name = input?.value.trim();
      if (!name) return showToast('Enter a paint brand name.', 'error');
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const brands = getLocalPaintBrandsList().slice();
      const newId = 'pb-' + slug + '-' + Date.now().toString().slice(-4);
      brands.push({ id: newId, name, slug, is_active: true });
      setStorage('devshree_paint_brands_cache', brands);
      if (isSupabaseConfigured) {
        try { const client = await getSupabaseClient(); await client?.from('paint_brands').upsert({ name, slug, is_active: true }, { onConflict: 'slug' }); } catch (_) {}
      }
      if (input) input.value = '';
      await refreshInlinePaintLookups(null, newId);
      showToast(`Paint Brand "${name}" added!`, 'success');
    });
  }

  const delBrandBtn = document.getElementById('btn-ips-del-brand');
  if (delBrandBtn && !delBrandBtn.dataset.bound) {
    delBrandBtn.dataset.bound = '1';
    delBrandBtn.addEventListener('click', async () => {
      const brandSel = document.getElementById('ips-brand-select');
      const targetId = brandSel?.value;
      if (!targetId) return;
      const brands = getLocalPaintBrandsList().slice();
      const removed = brands.find(b => String(b.id) === String(targetId));
      const remaining = brands.filter(b => String(b.id) !== String(targetId));
      setStorage('devshree_paint_brands_cache', remaining);
      if (isSupabaseConfigured && removed?.id) {
        try { const client = await getSupabaseClient(); await client?.from('paint_brands').delete().eq('id', removed.id); } catch (_) {}
      }
      await refreshInlinePaintLookups();
      showToast(`Removed paint brand "${removed?.name || ''}".`, 'info');
    });
  }

  const addSizeBtn = document.getElementById('btn-ips-add-custom-size');
  if (addSizeBtn && !addSizeBtn.dataset.bound) {
    addSizeBtn.dataset.bound = '1';
    addSizeBtn.addEventListener('click', () => {
      inlineCustomSizes.push({ id: `psize-c-${Date.now()}`, size_label: '', price: '' });
      renderInlineCustomSizes();
    });
  }

  toggleInlinePaintStudio(catSel?.value);
}

export function getInlinePaintStudioPayload() {
  if (!isPaintCategorySelected()) return null;
  const typeSel = document.getElementById('ips-type-select');
  const brandSel = document.getElementById('ips-brand-select');
  const paintTypeId = typeSel?.value || '';
  const paintTypeName = typeSel?.options?.[typeSel.selectedIndex]?.textContent || '';
  const paintBrandId = brandSel?.value || '';
  const paintBrandName = brandSel?.options?.[brandSel.selectedIndex]?.textContent || '';
  const requireCode = Boolean(document.getElementById('ips-require-code')?.checked);

  const sizes = [];
  [
    { label: '1L', litres: 1, id: 'ips-size-1l' },
    { label: '4L', litres: 4, id: 'ips-size-4l' },
    { label: '10L', litres: 10, id: 'ips-size-10l' },
    { label: '20L', litres: 20, id: 'ips-size-20l' }
  ].forEach((s, idx) => {
    const val = parseFloat(document.getElementById(s.id)?.value);
    if (!isNaN(val) && val > 0) {
      sizes.push({ id: `psize-${s.label.toLowerCase()}`, size_label: s.label, litres: s.litres, price: val, stock: 50, is_available: true, display_order: idx });
    }
  });

  inlineCustomSizes.forEach((cs, idx) => {
    const lbl = String(cs.size_label || '').trim();
    const pr = parseFloat(cs.price);
    if (lbl && !isNaN(pr) && pr > 0) {
      const parsedL = parseFloat(lbl) || 1;
      sizes.push({ id: cs.id || `psize-c-${idx}`, size_label: lbl, litres: parsedL, price: pr, stock: 50, is_available: true, display_order: 10 + idx });
    }
  });

  return { paintTypeId, paintTypeName, paintBrandId, paintBrandName, sizes, requireCode };
}

export async function saveInlinePaintStudioForProduct(productId, meta = {}) {
  const payload = getInlinePaintStudioPayload();
  if (!payload || !productId) return null;

  const paintMap = getStorage(LOCAL_PRODUCT_PAINT_MAP_KEY, {});
  paintMap[productId] = {
    productId,
    productName: meta.name || '',
    ...payload,
    updatedAt: new Date().toISOString()
  };
  setStorage(LOCAL_PRODUCT_PAINT_MAP_KEY, paintMap);

  if (payload.sizes.length > 0 && payload.paintTypeId && payload.paintBrandId) {
    const localProds = getStorage(LOCAL_PAINT_PRODUCTS_KEY, []);
    const existingIdx = localProds.findIndex(p => String(p.product_id) === String(productId));
    const entry = {
      id: existingIdx >= 0 ? localProds[existingIdx].id : `pprod-${productId}`,
      product_id: productId,
      paint_type_id: payload.paintTypeId,
      paint_brand_id: payload.paintBrandId,
      name: meta.name || 'Paint Product',
      finish: 'Standard',
      image_url: meta.image || 'assets/images/cat_paints.jpg',
      gst_rate: 18,
      paint_sizes: payload.sizes
    };
    if (existingIdx >= 0) localProds[existingIdx] = entry;
    else localProds.unshift(entry);
    setStorage(LOCAL_PAINT_PRODUCTS_KEY, localProds);

    if (isSupabaseConfigured) {
      try {
        const client = await getSupabaseClient();
        if (client) {
          const { data: prodRow } = await client.from('paint_products').upsert({
            product_id: productId,
            paint_type_id: payload.paintTypeId,
            paint_brand_id: payload.paintBrandId,
            name: entry.name,
            finish: entry.finish,
            image_url: entry.image_url,
            gst_rate: 18,
            is_active: true
          }).select('id').single();
          if (prodRow?.id) {
            await client.from('paint_sizes').delete().eq('paint_product_id', prodRow.id);
            await client.from('paint_sizes').insert(payload.sizes.map(s => ({
              paint_product_id: prodRow.id,
              size_label: s.size_label,
              litres: s.litres,
              price: s.price,
              stock: s.stock,
              is_available: true,
              display_order: s.display_order
            })));
          }
        }
      } catch (_) {}
    }
  }

  return paintMap[productId];
}

export function loadInlinePaintStudioForProduct(productId) {
  const paintMap = getStorage(LOCAL_PRODUCT_PAINT_MAP_KEY, {});
  const data = paintMap[productId];
  toggleInlinePaintStudio();
  if (!data) {
    resetInlinePaintStudio(false);
    return;
  }
  refreshInlinePaintLookups(data.paintTypeId, data.paintBrandId);
  const reqEl = document.getElementById('ips-require-code');
  if (reqEl) reqEl.checked = Boolean(data.requireCode);

  const stdMap = { '1L': 'ips-size-1l', '4L': 'ips-size-4l', '10L': 'ips-size-10l', '20L': 'ips-size-20l' };
  Object.values(stdMap).forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  inlineCustomSizes = [];

  (data.sizes || []).forEach(s => {
    const key = String(s.size_label || '').toUpperCase();
    if (stdMap[key]) {
      const el = document.getElementById(stdMap[key]);
      if (el) el.value = s.price;
    } else {
      inlineCustomSizes.push({ id: s.id, size_label: s.size_label, price: s.price });
    }
  });
  renderInlineCustomSizes();
}

export function resetInlinePaintStudio(hidePanel = true) {
  ['ips-size-1l', 'ips-size-4l', 'ips-size-10l', 'ips-size-20l', 'ips-new-type', 'ips-new-brand'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const reqEl = document.getElementById('ips-require-code');
  if (reqEl) reqEl.checked = false;
  inlineCustomSizes = [];
  renderInlineCustomSizes();
  if (hidePanel) {
    const panel = document.getElementById('admin-inline-paint-studio');
    if (panel) panel.style.display = 'none';
  }
}

async function initPaintStudioAdmin() {
  const typeSelect = document.getElementById('ps-prod-type');
  const brandSelect = document.getElementById('ps-prod-brand');
  const colorBrandSelect = document.getElementById('ps-color-brand');

  let editingTypeId = null;
  let editingBrandId = null;
  let editingProdIdx = null;
  let editingColorIdx = null;
  let cachedBrandsList = [];

  const hydrateConfigForm = (cfg) => {
    const enabledEl = document.getElementById('ps-cfg-enabled');
    const reqEl = document.getElementById('ps-cfg-require-code');
    const badgeEl = document.getElementById('ps-cfg-badge');
    const hintEl = document.getElementById('ps-cfg-hint');
    const labelEl = document.getElementById('ps-cfg-label');
    const placeholderEl = document.getElementById('ps-cfg-placeholder');
    const helperEl = document.getElementById('ps-cfg-helper');
    if (enabledEl) enabledEl.checked = cfg.enabled !== false;
    if (reqEl) reqEl.checked = Boolean(cfg.requireCode);
    if (badgeEl) badgeEl.value = cfg.badgeTitle || '';
    if (hintEl) hintEl.value = cfg.hintText || '';
    if (labelEl) labelEl.value = cfg.codeLabel || '';
    if (placeholderEl) placeholderEl.value = cfg.codePlaceholder || '';
    if (helperEl) helperEl.value = cfg.helperText || '';
  };

  hydrateConfigForm(getPaintStudioConfig());
  fetchRemotePaintStudioConfig().then(hydrateConfigForm).catch(() => {});

  document.getElementById('btn-ps-save-config')?.addEventListener('click', async () => {
    const saved = await savePaintStudioConfig({
      enabled: document.getElementById('ps-cfg-enabled')?.checked !== false,
      requireCode: Boolean(document.getElementById('ps-cfg-require-code')?.checked),
      badgeTitle: document.getElementById('ps-cfg-badge')?.value,
      hintText: document.getElementById('ps-cfg-hint')?.value,
      codeLabel: document.getElementById('ps-cfg-label')?.value,
      codePlaceholder: document.getElementById('ps-cfg-placeholder')?.value,
      helperText: document.getElementById('ps-cfg-helper')?.value
    });
    hydrateConfigForm(saved);
    showToast('Paint Studio settings saved & synced live!', 'success');
  });

  function renderTypesList(typesList) {
    const tbody = document.getElementById('ps-types-list-tbody');
    if (!tbody) return;
    if (!typesList.length) {
      tbody.innerHTML = `<tr><td colspan="2" style="text-align:center;color:#6B7280;padding:0.65rem;">No paint types yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = typesList.map((t, idx) => `
      <tr>
        <td><strong>${escapeHTML(t.name)}</strong></td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn-outline-sm" data-edit-ps-type="${idx}" style="padding:2px 8px;font-size:0.74rem;margin-right:4px;">Edit</button>
          <button type="button" class="btn-outline-sm" data-del-ps-type="${idx}" style="color:#DC2626;border-color:#FECACA;padding:2px 8px;font-size:0.74rem;">Delete</button>
        </td>
      </tr>
    `).join('');
    tbody.querySelectorAll('[data-edit-ps-type]').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = typesList[parseInt(btn.dataset.editPsType, 10)];
        if (!t) return;
        editingTypeId = t.id;
        const nameEl = document.getElementById('ps-new-type-name');
        const saveBtn = document.getElementById('btn-ps-add-type');
        const cancelBtn = document.getElementById('btn-ps-cancel-type');
        if (nameEl) { nameEl.value = t.name; nameEl.focus(); }
        if (saveBtn) saveBtn.textContent = 'Update Type';
        if (cancelBtn) cancelBtn.style.display = 'inline-block';
      });
    });
    tbody.querySelectorAll('[data-del-ps-type]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const idx = parseInt(btn.dataset.delPsType, 10);
        const removed = typesList.splice(idx, 1)[0];
        setStorage('devshree_paint_types_cache', typesList);
        if (isSupabaseConfigured && removed?.id) {
          try { const client = await getSupabaseClient(); await client?.from('paint_types').delete().eq('id', removed.id); } catch (_) {}
        }
        showToast(`Deleted paint type "${removed?.name || ''}".`, 'info');
        await refreshLookups();
      });
    });
  }

  function renderBrandsList(brandsList) {
    cachedBrandsList = brandsList;
    const tbody = document.getElementById('ps-brands-list-tbody');
    if (!tbody) return;
    if (!brandsList.length) {
      tbody.innerHTML = `<tr><td colspan="2" style="text-align:center;color:#6B7280;padding:0.65rem;">No paint brands yet.</td></tr>`;
      return;
    }
    tbody.innerHTML = brandsList.map((b, idx) => `
      <tr>
        <td><strong>${escapeHTML(b.name)}</strong></td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn-outline-sm" data-edit-ps-brand="${idx}" style="padding:2px 8px;font-size:0.74rem;margin-right:4px;">Edit</button>
          <button type="button" class="btn-outline-sm" data-del-ps-brand="${idx}" style="color:#DC2626;border-color:#FECACA;padding:2px 8px;font-size:0.74rem;">Delete</button>
        </td>
      </tr>
    `).join('');
    tbody.querySelectorAll('[data-edit-ps-brand]').forEach(btn => {
      btn.addEventListener('click', () => {
        const b = brandsList[parseInt(btn.dataset.editPsBrand, 10)];
        if (!b) return;
        editingBrandId = b.id;
        const nameEl = document.getElementById('ps-new-brand-name');
        const saveBtn = document.getElementById('btn-ps-add-brand');
        const cancelBtn = document.getElementById('btn-ps-cancel-brand');
        if (nameEl) { nameEl.value = b.name; nameEl.focus(); }
        if (saveBtn) saveBtn.textContent = 'Update Brand';
        if (cancelBtn) cancelBtn.style.display = 'inline-block';
      });
    });
    tbody.querySelectorAll('[data-del-ps-brand]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const idx = parseInt(btn.dataset.delPsBrand, 10);
        const removed = brandsList.splice(idx, 1)[0];
        setStorage('devshree_paint_brands_cache', brandsList);
        if (isSupabaseConfigured && removed?.id) {
          try { const client = await getSupabaseClient(); await client?.from('paint_brands').delete().eq('id', removed.id); } catch (_) {}
        }
        showToast(`Deleted paint brand "${removed?.name || ''}".`, 'info');
        await refreshLookups();
      });
    });
  }

  const resetTypeForm = () => {
    editingTypeId = null;
    const nameEl = document.getElementById('ps-new-type-name');
    const saveBtn = document.getElementById('btn-ps-add-type');
    const cancelBtn = document.getElementById('btn-ps-cancel-type');
    if (nameEl) nameEl.value = '';
    if (saveBtn) saveBtn.textContent = '+ Add Type';
    if (cancelBtn) cancelBtn.style.display = 'none';
  };

  const resetBrandForm = () => {
    editingBrandId = null;
    const nameEl = document.getElementById('ps-new-brand-name');
    const saveBtn = document.getElementById('btn-ps-add-brand');
    const cancelBtn = document.getElementById('btn-ps-cancel-brand');
    if (nameEl) nameEl.value = '';
    if (saveBtn) saveBtn.textContent = '+ Add Brand';
    if (cancelBtn) cancelBtn.style.display = 'none';
  };

  const resetProductForm = () => {
    editingProdIdx = null;
    document.getElementById('ps-prod-name').value = '';
    document.getElementById('ps-prod-coverage').value = '';
    document.getElementById('ps-size-1l').value = '';
    document.getElementById('ps-size-4l').value = '';
    document.getElementById('ps-size-10l').value = '';
    document.getElementById('ps-size-20l').value = '';
    const saveBtn = document.getElementById('btn-ps-save-product');
    const cancelBtn = document.getElementById('btn-ps-cancel-product');
    if (saveBtn) saveBtn.textContent = 'Save Paint Product & Sizes';
    if (cancelBtn) cancelBtn.style.display = 'none';
  };

  const resetColorForm = () => {
    editingColorIdx = null;
    document.getElementById('ps-color-code').value = '';
    document.getElementById('ps-color-tinting').value = '0';
    const saveBtn = document.getElementById('btn-ps-save-color');
    const cancelBtn = document.getElementById('btn-ps-cancel-color');
    if (saveBtn) saveBtn.textContent = '+ Save Paint Code';
    if (cancelBtn) cancelBtn.style.display = 'none';
  };

  document.getElementById('btn-ps-cancel-type')?.addEventListener('click', resetTypeForm);
  document.getElementById('btn-ps-cancel-brand')?.addEventListener('click', resetBrandForm);
  document.getElementById('btn-ps-cancel-product')?.addEventListener('click', resetProductForm);
  document.getElementById('btn-ps-cancel-color')?.addEventListener('click', resetColorForm);

  async function refreshLookups() {
    const defaultTypes = [
      { id: 'pt-interior', name: 'Interior Emulsion' },
      { id: 'pt-exterior', name: 'Exterior Emulsion' },
      { id: 'pt-enamel', name: 'Enamel' },
      { id: 'pt-primer', name: 'Primer' },
      { id: 'pt-putty', name: 'Wall Putty' },
      { id: 'pt-texture', name: 'Texture Paint' }
    ];
    const defaultBrands = [
      { id: 'pb-asian', name: 'Asian Paints' },
      { id: 'pb-berger', name: 'Berger Paints' },
      { id: 'pb-nerolac', name: 'Nerolac' },
      { id: 'pb-dulux', name: 'Dulux' }
    ];
    const cachedTypes = getStorage('devshree_paint_types_cache', null);
    const cachedBrands = getStorage('devshree_paint_brands_cache', null);
    const initTypes = (Array.isArray(cachedTypes) && cachedTypes.length > 0) ? cachedTypes : defaultTypes;
    const initBrands = (Array.isArray(cachedBrands) && cachedBrands.length > 0) ? cachedBrands : defaultBrands;

    if (typeSelect) typeSelect.innerHTML = initTypes.map(t => `<option value="${escapeHTML(t.id)}">${escapeHTML(t.name)}</option>`).join('');
    const initBrandOpts = initBrands.map(b => `<option value="${escapeHTML(b.id)}">${escapeHTML(b.name)}</option>`).join('');
    if (brandSelect) brandSelect.innerHTML = initBrandOpts;
    if (colorBrandSelect) colorBrandSelect.innerHTML = initBrandOpts;

    renderTypesList(initTypes);
    renderBrandsList(initBrands);
    renderPaintProductsAdminList(handleEditProduct);
    renderPaintColorsAdminList(handleEditColor, initBrands);

    const types = await fetchPaintTypes();
    const brands = await fetchPaintBrands();
    if (typeSelect && Array.isArray(types) && types.length > 0) {
      typeSelect.innerHTML = types.map(t => `<option value="${escapeHTML(t.id)}">${escapeHTML(t.name)}</option>`).join('');
      renderTypesList(types);
    }
    if (Array.isArray(brands) && brands.length > 0) {
      const brandOpts = brands.map(b => `<option value="${escapeHTML(b.id)}">${escapeHTML(b.name)}</option>`).join('');
      if (brandSelect) brandSelect.innerHTML = brandOpts;
      if (colorBrandSelect) colorBrandSelect.innerHTML = brandOpts;
      renderBrandsList(brands);
      renderPaintColorsAdminList(handleEditColor, brands);
    }
  }

  function handleEditProduct(p, idx) {
    editingProdIdx = idx;
    if (typeSelect && p.paint_type_id) typeSelect.value = p.paint_type_id;
    if (brandSelect && p.paint_brand_id) brandSelect.value = p.paint_brand_id;
    document.getElementById('ps-prod-name').value = p.name || '';
    document.getElementById('ps-prod-finish').value = p.finish || 'Soft Sheen';
    document.getElementById('ps-prod-coverage').value = p.coverage_sqft || '';
    document.getElementById('ps-prod-image').value = p.image_url || 'assets/images/cat_paints.jpg';
    const findSize = (label) => (p.paint_sizes || []).find(s => String(s.size_label).toUpperCase() === label)?.price || '';
    document.getElementById('ps-size-1l').value = findSize('1L');
    document.getElementById('ps-size-4l').value = findSize('4L');
    document.getElementById('ps-size-10l').value = findSize('10L');
    document.getElementById('ps-size-20l').value = findSize('20L');
    const saveBtn = document.getElementById('btn-ps-save-product');
    const cancelBtn = document.getElementById('btn-ps-cancel-product');
    if (saveBtn) saveBtn.textContent = 'Update Paint Product';
    if (cancelBtn) cancelBtn.style.display = 'inline-block';
    document.getElementById('ps-prod-name')?.focus();
  }

  function handleEditColor(c, idx) {
    editingColorIdx = idx;
    if (colorBrandSelect && c.paint_brand_id) colorBrandSelect.value = c.paint_brand_id;
    document.getElementById('ps-color-code').value = c.official_code || '';
    document.getElementById('ps-color-tinting').value = Number(c.tinting_charge || 0);
    const saveBtn = document.getElementById('btn-ps-save-color');
    const cancelBtn = document.getElementById('btn-ps-cancel-color');
    if (saveBtn) saveBtn.textContent = 'Update Paint Code';
    if (cancelBtn) cancelBtn.style.display = 'inline-block';
    document.getElementById('ps-color-code')?.focus();
  }

  document.getElementById('btn-ps-add-type')?.addEventListener('click', async () => {
    const nameEl = document.getElementById('ps-new-type-name');
    const name = nameEl?.value.trim();
    if (!name) return showToast('Enter paint type name.', 'error');
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const list = getStorage('devshree_paint_types_cache', [
      { id: 'pt-interior', name: 'Interior Emulsion' },
      { id: 'pt-exterior', name: 'Exterior Emulsion' },
      { id: 'pt-enamel', name: 'Enamel' },
      { id: 'pt-primer', name: 'Primer' },
      { id: 'pt-putty', name: 'Wall Putty' },
      { id: 'pt-texture', name: 'Texture Paint' }
    ]);
    if (editingTypeId) {
      const target = list.find(t => String(t.id) === String(editingTypeId));
      if (target) { target.name = name; target.slug = slug; }
      if (isSupabaseConfigured) {
        try { const client = await getSupabaseClient(); await client?.from('paint_types').update({ name, slug }).eq('id', editingTypeId); } catch (_) {}
      }
      showToast(`Paint Type updated to "${name}"!`, 'success');
    } else {
      const newId = 'pt-' + slug + '-' + Date.now().toString().slice(-4);
      list.push({ id: newId, name, slug, is_active: true });
      if (isSupabaseConfigured) {
        try { const client = await getSupabaseClient(); await client?.from('paint_types').upsert({ name, slug, is_active: true }, { onConflict: 'slug' }); } catch (_) {}
      }
      showToast(`Paint Type "${name}" added!`, 'success');
    }
    setStorage('devshree_paint_types_cache', list);
    resetTypeForm();
    await refreshLookups();
  });

  document.getElementById('btn-ps-add-brand')?.addEventListener('click', async () => {
    const nameEl = document.getElementById('ps-new-brand-name');
    const name = nameEl?.value.trim();
    if (!name) return showToast('Enter paint brand name.', 'error');
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const list = getStorage('devshree_paint_brands_cache', [
      { id: 'pb-asian', name: 'Asian Paints' },
      { id: 'pb-berger', name: 'Berger Paints' },
      { id: 'pb-nerolac', name: 'Nerolac' },
      { id: 'pb-dulux', name: 'Dulux' }
    ]);
    if (editingBrandId) {
      const target = list.find(b => String(b.id) === String(editingBrandId));
      if (target) { target.name = name; target.slug = slug; }
      if (isSupabaseConfigured) {
        try { const client = await getSupabaseClient(); await client?.from('paint_brands').update({ name, slug }).eq('id', editingBrandId); } catch (_) {}
      }
      showToast(`Paint Brand updated to "${name}"!`, 'success');
    } else {
      const newId = 'pb-' + slug + '-' + Date.now().toString().slice(-4);
      list.push({ id: newId, name, slug, is_active: true });
      if (isSupabaseConfigured) {
        try { const client = await getSupabaseClient(); await client?.from('paint_brands').upsert({ name, slug, is_active: true }, { onConflict: 'slug' }); } catch (_) {}
      }
      showToast(`Paint Brand "${name}" added!`, 'success');
    }
    setStorage('devshree_paint_brands_cache', list);
    resetBrandForm();
    await refreshLookups();
  });

  document.getElementById('btn-ps-save-product')?.addEventListener('click', async () => {
    const typeId = typeSelect?.value;
    const brandId = brandSelect?.value;
    const name = document.getElementById('ps-prod-name')?.value.trim();
    const finish = document.getElementById('ps-prod-finish')?.value.trim() || 'Matte';
    const coverage = document.getElementById('ps-prod-coverage')?.value.trim() || '';
    const imageUrl = document.getElementById('ps-prod-image')?.value.trim() || 'assets/images/cat_paints.jpg';
    if (!typeId || !brandId || !name) return showToast('Select Paint Type, Brand, and enter Product Name.', 'error');

    const sizes = [];
    [
      { label: '1L', litres: 1, inputId: 'ps-size-1l' },
      { label: '4L', litres: 4, inputId: 'ps-size-4l' },
      { label: '10L', litres: 10, inputId: 'ps-size-10l' },
      { label: '20L', litres: 20, inputId: 'ps-size-20l' }
    ].forEach((s, idx) => {
      const priceVal = parseFloat(document.getElementById(s.inputId)?.value);
      if (!isNaN(priceVal) && priceVal > 0) {
        sizes.push({ id: `psize-${Date.now()}-${idx}`, size_label: s.label, litres: s.litres, price: priceVal, stock: 50, is_available: true, display_order: idx });
      }
    });
    if (sizes.length === 0) return showToast('Enter price for at least one pack size.', 'error');

    const localProds = getStorage(LOCAL_PAINT_PRODUCTS_KEY, []);
    if (editingProdIdx !== null && localProds[editingProdIdx]) {
      const existing = localProds[editingProdIdx];
      const updated = { ...existing, paint_type_id: typeId, paint_brand_id: brandId, name, finish, coverage_sqft: coverage, image_url: imageUrl, gst_rate: 18, paint_sizes: sizes };
      localProds[editingProdIdx] = updated;
      if (isSupabaseConfigured && existing.id) {
        try {
          const client = await getSupabaseClient();
          await client?.from('paint_products').update({ paint_type_id: typeId, paint_brand_id: brandId, name, finish, coverage_sqft: coverage, image_url: imageUrl }).eq('id', existing.id);
          await client?.from('paint_sizes').delete().eq('paint_product_id', existing.id);
          await client?.from('paint_sizes').insert(sizes.map(s => ({ paint_product_id: existing.id, size_label: s.size_label, litres: s.litres, price: s.price, stock: s.stock, is_available: true, display_order: s.display_order })));
        } catch (_) {}
      }
      showToast(`Paint Product "${name}" updated!`, 'success');
    } else {
      let createdId = 'pprod-' + Date.now();
      if (isSupabaseConfigured) {
        try {
          const client = await getSupabaseClient();
          if (client) {
            const { data: prodRow } = await client.from('paint_products').insert({ paint_type_id: typeId, paint_brand_id: brandId, name, finish, coverage_sqft: coverage, image_url: imageUrl, gst_rate: 18, is_active: true }).select('id').single();
            if (prodRow?.id) {
              createdId = prodRow.id;
              await client.from('paint_sizes').insert(sizes.map(s => ({ paint_product_id: createdId, size_label: s.size_label, litres: s.litres, price: s.price, stock: s.stock, is_available: true, display_order: s.display_order })));
            }
          }
        } catch (_) {}
      }
      localProds.unshift({ id: createdId, paint_type_id: typeId, paint_brand_id: brandId, name, finish, coverage_sqft: coverage, image_url: imageUrl, gst_rate: 18, paint_sizes: sizes });
      showToast(`Paint Product "${name}" saved!`, 'success');
    }
    setStorage(LOCAL_PAINT_PRODUCTS_KEY, localProds);
    resetProductForm();
    renderPaintProductsAdminList(handleEditProduct);
  });

  document.getElementById('btn-ps-save-color')?.addEventListener('click', async () => {
    const brandId = colorBrandSelect?.value;
    const officialCode = document.getElementById('ps-color-code')?.value.trim().toUpperCase();
    const tintingCharge = parseFloat(document.getElementById('ps-color-tinting')?.value) || 0;
    if (!brandId || !officialCode) return showToast('Brand and Paint Code are required.', 'error');

    const localColors = getStorage(LOCAL_PAINT_COLORS_KEY, []);
    if (editingColorIdx !== null && localColors[editingColorIdx]) {
      const existing = localColors[editingColorIdx];
      localColors[editingColorIdx] = {
        ...existing,
        paint_brand_id: brandId,
        color_name: officialCode,
        official_code: officialCode,
        hex_code: '',
        tinting_charge: tintingCharge
      };
      if (isSupabaseConfigured && existing.id) {
        try {
          const client = await getSupabaseClient();
          await client?.from('paint_colors').update({ paint_brand_id: brandId, color_name: officialCode, official_code: officialCode, hex_code: '#FFFFFF', tinting_charge: tintingCharge }).eq('id', existing.id);
        } catch (_) {}
      }
      showToast(`Paint Code "${officialCode}" updated!`, 'success');
    } else {
      let createdColorId = 'pcol-' + Date.now();
      if (isSupabaseConfigured) {
        try {
          const client = await getSupabaseClient();
          if (client) {
            const { data } = await client.from('paint_colors').upsert({ paint_brand_id: brandId, color_name: officialCode, official_code: officialCode, hex_code: '#FFFFFF', tinting_charge: tintingCharge, is_active: true }, { onConflict: 'paint_brand_id,official_code' }).select('id').single();
            if (data?.id) createdColorId = data.id;
          }
        } catch (_) {}
      }
      localColors.unshift({ id: createdColorId, paint_brand_id: brandId, color_name: officialCode, official_code: officialCode, hex_code: '', tinting_charge: tintingCharge });
      showToast(`Paint Code "${officialCode}" saved!`, 'success');
    }
    setStorage(LOCAL_PAINT_COLORS_KEY, localColors);
    resetColorForm();
    renderPaintColorsAdminList(handleEditColor, cachedBrandsList);
  });

  await refreshLookups();
}

function renderPaintProductsAdminList(onEdit) {
  const el = document.getElementById('ps-products-list-tbody');
  if (!el) return;
  const list = getStorage(LOCAL_PAINT_PRODUCTS_KEY, []);
  if (list.length === 0) {
    el.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#64748B;padding:0.75rem;">No paint products added yet.</td></tr>`;
    return;
  }
  el.innerHTML = list.slice(0, 25).map((p, idx) => `
    <tr>
      <td><strong>${escapeHTML(p.name)}</strong></td>
      <td>${escapeHTML(p.finish || 'Matte')}</td>
      <td>${(p.paint_sizes || []).map(s => `${escapeHTML(s.size_label)}: ₹${s.price}`).join(' • ')}</td>
      <td style="white-space:nowrap;">
        <button type="button" class="btn-outline-sm" data-edit-paint-prod="${idx}" style="padding:2px 8px;font-size:0.75rem;margin-right:4px;">Edit</button>
        <button type="button" class="btn-outline-sm" data-del-paint-prod="${idx}" style="color:#DC2626;border-color:#FECACA;padding:2px 8px;font-size:0.75rem;">Delete</button>
      </td>
    </tr>
  `).join('');
  el.querySelectorAll('[data-edit-paint-prod]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.editPaintProd, 10);
      if (onEdit && list[idx]) onEdit(list[idx], idx);
    });
  });
  el.querySelectorAll('[data-del-paint-prod]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx = parseInt(btn.dataset.delPaintProd, 10);
      const removed = list.splice(idx, 1)[0];
      setStorage(LOCAL_PAINT_PRODUCTS_KEY, list);
      if (isSupabaseConfigured && removed?.id) {
        try { const client = await getSupabaseClient(); await client?.from('paint_products').delete().eq('id', removed.id); } catch (_) {}
      }
      renderPaintProductsAdminList(onEdit);
    });
  });
}

function renderPaintColorsAdminList(onEdit, brandsList = []) {
  const el = document.getElementById('ps-colors-list-tbody');
  if (!el) return;
  const list = getStorage(LOCAL_PAINT_COLORS_KEY, []);
  if (list.length === 0) {
    el.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#64748B;padding:0.75rem;">No paint codes added yet.</td></tr>`;
    return;
  }
  const brandMap = new Map((brandsList || []).map(b => [String(b.id), b.name]));
  el.innerHTML = list.slice(0, 50).map((c, idx) => `
    <tr>
      <td>${escapeHTML(brandMap.get(String(c.paint_brand_id)) || c.paint_brand_id || '—')}</td>
      <td><strong style="font-family:monospace;">${escapeHTML(c.official_code)}</strong></td>
      <td>₹${Number(c.tinting_charge || 0)}</td>
      <td style="white-space:nowrap;">
        <button type="button" class="btn-outline-sm" data-edit-paint-color="${idx}" style="padding:1px 7px;font-size:0.72rem;margin-right:4px;">Edit</button>
        <button type="button" class="btn-outline-sm" data-del-paint-color="${idx}" style="color:#DC2626;border-color:#FECACA;padding:1px 7px;font-size:0.72rem;">Delete</button>
      </td>
    </tr>
  `).join('');
  el.querySelectorAll('[data-edit-paint-color]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.editPaintColor, 10);
      if (onEdit && list[idx]) onEdit(list[idx], idx);
    });
  });
  el.querySelectorAll('[data-del-paint-color]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx = parseInt(btn.dataset.delPaintColor, 10);
      const removed = list.splice(idx, 1)[0];
      setStorage(LOCAL_PAINT_COLORS_KEY, list);
      if (isSupabaseConfigured && removed?.id) {
        try { const client = await getSupabaseClient(); await client?.from('paint_colors').delete().eq('id', removed.id); } catch (_) {}
      }
      renderPaintColorsAdminList(onEdit, brandsList);
    });
  });
}
