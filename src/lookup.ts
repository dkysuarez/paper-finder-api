import { dedupeVersions, rankVersions } from './merge';
import {
  arxivVersion,
  checkCore,
  checkOpenAlex,
  checkPmc,
  checkSemanticScholar,
  checkUnpaywall,
  resolveArxivDoi,
  runSource,
} from './sources';
import type { Env, LookupResponse, SourceName, SourceResult, SourceStatus, Version } from './types';

const DOI_SOURCES: Record<Exclude<SourceName, 'arxiv'>, (doi: string, env: Env) => Promise<SourceResult>> = {
  unpaywall: checkUnpaywall,
  openalex: checkOpenAlex,
  core: checkCore,
  semanticscholar: checkSemanticScholar,
  pmc: checkPmc,
};

/** Consulta todas las fuentes en paralelo y devuelve todas las versiones encontradas. */
export async function lookup(
  input: { doi: string | null; arxivId: string | null },
  env: Env,
): Promise<LookupResponse> {
  const statuses: Partial<Record<SourceName, SourceStatus>> = {};
  const versions: Version[] = [];
  let doi = input.doi;

  if (input.arxivId) {
    versions.push(arxivVersion(input.arxivId));
    statuses.arxiv = 'found';
    // Si el preprint ya se publicó, buscamos también la versión publicada.
    if (!doi) doi = await resolveArxivDoi(input.arxivId, env).catch(() => null);
  }

  if (doi) {
    const names = Object.keys(DOI_SOURCES) as (keyof typeof DOI_SOURCES)[];
    const results = await Promise.all(names.map((name) => runSource(() => DOI_SOURCES[name](doi!, env))));
    names.forEach((name, i) => {
      statuses[name] = results[i].status;
      versions.push(...results[i].versions);
    });
  }

  const ranked = rankVersions(dedupeVersions(versions));
  const best = ranked[0] ?? null;
  return {
    doi,
    arxivId: input.arxivId,
    found: best !== null,
    best,
    versions: ranked,
    sources: statuses,
    cached: false,
    url: best?.url ?? null,
    source: best?.sources[0] ?? null,
  };
}

/** Cuánto guardar en caché: corto si alguna fuente falló, para reintentar pronto. */
export function cacheTtlSeconds(res: LookupResponse): number {
  const hadFailures = Object.values(res.sources).some((s) => s === 'error' || s === 'timeout');
  if (hadFailures) return 60 * 60; // 1 h
  return res.found ? 7 * 24 * 60 * 60 : 24 * 60 * 60; // 7 días / 1 día
}
