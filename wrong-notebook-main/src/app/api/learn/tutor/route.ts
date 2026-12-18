import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withUser } from '@/lib/api-handler';
import { badRequest, notFound, conflict } from '@/lib/api-errors';
import { prisma } from '@/lib/prisma';
import { runSerializedTransaction } from '@/lib/db-write-queue';
import { askTutor, requestSchema, patchSchema, subjectInput, solution, chatReply } from '@/lib/learn/tutor';
import { resolveImageToDataUrl } from '@/lib/media/persist';

const draftSchema = subjectInput.extend(solution.shape);
const target = (userId: string, id: string, draft: boolean) =>
    draft ? { userId, taskId: id } : { userId, errorItemId: id };
async function getContext(userId: string, id: string, draft: boolean) {
    if (draft) {
        const task = await prisma.importTask.findFirst({
            where: { id, userId, status: 'review', tutorThread: { isNot: null } },
        });
        if (!task?.result) return null;
        const parsed = draftSchema.safeParse(JSON.parse(task.result));
        if (!parsed.success) return null;
        return { ...parsed.data, taskId: id, updatedAt: task.updatedAt.toISOString(), originalImageUrl: task.imageData };
    }
    const item = await prisma.errorItem.findFirst({
        where: { id, OR: [{ subject: { userId } }, { userId, subjectId: null }] },
        select: {
            questionText: true,
            wrongAnswerText: true,
            answerText: true,
            analysis: true,
            mistakeAnalysis: true,
            originalImageUrl: true,
            updatedAt: true,
        },
    });
    return item
        ? {
              ...item,
              questionText: item.questionText || '',
              wrongAnswerText: item.wrongAnswerText || '',
              updatedAt: item.updatedAt.toISOString(),
          }
        : null;
}
export const GET = withUser(async (req, { user }) => {
    const query = new URL(req.url).searchParams,
        id = query.get('id') || '',
        draft = query.get('draft') === '1';
    const current = await getContext(user.id, id, draft);
    if (!current) return notFound();
    const messages = await prisma.tutorMessage.findMany({
        where: { thread: target(user.id, id, draft) },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 80,
        select: { content: true, role: true, suggestion: true, baseVersion: true },
    });
    return NextResponse.json({
        note: draft ? current : undefined,
        messages: messages.reverse().map((m) => {
            let suggestion = null;
            if (m.suggestion) {
                try {
                    suggestion = patchSchema.parse(JSON.parse(m.suggestion));
                } catch {
                    suggestion = null;
                }
            }
            return { ...m, suggestion };
        }),
    });
});
export const POST = withUser(async (req, { user }) => {
    const parsed = requestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return badRequest('INVALID_INPUT');
    const data = parsed.data,
        language = new URL(req.url).searchParams.get('lang') === 'en' ? 'en' : 'zh';
    if (data.action === 'read') {
        const result = await askTutor(user, 'read', language, {}, data.image);
        return result instanceof Response ? result : NextResponse.json(result);
    }
    if (data.action === 'solve') {
        const input = { questionText: data.questionText, wrongAnswerText: data.wrongAnswerText };
        const result = await askTutor(user, 'solve', language, input, data.image);
        if (result instanceof Response) return result;
        const note = draftSchema.parse({ ...input, ...result });
        // 学生端始终进入校对状态，手机端和旧偏好均不能触发自动入库。
        const task = await prisma.importTask.create({
            data: {
                userId: user.id,
                mode: 'review',
                status: 'review',
                language,
                inputText: data.questionText,
                imageData: data.image,
                result: JSON.stringify(note),
                finishedAt: new Date(),
                tutorThread: { create: { userId: user.id } },
            },
        });
        return NextResponse.json({ ...note, taskId: task.id, updatedAt: task.updatedAt, originalImageUrl: data.image });
    }
    const { id, draft, message, version } = data;
    const current = await getContext(user.id, id, draft);
    if (!current) return notFound();
    if (version !== current.updatedAt) return conflict('STALE');
    const where = target(user.id, id, draft);
    const history = await prisma.tutorMessage.findMany({
        where: { thread: where },
        select: { role: true, content: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 12,
    });
    const { originalImageUrl, ...question } = current;
    const image = originalImageUrl ? (await resolveImageToDataUrl(originalImageUrl)) || '' : '';
    const result = await askTutor(
        user,
        'chat',
        language,
        { ...question, history: history.reverse().map((m) => ({ ...m, content: m.content.slice(0, 4000) })), message },
        image,
    );
    if (result instanceof Response) return result;
    const reply = chatReply.parse(result);
    const saved = await runSerializedTransaction(async (tx) => {
        const active = draft
            ? await tx.importTask.findFirst({
                  where: { id, userId: user.id, updatedAt: new Date(version), status: 'review' },
              })
            : await tx.errorItem.findFirst({
                  where: {
                      id,
                      updatedAt: new Date(version),
                      OR: [{ subject: { userId: user.id } }, { userId: user.id, subjectId: null }],
                  },
              });
        if (!active) return false;
        const thread =
            (await tx.tutorThread.findFirst({ where, orderBy: { updatedAt: 'desc' } })) ??
            (await tx.tutorThread.create({ data: where }));
        await tx.tutorThread.update({ where: { id: thread.id }, data: { revision: { increment: 1 } } });
        await tx.tutorMessage.create({ data: { threadId: thread.id, role: 'user', content: message } });
        await tx.tutorMessage.create({
            data: {
                threadId: thread.id,
                role: 'assistant',
                content: reply.content,
                baseVersion: version,
                suggestion: reply.suggestion ? JSON.stringify(reply.suggestion) : null,
            },
        });
        return true;
    });
    return saved ? NextResponse.json({ ...reply, baseVersion: version }) : conflict('STALE');
});

export const PATCH = withUser(async (req, { user }) => {
    const parsed = z
        .object({ id: z.string(), version: z.iso.datetime(), patch: patchSchema })
        .safeParse(await req.json().catch(() => null));
    if (!parsed.success) return badRequest('INVALID_INPUT');
    const { id, version, patch } = parsed.data;
    const current = await getContext(user.id, id, true);
    if (!current) return notFound();
    const note = draftSchema.parse({ ...current, ...patch }),
        updatedAt = new Date();
    const saved = await prisma.importTask.updateMany({
        where: { id, userId: user.id, status: 'review', updatedAt: new Date(version) },
        data: { result: JSON.stringify(note), updatedAt },
    });
    return saved.count ? NextResponse.json({ updatedAt }) : conflict('STALE');
});
export const DELETE = withUser(async (req, { user }) => {
    const id = new URL(req.url).searchParams.get('id') || '';
    const result = await prisma.importTask.deleteMany({
        where: { id, userId: user.id, status: 'review', tutorThread: { isNot: null } },
    });
    return result.count ? NextResponse.json({ ok: true }) : notFound();
});
