import { createInitialState } from "./data";
import type { MockState } from "../domain/types";

export const MOCK_STORAGE_KEY = "uc04.mock-state.v1";
export const MOCK_STATE_CHANGED_EVENT = "uc04:state-changed";

export interface MockStateChangeDetail {
  action: "proposal" | "network_error" | "version_conflict" | "reset";
  dossierId?: string;
  proposalId?: string;
  version?: number;
}

function emitStateChanged(detail: MockStateChangeDetail): void {
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    window.dispatchEvent(new CustomEvent<MockStateChangeDetail>(MOCK_STATE_CHANGED_EVENT, { detail }));
  }
}

function isMockState(value: unknown): value is MockState {
  if (!value || typeof value !== "object") return false;
  const state = value as Partial<MockState>;
  const collections: (keyof MockState)[] = [
    "dossiers",
    "utilisateurs",
    "agents",
    "regles",
    "pieces",
    "propositions",
    "aiProposalTemplates",
    "justifications",
    "decisions",
    "lots",
    "escalades",
    "evenements",
    "contestations",
    "essais",
    "idempotency",
  ];
  const rights = state.droits;
  const demo = state.demo;
  return (
    collections.every((key) => Array.isArray(state[key])) &&
    Boolean(rights) &&
    typeof rights?.version === "number" &&
    Boolean(rights?.profils) &&
    Boolean(demo) &&
    typeof demo?.nextNetworkError === "boolean"
  );
}

function requireBrowserStorage(): Storage {
  if (typeof localStorage === "undefined") {
    throw new Error("Le stockage des données UC04 nécessite un navigateur.");
  }
  return localStorage;
}

export function loadState(): MockState {
  const raw = requireBrowserStorage().getItem(MOCK_STORAGE_KEY);
  if (raw === null) return createInitialState();

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("Le stockage UC04 est illisible ; réinitialisez les données de démonstration.");
    }
    throw error;
  }

  if (!isMockState(parsed)) {
    throw new Error("Le stockage UC04 ne respecte pas le format attendu ; réinitialisez les données.");
  }
  return parsed;
}

export function saveState(state: MockState): void {
  requireBrowserStorage().setItem(MOCK_STORAGE_KEY, JSON.stringify(state));
}

export function resetMockData(): void {
  requireBrowserStorage().removeItem(MOCK_STORAGE_KEY);
  emitStateChanged({ action: "reset" });
}

export function simulateNextNetworkError(): void {
  const state = loadState();
  state.demo.nextNetworkError = true;
  const date = new Date().toISOString();
  state.evenements.push({
    id: nextIdentifier("evt-", state.evenements.map((item) => item.id)),
    type: "erreur_reseau_simulee_armee",
    acteurId: "systeme",
    roleActeur: "systeme",
    dateAction: date,
    dateReception: date,
    dossierId: null,
    lieA: null,
    motif: null,
    details: { declencheur: "panneau_demo" },
  });
  saveState(state);
  emitStateChanged({ action: "network_error" });
}

export function simulateVersionConflict(dossierId: string): void {
  const state = loadState();
  const dossier = state.dossiers.find((item) => item.id === dossierId);
  if (!dossier) throw new Error(`Dossier introuvable : ${dossierId}`);

  const previousVersion = dossier.version;
  dossier.version += 1;
  dossier.modifieLe = new Date().toISOString();
  state.evenements.push({
    id: nextIdentifier("evt-", state.evenements.map((item) => item.id)),
    type: "version_dossier_modifiee_demo",
    acteurId: "systeme",
    roleActeur: "systeme",
    dateAction: dossier.modifieLe,
    dateReception: dossier.modifieLe,
    dossierId: dossier.id,
    lieA: dossier.propositionId,
    motif: "Conflit de version déclenché par le panneau de démonstration.",
    details: { versionAvant: previousVersion, versionApres: dossier.version },
  });
  saveState(state);
  emitStateChanged({ action: "version_conflict", dossierId: dossier.id, version: dossier.version });
}

export function createDemonstrationProposal(targetDossierId?: string): string {
  const state = loadState();
  const dossier = targetDossierId
    ? state.dossiers.find((item) => {
        if (item.id !== targetDossierId) return false;
        const proposal = state.propositions.find((entry) => entry.id === item.propositionId);
        const agent = proposal && state.agents.find((entry) => entry.id === proposal.agentId);
        return item.statut === "en_attente" && agent?.etat === "actif";
      })
    : state.dossiers.find((item) => {
        const proposal = state.propositions.find((entry) => entry.id === item.propositionId);
        const agent = proposal && state.agents.find((entry) => entry.id === proposal.agentId);
        return item.statut === "en_attente" && agent?.etat === "actif";
      });
  if (!dossier) throw new Error("Aucun dossier en attente ne peut recevoir une proposition de démonstration.");

  const previousProposal = state.propositions.find((item) => item.id === dossier.propositionId);
  const template = state.aiProposalTemplates.find((item) => item.dossierId === dossier.id);
  const agent = previousProposal && state.agents.find((item) => item.id === previousProposal.agentId);
  if (
    !previousProposal ||
    !template ||
    !agent ||
    !state.justifications.some((item) => item.id === previousProposal.justificationId)
  ) {
    throw new Error(`Données de proposition incomplètes pour le dossier ${dossier.id}.`);
  }

  const date = new Date().toISOString();
  const id = nextIdentifier("prop-", state.propositions.map((item) => item.id));
  const proposal = {
    ...template,
    id,
    date,
    versionRegles: agent.versionConfiguration,
  };
  state.propositions.push(proposal);
  dossier.propositionId = proposal.id;
  dossier.version += 1;
  dossier.modifieLe = date;
  state.evenements.push({
    id: nextIdentifier("evt-", state.evenements.map((item) => item.id)),
    type: "proposition_emise",
    acteurId: agent.id,
    roleActeur: "agent",
    dateAction: date,
    dateReception: date,
    dossierId: dossier.id,
    lieA: proposal.id,
    motif: null,
    details: { versionRegles: proposal.versionRegles, propositionPrecedenteId: previousProposal.id },
  });
  saveState(state);
  emitStateChanged({
    action: "proposal",
    dossierId: dossier.id,
    proposalId: proposal.id,
    version: dossier.version,
  });
  return proposal.id;
}

export function nextIdentifier(prefix: string, identifiers: string[]): string {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped}(\\d+)$`);
  const maximum = identifiers.reduce((highest, identifier) => {
    const match = pattern.exec(identifier);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  return `${prefix}${String(maximum + 1).padStart(4, "0")}`;
}
