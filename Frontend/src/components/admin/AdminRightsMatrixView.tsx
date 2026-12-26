import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, RotateCcw, X } from "lucide-react";
import { ApiError } from "../../api/client";
import { fetchRightsMatrix, putRightsMatrix } from "../../api/endpoints";
import type { RightsMatrixView } from "../../api/types";
import { useI18n } from "../../i18n/context";
import { localizePermissionLabel } from "../../i18n/domain-glossary";
import { notify } from "../Toast";
import {
  ALL_SCOPES,
  PERMISSION_GROUPS,
  STRUCTURALLY_FORBIDDEN_BY_ROLE,
  STRUCTURALLY_REQUIRED_BY_ROLE,
} from "./admin-constants";

type RightsProfiles = RightsMatrixView["profils"];
type RightsProfile = keyof RightsProfiles;

const RIGHTS_PROFILES: readonly RightsProfile[] = [
  "gestionnaire",
  "administrateur",
  "auditeur",
];

interface RightsMatrixChange {
  key: string;
  role: RightsProfile;
  category: "permission" | "scope";
  value: string;
  added: boolean;
}

interface AdminRightsMatrixViewProps {
  userId: string;
  onSaved?: () => void;
}

function cloneProfiles(profiles: RightsProfiles): RightsProfiles {
  return {
    gestionnaire: {
      permissions: [...profiles.gestionnaire.permissions],
      perimetres: [...profiles.gestionnaire.perimetres],
    },
    administrateur: {
      permissions: [...profiles.administrateur.permissions],
      perimetres: [...profiles.administrateur.perimetres],
    },
    auditeur: {
      permissions: [...profiles.auditeur.permissions],
      perimetres: [...profiles.auditeur.perimetres],
    },
  };
}

function withRequiredPermissions(profiles: RightsProfiles): RightsProfiles {
  const copy = cloneProfiles(profiles);
  copy.administrateur.permissions = [
    ...new Set([
      ...copy.administrateur.permissions,
      ...STRUCTURALLY_REQUIRED_BY_ROLE.administrateur,
    ]),
  ];
  return copy;
}

function sameValues(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value) => right.includes(value));
}

function sameProfiles(left: RightsProfiles, right: RightsProfiles): boolean {
  return RIGHTS_PROFILES.every(
    (role) =>
      sameValues(left[role].permissions, right[role].permissions) &&
      sameValues(left[role].perimetres, right[role].perimetres),
  );
}

function getLockReason(
  role: RightsProfile,
  permission: string,
  t: ReturnType<typeof useI18n>["t"],
): string {
  if (STRUCTURALLY_REQUIRED_BY_ROLE[role].has(permission)) {
    return t.admin.rights.lockedReasonAdminRights;
  }
  if (role === "administrateur") return t.admin.rights.lockedReasonAdmin;
  if (role === "auditeur") return t.admin.rights.lockedReasonAuditor;
  if (permission === "contestations.lire" || permission === "exports.creer") {
    return t.admin.rights.lockedReasonAudit;
  }
  return t.admin.rights.lockedReasonManager;
}

export function AdminRightsMatrixView({ userId, onSaved }: AdminRightsMatrixViewProps) {
  const { t, locale, formatDate } = useI18n();
  const tRef = useRef(t);
  tRef.current = t;

  const [matrix, setMatrix] = useState<RightsMatrixView | null>(null);
  const [draft, setDraft] = useState<RightsProfiles | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const reviewButtonRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const dialogWasOpenRef = useRef(false);

  const loadRights = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetchRightsMatrix(userId, signal);
      if (signal?.aborted) return;
      const availableProfiles = RIGHTS_PROFILES.filter((role) => response.profils?.[role]);
      if (availableProfiles.length === 0) {
        setMatrix(response);
        setDraft(null);
        setStale(false);
        setSaveError(null);
        return;
      }
      if (availableProfiles.length !== RIGHTS_PROFILES.length) {
        throw new Error("La matrice des droits ne contient pas les trois profils attendus.");
      }
      setMatrix(response);
      setDraft(withRequiredPermissions(response.profils));
      setStale(false);
      setSaveError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setLoadError(
        err instanceof ApiError
          ? tRef.current.errors[err.code] ?? err.message ?? tRef.current.errors.generic
          : tRef.current.errors.generic,
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    const controller = new AbortController();
    void loadRights(controller.signal);
    return () => controller.abort();
  }, [loadRights]);

  useEffect(() => {
    if (confirmOpen) {
      dialogWasOpenRef.current = true;
      const dialog = dialogRef.current;
      if (dialog && !dialog.open) dialog.showModal();
      return;
    }
    if (!dialogWasOpenRef.current) return;
    dialogWasOpenRef.current = false;
    const reviewButton = reviewButtonRef.current;
    if (reviewButton && !reviewButton.disabled) reviewButton.focus();
    else headingRef.current?.focus();
  }, [confirmOpen]);

  const changes = useMemo(() => {
    if (!matrix || !draft) return [];
    const next: RightsMatrixChange[] = [];
    for (const role of RIGHTS_PROFILES) {
      const baseline = matrix.profils[role];
      const candidate = draft[role];
      for (const group of PERMISSION_GROUPS) {
        for (const permission of group.permissions) {
          const wasGranted = baseline.permissions.includes(permission);
          const isGranted = candidate.permissions.includes(permission);
          if (wasGranted !== isGranted) {
            next.push({
              key: `permission-${role}-${permission}`,
              role,
              category: "permission",
              value: permission,
              added: isGranted,
            });
          }
        }
      }
      for (const scope of ALL_SCOPES) {
        const wasGranted = baseline.perimetres.includes(scope);
        const isGranted = candidate.perimetres.includes(scope);
        if (wasGranted !== isGranted) {
          next.push({
            key: `scope-${role}-${scope}`,
            role,
            category: "scope",
            value: scope,
            added: isGranted,
          });
        }
      }
    }
    return next;
  }, [draft, matrix]);

  const hasChanges = Boolean(matrix && draft && !sameProfiles(matrix.profils, draft));

  const updatePermission = (role: RightsProfile, permission: string, checked: boolean) => {
    if (
      STRUCTURALLY_FORBIDDEN_BY_ROLE[role].has(permission) ||
      STRUCTURALLY_REQUIRED_BY_ROLE[role].has(permission)
    ) {
      return;
    }
    setDraft((previous) => {
      if (!previous) return previous;
      const current = previous[role].permissions;
      const permissions = checked
        ? [...current, permission]
        : current.filter((value) => value !== permission);
      return { ...previous, [role]: { ...previous[role], permissions } };
    });
    if (!stale) setSaveError(null);
  };

  const updateScope = (role: RightsProfile, scope: string, checked: boolean) => {
    setDraft((previous) => {
      if (!previous) return previous;
      const current = previous[role].perimetres;
      const perimetres = checked
        ? [...current, scope]
        : current.filter((value) => value !== scope);
      return { ...previous, [role]: { ...previous[role], perimetres } };
    });
    if (!stale) setSaveError(null);
  };

  const saveRights = async () => {
    if (!matrix || !draft || !hasChanges || stale) return;
    setSaving(true);
    setSaveError(null);
    try {
      const response = await putRightsMatrix(userId, {
        versionAttendue: matrix.version,
        profils: draft,
      });
      setMatrix(response);
      setDraft(withRequiredPermissions(response.profils));
      setStale(false);
      setConfirmOpen(false);
      notify({
        tone: "success",
        title: t.admin.rights.successTitle,
        description: t.admin.rights.successBody(response.version, response.evenementId),
      });
      onSaved?.();
    } catch (err) {
      if (err instanceof ApiError && err.code === "VERSION_OBSOLETE") {
        setStale(true);
        setSaveError(`${t.admin.staleTitle}. ${t.admin.draftKept}.`);
      } else if (err instanceof ApiError) {
        setSaveError(t.errors[err.code] ?? err.message ?? t.errors.generic);
      } else {
        setSaveError(t.errors.generic);
      }
    } finally {
      setSaving(false);
    }
  };

  const retryLoad = () => {
    setConfirmOpen(false);
    void loadRights();
  };

  if (loading && !matrix) {
    return (
      <div className="a-rights-view" aria-busy="true" aria-live="polite">
        <section className="a-config-card">
          <div className="v-skeleton" style={{ width: 220, height: 24 }} />
          <div className="v-skeleton" style={{ width: "100%", height: 180 }} />
        </section>
      </div>
    );
  }

  if (loadError && !matrix) {
    return (
      <section className="a-placeholder-card" aria-labelledby="rights-heading">
        <h2 id="rights-heading" className="a-section__title">{t.admin.rights.heading}</h2>
        <div className="v-callout v-callout--danger" role="alert">
          <div className="v-callout__main">
            <AlertTriangle size={18} className="v-callout__icon" aria-hidden="true" />
            <div>
              <p className="v-callout__title">{t.admin.errorTitle}</p>
              <p className="v-callout__body">{loadError}</p>
            </div>
          </div>
          <button type="button" className="v-btn" onClick={retryLoad}>
            {t.queue.retry}
          </button>
        </div>
      </section>
    );
  }

  if (matrix && !draft) {
    return (
      <section className="a-placeholder-card" aria-labelledby="rights-heading">
        <h2 id="rights-heading" className="a-section__title">{t.admin.rights.heading}</h2>
        <p className="v-empty__body">{t.admin.rights.empty}</p>
        <button type="button" className="v-btn" onClick={retryLoad}>
          <RefreshCw size={14} aria-hidden="true" />
          <span>{t.queue.retry}</span>
        </button>
      </section>
    );
  }

  if (!matrix || !draft) return null;

  const hasPermissionRows = PERMISSION_GROUPS.some((group) => group.permissions.length > 0);
  if (!hasPermissionRows) {
    return (
      <section className="a-placeholder-card" aria-labelledby="rights-heading">
        <h2 id="rights-heading" className="a-section__title">{t.admin.rights.heading}</h2>
        <p className="v-empty__body">{t.admin.rights.empty}</p>
      </section>
    );
  }

  return (
    <div className="a-rights-view" aria-busy={loading || saving}>
      <section className="a-config-header" aria-labelledby="rights-heading">
        <div className="a-config-header__top">
          <div className="a-config-header__identity">
            <h2 id="rights-heading" ref={headingRef} tabIndex={-1} className="a-config-title">
              {t.admin.rights.heading}
            </h2>
            <p className="a-section__intro">{t.admin.rights.intro}</p>
            <div className="v-meta-strip">
              <span className="v-meta-item">
                <span className="v-meta-label">{t.detail.version}</span>
                <span className="v-meta-val uc04-num">{t.admin.rights.versionLabel(matrix.version)}</span>
              </span>
              <span className="v-meta-item">
                <span className="v-meta-label">{t.admin.agents.updatedOn}</span>
                <span className="v-meta-val uc04-num">{formatDate(matrix.modifieLe)}</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="v-callout" role="status">{t.admin.loading}</div>
      ) : null}

      {loadError ? (
        <div className="v-callout v-callout--danger" role="alert">
          <div className="v-callout__main">
            <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
            <p className="v-callout__body">{loadError}</p>
          </div>
          <button type="button" className="v-btn" onClick={retryLoad}>{t.queue.retry}</button>
        </div>
      ) : null}

      {stale ? (
        <div className="v-callout v-callout--warn" role="alert">
          <div className="v-callout__main">
            <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
            <div>
              <p className="v-callout__title">{t.admin.staleTitle}</p>
              <p className="v-callout__body">{t.admin.staleBody}</p>
            </div>
          </div>
          <button type="button" className="v-btn" onClick={retryLoad}>
            <RefreshCw size={14} aria-hidden="true" />
            <span>{t.admin.reloadLatest}</span>
          </button>
        </div>
      ) : null}

      {saveError && !confirmOpen && !stale ? (
        <div className="v-callout v-callout--danger" role="alert">
          <div className="v-callout__main">
            <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
            <p className="v-callout__body">{saveError}</p>
          </div>
        </div>
      ) : null}

      {PERMISSION_GROUPS.map((group) => (
        <section key={group.id} className="a-config-card" aria-labelledby={`rights-group-${group.id}`}>
          <div>
            <h3 id={`rights-group-${group.id}`} className="a-section__title">
              {group.label[locale]}
            </h3>
          </div>
          <div
            className="a-rights-table-wrap"
            role="region"
            aria-label={`${group.label[locale]} — ${t.admin.rights.heading}`}
            tabIndex={0}
          >
            <table className="a-rights-table">
              <thead>
                <tr>
                  <th scope="col">{t.admin.rights.colPermission}</th>
                  {RIGHTS_PROFILES.map((role) => (
                    <th key={role} scope="col">{t.roles[role]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {group.permissions.map((permission) => {
                  const permissionLabel = localizePermissionLabel(permission, locale);
                  return (
                    <tr key={permission}>
                      <th scope="row">
                        <span>{permissionLabel}</span>
                        <span className="uc04-reference a-rights-permission-id">{permission}</span>
                      </th>
                      {RIGHTS_PROFILES.map((role) => {
                        const required = STRUCTURALLY_REQUIRED_BY_ROLE[role].has(permission);
                        const forbidden = STRUCTURALLY_FORBIDDEN_BY_ROLE[role].has(permission);
                        const locked = required || forbidden;
                        const checked =
                          required || draft[role].permissions.includes(permission);
                        const reasonId = `rights-lock-${role}-${permission.replace(/\./g, "-")}`;
                        return (
                          <td key={role}>
                            <label className={`a-rights-cell ${locked ? "a-rights-cell--locked" : ""}`}>
                              <input
                                type="checkbox"
                                className="v-checkbox"
                                checked={checked}
                                disabled={locked || saving || stale}
                                aria-label={`${permissionLabel}, ${t.roles[role]}`}
                                aria-describedby={locked ? reasonId : undefined}
                                onChange={(event) =>
                                  updatePermission(role, permission, event.currentTarget.checked)
                                }
                              />
                              {locked ? (
                                <span
                                  id={reasonId}
                                  className="a-rights-lock-reason"
                                  title={getLockReason(role, permission, t)}
                                >
                                  <span className="v-tag v-tag--neutral">
                                    {required ? t.admin.rights.required : t.admin.rights.locked}
                                  </span>
                                  <span>{getLockReason(role, permission, t)}</span>
                                </span>
                              ) : null}
                            </label>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <section className="a-config-card" aria-labelledby="rights-scopes-heading">
        <div>
          <h3 id="rights-scopes-heading" className="a-section__title">{t.admin.rights.scopesHeading}</h3>
        </div>
        <div className="a-rights-scopes-grid">
          {RIGHTS_PROFILES.map((role) => (
            <fieldset key={role} className="a-rights-profile">
              <legend className="a-rule-card__title">{t.roles[role]}</legend>
              {ALL_SCOPES.map((scope) => {
                const scopeLabel =
                  t.perimetres[scope as keyof typeof t.perimetres] ?? scope;
                return (
                  <label key={scope} className="a-checkbox-row">
                    <input
                      type="checkbox"
                      className="v-checkbox"
                      checked={draft[role].perimetres.includes(scope)}
                      disabled={saving || stale}
                      aria-label={`${scopeLabel}, ${t.roles[role]}`}
                      onChange={(event) =>
                        updateScope(role, scope, event.currentTarget.checked)
                      }
                    />
                    <span>{scopeLabel}</span>
                  </label>
                );
              })}
            </fieldset>
          ))}
        </div>
        <p className="a-section__intro">{t.admin.rights.demoAccountsNote}</p>
      </section>

      <section className="a-config-footer" aria-label={t.admin.rights.heading}>
        <div className="a-rights-footer-summary">
          {changes.length > 0 ? (
            <strong>{t.admin.rights.pendingChanges(changes.length)}</strong>
          ) : (
            <span className="v-queue-meta">{t.admin.noChanges}</span>
          )}
        </div>
        <div className="a-config-actions">
          <button
            type="button"
            className="v-btn"
            disabled={!hasChanges || saving}
            onClick={() => {
              setDraft(withRequiredPermissions(matrix.profils));
              setSaveError(null);
              setStale(false);
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>{t.admin.rights.resetDraft}</span>
          </button>
          <button
            ref={reviewButtonRef}
            type="button"
            className="v-btn v-btn--primary"
            disabled={!hasChanges || saving || stale}
            onClick={() => {
              setSaveError(null);
              setConfirmOpen(true);
            }}
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>{t.admin.rights.reviewChanges}</span>
          </button>
        </div>
      </section>

      {confirmOpen ? (
        <dialog
          ref={dialogRef}
          className="v-dialog"
          aria-labelledby="rights-confirm-title"
          onCancel={(event) => {
            if (saving) event.preventDefault();
            else setConfirmOpen(false);
          }}
          onClose={() => {
            if (!saving) setConfirmOpen(false);
          }}
        >
          <div className="v-dialog__inner">
            <div className="v-dialog__head">
              <h2 id="rights-confirm-title" className="v-dialog__title">
                {t.admin.rights.confirmTitle}
              </h2>
              <button
                type="button"
                className="v-btn v-btn--ghost"
                disabled={saving}
                onClick={() => setConfirmOpen(false)}
              >
                <X size={15} aria-hidden="true" />
                <span>{t.admin.close}</span>
              </button>
            </div>
            <div className="v-dialog__body">
              <p className="v-prose" style={{ fontSize: "var(--uc04-text-sm)" }}>
                {t.admin.rights.confirmIntro}
              </p>
              <ul className="a-diff-list" aria-label={t.admin.rights.pendingChanges(changes.length)}>
                {changes.map((change) => {
                  const value =
                    change.category === "permission"
                      ? localizePermissionLabel(change.value, locale)
                      : t.perimetres[change.value as keyof typeof t.perimetres] ?? change.value;
                  const itemLabel =
                    change.category === "permission"
                      ? `${t.admin.rights.colPermission} — ${value}`
                      : `${t.admin.rights.scopePrefix} — ${value}`;
                  return (
                    <li key={change.key} className="a-diff-item">
                      <span>
                        <strong>{t.roles[change.role]}</strong> — {itemLabel} —{" "}
                        {change.added ? t.admin.rights.added : t.admin.rights.removed}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {saveError ? (
                <div className="v-callout v-callout--danger" role="alert">
                  <div className="v-callout__main">
                    <AlertTriangle size={17} className="v-callout__icon" aria-hidden="true" />
                    <p className="v-callout__body">{saveError}</p>
                  </div>
                  {stale ? (
                    <button type="button" className="v-btn" disabled={saving} onClick={retryLoad}>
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
                disabled={saving}
                onClick={() => setConfirmOpen(false)}
              >
                {t.admin.close}
              </button>
              <button
                type="button"
                className={`v-btn v-btn--primary ${saving ? "v-btn--busy" : ""}`}
                disabled={saving || stale || !hasChanges}
                onClick={() => void saveRights()}
              >
                <CheckCircle2 size={15} aria-hidden="true" />
                <span className="v-btn__label">
                  {saving ? t.admin.sending : t.admin.rights.confirmButton}
                </span>
              </button>
            </div>
          </div>
        </dialog>
      ) : null}
    </div>
  );
}
