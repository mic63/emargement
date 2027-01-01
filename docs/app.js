import * as C from './core.js';
import { buildPdf, pdfName } from './pdf.js';

const KEY = 'emargement';
const $app = document.getElementById('app');
const $toast = document.getElementById('toast');
const today = () => C.toISO(new Date());

// --- Stockage local ---
let state = load();
function load() {
  const text = localStorage.getItem(KEY);
  if (!text) return C.emptyState();
  try { return C.parseState(text); } catch {
    localStorage.setItem(`${KEY}-illisible`, text); // on garde une copie plutôt que de l'écraser
    return C.emptyState();
  }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch {
    toast("Enregistrement impossible : la mémoire de l'iPhone est pleine.");
    return false;
  }
}

// --- Petits outils d'affichage ---
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
let toastTimer;
function toast(message, undo) {
  clearTimeout(toastTimer);
  $toast.replaceChildren(message);
  if (undo) $toast.append(h('button', { onclick: () => { $toast.className = ''; undo(); } }, 'Annuler'));
  $toast.className = 'on';
  toastTimer = setTimeout(() => { $toast.className = ''; }, 5000);
}
const plural = (n, s) => `${n} ${s}${n > 1 ? 's' : ''}`;
const arrow = (dir, label, onclick) =>
  h('button', { class: 'arrow', 'aria-label': label, onclick }, dir < 0 ? '‹' : '›');

// --- Navigation ---
let view = state.children.length ? 'jour' : 'enfants';
let day = C.workday(today());
let month = C.monthOf(today());
let openedOn = today();

function go(v) {
  if (v === 'feuille' && view === 'jour') month = C.monthOf(day);
  view = v;
  render();
  scrollTo(0, 0);
}
function render() {
  document.querySelectorAll('#tabs button').forEach(b =>
    b.toggleAttribute('aria-current', b.dataset.view === view));
  $app.replaceChildren(...{ jour: viewDay, feuille: viewSheet, enfants: viewChildren }[view]());
}

// --- Jour ---
function viewDay() {
  const sheet = C.getSheet(state, C.monthOf(day));
  const now = today(), d = C.fromISO(day), monday = C.mondayOf(day);
  const ferie = C.holiday(day);
  const week = [0, 1, 2, 3, 4].map(i => C.addDays(monday, i));
  const move = iso => { day = iso; render(); };

  const head = h('header', {},
    h('div', { class: 'bar' },
      h('p', {}, C.monthLabel(C.monthOf(day))),
      day !== C.workday(now) && h('button', { class: 'link', onclick: () => move(C.workday(now)) }, "Revenir à aujourd'hui")),
    h('div', { class: 'week' },
      arrow(-1, 'Semaine précédente', () => move(C.addDays(day, -7))),
      week.map(iso => {
        const s = state.sheets[C.monthOf(iso)], entries = Object.values(s?.entries[iso] ?? {});
        const mark = entries.some(C.isIncomplete) ? 'partial' : entries.length ? 'done' : '';
        const label = { partial: ', à compléter', done: ', rempli' }[mark] ?? '';
        return h('button', {
          class: `day ${C.holiday(iso) ? 'off' : ''} ${iso === now ? 'now' : ''}`, 'data-mark': mark,
          'aria-pressed': String(iso === day), 'aria-label': `${C.JOURS[C.fromISO(iso).getDay()]} ${C.fromISO(iso).getDate()}${label}`,
          onclick: () => move(iso),
        }, h('span', {}, C.JOURS[C.fromISO(iso).getDay()].slice(0, 3)), h('b', {}, String(C.fromISO(iso).getDate())));
      }),
      arrow(1, 'Semaine suivante', () => move(C.addDays(day, 7)))),
    h('h1', {}, `${C.JOURS[d.getDay()]} ${d.getDate() === 1 ? '1er' : d.getDate()} ${C.MOIS[d.getMonth()].toLowerCase()}`));

  if (ferie) return [head, h('p', { class: 'empty' }, `Jour férié : ${ferie}. Rien à remplir.`)];
  if (!sheet.children.length) {
    return [head, h('div', { class: 'empty' }, h('p', {}, "Ajoutez d'abord les enfants que vous gardez."),
      h('button', { class: 'main', onclick: () => go('enfants') }, 'Ajouter les enfants'))];
  }
  return [head, h('ul', { class: 'kids' }, sheet.children.map(c => childRow(sheet, c, day === now)))];
}

function childRow(sheet, child, isToday) {
  const iso = day;
  const entry = () => sheet.entries[iso]?.[child.id] ?? {};
  const total = h('output', { class: 'total' }), warning = h('p', { class: 'warn', role: 'alert' });
  const actions = h('div', { class: 'actions' });

  const field = (key, label) => {
    const input = h('input', { type: 'time', 'aria-label': `${label} de ${child.name}` });
    // iOS déclenche « input » à chaque cran de la molette : on met à jour sans reconstruire le champ.
    input.addEventListener('input', () => { C.setField(sheet, iso, child.id, key, input.value); save(); refresh(); });
    return { key, input, el: h('label', { class: 'time' }, h('span', {}, label), input) };
  };
  const fields = [field('a', 'Arrivée'), field('d', 'Départ')];

  const note = h('textarea', { rows: 1, maxlength: C.MAX_NOTE, 'aria-label': `Commentaire pour ${child.name}` }, entry().n ?? '');
  const grow = () => { note.style.height = 'auto'; note.style.height = `${note.scrollHeight}px`; };
  note.addEventListener('input', () => {
    C.setField(sheet, iso, child.id, 'n', note.value.trim() ? note.value : '');
    save(); grow();
  });
  requestAnimationFrame(grow);

  const stamp = key => {
    C.setField(sheet, iso, child.id, key, C.nowTime());
    save(); render();
  };
  const clear = () => {
    const old = { ...entry() };
    ['a', 'd'].forEach(k => C.setField(sheet, iso, child.id, k, ''));
    save(); render();
    toast(`Heures de ${child.name} effacées.`, () => {
      ['a', 'd'].forEach(k => C.setField(sheet, iso, child.id, k, old[k]));
      save(); render();
    });
  };
  function refresh() {
    const e = entry();
    fields.forEach(f => {
      if (f.input.value !== (e[f.key] ?? '')) f.input.value = e[f.key] ?? '';
      f.el.classList.toggle('blank', !e[f.key]);
    });
    total.textContent = C.formatMin(C.minutes(e));
    warning.textContent = C.isInverted(e) ? "Le départ doit être après l'arrivée." : '';
    const next = !isToday ? null : !e.a && !e.d ? 'a' : e.a && !e.d ? 'd' : null;
    actions.replaceChildren(...[
      next && h('button', { class: 'stamp', onclick: () => stamp(next) }, next === 'a' ? 'Arrive maintenant' : 'Part maintenant'),
      (e.a || e.d) && h('button', { class: 'link', 'aria-label': `Effacer les heures de ${child.name}`, onclick: clear }, 'Effacer les heures'),
    ].filter(Boolean));
  }
  refresh();
  return h('li', { class: `kid c${child.c}` },
    h('div', { class: 'name' }, h('h2', {}, child.name), total),
    h('div', { class: 'times' }, fields.map(f => f.el)), warning,
    h('label', { class: 'time comment' }, h('span', {}, 'Commentaire'), note), actions);
}

// --- Feuille du mois ---
function viewSheet() {
  const sheet = C.getSheet(state, month), missing = C.incompletes(sheet, month);
  const openDay = iso => { day = iso; go('jour'); };
  const head = h('header', {}, h('div', { class: 'month' },
    arrow(-1, 'Mois précédent', () => { month = C.addMonths(month, -1); render(); }),
    h('h1', {}, C.monthLabel(month)),
    arrow(1, 'Mois suivant', () => { month = C.addMonths(month, 1); render(); })));
  if (!sheet.children.length) {
    return [head, h('div', { class: 'empty' }, h('p', {}, "Ajoutez d'abord les enfants que vous gardez."),
      h('button', { class: 'main', onclick: () => go('enfants') }, 'Ajouter les enfants'))];
  }
  const cols = sheet.children.length * 4;
  const table = h('table', {},
    h('thead', {},
      h('tr', {}, h('th', { rowspan: 2, scope: 'col' }, 'Date'),
        sheet.children.map(c => h('th', { colspan: 4, scope: 'colgroup', class: `first c${c.c}` }, c.name))),
      h('tr', {}, sheet.children.flatMap(() => ['Arrivée', 'Départ', 'Total', 'Commentaire'].map((t, i) =>
        h('th', { scope: 'col', class: i ? null : 'first' }, t))))),
    h('tbody', {}, C.workdays(month).map(iso => {
      const ferie = C.holiday(iso);
      const cls = `${C.fromISO(iso).getDay() === 5 ? 'friday' : ''} ${ferie ? 'off' : ''} ${iso === today() ? 'now' : ''}`;
      return h('tr', { class: cls, onclick: () => openDay(iso) },
        h('th', { scope: 'row' }, h('button', { 'aria-label': `Ouvrir ${C.shortDay(iso)}` }, C.shortDay(iso))),
        ferie ? h('td', { colspan: cols, class: 'first' }, h('span', { class: 'ferie' }, `Férié - ${ferie}`))
          : sheet.children.flatMap(c => {
            const e = sheet.entries[iso]?.[c.id], bad = C.isIncomplete(e) ? ' bad' : '';
            return [h('td', { class: `first${bad}` }, C.formatTime(e?.a)), h('td', { class: bad }, C.formatTime(e?.d)),
              h('td', { class: 'sum' }, C.formatMin(C.minutes(e))), h('td', { class: 'note' }, h('div', {}, e?.n ?? ''))];
          }));
    })),
    h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'Total'),
      sheet.children.map(c => h('td', { colspan: 4, class: 'first' }, C.formatMin(C.childTotal(sheet, c.id)) || '0h00')))));

  const share = canShare(new File(['x'], 'x.pdf', { type: 'application/pdf' }));
  return [head,
    missing.length > 0 && h('div', { class: 'missing' },
      h('p', {}, 'À compléter avant d\'exporter :'),
      h('ul', {}, missing.map(({ iso, child, entry: e }) => h('li', {}, h('button', { class: 'link', onclick: () => openDay(iso) },
        `${C.shortDay(iso)}, ${child.name} : ${C.isInverted(e) ? 'horaires inversés' : e.a ? 'départ manquant' : 'arrivée manquante'}`))))),
    h('div', { class: 'scroll', tabindex: 0, role: 'region', 'aria-label': 'Feuille du mois' }, table),
    h('div', { class: 'export' },
      h('button', { class: 'main', onclick: exportPdf }, share ? 'Exporter ou imprimer' : 'Télécharger le PDF'),
      share && h('p', { class: 'hint' }, 'Dans le menu qui s\'ouvre : Imprimer, Enregistrer dans Fichiers, Mail ou Messages.'))].filter(Boolean);
}

const canShare = file => Boolean(navigator.canShare?.({ files: [file] }));
async function deliver(file) {
  if (canShare(file)) {
    try { await navigator.share({ files: [file] }); return true; } catch (err) {
      if (err.name === 'AbortError') return false; // menu refermé
    }
  }
  const url = URL.createObjectURL(file);
  const a = h('a', { href: url, download: file.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
const exportPdf = () => deliver(new File([buildPdf(C.getSheet(state, month), month)], pdfName(month), { type: 'application/pdf' }));

// --- Enfants et réglages ---
const standalone = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;

function commitChildren() {
  C.syncSheets(state, C.monthOf(today()));
  save(); render();
}
function viewChildren() {
  const kids = state.children;
  const swap = i => { [kids[i - 1], kids[i]] = [kids[i], kids[i - 1]]; commitChildren(); };
  const remove = c => {
    if (!confirm(`Retirer ${c.name} ? Les heures déjà notées restent dans les feuilles.`)) return;
    state.children = kids.filter(x => x !== c);
    commitChildren();
  };
  const field = h('input', { type: 'text', name: 'prenom', maxlength: 30, placeholder: 'Prénom', 'aria-label': "Prénom de l'enfant à ajouter",
    autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'done' });
  const add = e => {
    e.preventDefault();
    const name = field.value.trim();
    if (!name) return field.focus();
    const used = kids.map(k => k.c);
    const free = [...Array(C.NB_COULEURS).keys()].find(c => !used.includes(c)) ?? kids.length % C.NB_COULEURS;
    kids.push({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, name, c: free });
    commitChildren();
    $app.querySelector('form input').focus();
  };

  return [
    h('header', {}, h('h1', {}, kids.length ? plural(kids.length, 'enfant') : 'Qui gardez-vous ?')),
    !standalone() && h('div', { class: 'install' },
      h('p', {}, h('strong', {}, "Installez d'abord l'application.")),
      h('p', {}, "Dans Safari, touchez Partager puis « Sur l'écran d'accueil ». Ouvrez ensuite Émargement depuis son icône et saisissez les prénoms là-bas : les données de Safari n'y sont pas reprises.")),
    h('ul', { class: 'list' }, kids.map((c, i) => h('li', { class: `c${c.c}` },
      h('input', { type: 'text', maxlength: 30, value: c.name, 'aria-label': `Prénom de ${c.name}`, autocomplete: 'off', enterkeyhint: 'done',
        onkeydown: e => e.key === 'Enter' && e.target.blur(),
        onchange: e => { c.name = e.target.value.trim() || c.name; commitChildren(); } }),
      i > 0 && h('button', { class: 'arrow', 'aria-label': `Monter ${c.name}`, onclick: () => swap(i) }, '↑'),
      h('button', { class: 'link', 'aria-label': `Retirer ${c.name}`, onclick: () => remove(c) }, 'Retirer')))),
    h('form', { class: 'add', onsubmit: add }, field, h('button', { class: 'main' }, 'Ajouter')),
    h('p', { class: 'hint' }, "Les changements s'appliquent à la feuille du mois en cours et aux suivantes. Les feuilles passées déjà remplies ne changent pas."),
    h('section', { class: 'backup' },
      h('h2', {}, 'Sauvegarde'),
      h('p', {}, "Tout est enregistré uniquement sur ce téléphone. Supprimer l'application efface les feuilles : gardez une copie de temps en temps."),
      h('div', { class: 'row' },
        h('button', { class: 'second', onclick: backup }, 'Sauvegarder'),
        h('label', { class: 'second' }, 'Restaurer', h('input', { type: 'file', accept: '.json,application/json', onchange: restore })))),
  ].filter(Boolean);
}
const backup = () => deliver(new File([JSON.stringify(state)], `emargement-sauvegarde-${today()}.json`, { type: 'application/json' }));
async function restore(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let next;
  try { next = C.parseState(await file.text()); } catch {
    return toast("Ce fichier n'est pas une sauvegarde d'Émargement.");
  }
  if (!confirm('Remplacer toutes les données de ce téléphone par cette sauvegarde ?')) return;
  state = next;
  if (save()) toast('Sauvegarde restaurée.');
  render();
}

// --- Démarrage ---
document.getElementById('tabs').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) go(b.dataset.view);
});
// L'application reste souvent ouverte en arrière-plan : au retour un autre jour, on affiche aujourd'hui.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || openedOn === today()) return;
  openedOn = today();
  day = C.workday(openedOn);
  month = C.monthOf(openedOn);
  C.getSheet(state, month);
  save(); render();
});
C.getSheet(state, month);
save();
render();
navigator.storage?.persist?.().catch(() => {});
navigator.serviceWorker?.register('sw.js').catch(() => {});
