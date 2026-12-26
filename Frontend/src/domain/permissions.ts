import type { MockState, User, UserRole } from "./types";

export const UC04_PERMISSIONS = [
  "dossiers.lire",
  "decisions.creer",
  "decisions.annuler",
  "lots.creer",
  "escalades.creer",
  "escalades.lire",
  "evenements.lire",
  "configuration.lire",
  "configuration.modifier",
  "agents.essayer",
  "agents.suspendre",
  "agents.reprendre",
  "droits.lire",
  "droits.modifier",
  "indicateurs.acceptation.lire",
  "contestations.lire",
  "exports.creer",
] as const;

const ADMIN_ONLY = new Set([
  "configuration.lire",
  "configuration.modifier",
  "agents.essayer",
  "agents.suspendre",
  "agents.reprendre",
  "droits.lire",
  "droits.modifier",
  "indicateurs.acceptation.lire",
]);

const AUDIT_ONLY = new Set([
  "contestations.lire",
  "exports.creer",
]);

const MANAGER_ONLY = new Set([
  "decisions.creer",
  "decisions.annuler",
  "lots.creer",
  "escalades.creer",
]);

export function hasPermission(
  state: Pick<MockState, "droits">,
  user: User,
  permission: string,
  perimetre?: string,
): boolean {
  const grant = state.droits.profils[user.role];
  if (!grant?.permissions.includes(permission)) return false;

  if (ADMIN_ONLY.has(permission) && user.role !== "administrateur") return false;
  if (AUDIT_ONLY.has(permission) && user.role !== "auditeur") return false;
  if (MANAGER_ONLY.has(permission) && user.role !== "gestionnaire") return false;
  if (permission === "dossiers.lire" && user.role !== "gestionnaire") return false;
  if (permission === "indicateurs.acceptation.lire" && user.role !== "administrateur") return false;
  if (permission === "evenements.lire" && user.role !== "auditeur" && user.role !== "gestionnaire" && user.role !== "administrateur") return false;
  if (permission === "escalades.lire" && user.role !== "gestionnaire") return false;

  if (perimetre) {
    const userHasScope = user.perimetres.includes("*") || user.perimetres.includes(perimetre);
    const roleHasScope = grant.perimetres.includes("*") || grant.perimetres.includes(perimetre);
    if (!userHasScope || !roleHasScope) return false;
  }

  return true;
}

export function hasRole(user: User, role: UserRole): boolean {
  return user.role === role;
}

export function hasStructuralWritePermission(user: User, permission: string): boolean {
  if (user.role === "auditeur") {
    return !MANAGER_ONLY.has(permission) && !ADMIN_ONLY.has(permission);
  }
  if (user.role === "administrateur") {
    return !MANAGER_ONLY.has(permission);
  }
  return !ADMIN_ONLY.has(permission) && !AUDIT_ONLY.has(permission);
}
