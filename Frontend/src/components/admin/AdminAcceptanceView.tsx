import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, RefreshCw, RotateCcw } from "lucide-react";
import { ApiError } from "../../api/client";
import { fetchAcceptanceReport, type AcceptanceFilters } from "../../api/endpoints";
import type { AcceptanceReportView, AgentSummary } from "../../api/types";
import type { DossierType } from "../../domain/types";
import { useI18n } from "../../i18n/context";
import { localizeAgentName } from "../../i18n/domain-glossary";
import {
  ACCEPTANCE_PERIOD_PRESETS,
} from "./admin-constants";

interface AdminAcceptanceViewProps {
  userId: string;
  agents: AgentSummary[];
}

interface AcceptanceFilterState {
  dateDebut: string;
  dateFin: string;
  agentId: string;
  type: DossierType | "";
}

const DOSSIER_TYPES: readonly DossierType[] = [
  "remboursement",
  "facture",
  "reclamation",
];

const EMPTY_FILTERS: AcceptanceFilterState = {
  dateDebut: "",
  dateFin: "",
  agentId: "",
  type: "",
};

function dateInputValue(isoDate: string): string {
  return isoDate.slice(0, 10);
}

export function updateAcceptanceFilterFromEvent(
  event: { currentTarget: { value: string } },
  update: (value: string) => void,
): void {
  const value = event.currentTarget.value;
  update(value);
}

export function isAcceptanceDateRangeInvalid(dateDebut: string, dateFin: string): boolean {
  return Boolean(dateDebut && dateFin && dateDebut >= dateFin);
}

function formatRate(rate: number | null, locale: string): string {
  if (rate === null) return "—";
  const localeTag = locale === "ar" ? "ar-MA-u-nu-latn" : "fr-FR";
  return `${new Intl.NumberFormat(localeTag, { maximumFractionDigits: 2 }).format(rate)} %`;
}

export function AdminAcceptanceView({ userId, agents }: AdminAcceptanceViewProps) {
  const { t, locale } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;
  const filtersHeading = locale === "ar" ? "عوامل التصفية" : "Filtres";
  const acceptanceByAgentHeading =
    locale === "ar" ? "معدل القبول حسب الوكيل" : "Taux d'acceptation par agent";

  const [filters, setFilters] = useState<AcceptanceFilterState>(EMPTY_FILTERS);
  const [report, setReport] = useState<AcceptanceReportView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const invalidRange = isAcceptanceDateRangeInvalid(filters.dateDebut, filters.dateFin);
  const activePresetId = ACCEPTANCE_PERIOD_PRESETS.find(
    (preset) =>
      dateInputValue(preset.dateDebut) === filters.dateDebut &&
      dateInputValue(preset.dateFin) === filters.dateFin,
  )?.id;

  useEffect(() => {
    if (invalidRange) {
      setReport(null);
      setError(null);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const requestFilters: AcceptanceFilters = {
      dateDebut: filters.dateDebut,
      dateFin: filters.dateFin,
      agentId: filters.agentId,
      type: filters.type,
    };

    const loadReport = async () => {
      setLoading(true);
      setError(null);
      setReport(null);
      try {
        const response = await fetchAcceptanceReport(userId, requestFilters, controller.signal);
        if (!controller.signal.aborted) setReport(response);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (err instanceof ApiError) {
          setError(
            tRef.current.errors[err.code] ?? err.message ?? tRef.current.errors.generic,
          );
        } else {
          setError(tRef.current.errors.generic);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadReport();
    return () => controller.abort();
  }, [
    filters.agentId,
    filters.dateDebut,
    filters.dateFin,
    filters.type,
    invalidRange,
    retryCount,
    userId,
  ]);

  const reportAgents = useMemo(
    () =>
      (report?.parAgent ?? []).map((row) => {
        const agent = agents.find((item) => item.id === row.agentId);
        return {
          ...row,
          label: agent ? localizeAgentName(agent.nom, locale) : row.agentId,
        };
      }),
    [agents, locale, report],
  );

  const setDateFilter = (key: "dateDebut" | "dateFin", value: string) => {
    setFilters((previous) => ({ ...previous, [key]: value }));
  };

  const setPreset = (presetId: (typeof ACCEPTANCE_PERIOD_PRESETS)[number]["id"]) => {
    const preset = ACCEPTANCE_PERIOD_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    setFilters((previous) => ({
      ...previous,
      dateDebut: dateInputValue(preset.dateDebut),
      dateFin: dateInputValue(preset.dateFin),
    }));
  };

  const resetFilters = () => setFilters(EMPTY_FILTERS);

  const retry = () => setRetryCount((count) => count + 1);

  if (loading && !report && !error) {
    return (
      <div className="a-acceptance-view" aria-busy="true" aria-live="polite">
        <section className="a-config-card">
          <div className="v-skeleton" style={{ width: 240, height: 24 }} />
          <div className="v-skeleton" style={{ width: "100%", height: 120 }} />
          <div className="v-skeleton" style={{ width: "100%", height: 220 }} />
        </section>
      </div>
    );
  }

  return (
    <div className="a-acceptance-view" aria-busy={loading}>
      <section className="a-config-header" aria-labelledby="acceptance-heading">
        <div className="a-config-header__identity">
          <h2 id="acceptance-heading" className="a-config-title">
            {t.admin.acceptance.heading}
          </h2>
          <p className="a-section__intro">{t.admin.acceptance.disclaimerBody}</p>
        </div>
      </section>

      <section className="a-config-card" aria-labelledby="acceptance-filters-heading">
        <div>
          <h3 id="acceptance-filters-heading" className="a-section__title">
            {filtersHeading}
          </h3>
        </div>

        <div className="a-acceptance-filter-grid">
          <div className="v-field">
            <label htmlFor="acceptance-date-start" className="v-label">
              {t.admin.acceptance.periodStart}
            </label>
            <input
              id="acceptance-date-start"
              type="date"
              className="v-input"
              value={filters.dateDebut}
              max={filters.dateFin || undefined}
              aria-invalid={invalidRange ? "true" : undefined}
              onChange={(event) =>
                updateAcceptanceFilterFromEvent(event, (value) => setDateFilter("dateDebut", value))
              }
            />
          </div>
          <div className="v-field">
            <label htmlFor="acceptance-date-end" className="v-label">
              {t.admin.acceptance.periodEnd}
            </label>
            <input
              id="acceptance-date-end"
              type="date"
              className="v-input"
              value={filters.dateFin}
              min={filters.dateDebut || undefined}
              aria-invalid={invalidRange ? "true" : undefined}
              onChange={(event) =>
                updateAcceptanceFilterFromEvent(event, (value) => setDateFilter("dateFin", value))
              }
            />
          </div>
          <div className="v-field">
            <label htmlFor="acceptance-agent-filter" className="v-label">
              {t.admin.acceptance.agentFilter}
            </label>
            <select
              id="acceptance-agent-filter"
              className="v-select"
              value={filters.agentId}
              onChange={(event) =>
                updateAcceptanceFilterFromEvent(event, (agentId) =>
                  setFilters((previous) => ({ ...previous, agentId })),
                )
              }
            >
              <option value="">{t.admin.acceptance.allAgents}</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {localizeAgentName(agent.nom, locale)}
                </option>
              ))}
            </select>
          </div>
          <div className="v-field">
            <label htmlFor="acceptance-type-filter" className="v-label">
              {t.admin.acceptance.typeFilter}
            </label>
            <select
              id="acceptance-type-filter"
              className="v-select"
              value={filters.type}
              onChange={(event) =>
                updateAcceptanceFilterFromEvent(event, (type) =>
                  setFilters((previous) => ({
                    ...previous,
                    type: type as DossierType | "",
                  })),
                )
              }
            >
              <option value="">{t.admin.acceptance.allTypes}</option>
              {DOSSIER_TYPES.map((type) => (
                <option key={type} value={type}>{t.type[type]}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="a-acceptance-presets" aria-label={t.admin.acceptance.periodStart}>
          {ACCEPTANCE_PERIOD_PRESETS.map((preset) => {
            const label =
              preset.id === "all"
                ? t.admin.acceptance.presetAll
                : preset.id === "dec"
                  ? t.admin.acceptance.presetDec
                  : preset.id === "dec25"
                    ? t.admin.acceptance.presetDec25
                    : t.admin.acceptance.presetEmpty;
            return (
              <button
                key={preset.id}
                type="button"
                className={`v-btn ${activePresetId === preset.id ? "v-btn--primary" : ""}`}
                aria-pressed={activePresetId === preset.id}
                onClick={() => setPreset(preset.id)}
              >
                {label}
              </button>
            );
          })}
          <button type="button" className="v-btn" onClick={resetFilters}>
            <RotateCcw size={14} aria-hidden="true" />
            <span>{t.admin.acceptance.resetFilters}</span>
          </button>
        </div>

        {invalidRange ? (
          <div className="v-callout v-callout--danger" role="alert">
            <div className="v-callout__main">
              <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
              <p className="v-callout__body">{t.admin.acceptance.invalidRange}</p>
            </div>
          </div>
        ) : null}
      </section>

      <section className="a-config-card" aria-labelledby="acceptance-formula-heading">
        <div>
          <h3 id="acceptance-formula-heading" className="a-section__title">
            {t.admin.acceptance.formulaLabel}
          </h3>
          <p className="a-section__intro" style={{ marginTop: 4 }}>
            {t.admin.acceptance.formulaText}
          </p>
        </div>
      </section>

      {loading ? (
        <div className="v-callout" role="status">{t.admin.loading}</div>
      ) : null}

      {error ? (
        <div className="v-callout v-callout--danger" role="alert">
          <div className="v-callout__main">
            <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
            <div>
              <p className="v-callout__title">{t.admin.errorTitle}</p>
              <p className="v-callout__body">{error}</p>
            </div>
          </div>
          <button type="button" className="v-btn" onClick={retry}>
            <RefreshCw size={14} aria-hidden="true" />
            <span>{t.queue.retry}</span>
          </button>
        </div>
      ) : null}

      {report ? (
        <>
          <section className="a-config-card" aria-label={t.admin.acceptance.rateLabel}>
            <div className="a-acceptance-rate">
              <span className="v-meta-label">{t.admin.acceptance.rateLabel}</span>
              <strong className="a-acceptance-rate__value uc04-num">
                {formatRate(report.taux, locale)}
              </strong>
              {report.etat === "disponible" && report.taux === 0 ? (
                <span className="a-section__intro">{t.admin.acceptance.zeroRateHint}</span>
              ) : null}
            </div>

            <dl className="a-acceptance-counts">
              <div>
                <dt>{t.admin.acceptance.validated}</dt>
                <dd className="uc04-num">{report.effectifs.valideesSansModification}</dd>
              </div>
              <div>
                <dt>{t.admin.acceptance.corrected}</dt>
                <dd className="uc04-num">{report.effectifs.corrigees}</dd>
              </div>
              <div>
                <dt>{t.admin.acceptance.rejected}</dt>
                <dd className="uc04-num">{report.effectifs.rejetees}</dd>
              </div>
              <div>
                <dt>{t.admin.acceptance.denominator}</dt>
                <dd className="uc04-num">{report.effectifs.denominateur}</dd>
              </div>
              <div>
                <dt>{t.admin.acceptance.cancelledExcluded}</dt>
                <dd className="uc04-num">{report.effectifs.annuleesExclues}</dd>
              </div>
            </dl>
            <p className="a-section__intro">{t.admin.acceptance.cancelledNote}</p>
          </section>

          {report.etat === "aucune_donnee" || report.taux === null ? (
            <section className="a-placeholder-card" aria-labelledby="acceptance-empty-heading">
              <h3 id="acceptance-empty-heading" className="a-section__title">
                {t.admin.acceptance.noDataTitle}
              </h3>
              <p className="v-empty__body">{t.admin.acceptance.noDataBody}</p>
            </section>
          ) : (
            <>
              <section className="a-config-card" aria-labelledby="acceptance-chart-heading">
                <div>
                  <h3 id="acceptance-chart-heading" className="a-section__title">
                    {acceptanceByAgentHeading}
                  </h3>
                </div>
                <div className="a-acceptance-chart" role="img" aria-label={acceptanceByAgentHeading}>
                  {reportAgents.map((row) => {
                    const rate = row.taux === null ? 0 : Math.min(100, Math.max(0, row.taux));
                    return (
                      <div key={row.agentId} className="a-acceptance-chart__row">
                        <span className="a-acceptance-chart__label">{row.label}</span>
                        <div className="a-acceptance-chart__track" aria-hidden="true">
                          <span style={{ width: `${rate}%` }} />
                        </div>
                        <strong className="uc04-num">{formatRate(row.taux, locale)}</strong>
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="a-config-card" aria-labelledby="acceptance-table-heading">
                <h3 id="acceptance-table-heading" className="a-section__title">
                  {t.admin.acceptance.byAgentTitle}
                </h3>
                <div className="v-table-wrap">
                  <table className="v-table">
                    <thead>
                      <tr>
                        <th scope="col">{t.admin.acceptance.colAgent}</th>
                        <th scope="col">{t.admin.acceptance.colValidated}</th>
                        <th scope="col">{t.admin.acceptance.colCorrected}</th>
                        <th scope="col">{t.admin.acceptance.colRejected}</th>
                        <th scope="col">{t.admin.acceptance.colDenominator}</th>
                        <th scope="col">{t.admin.acceptance.colRate}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportAgents.map((row) => (
                        <tr key={row.agentId}>
                          <th scope="row">{row.label}</th>
                          <td className="uc04-num">{row.valideesSansModification}</td>
                          <td className="uc04-num">{row.corrigees}</td>
                          <td className="uc04-num">{row.rejetees}</td>
                          <td className="uc04-num">{row.denominateur}</td>
                          <td className="uc04-num">{formatRate(row.taux, locale)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
