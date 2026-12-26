export type UserRole = "gestionnaire" | "administrateur" | "auditeur";
export type EventRole = UserRole | "agent" | "systeme";
export type DossierStatus = "en_attente" | "en_expertise" | "traite" | "conteste";
export type DossierType = "remboursement" | "facture" | "reclamation";
export type BusinessResult =
  | "remboursement_accorde"
  | "remboursement_refuse"
  | "complement_requis"
  | "facture_acceptee"
  | "facture_rejetee"
  | "reclamation_acceptee"
  | "reclamation_rejetee";
export type DecisionAction = "valider" | "corriger" | "rejeter";

export interface User {
  id: string;
  nom: string;
  email?: string;
  role: UserRole;
  expert: boolean;
  perimetres: string[];
  actif: boolean;
}

export interface Piece {
  id: string;
  dossierId: string;
  type: string;
  nom: string;
  statut: "disponible" | "manquante";
  obligatoire: boolean;
  sourceUrl: string | null;
}

export interface PropositionSeed {
  id: string;
  dossierId: string;
  agentId: string;
  decisionProposee: BusinessResult;
  justificationId: string;
  date: string;
  versionRegles: number;
}

export interface AppliedRuleSummary {
  id: string;
  nom: string;
  condition: string;
  resultat: BusinessResult;
  exception: string | null;
  active: boolean;
  version: number;
  enConflit?: boolean;
}

export interface Proposition {
  id: string;
  dossierId: string;
  agentId: string;
  agentNom?: string;
  agentEtat?: "actif" | "suspendu";
  decisionProposee: BusinessResult;
  justification: string;
  faits: {
    description: string;
    valeur: string;
    sourcePieceId: string | null;
  }[];
  reglesAppliquees?: AppliedRuleSummary[];
  date: string;
  versionRegles: number;
}

export interface Dossier {
  id: string;
  reference: string;
  type: DossierType;
  statut: DossierStatus;
  perimetre: string;
  version: number;
  assigneA: string | null;
  creeLe: string;
  modifieLe: string;
  propositionId: string | null;
  decisionIds: string[];
  pieceIds: string[];
  complet: boolean;
  montant?: { valeur: number; devise: string };
}

export interface Decision {
  id: string;
  dossierId: string;
  propositionId: string;
  versionExaminee: number;
  auteurId: string;
  auteurRole: "gestionnaire";
  action: DecisionAction;
  resultat: BusinessResult;
  motif: string | null;
  date: string;
  evenementId: string;
  annulationEvenementId: string | null;
  lotId: string | null;
}

export interface LotResult {
  dossierId: string;
  statut: "valide" | "exclu" | "echec";
  code?: string;
  message?: string;
  decisionId?: string;
  evenementId?: string;
  versionApres?: number;
}

export interface Lot {
  id: string;
  auteurId: string;
  creeLe: string;
  dossierIds: string[];
  resultats: LotResult[];
}

export interface EscalationEmail {
  id: string;
  destinataireNom: string;
  destinataireEmail: string;
  expediteurNom: string;
  expediteurEmail: string;
  objet: string;
  corps: string;
  piecesJointes: { id: string; nom: string; reference: string }[];
  envoyeLe: string;
  statutEnvoi: "envoye" | "echec";
}

export interface Escalade {
  id: string;
  dossierId: string;
  auteurId: string;
  expertId: string;
  motif: string;
  pieceIds: string[];
  etatEnvoi: "envoyee" | "echec";
  etatTraitement: "a_traiter" | "en_cours" | "traitee";
  creeLe: string;
  evenementId: string;
  emailEnvoye?: EscalationEmail;
}

export interface Rule {
  id: string;
  agentId: string;
  nom: string;
  condition: string;
  resultat: BusinessResult;
  exception: string | null;
  active: boolean;
  version: number;
  groupeConflit: string | null;
}

export interface AgentThreshold {
  id: string;
  valeur: number;
  unite: string;
  minimum: number;
  maximum: number;
  effet: string;
}

export interface Agent {
  id: string;
  nom: string;
  etat: "actif" | "suspendu";
  versionConfiguration: number;
  versionEtat: number;
  seuils: AgentThreshold[];
  regleIds: string[];
  modifieLe: string;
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

export interface Contestation {
  id: string;
  dossierId: string;
  decisionId: string;
  motif: string;
  pieceIds: string[];
  etat: "ouverte" | "en_examen" | "cloturee";
  creeLe: string;
}

export interface RoleGrant {
  permissions: string[];
  perimetres: string[];
}

export interface RightsMatrix {
  version: number;
  modifieLe: string;
  profils: Record<UserRole, RoleGrant>;
}

export interface Justification {
  id: string;
  texte: string;
  faits: Proposition["faits"];
}

export interface AiProposalTemplate extends Omit<PropositionSeed, "date"> {
  date: string;
}

export interface AgentTrial {
  id: string;
  agentId: string;
  versionConfigurationBase: number;
  configurationCandidateHash: string;
  configurationCandidate: {
    seuils: Pick<AgentThreshold, "id" | "valeur" | "unite">[];
    regles: Omit<Rule, "version" | "agentId" | "groupeConflit">[];
  };
  essayeLe: string;
  activable: boolean;
  conflits: { groupe: string; regleIds: string[]; resultats: BusinessResult[] }[];
  resultats: {
    dossierId: string;
    decisionProposee: BusinessResult | null;
    reglesAppliquees: string[];
    avertissements?: string[];
  }[];
}

export interface IdempotencyRecord {
  key: string;
  actorId: string;
  fingerprint: string;
  status: number;
  response: unknown;
}

export interface MockState {
  dossiers: Dossier[];
  utilisateurs: User[];
  agents: Agent[];
  regles: Rule[];
  droits: RightsMatrix;
  pieces: Piece[];
  propositions: PropositionSeed[];
  aiProposalTemplates: AiProposalTemplate[];
  justifications: Justification[];
  decisions: Decision[];
  lots: Lot[];
  escalades: Escalade[];
  evenements: AuditEvent[];
  contestations: Contestation[];
  essais: AgentTrial[];
  idempotency: IdempotencyRecord[];
  demo: {
    nextNetworkError: boolean;
  };
}

export interface ApiErrorBody {
  erreur: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
    correlationId: string;
  };
}
