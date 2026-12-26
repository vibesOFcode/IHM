import { createInitialState } from "./data";
import {
  createDemonstrationProposal,
  resetMockData,
  simulateNextNetworkError,
  simulateVersionConflict,
} from "./store";

const PANEL_STYLE = `
  :host { display: block; color: var(--uc04-color-text, #0F172A); font: 400 16px/1.5 "Noto Sans", "Noto Sans Arabic", sans-serif; }
  details { border: 1px solid var(--uc04-color-border, #E2E8F0); border-radius: 12px; background: #fff; }
  summary { cursor: pointer; font-weight: 600; padding: 16px; }
  .content { display: grid; gap: 12px; padding: 0 16px 16px; }
  button, select { min-height: 44px; border: 1px solid var(--uc04-color-border-input, #64748B); border-radius: 8px; padding: 8px 12px; font: inherit; }
  button { background: #fff; cursor: pointer; text-align: start; }
  button:focus-visible, select:focus-visible { outline: 2px solid var(--uc04-color-primary, #1D4ED8); outline-offset: 2px; }
  .actions { display: grid; gap: 8px; }
  .conflict { display: grid; gap: 8px; }
  [role="status"] { min-height: 24px; margin: 0; }
`;

export function registerDemoPanel(): void {
  if (customElements.get("uc04-demo-panel")) return;

  class Uc04DemoPanel extends HTMLElement {
    connectedCallback(): void {
      if (this.shadowRoot) return;
      const root = this.attachShadow({ mode: "open" });
      root.innerHTML = `
        <style>${PANEL_STYLE}</style>
        <details>
          <summary>Mode démonstration</summary>
          <div class="content">
            <div class="actions">
              <button type="button" data-action="proposal">Simuler une nouvelle proposition IA</button>
              <button type="button" data-action="network">Simuler la prochaine erreur réseau</button>
              <button type="button" data-action="reset">Réinitialiser les données de démonstration</button>
            </div>
            <label class="conflict">
              Dossier pour le conflit de version
              <select aria-label="Dossier pour le conflit de version"></select>
              <button type="button" data-action="conflict">Simuler le conflit de version</button>
            </label>
            <p role="status" aria-live="polite"></p>
          </div>
        </details>
      `;

      const selector = root.querySelector("select");
      if (!selector) throw new Error("Le sélecteur de dossier du panneau de démonstration est introuvable.");
      for (const dossier of createInitialState().dossiers) {
        const option = document.createElement("option");
        option.value = dossier.id;
        option.textContent = `${dossier.reference} — ${dossier.id}`;
        selector.append(option);
      }

      root.addEventListener("click", (event) => {
        const target = event.target;
        if (!(target instanceof HTMLElement)) return;
        const action = target.dataset.action;
        if (!action) return;
        const status = root.querySelector<HTMLElement>('[role="status"]');
        if (!status) throw new Error("La zone de retour du panneau de démonstration est introuvable.");
        try {
          if (action === "proposal") {
            const proposalId = createDemonstrationProposal();
            status.textContent = `Proposition IA ${proposalId} créée ; aucune décision humaine n’a été prise.`;
          } else if (action === "network") {
            simulateNextNetworkError();
            status.textContent = "La prochaine requête API simulera une erreur réseau.";
          } else if (action === "conflict") {
            if (!selector.value) throw new Error("Sélectionnez un dossier.");
            simulateVersionConflict(selector.value);
            status.textContent = `La version du dossier ${selector.value} a été modifiée.`;
          } else if (action === "reset") {
            if (!window.confirm("Réinitialiser les données locales de démonstration ?")) return;
            resetMockData();
            status.textContent = "Les données seront réinitialisées à la prochaine requête.";
          }
        } catch (error) {
          status.textContent = error instanceof Error ? error.message : "Une erreur de démonstration est survenue.";
        }
      });
    }
  }

  customElements.define("uc04-demo-panel", Uc04DemoPanel);
}
