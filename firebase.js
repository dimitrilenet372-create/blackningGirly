// Firebase : connexion + données en temps réel.
// Toutes les données d'une personne sont rangées sous users/{uid}/…
//   users/{uid}/rdv/{rdvId}      → { date, client, debut, fin, prix }
//   users/{uid}/ca/{AAAA-MM-JJ}  → { montant }            (C.A du jour saisi à la main)
//   users/{uid}/meta/surprise    → { id, date, debut, fin, titre, prix, message }
//   users/{uid}/meta/migration   → { done, at, source }  (import localStorage déjà fait)

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
  setPersistence, browserLocalPersistence, browserSessionPersistence, sendPasswordResetEmail,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, onSnapshot, setDoc, deleteDoc, getDoc, writeBatch, serverTimestamp,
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

/* ---------- Connexion ---------- */

export function watchAuth(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function login(email, password, remember) {
  await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence);
  return signInWithEmailAndPassword(auth, email.trim(), password);
}

export function logout() {
  return signOut(auth);
}

export function resetPassword(email) {
  return sendPasswordResetEmail(auth, email.trim());
}

/* ---------- Lecture en temps réel ---------- */

const userCol = (uid, name) => collection(db, 'users', uid, name);
const userDoc = (uid, ...path) => doc(db, 'users', uid, ...path);

/**
 * Écoute toutes les données de la personne.
 * onChange reçoit { rdv, ca, surprise, ready, offline, pending } à chaque changement,
 * y compris pour les modifications faites sur cet appareil (affichage immédiat).
 * Retourne une fonction pour tout arrêter.
 */
export function subscribeData(uid, onChange, onError) {
  const data = { rdv: [], ca: {}, surprise: null };
  const loaded = { rdv: false, ca: false, surprise: false };
  const meta = { rdv: {}, ca: {}, surprise: {} };
  const opts = { includeMetadataChanges: true };

  const emit = () => {
    const metas = Object.values(meta);
    onChange({
      ...data,
      ready: loaded.rdv && loaded.ca && loaded.surprise,
      offline: metas.some(m => m.fromCache),
      pending: metas.some(m => m.hasPendingWrites),
    });
  };

  const stops = [
    onSnapshot(userCol(uid, 'rdv'), opts, snap => {
      data.rdv = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      loaded.rdv = true; meta.rdv = snap.metadata; emit();
    }, onError),
    onSnapshot(userCol(uid, 'ca'), opts, snap => {
      data.ca = Object.fromEntries(snap.docs.map(d => [d.id, d.data().montant]));
      loaded.ca = true; meta.ca = snap.metadata; emit();
    }, onError),
    onSnapshot(userDoc(uid, 'meta', 'surprise'), opts, snap => {
      data.surprise = snap.exists() ? snap.data() : null;
      loaded.surprise = true; meta.surprise = snap.metadata; emit();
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

export function saveRdv(uid, rdv) {
  return setDoc(userDoc(uid, 'rdv', rdv.id), cleanRdv(rdv));
}

export function deleteRdv(uid, id) {
  return deleteDoc(userDoc(uid, 'rdv', id));
}

/** montant = nombre, ou null pour revenir au calcul automatique. */
export function setDayTotal(uid, date, montant) {
  const ref = userDoc(uid, 'ca', date);
  return montant == null ? deleteDoc(ref) : setDoc(ref, { montant, updatedAt: serverTimestamp() });
}

/** surprise = objet, ou null pour la retirer. */
export function setSurprise(uid, surprise) {
  const ref = userDoc(uid, 'meta', 'surprise');
  return surprise ? setDoc(ref, surprise) : deleteDoc(ref);
}

/* ---------- Migration (une seule fois par compte) ---------- */

/**
 * Importe des données locales ({ rdv: [...], ca: {...} }) si ce compte ne l'a jamais fait.
 * Retourne true si un import a eu lieu.
 */
export async function migrateOnce(uid, source, sourceName) {
  const flagRef = userDoc(uid, 'meta', 'migration');
  const flag = await getDoc(flagRef);
  if (flag.exists()) return false;

  const ops = [];
  (source?.rdv || []).forEach(r => r?.id && r?.date && ops.push(b => b.set(userDoc(uid, 'rdv', r.id), cleanRdv(r))));
  Object.entries(source?.ca || {}).forEach(([date, montant]) => {
    if (typeof montant === 'number') ops.push(b => b.set(userDoc(uid, 'ca', date), { montant, updatedAt: serverTimestamp() }));
  });

  // Un lot Firestore accepte 500 écritures : on découpe, le drapeau part dans le dernier.
  for (let i = 0; i < ops.length || i === 0; i += 450) {
    const batch = writeBatch(db);
    ops.slice(i, i + 450).forEach(op => op(batch));
    if (i + 450 >= ops.length) batch.set(flagRef, { done: true, at: serverTimestamp(), source: sourceName, count: ops.length });
    await batch.commit();
  }
  return ops.length > 0;
}
