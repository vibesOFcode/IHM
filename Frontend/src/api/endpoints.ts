import { apiRequest } from "./client";
import type {
  AgentSummary,
  AuditEvent,
  DecisionResponse,
  DossierDetail,
  DossierListItem,
  EscalationView,
  LotView,
  Paginated,
  UserSummary,
} from "./types";
import type { BusinessResult, DecisionAction, DossierStatus, DossierType } from "../domain/types";

export interface DossierListFilters {
  q?: string;
  statut?: DossierStatus | "";
  type?: DossierType | "";
  agentId?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export function fetchUsers(userId: string, signal?: AbortSignal) {
  return apiRequest<{ items: UserSummary[]; total: number }>("/utilisateurs", { userId, signal });
}

export function fetchAgents(userId: string, signal?: AbortSignal) {
  return apiRequest<{ items: AgentSummary[]; total: number }>("/agents", { userId, signal });
}

export function fetchDossiers(userId: string, filters: DossierListFilters, signal?: AbortSignal) {
  return apiRequest<Paginated<DossierListItem>>("/dossiers", {
    userId,
    signal,
    query: {
      q: filters.q,
      statut: filters.statut,
      type: filters.type,
      agentId: filters.agentId,
      sort: filters.sort ?? "-modifieLe",
      page: filters.page ?? 1,
      pageSize: filters.pageSize ?? 50,
    },
  });
}

export function fetchDossierDetail(userId: string, dossierId: string, signal?: AbortSignal) {
  return apiRequest<DossierDetail>(`/dossiers/${encodeURIComponent(dossierId)}`, { userId, signal });
}

export function fetchDossierEvents(userId: string, dossierId: string, signal?: AbortSignal) {
  return apiRequest<Paginated<AuditEvent>>("/evenements", {
    userId,
    signal,
    query: {
      dossierId,
      pageSize: 50,
      sort: "-dateAction",
    },
  });
}

export function fetchEscalations(userId: string, signal?: AbortSignal) {
  return apiRequest<Paginated<EscalationView>>("/escalades", {
    userId,
    signal,
    query: { pageSize: 50, sort: "-creeLe" },
  });
}

export function postDecision(
  userId: string,
  dossierId: string,
  idempotencyKey: string,
  payload: {
    versionExaminee: number;
    propositionId: string;
    action: DecisionAction;
    resultat: BusinessResult;
    motif: string | null;
  },
) {
  return apiRequest<DecisionResponse>(`/dossiers/${encodeURIComponent(dossierId)}/decisions`, {
    method: "POST",
    userId,
    idempotencyKey,
    body: payload,
  });
}

export function postCancellation(
  userId: string,
  decisionId: string,
  idempotencyKey: string,
  payload: {
    versionDossierExaminee: number;
    motif: string;
  },
) {
  return apiRequest<{
    decisionInitiale: { id: string; annulationEvenementId: string };
    dossier: { id: string; reference: string; statut: DossierStatus; version: number };
    evenement: AuditEvent;
  }>(`/decisions/${encodeURIComponent(decisionId)}/annulation`, {
    method: "POST",
    userId,
    idempotencyKey,
    body: payload,
  });
}

export function postLot(
  userId: string,
  idempotencyKey: string,
  dossiers: { dossierId: string; versionExaminee: number; propositionId: string }[],
) {
  return apiRequest<{ lot: LotView }>("/lots", {
    method: "POST",
    userId,
    idempotencyKey,
    body: { dossiers },
  });
}

export function postEscalation(
  userId: string,
  idempotencyKey: string,
  payload: {
    dossierId: string;
    versionExaminee: number;
    expertId: string;
    motif: string;
    pieceIds: string[];
    objetEmail?: string;
  },
) {
  return apiRequest<{
    escalade: EscalationView;
    dossier: { id: string; statut: DossierStatus; version: number };
    evenement: AuditEvent;
  }>("/escalades", {
    method: "POST",
    userId,
    idempotencyKey,
    body: payload,
  });
}
