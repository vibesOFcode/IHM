import { createInitialState } from "./data";
import {
  createDemonstrationProposal,
  resetMockData,
  simulateNextNetworkError,
  simulateVersionConflict,
} from "./store";

const LABELS = {
  fr: {
    title: "Mode démonstration",
    proposal: "Simuler une nouvelle proposition IA",
    network: "Simuler la prochaine erreur réseau",
    reset: "Réinitialiser les données de démonstration",
    resetConfirm: "Confirmer la réinitialisation ?",
    resetCancel: "Annuler",
    conflictLabel: "Dossier pour le conflit de version",
    conflictBtn: "Simuler le conflit de version",
    proposalDone: (id: string) => `Proposition IA ${id} créée ; aucune décision humaine n’a été prise.`,
    networkDone: "La prochaine requête API simulera une erreur réseau.",
    conflictDone: (id: string) => `La version du dossier ${id} a été modifiée.`,
    resetDone: "Les données ont été réinitialisées.",
    selectRequired: "Sélectionnez un dossier.",
    genericError: "Une erreur de démonstration est survenue.",
  },
  ar: {
    title: "وضع العرض التجريبي",
    proposal: "محاكاة اقتراح ذكاء اصطناعي جديد",
    network: "محاكاة خطأ شبكة في الطلب القادم",
    reset: "إعادة تعيين البيانات التجريبية",
    resetConfirm: "تأكيد إعادة التعيين؟",
    resetCancel: "إلغاء",
    conflictLabel: "الملف لمحاكاة تعارض الإصدار",
    conflictBtn: "محاكاة تعارض الإصدار",
    proposalDone: (id: string) => `تم إنشاء اقتراح الذكاء الاصطناعي ${id} دون أي قرار بشري تلقائي.`,
    networkDone: "سيُرجع الطلب القادم خطأ شبكة تجريبياً.",
    conflictDone: (id: string) => `تم تحديث إصدار الملف ${id}.`,
    resetDone: "تمت إعادة تعيين البيانات التجريبية.",
    selectRequired: "يرجى اختيار ملف.",
    genericError: "حدث خطأ أثناء المحاكاة.",
  },
} as const;

const PANEL_STYLE = `
  :host { display: block; color: var(--uc04-color-text, #0F172A); font: 400 14px/1.5 "Noto Sans", "Noto Sans Arabic", sans-serif; }
  details { border: 1px solid var(--uc04-color-border, #E2E8F0); border-radius: 12px; background: var(--uc04-surface-card, #fff); }
  summary { cursor: pointer; font-weight: 600; padding: 12px 16px; }
  .content { display: grid; gap: 12px; padding: 0 16px 16px; }
  button, select { min-height: 40px; border: 1px solid var(--uc04-color-border-input, #64748B); border-radius: 8px; padding: 8px 12px; font: inherit; }
  button { background: #fff; cursor: pointer; text-align: start; }
  button:focus-visible, select:focus-visible { outline: 2px solid var(--uc04-color-primary, #1D4ED8); outline-offset: 2px; }
  .actions { display: grid; gap: 8px; }
  .conflict { display: grid; gap: 8px; }
  .confirm-row { display: flex; gap: 8px; flex-wrap: wrap; }
  .confirm-danger { color: #B91C1C; border-color: #B91C1C; font-weight: 600; }
  [role="status"] { min-height: 20px; margin: 0; font-size: 13px; color: var(--uc04-color-muted, #475569); }
`;

export function registerDemoPanel(): void {
  if (typeof customElements === "undefined" || customElements.get("uc04-demo-panel")) return;

  class Uc04DemoPanel extends HTMLElement {
    private confirmingReset = false;

    connectedCallback(): void {
      if (this.shadowRoot) return;
      const root = this.attachShadow({ mode: "open" });
      this.render(root);
    }

    private getLocale(): "fr" | "ar" {
      const lang = (this.getAttribute("lang") ?? document.documentElement.lang ?? "fr").toLowerCase();
      return lang.startsWith("ar") ? "ar" : "fr";
    }

    private render(root: ShadowRoot): void {
      const t = LABELS[this.getLocale()];
      root.innerHTML = `
        <style>${PANEL_STYLE}</style>
        <details>
          <summary>${t.title}</summary>
          <div class="content">
            <div class="actions">
              <button type="button" data-action="proposal">${t.proposal}</button>
              <button type="button" data-action="network">${t.network}</button>
              <div data-reset-zone>
                <button type="button" data-action="reset-request">${t.reset}</button>
              </div>
            </div>
            <label class="conflict">
              ${t.conflictLabel}
              <select aria-label="${t.conflictLabel}"></select>
              <button type="button" data-action="conflict">${t.conflictBtn}</button>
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

      const renderResetZone = () => {
        const zone = root.querySelector<HTMLElement>("[data-reset-zone]");
        if (!zone) return;
        const copy = LABELS[this.getLocale()];
        zone.innerHTML = this.confirmingReset
          ? `<div class="confirm-row">
              <button type="button" class="confirm-danger" data-action="reset-confirm">${copy.resetConfirm}</button>
              <button type="button" data-action="reset-cancel">${copy.resetCancel}</button>
            </div>`
          : `<button type="button" data-action="reset-request">${copy.reset}</button>`;
      };

      root.addEventListener("click", (event) => {
        const target = event.target;
        if (!(target instanceof HTMLElement)) return;
        const action = target.dataset.action;
        if (!action) return;
        const status = root.querySelector<HTMLElement>('[role="status"]');
        if (!status) throw new Error("La zone de retour du panneau de démonstration est introuvable.");
        const copy = LABELS[this.getLocale()];
        try {
          if (action === "proposal") {
            const proposalId = createDemonstrationProposal(selector.value || undefined);
            status.textContent = copy.proposalDone(proposalId);
          } else if (action === "network") {
            simulateNextNetworkError();
            status.textContent = copy.networkDone;
          } else if (action === "conflict") {
            if (!selector.value) throw new Error(copy.selectRequired);
            simulateVersionConflict(selector.value);
            status.textContent = copy.conflictDone(selector.value);
          } else if (action === "reset-request") {
            this.confirmingReset = true;
            renderResetZone();
          } else if (action === "reset-cancel") {
            this.confirmingReset = false;
            renderResetZone();
          } else if (action === "reset-confirm") {
            this.confirmingReset = false;
            renderResetZone();
            resetMockData();
            status.textContent = copy.resetDone;
          }
        } catch (error) {
          status.textContent = error instanceof Error ? error.message : copy.genericError;
        }
      });
    }
  }

  customElements.define("uc04-demo-panel", Uc04DemoPanel);
}
