# Backend simulé M1 — intégration

Les données de départ sont dans `Backend/data/` et le catalogue IA dans `Backend/ai/`. Les handlers MSW consomment ces fichiers depuis `Frontend/src/mocks/data/index.ts`, complètent les propositions par leurs faits et sources et partagent un état versionné dans `localStorage` (`uc04.mock-state.v1`). Une décision est toujours créée par une requête humaine explicite.

## Intégration avec le socle de M4

Le dépôt ne contient actuellement ni manifest frontend, ni socle React/Vite, ni MSW. L’installation de dépendances a été proposée puis refusée ; aucun paquet ni manifest n’a été créé. Les sources importent MSW v2 et devront être raccordées au manifest frontend commun de l’équipe.

Après installation et initialisation MSW autorisées par l’équipe :

1. Générer le worker public MSW v2 dans le dossier public servi par Vite (`npx msw init public --save`).
   Le tsconfig partagé doit aussi activer `resolveJsonModule` pour charger les fixtures JSON sans les dupliquer dans `Frontend/`.
2. Avant le rendu React, démarrer le worker :

   ```ts
   import { startMockApi } from "./mocks/browser";

   await startMockApi();
   ```

3. Les appels utilisent les routes du contrat et l’en-tête `X-Utilisateur-Id`. Les écritures non idempotentes fournissent aussi `Idempotency-Key`.
4. Ajouter `<uc04-demo-panel></uc04-demo-panel>` à l’écran de démonstration et appeler `registerDemoPanel()` une fois côté navigateur depuis `./mocks/demo-panel`.

`browser.ts` exporte un worker unique pour les vues ; chaque profil lit et écrit le même stockage local sur une même origine. Les modifications de droits, décisions, contestations, configurations et événements y restent donc cohérentes entre les vues.

## Routes couvertes

Les 18 routes du contrat sont enregistrées dans `Frontend/src/mocks/handlers.ts` : dossiers (liste/détail/décision), annulation, lots, escalades (création/liste), configuration d’agent (lecture/modification/essai/suspension/reprise), droits (lecture/modification), indicateur d’acceptation, journal, contestations et export CSV.

Le contrôle de version renvoie `409 VERSION_OBSOLETE`. Les décisions et lots utilisent une file d’écriture dans l’onglet et des clés d’idempotence conservées en stockage. Les lots refusent plus de 10 dossiers et renvoient un résultat individuel pour chaque dossier ; un dossier incomplet ne peut pas être validé. L’annulation ajoute un événement et garde la décision. La matrice ne peut accorder de permission structurellement interdite. Les essais de règles ne publient rien ; une configuration conflictuelle n’est pas activable.

Le panneau de démonstration permet de créer une nouvelle proposition IA sans décision, de déclencher une erreur réseau sur la prochaine requête, d’incrémenter une version pour provoquer un conflit et de réinitialiser les données locales. Les événements de démonstration restent traçables.

## Vérification sans installation

Node.js 24 est requis pour l’exécution native des tests TypeScript par suppression des types :

```powershell
node --test Frontend\tests\*.test.mjs
```

Ces tests couvrent le graphe des fixtures, les cas de données, les permissions et la formule d’acceptation. Les handlers MSW n’ont pas pu être démarrés ni testés en navigateur sans la dépendance, le worker public et le socle partagé ; cette validation reste à faire après intégration par l’équipe.

## Limites connues

- L’identité est simulée par `X-Utilisateur-Id` ; elle ne remplace pas une authentification.
- Le worker écrit dans `localStorage` et sérialise les mutations dans un seul contexte JavaScript. `localStorage` n’offre pas de verrou atomique entre plusieurs onglets ou navigateurs.
- Les fichiers justificatifs sont des métadonnées et URL fictives ; aucun document réel n’est servi.
- Le simulateur de règles est déterministe et volontairement borné ; il ne lance aucun modèle d’IA et n’interprète pas un moteur de règles général.
- Le contrat précise que la forme de l’annulation, le périmètre des événements, le traitement des lots et le téléchargement CSV doivent encore être confirmés collectivement. Le code suit les choix proposés dans le contrat.
