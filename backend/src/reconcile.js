import {parseCSV,toCents,parseMoneyValue,csvEscape} from './engine.js';
import {parseCurrencyCode,currencyColumnIndex} from './currency.js';

const normalize=s=>String(s??'').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[^a-zа-я0-9]/g,'');
export const fields=['id','date','type','gross','commission','logistics','storage','penalties','returns','other','payout','expected','actual','currency'];
export const moneyFields=['gross','commission','logistics','storage','penalties','returns','other','payout','expected','actual'];
export const presets={
 wb:{label:'Wildberries',fields:{
  id:['Номер заказа','SRID','Номер сборочного задания','Артикул продавца','Артикул WB','Номенклатура'],
  date:['Дата продажи','Дата заказа','Дата операции','Дата'],
  type:['Обоснование для оплаты','Тип документа','Вид документа','Тип операции'],
  gross:['Вайлдберриз реализовал товар (Пр)','Продажи','Сумма продаж','Выручка','Цена розничная с учетом согласованной скидки'],
  commission:['Вознаграждение Вайлдберриз (ВВ), без НДС','Вознаграждение с продаж до вычета услуг поверенного, без НДС','Комиссия'],
  logistics:['Услуги по доставке товара покупателю','Логистика'],
  storage:['Хранение','Стоимость хранения','Стоимость хранения товаров'],
  penalties:['Общая сумма штрафов','Штрафы','Штраф'],
  returns:['Сумма возвратов','Возвраты'],other:['Прочие удержания','Удержания'],
  payout:['К перечислению Продавцу за реализованный Товар','К перечислению продавцу за реализованный товар','К выплате','Выплачено'],
  expected:['Ожидаемая сумма','Ожидалось'],actual:['Фактически получено','Факт поступления']
 }},
 ozon:{label:'Ozon',fields:{
  id:['Номер отправления','Номер заказа','Артикул продавца','Артикул'],
  date:['Дата начисления','Дата операции','Дата'],
  type:['Тип начисления','Тип операции','Название услуги','Вид операции','Операция'],
  gross:['Цена реализации','Сумма продажи','Стоимость товаров','Продажи','Выручка'],
  commission:['Комиссия за продажу','Вознаграждение Ozon','Комиссия'],
  logistics:['Логистика','Доставка','Обработка отправления'],
  storage:['Размещение товаров','Хранение'],penalties:['Штраф','Удержания'],
  returns:['Возвраты','Сумма возврата'],other:['Дополнительные услуги'],
  payout:['Итого к начислению','К выплате','Выплачено'],
  expected:['Ожидаемая сумма','Ожидалось'],actual:['Фактически получено','Факт поступления']
 }}
};
export function guessColumns(headers,platform='wb'){
 const out={}, used=new Set(), aliases=presets[platform]?.fields||{};
 for(const [key,terms] of Object.entries(aliases)){
  let found=terms.map(t=>headers.find(h=>normalize(h)===normalize(t)&&!used.has(h))).find(Boolean);
  if(!found)found=terms.filter(t=>normalize(t).length>=6).map(t=>headers.find(h=>normalize(h).includes(normalize(t))&&!used.has(h))).find(Boolean);
  if(found){out[key]=found;used.add(found)}
 }
 return out;
}
export function operationCategory(type){
 const s=normalize(type);if(!s)return 'unknown';
 if(/возврат|отмена|отказ/.test(s))return 'return';
 if(/хранен|размещен/.test(s))return 'storage';
 if(/штраф|неустойк/.test(s))return 'penalty';
 if(/логист|достав|перевоз|обработк/.test(s))return 'logistics';
 if(/удержан|корректировк|прочие/.test(s))return 'adjustment';
 if(/продаж|реализац|выкуп/.test(s))return 'sale';
 return 'other';
}
// Never silently lose kopecks when a large import exceeds JS integer precision.
const sum=(entries,key)=>entries.reduce((t,e)=>{
 const amount=e[key]??0, next=t+amount;
 if(!Number.isSafeInteger(next))throw Error('Итоговая сумма превышает допустимую точность расчёта');
 return next;
},0);
export function reconcileTable(parsed,{platform='wb',mapping,threshold=1,mode='marketplace',currency}={}){
 if(!presets[platform])throw Error('Неизвестный маркетплейс');
 if(!['marketplace','ledger'].includes(mode))throw Error('Неизвестный режим сверки');
 const {headers,rows}=parsed;
 if(!Array.isArray(headers)||!Array.isArray(rows)||!headers.length)throw Error('Неверный формат таблицы');
 if(rows.length>20000)throw Error('Максимум 20 000 строк на один импорт');
 const map=mapping??guessColumns(headers,platform);
 if(!map||typeof map!=='object'||Array.isArray(map))throw Error('Неизвестная схема столбцов');
 if(Object.keys(map).some(k=>!fields.includes(k)||typeof map[k]!=='string'||!headers.includes(map[k])))throw Error('Указана несуществующая колонка');
 const selected=Object.values(map);if(new Set(selected).size!==selected.length)throw Error('Одна колонка назначена нескольким финансовым полям');
 const idx=Object.fromEntries(fields.map(k=>[k,headers.indexOf(map[k])]));
 // Detect an explicit currency column even when the user did not map it.
 if(idx.currency<0)idx.currency=currencyColumnIndex(headers);
 if(mode==='ledger'&&(idx.expected<0||idx.actual<0))throw Error('Для точной сверки укажите колонки ожидаемой и фактической суммы');
 if(mode==='marketplace'&&!['gross','commission','logistics','storage','penalties','returns','other','payout'].some(k=>idx[k]>=0))throw Error('Не найдены финансовые колонки');
 if(!Number.isFinite(Number(threshold))||Number(threshold)<0||Number(threshold)>1e7)throw Error('Некорректный порог');
 if(currency!==undefined&&!['RUB','BYN'].includes(currency))throw Error('Неизвестная валюта отчёта');
 const cutoff=Math.round(Number(threshold)*100);
 const entries=[],issues=[],warnings=[],seen=new Map(),byCategory={};
 for(const row of rows){
  const val=k=>idx[k]>=0?row.cells[idx[k]]:'';
  // A shifted financial row must not be accepted with a plausible but wrong sum.
  if(row.cells.length>headers.length&&row.cells.slice(headers.length).some(v=>String(v??'').trim())){
   issues.push({line:row.line,reason:'Лишние заполненные колонки: возможен сдвиг полей'});
   continue;
  }
  if(idx.currency>=0&&currency){
   const declared=String(row.cells[idx.currency]??'').trim(),detected=parseCurrencyCode(declared);
   if(detected!==currency){issues.push({line:row.line,reason:detected?`Валюта строки ${detected} отличается от выбранной ${currency}`:`Валюта в строке не распознана: ${declared.slice(0,35)||'(пусто)'}`});continue}
  }
  const item={line:row.line,id:String(val('id')||`Строка ${row.line}`).slice(0,160),date:String(val('date')||'').slice(0,70),type:String(val('type')||'').slice(0,180)};
  item.category=operationCategory(item.type);let invalid=false;
  for(const k of moneyFields){const raw=val(k);if(idx[k]<0||String(raw??'').trim()===''){item[k]=null;continue}const parsedMoney=parseMoneyValue(raw);if(!parsedMoney||(currency&&parsedMoney.currency&&parsedMoney.currency!==currency)){issues.push({line:row.line,reason:parsedMoney?`Валюта суммы в «${k}» (${parsedMoney.currency}) не совпадает с выбранной ${currency}`:`Некорректная сумма в «${k}»: ${String(raw).slice(0,60)}`});invalid=true;break}item[k]=parsedMoney.cents}
  if(invalid)continue;
  item.difference=null;item.reasons=[];item.status='unverified';
  if(mode==='ledger'){
   if(item.expected===null||item.actual===null){
    item.reasons.push('Нет одной из двух сумм: строка исключена из финансовых итогов');
    issues.push({line:row.line,reason:'Для сверки отсутствует ожидаемая либо фактическая сумма'});
   }else{
    item.difference=item.expected-item.actual;
    if(item.difference===0)item.status='ok';
    else if(Math.abs(item.difference)>=cutoff){item.status='review';item.reasons.push('Арифметическая разница между указанными суммами')}
    else{item.status='tolerance';item.reasons.push('Разница есть, но меньше заданного порога проверки')}
   }
  }else{
   // Official WB/Ozon exports contain independent fees, returns and posting periods.
   // There is deliberately NO formula 'gross - fees = bank payout'.
   if(item.category==='sale'&&item.gross!==null&&item.gross>0&&item.payout!==null&&item.payout<0){item.status='review';item.reasons.push('Отрицательная сумма к перечислению в строке продажи: требует объяснения')}
   if(item.category==='sale'&&item.gross!==null&&item.gross>0&&item.commission!==null&&Math.abs(item.commission)>item.gross){item.status='review';item.reasons.push('Комиссия по модулю больше суммы продажи: проверьте структуру отчёта')}
   if(item.category==='unknown')item.reasons.push('Нет классификации операции');
   if(item.category==='sale'&&item.payout===null)item.reasons.push('В этой строке отсутствует сумма к перечислению');
  }
  const fingerprint=JSON.stringify([item.id,item.date,item.type,...moneyFields.map(k=>item[k])]);
  if(seen.has(fingerprint)){item.status='review';item.possibleDuplicate=true;item.reasons.push(`Идентична строке ${seen.get(fingerprint)} в этом файле`)}else seen.set(fingerprint,item.line);
  byCategory[item.category]=(byCategory[item.category]||0)+1;entries.push(item);
 }
 if(!entries.length)throw Error('Нет ни одной корректной строки для анализа');
 const complete=mode==='ledger'?entries.filter(e=>e.expected!==null&&e.actual!==null):entries;
 const c=k=>sum(entries,k)/100;
 const lc=k=>sum(complete,k)/100;
 const summary={rows:entries.length,sourceRows:rows.length,skipped:rows.length-entries.length,flagged:entries.filter(e=>e.status==='review').length,possibleDuplicateRows:entries.filter(e=>e.possibleDuplicate).length,unverified:entries.filter(e=>e.status==='unverified').length,verified:entries.filter(e=>e.status==='ok').length,
 matchedRows:mode==='ledger'?complete.length:null,
 incompleteRows:mode==='ledger'?entries.length-complete.length:null,
 withinTolerance:mode==='ledger'?entries.filter(e=>e.status==='tolerance').length:null,
 shortfall:mode==='ledger'?sum(complete.filter(e=>e.difference>0),'difference')/100:null,
 surplus:mode==='ledger'?sum(complete.filter(e=>e.difference<0),'difference')/100:null,
 gross:idx.gross<0?null:c('gross'),payout:idx.payout<0?null:c('payout'),commission:idx.commission<0?null:c('commission'),logistics:idx.logistics<0?null:c('logistics'),storage:idx.storage<0?null:c('storage'),penalties:idx.penalties<0?null:c('penalties'),returns:idx.returns<0?null:c('returns'),other:idx.other<0?null:c('other'),expected:mode==='ledger'?lc('expected'):null,actual:mode==='ledger'?lc('actual'):null,difference:mode==='ledger'?sum(complete,'difference')/100:null,byCategory};
 if(mode==='marketplace')warnings.push('Продажи, возвраты, логистика и хранение отражаются в разных типах операций и периодах. Значение «к перечислению» не является банковской выплатой за ту же дату.');
 else {
  warnings.push('Итоги сверки рассчитаны только по строкам с обеими суммами. Положительная разница означает ожидаемое больше фактического, отрицательная — наоборот; это не доказательство долга.');
  if(summary.incompleteRows)warnings.push(`Неполные пары исключены из финансовых итогов: ${summary.incompleteRows}.`);
  if(summary.withinTolerance)warnings.push(`Строк с ненулевой разницей ниже порога: ${summary.withinTolerance}.`);
 }
 if(idx.type<0)warnings.push('Не указана колонка типа операции: классификация ограничена.');
 if(idx.currency<0)warnings.push('Исходная валюта не подтверждена отдельной колонкой. Проверьте валюту документа вручную перед использованием итогов.');
 if(summary.skipped)warnings.push(`Пропущено строк с некорректными суммами: ${summary.skipped}.`);
 if(summary.possibleDuplicateRows)warnings.push(`Возможных дублей: ${summary.possibleDuplicateRows}. Они пока включены в итоги, поскольку одинаковые операции могут быть правомерными. Проверьте их перед использованием суммы.`);
 return {platform,mode,headers,mapping:map,entries,issues,warnings,summary,disclaimer:'SELLERGUARD формирует сигналы для проверки, а не устанавливает долг маркетплейса. Сопоставьте данные с договорами и первичными документами.'};
}
export function reconcileCSV(text,opts={}){return reconcileTable(parseCSV(text),opts)}
export const reportHeaders=['Строка','ID / заказ','Дата','Тип операции','Категория','Продажи','Комиссия','Логистика','Хранение','Штрафы','Возвраты','Прочие удержания','К перечислению','Ожидалось','Фактически','Разница','Статус','Причина','Результат ручной проверки','Комментарий'];
export function reportRows(entries,reviews=[]){
 const byLine=new Map(reviews.map(review=>[review.line,review]));
 return entries.map(e=>{const review=byLine.get(e.line);return [e.line,e.id,e.date,e.type,e.category,...['gross','commission','logistics','storage','penalties','returns','other','payout','expected','actual','difference'].map(k=>e[k]===null||e[k]===undefined?'':e[k]/100),e.status,e.reasons.join('; '),review?.state||'',review?.note||''];});
}
export function csvReport(entries,reviews=[]){return '\uFEFF'+[reportHeaders,...reportRows(entries,reviews)].map(row=>row.map(csvEscape).join(';')).join('\r\n')}
