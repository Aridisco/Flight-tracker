# Proxy radar e gate

Worker Cloudflare gratuito che inoltra `GET /?callsign=TAR719` ad adsb.lol aggiungendo CORS.

```bash
cd worker
npx wrangler login
npx wrangler deploy
```

Il comando stampa un URL tipo `https://flight-radar-proxy.<tuo-nome>.workers.dev`.
Incollalo in `RADAR_URL` all'inizio dello script di `index.html`.

## Gate e ritardo automatici

Il Worker usa Aviationstack per `GET /gate?flight=FR7283&date=AAAA-MM-GG&origin=TRN&to=MAD`.
Salva la chiave come segreto di Cloudflare e pubblica il Worker.

```bash
npx wrangler secret put AVIATIONSTACK_API_KEY
npx wrangler deploy
```

La stessa risposta contiene il campo `gate` e il campo `delay`, il ritardo di partenza in minuti.
Un valore `null` indica un dato non disponibile.
Il tabellone verifica entrambi i dati ogni 15 minuti vicino alla partenza e dà precedenza ai valori manuali.
Il Worker conserva la risposta per 15 minuti nella cache Cloudflare, per volo, data e tratta.
