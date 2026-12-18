import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { withUser } from '@/lib/api-handler';
import { badRequest } from '@/lib/api-errors';
import { getAppTimeZone } from '@/lib/config';
import { getDayRange, formatDateTime, dateInputToISOString } from '@/lib/date-time';
import { resolveNotebookForSubject } from '@/lib/notebook-resolver';
import { prisma } from '@/lib/prisma';
import { subjects } from '@/lib/learn/model';
import { learnMode } from '@/lib/learn/mode';

const keys: Record<string, string> = {
    math: '数学',
    english: '英语',
    physics: '物理',
    chinese: '语文',
    chemistry: '化学',
    biology: '生物',
    history: '历史',
    geography: '地理',
    politics: '政治',
    science: '科学',
};
function category(b: { name: string; subjectKey: string | null }) {
    return keys[b.subjectKey || ''] || subjects.find((x) => b.name.includes(x)) || '其他';
}
const query = z.object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    subject: z.string().max(100).optional(),
    cause: z.string().max(100).optional(),
    q: z.string().trim().max(200).optional(),
    tag: z.string().max(200).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(15),
    stats: z.literal('1').optional(),
});
export const GET = withUser(async (req, { user }) => {
    const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!parsed.success) return badRequest('INVALID_FILTER');
    const { from, to, subject, cause, q, tag, page, limit, stats } = parsed.data;
    const tz = getAppTimeZone(),
        now = new Date(),
        today = formatDateTime(now, 'yyyy-MM-dd', tz);
    const start = from ? getDayRange(new Date(dateInputToISOString(from, tz)), tz).start : getDayRange(now, tz, -6).start;
    const end = getDayRange(to ? new Date(dateInputToISOString(to, tz)) : now, tz).end;
    if ((from || stats) && (start >= end || (stats && end.getTime() - start.getTime() > 367 * 86400000)))
        return badRequest('INVALID_RANGE');
    const books = (
        await prisma.subject.findMany({
            where: { userId: user.id },
            select: { id: true, name: true, subjectKey: true },
            orderBy: { createdAt: 'asc' },
        })
    ).map((b) => ({ ...b, subject: category(b) }));
    const bookMap = new Map(books.map((b) => [b.id, b.subject]));
    const ids = books.filter((b) => !subject || b.subject === subject).map((b) => b.id);
    const where: Prisma.ErrorItemWhereInput = {
        OR: [{ subjectId: { in: ids } }, ...(!subject || subject === '其他' ? [{ userId: user.id, subjectId: null }] : [])],
        createdAt: { gte: from || stats ? start : undefined, lt: to || stats ? end : undefined },
        tags: tag ? { some: { name: tag } } : undefined,
        AND: [
            ...(cause
                ? [
                      cause === '待确认'
                          ? { OR: [{ errorType: null }, { errorType: '' }, { errorType: cause }] }
                          : { errorType: cause },
                  ]
                : []),
            ...(q
                ? [
                      {
                          OR: [
                              { questionText: { contains: q } },
                              { mistakeAnalysis: { contains: q } },
                              { tags: { some: { name: { contains: q } } } },
                          ],
                      },
                  ]
                : []),
        ],
    };
    if (stats) {
        const days = new Map<string, number>(),
            perSubject = new Map<string, { name: string; count: number; mastered: number }>();
        const causes = new Map<string, number>(),
            tags = new Map<string, number>();
        for (let d = start; d < end; d = getDayRange(d, tz).end) days.set(formatDateTime(d, 'yyyy-MM-dd', tz), 0);
        let total = 0,
            mastered = 0,
            cursor: string | undefined;
        for (;;) {
            const rows: {
                id: string;
                createdAt: Date;
                subjectId: string | null;
                errorType: string | null;
                masteryLevel: number;
                tags: { name: string }[];
            }[] = await prisma.errorItem.findMany({
                where,
                orderBy: { id: 'asc' },
                take: 500,
                ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
                select: {
                    id: true,
                    createdAt: true,
                    subjectId: true,
                    errorType: true,
                    masteryLevel: true,
                    tags: { select: { name: true } },
                },
            });
            for (const r of rows) {
                const date = formatDateTime(r.createdAt, 'yyyy-MM-dd', tz),
                    name = bookMap.get(r.subjectId || '') || '其他',
                    type = r.errorType || '待确认',
                    done = Number(r.masteryLevel === 2);
                const part = perSubject.get(name) || { name, count: 0, mastered: 0 };
                part.count++;
                part.mastered += done;
                perSubject.set(name, part);
                total++;
                mastered += done;
                days.set(date, (days.get(date) || 0) + 1);
                causes.set(type, (causes.get(type) || 0) + 1);
                for (const t of new Set(r.tags.map((v) => v.name))) tags.set(t, (tags.get(t) || 0) + 1);
            }
            if (rows.length < 500) break;
            cursor = rows[rows.length - 1].id;
        }
        const pairs = (m: Map<string, number>) => Array.from(m, ([name, count]) => ({ name, count }));
        const rank = (a: { count: number }, b: { count: number }) => b.count - a.count;
        return NextResponse.json({
            total,
            mastered,
            days: pairs(days),
            subjects: [...perSubject.values()].sort(rank),
            causes: pairs(causes).sort(rank),
            tags: pairs(tags).sort(rank).slice(0, 8),
        });
    }
    const [rows, total, drafts] = await Promise.all([
        prisma.errorItem.findMany({
            where,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: limit,
            skip: (page - 1) * limit,
            select: {
                id: true,
                createdAt: true,
                questionText: true,
                subjectId: true,
                masteryLevel: true,
                tags: { select: { name: true } },
            },
        }),
        prisma.errorItem.count({ where }),
        prisma.importTask.findMany({
            where: { userId: user.id, status: 'review', tutorThread: { isNot: null } },
            orderBy: { updatedAt: 'desc' },
            take: 30,
            select: { id: true, inputText: true },
        }),
    ]);
    return NextResponse.json({
        items: rows.map((r) => ({
            id: r.id,
            subject: bookMap.get(r.subjectId || '') || '其他',
            masteryLevel: r.masteryLevel,
            questionText: r.questionText?.slice(0, 230) || '…',
            tags: r.tags,
            date: formatDateTime(r.createdAt, 'yyyy-MM-dd', tz),
            time: formatDateTime(r.createdAt, 'HH:mm', tz),
        })),
        books,
        total,
        today,
        ...learnMode(),
        drafts: drafts.map((d) => ({ ...d, inputText: d.inputText?.slice(0, 60) })),
    });
});
export const POST = withUser(async (req, { user }) => {
    const parsed = z.object({ subject: z.enum(subjects) }).safeParse(await req.json().catch(() => null));
    if (!parsed.success) return badRequest('INVALID_SUBJECT');
    const name = parsed.data.subject;
    const books = await prisma.subject.findMany({
        where: { userId: user.id },
        select: { id: true, name: true, subjectKey: true },
    });
    const existing = books.find((b) => category(b) === name);
    return NextResponse.json(existing ?? (await resolveNotebookForSubject(user.id, name)));
});
