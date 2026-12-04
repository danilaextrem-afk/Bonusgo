/**
 * Advisory, deterministic source-file fingerprinting.
 * It does NOT certify the accounting schema of an external marketplace.
 * Rules deliberately require MULTIPLE distinctive headers before claiming a match.
 */
import {guessColumns} from './reconcile.js';

const normal=s=>String(s??'').trim().toLocaleLowerCase('ru-RU').replace(/ё/g,'е').replace(/[^a-zа-я0-9]/g,'');

const fingerprintRules={
 wb:[
  {label:'Сумма реализации Wildberries',rule:/^вайлдберризреализовалтовар/,points:4},
  {label:'К перечислению продавцу WB',rule:/^кперечислениюпродавцуза(?:реализованный)?товар/,points:4},
  {label:'Вознаграждение Wildberries',rule:/^вознаграждениевайлдберриз/,points:4},
  {label:'Основание для оплаты WB',rule:/^обоснованиедляоплаты$/,points:3},
  {label:'Артикул WB',rule:/^артикулwb$/,points:1},
  {label:'Компенсация платёжных услуг',rule:/^компенсацияплатежныхуслуг/,points:2}
 ],
 ozon:[
  {label:'Вознаграждение Ozon',rule:/^вознаграждениеozon/,points:4},
  {label:'Тип начисления Ozon',rule:/^типначисления$/,points:3},
  {label:'Комиссия Ozon за продажу',rule:/^комиссиязапродажу$/,points:3},
  {label:'Номер отправления',rule:/^номеротправления$/,points:3},
  {label:'Обработка отправления',rule:/^обработкаотправления$/,points:2},
  {label:'Цена реализации',rule:/^ценареализации$/,points:1}
 ]
};

const dedupe=xs=>[...new Set(xs)];
export function inspectSource(parsed,selectedPlatform='wb'){
 if(!parsed||!Array.isArray(parsed.headers)||!Array.isArray(parsed.rows))throw Error('Невозможно определить формат исходного отчёта');
 if(!['wb','ozon'].includes(selectedPlatform))throw Error('Неизвестная торговая площадка');
 const normalized=parsed.headers.map(normal);
 const evidence={};
 for(const platform of ['wb','ozon']){
  const hits=fingerprintRules[platform].filter(item=>normalized.some(col=>item.rule.test(col)));
  evidence[platform]={score:hits.reduce((sum,item)=>sum+item.points,0),distinctive:hits.filter(item=>item.points>=2).length,signals:hits.map(item=>item.label)};
 }
 const qualifying=Object.entries(evidence).filter(([,e])=>e.score>=6&&e.distinctive>=2).sort((a,b)=>b[1].score-a[1].score);
 let detectedPlatform=null,confidence='unknown';
 if(qualifying.length===1){detectedPlatform=qualifying[0][0];confidence='high'}
 else if(qualifying.length>1){confidence='mixed'}
 else if(Math.max(evidence.wb.score,evidence.ozon.score)>=3){confidence='weak'}
 const genericExpected=normalized.some(h=>/^ожидаемаясумма$|^ожидалось$|^кначислению$/.test(h));
 const genericActual=normalized.some(h=>/^фактическиполучено$|^фактпоступления$|^фактически$/.test(h));
 const format=detectedPlatform==='wb'?'wb-detail-headers':detectedPlatform==='ozon'?'ozon-accrual-headers':genericExpected&&genericActual?'manual-ledger':'unknown';
 const suggestedMapping=guessColumns(parsed.headers,selectedPlatform);
 const mappedFields=Object.keys(suggestedMapping);
 const financialFields=['gross','commission','logistics','storage','penalties','returns','other','payout'];
 const mappedFinancial=financialFields.filter(k=>mappedFields.includes(k));
 const issues=[];
 const mismatch=confidence==='high'&&detectedPlatform!==selectedPlatform;
 if(mismatch)issues.push(`Заголовки похожи на ${detectedPlatform==='wb'?'Wildberries':'Ozon'}, но выбрана другая площадка. Измените выбор или используйте документ соответствующего источника.`);
 if(confidence==='mixed')issues.push('В файле обнаружены характерные признаки обеих площадок. Автоматическое определение неоднозначно.');
 if(confidence==='unknown')issues.push('Формат источника не распознан. Анализ возможен только по вручную проверенным колонкам; совместимость с отчётами WB/Ozon не подтверждена.');
 if(confidence==='weak')issues.push('Недостаточно уникальных признаков для уверенного определения источника. Проверьте назначение колонок вручную.');
 if(parsed.rows.length===0)issues.push('В таблице нет строк данных.');
 return {
  format,detectedPlatform,confidence,mismatch,
  selectedPlatform,rowCount:parsed.rows.length,columnCount:parsed.headers.length,
  suggestedMapping,mappedFields,mappedFinancial,
  evidence:{wb:evidence.wb,ozon:evidence.ozon},
  warnings:dedupe(issues),
  limitations:[
   'Распознавание работает по названиям колонок и НЕ проверяет подлинность происхождения файла.',
   'Даже распознанный отчёт может иметь другую версию шаблона, порядок операций или отсутствующие корректировки.',
   'Сумма операций и финансовая выплата могут относиться к разным периодам.'
  ]
 };
}

export function reportQuality(profile,result){
 const accepted=result.entries?.length||0,invalid=result.issues?.length||0,rows=accepted+invalid;
 const excludedShare=rows?Number((invalid/rows).toFixed(4)):0;
 const signals=[];
 if(profile.mismatch)signals.push('Выбрана площадка, не соответствующая распознанному шаблону');
 if(profile.confidence!=='high')signals.push('Шаблон не подтверждён уникальными заголовками площадки');
 if(invalid>0)signals.push(`${invalid} строк(и) с ошибками не включены в корректный расчёт`);
 if(excludedShare>=0.05)signals.push('Более 5% обработанных строк содержит ошибки');
 if(result.summary?.possibleDuplicateRows>0)signals.push(`${result.summary.possibleDuplicateRows} возможных повторов учитываются в итогах до ручной проверки`);
 if(result.mode==='marketplace'&&(profile.mappedFinancial.length===1))signals.push('Сопоставлена только одна финансовая колонка — сводная картина неполная');
 return {grade:profile.mismatch?'blocked':profile.confidence==='high'&&excludedShare<0.05?'review':'caution',acceptedRows:accepted,excludedRows:invalid,excludedShare,profileConfidence:profile.confidence,signals,
  message:'Оценка качества описывает полноту импорта и признаки шаблона, а не подтверждает финансовую корректность или юридическую задолженность.'};
}
