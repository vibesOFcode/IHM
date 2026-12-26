import { setupWorker } from "msw/browser";
import { handlers } from "./handlers";

export const worker = setupWorker(...handlers);

export async function startMockApi(): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error("Le worker MSW UC04 doit être démarré dans le navigateur.");
  }
  await worker.start({ onUnhandledRequest: "bypass" });
}
