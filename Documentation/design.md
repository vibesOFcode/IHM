# Design System — UC04 : Supervision d’agents IA métier

> **Référence unique de conception UI / UX** pour les trois vues de la plateforme (**Vue gestionnaire**, **Vue administrateur**, **Vue auditeur**), alignée sur [`cahier_des_charges_UC04.md`](./cahier_des_charges_UC04.md), la norme **WCAG 2.2 AA** et les **8 critères ergonomiques de Bastien & Scapin**.
> Planche interactive associée : [`design.html`](./design.html) • Tokens CSS source : [`../Frontend/src/design/tokens.css`](../Frontend/src/design/tokens.css).

---

## 1. Atmosphère visuelle & philosophie de conception

La plateforme est conçue en mode **Operate** (outil métier quotidien à haute responsabilité décisionnelle) :

- **Caractère** : *Précision éditoriale et calme opérationnel.* Un bandeau de commande sombre en ardoise obsidienne ancre la navigation globale, tandis que l’espace d’examen repose sur un fond minéral albâtre lumineux et des feuillets blancs à élévation subtile.
- **Densité maîtrisée** : Suffisamment dense pour parcourir une file de dossiers sans effort (chiffres tabulaires, statuts scannables), suffisamment aérée dans la zone d’examen pour relire une justification IA et ses justificatifs sans surcharge cognitive.
- **Principe directeur anti-lassitude** : La hiérarchie visuelle sépare physiquement et chromatiquement ce qui est **suggéré par l’IA** (recommandation non contraignante) de ce qui est **décidé par un humain** (acte tracé et imputable). Aucune validation n’est jamais présélectionnée ni déclenchée à l’ouverture.

---

## 2. Palette chromatique, rôles sémantiques & contrastes WCAG 2.2 AA

Chaque couleur possède un rôle fonctionnel strict. **Aucune couleur n’est jamais utilisée seule** : tout état associe systématiquement une **icône**, un **libellé textuel**, une **bordure complète** et une **teinte de surface**.

### 2.1 Surfaces & structure neutre

| Nom descriptif | Token CSS | Valeur Hex | Rôle fonctionnel | Contraste texte |
|---|---|---|---|---|
| **Ardoise Obsidienne** | `--uc04-nav-bg` | `#111824` | Bandeau de navigation global & dock de lot | `#F8FAFC` : **17,8 : 1** |
| **Ardoise Élevée** | `--uc04-nav-surface` | `#1B2536` | Contrôles secondaires du bandeau sombre | `#F8FAFC` : **14,5 : 1** |
| **Pierre Albâtre** | `--uc04-paper` | `#EEF0EC` | Toile de fond de l’espace de travail | `#111827` : **15,2 : 1** |
| **Lin Minéral** | `--uc04-panel` | `#F7F8F6` | Panneau de file, zones secondaires, en-têtes de tableau | `#111827` : **16,6 : 1** |
| **Feuillet Pur** | `--uc04-sheet` | `#FFFFFF` | Fiche dossier, justificatif, formulaires actifs, modales | `#111827` : **17,4 : 1** |
| **Encre Charbon** | `--uc04-ink` | `#111827` | Titres, références, montants, texte principal (jamais `#000000`) | — |
| **Ardoise Secondaire** | `--uc04-ink-2` | `#475467` | Métadonnées, descriptions, aides contextuelles | sur `#FFFFFF` : **7,6 : 1** |
| **Filet Structurel** | `--uc04-rule` | `#DDE2DC` | Séparateurs 1 px entre panneaux et lignes | — |
| **Bordure Contrôle** | `--uc04-rule-strong` | `#BCC5BC` | Contours des champs, boutons neutres et cartes actives | — |

### 2.2 Couleurs sémantiques strictes (IA vs Humain vs États)

| Domaine sémantique | Texte / Accent | Surface | Bordure | Contraste texte/surface | Rôle exclusif |
|---|---|---|---|---|---|
| **Décision humaine (Primaire)** | **Émeraude Viridien** `#0D6E5E` (`#085044` fort) | `#E6F4F1` | `#8CC7BA` | **6,9 : 1** (`#085044` / `#E6F4F1`) | Bouton primaire *Valider*, décisions humaines attribuées, état *Traité*, anneaux de focus |
| **Proposition IA (Non décisionnelle)** | **Violet Iris Royal** `#5B35D5` (`#4523B2` fort) | `#F4F1FE` → `#EBE5FD` | `#C4B5FD` | **6,1 : 1** (`#5B35D5` / `#F4F1FE`) | Réservé **exclusivement** aux suggestions des agents IA (même en cas de rejet proposé) |
| **Attente / Vigilance / Conflit** | **Ambre Bruni** `#924F00` | `#FEF5E7` | `#E7C285` | **6,1 : 1** | Statut *En attente*, avertissement de règle en conflit, dossier exclu d’un lot |
| **Rejet / Pièce manquante** | **Carmin Oxyde** `#B4232A` | `#FDF0EF` | `#EBAEB0` | **5,4 : 1** | Action *Rejeter*, annulation confirmée, pièce obligatoire manquante, erreur bloquante |
| **Expertise / E-mail d’escalade** | **Cobalt Profond** `#1E4E8C` | `#ECF3FC` | `#A8C5EB` | **7,4 : 1** | Statut *En expertise*, escalade par e-mail vers un expert, aperçu d’e-mail envoyé |
| **Contestation** | **Prune Bordeaux** `#8E1D55` | `#FBEBF3` | `#E3A9C6` | **6,6 : 1** | Statut *Contesté* et bandeau de contestation client |

---

## 3. Séparation sémantique obligatoire (Signifiance des codes)

Pour empêcher toute confusion entre ce que propose l’IA et ce que valide l’opérateur humain :

1. **Proposition IA** : Toujours identifiée par l’icône `Sparkles`, le ton violet iris (`--uc04-ai`) et la mention explicite *"Recommandation non décisionnelle"*. Ne décrit jamais l’état du dossier.
2. **Décision humaine** : Toujours attribuée à un nom humain (`Validé par Salma El Idrissi`), avec icône humaine (`UserCheck`, `PenLine`, `XCircle`), date et version examinée. N’utilise jamais le violet IA.
3. **État du dossier** : Décrit le cycle de vie (`En attente`, `En expertise`, `Traité`, `Contesté`), indépendamment de la proposition IA.
4. **État de l’agent** : `Agent actif` ou `Agent suspendu`. La suspension bloque l’émission de nouvelles propositions sans masquer ni altérer les dossiers existants.

---

## 4. Typographie, échelle & bilinguisme FR / AR (RTL)

### 4.1 Familles typographiques

- **Interface & corps (Latin)** : `Golos Text` — néo-grotesque institutionnelle conçue pour les interfaces numériques de haute lisibilité, avec un rendu très net des diacritiques français et un crénage maîtrisé sur les titres (`-0.025em`). *Les polices surexposées (`Inter`, `Roboto`, `Plus Jakarta Sans`, `Space Grotesk`) sont volontairement écartées.*
- **Interface & corps (Arabe)** : `IBM Plex Sans Arabic` — harmonisé en graisse et en hauteur d’x avec `Golos Text`.
- **Références, identifiants & chiffres** : `JetBrains Mono` avec `font-feature-settings: "zero" 1` et `font-variant-numeric: tabular-nums`.

### 4.2 Échelle typographique

| Token | Taille | Graisse | Interlignage | Usage |
|---|---|---|---|---|
| `--uc04-text-2xl` | `24px` (`1.5rem`) | `700` | `1.15` | Référence du dossier ouvert dans l’en-tête |
| `--uc04-text-xl` | `20px` (`1.25rem`) | `800` | `1.2` | Montant principal du dossier |
| `--uc04-text-lg` | `16px` (`1rem`) | `700` | `1.35` | Titres de colonnes et de sections principales |
| `--uc04-text-md` | `14px` (`0.875rem`) | `400` / `600` | `1.55` | Justification métier (mesure max `68ch`), corps de texte |
| `--uc04-text-sm` | `13px` (`0.8125rem`) | `500` / `600` | `1.4` | Boutons, tableaux, lignes de file, faits extraits |
| `--uc04-text-xs` | `12px` (`0.75rem`) | `500` / `600` | `1.35` | Badges, métadonnées, horodatages, aides de champ |

### 4.3 Règles BiDi / RTL (`dir="rtl"`)

- **Propriétés CSS logiques** : Toutes les marges, bordures et positions utilisent `inline-start`, `inline-end`, `block-start`, `block-end` pour un miroir géométrique parfait sans CSS dupliqué.
- **Isolation LTR obligatoire** :
  - `.uc04-reference` (`REM-2026-0001`, `FAC-2026-0002`, `evt-0042`, adresses e-mail) impose `direction: ltr; unicode-bidi: isolate;`.
  - `.uc04-money` (`1 250,50 MAD`) impose `direction: ltr; unicode-bidi: isolate; font-variant-numeric: tabular-nums;` pour éviter le renversement de devise en arabe.
- **Persistance des brouillons** : Le changement de langue `FR ↔ العربية` s’effectue à chaud sans démonter les formulaires ni perdre les motifs saisis.
- **100 % des libellés traduits** : Y compris les noms d’agents, types de pièces, faits extraits, règles métier et justifications de démonstration (`domain-glossary.ts`), avec `dir="auto"` pour les textes libres saisis par l’utilisateur.

---

## 5. Architecture de mise en page, espacements & élévation

- **Bandeau de commande** : Hauteur `58px`, sticky en haut (`z-index: 40`), réunissant le contexte `UC04`, le sélecteur des 3 vues, le profil simulé et ses périmètres, le popover du mode démonstration et le sélecteur `FR / العربية`.
- **Disposition maître-détail (Desktop `>= 1100px`)** : Grille CSS `minmax(390px, 448px) minmax(0, 1fr)` sur `calc(100dvh - 59px)` avec défilement indépendant de la file et du bureau d’examen.
- **Bureau d’examen `56 / 44` (`>= 1280px`)** : Colonne gauche (56 %) dédiée à la *Proposition IA*, à la *Zone de décision humaine* et à l’*Historique* ; colonne droite (44 %) dédiée à la *Visionneuse de pièces sticky* (`inset-block-start: 112px`).
- **Adaptation mobile & tablette (`< 1100px`)** : Bascule en vue unique file ou détail avec bouton explicite *"Retour à la file"*, et passage des grilles 2 colonnes en 1 colonne sous `640px`.
- **Échelle d’espacement** : Pas de 4 px (`4`, `8`, `12`, `16`, `24`, `32px`).
- **Hiérarchie de rayons** : Badges `5px`, contrôles & champs `8px`, panneaux & fiches `12px`, modales `14px`.
- **Élévation teintée** : Ombres douces ancrées sur `#111827` (`--uc04-shadow-xs` à `--uc04-shadow-pop`), plus reflet interne subtil (`inset 0 1px 0 rgba(255,255,255,0.22)`) sur les CTA primaires.

---

## 6. Système de mouvement & micro-interactions

Inspiré de l’ingénierie d’interaction de précision : **chaque animation a une fonction cognitive** (retour tactile, continuité spatiale, indication d’état) et respecte les budgets de latence.

### 6.1 Courbes & constantes

```css
--uc04-ease-out: cubic-bezier(0.23, 1, 0.32, 1);     /* Entrées, retours boutons, révélations */
--uc04-ease-in-out: cubic-bezier(0.77, 0, 0.175, 1); /* Déplacements à l’écran */
--uc04-ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);  /* Tiroirs et panneaux glissants */
```

### 6.2 Règle de fréquence & chorégraphie par composant

| Surface / Interaction | Outil | Propriétés | Timing / Ressort | Intention UX |
|---|---|---|---|---|
| **Navigation clavier file (`↑`/`↓`)** | Aucun | — | **0 ms (instantané)** | Action répétée 100×/jour : aucune latence tolérée |
| **Pression bouton (`:active`)** | CSS transition | `transform` (`scale(0.97) translateY(1px)`) | `140ms var(--uc04-ease-out)` | Retour physique immédiat confirmant le clic |
| **Onglets file & bascule FR/AR** | Motion `layoutId` | `transform` (pillule glissante) | `spring (duration: 0.32s, bounce: 0.14)` | Continuité spatiale entre vues/statuts |
| **En-tête dossier au défilement** | Scroll listener + CSS | `padding`, `box-shadow`, `backdrop-filter: blur(12px)` | `200ms var(--uc04-ease-out)` | Maintien du contexte (référence + montant + statut) pendant la lecture |
| **Ouverture d’un dossier** | Motion (non uniforme) | `opacity`, `translateY` (`8px → 6px → 4px`) | Lead `0ms`, Support `30–45ms`, Historique `80ms` (`< 260ms` total) | Lecture hiérarchisée sans jamais bloquer l’interaction |
| **Révélation formulaire de décision** | `AnimatePresence` | `opacity`, `translateY(6px → 0)` | `200ms var(--uc04-ease-out)` | Passage fluide du choix explicite au récapitulatif |
| **Lien Fait → Pièce (Spotlight)** | Motion + ring CSS | `opacity`, `scale(0.99 → 1)`, pulse `1.015` | `180ms` + `350ms` | Guidage visuel direct entre preuve et justification |
| **Dock flottant de lot** | `AnimatePresence` | `opacity`, `translateY(18px → 0)`, `scale(0.97 → 1)` | `spring (duration: 0.34s, bounce: 0.14)` | Présence non intrusive dès qu’au moins 1 dossier est coché |
| **Popover Mode démo** | `AnimatePresence` | `opacity`, `scale(0.95 → 1)` depuis le déclencheur | `180ms var(--uc04-ease-out)` | Ancrage `transform-origin: top right` (LTR) / `top left` (RTL) |
| **Modales `<dialog>`** | CSS `@starting-style` | `opacity`, `scale(0.96 → 1)` + backdrop blur | `220ms var(--uc04-ease-out)` | Centrées, non ancrées à un déclencheur |

### 6.3 Accessibilité du mouvement & appareils tactiles

- **Mouvement réduit** : `<MotionConfig reducedMotion="user">` + règle CSS `@media (prefers-reduced-motion: reduce)` suppriment les translations et délais tout en conservant les transitions d’opacité utiles à la compréhension.
- **Hover protégé** : Tous les effets `:hover` sont encapsulés dans `@media (hover: hover) and (pointer: fine)` afin d’éviter les faux états collants sur écran tactile.

---

## 7. Spécifications des composants clés

- **Fiche Proposition IA (`AiProposalSheet`)** : En-tête dégradé iris subtil, mention non décisionnelle, alerte dédiée en cas de conflit de règles ou de fait sans source, tableau de faits avec boutons 1 clic vers la pièce justificative, règles traduites en français/arabe métier.
- **Visionneuse de pièces (`EvidenceDesk`)** : Liste d’onglets avec statut (`Disponible` / `Manquante`) et caractère (`Obligatoire` / `Facultative`), feuillet structuré mettant en surbrillance les faits extraits de la pièce active.
- **Plateau de décision explicite (`DecisionTray`)** : Grille `2×2` à hauteurs égales (`Valider`, `Corriger`, `Rejeter`, `Escalader`), **zéro présélection**, récapitulatif avant confirmation (*Proposition IA* vs *Votre décision*, version, conséquence), brouillons isolés par dossier, protection par `Idempotency-Key`.
- **Compositeur d’e-mail d’escalade & Aperçu (`DecisionTray` + `EmailPreviewDialog`)** : En l’absence d’interface dédiée à l’expert, l’escalade compose et déclenche un **e-mail simulé** (expéditeur, destinataire expert avec adresse e-mail, objet pré-rempli éditable, message/motif obligatoire, puces de pièces jointes) et propose un aperçu complet de l’e-mail envoyé depuis la bannière du dossier, le toast et l’onglet *Suivi des escalades*.
- **Validation groupée (`BatchDialog`)** : Limite stricte de **10 dossiers**, pré-contrôle avant envoi indiquant les dossiers qui seront exclus d’office (incomplets ou modifiés), bilan individuel par dossier et relance réservée aux seuls éléments éligibles.
- **Annulation compensatoire (`HistoryLedger`)** : Bouton `Annuler la décision` situé exclusivement sur la ligne de la décision éligible (auteur initial, `< 24 h`, dossier inchangé et non contesté), avec modale récapitulative et conservation intégrale de l’historique.

---

## 8. Traçabilité — 8 critères de Bastien & Scapin

1. **Guidage** : Zones spatialement distinctes (File / Proposition IA / Décision humaine / Pièces), liens directs fait → pièce, récapitulatifs explicites.
2. **Charge de travail** : Consultation des pièces en 1 clic sans quitter l’écran, synthèse chiffrée des lots, masquage de tout jargon technique.
3. **Contrôle explicite** : Zéro présélection, confirmation obligatoire après récapitulatif, alerte non destructive en cas de nouvelle proposition, annulation compensatoire.
4. **Adaptabilité** : Raccourcis clavier (`/` recherche, `↑`/`↓` parcours, `Enter` ouverture, `Esc` fermeture), bilinguisme FR/AR RTL complet, affichage adaptatif.
5. **Gestion des erreurs** : Validation bloquée en amont si pièce manquante avec alternatives proposées, conservation des brouillons sur `409 VERSION_OBSOLETE` et `503`, clés d’idempotence anti-doublons.
6. **Homogénéité** : Vocabulaire constant (`Valider`, `Corriger`, `Rejeter`, `Escalader`, `Annuler la décision`), formats de dates et de montants identiques partout.
7. **Signifiance des codes** : Codage triple (couleur + icône + libellé), séparation absolue entre violet IA et émeraude humain.
8. **Compatibilité** : Langage métier remboursements / factures / réclamations, correspondance par e-mail réaliste pour l’expertise.

---

## 9. Anti-patterns explicitement interdits

- Jamais de validation précochée ou automatique à l’ouverture d’un dossier.
- Jamais de barre latérale colorée unilatérale (`border-left: 4px solid ...`) sur une carte arrondie.
- Jamais de titres de sur-catégorie en MAJUSCULES espacées (*ALL-CAPS eyebrows*) au-dessus de chaque bloc.
- Jamais de `transition: all`, d’entrée depuis `scale(0)` ou d’animation sur les raccourcis clavier à haute fréquence.
- Jamais de police `Inter`, de noir pur `#000000`, d’emojis comme icônes UI, de JSON brut ni de codes techniques non traduits.
- Jamais de nom de marque ou logo fictif non demandé.

---

## 10. Continuité pour les vues Administrateur & Auditeur

Les vues **Administrateur** (seuils, règles, droits, taux d’acceptation, suspension d’agent) et **Auditeur** (journal exhaustif, chronologie, contestations, export CSV) réutilisent intégralement [`tokens.css`](../Frontend/src/design/tokens.css), le bandeau de commande obsidienne, la nomenclature des statuts, les badges `Badge.tsx`, le système i18n FR/AR et les modales de confirmation centrées.
