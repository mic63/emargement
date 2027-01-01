// Génère la feuille d'émargement en PDF (A4 paysage), d'après le modèle papier, avec une colonne commentaire.
import { workdays, holiday, shortDay, monthLabel, minutes, formatMin, formatTime,
  childTotal, fromISO } from './core.js';

// Largeurs Helvetica (caractères 32 à 126), en millièmes de corps.
const d10 = Array(10).fill(556);
const REGULAR = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, ...d10,
  278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722,
  778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500,
  556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500,
  500, 500, 334, 260, 334, 584];
const BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, ...d10,
  333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722,
  778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556,
  611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556,
  556, 500, 389, 280, 389, 584];

const WIN = { 'Œ': 0x8c, 'œ': 0x9c, 'Ÿ': 0x9f, 'Š': 0x8a, 'š': 0x9a, 'Ž': 0x8e, 'ž': 0x9e, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94,
  '–': 0x96, '—': 0x97, '…': 0x85, '€': 0x80 };
const WIDE = { '‘': 250, '’': 250, '“': 500, '”': 500, '–': 556, '€': 556 };
const base = ch => ch.normalize('NFD')[0];

// Les polices standard du PDF n'ont pas d'émojis : on les retire.
const clean = text => text.normalize('NFC')
  .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{1F1E6}-\u{1F1FF}\u200d\ufe0f]/gu, '').replace(/\s+/g, ' ').trim();

function encode(text) {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    const code = ch.codePointAt(0);
    const ok = n => (n >= 32 && n < 127) || (n >= 160 && n < 256);
    if (ok(code)) out += String.fromCharCode(code);
    else if (WIN[ch]) out += String.fromCharCode(WIN[ch]);
    else out += ok(base(ch).codePointAt(0)) ? base(ch) : '?';
  }
  return out;
}

const width = (text, size, bold) => [...text].reduce((w, ch) => {
  const i = base(ch).codePointAt(0) - 32;
  return w + ((bold ? BOLD : REGULAR)[i] ?? WIDE[ch] ?? 1000);
}, 0) * size / 1000;

// Coupe un texte en lignes ; un mot plus large que la case est coupé lui aussi.
function wrap(text, size, max) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const last = lines.at(-1), joined = last ? `${last} ${word}` : word;
    if (width(joined, size) <= max) { lines[lines.length - 1] = joined; continue; }
    if (last) lines.push('');
    for (const ch of word) {
      if (lines.at(-1) && width(lines.at(-1) + ch, size) > max) lines.push('');
      lines[lines.length - 1] += ch;
    }
  }
  return lines;
}

const PAGE = { w: 841.89, h: 595.28, x: 22.68, width: 796.53 };
const TOP = 535.76, HEAD1 = 18.43, HEAD2 = 17.01, ROW = 18.71, TOTAL = 22.68, DATE = 62.36;
const MAX_PER_PAGE = 4;
const COLS = [0, .185, .37, .545, 1]; // arrivée, départ, total, commentaire

const show = (str, x, y, size, bold) =>
  `0 g BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${encode(str).replace(/[\\()]/g, '\\$&')}) Tj ET`;

function page(sheet, month, children) {
  const ops = [], cut = [];
  const n = v => Number(v.toFixed(2));
  const rect = (x, y, w, h, rgb) => ops.push(`${rgb} rg ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f`);
  const line = (x1, y1, x2, y2) => ops.push(`${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S`);
  const text = (str, cx, y, size, bold, max = Infinity) => {
    str = clean(str);
    if (!str) return;
    while (size > 6 && width(str, size, bold) > max) size -= 0.5;
    while (str.length > 1 && width(str, size, bold) > max) str = str.slice(0, -1);
    ops.push(show(str, cx - width(str, size, bold) / 2, y, size, bold));
  };
  // Commentaire sur une ou deux lignes ; s'il est trop long, il est repris en entier à la fin du PDF.
  const comment = (str, x, rowTop, max) => {
    const size = [8, 7, 6].find(s => wrap(str, s, max).length <= (s === 8 ? 1 : 2)) ?? 6;
    let lines = wrap(str, size, max);
    const tooLong = lines.length > 2;
    if (tooLong) {
      let end = lines[1];
      while (width(`${end}…`, size) > max) end = end.slice(0, -1);
      lines = [lines[0], `${end.trimEnd()}…`];
    }
    const first = lines.length === 1 ? 12.55 : 8.2;
    lines.forEach((l, i) => ops.push(show(l, x, rowTop - first - i * (size + 1), size)));
    return tooLong;
  };

  const days = workdays(month);
  const left = PAGE.x, right = left + PAGE.width, body = left + DATE;
  const cw = (right - body) / children.length;
  const mid = k => cw * (COLS[k] + COLS[k + 1]) / 2;
  const yRows = TOP - HEAD1 - HEAD2, yTotal = yRows - days.length * ROW, bottom = yTotal - TOTAL;
  const GREEN = '.859 .914 .847', GREY = '.902 .902 .902';

  text(`Feuille d'émargement - ${monthLabel(month)}`, PAGE.w / 2, 551.43, 18, true);
  rect(left, yRows, PAGE.width, HEAD1 + HEAD2, GREEN);
  rect(left, bottom, DATE, TOTAL, GREEN);
  days.forEach((iso, i) => holiday(iso) && rect(left, yRows - (i + 1) * ROW, PAGE.width, ROW, GREY));

  text('Date', left + DATE / 2, TOP - 21.3, 9, true);
  children.forEach((c, i) => {
    const x = body + i * cw;
    text(c.name, x + cw / 2, TOP - 12.8, 9, true, cw - 8);
    ['Arrivée', 'Départ', 'Total', 'Commentaire'].forEach((t, k) =>
      text(t, x + mid(k), TOP - 30.5, 9, true, cw * (COLS[k + 1] - COLS[k]) - 4));
  });
  days.forEach((iso, i) => {
    const y = yRows - i * ROW - 12.55;
    text(shortDay(iso), left + DATE / 2, y, 8, false);
    const ferie = holiday(iso);
    if (ferie) return text(`Férié - ${ferie}`, (body + right) / 2, y, 8, false);
    children.forEach((c, k) => {
      const e = sheet.entries[iso]?.[c.id];
      [formatTime(e?.a), formatTime(e?.d), formatMin(minutes(e))]
        .forEach((t, j) => text(t, body + k * cw + mid(j), y, 8, false));
      const note = clean(e?.n ?? '');
      if (note && comment(note, body + k * cw + cw * COLS[3] + 3, yRows - i * ROW, cw * (1 - COLS[3]) - 6)) {
        cut.push({ label: `${shortDay(iso)}, ${c.name}`, note });
      }
    });
  });
  text('Total mois', left + DATE / 2, bottom + 8.3, 9, true);
  children.forEach((c, i) => text(formatMin(childTotal(sheet, c.id)), body + (i + .5) * cw, bottom + 8.3, 9, true));

  // Un trait vertical s'interrompt sur les lignes de jours fériés.
  const vertical = (x, from, to) => {
    let y = from;
    days.forEach((iso, i) => {
      if (!holiday(iso)) return;
      const rowTop = yRows - i * ROW;
      if (y > rowTop) line(x, y, x, rowTop);
      y = rowTop - ROW;
    });
    if (y > to) line(x, y, x, to);
  };
  ops.push('.5 G .5 w');
  ops.push(`${n(left)} ${n(bottom)} ${PAGE.width} ${n(TOP - bottom)} re S`);
  line(body, TOP - HEAD1, right, TOP - HEAD1);
  for (let i = 0; i <= days.length; i++) line(left, yRows - i * ROW, right, yRows - i * ROW);
  children.forEach((c, i) => [1, 2, 3].forEach(k => vertical(body + (i + COLS[k]) * cw, TOP - HEAD1, yTotal)));
  ops.push('0 G 1.5 w');
  line(body, TOP, body, bottom);
  children.slice(1).forEach((c, i) => vertical(body + (i + 1) * cw, TOP, bottom));
  days.forEach((iso, i) => {
    if (fromISO(iso).getDay() === 5 && i < days.length - 1) line(left, yRows - (i + 1) * ROW, right, yRows - (i + 1) * ROW);
  });
  return { content: ops.join('\n'), cut };
}

// Pages supplémentaires avec le texte entier des commentaires abrégés dans le tableau.
function commentPages(cut, month) {
  const pages = [];
  let y = 0;
  for (const { label, note } of cut) {
    const lines = wrap(note, 10, PAGE.width);
    if (!pages.length || y - 14 * (lines.length + 1) < 30) {
      const title = `Commentaires complets - ${monthLabel(month)}`;
      pages.push([show(title, (PAGE.w - width(title, 18, true)) / 2, 551.43, 18, true)]);
      y = 515;
    }
    const ops = pages.at(-1);
    ops.push(show(clean(label), PAGE.x, y, 10, true));
    lines.forEach((l, i) => ops.push(show(l, PAGE.x, y - 14 * (i + 1), 10)));
    y -= 14 * (lines.length + 1) + 10;
  }
  return pages.map(p => p.join('\n'));
}

export function buildPdf(sheet, month) {
  const kids = sheet.children;
  const tables = Math.max(1, Math.ceil(kids.length / MAX_PER_PAGE));
  const per = Math.ceil(kids.length / tables);
  const sheets = Array.from({ length: tables }, (_, i) =>
    page(sheet, month, kids.slice(i * per, (i + 1) * per)));
  const contents = [...sheets.map(s => s.content), ...commentPages(sheets.flatMap(s => s.cut), month)];

  const font = name => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${contents.length} /Kids [${contents.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`,
    font('Helvetica'), font('Helvetica-Bold')];
  contents.forEach((c, i) => objs.push(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.w} ${PAGE.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`,
    `<< /Length ${c.length} >>\nstream\n${c}\nendstream`));

  let out = '%PDF-1.4\n';
  const offsets = objs.map((o, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, ch => ch.charCodeAt(0));
}

export const pdfName = month =>
  `emargement_${monthLabel(month).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(' ', '_')}.pdf`;
