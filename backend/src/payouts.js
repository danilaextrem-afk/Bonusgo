/** Explicit, conservative payout-to-bank reconciliation.
 * Exact mode never auto-matches repeated IDs.
 * Grouped mode is opt-in, sums repeated settlement references, and excludes
 * plausible duplicate lines from all paired totals until manual review.
 * No matching by approximate dates, amounts, or fuzzy text.
 */
import {toCents,parseMoneyValue,csvEscape} from './engine.js';
import {parseCurrencyCode,currencyColumnIndex} from './currency.js';

// Settlement references are opaque identifiers, not human-readable labels.
// Case-folding, NFKC and whitespace collapsing may merge DIFFERENT bank IDs.
// Use the original code points for matching; a normalized version is used ONLY
// to flag visual near-collisions for manual review, never to join payouts.
const exactId=value=>String(value??'');
const looseId=value=>value.trim().normalize('NFKC').replace(/\s+/gu,' ').toLocaleUpperCase('ru-RU');
const unsafeId=value=>/[\p{Cc}\p{Cf}]/u.test(value);
function extract(table,mapping,source,currency){
 if(!table||!Array.isArray(table.headers)||!Array.isArray(table.rows))throw Error('Ожидается таблица CSV/XLSX');
 if(table.rows.length>5000)throw Error(`${source}: максимум 5000 строк (упростите банковскую выписку)`);
 const keys=['id','amount'];
 if(!mapping||typeof mapping!=='object'||keys.some(k=>typeof mapping[k]!=='string'||!table.headers.includes(mapping[k]))||mapping.id===mapping.amount)throw Error(`${source}: укажите две разные колонки — ID перевода и сумму`);
 const idIndex=table.headers.indexOf(mapping.id),amountIndex=table.headers.indexOf(mapping.amount),currencyIndex=currencyColumnIndex(table.headers);
 const entries=[],issues=[],buckets=new Map(),invalidKeys=new Set(),invalidLines=new Map(),unknownIdLines=[];
 const markInvalidKey=(key,line)=>{invalidKeys.add(key);if(!invalidLines.has(key))invalidLines.set(key,[]);invalidLines.get(key).push(line)};
 for(const row of table.rows){
  const id=exactId(row.cells[idIndex]),key=id,raw=row.cells[amountIndex],parsedAmount=parseMoneyValue(raw),amount=parsedAmount?.cents??null;
  // An omitted transfer ID is not proof that any apparently unmatched transfer is absent.
  // Track unassigned lines separately so they cannot make one-sided results look certain.
  if(!key.trim()||key.length>160||key!==key.trim()||unsafeId(key)){
   issues.push({source,line:row.line,reason:'Пустой, слишком длинный ID, пробелы по краям или невидимые управляющие символы: сверка неопределённа'});
   unknownIdLines.push(row.line);continue;
  }
  // A shifted CSV row with additional populated columns must never be reconciled,
  // even if its first two cells happen to look like a valid ID and amount.
  if(row.cells.length>table.headers.length&&row.cells.slice(table.headers.length).some(v=>String(v??'').trim())){
   issues.push({source,line:row.line,id,reason:'Лишние заполненные колонки: возможен сдвиг данных'});
   markInvalidKey(key,row.line);continue;
  }
  if(currencyIndex>=0){
   const declared=String(row.cells[currencyIndex]??'').trim(),code=parseCurrencyCode(declared);
   if(code!==currency){issues.push({source,line:row.line,id,reason:code?`Валюта строки ${code} не совпадает с выбранной ${currency}`:`Не распознана валюта: ${declared.slice(0,35)||'(пусто)'}`});
    markInvalidKey(key,row.line);continue}
  }
  if(parsedAmount?.currency&&parsedAmount.currency!==currency){issues.push({source,line:row.line,id,reason:`Валюта суммы ${parsedAmount.currency} не совпадает с выбранной ${currency}`});markInvalidKey(key,row.line);continue}
  if(amount===null){issues.push({source,line:row.line,id,reason:`Некорректная сумма: ${String(raw??'').slice(0,60)}`});markInvalidKey(key,row.line);continue}
  const item={source,line:row.line,id,key,amount};entries.push(item);
  if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(item);
 }
 if(!entries.length)throw Error(`${source}: нет корректных операций`);
 return {entries,issues,buckets,invalidKeys,invalidLines,unknownIdLines,currencyConfirmed:currencyIndex>=0};
}
function safeSum(rows,key){
 let total=0;
 for(const row of rows){const v=row[key]??0;total+=v;if(!Number.isSafeInteger(total))throw Error('Сумма превышает безопасную точность расчёта')}
 return total;
}
function repeatedIdenticalAmount(rows){
 const seen=new Set();
 for(const row of rows){
  if(seen.has(row.amount))return true;
  seen.add(row.amount);
 }
 return false;
}
function lines(rows){return rows.map(x=>x.line)}
export function comparePayoutTables(marketplace,bank,{marketplaceMapping,bankMapping,currency='RUB',matchingMode='exact',confirmGrouping=false}={}){
 if(!['RUB','BYN'].includes(currency))throw Error('Для сверки подтвердите RUB либо BYN');
 if(!['exact','grouped'].includes(matchingMode))throw Error('Неизвестный режим сопоставления');
 if(matchingMode==='grouped'&&confirmGrouping!==true)throw Error('Для групповой сверки подтвердите общий ID расчётной пачки в обоих файлах');
 const left=extract(marketplace,marketplaceMapping,'marketplace',currency),right=extract(bank,bankMapping,'bank',currency);
 const allKeys=new Set([...left.buckets.keys(),...right.buckets.keys(),...left.invalidKeys,...right.invalidKeys]);
 // Detect suspicious aliases across both ledgers, without ever equating them.
 // E.g. "Ab-1" vs "AB-1", "A  12" vs "A 12", full-width vs ASCII.
 const visuallySimilar=new Map();
 for(const key of allKeys){
  const hint=looseId(key);
  if(!visuallySimilar.has(hint))visuallySimilar.set(hint,new Set());
  visuallySimilar.get(hint).add(key);
 }
 const results=[];
 for(const key of allKeys){
  const m=left.buckets.get(key)||[],b=right.buckets.get(key)||[];
  const isGrouped=m.length>1||b.length>1;
  const invalidForKey=left.invalidKeys.has(key)||right.invalidKeys.has(key);
  const unmatchedWithUnknownId=(m.length>0&&b.length===0&&right.unknownIdLines.length>0)||(b.length>0&&m.length===0&&left.unknownIdLines.length>0);
  const possibleAliases=[...(visuallySimilar.get(looseId(key))||[])].filter(k=>k!==key).slice(0,8);
  const ambiguous=invalidForKey || unmatchedWithUnknownId || possibleAliases.length>0 || matchingMode==='exact'&&isGrouped || matchingMode==='grouped'&&(repeatedIdenticalAmount(m)||repeatedIdenticalAmount(b));
  if(ambiguous){
   const reason=invalidForKey?'У этого ID имеется строка с некорректными данными: автоматический итог по группе исключён':unmatchedWithUnknownId?'В другом файле есть строка без пригодного ID: нельзя утверждать, что данный перевод отсутствует; требуется ручная проверка':possibleAliases.length?'Похожие, но не идентичные ID (регистр, Unicode или пробелы): автоматическое объединение запрещено, проверьте оригиналы':matchingMode==='exact'?'ID повторяется в одном или обоих источниках: автоматическое сопоставление запрещено':'Внутри одной стороны ID и сумма повторяются: возможно дублирование строки; суммы исключены до проверки';
   results.push({id:m[0]?.id||b[0]?.id||key,status:'ambiguous',marketplaceAmount:null,bankAmount:null,difference:null,marketplaceLines:[...lines(m),...(left.invalidLines.get(key)||[])],bankLines:[...lines(b),...(right.invalidLines.get(key)||[])],marketplaceRowCount:m.length,bankRowCount:b.length,possibleAliases,reason});continue;
  }
  const marketplaceAmount=m.length?safeSum(m,'amount'):null;
  const bankAmount=b.length?safeSum(b,'amount'):null;
  let status,reason,difference=null;
  if(m.length&&b.length){
   difference=safeSum([{v:marketplaceAmount},{v:-bankAmount}],'v');
   if(!difference){status='matched';reason=isGrouped?'Все записи этой явно обозначенной расчётной группы в сумме совпадают':'ID и сумма совпадают';}
   else if(matchingMode==='grouped'&&marketplaceAmount>0&&bankAmount>0&&difference>0){
    status='possible_partial';reason='Поступило меньше суммы реестра по общему ID: возможно частичная выплата, комиссия или иной период; требуется проверка';
   }else{status='different';reason=isGrouped?'Суммы по общему ID не совпадают: проверьте пачку, возвраты и корректировки':'Разные суммы для одного ID: проверьте первичные документы';}
  }else if(m.length){status='marketplace_only';reason='В банковском файле нет этого ID; возможен иной период выплаты';}
  else{status='bank_only';reason='В файле маркетплейса нет этого ID; возможен иной отчётный период';}
  results.push({id:m[0]?.id||b[0]?.id||key,status,marketplaceAmount,bankAmount,difference,marketplaceLines:lines(m),bankLines:lines(b),marketplaceRowCount:m.length,bankRowCount:b.length,reason});
 }
 results.sort((a,b)=>a.status.localeCompare(b.status)||a.id.localeCompare(b.id,'ru'));
 const matched=results.filter(r=>['matched','different','possible_partial'].includes(r.status));
 const summary={
  marketplaceRows:left.entries.length,bankRows:right.entries.length,
  matched:results.filter(r=>r.status==='matched').length,
  different:results.filter(r=>['different','possible_partial'].includes(r.status)).length,
  possiblePartial:results.filter(r=>r.status==='possible_partial').length,
  grouped:results.filter(r=>r.marketplaceRowCount>1||r.bankRowCount>1).filter(r=>['matched','different','possible_partial'].includes(r.status)).length,
  marketplaceOnly:results.filter(r=>r.status==='marketplace_only').length,
  bankOnly:results.filter(r=>r.status==='bank_only').length,
  ambiguous:results.filter(r=>r.status==='ambiguous').length,
  similarIdWarnings:results.filter(r=>r.possibleAliases?.length).length,
  invalidRows:left.issues.length+right.issues.length,
  unassignedIdRows:{marketplace:left.unknownIdLines.length,bank:right.unknownIdLines.length},
  marketplaceMatched:safeSum(matched,'marketplaceAmount')/100,
  bankMatched:safeSum(matched,'bankAmount')/100,
  differenceMatched:safeSum(matched,'difference')/100
 };
 return {currency,matchingMode,idMatching:'exact-codepoint-case-sensitive',currencyEvidence:{marketplace:left.currencyConfirmed,bank:right.currencyConfirmed},summary,results,issues:[...left.issues,...right.issues],
  method:matchingMode==='grouped'?'explicit-settlement-group':'exact-transfer-id',
  disclaimer:matchingMode==='grouped'?'Группировка выполняется ТОЛЬКО по полностью идентичному (регистр/Unicode/пробелы) общему ID расчётной пачки. Похожие ID не объединяются. Суммы нескольких строк по одному ID складываются; одинаковые суммы с одним ID внутри файла исключаются как возможные дубли. Частичная выплата — гипотеза, не доказательство задолженности. Неоднозначные и непарные записи исключены из итоговых сумм. Валюты и периоды должны совпадать.':'Сопоставляются только идентичные ID переводов с учётом регистра, Unicode и пробелов. Похожие идентификаторы не объединяются и требуют ручной проверки. Несовпадение или отсутствие ID не доказывает недоплату. Не сверяйте разные валюты или периоды. Неоднозначные ID исключены из итоговых сумм.'};
}
export const payoutHeaders=['ID перевода / группы','Статус','Маркетплейс','Банк','Разница','Строк реестра','Строк банка','Номера строк реестра','Номера строк банка','Пояснение'];
export function payoutRows(check){return check.results.map(r=>[r.id,r.status,r.marketplaceAmount==null?'':r.marketplaceAmount/100,r.bankAmount==null?'':r.bankAmount/100,r.difference==null?'':r.difference/100,r.marketplaceRowCount,r.bankRowCount,r.marketplaceLines.join(','),r.bankLines.join(','),r.reason])}
export function payoutCSV(check){return '\uFEFF'+[payoutHeaders,...payoutRows(check)].map(row=>row.map(csvEscape).join(';')).join('\r\n');}
