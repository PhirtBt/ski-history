# Ski History

Appli web personnelle qui récupère l'historique d'**EXA Ski Tracker** (Android)
et l'affiche par journée et par saison. Elle n'enregistre pas de GPS et ne
remplace pas Ski Tracker.

## Importer

Ski Tracker n'a pas d'API publique connue. L'appli lit le texte du bouton
**Partager** :

1. Dans Ski Tracker : Historique, une journée, Partager.
2. Si Ski History est installée sur l'écran d'accueil (Chrome Android), la choisir
   dans le menu de partage : l'import est direct.
3. Sinon, copier le texte puis toucher Importer. Plusieurs journées peuvent être
   collées ensemble.

L'heure de début identifie un enregistrement : réimporter ne crée pas de doublon,
et un partage plus long remplace un partage fait en cours de journée.

## Limites

- Le texte partagé ne contient ni tracé GPS, ni station, ni nombre de descentes.
  La station se saisit à la main ; il n'y a pas de carte.
- Seul le texte français en km et mètres est reconnu.
- Ski Tracker inverse parfois descente et remontée dans le dénivelé. C'est corrigé
  quand l'enregistrement ne contient qu'un seul sens ; sinon le chiffre d'origine
  est gardé.
- La vitesse moyenne en descente est calculée (distance / temps), pas lue.

## Données

Tout reste dans le navigateur (`localStorage`). Rien n'est envoyé. Effacer les
données du site efface l'historique : télécharger une sauvegarde régulièrement.
Ne jamais mettre un export personnel dans ce dépôt.

## Développement

Aucune dépendance, aucune compilation.

```sh
npm test     # tests de lecture et de calcul (Node 22)
npm start    # http://localhost:8080
```

Le partage direct et le mode hors ligne demandent HTTPS (ou `localhost`). À chaque
publication, changer `VERSION` dans `sw.js`.

Polices Barlow et Barlow Condensed, licence OFL (`fonts/LICENSE-Barlow.txt`).
