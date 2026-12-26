import { createElement, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Lock, SlidersHorizontal, User } from "lucide-react";
import { useI18n } from "../i18n/context";
import { useSession } from "../state/session";

export function TopBar() {
  const { locale, setLocale, t } = useI18n();
  const { currentUser, managerUsers, setCurrentUserId } = useSession();
  const [demoOpen, setDemoOpen] = useState(false);
  const demoWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!demoOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDemoOpen(false);
    };
    const onPointer = (event: MouseEvent) => {
      if (demoWrapRef.current && !demoWrapRef.current.contains(event.target as Node)) {
        setDemoOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onPointer);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onPointer);
    };
  }, [demoOpen]);

  return (
    <>
      <a href="#main-content" className="v-skip">
        {t.app.skip}
      </a>
      <header className="v-topbar">
        <div className="v-title-group">
          <span className="v-uc-pill">{t.app.ucCode}</span>
          <span className="v-app-title">{t.app.name}</span>
        </div>

        <nav className="v-view-switch" aria-label="Vues de la plateforme">
          <span className="v-view-switch__item v-view-switch__item--active" aria-current="page">
            {t.app.views.gestionnaire}
          </span>
          <span
            className="v-view-switch__item"
            aria-disabled="true"
            title={t.app.viewSoon}
          >
            <Lock size={12} aria-hidden="true" />
            {t.app.views.administrateur}
          </span>
          <span
            className="v-view-switch__item"
            aria-disabled="true"
            title={t.app.viewSoon}
          >
            <Lock size={12} aria-hidden="true" />
            {t.app.views.auditeur}
          </span>
        </nav>

        <div className="v-topbar__controls">
          <div className="v-profile-bar">
            <User size={14} color="#7ee7d8" aria-hidden="true" />
            <label htmlFor="uc04-profile-select" className="uc04-sr-only">
              {t.app.profile}
            </label>
            <select
              id="uc04-profile-select"
              className="v-profile-select"
              value={currentUser.id}
              onChange={(e) => setCurrentUserId(e.target.value)}
            >
              {managerUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nom}
                  {u.expert ? ` (${t.app.expert})` : ""}
                </option>
              ))}
            </select>
            <div className="v-scope-list" aria-label={t.app.scope}>
              {currentUser.perimetres.map((scope) => (
                <span key={scope} className="v-scope-chip">
                  {t.perimetres[scope] ?? scope}
                </span>
              ))}
            </div>
          </div>

          <div className="v-demo-wrap" ref={demoWrapRef}>
            <button
              type="button"
              className="v-nav-btn"
              aria-expanded={demoOpen}
              aria-haspopup="dialog"
              onClick={() => setDemoOpen((prev) => !prev)}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>{t.app.demo}</span>
            </button>
            <AnimatePresence>
              {demoOpen ? (
                <motion.div
                  className="v-demo-popover"
                  role="region"
                  aria-label={t.app.demo}
                  initial={{ opacity: 0, scale: 0.95, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                >
                  {createElement("uc04-demo-panel", { lang: locale })}
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          <div className="v-lang-toggle" role="group" aria-label={t.app.language}>
            {(["fr", "ar"] as const).map((code) => {
              const active = locale === code;
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setLocale(code)}
                >
                  {active ? (
                    <motion.span
                      layoutId="lang-pill"
                      className="v-lang-pill"
                      transition={{ type: "spring", duration: 0.3, bounce: 0.14 }}
                    />
                  ) : null}
                  {code === "fr" ? "FR" : "العربية"}
                </button>
              );
            })}
          </div>
        </div>
      </header>
    </>
  );
}
