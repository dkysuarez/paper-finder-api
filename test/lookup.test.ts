import { afterEach, describe, expect, it, vi } from 'vitest';
import { lookup } from '../src/lookup';
import { dedupeVersions, rankVersions } from '../src/merge';
import { makeVersion } from '../src/sources';
import type { Version } from '../src/types';

const DOI = '10.1000/test.1';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** Simula las APIs externas según la URL pedida. */
function mockApis(routes: Record<string, () => Response | Promise<Response>>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const key = Object.keys(routes).find((k) => url.includes(k));
      return key ? routes[key]() : json({}, 404);
    }),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('dedupeVersions / rankVersions', () => {
  it('une la misma copia reportada por dos fuentes y completa sus datos', () => {
    const a = makeVersion('unpaywall', {
      pdfUrl: 'https://www.repo.org/paper.pdf',
      versionType: 'acceptedVersion',
    })!;
    const b = makeVersion('semanticscholar', { pdfUrl: 'https://repo.org/paper.pdf', license: 'cc-by' })!;
    const merged = dedupeVersions([a, b]);
    expect(merged).toHaveLength(1);
    expect(merged[0].sources).toEqual(['unpaywall', 'semanticscholar']);
    expect(merged[0].versionType).toBe('acceptedVersion');
    expect(merged[0].license).toBe('cc-by');
  });

  it('prefiere la versión publicada con PDF', () => {
    const versions: Version[] = [
      makeVersion('arxiv', { pdfUrl: 'https://arxiv.org/pdf/1', versionType: 'submittedVersion' })!,
      makeVersion('openalex', { landingUrl: 'https://journal.org/a', versionType: 'publishedVersion' })!,
      makeVersion('unpaywall', { pdfUrl: 'https://journal.org/a.pdf', versionType: 'publishedVersion' })!,
    ];
    expect(rankVersions(versions)[0].url).toBe('https://journal.org/a.pdf');
  });
});

describe('lookup', () => {
  it('devuelve todas las versiones de varias fuentes y el estado de cada una', async () => {
    mockApis({
      'api.unpaywall.org': () =>
        json({
          is_oa: true,
          publisher: 'Editorial X',
          oa_locations: [
            {
              url_for_pdf: 'https://journal.org/a.pdf',
              url_for_landing_page: 'https://journal.org/a',
              version: 'publishedVersion',
              license: 'cc-by',
              host_type: 'publisher',
            },
            {
              url_for_pdf: 'https://repositorio.uh.cu/a.pdf',
              url_for_landing_page: 'https://repositorio.uh.cu/a',
              version: 'acceptedVersion',
              host_type: 'repository',
              repository_institution: 'Universidad de La Habana',
            },
          ],
        }),
      'api.openalex.org': () =>
        json({
          locations: [
            {
              is_oa: true,
              landing_page_url: 'https://journal.org/a',
              pdf_url: null,
              version: 'publishedVersion',
              source: { display_name: 'Revista X', type: 'journal' },
            },
            { is_oa: false, landing_page_url: 'https://paywall.org/a' },
          ],
        }),
      'api.semanticscholar.org': () => json({}, 429),
      'pmc.ncbi.nlm.nih.gov': () => json({ records: [{ doi: DOI }] }),
    });

    const res = await lookup({ doi: DOI, arxivId: null }, {});

    expect(res.found).toBe(true);
    expect(res.versions).toHaveLength(2);
    expect(res.best?.url).toBe('https://journal.org/a.pdf');
    expect(res.best?.sources.sort()).toEqual(['openalex', 'unpaywall']);
    expect(res.sources).toMatchObject({
      unpaywall: 'found',
      openalex: 'found',
      core: 'skipped',
      semanticscholar: 'error',
      pmc: 'not_found',
    });
    // Compatibilidad con la extensión v0
    expect(res.url).toBe(res.best?.url);
  });

  it('descarta resultados de CORE cuyo DOI no coincide', async () => {
    mockApis({
      'api.core.ac.uk': () =>
        json({ results: [{ doi: '10.9999/otro', downloadUrl: 'https://core.ac.uk/download/1.pdf' }] }),
    });
    const res = await lookup({ doi: DOI, arxivId: null }, { CORE_API_KEY: 'k' });
    expect(res.sources.core).toBe('not_found');
    expect(res.found).toBe(false);
  });

  it('para arXiv, incluye el preprint y busca la versión publicada', async () => {
    mockApis({
      'paper/ARXIV:': () => json({ externalIds: { DOI: '10.1000/PUBLICADO' } }),
      'api.unpaywall.org/v2/10.1000%2Fpublicado': () =>
        json({
          is_oa: true,
          oa_locations: [{ url_for_pdf: 'https://journal.org/p.pdf', version: 'publishedVersion', host_type: 'publisher' }],
        }),
    });
    const res = await lookup({ doi: null, arxivId: '2301.00001' }, {});
    expect(res.doi).toBe('10.1000/publicado');
    expect(res.versions.map((v) => v.host ?? v.url)).toContain('arXiv');
    expect(res.best?.versionType).toBe('publishedVersion');
  });

  it('marca timeout cuando una fuente no responde a tiempo', async () => {
    mockApis({
      'api.unpaywall.org': () => {
        const err = new Error('timeout');
        err.name = 'TimeoutError';
        throw err;
      },
    });
    const res = await lookup({ doi: DOI, arxivId: null }, {});
    expect(res.sources.unpaywall).toBe('timeout');
  });
});
