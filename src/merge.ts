import type { Version, VersionType } from './types';

const VERSION_SCORE: Record<VersionType, number> = {
  publishedVersion: 30,
  acceptedVersion: 20,
  submittedVersion: 10,
  unknown: 5,
};

/** Clave para detectar la misma copia reportada por varias fuentes. */
export function urlKey(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const path = u.pathname.replace(/\/+$/, '').replace(/\.pdf$/i, '');
    return `${host}${path}${u.search}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

function moreSpecific(a: VersionType, b: VersionType): VersionType {
  return a === 'unknown' ? b : a;
}

function mergeInto(target: Version, other: Version): void {
  target.pdfUrl ??= other.pdfUrl;
  target.landingUrl ??= other.landingUrl;
  target.url = target.pdfUrl ?? target.landingUrl ?? target.url;
  target.versionType = moreSpecific(target.versionType, other.versionType);
  target.license ??= other.license;
  if (target.hostType === 'unknown') target.hostType = other.hostType;
  target.host ??= other.host;
  for (const s of other.sources) if (!target.sources.includes(s)) target.sources.push(s);
}

/**
 * Une las versiones de todas las fuentes: agrupa las que comparten PDF o
 * página de aterrizaje y combina sus datos (la que sabe el tipo de versión,
 * la licencia, etc. completa a las demás).
 */
export function dedupeVersions(all: Version[]): Version[] {
  const merged: Version[] = [];
  const index = new Map<string, Version>();

  for (const original of all) {
    const v: Version = { ...original, sources: [...original.sources] };
    const keys = [v.pdfUrl, v.landingUrl].filter((u): u is string => !!u).map(urlKey);
    const existing = keys.map((k) => index.get(k)).find(Boolean);

    if (existing) {
      mergeInto(existing, v);
    } else {
      merged.push(v);
    }
    const target = existing ?? v;
    for (const k of [target.pdfUrl, target.landingUrl].filter((u): u is string => !!u).map(urlKey)) {
      index.set(k, target);
    }
  }
  return merged;
}

export function scoreVersion(v: Version): number {
  let score = VERSION_SCORE[v.versionType];
  if (v.pdfUrl) score += 5; // Enlace directo al PDF: un clic menos.
  if (v.license) score += 1;
  score += Math.min(v.sources.length, 4); // Corroborada por varias fuentes.
  return score;
}

/** Ordena de mejor a peor; la primera es la recomendada. */
export function rankVersions(versions: Version[]): Version[] {
  return [...versions].sort((a, b) => scoreVersion(b) - scoreVersion(a));
}
