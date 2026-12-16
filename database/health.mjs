import { setTimeout as delay } from 'node:timers/promises';

const attempts = Number(process.argv[2]) || 1;
for (let n = 0; n < attempts; n++) {
  try {
    const response = await fetch('http://127.0.0.1:3116/api/health', { signal: AbortSignal.timeout(4500) });
    const data = await response.json().catch(() => null);
    if (response.ok && data?.status === 'ok' && data.service === 'wengu-spring' && data.database === 'mysql')
      process.exit(0);
    if (response.status < 500) process.exit(2);
  } catch {
    /* 启动期间暂未监听端口 */
  }
  if (n + 1 < attempts) await delay(500);
}
process.exit(1);
