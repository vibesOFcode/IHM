import agents from "../../../../Backend/data/agents.json";
import contestations from "../../../../Backend/data/contestations.json";
import decisions from "../../../../Backend/data/decisions.json";
import dossiers from "../../../../Backend/data/dossiers.json";
import rights from "../../../../Backend/data/droits.json";
import escalades from "../../../../Backend/data/escalades.json";
import events from "../../../../Backend/data/evenements.json";
import lots from "../../../../Backend/data/lots.json";
import pieces from "../../../../Backend/data/pieces.json";
import propositions from "../../../../Backend/data/propositions.json";
import rules from "../../../../Backend/data/regles.json";
import users from "../../../../Backend/data/utilisateurs.json";
import justifications from "../../../../Backend/ai/justifications.json";
import aiProposalTemplates from "../../../../Backend/ai/proposals.json";
import type { MockState } from "../../domain/types";

export function createInitialState(): MockState {
  return structuredClone({
    dossiers,
    utilisateurs: users,
    agents,
    regles: rules,
    droits: rights,
    pieces,
    propositions,
    aiProposalTemplates,
    justifications,
    decisions,
    lots,
    escalades,
    evenements: events,
    contestations,
    essais: [],
    idempotency: [],
    demo: { nextNetworkError: false },
  }) as MockState;
}
