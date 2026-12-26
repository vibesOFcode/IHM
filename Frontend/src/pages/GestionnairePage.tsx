import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n/context";
import { useSession } from "../state/session";
import { ApiError } from "../api/client";
import {
  fetchDossierDetail,
  fetchDossierEvents,
  fetchDossiers,
  fetchEscalations,
} from "../api/endpoints";
import type {
  AuditEvent,
  DossierDetail,
  DossierListItem,
  EscalationEmail,
  EscalationView,
  LotView,
} from "../api/types";
import type { DossierStatus, DossierType } from "../domain/types";
import {
  MOCK_STATE_CHANGED_EVENT,
  type MockStateChangeDetail,
} from "../mocks/store";
import { TopBar } from "../components/TopBar";
import {
  QueuePane,
  type BatchSelectionEntry,
  type QueueTab,
} from "../components/QueuePane";
import { DossierDesk } from "../components/DossierDesk";
import {
  createEmptyDraft,
  type DossierDraft,
} from "../components/DecisionTray";
import { BatchDialog } from "../components/BatchDialog";
import { EmailPreviewDialog } from "../components/EmailPreviewDialog";
import { notify } from "../components/Toast";

export function GestionnairePage() {
  const { t } = useI18n();
  const { currentUser, agents } = useSession();

  // Queue filters & state (preserved across refreshes & errors per G01)
  const [tab, setTab] = useState<QueueTab>("en_attente");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<DossierType | "">("");
  const [agentFilter, setAgentFilter] = useState("");
  const [sort, setSort] = useState("-modifieLe");

  // Full scoped list (for accurate tab counts & batch directory) + filtered list
  const [allScopedItems, setAllScopedItems] = useState<DossierListItem[]>([]);
  const [filteredItems, setFilteredItems] = useState<DossierListItem[]>([]);
  const [queueLoading, setQueueLoading] = useState(true);
  const [queueError, setQueueError] = useState<string | null>(null);

  // Escalations tracking
  const [escalations, setEscalations] = useState<EscalationView[]>([]);
  const [escalationsLoading, setEscalationsLoading] = useState(false);

  // Active dossier detail & events
  const [activeDossierId, setActiveDossierId] = useState<string | null>(null);
  const [activeDossier, setActiveDossier] = useState<DossierDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [dossierEvents, setDossierEvents] = useState<AuditEvent[]>([]);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [hasRemoteUpdate, setHasRemoteUpdate] = useState(false);

  // Per-dossier isolated drafts (never leaked between dossiers, never wiped on 409/503/FR-AR)
  const [draftsByDossier, setDraftsByDossier] = useState<Record<string, DossierDraft>>({});

  // Explicit batch selection (NEVER pre-selected!)
  const [batchSelection, setBatchSelection] = useState<Map<string, BatchSelectionEntry>>(
    () => new Map(),
  );
  const [batchDialogOpen, setBatchDialogOpen] = useState(false);
  const [previewEmail, setPreviewEmail] = useState<EscalationEmail | null>(null);

  const activeDossierRef = useRef<DossierDetail | null>(null);
  activeDossierRef.current = activeDossier;

  const translateError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError) {
        return t.errors[err.code] ? `${t.errors[err.code]}` : err.message;
      }
      return t.errors.generic;
    },
    [t],
  );

  const loadQueueAndCounts = useCallback(
    async (signal?: AbortSignal) => {
      setQueueLoading(true);
      setQueueError(null);
      const statusParam: DossierStatus | "" =
        tab === "all" || tab === "escalades" ? "" : tab;
      try {
        const [scopedRes, filteredRes, escRes] = await Promise.all([
          fetchDossiers(currentUser.id, { pageSize: 100, sort }, signal),
          fetchDossiers(
            currentUser.id,
            {
              q: search.trim() || undefined,
              statut: statusParam,
              type: typeFilter,
              agentId: agentFilter || undefined,
              sort,
              pageSize: 100,
            },
            signal,
          ),
          fetchEscalations(currentUser.id, signal),
        ]);
        setAllScopedItems(scopedRes.items);
        setFilteredItems(filteredRes.items);
        setEscalations(escRes.items);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setQueueError(translateError(err));
      } finally {
        setQueueLoading(false);
        setEscalationsLoading(false);
      }
    },
    [currentUser.id, tab, search, typeFilter, agentFilter, sort, translateError],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadQueueAndCounts(controller.signal);
    return () => controller.abort();
  }, [loadQueueAndCounts]);

  // Clear batch selection when switching simulated user profile so scopes stay clean
  useEffect(() => {
    setBatchSelection(new Map());
    setHasRemoteUpdate(false);
  }, [currentUser.id]);

  const loadDossierDetail = useCallback(
    async (dossierId: string, signal?: AbortSignal) => {
      setDetailLoading(true);
      setDetailError(null);
      setEventsError(null);
      try {
        const [detail, evts] = await Promise.all([
          fetchDossierDetail(currentUser.id, dossierId, signal),
          fetchDossierEvents(currentUser.id, dossierId, signal).catch((e) => {
            setEventsError(translateError(e));
            return { items: [] as AuditEvent[], total: 0, page: 1, pageSize: 50 };
          }),
        ]);
        setActiveDossier(detail);
        setDossierEvents(evts.items);
        setHasRemoteUpdate(false);
        setDraftsByDossier((prev) =>
          prev[detail.id] ? prev : { ...prev, [detail.id]: createEmptyDraft(detail) },
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setActiveDossier(null);
        setDossierEvents([]);
        setDetailError(translateError(err));
      } finally {
        setDetailLoading(false);
      }
    },
    [currentUser.id, translateError],
  );

  useEffect(() => {
    if (!activeDossierId) {
      setActiveDossier(null);
      setDossierEvents([]);
      setDetailError(null);
      return;
    }
    const controller = new AbortController();
    void loadDossierDetail(activeDossierId, controller.signal);
    return () => controller.abort();
  }, [activeDossierId, loadDossierDetail]);

  // Listen to demo panel state mutations without silently overwriting an open examination (G01)
  useEffect(() => {
    const handleDemoMutation = (event: Event) => {
      const detail = (event as CustomEvent<MockStateChangeDetail>).detail;
      if (!detail) return;

      if (detail.action === "network_error") {
        notify({ tone: "warning", title: t.toast.networkArmed });
        return;
      }

      if (detail.action === "reset") {
        setBatchSelection(new Map());
        setDraftsByDossier({});
        setHasRemoteUpdate(false);
        notify({ tone: "info", title: t.toast.reset });
        void loadQueueAndCounts();
        if (activeDossierRef.current) {
          void loadDossierDetail(activeDossierRef.current.id);
        }
        return;
      }

      // Refresh queue list in background (preserving selection!), NEVER auto-replace active detail!
      void loadQueueAndCounts();

      const openDossier = activeDossierRef.current;
      if (
        (detail.action === "proposal" || detail.action === "version_conflict") &&
        openDossier &&
        detail.dossierId === openDossier.id
      ) {
        setHasRemoteUpdate(true);
        notify({
          tone: "warning",
          title: t.detail.staleBanner,
          description: t.detail.staleBody,
          actionLabel: t.detail.reload,
          onAction: () => {
            void loadDossierDetail(openDossier.id);
          },
        });
      } else if (detail.action === "proposal") {
        notify({
          tone: "info",
          title: t.toast.newProposalQueue,
        });
      }
    };

    window.addEventListener(MOCK_STATE_CHANGED_EVENT, handleDemoMutation);
    return () => window.removeEventListener(MOCK_STATE_CHANGED_EVENT, handleDemoMutation);
  }, [loadQueueAndCounts, loadDossierDetail, t]);

  const statusCounts = useMemo(() => {
    const counts: Record<DossierStatus | "all", number> = {
      en_attente: 0,
      en_expertise: 0,
      traite: 0,
      conteste: 0,
      all: allScopedItems.length,
    };
    for (const item of allScopedItems) {
      counts[item.statut] += 1;
    }
    return counts;
  }, [allScopedItems]);

  const dossierDirectory = useMemo(() => {
    const map = new Map<string, DossierListItem>();
    for (const item of allScopedItems) map.set(item.id, item);
    return map;
  }, [allScopedItems]);

  const totalInCurrentTab =
    tab === "all"
      ? statusCounts.all
      : tab === "escalades"
        ? escalations.length
        : statusCounts[tab];

  const handleToggleBatchItem = useCallback((item: DossierListItem) => {
    setBatchSelection((prev) => {
      const next = new Map(prev);
      if (next.has(item.id)) {
        next.delete(item.id);
      } else if (item.statut === "en_attente" && next.size < 10) {
        next.set(item.id, {
          dossierId: item.id,
          reference: item.reference,
          versionExaminee: item.version,
          propositionId: item.propositionCourante?.id ?? null,
        });
      }
      return next;
    });
  }, []);

  const handleResetFilters = useCallback(() => {
    setSearch("");
    setTypeFilter("");
    setAgentFilter("");
  }, []);

  const handleCommitted = useCallback(async () => {
    await loadQueueAndCounts();
    if (activeDossierId) {
      // Remove from batch selection if it was queued for batch and just got treated/escalated
      setBatchSelection((prev) => {
        if (!prev.has(activeDossierId)) return prev;
        const next = new Map(prev);
        next.delete(activeDossierId);
        return next;
      });
      await loadDossierDetail(activeDossierId);
    }
  }, [activeDossierId, loadDossierDetail, loadQueueAndCounts]);

  const handleBatchCompleted = useCallback(
    async (lot: LotView) => {
      // Remove validated dossiers from selection; keep excluded ones visible until user closes or retries
      setBatchSelection((prev) => {
        const next = new Map(prev);
        for (const res of lot.resultats) {
          if (res.statut === "valide") next.delete(res.dossierId);
        }
        return next;
      });
      await loadQueueAndCounts();
      if (activeDossierId && lot.dossierIds.includes(activeDossierId)) {
        await loadDossierDetail(activeDossierId);
      }
    },
    [activeDossierId, loadDossierDetail, loadQueueAndCounts],
  );

  const currentDraft = activeDossier
    ? draftsByDossier[activeDossier.id] ?? createEmptyDraft(activeDossier)
    : createEmptyDraft();

  return (
    <div className="v-shell">
      <TopBar />

      <div
        className={`v-workbench ${activeDossierId ? "v-workbench--has-detail" : ""}`}
      >
        <QueuePane
          tab={tab}
          onTabChange={setTab}
          statusCounts={statusCounts}
          escalationsCount={escalations.length}
          search={search}
          onSearchChange={setSearch}
          typeFilter={typeFilter}
          onTypeFilterChange={setTypeFilter}
          agentFilter={agentFilter}
          onAgentFilterChange={setAgentFilter}
          sort={sort}
          onSortChange={setSort}
          onResetFilters={handleResetFilters}
          agents={agents}
          items={filteredItems}
          totalInTab={totalInCurrentTab}
          loading={queueLoading}
          error={queueError}
          onRetry={() => void loadQueueAndCounts()}
          activeDossierId={activeDossierId}
          onSelectDossier={(id) => setActiveDossierId(id)}
          batchSelection={batchSelection}
          onToggleBatchItem={handleToggleBatchItem}
          onClearBatch={() => setBatchSelection(new Map())}
          onOpenBatchReview={() => setBatchDialogOpen(true)}
          escalations={escalations}
          escalationsLoading={escalationsLoading}
          onInspectEmail={setPreviewEmail}
        />

        <DossierDesk
          dossier={activeDossier}
          loading={detailLoading}
          error={detailError}
          onRetry={() => {
            if (activeDossierId) void loadDossierDetail(activeDossierId);
          }}
          events={dossierEvents}
          eventsError={eventsError}
          hasRemoteUpdate={hasRemoteUpdate}
          onReloadLatest={async () => {
            if (activeDossierId) {
              await loadQueueAndCounts();
              await loadDossierDetail(activeDossierId);
            }
          }}
          draft={currentDraft}
          onDraftChange={(next) => {
            if (!activeDossier) return;
            setDraftsByDossier((prev) => ({ ...prev, [activeDossier.id]: next }));
          }}
          onCommitted={handleCommitted}
          onMarkStale={() => setHasRemoteUpdate(true)}
          onBackToQueue={() => setActiveDossierId(null)}
          onInspectEmail={setPreviewEmail}
        />
      </div>

      {batchDialogOpen ? (
        <BatchDialog
          entries={[...batchSelection.values()]}
          dossierDirectory={dossierDirectory}
          onClose={() => setBatchDialogOpen(false)}
          onReplaceSelection={(nextEntries) => {
            const next = new Map<string, BatchSelectionEntry>();
            for (const item of nextEntries) next.set(item.dossierId, item);
            setBatchSelection(next);
          }}
          onBatchCompleted={handleBatchCompleted}
        />
      ) : null}

      {previewEmail ? (
        <EmailPreviewDialog
          email={previewEmail}
          onClose={() => setPreviewEmail(null)}
        />
      ) : null}
    </div>
  );
}
