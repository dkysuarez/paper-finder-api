const DOI_RE = /^10\.\d{4,9}\/\S+$/;
const ARXIV_NEW_RE = /^\d{4}\.\d{4,5}$/;
const ARXIV_OLD_RE = /^[a-z-]+(\.[a-z]{2})?\/\d{7}$/;

/**
 * Lleva un DOI a su forma canónica: sin prefijos (doi:, https://doi.org/),
 * en minúsculas y sin la puntuación o sufijos de visor que arrastran las URLs.
 * Devuelve null si lo que queda no parece un DOI.
 */
export function normalizeDoi(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let doi = raw.trim();
  try {
    doi = decodeURIComponent(doi);
  } catch {
    // Si no se puede decodificar, se usa tal cual.
  }
  doi = doi
    .replace(/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .toLowerCase()
    // Sufijos típicos de visores de editoriales: /full, /pdf, /abstract, /epdf...
    .replace(/\/(?:full|pdf|epdf|abstract|summary|fulltext|html|meta)$/i, '')
    // Puntuación final que suele venir del texto o la URL.
    .replace(/[.,;:\]}'"]+$/, '');
  // Un ")" final solo se quita si no cierra un "(" del propio DOI.
  while (doi.endsWith(')') && count(doi, '(') < count(doi, ')')) doi = doi.slice(0, -1);
  return DOI_RE.test(doi) ? doi : null;
}

function count(text: string, char: string): number {
  return text.split(char).length - 1;
}

/** Normaliza un ID de arXiv (quita prefijo "arXiv:" y la versión "v2"). */
export function normalizeArxivId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const id = raw
    .trim()
    .replace(/^arxiv:\s*/i, '')
    .replace(/v\d+$/i, '')
    .toLowerCase();
  return ARXIV_NEW_RE.test(id) || ARXIV_OLD_RE.test(id) ? id : null;
}
