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
let state = { rdv: [], ca: {}, surprise: null, cafes: { du: 0, qui: '' } };    // rempli en temps réel par Firebase
let user = null;          // connexion anonyme (invisible)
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
function rdvRow(r, isNext = false) {
  if (r.isSurprise) return surpriseRow(r);
  return `<li><button class="rdv${isNext ? ' is-next' : ''}" data-id="${esc(r.id)}">${isNext ? '<span class="next-tag">À suivre</span>' : ''}
    <span class="time">${esc(r.debut)}${r.fin ? '<i>–' + esc(r.fin) + '</i>' : ''}</span>
    <span class="name">${esc(r.client) || '—'}</span>
    <span class="price">${money(r.prix)}</span></button></li>`;
}
// Prochain RDV d'aujourd'hui (celui qui n'est pas encore fini)
function nextRdvId(list) {
  const t = new Date(), nowHM = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
  const next = list.find(r => !r.isSurprise && (r.fin || addMinutes(r.debut, DEFAULT_DURATION) || '99:99') > nowHM);
  return next ? next.id : null;
}

function dayCard(k) {
  const d = parseKey(k), total = dayTotal(k), s = state.surprise;
  const list = rdvOf(k).concat(s && s.date === k ? [{ ...s, isSurprise: true }] : [])
    .sort((a, b) => (a.debut || '').localeCompare(b.debut || ''));
  const past = k < today ? ' is-past' : '';

  // Jour vide : une seule ligne fine pour raccourcir la liste
  if (!list.length && !total && k !== today) {
    return `<article class="day is-empty${past}" id="day-${k}">
      <div class="day-date"><b>${d.getDate()}</b><span>${WEEKDAYS[d.getDay()]}</span></div>
      <span class="day-none">Aucun RDV</span>
      <button class="day-total" data-ca="${k}" aria-label="Saisir le C.A du jour">0 €</button>
      <button class="day-add-mini" data-add="${k}" aria-label="Ajouter un RDV le ${d.getDate()}">+</button>
    </article>`;
  }

  const nextId = k === today ? nextRdvId(list) : null;
  return `<article class="day${k === today ? ' is-today' : ''}${past}" id="day-${k}">
    <header class="day-head">
      <div class="day-date"><b>${d.getDate()}</b><span>${WEEKDAYS[d.getDay()]}</span></div>
      <button class="day-total" data-ca="${k}" aria-label="Modifier le C.A du jour">${money(total || 0)}${k in state.ca ? '<small>saisi</small>' : ''}</button>
    </header>
    ${list.length ? `<ul>${list.map(r => rdvRow(r, r.id === nextId)).join('')}</ul>` : ''}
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
  return `<div class="top-row">
      <span></span>
      <div class="tabs" role="tablist">
        <button role="tab" data-mode="month" aria-selected="${view.mode === 'month'}">Mois</button>
        <button role="tab" data-mode="year" aria-selected="${view.mode === 'year'}">Année</button>
      </div>
      <span class="icon cal" aria-hidden="false"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>
        <input type="date" id="go-date" class="cal-input" aria-label="Aller à une date">
      </span>
    </div>
    <nav class="month">
      <button class="icon" id="prev" aria-label="Précédent">‹</button>
      <h1><button type="button" class="title-tap" id="title">${title}</button></h1>
      <button class="icon" id="next" aria-label="Suivant">›</button>
    </nav>`;
}

/* ---------- Record du mois (Reine du ciseau) ---------- */
const RECORD_KEY = 'planning-record-vu';

// Vrai si le mois affiché bat le C.A de tous les mois précédents.
function isRecordMonth(y, m, total) {
  if (total <= 0) return false;
  const current = dateKey(y, m, 1).slice(0, 7);
  const months = new Set([...state.rdv.map(r => r.date.slice(0, 7)), ...Object.keys(state.ca).map(k => k.slice(0, 7))]);
  const previous = [...months].filter(k => k < current);
  if (!previous.length) return false;
  const best = Math.max(...previous.map(k => monthStats(+k.slice(0, 4), +k.slice(5, 7) - 1).total));
  return total > best;
}

function recordBadge(y, m, total) {
  if (!isRecordMonth(y, m, total)) return '';
  const key = dateKey(y, m, 1).slice(0, 7);
  let seen = null; try { seen = localStorage.getItem(RECORD_KEY); } catch (e) {}
  if (seen !== key) {
    try { localStorage.setItem(RECORD_KEY, key); } catch (e) {}
    setTimeout(() => { document.body.insertAdjacentHTML('beforeend', sparkles(30).replace('class="sparks"', 'class="sparks crown-rain"')); setTimeout(() => $('.crown-rain')?.remove(), 4500); }, 300);
  }
  return `<p class="record">👑 Record battu ! <span>Reine du ciseau</span></p>`;
}

/* ---------- Compteur de cafés ---------- */
// « 1 café ☕ », « 2 cafés », « un café » → nombre de cafés ; 0 si le prix ne parle pas de café.
function cafesIn(prix) {
  const t = String(prix || '').toLowerCase();
  if (!t.includes('café') && !t.includes('cafe')) return 0;
  const n = parseInt(t, 10);
  return n > 0 ? Math.min(n, 20) : 1;
}

const CAFE_LINES = [
  'Ça commence à faire une belle ardoise…',
  'Le barista du coin te remercie d\'avance.',
  'Une dette, c\'est sacré.',
  'À ce rythme, c\'est un abonnement.',
];

function cafeCard() {
  const { du, qui } = state.cafes;
  if (!du || du <= 0) return '';
  const who = esc(qui || 'Quelqu\'un');
  const cups = '☕'.repeat(Math.min(du, 8)) + (du > 8 ? '…' : '');
  return `<section class="cafes">
    <div class="cafes-text">
      <b>${who} te doit ${du} café${du > 1 ? 's' : ''}</b>
      <span>${cups}</span>
      <small>${CAFE_LINES[du % CAFE_LINES.length]}</small>
    </div>
    <button type="button" class="cafes-pay" id="cafe-paid">Payé ✓</button>
  </section>`;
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
    + recordBadge(y, m, total)
    + summary("Chiffre d'affaires", total, [['RDV', count], ['Jours', worked], ['Moyenne / jour', worked ? money(Math.round(total / worked)) : '—']])
    + cafeCard()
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

function renderLoading(text = 'Chargement du planning…') {
  $('#root').innerHTML = `<main class="login"><p class="loading">${esc(text)}</p></main>`;
}

let renderPending = false;
function render(force = false) {
  if (!user || !ready) return renderLoading();
  // Ne pas détruire le calendrier natif pendant qu'il est ouvert (sauf quand on y va exprès)
  if (!force && isDateInput(document.activeElement)) {
    if (!renderPending) { renderPending = true; document.activeElement.addEventListener('blur', () => { renderPending = false; render(); }, { once: true }); }
    return;
  }
  $('#root').innerHTML = `<main class="wrap">${surpriseBanner()}${view.mode === 'year' ? renderYear() : renderMonth()}
  </main>
  ${view.mode === 'month' ? '<button class="fab" id="fab">+ Rendez-vous</button>' : ''}
  <button type="button" class="today-chip" id="go-today" hidden>↺ Aujourd'hui</button>`;
  requestAnimationFrame(updateTodayChip);
}

// Le raccourci « Aujourd'hui » n'apparaît que quand aujourd'hui n'est pas à l'écran.
function updateTodayChip() {
  const chip = $('#go-today');
  if (!chip) return;
  const el = document.getElementById('day-' + today);
  const r = el && el.getBoundingClientRect();
  const onScreen = view.mode === 'month' && r && r.bottom > 0 && r.top < innerHeight;
  chip.hidden = !!onScreen;
}

/* ---------- Aller à une date ---------- */
function goToDate(k) {
  const d = parseKey(k);
  view.mode = 'month'; view.y = d.getFullYear(); view.m = d.getMonth();
  render(true);
  // Le jour peut être fermé : on vise le jour affiché le plus proche.
  const days = monthDays(view.y, view.m);
  const target = days.find(x => x >= k) || days[days.length - 1];
  const el = target && document.getElementById('day-' + target);
  if (!el) return;
  el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  el.classList.add('is-target');
  setTimeout(() => el.classList.remove('is-target'), 1800);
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
    write(cloud.saveRdv(item));
  });
  const { debut, fin, prix } = form.elements;
  debut.addEventListener('change', () => {
    if (!fin.value || fin.value <= debut.value) fin.value = addMinutes(debut.value, DEFAULT_DURATION);
  });
  form.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => { prix.value = c.dataset.p; }));
  const del = form.querySelector('#del');
  if (del) del.addEventListener('click', () => {
    if (del.dataset.armed) { closeSheet(); write(cloud.deleteRdv(r.id)); }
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
    write(cloud.setDayTotal(k, v === '' ? null : +v));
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
    const cafes = cafesIn(surprise.prix);
    if (cafes) write(cloud.addCafes(cafes, surprise.titre));   // chaque surprise payée en café s'ajoute à l'ardoise
    try { localStorage.setItem(SEEN_KEY, surprise.id); } catch (e) {}   // toi, tu ne vois pas la bannière
    closeSheet();
    write(cloud.setSurprise(surprise));
  });
  const del = form.querySelector('#del');
  if (del) del.addEventListener('click', () => {
    if (del.dataset.armed) { closeSheet(); write(cloud.setSurprise(null)); }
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

let lastNotified = null, shownOnce = false;
function onData(data) {
  state = { rdv: data.rdv, ca: data.ca, surprise: data.surprise, cafes: data.cafes };
  ready = data.ready;
  statusText = data.pending ? (data.offline ? 'Hors ligne — synchro au retour du réseau' : 'Synchronisation…') : '';
  const firstShow = ready && !shownOnce;
  if (sheetOpen()) { setStatus(statusText); refreshBehindSheet(); } else render();
  if (firstShow) { shownOnce = true; setTimeout(() => goToDate(today), 60); }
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
  user = u;
  if (stopSync) return;    // déjà en écoute
  stopSync = cloud.subscribeData(onData, err => {
    console.error(err);
    if (ready) setStatus('Accès refusé aux données');
    else renderLoading('Impossible de charger le planning. Réessaie plus tard.');
  });
  try {
    const { data, name } = readLegacyData();
    const source = await cloud.migrateOnce(u.uid, data, name);
    if (source === 'localStorage') {
      localStorage.setItem(LEGACY_KEY + '-sauvegarde', localStorage.getItem(LEGACY_KEY));
      localStorage.removeItem(LEGACY_KEY);
    }
  } catch (e) {
    console.warn('Migration reportée (hors ligne ?)', e);
  }
}

/* ---------- Events ---------- */
const blank = date => ({ date, client: '', debut: '', fin: '', prix: null });
document.addEventListener('click', e => {
  if (e.target.closest('#title')) { countSecretTap(); return; }
  const b = e.target.closest('button');
  if (!b || b.closest('#overlay')) return;
  if (b.id === 'cafe-paid') { write(cloud.addCafes(-1)); return; }
  if (b.id === 'go-today') { goToDate(today); return; }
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
// Sélecteur de date : le vrai champ date est posé (invisible) sur l'icône calendrier,
// donc un tap ouvre directement le calendrier natif du téléphone.
// On attend un court instant après le choix (la roue de l'iPhone envoie plusieurs « change »),
// puis on va à la date ; pendant ce temps, aucun rafraîchissement ne ferme le calendrier.
const isDateInput = el => el && el.id === 'go-date';
let pickTimer = null;
document.addEventListener('click', e => {
  if (!isDateInput(e.target)) return;
  e.target.value = e.target.value || dateKey(view.y, view.m, 1);
  try { e.target.showPicker(); } catch (err) {}     // ordinateur : ouvre le calendrier
});
document.addEventListener('change', e => {
  if (!isDateInput(e.target) || !e.target.value) return;
  const v = e.target.value;
  clearTimeout(pickTimer);
  pickTimer = setTimeout(() => { e.target.blur(); goToDate(v); }, 600);
});

/* ---------- Bouton + qui se cache en descendant ---------- */
let lastScrollY = 0;
addEventListener('scroll', () => {
  const fab = $('#fab');
  if (fab) fab.classList.toggle('is-hidden', scrollY > lastScrollY && scrollY > 120);
  lastScrollY = scrollY;
  updateTodayChip();
}, { passive: true });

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
// Connexion anonyme automatique, puis écoute du planning partagé.
cloud.connect(startSync, err => {
  console.error(err);
  renderLoading('Connexion impossible. Vérifie internet et recharge la page.');
});
