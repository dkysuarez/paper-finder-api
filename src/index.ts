import { Hono } from 'hono';

type Bindings = {
  CORE_API_KEY: string;
};

const app = new Hono<{ Bindings: Bindings }>();

type LookupResult = {
  doi: string;
  found: boolean;
  url: string | null;
  source: string | null;
};

async function checkUnpaywall(doi: string): Promise<LookupResult | null> {
  const url = `https://api.unpaywall.org/v2/${encodeURIComponent(doi)}?email=dkysuarez1@gmail.com`;
  const response = await fetch(url);
  if (!response.ok) return null;

  const data: any = await response.json();
  if (data.is_oa === true) {
    return { doi, found: true, url: data.best_oa_location?.url ?? null, source: 'unpaywall' };
  }
  return null;
}

async function checkOpenAlex(doi: string): Promise<LookupResult | null> {
  const url = `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`;
  const response = await fetch(url);
  if (!response.ok) return null;

  const data: any = await response.json();
  if (data.open_access?.is_oa === true) {
    return {
      doi,
      found: true,
      url: data.open_access?.oa_url ?? data.best_oa_location?.pdf_url ?? null,
      source: 'openalex',
    };
  }
  return null;
}

async function checkCore(doi: string, apiKey: string): Promise<LookupResult | null> {
  const url = `https://api.core.ac.uk/v3/search/works?q=doi:"${encodeURIComponent(doi)}"`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
  if (!response.ok) return null;

  const data: any = await response.json();
  const firstResult = data.results?.[0];
  const pdfUrl = firstResult?.downloadUrl ?? firstResult?.sourceFulltextUrls?.[0];

  if (pdfUrl) {
    return { doi, found: true, url: pdfUrl, source: 'core' };
  }
  return null;
}

async function checkSemanticScholar(doi: string): Promise<LookupResult | null> {
  const url = `https://api.semanticscholar.org/graph/v1/paper/DOI:${encodeURIComponent(doi)}?fields=openAccessPdf`;
  const response = await fetch(url);
  if (!response.ok) return null;

  const data: any = await response.json();
  const pdfUrl = data?.openAccessPdf?.url;

  if (pdfUrl) {
    return { doi, found: true, url: pdfUrl, source: 'semanticscholar' };
  }
  return null;
}

async function checkPmc(doi: string): Promise<LookupResult | null> {
  const convertUrl = `https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/?ids=${encodeURIComponent(doi)}&format=json&tool=paper-finder&email=dkysuarez1@gmail.com`;
  const convertResponse = await fetch(convertUrl);
  if (!convertResponse.ok) return null;

  const convertData: any = await convertResponse.json();
  const pmcid = convertData.records?.[0]?.pmcid;

  if (!pmcid) return null;

  return {
    doi,
    found: true,
    url: `https://pmc.ncbi.nlm.nih.gov/articles/${pmcid}/`,
    source: 'pmc',
  };
}


app.get('/lookup', async (c) => {
  const doi = c.req.query('doi');

  if (!doi) {
    return c.json({ error: 'Falta el parámetro doi' }, 400);
  }

  const [unpaywallResult, openAlexResult, coreResult, semanticScholarResult, pmcResult] =
    await Promise.all([
      checkUnpaywall(doi).catch(() => null),
      checkOpenAlex(doi).catch(() => null),
      checkCore(doi, c.env.CORE_API_KEY).catch(() => null),
      checkSemanticScholar(doi).catch(() => null),
      checkPmc(doi).catch(() => null),
    ]);

  const found = unpaywallResult ?? openAlexResult ?? coreResult ?? semanticScholarResult ?? pmcResult;

  if (found) {
    return c.json(found);
  }

  return c.json({ doi, found: false, url: null, source: null } satisfies LookupResult);
});

export default app;