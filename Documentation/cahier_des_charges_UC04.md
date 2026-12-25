# WORKSHOP IHM — CAHIER DES CHARGES

## Supervision d’agents IA métier

**USE CASE 04**

Gestionnaire • Administrateur • Auditeur

---

## BIENVENUE

### Introduction

Des agents d’IA traitent des dossiers : demandes de remboursement, factures, réclamations clients. Chaque décision proposée est validée, corrigée ou rejetée par un opérateur humain.

Concevoir une plateforme commune à trois vues : le gestionnaire examine les propositions et décide, l’administrateur configure les agents et leurs droits, l’auditeur reconstitue les décisions. Les profils partagent des dossiers et un historique cohérents.

### ENJEUX UX

**04 — INTELLIGENCE ARTIFICIELLE**

Rendre une décision de l’IA intelligible, prévenir les validations automatiques par lassitude, assurer la traçabilité de chaque action.

---

## USE CASE 04 — Présentation du cas

### ENJEUX UX

Rendre une décision de l’IA intelligible, prévenir les validations automatiques par lassitude, assurer la traçabilité de chaque action.

> Référence : Programme Interface-Homme Machine, cas d’usage 04, page 7.

---

## CADRAGE FONCTIONNEL

### Périmètre et réalisation

#### Périmètre fonctionnel de référence

Vue gestionnaire : file des décisions proposées, justification et pièces du dossier, validation, correction ou rejet, validation groupée et annulation, escalade vers un expert. Vue administrateur : seuils d’autonomie de l’agent, règles métier et exceptions, droits par profil, taux d’acceptation des décisions, suspension d’un agent. Vue auditeur : journal exhaustif des décisions, traçabilité des validations (auteur, date), recherche et filtres, décisions contestées, export pour audit.

#### Cadre de réalisation du workshop

Livrer une application navigable avec backend simulé et dossiers fictifs. Les propositions et justifications peuvent être préenregistrées ; aucun modèle d’IA ni traitement de données réelles n’est imposé. Toute décision métier proposée reste soumise à une intervention humaine explicite.

Les fonctions et critères proviennent du programme, page 7. Les personas, statuts, champs et règles de recette ci-dessous constituent des propositions de mise en œuvre. Les seuils configurables portent sur l’assistance et l’orientation des dossiers ; ils ne suppriment pas la validation humaine exigée par le cas.

**03 VUES** — De la proposition IA à la décision tracée.

---

## WEB ET UTILISATEUR MÉTIER

### Vue gestionnaire

**Persona proposé :** Salma, gestionnaire de dossiers métier sur le web, traite une file importante sans expertise en IA. Sa tâche clé est de comprendre une proposition et ses pièces avant de valider, corriger, rejeter ou solliciter un expert.

#### G01 — Consulter la file des propositions

Afficher référence, type de dossier, agent, proposition, état et date. Filtrer et rechercher sans perdre la sélection lors des mises à jour. Distinguer en attente, déjà traité, escaladé et contesté. Une nouvelle proposition ne remplace pas silencieusement celle en cours d’examen.

#### G02 — Comprendre justification et pièces

Présenter la décision proposée, les faits utiles, les règles appliquées et les pièces consultables. Relier chaque élément aux sources disponibles. Signaler une pièce manquante ou une justification insuffisante. Employer un vocabulaire métier compréhensible sans exiger la lecture de traces techniques.

#### G03 — Valider, corriger ou rejeter

Afficher des actions distinctes sans sélection par défaut. Avant confirmation, présenter décision et conséquences. Une correction conserve la proposition initiale et demande la nouvelle décision ; un rejet conserve son motif. Tracer auteur, date, version examinée et résultat confirmé.

#### G04 — Valider un groupe et annuler

La sélection est explicite et jamais présélectionnée. Présenter nombre, périmètre et synthèse des dossiers ; exclure les dossiers incomplets ou modifiés. Confirmer le lot puis afficher le résultat par dossier. L’annulation crée un événement lié à l’action initiale et restitue un état cohérent sans effacer l’historique.

#### G05 — Escalader vers un expert

Choisir un destinataire, préciser le motif et transmettre les pièces nécessaires. Confirmer l’envoi et montrer l’état du traitement. Une escalade laisse le dossier en attente d’expertise ; elle ne vaut ni validation ni rejet. Une erreur de transmission conserve le travail.

#### Familles d’écrans à couvrir

File et filtres • Détail et pièces • Décision et confirmation • Lot et résultats • Annulation • Escalade et suivi.

---

## CONFIGURATION ET SUPERVISION

### Vue administrateur

**Persona proposé :** Amine, administrateur fonctionnel, utilise une interface web de configuration. Sa tâche clé est de définir un fonctionnement maîtrisé des agents et de pouvoir suspendre un agent sans perdre les dossiers déjà produits.

#### A01 — Régler les seuils d’autonomie

Décrire le rôle et l’unité de chaque seuil, la plage autorisée et son effet. Comparer ancienne et nouvelle valeur avant confirmation. Les seuils orientent l’assistance ou l’escalade ; toutes les décisions métier restent revues par un humain. Dater et versionner la configuration.

#### A02 — Définir règles et exceptions

Créer ou modifier une règle avec conditions, résultat attendu et exception. Signaler les champs invalides et conflits détectés. Montrer les changements avant activation et permettre leur essai sur un dossier fictif. Conserver la version applicable aux décisions déjà proposées.

#### A03 — Gérer les droits par profil

Présenter une matrice lisible des fonctions et périmètres autorisés. Confirmer les modifications sensibles et en montrer l’effet. Le gestionnaire traite ses dossiers, l’administrateur configure et l’auditeur consulte. Une action interdite reste bloquée et expliquée dans les parcours simulés.

#### A04 — Suivre le taux d’acceptation

Définir période et dénominateur : propositions traitées, validées sans modification, corrigées et rejetées. Filtrer par agent et type de dossier, distinguer absence de données et taux nul. Le taux décrit l’usage ; il ne mesure pas à lui seul la qualité des décisions.

#### A05 — Suspendre un agent

Afficher l’agent, le motif et l’effet de la suspension avant confirmation. Dans le prototype, empêcher ses nouvelles propositions et conserver les dossiers existants à examiner. Montrer le nouvel état et l’auteur de l’action. Une reprise éventuelle constitue une action distincte et tracée.

#### Familles d’écrans à couvrir

Agents et états • Seuils • Règles et exceptions • Droits • Acceptation • Suspension et confirmation.

---

## CONFORMITÉ ET TRAÇABILITÉ

### Vue auditeur

**Persona proposé :** Leïla, auditrice conformité sur le web, doit retrouver qui a décidé quoi et à partir de quels éléments. Sa tâche clé est de reconstituer un dossier, vérifier ses validations et exporter les événements du périmètre autorisé.

#### U01 — Consulter le journal exhaustif

Présenter les propositions, validations, corrections, rejets, lots, annulations et escalades. Relier les changements de règles, droits et suspensions aux événements concernés. Le journal conserve les événements successifs ; une correction ne réécrit pas le passé.

#### U02 — Vérifier auteur et date

Afficher acteur humain ou agent, rôle, horodatage et identifiant de l’événement. Relier décision initiale, version des règles et action humaine finale. Distinguer heure de l’action et heure de réception si nécessaire. Une information absente est indiquée explicitement.

#### U03 — Rechercher et filtrer

Rechercher par référence et filtrer par période, agent, auteur, type d’action ou état. Conserver le contexte lors de l’ouverture du détail. Afficher le périmètre, le nombre de résultats, les filtres actifs et une remise à zéro. Un résultat vide propose des pistes de recherche.

#### U04 — Examiner les décisions contestées

Identifier la décision concernée, le motif, les pièces et l’état de la contestation. Reconstituer l’enchaînement sans altérer la décision initiale. Le traitement métier reste confié au profil habilité ; l’auditeur consulte le suivi et les corrections éventuellement intervenues.

#### U05 — Exporter pour audit

Choisir filtres et période, vérifier le périmètre puis exporter. Inclure références, actions, auteurs, dates et liens entre événements. Confirmer la disponibilité du fichier et traiter une erreur sans perdre les filtres. Les résultats exportés correspondent aux événements affichés.

#### Familles d’écrans à couvrir

Journal • Chronologie du dossier • Recherche et filtres • Contestations • Préparation et téléchargement de l’export.

---

## SOCLE COMMUN

### Données et cohérence

| Objet partagé | Données minimales proposées |
|---|---|
| Dossier métier | Référence, type, statut, pièces, périmètre et version. |
| Proposition IA | Agent, décision suggérée, justification, faits sources, date et version de règles. |
| Décision humaine | Proposition examinée, auteur, date, action, résultat et motif. |
| Lot et annulation | Sélection, confirmation, résultat par dossier et événement compensatoire lié. |
| Configuration et droits | Seuils, règles, exceptions, profils, version et état de l’agent. |
| Journal et contestation | Événement, acteur, date, références liées, motif, pièces et état de traitement. |

#### Règles de cohérence

Un identifiant stable relie dossier, proposition, décision et événements. Toute validation porte sur une version connue ; une modification concurrente impose une nouvelle lecture. Une annulation conserve l’action d’origine. Journal, indicateurs et export utilisent le même périmètre et les mêmes périodes.

#### Accès par profil

Les droits et périmètres sont explicites dans les trois vues. L’auditeur consulte sans modifier les décisions ; l’administrateur ne reçoit pas implicitement les droits métier. La connexion est simulée, mais les restrictions restent vérifiables. Les événements fictifs du journal ne sont pas supprimables depuis les interfaces.

---

## ROBUSTESSE DE LA PLATEFORME

### États et retours attendus

| Situation | Comportement attendu |
|---|---|
| Chargement ou file vide | Indiquer l’attente ou l’absence de proposition ; préserver les filtres. |
| Pièce ou justification manquante | Expliquer l’absence et proposer correction ou escalade avant décision. |
| Version modifiée ou déjà traitée | Bloquer la validation périmée, montrer le nouvel état et conserver le brouillon. |
| Lot partiellement traité | Présenter succès et échecs par dossier ; ne relancer que les éléments éligibles. |
| Erreur réseau ou double clic | Distinguer envoi et confirmation ; éviter le doublon et permettre la reprise. |
| Seuil invalide, droit refusé, agent suspendu | Expliquer le blocage et les actions autorisées sans perdre les données. |
| Annulation impossible ou export échoué | Donner le motif, conserver l’historique et permettre une action adaptée. |

**Jeu fictif proposé :** remboursements, factures et réclamations, deux agents IA, deux gestionnaires, un administrateur et une auditrice. Inclure une proposition complète, une pièce absente, un lot partiellement modifié, une annulation et une décision contestée. Les justifications et événements sont des données de démonstration.

---

## CRITÈRES CENTRAUX

### Exigences de conception

#### 01 — Contrôle explicite

Aucune validation précochée ni déclenchée à l’ouverture. Les actions individuelles, groupées et sensibles exigent un choix clair puis un retour sur leur résultat. Limiter le périmètre des lots et prévoir une revue des exceptions pour prévenir les validations par lassitude.

#### 02 — Signifiance des codes

Distinguer visuellement et verbalement proposition IA, décision humaine, état du dossier et état de l’agent. Les libellés Valider, Corriger, Rejeter et Annuler ont un sens constant. Une couleur ou un score isolé ne suffit pas à expliquer une décision.

#### 03 — Homogénéité

Partager composants, vocabulaire, formats de dates, filtres et confirmations entre vues. Conserver la même référence et la même chronologie du dossier. Les différences d’actions reflètent les droits du profil, sans modifier le sens des statuts.

### ACCESSIBILITÉ ET LANGUES

Exigences communes : WCAG 2.2 AA, français et arabe, affichage adaptatif, clavier sur le web et états chargement, vide et erreur. Vérifier focus, contrastes, zoom, libellés et lecture des pièces. Les états combinent texte et icône ; les tableaux sont lisibles sans dépendre de la couleur et disposent de filtres accessibles.

---

## VALIDATION DU PARCOURS

### Scénarios de recette

**01** — Le gestionnaire ouvre une proposition et retrouve justification et pièces. Une pièce absente est visible ; aucune décision n’est validée automatiquement à l’ouverture.

**02** — Il corrige ou rejette avec motif, puis valide un autre dossier après confirmation. Une version modifiée entre lecture et confirmation bloque l’action périmée et invite à relire.

**03** — Il sélectionne un lot, vérifie le périmètre et confirme. Un échec partiel est détaillé. L’annulation d’une action éligible ajoute un événement lié sans effacer l’historique.

**04** — Il escalade un dossier vers un expert. La confirmation d’envoi est distincte du traitement ; une interruption réseau conserve la saisie et évite les doubles transmissions.

**05** — L’administrateur corrige un seuil invalide, active une règle et suspend un agent. Les changements sont tracés, les dossiers existants restent accessibles et la revue humaine reste obligatoire.

**06** — L’auditrice filtre le journal, reconstitue une contestation puis exporte. Auteurs, dates, propositions, corrections et annulations concordent ; le taux d’acceptation retrouve les mêmes décisions.

#### CONDITION DE RÉUSSITE

Le parcours relie les trois vues, une décision individuelle, un lot et un contrôle de configuration. La démonstration montre une erreur corrigée, une annulation et une contestation retraçables. Un test utilisateur vérifie que proposition IA et décision humaine ne sont pas confondues.

---

## RENDU FINAL

### Dossier de projet

**J15 — Gel du code et remise du dossier final**

Remettre un dossier structuré en trois volets avec les liens vers le dépôt Git, l’application et les supports de restitution.

#### 01 — Volet 1 : Conception

Étude du marché avec benchmark de solutions de supervision IA et de traitement de dossiers : comparer explications, contrôle humain, lots, annulations et audit. Identifier forces, limites et pistes d’amélioration. Joindre cahier des charges technico-fonctionnel, trois personas, tâches clés, parcours, maquettes, prototype et design system.

#### 02 — Volet 2 : Réalisation

Dépôt Git, documentation technique, cahier de recette et guide utilisateur. Décrire backend simulé, données, rôles, prérequis et lancement. Documenter statuts, versions, annulations, journal et calcul du taux d’acceptation.

Consigner résultats attendus et obtenus, anomalies et corrections. Joindre les tests ergonomiques de compréhension et de validation groupée. Documenter l’IA générative : outils, usages, productions, vérifications et adaptations réalisées par l’équipe.

#### 03 — Volet 3 : Restitution

Présentation et vidéo de démonstration de 3 à 5 minutes. Montrer les trois vues, une décision expliquée, un lot, une erreur corrigée et son historique. Justifier les choix IHM, notamment la prévention des validations par lassitude, et présenter les résultats des tests et les limites.

---

## ACCOMPAGNEMENT

### Points vérifiés par les formateurs

#### Suivi 1 — Conception

- Le cahier des charges et le benchmark du marché sont validés.
- Chaque profil dispose d’un persona et d’une tâche clé.
- Les parcours couvrent les quinze fonctionnalités du programme.
- Les vues partagent un design system commun.
- Les choix expliquent contrôle humain, codes et cohérence.

#### Suivi 2 — Réalisation

- Les trois vues sont navigables de bout en bout.
- Erreurs, états vides, lots et annulations sont pris en charge.
- L’application fonctionne en arabe et au clavier.
- Le recours à l’IA générative est documenté.

**COMPRENDRE, DÉCIDER ET TRACER**
