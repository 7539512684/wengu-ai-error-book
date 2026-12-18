import { describe, expect, it } from 'vitest';
import { equation } from '@/lib/learn/equation';
import { example } from '@/lib/learn/model';

describe('本地方程练习', () => {
    it('兼容图片识别产生的空格和全角符号', () => {
        expect(equation('解 方 程： 2x ＋ 8 ＝ 20。', '')?.answerText).toBe('x = 6');
        expect(equation('−x + 7 = 2', '')?.answerText).toBe('x = 5');
    });
    it('返回不同解法，未提供作答时不推断错因', () => {
        const original = equation(example, '');
        expect(original?.analysis).toContain('Δ');
        expect(original?.alternate).toContain('(x − 2)(x − 3)');
        expect(original?.mistakeAnalysis).toBe('');
        expect(equation(example, 'x = -2 或 x = -3')?.mistakeAnalysis).toContain('正负号');
        expect(equation('x² = 4', '')?.answerText).toBe('x = -2 或 x = 2');
        expect(equation('x² − 6x + 9 = 0', '')?.answerText).toBe('x = 3');
    });
    it('拒绝无法可靠计算的输入，不对自然语言问题给出虚拟答案', () => {
        for (const input of ['0x=1', 'x² + x + 2=0', 'x + 1 = 2 或 3', '三角形的内角和是多少？', '2x=1'])
            expect(equation(input, '')).toBeNull();
    });
});
