// Firebase : connexion anonyme invisible + planning PARTAGÉ en temps réel.
// Tout le monde (avec le lien) lit et écrit le même planning, indépendamment de l'uid :
//   planning/shared/rdv/{rdvId}      → { date, client, debut, fin, prix }
//   planning/shared/ca/{AAAA-MM-JJ}  → { montant }            (C.A du jour saisi à la main)
//   planning/shared/meta/surprise    → { id, date, debut, fin, titre, prix, message }
//   planning/shared/meta/cafes       → { du, qui }            (cafés dus, payés en RDV mystère)
//   planning/shared/meta/migration   → { done, at, source }  (import initial déjà fait)

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, onAuthStateChanged, signInAnonymously } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, setDoc, deleteDoc, getDoc, getDocs, writeBatch, serverTimestamp, increment,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyBa_RqxcMZy0CcppRXD9lx6lqo8rskqKDw',
  authDomain: 'blackninggirly.firebaseapp.com',
  projectId: 'blackninggirly',
  storageBucket: 'blackninggirly.firebasestorage.app',
  messagingSenderId: '920647641632',
  appId: '1:920647641632:web:11fc24295b65fc35c2aa45',
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
auth.languageCode = 'fr';

// Cache hors-ligne : l'app marche sans réseau et se resynchronise ensuite.
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

/* ---------- Connexion anonyme ---------- */

/** Se connecte anonymement (sans écran) et appelle callback(user) dès que c'est fait. */
export function connect(callback, onError) {
  const stop = onAuthStateChanged(auth, user => {
    if (user) callback(user);
    else signInAnonymously(auth).catch(onError);
  });
  return stop;
}

/* ---------- Lecture en temps réel ---------- */

const ROOT = ['planning', 'shared'];
const sharedCol = name => collection(db, ...ROOT, name);
const sharedDoc = (...path) => doc(db, ...ROOT, ...path);

/**
 * Écoute tout le planning partagé.
 * onChange reçoit { rdv, ca, surprise, ready, offline, pending } à chaque changement,
 * y compris pour les modifications faites sur cet appareil (affichage immédiat).
 * Retourne une fonction pour tout arrêter.
 */
export function subscribeData(onChange, onError) {
  const data = { rdv: [], ca: {}, surprise: null, cafes: { du: 0, qui: '' } };
  const loaded = { rdv: false, ca: false, surprise: false, cafes: false };
  const meta = { rdv: {}, ca: {}, surprise: {}, cafes: {} };
  const opts = { includeMetadataChanges: true };

  const emit = () => {
    const metas = Object.values(meta);
    onChange({
      ...data,
      ready: Object.values(loaded).every(Boolean),
      offline: metas.some(m => m.fromCache),
      pending: metas.some(m => m.hasPendingWrites),
    });
  };

  const stops = [
    onSnapshot(sharedCol('rdv'), opts, snap => {
      data.rdv = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      loaded.rdv = true; meta.rdv = snap.metadata; emit();
    }, onError),
    onSnapshot(sharedCol('ca'), opts, snap => {
      data.ca = Object.fromEntries(snap.docs.map(d => [d.id, d.data().montant]));
      loaded.ca = true; meta.ca = snap.metadata; emit();
    }, onError),
    onSnapshot(sharedDoc('meta', 'surprise'), opts, snap => {
      data.surprise = snap.exists() ? snap.data() : null;
      loaded.surprise = true; meta.surprise = snap.metadata; emit();
    }, onError),
    onSnapshot(sharedDoc('meta', 'cafes'), opts, snap => {
      data.cafes = { du: 0, qui: '', ...(snap.exists() ? snap.data() : {}) };
      loaded.cafes = true; meta.cafes = snap.metadata; emit();
    }, onError),
  ];
  return () => stops.forEach(stop => stop());
}

/* ---------- Écriture ---------- */
// Les écritures ne sont pas attendues pour l'affichage : onSnapshot les montre tout de suite,
// et le cache les envoie au serveur dès que le réseau est là.

const cleanRdv = r => ({
  date: r.date,
  client: r.client || '',
  debut: r.debut || '',
  fin: r.fin || '',
  prix: r.prix ?? null,
  updatedAt: serverTimestamp(),
});

export function saveRdv(rdv) {
  return setDoc(sharedDoc('rdv', rdv.id), cleanRdv(rdv));
}

export function deleteRdv(id) {
  return deleteDoc(sharedDoc('rdv', id));
}

/** montant = nombre, ou null pour revenir au calcul automatique. */
export function setDayTotal(date, montant) {
  const ref = sharedDoc('ca', date);
  return montant == null ? deleteDoc(ref) : setDoc(ref, { montant, updatedAt: serverTimestamp() });
}

/** surprise = objet, ou null pour la retirer. */
export function setSurprise(surprise) {
  const ref = sharedDoc('meta', 'surprise');
  return surprise ? setDoc(ref, surprise) : deleteDoc(ref);
}

/** Ajoute (n > 0) ou rembourse (n < 0) des cafés. qui = celui qui doit. */
export function addCafes(n, qui) {
  const ref = sharedDoc('meta', 'cafes');
  return setDoc(ref, qui ? { du: increment(n), qui } : { du: increment(n) }, { merge: true });
}

/* ---------- Migration (une seule fois) ---------- */

/** Lit d'éventuelles anciennes données rangées sous users/{uid}/… (ancienne version). */
async function readUserData(uid) {
  try {
    const [rdv, ca, surprise] = await Promise.all([
      getDocs(collection(db, 'users', uid, 'rdv')),
      getDocs(collection(db, 'users', uid, 'ca')),
      getDoc(doc(db, 'users', uid, 'meta', 'surprise')),
    ]);
    if (rdv.empty && ca.empty && !surprise.exists()) return null;
    return {
      rdv: rdv.docs.map(d => ({ id: d.id, ...d.data() })),
      ca: Object.fromEntries(ca.docs.map(d => [d.id, d.data().montant])),
      surprise: surprise.exists() ? surprise.data() : null,
    };
  } catch (e) {
    return null;   // pas d'accès ou rien à cet endroit
  }
}

/**
 * Remplit le planning partagé une seule fois, depuis (dans l'ordre) :
 * users/{uid}/… s'il y a des données, sinon fallback ({ rdv, ca } du localStorage ou de data.js).
 * Retourne la source utilisée, ou null si c'était déjà fait.
 */
export async function migrateOnce(uid, fallback, fallbackName) {
  const flagRef = sharedDoc('meta', 'migration');
  if ((await getDoc(flagRef)).exists()) return null;

  const fromUser = await readUserData(uid);
  const source = fromUser || fallback || {};
  const sourceName = fromUser ? `users/${uid}` : fallbackName;

  const ops = [];
  (source.rdv || []).forEach(r => r?.id && r?.date && ops.push(b => b.set(sharedDoc('rdv', r.id), cleanRdv(r))));
  Object.entries(source.ca || {}).forEach(([date, montant]) => {
    if (typeof montant === 'number') ops.push(b => b.set(sharedDoc('ca', date), { montant, updatedAt: serverTimestamp() }));
  });
  if (source.surprise) ops.push(b => b.set(sharedDoc('meta', 'surprise'), source.surprise));

  // Un lot Firestore accepte 500 écritures : on découpe, le drapeau part dans le dernier.
  for (let i = 0; i < ops.length || i === 0; i += 450) {
    const batch = writeBatch(db);
    ops.slice(i, i + 450).forEach(op => op(batch));
    if (i + 450 >= ops.length) batch.set(flagRef, { done: true, at: serverTimestamp(), source: sourceName, count: ops.length });
    await batch.commit();
  }
  return sourceName;
}
