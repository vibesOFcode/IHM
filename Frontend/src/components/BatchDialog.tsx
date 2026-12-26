import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, X, XCircle } from "lucide-react";
import { useI18n } from "../i18n/context";
import { useSession } from "../state/session";
import { ApiError, newIdempotencyKey } from "../api/client";
import { postLot } from "../api/endpoints";
import type { DossierListItem, LotView } from "../api/types";
import { AiProposalBadge } from "./Badge";
import type { BatchSelectionEntry } from "./QueuePane";

interface BatchDialogProps {
  entries: BatchSelectionEntry[];
  dossierDirectory: Map<string, DossierListItem>;
  onClose: () => void;
  onReplaceSelection: (next: BatchSelectionEntry[]) => void;
  onBatchCompleted: (lot: LotView) => Promise<void>;
}

export function BatchDialog({
  entries,
  dossierDirectory,
  onClose,
  onReplaceSelection,
  onBatchCompleted,
}: BatchDialogProps) {
  const { t, formatMoney } = useI18n();
  const { currentUser } = useSession();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [submitting, setSubmitting] = useState(false);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [completedLot, setCompletedLot] = useState<LotView | null>(null);
  const idempotencyRef = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (dlg && !dlg.open) dlg.showModal();
  }, []);

  const inspectedRows = useMemo(() => {
    return entries.map((entry) => {
      const live = dossierDirectory.get(entry.dossierId);
      const reasons: string[] = [];
      if (!live) {
        reasons.push("DOSSIER_INTROUVABLE");
      } else {
        if (live.statut !== "en_attente") reasons.push("DOSSIER_NON_EN_ATTENTE");
        if (!live.complet) reasons.push("PIECE_OBLIGATOIRE_MANQUANTE");
        if (!entry.propositionId || !live.propositionCourante) {
          reasons.push("PROPOSITION_ABSENTE");
        } else if (live.propositionCourante.id !== entry.propositionId) {
          reasons.push("PROPOSITION_OBSOLETE");
        }
        if (live.version !== entry.versionExaminee) {
          reasons.push("VERSION_OBSOLETE");
        }
      }
      return {
        entry,
        live,
        eligible: reasons.length === 0,
        reasons,
      };
    });
  }, [entries, dossierDirectory]);

  const eligibleRows = inspectedRows.filter((r) => r.eligible);
  const excludedRows = inspectedRows.filter((r) => !r.eligible);

  const totalCurrency = eligibleRows[0]?.live?.montant?.devise ?? "MAD";
  const totalEligibleAmount = eligibleRows.reduce(
    (sum, r) => sum + (r.live?.montant?.valeur ?? 0),
    0,
  );

  const handleConfirm = async () => {
    const sendable = entries.filter((e) => Boolean(e.propositionId));
    if (sendable.length === 0 || eligibleRows.length === 0) return;

    setSubmitting(true);
    setNetworkError(null);

    const payload = sendable.map((e) => ({
      dossierId: e.dossierId,
      versionExaminee: e.versionExaminee,
      propositionId: e.propositionId!,
    }));
    const fingerprint = JSON.stringify(payload);
    if (!idempotencyRef.current || idempotencyRef.current.fingerprint !== fingerprint) {
      idempotencyRef.current = {
        fingerprint,
        key: newIdempotencyKey("lot"),
      };
    }

    try {
      const res = await postLot(currentUser.id, idempotencyRef.current.key, payload);
      idempotencyRef.current = null;
      setCompletedLot(res.lot);
      await onBatchCompleted(res.lot);
    } catch (err) {
      if (err instanceof ApiError && err.isTransport) {
        setNetworkError(t.batch.networkError);
      } else if (err instanceof ApiError) {
        setNetworkError(err.message || t.errors[err.code] || t.errors.generic);
      } else {
        setNetworkError(t.errors.generic);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Identify items from a completed partial lot that are STILL eligible after refreshing their version
  const retryableEntries: BatchSelectionEntry[] = useMemo(() => {
    if (!completedLot) return [];
    const next: BatchSelectionEntry[] = [];
    for (const res of completedLot.resultats) {
      if (res.statut === "valide") continue;
      const live = dossierDirectory.get(res.dossierId);
      if (
        live &&
        live.statut === "en_attente" &&
        live.complet &&
        live.propositionCourante
      ) {
        next.push({
          dossierId: live.id,
          reference: live.reference,
          versionExaminee: live.version,
          propositionId: live.propositionCourante.id,
        });
      }
    }
    return next;
  }, [completedLot, dossierDirectory]);

  const handleRetryEligible = () => {
    onReplaceSelection(retryableEntries);
    setCompletedLot(null);
    setNetworkError(null);
  };

  return (
    <dialog
      ref={dialogRef}
      className="v-dialog"
      aria-labelledby="batch-dialog-title"
      onClose={onClose}
    >
      <div className="v-dialog__inner">
        <div className="v-dialog__head">
          <h2 id="batch-dialog-title" className="v-dialog__title">
            {completedLot ? t.batch.resultTitle : t.batch.title}
          </h2>
          <button
            type="button"
            className="v-btn v-btn--sm v-btn--ghost"
            onClick={onClose}
            disabled={submitting}
          >
            <X size={15} aria-hidden="true" />
            <span>{completedLot ? t.batch.done : t.batch.cancel}</span>
          </button>
        </div>

        {!completedLot ? (
          <>
            <div className="v-dialog__body">
              <p className="v-prose" style={{ fontSize: "var(--uc04-text-sm)" }}>
                {t.batch.intro}
              </p>

              <div className="v-recap">
                <div className="v-recap__grid">
                  <div>
                    <div className="v-meta-label">{t.app.scope}</div>
                    <div className="v-meta-val uc04-num">
                      {t.batch.summary(eligibleRows.length, excludedRows.length)}
                    </div>
                  </div>
                  <div>
                    <div className="v-meta-label">{t.batch.total}</div>
                    <div className="v-meta-val uc04-money">
                      {formatMoney({ valeur: totalEligibleAmount, devise: totalCurrency })}
                    </div>
                  </div>
                </div>
                <p className="v-recap__consequence">{t.batch.consequence}</p>
              </div>

              <div className="v-table-wrap">
                <table className="v-table">
                  <thead>
                    <tr>
                      <th>{t.batch.colRef}</th>
                      <th>{t.batch.colProposal}</th>
                      <th>{t.batch.colAmount}</th>
                      <th>{t.batch.colCheck}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inspectedRows.map(({ entry, live, eligible, reasons }) => (
                      <tr key={entry.dossierId}>
                        <td>
                          <div className="uc04-reference" style={{ fontWeight: 600 }}>
                            {entry.reference}
                          </div>
                          {live ? (
                            <div className="v-queue-meta">
                              {t.type[live.type]} · v{entry.versionExaminee}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          {live?.propositionCourante ? (
                            <AiProposalBadge
                              result={live.propositionCourante.decisionProposee}
                            />
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="uc04-money">{formatMoney(live?.montant)}</td>
                        <td>
                          {eligible ? (
                            <span className="v-tag v-tag--human">
                              <CheckCircle2 size={12} aria-hidden="true" />
                              <span>{t.batch.eligible}</span>
                            </span>
                          ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                              <span className="v-tag v-tag--warn">
                                <AlertTriangle size={12} aria-hidden="true" />
                                <span>{t.batch.willExclude}</span>
                              </span>
                              <span className="v-queue-meta">
                                {reasons.map((code) => t.errors[code] ?? code).join(" · ")}
                              </span>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {eligibleRows.length === 0 ? (
                <div className="v-callout v-callout--warn" role="status">
                  <div className="v-callout__main">
                    <AlertTriangle size={16} className="v-callout__icon" aria-hidden="true" />
                    <p className="v-callout__title">{t.batch.nothingEligible}</p>
                  </div>
                </div>
              ) : null}

              {networkError ? (
                <div className="v-callout v-callout--danger" role="alert">
                  <div className="v-callout__main">
                    <AlertTriangle size={16} className="v-callout__icon" aria-hidden="true" />
                    <p className="v-callout__title">{networkError}</p>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="v-dialog__foot">
              <button
                type="button"
                className="v-btn"
                disabled={submitting}
                onClick={onClose}
              >
                {t.batch.cancel}
              </button>
              <button
                type="button"
                className="v-btn v-btn--primary"
                disabled={submitting || eligibleRows.length === 0}
                onClick={() => void handleConfirm()}
              >
                {networkError ? <RefreshCw size={14} aria-hidden="true" /> : null}
                <span>
                  {submitting
                    ? t.batch.sending
                    : networkError
                      ? t.decision.retry
                      : t.batch.confirm(eligibleRows.length)}
                </span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="v-dialog__body">
              <div className="v-callout v-callout--human" role="status">
                <div className="v-callout__main">
                  <CheckCircle2 size={18} className="v-callout__icon" aria-hidden="true" />
                  <div>
                    <p className="v-callout__title">
                      {t.batch.resultSummary(
                        completedLot.resultats.filter((r) => r.statut === "valide").length,
                        completedLot.resultats.filter((r) => r.statut !== "valide").length,
                      )}
                    </p>
                    <p className="v-callout__body">
                      {t.batch.lotId}{" "}
                      <span className="uc04-reference">{completedLot.id}</span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="v-table-wrap">
                <table className="v-table">
                  <thead>
                    <tr>
                      <th>{t.batch.colRef}</th>
                      <th>{t.batch.colCheck}</th>
                      <th>{t.detail.reason}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {completedLot.resultats.map((res) => {
                      const ref =
                        dossierDirectory.get(res.dossierId)?.reference ??
                        entries.find((e) => e.dossierId === res.dossierId)?.reference ??
                        res.dossierId;
                      const isOk = res.statut === "valide";
                      return (
                        <tr key={res.dossierId}>
                          <td className="uc04-reference" style={{ fontWeight: 600 }}>
                            {ref}
                          </td>
                          <td>
                            {isOk ? (
                              <span className="v-tag v-tag--human">
                                <CheckCircle2 size={12} aria-hidden="true" />
                                <span>{t.batch.resultValid}</span>
                              </span>
                            ) : (
                              <span className="v-tag v-tag--warn">
                                <XCircle size={12} aria-hidden="true" />
                                <span>
                                  {res.statut === "exclu"
                                    ? t.batch.resultExcluded
                                    : t.batch.resultFailed}
                                </span>
                              </span>
                            )}
                          </td>
                          <td>
                            {isOk ? (
                              <span className="v-queue-meta uc04-reference">
                                {res.decisionId} (v{res.versionApres})
                              </span>
                            ) : (
                              <span style={{ fontSize: "var(--uc04-text-xs)" }}>
                                {(res.code && t.errors[res.code]) || res.message || res.code}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="v-dialog__foot">
              {retryableEntries.length > 0 ? (
                <button
                  type="button"
                  className="v-btn"
                  onClick={handleRetryEligible}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>{t.batch.retryEligible(retryableEntries.length)}</span>
                </button>
              ) : null}
              <button
                type="button"
                className="v-btn v-btn--primary"
                onClick={onClose}
              >
                {t.batch.done}
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
