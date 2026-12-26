# Contribution M1 au design system UC04

Cette contribution complète le design system de référence sans remplacer les écrans des autres membres. Les tokens sont centralisés dans [`tokens.css`](../Frontend/src/design/tokens.css) ; la planche autonome [`design-system.html`](../Livrables/design-system.html) illustre les douze décisions ci-dessous.

## Référence visuelle et contraintes

- Couleurs et contrastes sur fond blanc : principal `#1D4ED8` (6,70:1), proposition IA `#6D28D9` sur `#F3E8FF` (6,02:1), succès `#166534` sur `#DCFCE7` (6,49:1), rejet `#B91C1C` sur `#FEE2E2` (5,30:1), alerte `#92400E` sur `#FEF3C7` (6,37:1), texte `#0F172A` (17,06:1).
- Typographies : Noto Sans et Noto Sans Arabic ; titres 28/700, sections 20/600, corps 16/400, boutons 15/600, légendes 13/400.
- Espacements 4, 8, 16, 24 et 32 px ; rayons 8 px pour contrôles et 12 px pour cartes.
- Contrôles d’au moins 44 px, focus clavier de 2 px avec décalage de 2 px.
- Détail en deux colonnes 55/45, empilées sous 1024 px ; références isolées en LTR en interface RTL.

## Les douze choix de conception

1. **Palette et contraste vérifiable.** Les tokens reprennent les couleurs et ratios du document de référence. Les états sont différenciés par couleur, texte et forme, pas par une teinte seule.
2. **Typographie et rythme cohérents.** Une échelle Noto Sans/Noto Sans Arabic, cinq pas d’espacement et deux rayons assurent la continuité entre les vues.
3. **Preuve adjacente à la proposition.** Le détail réserve 55 % à la proposition IA et 45 % aux pièces justificatives ; les colonnes s’empilent sur petit écran.
4. **Proposition IA toujours violette.** Le libellé « Proposition IA » et l’icône étincelle identifient une suggestion, même lorsqu’elle recommande un rejet. Ce badge n’est jamais un état de dossier.
5. **Décision attribuée à une personne.** Un badge distinct porte l’icône de personne et le nom (« Validé par Salma ») ; il ne reprend pas la couleur de la suggestion IA.
6. **État du dossier séparé.** En attente, En expertise, Traité et Contesté décrivent le dossier, indépendamment de sa proposition et de la dernière décision.
7. **État de l’agent séparé.** Actif et Suspendu concernent l’agent ; la suspension n’efface ni les dossiers ni leurs propositions déjà émises.
8. **Valider, action primaire explicite.** Le bouton plein bleu est une action humaine et reste la seule action primaire ; sa cible mesure au moins 44 px.
9. **Corriger, action distincte.** Le contour bleu et le crayon distinguent la correction de la validation ; un motif est demandé avant confirmation.
10. **Rejeter, action de risque séparée.** Le contour rouge et la croix rendent le rejet explicite et l’éloignent visuellement de « Valider » ; le motif est obligatoire.
11. **Escalader, sans décider.** Le contour ambre et la flèche signalent le transfert à un expert ; destinataire et motif précèdent la confirmation.
12. **Annuler, seulement dans l’historique.** Le contrôle neutre et la flèche retour n’apparaissent qu’auprès d’une décision éligible ; la fenêtre récapitule les conséquences et son bouton de fermeture s’appelle « Fermer ». Le focus clavier reste visible et les références restent en LTR en arabe.

## Intégration

Les classes `.uc04-*` sont des conventions communes facultatives ; les variables `--uc04-*` constituent l’interface stable à réutiliser dans les trois vues. Le socle frontend importe `Frontend/src/design/tokens.css` depuis son point d’entrée commun. Aucun composant ni écran existant n’a été remplacé. Le panneau de démonstration reprend les mêmes dimensions de contrôles et le même focus visible.

Les polices sont déclarées en priorité mais aucun fichier de police n’est embarqué ; l’application hôte doit fournir Noto Sans/Noto Sans Arabic ou accepter le fallback système.
