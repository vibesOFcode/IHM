import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { calculateAcceptance } from "../src/domain/acceptance.ts";
import { hasPermission } from "../src/domain/permissions.ts";

const fixture = (name) => JSON.parse(
  readFileSync(new URL(`../../Backend/data/${name}.json`, import.meta.url), "utf8"),
);
const aiFixture = (name) => JSON.parse(
  readFileSync(new URL(`../../Backend/ai/${name}.json`, import.meta.url), "utf8"),
);

test("fixtures contain at least 25 connected dossiers and preserve cancellation history", () => {
  const dossiers = fixture("dossiers");
  const proposals = fixture("propositions");
  const decisions = fixture("decisions");
  const events = fixture("evenements");
  const pieces = fixture("pieces");
  const users = fixture("utilisateurs");
  const agents = fixture("agents");
  const rules = fixture("regles");
  const lots = fixture("lots");
  const escalades = fixture("escalades");
  const contestations = fixture("contestations");
  const justifications = aiFixture("justifications");
  const aiProposals = aiFixture("proposals");
  const ids = (items) => new Set(items.map((item) => item.id));

  assert.equal(dossiers.length, 25);
  assert.equal(agents.length, 2);
  assert.equal(users.length, 4);
  for (const collection of [dossiers, proposals, decisions, events, pieces, agents, rules, lots, escalades, contestations]) {
    assert.equal(ids(collection).size, collection.length, "IDs must be unique per collection");
  }
  assert.deepEqual(ids(aiProposals), ids(proposals));
  for (const dossier of dossiers) {
    assert.ok(!dossier.propositionId || ids(proposals).has(dossier.propositionId), dossier.id);
    for (const pieceId of dossier.pieceIds) {
      assert.equal(pieces.find((piece) => piece.id === pieceId)?.dossierId, dossier.id);
    }
    for (const decisionId of dossier.decisionIds) {
      assert.equal(decisions.find((decision) => decision.id === decisionId)?.dossierId, dossier.id);
    }
    const complete = !pieces.some(
      (piece) => dossier.pieceIds.includes(piece.id) && piece.obligatoire && piece.statut === "manquante",
    );
    assert.equal(dossier.complet, complete, `${dossier.id} completeness`);
  }
  for (const proposal of proposals) {
    assert.ok(dossiers.some((dossier) => dossier.id === proposal.dossierId));
    assert.ok(agents.some((agent) => agent.id === proposal.agentId));
    const justification = justifications.find((item) => item.id === proposal.justificationId);
    assert.ok(justification);
    for (const fact of justification.faits) {
      assert.ok(!fact.sourcePieceId || pieces.some((piece) => piece.id === fact.sourcePieceId));
    }
  }
  for (const decision of decisions) {
    assert.ok(dossiers.some((dossier) => dossier.id === decision.dossierId));
    assert.ok(proposals.some((proposal) => proposal.id === decision.propositionId));
    assert.ok(users.some((user) => user.id === decision.auteurId));
    assert.ok(events.some((event) => event.id === decision.evenementId));
    assert.ok(!decision.annulationEvenementId || events.some((event) => event.id === decision.annulationEvenementId));
    const proposal = proposals.find((item) => item.id === decision.propositionId);
    assert.ok(Date.parse(proposal.date) <= Date.parse(decision.date), `${decision.id} predates its proposal`);
    const decisionEvent = events.find((event) => event.id === decision.evenementId);
    assert.equal(decisionEvent.details.decisionId, decision.id);
    if (decision.annulationEvenementId) {
      const cancellation = events.find((event) => event.id === decision.annulationEvenementId);
      assert.ok(Date.parse(cancellation.dateAction) >= Date.parse(decision.date));
    }
  }
  for (const dossier of dossiers.filter((item) => item.statut === "traite" || item.statut === "conteste")) {
    const latestDecision = decisions.find((item) => item.id === dossier.decisionIds.at(-1));
    assert.ok(latestDecision, `${dossier.id} must retain its latest decision`);
    const expectedVersion = latestDecision.versionExaminee + (dossier.statut === "conteste" ? 2 : 1);
    assert.equal(dossier.version, expectedVersion, `${dossier.id} lifecycle version`);
  }
  for (const agent of agents) {
    for (const ruleId of agent.regleIds) assert.ok(rules.some((rule) => rule.id === ruleId));
  }
  const conflictingRules = rules.filter((rule) => rule.groupeConflit === "plafond-remboursement" && rule.active);
  assert.equal(conflictingRules.length, 2);
  assert.notEqual(conflictingRules[0].resultat, conflictingRules[1].resultat);
  for (const lot of lots) {
    for (const dossierId of lot.dossierIds) {
      const dossier = dossiers.find((item) => item.id === dossierId);
      assert.ok(dossier);
      assert.ok(Date.parse(lot.creeLe) >= Date.parse(dossier.creeLe), `${lot.id} predates ${dossierId}`);
    }
    for (const result of lot.resultats) {
      assert.ok(dossiers.some((dossier) => dossier.id === result.dossierId));
      assert.ok(!result.decisionId || decisions.some((decision) => decision.id === result.decisionId));
    }
  }
  for (const escalation of escalades) {
    assert.ok(dossiers.some((dossier) => dossier.id === escalation.dossierId));
    assert.ok(users.some((user) => user.id === escalation.expertId && user.expert));
    assert.ok(events.some((event) => event.id === escalation.evenementId));
  }
  for (const contestation of contestations) {
    assert.ok(decisions.some((decision) => decision.id === contestation.decisionId));
    assert.ok(dossiers.some((dossier) => dossier.id === contestation.dossierId));
    assert.ok(events.some((event) => event.details.contestationId === contestation.id));
  }
  assert.ok(decisions.some((decision) => decision.annulationEvenementId));
  assert.ok(dossiers.some((dossier) => dossier.statut === "conteste"));
  assert.ok(pieces.some((piece) => piece.statut === "manquante" && piece.obligatoire));
});

test("acceptance rate follows the contract and excludes annulled decisions", () => {
  const decisions = [
    { id: "d1", dossierId: "c1", propositionId: "p1", action: "valider", date: "2026-12-01T00:00:00Z", annulationEvenementId: null },
    { id: "d2", dossierId: "c2", propositionId: "p2", action: "corriger", date: "2026-12-02T00:00:00Z", annulationEvenementId: null },
    { id: "d3", dossierId: "c1", propositionId: "p1", action: "rejeter", date: "2026-12-03T00:00:00Z", annulationEvenementId: null },
    { id: "d4", dossierId: "c2", propositionId: "p2", action: "valider", date: "2026-12-04T00:00:00Z", annulationEvenementId: "evt-cancel" },
  ];
  const proposals = [
    { id: "p1", agentId: "agt-1", decisionProposee: "facture_acceptee" },
    { id: "p2", agentId: "agt-2", decisionProposee: "remboursement_accorde" },
  ];
  const dossiers = [
    { id: "c1", type: "facture" },
    { id: "c2", type: "remboursement" },
  ];

  const result = calculateAcceptance(decisions, proposals, dossiers);
  assert.deepEqual(result.effectifs, {
    valideesSansModification: 1,
    corrigees: 1,
    rejetees: 1,
    annuleesExclues: 1,
    denominateur: 3,
  });
  assert.equal(result.taux, 33.33);
  assert.equal(result.etat, "disponible");
});

test("acceptance is null when no decision qualifies", () => {
  const result = calculateAcceptance([], [], []);
  assert.equal(result.taux, null);
  assert.equal(result.etat, "aucune_donnee");
});

test("permissions enforce role and user perimeter independently", () => {
  const rights = fixture("droits");
  const users = fixture("utilisateurs");
  const state = { droits: rights };
  const salma = users.find((user) => user.id === "usr-salma");
  const noura = users.find((user) => user.id === "usr-noura");
  const amine = users.find((user) => user.id === "usr-amine");
  const leila = users.find((user) => user.id === "usr-leila");

  assert.equal(hasPermission(state, salma, "dossiers.lire", "remboursements"), true);
  assert.equal(hasPermission(state, salma, "dossiers.lire", "factures"), false);
  assert.equal(hasPermission(state, noura, "dossiers.lire", "factures"), true);
  assert.equal(hasPermission(state, amine, "decisions.creer", "remboursements"), false);
  assert.equal(hasPermission(state, leila, "decisions.creer", "remboursements"), false);
  assert.equal(hasPermission(state, leila, "dossiers.lire", "remboursements"), false);
  assert.equal(hasPermission(state, leila, "exports.creer"), true);
});

test("seeded acceptance indicator uses non-cancelled human decisions", () => {
  const result = calculateAcceptance(
    fixture("decisions"),
    fixture("propositions"),
    fixture("dossiers"),
  );
  assert.equal(result.effectifs.annuleesExclues, 1);
  assert.equal(result.effectifs.denominateur, 6);
  assert.equal(result.taux, 66.67);
});
