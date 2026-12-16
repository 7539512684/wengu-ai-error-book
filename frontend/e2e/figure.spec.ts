import { test, expect } from '@playwright/test';
import { quadraticPlot } from '../src/quadratic';
const graph = (questionText: string) =>
  quadraticPlot({
    questionText,
    subject: '数学',
    knowledgePoints: ['二次函数'],
    finished: 0,
    total: 1,
    noteId: 'id',
    round: '',
  });

test('二次函数图的开口、顶点和交点符合题目，无法确认时不画曲线', () => {
  const up = graph('求函数 $y=x^2-4x+3$ 的最小值。')!;
  expect(up.y).toBeGreaterThan(up.axisY);
  expect(up.roots).toHaveLength(2);
  expect(up.roots[0]).toBeCloseTo((up.x + up.axisX) / 2);
  expect(up.path).toContain(' 40Q');
  const down = graph('求 $f(x) = −x^{2} − 2x + 1$ 的最大值。')!;
  expect(down.x).toBeLessThan(down.axisX);
  expect(down.y).toBeLessThan(down.axisY);
  expect(down.path).toContain(' 200Q');
  expect(graph('y=x²+4')?.roots).toEqual([]);
  for (const ambiguous of [
    '已知顶点，求二次函数',
    'y=ax^2+3',
    'y=0x^2+x',
    'y=x^2+1/x',
    '$y=x^2$ 和 $y=-x^2$',
    'y=x^2+3x^3',
  ])
    expect(graph(ambiguous)).toBeUndefined();
});
