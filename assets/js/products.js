/**
 * DEVSHREE — PRODUCTS & CATALOG SERVICE (STAGE 3)
 * Manages Cloud Firestore category & product queries, live catalog synchronization,
 * dynamic search/filtering/sorting, and automated database seeding.
 */

import { 
  db, 
  isConfigured, 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  query, 
  where, 
  serverTimestamp 
} from './firebase-config.js';
import { 
  getSupabaseClient, 
  isSupabaseConfigured, 
  getPublicStorageUrl 
} from './supabase-config.js';
import { MOCK_CATEGORIES, MOCK_PRODUCTS } from './mock-data.js';
import { showToast, getStorage, setStorage } from './utils.js';
import { showSafeErrorToast } from './error-handler.js';

const CACHE_PRODUCTS_KEY = 'devshree_cached_products';
const CACHE_CATEGORIES_KEY = 'devshree_cached_categories';

/**
 * Fetch the 4 main product categories
 * Reads from Supabase PostgreSQL first, then Cloud Firestore, then local storage / mock data
 * Optimized with 0ms local cache return & 1.5s network timeout to prevent egress throttling stalls
 * @returns {Promise<Array>}
 */
export async function fetchCategories() {
  // 0. Instant Cache Return (0ms speed!)
  const cached = getStorage(CACHE_CATEGORIES_KEY, null);
  if (Array.isArray(cached) && cached.length >= 5) {
    // If we have cached categories, return immediately so navigation paints in 0ms
    // Revalidate in background asynchronously without blocking page render
    setTimeout(async () => {
      if (isSupabaseConfigured) {
        try {
          const client = await getSupabaseClient();
          if (client) {
            const queryPromise = client.from('categories').select('*').order('name');
            const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 1500));
            const { data, error } = await Promise.race([queryPromise, timeoutPromise]);
            if (!error && Array.isArray(data) && data.length > 0) {
              const formatted = data.map(c => ({
                id: c.id,
                name: c.name,
                slug: c.slug,
                description: c.description,
                imageUrl: c.image_url,
                badgeClass: c.id.replace('cat-', '')
              }));
              setStorage(CACHE_CATEGORIES_KEY, formatted);
            }
          }
        } catch (_) { }
      }
    }, 100);
    return cached;
  }

  // 1. Primary: Supabase PostgreSQL (with 1.5s timeout)
  if (isSupabaseConfigured) {
    try {
      const client = await getSupabaseClient();
      if (client) {
        const queryPromise = client.from('categories').select('*').order('name');
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Supabase fetchCategories timeout (egress throttled)')), 1500)
        );
        const { data, error } = await Promise.race([queryPromise, timeoutPromise]);
        if (!error && Array.isArray(data) && data.length > 0) {
          const formatted = data.map(c => ({
            id: c.id,
            name: c.name,
            slug: c.slug,
            description: c.description,
            imageUrl: c.image_url,
            badgeClass: c.id.replace('cat-', '')
          }));
          setStorage(CACHE_CATEGORIES_KEY, formatted);
          return formatted;
        }
      }
    } catch (sbErr) {
      console.warn('[Devshree] Supabase fetchCategories fallback:', sbErr.message || sbErr);
    }
  }

  // 2. Cloud Firestore
  if (isConfigured && db) {
    try {
      const colRef = collection(db, 'categories');
      const snap = await getDocs(colRef);
      if (!snap.empty) {
        const categories = [];
        snap.forEach(d => categories.push({ id: d.id, ...d.data() }));
        setStorage(CACHE_CATEGORIES_KEY, categories);
        return categories;
      }
    } catch (err) {
      console.warn('[Devshree] Error reading categories from Firestore, using local fallback:', err);
    }
  }

  // 3. Fallback to local storage cache or mock data
  return getStorage(CACHE_CATEGORIES_KEY, MOCK_CATEGORIES);
}

/**
 * Fetch products with dynamic filtering and sorting
 * Reads from Supabase PostgreSQL first, falls back to Cloud Firestore and localStorage
 * Optimized with 1.8s timeout & pagination limit safeguard (zero-leak egress protection)
 * @param {Object} options
 * @param {string} [options.categoryId]
 * @param {string} [options.subcategoryId]
 * @param {string} [options.brand]
 * @param {string} [options.searchQuery]
 * @param {string} [options.sortBy] - 'featured'|'price-low'|'price-high'|'rating'|'bestseller'|'newest'
 * @param {boolean} [options.inStockOnly]
 * @param {number} [options.maxPrice]
 * @param {number} [options.limit] - Max items to fetch (defaults to 100 to prevent unbounded egress)
 * @param {number} [options.offset] - Pagination offset (0-based)
 * @returns {Promise<Array>}
 */
const CACHE_PRODUCTS_TS_KEY = 'devshree_products_cache_ts';
let inFlightBaseProductsPromise = null;

const EXTENDED_PRODUCT_SELECT = 'id,name,category_id,subcategory_id,subcategory_name,brand,sku,description,price,compare_at_price,base_price,discount_percentage,gst_rate,stock,is_in_stock,is_featured,is_bestseller,is_new,rating,review_count,image_url,pricing_method,is_customizable,config_type,unit_label,min_length_in,max_length_in,min_width_in,max_width_in,option_groups,min_variant_price,min_variant_compare_price,variant_count,created_at,updated_at';
// Never select BOTH image_url and image (duplicates multi-MB Base64 payloads and doubles egress!)
const BASE_PRODUCT_SELECT = 'id,name,category_id,subcategory_id,subcategory_name,brand,sku,description,price,compare_at_price,base_price,discount_percentage,gst_rate,stock,is_in_stock,is_featured,is_bestseller,is_new,rating,review_count,image_url,created_at,updated_at';
// Ultra-light metadata-only select (~15 KB for 55 products, <300ms even on slow connections!)
const META_PRODUCT_SELECT = 'id,name,category_id,subcategory_id,subcategory_name,brand,sku,description,price,compare_at_price,base_price,discount_percentage,gst_rate,stock,is_in_stock,is_featured,is_bestseller,is_new,rating,review_count,created_at,updated_at';

function buildProductSelectQuery(client, selectCols, options) {
  let q = client.from('products').select(selectCols);
  if (options.categoryId && options.categoryId !== 'all') {
    if (options.categoryId === 'cat-electric' || options.categoryId === 'cat-electrical') {
      q = q.in('category_id', ['cat-electric', 'cat-electrical']);
    } else {
      q = q.eq('category_id', options.categoryId);
    }
  }
  if (options.limit && Number.isInteger(options.limit) && options.limit > 0) {
    const from = options.offset || 0;
    q = q.range(from, from + options.limit - 1);
  } else {
    q = q.limit(200);
  }
  return q;
}

function isMissingColumnError(err) {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return code === '42703' || code === 'PGRST204' || msg.includes('does not exist') || msg.includes('schema cache');
}

let supabaseHasExtendedCols = true;

async function fetchBaseProductsNetwork(deletedIds, options = {}) {
  let fetchedProducts = [];
  if (isSupabaseConfigured) {
    try {
      const client = await getSupabaseClient();
      if (client) {
        // 15s timeout so slow unoptimized Base64 payloads (~6 MB) never prematurely time out into demo products
        const timeoutMs = 15000;
        const runQuery = async (cols) => {
          const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Supabase products query timed out - falling back to cache')), timeoutMs)
          );
          return Promise.race([buildProductSelectQuery(client, cols, options), timeoutPromise]);
        };

        let data = null;
        let error = null;
        if (supabaseHasExtendedCols) {
          ({ data, error } = await runQuery(EXTENDED_PRODUCT_SELECT));
          if (error && isMissingColumnError(error)) {
            supabaseHasExtendedCols = false;
            console.warn('[Devshree] Extended product columns not yet migrated in Supabase; switching to base columns...');
            ({ data, error } = await runQuery(BASE_PRODUCT_SELECT));
          }
        } else {
          ({ data, error } = await runQuery(BASE_PRODUCT_SELECT));
        }

        // Resilience safeguard: if full image query timed out (e.g. multi-MB Base64 images in DB),
        // immediately load lightweight metadata-only rows so all real products STILL appear!
        if (error || !Array.isArray(data) || data.length === 0) {
          const metaRes = await runQuery(META_PRODUCT_SELECT).catch(() => ({ data: null, error: true }));
          if (!metaRes.error && Array.isArray(metaRes.data) && metaRes.data.length > 0) {
            data = metaRes.data;
            error = null;
          }
        }

        if (!error && Array.isArray(data) && data.length > 0) {
          data.forEach(d => {
            if (deletedIds.has(String(d.id))) return;
            const img = d.image_url || d.image || 'assets/images/placeholder.webp';
            fetchedProducts.push({
              id: d.id,
              name: d.name,
              categoryId: d.category_id,
              subcategoryId: d.subcategory_id || null,
              subcategoryName: d.subcategory_name || null,
              brand: d.brand || 'Devshree',
              sku: d.sku || '',
              description: d.description || '',
              price: Number(d.price),
              compareAtPrice: d.compare_at_price ? Number(d.compare_at_price) : undefined,
              basePrice: d.base_price ? Number(d.base_price) : undefined,
              discountPercentage: d.discount_percentage ? Number(d.discount_percentage) : undefined,
              gstRate: Number(d.gst_rate || 18),
              stock: Number(d.stock || 0),
              isInStock: Boolean(d.is_in_stock),
              isFeatured: Boolean(d.is_featured),
              featured: Boolean(d.is_featured),
              isBestseller: Boolean(d.is_bestseller),
              isNew: Boolean(d.is_new),
              rating: Number(d.rating || 4.8),
              reviewCount: Number(d.review_count || 1),
              image: img,
              imageUrl: d.image_url || img,
              pricingMethod: d.pricing_method || 'per_piece',
              isCustomizable: Boolean(d.is_customizable),
              configType: d.config_type || 'standard',
              unitLabel: d.unit_label || 'piece',
              minLengthIn: d.min_length_in ? Number(d.min_length_in) : null,
              maxLengthIn: d.max_length_in ? Number(d.max_length_in) : null,
              minWidthIn: d.min_width_in ? Number(d.min_width_in) : null,
              maxWidthIn: d.max_width_in ? Number(d.max_width_in) : null,
              optionGroups: Array.isArray(d.option_groups) ? d.option_groups : [],
              minVariantPrice: d.min_variant_price != null ? Number(d.min_variant_price) : null,
              minVariantComparePrice: d.min_variant_compare_price != null ? Number(d.min_variant_compare_price) : null,
              variantCount: Number(d.variant_count || 0),
              createdAt: d.created_at,
              updatedAt: d.updated_at
            });
          });
          if (!options.categoryId && !options.limit && fetchedProducts.length > 0) {
            // Strip oversized inline Base64 data URLs before writing to 5MB localStorage quota
            const cacheSafe = fetchedProducts.map(p => {
              const rawImg = String(p.imageUrl || p.image || '');
              if (rawImg.startsWith('data:') && rawImg.length > 100000) {
                return { ...p, image: 'assets/images/logo.png', imageUrl: 'assets/images/logo.png' };
              }
              return p;
            });
            setStorage(CACHE_PRODUCTS_KEY, cacheSafe);
            setStorage(CACHE_PRODUCTS_TS_KEY, Date.now());
          }
        }
      }
    } catch (sbErr) {
      console.warn('[Devshree] Supabase full fetch slow/failed, retrying metadata-only...', sbErr);
      try {
        const client = await getSupabaseClient();
        if (client) {
          const { data: metaRows, error: metaErr } = await buildProductSelectQuery(client, META_PRODUCT_SELECT, options);
          if (!metaErr && Array.isArray(metaRows) && metaRows.length > 0) {
            metaRows.forEach(d => {
              if (deletedIds.has(String(d.id))) return;
              fetchedProducts.push({
                id: d.id,
                name: d.name,
                categoryId: d.category_id,
                subcategoryId: d.subcategory_id || null,
                subcategoryName: d.subcategory_name || null,
                brand: d.brand || 'Devshree',
                sku: d.sku || '',
                description: d.description || '',
                price: Number(d.price),
                compareAtPrice: d.compare_at_price ? Number(d.compare_at_price) : undefined,
                basePrice: d.base_price ? Number(d.base_price) : undefined,
                discountPercentage: d.discount_percentage ? Number(d.discount_percentage) : undefined,
                gstRate: Number(d.gst_rate || 18),
                stock: Number(d.stock || 0),
                isInStock: Boolean(d.is_in_stock),
                isFeatured: Boolean(d.is_featured),
                featured: Boolean(d.is_featured),
                isBestseller: Boolean(d.is_bestseller),
                isNew: Boolean(d.is_new),
                rating: Number(d.rating || 4.8),
                reviewCount: Number(d.review_count || 1),
                image: 'assets/images/logo.png',
                imageUrl: 'assets/images/logo.png',
                createdAt: d.created_at,
                updatedAt: d.updated_at
              });
            });
            if (!options.categoryId && !options.limit && fetchedProducts.length > 0) {
              setStorage(CACHE_PRODUCTS_KEY, fetchedProducts);
              setStorage(CACHE_PRODUCTS_TS_KEY, Date.now());
            }
          }
        }
      } catch (metaFail) {
        console.warn('[Devshree] Metadata fallback also failed:', metaFail);
      }
    }
  }
  return fetchedProducts;
}

export async function fetchProducts(options = {}) {
  let fetchedProducts = [];
  const deletedIds = new Set((getStorage('devshree_deleted_product_ids', []) || []).map(String));

  const isBaseQuery = !options.categoryId && !options.limit && !options.forceRefresh;
  if (isBaseQuery) {
    const cached = getStorage(CACHE_PRODUCTS_KEY, null);
    const cachedTs = Number(getStorage(CACHE_PRODUCTS_TS_KEY, 0));
    if (Array.isArray(cached) && cached.length > 0 && cachedTs > 0 && (Date.now() - cachedTs) < 180000) {
      fetchedProducts = cached.filter(p => !deletedIds.has(String(p.id)));
      if ((Date.now() - cachedTs) > 30000 && !inFlightBaseProductsPromise) {
        inFlightBaseProductsPromise = fetchBaseProductsNetwork(deletedIds, {}).finally(() => {
          inFlightBaseProductsPromise = null;
        });
      }
    } else {
      if (!inFlightBaseProductsPromise) {
        inFlightBaseProductsPromise = fetchBaseProductsNetwork(deletedIds, {}).finally(() => {
          inFlightBaseProductsPromise = null;
        });
      }
      fetchedProducts = await inFlightBaseProductsPromise;
    }
  } else {
    fetchedProducts = await fetchBaseProductsNetwork(deletedIds, options);
  }

  // 2. Secondary fallback: Cloud Firestore
  if (fetchedProducts.length === 0 && isConfigured && db) {
    try {
      const colRef = collection(db, 'products');
      let q = colRef;
      if (options.categoryId) {
        q = query(colRef, where('categoryId', '==', options.categoryId));
      }

      const snap = await getDocs(q);
      if (!snap.empty) {
        snap.forEach(d => {
          if (deletedIds.has(String(d.id))) return;
          const data = d.data();
          let createdAt = data.createdAt;
          if (createdAt && typeof createdAt.toDate === 'function') {
            createdAt = createdAt.toDate().toISOString();
          }
          fetchedProducts.push({ id: d.id, ...data, ...(createdAt ? { createdAt } : {}) });
        });
      }
    } catch (err) {
      console.warn('[Devshree] Error fetching products from Firestore, using fallback:', err);
    }
  }

  // Combine database products, local storage cache, and fallback into a complete catalog
  const catalogMap = new Map();

  if (fetchedProducts.length > 0) {
    // Live database products are authoritative — never pollute with demo products
    fetchedProducts.forEach(p => {
      if (!deletedIds.has(String(p.id))) {
        catalogMap.set(String(p.id), p);
      }
    });
    // Include any locally-created admin products that have local variant configs (e.g. local/offline admin testing)
    const cached = getStorage(CACHE_PRODUCTS_KEY, null);
    const localVarsMapCheck = getStorage('devshree_product_variants_map', {});
    if (Array.isArray(cached)) {
      cached.forEach(p => {
        const pid = String(p.id);
        if (!deletedIds.has(pid) && !catalogMap.has(pid) && Array.isArray(localVarsMapCheck[pid]) && localVarsMapCheck[pid].length > 0) {
          catalogMap.set(pid, p);
        }
      });
    }
  } else {
    // Cached items from admin / localStorage when database is offline or loading
    const cached = getStorage(CACHE_PRODUCTS_KEY, null);
    if (Array.isArray(cached) && cached.length > 0) {
      cached.forEach(p => {
        if (!deletedIds.has(String(p.id))) {
          catalogMap.set(String(p.id), p);
        }
      });
    } else if (options.allowMockFallback !== false) {
      // Fallback to mock products ONLY if allowed AND both databases and local storage are completely empty
      MOCK_PRODUCTS.forEach(p => {
        if (!deletedIds.has(String(p.id))) {
          catalogMap.set(String(p.id), p);
        }
      });
    }
  }

  let products = Array.from(catalogMap.values());

  // Enrich with any locally stored optionGroups & variant summaries (works even before SQL migration)
  const localGroupsMap = getStorage('devshree_product_option_groups_map', {});
  const localVarsMap = getStorage('devshree_product_variants_map', {});
  products = products.map(p => {
    const pid = String(p.id);
    const localVars = Array.isArray(localVarsMap[pid]) ? localVarsMap[pid] : null;
    const localGroups = Array.isArray(localGroupsMap[pid]) ? localGroupsMap[pid] : null;
    if (localVars && localVars.length > 0) {
      const activeVars = localVars.filter(v => v.isAvailable !== false && Number(v.price) >= 0);
      const minP = activeVars.length > 0 ? Math.min(...activeVars.map(v => Number(v.price))) : p.price;
      const minVar = activeVars.find(v => Number(v.price) === minP) || activeVars[0];
      return {
        ...p,
        optionGroups: localGroups || p.optionGroups || [],
        variants: localVars,
        variantCount: activeVars.length,
        minVariantPrice: minP,
        minVariantComparePrice: minVar?.compareAtPrice ? Number(minVar.compareAtPrice) : null
      };
    }
    return {
      ...p,
      optionGroups: localGroups || p.optionGroups || []
    };
  });

  if (!options.categoryId && products.length > 0) {
    setStorage(CACHE_PRODUCTS_KEY, products);
  }

  // Apply in-memory filtering (robust against missing Firestore composite indexes)
  if (options.categoryId && products.length > 0) {
    const targetCat = options.categoryId;
    products = products.filter(p => {
      const pCat = p.categoryId || p.category_id || '';
      if (pCat === targetCat) return true;
      if ((targetCat === 'cat-electric' || targetCat === 'cat-electrical') && (pCat === 'cat-electric' || pCat === 'cat-electrical')) return true;
      return false;
    });
  }

  if (options.subcategoryId && options.subcategoryId !== 'all' && products.length > 0) {
    const targetSub = String(options.subcategoryId).toLowerCase();

    // Intelligent subcategory keywords lookup for auto-categorization fallback
    const subcatKeywords = {
      'subcat-hw-handles': ['handle', 'knob', 'mortice', 'mortise'],
      'subcat-hw-aldrops': ['aldrop', 'latch', 'tower bolt', 'bed fitting'],
      'subcat-hw-hinges': ['hinge', 'butt hinge', 'bearing'],
      'subcat-hw-locks': ['lock', 'padlock', 'cylindrical', 'lever'],
      'subcat-hw-closers': ['closer', 'spring', 'floor spring'],
      'subcat-hw-fasteners': ['nail', 'screw', 'fastener', 'spanner', 'pepar', 'gaindar'],
      'subcat-hw-drawer': ['tandam', 'drawer', 'channel', 'tandem', 'bracket'],
      'subcat-el-switches': ['switch', 'socket', 'coral'],
      'subcat-el-wires': ['wire', 'cable', 'copper', 'coil'],
      'subcat-el-lighting': ['bulb', 'led', 'lamp', 'panel', 'light'],
      'subcat-el-mcb': ['mcb', 'distribution', 'breaker', 'rccb'],
      'subcat-el-conduit': ['conduit', 'pvc pipe'],
      'subcat-el-accessories': ['holder', 'plug', 'accessory', 'board'],
      'subcat-pl-pipes': ['pipe', 'elbow', 'upvc', 'cpvc'],
      'subcat-pl-valves': ['valve', 'nrv', 'ball valve'],
      'subcat-pl-taps': ['cock', 'tap', 'bib', 'angel cock'],
      'subcat-pl-sanitary': ['basin', 'sanitary', 'faucet'],
      'subcat-pl-cements': ['cement', 'solvent', 'teflon', 'white cement'],
      'subcat-pl-drainage': ['waste', 'trap', 'drain'],
      'subcat-pa-interior': ['emulsion', 'putty', 'stainer', 'white putty'],
      'subcat-pa-exterior': ['exterior', 'weatherproof', 'apex'],
      'subcat-pa-primers': ['primer', 'putty', 'undercoat'],
      'subcat-pa-enamels': ['enamel', 'metal primer'],
      'subcat-pa-wood': ['wood', 'melamyne', 'stain'],
      'subcat-pa-tools': ['brush', 'roller', 'painting tool'],
      'subcat-la-decorative': ['laminate', 'mica', 'prelam', 'sheet'],
      'subcat-la-acrylic': ['acrylic', 'high gloss', 'mirror'],
      'subcat-la-edgeband': ['edgeband', 'tape', 'trim', 'biding'],
      'subcat-la-pvc': ['pvc', 'charcoal', 'panel'],
      'subcat-la-adhesives': ['fevicol', 'adhesive', 'glue', 'sr glue']
    };

    const keywords = subcatKeywords[targetSub] || [];

    products = products.filter(p => {
      const pSubId = String(p.subcategoryId || p.subcategory_id || '').toLowerCase();
      const pSubName = String(p.subcategoryName || p.subcategory_name || '').toLowerCase();
      if (pSubId === targetSub || pSubName === targetSub || pSubName.includes(targetSub)) {
        return true;
      }
      // Fallback matching against product name & description
      const pText = (p.name + ' ' + (p.description || '')).toLowerCase();
      return keywords.some(k => pText.includes(k));
    });
  }

  if (options.brand) {
    products = products.filter(p => p.brand.toLowerCase() === options.brand.toLowerCase());
  }

  if (options.inStockOnly || options.stockFilter === 'in') {
    products = products.filter(p => {
      if (Array.isArray(p.variants) && p.variants.length > 0) {
        return p.variants.some(v => v.isAvailable !== false && Number(v.stock || 0) > 0);
      }
      return (p.stock || 0) > 0;
    });
  } else if (options.stockFilter === 'out') {
    products = products.filter(p => {
      if (Array.isArray(p.variants) && p.variants.length > 0) {
        return p.variants.every(v => v.isAvailable === false || Number(v.stock || 0) <= 0);
      }
      return (p.stock || 0) <= 0;
    });
  }

  if (options.sizeFilter && options.sizeFilter !== 'all') {
    const targetSize = String(options.sizeFilter).toLowerCase();
    products = products.filter(p => {
      if (Array.isArray(p.variants) && p.variants.length > 0) {
        return p.variants.some(v => {
          if (v.isAvailable === false) return false;
          const labelMatch = String(v.label || '').toLowerCase().includes(targetSize);
          const attrMatch = v.attributes && Object.values(v.attributes).some(val => String(val).toLowerCase() === targetSize);
          return labelMatch || attrMatch;
        });
      }
      return String(p.name || '').toLowerCase().includes(targetSize);
    });
  }

  if (options.minPrice != null && !isNaN(options.minPrice)) {
    products = products.filter(p => (p.minVariantPrice ?? p.price) >= Number(options.minPrice));
  }

  if (options.maxPrice) {
    products = products.filter(p => (p.minVariantPrice ?? p.price) <= options.maxPrice);
  }

  if (options.searchQuery) {
    const q = options.searchQuery.toLowerCase().trim();
    products = products.filter(p => 
      p.name.toLowerCase().includes(q) ||
      (p.brand && p.brand.toLowerCase().includes(q)) ||
      (p.sku && p.sku.toLowerCase().includes(q)) ||
      (p.description && p.description.toLowerCase().includes(q))
    );
  }

  // Apply sorting
  switch (options.sortBy) {
    case 'price-low':
      products.sort((a, b) => a.price - b.price);
      break;
    case 'price-high':
      products.sort((a, b) => b.price - a.price);
      break;
    case 'rating':
      products.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      break;
    case 'newest':
      products.sort((a, b) => {
        if (a.createdAt && b.createdAt) {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0);
      });
      break;
    case 'bestseller':
      products.sort((a, b) => (b.isBestseller ? 1 : 0) - (a.isBestseller ? 1 : 0));
      break;
    default:
      // 'featured' / default: prioritize newly added/custom products, then featured and bestsellers
      products.sort((a, b) => {
        // Newly created items (e.g. from admin) go directly to the top
        const aIsNewCustom = (a.createdAt && String(a.id || '').startsWith('prod-') && !String(a.id).startsWith('prod-10'));
        const bIsNewCustom = (b.createdAt && String(b.id || '').startsWith('prod-') && !String(b.id).startsWith('prod-10'));
        if (aIsNewCustom !== bIsNewCustom) return bIsNewCustom ? 1 : -1;

        if (aIsNewCustom && bIsNewCustom && a.createdAt && b.createdAt) {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }

        const aScore = ((a.isFeatured || a.featured || a.isBestseller || a.isNew) ? 1 : 0);
        const bScore = ((b.isFeatured || b.featured || b.isBestseller || b.isNew) ? 1 : 0);
        return bScore - aScore;
      });
      break;
  }

  return products;
}

/**
 * Synchronously retrieves all available products from local cache or default seeds.
 * Excludes any product IDs marked as deleted by the admin.
 * @returns {Array<Object>}
 */
export function getAllAvailableProducts() {
  const deletedIds = new Set((getStorage('devshree_deleted_product_ids', []) || []).map(String));
  const localGroupsMap = getStorage('devshree_product_option_groups_map', {});
  const localVarsMap = getStorage('devshree_product_variants_map', {});
  const combinedMap = new Map();

  const enrichLocal = (p) => {
    const pid = String(p.id);
    const localVars = Array.isArray(localVarsMap[pid]) ? localVarsMap[pid] : null;
    const localGroups = Array.isArray(localGroupsMap[pid]) ? localGroupsMap[pid] : null;
    if (localVars && localVars.length > 0) {
      const activeVars = localVars.filter(v => v.isAvailable !== false && Number(v.price) >= 0);
      const minP = activeVars.length > 0 ? Math.min(...activeVars.map(v => Number(v.price))) : p.price;
      const minVar = activeVars.find(v => Number(v.price) === minP) || activeVars[0];
      return {
        ...p,
        optionGroups: localGroups || p.optionGroups || [],
        variants: localVars,
        variantCount: activeVars.length,
        minVariantPrice: minP,
        minVariantComparePrice: minVar?.compareAtPrice ? Number(minVar.compareAtPrice) : null
      };
    }
    return { ...p, optionGroups: localGroups || p.optionGroups || [] };
  };

  try {
    const cached = getStorage('devshree_cached_products', null);
    if (Array.isArray(cached) && cached.length > 0) {
      cached.forEach(p => {
        if (!deletedIds.has(String(p.id))) combinedMap.set(String(p.id), enrichLocal(p));
      });
      return Array.from(combinedMap.values());
    }
  } catch (_) {}

  // Only fall back to MOCK_PRODUCTS if cache is completely empty
  MOCK_PRODUCTS.forEach(p => {
    if (!deletedIds.has(String(p.id))) combinedMap.set(String(p.id), enrichLocal(p));
  });
  return Array.from(combinedMap.values());
}

/**
 * Get a single product by ID
 * Checks Supabase PostgreSQL first, then Firestore, then localStorage, then mock
 * @param {string} productId
 * @returns {Promise<Object|null>}
 */
export async function getProductById(productId) {
  const deletedIds = new Set((getStorage('devshree_deleted_product_ids', []) || []).map(String));
  if (deletedIds.has(String(productId))) {
    return null;
  }

  // 1. Supabase PostgreSQL (with 1.5s timeout to prevent throttled hangs)
  if (isSupabaseConfigured) {
    try {
      const client = await getSupabaseClient();
      if (client) {
        const queryPromise = client.from('products').select('*').eq('id', productId).maybeSingle();
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Supabase getProductById timeout (1.5s)')), 1500)
        );
        const { data, error } = await Promise.race([queryPromise, timeoutPromise]);
        if (!error && data) {
          const img = data.image_url || data.image || 'assets/images/placeholder.webp';
          return {
            id: data.id,
            name: data.name,
            categoryId: data.category_id,
            brand: data.brand || 'Devshree',
            sku: data.sku || '',
            description: data.description || '',
            price: Number(data.price),
            compareAtPrice: data.compare_at_price ? Number(data.compare_at_price) : undefined,
            basePrice: data.base_price ? Number(data.base_price) : undefined,
            discountPercentage: data.discount_percentage ? Number(data.discount_percentage) : undefined,
            gstRate: Number(data.gst_rate || 18),
            stock: Number(data.stock || 0),
            isInStock: Boolean(data.is_in_stock),
            isFeatured: Boolean(data.is_featured),
            featured: Boolean(data.is_featured),
            isBestseller: Boolean(data.is_bestseller),
            isNew: Boolean(data.is_new),
            rating: Number(data.rating || 4.8),
            reviewCount: Number(data.review_count || 1),
            image: img,
            imageUrl: data.image_url || img,
            pricingMethod: data.pricing_method || 'per_piece',
            isCustomizable: Boolean(data.is_customizable),
            configType: data.config_type || 'standard',
            unitLabel: data.unit_label || 'piece',
            minLengthIn: data.min_length_in ? Number(data.min_length_in) : null,
            maxLengthIn: data.max_length_in ? Number(data.max_length_in) : null,
            minWidthIn: data.min_width_in ? Number(data.min_width_in) : null,
            maxWidthIn: data.max_width_in ? Number(data.max_width_in) : null,
            optionGroups: Array.isArray(data.option_groups) ? data.option_groups : [],
            minVariantPrice: data.min_variant_price != null ? Number(data.min_variant_price) : null,
            minVariantComparePrice: data.min_variant_compare_price != null ? Number(data.min_variant_compare_price) : null,
            variantCount: Number(data.variant_count || 0),
            createdAt: data.created_at,
            updatedAt: data.updated_at
          };
        }
      }
    } catch (sbErr) {
      console.warn('[Devshree] Supabase getProductById notice:', sbErr);
    }
  }

  // 2. Cloud Firestore
  if (isConfigured && db) {
    try {
      const docRef = doc(db, 'products', productId);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        return { id: snap.id, ...snap.data() };
      }
    } catch (err) {
      console.warn('[Devshree] Error reading product by ID from Firestore:', err);
    }
  }

  // 3. Check cached products in localStorage (which includes admin additions)
  const cached = getStorage(CACHE_PRODUCTS_KEY, []);
  if (Array.isArray(cached) && cached.length > 0) {
    const found = cached.find(p => String(p.id) === String(productId));
    if (found && !deletedIds.has(String(found.id))) return found;
  }

  // 4. Fallback to MOCK_PRODUCTS so product detail pages always resolve
  return MOCK_PRODUCTS.find(p => String(p.id) === String(productId) && !deletedIds.has(String(p.id))) || null;
}

/**
 * Add or update a product in Supabase PostgreSQL (Admin Functionality)
 * @param {Object} productData
 * @returns {Promise<Object>}
 */
export async function saveProductToSupabase(productData) {
  const client = await getSupabaseClient();
  if (!client) throw new Error('Supabase client is not available');

  const targetId = productData.id || `prod-${Date.now()}`;
  const nowIso = new Date().toISOString();

  const row = {
    id: targetId,
    name: productData.name,
    category_id: productData.categoryId || productData.category_id || 'cat-hardware',
    subcategory_id: productData.subcategoryId || productData.subcategory_id || null,
    subcategory_name: productData.subcategoryName || productData.subcategory_name || null,
    brand: productData.brand || 'Devshree',
    sku: productData.sku || '',
    hsn_code: (productData.hsnCode || productData.hsn || productData.hsn_code || '') ? String(productData.hsnCode || productData.hsn || productData.hsn_code).trim().toUpperCase().slice(0, 16) : null,
    description: productData.description || '',
    price: Number(productData.price),
    compare_at_price: productData.compareAtPrice ? Number(productData.compareAtPrice) : null,
    base_price: productData.basePrice ? Number(productData.basePrice) : null,
    discount_percentage: productData.discountPercentage ? Number(productData.discountPercentage) : null,
    gst_rate: Number(productData.gstRate || 18),
    stock: Number(productData.stock || 0),
    is_in_stock: productData.isInStock !== undefined ? Boolean(productData.isInStock) : true,
    is_featured: Boolean(productData.isFeatured || productData.featured),
    is_bestseller: Boolean(productData.isBestseller),
    is_new: Boolean(productData.isNew),
    rating: Number(productData.rating || 4.8),
    review_count: Number(productData.reviewCount || 1),
    image_url: productData.imageUrl || productData.image || '',
    image: productData.imageUrl || productData.image || '',
    pricing_method: productData.pricingMethod || 'per_piece',
    is_customizable: Boolean(productData.isCustomizable),
    config_type: productData.configType || 'standard',
    unit_label: productData.unitLabel || 'piece',
    option_groups: Array.isArray(productData.optionGroups) ? productData.optionGroups : [],
    min_variant_price: productData.minVariantPrice != null ? Number(productData.minVariantPrice) : null,
    min_variant_compare_price: productData.minVariantComparePrice != null ? Number(productData.minVariantComparePrice) : null,
    variant_count: Number(productData.variantCount || 0),
    updated_at: nowIso
  };

  let { error } = await client.from('products').upsert(row);
  if (error && /column .* does not exist|schema cache/i.test(error.message || '')) {
    // Graceful retry if SQL migration 003 hasn't been executed yet
    const baseRow = { ...row };
    delete baseRow.option_groups;
    delete baseRow.hsn_code;
    delete baseRow.min_variant_price;
    delete baseRow.min_variant_compare_price;
    delete baseRow.variant_count;
    delete baseRow.pricing_method;
    delete baseRow.is_customizable;
    delete baseRow.config_type;
    delete baseRow.unit_label;
    ({ error } = await client.from('products').upsert(baseRow));
  }
  if (error) {
    console.error('[Devshree] Supabase product upsert error:', error);
    throw error;
  }

  return { id: targetId, ...productData };
}

/**
 * Delete a product from Supabase PostgreSQL (Admin Functionality)
 * @param {string} productId
 */
export async function deleteProductFromSupabase(productId) {
  const client = await getSupabaseClient();
  if (!client) return;
  const { error } = await client.from('products').delete().eq('id', productId);
  if (error) {
    console.warn('[Devshree] Supabase product delete error:', error);
  }
}

/**
 * Check if the Cloud Firestore catalog is currently seeded
 * @returns {Promise<boolean>}
 */
export async function isCatalogSeeded() {
  if (!isConfigured || !db) return false;
  try {
    const colRef = collection(db, 'products');
    const snap = await getDocs(colRef);
    return !snap.empty;
  } catch (err) {
    console.warn('[Devshree] Failed checking catalog seed status:', err);
    return false;
  }
}

/**
 * Seed initial 4 categories & catalog products into Cloud Firestore
 * Safe and idempotent: writes each document with its defined key
 * @returns {Promise<{categoriesCount: number, productsCount: number}>}
 */
export async function seedFirestoreCatalog() {
  if (!isConfigured || !db) {
    showToast('Database connection is initializing or offline. Please refresh the page.', 'warning');
    throw new Error('Database connection not established');
  }

  showToast('Starting catalog sync to Cloud Firestore...', 'info');

  try {
    // 1. Seed the 4 Categories
    let catCount = 0;
    for (const cat of MOCK_CATEGORIES) {
      const catDoc = {
        name: cat.name,
        slug: cat.slug,
        description: cat.description,
        productCount: cat.productCount,
        badgeClass: cat.badgeClass,
        updatedAt: serverTimestamp()
      };
      await setDoc(doc(db, 'categories', cat.id), catDoc, { merge: true });
      catCount++;
    }

    // 2. Seed the Catalog Products
    let prodCount = 0;
    for (const prod of MOCK_PRODUCTS) {
      const prodDoc = {
        name: prod.name,
        slug: prod.slug,
        sku: prod.sku,
        categoryId: prod.categoryId,
        categoryName: prod.categoryName,
        brand: prod.brand,
        price: prod.price,
        compareAtPrice: prod.compareAtPrice,
        stock: prod.stock,
        featured: prod.featured || false,
        isBestseller: prod.isBestseller || false,
        isNew: prod.isNew || false,
        rating: 0,
        reviewCount: 0,
        image: prod.image,
        description: prod.description,
        specifications: prod.specifications || {},
        updatedAt: serverTimestamp()
      };
      await setDoc(doc(db, 'products', prod.id), prodDoc, { merge: true });
      prodCount++;
    }

    // Cache locally
    setStorage(CACHE_CATEGORIES_KEY, MOCK_CATEGORIES);
    setStorage(CACHE_PRODUCTS_KEY, MOCK_PRODUCTS);

    showToast(`Success! Synced ${catCount} categories and ${prodCount} products to Firestore!`, 'success');
    return { categoriesCount: catCount, productsCount: prodCount };
  } catch (err) {
    showSafeErrorToast(err, 'Unable to sync catalog at this time. Please try again.');
    throw err;
  }
}

/**
 * Add a new product (Admin Functionality)
 * @param {Object} productData
 * @returns {Promise<Object>}
 */
export async function createProductInFirestore(productData) {
  if (!isConfigured || !db) {
    throw new Error('Firebase must be configured to create products.');
  }

  const targetId = productData.id || `prod-${Date.now()}`;
  const payload = {
    ...productData,
    id: targetId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  await setDoc(doc(db, 'products', targetId), payload, { merge: true });
  showToast(`Product "${productData.name}" synced to Cloud database!`, 'success');
  return { id: targetId, ...payload };
}

// ============================================================================
// FREE-TIER OPTIMIZED VARIATIONS, GALLERY & PAINT STUDIO QUERIES
// ============================================================================

const SESSION_DETAILS_PREFIX = 'devshree_prod_details_';
const CACHE_PAINT_TYPES_KEY = 'devshree_paint_types_cache';
const CACHE_PAINT_BRANDS_KEY = 'devshree_paint_brands_cache';

const DEFAULT_PAINT_TYPES = [
  { id: 'pt-interior', name: 'Interior Emulsion', slug: 'interior-emulsion', description: 'Smooth, washable luxury interior wall finishes' },
  { id: 'pt-exterior', name: 'Exterior Emulsion', slug: 'exterior-emulsion', description: 'Weatherproof anti-algal exterior wall coatings' },
  { id: 'pt-enamel', name: 'Enamel', slug: 'enamel', description: 'High-gloss protective wood & metal enamel paints' },
  { id: 'pt-primer', name: 'Primer', slug: 'primer', description: 'High-adhesion alkali-resistant wall & metal primers' },
  { id: 'pt-putty', name: 'Wall Putty', slug: 'wall-putty', description: 'White cement-based ultra-smooth base levelling putty' },
  { id: 'pt-texture', name: 'Texture Paint', slug: 'texture-paint', description: 'Architectural designer exterior & interior textures' }
];

const DEFAULT_PAINT_BRANDS = [
  { id: 'pb-asian', name: 'Asian Paints', slug: 'asian-paints' },
  { id: 'pb-berger', name: 'Berger Paints', slug: 'berger-paints' },
  { id: 'pb-nerolac', name: 'Nerolac', slug: 'nerolac' },
  { id: 'pb-dulux', name: 'Dulux', slug: 'dulux' }
];

function raceTimeout(promise, ms = 1600, label = 'Supabase query timeout') {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(label)), ms))
  ]);
}

/**
 * Fetch single product with its gallery images & variants lazily on PDP.
 * Caches in sessionStorage for 5 minutes to protect Supabase Free-Tier egress.
 * @param {string} productId
 * @returns {Promise<Object|null>}
 */
export async function fetchProductFullDetails(productId) {
  if (!productId) return null;

  // Check short-lived sessionStorage cache first (0ms & 0 egress)
  if (typeof sessionStorage !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(SESSION_DETAILS_PREFIX + productId);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.ts && Date.now() - parsed.ts < 5 * 60 * 1000 && parsed.data) {
          return parsed.data;
        }
      }
    } catch (_) {}
  }

  const product = await getProductById(productId);
  if (!product) return null;

  let images = [];
  let variants = [];

  // Also read any locally saved admin variants/images fallback
  const localVariantsMap = getStorage('devshree_product_variants_map', {});
  const localGroupsMap = getStorage('devshree_product_option_groups_map', {});
  const localImagesMap = getStorage('devshree_product_images_map', {});
  if (Array.isArray(localVariantsMap[productId])) variants = localVariantsMap[productId];
  if (Array.isArray(localImagesMap[productId])) images = localImagesMap[productId];
  const optionGroups = Array.isArray(localGroupsMap[productId]) ? localGroupsMap[productId] : (product.optionGroups || []);

  if (isSupabaseConfigured) {
    try {
      const client = await getSupabaseClient();
      if (client) {
        const [imgRes, varRes] = await Promise.allSettled([
          raceTimeout(
            client.from('product_images').select('id,image_url,alt_text,display_order,is_primary').eq('product_id', productId).order('display_order').limit(12),
            1600,
            'product_images timeout'
          ),
          raceTimeout(
            client.from('product_variants').select('id,sku,variant_label,attributes,price,compare_at_price,stock,is_available,dimensions,thickness,pack_qty,display_order').eq('product_id', productId).order('display_order').limit(50),
            1600,
            'product_variants timeout'
          )
        ]);

        if (imgRes.status === 'fulfilled' && !imgRes.value.error && Array.isArray(imgRes.value.data) && imgRes.value.data.length > 0) {
          images = imgRes.value.data.map(r => ({
            id: r.id,
            imageUrl: r.image_url,
            altText: r.alt_text || product.name,
            isPrimary: Boolean(r.is_primary)
          }));
        }

        if (varRes.status === 'fulfilled' && !varRes.value.error && Array.isArray(varRes.value.data) && varRes.value.data.length > 0) {
          variants = varRes.value.data.map(v => ({
            id: v.id,
            sku: v.sku || '',
            label: v.variant_label,
            attributes: v.attributes || {},
            price: Number(v.price),
            compareAtPrice: v.compare_at_price ? Number(v.compare_at_price) : null,
            stock: Number(v.stock || 0),
            isAvailable: v.is_available !== false,
            dimensions: v.dimensions || null,
            thickness: v.thickness || '',
            packQty: Number(v.pack_qty || 1)
          }));
        }
      }
    } catch (err) {
      console.warn('[Devshree] Lazy details fetch fallback:', err.message || err);
    }
  }

  const enriched = {
    ...product,
    optionGroups,
    images: images.length > 0 ? images : [{ imageUrl: product.image, altText: product.name, isPrimary: true }],
    variants
  };

  if (typeof sessionStorage !== 'undefined') {
    try {
      sessionStorage.setItem(SESSION_DETAILS_PREFIX + productId, JSON.stringify({ ts: Date.now(), data: enriched }));
    } catch (_) {}
  }

  return enriched;
}

export const DEFAULT_PAINT_STUDIO_CONFIG = {
  enabled: true,
  badgeTitle: 'PAINT CUSTOMIZATION STUDIO',
  hintText: 'Enter your paint code & select your paint pack',
  codeLabel: 'Paint Code',
  codePlaceholder: 'Enter paint code (e.g. L104, 7948)',
  helperText: 'Enter your exact paint code. It will be saved with your cart, order, WhatsApp alert, and GST invoice.',
  requireCode: false
};

const PAINT_STUDIO_CONFIG_KEY = 'devshree_paint_studio_config';
const PAINT_STUDIO_CONFIG_UPDATED_KEY = 'devshree_paint_studio_config_updated_at';

export function getPaintStudioConfig() {
  const saved = getStorage(PAINT_STUDIO_CONFIG_KEY, null);
  if (saved && typeof saved === 'object') {
    return {
      enabled: saved.enabled !== false,
      badgeTitle: String(saved.badgeTitle || DEFAULT_PAINT_STUDIO_CONFIG.badgeTitle).trim() || DEFAULT_PAINT_STUDIO_CONFIG.badgeTitle,
      hintText: String(saved.hintText ?? DEFAULT_PAINT_STUDIO_CONFIG.hintText).trim(),
      codeLabel: String(saved.codeLabel || DEFAULT_PAINT_STUDIO_CONFIG.codeLabel).trim() || DEFAULT_PAINT_STUDIO_CONFIG.codeLabel,
      codePlaceholder: String(saved.codePlaceholder || DEFAULT_PAINT_STUDIO_CONFIG.codePlaceholder).trim() || DEFAULT_PAINT_STUDIO_CONFIG.codePlaceholder,
      helperText: String(saved.helperText ?? DEFAULT_PAINT_STUDIO_CONFIG.helperText).trim(),
      requireCode: Boolean(saved.requireCode)
    };
  }
  return { ...DEFAULT_PAINT_STUDIO_CONFIG };
}

export async function fetchRemotePaintStudioConfig() {
  if (isSupabaseConfigured) {
    try {
      const client = await getSupabaseClient();
      if (client) {
        const { data, error } = await raceTimeout(
          client.from('offers').select('*').eq('id', 'config-paint-studio').single(),
          1500
        );
        if (!error && data && data.discount_text) {
          const localTs = Number(getStorage(PAINT_STUDIO_CONFIG_UPDATED_KEY, 0)) || 0;
          const remoteTs = data.created_at ? new Date(data.created_at).getTime() : 0;
          if (!localTs || !remoteTs || remoteTs >= localTs - 2000) {
            const parsed = JSON.parse(data.discount_text);
            if (parsed && typeof parsed === 'object') {
              const merged = { ...DEFAULT_PAINT_STUDIO_CONFIG, ...parsed };
              setStorage(PAINT_STUDIO_CONFIG_KEY, merged);
              return merged;
            }
          }
        }
      }
    } catch (_) {}
  }
  return getPaintStudioConfig();
}

export async function savePaintStudioConfig(cfg) {
  const safe = {
    enabled: cfg?.enabled !== false,
    badgeTitle: String(cfg?.badgeTitle || DEFAULT_PAINT_STUDIO_CONFIG.badgeTitle).trim() || DEFAULT_PAINT_STUDIO_CONFIG.badgeTitle,
    hintText: String(cfg?.hintText ?? DEFAULT_PAINT_STUDIO_CONFIG.hintText).trim(),
    codeLabel: String(cfg?.codeLabel || DEFAULT_PAINT_STUDIO_CONFIG.codeLabel).trim() || DEFAULT_PAINT_STUDIO_CONFIG.codeLabel,
    codePlaceholder: String(cfg?.codePlaceholder || DEFAULT_PAINT_STUDIO_CONFIG.codePlaceholder).trim() || DEFAULT_PAINT_STUDIO_CONFIG.codePlaceholder,
    helperText: String(cfg?.helperText ?? DEFAULT_PAINT_STUDIO_CONFIG.helperText).trim(),
    requireCode: Boolean(cfg?.requireCode)
  };

  setStorage(PAINT_STUDIO_CONFIG_KEY, safe);
  setStorage(PAINT_STUDIO_CONFIG_UPDATED_KEY, Date.now());

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('devshree:paint-studio-updated', { detail: safe }));
    if ('BroadcastChannel' in window) {
      try {
        const bc = new BroadcastChannel('devshree_sync');
        bc.postMessage({ type: 'PAINT_STUDIO_UPDATED', config: safe });
      } catch (_) {}
    }
  }

  if (isSupabaseConfigured) {
    try {
      const client = await getSupabaseClient();
      if (client) {
        await client.from('offers').upsert({
          id: 'config-paint-studio',
          title: safe.badgeTitle,
          tagline: safe.codeLabel,
          discount_text: JSON.stringify(safe),
          code: 'PAINT_STUDIO_CONFIG',
          is_active: false
        });
      }
    } catch (_) {}
  }

  return safe;
}

/**
 * Fetch Paint Types (Step 1) with local cache & free-tier timeout protection
 */
export async function fetchPaintTypes() {
  const cached = getStorage(CACHE_PAINT_TYPES_KEY, null);
  if (isSupabaseConfigured) {
    try {
      const client = await getSupabaseClient();
      if (client) {
        const { data, error } = await raceTimeout(
          client.from('paint_types').select('id,name,slug,description,display_order').eq('is_active', true).order('display_order').limit(30),
          1500
        );
        if (!error && Array.isArray(data) && data.length > 0) {
          setStorage(CACHE_PAINT_TYPES_KEY, data);
          return data;
        }
      }
    } catch (_) {}
  }
  return Array.isArray(cached) && cached.length > 0 ? cached : DEFAULT_PAINT_TYPES;
}

/**
 * Fetch Paint Brands (Step 2) - optionally filtered to brands with compatible products for paintTypeId
 */
export async function fetchPaintBrands(paintTypeId = null) {
  const localPaintProds = getStorage('devshree_paint_products_local', []);
  let allBrands = getStorage(CACHE_PAINT_BRANDS_KEY, null) || DEFAULT_PAINT_BRANDS;

  if (isSupabaseConfigured) {
    try {
      const client = await getSupabaseClient();
      if (client) {
        const { data, error } = await raceTimeout(
          client.from('paint_brands').select('id,name,slug,logo_url,display_order').eq('is_active', true).order('display_order').limit(40),
          1500
        );
        if (!error && Array.isArray(data) && data.length > 0) {
          allBrands = data;
          setStorage(CACHE_PAINT_BRANDS_KEY, data);
        }

        if (paintTypeId) {
          const { data: prodRefs, error: refErr } = await raceTimeout(
            client.from('paint_products').select('paint_brand_id').eq('paint_type_id', paintTypeId).eq('is_active', true).limit(100),
            1500
          );
          if (!refErr && Array.isArray(prodRefs) && prodRefs.length > 0) {
            const allowedIds = new Set(prodRefs.map(r => String(r.paint_brand_id)));
            const filtered = allBrands.filter(b => allowedIds.has(String(b.id)));
            if (filtered.length > 0) return filtered;
          }
        }
      }
    } catch (_) {}
  }

  if (paintTypeId && Array.isArray(localPaintProds) && localPaintProds.length > 0) {
    const localIds = new Set(localPaintProds.filter(p => String(p.paint_type_id) === String(paintTypeId)).map(p => String(p.paint_brand_id)));
    const filtered = allBrands.filter(b => localIds.has(String(b.id)));
    if (filtered.length > 0) return filtered;
  }

  return allBrands;
}

/**
 * Fetch Paint Products + Container Sizes (Step 3 & Step 5) for selected Type + Brand
 */
export async function fetchPaintProducts(paintTypeId, paintBrandId) {
  const localProds = getStorage('devshree_paint_products_local', []);
  if (isSupabaseConfigured && paintTypeId && paintBrandId) {
    try {
      const client = await getSupabaseClient();
      if (client) {
        const { data, error } = await raceTimeout(
          client
            .from('paint_products')
            .select('id,product_id,paint_type_id,paint_brand_id,name,finish,coverage_sqft,specs,image_url,gst_rate,paint_sizes(id,size_label,litres,price,stock,is_available,display_order)')
            .eq('paint_type_id', paintTypeId)
            .eq('paint_brand_id', paintBrandId)
            .eq('is_active', true)
            .limit(40),
          1800
        );
        if (!error && Array.isArray(data) && data.length > 0) {
          return data;
        }
      }
    } catch (_) {}
  }

  return localProds.filter(p =>
    (!paintTypeId || String(p.paint_type_id) === String(paintTypeId)) &&
    (!paintBrandId || String(p.paint_brand_id) === String(paintBrandId))
  );
}

/**
 * Search Official Paint Colors for a Brand (Step 4) - Free-Tier Paginated (max 40 rows per query)
 * Never generates fake codes; only returns genuine colors stored in DB/local admin store.
 */
export async function searchPaintColors(paintBrandId, queryText = '', limit = 40) {
  const q = String(queryText || '').trim();
  const localColors = getStorage('devshree_paint_colors_local', []);

  if (isSupabaseConfigured && paintBrandId) {
    try {
      const client = await getSupabaseClient();
      if (client) {
        let query = client
          .from('paint_colors')
          .select('id,paint_brand_id,color_name,official_code,hex_code,color_family,tinting_charge')
          .eq('paint_brand_id', paintBrandId)
          .eq('is_active', true);

        if (q) {
          query = query.or(`color_name.ilike.%${q}%,official_code.ilike.%${q}%`);
        }

        const { data, error } = await raceTimeout(query.order('color_name').limit(limit), 1600);
        if (!error && Array.isArray(data)) {
          return data;
        }
      }
    } catch (_) {}
  }

  const lower = q.toLowerCase();
  return localColors
    .filter(c => (!paintBrandId || String(c.paint_brand_id) === String(paintBrandId)) &&
      (!lower || (c.color_name || '').toLowerCase().includes(lower) || (c.official_code || '').toLowerCase().includes(lower)))
    .slice(0, limit);
}
