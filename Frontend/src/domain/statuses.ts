import type { BusinessResult, DossierStatus, DossierType, DecisionAction } from "./types";

export const DOSSIER_STATUSES: readonly DossierStatus[] = [
  "en_attente",
  "en_expertise",
  "traite",
  "conteste",
];

export const DOSSIER_TYPES: readonly DossierType[] = [
  "remboursement",
  "facture",
  "reclamation",
];

export const DECISION_ACTIONS: readonly DecisionAction[] = [
  "valider",
  "corriger",
  "rejeter",
];

export const BUSINESS_RESULTS: readonly BusinessResult[] = [
  "remboursement_accorde",
  "remboursement_refuse",
  "complement_requis",
  "facture_acceptee",
  "facture_rejetee",
  "reclamation_acceptee",
  "reclamation_rejetee",
];

export const BUSINESS_RESULTS_BY_TYPE: Record<DossierType, readonly BusinessResult[]> = {
  remboursement: ["remboursement_accorde", "remboursement_refuse", "complement_requis"],
  facture: ["facture_acceptee", "facture_rejetee", "complement_requis"],
  reclamation: ["reclamation_acceptee", "reclamation_rejetee", "complement_requis"],
};

export const REJECTION_RESULT_BY_TYPE: Record<DossierType, BusinessResult> = {
  remboursement: "remboursement_refuse",
  facture: "facture_rejetee",
  reclamation: "reclamation_rejetee",
};
