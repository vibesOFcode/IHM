import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { MESSAGES, type Locale, type Messages } from "./messages";
import type { Money } from "../api/types";

const STORAGE_KEY = "uc04.locale";

interface I18nContextValue {
  locale: Locale;
  dir: "ltr" | "rtl";
  t: Messages;
  setLocale: (next: Locale) => void;
  formatDate: (iso: string, includeTime?: boolean) => string;
  formatMoney: (money: Money | null | undefined) => string;
  formatRuleCondition: (condition: string) => string;
  formatRuleException: (exception: string | null) => string | null;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const CONDITION_LABELS: Record<Locale, Record<string, string>> = {
  fr: {
    "montant <= plafond": "Montant inférieur ou égal au plafond autorisé",
    "montant > plafond": "Montant supérieur au plafond autorisé",
    "montant_facture == montant_commande": "Montant facturé identique au bon de commande",
    "montant_facture != montant_commande": "Écart entre la facture et le bon de commande",
  },
  ar: {
    "montant <= plafond": "المبلغ أقل من السقف المسموح به أو يساويه",
    "montant > plafond": "المبلغ يتجاوز السقف المسموح به",
    "montant_facture == montant_commande": "مبلغ الفاتورة مطابق لسند الطلب",
    "montant_facture != montant_commande": "فارق بين مبلغ الفاتورة وسند الطلب",
  },
};

const EXCEPTION_LABELS: Record<Locale, Record<string, string>> = {
  fr: {
    piece_facture_absente: "Sauf si la facture justificative est absente",
    fournisseur_non_reference: "Sauf si le fournisseur n’est pas référencé",
  },
  ar: {
    piece_facture_absente: "باستثناء حالة غياب الفاتورة المثبتة",
    fournisseur_non_reference: "باستثناء إذا كان المورد غير مسجل",
  },
};

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    if (typeof localStorage === "undefined") return "fr";
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "ar" ? "ar" : "fr";
  });

  const dir: "ltr" | "rtl" = locale === "ar" ? "rtl" : "ltr";

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
    const demoPanel = document.querySelector("uc04-demo-panel");
    if (demoPanel) {
      demoPanel.setAttribute("lang", locale);
    }
    try {
      localStorage.setItem(STORAGE_KEY, locale);
    } catch {
      // Ignore storage write errors
    }
  }, [locale, dir]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
  }, []);

  const formatDate = useCallback(
    (iso: string, includeTime = true) => {
      const parsed = Date.parse(iso);
      if (!Number.isFinite(parsed)) return iso;
      const tag = locale === "ar" ? "ar-MA-u-nu-latn" : "fr-FR";
      return new Intl.DateTimeFormat(tag, {
        day: "2-digit",
        month: "short",
        year: "numeric",
        ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}),
      }).format(new Date(parsed));
    },
    [locale],
  );

  const formatMoney = useCallback(
    (money: Money | null | undefined) => {
      if (!money) return "—";
      const tag = locale === "ar" ? "ar-MA-u-nu-latn" : "fr-FR";
      const formattedNumber = new Intl.NumberFormat(tag, {
        minimumFractionDigits: Number.isInteger(money.valeur) ? 0 : 2,
        maximumFractionDigits: 2,
      }).format(money.valeur);
      return `${formattedNumber} ${money.devise}`;
    },
    [locale],
  );

  const formatRuleCondition = useCallback(
    (condition: string) => {
      const trimmed = condition.trim();
      return CONDITION_LABELS[locale][trimmed] ?? trimmed;
    },
    [locale],
  );

  const formatRuleException = useCallback(
    (exception: string | null) => {
      if (!exception) return null;
      return EXCEPTION_LABELS[locale][exception] ?? exception;
    },
    [locale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      dir,
      t: MESSAGES[locale],
      setLocale,
      formatDate,
      formatMoney,
      formatRuleCondition,
      formatRuleException,
    }),
    [locale, dir, setLocale, formatDate, formatMoney, formatRuleCondition, formatRuleException],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used within I18nProvider");
  return ctx;
}
