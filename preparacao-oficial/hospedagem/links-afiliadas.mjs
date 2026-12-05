// Planning module only. Never attach to an old site unless its host permits the transition.
const LEGACY_ORIGIN = 'https://itaenergyfit-bot.github.io';
const LEGACY_PATH = new Set([
  '/itaenergyfit-os/', '/itaenergyfit-os/index.html',
  '/itaenergyfit-os/loja-teste/', '/itaenergyfit-os/loja-teste/index.html'
]);
const CODE = /^[A-Z0-9_-]{3,24}$/;
const validInputCode = value => typeof value === 'string' && /^[A-Za-z0-9_-]{3,24}$/.test(value)
  && CODE.test(value.toUpperCase()) ? value.toUpperCase() : null;

function url(value) {
  if (typeof value !== 'string' || !value || value.length > 4096) throw new Error('URL de vitrine inválida.');
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.username || u.password || u.port) throw new Error('URL de vitrine inválida.');
  return u;
}

export function createAffiliateLinks(canonicalStore) {
  const target = url(canonicalStore);
  if ((target.hostname === 'github.io' || target.hostname.endsWith('.github.io')) ||
    !target.pathname.endsWith('/') || target.search || target.hash)
    throw new Error('Configure a nova vitrine HTTPS, sem parâmetros.');
  const previewPath = target.pathname;
  const exactTarget = value => value.origin === target.origin &&
    (value.pathname === previewPath || value.pathname === previewPath + 'index.html');

  // Absence and ambiguity are distinct: never roll back to a previous affiliate automatically.
  function readAffiliation(raw) {
    const values = raw.searchParams.getAll('ref');
    if (!values.length) return {status: 'ausente', code: null};
    const code = values.length === 1 ? validInputCode(values[0]) : null;
    return code ? {status: 'informado', code} : {status: 'invalido', code: null};
  }
  function make(code) {
    const normalized = validInputCode(code);
    if (!normalized) throw new Error('Código de afiliada inválido.');
    const next = new URL(target);
    next.searchParams.set('ref', normalized);
    return next.href;
  }
  function legacyDestination(source) {
    try {
      const prev = url(source);
      if (prev.origin !== LEGACY_ORIGIN || !LEGACY_PATH.has(prev.pathname)) return null;
      const r = readAffiliation(prev);
      if (r.status === 'invalido') return null;
      return r.status === 'informado' ? make(r.code) : target.href;
    } catch { return null; }
  }
  function readStore(source) {
    try {
      const current = url(source);
      return exactTarget(current) ? readAffiliation(current) : {status: 'invalido', code: null};
    } catch { return {status: 'invalido', code: null}; }
  }
  return Object.freeze({badge: make, legacyDestination, readStore});
}
