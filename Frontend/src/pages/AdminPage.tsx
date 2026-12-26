import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, BarChart3, Bot, KeyRound, ShieldAlert } from "lucide-react";
import { useI18n } from "../i18n/context";
import { localizeAgentName } from "../i18n/domain-glossary";
import { useSession } from "../state/session";
import { ApiError } from "../api/client";
import { fetchAdminEvents, fetchAgents } from "../api/endpoints";
import type { AgentSummary, AuditEvent } from "../api/types";
import {
  MOCK_STATE_CHANGED_EVENT,
  type MockStateChangeDetail,
} from "../mocks/store";
import { TopBar } from "../components/TopBar";
import { AdminAgentsOverview } from "../components/admin/AdminAgentsOverview";
import { AgentLifecycleDialog } from "../components/admin/AgentLifecycleDialog";
import { AdminEventsPanel } from "../components/admin/AdminEventsPanel";
import { notify } from "../components/Toast";

type AdminTab = "agents" | "droits" | "acceptation";

interface LifecycleRequest {
  agent: AgentSummary;
  mode: "suspend" | "resume";
}

export function AdminPage() {
  const { t, locale, dir } = useI18n();
  const { currentUser, allUsers, navigate, refreshReferences } = useSession();

  const [tab, setTab] = useState<AdminTab>("agents");
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsError, setAgentsError] = useState<string | null>(null);

  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [eventTypeFilter, setEventTypeFilter] = useState("");

  const [selectedConfigAgentId, setSelectedConfigAgentId] = useState<string | null>(null);
  const [lifecycleRequest, setLifecycleRequest] = useState<LifecycleRequest | null>(null);

  const isAdmin = currentUser.role === "administrateur";

  const translateError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError) {
        return t.errors[err.code] ?? err.message ?? t.errors.generic;
      }
      return t.errors.generic;
    },
    [t],
  );

  const loadAgents = useCallback(
    async (signal?: AbortSignal) => {
      if (!isAdmin) return;
      setAgentsLoading(true);
      setAgentsError(null);
      try {
        const res = await fetchAgents(currentUser.id, signal);
        setAgents(res.items);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setAgentsError(translateError(err));
      } finally {
        setAgentsLoading(false);
      }
    },
    [currentUser.id, isAdmin, translateError],
  );

  const loadEvents = useCallback(
    async (signal?: AbortSignal) => {
      if (!isAdmin) return;
      setEventsLoading(true);
      setEventsError(null);
      try {
        const res = await fetchAdminEvents(
          currentUser.id,
          { type: eventTypeFilter || undefined, pageSize: 50, sort: "-dateAction" },
          signal,
        );
        setEvents(res.items);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setEventsError(translateError(err));
      } finally {
        setEventsLoading(false);
      }
    },
    [currentUser.id, eventTypeFilter, isAdmin, translateError],
  );

  useEffect(() => {
    if (!isAdmin) return;
    const controller = new AbortController();
    void loadAgents(controller.signal);
    return () => controller.abort();
  }, [isAdmin, loadAgents]);

  useEffect(() => {
    if (!isAdmin) return;
    const controller = new AbortController();
    void loadEvents(controller.signal);
    return () => controller.abort();
  }, [isAdmin, loadEvents]);

  // Listen to Demo Panel mutations without discarding any open dialog draft
  useEffect(() => {
    if (!isAdmin) return;
    const handleDemoMutation = (event: Event) => {
      const detail = (event as CustomEvent<MockStateChangeDetail>).detail;
      if (!detail) return;
      if (detail.action === "network_error") {
        notify({ tone: "warning", title: t.toast.networkArmed });
        return;
      }
      if (detail.action === "reset") {
        setLifecycleRequest(null);
        setSelectedConfigAgentId(null);
        notify({ tone: "info", title: t.toast.reset });
      }
      void refreshReferences();
      void loadAgents();
      void loadEvents();
    };
    window.addEventListener(MOCK_STATE_CHANGED_EVENT, handleDemoMutation);
    return () => window.removeEventListener(MOCK_STATE_CHANGED_EVENT, handleDemoMutation);
  }, [isAdmin, loadAgents, loadEvents, refreshReferences, t]);

  if (!isAdmin) {
    return (
      <div className="v-shell">
        <TopBar />
        <main id="main-content" className="v-detail-pane">
          <div className="v-alerts-stack" style={{ maxWidth: 680 }}>
            <div className="v-callout v-callout--danger" role="alert">
              <div className="v-callout__main">
                <ShieldAlert size={18} className="v-callout__icon" aria-hidden="true" />
                <div>
                  <h1 className="v-callout__title">{t.admin.accessDeniedTitle}</h1>
                  <p className="v-callout__body">{t.admin.accessDeniedBody}</p>
                </div>
              </div>
              <button
                type="button"
                className="v-btn"
                onClick={() => navigate("gestionnaire")}
              >
                {t.admin.accessDeniedAction}
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const tabs: { id: AdminTab; label: string; Icon: typeof Bot }[] = [
    { id: "agents", label: t.admin.tabs.agents, Icon: Bot },
    { id: "droits", label: t.admin.tabs.droits, Icon: KeyRound },
    { id: "acceptation", label: t.admin.tabs.acceptation, Icon: BarChart3 },
  ];

  const selectedConfigAgent = selectedConfigAgentId
    ? agents.find((a) => a.id === selectedConfigAgentId) ?? null
    : null;

  return (
    <div className="v-shell">
      <TopBar />

      <main id="main-content" className="a-pane" aria-labelledby="admin-page-title">
        <header className="a-head">
          <div className="a-head__top">
            <div className="a-head__titles">
              <h1 id="admin-page-title" className="a-title">
                {t.admin.title}
              </h1>
              <p className="a-subtitle">{t.admin.subtitle}</p>
            </div>
          </div>

          <div className="v-tabs" role="tablist" aria-label={t.admin.title} style={{ alignSelf: "flex-start" }}>
            {tabs.map(({ id, label, Icon }) => {
              const selected = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className="v-tab a-tab"
                  onClick={() => {
                    setTab(id);
                    if (id !== "agents") setSelectedConfigAgentId(null);
                  }}
                >
                  {selected ? (
                    <motion.span
                      layoutId="admin-tab-pill"
                      className="v-tab__pill"
                      transition={{ type: "spring", duration: 0.32, bounce: 0.14 }}
                    />
                  ) : null}
                  <Icon size={15} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </header>

        <div className="a-body">
          {tab === "agents" ? (
            selectedConfigAgent ? (
              <section className="a-placeholder-card" aria-labelledby="agent-config-placeholder-title">
                <button
                  type="button"
                  className="v-btn"
                  onClick={() => setSelectedConfigAgentId(null)}
                >
                  <ArrowLeft
                    size={15}
                    aria-hidden="true"
                    style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }}
                  />
                  <span>{t.admin.agents.backToAgents}</span>
                </button>
                <h2 id="agent-config-placeholder-title" className="a-section__title">
                  {localizeAgentName(selectedConfigAgent.nom, locale)}{" "}
                  <span className="uc04-reference v-queue-meta">({selectedConfigAgent.id})</span>
                </h2>
                <p className="v-empty__body">{t.admin.agents.humanReviewNote}</p>
                <p className="v-queue-meta">{t.admin.agents.subTabs.thresholds} · {t.admin.agents.subTabs.rules}</p>
              </section>
            ) : (
              <>
                <AdminAgentsOverview
                  agents={agents}
                  loading={agentsLoading}
                  error={agentsError}
                  onRetry={() => void loadAgents()}
                  onConfigure={(agent) => setSelectedConfigAgentId(agent.id)}
                  onRequestLifecycle={(agent, mode) => setLifecycleRequest({ agent, mode })}
                />
                <AdminEventsPanel
                  events={events}
                  loading={eventsLoading}
                  error={eventsError}
                  typeFilter={eventTypeFilter}
                  onTypeFilterChange={setEventTypeFilter}
                  onRetry={() => void loadEvents()}
                  users={allUsers}
                  agents={agents}
                />
              </>
            )
          ) : tab === "droits" ? (
            <section className="a-placeholder-card" aria-labelledby="rights-placeholder-title">
              <h2 id="rights-placeholder-title" className="a-section__title">
                {t.admin.rights.heading}
              </h2>
              <p className="v-empty__body">{t.admin.rights.intro}</p>
            </section>
          ) : (
            <section className="a-placeholder-card" aria-labelledby="acceptance-placeholder-title">
              <h2 id="acceptance-placeholder-title" className="a-section__title">
                {t.admin.acceptance.heading}
              </h2>
              <p className="v-empty__body">{t.admin.acceptance.disclaimerBody}</p>
            </section>
          )}
        </div>
      </main>

      {lifecycleRequest ? (
        <AgentLifecycleDialog
          agent={lifecycleRequest.agent}
          mode={lifecycleRequest.mode}
          onClose={() => setLifecycleRequest(null)}
          onRefreshAgents={async () => {
            await loadAgents();
            const refreshed = await fetchAgents(currentUser.id).catch(() => null);
            if (refreshed) {
              setAgents(refreshed.items);
              const latest = refreshed.items.find((a) => a.id === lifecycleRequest.agent.id);
              if (latest) {
                setLifecycleRequest({ agent: latest, mode: lifecycleRequest.mode });
              }
            }
          }}
          onCommitted={async () => {
            setLifecycleRequest(null);
            await Promise.all([refreshReferences(), loadAgents(), loadEvents()]);
          }}
        />
      ) : null}
    </div>
  );
}
