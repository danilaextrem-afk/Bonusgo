/* SELLERGUARD workspace. All financial calculations happen on the server. */
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const CATEGORIES = {sale:'Продажа',return:'Возврат',storage:'Хранение',penalty:'Штраф',logistics:'Логистика',adjustment:'Корректировка',other:'Другая',unknown:'Не определено'};
const FIELD_NAMES = {id:'Номер / идентификатор',date:'Дата',type:'Тип операции',gross:'Продажи / реализация',commission:'Комиссия',logistics:'Логистика',storage:'Хранение',penalties:'Штраф',returns:'Возвраты',other:'Другие начисления',payout:'К перечислению',expected:'Ожидаемая сумма',actual:'Фактическая сумма',currency:'Валюта в файле (необязательно)'};
const FILE_LIMIT = 5_000_000;
let account = null, organization = null, view = 'overview', report = null, upload = null, preview = null, isRegister = false;
const currencySymbol = currency => currency === 'BYN' ? 'Br' : '₽';
const amount = (number, currency='RUB') => number === null || number === undefined ? '—' : `${new Intl.NumberFormat('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2}).format(number)} ${currencySymbol(currency)}`;
const amountCents = (cents,currency) => cents == null ? '—' : amount(cents/100,currency);
const showError = (id,error) => {const element=$(id);if(element) element.textContent=error?.message || String(error);};
async function api(url,options={}){
  const response = await fetch(url,{credentials:'same-origin',...options,headers:{'content-type':'application/json',...(options.headers||{})}});
  const payload = await response.json().catch(()=>({error:'Некорректный ответ сервера'}));
  if(!response.ok)throw new Error(payload.error||`Ошибка ${response.status}`);
  return payload;
}
function toast(text){const el=$('#toast');el.textContent=text;el.hidden=false;setTimeout(()=>el.hidden=true,4000);}
function showScreen(workspace){$('#landing').hidden=workspace;$('#appScreen').hidden=!workspace;$('.footer').hidden=workspace;window.scrollTo(0,0);}
function authDialog(open){$('#authOverlay').hidden=!open;$('#authError').textContent='';}
function setAuthMode(register){isRegister=register;$('#authTitle').textContent=register?'Создать аккаунт':'Войти в кабинет';$('#authSubmit').textContent=register?'Зарегистрироваться ↗':'Войти ↗';$('#authToggle').textContent=register?'Уже есть аккаунт? Войти':'Нет аккаунта? Зарегистрироваться';$('#authForm [name=password]').setAttribute('minlength','12');}
$('#openAuth').onclick=()=>authDialog(true);
$('#start').onclick=()=>authDialog(true);
$$('[data-start]').forEach(button=>button.onclick=()=>authDialog(true));
$('#closeAuth').onclick=()=>authDialog(false);
$('#authToggle').onclick=()=>setAuthMode(!isRegister);
$('#authOverlay').addEventListener('click', e=>{if(e.target===$('#authOverlay'))authDialog(false)});
$('#authForm').onsubmit=async event=>{
  event.preventDefault();showError('#authError','');const fields=new FormData(event.target),data={email:fields.get('email'),password:fields.get('password')};
  try {
    if(isRegister){await api('/api/auth/register',{method:'POST',body:JSON.stringify(data)});setAuthMode(false);toast('Аккаунт создан. Теперь войдите.');}
    else {await api('/api/auth/login',{method:'POST',body:JSON.stringify(data)});authDialog(false);event.target.reset();await loadAccount();}
  }catch(error){showError('#authError',error)}
};
$('#logout').onclick=async()=>{try{await api('/api/auth/logout',{method:'POST'});account=null;organization=null;showScreen(false);history.replaceState(null,'','/');toast('Вы вышли.')}catch(error){toast(error.message)}};
$('#newReport').onclick=()=>switchView('import');
$('#orgSelect').onchange=event=>{organization=account.organizations.find(item=>item.id===event.target.value);switchView('overview')};
$$('.side').forEach(button=>button.onclick=()=>switchView(button.dataset.view));
const query=()=>'?orgId='+encodeURIComponent(organization.id);
function renderNoOrganization(){
  showScreen(true);$('#viewTitle').textContent='Создание рабочего пространства';
  $('#workContent').innerHTML=`<section class="panel"><div class="overline">НАЧАЛО РАБОТЫ</div><h3>Создайте организацию</h3><p class="help">Отчёты каждой организации изолированы. Сейчас доступна одна организация в бесплатном тарифе.</p><form id="orgForm" class="fieldGrid"><label>Название<input name="name" required minlength="2" maxlength="100" placeholder="Мой магазин"></label><label>Страна<select name="country"><option value="RU">Россия</option><option value="BY">Беларусь</option></select></label><label><span>&nbsp;</span><button class="primary" type="submit">Создать ↗</button></label></form><p class="error" id="orgError" role="alert"></p><p class="notice">Бета-версия: не загружайте личные и конфиденциальные данные клиентов, пока юридические документы и инфраструктура не будут проверены.</p></section>`;
  $('#orgForm').onsubmit=async event=>{event.preventDefault();const fields=new FormData(event.target);try{await api('/api/organizations',{method:'POST',body:JSON.stringify({name:fields.get('name'),country:fields.get('country')})});await loadAccount()}catch(error){showError('#orgError',error)}};
}
async function loadAccount(){
  try{
    account=await api('/api/me');
    if(!account.organizations.length){renderNoOrganization();return}
    organization=account.organizations.find(o=>o.id===organization?.id)||account.organizations[0];
    $('#orgSelect').innerHTML=account.organizations.map(o=>`<option value="${escapeHTML(o.id)}" ${o.id===organization.id?'selected':''}>${escapeHTML(o.name)} · ${o.country}</option>`).join('');
    const returnedFromPayment=new URLSearchParams(location.search).has('payment');showScreen(true);history.replaceState(null,'','/app');await switchView(returnedFromPayment?'settings':'overview');
  }catch(error){if(error.message==='Требуется авторизация'){showScreen(false);if(location.pathname==='/app')authDialog(true)}else toast(error.message)}
}
async function switchView(next){
  if(!organization)return;
  view=next;$$('.side').forEach(button=>button.classList.toggle('active',button.dataset.view===next));
  $('#viewTitle').textContent=({overview:'Финансовый обзор',import:'Импорт отчёта',history:'История проверок',settings:'Организация и тариф',payouts:'Сверка банковских выплат',result:'Результат проверки'})[next]||'SELLERGUARD';
  try{
    if(next==='overview')return await renderOverview();
    if(next==='history')return await renderHistory();
    if(next==='import')return renderImport();
    if(next==='payouts')return renderPayouts();
    if(next==='settings')return renderSettings();
  }catch(error){$('#workContent').innerHTML=`<div class="panel"><p class="error">${escapeHTML(error.message)}</p><button class="outline" id="retry">Повторить</button></div>`;$('#retry').onclick=()=>switchView(next)}
}
const reportTable = reports => `<div class="scroll"><table class="dataTable"><thead><tr><th>ФАЙЛ</th><th>ПЛОЩАДКА</th><th>РЕЖИМ</th><th>ВАЛЮТА</th><th>СТРОК</th><th>НА ПРОВЕРКУ</th><th>ДАТА</th><th></th></tr></thead><tbody>${reports.map(r=>`<tr><td>${escapeHTML(r.filename)}</td><td>${r.platform==='wb'?'Wildberries':'Ozon'}</td><td>${r.mode==='ledger'?'Точная сверка':'Анализ операций'}</td><td>${r.currency||'RUB'}</td><td>${r.summary.rows}</td><td>${r.summary.flagged}</td><td>${escapeHTML(r.created.slice(0,10))}</td><td><button class="outline small" data-report="${escapeHTML(r.id)}">Открыть ↗</button></td></tr>`).join('')}</tbody></table></div>`;
function bindReportButtons(){$$('[data-report]').forEach(button=>button.onclick=()=>openReport(button.dataset.report))}
async function renderOverview(){
  const reports=await api('/api/reports'+query());const byCurrency=new Map();
  for(const r of reports){const currency=r.currency||'RUB';if(!byCurrency.has(currency))byCurrency.set(currency,{gross:0,payout:0,flagged:0,rows:0});const s=byCurrency.get(currency);if(r.mode==='marketplace'){s.gross+=r.summary.gross||0;s.payout+=r.summary.payout||0;}s.flagged+=r.summary.flagged;s.rows+=r.summary.rows;}
  const summary=byCurrency.size?[...byCurrency].map(([currency,s])=>`<div class="kpi"><small>ОПЕРАЦИИ · ${currency}</small><strong>${s.rows}</strong><span>Продажи: ${amount(s.gross,currency)}<br>К перечислению: ${amount(s.payout,currency)}</span></div><div class="kpi"><small>НА ПРОВЕРКУ · ${currency}</small><strong>${s.flagged}</strong><span>Не являются доказанным долгом</span></div>`).join(''):'<div class="kpi"><small>СОХРАНЁННЫЕ ОТЧЁТЫ</small><strong>0</strong><span>Начните с демонстрационного CSV</span></div>';
  $('#workContent').innerHTML=`<div class="kpis">${summary}</div><div class="panel"><div class="overline">ПОСЛЕДНИЕ ИМПОРТЫ</div><h3>Ваши отчёты</h3><p class="help">Здесь нет вымышленных сумм. Показатели взяты из сохранённых файлов; отчёты могут перекрывать друг друга по периодам, поэтому итог не является финансовой отчётностью.</p>${reports.length?reportTable(reports):'<div class="uploadArea"><h3>Отчётов пока нет</h3><p class="help">Загрузите CSV или XLSX либо начните с демонстрационного примера.</p><button id="emptyStart" class="primary">Загрузить отчёт ↗</button></div>'}</div><div class="notice">Внимание: сервис выделяет операции на проверку. Он не подтверждает незаконность удержаний и не сравнивает автоматически суммы разных отчётных периодов.</div>`;
  $('#emptyStart')?.addEventListener('click',()=>switchView('import'));bindReportButtons();
}
async function renderHistory(){const reports=await api('/api/reports'+query());$('#workContent').innerHTML=`<div class="panel"><h3>История (${reports.length} из ${organization.reportLimit??5} по тарифу)</h3><p class="help">Повторная загрузка идентичного файла с теми же настройками блокируется. Удаление освобождает место.</p>${reports.length?reportTable(reports):'<p class="help">Пока нет сохранённых отчётов.</p>'}</div>`;bindReportButtons()}
function renderSettings(){
  $('#workContent').innerHTML=`<section class="panel"><div class="overline">ОРГАНИЗАЦИЯ</div><h3>${escapeHTML(organization.name)}</h3><p class="help">Страна: ${organization.country==='RU'?'Россия':'Беларусь'} · ID: ${escapeHTML(organization.id)}</p><p>Тариф: <strong class="lime">${escapeHTML(organization.tier||'FREE')}</strong></p><div id="billingPanel"><p class="help">Проверяем доступные тарифы…</p></div><p class="help">Загрузка реальных финансовых данных не рекомендуется до юридического и инфраструктурного аудита.</p></section><section class="panel"><div class="overline">УПРАВЛЕНИЕ ДАННЫМИ</div><h3>Скачать и удалить свои данные</h3><p class="help">Можно выгрузить аккаунт, организации, отчёты и комментарии одним JSON-файлом. Для удаления учётной записи требуется пароль и текстовое подтверждение.</p><button class="outline" id="accountExport">↓ Экспортировать все данные (JSON)</button><details class="deleteBox"><summary>Удалить аккаунт и все отчёты</summary><form id="deleteAccountForm"><p class="notice">Необратимо: удаляются аккаунт, организации, отчёты и история проверок из активных таблиц. Остаточные данные в резервных копиях требуют отдельной процедуры.</p><div class="fieldGrid"><label>Пароль<input name="password" type="password" required autocomplete="current-password"></label><label>Введите DELETE_MY_ACCOUNT<input name="confirm" type="text" required autocomplete="off"></label></div><button class="outline danger" type="submit">Удалить мой аккаунт</button><p class="error" id="accountError" role="alert"></p></form></details></section>`;
  refreshBilling().catch(e=>showError('#billingError',e));
  // Security controls: no other session token or device fingerprint is exposed to the browser.
  const securityPanel=document.createElement('section');securityPanel.className='panel';
  securityPanel.innerHTML=`<div class="overline">ЗАЩИТА АККАУНТА</div><h3>Пароль и активные сеансы</h3><p class="help" id="sessionSummary">Проверяем активные сеансы…</p><form id="revokeSessionsForm" class="fieldGrid"><label>Текущий пароль<input name="password" type="password" required autocomplete="current-password" maxlength="200"></label><label><span>&nbsp;</span><button class="outline" type="submit">Завершить другие сеансы</button></label></form><p class="error" id="revokeError" role="alert"></p><details><summary>Сменить пароль</summary><form id="changePasswordForm" class="fieldGrid"><label>Текущий пароль<input name="currentPassword" type="password" required autocomplete="current-password" maxlength="200"></label><label>Новый пароль (12+ символов)<input name="newPassword" type="password" required minlength="12" maxlength="200" autocomplete="new-password"></label><label><span>&nbsp;</span><button class="primary" type="submit">Сменить пароль</button></label></form><p class="error" id="passwordError" role="alert"></p></details><p class="help">При смене пароля остальные сеансы завершаются автоматически. Текущий сеанс сохраняется.</p>`;
  $('#workContent').append(securityPanel);
  const refreshSessions=async()=>{try{const value=await api('/api/security/sessions');$('#sessionSummary').textContent=`Активных сеансов: ${value.activeCount}`}catch(error){$('#sessionSummary').textContent='Не удалось получить список сеансов: '+error.message}};
  refreshSessions();
  $('#revokeSessionsForm').onsubmit=async event=>{
   event.preventDefault();showError('#revokeError','');
   const form=event.currentTarget,button=form.querySelector('button');button.disabled=true;
   try{const result=await api('/api/security/revoke-other-sessions',{method:'POST',body:JSON.stringify({password:new FormData(form).get('password')})});form.reset();toast(`Завершено других сеансов: ${result.revoked}`);await refreshSessions()}
   catch(error){showError('#revokeError',error)}finally{button.disabled=false}
  };
  $('#changePasswordForm').onsubmit=async event=>{
   event.preventDefault();showError('#passwordError','');
   const form=event.currentTarget,button=form.querySelector('button');button.disabled=true;
   try{await api('/api/security/change-password',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(form)))});form.reset();toast('Пароль изменён; другие устройства вышли из аккаунта');await refreshSessions()}
   catch(error){showError('#passwordError',error)}finally{button.disabled=false}
  };
  $('#accountExport').onclick=async()=>{
    try{const response=await fetch('/api/account/export',{credentials:'same-origin'});if(!response.ok)throw Error('Не удалось экспортировать данные');const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='sellerguard-account-export.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)}catch(error){toast(error.message)}
  };
  $('#deleteAccountForm').onsubmit=async event=>{
    event.preventDefault();const values=new FormData(event.target);
    if(values.get('confirm')!=='DELETE_MY_ACCOUNT'){showError('#accountError','Введите DELETE_MY_ACCOUNT без изменений');return}
    if(!window.confirm('Удалить аккаунт, организации и все отчёты без возможности восстановления?'))return;
    try{await api('/api/account/delete',{method:'POST',body:JSON.stringify({password:values.get('password'),confirm:values.get('confirm')})});account=null;organization=null;showScreen(false);history.replaceState(null,'','/');toast('Аккаунт удалён из активной базы')}
    catch(error){showError('#accountError',error)}
  };
}
async function refreshBilling(){
 const orgId=organization.id, panel=$('#billingPanel');
 if(!panel)return;
 try{
  const data=await api('/api/billing?orgId='+encodeURIComponent(orgId));
  if(view!=='settings'||organization.id!==orgId||!panel.isConnected)return;
  const ent=data.entitlement;
  organization={...organization,...ent};
  const date=value=>escapeHTML(new Date(value).toLocaleString('ru-RU'));
  const states={CREATING:'Оформляется',CREATE_UNKNOWN:'Требуется сверка',PENDING:'Ожидает оплаты',CONFIRMED:'Оплачен',CANCELED:'Отменён',EXPIRED:'Истёк',DISPUTED:'На проверке',REFUNDED:'Возврат',CHARGEBACKED:'Возврат по спору',PARTIALLY_REFUNDED:'Частичный возврат'};
  panel.innerHTML=`<p>Текущий доступ: <strong>${escapeHTML(ent.tier)}</strong> · до ${ent.reportLimit} сохранённых отчётов.</p>${ent.subscriptionStatus==='trial'?'<p>Бесплатный BUSINESS до '+date(ent.trialExpiresAt)+'. Без автосписаний.</p>':''}${ent.paidExpiresAt?'<p>Оплачено до '+date(ent.paidExpiresAt)+'</p>':''}
  ${data.available?'<p>Разовая оплата СБП за месяц. PRO — 25 отчётов, BUSINESS — 100 отчётов. Автосписаний нет. Если пробный период активен, оплаченный месяц начнётся после него.</p><p>Перед оплатой ознакомьтесь с <a href="/terms">условиями</a> и <a href="/privacy">политикой конфиденциальности</a>.</p><div class="fieldGrid"><button class="outline" data-buy="PRO">PRO · 1 990 ₽</button><button class="primary" data-buy="BUSINESS">BUSINESS · 4 990 ₽</button></div>':'<p class="notice">Приём платежей пока недоступен. PRO — 1 990 ₽/мес., BUSINESS — 4 990 ₽/мес.</p>'}
  <p class="error" id="billingError" role="alert"></p><h3>История оплаты</h3>${data.orders.length?data.orders.map(o=>`<div class="notice"><strong>${escapeHTML(o.plan)}</strong> · ${amountCents(o.amountMinor,'RUB')} · ${escapeHTML(states[o.status]||o.status)}<p>${date(o.createdAt)}</p>${o.expiresAt?'<p>Оплаченный период до '+date(o.expiresAt)+'</p>':''}${o.redirect?'<button class="outline" data-resume="'+escapeHTML(o.id)+'">Перейти к оплате</button>':''} <button class="outline" data-payment-refresh="${escapeHTML(o.id)}">Проверить статус</button></div>`).join(''):'<p>Нет заказов.</p>'}`;
  function navigateToProvider(url){const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.hostname!=='pay.platega.io'||parsed.username||parsed.password||parsed.port)throw Error('Некорректная ссылка оплаты');location.assign(parsed.href);}
  for(const button of panel.querySelectorAll('[data-buy]'))button.onclick=async()=>{button.disabled=true;try{const order=await api('/api/billing/checkout',{method:'POST',body:JSON.stringify({orgId,plan:button.dataset.buy})});if(order.redirect)navigateToProvider(order.redirect);else await refreshBilling();}catch(e){showError('#billingError',e)}finally{button.disabled=false}};
  for(const button of panel.querySelectorAll('[data-resume]'))button.onclick=()=>{try{navigateToProvider(data.orders.find(o=>o.id===button.dataset.resume).redirect)}catch(e){showError('#billingError',e)}};
  for(const button of panel.querySelectorAll('[data-payment-refresh]'))button.onclick=async()=>{button.disabled=true;try{await api('/api/billing/refresh',{method:'POST',body:JSON.stringify({id:button.dataset.paymentRefresh})});await refreshBilling()}catch(e){showError('#billingError',e)}finally{button.disabled=false}};
 }catch(e){if(panel.isConnected)panel.textContent=e.message}
}
async function readFileAsBase64(file){return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Не получилось прочитать файл'));reader.readAsDataURL(file)})}
async function filePayload(file){
  if(!file || file.size>FILE_LIMIT)throw Error('Максимальный размер файла — 5 МБ');
  const ext=file.name.split('.').pop().toLowerCase();if(!['csv','xlsx'].includes(ext))throw Error('Нужен файл CSV или XLSX');
  return {filename:file.name,fileType:ext,content_base64:await readFileAsBase64(file)};
}
function renderImport(){
  upload=null;preview=null;
  $('#workContent').innerHTML=`<div class="panel"><div class="overline">ШАГ 01 / ИСТОЧНИК</div><h3>Загрузите CSV или XLSX</h3><p class="help">До 5 МБ на файл. Для Excel поддерживаются обычные незашифрованные листы с табличными данными. Просмотр столбцов выполняется до сохранения отчёта.</p><div class="fieldGrid"><label>Маркетплейс<select id="platform"><option value="wb">Wildberries</option><option value="ozon">Ozon</option></select></label><label>Режим анализа<select id="mode"><option value="marketplace">Анализ операций</option><option value="ledger">Точная сверка двух сумм</option></select></label><label>Валюта загружаемого отчёта<select id="currency"><option value="RUB">RUB · российские рубли</option><option value="BYN">BYN · белорусские рубли</option></select></label></div><div class="fieldGrid"><label>Порог отклонения (для точной сверки)<input id="threshold" type="number" min="0.01" max="10000000" value="1" step="0.01"></label><label>Кодировка CSV<select id="csvEncoding"><option value="auto">Определить автоматически</option><option value="utf-8">UTF-8</option><option value="windows-1251">Windows-1251</option><option value="utf-16le">UTF-16LE</option></select></label></div><div class="uploadArea"><input id="uploadFile" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"><p class="help">Файлы отправляются на сервер и сохраняются в базе после подтверждения. Не загружайте конфиденциальные данные до завершения аудита сервиса.</p></div><div style="margin-top:14px"><button class="outline" id="demoCsv">Попробовать демонстрационный CSV</button></div></div><div id="previewArea"></div><p class="error" role="alert" id="importError"></p>`;
  $('#currency').value=organization.country==='BY'?'BYN':'RUB';
  $('#uploadFile').onchange=async event=>{try{upload=await filePayload(event.target.files[0]);if(upload.fileType==='csv')upload.encoding=$('#csvEncoding').value;await loadPreview()}catch(error){showError('#importError',error)}};
  $('#demoCsv').onclick=async()=>{try{const res=await fetch('/demo.csv');if(!res.ok)throw Error('Демо-файл недоступен');upload={filename:'demo.csv',fileType:'csv',csv:await res.text(),encoding:'auto'};$('#platform').value='wb';await loadPreview()}catch(error){showError('#importError',error)}};
  $('#csvEncoding').onchange=()=>{if(upload?.fileType==='csv'){upload.encoding=$('#csvEncoding').value;loadPreview()}};
  $('#platform').onchange=()=>{if(upload)loadPreview()};
  $('#mode').onchange=()=>{if(preview)renderPreview(preview)};
}
async function loadPreview(sheetIndex=0){
  showError('#importError','');if(!upload)return;
  $('#previewArea').innerHTML='<div class="panel">Читаем заголовки и проверяем структуру файла…</div>';
  try{preview=await api('/api/upload/preview'+query(),{method:'POST',body:JSON.stringify({...upload,platform:$('#platform').value,sheetIndex})});renderPreview(preview)}
  catch(error){$('#previewArea').innerHTML='';showError('#importError',error)}
}
function renderPreview(data){
  const mode=$('#mode').value;
  const cols=mode==='ledger'?['id','date','type','expected','actual']:Object.keys(FIELD_NAMES).filter(k=>!['expected','actual'].includes(k));
  const sheetSelect=data.sheets?.length>1?`<label>Лист Excel<select id="sheetSelect">${data.sheets.map(s=>`<option value="${s.index}" ${Number(data.sheetIndex||0)===s.index?'selected':''}>${escapeHTML(s.name)} · ${s.rows} строк</option>`).join('')}</select></label>`:'';
  const selects=cols.map(key=>{const suggested=data.suggestedMapping?.[key];return `<label>${FIELD_NAMES[key]}<select data-field="${key}"><option value="">Не указано</option>${data.headers.map(h=>`<option value="${escapeHTML(h)}" ${h===suggested?'selected':''}>${escapeHTML(h)}</option>`).join('')}</select></label>`}).join('');
  const profile=data.profile||{};
  const profileTitle=profile.confidence==='high'?(profile.detectedPlatform==='wb'?'Похож на детализацию Wildberries':'Похож на выгрузку Ozon'):profile.confidence==='mixed'?'Противоречивые признаки источника':'Формат не подтверждён';
  const profileStyle=profile.mismatch||profile.confidence==='mixed'?'sourceProfile danger':profile.confidence==='high'?'sourceProfile good':'sourceProfile caution';
  const profileHTML=`<section class="${profileStyle}" aria-label="Проверка формата файла"><div class="overline">КОНТРОЛЬ ИСТОЧНИКА</div><h3>${escapeHTML(profileTitle)}</h3><p>${profile.confidence==='high'?'Совпали несколько характерных заголовков. Это НЕ доказывает подлинность документа.':'Для надёжного анализа проверьте площадку, тип выгрузки и назначение сумм.'}</p>${(profile.warnings||[]).map(w=>`<p class="sourceWarning">${escapeHTML(w)}</p>`).join('')}<details><summary>Признаки распознавания</summary><p>WB: ${escapeHTML((profile.evidence?.wb?.signals||[]).join(', ')||'не обнаружены')}</p><p>Ozon: ${escapeHTML((profile.evidence?.ozon?.signals||[]).join(', ')||'не обнаружены')}</p></details></section>`;
  $('#previewArea').innerHTML=`<section class="panel"><div class="overline">ШАГ 02 / СОПОСТАВЛЕНИЕ</div><h3>${escapeHTML(upload.filename)} · ${data.rowCount} строк</h3><p class="help">Проверьте сопоставление полей: универсальное распознавание заголовков не гарантирует правильный результат. Для точной сверки обязательны «Ожидаемая сумма» и «Фактическая сумма» из сопоставимых операций.</p>${data.encodingUsed?`<p class="help">Кодировка CSV: <strong>${escapeHTML(data.encodingUsed)}</strong></p>`:''}${data.encodingWarning?`<div class="notice">${escapeHTML(data.encodingWarning)}${data.legacyUnconfirmed?' Перед сохранением выберите Windows-1251 в поле «Кодировка CSV».':''}</div>`:''}${profileHTML}${sheetSelect?`<div class="fieldGrid">${sheetSelect}</div>`:''}<div class="fieldGrid">${selects}</div><h3>Предпросмотр исходных данных</h3><div class="scroll"><table class="dataTable"><thead><tr>${data.headers.slice(0,10).map(h=>`<th>${escapeHTML(h)}</th>`).join('')}</tr></thead><tbody>${data.sample.map(row=>`<tr>${row.slice(0,10).map(value=>`<td>${escapeHTML(String(value??'').slice(0,100))}</td>`).join('')}</tr>`).join('')}</tbody></table></div><div class="notice">${mode==='marketplace'?'Анализ операций НЕ сравнивает автоматически сумму продаж с банковской выплатой: сроки и основания начислений различаются.':'Сверка сравнит только указанные вами две колонки. Полученная разница не доказывает долг маркетплейса.'}</div><button class="primary" id="saveReport">Проверить и сохранить ↗</button><p class="error" id="saveError" role="alert"></p></section>`;
  $('#sheetSelect')?.addEventListener('change',event=>loadPreview(Number(event.target.value)));
  $('#saveReport').disabled=Boolean((profile.mismatch&&mode==='marketplace')||data.legacyUnconfirmed);
  $('#saveReport').onclick=async()=>{
    const mapping=Object.fromEntries($$('[data-field]').filter(element=>element.value).map(element=>[element.dataset.field,element.value]));
    const values=Object.values(mapping);if(new Set(values).size!==values.length){showError('#saveError','Нельзя назначить одну колонку на несколько полей');return}
    if(mode==='ledger'&&(!mapping.expected||!mapping.actual)){showError('#saveError','Укажите обе колонки для точной сверки');return}
    const button=$('#saveReport');button.disabled=true;button.textContent='Проверяем…';
    try{const result=await api('/api/reports'+query(),{method:'POST',body:JSON.stringify({...upload,sheetIndex:Number($('#sheetSelect')?.value||0),platform:$('#platform').value,mode:$('#mode').value,currency:$('#currency').value,threshold:Number($('#threshold').value),mapping})});report=result;renderResult(result);toast('Отчёт сохранён')}
    catch(error){showError('#saveError',error);button.disabled=false;button.textContent='Проверить и сохранить ↗'}
  };
}
async function openReport(id){try{report=await api(`/api/reports/${encodeURIComponent(id)}`+query());renderResult(report)}catch(error){toast(error.message)}}
function renderResult(r){
  view='result';$$('.side').forEach(button=>button.classList.remove('active'));$('#viewTitle').textContent='Результаты проверки';
  const s=r.summary,currency=r.currency||'RUB',isLedger=r.mode==='ledger';
  const quality=r.quality||{};
  const qualityHTML=quality.grade?`<section class="panel sourceQuality"><div class="overline">КАЧЕСТВО ИМПОРТА · ${escapeHTML(quality.grade==='review'?'ТРЕБУЕТ ПРОВЕРКИ':quality.grade==='caution'?'ОГРАНИЧЕННЫЕ ДАННЫЕ':'ОСТАНОВЛЕНО')}</div><h3>${quality.acceptedRows??0} строк включено · ${quality.excludedRows??0} исключено</h3><p class="help">${escapeHTML(quality.message||'')}</p>${(quality.signals||[]).map(x=>`<p class="sourceWarning">• ${escapeHTML(x)}</p>`).join('')}</section>`:'';
  const totals=isLedger?[
    ['ОЖИДАЛОСЬ · ПОЛНЫЕ ПАРЫ',amount(s.expected,currency)],['ФАКТИЧЕСКИ · ПОЛНЫЕ ПАРЫ',amount(s.actual,currency)],['РАЗНИЦА (ПОЛНЫЕ ПАРЫ)',amount(s.difference,currency)],['НА ПРОВЕРКУ',String(s.flagged)]
  ]:[['ПРОДАЖИ',amount(s.gross,currency)],['К ПЕРЕЧИСЛЕНИЮ',amount(s.payout,currency)],['НЕПРОВЕРЕННЫЕ',String(s.unverified)],['НА ПРОВЕРКУ',String(s.flagged)]];
  const tableHead=isLedger?['ID / операция','Ожидалось','Фактически','Разница','Статус','Причина']:['ID / операция','Категория','Продажи','К перечислению','Статус','Причина'];
  const cells=e=>isLedger?[escapeHTML(e.id),amountCents(e.expected,currency),amountCents(e.actual,currency),amountCents(e.difference,currency),status(e),escapeHTML(e.reasons.join('; '))]:[escapeHTML(e.id),CATEGORIES[e.category]||escapeHTML(e.category),amountCents(e.gross,currency),amountCents(e.payout,currency),status(e),escapeHTML(e.reasons.join('; '))];
  $('#workContent').innerHTML=`<div class="kpis">${totals.map(([label,val])=>`<div class="kpi"><small>${label}</small><strong>${escapeHTML(val)}</strong></div>`).join('')}</div><section class="panel"><div class="resultBar"><div><div class="overline">${r.platform==='wb'?'WILDBERRIES':'OZON'} · ${escapeHTML(currency)} · ${isLedger?'ТОЧНАЯ СВЕРКА':'АНАЛИЗ ОПЕРАЦИЙ'}</div><h3>${escapeHTML(r.filename)}</h3><p class="help">${s.rows} обработано · ${s.skipped} пропущено · ${s.flagged} на проверку · ${s.possibleDuplicateRows||0} возможных дублей${isLedger?` · ${s.incompleteRows||0} неполных пар · ${s.withinTolerance||0} ниже порога`:''}</p></div><div class="resultActions"><button class="outline small" id="exportCSV">↓ CSV</button><button class="outline small" id="exportXLSX">↓ Excel</button><button class="outline small" id="exportEvidence">↓ Протокол JSON</button><button class="outline small" id="printPDF">⎙ PDF / печать</button><button class="outline small danger" id="deleteReport">Удалить</button></div></div><div class="scroll"><table class="dataTable"><thead><tr>${tableHead.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${r.entries.slice(0,300).map(e=>`<tr>${cells(e).map((x,i)=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${r.entries.length>300?'<p class="help">Для скорости показаны первые 300 строк. Полный реестр доступен в экспорте.</p>':''}</section>${qualityHTML}<section class="panel"><h3>Контроль качества данных</h3>${(r.warnings||[]).map(w=>`<p class="help">• ${escapeHTML(w)}</p>`).join('')}${r.issues?.length?`<details><summary>Ошибки строк (${r.issues.length})</summary><div class="scroll"><table class="dataTable"><tbody>${r.issues.slice(0,100).map(i=>`<tr><td>${i.line}</td><td>${escapeHTML(i.reason)}</td></tr>`).join('')}</tbody></table></div></details>`:'<p class="help">Ошибок исходных строк не зарегистрировано.</p>'}<div class="notice">${escapeHTML(r.disclaimer||'Отметки на проверку не устанавливают неправомерность удержаний. Сверяйте результат с первичными документами.')}</div></section>${reviewWorkspace(r)}`;
  $$('.reviewSave').forEach(button=>button.onclick=async()=>{
    const line=Number(button.dataset.line),box=$(`[data-review-line="${line}"]`);if(!box)return;
    const state=box.querySelector('select').value,note=box.querySelector('textarea').value;
    button.disabled=true;button.textContent='Сохраняем…';
    try{const changed=await api(`/api/reports/${encodeURIComponent(r.id)}/reviews${query()}`,{method:'PATCH',body:JSON.stringify({line,state,note})});r.reviews=(r.reviews||[]).filter(x=>x.line!==line).concat(changed);button.textContent='Сохранено ✓';toast('Комментарий сохранён')}catch(error){toast(error.message);button.textContent='Повторить сохранение'}finally{button.disabled=false}
  });
  $$('.reviewHistory').forEach(button=>button.onclick=async()=>{
    const line=Number(button.dataset.line),box=$(`[data-review-line="${line}"]`);
    if(!box)return;const target=box.querySelector('.reviewTimeline');
    button.disabled=true;
    try{
      const changes=await api(`/api/reports/${encodeURIComponent(r.id)}/reviews/history${query()}&line=${line}`);
      target.innerHTML=changes.length?`<div class="overline">ИСТОРИЯ ИЗМЕНЕНИЙ · ${changes.length}</div>${changes.map(change=>`<div class="reviewChange"><strong>${escapeHTML(new Date(change.changed).toLocaleString('ru-RU'))} · ${escapeHTML(change.state)}</strong><p>${escapeHTML(change.note||'Без комментария')}</p></div>`).join('')}`:'<p class="help">История изменений ещё пуста.</p>';
      target.hidden=false;
    }catch(error){toast(error.message)}finally{button.disabled=false}
  });
  $('#exportCSV').onclick=()=>downloadExport(r.id,'csv');$('#exportXLSX').onclick=()=>downloadExport(r.id,'xlsx');$('#exportEvidence').onclick=()=>downloadEvidence(r.id);$('#printPDF').onclick=()=>window.print();
  $('#deleteReport').onclick=async()=>{if(!window.confirm('Удалить сохранённый отчёт? Действие необратимо.'))return;try{await api(`/api/reports/${encodeURIComponent(r.id)}`+query(),{method:'DELETE'});report=null;toast('Отчёт удалён');await switchView('history')}catch(error){toast(error.message)}};
}
function reviewWorkspace(r){
 const candidates=r.entries.filter(e=>e.status==='review'||e.status==='unverified'||e.status==='tolerance');
 const byLine=new Map((r.reviews||[]).map(x=>[x.line,x]));
 const statuses={open:'Открыто',investigating:'Изучаем',explained:'Объяснено',disputed:'Оспаривается'};
 return `<section class="panel"><div class="overline">РАБОЧИЙ ПРОЦЕСС</div><h3>Разбор операций · ${candidates.length}</h3><p class="help">Отметьте результат ручной проверки и оставьте пояснение. Эти заметки сохраняются на сервере и включаются в экспорт. Они не меняют исходный финансовый расчёт.</p>${candidates.length?`<div class="reviewList">${candidates.slice(0,50).map(e=>{const review=byLine.get(e.line)||{state:'open',note:''};return `<article class="reviewCard" data-review-line="${e.line}"><div class="reviewCardHead"><strong>Строка ${e.line}: ${escapeHTML(e.id)}</strong>${status(e)}</div><p class="help">${escapeHTML(e.reasons.join('; ')||'Требуется изучение первичных документов')}</p><div class="reviewFields"><label>Статус<select aria-label="Статус проверки строки ${e.line}">${Object.entries(statuses).map(([key,value])=>`<option value="${key}" ${review.state===key?'selected':''}>${value}</option>`).join('')}</select></label><label>Комментарий<textarea maxlength="2000" rows="2" placeholder="Что проверили, какие документы нужны...">${escapeHTML(review.note)}</textarea></label><button class="outline small reviewSave" data-line="${e.line}">Сохранить</button><button class="outline small reviewHistory" data-line="${e.line}">История</button></div><div class="reviewTimeline" hidden></div></article>`}).join('')}</div>`:'<p class="help">Нет операций для ручной обработки.</p>'}${candidates.length>50?'<p class="notice">Показаны первые 50 операций. Весь список доступен в выгрузке.</p>':''}</section>`;
}
function status(row){const label=row.status==='review'?'Проверить':row.status==='ok'?'Совпадает':row.status==='tolerance'?'Ниже порога':'Недостаточно данных';return `<span class="status ${row.status}">${label}</span>`}
async function downloadEvidence(id){
  try{const response=await fetch(`/api/reports/${encodeURIComponent(id)}/evidence${query()}`,{credentials:'same-origin'});
   if(!response.ok)throw Error(`Протокол: ошибка ${response.status}`);
   const data=await response.json();const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});
   const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`sellerguard-evidence-${id.slice(0,8)}.json`;
   document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
  }catch(error){toast(error.message)}
}
async function downloadExport(id,format){
  try{const response=await fetch(`/api/reports/${encodeURIComponent(id)}/export${query()}&format=${format}`,{credentials:'same-origin'});if(!response.ok)throw Error(`Экспорт: ошибка ${response.status}`);const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=`sellerguard-${id.slice(0,8)}.${format}`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)}catch(error){toast(error.message)}
}
if(location.pathname==='/app')loadAccount();


// Two-source payout matching: explicitly paired transfer identifiers only.
let payoutSource=null,payoutBank=null,payoutPreviewA=null,payoutPreviewB=null,payoutResult=null;
function payoutSelect(headers,kind,field){
 const patterns=field==='id'?[/(?:номер|id|идентификатор|платеж|перевод|reference|payment|группа|пачка|batch|settlement)/i]:[/(?:сумма|amount|к выплате|зачислен|поступлен|перечислен)/i];
 const guessed=headers.find(h=>patterns.some(regex=>regex.test(h)))||'';
 return `<select id="${kind}_${field}" aria-label="${kind==='marketplace'?'Маркетплейс':'Банк'}: ${field==='id'?'ID':'сумма'}"><option value="">Выберите колонку</option>${headers.map(h=>`<option value="${escapeHTML(h)}" ${h===guessed?'selected':''}>${escapeHTML(h)}</option>`).join('')}</select>`;
}
function renderPayoutPreview(kind,preview){
 const target=$(`#${kind}Preview`),label=kind==='marketplace'?'Реестр маркетплейса':'Банковская выписка';
 const sheets=preview.sheets?.length>1?`<label>Лист Excel<select id="${kind}Sheet">${preview.sheets.map(s=>`<option value="${s.index}" ${s.index===preview.sheetIndex?'selected':''}>${escapeHTML(s.name)} · ${s.rows} строк</option>`).join('')}</select></label>`:'';
 target.innerHTML=`<div class="overline">${label} · ${preview.rowCount} строк</div>${preview.encodingUsed?`<p class="help">Кодировка: ${escapeHTML(preview.encodingUsed)}</p>`:''}${preview.encodingWarning?`<div class="notice">${escapeHTML(preview.encodingWarning)}${preview.legacyUnconfirmed?' Для сверки выберите Windows-1251 в настройках CSV.':''}</div>`:''}<div class="fieldGrid">${sheets}<label>ID перевода ${payoutSelect(preview.headers,kind,'id')}</label><label>Сумма перевода ${payoutSelect(preview.headers,kind,'amount')}</label></div><div class="scroll"><table class="dataTable"><thead><tr>${preview.headers.slice(0,7).map(h=>`<th>${escapeHTML(h)}</th>`).join('')}</tr></thead><tbody>${preview.sample.slice(0,3).map(row=>`<tr>${row.slice(0,7).map(x=>`<td>${escapeHTML(String(x??'').slice(0,80))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
 target.querySelector(`#${kind}Sheet`)?.addEventListener('change',async event=>{const payload=kind==='marketplace'?payoutSource:payoutBank;await previewPayout(kind,payload,Number(event.target.value))});
}
async function previewPayout(kind,payload,sheetIndex=0){
 const data=await api('/api/upload/preview'+query(),{method:'POST',body:JSON.stringify({...payload,sheetIndex,platform:'wb'})});
 if(kind==='marketplace')payoutPreviewA=data;else payoutPreviewB=data;
 renderPayoutPreview(kind,data);
}
function renderPayouts(){
 payoutSource=payoutBank=payoutPreviewA=payoutPreviewB=payoutResult=null;
 $('#workContent').innerHTML=`<section class="panel"><div class="overline">ДВУХСТОРОННЯЯ СВЕРКА</div><h3>Реестр выплат ↔ банковская выписка</h3><p class="help">Загрузите два файла CSV/XLSX с <b>одинаковыми идентификаторами переводов или расчётных пачек</b>. ID сравниваются строго: регистр, пробелы и Unicode имеют значение; похожие, но не одинаковые ID направляются на ручную проверку. Сопоставления по похожей дате, сумме или названию нет. Данные обрабатываются в памяти сервера и <b>не сохраняются в базе</b>.</p><div class="notice">Для каждой стороны максимум 2,4 МБ и 5000 строк. Валюта должна быть одинаковой. Не загружайте реальные конфиденциальные выписки до завершения аудита безопасности.</div><div class="fieldGrid"><label>Валюта обоих файлов<select id="payoutCurrency"><option value="RUB">RUB · российские рубли</option><option value="BYN">BYN · белорусские рубли</option></select></label><label>Режим сопоставления<select id="payoutMatchingMode"><option value="exact">Строго по уникальному ID (по умолчанию)</option><option value="grouped">По общему ID расчётной пачки (частичные переводы)</option></select></label><label>1. Реестр выплат маркетплейса<input type="file" id="payoutMarketplaceFile" accept=".csv,.xlsx"></label><label>Кодировка реестра CSV<select id="payoutMarketplaceEncoding"><option value="auto">Автоматически</option><option value="utf-8">UTF-8</option><option value="windows-1251">Windows-1251</option><option value="utf-16le">UTF-16LE</option></select></label><label>2. Выписка банка<input type="file" id="payoutBankFile" accept=".csv,.xlsx"></label><label>Кодировка выписки CSV<select id="payoutBankEncoding"><option value="auto">Автоматически</option><option value="utf-8">UTF-8</option><option value="windows-1251">Windows-1251</option><option value="utf-16le">UTF-16LE</option></select></label></div><label id="payoutGroupingDisclaimer" hidden class="notice"><input type="checkbox" id="payoutConfirmGrouping"> Подтверждаю, что выбранные ID обозначают <b>одну и ту же расчётную пачку</b> в обоих файлах. Повторные строки будут суммированы; одинаковые суммы под одним ID требуют ручной проверки.</label><div class="resultActions"><button class="outline" id="payoutDemo">Пример: один перевод</button><button class="outline" id="payoutDemoGrouped">Пример: несколько переводов</button></div><div id="marketplacePreview" class="payoutPreview"></div><div id="bankPreview" class="payoutPreview"></div><button class="primary" id="comparePayout" disabled>Сопоставить переводы ↗</button><p class="error" id="payoutError" role="alert"></p><div id="payoutResults"></div></section>`;
 $('#payoutCurrency').value=organization.country==='BY'?'BYN':'RUB';
 $('#payoutMatchingMode').onchange=()=>{
  const grouped=$('#payoutMatchingMode').value==='grouped';
  $('#payoutGroupingDisclaimer').hidden=!grouped;
  $('#payoutConfirmGrouping').checked=false;
  $('#payoutResults').innerHTML='';
 };
 for(const [id,kind] of [['payoutMarketplaceEncoding','marketplace'],['payoutBankEncoding','bank']]){
  $(`#${id}`).onchange=async()=>{const payload=kind==='marketplace'?payoutSource:payoutBank;if(!payload||payload.fileType!=='csv')return;payload.encoding=$(`#${id}`).value;$('#comparePayout').disabled=true;try{await previewPayout(kind,payload);$('#comparePayout').disabled=!(payoutPreviewA&&payoutPreviewB)||Boolean(payoutPreviewA?.legacyUnconfirmed||payoutPreviewB?.legacyUnconfirmed)}catch(error){showError('#payoutError',error)}};
 }
 async function selected(kind,file){showError('#payoutError','');$('#comparePayout').disabled=true;try{
  if(!file||file.size>2_400_000)throw Error('Для двухсторонней сверки каждый файл должен быть до 2,4 МБ');
  const payload=await filePayload(file);if(payload.fileType==='csv')payload.encoding=$(`#payout${kind==='marketplace'?'Marketplace':'Bank'}Encoding`).value;if(kind==='marketplace')payoutSource=payload;else payoutBank=payload;
  await previewPayout(kind,payload);$('#comparePayout').disabled=!(payoutPreviewA&&payoutPreviewB)||Boolean(payoutPreviewA?.legacyUnconfirmed||payoutPreviewB?.legacyUnconfirmed);
 }catch(error){if(kind==='marketplace'){payoutSource=payoutPreviewA=null;$('#marketplacePreview').innerHTML=''}else{payoutBank=payoutPreviewB=null;$('#bankPreview').innerHTML=''}$('#comparePayout').disabled=true;showError('#payoutError',error)}}
 $('#payoutDemo').onclick=async()=>{showError('#payoutError','');$('#comparePayout').disabled=true;try{
  const [left,right]=await Promise.all([fetch('/demo-payout-marketplace.csv'),fetch('/demo-bank.csv')]);
  if(!left.ok||!right.ok)throw Error('Демонстрационные файлы недоступны');
  payoutSource={filename:'demo-payout-marketplace.csv',fileType:'csv',csv:await left.text()};
  payoutBank={filename:'demo-bank.csv',fileType:'csv',csv:await right.text()};
  $('#payoutCurrency').value='RUB';await previewPayout('marketplace',payoutSource);await previewPayout('bank',payoutBank);
  $('#payoutMatchingMode').value='exact';$('#payoutMatchingMode').dispatchEvent(new Event('change'));$('#comparePayout').disabled=false;toast('Демонстрационные файлы загружены');
 }catch(error){showError('#payoutError',error)}};
 $('#payoutDemoGrouped').onclick=async()=>{
  showError('#payoutError','');$('#comparePayout').disabled=true;
  try{
   const [left,right]=await Promise.all([fetch('/demo-grouped-marketplace.csv'),fetch('/demo-grouped-bank.csv')]);
   if(!left.ok||!right.ok)throw Error('Демонстрационные файлы недоступны');
   payoutSource={filename:'demo-grouped-marketplace.csv',fileType:'csv',csv:await left.text()};
   payoutBank={filename:'demo-grouped-bank.csv',fileType:'csv',csv:await right.text()};
   $('#payoutCurrency').value='RUB';
   await previewPayout('marketplace',payoutSource);await previewPayout('bank',payoutBank);
   $('#payoutMatchingMode').value='grouped';$('#payoutMatchingMode').dispatchEvent(new Event('change'));
   // Clicking a demo is not consent for real data; the user still ticks the explicit confirmation.
   $('#comparePayout').disabled=false;toast('Демо частичных выплат загружено: подтвердите общие ID');
  }catch(error){showError('#payoutError',error)}
 };
 $('#payoutMarketplaceFile').onchange=event=>selected('marketplace',event.target.files[0]);
 $('#payoutBankFile').onchange=event=>selected('bank',event.target.files[0]);
 $('#comparePayout').onclick=async()=>{
  showError('#payoutError','');const button=$('#comparePayout');button.disabled=true;button.textContent='Сопоставляем…';
  try{const payload=payoutRequest();payoutResult=await api('/api/payouts/compare'+query(),{method:'POST',body:JSON.stringify(payload)});renderPayoutResult(payoutResult)}
  catch(error){showError('#payoutError',error)}finally{button.disabled=false;button.textContent='Сопоставить переводы ↗'}
 };
}
function payoutRequest(){const mapping=kind=>({id:$(`#${kind}_id`)?.value,amount:$(`#${kind}_amount`)?.value});
 const a=mapping('marketplace'),b=mapping('bank');if(!a.id||!a.amount||!b.id||!b.amount)throw Error('В обоих файлах укажите ID и сумму');
 const matchingMode=$('#payoutMatchingMode').value;
 const confirmGrouping=matchingMode==='grouped'&&$('#payoutConfirmGrouping').checked;
 if(matchingMode==='grouped'&&!confirmGrouping)throw Error('Подтвердите, что одинаковый ID обозначает одну расчётную группу в обоих файлах');
 return {marketplace:{...payoutSource,sheetIndex:Number($('#marketplaceSheet')?.value||0)},bank:{...payoutBank,sheetIndex:Number($('#bankSheet')?.value||0)},marketplaceMapping:a,bankMapping:b,currency:$('#payoutCurrency').value,matchingMode,confirmGrouping};
}
const PAYOUT_STATUSES={matched:'Совпадает',different:'Разница',marketplace_only:'Нет в банке',bank_only:'Нет в реестре',ambiguous:'Неоднозначно',possible_partial:'Возможно частично'};
function renderPayoutResult(data){
 const s=data.summary,currency=data.currency;
 $('#payoutResults').innerHTML=`<div class="kpis"><div class="kpi"><small>СОВПАЛО</small><strong>${s.matched}</strong></div><div class="kpi"><small>РАЗНЫЕ СУММЫ</small><strong>${s.different}</strong></div><div class="kpi"><small>НЕТ ПАРЫ</small><strong>${s.marketplaceOnly+s.bankOnly}</strong></div><div class="kpi"><small>НЕОДНОЗНАЧНО</small><strong>${s.ambiguous}</strong></div></div><div class="panel"><div class="resultBar"><div><h3>${data.matchingMode==='grouped'?'Проверка расчётных пачек':'Сверка по ID переводов'}</h3><p class="help">Разница только по парным операциям: ${escapeHTML(amount(s.differenceMatched,currency))} · Ошибочных строк: ${s.invalidRows} · Строк без ID: реестр ${s.unassignedIdRows?.marketplace||0}, банк ${s.unassignedIdRows?.bank||0} · Подозрительно похожих ID: ${s.similarIdWarnings||0} · Групп сопоставлено: ${s.grouped||0} · Возможных частичных: ${s.possiblePartial||0} · Валюта по файлам: ${data.currencyEvidence?.marketplace?'реестр ✓':'реестр не подтверждён'}, ${data.currencyEvidence?.bank?'банк ✓':'банк не подтверждён'}</p></div><div class="resultActions"><button class="outline small payoutExport" data-format="csv">↓ CSV</button><button class="outline small payoutExport" data-format="xlsx">↓ Excel</button><button class="outline small" id="payoutAuditJSON">↓ Полный протокол JSON</button></div></div><div class="scroll"><table class="dataTable"><thead><tr><th>ID перевода</th><th>Маркетплейс</th><th>Банк</th><th>Разница</th><th>Строк реестра / банка</th><th>Статус</th></tr></thead><tbody>${data.results.slice(0,250).map(r=>`<tr><td>${escapeHTML(r.id)}</td><td>${amountCents(r.marketplaceAmount,currency)}</td><td>${amountCents(r.bankAmount,currency)}</td><td>${amountCents(r.difference,currency)}</td><td>${r.marketplaceRowCount} / ${r.bankRowCount}</td><td title="${escapeHTML(r.reason)}">${escapeHTML(PAYOUT_STATUSES[r.status]||r.status)}</td></tr>`).join('')}</tbody></table></div>${data.results.length>250?'<p class="help">Показаны первые 250 строк; все результаты в CSV.</p>':''}${((s.unassignedIdRows?.marketplace||0)+(s.unassignedIdRows?.bank||0))>0?'<div class="notice"><strong>Требуется ручная проверка:</strong> в файлах есть операции без пригодного ID. Отсутствие соответствующих переводов нельзя подтвердить — такие результаты перенесены в «Неоднозначно».</div>':''}${(s.similarIdWarnings||0)>0?'<div class="notice"><strong>Похожие идентификаторы:</strong> проверьте регистр, пробелы и Unicode в оригиналах реестра и выписки. Эти переводы не объединены и исключены из подтверждённых сумм.</div>':''}${data.issues.length?`<details><summary>Ошибки строк (${data.issues.length})</summary><p class="help">${data.issues.slice(0,15).map(x=>escapeHTML(`${x.source} · строка ${x.line}: ${x.reason}`)).join('; ')}</p></details>`:''}<div class="notice">${escapeHTML(data.disclaimer)}</div></div>`;
 $('#payoutAuditJSON').onclick=()=>{
  const record={schemaVersion:1,createdAt:new Date().toISOString(),product:'SELLERGUARD 1.10-beta',
   sourceFiles:{marketplace:payoutSource?.filename||null,bank:payoutBank?.filename||null},
   analysis:data};
  const blob=new Blob([JSON.stringify(record,null,2)],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download='sellerguard-payout-evidence.json';document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
 };
 $$('.payoutExport').forEach(button=>button.onclick=async()=>{
  const format=button.dataset.format;button.disabled=true;try{const response=await fetch('/api/payouts/compare'+query(),{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({...payoutRequest(),export:format})});if(!response.ok)throw Error((await response.json()).error||'Экспорт недоступен');const url=URL.createObjectURL(await response.blob()),link=document.createElement('a');link.href=url;link.download=`sellerguard-payout-check.${format}`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)}catch(error){toast(error.message)}finally{button.disabled=false}
 });
}
