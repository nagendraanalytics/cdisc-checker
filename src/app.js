const STD = JSON.parse($('#std').textContent), SAMPLE = JSON.parse($('#sample').textContent);
function $(s) { return document.querySelector(s) }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), fmt = n => n.toLocaleString('en-US');
const many = (n, w) => fmt(n) + ' ' + w + (n === 1 ? '' : 's');
const MARK = { error: '✕', warning: '!', note: 'i' }, WORD = { error: 'Error', warning: 'Warning', note: 'Note' };
let sets = new Map(), define = null, bad = [], result = null, open = '', more = 20, chosen = false;
let show = { error: true, warning: true, note: true }, only = null, find = '';

$('#ig').innerHTML = Object.keys(STD.ig).reverse().map(v => `<option value="${v}">SDTMIG ${v}</option>`).join('');
$('#ct').innerHTML = [...STD.ctv].reverse().map(v => `<option value="${v}">${v}</option>`).join('');
$('#ct').value = '2025-09-26';

/* ---------- work is done off the page's own thread, so a large file does not freeze it ---------- */
let worker = null, job = 0; const waiting = new Map();
function thread() {
  if (worker !== null) return worker;
  try {
    const src = $('#core').textContent + `
onmessage = e => { const { id, kind, a } = e.data; try { postMessage({ id, ok: kind === 'read' ? read(...a) : check(...a) }) } catch (x) { postMessage({ id, bad: { code: x.code || '', message: x.message } }) } };`;
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    worker.onmessage = e => { const w = waiting.get(e.data.id); waiting.delete(e.data.id); if (w) e.data.bad ? w.no(e.data.bad) : w.yes(e.data.ok) };
    worker.onerror = () => { worker = false; for (const [k, w] of waiting) { waiting.delete(k); w.here() } };
  } catch { worker = false }
  return worker;
}
function run(kind, ...a) {
  const here = () => new Promise((y, n) => setTimeout(() => { try { y(kind === 'read' ? read(...a) : check(...a)) } catch (e) { n(e) } }, 20));
  const w = thread(); if (!w) return here();
  return new Promise((yes, no) => { const id = ++job; waiting.set(id, { yes, no, here: () => here().then(yes, no) }); w.postMessage({ id, kind, a }) });
}

/* ---------- opening files ---------- */
async function take(files) {
  busy('Reading files…');
  for (const f of files) {
    const n = f.name, ext = n.split('.').pop().toLowerCase(); bad = bad.filter(b => b[0] !== n);
    try {
      if (ext === 'xml') {
        const doc = new DOMParser().parseFromString(await f.text(), 'application/xml');
        if (doc.getElementsByTagName('parsererror').length) throw { message: 'This XML file is damaged and can’t be read.' };
        define = readDefine(doc); define.file = n;
        if (!chosen) { const v = define.ig.replace(/^(\d\.\d).*/, '$1'); if (STD.ig[v]) $('#ig').value = v; if (define.ct) $('#ct').value = STD.ctv.filter(x => x <= define.ct).pop() || STD.ctv[0] }
      } else if (ext === 'xpt' || ext === 'csv') for (const s of await run('read', await f.arrayBuffer(), n)) sets.set(s.name, s);
      else throw { message: 'This file type isn’t supported. Open .xpt, .csv or define.xml files.' };
    } catch (e) { bad.push([n, e?.message || 'This file can’t be read.']) }
  }
  await go();
}
async function go() {
  if (!sets.size) { result = null; busy(''); return draw() }
  busy(`Checking ${many(sets.size, 'dataset')}…`);
  try { result = await run('check', [...sets.values()], define, STD, { ig: $('#ig').value, ct: $('#ct').value }) } catch (e) { bad.push(['Check', 'The check stopped: ' + e.message]) }
  open = ''; busy(''); draw();
}
const busy = t => { $('#busy').textContent = t };
const sampleFiles = () => Object.entries(SAMPLE).map(([n, b]) => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new File([u], n) });

/* ---------- results ---------- */
// Issues about whole variables (missing, not in the standard) read better as one line per dataset.
function grouped(list) {
  const m = new Map();
  for (const i of list) { const k = i.rows.length || i.what ? i.id + '|' + i.ds + '|' + i.v + '|' + i.what   : i.id === 'DEFNOFILE' ? i.id : i.id + '|' + i.ds; if (!m.has(k)) m.set(k, { ...i, k, vars: [], dss: [] }); const g = m.get(k); if (i.v) g.vars.push(i.v); if (!g.dss.includes(i.ds)) g.dss.push(i.ds) }
  return [...m.values()];
}
const visible = () => grouped(result.issues.filter(i => show[i.sev] && (!only || (i.ds === only[0] && (!only[1] || i.v === only[1]))) && (!find || [i.ds, i.v, i.what, RULES[i.id][1], ...i.rows.slice(0, 50).map(r => r[1] + ' ' + r[2])].join(' ').toLowerCase().includes(find.toLowerCase()))));
const worst = l => l.some(i => i.sev === 'error') ? 'error' : l.some(i => i.sev === 'warning') ? 'warning' : l.length ? 'note' : 'clean';

function draw() {
  $('#bad').innerHTML = bad.map(([n, m]) => `<p><strong>${esc(n)}</strong> ${esc(m)}</p>`).join('');
  $('#start').hidden = !!result; $('#work').hidden = !result; document.body.classList.toggle('has', !!result);
  if (!result) return;
  const c = { error: 0, warning: 0, note: 0 }; for (const g of grouped(result.issues)) c[g.sev]++;
  $('#sum').textContent = c.error ? `${many(c.error, 'error')} to fix` : c.warning ? 'No errors, some warnings' : 'No errors found';
  $('#sub').textContent = `Checked ${fmt(result.values)} values in ${many(sets.size, 'dataset')}${define ? ' against the standard and ' + define.file : ' against the standard. Add define.xml to compare it with the data'}.`;
  const notes = [];
  if ([...sets.keys()].some(n => /^AD/.test(n))) notes.push('Some of these look like ADaM datasets. This tool checks SDTM only.');
  if ([...sets.values()].some(s => s.kind === 'csv')) notes.push('CSV files hold no labels or types, so those checks were skipped for them.');
  if (define?.ct && define.ct !== $('#ct').value) notes.push(`define.xml names terminology ${esc(define.ct)}, but this check used ${esc($('#ct').value)}, so a few term results may differ.`);
  if (define && !STD.ig[define.ig.replace(/^(\d\.\d).*/, '$1')]) notes.push(`This tool doesn’t hold the standard version named in define.xml${define.ig ? ' (' + esc(define.ig) + ')' : ''}. It used SDTMIG ${esc($('#ig').value)}.`);
  if (result.missing && sets.has('DM')) notes.push('CDISC’s 2026 terminology no longer has the RACE and ETHNIC lists that SDTMIG points to, so those two weren’t checked. Choose 2025-09-26 to check them.');
  $('#notes').innerHTML = notes.map(n => `<p>${n}</p>`).join('');
  $('#map').innerHTML = result.map.map(d => {
    const is = result.issues.filter(i => i.ds === d.name), gone = is.filter(i => ['REQ', 'EXP', 'DEFNOVAR'].includes(i.id)).map(i => i.v).filter((v, i, a) => a.indexOf(v) === i && !d.cols.includes(v));
    const cell = (v, miss) => { const w = worst(is.filter(i => i.v === v)), on = only?.[0] === d.name && only[1] === v; return `<button class="c ${w}${miss ? ' miss' : ''}${on ? ' on' : ''}" data-ds="${esc(d.name)}" data-v="${esc(v)}" title="${esc(v)}${miss ? ' (missing)' : ''}${w === 'clean' ? '' : ': ' + w}" aria-label="${esc(d.name + ' ' + v + (miss ? ', missing' : '') + ', ' + w)}"${w === 'clean' ? ' tabindex="-1"' : ''}></button>` };
    return `<div class="ds"><button class="dn${only?.[0] === d.name && !only[1] ? ' on' : ''}" data-ds="${esc(d.name)}"><strong>${esc(d.name)}</strong> <span>${esc(d.label || 'Custom dataset')}</span></button><span class="rc">${many(d.n, 'record')}</span><div class="cells">${d.cols.map(v => cell(v)).join('')}${gone.map(v => cell(v, true)).join('')}</div></div>`;
  }).join('');
  for (const k in show) { const b = $(`[data-sev=${k}]`); b.setAttribute('aria-pressed', show[k]); b.querySelector('span').textContent = many(c[k], WORD[k].toLowerCase()) }
  $('#clear').hidden = !only; $('#clear').textContent = only ? `Showing ${only.filter(Boolean).join('.')} only. Show all` : '';
  const l = visible();
  $('#list').innerHTML = l.map(item).join('') || `<li class="none">${result.issues.length ? 'No issue matches these filters.' : 'Nothing found. Run your full validation tool before you submit.'}</li>`;
}
function item(i) {
  const [, title, fix] = RULES[i.id], on = open === i.k, one = i.vars.length === 1 ? i.vars[0] : '';
  const where = i.dss.length > 1 ? 'Several' : i.ds + (one ? '.' + one : ''), list = i.dss.length > 1 ? i.dss.join(', ') : i.vars.length > 1 ? i.vars.join(', ') : '';
  return `<li class="${i.sev}${on ? ' open' : ''}"><button class="row" aria-expanded="${on}" data-k="${esc(i.k)}"><i class="m" aria-label="${WORD[i.sev]}">${MARK[i.sev]}</i><span class="t"><b>${title}</b><small>${esc(list || i.what)}</small></span><span class="w">${esc(where)}</span><span class="n">${i.rows.length ? many(i.n, 'record') : i.dss.length > 1 ? many(i.dss.length, 'dataset') : i.vars.length > 1 ? many(i.vars.length, 'variable') : ''}</span></button>${on ? `<div class="d"><p><strong>How to fix it:</strong> ${fix}</p>${i.rows.length ? `<div class="wide"><table><thead><tr><th>Record</th><th>Who and which</th><th>${/^(DAY|ENDSTART|TESTPAIR|VISIT|DUP|AESER|SUPP)$/.test(i.id) ? 'What was found' : 'Value'}</th></tr></thead><tbody>${i.rows.slice(0, more).map(r => `<tr><td>${fmt(r[0])}</td><td>${esc(r[1] || '')}</td><td>${r[2] === '' ? '<em>blank</em>' : esc(r[2])}</td></tr>`).join('')}</tbody></table></div>${i.rows.length > more ? `<button class="link" id="more">Show more of ${fmt(i.rows.length)}</button>` : ''}${i.n > i.rows.length && i.rows.length <= more ? `<p class="q">The first ${fmt(i.rows.length)} of ${fmt(i.n)} records are listed.</p>` : ''}` : ''}</div>` : ''}</li>`;
}
const cellOut = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"' };
function csv() {
  const R = [['Severity', 'Rule', 'Issue', 'Dataset', 'Variable', 'Record', 'Key', 'Value or finding', 'Detail', 'How to fix it', 'Records affected']];
  for (const i of result.issues) for (const r of i.rows.length ? i.rows : [['', '', '']]) R.push([WORD[i.sev], i.id, RULES[i.id][1], i.ds, i.v, ...r, i.what, RULES[i.id][2], i.rows.length ? i.n : '']);
  R.push([], ['Checked against SDTMIG ' + $('#ig').value + ', terminology ' + $('#ct').value + '. Up to ' + KEEP + ' records are listed for each issue.']);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + R.map(r => r.map(cellOut).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = 'cdisc-check.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ---------- actions ---------- */
$('#pick').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) take(f) };
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.act === 'open') $('#pick').click();
  else if (b.dataset.act === 'sample') { reset(); take(sampleFiles()) }
  else if (b.dataset.act === 'reset') { reset(); draw(); scrollTo(0, 0) }
  else if (b.dataset.act === 'csv') csv();
  else if (b.dataset.act === 'about') { const d = $('#about'); d.hidden = !d.hidden; b.setAttribute('aria-expanded', !d.hidden) }
  else if (b.dataset.sev) { show[b.dataset.sev] = !show[b.dataset.sev]; draw() }
  else if (b.dataset.ds) { const n = [b.dataset.ds, b.dataset.v || '']; only = only && only.join() === n.join() ? null : n; open = ''; draw() }
  else if (b.id === 'clear') { only = null; draw() }
  else if (b.id === 'more') { more += 100; draw() }
  else if (b.dataset.k) { open = open === b.dataset.k ? '' : b.dataset.k; more = 20; draw(); document.querySelector(`[data-k="${CSS.escape(b.dataset.k)}"]`)?.focus({ preventScroll: true }) }
});
function reset() { sets = new Map(); define = null; bad = []; result = null; only = null; open = ''; find = ''; $('#find').value = ''; chosen = false; show = { error: true, warning: true, note: true }; $('#ig').value = '3.4'; $('#ct').value = '2025-09-26' }
$('#ig').onchange = $('#ct').onchange = () => { chosen = true; go() };
$('#find').oninput = e => { find = e.target.value; draw() };
let depth = 0; const over = on => document.body.classList.toggle('drop', on);
addEventListener('dragenter', e => { e.preventDefault(); depth++; over(true) });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; over(false) } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); depth = 0; over(false); const f = [...e.dataTransfer.files]; if (f.length) take(f) });
draw();
