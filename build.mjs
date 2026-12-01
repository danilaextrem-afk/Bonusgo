import { readFile, readdir, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const names = (await readdir('payload')).sort();
const parts = await Promise.all(names.map(name => readFile('payload/' + name, 'ascii')));
const source = gunzipSync(Buffer.from(parts.join(''), 'base64')).toString('utf8');
const prefix = 'const assets = ';
const lineEnd = source.indexOf('\n');
assert(source.startsWith(prefix) && source.slice(0, lineEnd).endsWith(';'), 'Unexpected worker asset format');
const assets = JSON.parse(source.slice(prefix.length, lineEnd - 1));
const replacements = [
  ['SELLERGUARD 1.6 / PUBLIC DEMO', 'SELLERGUARD'],
  ['© 2026 SELLERGUARD · PUBLIC DEMO', '© 2026 SELLERGUARD'],
  ['© 2026 SELLERGUARD · BETA 1.11', '© 2026 SELLERGUARD'],
  [' BETA 1.11', ''],
  ['FREE · BETA', 'FREE'],
  ['● DEMO', '● ПРИМЕР'],
  ['/ DEMO', '/ ПРИМЕР'],
  ['ИНТЕРАКТИВНОЕ ДЕМО', 'ИНТЕРАКТИВНЫЙ ПРИМЕР'],
  [' ДЕМОНСТРАЦИЯ ', ' ПРИМЕР '],
  ['Открываем публичное демо с вымышленными данными.', 'Открываем пример с вымышленными данными.'],
  ['Рабочая демоверсия без регистрации', 'Примеры расчётов без регистрации'],
  ['Открыть живое демо', 'Посмотреть пример'],
  ['Открыть безопасное демо', 'Посмотреть пример'],
  ['Посмотреть демо', 'Посмотреть пример'],
  ['Открыть демо', 'Открыть пример'],
  ['Попробовать демо', 'Посмотреть пример'],
  ['Живое демо', 'Пример расчётов'],
  ['Демо ↗', 'Пример ↗'],
  ['Интерактивное демо', 'Интерактивный пример'],
  ['Демонстрационная версия.', 'Режим просмотра.'],
  ['Демонстрационные данные.', 'Вымышленные данные.'],
  ['Демонстрационный график', 'Пример графика'],
  ['демонстрационных данных', 'вымышленных данных'],
  ['демонстрационного файла', 'файла-примера'],
  ['демонстрационный анализ', 'анализ на примере'],
  ['Навигация демо', 'Навигация по примеру'],
  ['Демо-сервер', 'Расчёты'],
  ['Проверить демоданные', 'Проверить пример'],
  ['Исходный демо-CSV', 'Исходный пример CSV'],
  ['Суммы из демо-файла', 'Суммы из файла-примера'],
  ['Анализируем демо-данные', 'Анализируем пример'],
  ['Демо-расчёт не получен', 'Пример расчёта не получен'],
  ['Демо-данные ещё загружаются', 'Данные примера ещё загружаются'],
  ['Демо ещё загружается', 'Пример ещё загружается'],
  ['Демо-расчёты (встроены)', 'Расчёты примера'],
  ['SELLERGUARD 1.6 demo', 'SELLERGUARD 1.6 sample']
];
const inlineScripts = html => Array.from(html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi), m => m[1]);
const hash = body => 'sha256-' + createHash('sha256').update(body).digest('base64');
for (const [route, value] of Object.entries(assets)) {
  if (!value[0].includes('text/html')) continue;
  const before = value[1];
  let html = before;
  for (const [from, to] of replacements) html = html.replaceAll(from, to);
  if (route === '/') {
    const section = '<section class="wrap" aria-label="Маркетплейсы" style="padding-top:30px;padding-bottom:30px"><h2>Выберите маркетплейс</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px"><a class="outline" href="/for-wildberries/">Wildberries — работа с отчётами ↗</a><a class="outline" href="/for-ozon/">Ozon — работа с отчётами ↗</a></div><p style="color:var(--muted);margin-top:16px">Сейчас доступны справочные материалы и примеры расчётов. Регистрация, загрузка реальных отчётов и оплата будут доступны после завершения проверки безопасности.</p></section>';
    const insertAt = html.indexOf('</section>') + '</section>'.length;
    assert(insertAt >= '</section>'.length, 'Home section not found');
    html = html.slice(0, insertAt) + section + html.slice(insertAt);
    html = html.replace('Начните с CSV или Excel. Не требуется подключение API маркетплейса.', 'Посмотрите пример расчёта без подключения API. Загрузка собственных файлов пока недоступна.');
  }
  // Update existing inline script CSP hashes if a localized script string changed.
  const oldScripts = inlineScripts(before);
  const newScripts = inlineScripts(html);
  assert.equal(oldScripts.length, newScripts.length);
  for (let i = 0; i < oldScripts.length; i++) {
    if (oldScripts[i] !== newScripts[i]) html = html.replaceAll(hash(oldScripts[i]), hash(newScripts[i]));
  }
  assert(!/PUBLIC DEMO|BETA 1\.11/.test(html), 'Stale product label on ' + route);
  value[1] = html;
}
assert(assets['/for-wildberries/'] && assets['/for-ozon/']);
assert(assets['/'][1].includes('Выберите маркетплейс'));
assert(assets['/demo/'][1].includes('вымышлены'), 'Synthetic data disclosure must remain');
const analyzerHtml = await readFile('report-analyzer.html', 'utf8');
const analyzerJS = await readFile('report-analyzer.mjs', 'utf8');
for (const route of ['/reports/wb/', '/reports/ozon/']) assets[route] = ['text/html; charset=utf-8', analyzerHtml];
assets['/report-analyzer.mjs'] = ['text/javascript; charset=utf-8', analyzerJS];
assets['/'][1] = assets['/'][1].replace('Сейчас доступны справочные материалы и примеры расчётов. Регистрация, загрузка реальных отчётов и оплата будут доступны после завершения проверки безопасности.', 'Загрузите собственный CSV/XLSX: анализ выполняется в вашем браузере, без передачи файлов серверу. Облачные кабинеты и оплата пока недоступны.')
  .replace('Посмотрите пример расчёта без подключения API. Загрузка собственных файлов пока недоступна.', 'Загрузите свой CSV или XLSX для локального анализа без подключения API.')
  .replace('href="/for-wildberries/">Wildberries — работа с отчётами', 'href="/reports/wb/">Wildberries — загрузить отчёт')
  .replace('href="/for-ozon/">Ozon — работа с отчётами', 'href="/reports/ozon/">Ozon — загрузить отчёт');
for (const [route, platform] of [['/for-wildberries/', 'wb'], ['/for-ozon/', 'ozon']]) {
  const page = assets[route][1];
  assets[route][1] = page.replace('</header>', '</header><div style="padding:16px;text-align:center"><a class="primary" href="/reports/' + platform + '/">Загрузить свой CSV/XLSX ↗</a></div>');
}
assets['/'][1] = await readFile('report-home.html', 'utf8');
for (const route of ['/ru/', '/by/']) {
  assets[route][1] = assets[route][1].replace('</header>', '</header><div style="padding:16px;text-align:center"><a class="primary" href="/reports/wb/">Wildberries — анализ отчёта</a> · <a class="primary" href="/reports/ozon/">Ozon — анализ отчёта</a></div>');
}
const { parseCSV, money, calculate } = await import('./report-analyzer.mjs');
assert.deepEqual(parseCSV('id;gross;payout\n1;"1 000,50";850,25\n2;200,00;190,00'), [['id','gross','payout'],['1','1 000,50','850,25'],['2','200,00','190,00']]);
assert.equal(money('(1 000,05)'), -100005n);
assert.throws(() => money('12,345'));
const calc = calculate([['id','expected','actual'],['A','100,01','99,99'],['B','200','190'],['C','bad','10']],1,{id:0,expected:1,actual:2});
assert.equal(calc.entries.length,2);
assert.equal(calc.errors.length,1);
assert.equal(calc.diff,1002n);
assert.equal(calc.pairs,2);
assert.deepEqual(parseCSV('ID\tПродажи\n1\t12,34'), [['ID','Продажи'],['1','12,34']]);
const profitTest = calculate([['payout','cost','expenses'],['1000,25','600','50'],['20','','0'],['-100','-60','0']],1,{payout:0,cost:1,expenses:2});
assert.equal(profitTest.profit,31025n);
assert.equal(profitTest.profitRows,2);
assert.equal(profitTest.entries[1].net,null);
assert.equal(calculate([['payout'],['10']],1,{payout:0}).profitEnabled,false);
assert(!assets['/'][1].includes('2 847 320'));
assert(assets['/'][1].includes('/reports/wb/') && assets['/'][1].includes('/reports/ozon/'));
await writeFile('worker.mjs', prefix + JSON.stringify(assets) + ';' + source.slice(lineEnd));
const { default: worker } = await import('./worker.mjs');
for (const route of ['/', '/demo/', '/for-wildberries/', '/for-ozon/', '/privacy/', '/terms/', '/tools/margin/', '/reports/wb/', '/reports/ozon/']) {
  const result = await worker.fetch(new Request('https://sellerguard.invalid' + route), {});
  assert.equal(result.status, 200, route);
  assert((await result.text()).includes('SELLERGUARD'), route);
}
const protectedReview = await worker.fetch(new Request('https://sellerguard.invalid/review/'), { SELLERGUARD_REVIEW_CREDENTIAL_SHA256: '0'.repeat(64) });
assert.equal(protectedReview.status, 401, 'Review authentication must remain protected');
console.log('Public asset and review auth smoke checks passed.');
