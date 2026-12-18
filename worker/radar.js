// Proxy radar per Flight-tracker: inoltra la ricerca per callsign ad adsb.lol e aggiunge CORS.
// Uso: GET /?callsign=TAR719  ->  JSON di adsb.lol ({ac:[...]}).
const UPSTREAM = 'https://api.adsb.lol/v2/callsign/';
const GATE_UPSTREAM = 'https://api.aviationstack.com/v1/flights';
const GATE_CACHE_SECONDS = 15 * 60;
// Origini ammesse: il sito su GitHub Pages, i test in locale e il file aperto dal Finder ("null").
const ALLOWED = ['https://aridisco.github.io', 'null'];
const allowed = o => ALLOWED.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);

function gateError(status, code) {
  if (status === 429 || ['usage_limit_reached', 'rate_limit_reached'].includes(code)) return 'gate_quota';
  if (status === 401 || ['missing_access_key', 'invalid_access_key', 'inactive_user'].includes(code)) return 'gate_key_rejected';
  if (status === 403 || ['https_access_restricted', 'function_access_restricted'].includes(code)) return 'gate_access_denied';
  return 'gate_upstream';
}

async function findGate({ origin: workerOrigin, searchParams }, env, json) {
  const flight = (searchParams.get('flight') || '').trim().toUpperCase();
  const date = searchParams.get('date') || '';
  const origin = (searchParams.get('origin') || '').toUpperCase();
  const to = (searchParams.get('to') || '').toUpperCase();
  const day = Date.parse(date);
  const today = Date.parse(new Date().toISOString().slice(0, 10));
  if (!/^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/.test(flight) ||
      !/^[A-Z]{3,4}$/.test(origin) || !/^[A-Z]{3,4}$/.test(to) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(day) ||
      new Date(day).toISOString().slice(0, 10) !== date || Math.abs(day - today) > 86400000) {
    return json({ error: 'flight' }, 400);
  }
  const apiKey = env?.AVIATIONSTACK_API_KEY?.trim();
  if (!apiKey) return json({ error: 'gate_not_configured' }, 503);

  const headers = { 'Cache-Control': 'public, max-age=' + GATE_CACHE_SECONDS };
  const cache = caches.default;
  const cacheKey = new Request(workerOrigin + '/gate?' + new URLSearchParams({ flight, date, origin, to, v: '2' }));
  try {
    const cached = await cache.match(cacheKey).catch(() => undefined);
    if (cached) return json(await cached.json(), 200, headers);

    const url = new URL(GATE_UPSTREAM);
    url.searchParams.set('access_key', apiKey);
    url.searchParams.set(flight.match(/^[A-Z]{3}\d/) ? 'flight_icao' : 'flight_iata', flight);
    if (origin.length === 3) url.searchParams.set('dep_iata', origin);
    if (to.length === 3) url.searchParams.set('arr_iata', to);
    url.searchParams.set('limit', '10');
    const r = await fetch(url, { headers: { Accept: 'application/json' }, redirect: 'manual' });
    const payload = await r.json().catch(() => null);
    if (!r.ok || !Array.isArray(payload?.data)) {
      return json({ error: gateError(r.status, payload?.error?.code), upstream_status: r.status }, 502);
    }
    const codeMatches = (airport, code) => airport?.iata === code || airport?.icao === code;
    const matches = payload.data.filter(f => f?.flight_date === date && codeMatches(f.departure, origin) && codeMatches(f.arrival, to));
    const departure = matches.length === 1 ? matches[0].departure : null;
    const gate = String(departure?.gate ?? '').trim().toUpperCase();
    const delay = departure?.delay;
    const result = {
      gate: /^[A-Z0-9-]{1,8}$/.test(gate) ? gate : null,
      delay: Number.isSafeInteger(delay) && delay >= 0 ? delay : null,
    };
    await cache.put(cacheKey, Response.json(result, { headers })).catch(() => {});
    return json(result, 200, headers);
  } catch {
    return json({ error: 'gate_connection' }, 502);
  }
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const cors = allowed(origin) ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' } : {};
    const json = (body, status = 200, extra = {}) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors, ...extra } });

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '600' } });
    if (req.method !== 'GET') return json({ error: 'method' }, 405);
    if (origin && !allowed(origin)) return json({ error: 'origin' }, 403);

    const url = new URL(req.url);
    if (url.pathname === '/gate') return findGate(url, env, json);
    const cs = (url.searchParams.get('callsign') || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{3,8}$/.test(cs)) return json({ error: 'callsign' }, 400);

    try {
      // cache di 15 s sul bordo: molti client sullo stesso volo non moltiplicano le richieste a monte
      const r = await fetch(UPSTREAM + cs, { cf: { cacheTtl: 15, cacheEverything: true } });
      if (!r.ok) return json({ error: 'upstream', status: r.status }, 502);
      return json(await r.json(), 200, { 'Cache-Control': 'public, max-age=15' });
    } catch (e) {
      return json({ error: 'upstream' }, 502);
    }
  }
};
