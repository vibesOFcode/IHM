import { nextIdentifier } from "./store";
import type { AuditEvent, Decision, DecisionAction, Dossier, MockState, PropositionSeed, User } from "../domain/types";

export function appendEvent(
  state: MockState,
  values: Omit<AuditEvent, "id" | "dateAction" | "dateReception"> & {
    date?: string;
    dateReception?: string | null;
  },
): AuditEvent {
  const date = values.date ?? new Date().toISOString();
  const event: AuditEvent = {
    id: nextIdentifier("evt-", state.evenements.map((item) => item.id)),
    type: values.type,
    acteurId: values.acteurId,
    roleActeur: values.roleActeur,
    dateAction: date,
    dateReception: values.dateReception === undefined ? date : values.dateReception,
    dossierId: values.dossierId,
    lieA: values.lieA,
    motif: values.motif,
    details: values.details,
  };
  state.evenements.push(event);
  return event;
}

export function recordHumanDecision(
  state: MockState,
  user: User,
  dossier: Dossier,
  proposal: PropositionSeed,
  versionExaminee: number,
  action: DecisionAction,
  resultat: Decision["resultat"],
  motif: string | null,
  lotId: string | null = null,
): { decision: Decision; evenement: AuditEvent } {
  const date = new Date().toISOString();
  const decisionId = nextIdentifier("dec-", state.decisions.map((item) => item.id));
  const eventType = action === "valider"
    ? "decision_validee"
    : action === "corriger"
      ? "decision_corrigee"
      : "decision_rejetee";
  const evenement = appendEvent(state, {
    type: eventType,
    acteurId: user.id,
    roleActeur: user.role,
    date,
    dossierId: dossier.id,
    lieA: proposal.id,
    motif,
    details: {
      decisionId,
      action,
      resultat,
      versionExaminee,
      versionRegles: proposal.versionRegles,
      ...(lotId ? { lotId } : {}),
    },
  });
  const decision: Decision = {
    id: decisionId,
    dossierId: dossier.id,
    propositionId: proposal.id,
    versionExaminee,
    auteurId: user.id,
    auteurRole: "gestionnaire",
    action,
    resultat,
    motif,
    date,
    evenementId: evenement.id,
    annulationEvenementId: null,
    lotId,
  };
  state.decisions.push(decision);
  dossier.decisionIds.push(decision.id);
  dossier.statut = "traite";
  dossier.version += 1;
  dossier.modifieLe = date;

  if (user.expert) {
    for (const escalation of state.escalades) {
      if (escalation.dossierId === dossier.id && escalation.expertId === user.id) {
        escalation.etatTraitement = "traitee";
      }
    }
  }

  return { decision, evenement };
}
