export type VersionType = 'publishedVersion' | 'acceptedVersion' | 'submittedVersion' | 'unknown';
export type HostType = 'publisher' | 'repository' | 'unknown';
export type SourceName = 'unpaywall' | 'openalex' | 'core' | 'semanticscholar' | 'pmc' | 'arxiv';
export type SourceStatus = 'found' | 'not_found' | 'error' | 'timeout' | 'skipped';

/** Una copia concreta y legal del paper en algún sitio de la web. */
export type Version = {
  /** Mejor enlace para abrir: el PDF si existe; si no, la página de aterrizaje. */
  url: string;
  pdfUrl: string | null;
  landingUrl: string | null;
  versionType: VersionType;
  license: string | null;
  hostType: HostType;
  /** Nombre legible del sitio que la aloja (p. ej. "arXiv", "PubMed Central"). */
  host: string | null;
  /** APIs que reportaron esta misma copia. */
  sources: SourceName[];
};

export type LookupResponse = {
  doi: string | null;
  arxivId: string | null;
  found: boolean;
  best: Version | null;
  versions: Version[];
  sources: Partial<Record<SourceName, SourceStatus>>;
  cached: boolean;
  /** @deprecated Compatibilidad con la v0 de la extensión: igual a best.url. */
  url: string | null;
  /** @deprecated Compatibilidad con la v0 de la extensión: primera fuente de best. */
  source: SourceName | null;
};

export type SourceResult = { status: SourceStatus; versions: Version[] };

export type Env = {
  CONTACT_EMAIL?: string;
  CORE_API_KEY?: string;
  OPENALEX_API_KEY?: string;
  S2_API_KEY?: string;
  /** KV opcional para caché. Sin él, la API funciona igual pero sin caché. */
  CACHE?: KVNamespace;
};
