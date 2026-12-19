// 一键启动：按需重建 → 启动本机 MySQL → 启动 Spring Boot → 就绪后打开浏览器。
// 用法：双击 启动项目.cmd，或在项目根目录执行 node start.mjs [--rebuild|--no-build]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

const root = dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.APP_PORT || 3116);
const url = `http://localhost:${port}/`;
const jar = join(root, 'backend', 'target', 'wengu.jar');
const args = new Set(process.argv.slice(2));
const win = process.platform === 'win32';

const log = (text) => console.log(text);
const step = (text) => console.log('\n▶ ' + text);

function firstExisting(candidates) {
  return candidates.find((candidate) => candidate && existsSync(candidate));
}

function tool(name) {
  const jdk = firstExisting([
    process.env.JAVA_HOME && join(process.env.JAVA_HOME, 'bin', name),
    'E:\\peixun\\jdk\\bin\\' + name,
  ]);
  if (jdk) return jdk;
  return win ? name + '.exe' : name;
}

function env() {
  const next = { ...process.env };
  const jdk = firstExisting(['E:\\peixun\\jdk', process.env.JAVA_HOME]);
  if (jdk) next.JAVA_HOME = jdk;
  if (!next.MYSQL_HOME && existsSync('D:\\Java\\mysql')) next.MYSQL_HOME = 'D:\\Java\\mysql';
  return next;
}

const maven = firstExisting([
  'E:\\peixun\\IntelliJ IDEA 2025.3.3\\plugins\\maven\\lib\\maven3\\bin\\mvn.cmd',
  process.env.MAVEN_HOME && join(process.env.MAVEN_HOME, 'bin', win ? 'mvn.cmd' : 'mvn'),
]);

function listening() {
  return new Promise((done) => {
    const socket = connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.end();
      done(true);
    });
    socket.once('error', () => done(false));
  });
}

async function healthy() {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(4500),
    });
    const data = await response.json().catch(() => null);
    if (response.ok && data?.status === 'ok' && data.service === 'wengu-spring' && data.database === 'mysql')
      return 'wengu';
    return response.status < 500 ? 'other' : 'starting';
  } catch {
    return 'starting';
  }
}

function newestMtime(paths) {
  let newest = 0;
  const walk = (target) => {
    let info;
    try {
      info = statSync(target);
    } catch {
      return;
    }
    if (info.isDirectory()) {
      for (const entry of readdirSync(target)) walk(join(target, entry));
    } else if (info.mtimeMs > newest) {
      newest = info.mtimeMs;
    }
  };
  for (const target of paths) walk(target);
  return newest;
}

function run(command, commandArgs, cwd, extraEnv = {}) {
  return new Promise((done, fail) => {
    const child = spawn(command, commandArgs, {
      cwd,
      env: { ...env(), ...extraEnv },
      stdio: 'inherit',
      shell: win,
    });
    child.once('error', fail);
    child.once('exit', (code) =>
      code === 0 ? done() : fail(new Error(`${command} 退出码 ${code}`)),
    );
  });
}

async function build() {
  const frontend = join(root, 'frontend');
  if (!existsSync(join(frontend, 'node_modules'))) {
    step('前端依赖缺失，先执行 npm ci');
    await run('npm', ['ci', '--no-audit', '--no-fund'], frontend);
  }
  // esbuild 在部分机器上无法清理系统临时目录，改用项目内临时目录；失败时也要清掉。
  const temp = join(root, '.tmpbuild');
  mkdirSync(temp, { recursive: true });
  step('构建前端');
  try {
    await run('npm', ['run', 'build'], frontend, { TMPDIR: temp, TEMP: temp, TMP: temp });
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }

  if (!maven) throw new Error('找不到 Maven，请安装 Maven 3.9 或设置 MAVEN_HOME。');
  step('打包后端');
  await run(`"${maven}"`, ['-B', '-ntp', 'clean', 'package'], join(root, 'backend'));
}

async function openBrowser() {
  if (args.has('--no-open')) return;
  for (const commandArgs of [
    ['/c', 'start', '""', 'msedge.exe', url],
    ['/c', 'start', '""', url],
  ]) {
    const opened = await new Promise((done) => {
      const child = spawn('cmd.exe', commandArgs, { detached: true, stdio: 'ignore' });
      child.once('error', () => done(false));
      child.once('spawn', () => {
        child.unref();
        done(true);
      });
    });
    if (opened) return;
  }
  log('未能自动打开浏览器，请手动访问 ' + url);
}

async function startDatabase() {
  step('启动本机 MySQL');
  await run(process.execPath, [join(root, 'database', 'local-mysql.mjs')], root);
}

async function main() {
  log('温故错题本 · 启动器');
  log('项目目录 ' + root);

  if (await listening()) {
    const state = await healthy();
    if (state === 'wengu') {
      log('\n服务已在运行，直接打开 ' + url);
      await openBrowser();
      return;
    }
    if (state === 'other')
      throw new Error(`${port} 端口已被其他服务占用，请先关闭占用该端口的程序。`);
    // 端口上有旧进程但服务没起来，通常是数据库掉了。补起数据库再等一次，不要重复启动。
    log('\n端口已被占用但服务未就绪，先尝试补起数据库。');
    await startDatabase();
    for (let i = 0; i < 40; i++) {
      if ((await healthy()) === 'wengu') {
        log('\n服务已恢复：' + url);
        await openBrowser();
        return;
      }
      await delay(500);
    }
    throw new Error(
      `${port} 端口上已有进程，但服务始终未就绪。请先关闭旧的启动窗口，再重新运行本脚本。`,
    );
  }

  const sources = [
    join(root, 'frontend', 'src'),
    join(root, 'frontend', 'scripts'),
    join(root, 'frontend', 'index.html'),
    join(root, 'frontend', 'package.json'),
    join(root, 'frontend', 'vite.config.ts'),
    join(root, 'frontend', 'tsconfig.json'),
    join(root, 'backend', 'src'),
    join(root, 'backend', 'pom.xml'),
  ];
  const stale = !existsSync(jar) || newestMtime(sources) > statSync(jar).mtimeMs;
  if (args.has('--rebuild') || (stale && !args.has('--no-build'))) {
    log(
      args.has('--rebuild')
        ? '\n已指定 --rebuild，重新构建。'
        : existsSync(jar)
          ? '\n检测到源码比 wengu.jar 新，需要重新构建（前端资源打包在 jar 内）。'
          : '\n未找到 wengu.jar，需要首次构建。',
    );
    await build();
  } else {
    log('\n构建产物是最新的，跳过构建。');
  }

  await startDatabase();

  step('启动温故错题本');
  log('就绪后会自动打开浏览器。按 Ctrl+C 停止服务。');
  const server = spawn(tool('java'), ['-Dfile.encoding=UTF-8', '-jar', jar], {
    cwd: root,
    env: env(),
    stdio: 'inherit',
  });
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    server.kill();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);

  const waitForReady = (async () => {
    for (let i = 0; i < 240; i++) {
      if (server.exitCode !== null) return;
      if ((await healthy()) === 'wengu') {
        log('\n服务已就绪：' + url);
        await openBrowser();
        return;
      }
      await delay(500);
    }
    log('\n等待超时，请检查上方日志。');
  })();

  const code = await new Promise((done) => server.once('exit', done));
  await waitForReady;
  if (!stopping && code) throw new Error('服务异常退出，退出码 ' + code);
}

main().catch((error) => {
  console.error('\n启动未完成：' + (error?.message || error));
  process.exitCode = 1;
});
