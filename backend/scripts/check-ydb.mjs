#!/usr/bin/env node
import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {parseYdbConfig,buildYdbWhoamiArgs,safeYdbReport} from './ydb-config.mjs';

const flags = process.argv.slice(2);
if (flags.length > 1 || (flags.length === 1 && flags[0] !== '--live')) {
  console.error('Использование: npm run check:ydb [-- --live]');
  process.exit(2);
}
try {
  const config = parseYdbConfig(process.env);
  if (!flags.includes('--live')) {
    console.log(JSON.stringify(safeYdbReport(config),null,2));
  } else {
    if (config.authMode === 'iam-token-file' && !existsSync(config.tokenFile)) {
      throw new Error('Локальный файл IAM-токена не найден. Не копируйте токен в чат или исходный код.');
    }
    const args = buildYdbWhoamiArgs(config);
    // No shell: credentials are never interpolated into command strings or printed.
    const result = spawnSync('ydb',args,{encoding:'utf8',timeout:20_000,maxBuffer:100_000,stdio:['ignore','pipe','pipe']});
    if (result.error?.code === 'ENOENT') throw new Error('YDB CLI не установлен. Установите его в своей доверенной среде.');
    if (result.error || result.status !== 0) throw new Error('YDB не подтвердила доступ. Проверьте IAM-права, авторизацию и сеть в защищённой среде.');
    console.log(JSON.stringify({connected:true,authMode:config.authMode,check:'discovery whoami',note:'Проверены соединение и идентичность; таблицы SELLERGUARD ещё НЕ мигрированы в YDB.'},null,2));
  }
} catch(error) {
  // Never output the raw endpoint/connection string, exception stack, stdout or stderr of ydb CLI.
  console.error('YDB check: '+error.message);
  process.exitCode=1;
}
