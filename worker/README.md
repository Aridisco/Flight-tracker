# Proxy radar

Worker Cloudflare gratuito che inoltra `GET /?callsign=TAR719` ad adsb.lol aggiungendo CORS.

```bash
cd worker
npx wrangler login
npx wrangler deploy
```

Il comando stampa un URL tipo `https://flight-radar-proxy.<tuo-nome>.workers.dev`.
Incollalo in `RADAR_URL` all'inizio dello script di `index.html`.
