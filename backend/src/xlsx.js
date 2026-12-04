/** Dependency-free XLSX OOXML reader/writer. Supports standard unencrypted .xlsx. */
import {inflateRawSync,deflateRawSync} from 'node:zlib';
const MAX_UNZIPPED=42*1024*1024,MAX_FILES=120;
const xmlText=s=>String(s).replace(/&(?:amp|lt|gt|quot|apos|#x([0-9A-Fa-f]+)|#([0-9]+));/g,(m,h,d)=>({ '&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[m]??(h?String.fromCodePoint(parseInt(h,16)):d?String.fromCodePoint(parseInt(d,10)):m)));
const escXML=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const u16=(b,i)=>b.readUInt16LE(i),u32=(b,i)=>b.readUInt32LE(i);
export function readZip(buffer){
 if(!Buffer.isBuffer(buffer)||buffer.length<22||buffer.length>20_000_000)throw Error('Некорректный или слишком большой XLSX');
 let end=-1;for(let i=buffer.length-22;i>=Math.max(0,buffer.length-65557);i--)if(u32(buffer,i)===0x06054b50){end=i;break}
 if(end<0)throw Error('XLSX: не найден ZIP-каталог');
 const count=u16(buffer,end+10),offset=u32(buffer,end+16);if(count>MAX_FILES)throw Error('Слишком много файлов в XLSX');
 let p=offset,total=0;const out=new Map();
 for(let i=0;i<count;i++){
  if(p+46>buffer.length||u32(buffer,p)!==0x02014b50)throw Error('Повреждён ZIP-каталог');
  const flags=u16(buffer,p+8);if(flags&1)throw Error('Зашифрованный XLSX не поддерживается');
  const method=u16(buffer,p+10),comp=u32(buffer,p+20),uncomp=u32(buffer,p+24),nameLen=u16(buffer,p+28),extra=u16(buffer,p+30),comment=u16(buffer,p+32),local=u32(buffer,p+42);
  if(p+46+nameLen+extra+comment>buffer.length)throw Error('Повреждён XLSX: неверная запись ZIP');
  const name=buffer.subarray(p+46,p+46+nameLen).toString('utf8');p+=46+nameLen+extra+comment;
  if(out.has(name))throw Error('XLSX содержит повторяющиеся элементы ZIP');
  if(name.includes('..')||name.startsWith('/')||uncomp>MAX_UNZIPPED||total+uncomp>MAX_UNZIPPED)throw Error('Небезопасный XLSX: превышен размер распаковки');
  if(method!==0&&method!==8)throw Error('Неподдерживаемый метод сжатия XLSX');
  if(local+30>buffer.length||u32(buffer,local)!==0x04034b50)throw Error('Повреждён XLSX');
  const dataPos=local+30+u16(buffer,local+26)+u16(buffer,local+28);
  if(dataPos+comp>buffer.length)throw Error('Повреждён XLSX');
  if(name.startsWith('xl/')||name==='[Content_Types].xml'){
   const bytes=buffer.subarray(dataPos,dataPos+comp);const inflated=method===8?inflateRawSync(bytes,{maxOutputLength:Math.min(uncomp+1,MAX_UNZIPPED)}):bytes;
   if(inflated.length!==uncomp)throw Error('XLSX: не совпадает размер данных');
   if(crc32(inflated)!==u32(buffer,p-(46+nameLen+extra+comment)+16))throw Error('XLSX: повреждён элемент ZIP (CRC)');
   out.set(name,inflated.toString('utf8'));total+=uncomp;
  }
 }
 return out;
}
const attrs=x=>Object.fromEntries([...x.matchAll(/([\w:.-]+)="([^"]*)"/g)].map(m=>[m[1],xmlText(m[2])]));
const colIndex=letters=>{let n=0;for(const c of letters.toUpperCase())n=n*26+c.charCodeAt(0)-64;return n-1};
const colName=index=>{let s='';for(let n=index+1;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
function rowsFromXML(xml,shared){
 const rows=[];let rowCount=0,lastPhysicalRow=0;
 for(const rm of xml.matchAll(/<row\b([^>]*?)>([\s\S]*?)<\/row>/g)){
  if(++rowCount>100_000)throw Error('XLSX: слишком много строк');
  const rowAttributes=attrs(rm[1]);
  const physicalRow=rowAttributes.r===undefined?lastPhysicalRow+1:Number(rowAttributes.r);
  if(!Number.isSafeInteger(physicalRow)||physicalRow<=lastPhysicalRow||physicalRow>1_048_576)throw Error('XLSX: некорректная последовательность номеров строк');
  lastPhysicalRow=physicalRow;
  const values=[],usedColumns=new Set();let maxCol=-1;
  for(const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/\>|>([\s\S]*?)<\/c>)/g)){
   const a=attrs(cm[1]),inner=cm[2]||'',ref=String(a.r||'').match(/^([A-Z]+)([0-9]+)$/i);
   if(a.r&&!ref)throw Error('XLSX: некорректная ссылка на ячейку');
   if(ref&&Number(ref[2])!==physicalRow)throw Error('XLSX: номер ячейки не соответствует строке');
   if(/<f(?:\s|>|\/)/.test(inner))throw Error('XLSX содержит формулы: замените их вычисленными значениями перед импортом');
   if(a.t==='e')throw Error('XLSX содержит ячейки с ошибками Excel: исправьте формулы перед импортом');
   const col=ref?colIndex(ref[1]):maxCol+1;
   if(col<0||col>=400)throw Error('XLSX: слишком много колонок');
   if(usedColumns.has(col))throw Error('XLSX: повторная ячейка в одной строке');
   usedColumns.add(col);maxCol=Math.max(maxCol,col);
   const v=inner.match(/<v>([\s\S]*?)<\/v>/)?.[1],inline=inner.match(/<is>([\s\S]*?)<\/is>/)?.[1];
   let val=v===undefined?'':xmlText(v);
   if(a.t==='s'){
    const index=Number(v);
    if(!Number.isSafeInteger(index)||index<0||index>=shared.length)throw Error('XLSX: неверная ссылка на общую строку');
    val=shared[index];
   }else if(a.t==='inlineStr'&&inline)val=[...inline.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x=>xmlText(x[1])).join('');
   else if(a.t==='b')val=v==='1'?'TRUE':'FALSE';
   values[col]=val;
  }
  // Sparse OOXML rows must have EXPLICIT empty cells. Array.map() on a sparse
  // array skips holes, which previously let malformed header tables pass.
  const cells=Array.from({length:maxCol+1},(_,i)=>values[i]??'');
  if(cells.some(x=>String(x??'').trim()))rows.push({line:physicalRow,cells});
 }
 return rows;
}
export function parseXLSX(buffer){
 const entries=readZip(buffer);const sharedXML=entries.get('xl/sharedStrings.xml')||'';const shared=[...sharedXML.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(m=>[...m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x=>xmlText(x[1])).join(''));
 const workbook=entries.get('xl/workbook.xml')||'';const sheets=[...workbook.matchAll(/<sheet\b([^>]*?)\/?\>/g)].map(m=>attrs(m[1]));
 const rels=Object.fromEntries([...(entries.get('xl/_rels/workbook.xml.rels')||'').matchAll(/<Relationship\b([^>]*?)\/?\>/g)].map(m=>{const a=attrs(m[1]);return [a.Id,a.Target]}));
 const candidates=[];
 for(let i=0;i<sheets.length;i++){
  const sheet=sheets[i];let target=rels[sheet['r:id']]||`worksheets/sheet${i+1}.xml`;
  if(target.startsWith('/'))target=target.replace(/^\//,'');else if(!target.startsWith('xl/'))target='xl/'+target;
  const xml=entries.get(target);if(!xml)continue;const rows=rowsFromXML(xml,shared);if(rows.length<2)continue;
  const headIndex=rows.findIndex(row=>row.cells.filter(x=>String(x).trim()).length>=2);if(headIndex<0)continue;
  const headers=rows[headIndex].cells.map(x=>String(x??'').trim());
  if(headers.some(h=>!h||h.length>180))throw Error('В XLSX есть пустые или слишком длинные заголовки');
  if(new Set(headers.map(h=>h.toLocaleLowerCase('ru'))).size!==headers.length)throw Error('В XLSX есть повторяющиеся заголовки');
  const data=rows.slice(headIndex+1).map(({line,cells})=>({line,cells}));
  candidates.push({sheet:sheet.name||`Лист ${i+1}`,headers,rows:data});
 }
 if(!candidates.length)throw Error('В XLSX не найдена таблица с данными');return candidates;
}
const crcTable=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;crcTable[n]=c>>>0}
const crc32=b=>{let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0};
export function zipWrite(files){let offset=0;const local=[],central=[];for(const [filename,content] of files){const name=Buffer.from(filename),raw=Buffer.isBuffer(content)?content:Buffer.from(content),compressed=deflateRawSync(raw,{level:6}),crc=crc32(raw);const lh=Buffer.alloc(30);lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);lh.writeUInt16LE(8,8);lh.writeUInt32LE(crc,14);lh.writeUInt32LE(compressed.length,18);lh.writeUInt32LE(raw.length,22);lh.writeUInt16LE(name.length,26);local.push(lh,name,compressed);const ch=Buffer.alloc(46);ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(20,4);ch.writeUInt16LE(20,6);ch.writeUInt16LE(8,10);ch.writeUInt32LE(crc,16);ch.writeUInt32LE(compressed.length,20);ch.writeUInt32LE(raw.length,24);ch.writeUInt16LE(name.length,28);ch.writeUInt32LE(offset,42);central.push(ch,name);offset+=lh.length+name.length+compressed.length;}const dir=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...local,dir,end])}
export function exportXLSX(headers,rows){const serial=arr=>arr.map((row,i)=>`<row r="${i+1}">${row.map((v,j)=>{const ref=colName(j)+(i+1);if(typeof v==='number'&&Number.isFinite(v))return `<c r="${ref}"><v>${v}</v></c>`;let value=String(v??'');if(/^[=+@\-\t\r]/.test(value))value="'"+value;return `<c r="${ref}" t="inlineStr"><is><t>${escXML(value.slice(0,32000))}</t></is></c>`}).join('')}</row>`).join('');const xml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${serial([headers,...rows])}</sheetData></worksheet>`;return zipWrite([
 ['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
 ['_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
 ['xl/workbook.xml','<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="SELLERGUARD" sheetId="1" r:id="rId1"/></sheets></workbook>'],
 ['xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
 ['xl/worksheets/sheet1.xml',xml]
]);}
