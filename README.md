# Mon planning — coiffure

Petite web app de planning pour un salon de coiffure : rendez-vous par jour, C.A du jour, du mois et de l'année.

## Fonctionnalités
- **Vue Mois** : jours d'ouverture (mardi → samedi), rendez-vous (client, horaires, prix), total par jour.
- **Ajout / modification / suppression** de rendez-vous, prix fréquents en un clic, fin auto à +30 min.
- **C.A du jour saisi à la main** (touche le total d'un jour) ou calculé à partir des RDV.
- **Vue Année** : C.A total, meilleur mois, meilleur jour, panier moyen, graphique par mois, clients fidèles.

## 🤫 RDV mystère
Tape 5 fois sur le nom du mois pour ouvrir le panneau secret : un faux RDV avec un petit message.
Il brille dans le planning, une bannière l'annonce, et il ne compte pas dans le C.A.
Sur ce site statique, la surprise se règle dans `data.js` (champ `surprise`).

## Fichiers
| Fichier | Rôle |
| --- | --- |
| `index.html` | La structure de la page, charge les autres fichiers |
| `style.css` | Tout le style (thème sombre, rose poudré) |
| `app.js` | La logique : affichage, rendez-vous, calculs, sauvegarde |
| `favicon.svg` | L'icône de l'onglet (ciseaux roses) |
| `data.js` | Les données de départ (C.A de novembre, RDV de décembre) |

## Utilisation
Ouvre `index.html` dans un navigateur. Les modifications sont enregistrées dans le navigateur (localStorage).

## Réglages
En haut de `app.js` :
- `OPEN_DAYS` — jours d'ouverture (0 = dimanche … 6 = samedi)
- `CLOSED` — jours fériés fermés (`MM-JJ`)
- `DEFAULT_DURATION` — durée par défaut d'un RDV en minutes

Pour changer les données de départ, modifie `data.js`.
