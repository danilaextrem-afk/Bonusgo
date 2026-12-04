#!/usr/bin/env node
/* SELLERGUARD evidence verifier. A hash is an integrity check, NOT a digital signature. */
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
function sha256(bytes){return createHash('sha256').update(bytes).digest('hex')}
export function verifyEvidence(doc,sourceBytes){
 const errors=[];
 if(doc?.format!=='sellerguard-analysis-evidence-v1'||!doc.snapshot||!doc.snapshotSha256)errors.push('Неизвестный формат протокола');
 else if(doc.snapshotSha256!==sha256(JSON.stringify(doc.snapshot)))errors.push('Контрольная сумма протокола НЕ совпадает: данные изменены');
 const sourceHash=doc?.snapshot?.report?.originalFileSha256;
 if(sourceBytes!==undefined){
  if(!sourceHash)errors.push('В протоколе отсутствует хеш исходного файла (вероятно, старый импорт)');
  else if(sha256(sourceBytes)!==sourceHash)errors.push('Хеш исходного файла не совпадает с протоколом');
 }
 return {ok:errors.length===0,errors,sourceVerified:sourceBytes===undefined?null:errors.length===0&&!!sourceHash};
}
if(process.argv[1]&&import.meta.url===new URL(`file://${process.argv[1]}`).href){
 const [evidencePath,sourcePath]=process.argv.slice(2);
 if(!evidencePath){console.error('Использование: node scripts/verify-evidence.mjs evidence.json [оригинальный.csv|xlsx]');process.exitCode=2}
 else try{
  const doc=JSON.parse(await readFile(evidencePath,'utf8'));
  const source=sourcePath?await readFile(sourcePath):undefined;
  const result=verifyEvidence(doc,source);
  if(result.ok){console.log('OK: целостность протокола подтверждена. '+(sourcePath?'Исходный файл совпадает по SHA-256.':'Исходный файл НЕ проверялся.'));
   console.log('Внимание: контрольные суммы не подтверждают правомерность удержаний и не являются цифровой подписью.')}
  else{for(const error of result.errors)console.error('ОШИБКА:',error);process.exitCode=1}
 }catch(e){console.error('Не удалось проверить протокол:',e.message);process.exitCode=2}
}
