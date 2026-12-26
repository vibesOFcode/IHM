import type {
  AppliedRuleSummary,
  Dossier,
  Escalade,
  EscalationEmail,
  MockState,
  PropositionSeed,
} from "../domain/types";
import { ApiException } from "./errors";

function resolveUserName(state: MockState, userId: string | null): string | null {
  if (!userId) return null;
  return state.utilisateurs.find((item) => item.id === userId)?.nom ?? null;
}

const DEFAULT_EMAILS: Record<string, string> = {
  "usr-salma": "salma.elidrissi@supervision-ia.ma",
  "usr-noura": "noura.benali@supervision-ia.ma",
  "usr-amine": "amine.essoussi@supervision-ia.ma",
  "usr-leila": "leila.haddad@supervision-ia.ma",
};

const BUSINESS_RESULT_LABELS: Record<string, string> = {
  remboursement_accorde: "Remboursement accordé",
  remboursement_refuse: "Remboursement refusé",
  complement_requis: "Complément requis",
  facture_acceptee: "Facture acceptée",
  facture_rejetee: "Facture rejetée",
  reclamation_acceptee: "Réclamation acceptée",
  reclamation_rejetee: "Réclamation rejetée",
};

const DOSSIER_TYPE_LABELS: Record<string, string> = {
  remboursement: "Remboursement",
  facture: "Facture",
  reclamation: "Réclamation",
};

function resolveUserEmail(state: MockState, userId: string): string {
  const user = state.utilisateurs.find((item) => item.id === userId);
  return user?.email ?? DEFAULT_EMAILS[userId] ?? `${userId}@supervision-ia.ma`;
}

export function buildEscalationEmail(
  state: MockState,
  escalade: Escalade,
  dossier: Dossier,
  customSubject?: string | null,
): EscalationEmail {
  if (escalade.emailEnvoye) return escalade.emailEnvoye;
  const expediteurNom = resolveUserName(state, escalade.auteurId) ?? escalade.auteurId;
  const destinataireNom = resolveUserName(state, escalade.expertId) ?? escalade.expertId;
  const expediteurEmail = resolveUserEmail(state, escalade.auteurId);
  const destinataireEmail = resolveUserEmail(state, escalade.expertId);
  const piecesJointes = state.pieces
    .filter((piece) => escalade.pieceIds.includes(piece.id))
    .map((piece) => ({
      id: piece.id,
      nom: piece.nom,
      reference: piece.sourceUrl?.split("/").pop() ?? piece.id,
    }));
  const proposal = dossier.propositionId
    ? state.propositions.find((p) => p.id === dossier.propositionId)
    : undefined;
  const amountLine = dossier.montant
    ? `${new Intl.NumberFormat("fr-FR", {
        minimumFractionDigits: Number.isInteger(dossier.montant.valeur) ? 0 : 2,
        maximumFractionDigits: 2,
      }).format(dossier.montant.valeur)} ${dossier.montant.devise}`
    : "Non précisé";
  const typeLabel = DOSSIER_TYPE_LABELS[dossier.type] ?? dossier.type;
  const proposalLabel = proposal
    ? BUSINESS_RESULT_LABELS[proposal.decisionProposee] ?? proposal.decisionProposee
    : null;
  const objet =
    customSubject?.trim() ||
    `[Escalade UC04] Dossier ${dossier.reference} — Demande d’avis expert`;
  const corps = [
    `Bonjour ${destinataireNom},`,
    "",
    `Je sollicite votre avis d’expert sur le dossier ${dossier.reference} (${typeLabel}, montant : ${amountLine}, version v${dossier.version}).`,
    proposal && proposalLabel
      ? `Proposition IA actuelle : ${proposalLabel} (règles v${proposal.versionRegles}).`
      : "",
    "",
    `Motif de l’escalade :`,
    escalade.motif,
    "",
    piecesJointes.length > 0
      ? `Pièces jointes (${piecesJointes.length}) : ${piecesJointes.map((p) => `${p.nom} (${p.reference})`).join(", ")}.`
      : "Aucune pièce jointe sélectionnée.",
    "",
    `Cordialement,`,
    expediteurNom,
  ]
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n");

  return {
    id: `mail-${escalade.id}`,
    destinataireNom,
    destinataireEmail,
    expediteurNom,
    expediteurEmail,
    objet,
    corps,
    piecesJointes,
    envoyeLe: escalade.creeLe,
    statutEnvoi: escalade.etatEnvoi === "envoyee" ? "envoye" : "echec",
  };
}

function resolveAppliedRules(state: MockState, seed: PropositionSeed): AppliedRuleSummary[] {
  const agent = state.agents.find((item) => item.id === seed.agentId);
  if (!agent) return [];
  const agentRules = state.regles.filter((rule) => agent.regleIds.includes(rule.id));
  const justification = state.justifications.find((item) => item.id === seed.justificationId);
  const conflictMentioned = Boolean(
    justification?.faits.some((fact) => fact.description.toLocaleLowerCase().includes("conflit")),
  );

  // Detect active conflict groups for this agent
  const activeGroupResults = new Map<string, Set<string>>();
  for (const rule of agentRules) {
    if (!rule.active || !rule.groupeConflit) continue;
    const set = activeGroupResults.get(rule.groupeConflit) ?? new Set<string>();
    set.add(rule.resultat);
    activeGroupResults.set(rule.groupeConflit, set);
  }

  const matched = agentRules.filter((rule) => {
    if (conflictMentioned && rule.groupeConflit) return true;
    return rule.resultat === seed.decisionProposee || (rule.exception !== null && seed.decisionProposee === "complement_requis");
  });

  const selected = matched.length > 0 ? matched : agentRules.filter((rule) => rule.active);
  return selected.map((rule) => ({
    id: rule.id,
    nom: rule.nom,
    condition: rule.condition,
    resultat: rule.resultat,
    exception: rule.exception,
    active: rule.active,
    version: seed.versionRegles,
    enConflit: Boolean(
      rule.active && rule.groupeConflit && (activeGroupResults.get(rule.groupeConflit)?.size ?? 0) > 1,
    ),
  }));
}

export function getProposal(state: MockState, seed: PropositionSeed) {
  const justification = state.justifications.find((item) => item.id === seed.justificationId);
  if (!justification) {
    throw new ApiException(500, "ERREUR_INTERNE", `La justification ${seed.justificationId} est absente des données.`);
  }
  const agent = state.agents.find((item) => item.id === seed.agentId);
  return {
    id: seed.id,
    dossierId: seed.dossierId,
    agentId: seed.agentId,
    agentNom: agent?.nom ?? seed.agentId,
    agentEtat: agent?.etat ?? "actif",
    decisionProposee: seed.decisionProposee,
    justification: justification.texte,
    faits: justification.faits,
    reglesAppliquees: resolveAppliedRules(state, seed),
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
  const agent = proposal ? state.agents.find((item) => item.id === proposal.agentId) : undefined;
  return {
    id: dossier.id,
    reference: dossier.reference,
    type: dossier.type,
    statut: dossier.statut,
    perimetre: dossier.perimetre,
    version: dossier.version,
    assigneA: dossier.assigneA,
    assigneNom: resolveUserName(state, dossier.assigneA),
    montant: dossier.montant ?? null,
    complet: isComplete(state, dossier),
    motifsIneligibilite: eligibilityReasons(state, dossier),
    propositionCourante: proposal
      ? {
          id: proposal.id,
          agentId: proposal.agentId,
          agentNom: agent?.nom ?? proposal.agentId,
          agentEtat: agent?.etat ?? "actif",
          decisionProposee: proposal.decisionProposee,
          date: proposal.date,
          versionRegles: proposal.versionRegles,
        }
      : null,
    creeLe: dossier.creeLe,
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
  const activeEscalation = state.escalades.find(
    (item) => item.dossierId === dossier.id && item.etatTraitement !== "traitee",
  );
  const contestation = state.contestations.find((item) => item.dossierId === dossier.id);

  return {
    ...publicFields,
    assigneNom: resolveUserName(state, dossier.assigneA),
    complet: isComplete(state, dossier),
    motifsIneligibilite: eligibilityReasons(state, dossier),
    pieces: state.pieces.filter((piece) => pieceIds.includes(piece.id)),
    propositionCourante: proposal ? getProposal(state, proposal) : null,
    decisions: state.decisions
      .filter((item) => decisionIds.includes(item.id))
      .map((item) => ({
        ...item,
        auteurNom: resolveUserName(state, item.auteurId) ?? item.auteurId,
      })),
    escaladeActive: activeEscalation
      ? {
          ...activeEscalation,
          auteurNom: resolveUserName(state, activeEscalation.auteurId) ?? activeEscalation.auteurId,
          expertNom: resolveUserName(state, activeEscalation.expertId) ?? activeEscalation.expertId,
          expertEmail: resolveUserEmail(state, activeEscalation.expertId),
          emailEnvoye: buildEscalationEmail(state, activeEscalation, dossier),
        }
      : null,
    contestation: contestation ?? null,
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

  const dossier = event.dossierId ? state.dossiers.find((item) => item.id === event.dossierId) : undefined;
  if (!dossier?.propositionId) return null;
  return state.propositions.find((item) => item.id === dossier.propositionId)?.agentId ?? null;
}
