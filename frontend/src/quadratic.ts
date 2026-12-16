import type { ReviewPreview } from './model';

// Only plot a single, unambiguous polynomial in standard form. Symbolic coefficients,
// higher powers, multiple equations and other notation keep the neutral illustration.
export function quadraticPlot(note?: ReviewPreview) {
  if (note?.subject !== '数学' || !note.knowledgePoints.some((t) => t.includes('二次函数'))) return;
  const parts = Array.from(note.questionText.matchAll(/\$\$?([^$\n]+?)\$\$?/g), (m) => m[1]).filter((s) =>
    s.includes('='),
  );
  const formula = (parts.length === 1 ? parts[0] : note.questionText)
    .replace(/\s/g, '')
    .replace(/−/g, '-')
    .replace(/²|\^\{2\}/g, '^2');
  const match =
    /^(?:y|f\(x\))=([+-]?(?:\d+(?:\.\d+)?)?)x\^2(?:([+-](?:\d+(?:\.\d+)?)?)x)?([+-]\d+(?:\.\d+)?)?$/.exec(
      formula,
    );
  if (!match) return;
  const coefficient = (v: string) => (v === '-' ? -1 : v === '+' || v === '' ? 1 : Number(v));
  const a = coefficient(match[1]),
    b = coefficient(match[2] ?? '0'),
    c = Number(match[3] ?? 0);
  if (!a || ![a, b, c].every((n) => Number.isFinite(n) && Math.abs(n) <= 1e6) || Math.abs(a) < 1e-6) return;

  // Fit the vertex, origin and any real roots in the illustration's 450 × 240 viewBox.
  const h = -b / (2 * a),
    k = c - (b * b) / (4 * a);
  const span = Math.max(1, Math.abs(h), 1.8 * Math.sqrt(Math.abs(k / a)));
  const sx = 120 / span;
  const sy = 160 / (Math.abs(a) * span * span + Math.max(0, Math.sign(a) * k));
  const x = 225 + (h * sx) / 4,
    y = (a > 0 ? 40 : 200) + a * span * span * sy;
  const axisX = x - h * sx,
    axisY = y + k * sy;
  const edgeY = a > 0 ? 40 : 200;
  const rootOffset = Math.sqrt(-k / a) * sx;
  return {
    formula,
    x,
    y,
    axisX,
    axisY,
    path: `M${x - 120} ${edgeY}Q${x} ${2 * y - edgeY} ${x + 120} ${edgeY}`,
    roots: rootOffset > 6 ? [x - rootOffset, x + rootOffset] : [],
    labelX: h < 0 ? x - 180 : x + 115,
    labelY: a > 0 ? 86 : 122,
  };
}
