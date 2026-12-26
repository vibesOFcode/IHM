import type { Dossier, MockState, PropositionSeed } from "../domain/types";
import { ApiException } from "./errors";

export function getProposal(state: MockState, seed: PropositionSeed) {
  const justification = state.justifications.find((item) => item.id === seed.justificationId);
  if (!justification) {
    throw new ApiException(500, "ERREUR_INTERNE", `La justification ${seed.justificationId} est absente des données.`);
  }
  return {
    id: seed.id,
    dossierId: seed.dossierId,
    agentId: seed.agentId,
    decisionProposee: seed.decisionProposee,
    justification: justification.texte,
    faits: justification.faits,
    date: seed.date,
    versionRegles: seed.versionRegles,
  };
}

export function eligibilityReasons(state: MockState, dossier: Dossier): string[] {
  const reasons: string[] = [];
  if (dossier.statut !== "en_attente") reasons.push("DOSSIER_NON_EN_ATTENTE");
  if (!isComplete(state, dossier)) reasons.push("PIECE_OBLIGATOIRE_MANQUANTE");
  if (!dossier.propositionId) reasons.push("PROPOSITION_ABSENTE");
  return reasons;
}

export function isComplete(state: MockState, dossier: Dossier): boolean {
  return !state.pieces.some(
    (piece) => dossier.pieceIds.includes(piece.id) && piece.obligatoire && piece.statut === "manquante",
  );
}

export function dossierListItem(state: MockState, dossier: Dossier) {
  const proposal = dossier.propositionId
    ? state.propositions.find((item) => item.id === dossier.propositionId)
    : undefined;
  return {
    id: dossier.id,
    reference: dossier.reference,
    type: dossier.type,
    statut: dossier.statut,
    perimetre: dossier.perimetre,
    version: dossier.version,
    assigneA: dossier.assigneA,
    complet: isComplete(state, dossier),
    motifsIneligibilite: eligibilityReasons(state, dossier),
    propositionCourante: proposal
      ? {
          id: proposal.id,
          agentId: proposal.agentId,
          decisionProposee: proposal.decisionProposee,
          date: proposal.date,
          versionRegles: proposal.versionRegles,
        }
      : null,
    modifieLe: dossier.modifieLe,
  };
}

export function dossierDetail(state: MockState, dossier: Dossier) {
  const { propositionId, decisionIds, pieceIds, ...publicFields } = dossier;
  const proposal = propositionId
    ? state.propositions.find((item) => item.id === propositionId)
    : undefined;
  if (propositionId && !proposal) {
    throw new ApiException(500, "ERREUR_INTERNE", `La proposition ${propositionId} est absente des données.`);
  }
  return {
    ...publicFields,
    complet: isComplete(state, dossier),
    motifsIneligibilite: eligibilityReasons(state, dossier),
    pieces: state.pieces.filter((piece) => pieceIds.includes(piece.id)),
    propositionCourante: proposal ? getProposal(state, proposal) : null,
    decisions: state.decisions.filter((item) => decisionIds.includes(item.id)),
  };
}

export function eventAgentId(state: MockState, event: MockState["evenements"][number]): string | null {
  if (event.lieA && state.agents.some((agent) => agent.id === event.lieA)) return event.lieA;
  const linkedProposal = state.propositions.find((item) => item.id === event.lieA);
  if (linkedProposal) return linkedProposal.agentId;

  const decisionId = event.lieA ?? (typeof event.details.decisionId === "string" ? event.details.decisionId : null);
  const decision = decisionId && state.decisions.find((item) => item.id === decisionId);
  if (decision) return state.propositions.find((item) => item.id === decision.propositionId)?.agentId ?? null;

  const lot = event.lieA && state.lots.find((item) => item.id === event.lieA);
  if (lot) {
    for (const result of lot.resultats) {
      if (!result.decisionId) continue;
      const lotDecision = state.decisions.find((item) => item.id === result.decisionId);
      const agentId = lotDecision && state.propositions.find((item) => item.id === lotDecision.propositionId)?.agentId;
      if (agentId) return agentId;
    }
    return null;
  }

  const dossier = event.dossierId && state.dossiers.find((item) => item.id === event.dossierId);
  if (!dossier?.propositionId) return null;
  return state.propositions.find((item) => item.id === dossier.propositionId)?.agentId ?? null;
}
