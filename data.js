// Données de départ du planning.
// "surprise" : RDV mystère à afficher, ex. { "id": "s1", "date": "2026-12-05", "debut": "18:00", "fin": "18:30", "titre": "Dimitri", "prix": "1 café ☕", "message": "Merci !" }
//   (change "id" à chaque nouvelle surprise pour qu'elle réapparaisse)
// Une fois l'app ouverte, les modifications sont enregistrées dans le navigateur (localStorage).
window.SEED_DATA = {
  "surprise": null,
  "v": 1,
  "ca": {
    "2026-11-03": 260,
    "2026-11-04": 395,
    "2026-11-05": 368,
    "2026-11-06": 279,
    "2026-11-07": 474,
    "2026-11-10": 365,
    "2026-11-11": 420,
    "2026-11-12": 243,
    "2026-11-13": 320,
    "2026-11-14": 393,
    "2026-11-17": 277,
    "2026-11-18": 345,
    "2026-11-19": 144,
    "2026-11-20": 259,
    "2026-11-21": 462,
    "2026-11-24": 325,
    "2026-11-25": 239,
    "2026-11-26": 299,
    "2026-11-27": 383,
    "2026-11-28": 443
  },
  "rdv": [
    {
      "id": "r1",
      "date": "2026-12-02",
      "client": "Adrien",
      "debut": "18:00",
      "fin": "18:30",
      "prix": 28
    },
    {
      "id": "r2",
      "date": "2026-12-02",
      "client": "Mickael",
      "debut": "18:30",
      "fin": "19:00",
      "prix": 28
    },
    {
      "id": "r3",
      "date": "2026-12-03",
      "client": "Caolan",
      "debut": "18:00",
      "fin": "19:00",
      "prix": 55
    },
    {
      "id": "r4",
      "date": "2026-12-10",
      "client": "Olivier",
      "debut": "18:30",
      "fin": "19:00",
      "prix": 27
    },
    {
      "id": "r5",
      "date": "2026-12-12",
      "client": "Thomas",
      "debut": "18:00",
      "fin": "18:30",
      "prix": null
    },
    {
      "id": "r6",
      "date": "2026-12-17",
      "client": "Vincent",
      "debut": "09:30",
      "fin": "10:00",
      "prix": 28
    },
    {
      "id": "r7",
      "date": "2026-12-22",
      "client": "Adrien",
      "debut": "18:00",
      "fin": "18:30",
      "prix": 28
    },
    {
      "id": "r8",
      "date": "2026-12-23",
      "client": "Rémy",
      "debut": "18:00",
      "fin": "19:00",
      "prix": 55
    },
    {
      "id": "r9",
      "date": "2026-12-23",
      "client": "Antoine",
      "debut": "19:00",
      "fin": "19:30",
      "prix": 28
    },
    {
      "id": "r10",
      "date": "2026-12-23",
      "client": "Patoch",
      "debut": "19:30",
      "fin": "20:00",
      "prix": 28
    }
  ]
};
