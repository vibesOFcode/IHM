import { ShieldAlert } from "lucide-react";
import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { I18nProvider, useI18n } from "./i18n/context";
import { SessionProvider, useSession } from "./state/session";
import { TopBar } from "./components/TopBar";
import { GestionnairePage } from "./pages/GestionnairePage";

function AdminRoutePlaceholder() {
  const { t } = useI18n();
  const { currentUser, navigate } = useSession();

  if (currentUser.role !== "administrateur") {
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
                className="v-btn v-btn--sm"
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

  return (
    <div className="v-shell">
      <TopBar />
      <main id="main-content" className="v-detail-pane">
        <div className="v-empty">
          <h1 className="v-empty__title">{t.admin.title}</h1>
          <p className="v-empty__body">{t.admin.subtitle}</p>
          <p className="v-queue-meta">
            {currentUser.nom} ({t.roles[currentUser.role]})
          </p>
        </div>
      </main>
    </div>
  );
}

function ManagerAccessDenied() {
  const { t } = useI18n();
  const { navigate } = useSession();

  return (
    <div className="v-shell">
      <TopBar />
      <main id="main-content" className="v-detail-pane">
        <div className="v-alerts-stack" style={{ maxWidth: 680 }}>
          <div className="v-callout v-callout--danger" role="alert">
            <div className="v-callout__main">
              <ShieldAlert size={18} className="v-callout__icon" aria-hidden="true" />
              <div>
                <h1 className="v-callout__title">{t.admin.managerAccessDeniedTitle}</h1>
                <p className="v-callout__body">{t.admin.managerAccessDeniedBody}</p>
              </div>
            </div>
            <button
              type="button"
              className="v-btn v-btn--sm"
              onClick={() => navigate("admin")}
            >
              {t.admin.managerAccessDeniedAction}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

function RootShell() {
  const { dir } = useI18n();
  const { activeView, currentUser } = useSession();
  const content =
    activeView === "admin" ? (
      <AdminRoutePlaceholder />
    ) : currentUser.role === "administrateur" ? (
      <ManagerAccessDenied />
    ) : (
      <GestionnairePage />
    );

  return (
    <MotionConfig reducedMotion="user">
      {content}
      <Toaster
        position={dir === "rtl" ? "bottom-left" : "bottom-right"}
        dir={dir}
        offset={20}
        mobileOffset={14}
      />
    </MotionConfig>
  );
}

export function App() {
  return (
    <I18nProvider>
      <SessionProvider>
        <RootShell />
      </SessionProvider>
    </I18nProvider>
  );
}

export default App;
