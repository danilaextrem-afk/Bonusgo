/** Strict delimited text parser and decimal-safe money conversion. */
export function parseCSV(input,delimiter){
 if(typeof input!=='string')throw Error('CSV должен быть текстом');
 if(input.includes('\0'))throw Error('CSV содержит NUL: данные повреждены или имеют неверную кодировку');
 const text=input.replace(/^\uFEFF/,'');if(text.length>15_000_000)throw Error('Слишком большой CSV');
 if(!delimiter){
  // Count candidate separators outside quotes across several logical records.
  const sample=text.slice(0,10000),lines=[];let counts={';':0,',':0,'\t':0},quoted=false;
  for(let i=0;i<sample.length;i++){
   const ch=sample[i];if(ch==='\"'){if(quoted&&sample[i+1]==='\"')i++;else quoted=!quoted;continue}
   if(!quoted&&ch in counts){counts[ch]++;continue}
   if(!quoted&&(ch==='\r'||ch==='\n')){
    if(Object.values(counts).some(Boolean))lines.push(counts);
    counts={';':0,',':0,'\t':0};if(ch==='\r'&&sample[i+1]==='\n')i++;
    if(lines.length>=5)break;
   }
  }
  if(Object.values(counts).some(Boolean)&&lines.length<5)lines.push(counts);
  const score=d=>{const first=lines[0]?.[d]||0;if(!first)return -1;
   const same=lines.filter(row=>row[d]===first).length;
   return same*100+first*2-lines.filter(row=>row[d]!==first).length*200;
  };
  delimiter=[';',',','\t'].sort((a,b)=>score(b)-score(a))[0];
 }
 const rows=[];let row=[],field='',quoted=false,line=1,rowStart=1;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){
   if(c==='"'&&text[i+1]==='"'){field+='"';i++}
   else if(c==='"'){quoted=false}
   else {field+=c;if(c==='\n'||(c==='\r'&&text[i+1]!=='\n'))line++}
  }
  else if(c==='"'&&field.trim()===''){quoted=true}
  else if(c===delimiter){row.push(field);field=''}
  else if(c==='\n'||c==='\r'){
   if(c==='\r'&&text[i+1]==='\n')i++;
   row.push(field);if(row.some(x=>x.trim()))rows.push({line:rowStart,cells:row});row=[];field='';line++;rowStart=line;
   if(rows.length>100_001)throw Error('Максимум 100 000 строк');
  }else field+=c;
  if(field.length>150_000)throw Error('Слишком длинное значение в CSV');
 }
 if(quoted)throw Error('Незакрытая кавычка в CSV');
 row.push(field);if(row.some(x=>x.trim()))rows.push({line:rowStart,cells:row});
 if(rows.length<2)throw Error('Нужны заголовок и хотя бы одна строка');
 const headers=rows.shift().cells.map(x=>x.trim());
 if(headers.length>400)throw Error('Слишком много колонок');
 if(headers.some(x=>x.length>180))throw Error('Слишком длинный заголовок');
 if(headers.some(x=>!x))throw Error('Пустые названия столбцов: исправьте файл');
 if(new Set(headers.map(x=>x.toLocaleLowerCase('ru'))).size!==headers.length)throw Error('Одинаковые названия столбцов: переименуйте их перед импортом');
 return {headers,rows};
}
/** Decode CSV without replacing malformed UTF-8 bytes or silently deleting control characters.
 * Explicit encoding selection is available for legacy exports and damaged files.
 */
export function decodeCSVWithMeta(buffer,{encoding='auto'}={}){
 if(!Buffer.isBuffer(buffer))throw Error('Ожидается содержимое CSV в байтах');
 if(!['auto','utf-8','utf-16le','windows-1251'].includes(encoding))throw Error('Неизвестная кодировка CSV');
 const hasUtf16Bom=buffer.length>=2&&buffer[0]===0xff&&buffer[1]===0xfe;
 if(buffer.length>=2&&buffer[0]===0xfe&&buffer[1]===0xff)throw Error('UTF-16BE не поддерживается: пересохраните CSV как UTF-8');
 const use=encoding==='auto'?(hasUtf16Bom?'utf-16le':'utf-8'):encoding;
 let text,used=use;
 try{
  text=new TextDecoder(use,{fatal:true}).decode(buffer.subarray(hasUtf16Bom&&use==='utf-16le'?2:0));
 }catch(e){
  if(encoding!=='auto'||use!=='utf-8')throw Error(`Некорректная последовательность байтов (${use}): укажите верную кодировку CSV`);
  used='windows-1251';
  try{text=new TextDecoder(used,{fatal:true}).decode(buffer)}catch{throw Error('CSV не удаётся декодировать: укажите кодировку файла вручную')}
 }
 if(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(text))throw Error('CSV содержит запрещённые управляющие символы: проверьте кодировку/файл');
 return {text,encoding:used,warning:used==='windows-1251'?'CSV распознан как Windows-1251: проверьте названия колонок и значения до сохранения':null};
}
export const decodeCSV=(buffer,options)=>decodeCSVWithMeta(buffer,options).text;
/** Decimal parser with currency provenance. A token is allowed at ONE boundary only.
 * A monetary value containing two currencies or an embedded currency is rejected.
 */
export function parseMoneyValue(value){
 let raw=String(value??'').trim().replace(/[\s\u00a0\u202f]/g,'');
 if(!raw)return null;
 const token=/^(RUB|BYN|BR|₽)/i,tail=/(RUB|BYN|BR|₽)$/i;
 let detectedCurrency=null;
 const prefix=raw.match(token);
 if(prefix){detectedCurrency=prefix[1].toUpperCase()==='RUB'||prefix[1]==='₽'?'RUB':'BYN';raw=raw.slice(prefix[0].length)}
 const suffix=raw.match(tail);
 if(suffix){
  if(detectedCurrency)return null;
  detectedCurrency=suffix[1].toUpperCase()==='RUB'||suffix[1]==='₽'?'RUB':'BYN';raw=raw.slice(0,-suffix[0].length);
 }
 let negative=false;
 if(raw.startsWith('(')&&raw.endsWith(')')){negative=true;raw=raw.slice(1,-1)}
 if(raw.startsWith('-')){negative=!negative;raw=raw.slice(1)}
 else if(raw.startsWith('+'))raw=raw.slice(1);
 if(!/^[0-9.,]+$/.test(raw))return null;
 const dot=raw.lastIndexOf('.'),comma=raw.lastIndexOf(','),point=Math.max(dot,comma);
 let integral=raw,decimal='';
 if(point>=0){
   const right=raw.slice(point+1),left=raw.slice(0,point);
   if(!right||right.length>2)return null;
   if(/[.,]/.test(right))return null;
   integral=left;decimal=right;
 }
 if(!/^[0-9]+$/.test(integral)){
   const parts=integral.split(/[.,]/);
   if(parts.length<2||parts[0].length<1||parts[0].length>3||parts.slice(1).some(x=>x.length!==3)||parts.some(x=>!/^[0-9]+$/.test(x)))return null;
   integral=parts.join('');
 }
 const cents=Number(integral)*100+Number(decimal.padEnd(2,'0'));
 if(!Number.isSafeInteger(cents))return null;
 return {cents:negative?-cents:cents,currency:detectedCurrency};
}
export const toCents=value=>parseMoneyValue(value)?.cents??null;
export function money(value){const cents=toCents(value);return cents===null?NaN:cents/100}
export function csvEscape(v){if(typeof v==='number'&&Number.isFinite(v))return String(v);let s=String(v??'');if(/^[=+@\-\t\r\n]/.test(s))s="'"+s;return /[;"\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
