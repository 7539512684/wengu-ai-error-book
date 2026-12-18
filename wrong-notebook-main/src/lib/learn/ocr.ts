import 'server-only';
import { join } from 'node:path';
import sharp from 'sharp';
import { createWorker, OEM, PSM } from 'tesseract.js';
import { createErrorResponse } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { getErrorMessage } from '@/lib/error-message';
import { parseImageDataUrl } from '@/lib/question/question-analysis';

const log = createLogger('learn:ocr');
let jobs = 0;

/** 仅使用随应用安装的本地语言数据。每次结束后释放图片和识别进程。 */
export async function readLocalPhoto(image: string) {
    if (jobs >= 2) return createErrorResponse('OCR_BUSY', 429);
    jobs++;
    try {
        const buffer = Buffer.from(parseImageDataUrl(image).base64, 'base64');
        const input = sharp(buffer, { limitInputPixels: 12_000_000 });
        const meta = await input.metadata();
        if (!['jpeg', 'png', 'webp', 'gif', 'avif', 'heif'].includes(meta.format || ''))
            return createErrorResponse('OCR_FAILED', 400);
        const png = await input
            .rotate()
            .flatten({ background: '#fff' })
            .resize({ width: Math.min(2300, Math.max(1200, meta.width || 0)), height: 2800, fit: 'inside' })
            .grayscale()
            .normalise()
            .sharpen()
            .png()
            .toBuffer();
        const worker = await createWorker('chi_sim+eng', OEM.LSTM_ONLY, {
            cacheMethod: 'none',
            langPath: join(process.cwd(), 'public', 'ocr'),
            gzip: true,
            errorHandler: (error) => log.warn({ message: getErrorMessage(error).slice(0, 160) }, '本地识别引擎启动失败'),
        });
        try {
            await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, user_defined_dpi: '180' });
            const { data } = await worker.recognize(png);
            const text = data.text
                .trim()
                .replace(/[\t ]+/g, ' ')
                .replace(/([\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])/g, '$1');
            if (!text || text.length > 20000) return createErrorResponse('OCR_FAILED', 422);
            return { questionText: text, wrongAnswerText: '' };
        } finally {
            await worker.terminate();
        }
    } catch (error) {
        log.warn({ message: getErrorMessage(error).slice(0, 200) }, '本地图片识别失败');
        return createErrorResponse('OCR_FAILED', 422);
    } finally {
        jobs--;
    }
}
