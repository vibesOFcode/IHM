import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  FileWarning,
  Mail,
  RefreshCw,
} from "lucide-react";
import { useI18n } from "../i18n/context";
import type { AuditEvent, DossierDetail, EscalationEmail } from "../api/types";
import { DossierStatusBadge } from "./Badge";
import { AiProposalSheet } from "./AiProposalSheet";
import { DecisionTray, type DossierDraft } from "./DecisionTray";
import { EvidenceDesk } from "./EvidenceDesk";
import { HistoryLedger } from "./HistoryLedger";

interface DossierDeskProps {
  dossier: DossierDetail | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  events: AuditEvent[];
  eventsError: string | null;
  hasRemoteUpdate: boolean;
  onReloadLatest: () => Promise<void>;
  draft: DossierDraft;
  onDraftChange: (next: DossierDraft) => void;
  onCommitted: () => Promise<void>;
  onMarkStale: () => void;
  onBackToQueue: () => void;
  onInspectEmail: (email: EscalationEmail) => void;
}

export function DossierDesk({
  dossier,
  loading,
  error,
  onRetry,
  events,
  eventsError,
  hasRemoteUpdate,
  onReloadLatest,
  draft,
  onDraftChange,
  onCommitted,
  onMarkStale,
  onBackToQueue,
  onInspectEmail,
}: DossierDeskProps) {
  const { t, formatDate, formatMoney } = useI18n();
  const paneRef = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [highlightedPieceId, setHighlightedPieceId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPieceId(dossier?.pieces[0]?.id ?? null);
    setHighlightedPieceId(null);
    if (paneRef.current) {
      paneRef.current.scrollTop = 0;
      setScrolled(false);
    }
  }, [dossier?.id]);

  const handleScroll = () => {
    const top = paneRef.current?.scrollTop ?? 0;
    setScrolled(top > 18);
  };

  const handleInspectPiece = (pieceId: string) => {
    setSelectedPieceId(pieceId);
    setHighlightedPieceId(pieceId);
    window.setTimeout(() => {
      setHighlightedPieceId((prev) => (prev === pieceId ? null : prev));
    }, 1500);
  };

  if (loading && !dossier) {
    return (
      <main id="main-content" className="v-detail-pane" aria-busy="true">
        <div className="v-empty">
          <p className="v-empty__body">{t.detail.loading}</p>
          <div className="v-skeleton" style={{ width: "45%", height: 24 }} />
          <div className="v-skeleton" style={{ width: "75%" }} />
          <div className="v-skeleton" style={{ width: "68%" }} />
        </div>
      </main>
    );
  }

  if (error && !dossier) {
    return (
      <main id="main-content" className="v-detail-pane">
        <div className="v-empty" role="alert">
          <AlertTriangle size={22} color="var(--uc04-danger)" aria-hidden="true" />
          <h2 className="v-empty__title">{t.detail.errorTitle}</h2>
          <p className="v-empty__body">{error}</p>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="v-btn v-btn--sm v-detail-back" onClick={onBackToQueue}>
              <ArrowLeft size={14} aria-hidden="true" />
              <span>{t.detail.back}</span>
            </button>
            <button type="button" className="v-btn v-btn--sm" onClick={onRetry}>
              {t.queue.retry}
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (!dossier) {
    return (
      <main id="main-content" className="v-detail-pane">
        <div className="v-empty">
          <h2 className="v-empty__title">{t.detail.placeholderTitle}</h2>
          <p className="v-empty__body">{t.detail.placeholderBody}</p>
        </div>
      </main>
    );
  }

  const missingRequiredCount = dossier.pieces.filter(
    (p) => p.obligatoire && p.statut === "manquante",
  ).length;

  return (
    <main
      id="main-content"
      ref={paneRef}
      className="v-detail-pane"
      aria-labelledby="dossier-title"
      onScroll={handleScroll}
    >
      {/* Scroll-choreographed frosted sticky header */}
      <div className={`v-detail-header ${scrolled ? "v-detail-header--scrolled" : ""}`}>
        <button
          type="button"
          className="v-btn v-btn--sm v-detail-back"
          onClick={onBackToQueue}
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>{t.detail.back}</span>
        </button>

        <div className="v-detail-title-row">
          <div className="v-detail-heading">
            <h2 id="dossier-title" className="v-detail-ref uc04-reference">
              {dossier.reference}
            </h2>
            <DossierStatusBadge status={dossier.statut} />
            <span className="v-tag v-tag--neutral">{t.type[dossier.type]}</span>
          </div>
          <div className="v-detail-amount uc04-money">{formatMoney(dossier.montant)}</div>
        </div>

        {!scrolled ? (
          <div className="v-meta-strip">
            <span className="v-meta-item">
              <span className="v-meta-label">{t.detail.assigned}</span>
              <span className="v-meta-val">{dossier.assigneNom ?? "—"}</span>
            </span>
            <span className="v-meta-item">
              <span className="v-meta-label">{t.detail.version}</span>
              <span className="v-meta-val uc04-num">v{dossier.version}</span>
            </span>
            <span className="v-meta-item">
              <span className="v-meta-label">{t.detail.created}</span>
              <span className="v-meta-val uc04-num">{formatDate(dossier.creeLe)}</span>
            </span>
            <span className="v-meta-item">
              <span className="v-meta-label">{t.detail.updated}</span>
              <span className="v-meta-val uc04-num">{formatDate(dossier.modifieLe)}</span>
            </span>
          </div>
        ) : null}
      </div>

      {/* Contextual alerts above the examination desk */}
      {hasRemoteUpdate || missingRequiredCount > 0 || dossier.escaladeActive || dossier.contestation ? (
        <div className="v-alerts-stack">
          {hasRemoteUpdate ? (
            <div className="v-callout v-callout--warn" role="alert">
              <div className="v-callout__main">
                <AlertTriangle size={18} className="v-callout__icon" aria-hidden="true" />
                <div>
                  <p className="v-callout__title">{t.detail.staleBanner}</p>
                  <p className="v-callout__body">{t.detail.staleBody}</p>
                </div>
              </div>
              <button
                type="button"
                className="v-btn v-btn--sm"
                onClick={() => void onReloadLatest()}
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>{t.detail.reload}</span>
              </button>
            </div>
          ) : null}

          {missingRequiredCount > 0 ? (
            <div className="v-callout v-callout--danger" role="status">
              <div className="v-callout__main">
                <FileWarning size={18} className="v-callout__icon" aria-hidden="true" />
                <div>
                  <p className="v-callout__title">
                    {t.detail.missingTitle(missingRequiredCount)}
                  </p>
                  <p className="v-callout__body">{t.detail.missingBody}</p>
                </div>
              </div>
            </div>
          ) : null}

          {dossier.escaladeActive ? (
            <div className="v-callout v-callout--expert" role="status">
              <div className="v-callout__main">
                <Mail size={18} className="v-callout__icon" aria-hidden="true" />
                <div>
                  <p className="v-callout__title">
                    {t.detail.escalationActive} —{" "}
                    {t.detail.escalationTo(dossier.escaladeActive.expertNom)}
                    {dossier.escaladeActive.expertEmail ? (
                      <>
                        {" "}
                        <span className="uc04-reference" style={{ fontWeight: 500 }}>
                          ({dossier.escaladeActive.expertEmail})
                        </span>
                      </>
                    ) : null}
                  </p>
                  <p className="v-callout__body" dir="auto">
                    {dossier.escaladeActive.motif}
                  </p>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                    <span className="v-tag v-tag--expert">
                      <Mail size={12} aria-hidden="true" />
                      <span>
                        {t.escalation.sendState} :{" "}
                        {dossier.escaladeActive.etatEnvoi === "envoyee"
                          ? t.escalation.sent
                          : t.escalation.failed}
                      </span>
                    </span>
                    <span className="v-tag v-tag--pending">
                      <ArrowUpRight size={12} aria-hidden="true" />
                      <span>
                        {t.escalation.processState} :{" "}
                        {t.escalation[dossier.escaladeActive.etatTraitement]}
                      </span>
                    </span>
                  </div>
                </div>
              </div>
              {dossier.escaladeActive.emailEnvoye ? (
                <button
                  type="button"
                  className="v-btn v-btn--sm"
                  onClick={() => onInspectEmail(dossier.escaladeActive!.emailEnvoye!)}
                >
                  <Mail size={13} aria-hidden="true" />
                  <span>{t.escalation.emailInspect}</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {dossier.contestation ? (
            <div className="v-callout v-callout--contest" role="status">
              <div className="v-callout__main">
                <AlertOctagon size={18} className="v-callout__icon" aria-hidden="true" />
                <div>
                  <p className="v-callout__title">{t.detail.contested}</p>
                  <p className="v-callout__body" dir="auto">
                    <strong>{t.detail.reason} :</strong> {dossier.contestation.motif} —{" "}
                    {t.detail.contestedBody}
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Non-uniform choreographed examination desk (< 260ms total, non-blocking) */}
      <div className="v-detail-body" key={dossier.id}>
        <div className="v-exam-grid">
          <div className="v-col-stack">
            {dossier.propositionCourante ? (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
              >
                <AiProposalSheet
                  proposal={dossier.propositionCourante}
                  pieces={dossier.pieces}
                  onInspectPiece={handleInspectPiece}
                />
              </motion.div>
            ) : null}

            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.045, ease: [0.23, 1, 0.32, 1] }}
            >
              <DecisionTray
                dossier={dossier}
                draft={draft}
                onDraftChange={onDraftChange}
                onCommitted={onCommitted}
                onStaleVersion={onMarkStale}
                onInspectEmail={onInspectEmail}
              />
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: 0.08, ease: [0.23, 1, 0.32, 1] }}
            >
              <HistoryLedger
                dossier={dossier}
                events={events}
                eventsError={eventsError}
                onCancelled={onCommitted}
              />
            </motion.div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, delay: 0.03, ease: [0.23, 1, 0.32, 1] }}
          >
            <EvidenceDesk
              dossier={dossier}
              selectedPieceId={selectedPieceId}
              highlightedPieceId={highlightedPieceId}
              onSelectPiece={setSelectedPieceId}
            />
          </motion.div>
        </div>
      </div>
    </main>
  );
}
