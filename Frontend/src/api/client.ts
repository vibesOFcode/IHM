import type { ApiErrorBody } from "../domain/types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
    readonly correlationId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** The request never reached a definitive answer (network down or simulated 503). */
  get isTransport(): boolean {
    return this.status === 0 || this.status === 503;
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT";
  userId: string;
  body?: unknown;
  idempotencyKey?: string;
  query?: Record<string, string | number | boolean | null | undefined>;
  signal?: AbortSignal;
}

export async function apiRequest<T>(path: string, options: RequestOptions): Promise<T> {
  const url = new URL(path, window.location.origin);
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value === null || value === undefined || value === "") continue;
    url.searchParams.set(key, String(value));
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Utilisateur-Id": options.userId,
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, "RESEAU_INDISPONIBLE", "Le serveur ne répond pas.");
  }

  const payload = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const body = payload as Partial<ApiErrorBody> | null;
    throw new ApiError(
      response.status,
      body?.erreur?.code ?? "ERREUR_INTERNE",
      body?.erreur?.message ?? `Erreur ${response.status}`,
      body?.erreur?.details,
      body?.erreur?.correlationId,
    );
  }
  return payload as T;
}

/** One key per user intention; reused on retry so the server never records twice. */
export function newIdempotencyKey(scope: string): string {
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${scope}-${random}`;
}
