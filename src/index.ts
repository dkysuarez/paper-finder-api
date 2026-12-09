import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { normalizeArxivId, normalizeDoi } from './ids';
import { cacheTtlSeconds, lookup } from './lookup';
import type { Env, LookupResponse } from './types';

const CACHE_VERSION = 'v1';

const app = new Hono<{ Bindings: Env }>();

app.use('*', cors({ origin: '*', allowMethods: ['GET', 'OPTIONS'] }));

app.get('/health', (c) => c.json({ ok: true, cache: Boolean(c.env.CACHE) }));

/**
 * GET /lookup?doi=10.xxxx/yyy
 * GET /lookup?arxiv=2301.00001
 * Devuelve todas las versiones legales encontradas, ordenadas de mejor a peor.
 */
app.get('/lookup', async (c) => {
  const rawDoi = c.req.query('doi');
  const rawArxiv = c.req.query('arxiv');
  const doi = normalizeDoi(rawDoi);
  const arxivId = normalizeArxivId(rawArxiv);

  if (!doi && !arxivId) {
    const message = rawDoi || rawArxiv ? 'El identificador no es válido' : 'Falta el parámetro doi o arxiv';
    return c.json({ error: message }, 400);
  }

  const cacheKey = `${CACHE_VERSION}:${arxivId ? `arxiv:${arxivId}` : `doi:${doi}`}`;
  const cache = c.env.CACHE;

  if (cache) {
    const hit = await cache.get<LookupResponse>(cacheKey, 'json').catch(() => null);
    if (hit) return c.json({ ...hit, cached: true });
  }

  const response = await lookup({ doi, arxivId }, c.env);

  if (cache) {
    c.executionCtx.waitUntil(
      cache.put(cacheKey, JSON.stringify(response), { expirationTtl: cacheTtlSeconds(response) }).catch(() => {}),
    );
  }

  return c.json(response);
});

export default app;
