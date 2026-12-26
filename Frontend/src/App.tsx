import { MotionConfig } from "motion/react";
import { Toaster } from "sonner";
import { I18nProvider, useI18n } from "./i18n/context";
import { SessionProvider } from "./state/session";
import { GestionnairePage } from "./pages/GestionnairePage";

function RootShell() {
  const { dir } = useI18n();
  return (
    <MotionConfig reducedMotion="user">
      <GestionnairePage />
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
