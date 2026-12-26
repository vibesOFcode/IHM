import type {
  AppliedRuleSummary,
  BusinessResult,
  DecisionAction,
  DossierStatus,
  DossierType,
  EscalationEmail,
  EventRole,
  UserRole,
} from "../domain/types";

export type { EscalationEmail };

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface UserSummary {
  id: string;
  nom: string;
  email?: string;
  role: UserRole;
  expert: boolean;
  perimetres: string[];
  actif: boolean;
}

export interface AgentSummary {
  id: string;
  nom: string;
  etat: "actif" | "suspendu";
  versionConfiguration: number;
  versionEtat: number;
  modifieLe: string;
}

export interface Money {
  valeur: number;
  devise: string;
}

export interface ProposalSummary {
  id: string;
  agentId: string;
  agentNom: string;
  agentEtat: "actif" | "suspendu";
  decisionProposee: BusinessResult;
  date: string;
  versionRegles: number;
}

export interface DossierListItem {
  id: string;
  reference: string;
  type: DossierType;
  statut: DossierStatus;
  perimetre: string;
  version: number;
  assigneA: string | null;
  assigneNom: string | null;
  montant: Money | null;
  complet: boolean;
  motifsIneligibilite: string[];
  propositionCourante: ProposalSummary | null;
  creeLe: string;
  modifieLe: string;
}

export interface PieceView {
  id: string;
  dossierId: string;
  type: string;
  nom: string;
  statut: "disponible" | "manquante";
  obligatoire: boolean;
  sourceUrl: string | null;
}

export interface Fact {
  description: string;
  valeur: string;
  sourcePieceId: string | null;
}

export interface ProposalDetail extends ProposalSummary {
  dossierId: string;
  justification: string;
  faits: Fact[];
  reglesAppliquees: AppliedRuleSummary[];
}

export interface DecisionView {
  id: string;
  dossierId: string;
  propositionId: string;
  versionExaminee: number;
  auteurId: string;
  auteurNom: string;
  auteurRole: "gestionnaire";
  action: DecisionAction;
  resultat: BusinessResult;
  motif: string | null;
  date: string;
  evenementId: string;
  annulationEvenementId: string | null;
  lotId: string | null;
}

export interface EscalationView {
  id: string;
  dossierId: string;
  auteurId: string;
  auteurNom: string;
  expertId: string;
  expertNom: string;
  expertEmail?: string;
  motif: string;
  pieceIds: string[];
  etatEnvoi: "envoyee" | "echec";
  etatTraitement: "a_traiter" | "en_cours" | "traitee";
  creeLe: string;
  evenementId: string;
  referenceDossier?: string | null;
  dossierStatut?: DossierStatus | null;
  pieces?: { id: string; nom: string; type: string; statut: string }[];
  emailEnvoye?: EscalationEmail;
}

export interface ContestationView {
  id: string;
  dossierId: string;
  decisionId: string;
  motif: string;
  pieceIds: string[];
  etat: "ouverte" | "en_examen" | "cloturee";
  creeLe: string;
}

export interface DossierDetail extends Omit<DossierListItem, "propositionCourante"> {
  pieces: PieceView[];
  propositionCourante: ProposalDetail | null;
  decisions: DecisionView[];
  escaladeActive: EscalationView | null;
  contestation: ContestationView | null;
}

export interface AuditEvent {
  id: string;
  type: string;
  acteurId: string;
  roleActeur: EventRole;
  dateAction: string;
  dateReception: string | null;
  dossierId: string | null;
  lieA: string | null;
  motif: string | null;
  details: Record<string, unknown>;
}

export interface LotResultView {
  dossierId: string;
  statut: "valide" | "exclu" | "echec";
  code?: string;
  message?: string;
  decisionId?: string;
  evenementId?: string;
  versionApres?: number;
}

export interface LotView {
  id: string;
  auteurId: string;
  creeLe: string;
  dossierIds: string[];
  resultats: LotResultView[];
}

export interface DecisionResponse {
  decision: DecisionView;
  dossier: { id: string; reference: string; statut: DossierStatus; version: number };
  evenement: AuditEvent;
}
