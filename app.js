'use strict';

/* ---------- Config ---------- */
const STORE_KEY = 'planning-coiffure';
const MONTHS = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const MONTHS_SHORT = ['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
const WEEKDAYS = ['dim.','lun.','mar.','mer.','jeu.','ven.','sam.'];
const CLOSED = ['12-25', '01-01', '05-01'];        // jours fériés fermés (MM-JJ)
const OPEN_DAYS = [2, 3, 4, 5, 6];                  // mardi → samedi
const DEFAULT_DURATION = 30;                        // minutes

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
let state = window.SEED_DATA || { v: 0, ca: {}, rdv: [] };
try {
  const local = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
  if (local && local.v > state.v) state = local;
} catch (e) {}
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
function rdvRow(r) {
  return `<li><button class="rdv" data-id="${esc(r.id)}">
    <span class="time">${esc(r.debut)}${r.fin ? '<i>–' + esc(r.fin) + '</i>' : ''}</span>
    <span class="name">${esc(r.client) || '—'}</span>
    <span class="price">${money(r.prix)}</span></button></li>`;
}
function dayCard(k) {
  const d = parseKey(k), list = rdvOf(k), total = dayTotal(k);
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
      <h1>${title}</h1>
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

function render() {
  $('#root').innerHTML = `<main class="wrap">${view.mode === 'year' ? renderYear() : renderMonth()}</main>
  ${view.mode === 'month' ? '<button class="fab" id="fab">+ Rendez-vous</button>' : ''}
  <div id="overlay" hidden></div>`;
}

/* ---------- Sheets (modals) ---------- */
function openSheet(html, onSubmit) {
  const ov = $('#overlay');
  ov.innerHTML = `<form class="sheet" id="sheet" novalidate>${html}</form>`;
  ov.hidden = false;
  const form = $('#sheet');
  form.addEventListener('submit', e => { e.preventDefault(); onSubmit(form); });
  ov.addEventListener('click', e => { if (e.target === ov || e.target.hasAttribute('data-close')) closeSheet(); });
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
    state.rdv = editing ? state.rdv.map(x => x.id === r.id ? item : x) : [...state.rdv, item];
    closeSheet(); save();
  });
  const { debut, fin, prix } = form.elements;
  debut.addEventListener('change', () => {
    if (!fin.value || fin.value <= debut.value) fin.value = addMinutes(debut.value, DEFAULT_DURATION);
  });
  form.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => { prix.value = c.dataset.p; }));
  const del = form.querySelector('#del');
  if (del) del.addEventListener('click', () => {
    if (del.dataset.armed) { state.rdv = state.rdv.filter(x => x.id !== r.id); closeSheet(); save(); }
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
    if (f.elements.ca.value === '') delete state.ca[k]; else state.ca[k] = +f.elements.ca.value;
    closeSheet(); save();
  });
}

/* ---------- Save ---------- */
function setStatus(t) { statusText = t; const el = $('.status'); if (el) el.textContent = t; }
function save() {
  state.v = Date.now();
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
    render(); setStatus('Enregistré');
  } catch (e) {
    render(); setStatus("Impossible d'enregistrer sur cet appareil");
  }
}

/* ---------- Events ---------- */
const blank = date => ({ date, client: '', debut: '', fin: '', prix: null });
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b.closest('#overlay')) return;
  if (b.dataset.mode) { view.mode = b.dataset.mode; render(); }
  else if (b.dataset.month) { view.mode = 'month'; view.m = +b.dataset.month; render(); scrollTo(0, 0); }
  else if (b.id === 'prev') { if (view.mode === 'year') view.y--; else if (--view.m < 0) { view.m = 11; view.y--; } render(); }
  else if (b.id === 'next') { if (view.mode === 'year') view.y++; else if (++view.m > 11) { view.m = 0; view.y++; } render(); }
  else if (b.id === 'fab') { const ds = monthDays(view.y, view.m); openRdv(blank(ds.find(k => k >= today) || ds[0] || today)); }
  else if (b.dataset.add) openRdv(blank(b.dataset.add));
  else if (b.dataset.ca) openDayTotal(b.dataset.ca);
  else if (b.dataset.id) { const r = state.rdv.find(x => x.id === b.dataset.id); if (r) openRdv(r); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

/* ---------- Start ---------- */
render();
