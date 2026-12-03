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
La surprise est enregistrée dans le planning partagé et apparaît en direct chez l'autre (notif + bannière). Celui qui l'envoie ne voit pas la notif.

## ☕ Compteur de cafés
Chaque RDV mystère dont le « prix » parle de café (« 1 café », « 2 cafés »…) s'ajoute à l'ardoise affichée sous le C.A. Le bouton « Payé ✓ » en retire un.

## 👑 Record du mois
Quand le C.A du mois dépasse celui de tous les mois précédents, un badge « Record battu ! Reine du ciseau » s'affiche, avec une pluie d'étoiles la première fois.

## 📅 Aller à une date
Icône calendrier en haut à droite pour sauter à une date. Un bouton « Aujourd'hui » apparaît en bas quand le jour même n'est pas à l'écran. À l'ouverture, l'app se place sur aujourd'hui.

## Fichiers
| Fichier | Rôle |
| --- | --- |
| `index.html` | La structure de la page, charge les autres fichiers |
| `style.css` | Tout le style (thème sombre, rose poudré) |
| `app.js` | La logique : affichage, rendez-vous, calculs, synchro |
| `firebase.js` | Firebase : init, connexion anonyme, lecture en temps réel, écritures, migration |
| `og-image.jpg` | L'image d'aperçu quand on partage le lien |
| `favicon.svg` | L'icône de l'onglet (ciseaux roses) |
| `data.js` | Données de départ, importées une seule fois dans Firebase |

## Utilisation
Toute personne qui a le lien ouvre l'app et partage le **même planning**, synchronisé en temps réel. Pas de compte, pas d'écran de connexion.
L'app utilise des modules JS : elle doit être servie en http(s) (GitHub Pages, ou `python3 -m http.server` en local), pas ouverte en `file://`.

## Firebase
- **Connexion anonyme** automatique et invisible (`signInAnonymously`) : elle sert juste aux règles (`request.auth != null`).
- **Firestore** en temps réel (`onSnapshot`) avec cache hors-ligne (`persistentLocalCache`).
- Données partagées, indépendantes de l'uid, sous `planning/shared/` :
  - `rdv/{rdvId}` → `{ date, client, debut, fin, prix }`
  - `ca/{AAAA-MM-JJ}` → `{ montant }` (C.A du jour saisi à la main)
  - `meta/surprise` → le RDV mystère
  - `meta/cafes` → `{ du, qui }` cafés dus
  - `meta/migration` → import initial déjà fait
- **Migration unique** : si `meta/migration` n'existe pas, import depuis `users/{uid}/…` (ancienne version), sinon le localStorage, sinon `data.js`.
- Le domaine du site (ex. `dimitrilenet372-create.github.io`) doit figurer dans *Authentication → Paramètres → Domaines autorisés*.

## Réglages
En haut de `app.js` :
- `OPEN_DAYS` — jours d'ouverture (0 = dimanche … 6 = samedi)
- `CLOSED` — jours fériés fermés (`MM-JJ`)
- `DEFAULT_DURATION` — durée par défaut d'un RDV en minutes

Pour changer les données de départ, modifie `data.js`.
