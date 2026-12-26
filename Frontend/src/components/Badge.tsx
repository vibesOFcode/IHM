import {
  Activity,
  AlertOctagon,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  PauseCircle,
  PenLine,
  Sparkles,
  UserCheck,
  XCircle,
} from "lucide-react";
import { useI18n } from "../i18n/context";
import type { BusinessResult, DecisionAction, DossierStatus } from "../domain/types";

export function DossierStatusBadge({ status }: { status: DossierStatus }) {
  const { t } = useI18n();
  const config = {
    en_attente: { Icon: Clock, cls: "v-tag--pending" },
    en_expertise: { Icon: ArrowUpRight, cls: "v-tag--expert" },
    traite: { Icon: CheckCircle2, cls: "v-tag--treated" },
    conteste: { Icon: AlertOctagon, cls: "v-tag--contested" },
  }[status];
  const { Icon, cls } = config;
  return (
    <span className={`v-tag ${cls}`}>
      <Icon size={13} aria-hidden="true" />
      <span>{t.status[status]}</span>
    </span>
  );
}

/**
 * AI proposals ALWAYS carry the violet AI treatment + Sparkles icon, even when
 * the AI recommends a refusal — so a user never confuses an AI suggestion with
 * a human decision or a dossier status (Critère 02: Signifiance des codes).
 */
export function AiProposalBadge({
  result,
  prefix = false,
}: {
  result: BusinessResult;
  prefix?: boolean;
}) {
  const { t, locale } = useI18n();
  const aiPrefix = locale === "ar" ? "مقترح ذ.ا :" : "Proposition IA :";
  return (
    <span className="v-tag v-tag--ai">
      <Sparkles size={13} aria-hidden="true" />
      <span>
        {prefix ? `${aiPrefix} ` : ""}
        {t.result[result]}
      </span>
    </span>
  );
}

/**
 * Human decisions ALWAYS carry a person/action icon and attribute the action
 * to a named human operator — visually and verbally distinct from AI violet.
 */
export function HumanDecisionBadge({
  action,
  authorName,
  cancelled = false,
}: {
  action: DecisionAction;
  authorName: string;
  cancelled?: boolean;
}) {
  const { t } = useI18n();
  const config = {
    valider: { Icon: UserCheck, cls: "v-tag--human" },
    corriger: { Icon: PenLine, cls: "v-tag--human-edit" },
    rejeter: { Icon: XCircle, cls: "v-tag--danger" },
  }[action];
  const { Icon, cls } = config;
  return (
    <span className={`v-tag ${cancelled ? "v-tag--muted-strike" : cls}`}>
      <Icon size={13} aria-hidden="true" />
      <span>
        {t.actionPast[action]} {t.detail.decidedBy(authorName)}
      </span>
    </span>
  );
}

export function AgentStatusBadge({ etat }: { etat: "actif" | "suspendu" }) {
  const { locale } = useI18n();
  const isSuspended = etat === "suspendu";
  const label = isSuspended
    ? locale === "ar"
      ? "وكيل موقوف"
      : "Agent suspendu"
    : locale === "ar"
      ? "وكيل نشط"
      : "Agent actif";
  const Icon = isSuspended ? PauseCircle : Activity;
  return (
    <span className={`v-tag ${isSuspended ? "v-tag--warn" : "v-tag--neutral"}`}>
      <Icon size={12} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
