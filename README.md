# Mon planning — coiffure

Petite web app de planning pour un salon de coiffure : rendez-vous par jour, C.A du jour, du mois et de l'année.

## Fonctionnalités
- **Vue Mois** : jours d'ouverture (mardi → samedi), rendez-vous (client, horaires, prix), total par jour.
- **Ajout / modification / suppression** de rendez-vous, prix fréquents en un clic, fin auto à +30 min.
- **C.A du jour saisi à la main** (touche le total d'un jour) ou calculé à partir des RDV.
- **Vue Année** : C.A total, meilleur mois, meilleur jour, panier moyen, graphique par mois, clients fidèles.

## Utilisation
Ouvre `index.html` dans un navigateur. Tout tient dans ce seul fichier (HTML, CSS, JS, données).
Hors de Claude, les modifications sont enregistrées dans le navigateur (localStorage).

## Réglages
En haut du script (`<script id="app">`) :
- `OPEN_DAYS` — jours d'ouverture (0 = dimanche … 6 = samedi)
- `CLOSED` — jours fériés fermés (`MM-JJ`)
- `DEFAULT_DURATION` — durée par défaut d'un RDV en minutes

Les données de départ sont dans `<script type="application/json" id="data">`.
