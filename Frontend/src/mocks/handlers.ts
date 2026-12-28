import { http, HttpResponse, passthrough, type JsonBodyType } from "msw";
import { calculateAcceptance } from "../domain/acceptance";
import { hasPermission, UC04_PERMISSIONS } from "../domain/permissions";
import {
  BUSINESS_RESULTS,
  BUSINESS_RESULTS_BY_TYPE,
  DECISION_ACTIONS,
  REJECTION_RESULT_BY_TYPE,
} from "../domain/statuses";
import type {
  Agent,
  AuditEvent,
  Decision,
  Dossier,
  MockState,
  RightsMatrix,
  User,
} from "../domain/types";
import {
  createTrial,
  hashCandidate,
  normalizeCandidate,
} from "./agent-config";
import {
  ApiException,
  errorResponse,
  parseJsonBody,
  requireCurrentVersion,
  requireDossierScope,
  requireIdempotencyKey,
  requirePermission,
  requirePositiveInteger,
  requireString,
  requireUser,
  withIdempotency,
} from "./errors";
import {
  inDateRange,
  optionalEnum,
  paginated,
  parseListQuery,
  validateDossierStatus,
  validateDossierType,
} from "./queries";
import {
  buildEscalationEmail,
  dossierDetail,
  dossierListItem,
  eligibilityReasons,
  eventAgentId,
  isComplete,
} from "./read-models";
import { loadState, nextIdentifier, saveState } from "./store";
import { appendEvent, recordHumanDecision } from "./operations";

type Method = "get" | "post" | "put";
type RouteResult = { status: number; body: unknown };
type RouteResolver = (
  state: MockState,
  request: Request,
  params: Record<string, unknown>,
) => RouteResult | Promise<RouteResult>;

let writeQueue: Promise<void> = Promise.resolve();

async function serializeWrite<T>(operation: () => Promise<T>): Promise<T> {
  const previous = writeQueue;
  let release = () => {};
  writeQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous;
  try {
    return await operation();
  } finally {
    release();
  }
}

function route(method: Method, path: string, resolver: RouteResolver, write = false) {
  return http[method](path, async ({ request, params }) => {
    // Never hijack browser page navigations or HTML document requests (SPA reloads)
    if (
      method === "get" &&
      (request.mode === "navigate" || request.headers.get("accept")?.includes("text/html"))
    ) {
      return passthrough();
    }
    const execute = async () => {
      try {
        const state = loadState();
        if (state.demo.nextNetworkError) {
          state.demo.nextNetworkError = false;
          saveState(state);
          const error = new ApiException(503, "ERREUR_RESEAU_SIMULEE", "Erreur réseau temporaire simulée.");
          return HttpResponse.json(errorResponse(error), { status: error.status });
        }
        const result = await resolver(state, request, params);
        saveState(state);
        return HttpResponse.json(result.body as JsonBodyType, { status: result.status });
      } catch (error) {
        if (error instanceof ApiException) {
          return HttpResponse.json(errorResponse(error), { status: error.status });
        }
        console.error(`Échec inattendu du handler UC04 ${method.toUpperCase()} ${path}.`, error);
        const internalError = new ApiException(500, "ERREUR_INTERNE", "Une erreur interne est survenue.");
        return HttpResponse.json(errorResponse(internalError), { status: internalError.status });
      }
    };
    return write ? serializeWrite(execute) : execute();
  });
}

function ok(body: unknown, status = 200): RouteResult {
  return { status, body };
}

function nonEmpty(values: URLSearchParams, key: string): string | null {
  const raw = values.get(key);
  if (raw === null) return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function requireDossierVersion(
  dossier: Dossier,
  expected: unknown,
  fieldName = "versionExaminee",
): number {
  const version = requirePositiveInteger(expected, fieldName);
  if (version !== dossier.version) {
    throw new ApiException(409, "VERSION_OBSOLETE", "Le dossier a changé depuis sa dernière consultation.", {
      versionAttendue: version,
      versionActuelle: dossier.version,
      dossierActuel: { id: dossier.id, statut: dossier.statut, version: dossier.version },
    });
  }
  return version;
}

function assertCurrentProposal(state: MockState, dossier: Dossier, proposalId: unknown) {
  const id = requireString(proposalId, "propositionId");
  if (dossier.propositionId !== id) {
    throw new ApiException(409, "CONFLIT_ETAT", "La proposition a changé ; rechargez le dossier.");
  }
  const proposal = state.propositions.find((item) => item.id === id && item.dossierId === dossier.id);
  if (!proposal) throw new ApiException(404, "RESSOURCE_INTROUVABLE", "La proposition demandée est introuvable.");
  return proposal;
}

function assertDecisionAllowed(state: MockState, user: User, dossier: Dossier): void {
  requirePermission(state, user, "decisions.creer", dossier.perimetre);
  if (dossier.statut === "en_expertise") {
    const assigned = state.escalades.some(
      (item) => item.dossierId === dossier.id && item.expertId === user.id && item.etatTraitement !== "traitee",
    );
    if (!user.expert || !assigned) {
      throw new ApiException(403, "DROIT_REFUSE", "Seul l’expert destinataire peut traiter cette escalade.");
    }
    return;
  }
  if (dossier.statut !== "en_attente") {
    throw new ApiException(409, "CONFLIT_ETAT", "Le dossier n’est plus en attente de décision.");
  }
}

function listPermission(state: MockState, user: User, dossier: Dossier): boolean {
  return hasPermission(state, user, "dossiers.lire", dossier.perimetre);
}

const ADMIN_VISIBLE_EVENT_TYPES = new Set([
  "configuration_agent_modifiee",
  "configuration_agent_testee",
  "agent_suspendu",
  "agent_repris",
  "droits_modifies",
]);

function eventIsVisible(state: MockState, user: User, event: AuditEvent): boolean {
  if (user.role === "auditeur") return true;
  if (user.role === "administrateur") {
    return event.dossierId === null && ADMIN_VISIBLE_EVENT_TYPES.has(event.type);
  }
  if (!event.dossierId) return false;
  const dossier = state.dossiers.find((item) => item.id === event.dossierId);
  return Boolean(dossier && hasPermission(state, user, "evenements.lire", dossier.perimetre));
}

function selectedEvents(
  state: MockState,
  user: User,
  request: Request,
  includePagination: boolean,
) {
  const sortable = ["dateAction", "type", "id"];
  const allowed = [
    "dossierId",
    "reference",
    "agentId",
    "auteurId",
    "roleActeur",
    "type",
    "dateDebut",
    "dateFin",
    "lieA",
    ...(!includePagination ? ["format"] : []),
    ...(includePagination ? ["page", "pageSize", "sort"] : []),
  ];
  const query = parseListQuery(request, allowed, sortable, "-dateAction");
  const roleActeur = nonEmpty(query.values, "roleActeur");
  const dossierId = nonEmpty(query.values, "dossierId");
  const auteurId = nonEmpty(query.values, "auteurId");
  const type = nonEmpty(query.values, "type");
  const lieA = nonEmpty(query.values, "lieA");
  optionalEnum(roleActeur, ["gestionnaire", "administrateur", "auditeur", "agent", "systeme"], "roleActeur");
  const agentId = nonEmpty(query.values, "agentId");
  if (agentId && !state.agents.some((agent) => agent.id === agentId)) {
    throw new ApiException(404, "RESSOURCE_INTROUVABLE", "L’agent demandé est introuvable.");
  }
  const reference = nonEmpty(query.values, "reference")?.toLocaleLowerCase();
  const items = state.evenements.filter((event) => {
    if (!eventIsVisible(state, user, event)) return false;
    if (dossierId && event.dossierId !== dossierId) return false;
    if (auteurId && event.acteurId !== auteurId) return false;
    if (roleActeur && event.roleActeur !== roleActeur) return false;
    if (type && event.type !== type) return false;
    if (lieA && event.lieA !== lieA) return false;
    if (agentId && eventAgentId(state, event) !== agentId) return false;
    if (reference) {
      const dossier = event.dossierId ? state.dossiers.find((item) => item.id === event.dossierId) : undefined;
      if (!dossier?.reference.toLocaleLowerCase().includes(reference)) return false;
    }
    return inDateRange(event.dateAction, query);
  });
  return { query, items };
}

function createDecision(
  state: MockState,
  user: User,
  dossier: Dossier,
  body: Record<string, unknown>,
  lotId: string | null = null,
) {
  assertDecisionAllowed(state, user, dossier);
  const version = requireDossierVersion(dossier, body.versionExaminee);
  const proposal = assertCurrentProposal(state, dossier, body.propositionId);
  if (!DECISION_ACTIONS.includes(body.action as (typeof DECISION_ACTIONS)[number])) {
    throw new ApiException(422, "VALIDATION_ECHOUEE", "L’action doit être valider, corriger ou rejeter.");
  }
  const action = body.action as Decision["action"];
  if (!BUSINESS_RESULTS.includes(body.resultat as (typeof BUSINESS_RESULTS)[number])) {
    throw new ApiException(422, "VALIDATION_ECHOUEE", "Le résultat métier est inconnu.");
  }
  const resultat = body.resultat as Decision["resultat"];
  if (!BUSINESS_RESULTS_BY_TYPE[dossier.type].includes(resultat)) {
    throw new ApiException(
      422,
      "VALIDATION_ECHOUEE",
      `Le résultat ${resultat} est incompatible avec un dossier de type ${dossier.type}.`,
    );
  }
  const motif = requireString(body.motif, "motif", { required: action !== "valider" });
  if (action !== "valider" && !motif) {
    throw new ApiException(422, "VALIDATION_ECHOUEE", "Un motif est obligatoire pour corriger ou rejeter.");
  }
  if (action === "rejeter" && resultat !== REJECTION_RESULT_BY_TYPE[dossier.type]) {
    throw new ApiException(
      422,
      "VALIDATION_ECHOUEE",
      "Le résultat d’un rejet doit correspondre au résultat de rejet de ce type de dossier.",
    );
  }
  if (action === "valider") {
    if (resultat !== proposal.decisionProposee) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", "La validation doit conserver le résultat proposé.");
    }
    if (!isComplete(state, dossier)) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", "Un dossier incomplet ne peut pas être validé.", {
        motifsIneligibilite: eligibilityReasons(state, dossier),
      });
    }
  }
  return recordHumanDecision(state, user, dossier, proposal, version, action, resultat, motif, lotId);
}

function requireAgent(state: MockState, id: unknown): Agent {
  const agentId = String(id ?? "");
  const agent = state.agents.find((item) => item.id === agentId);
  if (!agent) throw new ApiException(404, "RESSOURCE_INTROUVABLE", "L’agent demandé est introuvable.");
  return agent;
}

function agentConfiguration(state: MockState, agent: Agent) {
  const { regleIds, ...publicFields } = agent;
  return {
    ...publicFields,
    regles: state.regles.filter((rule) => regleIds.includes(rule.id)),
  };
}

function validateRightsMatrix(input: unknown): RightsMatrix["profils"] {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiException(422, "VALIDATION_ECHOUEE", "La matrice doit contenir les trois profils.");
  }
  const profiles = input as Record<string, unknown>;
  const roles = ["gestionnaire", "administrateur", "auditeur"] as const;
  if (roles.some((role) => !profiles[role]) || Object.keys(profiles).some((role) => !roles.includes(role as (typeof roles)[number]))) {
    throw new ApiException(422, "VALIDATION_ECHOUEE", "La matrice doit contenir uniquement les profils connus.");
  }
  const knownPermissions = new Set<string>(UC04_PERMISSIONS);
  const knownScopes = new Set(["*", "remboursements", "factures", "reclamations"]);
  const result = {} as RightsMatrix["profils"];
  for (const role of roles) {
    const profile = profiles[role];
    if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", `Le profil ${role} est invalide.`);
    }
    const grant = profile as Record<string, unknown>;
    if (!Array.isArray(grant.permissions) || !Array.isArray(grant.perimetres)) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", `Le profil ${role} doit fournir permissions et perimetres.`);
    }
    if (!grant.permissions.every((item) => typeof item === "string" && knownPermissions.has(item))) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", `Le profil ${role} contient une permission inconnue.`);
    }
    if (!grant.perimetres.every((item) => typeof item === "string" && knownScopes.has(item))) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", `Le profil ${role} contient un périmètre inconnu.`);
    }
    const permissions = grant.permissions as string[];
    const forbidden = role === "gestionnaire"
      ? ["configuration.lire", "configuration.modifier", "agents.essayer", "agents.suspendre", "agents.reprendre", "droits.lire", "droits.modifier", "indicateurs.acceptation.lire", "contestations.lire", "exports.creer"]
      : role === "administrateur"
        ? ["dossiers.lire", "decisions.creer", "decisions.annuler", "lots.creer", "escalades.creer", "escalades.lire", "contestations.lire", "exports.creer"]
        : ["dossiers.lire", "decisions.creer", "decisions.annuler", "lots.creer", "escalades.creer", "escalades.lire", "configuration.lire", "configuration.modifier", "agents.essayer", "agents.suspendre", "agents.reprendre", "droits.lire", "droits.modifier", "indicateurs.acceptation.lire"];
    if (forbidden.some((permission) => permissions.includes(permission))) {
      throw new ApiException(422, "REGLE_STRUCTURELLE_VIOLEE", `Le profil ${role} ne peut pas recevoir un droit structurellement interdit.`);
    }
    if (
      role === "administrateur" &&
      ["droits.lire", "droits.modifier"].some((permission) => !permissions.includes(permission))
    ) {
      throw new ApiException(422, "REGLE_STRUCTURELLE_VIOLEE", "Le profil administrateur doit conserver les droits de gestion de la matrice.");
    }
    if (new Set(permissions).size !== permissions.length || new Set(grant.perimetres).size !== grant.perimetres.length) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", `Le profil ${role} contient des doublons.`);
    }
    result[role] = {
      permissions: [...permissions],
      perimetres: [...grant.perimetres] as string[],
    };
  }
  return result;
}

function csvCell(value: unknown): string {
  let content = value === null || value === undefined ? "" : String(value);
  if (/^\s*[=+\-@]/.test(content)) content = `'${content}`;
  return `"${content.replace(/"/g, '""')}"`;
}

const handlers = [
  route("get", "/utilisateurs", (state, request) => {
    requireUser(request, state);
    const items = state.utilisateurs
      .filter((item) => item.actif)
      .map(({ id, nom, email, role, expert, perimetres, actif }) => ({
        id,
        nom,
        email,
        role,
        expert,
        perimetres,
        actif,
      }));
    return ok({ items, total: items.length });
  }),

  route("get", "/agents", (state, request) => {
    requireUser(request, state);
    const items = state.agents.map(({ id, nom, etat, versionConfiguration, versionEtat, modifieLe }) => ({
      id,
      nom,
      etat,
      versionConfiguration,
      versionEtat,
      modifieLe,
    }));
    return ok({ items, total: items.length });
  }),

  route("get", "/dossiers", (state, request) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "dossiers.lire");
    const query = parseListQuery(
      request,
      ["q", "statut", "type", "agentId", "assigneA", "dateDebut", "dateFin", "inclureIneligibles", "page", "pageSize", "sort"],
      ["reference", "statut", "type", "creeLe", "modifieLe"],
      "-modifieLe",
    );
    const statut = nonEmpty(query.values, "statut");
    const type = nonEmpty(query.values, "type");
    const assigneA = nonEmpty(query.values, "assigneA");
    const includeIneligibleValue = nonEmpty(query.values, "inclureIneligibles");
    validateDossierStatus(statut);
    validateDossierType(type);
    if (includeIneligibleValue && !["true", "false"].includes(includeIneligibleValue)) {
      throw new ApiException(400, "REQUETE_INVALIDE", "inclureIneligibles doit valoir true ou false.");
    }
    const agentId = nonEmpty(query.values, "agentId");
    if (agentId && !state.agents.some((item) => item.id === agentId)) {
      throw new ApiException(404, "RESSOURCE_INTROUVABLE", "L’agent demandé est introuvable.");
    }
    const term = nonEmpty(query.values, "q")?.toLocaleLowerCase();
    const items = state.dossiers
      .filter((dossier) => listPermission(state, user, dossier))
      .filter((dossier) => !statut || dossier.statut === statut)
      .filter((dossier) => !type || dossier.type === type)
      .filter((dossier) => !assigneA || dossier.assigneA === assigneA)
      .filter((dossier) => !agentId || state.propositions.find((item) => item.id === dossier.propositionId)?.agentId === agentId)
      .filter((dossier) => {
        if (!term) return true;
        if (dossier.reference.toLocaleLowerCase().includes(term)) return true;
        if (dossier.type.toLocaleLowerCase().includes(term)) return true;
        if (dossier.id.toLocaleLowerCase().includes(term)) return true;
        const proposal = dossier.propositionId
          ? state.propositions.find((item) => item.id === dossier.propositionId)
          : undefined;
        if (proposal) {
          if (proposal.decisionProposee.toLocaleLowerCase().includes(term)) return true;
          const justification = state.justifications.find((item) => item.id === proposal.justificationId);
          if (justification?.texte.toLocaleLowerCase().includes(term)) return true;
          const agent = state.agents.find((item) => item.id === proposal.agentId);
          if (agent?.nom.toLocaleLowerCase().includes(term)) return true;
        }
        return false;
      })
      .filter((dossier) => inDateRange(dossier.creeLe, query))
      .map((dossier) => dossierListItem(state, dossier))
      .filter((item) => includeIneligibleValue !== "false" || item.motifsIneligibilite.length === 0);
    return ok(paginated(items, query));
  }),

  route("get", "/dossiers/:id", (state, request, params) => {
    const user = requireUser(request, state);
    const dossier = requireDossierScope(state, user, String(params.id));
    requirePermission(state, user, "dossiers.lire", dossier.perimetre);
    return ok(dossierDetail(state, dossier));
  }),

  route("post", "/dossiers/:id/decisions", async (state, request, params) => {
    const user = requireUser(request, state);
    const dossier = requireDossierScope(state, user, String(params.id));
    requirePermission(state, user, "decisions.creer", dossier.perimetre);
    const body = await parseJsonBody(request);
    const key = requireIdempotencyKey(request);
    const result = await withIdempotency(state, user, key, body, () => {
      const { decision, evenement } = createDecision(state, user, dossier, body);
      return {
        status: 201,
        body: {
          decision,
          dossier: { id: dossier.id, reference: dossier.reference, statut: dossier.statut, version: dossier.version },
          evenement,
        },
      };
    });
    return ok(result.body, result.status);
  }, true),

  route("post", "/decisions/:id/annulation", async (state, request, params) => {
    const user = requireUser(request, state);
    const body = await parseJsonBody(request);
    const key = requireIdempotencyKey(request);
    const decision = state.decisions.find((item) => item.id === String(params.id));
    if (!decision) throw new ApiException(404, "RESSOURCE_INTROUVABLE", "La décision demandée est introuvable.");
    const dossier = requireDossierScope(state, user, decision.dossierId);
    requirePermission(state, user, "decisions.annuler", dossier.perimetre);
    const result = await withIdempotency(state, user, key, body, () => {
      const expectedVersion = requireDossierVersion(dossier, body.versionDossierExaminee, "versionDossierExaminee");
      const motif = requireString(body.motif, "motif");
      if (decision.auteurId !== user.id) {
        throw new ApiException(409, "ANNULATION_IMPOSSIBLE", "Seul l’auteur peut annuler cette décision.");
      }
      if (decision.annulationEvenementId) {
        throw new ApiException(409, "ANNULATION_IMPOSSIBLE", "Cette décision a déjà été annulée.");
      }
      const decisionTime = Date.parse(decision.date);
      const now = Date.now();
      const DEMO_ANCHOR_MS = Date.parse("2026-12-26T08:00:00Z");
      const effectiveNow = decisionTime > now && decisionTime <= DEMO_ANCHOR_MS ? DEMO_ANCHOR_MS : now;
      const age = effectiveNow - decisionTime;
      if (age < 0 || age > 24 * 60 * 60 * 1000) {
        throw new ApiException(409, "ANNULATION_IMPOSSIBLE", "Le délai de 24 heures est dépassé.");
      }
      if (dossier.statut !== "traite" || dossier.version !== decision.versionExaminee + 1) {
        throw new ApiException(409, "ANNULATION_IMPOSSIBLE", "Le dossier a changé depuis cette décision.");
      }
      if (state.contestations.some((item) => item.decisionId === decision.id)) {
        throw new ApiException(409, "ANNULATION_IMPOSSIBLE", "Une décision contestée ne peut pas être annulée.");
      }
      const evenement = appendEvent(state, {
        type: "decision_annulee",
        acteurId: user.id,
        roleActeur: user.role,
        dossierId: dossier.id,
        lieA: decision.id,
        motif,
        details: { versionDossierAvant: expectedVersion, versionDossierApres: expectedVersion + 1 },
      });
      decision.annulationEvenementId = evenement.id;
      dossier.statut = "en_attente";
      dossier.version += 1;
      dossier.modifieLe = evenement.dateAction;
      return {
        status: 200,
        body: {
          decisionInitiale: {
            id: decision.id,
            dossierId: decision.dossierId,
            action: decision.action,
            resultat: decision.resultat,
            auteurId: decision.auteurId,
            date: decision.date,
            annulationEvenementId: evenement.id,
          },
          dossier: { id: dossier.id, reference: dossier.reference, statut: dossier.statut, version: dossier.version },
          evenement,
        },
      };
    });
    return ok(result.body, result.status);
  }, true),

  route("get", "/lots", (state, request) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "dossiers.lire");
    const query = parseListQuery(
      request,
      ["auteurId", "dateDebut", "dateFin", "page", "pageSize", "sort"],
      ["creeLe", "id"],
      "-creeLe",
    );
    const auteurId = nonEmpty(query.values, "auteurId");
    const items = state.lots
      .filter((lot) => {
        if (auteurId && lot.auteurId !== auteurId) return false;
        if (!inDateRange(lot.creeLe, query)) return false;
        return lot.dossierIds.some((id) => {
          const dossier = state.dossiers.find((entry) => entry.id === id);
          return dossier ? listPermission(state, user, dossier) : false;
        });
      })
      .map((lot) => ({
        ...lot,
        auteurNom: state.utilisateurs.find((u) => u.id === lot.auteurId)?.nom ?? lot.auteurId,
        resultats: lot.resultats.map((res) => ({
          ...res,
          referenceDossier: state.dossiers.find((d) => d.id === res.dossierId)?.reference ?? res.dossierId,
        })),
      }));
    return ok(paginated(items, query));
  }),

  route("post", "/lots", async (state, request) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "lots.creer");
    const body = await parseJsonBody(request);
    const key = requireIdempotencyKey(request);
    if (!Array.isArray(body.dossiers) || body.dossiers.length < 1 || body.dossiers.length > 10) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", "Un lot doit contenir entre 1 et 10 dossiers.");
    }
    const entries = body.dossiers.map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new ApiException(422, "VALIDATION_ECHOUEE", "Chaque entrée du lot doit être un objet.");
      }
      const entry = item as Record<string, unknown>;
      return {
        dossierId: requireString(entry.dossierId, "dossierId")!,
        versionExaminee: requirePositiveInteger(entry.versionExaminee, "versionExaminee"),
        propositionId: requireString(entry.propositionId, "propositionId")!,
      };
    });
    if (new Set(entries.map((item) => item.dossierId)).size !== entries.length) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", "Un dossier ne peut apparaître qu’une fois dans un lot.");
    }
    const result = await withIdempotency(state, user, key, body, () => {
      const date = new Date().toISOString();
      const lotId = nextIdentifier(`lot-${date.slice(0, 4)}-`, state.lots.map((item) => item.id));
      const results = entries.map((entry) => {
        const dossier = state.dossiers.find((item) => item.id === entry.dossierId);
        if (!dossier) {
          return { dossierId: entry.dossierId, statut: "exclu" as const, code: "DOSSIER_INTROUVABLE", message: "Le dossier est introuvable." };
        }
        if (!hasPermission(state, user, "lots.creer", dossier.perimetre)) {
          return { dossierId: entry.dossierId, statut: "exclu" as const, code: "DOSSIER_HORS_PERIMETRE", message: "Le dossier est hors de votre périmètre." };
        }
        if (dossier.version !== entry.versionExaminee) {
          return { dossierId: entry.dossierId, statut: "exclu" as const, code: "VERSION_OBSOLETE", message: "Le dossier a changé depuis sa dernière consultation." };
        }
        if (dossier.statut !== "en_attente") {
          return { dossierId: entry.dossierId, statut: "exclu" as const, code: "CONFLIT_ETAT", message: "Le dossier n’est plus en attente." };
        }
        if (!isComplete(state, dossier)) {
          return { dossierId: entry.dossierId, statut: "exclu" as const, code: "PIECE_OBLIGATOIRE_MANQUANTE", message: "Une pièce obligatoire est manquante." };
        }
        const proposal = dossier.propositionId && state.propositions.find((item) => item.id === dossier.propositionId);
        if (!proposal || proposal.id !== entry.propositionId) {
          return { dossierId: entry.dossierId, statut: "exclu" as const, code: "PROPOSITION_OBSOLETE", message: "La proposition n’est plus courante." };
        }
        const { decision, evenement } = recordHumanDecision(
          state,
          user,
          dossier,
          proposal,
          entry.versionExaminee,
          "valider",
          proposal.decisionProposee,
          null,
          lotId,
        );
        return {
          dossierId: entry.dossierId,
          statut: "valide" as const,
          decisionId: decision.id,
          evenementId: evenement.id,
          versionApres: dossier.version,
        };
      });
      const lot = { id: lotId, auteurId: user.id, creeLe: date, dossierIds: entries.map((item) => item.dossierId), resultats: results };
      state.lots.push(lot);
      appendEvent(state, {
        type: results.some((item) => item.statut !== "valide") ? "lot_partiel_traite" : "lot_traite",
        acteurId: user.id,
        roleActeur: user.role,
        dossierId: null,
        lieA: lot.id,
        motif: null,
        details: {
          dossiersValides: results.filter((item) => item.statut === "valide").length,
          dossiersExclus: results.filter((item) => item.statut === "exclu").length,
        },
      });
      return { status: 201, body: { lot } };
    });
    return ok(result.body, result.status);
  }, true),

  route("post", "/escalades", async (state, request) => {
    const user = requireUser(request, state);
    const body = await parseJsonBody(request);
    const key = requireIdempotencyKey(request);
    const dossierId = requireString(body.dossierId, "dossierId")!;
    const dossier = requireDossierScope(state, user, dossierId);
    requirePermission(state, user, "escalades.creer", dossier.perimetre);
    const result = await withIdempotency(state, user, key, body, () => {
      const version = requireDossierVersion(dossier, body.versionExaminee);
      if (dossier.statut !== "en_attente") {
        throw new ApiException(409, "CONFLIT_ETAT", "Seul un dossier en attente peut être escaladé.");
      }
      const expertId = requireString(body.expertId, "expertId")!;
      const expert = state.utilisateurs.find((item) => item.id === expertId && item.actif && item.role === "gestionnaire" && item.expert);
      if (
        !expert ||
        !expert.perimetres.includes("*") && !expert.perimetres.includes(dossier.perimetre)
      ) {
        throw new ApiException(422, "VALIDATION_ECHOUEE", "Le destinataire doit être un expert actif habilité sur ce périmètre.");
      }
      const motif = requireString(body.motif, "motif")!;
      if (!Array.isArray(body.pieceIds) || !body.pieceIds.every((item) => typeof item === "string")) {
        throw new ApiException(422, "VALIDATION_ECHOUEE", "pieceIds doit être une liste d’identifiants.");
      }
      const pieceIds = body.pieceIds as string[];
      if (
        new Set(pieceIds).size !== pieceIds.length ||
        pieceIds.some((id) => !dossier.pieceIds.includes(id))
      ) {
        throw new ApiException(422, "VALIDATION_ECHOUEE", "Chaque pièce doit appartenir au dossier, sans doublon.");
      }
      if (state.escalades.some((item) => item.dossierId === dossier.id && item.etatTraitement !== "traitee")) {
        throw new ApiException(409, "CONFLIT_ETAT", "Une escalade est déjà active pour ce dossier.");
      }
      const date = new Date().toISOString();
      const escalationId = nextIdentifier(`esc-${date.slice(0, 4)}-`, state.escalades.map((item) => item.id));
      const objetEmail = requireString(body.objetEmail, "objetEmail", { required: false });
      const baseEscalade = {
        id: escalationId,
        dossierId: dossier.id,
        auteurId: user.id,
        expertId,
        motif,
        pieceIds,
        etatEnvoi: "envoyee" as const,
        etatTraitement: "a_traiter" as const,
        creeLe: date,
        evenementId: "",
      };
      const emailEnvoye = buildEscalationEmail(state, baseEscalade, dossier, objetEmail);
      const evenement = appendEvent(state, {
        type: "escalade_envoyee",
        acteurId: user.id,
        roleActeur: user.role,
        date,
        dossierId: dossier.id,
        lieA: escalationId,
        motif,
        details: {
          expertId,
          etatTraitement: "a_traiter",
          versionExaminee: version,
          emailDestinataire: emailEnvoye.destinataireEmail,
          emailObjet: emailEnvoye.objet,
        },
      });
      const escalade = {
        ...baseEscalade,
        evenementId: evenement.id,
        emailEnvoye,
      };
      state.escalades.push(escalade);
      dossier.statut = "en_expertise";
      dossier.assigneA = expertId;
      dossier.version += 1;
      dossier.modifieLe = date;
      return {
        status: 201,
        body: {
          escalade: {
            ...escalade,
            auteurNom: user.nom,
            expertNom: expert.nom,
            expertEmail: emailEnvoye.destinataireEmail,
          },
          dossier: { id: dossier.id, statut: dossier.statut, version: dossier.version },
          evenement,
        },
      };
    });
    return ok(result.body, result.status);
  }, true),

  route("get", "/escalades", (state, request) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "escalades.lire");
    const query = parseListQuery(
      request,
      ["dossierId", "expertId", "auteurId", "etatEnvoi", "etatTraitement", "dateDebut", "dateFin", "page", "pageSize", "sort"],
      ["creeLe", "etatTraitement", "id"],
      "-creeLe",
    );
    const dossierId = nonEmpty(query.values, "dossierId");
    const expertId = nonEmpty(query.values, "expertId");
    const auteurId = nonEmpty(query.values, "auteurId");
    const etatEnvoi = nonEmpty(query.values, "etatEnvoi");
    const etatTraitement = nonEmpty(query.values, "etatTraitement");
    optionalEnum(etatEnvoi, ["envoyee", "echec"], "etatEnvoi");
    optionalEnum(etatTraitement, ["a_traiter", "en_cours", "traitee"], "etatTraitement");
    const items = state.escalades
      .filter((item) => {
        const dossier = state.dossiers.find((entry) => entry.id === item.dossierId);
        if (!dossier) return false;
        const inScope = hasPermission(state, user, "escalades.lire", dossier.perimetre);
        return inScope && (user.expert ? item.expertId === user.id || item.auteurId === user.id : true);
      })
      .filter((item) => !dossierId || item.dossierId === dossierId)
      .filter((item) => !expertId || item.expertId === expertId)
      .filter((item) => !auteurId || item.auteurId === auteurId)
      .filter((item) => !etatEnvoi || item.etatEnvoi === etatEnvoi)
      .filter((item) => !etatTraitement || item.etatTraitement === etatTraitement)
      .filter((item) => inDateRange(item.creeLe, query))
      .map((item) => {
        const dossier = state.dossiers.find((entry) => entry.id === item.dossierId);
        const expertUser = state.utilisateurs.find((u) => u.id === item.expertId);
        return {
          ...item,
          referenceDossier: dossier?.reference ?? null,
          dossierStatut: dossier?.statut ?? null,
          auteurNom: state.utilisateurs.find((u) => u.id === item.auteurId)?.nom ?? item.auteurId,
          expertNom: expertUser?.nom ?? item.expertId,
          expertEmail: expertUser?.email ?? `${item.expertId}@supervision-ia.ma`,
          emailEnvoye: dossier ? buildEscalationEmail(state, item, dossier) : item.emailEnvoye,
          pieces: state.pieces
            .filter((piece) => item.pieceIds.includes(piece.id))
            .map(({ id, nom, type, statut }) => ({ id, nom, type, statut })),
        };
      });
    return ok(paginated(items, query));
  }),

  route("get", "/agents/:id/configuration", (state, request, params) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "configuration.lire");
    const agent = requireAgent(state, params.id);
    return ok({ agent: agentConfiguration(state, agent) });
  }),

  route("put", "/agents/:id/configuration", async (state, request, params) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "configuration.modifier");
    const body = await parseJsonBody(request);
    const agent = requireAgent(state, params.id);
    requireCurrentVersion(body.versionAttendue, agent.versionConfiguration, "La configuration de l’agent");
    const candidate = normalizeCandidate(state, agent, body);
    const trialId = requireString(body.essaiId, "essaiId")!;
    const trial = state.essais.find((item) => item.id === trialId && item.agentId === agent.id);
    if (!trial || trial.versionConfigurationBase !== agent.versionConfiguration) {
      throw new ApiException(422, "ESSAI_REQUIS", "Un essai concluant de cette configuration est requis.");
    }
    const candidateHash = await hashCandidate(candidate);
    if (trial.configurationCandidateHash !== candidateHash) {
      throw new ApiException(422, "ESSAI_REQUIS", "L’essai ne correspond pas à la configuration candidate.");
    }
    if (!trial.activable) {
      throw new ApiException(409, "CONFLIT_REGLES", "Les règles candidates contiennent un conflit non résolu.", {
        conflits: trial.conflits,
      });
    }

    const previousVersion = agent.versionConfiguration;
    const date = new Date().toISOString();
    agent.seuils = candidate.seuils.map((item) => {
      const original = agent.seuils.find((threshold) => threshold.id === item.id)!;
      return { ...original, valeur: item.valeur, unite: item.unite };
    });
    for (const candidateRule of candidate.regles) {
      const currentRule = state.regles.find((item) => item.id === candidateRule.id);
      if (currentRule) {
        Object.assign(currentRule, candidateRule, { version: previousVersion + 1 });
      } else {
        state.regles.push({
          ...candidateRule,
          agentId: agent.id,
          groupeConflit: null,
          version: previousVersion + 1,
        });
      }
    }
    agent.regleIds = candidate.regles.map((item) => item.id);
    agent.versionConfiguration += 1;
    agent.modifieLe = date;
    const evenement = appendEvent(state, {
      type: "configuration_agent_modifiee",
      acteurId: user.id,
      roleActeur: user.role,
      date,
      dossierId: null,
      lieA: agent.id,
      motif: null,
      details: { versionAvant: previousVersion, versionApres: agent.versionConfiguration, essaiId: trial.id },
    });
    return ok({ agent: agentConfiguration(state, agent), evenement });
  }, true),

  route("post", "/agents/:id/essai", async (state, request, params) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "agents.essayer");
    const body = await parseJsonBody(request);
    const agent = requireAgent(state, params.id);
    requireCurrentVersion(body.versionConfigurationAttendue, agent.versionConfiguration, "La configuration de l’agent");
    const candidate = normalizeCandidate(state, agent, body.configurationCandidate);
    if (!Array.isArray(body.dossierIds) || body.dossierIds.some((item) => typeof item !== "string")) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", "dossierIds doit être une liste d’identifiants.");
    }
    const dossierIds = body.dossierIds as string[];
    if (dossierIds.length === 0) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", "Un essai doit porter sur au moins un dossier.");
    }
    if (new Set(dossierIds).size !== dossierIds.length) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", "Un dossier ne peut apparaître qu’une fois dans un essai.");
    }
    for (const dossierId of dossierIds) {
      if (!state.dossiers.some((item) => item.id === dossierId)) {
        throw new ApiException(404, "RESSOURCE_INTROUVABLE", `Le dossier ${dossierId} est introuvable.`);
      }
    }
    const candidateHash = await hashCandidate(candidate);
    const { essai, created } = createTrial(state, agent, candidate, candidateHash, dossierIds);
    if (created) {
      appendEvent(state, {
        type: "configuration_agent_testee",
        acteurId: user.id,
        roleActeur: user.role,
        dossierId: null,
        lieA: agent.id,
        motif: null,
        details: {
          essaiId: essai.id,
          versionConfiguration: essai.versionConfigurationBase,
          activable: essai.activable,
          configurationCandidateHash: essai.configurationCandidateHash,
        },
      });
    }
    return ok({ essai });
  }, true),

  route("post", "/agents/:id/suspension", async (state, request, params) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "agents.suspendre");
    const body = await parseJsonBody(request);
    const key = requireIdempotencyKey(request);
    const agent = requireAgent(state, params.id);
    const result = await withIdempotency(state, user, key, body, () => {
      requireCurrentVersion(body.versionEtatAttendue, agent.versionEtat, "L’état de l’agent");
      if (agent.etat === "suspendu") throw new ApiException(409, "CONFLIT_ETAT", "L’agent est déjà suspendu.");
      const motif = requireString(body.motif, "motif")!;
      const date = new Date().toISOString();
      const before = agent.etat;
      agent.etat = "suspendu";
      agent.versionEtat += 1;
      agent.modifieLe = date;
      const evenement = appendEvent(state, {
        type: "agent_suspendu",
        acteurId: user.id,
        roleActeur: user.role,
        date,
        dossierId: null,
        lieA: agent.id,
        motif,
        details: { etatAvant: before, etatApres: agent.etat, versionEtat: agent.versionEtat },
      });
      return {
        status: 200,
        body: {
          agent: {
            id: agent.id,
            etat: agent.etat,
            versionConfiguration: agent.versionConfiguration,
            versionEtat: agent.versionEtat,
            modifieLe: agent.modifieLe,
          },
          evenement,
        },
      };
    });
    return ok(result.body, result.status);
  }, true),

  route("post", "/agents/:id/reprise", async (state, request, params) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "agents.reprendre");
    const body = await parseJsonBody(request);
    const key = requireIdempotencyKey(request);
    const agent = requireAgent(state, params.id);
    const result = await withIdempotency(state, user, key, body, () => {
      requireCurrentVersion(body.versionEtatAttendue, agent.versionEtat, "L’état de l’agent");
      if (agent.etat === "actif") throw new ApiException(409, "CONFLIT_ETAT", "L’agent est déjà actif.");
      const motif = requireString(body.motif, "motif")!;
      const date = new Date().toISOString();
      const before = agent.etat;
      agent.etat = "actif";
      agent.versionEtat += 1;
      agent.modifieLe = date;
      const evenement = appendEvent(state, {
        type: "agent_repris",
        acteurId: user.id,
        roleActeur: user.role,
        date,
        dossierId: null,
        lieA: agent.id,
        motif,
        details: { etatAvant: before, etatApres: agent.etat, versionEtat: agent.versionEtat },
      });
      return {
        status: 200,
        body: {
          agent: {
            id: agent.id,
            etat: agent.etat,
            versionConfiguration: agent.versionConfiguration,
            versionEtat: agent.versionEtat,
            modifieLe: agent.modifieLe,
          },
          evenement,
        },
      };
    });
    return ok(result.body, result.status);
  }, true),

  route("get", "/droits", (state, request) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "droits.lire");
    return ok(state.droits);
  }),

  route("put", "/droits", async (state, request) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "droits.modifier");
    const body = await parseJsonBody(request);
    requireCurrentVersion(body.versionAttendue, state.droits.version, "La matrice des droits");
    const profils = validateRightsMatrix(body.profils);
    const previousVersion = state.droits.version;
    const date = new Date().toISOString();
    state.droits = { version: previousVersion + 1, modifieLe: date, profils };
    const evenement = appendEvent(state, {
      type: "droits_modifies",
      acteurId: user.id,
      roleActeur: user.role,
      date,
      dossierId: null,
      lieA: `droits-v${state.droits.version}`,
      motif: null,
      details: { versionAvant: previousVersion, versionApres: state.droits.version },
    });
    return ok({ ...state.droits, evenementId: evenement.id });
  }, true),

  route("get", "/indicateurs/acceptation", (state, request) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "indicateurs.acceptation.lire");
    const query = parseListQuery(
      request,
      ["dateDebut", "dateFin", "agentId", "type"],
      [],
      "",
    );
    const type = nonEmpty(query.values, "type");
    validateDossierType(type);
    const agentId = nonEmpty(query.values, "agentId");
    if (agentId && !state.agents.some((item) => item.id === agentId)) {
      throw new ApiException(404, "RESSOURCE_INTROUVABLE", "L’agent demandé est introuvable.");
    }
    const filters = {
      dateDebut: nonEmpty(query.values, "dateDebut") ?? undefined,
      dateFin: nonEmpty(query.values, "dateFin") ?? undefined,
      agentId,
      type,
    };
    return ok({
      filtres: {
        dateDebut: filters.dateDebut ?? null,
        dateFin: filters.dateFin ?? null,
        agentId: filters.agentId,
        type: filters.type,
      },
      ...calculateAcceptance(state.decisions, state.propositions, state.dossiers, filters),
    });
  }),

  route("get", "/evenements", (state, request) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "evenements.lire");
    const { query, items } = selectedEvents(state, user, request, true);
    return ok(paginated(items, query));
  }),

  route("get", "/contestations", (state, request) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "contestations.lire");
    const query = parseListQuery(
      request,
      ["etat", "dossierId", "decisionId", "dateDebut", "dateFin", "page", "pageSize", "sort"],
      ["creeLe", "etat", "id"],
      "-creeLe",
    );
    const etat = nonEmpty(query.values, "etat");
    const dossierId = nonEmpty(query.values, "dossierId");
    const decisionId = nonEmpty(query.values, "decisionId");
    optionalEnum(etat, ["ouverte", "en_examen", "cloturee"], "etat");
    const items = state.contestations
      .filter((item) => !etat || item.etat === etat)
      .filter((item) => !dossierId || item.dossierId === dossierId)
      .filter((item) => !decisionId || item.decisionId === decisionId)
      .filter((item) => inDateRange(item.creeLe, query))
      .map((item) => {
        const dossier = state.dossiers.find((entry) => entry.id === item.dossierId);
        const decision = state.decisions.find((entry) => entry.id === item.decisionId);
        if (!dossier || !decision) {
          throw new ApiException(500, "ERREUR_INTERNE", `La contestation ${item.id} référence une ressource absente.`);
        }
        return {
          ...item,
          referenceDossier: dossier.reference,
          pieces: item.pieceIds.map((pieceId) => {
            const piece = state.pieces.find((entry) => entry.id === pieceId);
            if (!piece) {
              throw new ApiException(
                500,
                "ERREUR_INTERNE",
                `La contestation ${item.id} référence une pièce absente (${pieceId}).`,
              );
            }
            return {
              id: piece.id,
              type: piece.type,
              nom: piece.nom,
              statut: piece.statut,
            };
          }),
          decisionInitiale: {
            action: decision.action,
            resultat: decision.resultat,
            auteurId: decision.auteurId,
            date: decision.date,
          },
        };
      });
    return ok(paginated(items, query));
  }),

  route("get", "/exports", (state, request) => {
    const user = requireUser(request, state);
    requirePermission(state, user, "exports.creer");
    const { query, items } = selectedEvents(state, user, request, false);
    const format = query.values.get("format") ?? "csv";
    if (format !== "csv") throw new ApiException(400, "REQUETE_INVALIDE", "Le seul format d’export pris en charge est csv.");
    const columns = ["evenementId", "dateAction", "acteurId", "roleActeur", "type", "dossierId", "lieA", "motif"];
    const rows = items.map((event) => [
      event.id,
      event.dateAction,
      event.acteurId,
      event.roleActeur,
      event.type,
      event.dossierId,
      event.lieA,
      event.motif,
    ]);
    const content = [columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
    const now = new Date().toISOString();
    const appliedFilters = Object.fromEntries(
      ["dossierId", "reference", "agentId", "auteurId", "roleActeur", "type", "dateDebut", "dateFin", "lieA"]
        .map((key) => [key, query.values.get(key) ?? null]),
    );
    return ok({
      format: "csv",
      nomFichier: `evenements-uc04-${now.slice(0, 10)}.csv`,
      genereLe: now,
      filtresAppliques: appliedFilters,
      nombreLignes: rows.length,
      colonnes: columns,
      contenuCsv: content,
    });
  }),
];

export { handlers };
