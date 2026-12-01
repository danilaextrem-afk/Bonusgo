const MAX_BYTES=10*1024*1024, MAX_RAW=32*1024*1024, MAX_ROWS=50000, MAX_COLS=200;
const decoder=new TextDecoder('utf-8',{fatal:true});
export function parseCSV(text, delimiter){
  text=text.replace(/^\uFEFF/,'');
  if(!delimiter){
    const sample=text.slice(0,20000), scores={';':0,',':0,'\t':0};let q=false;
    for(let i=0;i<sample.length;i++){const c=sample[i];if(c==='"'){if(q&&sample[i+1]==='"'){i++;continue}q=!q;}else if(!q&&Object.hasOwn(scores,c))scores[c]++;else if(!q&&(c==='\n'||c==='\r'))break;}
    delimiter=Object.keys(scores).sort((a,b)=>scores[b]-scores[a])[0];
  }
  let rows=[],row=[],cell='',quoted=false,closed=false;
  function push(){if(row.length>=MAX_COLS)throw Error('Слишком много колонок (макс. 200).');row.push(cell);cell='';closed=false}
  function line(){push();rows.push(row);row=[];if(rows.length>MAX_ROWS+200)throw Error('Слишком много строк (макс. 50 000).')}
  for(let i=0;i<text.length;i++){let c=text[i];if(quoted){if(cell.length>100000)throw Error('Слишком длинная ячейка.');if(c==='"'){if(text[i+1]==='"'){cell+='"';i++}else{quoted=false;closed=true}}else cell+=c;continue}
    if(c===delimiter){push();continue}if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;line();continue}
    if(closed){if(c===' ')continue;throw Error('Некорректные кавычки CSV.')}
    if(c==='"'){if(cell.length)throw Error('Некорректные кавычки CSV.');quoted=true}else cell+=c;
    if(cell.length>100000)throw Error('Слишком длинная ячейка.');
  }
  if(quoted)throw Error('Незакрытые кавычки CSV.');if(cell||row.length||closed)line();
  return rows;
}
export function money(value){
  let s=String(value??'').trim();if(!s)return null;
  let negative=false;if(s.startsWith('(')&&s.endsWith(')')){negative=true;s=s.slice(1,-1)}
  s=s.replace(/[\u00A0\u202F ]/g,'').replace(/\u2212/g,'-');
  if(negative&&/^[+-]/.test(s))throw Error('Некорректный знак');
  if(!/^[+-]?\d+(?:[.,]\d{1,2})?$/.test(s))throw Error('Некорректная денежная сумма');
  let sign=negative||s.startsWith('-')?-1:1;s=s.replace(/^[+-]/,'');let [whole,fraction='']=s.split(/[.,]/);
  if(whole.length>12)throw Error('Слишком большая сумма');
  return BigInt(sign)*(BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')));
}
export const fields=[['id','ID / заказ'],['type','Тип операции'],['gross','Продажи'],['commission','Комиссия'],['logistics','Логистика'],['storage','Хранение'],['returns','Возвраты'],['other','Прочие удержания'],['payout','К перечислению'],['expected','Ожидаемая сумма'],['actual','Фактическая сумма'],['cost','Себестоимость'],['expenses','Доп. расходы (не учтённые в перечислении)']];
export function calculate(rows,header,map){
  const monetary=fields.slice(2).filter(([k])=>map[k]>=0), chosen=fields.filter(([k])=>map[k]>=0).map(([k])=>map[k]);
  if(!monetary.length)throw Error('Выберите хотя бы одну денежную колонку.');
  if(new Set(chosen).size!==chosen.length)throw Error('Не назначайте одну колонку нескольким полям.');
  let entries=[],errors=[],totals=Object.fromEntries(monetary.map(([k])=>[k,{sum:0n,count:0}]));
  const paired=map.expected>=0&&map.actual>=0;let diff=0n,pairs=0;const profitEnabled=map.payout>=0&&map.cost>=0&&map.expenses>=0;let profit=0n,profitRows=0;
  for(let i=header;i<rows.length;i++){const r=rows[i];if(!r?.some(x=>String(x??'').trim()))continue;const values={};try{
    for(const [k] of monetary)values[k]=money(r[map[k]]);
    if(!monetary.some(([k])=>values[k]!==null))throw Error('Нет денежных значений');
  }catch(e){errors.push({line:i+1,reason:e.message});continue}
    for(const [k] of monetary){const n=values[k];if(n!==null){totals[k].sum+=n;totals[k].count++}}
    const difference=paired&&values.expected!==null&&values.actual!==null?values.expected-values.actual:null;
    if(difference!==null){diff+=difference;pairs++}
    const net=profitEnabled&&[values.payout,values.cost,values.expenses].every(n=>n!==null)?values.payout-values.cost-values.expenses:null;
    if(net!==null){profit+=net;profitRows++;}
    entries.push({line:i+1,id:map.id>=0?String(r[map.id]??''):'',type:map.type>=0?String(r[map.type]??''):'',values,difference,net});
  }
  if(!entries.length)throw Error('Нет корректных строк для расчёта. Проверьте колонки и формат сумм.');
  return {entries,errors,totals,diff,pairs,monetary,paired,profitEnabled,profit,profitRows};
}
function amount(n){if(n===null||n===undefined)return '';const abs=n<0n?-n:n;return (n<0n?'-':'')+(abs/100n).toString()+','+(abs%100n).toString().padStart(2,'0')}
function parseXML(bytes){const doc=new DOMParser().parseFromString(decoder.decode(bytes),'application/xml');if(doc.getElementsByTagName('parsererror').length||doc.doctype)throw Error('Некорректный XML в XLSX.');return doc}
function descendants(el,name){return Array.from(el.getElementsByTagNameNS('*',name))}
async function unzipXLSX(buffer){
 const a=new Uint8Array(buffer),d=new DataView(buffer);const u16=i=>d.getUint16(i,true),u32=i=>d.getUint32(i,true);let e=-1;
 for(let i=a.length-22;i>=Math.max(0,a.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===a.length){e=i;break}
 if(e<0||u16(e+4)||u16(e+6)||u16(e+8)!==u16(e+10))throw Error('Повреждённый или многотомный XLSX.');
 let count=u16(e+10),pos=u32(e+16),size=u32(e+12),end=pos+size,total=0;const out=new Map();
 if(count>2000||end>e)throw Error('Слишком сложный XLSX.');
 for(let i=0;i<count;i++){
   if(pos+46>end||u32(pos)!==0x02014b50)throw Error('Повреждённый каталог XLSX.');
   const flags=u16(pos+8),method=u16(pos+10),packed=u32(pos+20),raw=u32(pos+24),nl=u16(pos+28),xl=u16(pos+30),cl=u16(pos+32),offset=u32(pos+42);
   if(pos+46+nl+xl+cl>end)throw Error('Повреждённый каталог XLSX.');
   const name=decoder.decode(a.slice(pos+46,pos+46+nl));pos+=46+nl+xl+cl;
   if(!/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(name))continue;
   if(out.has(name)||flags&1||![0,8].includes(method)||raw>MAX_RAW||total+raw>MAX_RAW||offset+30>a.length||u32(offset)!==0x04034b50)throw Error('Неподдерживаемый или слишком большой XLSX.');
   const start=offset+30+u16(offset+26)+u16(offset+28);
   if(start+packed>a.length||start+packed>u32(e+16))throw Error('Повреждённые данные XLSX.');
   const bytes=a.slice(start,start+packed);let data;
   if(method===0)data=bytes;else{
     if(typeof DecompressionStream==='undefined')throw Error('Браузер не поддерживает XLSX. Сохраните документ как CSV.');
     const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let parts=[],n=0;
     try{for(;;){const x=await reader.read();if(x.done)break;n+=x.value.length;if(n>raw||n>MAX_RAW){await reader.cancel();throw Error('Превышен размер распакованного XLSX.')}parts.push(x.value)}}
     finally{reader.releaseLock()}
     data=new Uint8Array(n);let p=0;for(const x of parts){data.set(x,p);p+=x.length}
   }
   if(data.length!==raw)throw Error('Неверный размер листа XLSX.');total+=raw;out.set(name,data);
 }return out;
}
async function readWorkbook(file){
 const zip=await unzipXLSX(await file.arrayBuffer());const wb=zip.get('xl/workbook.xml'),rels=zip.get('xl/_rels/workbook.xml.rels');if(!wb||!rels)throw Error('Не найдено описание книги XLSX.');
 const links=new Map(descendants(parseXML(rels),'Relationship').filter(x=>x.getAttribute('TargetMode')!=='External').map(x=>[x.getAttribute('Id'),x.getAttribute('Target')]));
 const sheets=descendants(parseXML(wb),'sheet').map(x=>{const target=links.get(x.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||x.getAttribute('r:id'));return {name:x.getAttribute('name'),path:target?.startsWith('/')?target.slice(1):'xl/'+target}}).filter(x=>zip.has(x.path));
 const strings=zip.has('xl/sharedStrings.xml')?descendants(parseXML(zip.get('xl/sharedStrings.xml')),'si').map(x=>descendants(x,'t').map(t=>t.textContent).join('')):[];
 if(!sheets.length)throw Error('Не найдено доступных листов XLSX.');
 return {sheets,read(index){const rows=[];const xml=parseXML(zip.get(sheets[index].path));for(const row of descendants(xml,'row')){
   const number=Number(row.getAttribute('r')||rows.length+1);if(!Number.isInteger(number)||number<1||number>MAX_ROWS+200||number<=rows.length)throw Error('Неподдерживаемая нумерация строк XLSX.');
   while(rows.length<number-1)rows.push([]);const cells=[];
   for(const c of descendants(row,'c')){const ref=/^([A-Z]+)\d+$/.exec(c.getAttribute('r')||'');if(!ref)throw Error('Неизвестный адрес ячейки XLSX.');
     let col=0;for(const ch of ref[1])col=col*26+ch.charCodeAt(0)-64;col--;if(col>=MAX_COLS)throw Error('Слишком много колонок (макс. 200).');
     const t=c.getAttribute('t'),value=descendants(c,'v')[0]?.textContent??'';
     if(t==='e'||(descendants(c,'f').length&&!value))cells[col]='[ошибка или формула без результата]';
     else if(t==='s'){const ix=Number(value);if(!/^\d+$/.test(value)||ix>=strings.length)throw Error('Некорректная строка XLSX.');cells[col]=strings[ix]}
     else if(t==='inlineStr')cells[col]=descendants(c,'t').map(x=>x.textContent).join('');
     else cells[col]=value;
   }rows.push(Array.from({length:cells.length},(_,i)=>cells[i]??''));
 }return rows}};
}
const aliases={id:['номер заказа','id заказа','srid','номер отправления','идентификатор заказа','номер заказа покупателя'],type:['тип операции','обоснование для оплаты','вид операции','тип начисления'],gross:['продажи','сумма продажи','выручка'],commission:['комиссия','комиссия маркетплейса','вознаграждение маркетплейса'],logistics:['логистика','стоимость логистики','услуги по доставке товара покупателю'],storage:['хранение'],returns:['возвраты','сумма возврата'],other:['прочие удержания'],payout:['к перечислению продавцу','к перечислению','сумма к перечислению','к перечислению продавцу за реализованный товар'],expected:['ожидалось','ожидаемая сумма'],actual:['фактически','фактическая сумма'],cost:['себестоимость','себестоимость товара'],expenses:['дополнительные расходы (не учтённые в перечислении)','доп. расходы (не учтённые в перечислении)']};
function csvCell(value){let s=String(value??'');if(/^\s*[=+@\-\t\r]/.test(s)&&!/^-?\d+(?:[.,]\d+)?$/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
if(typeof document!=='undefined'){
 const $=id=>document.getElementById(id),platform=location.pathname.includes('/ozon/')?'ozon':'wb';$(platform).setAttribute('aria-current','page');$('heading').textContent='Анализ отчёта '+(platform==='wb'?'Wildberries':'Ozon');
 let rows=[],wb=null,result=null,fileName='',generation=0;
 const show=(msg,bad=false)=>{$('status').textContent=msg;$('status').classList.toggle('danger',bad)};
 const clear=()=>{result=null;$('mapping').hidden=true;$('result').hidden=true;$('fields').replaceChildren();$('totals').replaceChildren();$('tbody').replaceChildren()};
 function mapping(){
   clear();const h=Number($('headerRow').value);if(!Number.isInteger(h)||h<1||h>200||h>=rows.length)throw Error('Выберите строку заголовков перед данными.');
   const header=rows[h-1];if(!header?.some(x=>String(x).trim()))throw Error('Пустая строка заголовков.');
   for(const [key,label] of fields){const l=document.createElement('label');l.textContent=label;const select=document.createElement('select');select.id='field-'+key;select.add(new Option('Не выбрано','-1'));
     header.forEach((v,i)=>{select.add(new Option((i+1)+'. '+String(v||'(без названия)').slice(0,160),String(i)))});
     const matches=header.map((v,i)=>aliases[key].includes(String(v).trim().toLowerCase())?i:-1).filter(x=>x>=0);if(matches.length===1)select.value=String(matches[0]);select.addEventListener('change',()=>{$('result').hidden=true;result=null});l.append(select);$('fields').append(l)}
   $('mapping').hidden=false;show('Прочитано строк: '+rows.length+'. Проверьте соответствие колонок и подтвердите валюту.');
 }
 $('file').addEventListener('change',()=>{generation++;rows=[];wb=null;clear();$('sheet').disabled=true;show('Нажмите «Прочитать файл».')});
 $('paste').addEventListener('input',()=>{generation++;rows=[];wb=null;clear();$('sheet').disabled=true;show('Нажмите «Прочитать таблицу».')});
 $('loadPaste').addEventListener('click',()=>{generation++;clear();rows=[];wb=null;$('sheet').disabled=true;try{const input=$('paste').value;if(!input.trim())throw Error('Вставьте таблицу с заголовками.');if(new TextEncoder().encode(input).length>MAX_BYTES)throw Error('Таблица превышает 10 МБ.');rows=parseCSV(input);fileName='Вставленная таблица';mapping()}catch(e){show(e.message,true)}});
 $('currency').addEventListener('change',()=>{$('result').hidden=true;result=null});
 $('load').addEventListener('click',async()=>{const token=++generation;clear();rows=[];wb=null;$('sheet').disabled=true;
  const file=$('file').files[0];if(!file)return show('Выберите файл.',true);if(file.size>MAX_BYTES)return show('Файл превышает 10 МБ.',true);
  $('load').disabled=true;show('Читаем документ локально…');
  try{const xlsx=/\.xlsx$/i.test(file.name);if(!xlsx&&!/\.(csv|tsv)$/i.test(file.name))throw Error('Поддерживаются CSV, TSV и XLSX.');
    let book=null,data=[];if(xlsx){book=await readWorkbook(file);data=book.read(0)}else{let txt;try{txt=new TextDecoder($('encoding').value,{fatal:true}).decode(await file.arrayBuffer())}catch{throw Error('Кодировка не распознана. Для старых CSV попробуйте Windows-1251.')}data=parseCSV(txt,/\.tsv$/i.test(file.name)?'\t':undefined)}
    if(token!==generation)return;fileName=file.name;rows=data;wb=book;$('sheet').replaceChildren();if(wb){wb.sheets.forEach((s,i)=>$('sheet').add(new Option(s.name,String(i))));$('sheet').disabled=false}else $('sheet').add(new Option('—'));
    mapping();
  }catch(e){if(token===generation)show(e.message,true)}finally{$('load').disabled=false}
 });
 $('sheet').addEventListener('change',()=>{try{rows=wb.read(Number($('sheet').value));mapping()}catch(e){clear();show(e.message,true)}});
 $('headerRow').addEventListener('change',()=>{if(rows.length)try{mapping()}catch(e){clear();show(e.message,true)}});
 $('calculate').addEventListener('click',()=>{try{
   if(!$('currency').value)throw Error('Выберите валюту документа.');
   const map=Object.fromEntries(fields.map(([k])=>[k,Number($('field-'+k).value)]));
   const r=calculate(rows,Number($('headerRow').value),map);result=r;$('totals').replaceChildren();$('tbody').replaceChildren();$('thead').replaceChildren();
   const currency=$('currency').value;
   $('provenance').textContent=fileName+' · '+currency+' · строк рассчитано: '+r.entries.length+' · исключено: '+r.errors.length;
   for(const [k,label] of [...r.monetary,...(r.paired?[['difference','Разница по полным парам']]:[]),...(r.profitEnabled?[['profit','Финансовый результат по полным строкам']]:[])]){
      const metric=document.createElement('div');metric.className='card';const caption=document.createElement('span');caption.className='muted';caption.textContent=label;const value=document.createElement('strong');value.className='metric';value.textContent=k==='profit'?(r.profitRows?amount(r.profit)+' '+currency:'—'):k==='difference'?(r.pairs?amount(r.diff)+' '+currency:'—'):(r.totals[k].count?amount(r.totals[k].sum)+' '+currency:'—');metric.append(caption,value);$('totals').append(metric);
   }
   $('warnings').textContent=(r.errors.length?'Исключены некорректные строки: '+r.errors.slice(0,15).map(x=>x.line+' ('+x.reason+')').join('; ')+(r.errors.length>15?' …':''):'Все выбранные денежные строки прочитаны.')+(r.paired?' Полных пар: '+r.pairs+'.':'')+(r.profitEnabled?' Строк с полными данными для финансового результата: '+r.profitRows+' из '+r.entries.length+'. Сумма относится только к этим строкам.':'');
   const heads=['Строка','ID / заказ','Операция',...r.monetary.map(x=>x[1]),...(r.paired?['Разница']:[]),...(r.profitEnabled?['Финансовый результат']:[])];const tr=document.createElement('tr');heads.forEach(h=>{const th=document.createElement('th');th.textContent=h;tr.append(th)});$('thead').append(tr);
   const getRow=e=>[e.line,e.id,e.type,...r.monetary.map(([k])=>amount(e.values[k])),...(r.paired?[amount(e.difference)]:[]),...(r.profitEnabled?[amount(e.net)]:[])];
   for(const e of r.entries.slice(0,200)){const tr=document.createElement('tr');getRow(e).forEach(v=>{const td=document.createElement('td');td.textContent=v;tr.append(td)});$('tbody').append(tr)}
   result={...r,heads,getRow,currency};$('result').hidden=false;show('Расчёт завершён по вашему документу.');$('result').scrollIntoView({block:'start'});
 }catch(e){result=null;$('result').hidden=true;show(e.message,true)}});
 $('export').addEventListener('click',()=>{if(!result)return;const data='\uFEFF'+[result.heads,...result.entries.map(result.getRow)].map(r=>r.map(csvCell).join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='sellerguard-'+platform+'-'+result.currency+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)});
}