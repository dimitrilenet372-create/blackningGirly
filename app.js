import * as cloud from './firebase.js';

/* ---------- Config ---------- */
const LEGACY_KEY = 'planning-coiffure';             // ancien stockage local (avant Firebase)
const MONTHS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const MONTHS_SHORT = ['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
const WEEKDAYS = ['dim.','lun.','mar.','mer.','jeu.','ven.','sam.'];
const CLOSED = ['12-25', '01-01', '05-01'];        // jours fériés fermés (MM-JJ)
const OPEN_DAYS = [2, 3, 4, 5, 6];                  // mardi → samedi
const DEFAULT_DURATION = 30;                        // minutes
const SECRET_TAPS = 5;                              // tapes sur le titre pour ouvrir le panneau surprise
const SEEN_KEY = 'planning-surprise-vue';

/* ---------- Helpers ---------- */
const $ = sel => document.querySelector(sel);
const pad = n => String(n).padStart(2, '0');
const dateKey = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => (n == null || n === '' || isNaN(n)) ? '—'
  : new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(n) + ' €';
const addMinutes = (t, n) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number), x = h * 60 + m + n;
  return `${pad(Math.floor(x / 60) % 24)}:${pad(x % 60)}`;
};
const newId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- State ---------- */
const now = new Date();
const today = dateKey(now.getFullYear(), now.getMonth(), now.getDate());
let state = { rdv: [], ca: {}, surprise: null };    // rempli en temps réel par Firebase
let user = null;          // personne connectée
let ready = false;        // premières données reçues
let stopSync = null;      // arrête l'écoute Firebase
const seenSurprise = () => { try { return localStorage.getItem(SEEN_KEY); } catch (e) { return null; } };
const markSurpriseSeen = () => { try { if (state.surprise) localStorage.setItem(SEEN_KEY, state.surprise.id); } catch (e) {} };
const view = { mode: 'month', y: now.getFullYear(), m: now.getMonth() };
let statusText = '';

/* ---------- Data ---------- */
function monthDays(y, m) {
  const prefix = dateKey(y, m, 1).slice(0, 7), days = new Set();
  const count = new Date(y, m + 1, 0).getDate();
  for (let d = 1; d <= count; d++) {
    const k = dateKey(y, m, d);
    if (OPEN_DAYS.includes(new Date(y, m, d).getDay()) && !CLOSED.includes(k.slice(5))) days.add(k);
  }
  state.rdv.forEach(r => r.date.startsWith(prefix) && days.add(r.date));
  Object.keys(state.ca).forEach(k => k.startsWith(prefix) && days.add(k));
  if (state.surprise && state.surprise.date.startsWith(prefix)) days.add(state.surprise.date);
  return [...days].sort();
}
const rdvOf = k => state.rdv.filter(r => r.date === k).sort((a, b) => (a.debut || '').localeCompare(b.debut || ''));
const dayTotal = k => k in state.ca ? state.ca[k] : rdvOf(k).reduce((s, r) => s + (+r.prix || 0), 0);
function frequentPrices() {
  const c = {};
  state.rdv.forEach(r => { if (r.prix) c[r.prix] = (c[r.prix] || 0) + 1; });
  return Object.keys(c).sort((a, b) => c[b] - c[a]).slice(0, 4);
}

/* ---------- Render ---------- */
function surpriseRow(s) {
  return `<li><button class="rdv mystery" data-surprise="1">
    <span class="time">${esc(s.debut)}${s.fin ? '<i>–' + esc(s.fin) + '</i>' : ''}</span>
    <span class="name">${esc(s.titre) || 'RDV mystère'}</span>
    <span class="price">${esc(s.prix) || '✨'}</span></button></li>`;
}
function rdvRow(r) {
  if (r.isSurprise) return surpriseRow(r);
  return `<li><button class="rdv" data-id="${esc(r.id)}">
    <span class="time">${esc(r.debut)}${r.fin ? '<i>–' + esc(r.fin) + '</i>' : ''}</span>
    <span class="name">${esc(r.client) || '—'}</span>
    <span class="price">${money(r.prix)}</span></button></li>`;
}
function dayCard(k) {
  const d = parseKey(k), total = dayTotal(k), s = state.surprise;
  const list = rdvOf(k).concat(s && s.date === k ? [{ ...s, isSurprise: true }] : [])
    .sort((a, b) => (a.debut || '').localeCompare(b.debut || ''));
  return `<article class="day${k === today ? ' is-today' : ''}${k < today ? ' is-past' : ''}">
    <header class="day-head">
      <div class="day-date"><b>${d.getDate()}</b><span>${WEEKDAYS[d.getDay()]}</span></div>
      <button class="day-total" data-ca="${k}" aria-label="Modifier le C.A du jour">${money(total || 0)}${k in state.ca ? '<small>saisi</small>' : ''}</button>
    </header>
    ${list.length ? `<ul>${list.map(rdvRow).join('')}</ul>` : ''}
    <button class="day-add" data-add="${k}">+ Ajouter</button>
  </article>`;
}
function monthStats(y, m) {
  const days = monthDays(y, m);
  const total = days.reduce((s, k) => s + dayTotal(k), 0);
  const worked = days.filter(k => dayTotal(k) > 0).length;
  const count = days.reduce((s, k) => s + rdvOf(k).length, 0);
  return { days, total, worked, count };
}

function header(title) {
  return `<div class="tabs" role="tablist">
      <button role="tab" data-mode="month" aria-selected="${view.mode === 'month'}">Mois</button>
      <button role="tab" data-mode="year" aria-selected="${view.mode === 'year'}">Année</button>
    </div>
    <nav class="month">
      <button class="icon" id="prev" aria-label="Précédent">‹</button>
      <h1><button type="button" class="title-tap" id="title">${title}</button></h1>
      <button class="icon" id="next" aria-label="Suivant">›</button>
    </nav>`;
}

function summary(label, total, stats) {
  return `<section class="summary">
      <p class="label">${label}</p>
      <p class="amount">${money(total)}</p>
      <dl>${stats.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl>
    </section>`;
}

function renderMonth() {
  const { y, m } = view, { days, total, worked, count } = monthStats(y, m);
  return header(`${MONTHS[m]} <span>${y}</span>`)
    + summary("Chiffre d'affaires", total, [['RDV', count], ['Jours', worked], ['Moyenne / jour', worked ? money(Math.round(total / worked)) : '—']])
    + `<p class="status" role="status">${esc(statusText)}</p>
    <div class="days">${days.map(dayCard).join('')}</div>`;
}

function renderYear() {
  const y = view.y, prefix = y + '-';
  const months = MONTHS.map((_, m) => monthStats(y, m));
  const total = months.reduce((s, x) => s + x.total, 0);
  const count = months.reduce((s, x) => s + x.count, 0);
  const worked = months.reduce((s, x) => s + x.worked, 0);
  const active = months.filter(x => x.total > 0).length;
  const max = Math.max(...months.map(x => x.total), 1);
  const curM = y === now.getFullYear() ? now.getMonth() : -1;

  // Meilleur mois / meilleur jour
  const best = months.reduce((b, x, i) => x.total > (b ? months[b.i].total : 0) ? { i } : b, null);
  let bestDay = null;
  months.forEach(x => x.days.forEach(k => { const t = dayTotal(k); if (t > 0 && (!bestDay || t > bestDay.t)) bestDay = { k, t }; }));
  // Panier moyen et clients fidèles
  const priced = state.rdv.filter(r => r.date.startsWith(prefix) && r.prix);
  const basket = priced.length ? priced.reduce((s, r) => s + +r.prix, 0) / priced.length : null;
  const visits = {};
  state.rdv.filter(r => r.date.startsWith(prefix) && r.client).forEach(r => {
    const n = r.client.trim(), key = n.toLowerCase();
    visits[key] = visits[key] || { n, c: 0, t: 0 };
    visits[key].c++; visits[key].t += +r.prix || 0;
  });
  const top = Object.values(visits).sort((a, b) => b.c - a.c || b.t - a.t).slice(0, 5);
  const fmtDay = k => { const d = parseKey(k); return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };

  return header(`Année <span>${y}</span>`)
    + summary(`Chiffre d'affaires ${y}`, total, [['RDV', count], ['Jours', worked], ['Moyenne / mois', active ? money(Math.round(total / active)) : '—']])
    + `<div class="highlights">
      <div class="hl"><span>Meilleur mois</span><b>${best ? MONTHS[best.i] : '—'}</b><small>${best ? money(months[best.i].total) : ''}</small></div>
      <div class="hl"><span>Meilleur jour</span><b>${bestDay ? fmtDay(bestDay.k) : '—'}</b><small>${bestDay ? money(bestDay.t) : ''}</small></div>
      <div class="hl"><span>Panier moyen</span><b>${basket ? money(Math.round(basket * 10) / 10) : '—'}</b><small>${priced.length} RDV avec prix</small></div>
    </div>
    <section class="panel">
      <h2>C.A par mois</h2>
      <div class="bars">${months.map((x, m) => `<button class="bar${m === curM ? ' is-current' : ''}${x.total ? '' : ' is-empty'}" data-month="${m}">
        <span class="bar-label">${MONTHS_SHORT[m]}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${(x.total / max * 100).toFixed(1)}%"></span></span>
        <span class="bar-value">${x.total ? money(x.total) : '—'}</span></button>`).join('')}</div>
      <p class="hint">Touche un mois pour ouvrir son planning.</p>
    </section>
    ${top.length ? `<section class="panel">
      <h2>Clients fidèles</h2>
      <ol class="clients">${top.map(c => `<li><span class="name">${esc(c.n)}</span><span>${c.c} RDV</span><span class="price">${money(c.t)}</span></li>`).join('')}</ol>
    </section>` : ''}`;
}

function surpriseBanner() {
  const s = state.surprise;
  if (!s || seenSurprise() === s.id) return '';
  return `<button class="banner" data-surprise="1"><span>✨ Un rendez-vous mystère s'est glissé dans ton planning</span><b>Voir</b></button>`;
}

function renderLogin(error = '') {
  $('#root').innerHTML = `<main class="login">
    <form class="login-card" id="login" novalidate>
      <img src="favicon.svg" alt="" class="login-logo">
      <h1>Mon planning</h1>
      <p class="login-sub">Connecte-toi pour retrouver tes rendez-vous.</p>
      <label>E-mail<input type="email" name="email" autocomplete="username" required></label>
      <label>Mot de passe<input type="password" name="password" autocomplete="current-password" required></label>
      <label class="check"><input type="checkbox" name="remember" checked><span>Rester connectée</span></label>
      <p class="login-error" role="alert">${esc(error)}</p>
      <button class="btn primary" id="login-btn">Se connecter</button>
      <button type="button" class="link" id="forgot">Mot de passe oublié ?</button>
    </form>
  </main>`;
  $('#login').addEventListener('submit', onLogin);
  $('#forgot').addEventListener('click', onForgot);
}

function renderLoading() {
  $('#root').innerHTML = `<main class="login"><p class="loading">Chargement du planning…</p></main>`;
}

function render() {
  if (!user) return renderLogin();
  if (!ready) return renderLoading();
  $('#root').innerHTML = `<main class="wrap">${surpriseBanner()}${view.mode === 'year' ? renderYear() : renderMonth()}
    <footer class="foot"><span>${esc(user.email)}</span><button type="button" id="logout">Se déconnecter</button></footer>
  </main>
  ${view.mode === 'month' ? '<button class="fab" id="fab">+ Rendez-vous</button>' : ''}`;
}

/* ---------- Sheets (modals) ---------- */
function openSheet(html, onSubmit) {
  const ov = $('#overlay');
  ov.innerHTML = `<form class="sheet" id="sheet" novalidate>${html}</form>`;
  ov.hidden = false;
  const form = $('#sheet');
  form.addEventListener('submit', e => { e.preventDefault(); onSubmit(form); });
  ov.onclick = e => { if (e.target === ov || e.target.hasAttribute('data-close')) closeSheet(); };
  const focus = form.querySelector('[autofocus]');
  if (focus) setTimeout(() => focus.focus(), 50);
  return form;
}
function closeSheet() { const ov = $('#overlay'); if (ov) { ov.hidden = true; ov.innerHTML = ''; } }

function openRdv(r) {
  const editing = !!r.id;
  const form = openSheet(`
    <h2>${editing ? 'Modifier' : 'Nouveau rendez-vous'}</h2>
    <label>Client<input name="client" value="${esc(r.client)}" autocomplete="off"${editing ? '' : ' autofocus'}></label>
    <label>Date<input type="date" name="date" value="${esc(r.date)}" required></label>
    <div class="grid2">
      <label>Début<input type="time" name="debut" value="${esc(r.debut)}"></label>
      <label>Fin<input type="time" name="fin" value="${esc(r.fin)}"></label>
    </div>
    <label>Prix (€)<input type="number" name="prix" inputmode="decimal" step="0.5" min="0" value="${r.prix ?? ''}"></label>
    <div class="chips">${frequentPrices().map(p => `<button type="button" class="chip" data-p="${esc(p)}">${money(+p)}</button>`).join('')}</div>
    <div class="actions">
      ${editing ? '<button type="button" class="btn ghost danger" id="del">Supprimer</button>' : ''}
      <button type="button" class="btn ghost" data-close>Annuler</button>
      <button class="btn primary">Enregistrer</button>
    </div>`, f => {
    const d = Object.fromEntries(new FormData(f));
    if (!d.date) { f.elements.date.focus(); return; }
    const item = { id: r.id || newId(), date: d.date, client: d.client.trim(), debut: d.debut, fin: d.fin, prix: d.prix === '' ? null : +d.prix };
    closeSheet();
    write(cloud.saveRdv(user.uid, item));
  });
  const { debut, fin, prix } = form.elements;
  debut.addEventListener('change', () => {
    if (!fin.value || fin.value <= debut.value) fin.value = addMinutes(debut.value, DEFAULT_DURATION);
  });
  form.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => { prix.value = c.dataset.p; }));
  const del = form.querySelector('#del');
  if (del) del.addEventListener('click', () => {
    if (del.dataset.armed) { closeSheet(); write(cloud.deleteRdv(user.uid, r.id)); }
    else { del.dataset.armed = '1'; del.textContent = 'Confirmer ?'; }
  });
}

function openDayTotal(k) {
  const d = parseKey(k);
  openSheet(`
    <h2>${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}</h2>
    <label>C.A du jour (€)<input type="number" name="ca" inputmode="decimal" step="0.5" min="0" value="${k in state.ca ? state.ca[k] : ''}" autofocus></label>
    <p class="hint">Laisse vide pour le calculer à partir des rendez-vous.</p>
    <div class="actions"><button type="button" class="btn ghost" data-close>Annuler</button><button class="btn primary">Enregistrer</button></div>`, f => {
    const v = f.elements.ca.value;
    closeSheet();
    write(cloud.setDayTotal(user.uid, k, v === '' ? null : +v));
  });
}

/* ---------- Surprise ---------- */
function sparkles(n = 26) {
  let out = '';
  for (let i = 0; i < n; i++) {
    const left = Math.random() * 100, delay = Math.random() * 1.2, dur = 2.2 + Math.random() * 1.6, size = 10 + Math.random() * 14;
    out += `<span class="spark" style="left:${left.toFixed(1)}%;animation-delay:${delay.toFixed(2)}s;animation-duration:${dur.toFixed(2)}s;font-size:${size.toFixed(0)}px">${i % 3 ? '✦' : '✂'}</span>`;
  }
  return `<div class="sparks" aria-hidden="true">${out}</div>`;
}

function openSurprise() {
  const s = state.surprise;
  if (!s) return;
  const d = parseKey(s.date);
  view.mode = 'month'; view.y = d.getFullYear(); view.m = d.getMonth();
  markSurpriseSeen(); render();
  const form = openSheet(`
    <p class="eyebrow">Rendez-vous mystère</p>
    <h2>${esc(s.titre) || 'Surprise'}</h2>
    <p class="when">${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${s.debut ? ' · ' + esc(s.debut) + (s.fin ? '–' + esc(s.fin) : '') : ''}${s.prix ? ' · ' + esc(s.prix) : ''}</p>
    ${s.message ? `<blockquote class="note">${esc(s.message)}</blockquote>` : ''}
    <div class="actions"><button type="button" class="btn primary" data-close>Trop mignon 💖</button></div>`, () => closeSheet());
  form.classList.add('surprise');
  $('#overlay').insertAdjacentHTML('afterbegin', sparkles());
}

function openSurpriseEditor() {
  const s = state.surprise || { date: today, debut: '18:00', fin: '18:30', titre: 'Dimitri', prix: '1 café ☕', message: '' };
  const form = openSheet(`
    <p class="eyebrow">Panneau secret 🤫</p>
    <h2>${state.surprise ? 'Modifier la surprise' : 'Glisser un RDV mystère'}</h2>
    <div class="grid2">
      <label>Nom affiché<input name="titre" value="${esc(s.titre)}" autocomplete="off"></label>
      <label>« Prix »<input name="prix" value="${esc(s.prix)}" autocomplete="off"></label>
    </div>
    <label>Date<input type="date" name="date" value="${esc(s.date)}" required></label>
    <div class="grid2">
      <label>Début<input type="time" name="debut" value="${esc(s.debut)}"></label>
      <label>Fin<input type="time" name="fin" value="${esc(s.fin)}"></label>
    </div>
    <label>Ton message<textarea name="message" rows="2">${esc(s.message)}</textarea></label>
    <div class="actions">
      ${state.surprise ? '<button type="button" class="btn ghost danger" id="del">Retirer</button>' : ''}
      <button type="button" class="btn ghost" data-close>Annuler</button>
      <button class="btn primary">Envoyer ✨</button>
    </div>`, f => {
    const d = Object.fromEntries(new FormData(f));
    if (!d.date) { f.elements.date.focus(); return; }
    const surprise = { id: newId(), date: d.date, debut: d.debut, fin: d.fin, titre: d.titre.trim(), prix: d.prix.trim(), message: d.message.trim() };
    try { localStorage.setItem(SEEN_KEY, surprise.id); } catch (e) {}   // toi, tu ne vois pas la bannière
    closeSheet();
    write(cloud.setSurprise(user.uid, surprise));
  });
  const del = form.querySelector('#del');
  if (del) del.addEventListener('click', () => {
    if (del.dataset.armed) { closeSheet(); write(cloud.setSurprise(user.uid, null)); }
    else { del.dataset.armed = '1'; del.textContent = 'Confirmer ?'; }
  });
}

let taps = 0, tapTimer = null;
function countSecretTap() {
  taps++;
  clearTimeout(tapTimer);
  tapTimer = setTimeout(() => { taps = 0; }, 1500);
  if (taps >= SECRET_TAPS) { taps = 0; openSurpriseEditor(); }
}

/* ---------- Notif mystère ---------- */
function showMysteryNotif() {
  const s = state.surprise;
  if (!s || seenSurprise() === s.id || document.querySelector('.notif')) return;
  const n = document.createElement('button');
  n.className = 'notif';
  n.setAttribute('aria-live', 'polite');
  n.innerHTML = `<span class="notif-icon"><svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#1d0f19"/><path d="M30.5 35 L33 5 L35.5 35 Z" fill="#f3dcc2" transform="rotate(-24 32 34)"/><path d="M28.5 35 L31 5 L33.5 35 Z" fill="#f3dcc2" transform="rotate(24 32 34)"/><path d="M32 34 L24 42 M32 34 L40 42" stroke="#f2a7c3" stroke-width="4.5" stroke-linecap="round"/><circle cx="20" cy="47" r="7" stroke="#f2a7c3" stroke-width="4.5" fill="none"/><circle cx="44" cy="47" r="7" stroke="#f2a7c3" stroke-width="4.5" fill="none"/><circle cx="32" cy="34" r="3.4" fill="#fff"/></svg></span>
    <span class="notif-body">
      <span class="notif-top"><b>Mon planning</b><small>maintenant</small></span>
      <b class="notif-title">🔓 Fonctionnalité mystère débloquée</b>
      <span class="notif-text">Quelqu'un s'est glissé dans ton planning… Touche pour découvrir.</span>
    </span>`;
  document.body.appendChild(n);
  requestAnimationFrame(() => n.classList.add('is-in'));
  try { navigator.vibrate && navigator.vibrate([60, 40, 60]); } catch (e) {}
  const hide = () => { n.classList.remove('is-in'); setTimeout(() => n.remove(), 400); };
  n.addEventListener('click', () => { hide(); openSurprise(); });
  setTimeout(hide, 7000);
}

/* ---------- Synchro Firebase ---------- */
function setStatus(t) { statusText = t; const el = $('.status'); if (el) el.textContent = t; }

// Une écriture : l'affichage suit tout seul via onSnapshot, on ne signale que les erreurs.
function write(promise) {
  promise.catch(err => { console.error(err); setStatus("Erreur d'enregistrement — réessaie"); });
}

let lastNotified = null;
function onData(data) {
  state = { rdv: data.rdv, ca: data.ca, surprise: data.surprise };
  ready = data.ready;
  statusText = data.pending ? (data.offline ? 'Hors ligne — synchro au retour du réseau' : 'Synchronisation…') : '';
  if (sheetOpen()) { setStatus(statusText); refreshBehindSheet(); } else render();
  // Nouvelle surprise reçue (au chargement ou en direct) → notif mystère
  if (ready && state.surprise && state.surprise.id !== lastNotified) {
    lastNotified = state.surprise.id;
    setTimeout(showMysteryNotif, 500);
  }
}

// Ne pas fermer une fenêtre ouverte quand les données changent : on met juste à jour derrière.
const sheetOpen = () => !$('#overlay').hidden;
function refreshBehindSheet() {
  const y = scrollY; render(); scrollTo(0, y);
}

function readLegacyData() {
  try {
    const local = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
    if (local && (local.rdv?.length || Object.keys(local.ca || {}).length)) return { data: local, name: 'localStorage' };
  } catch (e) {}
  if (window.SEED_DATA) return { data: window.SEED_DATA, name: 'data.js' };
  return { data: null, name: 'vide' };
}

async function startSync(u) {
  user = u; ready = false; render();
  stopSync = cloud.subscribeData(u.uid, onData, err => {
    console.error(err);
    setStatus('Accès refusé aux données — vérifie le compte');
  });
  try {
    const { data, name } = readLegacyData();
    const imported = await cloud.migrateOnce(u.uid, data, name);
    if (imported && name === 'localStorage') localStorage.setItem(LEGACY_KEY + '-sauvegarde', localStorage.getItem(LEGACY_KEY));
    if (imported && name === 'localStorage') localStorage.removeItem(LEGACY_KEY);
  } catch (e) {
    console.warn('Migration reportée (hors ligne ?)', e);
  }
}

function stopSyncing() {
  if (stopSync) stopSync();
  stopSync = null; user = null; ready = false;
  state = { rdv: [], ca: {}, surprise: null };
  closeSheet(); render();
}

/* ---------- Connexion ---------- */
const AUTH_ERRORS = {
  'auth/invalid-email': "L'e-mail n'est pas valide.",
  'auth/invalid-credential': 'E-mail ou mot de passe incorrect.',
  'auth/wrong-password': 'E-mail ou mot de passe incorrect.',
  'auth/user-not-found': 'E-mail ou mot de passe incorrect.',
  'auth/user-disabled': 'Ce compte est désactivé.',
  'auth/too-many-requests': 'Trop d\'essais. Réessaie dans quelques minutes.',
  'auth/network-request-failed': 'Pas de connexion internet.',
};
const authMessage = err => AUTH_ERRORS[err?.code] || 'Connexion impossible. Réessaie.';

async function onLogin(e) {
  e.preventDefault();
  const f = e.target, { email, password, remember } = f.elements;
  const btn = $('#login-btn');
  if (!email.value || !password.value) { $('.login-error').textContent = 'Remplis l\'e-mail et le mot de passe.'; return; }
  btn.disabled = true; btn.textContent = 'Connexion…';
  try {
    await cloud.login(email.value, password.value, remember.checked);
  } catch (err) {
    btn.disabled = false; btn.textContent = 'Se connecter';
    $('.login-error').textContent = authMessage(err);
  }
}

async function onForgot() {
  const email = $('#login').elements.email.value;
  const msg = $('.login-error');
  if (!email) { msg.textContent = 'Écris ton e-mail, puis touche « Mot de passe oublié ».'; return; }
  try { await cloud.resetPassword(email); msg.textContent = 'E-mail de réinitialisation envoyé 💌'; }
  catch (err) { msg.textContent = authMessage(err); }
}

/* ---------- Events ---------- */
const blank = date => ({ date, client: '', debut: '', fin: '', prix: null });
document.addEventListener('click', e => {
  if (e.target.closest('#title')) { countSecretTap(); return; }
  const b = e.target.closest('button');
  if (!b || b.closest('#overlay') || b.closest('#login')) return;
  if (b.id === 'logout') { cloud.logout(); return; }
  if (b.dataset.surprise) openSurprise();
  else if (b.dataset.mode) { view.mode = b.dataset.mode; render(); }
  else if (b.dataset.month) { view.mode = 'month'; view.m = +b.dataset.month; render(); scrollTo(0, 0); }
  else if (b.id === 'prev') { if (view.mode === 'year') view.y--; else if (--view.m < 0) { view.m = 11; view.y--; } render(); }
  else if (b.id === 'next') { if (view.mode === 'year') view.y++; else if (++view.m > 11) { view.m = 0; view.y++; } render(); }
  else if (b.id === 'fab') { const ds = monthDays(view.y, view.m); openRdv(blank(ds.find(k => k >= today) || ds[0] || today)); }
  else if (b.dataset.add) openRdv(blank(b.dataset.add));
  else if (b.dataset.ca) openDayTotal(b.dataset.ca);
  else if (b.dataset.id) { const r = state.rdv.find(x => x.id === b.dataset.id); if (r) openRdv(r); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

/* ---------- Pas de zoom au double tap (iOS) ---------- */
let lastTouchEnd = 0;
document.addEventListener('touchstart', e => {
  // Sur le titre, on bloque le geste natif : plus de zoom, les tapes sont comptées à la main
  if (e.target.closest('#title') || e.touches.length > 1) e.preventDefault();
}, { passive: false });
document.addEventListener('touchend', e => {
  if (e.target.closest('#title')) { e.preventDefault(); countSecretTap(); return; }
  const now = Date.now();
  if (now - lastTouchEnd < 350 && !e.target.closest('input, textarea')) e.preventDefault();
  lastTouchEnd = now;
}, { passive: false });
document.addEventListener('dblclick', e => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });

/* ---------- Start ---------- */
renderLoading();
cloud.watchAuth(u => {
  if (u && (!user || user.uid !== u.uid)) { if (stopSync) stopSync(); startSync(u); }
  else if (!u) stopSyncing();
});
