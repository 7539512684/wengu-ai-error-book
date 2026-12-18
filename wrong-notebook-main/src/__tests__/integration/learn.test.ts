// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { compare } from 'bcryptjs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const shared = vi.hoisted(() => ({
    db: undefined as PrismaClient | undefined,
    id: 'student',
    key: '',
    mail: vi.fn(),
    record: vi.fn(),
    quota: vi.fn(),
}));
vi.mock('@/lib/prisma', () => ({
    get prisma() {
        return shared.db;
    },
}));
vi.mock('next-auth', () => ({
    getServerSession: async () => ({ user: { id: shared.id, email: shared.id + '@example.org', role: 'user' } }),
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: shared.mail }) }));
vi.mock('@/lib/ai-quota', () => ({ consumeAiQuota: shared.quota }));
vi.mock('@/lib/ai/account-provider', () => ({
    getAiAccountProvider: () => ({ resolveConfig: async () => null, record: shared.record }),
}));
vi.mock('@/lib/mastery', async (original) => ({
    ...(await original<typeof import('@/lib/mastery')>()),
    scheduleMasteryEvaluation: vi.fn(),
}));
vi.mock('@/lib/config', async (original) => {
    const config = await original<typeof import('@/lib/config')>();
    return {
        ...config,
        getAppTimeZone: () => 'Asia/Shanghai',
        getAppConfig: () => ({
            aiProvider: 'volcengine',
            volcengine: {
                apiKey: shared.key,
                baseUrl: 'https://ark.example.test/api/v3',
                model: 'doubao-seed-2-1-pro-260915',
            },
        }),
    };
});
import { GET as overview, POST as createBook } from '@/app/api/learn/route';
import { GET, POST, PATCH } from '@/app/api/learn/tutor/route';
import { POST as confirm } from '@/app/api/import-tasks/[id]/confirm/route';
import { POST as recover } from '@/app/api/recovery/route';
import { example } from '@/lib/learn/model';

let db: PrismaClient, root: string;
const request = (body?: object, path = '/api/learn/tutor') =>
    new Request('http://localhost' + path, {
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
        headers: { 'Content-Type': 'application/json' },
    });
beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'wengu-study-'));
    const file = join(root, 'test.db');
    writeFileSync(file, '');
    const url = 'file:' + file;
    execFileSync(process.execPath, [resolve('node_modules/prisma/build/index.js'), 'migrate', 'deploy'], {
        env: { ...process.env, DATABASE_URL: url },
        stdio: 'pipe',
    });
    shared.db = db = new PrismaClient({ datasources: { db: { url } } });
    for (const id of ['student', 'peer'])
        await db.user.create({ data: { id, email: id + '@example.org', password: 'test-only' } });
}, 120000);
afterEach(() => {
    shared.id = 'student';
    shared.key = '';
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});
afterAll(async () => {
    await db?.$disconnect();
    if (root) rmSync(root, { recursive: true, force: true, maxRetries: 4 });
});
describe('温故学生工作区', () => {
    it('先校对、再追问、采纳后确认，重复确认只保存一题，对话随题保留', async () => {
        vi.stubEnv('WENGU_LOCAL_MATH', 'true');
        const { id: subjectId } = await (await createBook(request({ subject: '数学' }))).json();
        const response = await POST(
            request({ action: 'solve', questionText: example, wrongAnswerText: 'x = -2 或 x = -3' }),
        );
        expect(response.status).toBe(200);
        const draft = await response.json();
        expect(draft.answerText).toBe('x = 2 或 x = 3');
        expect(await db.errorItem.count()).toBe(0);
        const id = draft.taskId,
            version = draft.updatedAt;
        const chat = { action: 'chat', draft: true, id, version, message: '换一种解法' };
        shared.id = 'peer';
        expect((await POST(request(chat))).status).toBe(404);
        expect((await GET(request(undefined, '/?draft=1&id=' + id))).status).toBe(404);
        shared.id = 'student';
        const reply = await (await POST(request(chat))).json();
        expect(reply.suggestion.analysis).toContain('因式分解');
        const patch = { id, version, patch: { analysis: reply.suggestion.analysis } };
        expect((await PATCH(request(patch))).status).toBe(200);
        expect((await PATCH(request(patch))).status).toBe(409);
        const current = await (await GET(request(undefined, '/?draft=1&id=' + id))).json();
        expect(current.note.mistakeAnalysis).toContain('正负号');
        const save = () =>
            confirm(request({ ...current.note, subjectId, recognizedGradeSemester: null }), {
                params: Promise.resolve({ id }),
            });
        const saved = await save();
        expect(saved.status).toBe(201);
        const item = await saved.json();
        expect((await save()).status).toBe(200);
        expect(await db.errorItem.count()).toBe(1);
        const detail = await (await GET(request(undefined, '/?id=' + item.id))).json();
        expect(detail.messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant']);
        expect((await db.errorItem.findUniqueOrThrow({ where: { id: item.id } })).analysis).toContain('因式分解');
        const filter =
            '/?q=' +
            encodeURIComponent('方程') +
            '&cause=' +
            encodeURIComponent('概念理解') +
            '&subject=' +
            encodeURIComponent('数学');
        const list = await (await overview(request(undefined, filter))).json();
        expect(list.total).toBe(1);
        expect(
            (
                await (
                    await overview(request(undefined, filter + '&from=' + list.today + '&to=' + list.today + '&stats=1'))
                ).json()
            ).days,
        ).toEqual([{ name: list.today, count: 1 }]);
        shared.id = 'peer';
        expect((await (await overview(request(undefined, '/?stats=1'))).json()).total).toBe(0);
        expect((await GET(request(undefined, '/?id=' + item.id))).status).toBe(404);
    });
    it('豆包图文与追问使用同一套渠道和限额，不向外网发请求', async () => {
        shared.key = 'test-only';
        shared.record.mockResolvedValue(undefined);
        const transport = vi.fn<typeof fetch>();
        vi.stubGlobal('fetch', transport);
        const image =
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        const questionText = '求 3 的平方。';
        const respond = (value: object) =>
            transport.mockResolvedValueOnce(
                Response.json({
                    id: 'demo',
                    model: 'doubao-seed-2-1-pro-260915',
                    choices: [
                        { index: 0, finish_reason: 'stop', message: { role: 'assistant', content: JSON.stringify(value) } },
                    ],
                }),
            );
        shared.quota.mockResolvedValueOnce(new Response(null, { status: 403 }));
        expect((await POST(request({ action: 'read', image }))).status).toBe(403);
        expect(transport).not.toHaveBeenCalled();
        respond({ questionText });
        const read = await POST(request({ action: 'read', image }));
        expect(read.status).toBe(200);
        expect((await read.json()).questionText).toBe(questionText);
        expect(String(transport.mock.calls[0][0])).toBe('https://ark.example.test/api/v3/chat/completions');
        const payload = JSON.parse(String(transport.mock.calls[0][1]?.body));
        expect(payload.model).toBe('doubao-seed-2-1-pro-260915');
        expect(payload.messages[1].content).toContainEqual(
            expect.objectContaining({ type: 'image_url', image_url: expect.objectContaining({ url: image }) }),
        );
        respond({
            subject: '数学',
            answerText: '9',
            analysis: '3 × 3 = 9',
            knowledgePoints: ['平方'],
            mistakeAnalysis: '猜测',
            errorType: '计算错误',
        });
        const draft = await (await POST(request({ action: 'solve', questionText }))).json();
        expect(draft.mistakeAnalysis).toBe('');
        expect(draft.errorType).toBe('待确认');
        respond({ content: '3 个 3 相加。', suggestion: { analysis: '3 + 3 + 3 = 9' } });
        const reply = await (
            await POST(
                request({
                    action: 'chat',
                    draft: true,
                    id: draft.taskId,
                    version: draft.updatedAt,
                    message: '换个角度解释',
                }),
            )
        ).json();
        expect(reply.suggestion).toEqual({ analysis: '3 + 3 + 3 = 9' });
        expect(String(transport.mock.calls[2][1]?.body)).toContain(questionText);
        expect(transport).toHaveBeenCalledTimes(3);
    });
    it('邮件重置链接只能使用一次，数据库不保存原文', async () => {
        vi.stubEnv('SMTP_URL', 'smtp://mail.example.test');
        vi.stubEnv('MAIL_FROM', 'study@example.org');
        vi.stubEnv('NEXTAUTH_URL', 'http://localhost');
        expect((await recover(request({ email: 'peer@example.org' }))).status).toBe(200);
        const token = shared.mail.mock.calls[0][0].text.split('#reset=')[1];
        expect(token).toHaveLength(64);
        const link = await db.passwordResetToken.findUniqueOrThrow({ where: { userId: 'peer' } });
        expect(link.digest).not.toBe(token);
        const input = { token, password: 'example-reset' };
        expect((await recover(request(input))).status).toBe(200);
        expect((await recover(request(input))).status).toBe(400);
        expect(await compare(input.password, (await db.user.findUniqueOrThrow({ where: { id: 'peer' } })).password)).toBe(
            true,
        );
    });
});
