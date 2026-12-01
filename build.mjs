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
await writeFile('worker.mjs', prefix + JSON.stringify(assets) + ';' + source.slice(lineEnd));
const { default: worker } = await import('./worker.mjs');
for (const route of ['/', '/demo/', '/for-wildberries/', '/for-ozon/', '/privacy/', '/terms/', '/tools/margin/']) {
  const result = await worker.fetch(new Request('https://sellerguard.invalid' + route), {});
  assert.equal(result.status, 200, route);
  assert((await result.text()).includes('SELLERGUARD'), route);
}
const protectedReview = await worker.fetch(new Request('https://sellerguard.invalid/review/'), { SELLERGUARD_REVIEW_CREDENTIAL_SHA256: '0'.repeat(64) });
assert.equal(protectedReview.status, 401, 'Review authentication must remain protected');
console.log('Public asset and review auth smoke checks passed.');
