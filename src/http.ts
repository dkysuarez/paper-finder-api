export class TimeoutError extends Error {}
export class HttpError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`);
  }
}

export const DEFAULT_TIMEOUT_MS = 5000;

/**
 * GET con timeout. Devuelve null en 404 (el recurso no existe en esa fuente)
 * y lanza HttpError en el resto de errores HTTP para distinguir "no está" de "falló".
 */
export async function fetchJson<T = any>(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<T | null> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new TimeoutError(url);
    }
    throw err;
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new HttpError(response.status);
  return (await response.json()) as T;
}
