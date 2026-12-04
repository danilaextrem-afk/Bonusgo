// YDB Serverless connection validation. Never loads or records credentials.
const EXPECTED_HOST = 'ydb.serverless.yandexcloud.net';
const EXPECTED_PORT = '2135';
const PATH_PATTERN = /^\/ru-central1\/[A-Za-z0-9-]{5,64}\/[A-Za-z0-9-]{5,64}$/;
const fail = message => { throw new Error(message); };

export function parseYdbConfig(env = process.env) {
  const conn = String(env.YDB_CONNECTION_STRING || '').trim();
  const endpointInput = String(env.YDB_ENDPOINT || '').trim();
  const databaseInput = String(env.YDB_DATABASE || '').trim();
  if (!conn && (!endpointInput || !databaseInput)) fail('Укажите YDB_CONNECTION_STRING либо YDB_ENDPOINT вместе с YDB_DATABASE.');
  if (conn && (endpointInput || databaseInput)) fail('Используйте один способ конфигурации YDB, а не оба одновременно.');
  let endpoint, database;
  if (conn) {
    let url;
    try { url = new URL(conn); } catch { fail('Неверный формат YDB_CONNECTION_STRING.'); }
    if (url.protocol !== 'grpcs:' || url.username || url.password || url.hash || url.pathname !== '/' ||
        url.hostname !== EXPECTED_HOST || url.port !== EXPECTED_PORT ||
        [...url.searchParams.keys()].length !== 1 || !url.searchParams.has('database')) {
      fail('Нужен защищённый YDB Serverless URL вида grpcs://ydb.serverless.yandexcloud.net:2135/?database=/ru-central1/.../...');
    }
    endpoint = `grpcs://${url.hostname}:${url.port}`;
    database = url.searchParams.get('database');
  } else {
    if (endpointInput !== `grpcs://${EXPECTED_HOST}:${EXPECTED_PORT}`) fail('Укажите TLS-адрес YDB Serverless без пути и без дополнительных параметров.');
    endpoint = endpointInput;
    database = databaseInput;
  }
  if (!PATH_PATTERN.test(database)) fail('Недопустимый путь базы YDB: ожидается /ru-central1/<folder-id>/<database-id>.');
  if (env.YDB_METADATA_CREDENTIALS !== undefined && !['0','1'].includes(String(env.YDB_METADATA_CREDENTIALS))) {
    fail('YDB_METADATA_CREDENTIALS должен быть 0 или 1.');
  }
  const metadata = String(env.YDB_METADATA_CREDENTIALS || '') === '1';
  const tokenFile = String(env.YDB_IAM_TOKEN_FILE || '').trim();
  if (metadata && tokenFile) fail('Выберите один способ авторизации YDB: metadata или IAM token file.');
  if (tokenFile && (tokenFile.includes('\0') || tokenFile.includes('\n'))) fail('Недопустимый путь к файлу IAM-токена.');
  const authMode = metadata ? 'metadata' : tokenFile ? 'iam-token-file' : 'not-configured';
  return { endpoint, database, authMode, tokenFile };
}

export function buildYdbWhoamiArgs(config) {
  if (!config || !config.endpoint || !config.database) fail('Не настроен адрес YDB.');
  if (config.authMode === 'not-configured') fail('Нет авторизации YDB. В Yandex Cloud используйте YDB_METADATA_CREDENTIALS=1.');
  const args = ['--endpoint',config.endpoint,'--database',config.database];
  if (config.authMode === 'metadata') args.push('--use-metadata-credentials');
  else if (config.authMode === 'iam-token-file' && config.tokenFile) args.push('--iam-token-file',config.tokenFile);
  else fail('Неподдерживаемый режим авторизации YDB.');
  args.push('discovery','whoami');
  return args;
}

export function safeYdbReport(config) {
  // Deliberately omit database IDs, service-account IDs, IAM tokens, and file paths.
  return { connectionFormat: 'YDB Serverless + TLS', endpoint: config.endpoint,
    databasePath: '/ru-central1/<folder-id>/<database-id>', authMode: config.authMode,
    connected: false, note: 'Проверка формата не подключается к YDB и не проверяет права доступа.' };
}
