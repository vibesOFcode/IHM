import { useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Lock,
  Mail,
  Paperclip,
  PenLine,
  RefreshCw,
  Send,
  UserCheck,
  XCircle,
} from "lucide-react";
import { useI18n } from "../i18n/context";
import { localizePieceName } from "../i18n/domain-glossary";
import { useSession } from "../state/session";
import { ApiError, newIdempotencyKey } from "../api/client";
import { postDecision, postEscalation } from "../api/endpoints";
import { BUSINESS_RESULTS_BY_TYPE, REJECTION_RESULT_BY_TYPE } from "../domain/statuses";
import type { BusinessResult } from "../domain/types";
import type { DossierDetail, EscalationEmail } from "../api/types";
import { AiProposalBadge } from "./Badge";
import { notify } from "./Toast";

export type OperatorChoice = "valider" | "corriger" | "rejeter" | "escalader";

export interface DossierDraft {
  choice: OperatorChoice | null;
  correctedResult: BusinessResult | "";
  motif: string;
  expertId: string;
  emailSubject: string;
  escalationMotif: string;
  pieceIds: string[];
}

export function createEmptyDraft(dossier?: DossierDetail): DossierDraft {
  const defaultPieces = dossier
    ? dossier.pieces.filter((p) => p.statut === "disponible").map((p) => p.id)
    : [];
  return {
    choice: null, // Explicitly null: zero pre-selection at open (Critère 01)
    correctedResult: "",
    motif: "",
    expertId: "",
    emailSubject: dossier
      ? `[Escalade UC04] Dossier ${dossier.reference} — Demande d’avis expert`
      : "",
    escalationMotif: "",
    pieceIds: defaultPieces,
  };
}

interface DecisionTrayProps {
  dossier: DossierDetail;
  draft: DossierDraft;
  onDraftChange: (next: DossierDraft) => void;
  onCommitted: () => Promise<void>;
  onStaleVersion: () => void;
  onInspectEmail: (email: EscalationEmail) => void;
}

export function DecisionTray({
  dossier,
  draft,
  onDraftChange,
  onCommitted,
  onStaleVersion,
  onInspectEmail,
}: DecisionTrayProps) {
  const { t, locale } = useI18n();
  const { currentUser, managerUsers } = useSession();
  const [submitting, setSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    isTransport: boolean;
    isStale: boolean;
  } | null>(null);

  const idempotencyRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const proposal = dossier.propositionCourante;
  const userInScope =
    currentUser.perimetres.includes("*") || currentUser.perimetres.includes(dossier.perimetre);

  const isAssignedExpert =
    dossier.statut === "en_expertise" &&
    currentUser.expert &&
    dossier.escaladeActive?.expertId === currentUser.id;

  const canDecide =
    Boolean(proposal) &&
    userInScope &&
    (dossier.statut === "en_attente" || isAssignedExpert);

  const canEscalate = userInScope && dossier.statut === "en_attente";

  const eligibleExperts = managerUsers.filter(
    (u) =>
      u.expert &&
      u.actif &&
      (u.perimetres.includes("*") || u.perimetres.includes(dossier.perimetre)),
  );

  if (!canDecide) {
    let explanation = t.detail.readOnlyScope;
    if (dossier.statut === "en_expertise") {
      explanation = t.detail.readOnlyExpertise(dossier.escaladeActive?.expertNom ?? "Expert");
    } else if (dossier.statut === "traite") {
      explanation = t.detail.readOnlyTraite;
    } else if (dossier.statut === "conteste") {
      explanation = t.detail.readOnlyConteste;
    }
    return (
      <section className="v-decision-box" aria-labelledby="decision-tray-heading">
        <div className="v-callout">
          <div className="v-callout__main">
            <Lock size={16} className="v-callout__icon" aria-hidden="true" />
            <div>
              <h2 id="decision-tray-heading" className="v-callout__title">
                {t.detail.readOnly}
              </h2>
              <p className="v-callout__body">{explanation}</p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const selectChoice = (choice: OperatorChoice) => {
    setErrorState(null);
    onDraftChange({
      ...draft,
      choice: draft.choice === choice ? null : choice,
      emailSubject: draft.emailSubject || t.escalation.emailSubjectDefault(dossier.reference),
      pieceIds:
        draft.pieceIds.length > 0
          ? draft.pieceIds
          : dossier.pieces.filter((p) => p.statut === "disponible").map((p) => p.id),
    });
  };

  const togglePiece = (pieceId: string) => {
    const exists = draft.pieceIds.includes(pieceId);
    onDraftChange({
      ...draft,
      pieceIds: exists
        ? draft.pieceIds.filter((id) => id !== pieceId)
        : [...draft.pieceIds, pieceId],
    });
  };

  const getKeyFor = (scope: string, fingerprint: string) => {
    if (!idempotencyRef.current || idempotencyRef.current.fingerprint !== fingerprint) {
      idempotencyRef.current = {
        fingerprint,
        key: newIdempotencyKey(scope),
      };
    }
    return idempotencyRef.current.key;
  };

  const submitDecision = async () => {
    if (!proposal || !draft.choice || draft.choice === "escalader") return;

    const action = draft.choice;
    let resultat: BusinessResult;
    let motif: string | null = null;

    if (action === "valider") {
      if (!dossier.complet) {
        setErrorState({ message: t.decision.validerBlocked, isTransport: false, isStale: false });
        return;
      }
      resultat = proposal.decisionProposee;
    } else if (action === "corriger") {
      if (!draft.correctedResult) {
        setErrorState({ message: t.decision.resultMissing, isTransport: false, isStale: false });
        return;
      }
      if (!draft.motif.trim()) {
        setErrorState({ message: t.decision.motifMissing, isTransport: false, isStale: false });
        return;
      }
      resultat = draft.correctedResult;
      motif = draft.motif.trim();
    } else {
      if (!draft.motif.trim()) {
        setErrorState({ message: t.decision.motifMissing, isTransport: false, isStale: false });
        return;
      }
      resultat = REJECTION_RESULT_BY_TYPE[dossier.type];
      motif = draft.motif.trim();
    }

    setSubmitting(true);
    setErrorState(null);

    const fingerprint = `dec:${dossier.id}:${dossier.version}:${proposal.id}:${action}:${resultat}:${motif ?? ""}`;
    const key = getKeyFor(`dec-${dossier.id}`, fingerprint);

    try {
      const res = await postDecision(currentUser.id, dossier.id, key, {
        versionExaminee: dossier.version,
        propositionId: proposal.id,
        action,
        resultat,
        motif,
      });
      idempotencyRef.current = null;
      notify({
        tone: "success",
        title: t.decision.successTitle[action],
        description: `${t.decision.successBody(res.dossier.reference, res.dossier.version)} · ${t.decision.successEvent(res.evenement.id)}`,
      });
      onDraftChange(createEmptyDraft(dossier));
      await onCommitted();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_OBSOLETE") {
          onStaleVersion();
          setErrorState({
            message: `${t.decision.staleError} (${t.decision.draftKept})`,
            isTransport: false,
            isStale: true,
          });
        } else if (err.isTransport) {
          setErrorState({
            message: t.decision.transportError,
            isTransport: true,
            isStale: false,
          });
        } else {
          setErrorState({
            message: err.message || t.errors[err.code] || t.errors.generic,
            isTransport: false,
            isStale: false,
          });
        }
      } else {
        setErrorState({ message: t.errors.generic, isTransport: false, isStale: false });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const submitEscalation = async () => {
    if (!draft.expertId) {
      setErrorState({ message: t.escalation.expertMissing, isTransport: false, isStale: false });
      return;
    }
    if (!draft.escalationMotif.trim()) {
      setErrorState({ message: t.decision.motifMissing, isTransport: false, isStale: false });
      return;
    }

    setSubmitting(true);
    setErrorState(null);

    const trimmedMotif = draft.escalationMotif.trim();
    const subject = draft.emailSubject.trim() || t.escalation.emailSubjectDefault(dossier.reference);
    const sortedPieces = [...draft.pieceIds].sort();
    const fingerprint = `esc:${dossier.id}:${dossier.version}:${draft.expertId}:${subject}:${trimmedMotif}:${sortedPieces.join(",")}`;
    const key = getKeyFor(`esc-${dossier.id}`, fingerprint);

    try {
      const res = await postEscalation(currentUser.id, key, {
        dossierId: dossier.id,
        versionExaminee: dossier.version,
        expertId: draft.expertId,
        motif: trimmedMotif,
        pieceIds: draft.pieceIds,
        objetEmail: subject,
      });
      const expertUser = eligibleExperts.find((u) => u.id === draft.expertId);
      const expertName = expertUser?.nom ?? draft.expertId;
      const expertEmail =
        res.escalade.emailEnvoye?.destinataireEmail ??
        expertUser?.email ??
        `${draft.expertId}@supervision-ia.ma`;
      const sentEmail = res.escalade.emailEnvoye;
      idempotencyRef.current = null;
      notify({
        tone: "info",
        title: t.escalation.sentTitle,
        description: t.escalation.sentBody(expertName, expertEmail),
        actionLabel: sentEmail ? t.escalation.emailInspect : undefined,
        onAction: sentEmail ? () => onInspectEmail(sentEmail) : undefined,
      });
      onDraftChange(createEmptyDraft(dossier));
      await onCommitted();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_OBSOLETE") {
          onStaleVersion();
          setErrorState({
            message: `${t.decision.staleError} (${t.decision.draftKept})`,
            isTransport: false,
            isStale: true,
          });
        } else if (err.isTransport) {
          setErrorState({
            message: t.escalation.transportError,
            isTransport: true,
            isStale: false,
          });
        } else {
          setErrorState({
            message: err.message || t.errors[err.code] || t.errors.generic,
            isTransport: false,
            isStale: false,
          });
        }
      } else {
        setErrorState({ message: t.errors.generic, isTransport: false, isStale: false });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const allowedResults = BUSINESS_RESULTS_BY_TYPE[dossier.type];
  const rejectionResult = REJECTION_RESULT_BY_TYPE[dossier.type];
  const selectedExpert = eligibleExperts.find((u) => u.id === draft.expertId);

  const resolvedDecisionResult: BusinessResult | null =
    draft.choice === "valider" && proposal
      ? proposal.decisionProposee
      : draft.choice === "corriger" && draft.correctedResult
        ? draft.correctedResult
        : draft.choice === "rejeter"
          ? rejectionResult
          : null;

  return (
    <section className="v-decision-box" aria-labelledby="decision-tray-heading">
      <div className="v-decision-box__head">
        <h2 id="decision-tray-heading" className="v-decision-box__title">
          {t.decision.trayTitle}
        </h2>
        <p className="v-decision-box__hint">{t.decision.trayHint}</p>
      </div>

      {isAssignedExpert ? (
        <div className="v-callout v-callout--expert" role="status">
          <div className="v-callout__main">
            <ArrowUpRight size={16} className="v-callout__icon" aria-hidden="true" />
            <p className="v-callout__title">{t.detail.expertTurn}</p>
          </div>
        </div>
      ) : null}

      <div className="v-action-choices" role="group" aria-label={t.decision.trayTitle}>
        <button
          type="button"
          className="v-choice-btn v-choice-btn--valider"
          aria-pressed={draft.choice === "valider"}
          disabled={!dossier.complet || submitting}
          title={!dossier.complet ? t.decision.validerBlocked : undefined}
          onClick={() => selectChoice("valider")}
        >
          <span className="v-choice-btn__icon" aria-hidden="true">
            <UserCheck size={17} />
          </span>
          <span className="v-choice-btn__text">
            <span className="v-choice-btn__label">{t.action.valider}</span>
            <span className="v-choice-btn__sub">
              {!dossier.complet ? t.decision.validerBlocked : t.decision.validerHelp}
            </span>
          </span>
        </button>

        <button
          type="button"
          className="v-choice-btn v-choice-btn--corriger"
          aria-pressed={draft.choice === "corriger"}
          disabled={submitting}
          onClick={() => selectChoice("corriger")}
        >
          <span className="v-choice-btn__icon" aria-hidden="true">
            <PenLine size={17} />
          </span>
          <span className="v-choice-btn__text">
            <span className="v-choice-btn__label">{t.action.corriger}</span>
            <span className="v-choice-btn__sub">{t.decision.corrigerHelp}</span>
          </span>
        </button>

        <button
          type="button"
          className="v-choice-btn v-choice-btn--rejeter"
          aria-pressed={draft.choice === "rejeter"}
          disabled={submitting}
          onClick={() => selectChoice("rejeter")}
        >
          <span className="v-choice-btn__icon" aria-hidden="true">
            <XCircle size={17} />
          </span>
          <span className="v-choice-btn__text">
            <span className="v-choice-btn__label">{t.action.rejeter}</span>
            <span className="v-choice-btn__sub">{t.decision.rejeterHelp}</span>
          </span>
        </button>

        {canEscalate ? (
          <button
            type="button"
            className="v-choice-btn v-choice-btn--escalader"
            aria-pressed={draft.choice === "escalader"}
            disabled={submitting}
            onClick={() => selectChoice("escalader")}
          >
            <span className="v-choice-btn__icon" aria-hidden="true">
              <Mail size={17} />
            </span>
            <span className="v-choice-btn__text">
              <span className="v-choice-btn__label">{t.action.escalader}</span>
              <span className="v-choice-btn__sub">{t.decision.escaladerHelp}</span>
            </span>
          </button>
        ) : null}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {/* Progressive form for Valider / Corriger / Rejeter */}
        {draft.choice && draft.choice !== "escalader" && proposal ? (
          <motion.div
            key={`form-${draft.choice}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            style={{ display: "flex", flexDirection: "column", gap: "var(--uc04-s3)" }}
          >
            {draft.choice === "corriger" ? (
              <div className="v-field">
                <label htmlFor="decision-new-result" className="v-label">
                  {t.decision.newResult}
                </label>
                <select
                  id="decision-new-result"
                  className="v-select"
                  style={{ minHeight: 40, fontSize: "var(--uc04-text-sm)" }}
                  value={draft.correctedResult}
                  disabled={submitting}
                  onChange={(e) =>
                    onDraftChange({
                      ...draft,
                      correctedResult: e.target.value as BusinessResult | "",
                    })
                  }
                >
                  <option value="">{t.decision.chooseResult}</option>
                  {allowedResults.map((res) => (
                    <option key={res} value={res}>
                      {t.result[res]}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {draft.choice === "corriger" || draft.choice === "rejeter" ? (
              <div className="v-field">
                <label htmlFor="decision-motif" className="v-label">
                  {t.decision.motif}
                </label>
                <span className="v-field-hint">{t.decision.motifRequired}</span>
                <textarea
                  id="decision-motif"
                  className="v-textarea"
                  value={draft.motif}
                  disabled={submitting}
                  placeholder={
                    draft.choice === "corriger"
                      ? t.decision.motifPlaceholderCorrect
                      : t.decision.motifPlaceholderReject
                  }
                  onChange={(e) => onDraftChange({ ...draft, motif: e.target.value })}
                />
              </div>
            ) : null}

            {/* Explicit recap before confirmation (G03) */}
            <div className="v-recap" role="region" aria-label={t.decision.recap}>
              <p className="v-recap__title">{t.decision.recap}</p>
              <div className="v-recap__grid">
                <div>
                  <div className="v-meta-label">{t.decision.recapProposal}</div>
                  <div style={{ marginTop: 4 }}>
                    <AiProposalBadge result={proposal.decisionProposee} />
                  </div>
                </div>
                <div>
                  <div className="v-meta-label">{t.decision.recapDecision}</div>
                  <div style={{ marginTop: 4, fontWeight: 700 }}>
                    {resolvedDecisionResult ? (
                      <span
                        className={`v-tag ${draft.choice === "rejeter" ? "v-tag--danger" : "v-tag--human"}`}
                      >
                        <CheckCircle2 size={13} aria-hidden="true" />
                        <span>{t.result[resolvedDecisionResult]}</span>
                      </span>
                    ) : (
                      <span className="v-queue-meta">—</span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="v-meta-label">{t.decision.recapVersion}</div>
                  <div className="v-meta-val uc04-num">v{dossier.version}</div>
                </div>
                <div>
                  <div className="v-meta-label">{t.app.profile}</div>
                  <div className="v-meta-val">{currentUser.nom}</div>
                </div>
              </div>
              <p className="v-recap__consequence">
                <strong>{t.decision.recapConsequence} :</strong>{" "}
                {draft.choice === "valider"
                  ? t.decision.consequenceValider
                  : draft.choice === "corriger"
                    ? t.decision.consequenceCorriger
                    : t.decision.consequenceRejeter}
              </p>
            </div>

            {errorState ? (
              <div className="v-callout v-callout--danger" role="alert">
                <div className="v-callout__main">
                  <AlertTriangle size={16} className="v-callout__icon" aria-hidden="true" />
                  <p className="v-callout__title">{errorState.message}</p>
                </div>
                {errorState.isTransport ? (
                  <button
                    type="button"
                    className="v-btn v-btn--sm"
                    disabled={submitting}
                    onClick={() => void submitDecision()}
                  >
                    <RefreshCw size={13} aria-hidden="true" />
                    <span>{t.decision.retry}</span>
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="v-form-actions">
              <button
                type="button"
                className="v-btn"
                disabled={submitting}
                onClick={() => {
                  setErrorState(null);
                  onDraftChange({ ...draft, choice: null });
                }}
              >
                {t.decision.back}
              </button>
              <button
                type="button"
                className={`v-btn ${draft.choice === "rejeter" ? "v-btn--danger" : "v-btn--primary"} ${submitting ? "v-btn--busy" : ""}`}
                disabled={submitting}
                onClick={() => void submitDecision()}
              >
                <span className="v-btn__label">
                  {submitting ? t.decision.sending : t.decision.confirm[draft.choice]}
                </span>
              </button>
            </div>
          </motion.div>
        ) : null}

        {/* Progressive Mocked Email Composer for Escalader (G05) */}
        {draft.choice === "escalader" ? (
          <motion.div
            key="form-escalader"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            style={{ display: "flex", flexDirection: "column", gap: "var(--uc04-s3)" }}
          >
            <div className="v-email-composer">
              <div className="v-email-composer__head">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                  <Mail size={15} aria-hidden="true" />
                  <span>{t.escalation.composerTitle}</span>
                </span>
                <span className="uc04-reference">{dossier.reference}</span>
              </div>

              <div className="v-email-composer__body">
                <p className="v-field-hint" style={{ margin: 0 }}>
                  {t.escalation.intro}
                </p>

                <div className="v-email-envelope">
                  <div className="v-email-row">
                    <span className="v-meta-label">{t.escalation.emailFrom}</span>
                    <span className="v-meta-val">
                      {currentUser.nom}{" "}
                      <span className="uc04-reference v-queue-meta">
                        &lt;{currentUser.email ?? `${currentUser.id}@supervision-ia.ma`}&gt;
                      </span>
                    </span>
                  </div>
                  <div className="v-email-row" style={{ alignItems: "center" }}>
                    <label htmlFor="esc-expert" className="v-meta-label">
                      {t.escalation.emailTo}
                    </label>
                    <select
                      id="esc-expert"
                      className="v-select"
                      style={{ minHeight: 36, fontSize: "var(--uc04-text-xs)" }}
                      value={draft.expertId}
                      disabled={submitting}
                      onChange={(e) => onDraftChange({ ...draft, expertId: e.target.value })}
                    >
                      <option value="">
                        {eligibleExperts.length > 0
                          ? t.escalation.chooseExpert
                          : t.escalation.noExpert}
                      </option>
                      {eligibleExperts.map((exp) => (
                        <option key={exp.id} value={exp.id}>
                          {exp.nom} — {exp.email ?? `${exp.id}@supervision-ia.ma`} ({t.app.expert})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="v-email-row" style={{ alignItems: "center" }}>
                    <label htmlFor="esc-subject" className="v-meta-label">
                      {t.escalation.emailSubject}
                    </label>
                    <input
                      id="esc-subject"
                      type="text"
                      className="v-input"
                      style={{ padding: "6px 10px", fontSize: "var(--uc04-text-xs)" }}
                      value={draft.emailSubject}
                      disabled={submitting}
                      onChange={(e) => onDraftChange({ ...draft, emailSubject: e.target.value })}
                    />
                  </div>
                </div>

                <div className="v-field">
                  <label htmlFor="esc-motif" className="v-label">
                    {t.escalation.motif}
                  </label>
                  <span className="v-field-hint">{t.decision.motifRequired}</span>
                  <textarea
                    id="esc-motif"
                    className="v-textarea"
                    value={draft.escalationMotif}
                    disabled={submitting}
                    placeholder={t.escalation.motifPlaceholder}
                    onChange={(e) => onDraftChange({ ...draft, escalationMotif: e.target.value })}
                  />
                </div>

                <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                  <legend className="v-label" style={{ marginBottom: 4 }}>
                    {t.escalation.pieces}
                  </legend>
                  <p className="v-field-hint" style={{ margin: "0 0 8px" }}>
                    {t.escalation.piecesHint}
                  </p>
                  <div className="v-attachment-list">
                    {dossier.pieces.map((piece) => {
                      const checked = draft.pieceIds.includes(piece.id);
                      return (
                        <button
                          key={piece.id}
                          type="button"
                          aria-pressed={checked}
                          disabled={submitting}
                          className={`v-attachment-chip ${checked ? "v-attachment-chip--checked" : ""}`}
                          onClick={() => togglePiece(piece.id)}
                        >
                          <Paperclip size={13} aria-hidden="true" />
                          <span>{localizePieceName(piece.nom, locale)}</span>
                          <span style={{ opacity: 0.72, fontWeight: 500 }}>
                            ({piece.statut === "disponible" ? t.detail.pieceAvailable : t.detail.pieceMissing})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                {selectedExpert ? (
                  <p className="v-queue-meta" style={{ margin: 0 }}>
                    {t.escalation.emailMockNotice}
                  </p>
                ) : null}
              </div>
            </div>

            {errorState ? (
              <div className="v-callout v-callout--danger" role="alert">
                <div className="v-callout__main">
                  <AlertTriangle size={16} className="v-callout__icon" aria-hidden="true" />
                  <p className="v-callout__title">{errorState.message}</p>
                </div>
                {errorState.isTransport ? (
                  <button
                    type="button"
                    className="v-btn v-btn--sm"
                    disabled={submitting}
                    onClick={() => void submitEscalation()}
                  >
                    <RefreshCw size={13} aria-hidden="true" />
                    <span>{t.decision.retry}</span>
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="v-form-actions">
              <button
                type="button"
                className="v-btn"
                disabled={submitting}
                onClick={() => {
                  setErrorState(null);
                  onDraftChange({ ...draft, choice: null });
                }}
              >
                {t.decision.back}
              </button>
              <button
                type="button"
                className={`v-btn v-btn--expert ${submitting ? "v-btn--busy" : ""}`}
                disabled={submitting || eligibleExperts.length === 0}
                onClick={() => void submitEscalation()}
              >
                <span className="v-btn__label">
                  <Send size={14} aria-hidden="true" />
                  <span>{submitting ? t.escalation.sending : t.escalation.confirm}</span>
                </span>
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}
