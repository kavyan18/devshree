/**
 * Protected Endpoint: POST /api/cache/invalidate
 * Purges public catalog/category cache keys when admin updates products, prices, or inventory.
 * Requires server-side CACHE_INVALIDATION_SECRET header (x-cache-secret).
 */
import crypto from 'crypto';
import { invalidateCachePrefix, getCacheStats } from '../_lib/cache.js';
import { withErrorHandler } from '../_lib/error-handler.js';
import { withRateLimit } from '../_lib/rate-limiter.js';

const ALLOWED_PREFIXES = new Set(['products:', 'categories:', 'brands:', 'catalogs:']);

function timingSafeEquals(a, b) {
  const bufA = Buffer.from(String(a || ''));
  const bufB = Buffer.from(String(b || ''));
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const configuredSecret = process.env.CACHE_INVALIDATION_SECRET || '';
  if (!configuredSecret) {
    return res.status(503).json({
      success: false,
      error: 'Cache invalidation secret is not configured on this server.'
    });
  }

  const provided = req.headers['x-cache-secret'] || '';
  if (!timingSafeEquals(provided, configuredSecret)) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }

  const requested = Array.isArray(req.body?.prefixes) ? req.body.prefixes : ['products:', 'categories:'];
  const validPrefixes = requested.filter(p => ALLOWED_PREFIXES.has(String(p)));
  if (validPrefixes.length === 0) {
    return res.status(400).json({ success: false, error: 'No valid cache prefixes supplied.' });
  }

  const results = {};
  for (const prefix of validPrefixes) {
    results[prefix] = await invalidateCachePrefix(prefix);
  }

  return res.status(200).json({
    success: true,
    invalidated: results,
    stats: getCacheStats()
  });
}

export default withErrorHandler(withRateLimit(handler, 'strict'), '/api/cache/invalidate');
