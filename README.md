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
La surprise est enregistrée dans Firebase sur le compte connecté, et apparaît en direct sur tous ses appareils.

## Fichiers
| Fichier | Rôle |
| --- | --- |
| `index.html` | La structure de la page, charge les autres fichiers |
| `style.css` | Tout le style (thème sombre, rose poudré) |
| `app.js` | La logique : affichage, rendez-vous, calculs, connexion |
| `firebase.js` | Firebase : init, connexion, lecture en temps réel, écritures, migration |
| `favicon.svg` | L'icône de l'onglet (ciseaux roses) |
| `data.js` | Données de départ, importées une seule fois dans Firebase |

## Utilisation
L'app utilise des modules JS : elle doit être servie en http(s) (GitHub Pages, ou `python3 -m http.server` en local), pas ouverte en `file://`.
Connexion par e-mail + mot de passe (comptes créés à la main dans la console Firebase).

## Firebase
- **Firestore** en temps réel (`onSnapshot`) avec cache hors-ligne (`persistentLocalCache`).
- Données rangées sous `users/{uid}/` :
  - `rdv/{rdvId}` → `{ date, client, debut, fin, prix }`
  - `ca/{AAAA-MM-JJ}` → `{ montant }` (C.A du jour saisi à la main)
  - `meta/surprise` → le RDV mystère
  - `meta/migration` → import déjà fait
- **Migration** : à la première connexion d'un compte, les données du localStorage (ou à défaut `data.js`) sont importées une seule fois.
- Le domaine du site (ex. `dimitrilenet372-create.github.io`) doit être ajouté dans *Authentication → Paramètres → Domaines autorisés*.

## Réglages
En haut de `app.js` :
- `OPEN_DAYS` — jours d'ouverture (0 = dimanche … 6 = samedi)
- `CLOSED` — jours fériés fermés (`MM-JJ`)
- `DEFAULT_DURATION` — durée par défaut d'un RDV en minutes

Pour changer les données de départ, modifie `data.js`.
