export interface AcceptanceDecision {
  id: string;
  dossierId: string;
  propositionId: string;
  action: "valider" | "corriger" | "rejeter";
  date: string;
  annulationEvenementId: string | null;
}

export interface AcceptanceProposal {
  id: string;
  agentId: string;
  decisionProposee: string;
}

export interface AcceptanceDossier {
  id: string;
  type: string;
}

export interface AcceptanceFilters {
  dateDebut?: string;
  dateFin?: string;
  agentId?: string | null;
  type?: string | null;
}

export interface AcceptanceCounts {
  valideesSansModification: number;
  corrigees: number;
  rejetees: number;
  annuleesExclues: number;
  denominateur: number;
}

export interface AcceptanceByAgent extends Omit<AcceptanceCounts, "annuleesExclues"> {
  agentId: string;
  taux: number | null;
}

export interface AcceptanceResult {
  effectifs: AcceptanceCounts;
  taux: number | null;
  unite: "pourcent";
  etat: "disponible" | "aucune_donnee";
  parAgent: AcceptanceByAgent[];
}

function roundPercent(numerator: number, denominator: number): number | null {
  return denominator === 0
    ? null
    : Math.round((numerator / denominator) * 10000) / 100;
}

export function calculateAcceptance(
  decisions: AcceptanceDecision[],
  propositions: AcceptanceProposal[],
  dossiers: AcceptanceDossier[],
  filters: AcceptanceFilters = {},
): AcceptanceResult {
  const proposalById = new Map(propositions.map((item) => [item.id, item]));
  const dossierById = new Map(dossiers.map((item) => [item.id, item]));
  const filtered = decisions.filter((decision) => {
    const proposal = proposalById.get(decision.propositionId);
    const dossier = dossierById.get(decision.dossierId);
    if (!proposal || !dossier) return false;
    const decisionTime = Date.parse(decision.date);
    if (filters.dateDebut && decisionTime < Date.parse(filters.dateDebut)) return false;
    if (filters.dateFin && decisionTime >= Date.parse(filters.dateFin)) return false;
    if (filters.agentId && proposal.agentId !== filters.agentId) return false;
    if (filters.type && dossier.type !== filters.type) return false;
    return true;
  });

  const active = filtered.filter((decision) => decision.annulationEvenementId === null);
  const byAgent = new Map<string, AcceptanceDecision[]>();
  for (const decision of active) {
    const agentId = proposalById.get(decision.propositionId)!.agentId;
    const records = byAgent.get(agentId) ?? [];
    records.push(decision);
    byAgent.set(agentId, records);
  }

  const count = (records: AcceptanceDecision[]) => {
    const validated = records.filter((item) => item.action === "valider").length;
    const corrected = records.filter((item) => item.action === "corriger").length;
    const rejected = records.filter((item) => item.action === "rejeter").length;
    return {
      valideesSansModification: validated,
      corrigees: corrected,
      rejetees: rejected,
      denominateur: validated + corrected + rejected,
    };
  };

  const total = count(active);
  const taux = roundPercent(total.valideesSansModification, total.denominateur);
  const parAgent = [...byAgent.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([agentId, records]) => {
      const counts = count(records);
      return {
        agentId,
        ...counts,
        taux: roundPercent(counts.valideesSansModification, counts.denominateur),
      };
    });

  return {
    effectifs: {
      ...total,
      annuleesExclues: filtered.length - active.length,
    },
    taux,
    unite: "pourcent",
    etat: taux === null ? "aucune_donnee" : "disponible",
    parAgent,
  };
}
