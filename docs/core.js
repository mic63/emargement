// Règles métier : calendrier, fériés, totaux, données. Aucun accès au DOM.

export const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet',
  'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
export const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
export const NB_COULEURS = 6;

const pad = n => String(n).padStart(2, '0');

// Les dates sont des chaînes « AAAA-MM-JJ » ; midi évite les pièges du changement d'heure.
export const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISO = s => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
export const addDays = (iso, n) => {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
};
export const addMonths = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  return toISO(new Date(y, m - 1 + n, 1, 12)).slice(0, 7);
};
export const monthOf = iso => iso.slice(0, 7);
export const monthLabel = month => `${MOIS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
export const shortDay = iso => `${JOURS[fromISO(iso).getDay()].slice(0, 3)} ${iso.slice(8)}`;
export const nowTime = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const mondayOf = iso => addDays(iso, -((fromISO(iso).getDay() + 6) % 7));

// Le week-end, on reste sur le vendredi qui précède.
export const workday = iso => {
  const g = fromISO(iso).getDay();
  return g === 6 ? addDays(iso, -1) : g === 0 ? addDays(iso, -2) : iso;
};

export function workdays(month) {
  const out = [];
  for (let d = `${month}-01`; monthOf(d) === month; d = addDays(d, 1)) {
    const g = fromISO(d).getDay();
    if (g !== 0 && g !== 6) out.push(d);
  }
  return out;
}

// Dimanche de Pâques (algorithme de Meeus, calendrier grégorien).
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return `${y}-${pad(Math.floor(n / 31))}-${pad((n % 31) + 1)}`;
}

export function holiday(iso) {
  const fixes = {
    '01-01': "Jour de l'An", '05-01': 'Fête du Travail', '05-08': 'Victoire 1945',
    '07-14': 'Fête nationale', '08-15': 'Assomption', '11-01': 'Toussaint',
    '11-11': 'Armistice 1918', '12-25': 'Noël',
  };
  const fixe = fixes[iso.slice(5)];
  if (fixe) return fixe;
  const p = easter(Number(iso.slice(0, 4)));
  if (iso === addDays(p, 1)) return 'Lundi de Pâques';
  if (iso === addDays(p, 39)) return 'Ascension';
  if (iso === addDays(p, 50)) return 'Lundi de Pentecôte';
  return null;
}

const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
export const isInverted = e => Boolean(e?.a && e?.d && toMin(e.d) <= toMin(e.a));
export const minutes = e => (e?.a && e?.d && !isInverted(e) ? toMin(e.d) - toMin(e.a) : 0);
export const isIncomplete = e => Boolean((e?.a || e?.d) && !minutes(e));
export const formatMin = m => (m ? `${Math.floor(m / 60)}h${pad(m % 60)}` : '');
export const formatTime = t => (t ? t.replace(':', 'h') : '');

// --- Données -------------------------------------------------------------
// { v, children:[{id,name,c}], sheets:{ "AAAA-MM": { children, entries:{ jour:{ idEnfant:{a,d,n} } } } } }
// a : arrivée, d : départ, n : commentaire libre.

export const MAX_NOTE = 300;
export const emptyState = () => ({ v: 1, children: [], sheets: {} });

const childHasEntries = (sheet, id) => Object.values(sheet.entries).some(day => day[id]);
const copy = children => children.map(c => ({ ...c }));

export function getSheet(state, month) {
  return state.sheets[month] ??= { children: copy(state.children), entries: {} };
}

// Après un changement dans la liste : les feuilles passées déjà remplies restent
// telles quelles ; ailleurs, un enfant retiré reste s'il a déjà des heures notées.
export function syncSheets(state, currentMonth) {
  for (const [month, sheet] of Object.entries(state.sheets)) {
    const filled = sheet.children.some(c => childHasEntries(sheet, c.id));
    if (month < currentMonth && filled) continue;
    const gone = sheet.children.filter(c =>
      !state.children.some(x => x.id === c.id) && childHasEntries(sheet, c.id));
    sheet.children = [...copy(state.children), ...gone];
  }
}

export function setField(sheet, iso, id, key, value) {
  const day = sheet.entries[iso] ??= {};
  const e = day[id] ??= {};
  if (value) e[key] = value; else delete e[key];
  if (!e.a && !e.d && !e.n) delete day[id];
  if (!Object.keys(day).length) delete sheet.entries[iso];
}

export const childTotal = (sheet, id) =>
  Object.values(sheet.entries).reduce((sum, day) => sum + minutes(day[id]), 0);

export function incompletes(sheet, month) {
  return workdays(month).flatMap(iso => sheet.children
    .filter(c => isIncomplete(sheet.entries[iso]?.[c.id]))
    .map(c => ({ iso, child: c, entry: sheet.entries[iso][c.id] })));
}

// Relit une sauvegarde en ne gardant que ce qui est bien formé ; lève une erreur sinon.
export function parseState(text) {
  const raw = JSON.parse(text);
  const okChildren = l => Array.isArray(l) && l.every(c =>
    c && typeof c.id === 'string' && typeof c.name === 'string');
  if (raw?.v !== 1 || !okChildren(raw.children) || !raw.sheets || typeof raw.sheets !== 'object') {
    throw new Error('Format inconnu');
  }
  const clean = l => l.map(c => ({ id: c.id, name: c.name, c: (Number(c.c) || 0) % NB_COULEURS }));
  const time = t => (/^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : '');
  const state = { v: 1, children: clean(raw.children), sheets: {} };
  for (const [month, s] of Object.entries(raw.sheets)) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !okChildren(s?.children)) throw new Error('Feuille illisible');
    const sheet = state.sheets[month] = { children: clean(s.children), entries: {} };
    for (const [iso, day] of Object.entries(s.entries ?? {})) {
      if (!/^\d{4}-\d\d-\d\d$/.test(iso) || monthOf(iso) !== month) continue;
      for (const [id, e] of Object.entries(day ?? {})) {
        if (time(e?.a)) setField(sheet, iso, id, 'a', e.a);
        if (time(e?.d)) setField(sheet, iso, id, 'd', e.d);
        if (typeof e?.n === 'string') setField(sheet, iso, id, 'n', e.n.slice(0, MAX_NOTE));
      }
    }
  }
  return state;
}
