import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  Info,
  PauseCircle,
  PenLine,
  PlayCircle,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import { useI18n } from "../../i18n/context";
import {
  localizeAgentName,
  localizeRuleName,
  localizeThresholdEffect,
  localizeThresholdLabel,
  localizeThresholdUnit,
  localizeTrialWarning,
} from "../../i18n/domain-glossary";
import { useSession } from "../../state/session";
import { ApiError } from "../../api/client";
import {
  fetchAgentConfiguration,
  postAgentTrial,
  putAgentConfiguration,
} from "../../api/endpoints";
import type {
  AgentConfigResponse,
  AgentConfigurationView,
  AgentSummary,
  AgentTrialView,
  CandidateConfigurationPayload,
  CandidateRulePayload,
  RuleView,
} from "../../api/types";
import { BUSINESS_RESULTS } from "../../domain/statuses";
import type { BusinessResult, DossierType } from "../../domain/types";
import { AgentStatusBadge, AiProposalBadge } from "../Badge";
import { notify } from "../Toast";
import {
  ADMIN_TRIAL_TEST_CASES,
  GUIDED_RULE_CONDITIONS,
  GUIDED_RULE_EXCEPTIONS,
} from "./admin-constants";

export type ConfigSubTab = "thresholds" | "rules";

export interface SavedTrialState {
  trial: AgentTrialView;
  candidatePayload: CandidateConfigurationPayload;
  candidateSignature: string;
  baseVersion: number;
}

export interface AgentConfigDraft {
  baseVersion: number;
  thresholdInputs: Record<string, string>;
  rules: CandidateRulePayload[];
  selectedCaseIds: string[];
  lastTrial: SavedTrialState | null;
}

export function createDraftFromConfig(agent: AgentConfigurationView): AgentConfigDraft {
  const thresholdInputs: Record<string, string> = {};
  for (const s of agent.seuils) {
    thresholdInputs[s.id] = String(s.valeur);
  }
  const rules: CandidateRulePayload[] = agent.regles.map((r) => ({
    id: r.id,
    nom: r.nom,
    condition: r.condition,
    resultat: r.resultat,
    exception: r.exception,
    active: r.active,
  }));
  return {
    baseVersion: agent.versionConfiguration,
    thresholdInputs,
    rules,
    selectedCaseIds: [],
    lastTrial: null,
  };
}

function getAgentDossierType(agentId: string): DossierType | null {
  if (agentId.startsWith("agt-remb-")) return "remboursement";
  if (agentId.startsWith("agt-fact-")) return "facture";
  return null;
}

function detectClientConflicts(
  baselineRules: RuleView[],
  candidateRules: CandidateRulePayload[],
) {
  const groups = new Map<string, { ids: string[]; results: Set<BusinessResult> }>();
  for (const rule of candidateRules) {
    if (!rule.active) continue;
    const original = baselineRules.find((r) => r.id === rule.id);
    const related = baselineRules.find(
      (r) => r.condition === rule.condition && r.groupeConflit,
    );
    const groupKey = original?.groupeConflit ?? related?.groupeConflit ?? `condition:${rule.condition}`;
    const group = groups.get(groupKey) ?? { ids: [], results: new Set<BusinessResult>() };
    group.ids.push(rule.id);
    group.results.add(rule.resultat);
    groups.set(groupKey, group);
  }
  return [...groups.entries()]
    .filter(([, group]) => group.ids.length > 1 && group.results.size > 1)
    .map(([groupe, group]) => ({
      groupe,
      regleIds: group.ids,
      resultats: [...group.results],
    }));
}

function parseThresholdInput(raw: string): number | null {
  const normalized = raw.trim().replace(",", ".");
  if (!normalized) return null;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return num;
}

interface AdminAgentConfigViewProps {
  agentSummary: AgentSummary;
  draft: AgentConfigDraft | null;
  onDraftChange: (agentId: string, next: AgentConfigDraft | null) => void;
  onBack: () => void;
  onRequestLifecycle: (agent: AgentSummary, mode: "suspend" | "resume") => void;
  onPublished: (response: AgentConfigResponse) => Promise<void>;
}

interface RuleEditorState {
  mode: "new" | "edit";
  id: string;
  nom: string;
  conditionMode: string;
  customCondition: string;
  resultat: BusinessResult;
  exception: string;
  active: boolean;
  error: string | null;
}

function hasRuleEditorChanges(
  current: RuleEditorState,
  initial: RuleEditorState | null,
): boolean {
  return (
    !initial ||
    current.mode !== initial.mode ||
    current.id !== initial.id ||
    current.nom !== initial.nom ||
    current.conditionMode !== initial.conditionMode ||
    current.customCondition !== initial.customCondition ||
    current.resultat !== initial.resultat ||
    current.exception !== initial.exception ||
    current.active !== initial.active
  );
}

const CUSTOM_CONDITION_KEY = "__custom__";

export function AdminAgentConfigView({
  agentSummary,
  draft,
  onDraftChange,
  onBack,
  onRequestLifecycle,
  onPublished,
}: AdminAgentConfigViewProps) {
  const { t, locale, dir, formatDate, formatRuleCondition, formatRuleException } = useI18n();
  const { currentUser } = useSession();

  const [config, setConfig] = useState<AgentConfigurationView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<ConfigSubTab>("thresholds");
  const [staleBanner, setStaleBanner] = useState(false);

  const [ruleEditor, setRuleEditor] = useState<RuleEditorState | null>(null);
  const [escapeBlocked, setEscapeBlocked] = useState(false);
  const [trialRunning, setTrialRunning] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const ruleIdInputRef = useRef<HTMLInputElement>(null);
  const ruleNameInputRef = useRef<HTMLInputElement>(null);
  const ruleEditorInitialRef = useRef<RuleEditorState | null>(null);
  const ruleEditorTriggerRef = useRef<HTMLButtonElement | null>(null);
  const ruleEditorWasOpenRef = useRef(false);

  useEffect(() => {
    if (ruleEditor) {
      ruleEditorWasOpenRef.current = true;
      return;
    }
    if (!ruleEditorWasOpenRef.current) return;
    ruleEditorWasOpenRef.current = false;
    ruleEditorInitialRef.current = null;
    ruleEditorTriggerRef.current?.focus();
    ruleEditorTriggerRef.current = null;
  }, [ruleEditor]);

  useEffect(() => {
    if (!ruleEditor) return;
    const firstField =
      ruleEditor.mode === "new" ? ruleIdInputRef.current : ruleNameInputRef.current;
    firstField?.focus();
  }, [ruleEditor?.mode]);

  const fetchConfig = async (signal?: AbortSignal, resetDraft = false) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetchAgentConfiguration(currentUser.id, agentSummary.id, signal);
      setConfig(res.agent);
      if (resetDraft || !draft) {
        onDraftChange(agentSummary.id, createDraftFromConfig(res.agent));
        setStaleBanner(false);
      } else if (draft.baseVersion !== res.agent.versionConfiguration) {
        setStaleBanner(true);
      } else {
        setStaleBanner(false);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (err instanceof ApiError) {
        setLoadError(t.errors[err.code] ?? err.message ?? t.errors.generic);
      } else {
        setLoadError(t.errors.generic);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void fetchConfig(controller.signal, false);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentSummary.id, currentUser.id]);

  // Keep status/state version synced when parent agentSummary updates (e.g., after A05 suspend/resume)
  useEffect(() => {
    setConfig((prev) =>
      prev && prev.id === agentSummary.id
        ? {
            ...prev,
            etat: agentSummary.etat,
            versionEtat: agentSummary.versionEtat,
            modifieLe:
              agentSummary.versionEtat !== prev.versionEtat
                ? agentSummary.modifieLe
                : prev.modifieLe,
          }
        : prev,
    );
    if (config && agentSummary.versionConfiguration !== config.versionConfiguration) {
      setStaleBanner(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentSummary.etat, agentSummary.versionEtat, agentSummary.versionConfiguration]);

  const activeDraft = draft ?? (config ? createDraftFromConfig(config) : null);

  const thresholdValidation = useMemo(() => {
    const map = new Map<string, { numeric: number | null; error: string | null }>();
    if (!config || !activeDraft) return map;
    for (const s of config.seuils) {
      const raw = activeDraft.thresholdInputs[s.id] ?? String(s.valeur);
      const numeric = parseThresholdInput(raw);
      if (numeric === null) {
        map.set(s.id, { numeric: null, error: t.admin.thresholds.invalidNumber });
      } else if (numeric < s.minimum || numeric > s.maximum) {
        map.set(s.id, {
          numeric,
          error: t.admin.thresholds.outOfRange(s.minimum, s.maximum),
        });
      } else {
        map.set(s.id, { numeric, error: null });
      }
    }
    return map;
  }, [config, activeDraft, t]);

  const hasInvalidThreshold = useMemo(() => {
    for (const item of thresholdValidation.values()) {
      if (item.error) return true;
    }
    return false;
  }, [thresholdValidation]);

  const candidatePayload: CandidateConfigurationPayload | null = useMemo(() => {
    if (!config || !activeDraft || hasInvalidThreshold) return null;
    const seuils = config.seuils.map((s) => ({
      id: s.id,
      valeur: thresholdValidation.get(s.id)?.numeric ?? s.valeur,
      unite: s.unite,
    }));
    const regles = activeDraft.rules.map((r) => ({
      id: r.id,
      nom: r.nom,
      condition: r.condition,
      resultat: r.resultat,
      exception: r.exception,
      active: r.active,
    }));
    return { seuils, regles };
  }, [config, activeDraft, hasInvalidThreshold, thresholdValidation]);

  const candidateSignature = useMemo(
    () => (candidatePayload ? JSON.stringify(candidatePayload) : ""),
    [candidatePayload],
  );

  const clientConflicts = useMemo(() => {
    if (!config || !activeDraft) return [];
    return detectClientConflicts(config.regles, activeDraft.rules);
  }, [config, activeDraft]);

  const conflictingRuleIds = useMemo(() => {
    const ids = new Set<string>();
    for (const c of clientConflicts) {
      for (const id of c.regleIds) ids.add(id);
    }
    return ids;
  }, [clientConflicts]);

  const diffItems = useMemo(() => {
    if (!config || !activeDraft) return [];
    const items: { key: string; label: string; detail: string; tone: "neutral" | "warn" | "human" }[] = [];
    for (const s of config.seuils) {
      const parsed = thresholdValidation.get(s.id)?.numeric;
      if (parsed !== null && parsed !== undefined && parsed !== s.valeur) {
        const unit = localizeThresholdUnit(s.unite, locale);
        items.push({
          key: `seuil-${s.id}`,
          label: localizeThresholdLabel(s.id, locale),
          detail: t.admin.rules.diffThreshold(`${s.valeur} ${unit}`, `${parsed} ${unit}`),
          tone: "human",
        });
      }
    }
    for (const r of activeDraft.rules) {
      const orig = config.regles.find((o) => o.id === r.id);
      const rName = localizeRuleName(r.nom, locale);
      if (!orig) {
        items.push({
          key: `add-${r.id}`,
          label: t.admin.rules.diffRuleAdded,
          detail: `${rName} (${r.id})`,
          tone: "human",
        });
      } else if (orig.active !== r.active) {
        items.push({
          key: `toggle-${r.id}`,
          label: r.active ? t.admin.rules.diffRuleReactivated : t.admin.rules.diffRuleDeactivated,
          detail: `${rName} (${r.id})`,
          tone: r.active ? "human" : "warn",
        });
      } else if (
        orig.nom !== r.nom ||
        orig.condition !== r.condition ||
        orig.resultat !== r.resultat ||
        orig.exception !== r.exception
      ) {
        items.push({
          key: `mod-${r.id}`,
          label: t.admin.rules.diffRuleModified,
          detail: `${rName} (${r.id})`,
          tone: "human",
        });
      }
    }
    return items;
  }, [config, activeDraft, thresholdValidation, locale, t]);

  const savedTrial = activeDraft?.lastTrial ?? null;
  const trialIsFresh = Boolean(
    savedTrial &&
      config &&
      candidateSignature &&
      savedTrial.candidateSignature === candidateSignature &&
      savedTrial.baseVersion === config.versionConfiguration,
  );
  const trialIsCurrent = trialIsFresh && !staleBanner;
  const canActivate = Boolean(
    savedTrial && trialIsCurrent && savedTrial.trial.activable && !hasInvalidThreshold,
  );

  const displayName = localizeAgentName(config?.nom ?? agentSummary.nom, locale);
  const isSuspended = (config?.etat ?? agentSummary.etat) === "suspendu";
  const agentDossierType = getAgentDossierType(agentSummary.id);
  const availableTrialCases = ADMIN_TRIAL_TEST_CASES.filter(
    (testCase) => testCase.type === agentDossierType,
  );
  const availableTrialCaseIds = new Set(availableTrialCases.map((testCase) => testCase.dossierId));
  const selectedTrialCaseIds = (activeDraft?.selectedCaseIds ?? []).filter((id) =>
    availableTrialCaseIds.has(id),
  );
  const noActiveRules = Boolean(activeDraft && !activeDraft.rules.some((rule) => rule.active));

  const updateDraft = (patch: Partial<AgentConfigDraft>) => {
    if (!activeDraft) return;
    onDraftChange(agentSummary.id, { ...activeDraft, ...patch });
  };

  const openNewRuleEditor = (trigger: HTMLButtonElement) => {
    setActionError(null);
    setEscapeBlocked(false);
    const defaultResult: BusinessResult =
      agentSummary.id === "agt-fact-02" ? "facture_acceptee" : "remboursement_accorde";
    const initial: RuleEditorState = {
      mode: "new",
      id: "",
      nom: "",
      conditionMode: GUIDED_RULE_CONDITIONS[0].value,
      customCondition: "",
      resultat: defaultResult,
      exception: "",
      active: true,
      error: null,
    };
    ruleEditorInitialRef.current = initial;
    ruleEditorTriggerRef.current = trigger;
    setRuleEditor(initial);
  };

  const openEditRuleEditor = (rule: CandidateRulePayload, trigger: HTMLButtonElement) => {
    setActionError(null);
    setEscapeBlocked(false);
    const isGuided = GUIDED_RULE_CONDITIONS.some((c) => c.value === rule.condition);
    const initial: RuleEditorState = {
      mode: "edit",
      id: rule.id,
      nom: rule.nom,
      conditionMode: isGuided ? rule.condition : CUSTOM_CONDITION_KEY,
      customCondition: isGuided ? "" : rule.condition,
      resultat: rule.resultat,
      exception: rule.exception ?? "",
      active: rule.active,
      error: null,
    };
    ruleEditorInitialRef.current = initial;
    ruleEditorTriggerRef.current = trigger;
    setRuleEditor(initial);
  };

  const closeRuleEditor = () => setRuleEditor(null);

  const saveRuleDraft = () => {
    if (!ruleEditor || !activeDraft) return;
    const id = ruleEditor.id.trim();
    const nom = ruleEditor.nom.trim();
    const condition =
      ruleEditor.conditionMode === CUSTOM_CONDITION_KEY
        ? ruleEditor.customCondition.trim()
        : ruleEditor.conditionMode;
    if (!id || !nom || !condition) {
      setRuleEditor({ ...ruleEditor, error: t.admin.rules.validationRequired });
      return;
    }
    if (
      ruleEditor.mode === "new" &&
      activeDraft.rules.some((r) => r.id.toLowerCase() === id.toLowerCase())
    ) {
      setRuleEditor({ ...ruleEditor, error: t.admin.rules.validationDuplicateId });
      return;
    }
    const nextRule: CandidateRulePayload = {
      id,
      nom,
      condition,
      resultat: ruleEditor.resultat,
      exception: ruleEditor.exception ? ruleEditor.exception : null,
      active: ruleEditor.active,
    };
    const nextRules =
      ruleEditor.mode === "new"
        ? [...activeDraft.rules, nextRule]
        : activeDraft.rules.map((r) => (r.id === id ? nextRule : r));
    updateDraft({ rules: nextRules });
    closeRuleEditor();
  };

  const toggleRuleActive = (ruleId: string) => {
    if (!activeDraft) return;
    const nextRules = activeDraft.rules.map((r) =>
      r.id === ruleId ? { ...r, active: !r.active } : r,
    );
    updateDraft({ rules: nextRules });
  };

  const toggleTestCase = (dossierId: string) => {
    if (!activeDraft || !availableTrialCaseIds.has(dossierId)) return;
    const exists = selectedTrialCaseIds.includes(dossierId);
    const nextIds = exists
      ? selectedTrialCaseIds.filter((id) => id !== dossierId)
      : [...selectedTrialCaseIds, dossierId];
    updateDraft({ selectedCaseIds: nextIds });
  };

  const runTrial = async () => {
    if (!config || !activeDraft) return;
    setActionError(null);
    if (hasInvalidThreshold) {
      setSubTab("thresholds");
      return;
    }
    if (selectedTrialCaseIds.length === 0) {
      setActionError(t.admin.trial.selectAtLeastOne);
      return;
    }
    if (!candidatePayload) return;

    setTrialRunning(true);
    try {
      const res = await postAgentTrial(currentUser.id, config.id, {
        versionConfigurationAttendue: config.versionConfiguration,
        configurationCandidate: candidatePayload,
        dossierIds: selectedTrialCaseIds,
      });
      updateDraft({
        lastTrial: {
          trial: res.essai,
          candidatePayload,
          candidateSignature,
          baseVersion: config.versionConfiguration,
        },
      });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_OBSOLETE") {
          setStaleBanner(true);
          setActionError(`${t.admin.staleTitle}. ${t.admin.draftKept}.`);
        } else if (err.isTransport) {
          setActionError(t.admin.saveFailed);
        } else {
          setActionError(t.errors[err.code] ?? err.message ?? t.errors.generic);
        }
      } else {
        setActionError(t.errors.generic);
      }
    } finally {
      setTrialRunning(false);
    }
  };

  const confirmPublish = async () => {
    if (!config || !savedTrial || !trialIsFresh || !savedTrial.trial.activable) return;
    setPublishing(true);
    setPublishError(null);
    try {
      const res = await putAgentConfiguration(currentUser.id, config.id, {
        versionAttendue: config.versionConfiguration,
        seuils: savedTrial.candidatePayload.seuils,
        regles: savedTrial.candidatePayload.regles,
        essaiId: savedTrial.trial.id,
      });
      setConfig(res.agent);
      setConfirmOpen(false);
      setStaleBanner(false);
      onDraftChange(config.id, createDraftFromConfig(res.agent));
      notify({
        tone: "success",
        title: t.admin.trial.successTitle,
        description: t.admin.trial.successBody(
          displayName,
          res.agent.versionConfiguration,
          res.evenement.id,
        ),
      });
      await onPublished(res);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VERSION_OBSOLETE") {
          setStaleBanner(true);
          setPublishError(`${t.admin.staleTitle}. ${t.admin.draftKept}.`);
        } else if (err.isTransport) {
          setPublishError(t.admin.saveFailed);
        } else {
          setPublishError(t.errors[err.code] ?? err.message ?? t.errors.generic);
        }
      } else {
        setPublishError(t.errors.generic);
      }
    } finally {
      setPublishing(false);
    }
  };

  if (loading && !config) {
    return (
      <div className="a-config-shell" aria-busy="true" aria-live="polite">
        <div className="a-config-header">
          <div className="v-skeleton" style={{ width: 160, height: 40 }} />
          <div className="v-skeleton" style={{ width: "45%", height: 24 }} />
          <div className="v-skeleton" style={{ width: "70%" }} />
        </div>
        <div className="a-config-card">
          <div className="v-skeleton" style={{ width: "50%", height: 20 }} />
          <div className="v-skeleton" style={{ width: "100%", height: 78 }} />
        </div>
      </div>
    );
  }

  if (loadError && !config) {
    return (
      <div className="a-config-shell">
        <button type="button" className="v-btn" style={{ alignSelf: "flex-start" }} onClick={onBack}>
          <ArrowLeft
            size={15}
            aria-hidden="true"
            style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }}
          />
          <span>{t.admin.agents.backToAgents}</span>
        </button>
        <div className="v-callout v-callout--danger" role="alert">
          <div className="v-callout__main">
            <AlertTriangle size={18} className="v-callout__icon" aria-hidden="true" />
            <div>
              <p className="v-callout__title">{t.admin.errorTitle}</p>
              <p className="v-callout__body">{loadError}</p>
            </div>
          </div>
          <button type="button" className="v-btn" onClick={() => void fetchConfig(undefined, false)}>
            {t.queue.retry}
          </button>
        </div>
      </div>
    );
  }

  if (!config || !activeDraft) return null;

  return (
    <div className="a-config-shell">
      <section className="a-config-header" aria-labelledby="agent-config-heading">
        <div className="a-config-header__top">
          <div className="a-config-header__identity">
            <button
              type="button"
              className="v-btn"
              style={{ alignSelf: "flex-start" }}
              onClick={onBack}
            >
              <ArrowLeft
                size={15}
                aria-hidden="true"
                style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }}
              />
              <span>{t.admin.agents.backToAgents}</span>
            </button>

            <div className="a-config-title-row">
              <h2 id="agent-config-heading" className="a-config-title">
                {displayName}
              </h2>
              <span className="uc04-reference v-queue-meta">{config.id}</span>
              <AgentStatusBadge etat={config.etat} />
            </div>

            <div className="v-meta-strip">
              <span className="v-meta-item">
                <span className="v-meta-label">{t.detail.version}</span>
                <span className="v-meta-val uc04-num">
                  {t.admin.agents.configVersion(config.versionConfiguration)}
                </span>
              </span>
              <span className="v-meta-item">
                <span className="v-meta-label">{t.admin.lifecycle.stateVersionLabel}</span>
                <span className="v-meta-val uc04-num">
                  {t.admin.agents.stateVersion(config.versionEtat)}
                </span>
              </span>
              <span className="v-meta-item">
                <span className="v-meta-label">{t.admin.agents.updatedOn}</span>
                <span className="v-meta-val uc04-num">{formatDate(config.modifieLe)}</span>
              </span>
            </div>
          </div>

          <div className="a-config-actions">
            {isSuspended ? (
              <button
                type="button"
                className="v-btn v-btn--primary"
                onClick={() => onRequestLifecycle(agentSummary, "resume")}
              >
                <PlayCircle size={15} aria-hidden="true" />
                <span>{t.admin.agents.resume}</span>
              </button>
            ) : (
              <button
                type="button"
                className="v-btn v-btn--danger"
                onClick={() => onRequestLifecycle(agentSummary, "suspend")}
              >
                <PauseCircle size={15} aria-hidden="true" />
                <span>{t.admin.agents.suspend}</span>
              </button>
            )}
          </div>
        </div>

        <div className="v-tabs" role="tablist" aria-label={displayName} style={{ alignSelf: "flex-start" }}>
          {(
            [
              { id: "thresholds", label: t.admin.agents.subTabs.thresholds },
              { id: "rules", label: t.admin.agents.subTabs.rules },
            ] as const
          ).map((item) => {
            const selected = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className="v-tab a-tab"
                onClick={() => setSubTab(item.id)}
              >
                {selected ? (
                  <motion.span
                    layoutId="admin-config-subtab-pill"
                    className="v-tab__pill"
                    transition={{ type: "spring", duration: 0.3, bounce: 0.14 }}
                  />
                ) : null}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {staleBanner ? (
        <div className="v-callout v-callout--warn" role="alert">
          <div className="v-callout__main">
            <AlertTriangle size={18} className="v-callout__icon" aria-hidden="true" />
            <div>
              <p className="v-callout__title">{t.admin.staleTitle}</p>
              <p className="v-callout__body">{t.admin.staleBody}</p>
            </div>
          </div>
          <button
            type="button"
            className="v-btn"
            onClick={() => void fetchConfig(undefined, true)}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>{t.admin.reloadLatest}</span>
          </button>
        </div>
      ) : null}

      {clientConflicts.length > 0 ? (
        <div className="v-callout v-callout--warn" role="alert">
          <div className="v-callout__main">
            <AlertTriangle size={18} className="v-callout__icon" aria-hidden="true" />
            <div>
              <p className="v-callout__title">{t.admin.rules.conflictBannerTitle}</p>
              <p className="v-callout__body">{t.admin.rules.conflictBannerBody}</p>
            </div>
          </div>
        </div>
      ) : null}

      {subTab === "thresholds" ? (
        <section className="a-config-card" aria-labelledby="thresholds-heading">
          <div>
            <h3 id="thresholds-heading" className="a-section__title">
              {t.admin.thresholds.heading}
            </h3>
            <p className="a-section__intro" style={{ marginTop: 4 }}>
              {t.admin.thresholds.intro}
            </p>
          </div>

          <div className="v-callout" role="status">
            <div className="v-callout__main">
              <Info size={16} className="v-callout__icon" aria-hidden="true" />
              <p className="v-callout__body" style={{ margin: 0 }}>
                {t.admin.thresholds.trialRequiredHint}
              </p>
            </div>
          </div>

          <div className="a-threshold-list">
            {config.seuils.map((seuil) => {
              const raw = activeDraft.thresholdInputs[seuil.id] ?? String(seuil.valeur);
              const validation = thresholdValidation.get(seuil.id);
              const isInvalid = Boolean(validation?.error);
              const isChanged =
                !isInvalid && validation?.numeric !== null && validation?.numeric !== seuil.valeur;
              const unit = localizeThresholdUnit(seuil.unite, locale);
              const sliderVal =
                validation?.numeric !== null && validation?.numeric !== undefined
                  ? Math.min(seuil.maximum, Math.max(seuil.minimum, validation.numeric))
                  : seuil.valeur;

              return (
                <div
                  key={seuil.id}
                  className={`a-threshold-row ${isInvalid ? "a-threshold-row--invalid" : isChanged ? "a-threshold-row--changed" : ""}`}
                >
                  <div className="a-threshold-head">
                    <div>
                      <h4 className="a-threshold-label">
                        {localizeThresholdLabel(seuil.id, locale)}{" "}
                        <span className="uc04-reference v-queue-meta">({seuil.id})</span>
                      </h4>
                      <p className="a-threshold-effect">
                        <strong>{t.admin.thresholds.roleLabel} :</strong>{" "}
                        {localizeThresholdEffect(seuil.effet, locale)}
                      </p>
                    </div>
                    {isChanged ? (
                      <span className="v-tag v-tag--human">
                        <CheckCircle2 size={12} aria-hidden="true" />
                        <span>{t.admin.thresholds.changedBadge}</span>
                      </span>
                    ) : null}
                  </div>

                  <div className="a-threshold-controls">
                    <input
                      type="range"
                      className="a-threshold-range"
                      min={seuil.minimum}
                      max={seuil.maximum}
                      step={1}
                      value={sliderVal}
                      aria-label={localizeThresholdLabel(seuil.id, locale)}
                      onChange={(e) =>
                        updateDraft({
                          thresholdInputs: {
                            ...activeDraft.thresholdInputs,
                            [seuil.id]: e.target.value,
                          },
                        })
                      }
                    />
                    <div className="a-threshold-input-wrap">
                      <label htmlFor={`threshold-${seuil.id}`} className="uc04-sr-only">
                        {t.admin.thresholds.newValue} — {localizeThresholdLabel(seuil.id, locale)}
                      </label>
                      <input
                        id={`threshold-${seuil.id}`}
                        type="text"
                        inputMode="decimal"
                        className="v-input a-threshold-input"
                        value={raw}
                        aria-invalid={isInvalid ? "true" : undefined}
                        aria-describedby={`threshold-meta-${seuil.id}`}
                        onChange={(e) =>
                          updateDraft({
                            thresholdInputs: {
                              ...activeDraft.thresholdInputs,
                              [seuil.id]: e.target.value,
                            },
                          })
                        }
                      />
                      <span className="uc04-num" style={{ fontWeight: 700 }}>
                        {unit}
                      </span>
                    </div>
                  </div>

                  <div id={`threshold-meta-${seuil.id}`} className="a-threshold-compare">
                    <span>{t.admin.thresholds.rangeLabel(seuil.minimum, seuil.maximum, unit)}</span>
                    <span>
                      {t.admin.thresholds.currentValue} :{" "}
                      <strong className="uc04-num">
                        {seuil.valeur} {unit}
                      </strong>
                    </span>
                    <ArrowRight
                      size={13}
                      aria-hidden="true"
                      style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }}
                    />
                    <span>
                      {t.admin.thresholds.newValue} :{" "}
                      <strong className="uc04-num">
                        {isInvalid ? "—" : `${validation?.numeric} ${unit}`}
                      </strong>
                    </span>
                  </div>

                  {validation?.error ? (
                    <p className="a-field-error" role="alert">
                      <AlertTriangle size={14} aria-hidden="true" />
                      <span>{validation.error}</span>
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

          <div className="v-form-actions" style={{ justifyContent: "flex-end" }}>
            <button
              type="button"
              className="v-btn v-btn--primary"
              disabled={hasInvalidThreshold}
              onClick={() => setSubTab("rules")}
            >
              <FlaskConical size={15} aria-hidden="true" />
              <span>{t.admin.thresholds.goToTrial}</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="a-rules-grid">
          {/* Left column: Rules list + editor (NO delete!) */}
          <section className="a-config-card" aria-labelledby="rules-heading">
            <div className="a-section__head">
              <div>
                <h3 id="rules-heading" className="a-section__title">
                  {t.admin.rules.heading}
                </h3>
                <p className="a-section__intro" style={{ marginTop: 4 }}>
                  {t.admin.rules.intro}
                </p>
              </div>
              <button
                type="button"
                className="v-btn"
                onClick={(event) => openNewRuleEditor(event.currentTarget)}
              >
                <Plus size={15} aria-hidden="true" />
                <span>{t.admin.rules.addRule}</span>
              </button>
            </div>

            {ruleEditor ? (
              <div
                className="a-rule-editor"
                role="region"
                aria-label={ruleEditor.mode === "new" ? t.admin.rules.formTitleNew : t.admin.rules.formTitleEdit}
                onKeyDown={(event) => {
                  if (event.key !== "Escape") return;
                  event.preventDefault();
                  event.stopPropagation();
                  if (hasRuleEditorChanges(ruleEditor, ruleEditorInitialRef.current)) {
                    setEscapeBlocked(true);
                  } else {
                    closeRuleEditor();
                  }
                }}
              >
                <div className="a-section__head">
                  <h4 className="a-rule-card__title" style={{ fontSize: "var(--uc04-text-md)" }}>
                    {ruleEditor.mode === "new"
                      ? t.admin.rules.formTitleNew
                      : t.admin.rules.formTitleEdit}
                  </h4>
                  <button
                    type="button"
                    className="v-btn v-btn--ghost"
                    onClick={closeRuleEditor}
                  >
                    <X size={15} aria-hidden="true" />
                    <span>{t.admin.close}</span>
                  </button>
                </div>

                <div className="a-rule-editor__grid">
                  <div className="v-field">
                    <label htmlFor="rule-id" className="v-label">
                      {t.admin.rules.fieldId}
                    </label>
                    <input
                      ref={ruleIdInputRef}
                      id="rule-id"
                      type="text"
                      className="v-input uc04-reference"
                      value={ruleEditor.id}
                      disabled={ruleEditor.mode === "edit"}
                      placeholder="regle-exemple"
                      onChange={(e) =>
                        setRuleEditor({ ...ruleEditor, id: e.target.value, error: null })
                      }
                    />
                  </div>

                  <div className="v-field">
                    <label htmlFor="rule-name" className="v-label">
                      {t.admin.rules.fieldName}
                    </label>
                    <input
                      ref={ruleNameInputRef}
                      id="rule-name"
                      type="text"
                      className="v-input"
                      dir="auto"
                      value={ruleEditor.nom}
                      onChange={(e) =>
                        setRuleEditor({ ...ruleEditor, nom: e.target.value, error: null })
                      }
                    />
                  </div>
                </div>

                <div className="v-field">
                  <label htmlFor="rule-condition-mode" className="v-label">
                    {t.admin.rules.fieldCondition}
                  </label>
                  <span className="v-field-hint">{t.admin.rules.fieldConditionHint}</span>
                  <select
                    id="rule-condition-mode"
                    className="v-select"
                    style={{ minHeight: 40 }}
                    value={ruleEditor.conditionMode}
                    onChange={(e) =>
                      setRuleEditor({
                        ...ruleEditor,
                        conditionMode: e.target.value,
                        error: null,
                      })
                    }
                  >
                    {GUIDED_RULE_CONDITIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label[locale]} ({opt.value})
                      </option>
                    ))}
                    <option value={CUSTOM_CONDITION_KEY}>{t.admin.rules.customCondition}</option>
                  </select>
                </div>

                {ruleEditor.conditionMode === CUSTOM_CONDITION_KEY ? (
                  <div className="v-field">
                    <label htmlFor="rule-condition-custom" className="v-label">
                      {t.admin.rules.customCondition}
                    </label>
                    <input
                      id="rule-condition-custom"
                      type="text"
                      className="v-input uc04-reference"
                      value={ruleEditor.customCondition}
                      onChange={(e) =>
                        setRuleEditor({
                          ...ruleEditor,
                          customCondition: e.target.value,
                          error: null,
                        })
                      }
                    />
                  </div>
                ) : null}

                <div className="a-rule-editor__grid">
                  <div className="v-field">
                    <label htmlFor="rule-result" className="v-label">
                      {t.admin.rules.fieldResult}
                    </label>
                    <select
                      id="rule-result"
                      className="v-select"
                      style={{ minHeight: 40 }}
                      value={ruleEditor.resultat}
                      onChange={(e) =>
                        setRuleEditor({
                          ...ruleEditor,
                          resultat: e.target.value as BusinessResult,
                        })
                      }
                    >
                      {BUSINESS_RESULTS.map((resKey) => (
                        <option key={resKey} value={resKey}>
                          {t.result[resKey]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="v-field">
                    <label htmlFor="rule-exception" className="v-label">
                      {t.admin.rules.fieldException}
                    </label>
                    <select
                      id="rule-exception"
                      className="v-select"
                      style={{ minHeight: 40 }}
                      value={ruleEditor.exception}
                      onChange={(e) =>
                        setRuleEditor({ ...ruleEditor, exception: e.target.value })
                      }
                    >
                      <option value="">{t.admin.rules.noException}</option>
                      {GUIDED_RULE_EXCEPTIONS.map((excKey) => (
                        <option key={excKey} value={excKey}>
                          {formatRuleException(excKey) ?? excKey}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="a-checkbox-row">
                  <input
                    type="checkbox"
                    className="v-checkbox"
                    checked={ruleEditor.active}
                    onChange={(e) =>
                      setRuleEditor({ ...ruleEditor, active: e.target.checked })
                    }
                  />
                  <span>{t.admin.rules.fieldActive}</span>
                </label>

                {ruleEditor.error ? (
                  <p className="a-field-error" role="alert">
                    <AlertTriangle size={14} aria-hidden="true" />
                    <span>{ruleEditor.error}</span>
                  </p>
                ) : null}
                {escapeBlocked ? (
                  <p className="a-section__intro" role="status">
                    {t.admin.rules.escapeBlocked}
                  </p>
                ) : null}

                <div className="v-form-actions">
                  <button type="button" className="v-btn" onClick={closeRuleEditor}>
                    {t.admin.close}
                  </button>
                  <button type="button" className="v-btn v-btn--primary" onClick={saveRuleDraft}>
                    {t.admin.rules.saveDraft}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="v-rules-list">
              {activeDraft.rules.map((rule) => {
                const orig = config.regles.find((o) => o.id === rule.id);
                const isConflict = conflictingRuleIds.has(rule.id);
                const formattedException = formatRuleException(rule.exception);

                return (
                  <article
                    key={rule.id}
                    className={`a-rule-card ${isConflict ? "a-rule-card--conflict" : ""} ${!rule.active ? "a-rule-card--inactive" : ""}`}
                  >
                    <div className="a-rule-card__head">
                      <div>
                        <h4 className="a-rule-card__title">
                          {localizeRuleName(rule.nom, locale)}
                        </h4>
                        <span className="uc04-reference v-queue-meta">{rule.id}</span>
                      </div>

                      <div className="a-rule-card__badges">
                        <span className={`v-tag ${rule.active ? "v-tag--treated" : "v-tag--neutral"}`}>
                          {rule.active ? (
                            <Power size={12} aria-hidden="true" />
                          ) : (
                            <PowerOff size={12} aria-hidden="true" />
                          )}
                          <span>{rule.active ? t.admin.rules.active : t.admin.rules.inactive}</span>
                        </span>
                        {orig ? (
                          <span className="v-tag v-tag--neutral uc04-num">
                            {t.admin.rules.ruleVersion(orig.version)}
                          </span>
                        ) : (
                          <span className="v-tag v-tag--human">{t.admin.rules.diffRuleAdded}</span>
                        )}
                        {isConflict ? (
                          <span className="v-tag v-tag--warn">
                            <AlertTriangle size={12} aria-hidden="true" />
                            <span>{t.admin.rules.conflictBadge}</span>
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="a-rule-card__meta">
                      <div>
                        <strong>{t.admin.rules.fieldCondition} :</strong>{" "}
                        {formatRuleCondition(rule.condition)}{" "}
                        <span className="uc04-reference">({rule.condition})</span>
                      </div>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <strong>{t.admin.rules.fieldResult} :</strong>
                        <AiProposalBadge result={rule.resultat} />
                      </div>
                      {formattedException ? (
                        <div>
                          <strong>{t.detail.ruleException} :</strong> {formattedException}
                        </div>
                      ) : null}
                    </div>

                    <div className="a-rule-card__actions">
                      <button
                        type="button"
                        className="v-btn"
                        onClick={(event) => openEditRuleEditor(rule, event.currentTarget)}
                      >
                        <PenLine size={14} aria-hidden="true" />
                        <span>{t.admin.rules.editRule}</span>
                      </button>
                      <button
                        type="button"
                        className={`v-btn ${rule.active ? "v-btn--danger" : "v-btn--primary"}`}
                        onClick={() => toggleRuleActive(rule.id)}
                      >
                        {rule.active ? (
                          <PowerOff size={14} aria-hidden="true" />
                        ) : (
                          <Power size={14} aria-hidden="true" />
                        )}
                        <span>
                          {rule.active ? t.admin.rules.deactivate : t.admin.rules.reactivate}
                        </span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            <p className="a-section__intro">{t.admin.rules.versionPreservedNote}</p>
          </section>

          {/* Right column: Trial panel (A02) */}
          <section className="a-config-card" aria-labelledby="trial-heading">
            <div>
              <h3 id="trial-heading" className="a-section__title" style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <FlaskConical size={17} aria-hidden="true" />
                <span>{t.admin.trial.heading}</span>
              </h3>
              <p className="a-section__intro" style={{ marginTop: 4 }}>
                {t.admin.trial.intro}
              </p>
            </div>

            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="v-label" style={{ marginBottom: 8 }}>
                {t.admin.trial.selectCases}
              </legend>
              <div className="a-cases-grid">
                {availableTrialCases.map((tc) => {
                  const checked = selectedTrialCaseIds.includes(tc.dossierId);
                  return (
                    <label
                      key={tc.dossierId}
                      className={`a-case-option ${checked ? "a-case-option--checked" : ""}`}
                    >
                      <input
                        type="checkbox"
                        className="v-checkbox"
                        checked={checked}
                        onChange={() => toggleTestCase(tc.dossierId)}
                      />
                      <span className="a-case-option__label">
                        <span>{tc.label[locale]}</span>
                        <span className="uc04-reference v-queue-meta">{tc.reference}</span>
                      </span>
                      <span className="v-tag v-tag--neutral">{t.type[tc.type]}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {actionError ? (
              <div className="v-callout v-callout--danger" role="alert">
                <div className="v-callout__main">
                  <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
                  <p className="v-callout__title">{actionError}</p>
                </div>
              </div>
            ) : null}

            <button
              type="button"
              className={`v-btn v-btn--primary ${trialRunning ? "v-btn--busy" : ""}`}
              disabled={trialRunning || hasInvalidThreshold}
              onClick={() => void runTrial()}
            >
              <FlaskConical size={15} aria-hidden="true" />
              <span className="v-btn__label">
                {trialRunning ? t.admin.trial.running : t.admin.trial.run}
              </span>
            </button>

            {savedTrial ? (
              <div className="v-recap" role="region" aria-label={t.admin.trial.resultTitle}>
                <div className="a-section__head">
                  <p className="v-recap__title">{t.admin.trial.resultTitle}</p>
                  <span
                    className={`v-tag ${trialIsCurrent && savedTrial.trial.activable ? "v-tag--human" : "v-tag--warn"}`}
                  >
                    {trialIsCurrent && savedTrial.trial.activable ? (
                      <ShieldCheck size={13} aria-hidden="true" />
                    ) : (
                      <AlertTriangle size={13} aria-hidden="true" />
                    )}
                    <span>
                      {!trialIsCurrent
                        ? t.admin.trial.staleBadge
                        : savedTrial.trial.activable
                          ? t.admin.trial.activable
                          : t.admin.trial.blocked}
                    </span>
                  </span>
                </div>

                {!trialIsFresh ? (
                  <div className="v-callout v-callout--warn" role="alert">
                    <div className="v-callout__main">
                      <AlertTriangle size={16} className="v-callout__icon" aria-hidden="true" />
                      <p className="v-callout__title">{t.admin.trial.staleTrial}</p>
                    </div>
                  </div>
                ) : null}

                {savedTrial.trial.conflits.length > 0 ? (
                  <div className="v-callout v-callout--warn" role="status">
                    <div className="v-callout__main">
                      <AlertTriangle size={16} className="v-callout__icon" aria-hidden="true" />
                      <div>
                        <p className="v-callout__title">{t.admin.rules.conflictBannerTitle}</p>
                        <p className="v-callout__body">
                          {savedTrial.trial.conflits.map((c) => (
                            <span key={c.groupe} style={{ display: "block" }}>
                              <span className="uc04-reference">{c.regleIds.join(" vs ")}</span> —{" "}
                              {c.resultats.map((r) => t.result[r]).join(" / ")}
                            </span>
                          ))}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : null}

                <div className="v-table-wrap">
                  <table className="v-table">
                    <thead>
                      <tr>
                        <th scope="col">{t.admin.trial.colCase}</th>
                        <th scope="col">{t.admin.trial.colProposed}</th>
                        <th scope="col">{t.admin.trial.colRules}</th>
                        <th scope="col">{t.admin.trial.colWarnings}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {savedTrial.trial.resultats.map((row) => {
                        const tc = ADMIN_TRIAL_TEST_CASES.find((c) => c.dossierId === row.dossierId);
                        return (
                          <tr key={row.dossierId}>
                            <td>
                              <div className="uc04-reference" style={{ fontWeight: 600 }}>
                                {tc?.reference ?? row.dossierId}
                              </div>
                              {tc ? <div className="v-queue-meta">{tc.label[locale]}</div> : null}
                            </td>
                            <td>
                              {savedTrial.trial.conflits.length > 0 ? (
                                <span className="v-tag v-tag--warn">
                                  {t.admin.trial.indeterminateConflict}
                                </span>
                              ) : row.decisionProposee ? (
                                <AiProposalBadge result={row.decisionProposee} />
                              ) : (
                                <span className="v-queue-meta">{t.admin.trial.noProposal}</span>
                              )}
                            </td>
                            <td>
                              {row.reglesAppliquees.length > 0 ? (
                                <span className="uc04-reference" style={{ fontSize: "var(--uc04-text-xs)" }}>
                                  {row.reglesAppliquees.join(", ")}
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td>
                              {row.avertissements && row.avertissements.length > 0 ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                  {row.avertissements.map((w) => (
                                    <span key={w} className="v-tag v-tag--warn" style={{ whiteSpace: "normal" }}>
                                      <AlertTriangle size={12} aria-hidden="true" />
                                      <span>{localizeTrialWarning(w, locale)}</span>
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      )}

      {/* Diff & Activation Footer (always visible) */}
      <section className="a-config-footer" aria-label={t.admin.rules.diffTitle}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1, minWidth: 240 }}>
          {diffItems.length > 0 ? (
            <>
              <strong style={{ fontSize: "var(--uc04-text-sm)" }}>
                {t.admin.rules.diffTitle} ({diffItems.length})
              </strong>
              <ul className="a-diff-list">
                {diffItems.map((item) => (
                  <li key={item.key} className="a-diff-item">
                    <span>
                      <strong>{item.label}</strong> — {item.detail}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <span className="v-queue-meta">{t.admin.noChanges}</span>
          )}
          {noActiveRules ? (
            <div className="v-callout v-callout--warn" role="status">
              <div className="v-callout__main">
                <AlertTriangle size={16} className="v-callout__icon" aria-hidden="true" />
                <p className="v-callout__body">{t.admin.trial.noActiveRulesWarning}</p>
              </div>
            </div>
          ) : null}
          {!canActivate ? (
            <span className="v-queue-meta">{t.admin.trial.activateBlocked}</span>
          ) : null}
        </div>

        <div className="a-config-actions">
          <button
            type="button"
            className="v-btn"
            onClick={() => {
              onDraftChange(config.id, createDraftFromConfig(config));
              setActionError(null);
              setPublishError(null);
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>{t.admin.rules.discardDraft}</span>
          </button>
          <button
            type="button"
            className="v-btn v-btn--primary"
            disabled={!canActivate}
            onClick={() => {
              setPublishError(null);
              setConfirmOpen(true);
            }}
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>{t.admin.trial.activate}</span>
          </button>
        </div>
      </section>

      {confirmOpen ? (
        <ConfirmConfigurationDialog
          agentName={displayName}
          agentId={config.id}
          fromVersion={config.versionConfiguration}
          diffItems={diffItems}
          noActiveRules={noActiveRules}
          publishing={publishing}
          error={publishError}
          stale={staleBanner}
          onClose={() => {
            if (!publishing) setConfirmOpen(false);
          }}
          onReloadLatest={async () => {
            setConfirmOpen(false);
            setPublishError(null);
            await fetchConfig(undefined, true);
          }}
          onConfirm={() => void confirmPublish()}
        />
      ) : null}
    </div>
  );
}

function ConfirmConfigurationDialog({
  agentName,
  agentId,
  fromVersion,
  diffItems,
  noActiveRules,
  publishing,
  error,
  stale,
  onClose,
  onReloadLatest,
  onConfirm,
}: {
  agentName: string;
  agentId: string;
  fromVersion: number;
  diffItems: { key: string; label: string; detail: string; tone: "neutral" | "warn" | "human" }[];
  noActiveRules: boolean;
  publishing: boolean;
  error: string | null;
  stale: boolean;
  onClose: () => void;
  onReloadLatest: () => Promise<void>;
  onConfirm: () => void;
}) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (dlg && !dlg.open) dlg.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="v-dialog"
      aria-labelledby="confirm-config-title"
      onCancel={(e) => {
        if (publishing) e.preventDefault();
      }}
      onClose={() => {
        if (!publishing) onClose();
      }}
    >
      <div className="v-dialog__inner">
        <div className="v-dialog__head">
          <h2 id="confirm-config-title" className="v-dialog__title">
            {t.admin.trial.confirmTitle}
          </h2>
          <button
            type="button"
            className="v-btn v-btn--ghost"
            disabled={publishing}
            onClick={onClose}
          >
            <X size={15} aria-hidden="true" />
            <span>{t.admin.close}</span>
          </button>
        </div>

        <div className="v-dialog__body">
          <p className="v-prose" style={{ fontSize: "var(--uc04-text-sm)" }}>
            {t.admin.trial.confirmIntro}
          </p>

          {noActiveRules ? (
            <div className="v-callout v-callout--warn" role="status">
              <div className="v-callout__main">
                <AlertTriangle size={16} className="v-callout__icon" aria-hidden="true" />
                <p className="v-callout__body">{t.admin.trial.noActiveRulesWarning}</p>
              </div>
            </div>
          ) : null}

          <div className="v-recap">
            <div className="v-recap__grid">
              <div>
                <div className="v-meta-label">{t.detail.agent}</div>
                <div className="v-meta-val">
                  {agentName}{" "}
                  <span className="uc04-reference v-queue-meta">({agentId})</span>
                </div>
              </div>
              <div>
                <div className="v-meta-label">{t.detail.version}</div>
                <div className="v-meta-val uc04-num">
                  {t.admin.trial.confirmVersion(fromVersion, fromVersion + 1)}
                </div>
              </div>
            </div>

            {diffItems.length > 0 ? (
              <ul className="a-diff-list">
                {diffItems.map((item) => (
                  <li key={item.key} className="a-diff-item">
                    <span>
                      <strong>{item.label}</strong> — {item.detail}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="v-recap__consequence">{t.admin.noChanges}</p>
            )}
            <p className="v-recap__consequence">{t.admin.rules.versionPreservedNote}</p>
          </div>

          {error ? (
            <div className="v-callout v-callout--danger" role="alert">
              <div className="v-callout__main">
                <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
                <p className="v-callout__title">{error}</p>
              </div>
              {stale ? (
                <button
                  type="button"
                  className="v-btn"
                  disabled={publishing}
                  onClick={() => void onReloadLatest()}
                >
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>{t.admin.reloadLatest}</span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="v-dialog__foot">
          <button
            type="button"
            className="v-btn"
            disabled={publishing}
            onClick={onClose}
          >
            {t.admin.close}
          </button>
          <button
            type="button"
            className={`v-btn v-btn--primary ${publishing ? "v-btn--busy" : ""}`}
            disabled={publishing}
            onClick={onConfirm}
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            <span className="v-btn__label">
              {publishing ? t.admin.sending : t.admin.trial.confirmButton}
            </span>
          </button>
        </div>
      </div>
    </dialog>
  );
}
