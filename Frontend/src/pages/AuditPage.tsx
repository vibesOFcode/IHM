import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, FileText, History, ShieldCheck } from "lucide-react";
import { ApiError } from "../api/client";
import { fetchContestations, fetchDossierEvents } from "../api/endpoints";
import type { AuditContestationView, AuditEvent } from "../api/types";
import { localizeAgentName } from "../i18n/domain-glossary";
import { useI18n } from "../i18n/context";
import { useSession } from "../state/session";
import { TopBar } from "../components/TopBar";

function readVersion(details: Record<string, unknown>, key: string): string | null {
  const value = details[key];
  return typeof value === "number" || typeof value === "string" ? String(value) : null;
}

export function AuditPage() {
  const { t, locale, formatDate } = useI18n();
  const { currentUser, allUsers, agents } = useSession();
  const [contestations, setContestations] = useState<AuditContestationView[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [eventsError, setEventsError] = useState<string | null>(null);

  const selected = useMemo(
    () => contestations.find((item) => item.id === selectedId) ?? null,
    [contestations, selectedId],
  );

  const translateError = useCallback(
    (err: unknown) =>
      err instanceof ApiError
        ? t.errors[err.code] ?? err.message
        : t.errors.generic,
    [t],
  );

  const loadContestations = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetchContestations(currentUser.id, signal);
        setContestations(response.items);
        setSelectedId((previous) =>
          response.items.some((item) => item.id === previous)
            ? previous
            : response.items[0]?.id ?? null,
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setContestations([]);
        setSelectedId(null);
        setError(translateError(err));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [currentUser.id, translateError],
  );

  const loadTimeline = useCallback(
    async (dossierId: string, signal?: AbortSignal) => {
      setEventsLoading(true);
      setEventsError(null);
      try {
        const response = await fetchDossierEvents(currentUser.id, dossierId, signal);
        setEvents(
          [...response.items].sort(
            (left, right) => Date.parse(left.dateAction) - Date.parse(right.dateAction),
          ),
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setEvents([]);
        setEventsError(translateError(err));
      } finally {
        if (!signal?.aborted) setEventsLoading(false);
      }
    },
    [currentUser.id, translateError],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadContestations(controller.signal);
    return () => controller.abort();
  }, [loadContestations]);

  useEffect(() => {
    if (!selected) {
      setEvents([]);
      setEventsError(null);
      return;
    }

    const controller = new AbortController();
    void loadTimeline(selected.dossierId, controller.signal);
    return () => controller.abort();
  }, [loadTimeline, selected]);

  const resolveActorName = (actorId: string) => {
    if (actorId === "systeme") return t.roles.systeme;
    const user = allUsers.find((item) => item.id === actorId);
    if (user) return user.nom;
    const agent = agents.find((item) => item.id === actorId);
    return agent ? localizeAgentName(agent.nom, locale) : actorId;
  };

  return (
    <div className="v-shell">
      <TopBar />
      <main id="main-content" className="v-detail-pane audit-page">
        <header className="audit-page__header">
          <div>
            <p className="v-meta-label">{t.app.ucCode} · {t.roles.auditeur}</p>
            <h1 className="v-detail-title">{t.audit.title}</h1>
            <p className="v-queue-meta">{t.audit.intro}</p>
          </div>
          <span className="v-tag v-tag--neutral">
            <ShieldCheck size={14} aria-hidden="true" />
            <span>{t.audit.contestations}: {contestations.length}</span>
          </span>
        </header>

        <div className="audit-page__content">
          <section className="v-ledger-box audit-list" aria-labelledby="audit-contestations-heading">
            <h2 id="audit-contestations-heading" className="v-section-title">
              {t.audit.contestations}
            </h2>
            {loading ? (
              <p className="v-queue-meta" role="status">{t.audit.loading}</p>
            ) : error ? (
              <div className="v-callout v-callout--danger" role="alert">
                <div className="v-callout__main">
                  <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
                  <div>
                    <p className="v-callout__title">{t.audit.loadError}</p>
                    <p className="v-callout__body">{error}</p>
                  </div>
                </div>
                <button type="button" className="v-btn v-btn--sm" onClick={() => void loadContestations()}>
                  {t.audit.retry}
                </button>
              </div>
            ) : contestations.length === 0 ? (
              <p className="v-queue-meta">{t.audit.empty}</p>
            ) : (
              <ul className="audit-list__items">
                {contestations.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`audit-list__item ${item.id === selectedId ? "audit-list__item--selected" : ""}`}
                      aria-pressed={item.id === selectedId}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <span className="audit-list__item-top">
                        <span className="uc04-reference">{item.referenceDossier}</span>
                        <span className="v-tag v-tag--contested">{t.audit.states[item.etat]}</span>
                      </span>
                      <span className="audit-list__reason">{item.motif}</span>
                      <span className="v-queue-meta">{formatDate(item.creeLe)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="audit-detail">
            {!selected ? (
              <section className="v-ledger-box">
                <p className="v-queue-meta">{t.audit.selectPrompt}</p>
              </section>
            ) : (
              <>
                <section className="v-ledger-box" aria-labelledby="audit-decision-heading">
                  <div className="audit-detail__title">
                    <div>
                      <p className="v-meta-label">{selected.referenceDossier}</p>
                      <h2 id="audit-decision-heading" className="v-section-title">
                        {t.audit.initialDecision}
                      </h2>
                    </div>
                    <span className="v-tag v-tag--contested">{t.audit.states[selected.etat]}</span>
                  </div>
                  <p className="audit-detail__reason" dir="auto">
                    <strong>{t.audit.reason}:</strong> {selected.motif}
                  </p>
                  <dl className="audit-detail__facts">
                    <div>
                      <dt>{t.audit.decisionId}</dt>
                      <dd className="uc04-reference">{selected.decisionId}</dd>
                    </div>
                    <div>
                      <dt>{t.audit.status}</dt>
                      <dd>{t.audit.states[selected.etat]}</dd>
                    </div>
                    <div>
                      <dt>{t.audit.decisionAuthor}</dt>
                      <dd>{resolveActorName(selected.decisionInitiale.auteurId)}</dd>
                    </div>
                    <div>
                      <dt>{t.audit.decisionDate}</dt>
                      <dd>{formatDate(selected.decisionInitiale.date)}</dd>
                    </div>
                    <div>
                      <dt>{t.audit.receivedAt}</dt>
                      <dd>{formatDate(selected.creeLe)}</dd>
                    </div>
                    <div>
                      <dt>{t.action[selected.decisionInitiale.action]}</dt>
                      <dd>{t.result[selected.decisionInitiale.resultat]}</dd>
                    </div>
                  </dl>
                </section>

                <section className="v-ledger-box" aria-labelledby="audit-pieces-heading">
                  <h2 id="audit-pieces-heading" className="v-section-title">
                    <FileText size={16} aria-hidden="true" /> {t.audit.linkedPieces}
                  </h2>
                  {selected.pieces.length ? (
                    <ul className="audit-pieces">
                      {selected.pieces.map((piece) => (
                        <li key={piece.id} className="audit-piece">
                          <FileText size={15} aria-hidden="true" />
                          <span>{piece.nom}</span>
                          <span className="uc04-reference">{piece.id}</span>
                          <span className={`v-tag ${piece.statut === "disponible" ? "v-tag--neutral" : "v-tag--warn"}`}>
                            {piece.statut === "disponible" ? t.audit.pieceAvailable : t.audit.pieceMissing}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="v-queue-meta">{t.audit.pieceUnavailable}</p>
                  )}
                  <p className="v-queue-meta">{t.audit.pieceDemoNotice}</p>
                </section>

                <section className="v-ledger-box" aria-labelledby="audit-timeline-heading">
                  <h2 id="audit-timeline-heading" className="v-section-title">
                    <History size={16} aria-hidden="true" /> {t.audit.timeline}
                  </h2>
                  {eventsLoading ? (
                    <p className="v-queue-meta" role="status">{t.audit.timelineLoading}</p>
                  ) : eventsError ? (
                    <div className="v-callout v-callout--danger" role="alert">
                      <div className="v-callout__main">
                        <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
                        <p className="v-callout__body">{eventsError}</p>
                      </div>
                      <button
                        type="button"
                        className="v-btn v-btn--sm"
                        onClick={() => void loadTimeline(selected.dossierId)}
                      >
                        {t.audit.retry}
                      </button>
                    </div>
                  ) : events.length === 0 ? (
                    <p className="v-queue-meta">{t.audit.timelineEmpty}</p>
                  ) : (
                    <ol className="v-timeline">
                      {events.map((event) => {
                        const examinedVersion = readVersion(event.details, "versionExaminee");
                        const rulesVersion = readVersion(event.details, "versionRegles");
                        const decisionId =
                          typeof event.details.decisionId === "string"
                            ? event.details.decisionId
                            : null;
                        return (
                          <li key={event.id} className="v-timeline-item audit-timeline-item">
                            <span className="uc04-reference v-queue-meta">{event.id}</span>
                            <div>
                              <div className="audit-timeline-item__title">
                                {t.events[event.type] ?? event.type}
                              </div>
                              <div className="v-queue-meta">
                                {resolveActorName(event.acteurId)} · {t.roles[event.roleActeur] ?? event.roleActeur}
                              </div>
                              {event.lieA ? (
                                <div className="v-queue-meta">
                                  {t.audit.linkedTo}: <span className="uc04-reference">{event.lieA}</span>
                                </div>
                              ) : null}
                              {decisionId ? (
                                <div className="v-queue-meta">
                                  {t.audit.decisionId}: <span className="uc04-reference">{decisionId}</span>
                                </div>
                              ) : null}
                              {examinedVersion ? (
                                <div className="v-queue-meta">
                                  {t.audit.versionExamined}: {examinedVersion}
                                </div>
                              ) : null}
                              {rulesVersion ? (
                                <div className="v-queue-meta">
                                  {t.audit.rulesVersion}: {rulesVersion}
                                </div>
                              ) : null}
                              {event.motif ? <p className="audit-timeline-item__reason" dir="auto">{event.motif}</p> : null}
                              {event.dateReception && event.dateReception !== event.dateAction ? (
                                <div className="v-queue-meta">
                                  {t.audit.receptionDate}: {formatDate(event.dateReception)}
                                </div>
                              ) : null}
                            </div>
                            <span className="v-queue-meta uc04-num">
                              <span className="audit-timeline-item__date-label">{t.audit.actionDate}: </span>
                              {formatDate(event.dateAction)}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </section>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
