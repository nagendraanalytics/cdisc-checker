// npm install, then npm test
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { JSDOM } from 'jsdom';
import { read, readDefine, check, ibm, dateOk, before, studyDay, RULES } from '../src/core.js';
const std = JSON.parse(fs.readFileSync(new URL('../src/standards.json', import.meta.url)));
const open = dir => { const u = new URL(dir, import.meta.url), sets = []; let define; for (const f of fs.readdirSync(u)) { const b = fs.readFileSync(new URL(f, u)); if (f.endsWith('.xpt')) sets.push(...read(b, f)); else define = readDefine(new (new JSDOM('').window.DOMParser)().parseFromString(b.toString(), 'application/xml')) } return { sets, define } };
const csv = (name, s, extra = []) => check([...read(Buffer.from(s), name + '.csv'), ...extra], null, std, { ig: '3.4', ct: '2025-09-26' }).issues.map(i => i.id);

test('numbers, dates and study days', () => {
  assert.equal(ibm(Uint8Array.from([0x41, 0x10, 0, 0, 0, 0, 0, 0]), 0, 8), 1); assert.equal(ibm(Uint8Array.from([0xc2, 0x76, 0xa0, 0, 0, 0, 0, 0]), 0, 8), -118.625); assert.equal(ibm(Uint8Array.from([0x2e, 0, 0, 0, 0, 0, 0, 0]), 0, 8), null);
  for (const d of ['2025', '2025-02', '2024-02-29', '2025-02-28T08:30', '2025-02-28T08:30:15Z', '2025---15', '--12-15', '2025-01-01/2025-01-03']) assert.ok(dateOk(d), d);
  for (const d of ['2025-02-29', '2025-13', '15/04/2025', '2025-1-5', '20250105', '2025-01-01T25', '2025-01-01 08:30', 'UNK']) assert.ok(!dateOk(d), d);
  assert.ok(before('2025-01-01', '2025-01-02T08:00')); assert.ok(!before('2025-01', '2025-01-15')); assert.ok(!before('2025-01-01', '2025-01-01T10:00'));
  assert.equal(studyDay('2025-03-01', '2025-03-01'), 1); assert.equal(studyDay('2025-02-28', '2025-03-01'), -1);
});
test('a clean study has no errors', () => {
  const { sets, define } = open('./clean/'); const r = check(sets, define, std, { ig: '3.4', ct: define.ct });
  assert.equal(define.ig, '3.4'); assert.deepEqual([...new Set(r.issues.map(i => i.id))], ['EXP']);
});
test('every planted error in the sample is found', () => {
  const { sets, define } = open('../sample/'); const ids = new Set(check(sets, define, std, { ig: '3.4', ct: define.ct }).issues.map(i => i.id + ' ' + i.ds + '.' + i.v));
  for (const w of ['TERM DM.SEX', 'DATE DM.RFICDTC', 'CASE DM.RACE', 'REQBLANK DM.COUNTRY', 'ENDSTART AE.AEENDTC', 'TERM AE.AESEV', 'DATE AE.AESTDTC', 'AESER AE.AESER', 'SEQ AE.AESEQ', 'CHARS AE.AETERM', 'DAY0 AE.AESTDY', 'DAY AE.AESTDY', 'CASE LB.LBORRESU', 'STAT LB.LBSTAT', 'STRES LB.LBSTRESC', 'NODM LB.USUBJID', 'TESTPAIR LB.LBTESTCD', 'UNKNOWN LB.LBCOMM', 'DUP VS.', 'NORES VS.VSORRES', 'VISIT VS.VISITNUM', 'EXP EX.EXDOSU', 'SUPP SUPPAE.IDVARVAL', 'LABEL VS.VSPOS', 'DEFLEN AE.AETERM', 'DEFLABEL DM.ARM', 'DEFLINK LB.LBSPEC', 'DEFVAR LB.LBCOMM', 'DEFNOVAR EX.EXDOSU', 'DEFNOFILE DS.', 'DEFTERM DM.SEX', 'DEFMUST DM.COUNTRY', 'DEFKEY AE.']) assert.ok(ids.has(w), w);
});
test('checks the sample does not cover', () => {
  assert.ok(csv('AE', 'STUDYID,DOMAIN,USUBJID,AESEQ,AETERM\nS1,CM,1,x,"Head, ache"\nS2,AE,1,2, Pain').join().match(/(?=.*DOMAIN)(?=.*TYPE)(?=.*STUDY)(?=.*SPACE)(?=.*REQ)/));
  assert.ok(csv('LB', 'DOMAIN,LBTESTCD,lbbad,LBTEST\nLB,1BAD,,' + 'x'.repeat(201)).join().match(/(?=.*TESTCD)(?=.*NAME)(?=.*LONG)/));
  assert.ok(csv('XX', 'DOMAIN,XXTERM\nXX,a').includes('CUSTOM')); assert.ok(csv('AE', 'DOMAIN,STUDYID').includes('EMPTY')); assert.ok(csv('AE', 'DOMAIN,STUDYID\nAE,S').includes('ORDER'));
  assert.ok(csv('DM', 'USUBJID,SEX\n1,M\n1,F').includes('DUPSUBJ')); assert.ok(!csv('LBCH', 'STUDYID,DOMAIN\nS,LB').includes('CUSTOM'));
});
test('terminology versions differ', () => {
  const s = read(Buffer.from('USUBJID,RACE\n1,Purple'), 'DM.csv'), f = ct => check(s, null, std, { ig: '3.4', ct }).issues.some(i => i.id === 'TERM' && i.v === 'RACE');
  assert.ok(f('2025-09-26')); assert.ok(!f('2026-09-25')); // CDISC retired the RACE list in 2026
});
test('bad files give a clear message', () => { assert.throws(() => read(Buffer.from('hello'), 'a.xpt'), /not a SAS transport/); assert.throws(() => read(Buffer.from('hello'), 'a.csv'), /header row/) });
