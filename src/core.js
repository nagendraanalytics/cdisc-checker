// Reads SDTM files and checks them. No network, no storage: everything happens in memory.

/* ---------- reading files ---------- */
const utf = new TextDecoder('utf-8', { fatal: true }), win = new TextDecoder('windows-1252');
const text = b => { try { return utf.decode(b) } catch { return win.decode(b) } };
const ascii = (b, o, n) => { let s = ''; for (let i = o; i < o + n && i < b.length; i++) s += String.fromCharCode(b[i]); return s };

// SAS transport files hold numbers as IBM mainframe floats, not the kind JavaScript uses.
export function ibm(b, o, n) {
  if (b[o] === 0x2e || b[o] === 0x5f || (b[o] >= 0x41 && b[o] <= 0x5a)) { let z = true; for (let i = 1; i < n; i++) if (b[o + i]) z = false; if (z) return null }
  let m = 0; for (let i = 1; i < 8; i++) m = m * 256 + (i < n ? b[o + i] : 0);
  if (!m) return 0;
  const v = m / 2 ** 56 * 16 ** ((b[o] & 0x7f) - 64);
  return b[o] & 0x80 ? -v : +v.toPrecision(15);
}
export const err = (code, msg) => Object.assign(new Error(msg), { code });

export function parseXpt(buf, file) {
  const b = new Uint8Array(buf), H = 'HEADER RECORD*******';
  if (b.length < 240 || ascii(b, 0, 20) !== H) throw err('format', 'This is not a SAS transport file.');
  if (/^LIBV8/.test(ascii(b, 20, 8))) throw err('v8', 'This is a version 8 transport file. Submissions use version 5, so export it again as version 5.');
  const out = [], v = new DataView(b.buffer, b.byteOffset, b.byteLength); let p = 240;
  while (p + 80 <= b.length && ascii(b, p, 28) === H + 'MEMBER  ') {
    const size = +ascii(b, p + 74, 4) || 140;
    const name = ascii(b, p + 160 + 8, 8).trim(), label = text(b.subarray(p + 240 + 32, p + 240 + 72)).trim();
    p += 320;
    if (ascii(b, p, 28) !== H + 'NAMESTR ') throw err('format', 'The file is damaged: its variable list is missing.');
    const nv = +ascii(b, p + 54, 4); p += 80;
    const cols = [];
    for (let i = 0; i < nv; i++) {
      const q = p + i * size;
      cols.push({ num: v.getInt16(q) === 1, length: v.getInt16(q + 4), name: ascii(b, q + 8, 8).trim(), label: text(b.subarray(q + 16, q + 56)).trim(), at: v.getInt32(q + 84), values: [] });
    }
    p += Math.ceil(nv * size / 80) * 80;
    if (ascii(b, p, 28) !== H + 'OBS     ') throw err('format', 'The file is damaged: its records are missing.');
    p += 80;
    const len = cols.reduce((s, c) => s + c.length, 0);
    let end = b.length;
    for (let q = p; q + 28 <= b.length; q += 80) if (b[q] === 72 && ascii(b, q, 28) === H + 'MEMBER  ') { end = q; break }
    let n = len ? Math.floor((end - p) / len) : 0;
    // The last 80-byte block is padded with spaces. When records are short, that padding can look like blank records.
    const blank = r => { for (let i = p + r * len, e = i + len; i < e; i++) if (b[i] !== 32) return false; return true };
    while (n && (end - (p + (n - 1) * len)) <= 80 && blank(n - 1)) n--;
    for (const c of cols) {
      const a = c.values = new Array(n);
      for (let r = 0, o = p + c.at; r < n; r++, o += len) {
        if (c.num) a[r] = ibm(b, o, c.length);
        else { let e = o + c.length; while (e > o && (b[e - 1] === 32 || b[e - 1] === 0)) e--; let s = '', hi = false; for (let i = o; i < e; i++) { if (b[i] > 127) { hi = true; break } s += String.fromCharCode(b[i]) } a[r] = hi ? text(b.subarray(o, e)) : s }
      }
    }
    out.push({ name, label, file, kind: 'xpt', n, cols: cols.map(({ at, ...c }) => c) });
    p = end;
  }
  if (!out.length) throw err('format', 'The file has no dataset in it.');
  return out;
}

export function parseCsv(buf, file) {
  let s = text(new Uint8Array(buf)); if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  const first = s.slice(0, (s + '\n').indexOf('\n')), sep = [',', ';', '\t'].sort((x, y) => first.split(y).length - first.split(x).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c }
    else if (c === '"' && !cell) q = true;
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = '' }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row) }
  const head = (rows.shift() || []).map(x => x.trim()), data = rows.filter(r => r.length > 1 || r[0]);
  if (head.length < 2) throw err('format', 'This CSV needs a header row with at least two variables.');
  const name = file.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').toUpperCase();
  return [{ name, label: null, file, kind: 'csv', n: data.length, cols: head.map((h, i) => ({ name: h, label: null, num: null, length: null, values: data.map(r => (r[i] ?? '').replace(/\s+$/, '')) })) }];
}

// define.xml as plain data. doc is a parsed XML document.
export function readDefine(doc) {
  const kids = (e, n) => [...e.getElementsByTagName('*')].filter(x => x.localName === n), at = (e, n) => { for (const a of e.attributes) if (a.localName === n) return a.value; return '' };
  const words = e => { const d = kids(e, 'Description')[0]; const t = d && kids(d, 'TranslatedText')[0]; return t ? t.textContent.trim().replace(/\s+/g, ' ') : '' };
  const mdv = kids(doc, 'MetaDataVersion')[0]; if (!mdv) throw err('format', 'This XML file is not a define.xml: it has no MetaDataVersion.');
  const std = kids(mdv, 'Standard').map(s => ({ name: at(s, 'Name'), type: at(s, 'Type'), pub: at(s, 'PublishingSet'), version: at(s, 'Version') }));
  const ig = std.find(s => s.type === 'IG' && /IG$/i.test(s.name) && !/SEND|ADAM/i.test(s.name))?.version || (/SDTM/i.test(at(mdv, 'StandardName')) ? at(mdv, 'StandardVersion') : '');
  const d = { version: at(mdv, 'DefineVersion'), ig, ct: std.filter(s => s.type === 'CT' && /SDTM/i.test(s.pub)).map(s => s.version).sort().pop() || '', sets: {}, lists: {}, broken: [] };
  for (const c of kids(mdv, 'CodeList')) {
    const it = [...kids(c, 'CodeListItem'), ...kids(c, 'EnumeratedItem')];
    d.lists[at(c, 'OID')] = { name: at(c, 'Name'), terms: it.map(x => at(x, 'CodedValue')) };
  }
  const items = new Map([...mdv.children].filter(x => x.localName === 'ItemDef').map(i => [at(i, 'OID'), i]));
  const methods = new Set(kids(mdv, 'MethodDef').map(m => at(m, 'OID')));
  for (const g of kids(mdv, 'ItemGroupDef')) {
    const vars = [], name = at(g, 'Name');
    for (const r of [...g.children].filter(x => x.localName === 'ItemRef')) {
      const o = at(r, 'ItemOID'), i = items.get(o), m = at(r, 'MethodOID');
      if (!i) { d.broken.push([name, o, 'points to a variable definition that is not there']); continue }
      if (m && !methods.has(m)) d.broken.push([name, at(i, 'Name'), 'points to a method that is not there: ' + m]);
      const cl = [...i.children].find(x => x.localName === 'CodeListRef'), c = cl ? at(cl, 'CodeListOID') : '';
      if (c && !d.lists[c]) d.broken.push([name, at(i, 'Name'), 'points to a codelist that is not there: ' + c]);
      vars.push({ name: at(i, 'Name'), label: words(i), type: at(i, 'DataType'), length: +at(i, 'Length') || 0, must: at(r, 'Mandatory') === 'Yes', key: +at(r, 'KeySequence') || 0, list: c });
    }
    d.sets[name] = { label: words(g), noData: at(g, 'HasNoData') === 'Yes', vars };
  }
  return d;
}

/* ---------- the rules ---------- */
export const RULES = {
  REQ: ['error', 'Required variable is missing', 'Add the variable. SDTM requires it in this dataset.'],
  REQBLANK: ['error', 'Required variable has blank values', 'Fill in every record. A required variable can’t be blank.'],
  EXP: ['warning', 'Expected variable is missing', 'Add the column even if every value is blank.'],
  UNKNOWN: ['warning', 'Variable is not in the standard for this dataset', 'Check the spelling. If it is a sponsor variable, move it to a supplemental qualifier dataset.'],
  LABEL: ['warning', 'Label differs from the standard', 'Use the standard label exactly.'],
  TYPE: ['error', 'Wrong type', 'Store the variable with the type the standard gives.'],
  NAME: ['error', 'Name breaks the transport file rules', 'Use up to 8 characters: capital letters and digits, starting with a letter.'],
  LONG: ['error', 'Text is longer than 200 characters', 'Split the text. Put the rest in a supplemental qualifier dataset.'],
  LABLEN: ['error', 'Label is longer than 40 characters', 'Shorten the label.'],
  CUSTOM: ['note', 'Dataset is not in this version of the standard', 'Fine for a custom domain. Only the general checks were run on it.'],
  ORDER: ['note', 'Variables are out of the standard order', 'Put the variables in the order the standard lists them.'],
  EMPTY: ['warning', 'Dataset has no records', 'Leave empty datasets out, and explain this in define.xml or the reviewer’s guide.'],
  DOMAIN: ['error', 'DOMAIN does not match the dataset name', 'Set DOMAIN to the domain code of this dataset.'],
  STUDY: ['error', 'More than one STUDYID', 'Use one study identifier in every dataset.'],
  DATE: ['error', 'Date is not valid ISO 8601', 'Use YYYY-MM-DD, or YYYY-MM-DDThh:mm. Leave off parts that are unknown.'],
  ENDSTART: ['error', 'End is before start', 'Check both dates against the source.'],
  DAY0: ['error', 'Study day is 0', 'There is no day 0. The reference start date is day 1, and the day before it is day -1.'],
  DAY: ['warning', 'Study day does not match the dates', 'Recalculate it from RFSTDTC in DM.'],
  SEQ: ['error', 'Sequence number is repeated for a subject', 'Number the records again so each one is unique within the subject.'],
  DUPSUBJ: ['error', 'Subject appears more than once in DM', 'Keep one DM record for each subject.'],
  DUP: ['warning', 'Record is repeated', 'Remove the copy, or add the variable that tells the two records apart.'],
  NODM: ['error', 'Subject is not in DM', 'Add the subject to DM, or correct the identifier.'],
  TERM: ['error', 'Value is not in the controlled terms', 'Use a term from the list. This list can’t be extended.'],
  CASE: ['warning', 'Controlled term is written differently', 'Use the exact term, including capitals.'],
  EXTEND: ['note', 'Value is an addition to an extensible list', 'Allowed if no standard term fits. Mark it as extended in define.xml.'],
  TESTCD: ['error', 'Test code breaks the naming rules', 'Use up to 8 characters: capital letters, digits or underscores, not starting with a digit.'],
  TESTPAIR: ['error', 'Test code and test name do not pair one to one', 'Give each test code exactly one test name.'],
  VISIT: ['warning', 'VISITNUM and VISIT do not pair one to one', 'Give each visit number exactly one visit name.'],
  STAT: ['error', 'Marked NOT DONE but has a result', 'Remove the result or the NOT DONE status.'],
  NORES: ['warning', 'Result is blank with no NOT DONE status', 'Fill in the result, or set the status to NOT DONE.'],
  STRES: ['error', 'Original result has no standard result', 'Fill in the standard result (--STRESC) whenever --ORRES has a value.'],
  AESER: ['warning', 'Seriousness flag and criteria disagree', 'A serious event needs at least one criterion set to Y. A non-serious event should have none.'],
  SUPP: ['error', 'Supplemental record has no parent record', 'Correct IDVAR and IDVARVAL so they point to a record in the parent dataset.'],
  SPACE: ['warning', 'Value starts with a space', 'Remove the leading space.'],
  CHARS: ['warning', 'Value has characters outside plain ASCII', 'Replace characters such as curly quotes, accents or symbols.'],
  DEFSET: ['error', 'Dataset is not in define.xml', 'Describe the dataset in define.xml.'],
  DEFNOFILE: ['warning', 'define.xml lists a dataset that was not opened', 'Open the missing file too, or remove it from define.xml.'],
  DEFVAR: ['error', 'Variable is not in define.xml', 'Describe the variable in define.xml.'],
  DEFNOVAR: ['error', 'define.xml lists a variable that is not in the data', 'Add the variable to the data, or remove it from define.xml.'],
  DEFLABEL: ['warning', 'Label differs from define.xml', 'Make the two labels the same.'],
  DEFTYPE: ['error', 'Type differs from define.xml', 'Make the data and define.xml agree.'],
  DEFLEN: ['error', 'Value is longer than define.xml says', 'Raise the length in define.xml to fit the longest value.'],
  DEFMUST: ['error', 'define.xml says mandatory, but values are blank', 'Fill in the values, or set Mandatory to No.'],
  DEFTERM: ['error', 'Value is not in its define.xml codelist', 'Add the value to the codelist, or correct the data.'],
  DEFKEY: ['warning', 'define.xml keys do not make records unique', 'Add a variable to the keys, or remove the repeated record.'],
  DEFLINK: ['error', 'define.xml has a broken link', 'Add the missing definition, or remove the link.']
};
export const KEEP = 500; // example records kept for each issue

const DT = /^(\d{4})(?:-(\d\d)(?:-(\d\d)(?:T(\d\d)(?::(\d\d)(?::(\d\d)(?:[.,]\d+)?)?)?(Z|[+-]\d\d:?\d\d)?)?)?)?$/;
const GAP = /^(?:\d{4}|-)(?:-(?:\d\d|-)){1,2}(?:T(?:\d\d|-)(?::(?:\d\d|-)){0,2})?$/; // unknown middle parts, such as 2025---15
export function dateOk(s) {
  if (s.includes('/')) { const p = s.split('/'); return p.length === 2 && p.every(dateOk) }
  const m = DT.exec(s);
  if (!m) return GAP.test(s) && /--|-T|T-|:-/.test(s);
  const [, y, mo, d, h, mi, se] = m;
  if (mo && (+mo < 1 || +mo > 12)) return false;
  if (d && (+d < 1 || +d > new Date(Date.UTC(+y, +mo, 0)).getUTCDate())) return false;
  return !(h && +h > 24) && !(mi && +mi > 59) && !(se && +se > 60);
}
// Compares only the parts that both dates have.
export function before(a, b) {
  if (!DT.test(a) || !DT.test(b)) return false;
  const cut = s => s.replace(/(Z|[+-]\d\d:?\d\d)$/, m => a.length > 10 && s.length > 10 ? '' : m).replace(/[.,]\d+$/, '');
  const x = cut(a), y = cut(b), n = Math.min(x.length, y.length); return x.slice(0, n) < y.slice(0, n);
}
export function studyDay(date, ref) {
  if (!/^\d{4}-\d\d-\d\d/.test(date) || !/^\d{4}-\d\d-\d\d/.test(ref)) return null;
  const n = Math.round((Date.parse(date.slice(0, 10)) - Date.parse(ref.slice(0, 10))) / 864e5); return Number.isNaN(n) ? null : n >= 0 ? n + 1 : n;
}

/* ---------- checking ---------- */
export function check(sets, define, std, opt) {
  const ig = std.ig[opt.ig], bit = 1 << std.ctv.indexOf(opt.ct), found = new Map();
  const add = (id, ds, v, what, row, key, value, extra) => {
    const k = id + '|' + ds + '|' + v + '|' + (extra ?? '');
    let f = found.get(k); if (!f) found.set(k, f = { id, sev: RULES[id][0], ds, v, what, n: 0, rows: [] });
    f.n++; if (row != null && f.rows.length < KEEP) f.rows.push([row + 1, key, value]);
  };
  const lists = new Map();
  const terms = ids => {
    const k = ids.join(); if (lists.has(k)) return lists.get(k);
    const r = { all: new Set(), low: new Map(), ext: false, names: [] };
    for (const i of ids) { const c = std.ct[i]; if (!c || !(c[2] & bit)) { r.gone = true; continue } r.names.push(c[0]); if (c[1]) r.ext = true; for (const t of c[3]) { const [v, m] = typeof t === 'string' ? [t, bit] : t; if (m & bit) { r.all.add(v); r.low.set(v.toLowerCase(), v) } } }
    lists.set(k, r); return r;
  };
  const home = n => ig.ds[n] ? n : /^SUPP/.test(n) || /^SQ/.test(n) ? 'SUPPQUAL' : n.length > 2 && n.length <= 8 && ig.ds[n.slice(0, 2)] ? n.slice(0, 2) : '';
  const dm = sets.find(s => s.name === 'DM'), col = (s, n) => s.cols.find(c => c.name === n)?.values;
  const subj = dm && col(dm, 'USUBJID') ? new Set(col(dm, 'USUBJID')) : null, ref = new Map();
  if (dm && col(dm, 'USUBJID') && col(dm, 'RFSTDTC')) col(dm, 'USUBJID').forEach((u, i) => ref.set(u, col(dm, 'RFSTDTC')[i] || ''));
  const studies = new Map(); let values = 0; const map = [];

  for (const s of sets) {
    const h = home(s.name), D = h && ig.ds[h], std_ = D ? new Map(D[2].map((v, i) => [v[0], [...v, i]])) : null;
    const has = new Map(s.cols.map(c => [c.name, c])), get = n => has.get(n)?.values;
    const dom = h === 'SUPPQUAL' ? '' : get('DOMAIN')?.find(Boolean) || h || s.name.slice(0, 2), P = dom.slice(0, 2);
    const U = get('USUBJID'), Q = get(P + 'SEQ'), key = i => [U?.[i], Q?.[i] != null && Q[i] !== '' ? P + 'SEQ ' + Q[i] : ''].filter(Boolean).join(', ');
    const empty = x => x == null || x === '';
    map.push({ name: s.name, label: s.label || D?.[0] || '', n: s.n, custom: !D, cols: s.cols.map(c => c.name) });
    values += s.n * s.cols.length;
    if (!s.n) add('EMPTY', s.name, '');
    if (!D) add('CUSTOM', s.name, '');
    if (!/^[A-Z][A-Z0-9]{0,7}$/.test(s.name)) add('NAME', s.name, '');
    if (D) {
      for (const v of D[2]) if (!has.has(v[0])) { if (v[2] === 'R') add('REQ', s.name, v[0], ''); else if (v[2] === 'E') add('EXP', s.name, v[0], '') }
      const pos = s.cols.map(c => std_.get(c.name)?.at(-1)).filter(x => x != null); const bad = pos.findIndex((x, i) => i && x < pos[i - 1]);
      if (bad > 0) add('ORDER', s.name, '', D[2][pos[bad]][0] + ' should come before ' + D[2][pos[bad - 1]][0]);
    }
    const cls = D?.[1], model = new Set(['General Observations', cls, cls === 'Findings About' ? 'Findings' : ''].flatMap(k => ig.model[k] || []).map(n => n.replace('--', P)));

    for (const c of s.cols) {
      const v = std_?.get(c.name), a = c.values, name = c.name;
      if (!/^[A-Z][A-Z0-9_]{0,7}$/.test(name)) add('NAME', s.name, name);
      if (D && !v && !(ig.model[cls] && model.has(name))) add('UNKNOWN', s.name, name);
      if (c.label && c.label.length > 40) add('LABLEN', s.name, name);
      if (v && c.label != null && c.label !== v[1]) add('LABEL', s.name, name, `Found “${c.label || 'blank'}”, expected “${v[1]}”`);
      if (v && c.num != null && c.num !== (v[3] === 'N')) add('TYPE', s.name, name, c.num ? 'Found a number, expected text' : 'Found text, expected a number');
      const T = v && v[4]?.length && Array.isArray(v[4]) && !/STRESC$/.test(name) ? terms(v[4]) : null, useT = T && T.all.size;
      const isDate = /DTC$/.test(name) && !c.num, sfx = P && name.startsWith(P) ? name.slice(P.length) : '';
      for (let i = 0; i < a.length; i++) {
        const x = a[i];
        if (empty(x)) { if (v?.[2] === 'R') add('REQBLANK', s.name, name, '', i, key(i), ''); continue }
        if (typeof x === 'number') continue;
        if (x.length > 200) add('LONG', s.name, name, '', i, key(i), x.slice(0, 60) + '…');
        if (x[0] === ' ') add('SPACE', s.name, name, '', i, key(i), x);
        if (/[^\x20-\x7e]/.test(x)) add('CHARS', s.name, name, '', i, key(i), x);
        if (c.num == null && v?.[3] === 'N' && !Number.isFinite(+x)) add('TYPE', s.name, name, 'Found text, expected a number', i, key(i), x);
        if (isDate && !dateOk(x)) add('DATE', s.name, name, '', i, key(i), x);
        if (useT && !T.all.has(x) && !(name === 'RACE' && (x === 'MULTIPLE' || x === 'OTHER'))) {
          const near = T.low.get(x.trim().toLowerCase()), L = T.names.join(' or ');
          if (near) add('CASE', s.name, name, `Use “${near}” from ${L}`, i, key(i), x, near);
          else add(T.ext ? 'EXTEND' : 'TERM', s.name, name, 'List: ' + L, i, key(i), x);
        }
        if (sfx === 'TESTCD' && !/^[A-Z_][A-Z0-9_]{0,7}$/.test(x)) add('TESTCD', s.name, name, '', i, key(i), x);
        if (name === 'STUDYID') studies.set(x, s.name);
      }
    }

    // Checks across variables
    const pair = (id, A, B) => { const a = get(A), b = get(B); if (!a || !b) return; const f = new Map(), g = new Map(), seen = new Set(); a.forEach((x, i) => { const y = b[i]; if (empty(x) || empty(y)) return; const x0 = f.get(x), y0 = g.get(y); if (x0 === undefined) f.set(x, y); if (y0 === undefined) g.set(y, x); const k = x + '|' + y; if (((x0 !== undefined && x0 !== y) || (y0 !== undefined && y0 !== x)) && !seen.has(k)) { seen.add(k); add(id, s.name, A, '', i, key(i), `${x} = ${y}, but earlier ${x0 !== undefined && x0 !== y ? x + ' = ' + x0 : y0 + ' = ' + y}`) } }) };
    if (h !== 'SUPPQUAL') {
      const dd = get('DOMAIN'); if (dd && D) dd.forEach((x, i) => { if (!empty(x) && x !== h) add('DOMAIN', s.name, 'DOMAIN', 'Expected ' + h, i, key(i), x) });
      if (U && Q) { const seen = new Set(); U.forEach((u, i) => { if (empty(Q[i])) return; const k = u + '|' + +Q[i]; if (seen.has(k)) add('SEQ', s.name, P + 'SEQ', '', i, key(i), String(Q[i])); seen.add(k) }) }
      pair('TESTPAIR', P + 'TESTCD', P + 'TEST');
      if (h !== 'TV') pair('VISIT', 'VISITNUM', 'VISIT');
    }
    if (s.name === 'DM' && U) { const seen = new Set(); U.forEach((u, i) => { if (seen.has(u)) add('DUPSUBJ', 'DM', 'USUBJID', '', i, u, u); seen.add(u) }) }
    if (subj && U && s !== dm) U.forEach((u, i) => { if (!empty(u) && !subj.has(u)) add('NODM', s.name, 'USUBJID', '', i, key(i), u) });
    if (s.n > 1) { const cs = s.cols.filter(c => c.name !== P + 'SEQ').map(c => c.values), seen = new Map(); for (let i = 0; i < s.n; i++) { const k = cs.map(a => a[i] ?? '').join('\u0001'); if (seen.has(k)) add('DUP', s.name, '', '', i, key(i), 'Same as record ' + (seen.get(k) + 1)); else seen.set(k, i) } }
    const st = get(P + 'STDTC'), en = get(P + 'ENDTC');
    if (st && en) st.forEach((x, i) => { if (!empty(x) && !empty(en[i]) && dateOk(x) && dateOk(en[i]) && before(en[i], x)) add('ENDSTART', s.name, P + 'ENDTC', '', i, key(i), x + ' to ' + en[i]) });
    for (const [day, dt] of [['DY', 'DTC'], ['STDY', 'STDTC'], ['ENDY', 'ENDTC']]) {
      const a = get(P + day), b = get(P + dt); if (!a) continue;
      a.forEach((x, i) => {
        if (empty(x)) return; if (+x === 0) return add('DAY0', s.name, P + day, '', i, key(i), '0');
        if (!b || !U || empty(b[i]) || !dateOk(b[i])) return; const w = studyDay(b[i], ref.get(U[i]) || '');
        if (w != null && w !== +x) add('DAY', s.name, P + day, '', i, key(i), `Found ${x}, expected ${w}`);
      });
    }
    const or = get(P + 'ORRES'), sc = get(P + 'STRESC'), sn = get(P + 'STRESN'), sa = get(P + 'STAT');
    if (or) or.forEach((x, i) => {
      const nd = sa && sa[i] === 'NOT DONE';
      if (nd && (!empty(x) || (sc && !empty(sc[i])))) add('STAT', s.name, P + 'STAT', '', i, key(i), String(empty(x) ? sc[i] : x));
      else if (!nd && empty(x) && (!sc || empty(sc[i]))) add('NORES', s.name, P + 'ORRES', '', i, key(i), '');
      else if (!empty(x) && sc && empty(sc[i])) add('STRES', s.name, P + 'STRESC', '', i, key(i), String(x));
    });
    if (h === 'AE' && get('AESER')) {
      const cr = ['AESCAN', 'AESCONG', 'AESDISAB', 'AESDTH', 'AESHOSP', 'AESLIFE', 'AESOD', 'AESMIE', 'AESINTV'].map(get).filter(Boolean);
      if (cr.length) get('AESER').forEach((x, i) => { const y = cr.some(a => a[i] === 'Y'); if (x === 'Y' && !y) add('AESER', s.name, 'AESER', '', i, key(i), 'Y with no criterion'); if (x === 'N' && y) add('AESER', s.name, 'AESER', '', i, key(i), 'N with a criterion set to Y') });
    }
    if (h === 'SUPPQUAL' && get('RDOMAIN') && U) {
      const cache = new Map(), rd = get('RDOMAIN'), iv = get('IDVAR'), vv = get('IDVARVAL');
      const norm = x => typeof x === 'number' ? String(x) : /^\s*-?\d+(\.\d+)?\s*$/.test(x) ? String(+x) : x;
      rd.forEach((d, i) => {
        const ps = sets.filter(t => t.name === d || (t.name.length > 2 && home(t.name) === d)); if (!ps.length) return;
        const w = iv?.[i] || '', k = d + '|' + w;
        if (!cache.has(k)) { const S = new Set(); for (const p of ps) { const pu = col(p, 'USUBJID'), pv = w ? col(p, w) : null; if (pu) pu.forEach((u, j) => { if (!w) S.add(u + '|'); else if (pv) S.add(u + '|' + norm(pv[j] ?? '')) }) } cache.set(k, S) }
        const val = w ? norm(vv?.[i] ?? '') : ''; if (!cache.get(k).has(U[i] + '|' + val)) add('SUPP', s.name, 'IDVARVAL', '', i, U[i], [d, w, vv?.[i]].filter(Boolean).join(' '));
      });
    }

    // Against define.xml
    if (define) {
      const g = define.sets[s.name];
      if (!g) add('DEFSET', s.name, '');
      else {
        const dv = new Map(g.vars.map(v => [v.name, v]));
        for (const c of s.cols) if (!dv.has(c.name)) add('DEFVAR', s.name, c.name);
        for (const v of g.vars) {
          const c = has.get(v.name); if (!c) { add('DEFNOVAR', s.name, v.name, ''); continue }
          if (c.label != null && v.label && c.label !== v.label) add('DEFLABEL', s.name, v.name, `Data says “${c.label || 'blank'}”, define.xml says “${v.label}”`);
          const num = v.type === 'integer' || v.type === 'float'; if (c.num != null && v.type && c.num !== num) add('DEFTYPE', s.name, v.name, `Data is ${c.num ? 'a number' : 'text'}, define.xml says ${v.type}`);
          const L = v.list && define.lists[v.list], ok = L && L.terms.length ? new Set(L.terms) : null;
          c.values.forEach((x, i) => {
            if (empty(x)) { if (v.must) add('DEFMUST', s.name, v.name, '', i, key(i), ''); return }
            const y = String(x); if (v.length && c.num === false && y.length > v.length) add('DEFLEN', s.name, v.name, 'define.xml length is ' + v.length, i, key(i), y);
            if (ok && !ok.has(y)) add('DEFTERM', s.name, v.name, 'Codelist: ' + L.name, i, key(i), y);
          });
        }
        const ks = g.vars.filter(v => v.key).sort((a, b) => a.key - b.key).map(v => get(v.name));
        if (ks.length && ks.every(Boolean)) { const seen = new Set(); for (let i = 0; i < s.n; i++) { const k = ks.map(a => a[i] ?? '').join('\u0001'); if (seen.has(k)) add('DEFKEY', s.name, '', 'Keys: ' + g.vars.filter(v => v.key).sort((a, b) => a.key - b.key).map(v => v.name).join(', '), i, key(i), ''); seen.add(k) } }
      }
    }
  }
  if (studies.size > 1) add('STUDY', [...new Set(studies.values())].length > 1 ? 'All' : [...studies.values()][0], 'STUDYID', 'Found ' + [...studies.keys()].slice(0, 5).join(', '));
  if (define) {
    for (const [n, g] of Object.entries(define.sets)) if (!g.noData && !sets.some(s => s.name === n)) add('DEFNOFILE', n, '');
    for (const [d, v, w] of define.broken) add('DEFLINK', d, v, 'It ' + w, null, null, null, w);
  }
  const rank = { error: 0, warning: 1, note: 2 };
  return { issues: [...found.values()].sort((a, b) => rank[a.sev] - rank[b.sev] || b.n - a.n), map, values, missing: std.ctv.indexOf(opt.ct) >= 5 };
}

export const read = (buf, name) => /\.csv$/i.test(name) ? parseCsv(buf, name) : parseXpt(buf, name);
