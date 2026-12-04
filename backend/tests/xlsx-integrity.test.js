import test from 'node:test';
import assert from 'node:assert/strict';
import {parseXLSX,exportXLSX,zipWrite} from '../src/xlsx.js';
import {reconcileTable} from '../src/reconcile.js';

function workbook(sheet){
 return zipWrite([
  ['[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'],
  ['xl/workbook.xml','<workbook><sheets><sheet name="Отчёт" sheetId="1" r:id="rId1"/></sheets></workbook>'],
  ['xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
  ['xl/worksheets/sheet1.xml',`<worksheet><sheetData>${sheet}</sheetData></worksheet>`],
 ]);
}
const cell=(ref,value)=>`<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`;
const header=`<row r="3">${cell('A3','ID')}${cell('B3','Ожидалось')}${cell('C3','Фактически получено')}</row>`;

test('XLSX physical line numbers survive skipped rows; sparse data does not shift money columns',()=>{
 const original=workbook(`${header}<row r="12">${cell('A12','T-1')}${cell('C12','42,50')}</row><row r="18">${cell('A18','T-2')}${cell('B18','100')}${cell('C18','90')}</row>`);
 const parsed=parseXLSX(original)[0];
 assert.deepEqual(parsed.headers,['ID','Ожидалось','Фактически получено']);
 assert.deepEqual(parsed.rows.map(r=>r.line),[12,18]);
 assert.deepEqual(parsed.rows[0].cells,['T-1','','42,50']);
 const analysis=reconcileTable(parsed,{platform:'ozon',mode:'ledger',currency:'RUB',mapping:{id:'ID',expected:'Ожидалось',actual:'Фактически получено'}});
 assert.equal(analysis.summary.incompleteRows,1);
 assert.equal(analysis.summary.expected,100);
 assert.equal(analysis.summary.actual,90);
 assert.equal(analysis.summary.difference,10);
 assert.ok(analysis.issues.some(x=>x.line===12));
});

test('XLSX rejects sparse header with missing middle cell instead of silently shifting mapping',()=>{
 const bad=workbook(`<row r="1">${cell('A1','ID')}${cell('C1','Факт')}</row><row r="2">${cell('A2','T-1')}${cell('C2','10')}</row>`);
 assert.throws(()=>parseXLSX(bad),/пустые.*заголовки/i);
});

test('XLSX rejects duplicate coordinates, descending row references and mismatched cell references',()=>{
 assert.throws(()=>parseXLSX(workbook(`${header}<row r="4">${cell('A4','1')}${cell('A4','2')}</row>`)),/повторная ячейка/i);
 assert.throws(()=>parseXLSX(workbook(`${header}<row r="2">${cell('A2','1')}</row>`)),/последовательность/i);
 assert.throws(()=>parseXLSX(workbook(`${header}<row r="5">${cell('B6','1')}</row>`)),/не соответствует строке/i);
});

test('XLSX rejects Excel error cells and unknown shared-string indexes rather than treating them as zero',()=>{
 assert.throws(()=>parseXLSX(workbook(`${header}<row r="4"><c r="B4" t="e"><v>#REF!</v></c>${cell('A4','1')}</row>`)),/ошибками Excel/i);
 assert.throws(()=>parseXLSX(workbook(`${header}<row r="4"><c r="A4" t="s"><v>999</v></c></row>`)),/общую строку/i);
});

test('exported standard XLSX remains importable',()=>{
 const xlsx=exportXLSX(['ID','Ожидалось','Фактически получено'],[['Z-1',123.45,120]]);
 const parsed=parseXLSX(xlsx)[0];
 assert.equal(parsed.rows[0].line,2);
 assert.deepEqual(parsed.rows[0].cells,['Z-1','123.45','120']);
});
