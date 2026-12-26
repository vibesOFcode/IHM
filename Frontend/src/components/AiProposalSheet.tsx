import { AlertTriangle, ExternalLink, Sparkles } from "lucide-react";
import { useI18n } from "../i18n/context";
import {
  localizeAgentName,
  localizeFactDescription,
  localizeFactValue,
  localizeJustification,
  localizePieceName,
  localizeRuleName,
} from "../i18n/domain-glossary";
import { AgentStatusBadge, AiProposalBadge } from "./Badge";
import type { PieceView, ProposalDetail } from "../api/types";

interface AiProposalSheetProps {
  proposal: ProposalDetail;
  pieces: PieceView[];
  onInspectPiece: (pieceId: string) => void;
}

export function AiProposalSheet({ proposal, pieces, onInspectPiece }: AiProposalSheetProps) {
  const { t, locale, formatDate, formatRuleCondition, formatRuleException } = useI18n();

  const hasConflict = proposal.reglesAppliquees.some((r) => r.enConflit);
  const unsourcedFactsCount = proposal.faits.filter((f) => !f.sourcePieceId).length;
  const isInsufficient = hasConflict || unsourcedFactsCount > 0;

  return (
    <section className="v-ai-sheet" aria-labelledby="ai-proposal-heading">
      <div className="v-ai-sheet__head">
        <div className="v-ai-sheet__top">
          <h2 id="ai-proposal-heading" className="v-ai-sheet__title">
            <Sparkles size={16} aria-hidden="true" />
            <span>{t.detail.aiTitle}</span>
          </h2>
          <AiProposalBadge result={proposal.decisionProposee} />
        </div>
        <p className="v-ai-sheet__disclaimer">{t.detail.aiDisclaimer}</p>
      </div>

      <div className="v-ai-sheet__body">
        <div className="v-meta-strip">
          <span className="v-meta-item">
            <span className="v-meta-label">{t.detail.agent}</span>
            <span className="v-meta-val">{localizeAgentName(proposal.agentNom, locale)}</span>
            <AgentStatusBadge etat={proposal.agentEtat} />
          </span>
          <span className="v-meta-item">
            <span className="v-meta-label">{t.detail.proposedOn}</span>
            <span className="v-meta-val uc04-num">{formatDate(proposal.date)}</span>
          </span>
          <span className="v-meta-item">
            <span className="v-tag v-tag--neutral">{t.detail.rulesVersion(proposal.versionRegles)}</span>
          </span>
        </div>

        {proposal.agentEtat === "suspendu" ? (
          <div className="v-callout v-callout--warn" role="status">
            <div className="v-callout__main">
              <AlertTriangle size={16} className="v-callout__icon" aria-hidden="true" />
              <p className="v-callout__title">{t.detail.agentSuspended}</p>
            </div>
          </div>
        ) : null}

        {isInsufficient ? (
          <div className="v-callout v-callout--warn" role="status">
            <div className="v-callout__main">
              <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
              <div>
                <p className="v-callout__title">{t.detail.insufficient}</p>
                <p className="v-callout__body">
                  {hasConflict ? `${t.detail.insufficientConflict} ` : ""}
                  {unsourcedFactsCount > 0 ? t.detail.insufficientNoSource(unsourcedFactsCount) : ""}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        <div>
          <h3 className="v-section-title">{t.detail.justification}</h3>
          <p className="v-prose" dir="auto">
            {localizeJustification(proposal.justification, locale)}
          </p>
        </div>

        <div>
          <h3 className="v-section-title">{t.detail.facts}</h3>
          <div className="v-facts-list">
            {proposal.faits.map((fact, idx) => {
              const sourcePiece = fact.sourcePieceId
                ? pieces.find((p) => p.id === fact.sourcePieceId)
                : undefined;
              const isMoneyVal = /\b[A-Z]{3}$/.test(fact.valeur.trim());
              return (
                <div key={`${fact.description}-${idx}`} className="v-fact-row">
                  <span className="v-fact-desc">
                    {localizeFactDescription(fact.description, locale)}
                  </span>
                  <span
                    className={`v-fact-val ${isMoneyVal ? "uc04-money" : ""}`}
                    dir={isMoneyVal ? "ltr" : "auto"}
                  >
                    {localizeFactValue(fact.valeur, locale)}
                  </span>
                  {sourcePiece ? (
                    <button
                      type="button"
                      className="v-link-btn"
                      onClick={() => onInspectPiece(sourcePiece.id)}
                    >
                      <ExternalLink size={12} aria-hidden="true" />
                      <span>{localizePieceName(sourcePiece.nom, locale)}</span>
                    </button>
                  ) : (
                    <span className="v-tag v-tag--warn">
                      <AlertTriangle size={12} aria-hidden="true" />
                      <span>{t.detail.factNoSource}</span>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {proposal.reglesAppliquees.length > 0 ? (
          <div>
            <h3 className="v-section-title">{t.detail.rules}</h3>
            <div className="v-rules-list">
              {proposal.reglesAppliquees.map((rule) => {
                const formattedException = formatRuleException(rule.exception);
                return (
                  <div
                    key={rule.id}
                    className={`v-rule-item ${rule.enConflit ? "v-rule-item--conflict" : ""}`}
                  >
                    <div className="v-rule-head">
                      <span className="v-rule-name">{localizeRuleName(rule.nom, locale)}</span>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <AiProposalBadge result={rule.resultat} />
                        {rule.enConflit ? (
                          <span className="v-tag v-tag--warn">
                            <AlertTriangle size={12} aria-hidden="true" />
                            <span>{t.detail.ruleConflict}</span>
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <p className="v-rule-cond">{formatRuleCondition(rule.condition)}</p>
                    {formattedException ? (
                      <p className="v-rule-cond">
                        <strong>{t.detail.ruleException} :</strong> {formattedException}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
