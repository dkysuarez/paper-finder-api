import { fetchJson, TimeoutError } from './http';
import { normalizeDoi } from './ids';
import type { Env, HostType, SourceName, SourceResult, Version, VersionType } from './types';

const FALLBACK_EMAIL = 'dkysuarez1@gmail.com';

function contactEmail(env: Env): string {
  return env.CONTACT_EMAIL || FALLBACK_EMAIL;
}

function toVersionType(raw: unknown): VersionType {
  switch (raw) {
    case 'publishedVersion':
    case 'acceptedVersion':
    case 'submittedVersion':
      return raw;
    default:
      return 'unknown';
  }
}

/** Crea una Version si hay al menos un enlace utilizable. */
export function makeVersion(
  source: SourceName,
  fields: {
    pdfUrl?: string | null;
    landingUrl?: string | null;
    versionType?: VersionType;
    license?: string | null;
    hostType?: HostType;
    host?: string | null;
  },
): Version | null {
  const pdfUrl = fields.pdfUrl || null;
  const landingUrl = fields.landingUrl || null;
  const url = pdfUrl ?? landingUrl;
  if (!url) return null;
  return {
    url,
    pdfUrl,
    landingUrl,
    versionType: fields.versionType ?? 'unknown',
    license: fields.license || null,
    hostType: fields.hostType ?? 'unknown',
    host: fields.host || null,
    sources: [source],
  };
}

function result(versions: (Version | null)[]): SourceResult {
  const clean = versions.filter((v): v is Version => v !== null);
  return { status: clean.length > 0 ? 'found' : 'not_found', versions: clean };
}

/** Ejecuta una fuente y traduce sus excepciones a un estado. */
export async function runSource(fn: () => Promise<SourceResult>): Promise<SourceResult> {
  try {
    return await fn();
  } catch (err) {
    return { status: err instanceof TimeoutError ? 'timeout' : 'error', versions: [] };
  }
}

// ---------------------------------------------------------------- Unpaywall

export async function checkUnpaywall(doi: string, env: Env): Promise<SourceResult> {
  const data: any = await fetchJson(
    `https://api.unpaywall.org/v2/${encodeURIComponent(doi)}?email=${encodeURIComponent(contactEmail(env))}`,
  );
  if (!data?.is_oa) return result([]);
  const locations: any[] = data.oa_locations ?? [];
  return result(
    locations.map((loc) =>
      makeVersion('unpaywall', {
        pdfUrl: loc.url_for_pdf,
        landingUrl: loc.url_for_landing_page ?? loc.url,
        versionType: toVersionType(loc.version),
        license: loc.license,
        hostType: loc.host_type === 'publisher' ? 'publisher' : loc.host_type === 'repository' ? 'repository' : 'unknown',
        host: loc.repository_institution ?? (loc.host_type === 'publisher' ? data.publisher : null),
      }),
    ),
  );
}

// ----------------------------------------------------------------- OpenAlex

export async function checkOpenAlex(doi: string, env: Env): Promise<SourceResult> {
  const params = new URLSearchParams({ mailto: contactEmail(env) });
  if (env.OPENALEX_API_KEY) params.set('api_key', env.OPENALEX_API_KEY);
  const data: any = await fetchJson(
    `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}?${params}`,
  );
  if (!data) return result([]);
  const locations: any[] = (data.locations ?? []).filter((loc: any) => loc?.is_oa);
  return result(
    locations.map((loc) =>
      makeVersion('openalex', {
        pdfUrl: loc.pdf_url,
        landingUrl: loc.landing_page_url,
        versionType: toVersionType(loc.version),
        license: loc.license,
        hostType: loc.source?.type === 'repository' ? 'repository' : loc.source?.type === 'journal' ? 'publisher' : 'unknown',
        host: loc.source?.display_name,
      }),
    ),
  );
}

// --------------------------------------------------------------------- CORE

export async function checkCore(doi: string, env: Env): Promise<SourceResult> {
  if (!env.CORE_API_KEY) return { status: 'skipped', versions: [] };
  const query = encodeURIComponent(`doi:"${doi}"`);
  const data: any = await fetchJson(`https://api.core.ac.uk/v3/search/works?q=${query}&limit=5`, {
    headers: { Authorization: `Bearer ${env.CORE_API_KEY}` },
  });
  // La búsqueda de CORE es aproximada: solo se aceptan resultados cuyo DOI coincide.
  const matches: any[] = (data?.results ?? []).filter((r: any) => normalizeDoi(r?.doi) === doi);
  return result(
    matches.map((r) =>
      makeVersion('core', {
        pdfUrl: r.downloadUrl,
        landingUrl: r.sourceFulltextUrls?.[0] ?? (r.id ? `https://core.ac.uk/works/${r.id}` : null),
        hostType: 'repository',
        host: r.dataProviders?.[0]?.name ?? 'CORE',
      }),
    ),
  );
}

// --------------------------------------------------------- Semantic Scholar

function s2Headers(env: Env): HeadersInit {
  return env.S2_API_KEY ? { 'x-api-key': env.S2_API_KEY } : {};
}

function s2Version(data: any): Version | null {
  const pdf = data?.openAccessPdf;
  if (!pdf?.url) return null;
  return makeVersion('semanticscholar', {
    pdfUrl: pdf.url,
    license: pdf.license,
    host: 'Semantic Scholar',
  });
}

export async function checkSemanticScholar(doi: string, env: Env): Promise<SourceResult> {
  const data: any = await fetchJson(
    `https://api.semanticscholar.org/graph/v1/paper/DOI:${encodeURIComponent(doi)}?fields=openAccessPdf`,
    { headers: s2Headers(env) },
  );
  return result([s2Version(data)]);
}

/** Busca un preprint de arXiv en Semantic Scholar para saber si tiene DOI publicado. */
export async function resolveArxivDoi(arxivId: string, env: Env): Promise<string | null> {
  const data: any = await fetchJson(
    `https://api.semanticscholar.org/graph/v1/paper/ARXIV:${encodeURIComponent(arxivId)}?fields=externalIds`,
    { headers: s2Headers(env) },
  );
  const doi = normalizeDoi(data?.externalIds?.DOI);
  // El DOI genérico de arXiv (10.48550/...) no apunta a una versión publicada.
  return doi && !doi.startsWith('10.48550/') ? doi : null;
}

// ---------------------------------------------------------------------- PMC

export async function checkPmc(doi: string, env: Env): Promise<SourceResult> {
  const params = new URLSearchParams({
    ids: doi,
    format: 'json',
    tool: 'paper-finder',
    email: contactEmail(env),
  });
  const data: any = await fetchJson(`https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/?${params}`);
  const record = data?.records?.[0];
  if (!record?.pmcid || record.status === 'error') return result([]);

  // Artículos bajo embargo: tienen PMCID pero aún no son públicos.
  const release = record['release-date'];
  if (release && release !== 'live' && new Date(release).getTime() > Date.now()) return result([]);

  return result([
    makeVersion('pmc', {
      landingUrl: `https://pmc.ncbi.nlm.nih.gov/articles/${record.pmcid}/`,
      // Si tiene MID (NIHMS, etc.) es un manuscrito de autor depositado por mandato.
      versionType: record.mid ? 'acceptedVersion' : 'publishedVersion',
      hostType: 'repository',
      host: 'PubMed Central',
    }),
  ]);
}

// -------------------------------------------------------------------- arXiv

export function arxivVersion(arxivId: string): Version {
  return makeVersion('arxiv', {
    pdfUrl: `https://arxiv.org/pdf/${arxivId}`,
    landingUrl: `https://arxiv.org/abs/${arxivId}`,
    versionType: 'submittedVersion',
    hostType: 'repository',
    host: 'arXiv',
  })!;
}
