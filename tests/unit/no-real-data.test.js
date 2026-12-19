// Mechanism for the CLAUDE.md hard rule "No real participant data, ever" (issue #3).
// Every UCI value written anywhere in the repo's text must be the sentinel 0000000, and every date of birth must be
// the sentinel 01/01/2000; the on-disk .xlsx fixtures must parse to the same sentinel UCI. A real-shaped value
// anywhere fails the suite. It cannot see a real NAME or a real dollar figure: those stay a review item.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const SKIP_DIRS = new Set(['.git', 'node_modules', 'vendor']);
const TEXT = /\.(js|mjs|cjs|json|md|html|css|txt|ya?ml|csv)$/i;
const UCI_SENTINEL = '0000000';
const DOB_SENTINEL = '01/01/2000';

// A UCI label, then within 30 characters on the same line a run of 7 or more digits.
const UCI_RE = /\bUCI\b[^\n\d]{0,30}?(\d{7,})/gi;
// A date-of-birth label, then within 40 characters on the same line a m/d/y or y-m-d date.
const DOB_RE = /\b(?:DOB|date of birth|birth ?date)\b[^\n]{0,40}?(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2})/gi;

function scanText(text) {
  const out = [];
  for (const m of text.matchAll(UCI_RE)) if (!/^0+$/.test(m[1])) out.push('UCI ' + m[1]);
  for (const m of text.matchAll(DOB_RE)) if (m[1] !== DOB_SENTINEL) out.push('DOB ' + m[1]);
  return out;
}

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) yield* walk(path.join(dir, e.name)); }
    else if (TEXT.test(e.name)) yield path.join(dir, e.name);
  }
}

test('scanText flags real-shaped values and passes the sentinels (control)', () => {
  const uci = '76543' + '21';                 // built at run time so this file holds no real-shaped literal
  assert.deepEqual(scanText(`UCI # ${uci}`), ['UCI ' + uci]);
  assert.deepEqual(scanText(`Participant (UCI: ${uci})`), ['UCI ' + uci]);
  const md = '03/14/19' + '88', iso = '19' + '88-03-14';
  assert.deepEqual(scanText(`DOB: ${md}`), ['DOB ' + md]);
  assert.deepEqual(scanText(`date of birth ${iso}`), ['DOB ' + iso]);
  assert.deepEqual(scanText(`UCI # ${UCI_SENTINEL}, DOB ${DOB_SENTINEL}`), []);
  assert.deepEqual(scanText('UCI numbers, dates of birth, addresses'), []);
});

test('no real-shaped UCI or date of birth in any text file of the repo', () => {
  const bad = [];
  for (const f of walk(ROOT)) {
    for (const hit of scanText(fs.readFileSync(f, 'utf8'))) bad.push(path.relative(ROOT, f) + ': ' + hit);
  }
  assert.deepEqual(bad, []);
});

test('the .xlsx fixtures carry the sentinel UCI', { skip: !fs.existsSync(path.join(ROOT, 'tests', 'fixtures', 'ace-plan.xlsx')) && 'no fixtures' }, () => {
  const XLSX = require('../../vendor/xlsx.full.min.js');
  const parsers = require('../../parsers/index.js');
  for (const f of ['ace-plan.xlsx', 'ace-report.xlsx']) {
    const { data } = parsers.parse(XLSX.read(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', f)), { type: 'buffer' }));
    assert.equal(data.participant.uci, UCI_SENTINEL, f);
  }
});

module.exports = { scanText };
