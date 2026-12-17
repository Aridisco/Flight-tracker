// Proxy radar per Flight-tracker: inoltra la ricerca per callsign ad adsb.lol e aggiunge CORS.
// Uso: GET /?callsign=TAR719  ->  JSON di adsb.lol ({ac:[...]}).
const UPSTREAM = 'https://api.adsb.lol/v2/callsign/';
// Origini ammesse: il sito su GitHub Pages, i test in locale e il file aperto dal Finder ("null").
const ALLOWED = ['https://aridisco.github.io', 'null'];
const allowed = o => ALLOWED.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin') || '';
    const cors = allowed(origin) ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' } : {};
    const json = (body, status = 200, extra = {}) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors, ...extra } });

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '600' } });
    if (req.method !== 'GET') return json({ error: 'method' }, 405);
    if (origin && !allowed(origin)) return json({ error: 'origin' }, 403);

    const cs = (new URL(req.url).searchParams.get('callsign') || '').trim().toUpperCase();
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
