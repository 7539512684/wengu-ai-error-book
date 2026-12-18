/** 离线练习只计算明确的一元整系数方程，不猜测自然语言题意。 */
export function equation(question: string, wrong: string, english = false) {
    const input = question
        .replace(/\s/g, '')
        .replace(/^(?:请)?(?:求解|解方程|解|solve)\s*[:：]?\s*/i, '')
        .replace(/[。？?]$/, '')
        .replace(/＋/g, '+')
        .replace(/[−－]/g, '-')
        .replace('²', '^2')
        .replace('＝', '=');
    const found = /^([+-]?\d{0,5})x(\^2(?:[+-]\d{0,5}x)?)?([+-]\d{1,5})?=([+-]?\d{1,5})$/i.exec(input);
    if (!found) return null;
    const coef = (x: string) => (x === '-' ? -1 : x === '+' || !x ? 1 : Number(x));
    const quad = found[2] !== undefined,
        a = coef(found[1]),
        b = quad ? (found[2] === '^2' ? 0 : coef(found[2].slice(2, -1))) : Number(found[3] || 0),
        c = Number(found[3] || 0) - Number(found[4]),
        d = b * b - 4 * a * c;
    if (!a || (quad && (d < 0 || !Number.isInteger(Math.sqrt(d))))) return null;
    const roots = quad ? [(-b - Math.sqrt(d)) / (2 * a), (-b + Math.sqrt(d)) / (2 * a)] : [(Number(found[4]) - b) / a];
    if (!roots.every(Number.isInteger)) return null;
    const list = [...new Set(roots)].sort((x, y) => x - y);
    const answerText = list.map((x) => 'x = ' + x).join(english ? ' or ' : ' 或 ');
    const steps = quad
        ? [
              english ? 'Calculate the discriminant and apply the quadratic formula.' : '先求判别式，再代入求根公式。',
              'Δ = (' + b + ')² − 4 × (' + a + ') × (' + c + ') = ' + d,
              'x = (' + -b + ' ± √' + d + ') / (' + 2 * a + ')',
              answerText,
          ]
        : [
              english ? 'Subtract the constant from both sides.' : '等式两边同时减去常数项。',
              a + 'x = ' + found[4] + ' − (' + b + ') = ' + (Number(found[4]) - b),
              english ? 'Divide both sides by ' + a + '.' : '两边同时除以 ' + a + '。',
              answerText,
          ];
    const check = list.map((x) => input.replace('^2', '²').replaceAll(/x/gi, '(' + x + ')')).join(english ? ', ' : '，');
    const analysis =
        steps.join('\n\n') + '\n\n' + (english ? 'Check by substitution. ' : '代回原式验算，等式成立。') + check;
    const alternate =
        quad && a === 1 && Number(found[4]) === 0
            ? (english ? 'Factor the polynomial. ' : '用因式分解，令每个因式分别为零。') +
              roots.map((x) => '(x ' + (x < 0 ? '+ ' : '− ') + Math.abs(x) + ')').join('') +
              ' = 0\n\n' +
              answerText
            : analysis;
    const wrongNumbers =
        wrong
            .replace(/[−－]/g, '-')
            .replace(/\s/g, '')
            .match(/-?\d+(?:\.\d+)?/g)
            ?.map(Number) || [];
    const negative = quad && list.length === wrongNumbers.length && list.every((x) => x > 0 && wrongNumbers.includes(-x));
    return {
        answerText,
        analysis,
        alternate,
        subject: '数学',
        knowledgePoints: [
            quad ? (english ? 'Quadratic equations' : '一元二次方程') : english ? 'Linear equations' : '一元一次方程',
        ],
        mistakeAnalysis: negative
            ? english
                ? 'Check the signs when isolating x.'
                : '检查移项时的正负号。令 x − a = 0 时，解为 x = a。'
            : '',
        errorType: negative ? '概念理解' : '待确认',
        local: true,
    };
}
