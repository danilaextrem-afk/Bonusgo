import test from 'node:test';import assert from 'node:assert/strict';
import {reconcileCSV,guessColumns,csvReport,reconcileTable,operationCategory} from '../src/reconcile.js';
import {parseCSV,decodeCSV,toCents} from '../src/engine.js';
const sample='Номер заказа;Тип операции;Продажи;Комиссия;Логистика;К выплате\n1;Продажа;1000;100;50;850\n2;Продажа;1000;100;50;800';
test('guess real and generic WB headers',()=>{assert.equal(guessColumns(['Номер заказа','Продажи','Комиссия','Логистика','К выплате']).gross,'Продажи');assert.equal(guessColumns(['Вайлдберриз реализовал товар (Пр)']).gross,'Вайлдберриз реализовал товар (Пр)')});
test('marketplace does not invent payout discrepancy',()=>{const r=reconcileCSV(sample);assert.equal(r.summary.gross,2000);assert.equal(r.summary.payout,1650);assert.equal(r.summary.difference,null);assert.equal(r.summary.flagged,0);assert.equal(r.summary.unverified,2)});
test('ledger mode calculates exact minor units',()=>{const r=reconcileCSV('ID;Ожидалось;Факт поступления\na;1000,03;990,01\nb;105;105',{mode:'ledger',mapping:{id:'ID',expected:'Ожидалось',actual:'Факт поступления'}});assert.equal(r.summary.difference,10.02);assert.equal(r.summary.flagged,1);assert.equal(r.entries[0].difference,1002)});
test('bad values reject row, do not silently become zero',()=>{const r=reconcileCSV(sample+'\n3;Продажа;nope;2;1;1');assert.equal(r.issues.length,1);assert.equal(r.summary.skipped,1)});
test('duplicate identical rows are flagged, different operations same order are not',()=>{const r=reconcileCSV(sample+'\n1;Продажа;1000;100;50;850');assert.equal(r.summary.flagged,1);assert.match(r.entries[2].reasons.join(''),/Идентична/)});
test('missing payout is unverified',()=>{const r=reconcileCSV('Продажи;Комиссия\n100;10');assert.equal(r.summary.unverified,1)});
test('CSV export protects formula injection',()=>{const r=reconcileCSV('Номер заказа;Тип операции;Продажи;К выплате\n"=HYPERLINK(1)";Продажа;100;100');assert.match(csvReport(r.entries),/\'=HYPERLINK/) });
test('quoted multiline CSV fields parsed correctly',()=>{const r=parseCSV('Номер заказа;Продажи\n"abc;\n123";100');assert.equal(r.rows[0].cells[0],'abc;\n123')});
test('invalid or reused mapping rejected',()=>{assert.throws(()=>reconcileCSV(sample,{mapping:{gross:'несуществует'}}));assert.throws(()=>reconcileCSV(sample,{mapping:{gross:'Продажи',payout:'Продажи'}}))});
test('operation classification',()=>{assert.equal(operationCategory('Услуги по доставке'),'logistics');assert.equal(operationCategory('Возврат'),'return');assert.equal(operationCategory('Продажа'),'sale')});
test('currency parsing exact cents & cp1251',()=>{assert.equal(toCents('1 234,56'),123456);assert.equal(toCents('(40,01)'),-4001);assert.equal(toCents('invalid'),null);const b=Buffer.from([0xcf,0xf0,0xe8,0xe2,0xe5,0xf2]);assert.equal(decodeCSV(b),'Привет')});
test('CSV separator detection ignores quoted punctuation and decimal commas',()=>{
 const csv='"Артикул, магазина";Дата;Продажи;Комиссия\n"A,1";2026-11-18;1 234,56;120,01\n"B,2";2026-11-19;2 345,67;200,09';
 const parsed=parseCSV(csv);assert.deepEqual(parsed.headers,['Артикул, магазина','Дата','Продажи','Комиссия']);assert.equal(parsed.rows[1].cells[2],'2 345,67');
});
test('CSV rejects duplicate headers instead of silently using first',()=>assert.throws(()=>parseCSV('Продажи;Продажи\n100;200'),/Одинаковые/));
test('money parser does not silently round third decimal digit',()=>{assert.equal(toCents('1.234,56'),123456);assert.equal(toCents('1,234.56'),123456);assert.equal(toCents('10.001'),null);assert.equal(toCents('1e5'),null);assert.equal(toCents('1234.56'),123456)});
test('CSV export retains numeric negative values',()=>assert.match(csvReport(reconcileCSV('Номер заказа;Продажи;К выплате\nZ;-50;-40').entries),/;-50;/));

test('suspected duplicates stay visible and never masquerade as confirmed errors',()=>{
 const r=reconcileCSV('Номер заказа;Тип операции;Продажи;К выплате\nX;Продажа;100;80\nX;Продажа;100;80');
 assert.equal(r.summary.possibleDuplicateRows,1);
 assert.equal(r.summary.flagged,1);
 assert.equal(r.summary.gross,200);
 assert.ok(r.warnings.some(w=>/включены в итоги/.test(w)));
 assert.match(r.entries[1].reasons.join(''),/Идентична/);
});

test('explicit currency column: mixed RUB/BYN rows are excluded rather than silently summed',async()=>{
 const {parseCSV}=await import('../src/engine.js');
 const data=parseCSV('ID;Ожидалось;Факт поступления;Валюта\nX;100;90;RUB\nY;500;400;BYN\nZ;300;100;unknown');
 const check=reconcileTable(data,{platform:'wb',mode:'ledger',currency:'RUB',mapping:{id:'ID',expected:'Ожидалось',actual:'Факт поступления'}});
 assert.equal(check.summary.rows,1);
 assert.equal(check.summary.difference,10);
 assert.equal(check.summary.skipped,2);
 assert.ok(check.issues.some(x=>x.reason.includes('BYN')));
 assert.ok(check.issues.some(x=>x.reason.includes('не распознана')));
});

test('strict amount parser accepts boundary currency markers but rejects embedded/multiple currencies',async()=>{
 const {parseMoneyValue}=await import('../src/engine.js');
 assert.deepEqual(parseMoneyValue('100 RUB'),{cents:10000,currency:'RUB'});
 assert.deepEqual(parseMoneyValue('Br 1 200,03'),{cents:120003,currency:'BYN'});
 assert.deepEqual(parseMoneyValue('-40 ₽'),{cents:-4000,currency:'RUB'});
 assert.equal(toCents('1RUB2'),null);
 assert.equal(toCents('RUB 1 BYN'),null);
 assert.equal(toCents('25₽BYN'),null);
 assert.equal(toCents('2Br3'),null);
});
test('bad CSV NUL is rejected without silently changing transfer IDs',()=>{
 assert.throws(()=>parseCSV('ID;Сумма\nA\u0000B;10'),/NUL/);
});
test('currency inside a money cell is checked even without a separate currency column',()=>{
 const r=reconcileTable(parseCSV('ID;Ожидалось;Факт\nA;150 RUB;140 RUB\nB;200 BYN;198 BYN'),{platform:'wb',mode:'ledger',currency:'RUB',mapping:{id:'ID',expected:'Ожидалось',actual:'Факт'}});
 assert.equal(r.summary.rows,1);assert.equal(r.summary.difference,10);
 assert.equal(r.summary.skipped,1);assert.match(r.issues[0].reason,/BYN/);
});
