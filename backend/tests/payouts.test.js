import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCSV} from '../src/engine.js';
import {comparePayoutTables,payoutCSV} from '../src/payouts.js';
const make=(marketplace,bank,opts={})=>comparePayoutTables(parseCSV('ID;Сумма\n'+marketplace),parseCSV('ID;Сумма\n'+bank),{marketplaceMapping:{id:'ID',amount:'Сумма'},bankMapping:{id:'ID',amount:'Сумма'},currency:'RUB',...opts});
test('exact transfer IDs match; cents remain integer',()=>{
 const r=make('P-1;100,03\nP-2;50', 'P-2;50\nP-1;99,99');
 assert.equal(r.summary.matched,1);assert.equal(r.summary.different,1);
 assert.equal(r.summary.differenceMatched,0.04);assert.equal(r.summary.marketplaceMatched,150.03);
 assert.equal(r.summary.bankMatched,149.99);
});
test('unmatched IDs do not invent debt and do not affect totals',()=>{
 const r=make('P-1;123\nP-2;5','P-2;5\nBANK-X;999');
 assert.equal(r.summary.marketplaceOnly,1);assert.equal(r.summary.bankOnly,1);
 assert.equal(r.summary.differenceMatched,0);assert.equal(r.summary.marketplaceMatched,5);
});
test('duplicate identifiers are ambiguous rather than joined or double-counted',()=>{
 const r=make('ABC;100\nABC;200\nUNIQ;7','ABC;300\nUNIQ;7');
 assert.equal(r.summary.ambiguous,1);assert.equal(r.summary.matched,1);
 assert.equal(r.summary.marketplaceMatched,7);
 assert.equal(r.results.find(x=>x.id==='ABC').difference,null);
});
test('missing IDs and invalid monetary values produce issues',()=>{
 const r=make('X;12,005\n;5\nOK;4','OK;4');
 assert.equal(r.summary.invalidRows,2);assert.equal(r.summary.matched,1);
});
test('invalid mapping and mixed currencies are rejected',()=>{
 assert.throws(()=>make('P;3','P;3',{currency:'EUR'}),/RUB/);
 assert.throws(()=>make('P;3','P;3',{marketplaceMapping:{id:'missing',amount:'Сумма'}}),/колонки/);
 assert.throws(()=>make('P;3','P;3',{bankMapping:{id:'ID',amount:'ID'}}),/две разные/);
});
test('export CSV safely quotes untrusted transfer IDs and preserves negative amounts',()=>{
 const r=make('=HYPERLINK(1);-10,25','=HYPERLINK(1);-10,25');
 const csv=payoutCSV(r);assert.ok(csv.startsWith('\uFEFF'));assert.match(csv,/'=HYPERLINK/);assert.match(csv,/-10.25/);
});
test('payment references never silently case-fold or collapse whitespace',()=>{
 const r=make('A  12;5\nB-12;6','a 12;5\nB12;6');
 assert.equal(r.summary.matched,0);
 assert.equal(r.summary.ambiguous,2);
 assert.equal(r.summary.marketplaceOnly,1);
 assert.equal(r.summary.bankOnly,1);
 assert.equal(r.summary.marketplaceMatched,0);
 assert.equal(r.summary.similarIdWarnings,2);
});

test('source line numbers remain correct after quoted multiline fields',()=>{
 const rows=parseCSV('ID;Сумма;Комментарий\nA;10;"Две\nстроки"\nB;5;ok').rows;
 assert.equal(rows[0].line,2);assert.equal(rows[1].line,4);
});

test('grouped mode requires explicit confirmation of a shared settlement identifier',()=>{
 assert.throws(()=>make('BATCH;130','BATCH;100\nBATCH;30',{matchingMode:'grouped'}),/подтвердите/);
 assert.throws(()=>make('BATCH;130','BATCH;100',{matchingMode:'fuzzy'}),/режим/);
});

test('one marketplace settlement can be paid in multiple bank installments',()=>{
 const r=make('BATCH;130,03\nOTHER;10','BATCH;100\nBATCH;30,03\nOTHER;10',{matchingMode:'grouped',confirmGrouping:true});
 assert.equal(r.method,'explicit-settlement-group');
 assert.equal(r.summary.matched,2);
 assert.equal(r.summary.grouped,1);
 assert.equal(r.summary.different,0);
 assert.equal(r.summary.marketplaceMatched,140.03);
 assert.equal(r.results.find(x=>x.id==='BATCH').bankRowCount,2);
 assert.deepEqual(r.results.find(x=>x.id==='BATCH').bankLines,[2,3]);
});

test('bank settlement can represent several distinct marketplace accrual lines',()=>{
 const r=make('GROUP;90\nGROUP;-20','GROUP;70',{matchingMode:'grouped',confirmGrouping:true});
 assert.equal(r.summary.matched,1);
 assert.equal(r.summary.grouped,1);
 assert.equal(r.summary.marketplaceMatched,70);
 assert.equal(r.summary.bankMatched,70);
});

test('potential partial settlement is a warning, not a proven debt',()=>{
 const r=make('REF;150','REF;50',{matchingMode:'grouped',confirmGrouping:true});
 assert.equal(r.summary.possiblePartial,1);
 assert.equal(r.summary.different,1);
 assert.equal(r.results[0].status,'possible_partial');
 assert.match(r.results[0].reason,/возможно/i);
 assert.equal(r.summary.differenceMatched,100);
 assert.match(r.disclaimer,/не доказательство задолженности/);
});

test('same ID and amount repeated in one file remains ambiguous under group mode',()=>{
 const r=make('DUP;200\nSAFE;10','DUP;100\nDUP;100\nSAFE;10',{matchingMode:'grouped',confirmGrouping:true});
 assert.equal(r.summary.ambiguous,1);
 assert.equal(r.summary.matched,1);
 assert.equal(r.summary.marketplaceMatched,10);
 assert.equal(r.results.find(x=>x.id==='DUP').difference,null);
 assert.match(r.results.find(x=>x.id==='DUP').reason,/дублирование/);
});

test('invalid amount alongside valid matching ID cannot produce a false complete match',()=>{
 for(const matchingMode of ['exact','grouped']){
  const r=make('REF;100\nREF;not-a-number\nOK;5','REF;100\nOK;5',{matchingMode,confirmGrouping:true});
  assert.equal(r.summary.ambiguous,1);
  assert.equal(r.summary.invalidRows,1);
  assert.equal(r.summary.marketplaceMatched,5);
  assert.equal(r.results.find(x=>x.id==='REF').difference,null);
  assert.deepEqual(r.results.find(x=>x.id==='REF').marketplaceLines,[2,3]);
 }
});

test('safe-integer overflow in explicit group totals fails closed',()=>{
 assert.throws(()=>make('BIG;45035996273704,96\nBIG;45035996273704,97','BIG;1',{matchingMode:'grouped',confirmGrouping:true}),/безопасную точность/);
});

test('group exports preserve source line counts and plain numeric negatives',()=>{
 const r=make('REF;100\nREF;-25','REF;75',{matchingMode:'grouped',confirmGrouping:true});
 const csv=payoutCSV(r);
 assert.match(csv,/Строк реестра/);
 assert.match(csv,/REF;matched;75;75;0;2;1/);
});

test('bank and payout rows with explicit currency mismatch never produce a false matched sum',()=>{
 const left=parseCSV('ID;Сумма;Валюта\nTR-1;100;RUB\nTR-2;300;RUB');
 const right=parseCSV('ID;Сумма;Валюта\nTR-1;100;BYN\nTR-2;300;RUB');
 const r=comparePayoutTables(left,right,{marketplaceMapping:{id:'ID',amount:'Сумма'},bankMapping:{id:'ID',amount:'Сумма'},currency:'RUB'});
 assert.equal(r.summary.matched,1);
 assert.equal(r.summary.ambiguous,1);
 assert.equal(r.summary.invalidRows,1);
 assert.equal(r.summary.marketplaceMatched,300);
 assert.deepEqual(r.currencyEvidence,{marketplace:true,bank:true});
});

test('orphaned bank row must not create false marketplace-only inference',()=>{
 const r=make('REF-OK;25\nREF-UNCLEAR;40','REF-OK;25\n;40');
 assert.equal(r.summary.matched,1);
 assert.equal(r.summary.marketplaceOnly,0);
 assert.equal(r.summary.ambiguous,1);
 assert.equal(r.summary.unassignedIdRows.bank,1);
 assert.equal(r.summary.marketplaceMatched,25);
 const issue=r.results.find(x=>x.id==='REF-UNCLEAR');
 assert.equal(issue.status,'ambiguous');
 assert.equal(issue.difference,null);
 assert.match(issue.reason,/без пригодного ID/);
 assert.deepEqual(r.issues.map(x=>x.line),[3]);
});

test('orphaned marketplace row must not create false bank-only inference',()=>{
 const r=make('REF-OK;25\n;70','REF-OK;25\nREF-MISSING;70');
 assert.equal(r.summary.bankOnly,0);
 assert.equal(r.summary.matched,1);
 assert.equal(r.summary.ambiguous,1);
 assert.equal(r.summary.unassignedIdRows.marketplace,1);
 assert.equal(r.results.find(x=>x.id==='REF-MISSING').status,'ambiguous');
});

test('extra CSV columns make known transfer ID ambiguous instead of a valid match',()=>{
 const r=make('REF-BAD;100;unmapped\nREF-OK;20','REF-BAD;100\nREF-OK;20');
 assert.equal(r.summary.matched,1);
 assert.equal(r.summary.ambiguous,1);
 assert.equal(r.summary.invalidRows,1);
 assert.equal(r.summary.marketplaceMatched,20);
 const bad=r.results.find(x=>x.id==='REF-BAD');
 assert.equal(bad.status,'ambiguous');
 assert.deepEqual(bad.marketplaceLines,[2]);
 assert.match(r.issues[0].reason,/Лишние заполненные колонки/);
});

test('orphan uncertainty also applies in explicit grouped-settlement mode',()=>{
 const r=make('GROUP;100\nGROUP;20\nOTHER;9','GROUP;120\n;9',{matchingMode:'grouped',confirmGrouping:true});
 assert.equal(r.summary.matched,1);
 assert.equal(r.summary.ambiguous,1);
 assert.equal(r.summary.marketplaceOnly,0);
 assert.equal(r.summary.marketplaceMatched,120);
});

test('well-formed bank files retain exact unmatched results when no orphan rows',()=>{
 const r=make('MISSING;10\nOK;5','OK;5\nBANK-ONLY;20');
 assert.equal(r.summary.marketplaceOnly,1);
 assert.equal(r.summary.bankOnly,1);
 assert.equal(r.summary.ambiguous,0);
 assert.deepEqual(r.summary.unassignedIdRows,{marketplace:0,bank:0});
});

test('bank payout amount with embedded foreign currency does not silently reconcile',()=>{
 const r=make('REF-BY;50 BYN\nREF-RU;100 RUB','REF-BY;50 BYN\nREF-RU;100 RUB');
 assert.equal(r.summary.matched,1);
 assert.equal(r.summary.ambiguous,1);
 assert.equal(r.summary.invalidRows,2);
 assert.equal(r.summary.marketplaceMatched,100);
 assert.match(r.issues[0].reason,/BYN/);
});
test('counterparty with a different currency is excluded from safe reconciliation',()=>{
 const r=make('REF;100 RUB\nOK;10 RUB','REF;100 BYN\nOK;10 RUB');
 assert.equal(r.summary.matched,1);
 assert.equal(r.summary.ambiguous,1);
 assert.equal(r.results.find(x=>x.id==='REF').difference,null);
 assert.equal(r.summary.marketplaceMatched,10);
});

test('same code points match, case-different IDs do not match or count as debt',()=>{
 const r=make('AA-1;50\nAA-2;10','aa-1;50\nAA-2;10');
 assert.equal(r.summary.matched,1);assert.equal(r.summary.ambiguous,2);
 assert.equal(r.summary.marketplaceMatched,10);
 assert.equal(r.summary.bankMatched,10);
 assert.equal(r.summary.differenceMatched,0);
 assert.equal(r.results.find(x=>x.id==='AA-1').status,'ambiguous');
 assert.deepEqual(r.results.find(x=>x.id==='AA-1').possibleAliases,['aa-1']);
 assert.equal(r.idMatching,'exact-codepoint-case-sensitive');
});

test('Unicode compatibility characters are warned about but never joined',()=>{
 const r=make('ＡＢ１２;25','AB12;25');
 assert.equal(r.summary.matched,0);assert.equal(r.summary.ambiguous,2);
 assert.equal(r.summary.marketplaceMatched,0);assert.equal(r.summary.bankMatched,0);
 assert.ok(r.results.every(x=>x.difference===null));
});

test('internal spaces are significant; near-collisions are ambiguous',()=>{
 const r=make('ORDER  20;100','ORDER 20;100');
 assert.equal(r.summary.matched,0);assert.equal(r.summary.similarIdWarnings,2);
 assert.equal(r.summary.marketplaceOnly,0);
 assert.equal(r.summary.bankOnly,0);
});

test('exact pair plus visually similar third-party reference is still ambiguous',()=>{
 const r=make('Aa-1;12','Aa-1;12\nAA-1;999');
 assert.equal(r.summary.matched,0);assert.equal(r.summary.ambiguous,2);
 assert.equal(r.summary.marketplaceMatched,0);
});

test('leading whitespace or invisible code points in transfer IDs cause manual-review uncertainty',()=>{
 const r=make('REF-1;10\nREF-2;20','REF-1;10\n REF-2;20');
 assert.equal(r.summary.matched,1);
 assert.equal(r.summary.ambiguous,1);
 assert.equal(r.summary.invalidRows,1);
 assert.equal(r.summary.unassignedIdRows.bank,1);
 const hidden=make('REF-X;42\nOK;10','REF-\u200bX;42\nOK;10');
 assert.equal(hidden.summary.matched,1);
 assert.equal(hidden.summary.ambiguous,1);
 assert.equal(hidden.summary.invalidRows,1);
});

test('grouped mode cannot combine references differing only by case',()=>{
 const r=make('GROUP-1;40\ngroup-1;60','GROUP-1;100',{matchingMode:'grouped',confirmGrouping:true});
 assert.equal(r.summary.matched,0);
 assert.equal(r.summary.ambiguous,2);
 assert.equal(r.summary.marketplaceMatched,0);
});
