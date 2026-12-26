import { useEffect, useRef } from "react";
import { CheckCircle2, Mail, Paperclip, X } from "lucide-react";
import { useI18n } from "../i18n/context";
import { localizePieceName } from "../i18n/domain-glossary";
import type { EscalationEmail } from "../api/types";

interface EmailPreviewDialogProps {
  email: EscalationEmail;
  onClose: () => void;
}

export function EmailPreviewDialog({ email, onClose }: EmailPreviewDialogProps) {
  const { t, locale, formatDate } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (dlg && !dlg.open) dlg.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="v-dialog"
      aria-labelledby="email-preview-title"
      onClose={onClose}
    >
      <div className="v-dialog__inner">
        <div className="v-dialog__head">
          <div style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
            <Mail size={18} color="var(--uc04-expert)" aria-hidden="true" />
            <h2 id="email-preview-title" className="v-dialog__title">
              {t.escalation.emailPreviewTitle}
            </h2>
          </div>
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
          <div className="v-callout v-callout--expert" role="status">
            <div className="v-callout__main">
              <CheckCircle2 size={17} className="v-callout__icon" aria-hidden="true" />
              <div>
                <p className="v-callout__title">{t.escalation.sentTitle}</p>
                <p className="v-callout__body">{t.escalation.emailMockNotice}</p>
              </div>
            </div>
          </div>

          <div className="v-email-envelope">
            <div className="v-email-row">
              <span className="v-meta-label">{t.escalation.emailFrom}</span>
              <span className="v-meta-val">
                {email.expediteurNom}{" "}
                <span className="uc04-reference v-queue-meta">
                  &lt;{email.expediteurEmail}&gt;
                </span>
              </span>
            </div>
            <div className="v-email-row">
              <span className="v-meta-label">{t.escalation.emailTo}</span>
              <span className="v-meta-val">
                {email.destinataireNom}{" "}
                <span className="uc04-reference v-queue-meta">
                  &lt;{email.destinataireEmail}&gt;
                </span>
              </span>
            </div>
            <div className="v-email-row">
              <span className="v-meta-label">{t.escalation.emailSubject}</span>
              <span className="v-meta-val" dir="auto">
                {email.objet}
              </span>
            </div>
            <div className="v-email-row">
              <span className="v-meta-label">{t.escalation.emailSentAt}</span>
              <span className="v-meta-val uc04-num">{formatDate(email.envoyeLe)}</span>
            </div>
          </div>

          <pre className="v-email-body-pre" dir="auto">
            {email.corps}
          </pre>

          {email.piecesJointes.length > 0 ? (
            <div>
              <p className="v-section-title" style={{ marginBottom: 8 }}>
                {t.escalation.emailAttachments} ({email.piecesJointes.length})
              </p>
              <div className="v-attachment-list">
                {email.piecesJointes.map((pj) => (
                  <span key={pj.id} className="v-attachment-chip v-attachment-chip--checked">
                    <Paperclip size={13} aria-hidden="true" />
                    <span>{localizePieceName(pj.nom, locale)}</span>
                    <span className="uc04-reference" style={{ opacity: 0.78 }}>
                      ({pj.reference})
                    </span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="v-dialog__foot">
          <button type="button" className="v-btn v-btn--primary" onClick={onClose}>
            {t.cancel.close}
          </button>
        </div>
      </div>
    </dialog>
  );
}
