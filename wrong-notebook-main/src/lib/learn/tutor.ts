import 'server-only';
import { z } from 'zod';
import type { User } from '@prisma/client';
import { getAIService } from '@/lib/ai';
import { consumeAiQuota } from '@/lib/ai-quota';
import { extractJsonObject } from '@/lib/ai/json';
import { tutorInstruction } from '@/lib/ai/prompts/learn';
import { learnMode } from './mode';
import { parseImageDataUrl } from '@/lib/question/question-analysis';
import { createErrorResponse } from '@/lib/api-errors';
import { isValidOriginalImageUrl } from '@/lib/question/input-limits';
import { subjects, causes } from './model';
import { equation } from './equation';
import { readLocalPhoto } from './ocr';

const photo = z
    .string()
    .max(10000000)
    .refine((v) => !v || (v.startsWith('data:image/') && isValidOriginalImageUrl(v)));
export const subjectInput = z.object({
    questionText: z.string().trim().min(1).max(20000),
    wrongAnswerText: z.string().max(20000).default(''),
});
const suggestion = z.object({
    answerText: z.string().trim().min(1).max(20000),
    analysis: z.string().trim().min(1).max(50000),
    mistakeAnalysis: z.string().max(50000).default(''),
});
export const patchSchema = suggestion
    .extend({ mistakeAnalysis: z.string().trim().min(1).max(50000) })
    .partial()
    .refine((fields) => Object.values(fields).some(Boolean));
export const solution = suggestion.extend({
    subject: z.enum(subjects),
    knowledgePoints: z.array(z.string().trim().min(1).max(200)).max(20),
    errorType: z.enum(causes).catch('待确认'),
    local: z.boolean().optional(),
});
export const chatReply = z.object({ content: z.string().trim().min(1).max(50000), suggestion: patchSchema.nullish() });
export const requestSchema = z.discriminatedUnion('action', [
    z.object({ action: z.literal('read'), image: photo.refine(Boolean) }),
    subjectInput.extend({ action: z.literal('solve'), image: photo.default('') }),
    z.object({
        action: z.literal('chat'),
        message: z.string().trim().min(1).max(4000),
        id: z.string().min(1).max(200),
        draft: z.boolean(),
        version: z.iso.datetime(),
    }),
]);
export async function askTutor(
    user: User,
    action: 'read' | 'solve' | 'chat',
    language: string,
    input: { questionText?: string; wrongAnswerText?: string; message?: string; [key: string]: unknown },
    image = '',
) {
    const mode = learnMode();
    if (action === 'read' && mode.localOcr) return readLocalPhoto(image);
    if (action !== 'read' && mode.local) {
        const result = equation(input.questionText || '', input.wrongAnswerText || '', language === 'en');
        if (!result) return createErrorResponse('LOCAL_ONLY', 503);
        if (action === 'solve') return result;
        const different = /换|另|different|another/i.test(input.message || '');
        const text = different ? result.alternate : result.analysis;
        const answered = different && text !== result.analysis;
        const content = answered
            ? language === 'en'
                ? 'You can also factor the polynomial.'
                : '还可以用因式分解来求根。'
            : text;
        return { content, suggestion: answered ? { analysis: text, answerText: result.answerText } : undefined };
    }
    if (mode.localOcr) image = '';
    const kind = image ? 'analyze' : 'reanswer';
    const limited = await consumeAiQuota(user, kind);
    if (limited) return limited;
    try {
        const service = await getAIService({ userId: user.id, kind });
        if (!service.tutorCompletion) return createErrorResponse('AI_UNAVAILABLE', 503);
        const raw = await service.tutorCompletion({
            task: kind,
            system: tutorInstruction(action, language),
            user: JSON.stringify(input),
            image: image ? parseImageDataUrl(image) : undefined,
        });
        const parsed = extractJsonObject(raw);
        if (action === 'read') return subjectInput.parse(parsed);
        if (action === 'chat') return chatReply.parse(parsed);
        const result = solution.parse(parsed);
        return { ...result, local: false, ...(!input.wrongAnswerText ? { mistakeAnalysis: '', errorType: '待确认' } : {}) };
    } catch {
        return createErrorResponse('AI_UNAVAILABLE', 502);
    }
}
