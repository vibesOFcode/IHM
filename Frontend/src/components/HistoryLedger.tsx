import { useEffect, useRef, useState } from "react";
import { RotateCcw, X } from "lucide-react";
import { useI18n } from "../i18n/context";
import { localizeAgentName } from "../i18n/domain-glossary";
import { useSession } from "../state/session";
import { ApiError, newIdempotencyKey } from "../api/client";
import { postCancellation } from "../api/endpoints";
import { AiProposalBadge, HumanDecisionBadge } from "./Badge";
import { notify } from "./Toast";
import type { AuditEvent, DecisionView, DossierDetail } from "../api/types";

const DEMO_ANCHOR_MS = Date.parse("2026-12-26T08:00:00Z");
const WINDOW_24H_MS = 24 * 60 * 60 * 1000;

interface CancellationCheck {
  eligible: boolean;
  deadlineIso?: string;
  reason?: string;
}

function checkCancellationEligibility(
  decision: DecisionView,
  dossier: DossierDetail,
  currentUserId: string,
  t: ReturnType<typeof useI18n>["t"],
): CancellationCheck {
  if (decision.annulationEvenementId) {
    return { eligible: false, reason: t.cancel.notEligible.done };
  }
  if (dossier.contestation || dossier.statut === "conteste") {
    return { eligible: false, reason: t.cancel.notEligible.contested };
  }
  if (decision.auteurId !== currentUserId) {
    return { eligible: false, reason: t.cancel.notEligible.author };
  }
  if (dossier.statut !== "traite" || dossier.version !== decision.versionExaminee + 1) {
    return { eligible: false, reason: t.cancel.notEligible.changed };
  }
  const decisionTime = Date.parse(decision.date);
  const now = Date.now();
  const effectiveNow = decisionTime > now && decisionTime <= DEMO_ANCHOR_MS ? DEMO_ANCHOR_MS : now;
  const age = effectiveNow - decisionTime;
  if (age < 0 || age > WINDOW_24H_MS) {
    return { eligible: false, reason: t.cancel.notEligible.expired };
  }
  return {
    eligible: true,
    deadlineIso: new Date(decisionTime + WINDOW_24H_MS).toISOString(),
  };
}

interface HistoryLedgerProps {
  dossier: DossierDetail;
  events: AuditEvent[];
  eventsError: string | null;
  onCancelled: () => Promise<void>;
}

export function HistoryLedger({
  dossier,
  events,
  eventsError,
  onCancelled,
}: HistoryLedgerProps) {
  const { t, locale, formatDate } = useI18n();
  const { currentUser, allUsers, agents } = useSession();
  const [activeCancelDecision, setActiveCancelDecision] = useState<DecisionView | null>(null);

  const resolveActorName = (actorId: string) => {
    if (actorId === "systeme") return t.roles.systeme;
    const user = allUsers.find((u) => u.id === actorId);
    if (user) return user.nom;
    const agent = agents.find((a) => a.id === actorId);
    if (agent) return localizeAgentName(agent.nom, locale);
    return actorId;
  };

  return (
    <div className="v-col-stack">
      <section className="v-ledger-box" aria-labelledby="decisions-heading">
        <h2 id="decisions-heading" className="v-section-title" style={{ margin: 0 }}>
          {t.detail.decisionsTitle}
        </h2>

        {dossier.decisions.length === 0 ? (
          <p className="v-queue-meta" style={{ margin: 0 }}>
            {t.detail.noDecision}
          </p>
        ) : (
          dossier.decisions.map((decision) => {
            const isCancelled = Boolean(decision.annulationEvenementId);
            const check = checkCancellationEligibility(decision, dossier, currentUser.id, t);

            return (
              <div key={decision.id} className="v-decision-record">
                <div className="v-queue-row__top">
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <HumanDecisionBadge
                      action={decision.action}
                      authorName={decision.auteurNom}
                      cancelled={isCancelled}
                    />
                    {isCancelled ? (
                      <span className="v-tag v-tag--warn">
                        <RotateCcw size={12} aria-hidden="true" />
                        <span>{t.detail.cancelled}</span>
                      </span>
                    ) : null}
                  </div>
                  <span className="v-queue-meta uc04-num">{formatDate(decision.date)}</span>
                </div>

                <div className="v-queue-row__bottom">
                  <span style={{ fontWeight: 600, fontSize: "var(--uc04-text-sm)" }}>
                    {t.result[decision.resultat]}
                  </span>
                  <span className="v-queue-meta">
                    {t.detail.onVersion(decision.versionExaminee)}
                    {decision.lotId ? ` · ${t.detail.viaLot(decision.lotId)}` : ""}
                  </span>
                </div>

                {decision.action === "corriger" && dossier.propositionCourante ? (
                  <div className="v-queue-row__bottom">
                    <span className="v-queue-meta">{t.detail.initialProposal} :</span>
                    <AiProposalBadge result={dossier.propositionCourante.decisionProposee} />
                  </div>
                ) : null}

                {decision.motif ? (
                  <p style={{ margin: 0, fontSize: "var(--uc04-text-sm)", color: "var(--uc04-ink)" }}>
                    <strong>{t.detail.reason} :</strong> {decision.motif}
                  </p>
                ) : null}

                {isCancelled ? (
                  <p className="v-queue-meta" style={{ margin: 0 }}>
                    {t.detail.cancelledNote} (
                    <span className="uc04-reference">{decision.annulationEvenementId}</span>)
                  </p>
                ) : check.eligible ? (
                  <div className="v-queue-row__bottom" style={{ paddingTop: 4 }}>
                    <span className="v-queue-meta uc04-num">
                      {check.deadlineIso ? t.cancel.eligibleUntil(formatDate(check.deadlineIso)) : ""}
                    </span>
                    <button
                      type="button"
                      className="v-btn v-btn--sm"
                      onClick={() => setActiveCancelDecision(decision)}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      <span>{t.action.annuler}</span>
                    </button>
                  </div>
                ) : check.reason ? (
                  <p className="v-queue-meta" style={{ margin: 0 }}>
                    {check.reason}
                  </p>
                ) : null}
              </div>
            );
          })
        )}
      </section>

      <section className="v-ledger-box" aria-labelledby="history-heading">
        <h2 id="history-heading" className="v-section-title" style={{ margin: 0 }}>
          {t.detail.historyTitle}
        </h2>

        {eventsError ? (
          <p className="v-queue-meta" style={{ margin: 0, color: "var(--uc04-danger)" }}>
            {t.detail.historyError}
          </p>
        ) : events.length === 0 ? (
          <p className="v-queue-meta" style={{ margin: 0 }}>
            {t.detail.historyEmpty}
          </p>
        ) : (
          <ol className="v-timeline">
            {events.map((evt) => (
              <li key={evt.id} className="v-timeline-item">
                <span className="uc04-reference v-queue-meta">{evt.id}</span>
                <div>
                  <div style={{ fontWeight: 600, color: "var(--uc04-ink)" }}>
                    {t.events[evt.type] ?? evt.type}
                  </div>
                  <div className="v-queue-meta">
                    {resolveActorName(evt.acteurId)} ({t.roles[evt.roleActeur] ?? evt.roleActeur})
                    {evt.lieA ? (
                      <>
                        {" · "}
                        <span className="uc04-reference">{evt.lieA}</span>
                      </>
                    ) : null}
                  </div>
                  {evt.motif ? (
                    <div style={{ marginTop: 3, color: "var(--uc04-ink)" }}>{evt.motif}</div>
                  ) : null}
                </div>
                <span className="v-queue-meta uc04-num">{formatDate(evt.dateAction)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      {activeCancelDecision ? (
        <CancelDecisionDialog
          decision={activeCancelDecision}
          dossier={dossier}
          onClose={() => setActiveCancelDecision(null)}
          onSuccess={async () => {
            setActiveCancelDecision(null);
            await onCancelled();
          }}
        />
      ) : null}
    </div>
  );
}

function CancelDecisionDialog({
  decision,
  dossier,
  onClose,
  onSuccess,
}: {
  decision: DecisionView;
  dossier: DossierDetail;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}) {
  const { t } = useI18n();
  const { currentUser } = useSession();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [motif, setMotif] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const idempotencyRef = useRef<{ fingerprint: string; key: string } | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (dlg && !dlg.open) dlg.showModal();
  }, []);

  const handleConfirm = async () => {
    const trimmed = motif.trim();
    if (!trimmed) {
      setErrorMsg(t.decision.motifMissing);
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    const fingerprint = `${decision.id}:${dossier.version}:${trimmed}`;
    if (!idempotencyRef.current || idempotencyRef.current.fingerprint !== fingerprint) {
      idempotencyRef.current = {
        fingerprint,
        key: newIdempotencyKey(`cancel-${decision.id}`),
      };
    }

    try {
      await postCancellation(currentUser.id, decision.id, idempotencyRef.current.key, {
        versionDossierExaminee: dossier.version,
        motif: trimmed,
      });
      notify({
        tone: "success",
        title: t.cancel.success,
        description: `${dossier.reference}`,
      });
      await onSuccess();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(
          err.isTransport
            ? t.decision.transportError
            : t.errors[err.code]
              ? `${t.errors[err.code]} (${err.message})`
              : err.message,
        );
      } else {
        setErrorMsg(t.errors.generic);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="v-dialog"
      aria-labelledby="cancel-dialog-title"
      onClose={onClose}
    >
      <div className="v-dialog__inner">
        <div className="v-dialog__head">
          <h2 id="cancel-dialog-title" className="v-dialog__title">
            {t.cancel.title}
          </h2>
          <button
            type="button"
            className="v-btn v-btn--sm v-btn--ghost"
            onClick={onClose}
          >
            <X size={15} aria-hidden="true" />
            <span>{t.cancel.close}</span>
          </button>
        </div>

        <div className="v-dialog__body">
          <p className="v-prose" style={{ fontSize: "var(--uc04-text-sm)" }}>
            {t.cancel.intro}
          </p>

          <div className="v-recap">
            <div className="v-recap__grid">
              <div>
                <div className="v-meta-label">{t.batch.colRef}</div>
                <div className="v-meta-val uc04-reference">{dossier.reference}</div>
              </div>
              <div>
                <div className="v-meta-label">{t.decision.recapDecision}</div>
                <div className="v-meta-val">{t.result[decision.resultat]}</div>
              </div>
            </div>
          </div>

          <div className="v-field">
            <label htmlFor="cancel-motif" className="v-label">
              {t.cancel.motif}
            </label>
            <span className="v-field-hint">{t.decision.motifRequired}</span>
            <textarea
              id="cancel-motif"
              className="v-textarea"
              value={motif}
              onChange={(e) => setMotif(e.target.value)}
              placeholder={t.cancel.motifPlaceholder}
              disabled={submitting}
            />
          </div>

          {errorMsg ? (
            <div className="v-callout v-callout--danger" role="alert">
              <p className="v-callout__title">{errorMsg}</p>
            </div>
          ) : null}
        </div>

        <div className="v-dialog__foot">
          <button
            type="button"
            className="v-btn"
            onClick={onClose}
            disabled={submitting}
          >
            {t.cancel.close}
          </button>
          <button
            type="button"
            className="v-btn v-btn--danger"
            onClick={() => void handleConfirm()}
            disabled={submitting}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>{submitting ? t.cancel.sending : t.cancel.confirm}</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}
