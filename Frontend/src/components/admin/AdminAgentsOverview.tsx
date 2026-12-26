import { useEffect, useState } from "react";
import { AlertTriangle, Info, PauseCircle, PlayCircle, Settings2 } from "lucide-react";
import { ApiError } from "../../api/client";
import { fetchAcceptanceReport } from "../../api/endpoints";
import { useI18n } from "../../i18n/context";
import { localizeAgentName } from "../../i18n/domain-glossary";
import { AgentStatusBadge } from "../Badge";
import type { AcceptanceReportView, AgentSummary } from "../../api/types";

interface AdminAgentsOverviewProps {
  userId: string;
  agents: AgentSummary[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onViewAcceptance: () => void;
  onConfigure: (agent: AgentSummary) => void;
  onRequestLifecycle: (agent: AgentSummary, mode: "suspend" | "resume") => void;
}

export function AdminAgentsOverview({
  userId,
  agents,
  loading,
  error,
  onRetry,
  onViewAcceptance,
  onConfigure,
  onRequestLifecycle,
}: AdminAgentsOverviewProps) {
  const { t, locale, formatDate } = useI18n();
  const [acceptanceReport, setAcceptanceReport] = useState<AcceptanceReportView | null>(null);
  const [acceptanceLoading, setAcceptanceLoading] = useState(true);
  const [acceptanceError, setAcceptanceError] = useState<string | null>(null);
  const [acceptanceRetryCount, setAcceptanceRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setAcceptanceLoading(true);
    setAcceptanceError(null);
    setAcceptanceReport(null);

    const loadAcceptanceReport = async () => {
      try {
        const response = await fetchAcceptanceReport(userId, {}, controller.signal);
        if (!controller.signal.aborted) setAcceptanceReport(response);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiError) {
          setAcceptanceError(t.errors[err.code] ?? err.message ?? t.errors.generic);
        } else {
          setAcceptanceError(t.errors.generic);
        }
      } finally {
        if (!controller.signal.aborted) setAcceptanceLoading(false);
      }
    };

    void loadAcceptanceReport();
    return () => controller.abort();
  }, [acceptanceRetryCount, t, userId]);

  const acceptanceRate =
    acceptanceReport?.taux === null || !acceptanceReport
      ? "—"
      : `${new Intl.NumberFormat(locale === "ar" ? "ar-MA-u-nu-latn" : "fr-FR", {
          maximumFractionDigits: 2,
        }).format(acceptanceReport.taux)} %`;

  return (
    <section className="a-section" aria-labelledby="admin-agents-heading">
      <div className="a-section__head">
        <div className="a-section__title-wrap">
          <h2 id="admin-agents-heading" className="a-section__title">
            {t.admin.agents.heading}
          </h2>
          {!loading && !error ? (
            <span className="v-queue-count uc04-num">
              {t.admin.agents.count(agents.length)}
            </span>
          ) : null}
        </div>
      </div>

      <section
        className="a-config-card"
        aria-labelledby="admin-acceptance-summary-heading"
        aria-busy={acceptanceLoading}
      >
        <h3 id="admin-acceptance-summary-heading" className="a-section__title">
          {t.admin.acceptance.heading}
        </h3>

        {acceptanceLoading ? (
          <div className="v-callout" role="status">{t.admin.loading}</div>
        ) : acceptanceError ? (
          <div className="v-callout v-callout--danger" role="alert">
            <div className="v-callout__main">
              <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
              <div>
                <p className="v-callout__title">{t.admin.errorTitle}</p>
                <p className="v-callout__body">{acceptanceError}</p>
              </div>
            </div>
            <button
              type="button"
              className="v-btn"
              onClick={() => setAcceptanceRetryCount((count) => count + 1)}
            >
              {t.queue.retry}
            </button>
          </div>
        ) : acceptanceReport ? (
          <>
            <div className="a-acceptance-rate">
              <span className="v-meta-label">{t.admin.acceptance.rateLabel}</span>
              <strong className="a-acceptance-rate__value uc04-num">{acceptanceRate}</strong>
              {acceptanceReport.etat === "aucune_donnee" ? (
                <p className="a-section__intro">{t.admin.acceptance.noDataTitle}</p>
              ) : null}
            </div>

            <dl className="a-acceptance-counts">
              <div>
                <dt>{t.admin.acceptance.validated}</dt>
                <dd className="uc04-num">{acceptanceReport.effectifs.valideesSansModification}</dd>
              </div>
              <div>
                <dt>{t.admin.acceptance.corrected}</dt>
                <dd className="uc04-num">{acceptanceReport.effectifs.corrigees}</dd>
              </div>
              <div>
                <dt>{t.admin.acceptance.rejected}</dt>
                <dd className="uc04-num">{acceptanceReport.effectifs.rejetees}</dd>
              </div>
              <div>
                <dt>{t.admin.acceptance.denominator}</dt>
                <dd className="uc04-num">{acceptanceReport.effectifs.denominateur}</dd>
              </div>
            </dl>
          </>
        ) : null}

        <button type="button" className="v-btn v-btn--primary" onClick={onViewAcceptance}>
          {t.admin.acceptance.viewDetails}
        </button>
      </section>

      <div className="v-callout" role="status">
        <div className="v-callout__main">
          <Info size={17} className="v-callout__icon" aria-hidden="true" />
          <p className="v-callout__body" style={{ margin: 0 }}>
            {t.admin.agents.humanReviewNote}
          </p>
        </div>
      </div>

      {loading && agents.length === 0 ? (
        <div className="a-agents-grid" aria-busy="true" aria-live="polite">
          {[0, 1].map((idx) => (
            <div key={idx} className="a-agent-card">
              <div className="v-skeleton" style={{ width: "60%", height: 22 }} />
              <div className="v-skeleton" style={{ width: "35%" }} />
              <div className="v-skeleton" style={{ width: "100%", height: 54 }} />
              <div className="v-skeleton" style={{ width: "55%", height: 38 }} />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="v-callout v-callout--danger" role="alert">
          <div className="v-callout__main">
            <AlertTriangle size={18} className="v-callout__icon" aria-hidden="true" />
            <div>
              <p className="v-callout__title">{t.admin.errorTitle}</p>
              <p className="v-callout__body">{error}</p>
            </div>
          </div>
          <button type="button" className="v-btn" onClick={onRetry}>
            {t.queue.retry}
          </button>
        </div>
      ) : agents.length === 0 ? (
        <div className="a-placeholder-card">
          <p className="v-empty__body">{t.admin.agents.empty}</p>
        </div>
      ) : (
        <div className="a-agents-grid">
          {agents.map((agent) => {
            const isSuspended = agent.etat === "suspendu";
            const displayName = localizeAgentName(agent.nom, locale);
            return (
              <article
                key={agent.id}
                className={`a-agent-card ${isSuspended ? "a-agent-card--suspended" : ""}`}
                aria-labelledby={`agent-card-${agent.id}`}
              >
                <div className="a-agent-card__head">
                  <div className="a-agent-card__identity">
                    <h3 id={`agent-card-${agent.id}`} className="a-agent-card__name">
                      {displayName}
                    </h3>
                    <span className="a-agent-card__id uc04-reference">{agent.id}</span>
                  </div>
                  <AgentStatusBadge etat={agent.etat} />
                </div>

                <div className="a-agent-meta">
                  <div className="a-agent-meta__item">
                    <span className="v-meta-label">{t.detail.version}</span>
                    <span className="v-meta-val uc04-num">
                      {t.admin.agents.configVersion(agent.versionConfiguration)}
                    </span>
                  </div>
                  <div className="a-agent-meta__item">
                    <span className="v-meta-label">{t.admin.lifecycle.stateVersionLabel}</span>
                    <span className="v-meta-val uc04-num">
                      {t.admin.agents.stateVersion(agent.versionEtat)}
                    </span>
                  </div>
                  <div className="a-agent-meta__item">
                    <span className="v-meta-label">{t.admin.agents.updatedOn}</span>
                    <span className="v-meta-val uc04-num">{formatDate(agent.modifieLe)}</span>
                  </div>
                </div>

                <div className="a-agent-card__actions">
                  <button
                    type="button"
                    className="v-btn"
                    onClick={() => onConfigure(agent)}
                  >
                    <Settings2 size={15} aria-hidden="true" />
                    <span>{t.admin.agents.configure}</span>
                  </button>

                  {isSuspended ? (
                    <button
                      type="button"
                      className="v-btn v-btn--primary"
                      onClick={() => onRequestLifecycle(agent, "resume")}
                    >
                      <PlayCircle size={15} aria-hidden="true" />
                      <span>{t.admin.agents.resume}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="v-btn v-btn--danger"
                      onClick={() => onRequestLifecycle(agent, "suspend")}
                    >
                      <PauseCircle size={15} aria-hidden="true" />
                      <span>{t.admin.agents.suspend}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
