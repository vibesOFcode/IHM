import { useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, PauseCircle, PlayCircle, RefreshCw, X } from "lucide-react";
import { useI18n } from "../../i18n/context";
import { localizeAgentName } from "../../i18n/domain-glossary";
import { useSession } from "../../state/session";
import { ApiError, newIdempotencyKey } from "../../api/client";
import { postAgentResume, postAgentSuspension } from "../../api/endpoints";
import type { AgentLifecycleResponse, AgentSummary } from "../../api/types";
import { AgentStatusBadge } from "../Badge";
import { notify } from "../Toast";

interface AgentLifecycleDialogProps {
  agent: AgentSummary;
  mode: "suspend" | "resume";
  onClose: () => void;
  onRefreshAgents: () => Promise<void>;
  onCommitted: (response: AgentLifecycleResponse) => Promise<void>;
}

export function AgentLifecycleDialog({
  agent,
  mode,
  onClose,
  onRefreshAgents,
  onCommitted,
}: AgentLifecycleDialogProps) {
  const { t, locale, dir } = useI18n();
  const { currentUser } = useSession();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const motifRef = useRef<HTMLTextAreaElement>(null);

  const [motif, setMotif] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    isTransport: boolean;
    isStale: boolean;
  } | null>(null);
  const idempotencyRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const isSuspend = mode === "suspend";
  const displayName = localizeAgentName(agent.nom, locale);
  const nextEtat: "actif" | "suspendu" = isSuspend ? "suspendu" : "actif";

  useEffect(() => {
    const dlg = dialogRef.current;
    if (dlg && !dlg.open) dlg.showModal();
    motifRef.current?.focus();
  }, []);

  const handleConfirm = async () => {
    const trimmed = motif.trim();
    if (!trimmed) {
      setErrorState({
        message: t.admin.lifecycle.motifMissing,
        isTransport: false,
        isStale: false,
      });
      motifRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setErrorState(null);

    const fingerprint = `${mode}:${agent.id}:${agent.versionEtat}:${trimmed}`;
    if (!idempotencyRef.current || idempotencyRef.current.fingerprint !== fingerprint) {
      idempotencyRef.current = {
        fingerprint,
        key: newIdempotencyKey(`${mode}-${agent.id}`),
      };
    }

    const payload = {
      versionEtatAttendue: agent.versionEtat,
      motif: trimmed,
    };

    try {
      const response = isSuspend
        ? await postAgentSuspension(currentUser.id, agent.id, idempotencyRef.current.key, payload)
        : await postAgentResume(currentUser.id, agent.id, idempotencyRef.current.key, payload);
      idempotencyRef.current = null;
      notify({
        tone: isSuspend ? "warning" : "success",
        title: isSuspend ? t.admin.lifecycle.suspendSuccess : t.admin.lifecycle.resumeSuccess,
        description: t.admin.lifecycle.successBody(
          displayName,
          currentUser.nom,
          response.evenement.id,
        ),
      });
      await onCommitted(response);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_OBSOLETE") {
          setErrorState({
            message: `${t.admin.staleTitle}. ${t.admin.draftKept}.`,
            isTransport: false,
            isStale: true,
          });
        } else if (err.code === "CONFLIT_ETAT") {
          setErrorState({
            message: isSuspend
              ? t.admin.lifecycle.alreadySuspended
              : t.admin.lifecycle.alreadyActive,
            isTransport: false,
            isStale: true,
          });
        } else if (err.isTransport) {
          setErrorState({
            message: `${t.admin.saveFailed}`,
            isTransport: true,
            isStale: false,
          });
        } else {
          setErrorState({
            message: t.errors[err.code] ?? err.message ?? t.errors.generic,
            isTransport: false,
            isStale: false,
          });
        }
      } else {
        setErrorState({
          message: t.errors.generic,
          isTransport: false,
          isStale: false,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="v-dialog"
      aria-labelledby="lifecycle-dialog-title"
      onCancel={(event) => {
        if (submitting) event.preventDefault();
      }}
      onClose={() => {
        if (!submitting) onClose();
      }}
    >
      <div className="v-dialog__inner">
        <div className="v-dialog__head">
          <h2 id="lifecycle-dialog-title" className="v-dialog__title">
            {isSuspend ? t.admin.lifecycle.suspendTitle : t.admin.lifecycle.resumeTitle}
          </h2>
          <button
            type="button"
            className="v-btn v-btn--ghost"
            disabled={submitting}
            onClick={onClose}
          >
            <X size={15} aria-hidden="true" />
            <span>{t.admin.close}</span>
          </button>
        </div>

        <div className="v-dialog__body">
          <div className={`v-callout ${isSuspend ? "v-callout--warn" : "v-callout--human"}`} role="status">
            <div className="v-callout__main">
              {isSuspend ? (
                <PauseCircle size={18} className="v-callout__icon" aria-hidden="true" />
              ) : (
                <PlayCircle size={18} className="v-callout__icon" aria-hidden="true" />
              )}
              <div>
                <p className="v-callout__title">{displayName}</p>
                <p className="v-callout__body">
                  {isSuspend ? t.admin.lifecycle.suspendEffect : t.admin.lifecycle.resumeEffect}
                </p>
              </div>
            </div>
          </div>

          <div className="v-recap" role="region" aria-label={t.decision.recap}>
            <div className="v-recap__grid">
              <div>
                <div className="v-meta-label">{t.detail.agent}</div>
                <div className="v-meta-val">
                  {displayName}{" "}
                  <span className="uc04-reference v-queue-meta">({agent.id})</span>
                </div>
              </div>
              <div>
                <div className="v-meta-label">{t.app.profile}</div>
                <div className="v-meta-val">{currentUser.nom}</div>
              </div>
              <div>
                <div className="v-meta-label">{t.admin.lifecycle.currentState} → {t.admin.lifecycle.nextState}</div>
                <div className="a-state-transition">
                  <AgentStatusBadge etat={agent.etat} />
                  <ArrowRight
                    size={14}
                    aria-hidden="true"
                    style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }}
                  />
                  <AgentStatusBadge etat={nextEtat} />
                </div>
              </div>
              <div>
                <div className="v-meta-label">{t.admin.lifecycle.stateVersionLabel}</div>
                <div className="v-meta-val uc04-num">
                  {t.admin.agents.stateVersion(agent.versionEtat)}
                </div>
              </div>
            </div>
          </div>

          <div className="v-field">
            <label htmlFor="lifecycle-motif" className="v-label">
              {t.admin.lifecycle.motif}
            </label>
            <span className="v-field-hint">{t.admin.lifecycle.motifRequired}</span>
            <textarea
              ref={motifRef}
              id="lifecycle-motif"
              className="v-textarea"
              dir="auto"
              value={motif}
              disabled={submitting}
              placeholder={
                isSuspend
                  ? t.admin.lifecycle.motifPlaceholderSuspend
                  : t.admin.lifecycle.motifPlaceholderResume
              }
              onChange={(e) => {
                setMotif(e.target.value);
                if (errorState?.message === t.admin.lifecycle.motifMissing) {
                  setErrorState(null);
                }
              }}
            />
          </div>

          {errorState ? (
            <div className="v-callout v-callout--danger" role="alert">
              <div className="v-callout__main">
                <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
                <p className="v-callout__title">{errorState.message}</p>
              </div>
              {errorState.isStale ? (
                <button
                  type="button"
                  className="v-btn"
                  disabled={submitting}
                  onClick={() => void onRefreshAgents()}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>{t.admin.reloadLatest}</span>
                </button>
              ) : errorState.isTransport ? (
                <button
                  type="button"
                  className="v-btn"
                  disabled={submitting}
                  onClick={() => void handleConfirm()}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>{t.queue.retry}</span>
                </button>
              ) : null}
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
            {t.admin.close}
          </button>
          <button
            type="button"
            className={`v-btn ${isSuspend ? "v-btn--danger" : "v-btn--primary"} ${submitting ? "v-btn--busy" : ""}`}
            disabled={submitting}
            onClick={() => void handleConfirm()}
          >
            {isSuspend ? (
              <PauseCircle size={15} aria-hidden="true" />
            ) : (
              <PlayCircle size={15} aria-hidden="true" />
            )}
            <span className="v-btn__label">
              {submitting
                ? t.admin.sending
                : isSuspend
                  ? t.admin.lifecycle.confirmSuspend
                  : t.admin.lifecycle.confirmResume}
            </span>
          </button>
        </div>
      </div>
    </dialog>
  );
}
