// Contatore in memoria: ferma le raffiche sulla stessa istanza del server.
// I limiti che devono reggere tra istanze diverse si calcolano sul foglio Google.
const hits = new Map();

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

export function allow(key, max, windowMs) {
  const now = Date.now();
  if (hits.size > 5000) hits.clear();
  const recent = (hits.get(key) || []).filter(time => now - time < windowMs);
  const allowed = recent.length < max;
  if (allowed) recent.push(now);
  hits.set(key, recent);
  return allowed;
}

// Su Vercel l'intestazione è riscritta dalla piattaforma, il visitatore non può falsarla.
export function clientIp(req) {
  return String(req.headers?.['x-forwarded-for'] || req.headers?.['x-real-ip'] || '')
    .split(',')[0]
    .trim() || 'sconosciuto';
}
