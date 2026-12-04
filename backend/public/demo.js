/* Public SELLERGUARD demo: all figures come from the server's synthetic fixtures.
 * No user files are read and no demo data are stored in the account database. */
const $=s=>document.querySelector(s);
const $$=s=>Array.from(document.querySelectorAll(s));
const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const fmt=(v,dec=2)=>v==null?'—':new Intl.NumberFormat('ru-RU',{minimumFractionDigits:dec,maximumFractionDigits:dec}).format(v);
const rub=v=>v==null?'—':fmt(v)+' ₽';
const kopek=v=>v==null?'—':rub(v/100);
const names={sale:'Продажа',return:'Возврат',storage:'Хранение',penalty:'Штраф',logistics:'Логистика',adjustment:'Корректировка',other:'Другое',unknown:'Другое'};
const labels={matched:'Совпадает',different:'Разница',possible_partial:'Частичная выплата?',marketplace_only:'Только в реестре',bank_only:'Только в банке',ambiguous:'Неоднозначно'};
let operations=null,payoutExact=null,payoutGrouped=null,currentTab='overview',mode='exact',filter='all',search='',expanded=null;
function stat(title,value,subtitle,icon='↗',highlight=false){return `<article class="statCell${highlight?' primaryStat':''}"><div class="statTop"><span>${esc(title)}</span><span class="statIcon">${esc(icon)}</span></div><strong>${esc(value)}</strong><span class="statDesc">${esc(subtitle)}</span></article>`}
function toast(text){const box=$('#toast');box.textContent=text;box.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>box.hidden=true,3500)}
async function readDemo(url){const fixture=globalThis.SELLERGUARD_OFFLINE_FIXTURES?.[url];if(fixture)return structuredClone(fixture);const r=await fetch(url,{cache:'no-store'});const data=await r.json();if(!r.ok||!data.synthetic)throw Error(data.error||'Демо-расчёт не получен');return data}
function go(panel){currentTab=panel;$$('[data-panel]').forEach(b=>b.classList.toggle('active',b.dataset.panel===panel));$$('.screen').forEach(p=>p.hidden=p.id!==panel+'Panel');const title={overview:['Финансы под <span>контролем.</span>','Прозрачный разбор отчётов. Никаких выдуманных долгов — только проверяемые операции и арифметика.','ОБЗОР'],review:['Каждая строка <span>на виду.</span>','Фильтруйте операции, раскрывайте причины проверки и скачивайте исходный пример.','ОПЕРАЦИИ'],payouts:['Сверяйте <span>поступления.</span>','Сравнение реестра и банка по точным ID или подтверждённой расчётной группе.','ВЫПЛАТЫ']}[panel];$('#pageTitle').innerHTML=title[0];$('#pageSubtitle').textContent=title[1];$('#breadActive').textContent=title[2];if(panel==='review')renderRows();if(panel==='payouts')renderPayouts();window.scrollTo({top:0,behavior:'instant'})}
$$('[data-panel]').forEach(button=>button.addEventListener('click',()=>go(button.dataset.panel)));
$$('[data-goto]').forEach(button=>button.addEventListener('click',()=>go(button.dataset.goto)));
$('#closeNotice').addEventListener('click',()=>{$('.noticeLine').hidden=true});
function renderOverview(){if(!operations)return;const {entries,summary}=operations;$('#overviewMetrics').innerHTML=[
 stat('ВЫРУЧКА В ОТЧЁТЕ',rub(summary.gross),'Сумма поля «Продажи»','↗',true),
 stat('К ПЕРЕЧИСЛЕНИЮ',rub(summary.payout),'По строкам исходного отчёта','⇢'),
 stat('КОМИССИИ',rub(summary.commission),'Значения из исходных строк','⌁'),
 stat('НА ПРОВЕРКУ',String(summary.flagged),'Сигналы, не подтверждённый долг','!',false)
].join('');
const sales=entries.filter(e=>e.category==='sale'&&e.gross>0),max=Math.max(1,...sales.map(e=>e.gross));
$('#salesChart').innerHTML=sales.map(row=>{const h=Math.max(5,Math.round(row.gross/max*100));return `<div class="bar" style="height:${h}%" tabindex="0" title="${esc(row.id)}: ${esc(kopek(row.gross))}" role="img" aria-label="${esc(row.id)}: ${esc(kopek(row.gross))}"></div>`}).join('');
const flagged=entries.filter(row=>row.status==='review');$('#signals').classList.add('signals');$('#signals').innerHTML=flagged.slice(0,3).map(row=>`<div class="signal"><div class="signalFlag">!</div><div><b>${esc(row.id)} · ${esc(names[row.category]||'Операция')}</b><p>${esc(row.reasons.join('; ')||'Требуется уточнение')}</p></div></div>`).join('')||'<p class="placeholder">Нет автоматических сигналов. Проверьте документы вручную.</p>';
$('#allCount').textContent=String(entries.length);$('#flagCount').textContent=String(flagged.length);
}
function filteredRows(){if(!operations)return[];return operations.entries.filter(row=>(filter==='all'||filter==='review'&&row.status==='review'||filter==='sale'&&row.category==='sale')&&String(row.id).toLowerCase().includes(search))}
function renderRows(){if(!operations)return;const rows=filteredRows();$('#operationRows').innerHTML=rows.length?rows.map(row=>{
 const isOpen=expanded===row.line;const status=row.status==='review'?'Проверить':row.status==='unverified'?'Не подтверждено':'Сверено';
 return `<tr class="clickable${isOpen?' expanded':''}" data-line="${row.line}" tabindex="0" aria-expanded="${isOpen}"><td>${esc(row.id)}<span class="rowDate">${esc(row.date||'Без даты')}</span>${isOpen?`<span class="detail">${esc(row.reasons.join('; ')||'Автоматические сигналы отсутствуют. Данные требуют проверки по первичным документам.')}</span>`:''}</td><td>${esc(names[row.category]||'Другое')}</td><td>${esc(kopek(row.gross))}</td><td>${esc(kopek(row.commission))}</td><td>${esc(kopek(row.payout))}</td><td><span class="status ${row.status==='review'?'review':'unverified'}">${status}</span></td></tr>`}).join(''):'<tr><td colspan="6">Операций по заданному фильтру нет.</td></tr>';
$('#tableCount').textContent=`Показано ${rows.length} из ${operations.entries.length} операций`;
$$('[data-line]').forEach(row=>{const toggle=()=>{expanded=expanded===Number(row.dataset.line)?null:Number(row.dataset.line);renderRows()};row.addEventListener('click',toggle);row.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}})});
}
$$('[data-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;$$('[data-filter]').forEach(x=>x.classList.toggle('selected',x===b));renderRows()}));
$('#rowSearch').addEventListener('input',e=>{search=e.target.value.trim().toLowerCase();renderRows()});
function selectedPayout(){return mode==='grouped'?payoutGrouped:payoutExact}
function renderPayouts(){const data=selectedPayout();if(!data)return;const s=data.summary;$('#payoutLabel').textContent=mode==='grouped'?'Сопоставление по ID расчётной пачки':'Сопоставление по точному ID перевода';$('#payoutMetrics').innerHTML=[
 stat('СОВПАЛО',String(s.matched),'Однозначные пары','✓',true),
 stat('С РАЗНИЦЕЙ',String(s.different),'Требуют документальной проверки','!'),
 stat('НЕОДНОЗНАЧНО',String(s.ambiguous),'Исключены из итога','⌁'),
 stat('РАЗНИЦА ПАР',rub(s.differenceMatched),'Только для сопоставленных ID','⇄')
 ].join('');$('#payoutRows').innerHTML=data.results.map(row=>`<tr class="clickable" tabindex="0" data-payout-id="${esc(row.id)}"><td>${esc(row.id)}<span class="rowDate">Реестр: ${row.marketplaceLines.join(',')||'—'} · Банк: ${row.bankLines.join(',')||'—'}</span></td><td>${esc(kopek(row.marketplaceAmount))}</td><td>${esc(kopek(row.bankAmount))}</td><td>${esc(kopek(row.difference))}</td><td><span class="status ${esc(row.status)}">${esc(labels[row.status]||row.status)}</span><span class="detail" hidden>${esc(row.reason)}</span></td></tr>`).join('');
$$('[data-payout-id]').forEach(row=>{const toggle=()=>{const text=row.querySelector('.detail');text.hidden=!text.hidden;row.classList.toggle('expanded',!text.hidden)};row.addEventListener('click',toggle);row.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}})});
$('#payoutFoot').textContent=mode==='grouped'?`Сопоставлено групп: ${s.grouped} · Возможно частичных: ${s.possiblePartial}`:`Сопоставлено без дублей: ${s.matched+s.different}`;
}
$$('[data-mode]').forEach(b=>b.addEventListener('click',()=>{mode=b.dataset.mode;$$('[data-mode]').forEach(x=>x.classList.toggle('selected',x===b));renderPayouts()}));
function download(text,file,mime){const blob=new Blob([text],{type:mime});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=file;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('#downloadReport').addEventListener('click',()=>{const current=currentTab==='payouts'?selectedPayout():operations;if(!current)return toast('Демо-данные ещё загружаются');download(JSON.stringify({synthetic:true,exportedAt:new Date().toISOString(),product:'SELLERGUARD 1.6 demo',data:current},null,2),'sellerguard-demo-audit.json','application/json;charset=utf-8');toast('Протокол сохранён')});
function csvCell(value){const text=String(value??'');const safe=/^[=+@\-\t\r]/.test(text)?'\''+text:text;return '"'+safe.replaceAll('"','""')+'"'}
$('#exportPayoutCsv').addEventListener('click',()=>{const data=selectedPayout();if(!data)return toast('Демо ещё загружается');const rows=[['ID','Статус','Реестр, руб','Банк, руб','Разница, руб','Причина'],...data.results.map(r=>[r.id,labels[r.status]||r.status,r.marketplaceAmount==null?'':r.marketplaceAmount/100,r.bankAmount==null?'':r.bankAmount/100,r.difference==null?'':r.difference/100,r.reason])];download('\ufeff'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n'),'sellerguard-demo-payouts.csv','text/csv;charset=utf-8');toast('CSV сохранён')});
async function init(){try{const [op,exact,grouped]=await Promise.all([readDemo('/api/demo/operations'),readDemo('/api/demo/payouts'),readDemo('/api/demo/grouped')]);operations=op;payoutExact=exact;payoutGrouped=grouped;renderOverview();renderRows();renderPayouts();$('#healthLabel').textContent='Движок работает';$('.sensorDot').classList.add('good');if(location.hash==='#review'||location.hash==='#payouts')go(location.hash.slice(1));}catch(error){$('#overviewMetrics').innerHTML='<div class="statCell">Не удалось получить расчёты с сервера. Проверьте запуск приложения Node.js.</div>';$('#operationRows').innerHTML='<tr><td colspan="6">Нет соединения с сервером.</td></tr>';$('#payoutRows').innerHTML='<tr><td colspan="5">Нет соединения с сервером.</td></tr>';$('#healthLabel').textContent='Нет соединения';$('.sensorDot').classList.add('bad');toast(error.message)}}
init();
