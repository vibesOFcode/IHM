import { DOSSIER_STATUSES, DOSSIER_TYPES } from "../domain/statuses";
import { ApiException } from "./errors";

export interface ListQuery {
  page: number;
  pageSize: number;
  sort: string;
  values: URLSearchParams;
}

export function parseListQuery(
  request: Request,
  allowed: string[],
  sortable: string[],
  defaultSort: string,
): ListQuery {
  const url = new URL(request.url);
  for (const key of url.searchParams.keys()) {
    if (!allowed.includes(key)) {
      throw new ApiException(400, "REQUETE_INVALIDE", `Le paramètre ${key} n’est pas pris en charge.`);
    }
  }

  const page = parseInteger(url.searchParams.get("page"), 1, 1, Number.MAX_SAFE_INTEGER, "page");
  const pageSize = parseInteger(url.searchParams.get("pageSize"), 20, 1, 100, "pageSize");
  const sort = sortable.length ? url.searchParams.get("sort") ?? defaultSort : "";
  if (sortable.length) {
    const field = sort.startsWith("-") ? sort.slice(1) : sort;
    if (!sortable.includes(field)) {
      throw new ApiException(400, "REQUETE_INVALIDE", `Le tri ${sort} n’est pas pris en charge.`);
    }
  }
  for (const fieldName of ["dateDebut", "dateFin"]) {
    const date = url.searchParams.get(fieldName);
    if (date && !Number.isFinite(Date.parse(date))) {
      throw new ApiException(400, "REQUETE_INVALIDE", `Le paramètre ${fieldName} doit être une date ISO 8601.`);
    }
  }
  const start = url.searchParams.get("dateDebut");
  const end = url.searchParams.get("dateFin");
  if (start && end && Date.parse(start) >= Date.parse(end)) {
    throw new ApiException(400, "REQUETE_INVALIDE", "La plage de dates doit être croissante.");
  }
  return { page, pageSize, sort, values: url.searchParams };
}

function parseInteger(
  raw: string | null,
  fallback: number,
  minimum: number,
  maximum: number,
  name: string,
): number {
  if (raw === null) return fallback;
  if (!/^\d+$/.test(raw)) {
    throw new ApiException(400, "REQUETE_INVALIDE", `Le paramètre ${name} doit être un entier.`);
  }
  const value = Number(raw);
  if (value < minimum || value > maximum) {
    throw new ApiException(400, "REQUETE_INVALIDE", `Le paramètre ${name} est hors limites.`);
  }
  return value;
}

export function validateDossierStatus(value: string | null): void {
  if (value && !DOSSIER_STATUSES.includes(value as (typeof DOSSIER_STATUSES)[number])) {
    throw new ApiException(400, "REQUETE_INVALIDE", `Le statut ${value} n’est pas reconnu.`);
  }
}

export function validateDossierType(value: string | null): void {
  if (value && !DOSSIER_TYPES.includes(value as (typeof DOSSIER_TYPES)[number])) {
    throw new ApiException(400, "REQUETE_INVALIDE", `Le type ${value} n’est pas reconnu.`);
  }
}

export function paginated<T extends object>(
  records: T[],
  query: ListQuery,
): { items: T[]; total: number; page: number; pageSize: number } {
  const descending = query.sort.startsWith("-");
  const key = descending ? query.sort.slice(1) : query.sort;
  const sorted = [...records].sort((left, right) => {
    const a = Reflect.get(left, key) as unknown;
    const b = Reflect.get(right, key) as unknown;
    const comparison = a === b ? 0 : a === null || a === undefined ? -1 : b === null || b === undefined ? 1
      : typeof a === "number" && typeof b === "number" ? a - b
      : String(a).localeCompare(String(b));
    return descending ? -comparison : comparison;
  });
  const start = (query.page - 1) * query.pageSize;
  return {
    items: sorted.slice(start, start + query.pageSize),
    total: records.length,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export function inDateRange(date: string, query: ListQuery): boolean {
  const start = query.values.get("dateDebut");
  const end = query.values.get("dateFin");
  const valueTime = Date.parse(date);
  return (!start || valueTime >= Date.parse(start)) && (!end || valueTime < Date.parse(end));
}

export function optionalEnum(
  value: string | null,
  accepted: readonly string[],
  field: string,
): void {
  if (value && !accepted.includes(value)) {
    throw new ApiException(400, "REQUETE_INVALIDE", `La valeur ${field} n’est pas reconnue.`);
  }
}
