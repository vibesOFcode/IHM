import { useEffect, useRef, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  FileWarning,
  Mail,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { useI18n } from "../i18n/context";
import { localizeAgentName } from "../i18n/domain-glossary";
import { AiProposalBadge, DossierStatusBadge } from "./Badge";
import type {
  AgentSummary,
  DossierListItem,
  EscalationEmail,
  EscalationView,
} from "../api/types";
import type { DossierStatus, DossierType } from "../domain/types";

export type QueueTab = DossierStatus | "all" | "escalades";

export interface BatchSelectionEntry {
  dossierId: string;
  reference: string;
  versionExaminee: number;
  propositionId: string | null;
}

interface QueuePaneProps {
  tab: QueueTab;
  onTabChange: (next: QueueTab) => void;
  statusCounts: Record<DossierStatus | "all", number>;
  escalationsCount: number;
  search: string;
  onSearchChange: (value: string) => void;
  typeFilter: DossierType | "";
  onTypeFilterChange: (value: DossierType | "") => void;
  agentFilter: string;
  onAgentFilterChange: (value: string) => void;
  sort: string;
  onSortChange: (value: string) => void;
  onResetFilters: () => void;
  agents: AgentSummary[];
  items: DossierListItem[];
  totalInTab: number;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  activeDossierId: string | null;
  onSelectDossier: (id: string) => void;
  batchSelection: Map<string, BatchSelectionEntry>;
  onToggleBatchItem: (item: DossierListItem) => void;
  onClearBatch: () => void;
  onOpenBatchReview: () => void;
  escalations: EscalationView[];
  escalationsLoading: boolean;
  onInspectEmail: (email: EscalationEmail) => void;
}

const MAX_BATCH = 10;

export function QueuePane({
  tab,
  onTabChange,
  statusCounts,
  escalationsCount,
  search,
  onSearchChange,
  typeFilter,
  onTypeFilterChange,
  agentFilter,
  onAgentFilterChange,
  sort,
  onSortChange,
  onResetFilters,
  agents,
  items,
  totalInTab,
  loading,
  error,
  onRetry,
  activeDossierId,
  onSelectDossier,
  batchSelection,
  onToggleBatchItem,
  onClearBatch,
  onOpenBatchReview,
  escalations,
  escalationsLoading,
  onInspectEmail,
}: QueuePaneProps) {
  const { t, locale, formatDate, formatMoney } = useI18n();
  const searchRef = useRef<HTMLInputElement>(null);
  const rowButtonsRef = useRef<Map<string, HTMLButtonElement>>(new Map());

  const hasFilters = Boolean(search.trim() || typeFilter || agentFilter);

  useEffect(() => {
    const onGlobalKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, []);

  const handleRowKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const nextIndex =
      event.key === "ArrowDown"
        ? Math.min(items.length - 1, index + 1)
        : Math.max(0, index - 1);
    const targetItem = items[nextIndex];
    if (!targetItem) return;
    rowButtonsRef.current.get(targetItem.id)?.focus();
  };

  const tabs: { id: QueueTab; label: string; count: number }[] = [
    { id: "en_attente", label: t.queue.tabs.en_attente, count: statusCounts.en_attente },
    { id: "en_expertise", label: t.queue.tabs.en_expertise, count: statusCounts.en_expertise },
    { id: "traite", label: t.queue.tabs.traite, count: statusCounts.traite },
    { id: "conteste", label: t.queue.tabs.conteste, count: statusCounts.conteste },
    { id: "all", label: t.queue.tabs.all, count: statusCounts.all },
    { id: "escalades", label: t.queue.tabs.escalades, count: escalationsCount },
  ];

  return (
    <section className="v-queue-pane" aria-labelledby="queue-heading">
      <div className="v-queue-head">
        <div className="v-queue-title-row">
          <h1 id="queue-heading" className="v-queue-title">
            {tab === "escalades" ? t.escalation.trackingTitle : t.queue.title}
          </h1>
          {tab !== "escalades" ? (
            <span className="v-queue-count uc04-num">
              {t.queue.count(items.length, totalInTab)}
            </span>
          ) : null}
        </div>

        <div className="v-tabs" role="tablist" aria-label={t.queue.title}>
          {tabs.map((entry) => {
            const selected = tab === entry.id;
            return (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className="v-tab"
                onClick={() => onTabChange(entry.id)}
              >
                {selected ? (
                  <motion.span
                    layoutId="queue-tab-pill"
                    className="v-tab__pill"
                    transition={{ type: "spring", duration: 0.32, bounce: 0.14 }}
                  />
                ) : null}
                <span>{entry.label}</span>
                <span className="v-tab__count">{entry.count}</span>
              </button>
            );
          })}
        </div>

        {tab !== "escalades" ? (
          <>
            <div className="v-search-wrap">
              <Search size={15} className="v-search-icon" aria-hidden="true" />
              <input
                ref={searchRef}
                type="search"
                className="v-search-input"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t.queue.search}
                aria-label={`${t.queue.search} (${t.queue.searchHint})`}
              />
              {search ? (
                <button
                  type="button"
                  className="v-search-clear"
                  aria-label={t.queue.resetFilters}
                  onClick={() => onSearchChange("")}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="v-filter-row">
              <select
                className="v-select"
                aria-label={t.queue.filterType}
                value={typeFilter}
                onChange={(e) => onTypeFilterChange(e.target.value as DossierType | "")}
              >
                <option value="">{t.queue.allTypes}</option>
                <option value="remboursement">{t.type.remboursement}</option>
                <option value="facture">{t.type.facture}</option>
                <option value="reclamation">{t.type.reclamation}</option>
              </select>

              <select
                className="v-select"
                aria-label={t.queue.filterAgent}
                value={agentFilter}
                onChange={(e) => onAgentFilterChange(e.target.value)}
              >
                <option value="">{t.queue.allAgents}</option>
                {agents.map((agent) => (
                  <option key={agent.id} value={agent.id}>
                    {localizeAgentName(agent.nom, locale)}
                  </option>
                ))}
              </select>

              <select
                className="v-select"
                aria-label={t.queue.sort}
                value={sort}
                onChange={(e) => onSortChange(e.target.value)}
              >
                <option value="-modifieLe">{t.queue.sortRecent}</option>
                <option value="creeLe">{t.queue.sortOldest}</option>
                <option value="reference">{t.queue.sortReference}</option>
              </select>
            </div>

            {hasFilters ? (
              <div className="v-active-filters">
                <span>{t.queue.keyboardHelp}</span>
                <button
                  type="button"
                  className="v-btn v-btn--sm v-btn--ghost"
                  onClick={onResetFilters}
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>{t.queue.resetFilters}</span>
                </button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      {tab === "escalades" ? (
        <EscalationsPanel
          escalations={escalations}
          loading={escalationsLoading}
          onOpenDossier={(id) => {
            onTabChange("all");
            onSelectDossier(id);
          }}
          onInspectEmail={onInspectEmail}
        />
      ) : loading && items.length === 0 ? (
        <div className="v-empty" aria-busy="true" aria-live="polite">
          <p className="v-empty__body">{t.queue.loading}</p>
          <div className="v-skeleton" style={{ width: "85%" }} />
          <div className="v-skeleton" style={{ width: "70%" }} />
          <div className="v-skeleton" style={{ width: "78%" }} />
        </div>
      ) : error ? (
        <div className="v-empty" role="alert">
          <AlertTriangle size={20} color="var(--uc04-danger)" aria-hidden="true" />
          <h2 className="v-empty__title">{t.queue.errorTitle}</h2>
          <p className="v-empty__body">{error}</p>
          <button type="button" className="v-btn v-btn--sm" onClick={onRetry}>
            {t.queue.retry}
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="v-empty">
          <h2 className="v-empty__title">{t.queue.emptyTitle}</h2>
          <p className="v-empty__body">
            {hasFilters ? t.queue.emptyFiltered : t.queue.emptyQueue}
          </p>
          {hasFilters ? (
            <button type="button" className="v-btn v-btn--sm" onClick={onResetFilters}>
              <RotateCcw size={13} aria-hidden="true" />
              <span>{t.queue.resetFilters}</span>
            </button>
          ) : null}
        </div>
      ) : (
        <ul className="v-queue-list" aria-label={t.queue.listLabel}>
          {items.map((item, index) => {
            const isSelected = item.id === activeDossierId;
            const isChecked = batchSelection.has(item.id);
            const canSelectForBatch =
              item.statut === "en_attente" &&
              (isChecked || batchSelection.size < MAX_BATCH);

            return (
              <li
                key={item.id}
                className={`v-queue-item ${isSelected ? "v-queue-item--selected" : ""}`}
              >
                <div className="v-queue-row">
                  <div className="v-queue-check-wrap">
                    <input
                      type="checkbox"
                      className="v-checkbox"
                      checked={isChecked}
                      disabled={!canSelectForBatch}
                      aria-label={t.queue.select(item.reference)}
                      title={
                        item.statut !== "en_attente"
                          ? t.queue.notSelectable
                          : !isChecked && batchSelection.size >= MAX_BATCH
                            ? t.batch.limit(MAX_BATCH)
                            : t.queue.select(item.reference)
                      }
                      onChange={() => onToggleBatchItem(item)}
                    />
                  </div>

                  <button
                    ref={(el) => {
                      if (el) rowButtonsRef.current.set(item.id, el);
                      else rowButtonsRef.current.delete(item.id);
                    }}
                    type="button"
                    className="v-queue-open"
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => onSelectDossier(item.id)}
                    onKeyDown={(e) => handleRowKeyDown(e, index)}
                  >
                    <div className="v-queue-row__top">
                      <span className="v-queue-ref uc04-reference">{item.reference}</span>
                      <DossierStatusBadge status={item.statut} />
                    </div>

                    <div className="v-queue-row__mid">
                      <span className="v-queue-type">{t.type[item.type]}</span>
                      <span className="v-queue-amount uc04-money">
                        {formatMoney(item.montant)}
                      </span>
                    </div>

                    {item.propositionCourante ? (
                      <div className="v-queue-row__bottom">
                        <AiProposalBadge result={item.propositionCourante.decisionProposee} />
                        {!item.complet ? (
                          <span className="v-tag v-tag--warn">
                            <FileWarning size={12} aria-hidden="true" />
                            <span>{t.queue.incomplete}</span>
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="v-queue-row__bottom">
                      <span className="v-queue-meta">
                        {item.propositionCourante
                          ? localizeAgentName(item.propositionCourante.agentNom, locale)
                          : "—"}
                      </span>
                      <span className="v-queue-meta uc04-num">
                        {formatDate(item.modifieLe, false)}
                      </span>
                    </div>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Floating spring batch dock when >= 1 dossier selected */}
      <AnimatePresence>
        {batchSelection.size > 0 && tab !== "escalades" ? (
          <motion.div
            className="v-batch-dock"
            role="region"
            aria-label={t.batch.title}
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ type: "spring", duration: 0.34, bounce: 0.14 }}
          >
            <div className="v-batch-dock__info">
              <span className="v-batch-dock__count uc04-num">
                {t.batch.selected(batchSelection.size)}
              </span>
              <span className="v-batch-dock__limit">{t.batch.limit(MAX_BATCH)}</span>
            </div>
            <div className="v-batch-dock__actions">
              <button
                type="button"
                className="v-nav-btn"
                onClick={onClearBatch}
              >
                {t.batch.clear}
              </button>
              <button
                type="button"
                className="v-btn v-btn--sm v-btn--primary"
                onClick={onOpenBatchReview}
              >
                {t.batch.review}
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

function EscalationsPanel({
  escalations,
  loading,
  onOpenDossier,
  onInspectEmail,
}: {
  escalations: EscalationView[];
  loading: boolean;
  onOpenDossier: (dossierId: string) => void;
  onInspectEmail: (email: EscalationEmail) => void;
}) {
  const { t, formatDate } = useI18n();

  if (loading && escalations.length === 0) {
    return (
      <div className="v-empty" aria-busy="true">
        <div className="v-skeleton" style={{ width: "80%" }} />
        <div className="v-skeleton" style={{ width: "65%" }} />
      </div>
    );
  }

  if (escalations.length === 0) {
    return (
      <div className="v-empty">
        <p className="v-empty__body">{t.escalation.trackingEmpty}</p>
      </div>
    );
  }

  return (
    <ul className="v-queue-list" aria-label={t.escalation.trackingTitle}>
      {escalations.map((esc) => {
        const isDone = esc.etatTraitement === "traitee";
        return (
          <li key={esc.id} className="v-queue-item">
            <div style={{ padding: "13px 14px", display: "flex", flexDirection: "column", gap: 9 }}>
              <div className="v-queue-row__top">
                <span className="v-queue-ref uc04-reference">
                  {esc.referenceDossier ?? esc.dossierId}
                </span>
                <span className="v-queue-meta uc04-num">{formatDate(esc.creeLe)}</span>
              </div>

              <div className="v-queue-row__bottom">
                <span className="v-tag v-tag--expert" title={t.escalation.sendState}>
                  <Mail size={12} aria-hidden="true" />
                  <span>
                    {t.escalation.sendState} :{" "}
                    {esc.etatEnvoi === "envoyee" ? t.escalation.sent : t.escalation.failed}
                  </span>
                </span>
                <span
                  className={`v-tag ${isDone ? "v-tag--treated" : "v-tag--pending"}`}
                  title={t.escalation.processState}
                >
                  {isDone ? (
                    <CheckCircle2 size={12} aria-hidden="true" />
                  ) : (
                    <ArrowUpRight size={12} aria-hidden="true" />
                  )}
                  <span>
                    {t.escalation.processState} : {t.escalation[esc.etatTraitement]}
                  </span>
                </span>
              </div>

              <p className="v-queue-meta" style={{ margin: 0 }}>
                {t.escalation.from} <strong>{esc.auteurNom}</strong> → {t.escalation.to}{" "}
                <strong>{esc.expertNom}</strong>
                {esc.expertEmail ? (
                  <>
                    {" "}
                    <span className="uc04-reference">({esc.expertEmail})</span>
                  </>
                ) : null}
              </p>

              <p style={{ margin: 0, fontSize: "var(--uc04-text-xs)", color: "var(--uc04-ink)" }} dir="auto">
                {esc.motif}
              </p>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, flexWrap: "wrap" }}>
                {esc.emailEnvoye ? (
                  <button
                    type="button"
                    className="v-btn v-btn--sm"
                    onClick={() => onInspectEmail(esc.emailEnvoye!)}
                  >
                    <Mail size={13} aria-hidden="true" />
                    <span>{t.escalation.emailInspect}</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="v-btn v-btn--sm v-btn--primary"
                  onClick={() => onOpenDossier(esc.dossierId)}
                >
                  <span>{t.escalation.open}</span>
                </button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
