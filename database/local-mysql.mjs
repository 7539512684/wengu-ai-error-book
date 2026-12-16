// 本机演示独立实例，只初始化本项目新建的数据目录。不会操作系统已有的 MySQL 服务。
import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, 'backend', '.env');
const port = 3316;
const base = process.env.MYSQL_HOME || 'D:\\mysql';
const server = join(base, 'bin', 'mysqld.exe');
const home = join(process.env.LOCALAPPDATA || root, 'WenguStudy');
const data = join(home, 'data');
const setup = join(home, 'initial.sql');
const log = join(home, 'mysql.log');
const conf = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
const secret = () => randomBytes(32).toString('hex');
function listening() {
  return new Promise((done) => {
    const s = connect({ port, host: '127.0.0.1' });
    s.once('connect', () => {
      s.end();
      done(true);
    });
    s.once('error', () => done(false));
  });
}
async function main() {
  if (conf && !conf.includes('WENGU_LOCAL_INSTANCE=true')) {
    console.log('使用 backend/.env 中指定的外部 MySQL。');
    return;
  }
  if (await listening()) {
    if (!conf || !existsSync(join(data, 'auto.cnf'))) throw Error('3316 端口已被其他实例占用，请检查数据库设置。');
    console.log('MySQL 已运行。');
    return;
  }
  if (!existsSync(server)) throw Error('请配置 MYSQL_HOME，或在 backend/.env 中指定已有的 MySQL 数据库。');
  const common = [
    '--no-defaults',
    '--basedir=' + base,
    '--datadir=' + data,
    '--log-error=' + log,
    '--skip-log-bin',
  ];
  if (!conf) {
    if (existsSync(data) || existsSync(setup))
      throw Error('发现已有数据目录，停止自动初始化。请恢复原来的 backend/.env。');
    mkdirSync(home, { recursive: true });
    const userPassword = secret(),
      adminPassword = secret();
    const init = spawnSync(server, [...common, '--initialize'], { windowsHide: true });
    if (init.status !== 0) throw Error('初始化失败，请检查 ' + log);
    writeFileSync(join(home, 'admin.local'), adminPassword, { flag: 'wx', mode: 0o600 });
    writeFileSync(
      setup,
      [
        "ALTER USER 'root'@'localhost' IDENTIFIED BY '" + adminPassword + "';",
        'CREATE DATABASE IF NOT EXISTS wengu CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;',
        "CREATE USER IF NOT EXISTS 'wengu'@'127.0.0.1' IDENTIFIED BY '" + userPassword + "';",
        "GRANT SELECT,INSERT,UPDATE,DELETE,CREATE,INDEX,REFERENCES ON wengu.* TO 'wengu'@'127.0.0.1';",
      ].join('\n') + '\n',
      { flag: 'wx', mode: 0o600 },
    );
    writeFileSync(
      envFile,
      [
        'WENGU_LOCAL_INSTANCE=true',
        'DB_PORT=3316',
        'DB_NAME=wengu',
        'DB_USER=wengu',
        'DB_PASSWORD=' + userPassword,
        'VOLCENGINE_API_KEY=',
        'VOLCENGINE_MODEL=doubao-seed-2-1-pro-260915',
        'SMTP_HOST=',
        'SMTP_USERNAME=',
        'SMTP_PASSWORD=',
        'MAIL_FROM=',
        '',
      ].join('\n'),
      { flag: 'wx', mode: 0o600 },
    );
  }
  if (!existsSync(join(data, 'auto.cnf'))) throw Error('本地数据目录缺失，请检查 ' + data);
  const args = [
    ...common,
    '--mysqlx=OFF',
    '--bind-address=127.0.0.1',
    '--port=' + port,
    '--innodb-buffer-pool-size=64M',
    '--max-connections=32',
  ];
  if (existsSync(setup)) args.push('--init-file=' + setup);
  const db = spawn(server, args, { windowsHide: true, stdio: 'ignore', detached: true });
  db.unref();
  for (let i = 0; i < 100; i++) {
    if (db.exitCode !== null) break;
    if (await listening()) {
      if (existsSync(setup)) unlinkSync(setup);
      console.log('已启动本机独立 MySQL，端口 ' + port);
      return;
    }
    await delay(250);
  }
  throw Error('MySQL 未就绪，请检查 ' + log);
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
