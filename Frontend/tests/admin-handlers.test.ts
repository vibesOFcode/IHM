import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { setupServer, type SetupServerApi } from "msw/node";
import { createDemonstrationProposal, resetMockData } from "../src/mocks/store";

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
  } = {},
) {
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options.userId !== null) {
    headers["X-Utilisateur-Id"] = options.userId ?? "usr-amine";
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

describe("UC04 Mock Backend — Vue Administrateur (A01–A05 & filtrage dossierId === null)", () => {
  it("keeps GET /dossiers, GET /exports and GET /contestations forbidden (403) for administrateur", async () => {
    const dossiers = await api("/dossiers", { userId: "usr-amine" });
    expect(dossiers.status).toBe(403);
    expect(dossiers.data.erreur.code).toBe("DROIT_REFUSE");

    const dossierDetail = await api("/dossiers/dos-1001", { userId: "usr-amine" });
    expect(dossierDetail.status).toBe(403);
    expect(dossierDetail.data.erreur.code).toBe("DROIT_REFUSE");

    const exportsRes = await api("/exports?format=csv", { userId: "usr-amine" });
    expect(exportsRes.status).toBe(403);
    expect(exportsRes.data.erreur.code).toBe("DROIT_REFUSE");

    const contestations = await api("/contestations", { userId: "usr-amine" });
    expect(contestations.status).toBe(403);
    expect(contestations.data.erreur.code).toBe("DROIT_REFUSE");
  });

  it("returns only admin event types with dossierId === null on GET /evenements for administrateur (never lot events)", async () => {
    const adminEvents = await api("/evenements?pageSize=100", { userId: "usr-amine" });
    expect(adminEvents.status).toBe(200);
    expect(adminEvents.data.total).toBe(0);
    expect(adminEvents.data.items).toEqual([]);
    expect(
      adminEvents.data.items.some(
        (evt: { type: string }) => evt.type === "lot_traite" || evt.type === "lot_partiel_traite",
      ),
    ).toBe(false);

    // Explicitly filtering by lot_partiel_traite or dossierId must return zero events for administrateur
    const filteredByLot = await api("/evenements?type=lot_partiel_traite", { userId: "usr-amine" });
    expect(filteredByLot.status).toBe(200);
    expect(filteredByLot.data.total).toBe(0);
    expect(filteredByLot.data.items).toEqual([]);

    const filteredByDossier = await api("/evenements?dossierId=dos-1001", { userId: "usr-amine" });
    expect(filteredByDossier.status).toBe(200);
    expect(filteredByDossier.data.total).toBe(0);
    expect(filteredByDossier.data.items).toEqual([]);
  });

  it("enforces A01/A02 threshold bounds, mandatory essaiId, conflict detection, and version preservation", async () => {
    const configRes = await api("/agents/agt-remb-01/configuration");
    expect(configRes.status).toBe(200);
    const agent = configRes.data.agent;
    expect(agent.versionConfiguration).toBe(3);

    // Threshold out of bounds is rejected (422)
    const outOfRange = await api("/agents/agt-remb-01/essai", {
      method: "POST",
      body: {
        versionConfigurationAttendue: 3,
        configurationCandidate: {
          seuils: [{ id: "seuil-revue", valeur: 150, unite: "pourcent" }],
          regles: [],
        },
        dossierIds: ["dos-1001"],
      },
    });
    expect(outOfRange.status).toBe(422);
    expect(outOfRange.data.erreur.code).toBe("VALIDATION_ECHOUEE");

    // Threshold-only update without essaiId still requires essaiId (422 ESSAI_REQUIS)
    const missingTrial = await api("/agents/agt-remb-01/configuration", {
      method: "PUT",
      body: {
        versionAttendue: 3,
        seuils: [{ id: "seuil-revue", valeur: 80, unite: "pourcent" }],
        regles: [],
      },
    });
    expect(missingTrial.status).toBe(422);

    // Trial on current agt-remb-01 detects active rule conflict (activable: false)
    const conflictTrial = await api("/agents/agt-remb-01/essai", {
      method: "POST",
      body: {
        versionConfigurationAttendue: 3,
        configurationCandidate: {
          seuils: [{ id: "seuil-revue", valeur: 80, unite: "pourcent" }],
          regles: [],
        },
        dossierIds: ["dos-1001", "dos-1005"],
      },
    });
    expect(conflictTrial.status).toBe(200);
    expect(conflictTrial.data.essai.activable).toBe(false);
    expect(conflictTrial.data.essai.conflits).toHaveLength(1);

    const blockedPublish = await api("/agents/agt-remb-01/configuration", {
      method: "PUT",
      body: {
        versionAttendue: 3,
        seuils: [{ id: "seuil-revue", valeur: 80, unite: "pourcent" }],
        regles: [],
        essaiId: conflictTrial.data.essai.id,
      },
    });
    expect(blockedPublish.status).toBe(409);
    expect(blockedPublish.data.erreur.code).toBe("CONFLIT_REGLES");

    // Deactivating conflicting rule (without deletion) makes trial activable
    const exceptionRule = agent.regles.find(
      (r: { id: string }) => r.id === "regle-plafond-exception",
    );
    const updatedRules = [
      {
        id: exceptionRule.id,
        nom: exceptionRule.nom,
        condition: exceptionRule.condition,
        resultat: exceptionRule.resultat,
        exception: exceptionRule.exception,
        active: false,
      },
    ];
    const cleanTrial = await api("/agents/agt-remb-01/essai", {
      method: "POST",
      body: {
        versionConfigurationAttendue: 3,
        configurationCandidate: {
          seuils: [{ id: "seuil-revue", valeur: 80, unite: "pourcent" }],
          regles: updatedRules,
        },
        dossierIds: ["dos-1001", "dos-1005"],
      },
    });
    expect(cleanTrial.status).toBe(200);
    expect(cleanTrial.data.essai.activable).toBe(true);
    expect(cleanTrial.data.essai.conflits).toEqual([]);

    const published = await api("/agents/agt-remb-01/configuration", {
      method: "PUT",
      body: {
        versionAttendue: 3,
        seuils: [{ id: "seuil-revue", valeur: 80, unite: "pourcent" }],
        regles: updatedRules,
        essaiId: cleanTrial.data.essai.id,
      },
    });
    expect(published.status).toBe(200);
    expect(published.data.agent.versionConfiguration).toBe(4);
    expect(published.data.evenement.type).toBe("configuration_agent_modifiee");
    expect(published.data.evenement.dossierId).toBeNull();

    // Existing proposal keeps versionRegles: 3 when read by Salma
    const dossier = await api("/dossiers/dos-1001", { userId: "usr-salma" });
    expect(dossier.status).toBe(200);
    expect(dossier.data.propositionCourante.versionRegles).toBe(3);

    // Stale version fails with 409 VERSION_OBSOLETE
    const stale = await api("/agents/agt-remb-01/configuration", {
      method: "PUT",
      body: {
        versionAttendue: 3,
        seuils: [{ id: "seuil-revue", valeur: 75, unite: "pourcent" }],
        regles: updatedRules,
        essaiId: cleanTrial.data.essai.id,
      },
    });
    expect(stale.status).toBe(409);
    expect(stale.data.erreur.code).toBe("VERSION_OBSOLETE");

    // Admin sees trial & config events in GET /evenements (all dossierId === null)
    const adminEvents = await api("/evenements?pageSize=100", { userId: "usr-amine" });
    expect(
      adminEvents.data.items.some((e: { type: string }) => e.type === "configuration_agent_testee"),
    ).toBe(true);
    expect(
      adminEvents.data.items.some((e: { type: string }) => e.type === "configuration_agent_modifiee"),
    ).toBe(true);
    expect(
      adminEvents.data.items.every((e: { dossierId: string | null }) => e.dossierId === null),
    ).toBe(true);
  });

  it("supports A03 rights matrix updates with evenements.lire and blocks structural violations", async () => {
    const initial = await api("/droits");
    expect(initial.status).toBe(200);
    expect(initial.data.version).toBe(1);
    expect(initial.data.profils.administrateur.permissions).toContain("evenements.lire");

    for (const requiredPermission of ["droits.lire", "droits.modifier"]) {
      const missingAdminRight = await api("/droits", {
        method: "PUT",
        body: {
          versionAttendue: 1,
          profils: {
            ...initial.data.profils,
            administrateur: {
              ...initial.data.profils.administrateur,
              permissions: initial.data.profils.administrateur.permissions.filter(
                (permission: string) => permission !== requiredPermission,
              ),
            },
          },
        },
      });
      expect(missingAdminRight.status).toBe(422);
      expect(missingAdminRight.data.erreur.code).toBe("REGLE_STRUCTURELLE_VIOLEE");
    }

    // Structural violation: granting decisions.creer to administrateur is rejected (422)
    const violation = await api("/droits", {
      method: "PUT",
      body: {
        versionAttendue: 1,
        profils: {
          ...initial.data.profils,
          administrateur: {
            ...initial.data.profils.administrateur,
            permissions: [...initial.data.profils.administrateur.permissions, "decisions.creer"],
          },
        },
      },
    });
    expect(violation.status).toBe(422);
    expect(violation.data.erreur.code).toBe("REGLE_STRUCTURELLE_VIOLEE");

    // Structural violation: granting configuration.modifier to auditeur is rejected (422)
    const auditViolation = await api("/droits", {
      method: "PUT",
      body: {
        versionAttendue: 1,
        profils: {
          ...initial.data.profils,
          auditeur: {
            ...initial.data.profils.auditeur,
            permissions: [...initial.data.profils.auditeur.permissions, "configuration.modifier"],
          },
        },
      },
    });
    expect(auditViolation.status).toBe(422);
    expect(auditViolation.data.erreur.code).toBe("REGLE_STRUCTURELLE_VIOLEE");

    // Valid update keeping evenements.lire on administrateur succeeds
    const updated = await api("/droits", {
      method: "PUT",
      body: {
        versionAttendue: 1,
        profils: {
          ...initial.data.profils,
          gestionnaire: {
            ...initial.data.profils.gestionnaire,
            permissions: initial.data.profils.gestionnaire.permissions.filter(
              (p: string) => p !== "lots.creer",
            ),
          },
        },
      },
    });
    expect(updated.status).toBe(200);
    expect(updated.data.version).toBe(2);
    expect(updated.data.evenementId).toMatch(/^evt-/);

    // Stale version fails with 409 VERSION_OBSOLETE
    const stale = await api("/droits", {
      method: "PUT",
      body: { versionAttendue: 1, profils: updated.data.profils },
    });
    expect(stale.status).toBe(409);
    expect(stale.data.erreur.code).toBe("VERSION_OBSOLETE");

    // Rights change event is visible to admin via GET /evenements
    const adminEvents = await api("/evenements?type=droits_modifies", { userId: "usr-amine" });
    expect(adminEvents.status).toBe(200);
    expect(adminEvents.data.total).toBe(1);
    expect(adminEvents.data.items[0].dossierId).toBeNull();
  });

  it("distinguishes 0% from aucune_donnee on A04 GET /indicateurs/acceptation", async () => {
    const globalRes = await api("/indicateurs/acceptation");
    expect(globalRes.status).toBe(200);
    expect(globalRes.data.etat).toBe("disponible");
    expect(globalRes.data.taux).toBe(66.67);
    expect(globalRes.data.effectifs).toEqual({
      valideesSansModification: 4,
      corrigees: 1,
      rejetees: 1,
      annuleesExclues: 1,
      denominateur: 6,
    });

    const factAgent = await api("/indicateurs/acceptation?agentId=agt-fact-02");
    expect(factAgent.status).toBe(200);
    expect(factAgent.data.taux).toBe(80);
    expect(factAgent.data.etat).toBe("disponible");

    // agt-remb-01 has 1 active corrected decision => real 0% (NOT null)
    const rembAgent = await api("/indicateurs/acceptation?agentId=agt-remb-01");
    expect(rembAgent.status).toBe(200);
    expect(rembAgent.data.taux).toBe(0);
    expect(rembAgent.data.etat).toBe("disponible");
    expect(rembAgent.data.effectifs.denominateur).toBe(1);

    // Empty period => taux: null and etat: "aucune_donnee" (NOT 0%)
    const empty = await api(
      "/indicateurs/acceptation?dateDebut=2026-01-01T00:00:00Z&dateFin=2026-02-01T00:00:00Z",
    );
    expect(empty.status).toBe(200);
    expect(empty.data.taux).toBeNull();
    expect(empty.data.etat).toBe("aucune_donnee");
    expect(empty.data.effectifs.denominateur).toBe(0);
  });

  it("supports A05 suspension and resume with idempotency, preserving existing dossiers", async () => {
    const suspended = await api("/agents/agt-remb-01/suspension", {
      method: "POST",
      idempotencyKey: "k-susp-1",
      body: {
        versionEtatAttendue: 1,
        motif: "Vérification des règles de plafond.",
      },
    });
    expect(suspended.status).toBe(200);
    expect(suspended.data.agent.etat).toBe("suspendu");
    expect(suspended.data.agent.versionEtat).toBe(2);
    expect(suspended.data.evenement.type).toBe("agent_suspendu");
    expect(suspended.data.evenement.dossierId).toBeNull();

    // Idempotent replay returns identical event
    const replay = await api("/agents/agt-remb-01/suspension", {
      method: "POST",
      idempotencyKey: "k-susp-1",
      body: {
        versionEtatAttendue: 1,
        motif: "Vérification des règles de plafond.",
      },
    });
    expect(replay.status).toBe(200);
    expect(replay.data.evenement.id).toBe(suspended.data.evenement.id);

    // Suspended agent cannot emit new demo proposals
    expect(() => createDemonstrationProposal("dos-1001")).toThrow();

    // Existing dossier remains readable by Salma
    const existing = await api("/dossiers/dos-1001", { userId: "usr-salma" });
    expect(existing.status).toBe(200);
    expect(existing.data.propositionCourante.agentEtat).toBe("suspendu");

    // Resume agent as a separate traced action
    const resumed = await api("/agents/agt-remb-01/reprise", {
      method: "POST",
      idempotencyKey: "k-rep-1",
      body: {
        versionEtatAttendue: 2,
        motif: "Contrôle terminé, reprise autorisée.",
      },
    });
    expect(resumed.status).toBe(200);
    expect(resumed.data.agent.etat).toBe("actif");
    expect(resumed.data.agent.versionEtat).toBe(3);
    expect(resumed.data.evenement.type).toBe("agent_repris");

    // Both suspension and resume events are visible to admin via GET /evenements
    const adminEvents = await api("/evenements?pageSize=100", { userId: "usr-amine" });
    expect(
      adminEvents.data.items.some((e: { type: string }) => e.type === "agent_suspendu"),
    ).toBe(true);
    expect(
      adminEvents.data.items.some((e: { type: string }) => e.type === "agent_repris"),
    ).toBe(true);
  });
});
