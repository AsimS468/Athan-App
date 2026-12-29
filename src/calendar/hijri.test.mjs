import test from 'node:test';
import assert from 'node:assert/strict';
import legacy from './legacy-months.json' with { type: 'json' };
import { hijriAt, hijriFromGregorian, formatHijri, normalizeHijriOffset } from './hijri.mjs';
const dayMs = 86400000;
const from = s => { const [year,month,day] = s.split('-').map(Number); return {year,month,day}; };
test('every day in all 192 original printed months', () => {
  for (let i=0;i<legacy.monthStarts.length-1;i++) {
    const start=Date.parse(legacy.monthStarts[i]), end=Date.parse(legacy.monthStarts[i+1]);
    assert.ok([29,30].includes((end-start)/dayMs));
    for (let t=start;t<end;t+=dayMs) {
      const h=hijriFromGregorian(from(new Date(t).toISOString().slice(0,10)));
      assert.deepEqual(h,{year:1435+Math.floor(i/12),month:i%12+1,day:(t-start)/dayMs+1,source:'legacy'});
    }
  }
});
test('legacy vs civil and month rollover with adjustment',()=>{
  assert.equal(formatHijri(hijriFromGregorian(from('2026-12-29'))),'20 Rajab 1448 AH');
  assert.equal(formatHijri(hijriFromGregorian(from('2026-12-29'),'civil')),'19 Rajab 1448 AH');
  assert.equal(formatHijri(hijriFromGregorian(from('2026-12-10'),'legacy',-1)),'29 Jumada al-Thani 1448 AH');
  assert.equal(formatHijri(hijriFromGregorian(from('2026-12-09'),'legacy',1)),'1 Rajab 1448 AH');
  assert.equal(normalizeHijriOffset(10),0);
});
test('effective date uses location time zone and works with simulated instants',()=>{
  const instant = new Date('2026-12-10T01:00:00Z');
  assert.equal(formatHijri(hijriAt(instant,'America/Toronto')),'29 Jumada al-Thani 1448 AH');
  assert.equal(formatHijri(hijriAt(instant,'Asia/Riyadh')),'1 Rajab 1448 AH');
});
test('out-of-range fallback and invalid date',()=>{
  assert.equal(hijriFromGregorian(from('2029-05-14')).source,'umalqura');
  assert.equal(hijriFromGregorian(from('2013-11-03')).source,'umalqura');
  assert.equal(hijriFromGregorian(from('2200-01-01')).source,'civil');
  assert.throws(()=>hijriFromGregorian(from('2026-02-30')),RangeError);
});
