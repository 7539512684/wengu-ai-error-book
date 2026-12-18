import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { hash } from 'bcryptjs';
import { createTransport } from 'nodemailer';
import { z } from 'zod';
import { badRequest, createErrorResponse, tooManyRequests } from '@/lib/api-errors';
import { prisma } from '@/lib/prisma';
import { runSerializedTransaction } from '@/lib/db-write-queue';
import { RateLimiter, getClientIp } from '@/lib/rate-limit';

const limiter = new RateLimiter({ limit: 6, windowMs: 15 * 60000 });
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const request = z.union([
    z.object({ token: z.string().regex(/^[0-9a-f]{64}$/), password: z.string().min(8).max(128) }),
    z.object({ email: z.email().max(254).toLowerCase() }),
]);
export async function POST(req: Request) {
    const input = request.safeParse(await req.json().catch(() => null));
    if (!input.success) return badRequest('INVALID_REQUEST');
    const ip = getClientIp(req.headers) || 'unknown';
    if (limiter.retryAfter(ip)) return tooManyRequests(limiter.retryAfter(ip));
    limiter.hit(ip);
    if ('token' in input.data) {
        const { token, password } = input.data;
        const row = await prisma.passwordResetToken.findUnique({ where: { digest: digest(token) } });
        if (!row || row.expiresAt <= new Date()) return badRequest('EXPIRED');
        const encrypted = await hash(password, 10);
        const changed = await runSerializedTransaction(async (tx) => {
            const consumed = await tx.passwordResetToken.deleteMany({
                where: { digest: row.digest, expiresAt: { gt: new Date() } },
            });
            if (!consumed.count) return false;
            await tx.user.update({ where: { id: row.userId }, data: { password: encrypted } });
            return true;
        });
        return changed ? NextResponse.json({ ok: true }) : badRequest('EXPIRED');
    }
    const { SMTP_URL, MAIL_FROM, NEXTAUTH_URL } = process.env;
    if (!SMTP_URL || !MAIL_FROM || !NEXTAUTH_URL) return createErrorResponse('MAIL_DISABLED', 503);
    const user = await prisma.user.findUnique({ where: { email: input.data.email }, select: { id: true, isActive: true } });
    if (user?.isActive) {
        const token = randomBytes(32).toString('hex');
        const data = { digest: digest(token), expiresAt: new Date(Date.now() + 15 * 60000) };
        await prisma.passwordResetToken.upsert({
            where: { userId: user.id },
            create: { userId: user.id, ...data },
            update: data,
        });
        try {
            const url = new URL('/login', NEXTAUTH_URL);
            url.hash = 'reset=' + token;
            await createTransport(SMTP_URL).sendMail({
                from: MAIL_FROM,
                to: input.data.email,
                subject: '温故错题本 · 重置密码',
                text: '请在 15 分钟内打开以下链接重置密码。若非本人操作，请忽略此邮件。\n' + url.href,
            });
        } catch {
            await prisma.passwordResetToken.deleteMany({ where: { digest: data.digest } });
            return createErrorResponse('MAIL_FAILED', 503);
        }
    }
    return NextResponse.json({ ok: true });
}
