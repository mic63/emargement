import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../docs/core.js';
import { buildPdf, pdfName } from '../docs/pdf.js';

test('décembre 2026 : mêmes lignes que la feuille papier', () => {
  const d = C.workdays('2026-12');
  assert.equal(d.length, 23);
  assert.equal(C.shortDay(d[0]), 'Mar 01');
  assert.equal(C.shortDay(d.at(-1)), 'Jeu 31');
  assert.equal(C.holiday('2026-12-25'), 'Noël');
});
test('fériés mobiles', () => {
  assert.equal(C.easter(2026), '2026-04-05');
  assert.equal(C.easter(2027), '2027-03-28');
  assert.equal(C.holiday('2027-03-29'), 'Lundi de Pâques');
  assert.equal(C.holiday('2027-05-06'), 'Ascension');
  assert.equal(C.holiday('2027-05-17'), 'Lundi de Pentecôte');
  assert.equal(C.holiday('2027-05-18'), null);
});
test('week-end et mois', () => {
  assert.equal(C.workday('2027-05-01'), '2027-04-30');
  assert.equal(C.workday('2027-01-03'), '2027-01-01');
  assert.equal(C.addMonths('2026-12', 1), '2027-01');
  assert.equal(C.mondayOf('2027-01-03'), '2026-12-28');
});
test('totaux', () => {
  assert.equal(C.formatMin(C.minutes({ a: '08:15', d: '17:00' })), '8h45');
  assert.equal(C.minutes({ a: '17:00', d: '08:00' }), 0);
  assert.ok(C.isIncomplete({ a: '08:00' }));
  assert.ok(C.isIncomplete({ a: '17:00', d: '08:00' }));
  assert.ok(!C.isIncomplete(undefined));
});
const kid = (id, name) => ({ id, name, c: 0 });
test('changer la liste respecte les feuilles remplies', () => {
  const s = C.emptyState();
  s.children = [kid('a', 'Alix'), kid('b', 'Basile')];
  for (const m of ['2026-12', '2027-01']) C.setField(C.getSheet(s, m), `${m}-04`, 'a', 'a', '08:00');
  s.children = [kid('b', 'Bazile')];
  C.syncSheets(s, '2027-01');
  assert.deepEqual(s.sheets['2026-12'].children.map(c => c.name), ['Alix', 'Basile']);
  assert.deepEqual(s.sheets['2027-01'].children.map(c => c.name), ['Bazile', 'Alix']);
  assert.deepEqual(C.getSheet(s, '2027-02').children.map(c => c.name), ['Bazile']);
});
test('sauvegarde relue à l\'identique, fichier étranger refusé', () => {
  const s = C.emptyState();
  s.children = [kid('a', 'Alix')];
  C.setField(C.getSheet(s, '2027-01'), '2027-01-04', 'a', 'a', '08:00');
  assert.deepEqual(C.parseState(JSON.stringify(s)), s);
  assert.throws(() => C.parseState('{"x":1}'));
  assert.throws(() => C.parseState('bonjour'));
});
test('PDF : structure valide, accents, pagination', () => {
  const s = C.emptyState();
  s.children = Array.from({ length: 7 }, (_, i) => kid(`k${i}`, i ? `Zoé (${i})` : 'Łucja 🙂'));
  const bytes = buildPdf(C.getSheet(s, '2027-08'), '2027-08');
  const text = Buffer.from(bytes).toString('latin1');
  assert.match(text, /\/Count 2/);
  const at = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(at, at + 4), 'xref');
  [...text.matchAll(/^(\d{10}) 00000 n/gm)].forEach((m, i) =>
    assert.ok(text.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)));
  assert.equal(pdfName('2026-12'), 'emargement_decembre_2026.pdf');
  assert.equal(pdfName('2027-08'), 'emargement_aout_2027.pdf');
});
test('commentaires : conservés, sans effet sur les heures, repris en entier dans le PDF', () => {
  const s = C.emptyState();
  s.children = [kid('a', 'Alix'), kid('b', 'Basile'), kid('c', 'Chloé'), kid('d', 'Dora')];
  const sheet = C.getSheet(s, '2027-01');
  C.setField(sheet, '2027-01-04', 'a', 'n', 'Malade 🤒');
  assert.ok(!C.isIncomplete(sheet.entries['2027-01-04'].a));
  assert.equal(C.childTotal(sheet, 'a'), 0);
  assert.deepEqual(C.parseState(JSON.stringify(s)), s);
  const pdf = () => Buffer.from(buildPdf(sheet, '2027-01')).toString('latin1');
  assert.match(pdf(), /\(Malade\) Tj/);
  assert.match(pdf(), /\/Count 1 /);
  C.setField(sheet, '2027-01-05', 'b', 'n', 'mot '.repeat(70) + 'final');
  assert.match(pdf(), /\/Count 2 /);
  assert.match(pdf(), /final\) Tj/);
  C.setField(sheet, '2027-01-04', 'a', 'n', '');
  assert.equal(sheet.entries['2027-01-04'], undefined);
});
