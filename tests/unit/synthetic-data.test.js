// Mechanism for CLAUDE.md "No real participant data, ever": every UCI and date of birth in the repo must be an
// obvious placeholder. Scans tracked text files, every cell of every tracked .xlsx, and the in-memory test workbooks.
//   UCI  → all zeros (0000000)                 DOB → January 1 (01/01/YYYY or YYYY-01-01)
// Anything else that looks like one is treated as possibly real and fails the suite.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const XLSX = require('../../vendor/xlsx.full.min.js');
const W = require('./ace-workbooks.js');

const ROOT = path.join(__dirname, '..', '..');
const UCI_INLINE = /\bUCI\b[^\n\d]{0,12}(\d{5,10})\b/gi;
const DOB_INLINE = /\b(?:DOB|date of birth|birth ?date)\b[^\n\d]{0,12}(\d{1,4}[/-]\d{1,2}[/-]\d{2,4})\b/gi;
const UCI_LABEL = /^\s*UCI\b/i;
const DOB_LABEL = /^\s*(?:DOB|date of birth|birth ?date)\b/i;

const fakeUci = v => /^0+$/.test(String(v).trim());
function fakeDob(v) {
  const s = String(v).trim();
  return /^0?1[/-]0?1[/-]\d{2,4}$/.test(s) || /^\d{4}-01-01$/.test(s);
}

// Returns a list of "where: what" strings for every real-shaped UCI or DOB in the text.
function scanText(text, where) {
  const hits = [];
  for (const m of text.matchAll(UCI_INLINE)) if (!fakeUci(m[1])) hits.push(`${where}: UCI ${m[1]}`);
  for (const m of text.matchAll(DOB_INLINE)) if (!fakeDob(m[1])) hits.push(`${where}: DOB ${m[1]}`);
  return hits;
}

// ACE-style grids put the label on one row and the value in the cell below (or, in some exports, to the right).
function scanWorkbook(wb, where) {
  const hits = [];
  for (const name of wb.SheetNames) {
    const g = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: false, defval: '' });
    g.forEach((row, r) => row.forEach((cell, c) => {
      const s = String(cell), at = `${where} [${name}!R${r + 1}C${c + 1}]`;
      hits.push(...scanText(s, at));
      const near = [g[r + 1] && g[r + 1][c], row[c + 1]].map(v => String(v ?? '').trim()).filter(Boolean);
      if (UCI_LABEL.test(s)) for (const v of near) if (/^\d{5,10}$/.test(v) && !fakeUci(v)) hits.push(`${at}: UCI ${v}`);
      if (DOB_LABEL.test(s)) for (const v of near) if (/\d[/-]\d/.test(v) && !fakeDob(v)) hits.push(`${at}: DOB ${v}`);
    }));
  }
  return hits;
}

const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean)
  .filter(f => f !== 'vendor/xlsx.full.min.js'); // the minified library only; the rest of vendor/ is scanned

// Real-shaped control values are assembled at run time so this file's own source never holds one next to a label
// (the text scan below reads this file too; excluding it by name would leave a place to hide data).
const CTRL_ID = String(1234500 + 67);
const CTRL_ID2 = String(7654300 + 21);
const CTRL_US = ['03', '14', '1998'].join('/');
const CTRL_ISO = ['1998', '03', '14'].join('-');

test('positive control: the scanners flag a real-shaped UCI and DOB and pass the placeholders', () => {
  assert.deepEqual(scanText("uci: '0000000', dob: '01/01/2000', UCI: 0000000", 'ok'), []);
  assert.equal(scanText("uci: '" + CTRL_ID + "'", 't').length, 1);
  assert.equal(scanText('Riley Sample (UCI: ' + CTRL_ID2 + ')', 't').length, 1);
  assert.equal(scanText("dob: '" + CTRL_US + "'", 't').length, 1);
  assert.equal(scanText('Date of birth ' + CTRL_ISO, 't').length, 1);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['UCI #', 'DOB'], [Number(CTRL_ID), CTRL_US]]), 'S');
  assert.equal(scanWorkbook(wb, 'grid').length, 2);
  const ok = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(ok, XLSX.utils.aoa_to_sheet([['UCI #', 'DOB'], ['0000000', '01/01/2000']]), 'S');
  assert.deepEqual(scanWorkbook(ok, 'grid'), []);
});

test('tracked text files hold no real-shaped UCI or date of birth', () => {
  const files = tracked.filter(f => !/\.xlsx$/i.test(f));
  assert.ok(files.length > 10, 'git ls-files saw ' + files.length + ' files');
  const hits = files.flatMap(f => scanText(fs.readFileSync(path.join(ROOT, f), 'utf8'), f));
  assert.deepEqual(hits, []);
});

test('tracked workbooks and the in-memory test workbooks hold only placeholder UCIs and DOBs', () => {
  const books = tracked.filter(f => /\.xlsx$/i.test(f));
  assert.ok(books.length >= 2, 'expected the ACE fixtures, saw ' + books.length);
  const hits = books.flatMap(f => scanWorkbook(XLSX.read(fs.readFileSync(path.join(ROOT, f)), { type: 'buffer' }), f));
  hits.push(...scanWorkbook(W.planWorkbook(), 'ace-workbooks planWorkbook'));
  hits.push(...scanWorkbook(W.reportWorkbook(), 'ace-workbooks reportWorkbook'));
  assert.deepEqual(hits, []);
});
