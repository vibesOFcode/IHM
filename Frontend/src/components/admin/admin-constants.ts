import type { DossierType, UserRole } from "../../domain/types";
import type { Locale } from "../../i18n/messages";

export interface AdminTrialTestCase {
  dossierId: string;
  reference: string;
  type: DossierType;
  label: Record<Locale, string>;
}

/**
 * Dedicated fictional test cases for A02 rule/threshold trials.
 * Admin never calls GET /dossiers (which remains 403 DROIT_REFUSE).
 */
export const ADMIN_TRIAL_TEST_CASES: readonly AdminTrialTestCase[] = [
  {
    dossierId: "dos-1001",
    reference: "REM-2026-0001",
    type: "remboursement",
    label: {
      fr: "Remboursement standard complet",
      ar: "استرداد قياسي مكتمل",
    },
  },
  {
    dossierId: "dos-1012",
    reference: "REM-2026-0012",
    type: "remboursement",
    label: {
      fr: "Remboursement avec pièce manquante",
      ar: "استرداد بوثيقة ناقصة",
    },
  },
  {
    dossierId: "dos-1005",
    reference: "REM-2026-0005",
    type: "remboursement",
    label: {
      fr: "Remboursement sous plafond / conflit",
      ar: "استرداد ضمن السقف / تعارض قواعد",
    },
  },
  {
    dossierId: "dos-1009",
    reference: "FAC-2026-0009",
    type: "facture",
    label: {
      fr: "Facture concordante",
      ar: "فاتورة مطابقة",
    },
  },
  {
    dossierId: "dos-1007",
    reference: "FAC-2026-0007",
    type: "facture",
    label: {
      fr: "Facture en écart",
      ar: "فاتورة بها فارق",
    },
  },
  {
    dossierId: "dos-1003",
    reference: "REC-2026-0003",
    type: "reclamation",
    label: {
      fr: "Réclamation standard",
      ar: "شكاية قياسية",
    },
  },
];

/** The 4 condition patterns recognized by the simulated rule evaluator (agent-config.ts). */
export const GUIDED_RULE_CONDITIONS: readonly { value: string; label: Record<Locale, string> }[] = [
  {
    value: "montant <= plafond",
    label: {
      fr: "Montant inférieur ou égal au plafond autorisé",
      ar: "المبلغ أقل من السقف المسموح به أو يساويه",
    },
  },
  {
    value: "montant_facture == montant_commande",
    label: {
      fr: "Montant facturé identique au bon de commande",
      ar: "مبلغ الفاتورة مطابق لسند الطلب",
    },
  },
  {
    value: "montant_facture != montant_commande",
    label: {
      fr: "Écart entre la facture et le bon de commande",
      ar: "فارق بين مبلغ الفاتورة وسند الطلب",
    },
  },
  {
    value: "reclamation_complete",
    label: {
      fr: "Réclamation complète (mot-clé « reclamation »)",
      ar: "شكاية مكتملة (يتضمن « reclamation »)",
    },
  },
];

export const GUIDED_RULE_EXCEPTIONS: readonly string[] = [
  "piece_facture_absente",
  "fournisseur_non_reference",
];

export interface PermissionGroup {
  id: string;
  label: Record<Locale, string>;
  permissions: readonly string[];
}

export const PERMISSION_GROUPS: readonly PermissionGroup[] = [
  {
    id: "dossiers",
    label: { fr: "Dossiers et décisions", ar: "الملفات والقرارات" },
    permissions: ["dossiers.lire", "decisions.creer", "decisions.annuler"],
  },
  {
    id: "workflow",
    label: { fr: "Lots et escalades", ar: "الدفعات والإحالات" },
    permissions: ["lots.creer", "escalades.creer", "escalades.lire"],
  },
  {
    id: "agents",
    label: { fr: "Configuration des agents", ar: "إعدادات الوكلاء" },
    permissions: [
      "configuration.lire",
      "configuration.modifier",
      "agents.essayer",
      "agents.suspendre",
      "agents.reprendre",
    ],
  },
  {
    id: "governance",
    label: { fr: "Droits et indicateurs", ar: "الصلاحيات والمؤشرات" },
    permissions: ["droits.lire", "droits.modifier", "indicateurs.acceptation.lire"],
  },
  {
    id: "audit",
    label: { fr: "Journal, contestations et export", ar: "السجل والاعتراضات والتصدير" },
    permissions: ["evenements.lire", "contestations.lire", "exports.creer"],
  },
];

/** Mirrors validateRightsMatrix() in mocks/handlers.ts (evenements.lire is allowed for admin on dossierId === null). */
export const STRUCTURALLY_FORBIDDEN_BY_ROLE: Record<UserRole, ReadonlySet<string>> = {
  gestionnaire: new Set([
    "configuration.lire",
    "configuration.modifier",
    "agents.essayer",
    "agents.suspendre",
    "agents.reprendre",
    "droits.lire",
    "droits.modifier",
    "indicateurs.acceptation.lire",
    "contestations.lire",
    "exports.creer",
  ]),
  administrateur: new Set([
    "dossiers.lire",
    "decisions.creer",
    "decisions.annuler",
    "lots.creer",
    "escalades.creer",
    "escalades.lire",
    "contestations.lire",
    "exports.creer",
  ]),
  auditeur: new Set([
    "dossiers.lire",
    "decisions.creer",
    "decisions.annuler",
    "lots.creer",
    "escalades.creer",
    "escalades.lire",
    "configuration.lire",
    "configuration.modifier",
    "agents.essayer",
    "agents.suspendre",
    "agents.reprendre",
    "droits.lire",
    "droits.modifier",
    "indicateurs.acceptation.lire",
  ]),
};

export const STRUCTURALLY_REQUIRED_BY_ROLE: Record<UserRole, ReadonlySet<string>> = {
  gestionnaire: new Set(),
  administrateur: new Set(["droits.lire", "droits.modifier"]),
  auditeur: new Set(),
};

export const ALL_SCOPES: readonly string[] = [
  "remboursements",
  "factures",
  "reclamations",
  "*",
];

export const ADMIN_EVENT_TYPES: readonly string[] = [
  "configuration_agent_modifiee",
  "configuration_agent_testee",
  "agent_suspendu",
  "agent_repris",
  "droits_modifies",
];

export const ACCEPTANCE_PERIOD_PRESETS: readonly {
  id: "all" | "dec" | "dec25" | "empty";
  dateDebut: string;
  dateFin: string;
}[] = [
  { id: "all", dateDebut: "", dateFin: "" },
  { id: "dec", dateDebut: "2026-12-01T00:00:00Z", dateFin: "2027-01-01T00:00:00Z" },
  { id: "dec25", dateDebut: "2026-12-25T00:00:00Z", dateFin: "2026-12-26T00:00:00Z" },
  { id: "empty", dateDebut: "2026-01-01T00:00:00Z", dateFin: "2026-02-01T00:00:00Z" },
];
