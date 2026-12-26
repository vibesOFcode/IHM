import { BUSINESS_RESULTS } from "../domain/statuses";
import type { Agent, AgentTrial, MockState, Rule } from "../domain/types";
import { ApiException } from "./errors";
import { isComplete } from "./read-models";
import { nextIdentifier } from "./store";

export interface CandidateConfiguration {
  seuils: { id: string; valeur: number; unite: string }[];
  regles: {
    id: string;
    nom: string;
    condition: string;
    resultat: Rule["resultat"];
    exception: string | null;
    active: boolean;
  }[];
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function normalizeCandidate(
  state: MockState,
  agent: Agent,
  input: unknown,
): CandidateConfiguration {
  const candidate = record(input);
  if (!candidate || !Array.isArray(candidate.seuils) || !Array.isArray(candidate.regles)) {
    throw new ApiException(422, "VALIDATION_ECHOUEE", "La configuration candidate doit contenir seuils et regles.");
  }

  const seenThresholds = new Set<string>();
  const providedThresholds = candidate.seuils.map((value) => {
    const item = record(value);
    if (!item || typeof item.id !== "string" || typeof item.unite !== "string" || typeof item.valeur !== "number") {
      throw new ApiException(422, "VALIDATION_ECHOUEE", "Chaque seuil doit avoir un identifiant, une valeur et une unité.");
    }
    if (seenThresholds.has(item.id)) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", `Le seuil ${item.id} est présent plusieurs fois.`);
    }
    seenThresholds.add(item.id);
    const original = agent.seuils.find((threshold) => threshold.id === item.id);
    if (!original) throw new ApiException(422, "VALIDATION_ECHOUEE", `Le seuil ${item.id} n’existe pas.`);
    if (item.unite !== original.unite || item.valeur < original.minimum || item.valeur > original.maximum) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", `La valeur du seuil ${item.id} est hors plage.`);
    }
    return { id: item.id, valeur: item.valeur, unite: item.unite };
  });
  const seuils = agent.seuils.map((threshold) => {
    const candidateThreshold = providedThresholds.find((item) => item.id === threshold.id);
    return candidateThreshold ?? { id: threshold.id, valeur: threshold.valeur, unite: threshold.unite };
  });

  const knownRules = state.regles.filter((rule) => rule.agentId === agent.id);
  const seenRules = new Set<string>();
  const providedRules = candidate.regles.map((value) => {
    const item = record(value);
    if (
      !item ||
      typeof item.id !== "string" ||
      item.id.trim().length === 0 ||
      typeof item.nom !== "string" ||
      item.nom.trim().length === 0 ||
      typeof item.condition !== "string" ||
      item.condition.trim().length === 0 ||
      typeof item.resultat !== "string" ||
      typeof item.active !== "boolean" ||
      !(item.exception === null || typeof item.exception === "string")
    ) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", "Chaque règle candidate doit respecter le format du contrat.");
    }
    if (!BUSINESS_RESULTS.includes(item.resultat as (typeof BUSINESS_RESULTS)[number])) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", `Le résultat de la règle ${item.id} est inconnu.`);
    }
    if (seenRules.has(item.id)) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", `La règle ${item.id} est présente plusieurs fois.`);
    }
    const original = knownRules.find((rule) => rule.id === item.id);
    const globalRule = state.regles.find((rule) => rule.id === item.id);
    if (globalRule && !original) {
      throw new ApiException(422, "VALIDATION_ECHOUEE", `La règle ${item.id} appartient à un autre agent.`);
    }
    seenRules.add(item.id);
    return {
      id: item.id,
      nom: item.nom.trim(),
      condition: item.condition.trim(),
      resultat: item.resultat as Rule["resultat"],
      exception: item.exception,
      active: item.active,
    };
  });
  const regles = knownRules.map((rule) => providedRules.find((item) => item.id === rule.id) ?? {
    id: rule.id,
    nom: rule.nom,
    condition: rule.condition,
    resultat: rule.resultat,
    exception: rule.exception,
    active: rule.active,
  });
  regles.push(...providedRules.filter((rule) => !knownRules.some((item) => item.id === rule.id)));

  return { seuils, regles };
}

export async function hashCandidate(candidate: CandidateConfiguration): Promise<string> {
  const content = JSON.stringify(candidate);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  const hash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `sha256:${hash}`;
}

export function findRuleConflicts(
  state: MockState,
  agent: Agent,
  candidate: CandidateConfiguration,
) {
  const groups = new Map<string, { ids: string[]; results: Set<Rule["resultat"]> }>();
  for (const rule of candidate.regles) {
    if (!rule.active) continue;
    const original = state.regles.find((item) => item.id === rule.id);
    const relatedRule = state.regles.find(
      (item) => item.agentId === agent.id && item.condition === rule.condition && item.groupeConflit,
    );
    const conflictGroup = original?.groupeConflit ?? relatedRule?.groupeConflit ?? `condition:${rule.condition}`;
    const group = groups.get(conflictGroup) ?? { ids: [], results: new Set<Rule["resultat"]>() };
    group.ids.push(rule.id);
    group.results.add(rule.resultat);
    groups.set(conflictGroup, group);
  }
  return [...groups.entries()]
    .filter(([, group]) => group.ids.length > 1 && group.results.size > 1)
    .map(([groupe, group]) => ({
      groupe,
      regleIds: group.ids,
      resultats: [...group.results],
    }));
}

function ruleApplies(
  rule: CandidateConfiguration["regles"][number],
  state: MockState,
  dossierId: string,
): boolean {
  const dossier = state.dossiers.find((item) => item.id === dossierId);
  if (!dossier) return false;
  const currentProposal = dossier.propositionId
    ? state.propositions.find((item) => item.id === dossier.propositionId)
    : undefined;
  if (rule.exception === "piece_facture_absente" && !isComplete(state, dossier)) return false;

  if (rule.condition === "montant <= plafond") return dossier.type === "remboursement";
  if (rule.condition === "montant_facture == montant_commande") {
    return dossier.type === "facture" && currentProposal?.decisionProposee === "facture_acceptee";
  }
  if (rule.condition === "montant_facture != montant_commande") {
    return dossier.type === "facture" && currentProposal?.decisionProposee === "facture_rejetee";
  }
  if (rule.condition.toLocaleLowerCase().includes("reclamation")) return dossier.type === "reclamation";
  return false;
}

export function createTrial(
  state: MockState,
  agent: Agent,
  candidate: CandidateConfiguration,
  candidateHash: string,
  dossierIds: string[],
): { essai: AgentTrial; created: boolean } {
  const previous = state.essais.find(
    (trial) =>
      trial.agentId === agent.id &&
      trial.versionConfigurationBase === agent.versionConfiguration &&
      trial.configurationCandidateHash === candidateHash &&
      Date.now() - Date.parse(trial.essayeLe) < 2000 &&
      JSON.stringify(trial.resultats.map((item) => item.dossierId)) === JSON.stringify(dossierIds),
  );
  if (previous) return { essai: previous, created: false };

  const conflicts = findRuleConflicts(state, agent, candidate);
  const results = dossierIds.map((dossierId) => {
    const dossier = state.dossiers.find((item) => item.id === dossierId);
    if (!dossier) throw new ApiException(404, "RESSOURCE_INTROUVABLE", `Le dossier ${dossierId} est introuvable.`);
    const applicableRules = candidate.regles.filter(
      (rule) => rule.active && ruleApplies(rule, state, dossierId),
    );
    const missingPiece = !isComplete(state, dossier);
    const warnings = [
      ...(missingPiece ? ["piece_justificative_a_verifier"] : []),
      ...(applicableRules.length === 0 && candidate.regles.some((rule) => rule.active)
        ? ["aucune_regle_simulee"]
        : []),
    ];
    return {
      dossierId,
      decisionProposee: applicableRules[0]?.resultat ?? null,
      reglesAppliquees: applicableRules.map((rule) => rule.id),
      ...(warnings.length > 0 ? { avertissements: warnings } : {}),
    };
  });
  const trial: AgentTrial = {
    id: nextIdentifier("ess-", state.essais.map((item) => item.id)),
    agentId: agent.id,
    versionConfigurationBase: agent.versionConfiguration,
    configurationCandidateHash: candidateHash,
    configurationCandidate: candidate,
    essayeLe: new Date().toISOString(),
    activable: conflicts.length === 0,
    conflits: conflicts,
    resultats: results,
  };
  state.essais.push(trial);
  return { essai: trial, created: true };
}
