import type { Locale } from "./messages";

const AGENT_NAMES_AR: Record<string, string> = {
  "Agent remboursements A": "وكيل الاستردادات أ",
  "Agent factures B": "وكيل الفواتير ب",
};

const PIECE_NAMES_AR: Record<string, string> = {
  "Facture pharmacie": "فاتورة صيدلية",
  "Reçu de paiement": "وصل الأداء",
  "Facture fournisseur": "فاتورة المورد",
  "Courrier de contestation": "رسالة الاعتراض",
  "Formulaire de réclamation": "استمارة الشكاية",
  "Preuve de paiement": "إثبات الأداء",
  "Facture de soins": "فاتورة العلاج",
  "Facture équipement": "فاتورة التجهيزات",
  "Bon de commande": "سند الطلب",
  "Facture médicale": "فاتورة طبية",
  "Facture hospitalière": "فاتورة استشفائية",
};

const RULE_NAMES_AR: Record<string, string> = {
  "Plafond standard": "السقف القياسي",
  "Exception plafond renforcée": "استثناء السقف المشدد",
  "Facture concordante": "فاتورة مطابقة",
  "Écart détecté": "رصد فارق",
};

const FACT_DESC_AR: Record<string, string> = {
  "Montant demandé": "المبلغ المطلوب",
  "Paiement justifié": "الأداء مثبت",
  "Montant facture": "مبلغ الفاتورة",
  "Demande signée": "الطلب موقع",
  "Paiement": "الأداء",
  "Formulaire reçu": "الاستمارة مستلمة",
  "Reçu obligatoire": "الوصل الإلزامي",
  "Règles en conflit": "القواعد المتعارضة",
  "Demande": "الطلب",
  "Facture reçue": "الفاتورة مستلمة",
  "Commande reçue": "سند الطلب مستلم",
  "Facture vérifiée": "الفاتورة متحقق منها",
  "Paiement vérifié": "الأداء متحقق منه",
  "Commande": "سند الطلب",
  "Facture": "الفاتورة",
  "Reçu": "الوصل",
  "Formulaire": "الاستمارة",
  "Preuve": "الإثبات",
  "Facture initiale": "الفاتورة الأولية",
  "Courrier reçu": "المراسلة المستلمة",
  "Preuve de paiement": "إثبات الأداء",
};

const FACT_VAL_AR: Record<string, string> = {
  Oui: "نعم",
  Non: "لا",
  Confirmé: "مؤكد",
  Manquant: "ناقص",
  Documentée: "موثق",
  Présente: "متوفرة",
  Présent: "متوفر",
  Concordante: "مطابقة",
  Concordant: "مطابق",
  "Contestation jointe": "اعتراض مرفق",
  "Écart détecté": "فارق مرصود",
  Complet: "مكتمل",
  Complète: "مكتملة",
};

const JUSTIFICATIONS_AR: Record<string, string> = {
  "Le montant demandé correspond aux justificatifs et respecte le plafond de remboursement.":
    "المبلغ المطلوب يطابق الوثائق المثبتة ويحترم سقف الاسترداد المسموح به.",
  "Les montants de la facture et de la commande concordent.":
    "مبالغ الفاتورة وسند الطلب متطابقة.",
  "La réclamation est accompagnée du formulaire et de la preuve de paiement.":
    "الشكاية مرفقة بالاستمارة وإثبات الأداء.",
  "La réclamation est recevable, mais le reçu obligatoire manque.":
    "الشكاية مقبولة شكلاً، غير أن الوصل الإلزامي ناقص.",
  "Deux règles actives donnent des résultats opposés pour le même plafond ; une revue humaine est nécessaire.":
    "قاعدتان نشطتان تعطيان نتيجتين متعارضتين لنفس السقف؛ المراجعة البشرية ضرورية.",
  "Les éléments joints confirment la demande du client.":
    "العناصر المرفقة تؤكد طلب الزبون.",
  "Un écart est détecté entre la facture et le bon de commande.":
    "تم رصد فارق بين الفاتورة وسند الطلب.",
  "Les pièces justifient le remboursement demandé.":
    "الوثائق المرفقة تبرر الاسترداد المطلوب.",
  "Les totaux de la facture et de la commande sont identiques.":
    "إجمالي الفاتورة وسند الطلب متطابقان.",
  "Les pièces sont complètes ; le dossier est orienté vers l’expert en raison d’un cas complexe.":
    "الوثائق مكتملة؛ وُجّه الملف إلى الخبير نظراً لتعقيد الحالة.",
  "Le montant facturé concorde avec le bon de commande.":
    "المبلغ المفوتر يطابق سند الطلب.",
  "Le reçu obligatoire est absent ; la validation n’est pas possible en l’état.":
    "الوصل الإلزامي غائب؛ المصادقة غير ممكنة على الحالة الراهنة.",
  "La réclamation comporte les pièces justificatives attendues.":
    "تتضمن الشكاية الوثائق المثبتة المطلوبة.",
  "La facture correspond à la commande jointe.":
    "الفاتورة تطابق سند الطلب المرفق.",
  "Les dépenses sont justifiées par les pièces reçues.":
    "النفقات مبررة بالوثائق المستلمة.",
  "La décision est contestée par le client ; consulter la pièce de contestation et l’historique.":
    "القرار محل اعتراض من الزبون؛ يرجى الاطلاع على رسالة الاعتراض والسجل.",
  "Les éléments fournis ne démontrent pas le préjudice déclaré.":
    "العناصر المقدمة لا تثبت الضرر المصرح به.",
  "Le montant déclaré dépasse le plafond indicatif ; revue humaine requise.":
    "المبلغ المصرح به يتجاوز السقف الاسترشادي؛ المراجعة البشرية مطلوبة.",
  "Le total de la facture ne correspond pas à la commande.":
    "إجمالي الفاتورة لا يطابق سند الطلب.",
  "Le formulaire et les pièces concordent avec le récit du client.":
    "الاستمارة والوثائق متطابقة مع إفادة الزبون.",
  "Les pièces justificatives confirment l’éligibilité au remboursement.":
    "الوثائق المثبتة تؤكد الأهلية للاسترداد.",
  "Le fournisseur, la commande et le montant sont concordants.":
    "المورد وسند الطلب والمبلغ متطابقون.",
  "La demande de réclamation est complète et cohérente.":
    "طلب الشكاية مكتمل ومتناسق.",
  "Les montants et justificatifs concordent avec le plafond applicable.":
    "المبالغ والوثائق المثبتة متوافقة مع السقف المطبق.",
  "La facture est complète et correspond au bon de commande.":
    "الفاتورة مكتملة وتطابق سند الطلب.",
};

export function localizeAgentName(name: string, locale: Locale): string {
  return locale === "ar" ? AGENT_NAMES_AR[name] ?? name : name;
}

export function localizePieceName(name: string, locale: Locale): string {
  return locale === "ar" ? PIECE_NAMES_AR[name] ?? name : name;
}

export function localizeRuleName(name: string, locale: Locale): string {
  return locale === "ar" ? RULE_NAMES_AR[name] ?? name : name;
}

export function localizeFactDescription(desc: string, locale: Locale): string {
  return locale === "ar" ? FACT_DESC_AR[desc] ?? desc : desc;
}

export function localizeFactValue(val: string, locale: Locale): string {
  const moneyMatch = /^(\d+(?:\.\d+)?)\s+([A-Z]{3})$/.exec(val.trim());
  if (moneyMatch) {
    const amount = Number(moneyMatch[1]);
    const currency = moneyMatch[2];
    const tag = locale === "ar" ? "ar-MA-u-nu-latn" : "fr-FR";
    const formatted = new Intl.NumberFormat(tag, {
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
    return `${formatted} ${currency}`;
  }
  return locale === "ar" ? FACT_VAL_AR[val] ?? val : val;
}

export function localizeJustification(text: string, locale: Locale): string {
  return locale === "ar" ? JUSTIFICATIONS_AR[text] ?? text : text;
}
