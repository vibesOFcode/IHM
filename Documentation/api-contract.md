# Contrat API — UC04 Supervision d’agents IA métier

## 1. Objet et périmètre

Ce document définit l’API simulée partagée par les vues Gestionnaire, Administrateur et Auditeur. Les routes sont synchrones, sous la forme JSON, et décrivent un système de démonstration : les utilisateurs et les données sont fictifs, mais les contrôles de droits, de versions et de traçabilité restent appliqués.

Les chemins ci-dessous sont relatifs à l’origine de l’application et sont utilisés sans préfixe supplémentaire. Le contrat couvre les 18 opérations demandées ; il n’ajoute aucune route de connexion ou de résolution de contestation.

## 2. Conventions communes

### 2.1 Requêtes et identité simulée

- Les corps et réponses sont encodés en UTF-8 et utilisent `application/json`, sauf le champ CSV incorporé à la réponse JSON de `GET /exports`.
- Les noms de propriétés JSON sont en `camelCase`. Les identifiants sont des chaînes stables avec préfixe (`dos-`, `prop-`, `dec-`, `evt-`, `agt-`, `usr-`, etc.).
- L’identité de démonstration est fournie par `X-Utilisateur-Id`. Exemples : `usr-salma`, `usr-noura`, `usr-amine`, `usr-leila`. Le rôle et les attributs sont lus dans les données d’utilisateur, jamais acceptés comme preuve d’identité depuis le corps de la requête.
- Les opérations d’écriture nécessitent une permission correspondante. Les opérations d’écriture non idempotentes nécessitent aussi `Idempotency-Key`, une chaîne opaque unique par intention utilisateur. La répétition d’une clé avec la même requête renvoie le résultat initial ; la réutilisation avec un corps différent renvoie `409 IDEMPOTENCY_KEY_REUSED`.
- Une décision et une opération sur un lot transmettent les versions des dossiers examinées. Une configuration et une matrice de droits transmettent leur `versionAttendue`. Un décalage renvoie `409 VERSION_OBSOLETE` et les versions courantes ; le client conserve son brouillon et recharge l’état.
- Une réponse de succès est l’objet JSON décrit pour chaque route. Une liste utilise `items`, `total`, `page` et `pageSize`. Une erreur utilise toujours l’enveloppe décrite ci-dessous.
- Les listes sont filtrées par le périmètre du profil connecté. Un filtre ne peut pas élargir ce périmètre.

Exemple d’en-têtes pour une décision :

```http
X-Utilisateur-Id: usr-salma
Idempotency-Key: decision-dos-1001-20261225-a1
Content-Type: application/json
```

### 2.2 Formats communs

- Les dates API sont des chaînes ISO 8601 avec fuseau, de préférence en UTC, par exemple `2026-12-25T10:20:00Z`.
- Les périodes de filtre sont inclusives au début (`dateDebut`) et exclusives à la fin (`dateFin`).
- Les paramètres de pagination sont `page` (commence à 1) et `pageSize` (défaut 20, maximum 100).
- Les tris s’écrivent `sort=champ` ou `sort=-champ` pour un ordre décroissant.
- Les montants fictifs sont des nombres décimaux JSON avec une devise explicite.
- Les états et actions utilisent les valeurs stables documentées dans les modèles ci-dessous ; les interfaces traduisent leurs libellés.

Enveloppe d’erreur :

```json
{
  "erreur": {
    "code": "VERSION_OBSOLETE",
    "message": "Le dossier a changé depuis sa dernière consultation.",
    "details": {
      "versionAttendue": 2,
      "versionActuelle": 3,
      "dossierActuel": {
        "id": "dos-1001",
        "statut": "traite",
        "version": 3
      }
    },
    "correlationId": "req-20261225-0042"
  }
}
```

Codes d’erreur communs :

| HTTP | Code | Signification |
|---|---|---|
| `400` | `REQUETE_INVALIDE` | JSON mal formé, paramètre inconnu ou format invalide. |
| `401` | `IDENTITE_REQUISE` | En-tête `X-Utilisateur-Id` absent ou utilisateur inconnu. |
| `403` | `DROIT_REFUSE` | Profil, attribut expert ou périmètre insuffisant. |
| `404` | `RESSOURCE_INTROUVABLE` | Identifiant inconnu ou ressource hors du périmètre visible. |
| `409` | `VERSION_OBSOLETE` | Version du dossier, de configuration ou des droits périmée. |
| `409` | `CONFLIT_ETAT` | Transition interdite, ressource déjà traitée ou état incompatible. |
| `409` | `IDEMPOTENCY_KEY_REUSED` | Clé d’idempotence déjà utilisée avec un contenu différent. |
| `422` | `VALIDATION_ECHOUEE` | Requête comprise, mais données ou règles métier non valides. |
| `429` | `TROP_DE_REQUETES` | Limite temporaire de requêtes dépassée. |
| `503` | `ERREUR_RESEAU_SIMULEE` | Échec temporaire simulé ; les données saisies restent à la charge du client. |
| `500` | `ERREUR_INTERNE` | Erreur inattendue, identifiée par `correlationId`. |

Le statut HTTP reste la source de vérité. Le code applicatif dans `erreur.code` permet à l’interface de choisir un message et une action de récupération.

## 3. Rôles et permissions

Les noms de rôles sont `gestionnaire`, `administrateur` et `auditeur`. L’expertise est un attribut booléen porté par un utilisateur de rôle `gestionnaire` (`expert: true`), pas un rôle distinct.

| Fonction | Gestionnaire | Gestionnaire expert | Administrateur | Auditeur |
|---|---:|---:|---:|---:|
| Lire les dossiers de son périmètre | Oui | Oui | Non par défaut | Lecture d’audit uniquement |
| Valider, corriger ou rejeter un dossier | Oui | Oui | Non | Non |
| Créer un lot de validations | Oui | Oui | Non | Non |
| Créer et consulter les escalades | Oui | Oui | Non par défaut | Lecture via journal |
| Traiter une escalade reçue | Non | Oui, si destinataire | Non | Non |
| Lire / modifier une configuration d’agent | Non | Non | Oui | Non |
| Essayer une configuration candidate | Non | Non | Oui | Non |
| Suspendre ou reprendre un agent | Non | Non | Oui | Non |
| Lire / modifier la matrice des droits | Non | Non | Oui | Non |
| Consulter le taux d’acceptation | Non | Non | Oui | Non |
| Consulter événements et contestations | Selon périmètre opérationnel | Selon périmètre opérationnel | Non par défaut | Oui, lecture seule |
| Préparer un export d’audit | Non | Non | Non par défaut | Oui, lecture seule |

Les droits sont également filtrés par `perimetres` (par exemple `remboursements`, `factures`, `reclamations`). L’administrateur ne reçoit aucun droit métier implicite ; l’auditeur ne peut jamais modifier une décision ou une contestation. Les refus restent appliqués même si l’interface ne masque pas l’action.

La matrice modifiable par `PUT /droits` est la source des permissions fonctionnelles. Les restrictions structurelles ci-dessus (pas de décision par l’administrateur, lecture seule pour l’auditeur, expertise requise pour traiter une escalade) ne peuvent pas être levées par une simple modification de matrice.

Dans le jeu initial, le profil `gestionnaire` couvre les trois périmètres opérationnels ; le périmètre individuel du compte reste aussi vérifié. Ainsi, Salma ne reçoit pas l’accès aux factures, tandis que Noura, experte sur les trois périmètres, peut recevoir et traiter une escalade facture.

## 4. Modèles de données principaux

Les schémas ci-dessous décrivent les propriétés métier communes ; les réponses peuvent inclure des champs de présentation et des liens vers les ressources liées.

### 4.1 `Dossier`

```ts
type StatutDossier = "en_attente" | "en_expertise" | "traite" | "conteste";
type TypeDossier = "remboursement" | "facture" | "reclamation";

interface Dossier {
  id: string;
  reference: string;
  type: TypeDossier;
  statut: StatutDossier;
  perimetre: string;
  version: number;
  assigneA: string | null;
  complet: boolean;
  motifsIneligibilite: string[];
  pieces: Piece[];
  propositionCourante: Proposition | null;
  decisions: Decision[];
  creeLe: string;
  modifieLe: string;
}

interface Piece {
  id: string;
  type: string;
  nom: string;
  statut: "disponible" | "manquante";
  obligatoire: boolean;
  sourceUrl?: string;
}
```

`complet` est calculé à partir des pièces obligatoires. Une pièce manquante interdit la validation individuelle et l’inclusion comme succès de lot ; elle ne supprime pas les options de correction, rejet motivé ou escalade.

### 4.2 `Proposition`

```ts
type ResultatMetier =
  | "remboursement_accorde"
  | "remboursement_refuse"
  | "complement_requis"
  | "facture_acceptee"
  | "facture_rejetee"
  | "reclamation_acceptee"
  | "reclamation_rejetee";

interface Proposition {
  id: string;
  dossierId: string;
  agentId: string;
  decisionProposee: ResultatMetier;
  justification: string;
  faits: { description: string; valeur: string; sourcePieceId: string | null }[];
  date: string;
  versionRegles: number;
}
```

Une proposition est une recommandation immuable, pas une décision. La version des règles et les faits/sources qui l’ont produite sont conservés avec elle, même après une nouvelle configuration de l’agent.

### 4.3 `Decision`

```ts
type ActionDecision = "valider" | "corriger" | "rejeter";

interface Decision {
  id: string;
  dossierId: string;
  propositionId: string;
  versionExaminee: number;
  auteurId: string;
  auteurRole: "gestionnaire";
  action: ActionDecision;
  resultat: ResultatMetier;
  motif: string | null;
  date: string;
  evenementId: string;
  annulationEvenementId: string | null;
}
```

Une décision de correction ou de rejet exige un motif non vide. Pour l’action `valider`, `resultat` doit être identique à `proposition.decisionProposee`. Une annulation ne réécrit pas les champs historiques de la décision ; elle est enregistrée comme un nouvel événement lié.

### 4.4 `Lot`

```ts
interface Lot {
  id: string;
  auteurId: string;
  creeLe: string;
  dossierIds: string[];
  resultats: {
    dossierId: string;
    statut: "valide" | "exclu" | "echec";
    code?: string;
    message?: string;
    decisionId?: string;
    evenementId?: string;
    versionApres?: number;
  }[];
}
```

Un lot ne contient pas plus de 10 dossiers explicitement sélectionnés. Le résultat est indépendant pour chaque dossier ; un échec partiel n’annule pas les décisions déjà créées.

### 4.5 `Escalade`

```ts
interface Escalade {
  id: string;
  dossierId: string;
  auteurId: string;
  expertId: string;
  motif: string;
  pieceIds: string[];
  etatEnvoi: "envoyee" | "echec";
  etatTraitement: "a_traiter" | "en_cours" | "traitee";
  creeLe: string;
  evenementId: string;
}
```

« Envoyée » décrit la transmission ; « traitée » décrit le travail de l’expert. Ce sont deux états distincts.

### 4.6 `Agent`

```ts
interface Agent {
  id: string;
  nom: string;
  etat: "actif" | "suspendu";
  versionConfiguration: number;
  versionEtat: number;
  seuils: { id: string; valeur: number; unite: string; minimum: number; maximum: number; effet: string }[];
  regles: Regle[];
  modifieLe: string;
}

interface Regle {
  id: string;
  nom: string;
  condition: string;
  resultat: ResultatMetier;
  exception: string | null;
  active: boolean;
  version: number;
}
```

Les configurations sont versionnées ; la désactivation d’une règle remplace sa suppression. Les propositions déjà émises gardent leur `versionRegles`.

### 4.7 `Evenement`

```ts
interface Evenement {
  id: string;
  type: string;
  acteurId: string;
  roleActeur: "gestionnaire" | "administrateur" | "auditeur" | "agent" | "systeme";
  dateAction: string;
  dateReception: string | null;
  dossierId: string | null;
  lieA: string | null;
  motif: string | null;
  details: Record<string, unknown>;
}
```

Les événements sont ajoutés, jamais supprimés ou réécrits. Les événements système (par exemple émission d’une proposition) n’impliquent pas de décision humaine.

### 4.8 `Contestation`

```ts
interface Contestation {
  id: string;
  dossierId: string;
  decisionId: string;
  motif: string;
  pieceIds: string[];
  etat: "ouverte" | "en_examen" | "cloturee";
  creeLe: string;
}
```

La contestation et ses changements d’état ne modifient ni n’effacent la décision initiale.

### 4.9 Utilisateurs de démonstration

| ID | Nom | Rôle | Attributs |
|---|---|---|---|
| `usr-salma` | Salma El Idrissi | `gestionnaire` | Périmètre remboursements et réclamations |
| `usr-noura` | Noura Benali | `gestionnaire` | `expert: true`, tous périmètres de gestion |
| `usr-amine` | Amine Essoussi | `administrateur` | Configuration, droits et indicateurs |
| `usr-leila` | Leïla Haddad | `auditeur` | Lecture du journal et des exports d’audit |

## 5. Contrats des endpoints

### 5.1 Dossiers

#### `GET /dossiers`

- **Objectif :** lister et filtrer la file de dossiers accessible au profil.
- **Paramètres de requête facultatifs :** `q` (référence ou texte), `statut`, `type`, `agentId`, `assigneA`, `dateDebut`, `dateFin`, `inclureIneligibles` (`true|false`), `page`, `pageSize`, `sort`. Les valeurs de statut et de type sont celles du modèle.
- **Corps :** aucun.
- **Réponse `200` :**

```json
{
  "items": [
    {
      "id": "dos-1001",
      "reference": "REM-2026-0001",
      "type": "remboursement",
      "statut": "en_attente",
      "perimetre": "remboursements",
      "version": 2,
      "assigneA": "usr-salma",
      "complet": true,
      "motifsIneligibilite": [],
      "propositionCourante": {
        "id": "prop-1001",
        "agentId": "agt-remb-01",
        "decisionProposee": "remboursement_accorde",
        "date": "2026-12-25T10:02:00Z",
        "versionRegles": 3
      },
      "modifieLe": "2026-12-25T10:02:00Z"
    },
    {
      "id": "dos-1006",
      "reference": "REC-2026-0006",
      "type": "reclamation",
      "statut": "en_attente",
      "perimetre": "reclamations",
      "version": 2,
      "assigneA": "usr-salma",
      "complet": true,
      "motifsIneligibilite": [],
      "propositionCourante": {
        "id": "prop-1006",
        "agentId": "agt-fact-02",
        "decisionProposee": "reclamation_acceptee",
        "date": "2026-12-25T09:15:00Z",
        "versionRegles": 2
      },
      "modifieLe": "2026-12-25T09:15:00Z"
    }
  ],
  "total": 2,
  "page": 1,
  "pageSize": 20
}
```

- **Erreurs possibles :** `400 REQUETE_INVALIDE`, `401 IDENTITE_REQUISE`, `403 DROIT_REFUSE`, `422 VALIDATION_ECHOUEE`, `500 ERREUR_INTERNE`.
- **Règles métier :** le périmètre est appliqué avant pagination ; les filtres n’accordent aucun accès supplémentaire. Une réponse vide est `200` avec `items: []` et `total: 0`.

#### `GET /dossiers/:id`

- **Objectif :** afficher le détail, la proposition et les preuves reliées pour la revue humaine.
- **Paramètre de chemin :** `id`, identifiant stable du dossier.
- **Corps :** aucun.
- **Réponse `200` :**

```json
{
  "id": "dos-1001",
  "reference": "REM-2026-0001",
  "type": "remboursement",
  "statut": "en_attente",
  "perimetre": "remboursements",
  "version": 2,
  "assigneA": "usr-salma",
  "complet": true,
  "motifsIneligibilite": [],
  "montant": { "valeur": 1250.5, "devise": "MAD" },
  "pieces": [
    {
      "id": "piece-1001-facture",
      "type": "facture",
      "nom": "Facture pharmacie",
      "statut": "disponible",
      "obligatoire": true,
      "sourceUrl": "/demo/documents/FAC-2026-0001"
    },
    {
      "id": "piece-1001-recu",
      "type": "recu",
      "nom": "Reçu de paiement",
      "statut": "disponible",
      "obligatoire": true,
      "sourceUrl": "/demo/documents/REC-2026-0001"
    }
  ],
  "propositionCourante": {
    "id": "prop-1001",
    "dossierId": "dos-1001",
    "agentId": "agt-remb-01",
    "decisionProposee": "remboursement_accorde",
    "justification": "Le montant demandé correspond aux justificatifs et respecte le plafond de remboursement.",
    "faits": [
      {
        "description": "Montant demandé",
        "valeur": "1250.50 MAD",
        "sourcePieceId": "piece-1001-facture"
      },
      {
        "description": "Paiement justifié",
        "valeur": "Oui",
        "sourcePieceId": "piece-1001-recu"
      }
    ],
    "date": "2026-12-25T10:02:00Z",
    "versionRegles": 3
  },
  "decisions": [],
  "creeLe": "2026-12-24T08:30:00Z",
  "modifieLe": "2026-12-25T10:02:00Z"
}
```

- **Erreurs possibles :** `401 IDENTITE_REQUISE`, `403 DROIT_REFUSE`, `404 RESSOURCE_INTROUVABLE`, `500 ERREUR_INTERNE`.
- **Règles métier :** ce GET ne change jamais l’état. Une pièce manquante est retournée explicitement avec `statut: "manquante"` ; aucune action ne peut être présélectionnée ou exécutée par la lecture.

#### `POST /dossiers/:id/decisions`

- **Objectif :** enregistrer une décision humaine explicite de validation, correction ou rejet.
- **Paramètre de chemin :** `id`, identifiant du dossier.
- **En-têtes :** `X-Utilisateur-Id`, `Idempotency-Key`.
- **Requête JSON :**

```json
{
  "versionExaminee": 2,
  "propositionId": "prop-1001",
  "action": "valider",
  "resultat": "remboursement_accorde",
  "motif": null
}
```

Pour `corriger`, fournir `resultat` différent ou égal à la proposition selon la décision métier et un `motif` explicatif. Pour `rejeter`, fournir un `motif` et `resultat` correspondant à la décision de rejet. Pour `valider`, `resultat` doit être celui proposé et `motif` peut être `null`.

- **Réponse `201` :**

```json
{
  "decision": {
    "id": "dec-5001",
    "dossierId": "dos-1001",
    "propositionId": "prop-1001",
    "versionExaminee": 2,
    "auteurId": "usr-salma",
    "auteurRole": "gestionnaire",
    "action": "valider",
    "resultat": "remboursement_accorde",
    "motif": null,
    "date": "2026-12-25T10:20:00Z",
    "evenementId": "evt-0042",
    "annulationEvenementId": null
  },
  "dossier": {
    "id": "dos-1001",
    "reference": "REM-2026-0001",
    "statut": "traite",
    "version": 3
  },
  "evenement": {
    "id": "evt-0042",
    "type": "decision_validee",
    "acteurId": "usr-salma",
    "roleActeur": "gestionnaire",
    "dateAction": "2026-12-25T10:20:00Z",
    "dateReception": "2026-12-25T10:20:00Z",
    "dossierId": "dos-1001",
    "lieA": "prop-1001",
    "motif": null,
    "details": { "decisionId": "dec-5001", "action": "valider", "versionExaminee": 2 }
  }
}
```

- **Erreurs possibles :** erreurs communes ; `409 VERSION_OBSOLETE`, `409 CONFLIT_ETAT`, `422 VALIDATION_ECHOUEE` (motif absent, proposition non courante, résultat incohérent, pièce obligatoire manquante), `503 ERREUR_RESEAU_SIMULEE`.
- **Règles métier :** seul un gestionnaire habilité peut décider ; pour un dossier en expertise, l’utilisateur doit aussi être l’expert destinataire. Le dossier doit être à la version examinée, en état compatible et avoir une proposition. Un dossier incomplet ne peut pas être validé. La correction et le rejet exigent un motif. Une action humaine crée une décision et un événement, et passe le dossier à `traite` avec une nouvelle version. Une proposition IA, même complète, ne crée jamais de décision seule.

### 5.2 Lots et escalades

#### `POST /lots`

- **Objectif :** confirmer un lot de validations humaines et retourner un résultat par dossier.
- **En-têtes :** `X-Utilisateur-Id`, `Idempotency-Key`.
- **Requête JSON :**

```json
{
  "dossiers": [
    { "dossierId": "dos-1003", "versionExaminee": 1, "propositionId": "prop-1003" },
    { "dossierId": "dos-1004", "versionExaminee": 2, "propositionId": "prop-1004" }
  ]
}
```

- **Réponse `201` (traitement partiel possible) :**

```json
{
  "lot": {
    "id": "lot-2026-0001",
    "auteurId": "usr-salma",
    "creeLe": "2026-12-25T10:30:00Z",
    "dossierIds": ["dos-1003", "dos-1004"],
    "resultats": [
      {
        "dossierId": "dos-1003",
        "statut": "valide",
        "decisionId": "dec-5002",
        "evenementId": "evt-0043",
        "versionApres": 2
      },
      {
        "dossierId": "dos-1004",
        "statut": "exclu",
        "code": "PIECE_OBLIGATOIRE_MANQUANTE",
        "message": "Le reçu obligatoire est manquant."
      }
    ]
  }
}
```

- **Erreurs possibles :** erreurs communes ; `409 IDEMPOTENCY_KEY_REUSED`, `422 VALIDATION_ECHOUEE` (plus de 10 dossiers, sélection vide, identifiants répétés ou versions manquantes), `503 ERREUR_RESEAU_SIMULEE`.
- **Règles métier :** le lot contient de 1 à 10 dossiers, explicitement sélectionnés par l’utilisateur, sans présélection. Chaque entrée est évaluée indépendamment. Seuls les dossiers en attente, complets, non modifiés et portant une proposition courante peuvent être validés. Les incomplets, modifiés, déjà traités, contestés ou hors périmètre sont exclus avec un code explicatif et restent sans décision. La validation de lot correspond à l’action humaine `valider` et n’est autorisée que si le résultat correspond à la proposition. Une réponse partielle conserve les succès ; aucun échec ne les annule. Une nouvelle tentative ne doit inclure que les éléments encore éligibles.

#### `POST /escalades`

- **Objectif :** envoyer un dossier à un expert pour examen, sans prendre de décision métier.
- **En-têtes :** `X-Utilisateur-Id`, `Idempotency-Key`.
- **Requête JSON :**

```json
{
  "dossierId": "dos-1005",
  "versionExaminee": 1,
  "expertId": "usr-noura",
  "motif": "La règle de plafond et la facture produisent des résultats contradictoires.",
  "pieceIds": ["piece-1005-facture"]
}
```

- **Réponse `201` :**

```json
{
  "escalade": {
    "id": "esc-2026-0001",
    "dossierId": "dos-1005",
    "auteurId": "usr-salma",
    "expertId": "usr-noura",
    "motif": "La règle de plafond et la facture produisent des résultats contradictoires.",
    "pieceIds": ["piece-1005-facture"],
    "etatEnvoi": "envoyee",
    "etatTraitement": "a_traiter",
    "creeLe": "2026-12-25T10:35:00Z",
    "evenementId": "evt-0044"
  },
  "dossier": { "id": "dos-1005", "statut": "en_expertise", "version": 2 },
  "evenement": {
    "id": "evt-0044",
    "type": "escalade_envoyee",
    "acteurId": "usr-salma",
    "roleActeur": "gestionnaire",
    "dateAction": "2026-12-25T10:35:00Z",
    "dateReception": "2026-12-25T10:35:00Z",
    "dossierId": "dos-1005",
    "lieA": "esc-2026-0001",
    "motif": "La règle de plafond et la facture produisent des résultats contradictoires.",
    "details": { "expertId": "usr-noura", "etatTraitement": "a_traiter" }
  }
}
```

- **Erreurs possibles :** erreurs communes ; `409 VERSION_OBSOLETE`, `409 CONFLIT_ETAT` (dossier déjà traité ou escalade active), `422 VALIDATION_ECHOUEE` (expert invalide, motif vide, pièce étrangère au dossier), `503 ERREUR_RESEAU_SIMULEE`.
- **Règles métier :** destinataire expert et motif sont obligatoires. Le dossier doit être à la version examinée et en attente. Une escalade active identique ne peut pas être dupliquée. La réussite crée un événement et passe le dossier à `en_expertise` avec incrément de version ; elle ne vaut ni validation ni rejet. Une erreur de transmission ne crée pas d’escalade envoyée et le client conserve les saisies pour réessayer avec la même clé si l’issue est incertaine.

#### `GET /escalades`

- **Objectif :** consulter les escalades envoyées ou reçues, selon le rôle et le périmètre.
- **Paramètres de requête facultatifs :** `dossierId`, `expertId`, `auteurId`, `etatEnvoi`, `etatTraitement`, `dateDebut`, `dateFin`, `page`, `pageSize`, `sort`.
- **Corps :** aucun.
- **Réponse `200` :**

```json
{
  "items": [
    {
      "id": "esc-2026-0001",
      "dossierId": "dos-1005",
      "referenceDossier": "REM-2026-0005",
      "auteurId": "usr-salma",
      "expertId": "usr-noura",
      "motif": "La règle de plafond et la facture produisent des résultats contradictoires.",
      "pieceIds": ["piece-1005-facture"],
      "etatEnvoi": "envoyee",
      "etatTraitement": "a_traiter",
      "creeLe": "2026-12-25T10:35:00Z",
      "evenementId": "evt-0044"
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```

- **Erreurs possibles :** `400 REQUETE_INVALIDE`, `401 IDENTITE_REQUISE`, `403 DROIT_REFUSE`, `500 ERREUR_INTERNE`.
- **Règles métier :** un gestionnaire voit les escalades de son périmètre ; un expert voit celles qui lui sont destinées. Un administrateur n’a pas accès implicitement à ces données métier. Le statut de traitement ne devient `traitee` qu’après une décision humaine de l’expert via l’endpoint de décision.

### 5.3 Configuration des agents

#### `GET /agents/:id/configuration`

- **Objectif :** lire l’état et la configuration versionnée d’un agent.
- **Paramètre de chemin :** `id`, identifiant d’agent.
- **Corps :** aucun.
- **Réponse `200` :**

```json
{
  "agent": {
    "id": "agt-remb-01",
    "nom": "Agent remboursements A",
    "etat": "actif",
    "versionConfiguration": 3,
    "versionEtat": 1,
    "seuils": [
      {
        "id": "seuil-revue",
        "valeur": 70,
        "unite": "pourcent",
        "minimum": 0,
        "maximum": 100,
        "effet": "Oriente les dossiers vers une revue renforcée."
      }
    ],
    "regles": [
      {
        "id": "regle-plafond",
        "nom": "Plafond standard",
        "condition": "montant <= plafond",
        "resultat": "remboursement_accorde",
        "exception": "piece_facture_absente",
        "active": true,
        "version": 3
      }
    ],
    "modifieLe": "2026-12-20T14:00:00Z"
  }
}
```

- **Erreurs possibles :** `401 IDENTITE_REQUISE`, `403 DROIT_REFUSE`, `404 RESSOURCE_INTROUVABLE`, `500 ERREUR_INTERNE`.
- **Règles métier :** réservé à l’administrateur explicitement habilité. Lire la configuration n’active ni ne modifie l’agent. Les règles et seuils ne rendent jamais une décision humaine automatique.

#### `PUT /agents/:id/configuration`

- **Objectif :** publier une nouvelle version de seuils et de règles ; les anciennes versions restent consultables dans l’historique d’événements.
- **Paramètre de chemin :** `id`, identifiant d’agent.
- **En-têtes :** `X-Utilisateur-Id`.
- **Requête JSON :**

```json
{
  "versionAttendue": 3,
  "seuils": [
    {
      "id": "seuil-revue",
      "valeur": 80,
      "unite": "pourcent"
    }
  ],
  "regles": [
    {
      "id": "regle-plafond",
      "nom": "Plafond standard",
      "condition": "montant <= plafond",
      "resultat": "remboursement_accorde",
      "exception": "piece_facture_absente",
      "active": true
    }
  ],
  "essaiId": "ess-2026-0021"
}
```

- **Réponse `200` :**

```json
{
  "agent": {
    "id": "agt-remb-01",
    "nom": "Agent remboursements A",
    "etat": "actif",
    "versionConfiguration": 4,
    "seuils": [
      {
        "id": "seuil-revue",
        "valeur": 80,
        "unite": "pourcent",
        "minimum": 0,
        "maximum": 100,
        "effet": "Oriente les dossiers vers une revue renforcée."
      }
    ],
    "regles": [
      {
        "id": "regle-plafond",
        "nom": "Plafond standard",
        "condition": "montant <= plafond",
        "resultat": "remboursement_accorde",
        "exception": "piece_facture_absente",
        "active": true,
        "version": 4
      }
    ],
    "modifieLe": "2026-12-25T11:00:00Z"
  },
  "evenement": {
    "id": "evt-0060",
    "type": "configuration_agent_modifiee",
    "acteurId": "usr-amine",
    "roleActeur": "administrateur",
    "dateAction": "2026-12-25T11:00:00Z",
    "dateReception": "2026-12-25T11:00:00Z",
    "dossierId": null,
    "lieA": "agt-remb-01",
    "motif": null,
    "details": { "versionAvant": 3, "versionApres": 4, "essaiId": "ess-2026-0021" }
  }
}
```

- **Erreurs possibles :** erreurs communes ; `409 VERSION_OBSOLETE`, `409 CONFLIT_REGLES`, `422 VALIDATION_ECHOUEE` (valeur hors plage ou configuration invalide), `422 ESSAI_REQUIS` (règle activée sans essai concluant correspondant), `503 ERREUR_RESEAU_SIMULEE`.
- **Règles métier :** administrateur habilité uniquement. La version attendue doit être courante ; les seuils respectent leurs plages documentées. Une configuration candidate est essayée avant activation de règles modifiées ; un essai doit être concluant et porter sur le même contenu candidat. Les conflits sont signalés et bloquent l’activation. La modification crée une nouvelle version et un événement ; elle ne modifie pas la version de règles attachée aux propositions déjà émises. Une règle est désactivée, jamais supprimée. Les seuils n’autorisent aucune décision automatique.

Les seuils et les règles omis dans une requête d’essai ou de publication restent inchangés ; pour désactiver une règle, elle doit être fournie avec `active: false`. Cette convention permet d’envoyer uniquement les éléments modifiés sans supprimer les autres.

#### `POST /agents/:id/essai`

- **Objectif :** simuler une configuration candidate sur un ou plusieurs dossiers fictifs, sans la publier.
- **Paramètre de chemin :** `id`, identifiant d’agent.
- **En-tête :** `X-Utilisateur-Id`.
- **Requête JSON :**

```json
{
  "versionConfigurationAttendue": 3,
  "configurationCandidate": {
    "seuils": [{ "id": "seuil-revue", "valeur": 80, "unite": "pourcent" }],
    "regles": [
      {
        "id": "regle-plafond",
        "nom": "Plafond standard",
        "condition": "montant <= plafond",
        "resultat": "remboursement_accorde",
        "exception": "piece_facture_absente",
        "active": true
      }
    ]
  },
  "dossierIds": ["dos-1001", "dos-1005"]
}
```

- **Réponse `200` :**

```json
{
  "essai": {
    "id": "ess-2026-0021",
    "agentId": "agt-remb-01",
    "versionConfigurationBase": 3,
    "configurationCandidateHash": "sha256:demo-a81c",
    "essayeLe": "2026-12-25T10:55:00Z",
    "activable": true,
    "conflits": [],
    "resultats": [
      {
        "dossierId": "dos-1001",
        "decisionProposee": "remboursement_accorde",
        "reglesAppliquees": ["regle-plafond"]
      },
      {
        "dossierId": "dos-1005",
        "decisionProposee": "remboursement_accorde",
        "reglesAppliquees": ["regle-plafond"],
        "avertissements": ["piece_justificative_a_verifier"]
      }
    ]
  }
}
```

- **Erreurs possibles :** erreurs communes ; `409 VERSION_OBSOLETE`, `422 VALIDATION_ECHOUEE` (dossier ou candidate invalide), `503 ERREUR_RESEAU_SIMULEE`.
- **Règles métier :** administrateur habilité uniquement. L’essai est sans effet de bord sur l’agent, les dossiers et les propositions ; il reste possible de tester une candidate même si l’agent est suspendu. Les conflits et résultats de test sont retournés explicitement ; un essai avec conflit n’est pas activable. Une suspension empêche l’émission de nouvelles propositions, pas l’examen des dossiers existants.

#### `POST /agents/:id/suspension`

- **Objectif :** suspendre un agent pour empêcher les nouvelles propositions.
- **Paramètre de chemin :** `id`, identifiant d’agent.
- **En-têtes :** `X-Utilisateur-Id`, `Idempotency-Key`.
- **Requête JSON :**

```json
{
  "versionEtatAttendue": 1,
  "motif": "Anomalie de cohérence détectée pendant la revue."
}
```

- **Réponse `200` :**

```json
{
  "agent": {
    "id": "agt-remb-01",
    "etat": "suspendu",
    "versionConfiguration": 4,
    "versionEtat": 2,
    "modifieLe": "2026-12-25T11:10:00Z"
  },
  "evenement": {
    "id": "evt-0061",
    "type": "agent_suspendu",
    "acteurId": "usr-amine",
    "roleActeur": "administrateur",
    "dateAction": "2026-12-25T11:10:00Z",
    "dateReception": "2026-12-25T11:10:00Z",
    "dossierId": null,
    "lieA": "agt-remb-01",
    "motif": "Anomalie de cohérence détectée pendant la revue.",
    "details": { "etatAvant": "actif", "etatApres": "suspendu" }
  }
}
```

- **Erreurs possibles :** erreurs communes ; `409 VERSION_OBSOLETE`, `409 CONFLIT_ETAT` (agent déjà suspendu), `422 VALIDATION_ECHOUEE` (motif absent), `503 ERREUR_RESEAU_SIMULEE`.
- **Règles métier :** administrateur habilité uniquement ; motif obligatoire. L’action est tracée. Les dossiers et propositions existants restent consultables et examinables ; aucune nouvelle proposition n’est émise par cet agent tant qu’il est suspendu.

#### `POST /agents/:id/reprise`

- **Objectif :** reprendre un agent suspendu.
- **Paramètre de chemin :** `id`, identifiant d’agent.
- **En-têtes :** `X-Utilisateur-Id`, `Idempotency-Key`.
- **Requête JSON :**

```json
{
  "versionEtatAttendue": 2,
  "motif": "L’anomalie a été analysée et la configuration vérifiée."
}
```

- **Réponse `200` :**

```json
{
  "agent": {
    "id": "agt-remb-01",
    "etat": "actif",
    "versionConfiguration": 4,
    "versionEtat": 3,
    "modifieLe": "2026-12-25T11:20:00Z"
  },
  "evenement": {
    "id": "evt-0062",
    "type": "agent_repris",
    "acteurId": "usr-amine",
    "roleActeur": "administrateur",
    "dateAction": "2026-12-25T11:20:00Z",
    "dateReception": "2026-12-25T11:20:00Z",
    "dossierId": null,
    "lieA": "agt-remb-01",
    "motif": "L’anomalie a été analysée et la configuration vérifiée.",
    "details": { "etatAvant": "suspendu", "etatApres": "actif" }
  }
}
```

- **Erreurs possibles :** erreurs communes ; `409 VERSION_OBSOLETE`, `409 CONFLIT_ETAT` (agent déjà actif), `422 VALIDATION_ECHOUEE` (motif absent), `503 ERREUR_RESEAU_SIMULEE`.
- **Règles métier :** administrateur habilité uniquement ; motif obligatoire et événement ajouté. La reprise permet les nouvelles propositions, sans réécrire ni retraiter celles déjà émises.

### 5.4 Droits

#### `GET /droits`

- **Objectif :** lire la matrice courante des permissions par profil et périmètre.
- **Paramètres :** aucun.
- **Corps :** aucun.
- **Réponse `200` :**

```json
{
  "version": 1,
  "modifieLe": "2026-12-20T09:00:00Z",
  "profils": {
    "gestionnaire": {
      "permissions": ["dossiers.lire", "decisions.creer", "decisions.annuler", "lots.creer", "escalades.creer", "escalades.lire"],
      "perimetres": ["remboursements", "factures", "reclamations"]
    },
    "administrateur": {
      "permissions": ["configuration.lire", "configuration.modifier", "agents.essayer", "agents.suspendre", "agents.reprendre", "droits.lire", "droits.modifier", "indicateurs.acceptation.lire"],
      "perimetres": ["*"]
    },
    "auditeur": {
      "permissions": ["evenements.lire", "contestations.lire", "exports.creer"],
      "perimetres": ["*"]
    }
  }
}
```

- **Erreurs possibles :** `401 IDENTITE_REQUISE`, `403 DROIT_REFUSE`, `500 ERREUR_INTERNE`.
- **Règles métier :** réservé à l’administrateur habilité. L’affichage de la matrice ne confère pas de privilèges. Les contraintes structurelles des rôles et le contrôle serveur simulé continuent de s’appliquer.

#### `PUT /droits`

- **Objectif :** publier une nouvelle version de la matrice des droits.
- **En-tête :** `X-Utilisateur-Id`.
- **Requête JSON :**

```json
{
  "versionAttendue": 1,
  "profils": {
    "gestionnaire": {
      "permissions": ["dossiers.lire", "decisions.creer", "decisions.annuler", "lots.creer", "escalades.creer", "escalades.lire"],
      "perimetres": ["remboursements", "factures", "reclamations"]
    },
    "administrateur": {
      "permissions": ["configuration.lire", "configuration.modifier", "agents.essayer", "agents.suspendre", "agents.reprendre", "droits.lire", "droits.modifier", "indicateurs.acceptation.lire"],
      "perimetres": ["*"]
    },
    "auditeur": {
      "permissions": ["evenements.lire", "contestations.lire", "exports.creer"],
      "perimetres": ["*"]
    }
  }
}
```

- **Réponse `200` :**

```json
{
  "version": 2,
  "modifieLe": "2026-12-25T11:30:00Z",
  "profils": {
    "gestionnaire": {
      "permissions": ["dossiers.lire", "decisions.creer", "decisions.annuler", "lots.creer", "escalades.creer", "escalades.lire"],
      "perimetres": ["remboursements", "factures", "reclamations"]
    },
    "administrateur": {
      "permissions": ["configuration.lire", "configuration.modifier", "agents.essayer", "agents.suspendre", "agents.reprendre", "droits.lire", "droits.modifier", "indicateurs.acceptation.lire"],
      "perimetres": ["*"]
    },
    "auditeur": {
      "permissions": ["evenements.lire", "contestations.lire", "exports.creer"],
      "perimetres": ["*"]
    }
  },
  "evenementId": "evt-0063"
}
```

- **Erreurs possibles :** erreurs communes ; `409 VERSION_OBSOLETE`, `422 VALIDATION_ECHOUEE` (profil ou permission inconnue, matrice invalide), `422 REGLE_STRUCTURELLE_VIOLEE` (tentative d’attribuer un droit structurellement interdit), `503 ERREUR_RESEAU_SIMULEE`.
- **Règles métier :** administrateur habilité uniquement. La mise à jour requiert la version courante, est confirmée côté interface avant envoi et crée une nouvelle version ainsi qu’un événement non supprimable. Les permissions ne permettent pas de donner à l’administrateur des décisions métier ni à l’auditeur des droits d’écriture. Toute évolution du périmètre structurel des rôles exige une décision d’équipe avant implémentation.

### 5.5 Indicateurs d’acceptation

#### `GET /indicateurs/acceptation`

- **Objectif :** calculer le taux d’acceptation des décisions humaines sur une période.
- **Paramètres de requête :** `dateDebut` et `dateFin` (recommandés ; si absents, toute la période disponible), `agentId` et `type` (facultatifs).
- **Corps :** aucun.
- **Réponse `200` avec décisions éligibles :**

```json
{
  "filtres": {
    "dateDebut": "2026-12-01T00:00:00Z",
    "dateFin": "2027-01-01T00:00:00Z",
    "agentId": null,
    "type": null
  },
  "effectifs": {
    "valideesSansModification": 8,
    "corrigees": 2,
    "rejetees": 2,
    "annuleesExclues": 1,
    "denominateur": 12
  },
  "taux": 66.67,
  "unite": "pourcent",
  "etat": "disponible",
  "parAgent": [
    {
      "agentId": "agt-remb-01",
      "valideesSansModification": 5,
      "corrigees": 1,
      "rejetees": 1,
      "denominateur": 7,
      "taux": 71.43
    },
    {
      "agentId": "agt-fact-02",
      "valideesSansModification": 3,
      "corrigees": 1,
      "rejetees": 1,
      "denominateur": 5,
      "taux": 60
    }
  ]
}
```

- **Réponse `200` sans données :**

```json
{
  "filtres": {
    "dateDebut": "2026-01-01T00:00:00Z",
    "dateFin": "2026-02-01T00:00:00Z",
    "agentId": "agt-remb-01",
    "type": "remboursement"
  },
  "effectifs": {
    "valideesSansModification": 0,
    "corrigees": 0,
    "rejetees": 0,
    "annuleesExclues": 0,
    "denominateur": 0
  },
  "taux": null,
  "unite": "pourcent",
  "etat": "aucune_donnee",
  "parAgent": []
}
```

- **Erreurs possibles :** `400 REQUETE_INVALIDE` (dates mal formées ou plage inversée), `401 IDENTITE_REQUISE`, `403 DROIT_REFUSE`, `404 RESSOURCE_INTROUVABLE` (agent inconnu), `500 ERREUR_INTERNE`.
- **Règles métier :** administrateur habilité uniquement. Formule : `décisions validées sans modification ÷ (décisions validées + corrigées + rejetées) × 100`. Les décisions annulées sont exclues du numérateur et du dénominateur ; les validations sans modification sont celles dont le résultat humain est identique à la proposition. Le taux est arrondi à deux décimales. Un dénominateur nul renvoie `taux: null` et `etat: "aucune_donnee"`, jamais `0 %`. Le résultat est descriptif et ne constitue pas un score de qualité de l’IA.

### 5.6 Audit et contestations

#### `GET /evenements`

- **Objectif :** rechercher les événements d’audit et alimenter le journal ainsi que les chronologies.
- **Paramètres facultatifs :** `dossierId`, `reference`, `agentId`, `auteurId`, `roleActeur`, `type`, `dateDebut`, `dateFin`, `lieA`, `page`, `pageSize`, `sort`. Le tri par défaut est `-dateAction`.
- **Corps :** aucun.
- **Réponse `200` :**

```json
{
  "items": [
    {
      "id": "evt-0042",
      "type": "decision_validee",
      "acteurId": "usr-salma",
      "roleActeur": "gestionnaire",
      "dateAction": "2026-12-25T10:20:00Z",
      "dateReception": "2026-12-25T10:20:00Z",
      "dossierId": "dos-1001",
      "lieA": "prop-1001",
      "motif": null,
      "details": {
        "decisionId": "dec-5001",
        "action": "valider",
        "resultat": "remboursement_accorde",
        "versionExaminee": 2,
        "versionRegles": 3
      }
    },
    {
      "id": "evt-0051",
      "type": "contestation_recue",
      "acteurId": "systeme",
      "roleActeur": "systeme",
      "dateAction": "2026-12-25T11:05:00Z",
      "dateReception": "2026-12-25T11:05:00Z",
      "dossierId": "dos-1002",
      "lieA": "dec-4998",
      "motif": "Le montant facturé ne correspond pas au service reçu.",
      "details": { "contestationId": "con-2026-0001", "etat": "ouverte" }
    }
  ],
  "total": 2,
  "page": 1,
  "pageSize": 20
}
```

- **Erreurs possibles :** `400 REQUETE_INVALIDE`, `401 IDENTITE_REQUISE`, `403 DROIT_REFUSE`, `500 ERREUR_INTERNE`.
- **Règles métier :** auditeur en lecture seule ; autres profils seulement selon les permissions et leur périmètre. Les événements sont retournés dans l’ordre demandé, avec acteur, rôle, horodatage, identifiants et liens disponibles. Une information absente est représentée explicitement par `null`. Les filtres sont transmis dans l’URL par le client et peuvent être réappliqués au retour depuis le détail.

#### `GET /contestations`

- **Objectif :** consulter les contestations et les décisions initiales qui leur sont associées.
- **Paramètres facultatifs :** `etat`, `dossierId`, `decisionId`, `dateDebut`, `dateFin`, `page`, `pageSize`, `sort`. Le tri par défaut est `-creeLe`.
- **Corps :** aucun.
- **Réponse `200` :**

```json
{
  "items": [
    {
      "id": "con-2026-0001",
      "dossierId": "dos-1002",
      "referenceDossier": "FAC-2026-0002",
      "decisionId": "dec-4998",
      "motif": "Le montant facturé ne correspond pas au service reçu.",
      "pieceIds": ["piece-1002-reclamation"],
      "pieces": [
        {
          "id": "piece-1002-reclamation",
          "type": "reclamation",
          "nom": "Courrier de contestation",
          "statut": "disponible"
        }
      ],
      "etat": "ouverte",
      "creeLe": "2026-12-25T11:05:00Z",
      "decisionInitiale": {
        "action": "valider",
        "resultat": "facture_acceptee",
        "auteurId": "usr-salma",
        "date": "2026-12-24T10:20:00Z"
      }
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```

- **Erreurs possibles :** `400 REQUETE_INVALIDE`, `401 IDENTITE_REQUISE`, `403 DROIT_REFUSE`, `500 ERREUR_INTERNE`.
- **Règles métier :** l’auditeur consulte sans modifier. La décision initiale reste intacte ; son éventuelle annulation ou action ultérieure apparaît dans le journal comme un événement séparé. Aucun endpoint de traitement de contestation n’est défini ici.

### 5.7 Exports

#### `GET /exports`

- **Objectif :** préparer un export CSV du même périmètre d’événements que celui affiché dans le journal.
- **Paramètres facultatifs :** mêmes filtres que `GET /evenements` (`dossierId`, `reference`, `agentId`, `auteurId`, `roleActeur`, `type`, `dateDebut`, `dateFin`, `lieA`) et `format=csv` (seule valeur acceptée).
- **Corps :** aucun.
- **Réponse `200` :**

```json
{
  "format": "csv",
  "nomFichier": "evenements-uc04-2026-12-25.csv",
  "genereLe": "2026-12-25T12:00:00Z",
  "filtresAppliques": {
    "dossierId": "dos-1001",
    "dateDebut": null,
    "dateFin": null,
    "auteurId": null,
    "type": null
  },
  "nombreLignes": 2,
  "colonnes": ["evenementId", "dateAction", "acteurId", "roleActeur", "type", "dossierId", "lieA", "motif"],
  "contenuCsv": "evenementId,dateAction,acteurId,roleActeur,type,dossierId,lieA,motif\r\nevt-0041,2026-12-25T10:02:00Z,agt-remb-01,agent,proposition_emise,dos-1001,prop-1001,\r\nevt-0042,2026-12-25T10:20:00Z,usr-salma,gestionnaire,decision_validee,dos-1001,prop-1001,\r\n"
}
```

- **Erreurs possibles :** `400 REQUETE_INVALIDE` (format ou filtre invalide), `401 IDENTITE_REQUISE`, `403 DROIT_REFUSE`, `422 VALIDATION_ECHOUEE` (plage ou périmètre invalide), `503 ERREUR_RESEAU_SIMULEE`, `500 ERREUR_INTERNE`.
- **Règles métier :** auditeur autorisé uniquement. L’export respecte exactement les filtres et le périmètre de `GET /evenements`, inclut les liens entre événements, et échappe correctement les champs CSV. Les filtres restent à la charge de l’interface et ne sont pas perdus en cas d’erreur. Le contenu d’export est un instantané cohérent du journal au moment de la requête. L’export n’efface ni ne modifie les événements.

## 6. Transitions et cohérence métier

| État courant | Opération humaine | État résultant | Condition principale |
|---|---|---|---|
| `en_attente` | Valider, corriger ou rejeter | `traite` | Version courante ; dossier complet pour valider ; motif pour corriger/rejeter. |
| `en_attente` | Escalader | `en_expertise` | Version courante ; expert et motif valides. |
| `en_expertise` | Décision de l’expert destinataire | `traite` | Expert connecté, dossier assigné, version courante. |
| `traite` | Annulation éligible | `en_attente` | Auteur initial, moins de 24 h, dossier inchangé et non contesté. |
| `traite` | Contestation reçue | `conteste` | Événement de contestation ; décision initiale préservée. |

Toute transition qui modifie le dossier incrémente sa version. Toute réponse `409 VERSION_OBSOLETE` inclut la version courante, afin que l’interface puisse actualiser sans perdre les champs saisis. La chronologie conserve les décisions, événements, configurations et changements de droits sans opération de suppression.

## 7. Endpoint d’annulation : contrat à confirmer

La route `POST /decisions/:id/annulation` est requise par le périmètre. Le cahier des charges spécifie ses conditions (auteur, moins de 24 h, dossier non modifié et non contesté) et l’ajout d’un événement, mais ne détaille pas la forme de sa requête. Le contrat proposé est :

#### `POST /decisions/:id/annulation`

- **Objectif :** annuler une décision éligible sans effacer ni réécrire l’événement initial.
- **Paramètre de chemin :** `id`, identifiant de la décision initiale.
- **En-têtes :** `X-Utilisateur-Id`, `Idempotency-Key`.
- **Requête JSON :**

```json
{
  "versionDossierExaminee": 3,
  "motif": "Justificatif complémentaire reçu après la décision."
}
```

- **Réponse `200` :**

```json
{
  "decisionInitiale": {
    "id": "dec-5001",
    "dossierId": "dos-1001",
    "action": "valider",
    "resultat": "remboursement_accorde",
    "auteurId": "usr-salma",
    "date": "2026-12-25T10:20:00Z",
    "annulationEvenementId": "evt-0070"
  },
  "dossier": {
    "id": "dos-1001",
    "reference": "REM-2026-0001",
    "statut": "en_attente",
    "version": 4
  },
  "evenement": {
    "id": "evt-0070",
    "type": "decision_annulee",
    "acteurId": "usr-salma",
    "roleActeur": "gestionnaire",
    "dateAction": "2026-12-25T10:40:00Z",
    "dateReception": "2026-12-25T10:40:00Z",
    "dossierId": "dos-1001",
    "lieA": "dec-5001",
    "motif": "Justificatif complémentaire reçu après la décision.",
    "details": { "versionDossierAvant": 3, "versionDossierApres": 4 }
  }
}
```

- **Erreurs possibles :** erreurs communes ; `409 VERSION_OBSOLETE`, `409 ANNULATION_IMPOSSIBLE` (hors délai, autre auteur, dossier modifié ou contesté), `422 VALIDATION_ECHOUEE` (motif vide), `503 ERREUR_RESEAU_SIMULEE`.
- **Règles métier :** l’auteur doit être celui de la décision initiale ; l’annulation est autorisée dans les 24 heures, si le dossier n’a pas changé depuis cette décision et n’est pas contesté. Le motif est proposé comme obligatoire pour l’audit et doit être validé collectivement. L’annulation ajoute un événement lié, conserve la décision et remet le dossier en attente avec une nouvelle version. Une décision annulée est exclue du calcul d’acceptation.

## 8. Points à valider collectivement avant implémentation

1. **Annulation :** confirmer si le motif est obligatoire et le sens exact de « dossier inchangé » (aucun changement depuis la décision initiale, à l’exception de l’événement d’annulation).
2. **Périmètres et matrice de droits :** confirmer les périmètres initiaux attribués à Salma et Noura, ainsi que les droits de lecture opérationnelle de l’administrateur et des gestionnaires sur les événements.
3. **Décisions d’expert :** confirmer si le membre expert prend une décision via la même action `POST /dossiers/:id/decisions` (proposition initiale conservée) et quelles actions lui sont permises après escalade.
4. **Validation en lot :** confirmer que les lots ne font que valider une proposition sans modification, et que les dossiers incomplets sont exclus avec un résultat individuel plutôt que de faire échouer tout le lot.
5. **Configuration des règles :** confirmer que toute règle modifiée doit être testée avant activation, et si un conflit empêche toujours l’activation ou peut être accepté avec une justification.
6. **Exports :** confirmer si le prototype doit retourner le CSV dans `contenuCsv` (contrat JSON proposé) ou simuler un téléchargement séparé. Aucune route additionnelle n’est définie ici.
7. **Effet des droits :** décider si certaines protections supplémentaires sont requises, par exemple interdire le retrait du dernier administrateur habilité.
8. **Jeu de démonstration :** confirmer l’usage des références, noms et valeurs fictifs des exemples comme données de départ ou leur remplacement par le jeu de données commun de l’équipe.

## 9. Scénario de référence inter-vues

1. Le gestionnaire lit `GET /dossiers`, puis ouvre `GET /dossiers/dos-1001`. Il voit une proposition IA `prop-1001`, ses faits et `versionRegles: 3`.
2. Le gestionnaire choisit explicitement `valider` et envoie `POST /dossiers/dos-1001/decisions` avec `versionExaminee: 2`. La réponse crée `dec-5001`, passe le dossier à `traite` version 3 et ajoute `evt-0042`.
3. L’auditrice retrouve le même `evt-0042` via `GET /evenements` et peut l’inclure dans `GET /exports`. Une contestation éventuelle apparaît dans `GET /contestations` sans altérer la décision initiale.
4. L’administrateur modifie une configuration avec une nouvelle version après un essai. La proposition déjà consultée conserve `versionRegles: 3` ; seule une proposition ultérieure peut référencer la nouvelle version.

Ce flux est une illustration de contrats, pas une exécution automatique : seules les requêtes d’action humaines créent des décisions métier.
