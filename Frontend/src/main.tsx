import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App";
import { startMockApi } from "./mocks/browser";
import { registerDemoPanel } from "./mocks/demo-panel";

async function bootstrap() {
  registerDemoPanel();
  await startMockApi();

  const rootElement = document.getElementById("root");
  if (!rootElement) throw new Error("Élément #root introuvable.");

  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void bootstrap();
