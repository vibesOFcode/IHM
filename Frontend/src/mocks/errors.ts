import { hasPermission } from "../domain/permissions";
import type { MockState, User } from "../domain/types";

let correlationSequence = 0;

export class ApiException extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiException";
  }
}

export function errorResponse(error: ApiException) {
  correlationSequence += 1;
  return {
    erreur: {
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
      correlationId: `req-${Date.now()}-${correlationSequence}`,
    },
  };
}

export function requireUser(request: Request, state: MockState): User {
  const userId = request.headers.get("X-Utilisateur-Id");
  const user = userId && state.utilisateurs.find((item) => item.id === userId && item.actif);
  if (!user) {
    throw new ApiException(401, "IDENTITE_REQUISE", "Une identité de démonstration valide est requise.");
  }
  return user;
}

export function requirePermission(
  state: MockState,
  user: User,
  permission: string,
  perimetre?: string,
): void {
  if (!hasPermission(state, user, permission, perimetre)) {
    throw new ApiException(403, "DROIT_REFUSE", "Votre profil ne permet pas cette action.");
  }
}

export function requireDossierScope(state: MockState, user: User, dossierId: string) {
  const dossier = state.dossiers.find((item) => item.id === dossierId);
  if (!dossier || !user.perimetres.includes("*") && !user.perimetres.includes(dossier.perimetre)) {
    throw new ApiException(404, "RESSOURCE_INTROUVABLE", "Le dossier demandé est introuvable.");
  }
  return dossier;
}

export async function parseJsonBody(request: Request): Promise<Record<string, unknown>> {
  let value: unknown;
  try {
    value = await request.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new ApiException(400, "REQUETE_INVALIDE", "Le corps JSON est mal formé.");
    }
    throw error;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiException(400, "REQUETE_INVALIDE", "Le corps de la requête doit être un objet JSON.");
  }
  return value as Record<string, unknown>;
}

export function requireString(
  value: unknown,
  field: string,
  options: { required?: boolean; allowEmpty?: boolean } = {},
): string | null {
  const required = options.required ?? true;
  if (value === null || value === undefined) {
    if (required) throw new ApiException(422, "VALIDATION_ECHOUEE", `Le champ ${field} est obligatoire.`);
    return null;
  }
  if (typeof value !== "string" || (!options.allowEmpty && value.trim().length === 0)) {
    throw new ApiException(422, "VALIDATION_ECHOUEE", `Le champ ${field} doit être une chaîne valide.`);
  }
  return value.trim();
}

export function requirePositiveInteger(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new ApiException(422, "VALIDATION_ECHOUEE", `Le champ ${field} doit être un entier positif.`);
  }
  return value;
}

export function requireIdempotencyKey(request: Request): string {
  const key = request.headers.get("Idempotency-Key")?.trim();
  if (!key) {
    throw new ApiException(400, "REQUETE_INVALIDE", "L’en-tête Idempotency-Key est obligatoire.");
  }
  if (key.length > 200) {
    throw new ApiException(400, "REQUETE_INVALIDE", "L’en-tête Idempotency-Key est trop long.");
  }
  return key;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, canonicalize(child)]),
    );
  }
  return value;
}

export async function withIdempotency(
  state: MockState,
  user: User,
  key: string,
  body: unknown,
  operation: () => { status: number; body: Record<string, unknown> } | Promise<{ status: number; body: Record<string, unknown> }>,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const fingerprint = JSON.stringify(canonicalize(body));
  const previous = state.idempotency.find((item) => item.key === key);
  if (previous) {
    if (previous.actorId !== user.id || previous.fingerprint !== fingerprint) {
      throw new ApiException(
        409,
        "IDEMPOTENCY_KEY_REUSED",
        "Cette clé d’idempotence a déjà été utilisée pour une autre requête.",
      );
    }
    return { status: previous.status, body: previous.response as Record<string, unknown> };
  }

  const result = await operation();
  state.idempotency.push({
    key,
    actorId: user.id,
    fingerprint,
    status: result.status,
    response: result.body,
  });
  return result;
}

export function requireCurrentVersion(
  expected: unknown,
  current: number,
  resource: string,
): void {
  if (expected !== current) {
    throw new ApiException(409, "VERSION_OBSOLETE", `${resource} a changé depuis sa dernière consultation.`, {
      versionAttendue: expected ?? null,
      versionActuelle: current,
    });
  }
}
