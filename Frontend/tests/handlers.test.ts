import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setupServer, type SetupServerApi } from "msw/node";
import {
  createDemonstrationProposal,
  resetMockData,
  simulateNextNetworkError,
  simulateVersionConflict,
} from "../src/mocks/store";

// Minimal localStorage polyfill for Node/Vitest environment
function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

const BASE = "http://localhost";
let server: SetupServerApi;

async function api(
  path: string,
  options: {
    method?: string;
    userId?: string | null;
    idempotencyKey?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
) {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(options.headers ?? {}),
  };
  if (options.userId !== null) {
    headers["X-Utilisateur-Id"] = options.userId ?? "usr-salma";
  }
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(`${BASE}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const json = await response.json();
  return { status: response.status, data: json };
}

beforeAll(async () => {
  Object.defineProperty(globalThis, "localStorage", {
    value: createMemoryStorage(),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "location", {
    value: new URL(`${BASE}/`),
    configurable: true,
    writable: true,
  });
  const { handlers } = await import("../src/mocks/handlers");
  server = setupServer(...handlers);
  server.listen({ onUnhandledRequest: "error" });
});

beforeEach(() => {
  resetMockData();
});

afterEach(() => {
  server.resetHandlers();
});

afterAll(() => {
  server.close();
});

describe("UC04 Mock Backend — Vue Gestionnaire & Core Guarantees", () => {
  it("lets the auditor reconstruct a contestation without operational write or dossier access", async () => {
    const users = await api("/utilisateurs", { userId: "usr-leila" });
    expect(users.status).toBe(200);
    expect(users.data.items).toContainEqual(
      expect.objectContaining({ id: "usr-leila", role: "auditeur" }),
    );

    const contestations = await api("/contestations", { userId: "usr-leila" });
    expect(contestations.status).toBe(200);
    expect(contestations.data.total).toBe(2);
    const contested = contestations.data.items.find(
      (item: { id: string }) => item.id === "con-2026-0001",
    );
    expect(contested).toMatchObject({
      referenceDossier: "FAC-2026-0002",
      decisionId: "dec-4998",
      etat: "ouverte",
      decisionInitiale: {
        action: "valider",
        resultat: "facture_acceptee",
        auteurId: "usr-noura",
      },
      pieces: [
        {
          id: "piece-1002-reclamation",
          nom: "Courrier de contestation",
          statut: "disponible",
        },
      ],
    });

    const timeline = await api("/evenements?dossierId=dos-1002&pageSize=100", {
      userId: "usr-leila",
    });
    expect(timeline.status).toBe(200);
    expect(timeline.data.items.map((item: { id: string }) => item.id)).toEqual(
      expect.arrayContaining(["evt-0027", "evt-0036"]),
    );

    const dossier = await api("/dossiers/dos-1002", { userId: "usr-leila" });
    expect(dossier.status).toBe(403);
    const managerContestations = await api("/contestations", { userId: "usr-salma" });
    expect(managerContestations.status).toBe(403);
  });

  it("enforces authentication and role/scope boundaries", async () => {
    const noAuth = await api("/dossiers", { userId: null });
    expect(noAuth.status).toBe(401);
    expect(noAuth.data.erreur.code).toBe("IDENTITE_REQUISE");

    const adminQueue = await api("/dossiers", { userId: "usr-amine" });
    expect(adminQueue.status).toBe(403);
    expect(adminQueue.data.erreur.code).toBe("DROIT_REFUSE");

    // Admin attempting to decide with stale version must get 403 (not 409)
    const adminDecide = await api("/dossiers/dos-1001/decisions", {
      method: "POST",
      userId: "usr-amine",
      idempotencyKey: "k-admin-1",
      body: {
        versionExaminee: 999,
        propositionId: "prop-1001",
        action: "valider",
        resultat: "remboursement_accorde",
        motif: null,
      },
    });
    expect(adminDecide.status).toBe(403);
    expect(adminDecide.data.erreur.code).toBe("DROIT_REFUSE");

    // Salma cannot see factures; Noura sees all three perimeters
    const salmaList = await api("/dossiers?pageSize=50", { userId: "usr-salma" });
    expect(salmaList.status).toBe(200);
    expect(salmaList.data.items.every((d: { type: string }) => d.type !== "facture")).toBe(true);

    const nouraList = await api("/dossiers?pageSize=50", { userId: "usr-noura" });
    expect(nouraList.status).toBe(200);
    expect(nouraList.data.total).toBe(25);
  });

  it("supports G01 queue filtering, text search, empty params, creeLe sort, and enriched metadata", async () => {
    // Empty query params must not filter out items
    const withEmpty = await api("/dossiers?statut=&type=&q=&pageSize=50");
    expect(withEmpty.status).toBe(200);
    expect(withEmpty.data.total).toBeGreaterThan(10);

    // Search by justification text (not just reference)
    const textSearch = await api("/dossiers?q=plafond");
    expect(textSearch.status).toBe(200);
    expect(textSearch.data.items.some((d: { id: string }) => d.id === "dos-1001")).toBe(true);

    // sort=creeLe actually orders ascending by creeLe
    const asc = await api("/dossiers?sort=creeLe&pageSize=50");
    const desc = await api("/dossiers?sort=-creeLe&pageSize=50");
    expect(asc.status).toBe(200);
    expect(asc.data.items[0].creeLe <= asc.data.items.at(-1).creeLe).toBe(true);
    expect(desc.data.items[0].creeLe >= desc.data.items.at(-1).creeLe).toBe(true);
    expect(asc.data.items[0].id).not.toBe(desc.data.items[0].id);

    // Enriched fields present
    const first = asc.data.items.find((d: { id: string }) => d.id === "dos-1001");
    expect(first.montant).toEqual({ valeur: 1250.5, devise: "MAD" });
    expect(first.propositionCourante.agentNom).toBe("Agent remboursements A");
    expect(first.assigneNom).toBe("Salma El Idrissi");
  });

  it("returns G02 applied rules, agent metadata, missing pieces, and author names in detail", async () => {
    const complete = await api("/dossiers/dos-1001");
    expect(complete.status).toBe(200);
    expect(complete.data.complet).toBe(true);
    expect(complete.data.propositionCourante.agentNom).toBe("Agent remboursements A");
    expect(complete.data.propositionCourante.reglesAppliquees.length).toBeGreaterThan(0);

    const incomplete = await api("/dossiers/dos-1004");
    expect(incomplete.status).toBe(200);
    expect(incomplete.data.complet).toBe(false);
    expect(incomplete.data.motifsIneligibilite).toContain("PIECE_OBLIGATOIRE_MANQUANTE");
    expect(incomplete.data.pieces.some((p: { statut: string }) => p.statut === "manquante")).toBe(true);
  });

  it("supports G03 decisions, type validation, incomplete block, version conflict, and idempotency", async () => {
    // Incomplete dossier cannot be validated
    const blocked = await api("/dossiers/dos-1004/decisions", {
      method: "POST",
      idempotencyKey: "k-incomplete-1",
      body: {
        versionExaminee: 2,
        propositionId: "prop-1004",
        action: "valider",
        resultat: "complement_requis",
        motif: null,
      },
    });
    expect(blocked.status).toBe(422);

    // Incompatible result type for remboursement is rejected
    const wrongType = await api("/dossiers/dos-1001/decisions", {
      method: "POST",
      idempotencyKey: "k-wrong-type",
      body: {
        versionExaminee: 2,
        propositionId: "prop-1001",
        action: "rejeter",
        resultat: "facture_rejetee",
        motif: "Motif test",
      },
    });
    expect(wrongType.status).toBe(422);

    // Valid decision + idempotent replay + reuse conflict
    const payload = {
      versionExaminee: 2,
      propositionId: "prop-1001",
      action: "valider",
      resultat: "remboursement_accorde",
      motif: null,
    };
    const ok1 = await api("/dossiers/dos-1001/decisions", {
      method: "POST",
      idempotencyKey: "k-val-1001",
      body: payload,
    });
    expect(ok1.status).toBe(201);
    expect(ok1.data.dossier.statut).toBe("traite");
    expect(ok1.data.dossier.version).toBe(3);

    const replay = await api("/dossiers/dos-1001/decisions", {
      method: "POST",
      idempotencyKey: "k-val-1001",
      body: payload,
    });
    expect(replay.status).toBe(201);
    expect(replay.data.decision.id).toBe(ok1.data.decision.id);

    const reused = await api("/dossiers/dos-1001/decisions", {
      method: "POST",
      idempotencyKey: "k-val-1001",
      body: { ...payload, motif: "Autre corps" },
    });
    expect(reused.status).toBe(409);
    expect(reused.data.erreur.code).toBe("IDEMPOTENCY_KEY_REUSED");

    // Version conflict on dos-1003
    simulateVersionConflict("dos-1003");
    const stale = await api("/dossiers/dos-1003/decisions", {
      method: "POST",
      idempotencyKey: "k-stale-1003",
      body: {
        versionExaminee: 1,
        propositionId: "prop-1003",
        action: "valider",
        resultat: "reclamation_acceptee",
        motif: null,
      },
    });
    expect(stale.status).toBe(409);
    expect(stale.data.erreur.code).toBe("VERSION_OBSOLETE");
    expect(stale.data.erreur.details.versionActuelle).toBe(2);
  });

  it("supports G04 partial batches, cancellation preserving history, and GET /lots", async () => {
    const batch = await api("/lots", {
      method: "POST",
      idempotencyKey: "k-lot-1",
      body: {
        dossiers: [
          { dossierId: "dos-1003", versionExaminee: 1, propositionId: "prop-1003" },
          { dossierId: "dos-1004", versionExaminee: 2, propositionId: "prop-1004" },
        ],
      },
    });
    expect(batch.status).toBe(201);
    expect(batch.data.lot.resultats).toHaveLength(2);
    expect(batch.data.lot.resultats[0].statut).toBe("valide");
    expect(batch.data.lot.resultats[1].statut).toBe("exclu");
    expect(batch.data.lot.resultats[1].code).toBe("PIECE_OBLIGATOIRE_MANQUANTE");

    // Cancel the newly created decision from the batch
    const decisionId = batch.data.lot.resultats[0].decisionId;
    const cancel = await api(`/decisions/${decisionId}/annulation`, {
      method: "POST",
      idempotencyKey: "k-cancel-1",
      body: {
        versionDossierExaminee: 2,
        motif: "Nouveau justificatif reçu après validation groupée.",
      },
    });
    expect(cancel.status).toBe(200);
    expect(cancel.data.dossier.statut).toBe("en_attente");
    expect(cancel.data.dossier.version).toBe(3);
    expect(cancel.data.decisionInitiale.annulationEvenementId).toBe(cancel.data.evenement.id);

    // Gestionnaire can read dossier events and lot history
    const events = await api("/evenements?dossierId=dos-1003");
    expect(events.status).toBe(200);
    expect(events.data.items.some((e: { type: string }) => e.type === "decision_annulee")).toBe(true);

    const lots = await api("/lots");
    expect(lots.status).toBe(200);
    expect(lots.data.total).toBe(2);
  });

  it("supports G05 escalation creation, tracking, expert resolution, and reference endpoints", async () => {
    const users = await api("/utilisateurs");
    expect(users.status).toBe(200);
    expect(users.data.items.some((u: { id: string; expert: boolean }) => u.id === "usr-noura" && u.expert)).toBe(true);

    const agents = await api("/agents");
    expect(agents.status).toBe(200);
    expect(agents.data.items).toHaveLength(2);

    const esc = await api("/escalades", {
      method: "POST",
      idempotencyKey: "k-esc-1005",
      body: {
        dossierId: "dos-1005",
        versionExaminee: 1,
        expertId: "usr-noura",
        motif: "Conflit de règles de plafond à arbitrer.",
        pieceIds: ["piece-1005-facture"],
        objetEmail: "[Escalade UC04] Dossier REM-2026-0005 — Arbitrage plafond",
      },
    });
    expect(esc.status).toBe(201);
    expect(esc.data.dossier.statut).toBe("en_expertise");
    expect(esc.data.escalade.emailEnvoye.destinataireEmail).toBe("noura.benali@supervision-ia.ma");
    expect(esc.data.escalade.emailEnvoye.objet).toContain("Arbitrage plafond");
    expect(esc.data.escalade.emailEnvoye.piecesJointes).toHaveLength(1);

    // Non-expert Salma cannot decide an escalated dossier
    const salmaBlocked = await api("/dossiers/dos-1005/decisions", {
      method: "POST",
      userId: "usr-salma",
      idempotencyKey: "k-salma-esc-blocked",
      body: {
        versionExaminee: 2,
        propositionId: "prop-1005",
        action: "corriger",
        resultat: "remboursement_accorde",
        motif: "Tentative non-expert",
      },
    });
    expect(salmaBlocked.status).toBe(403);

    // Expert Noura resolves the escalation
    const nouraResolved = await api("/dossiers/dos-1005/decisions", {
      method: "POST",
      userId: "usr-noura",
      idempotencyKey: "k-noura-esc-resolve",
      body: {
        versionExaminee: 2,
        propositionId: "prop-1005",
        action: "corriger",
        resultat: "remboursement_accorde",
        motif: "Plafond validé après vérification experte.",
      },
    });
    expect(nouraResolved.status).toBe(201);
    expect(nouraResolved.data.dossier.statut).toBe("traite");

    const escList = await api("/escalades?dossierId=dos-1005", { userId: "usr-noura" });
    expect(escList.status).toBe(200);
    expect(escList.data.items[0].etatTraitement).toBe("traitee");
    expect(escList.data.items[0].expertNom).toBe("Noura Benali");
  });

  it("supports simulated network error recovery and demo proposal generation", async () => {
    simulateNextNetworkError();
    const err = await api("/dossiers");
    expect(err.status).toBe(503);
    expect(err.data.erreur.code).toBe("ERREUR_RESEAU_SIMULEE");

    // Subsequent call recovers cleanly
    const recovered = await api("/dossiers");
    expect(recovered.status).toBe(200);

    // Demo proposal increments version without creating a human decision
    const propId = createDemonstrationProposal("dos-1001");
    expect(propId).toMatch(/^prop-/);
    const detail = await api("/dossiers/dos-1001");
    expect(detail.data.version).toBe(3);
    expect(detail.data.propositionCourante.id).toBe(propId);
    expect(detail.data.decisions).toHaveLength(0);
  });
});
