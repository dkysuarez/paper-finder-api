# paper-finder-api

Backend de [paper-finder](https://github.com/dkysuarez/paper-finder). Es un Cloudflare Worker (Hono) que, dado un DOI o un ID de arXiv, consulta varias fuentes de acceso abierto a la vez y devuelve **todas** las copias legales que encuentra, unidas y ordenadas.

## Fuentes

| Fuente | Qué aporta | Requiere |
|---|---|---|
| Unpaywall | Todas las ubicaciones OA, con tipo de versión y licencia | `CONTACT_EMAIL` |
| OpenAlex | Ubicaciones OA de revistas y repositorios | `CONTACT_EMAIL` (opcional `OPENALEX_API_KEY`) |
| CORE | Repositorios institucionales (se valida que el DOI coincida) | `CORE_API_KEY` (si falta, se omite) |
| Semantic Scholar | PDF abierto; también traduce arXiv → DOI publicado | opcional `S2_API_KEY` |
| PubMed Central | Copias en PMC (ignora artículos bajo embargo) | `CONTACT_EMAIL` |
| arXiv | El propio preprint | — |

Cada fuente tiene un timeout de 5 s. Si una falla o tarda, se marca como `error` o `timeout` y las demás siguen.

## API

```
GET /lookup?doi=10.1038/nature12373
GET /lookup?arxiv=2301.00001
GET /health
```

Respuesta (resumida):

```json
{
  "doi": "10.1038/nature12373",
  "arxivId": null,
  "found": true,
  "best": { "url": "...pdf", "versionType": "publishedVersion", "license": "cc-by", "host": "...", "sources": ["unpaywall", "openalex"] },
  "versions": [ /* todas, de mejor a peor */ ],
  "sources": { "unpaywall": "found", "openalex": "found", "core": "skipped", "semanticscholar": "timeout", "pmc": "not_found" },
  "cached": false
}
```

`versionType` es `publishedVersion`, `acceptedVersion`, `submittedVersion` o `unknown`. Las copias que varias fuentes reportan con el mismo PDF o página se unen en una sola, y sus datos se completan entre sí. El orden prioriza la versión publicada, luego el enlace directo al PDF, la licencia conocida y cuántas fuentes la confirman.

Para un ID de arXiv, además del preprint se busca si ya tiene DOI publicado y se consultan todas las fuentes con él.

## Desarrollo

```bash
npm install
npm run dev        # http://127.0.0.1:8787
npm test           # tests con las APIs simuladas
npm run typecheck
```

Secretos en local: crea `.dev.vars` con `CORE_API_KEY=...` (y opcionalmente `S2_API_KEY`, `OPENALEX_API_KEY`).

## Despliegue

```bash
npx wrangler secret put CORE_API_KEY
# Opcional, caché en KV:
npx wrangler kv namespace create CACHE   # y descomenta kv_namespaces en wrangler.jsonc con el id
npm run deploy
```

Con KV, las respuestas se guardan 7 días si se encontró algo, 1 día si no, y 1 hora si alguna fuente falló.
