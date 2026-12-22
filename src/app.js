import { parseShareText } from './parser.js';
import { mergeSessions, groupDays, totals, bySeason, records, toCSV, toBackup, fromBackup } from './model.js';
import { drawChart } from './chart.js';

const KEY = 'ski-history';
const SHARE_CACHE = 'ski-history-partage';
const $ = (id) => document.getElementById(id);

// textContent partout : les textes importés ne sont jamais interprétés comme du HTML.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

// replaceChildren écrirait « null » en toutes lettres pour une section absente.
const fill = (node, ...children) => node.replaceChildren(...children.filter(Boolean));

const NB = '\u00a0';
const num = (v, digits = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/\u202f/g, NB);
const unit = (v, u, digits = 0) => (v === null ? 'Inconnu' : num(v, digits) + NB + u);
const duration = (s) => {
  if (s === null) return 'Inconnu';
  if (s < 60) return `${s}${NB}s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m}${NB}min` : `${Math.floor(m / 60)}${NB}h${NB}${String(m % 60).padStart(2, '0')}`;
};
const longDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const plural = (n, one, many) => `${num(n)}${NB}${n > 1 ? many : one}`;
const capital = (s) => s[0].toUpperCase() + s.slice(1);

const MEASURES = {
  alt: { label: 'Altitude', title: 'Altitude minimale et maximale par journée', peaks: true, low: (d) => d.altMin, high: (d) => d.altMax, text: (d) => (d.altMax === null ? 'Inconnue' : `${num(d.altMin ?? d.altMax)} à ${unit(d.altMax, 'm')}`) },
  vert: { label: 'Dénivelé', title: 'Dénivelé descendu par journée', high: (d) => d.vertDown, text: (d) => unit(d.vertDown, 'm') },
  dist: { label: 'Distance', title: 'Distance de descente par journée', high: (d) => d.distDown, text: (d) => unit(d.distDown, 'km', 1) },
  speed: { label: 'Vitesse max', title: 'Vitesse maximale par journée', high: (d) => d.maxSpeed, text: (d) => unit(d.maxSpeed, 'km/h', 1) },
};
const RECORDS = {
  maxSpeed: ['Vitesse max', (v) => unit(v, 'km/h', 1)],
  distDown: ['Plus longue journée en descente', (v) => unit(v, 'km', 1)],
  vertDown: ['Plus gros dénivelé descendu', (v) => unit(v, 'm')],
  altMax: ['Point le plus haut', (v) => unit(v, 'm')],
};

let state = { sessions: [], places: {} };
let season = null; // null : toutes les saisons
let measure = 'alt';
let blocked = false; // données présentes mais illisibles : ne rien écraser

function load() {
  const saved = localStorage.getItem(KEY);
  if (!saved) return;
  const data = fromBackup(saved);
  if (!data) { blocked = true; return; }
  state = { sessions: data.sessions, places: data.places };
}

// Rend false si l'écriture échoue ; l'état en mémoire reste alors l'ancien.
function commit(next) {
  if (blocked) return false;
  try { localStorage.setItem(KEY, toBackup(next)); } catch { return false; }
  state = next;
  navigator.storage?.persist?.();
  return true;
}
const SAVE_ERROR = 'Le navigateur refuse d’enregistrer : espace plein ou navigation privée. Rien n’a été modifié.';

let toastTimer;
function toast(message) {
  $('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 5000);
}

function importTexts(texts) {
  const errors = [];
  let incoming = [];
  let places = { ...state.places };
  for (const { name, text } of texts) {
    const backup = fromBackup(text);
    if (backup) {
      incoming = incoming.concat(backup.sessions);
      places = { ...backup.places, ...places };
      if (backup.skipped) errors.push(`${name} : ${plural(backup.skipped, 'enregistrement illisible', 'enregistrements illisibles')}.`);
      continue;
    }
    const parsed = parseShareText(text);
    incoming = incoming.concat(parsed.sessions);
    errors.push(...parsed.errors.map((e) => `${name} : ${e}`));
  }
  const { sessions, added, updated, ignored } = mergeSessions(state.sessions, incoming);
  if (incoming.length && !commit({ sessions, places })) return { errors: [SAVE_ERROR], message: '' };
  if (added || updated) season = null;
  render();
  const message = [
    added && plural(added, 'enregistrement ajouté', 'enregistrements ajoutés'),
    updated && plural(updated, 'mis à jour', 'mis à jour'),
    ignored && plural(ignored, 'déjà présent', 'déjà présents'),
  ].filter(Boolean).join(', ');
  return { errors, message };
}

function finishImport({ errors, message }) {
  $('import-result').replaceChildren(...[message, ...errors].filter(Boolean).map((t) => el('p', { textContent: t })));
  if (errors.length) { if (!$('import').open) $('import').showModal(); return; }
  if (message) {
    $('import').close();
    $('import-form').reset();
    $('import-result').replaceChildren();
    toast(message);
  }
}

function openImport() {
  $('import-result').replaceChildren();
  $('import').showModal();
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const today = () => new Date().toLocaleDateString('sv-SE');

function openDay(date) {
  const d = groupDays(state.sessions, state.places).find((x) => x.date === date);
  if (!d) return;
  const facts = [
    ['Vitesse max', unit(d.maxSpeed, 'km/h', 1)],
    d.avgDown && ['Vitesse moyenne en descente (calculée)', unit(d.avgDown, 'km/h', 1)],
    ['Distance en descente', unit(d.distDown, 'km', 1)],
    ['Distance en remontée', unit(d.distUp, 'km', 1)],
    ['Dénivelé descendu', unit(d.vertDown, 'm')],
    ['Dénivelé remonté', unit(d.vertUp, 'm')],
    ['Altitude max', unit(d.altMax, 'm')],
    ['Altitude min', unit(d.altMin, 'm')],
    ['Temps en descente', duration(d.timeDown)],
    ['Temps en remontée', duration(d.timeUp)],
    ['Pause', duration(d.timePause)],
    ['Temps total', duration(d.timeTotal)],
  ].filter(Boolean);
  const place = el('input', { type: 'text', id: 'place', value: d.place, placeholder: 'Les Saisies', maxLength: 80, autocomplete: 'off' });
  const save = (e) => {
    e.preventDefault();
    const places = { ...state.places };
    if (place.value.trim()) places[date] = place.value.trim(); else delete places[date];
    if (!commit({ ...state, places })) return toast(SAVE_ERROR);
    $('day').close(); render(); toast('Station enregistrée');
  };
  const remove = () => {
    if (!confirm(`Supprimer la journée du ${longDate(date)} de Ski History ?`)) return;
    const places = { ...state.places };
    delete places[date];
    if (!commit({ sessions: state.sessions.filter((s) => !s.start.startsWith(date)), places })) return toast(SAVE_ERROR);
    $('day').close(); render(); toast('Journée supprimée');
  };
  fill($('day-body'),
    el('h2', { id: 'day-title', tabIndex: -1, autofocus: true, textContent: capital(longDate(date)) }),
    el('p', { className: 'note', textContent: `${plural(d.sessions.length, 'enregistrement', 'enregistrements')}, début à ${d.sessions.map((s) => s.start.slice(11, 16)).join(' et ')}` }),
    el('dl', { className: 'facts' }, ...facts.flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })])),
    d.sessions.some((s) => s.vertFixed) ? el('p', { className: 'note', textContent: 'Ski Tracker avait inversé descente et remontée dans le dénivelé. C’est corrigé ici.' }) : null,
    el('form', { onsubmit: save }, el('label', { htmlFor: 'place', textContent: 'Station' }), place,
      el('div', { className: 'actions' },
        el('button', { type: 'button', className: 'danger', textContent: 'Supprimer la journée', onclick: remove }),
        el('button', { type: 'button', textContent: 'Fermer', onclick: () => $('day').close() }),
        el('button', { className: 'primary', textContent: 'Enregistrer la station' }))),
    el('details', {}, el('summary', { textContent: 'Texte d’origine' }), ...d.sessions.map((s) => el('pre', { textContent: s.raw || 'Non conservé' }))),
  );
  $('day').showModal();
}

function toggles(className, label, options, current, pick) {
  return el('div', { className, role: 'group', 'aria-label': label }, ...options.map(([value, text]) =>
    el('button', { type: 'button', textContent: text, 'aria-pressed': String(value === current), onclick: () => { pick(value); render(); } })));
}

function emptyView() {
  return el('section', { className: 'empty' },
    el('h2', { textContent: 'Récupère ta première journée' }),
    el('ol', {}, ...['Ouvre Ski Tracker, puis Historique, et choisis une journée.', 'Touche Partager et copie le texte.', 'Reviens ici et touche Importer.'].map((t) => el('li', { textContent: t }))),
    el('p', { className: 'sub', textContent: 'Tes données restent dans ce navigateur. Rien n’est envoyé sur internet.' }));
}

function render() {
  const main = $('main');
  if (blocked) {
    main.replaceChildren(el('section', { className: 'empty' }, el('h2', { textContent: 'Historique illisible' }),
      el('p', { textContent: 'Les données enregistrées ne peuvent pas être lues. Elles n’ont pas été effacées. Télécharge-les avant toute autre action.' }),
      el('div', { className: 'saves' }, el('button', { textContent: 'Télécharger les données brutes', onclick: () => download(`ski-history-brut-${today()}.json`, localStorage.getItem(KEY), 'application/json') }))));
    return;
  }
  const all = groupDays(state.sessions, state.places);
  if (!all.length) { main.replaceChildren(emptyView()); return; }

  const seasons = bySeason(all);
  if (season && !seasons.some((s) => s.season === season)) season = null;
  const days = season ? all.filter((d) => d.season === season) : all;
  const t = totals(days);
  const m = MEASURES[measure];
  const plot = el('div', { className: 'plot' });

  fill(main,
    seasons.length > 1 && toggles('seasons', 'Saison', [[null, 'Toutes les saisons'], ...seasons.map((s) => [s.season, s.season])], season, (v) => { season = v; }),
    el('p', { className: 'summary', textContent: `${plural(t.days, 'journée', 'journées')} de ski, ${unit(t.vertDown, 'm')} de dénivelé descendu` }),
    el('p', { className: 'sub', textContent: `${unit(t.distDown, 'km', 1)} en descente, ${unit(t.distUp, 'km', 1)} en remontée, ${duration(t.timeTotal)} d’enregistrement.` }),
    toggles('measures', 'Mesure du graphique', Object.entries(MEASURES).map(([k, v]) => [k, v.label]), measure, (v) => { measure = v; }),
    plot,
    el('section', {}, el('h2', { textContent: 'Records' }), el('dl', { className: 'records' }, ...records(days).map(({ key, day }) =>
      el('div', {}, el('dt', { textContent: RECORDS[key][0] }), el('dd', { textContent: RECORDS[key][1](day[key]) }),
        el('dd', {}, el('button', { className: 'link', textContent: longDate(day.date), onclick: () => openDay(day.date) })))))),
    seasons.length > 1 ? el('section', {}, el('h2', { textContent: 'Saisons' }), el('div', { className: 'table' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['Saison', 'Journées', 'Descente', 'Dénivelé', 'Vitesse max'].map((h) => el('th', { scope: 'col', textContent: h })))),
      el('tbody', {}, ...seasons.map((s) => el('tr', {}, el('th', { scope: 'row', textContent: s.season }),
        ...[num(s.days), unit(s.distDown, 'km', 1), unit(s.vertDown, 'm'), unit(s.maxSpeed, 'km/h', 1)].map((v) => el('td', { textContent: v })))))))) : null,
    el('section', {}, el('h2', { textContent: 'Journées' }), el('ul', { className: 'days' }, ...[...days].reverse().map((d) =>
      el('li', {}, el('button', { type: 'button', onclick: () => openDay(d.date) },
        el('span', { className: 'when', textContent: capital(longDate(d.date)) }), el('span', { className: 'num', textContent: unit(d.vertDown, 'm') }),
        el('span', { className: 'more', textContent: d.place || 'Station non renseignée' }), el('span', { className: 'num more', textContent: `${unit(d.distDown, 'km', 1)}, ${unit(d.maxSpeed, 'km/h', 1)}` })))))),
    el('section', {}, el('h2', { textContent: 'Sauvegarde' }),
      el('p', { className: 'sub', textContent: 'Ton historique n’existe que dans ce navigateur. Télécharge une sauvegarde de temps en temps ; tu peux la réimporter sur un autre appareil.' }),
      el('div', { className: 'saves' },
        el('button', { textContent: 'Télécharger la sauvegarde', onclick: () => download(`ski-history-${today()}.json`, toBackup(state), 'application/json') }),
        el('button', { textContent: 'Exporter en CSV', onclick: () => download(`ski-history-${today()}.csv`, toCSV(all), 'text/csv;charset=utf-8') }))),
  );
  const tab = main.querySelector('.seasons [aria-pressed=true]');
  if (tab) tab.parentNode.scrollLeft = tab.offsetLeft - tab.parentNode.offsetLeft - 48;
  drawChart(plot, days, m, { longDate, num, openDay });
}

$('open-import').addEventListener('click', openImport);
document.querySelector('[data-close]').addEventListener('click', () => $('import').close());
$('paste').addEventListener('click', async () => {
  try { $('import-text').value = await navigator.clipboard.readText(); } catch { $('import-result').textContent = 'Le navigateur bloque le presse-papiers. Appuie longuement dans la zone de texte pour coller.'; }
});
$('import-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const texts = [];
  if ($('import-text').value.trim()) texts.push({ name: 'Texte collé', text: $('import-text').value });
  for (const f of $('import-files').files) texts.push({ name: f.name, text: await f.text() });
  if (!texts.length) { $('import-result').textContent = 'Colle un texte ou choisis un fichier.'; return; }
  finishImport(importTexts(texts));
});

// Texte reçu depuis le menu Partager d'Android : déposé ici par le service worker.
async function receiveShare() {
  if (!new URLSearchParams(location.search).has('partage') || !('caches' in window)) return;
  history.replaceState(null, '', './');
  const cache = await caches.open(SHARE_CACHE);
  for (const request of await cache.keys()) {
    const text = await (await cache.match(request)).text();
    $('import-text').value = text;
    finishImport(importTexts([{ name: 'Partage', text }]));
    await cache.delete(request);
  }
}

let width = innerWidth;
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; render(); } });
// Un autre onglet a modifié l'historique : relire, sinon l'un écraserait l'autre.
addEventListener('storage', (e) => { if (e.key === KEY) { state = { sessions: [], places: {} }; load(); render(); } });
load();
render();
receiveShare();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
