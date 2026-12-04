import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCSV} from '../src/engine.js';
import {inspectSource,reportQuality} from '../src/report-profile.js';
import {reconcileTable} from '../src/reconcile.js';

const wb='Номер заказа;Обоснование для оплаты;Вайлдберриз реализовал товар (Пр);К перечислению Продавцу за реализованный товар\nW-1;Продажа;120,05;100,05\nW-2;Возврат;-50;-43';
const ozon='Номер отправления;Тип начисления;Комиссия за продажу;Цена реализации\nO-1;Продажа;12;100\nO-2;Продажа;15;130';

test('fingerprints WB only when multiple characteristic headings match',()=>{
 const p=inspectSource(parseCSV(wb),'wb');
 assert.equal(p.confidence,'high');assert.equal(p.detectedPlatform,'wb');
 assert.equal(p.mismatch,false);assert.equal(p.format,'wb-detail-headers');
 assert.ok(p.evidence.wb.signals.length>=2);
 assert.ok(p.mappedFinancial.includes('gross'));
 assert.ok(p.mappedFinancial.includes('payout'));
});
test('recognizes Ozon financial-accrual headings and detects conflicting chosen platform',()=>{
 const p=inspectSource(parseCSV(ozon),'wb');
 assert.equal(p.confidence,'high');assert.equal(p.detectedPlatform,'ozon');
 assert.equal(p.mismatch,true);assert.ok(p.warnings[0].includes('Ozon'));
});
test('generic ledger does not impersonate a native WB/Ozon template',()=>{
 const p=inspectSource(parseCSV('ID;Ожидалось;Фактически получено\nA;10;10'),'wb');
 assert.equal(p.format,'manual-ledger');assert.equal(p.detectedPlatform,null);
 assert.equal(p.confidence,'unknown');assert.equal(p.mismatch,false);
});
test('partial or mixed source headings cannot get a false high-confidence match',()=>{
 const weak=inspectSource(parseCSV('Тип начисления;Продажи\nПродажа;100'),'ozon');
 assert.equal(weak.confidence,'weak');
 const mixed=inspectSource(parseCSV('Вайлдберриз реализовал товар (Пр);Вознаграждение Вайлдберриз (ВВ), без НДС;Тип начисления;Номер отправления\n100;15;Продажа;A'),'wb');
 assert.equal(mixed.confidence,'mixed');assert.equal(mixed.detectedPlatform,null);
});
test('quality retains row-error warnings and does not call analysis certified',()=>{
 const parsed=parseCSV('Номер заказа;Обоснование для оплаты;Вайлдберриз реализовал товар (Пр);К перечислению Продавцу за реализованный товар\nA;Продажа;100;85\nB;Продажа;incorrect;10');
 const p=inspectSource(parsed,'wb');const result=reconcileTable(parsed,{platform:'wb',currency:'RUB'});
 const q=reportQuality(p,result);
 assert.equal(q.profileConfidence,'high');assert.equal(q.acceptedRows,1);assert.equal(q.excludedRows,1);assert.equal(q.grade,'caution');
 assert.ok(q.signals.some(s=>s.includes('строк')));
 assert.match(q.message,/не подтверждает/);
});
