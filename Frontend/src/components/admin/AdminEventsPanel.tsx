import { AlertTriangle, History } from "lucide-react";
import { useI18n } from "../../i18n/context";
import { localizeAgentName } from "../../i18n/domain-glossary";
import { ADMIN_EVENT_TYPES } from "./admin-constants";
import type { AgentSummary, AuditEvent, UserSummary } from "../../api/types";

interface AdminEventsPanelProps {
  events: AuditEvent[];
  loading: boolean;
  error: string | null;
  typeFilter: string;
  onTypeFilterChange: (next: string) => void;
  onRetry: () => void;
  users: UserSummary[];
  agents: AgentSummary[];
}

export function AdminEventsPanel({
  events,
  loading,
  error,
  typeFilter,
  onTypeFilterChange,
  onRetry,
  users,
  agents,
}: AdminEventsPanelProps) {
  const { t, locale, formatDate } = useI18n();

  const resolveActorName = (actorId: string) => {
    if (actorId === "systeme") return t.roles.systeme;
    const user = users.find((u) => u.id === actorId);
    if (user) return user.nom;
    const agent = agents.find((a) => a.id === actorId);
    if (agent) return localizeAgentName(agent.nom, locale);
    return actorId;
  };

  return (
    <section className="a-events-card" aria-labelledby="admin-events-heading">
      <div className="a-section__head">
        <div>
          <h2 id="admin-events-heading" className="a-section__title" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <History size={17} aria-hidden="true" />
            <span>{t.admin.events.heading}</span>
          </h2>
          <p className="a-section__intro" style={{ marginTop: 4 }}>
            {t.admin.events.intro}
          </p>
        </div>

        <div className="a-events-filter">
          <label htmlFor="admin-event-type-filter" className="uc04-sr-only">
            {t.admin.events.filterType}
          </label>
          <select
            id="admin-event-type-filter"
            className="v-select a-events-select"
            value={typeFilter}
            onChange={(e) => onTypeFilterChange(e.target.value)}
          >
            <option value="">{t.admin.events.allTypes}</option>
            {ADMIN_EVENT_TYPES.map((typeKey) => (
              <option key={typeKey} value={typeKey}>
                {t.events[typeKey] ?? typeKey}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading && events.length === 0 ? (
        <div className="a-event-list" aria-busy="true" aria-live="polite">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="a-event-item">
              <div className="v-skeleton" style={{ width: 72 }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="v-skeleton" style={{ width: "55%" }} />
                <div className="v-skeleton" style={{ width: "40%" }} />
              </div>
              <div className="v-skeleton" style={{ width: 110 }} />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="v-callout v-callout--danger" role="alert">
          <div className="v-callout__main">
            <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
            <div>
              <p className="v-callout__title">{t.admin.events.error}</p>
              <p className="v-callout__body">{error}</p>
            </div>
          </div>
          <button type="button" className="v-btn" onClick={onRetry}>
            {t.queue.retry}
          </button>
        </div>
      ) : events.length === 0 ? (
        <div className="v-empty" style={{ paddingBlock: "var(--uc04-s4)", paddingInline: 0 }}>
          <p className="v-empty__body">{t.admin.events.empty}</p>
        </div>
      ) : (
        <ol className="a-event-list">
          {events.map((evt) => (
            <li key={evt.id} className="a-event-item">
              <span className="uc04-reference v-queue-meta">{evt.id}</span>
              <div className="a-event-item__body">
                <p className="a-event-item__title">{t.events[evt.type] ?? evt.type}</p>
                <div className="a-event-item__meta">
                  <span>
                    {t.admin.events.actor} : <strong>{resolveActorName(evt.acteurId)}</strong> (
                    {t.roles[evt.roleActeur] ?? evt.roleActeur})
                  </span>
                  {evt.lieA ? (
                    <span>
                      {t.admin.events.target} :{" "}
                      <span className="uc04-reference">{evt.lieA}</span>
                    </span>
                  ) : null}
                </div>
                {evt.motif ? (
                  <p className="a-event-item__motif" dir="auto">
                    <strong>{t.admin.events.reason} :</strong> {evt.motif}
                  </p>
                ) : null}
              </div>
              <span className="a-event-item__date uc04-num">{formatDate(evt.dateAction)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
