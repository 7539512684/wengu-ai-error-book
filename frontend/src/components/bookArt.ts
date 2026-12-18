import { shallowReactive } from 'vue';
import { api } from '../state';
import type { Overview } from '../model';
export type Book = Overview['subjects'][number];
export const num = (n: number) => String(n).padStart(2, '0');
export const clamp = (v: number) => Math.min(1, Math.max(0, v));
export const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const bookInfo = (book: Book, zh: boolean) => {
  const total = book.count,
    due = total - book.mastered,
    rate = total ? Math.round((100 * book.mastered) / total) : 0;
  return zh
    ? '共 ' + total + ' 道 · 待复习 ' + due + ' 道 · 掌握率 ' + rate + '%'
    : total + ' notes · ' + due + ' pending · ' + rate + '% mastered';
};
const designs = ['数学', '英语', '物理', '化学', '语文', '地理'];
export const inks = [
  '#333469',
  '#f3bd48',
  '#08544e',
  '#683d97',
  '#bd392b',
  '#1a60a0',
  '#547037',
  '#97492d',
  '#633153',
  '#21272a',
];
const foils = ['#fff6de', '#281e41', '#f2f9c0', '#ffefdb', '#fff3d5', '#e6f8fc'];
const titles = ['Mathematics', 'English', 'Physics', 'Chemistry', 'Chinese', 'Geography'];
export const cloths = ['#12645d', '#21294c', '#834072', '#984424', '#326394', '#435432'];
const englishNames: Record<string, string> = {
  历史: 'History',
  政治: 'Politics',
  生物: 'Biology',
  科学: 'Science',
  音乐: 'Music',
  美术: 'Art',
  信息技术: 'Computing',
  计算机: 'Computing',
  日语: 'Japanese',
  法语: 'French',
  经济学: 'Economics',
  高等数学: 'Calculus',
  编程: 'Coding',
  道法: 'Civics',
  计算机网络: 'Networks',
  数据结构: 'Data Structures',
  概率论: 'Probability',
  体育: 'Sports',
};
const printed = new Map<string, string>();
// Photo bytes stay out of list responses. Fetch once per book revision.
const images = shallowReactive(new Map<string, HTMLImageElement>());
const pending = new Map<string, Promise<HTMLImageElement>>();
export function imageKey(book: Book) {
  return book.id + '-' + book.revision;
}
export async function loadPhoto(book: Book) {
  const key = imageKey(book);
  if (!book.id || book.design !== 'photo' || images.has(key)) return images.get(key);
  if (pending.has(key)) return pending.get(key);
  const task = (async () => {
    const { photo } = await api<{ photo: string }>('/library/' + book.id + '/cover');
    const image = new Image();
    image.src = photo;
    await image.decode();
    if (images.size >= 40) images.delete(images.keys().next().value!);
    images.set(key, image);
    return image;
  })();
  pending.set(key, task);
  try {
    return await task;
  } finally {
    pending.delete(key);
  }
}
export function recommendedTone(name: string) {
  const known = [...designs, '生物', '历史', '音乐', '编程'].indexOf(name);
  return known >= 0 ? known : [...name].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 17) % 10;
}
export function jacket(book: Book, index: number, preview?: HTMLCanvasElement) {
  const { name, cloth } = book;
  const hash = Array.from(name).reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 0);
  const design = designs.indexOf(name);
  const id =
    book.design === 'geo'
      ? 9
      : design >= 0
        ? design
        : name === '生物'
          ? 6
          : name === '历史'
            ? 7
            : ['编程', '计算机', '信息技术'].includes(name)
              ? 8
              : 9;
  const base =
    (book.tone != null ? inks[book.tone] : cloth != null ? cloths[cloth] : inks[recommendedTone(name)]) ||
    inks[0];
  const ivory = base === inks[1] ? '#281e41' : base === inks[2] ? '#f2f9c0' : '#fff6de';
  const title = titles[design] || (Object.hasOwn(englishNames, name) ? englishNames[name] : 'Notebook');
  const photo = book.design === 'photo' ? preview || images.get(imageKey(book)) : undefined;
  if (book.id && book.design === 'photo' && !photo) void loadPhoto(book).catch(() => {});
  const key = JSON.stringify([name, index, base, id, book.pattern, photo ? imageKey(book) : '']);
  let image = preview ? undefined : printed.get(key);
  if (!image) {
    image = printCover(id, base, ivory, title, name, index, book.pattern || 0, hash, photo);
    if (!preview) {
      if (printed.size >= 40) printed.delete(printed.keys().next().value!);
      printed.set(key, image);
    }
  }
  return { title, base, ivory, image };
}
// Render once per design. The grid, halftone and paper grain stay fixed while the binding moves.
function printCover(
  id: number,
  base: string,
  ivory: string,
  title: string,
  subject: string,
  index: number,
  pattern: number,
  hash: number,
  photo?: CanvasImageSource,
) {
  const sheet = document.createElement('canvas');
  sheet.width = 600;
  sheet.height = 900;
  const c = sheet.getContext('2d', { willReadFrequently: true })!,
    tau = 2 * Math.PI;
  let seed = id + 450;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const lemon = '#edf69e',
    peach = '#ff724a';
  const fill = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const dot = (x: number, y: number, r: number, color: string | CanvasGradient) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fill();
  };
  const orbit = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    a: number,
    color = ivory,
    w = 2,
    start = 0,
    end = tau,
  ) => {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.beginPath();
    c.ellipse(x, y, rx, ry, a, start, end);
    c.stroke();
  };
  const stroke = (p: number[][], color: string, w = 2, solid = false) => {
    c.lineWidth = w;
    c.strokeStyle = color;
    c.beginPath();
    p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    if (solid) {
      c.fillStyle = color;
      c.closePath();
      c.fill();
    } else c.stroke();
  };
  const label = (txt: string, x: number, y: number, font: string, ink = ivory, max = 500) => {
    c.fillStyle = ink;
    c.font = font;
    c.fillText(txt, x, y, max);
  };
  const arrow = (x: number, y: number, u: number, v: number, ink: string, w = 4) => {
    c.save();
    c.translate(u, v);
    c.rotate(Math.atan2(v - y, u - x));
    stroke(
      [
        [-Math.hypot(u - x, v - y), 0],
        [0, 0],
      ],
      ink,
      w,
    );
    stroke(
      [
        [-21, -8],
        [1, 0],
        [-21, 8],
      ],
      ink,
      w,
    );
    c.restore();
  };
  const screen = (x: number, y: number, r: number, ink: string, spacing = 7) => {
    for (let i = -r; i < r; i += spacing)
      for (let j = -r; j < r; j += spacing) {
        if (i * i + j * j < r * r)
          dot(x + i, y + j, Math.max(0.3, (1 + (i - j * 0.55) / r) * spacing * 0.28), ink);
      }
  };
  function globe(x: number, y: number, r: number, lit: string, edge: string) {
    const grad = c.createRadialGradient(x - r * 0.42, y - r * 0.5, 0.12 * r, x, y, r);
    grad.addColorStop(0, lit);
    grad.addColorStop(0.57, lit);
    grad.addColorStop(1, edge);
    dot(x, y, r, grad);
    screen(x, y, r, base, Math.max(3, r / 17));
    orbit(x, y, r, r, 0, lit, 1.5);
  }
  function ticks(x: number, y: number, r: number, start: number, end: number, ink: string) {
    for (let i = 0; i <= 75; i++) {
      let a = start + ((end - start) * i) / 75,
        l = i % 5 === 0 ? 17 : 7;
      stroke(
        [
          [x + r * Math.cos(a), y + r * Math.sin(a)],
          [x + (r + l) * Math.cos(a), y + (r + l) * Math.sin(a)],
        ],
        ink,
        i % 5 === 0 ? 2.1 : 1.3,
      );
    }
  }
  fill(base, 0, 0, 600, 900);
  c.save();
  c.lineJoin = 'round';
  c.lineCap = 'round';
  if (id === 0 || id === 1 || id === 5) {
    for (let i = 0; i < 900; i += 35) {
      fill(ivory + '18', i + 15, 0, 1.2, 900);
      fill(ivory + '18', 0, i, 600, 1.2);
    }
  }
  if (photo) {
    c.drawImage(photo, 0, 0, 600, 900);
    const glaze = c.createLinearGradient(0, 0, 0, 900);
    for (const [t, a] of [
      [0, 'df'],
      [0.26, '03'],
      [0.53, '01'],
      [0.79, 'dc'],
      [1, 'ff'],
    ] as const)
      glaze.addColorStop(t, base + a);
    c.fillStyle = glaze;
    c.fillRect(0, 0, 600, 900);
  } else if (id === 0) {
    const a = [347, 137],
      b = [65, 427],
      d = [340, 572],
      e = [547, 416],
      k = [285, 315];
    orbit(314, 360, 239, 239, 0, ivory + '90', 1.2);
    ticks(314, 360, 239, -1.32, 0.13, ivory);
    ticks(314, 360, 239, 1.89, 3.38, ivory);
    orbit(308, 380, 303, 96, -0.43, ivory + 'a9', 2.4);
    stroke([b, k, e], ivory + 'b0');
    stroke([a, k, d], ivory + 'b0');
    stroke([a, b, d], lemon + '36', 1, true);
    stroke([a, e, d], lemon + 'bb', 1, true);
    c.save();
    stroke([a, e, d], lemon + '14', 1, true);
    c.clip();
    for (let x = 320; x < 570; x += 7)
      for (let y = 131; y <= 575; y += 7) dot(x, y, Math.max(0.65, 3.25 - (y - 120) / 170), base);
    c.restore();
    const interp = (p: number[], q: number[], t: number) => p.map((n, j) => n + (q[j] - n) * t);
    for (let i = 1; i < 14; i++) {
      const t = i / 14;
      stroke([interp(a, b, t), interp(a, d, t), interp(a, e, t)], lemon + 'bd', 1.6);
      stroke([a, interp(b, d, t)], lemon + 'db', 1.6);
    }
    stroke([a, b, d, e, a, d], lemon, 4);
    [a, b, d, e].forEach((p) => dot(p[0], p[1], 6, ivory));
    orbit(308, 380, 303, 96, -0.43, ivory, 2.5, 0, Math.PI);
    arrow(62, 558, 539, 208, peach, 6);
    dot(310, 376, 10, peach);
  } else if (id === 1) {
    [194, 265, 476, 508].forEach((y) =>
      stroke(
        [
          [0, y],
          [600, y],
        ],
        ivory + '70',
        1.8,
      ),
    );
    c.setLineDash([5, 8]);
    stroke(
      [
        [0, 355],
        [600, 355],
      ],
      ivory + '90',
      1.8,
    );
    c.setLineDash([]);
    orbit(279, 370, 270, 133, -0.62, '#fff5d2', 3);
    for (let i = 25; i >= 0; i--) {
      const tone = i > 0 ? (i % 5 ? '#e26232' : ivory) : ivory;
      label('A', 43 + i * 0.86, 470 + i * 1.5, 'bold 398px Georgia,serif', tone);
      label('a', 282 + i * 0.86, 470 + i * 1.5, 'bold 360px Georgia,serif', tone);
    }
    stroke(
      [
        [65, 528],
        [540, 528],
      ],
      ivory,
      2,
    );
    arrow(532, 157, 532, 463, ivory, 3);
    arrow(532, 465, 532, 156, ivory, 3);
    label('æ', 112, 236, 'italic 80px Georgia,serif', '#fff6d6');
    dot(449, 180, 33, peach);
    screen(449, 180, 33, ivory);
    label('a   b   c     /     x   y   z', 148, 591, 'italic 38px Georgia,serif');
  } else if (id === 2) {
    for (let i = 0; i < 55; i++) dot(random() * 600, 106 + random() * 485, random() * 2.6, ivory + '8c');
    orbit(321, 355, 226, 226, 0, ivory + '88', 1.4);
    ticks(321, 355, 226, -1.72, 0.47, ivory);
    orbit(312, 365, 292, 100, -0.66, ivory, 2.4);
    orbit(312, 365, 272, 78, -0.66, ivory + '99', 1.3);
    for (let i = 0; i < 7; i++) {
      const a = 3.48 - i * 0.34;
      const x = 312 + 231 * Math.cos(a) + 61 * Math.sin(a),
        y = 365 - 179 * Math.cos(a) + 79 * Math.sin(a);
      globe(x, y, 9 + i * 3.6, lemon, '#98c04b');
    }
    globe(371, 306, 131, lemon, '#85bc56');
    for (let i = 1; i < 7; i++) orbit(371, 306, 131, i * 18.71, -1.02, base + 'b8', 1.3);
    orbit(312, 365, 292, 100, -0.66, ivory, 2.5, 0.2, 2.95);
    arrow(64, 554, 514, 134, peach, 5);
    dot(246, 388, 10, peach);
  } else if (id === 3) {
    for (let i = -2; i < 7; i++)
      for (let j = -1; j < 7; j++) {
        const x = i * 99,
          y = j * 114 + (i % 2) * 57;
        stroke(
          Array.from({ length: 7 }, (_, k) => [
            x + 66 * Math.cos((tau * k) / 6),
            y + 66 * Math.sin((tau * k) / 6),
          ]),
          ivory + '22',
          1.5,
        );
      }
    orbit(302, 359, 242, 242, 0, ivory + '99', 1.2);
    orbit(302, 359, 265, 128, 0.51, ivory, 2);
    const atoms: [number, number, number, string][] = [
      [149, 209, 59, '#ffb8de'],
      [447, 174, 50, lemon],
      [481, 407, 66, '#ffb8de'],
      [216, 528, 62, lemon],
      [78, 385, 33, ivory],
    ];
    for (const [x, y, r, ink] of atoms) {
      stroke(
        [
          [290, 340],
          [x, y],
        ],
        '#321b59',
        31,
      );
      stroke(
        [
          [293, 337],
          [x + 3, y - 3],
        ],
        ivory,
        20,
      );
      globe(x, y, r, ink, '#d87b96');
    }
    globe(290, 340, 96, ivory, '#bb9bd6');
    orbit(302, 359, 265, 128, 0.51, ivory, 3, 0, Math.PI);
    dot(500, 555, 13, lemon);
  } else if (id === 4) {
    dot(404, 266, 120, '#ffcf64');
    for (let i = 0; i < 60; i++) {
      const y = 238 + i * 4;
      fill(base + '8a', 300, y, 240, 1 + i * 0.045);
    }
    for (let i = 0; i < 6; i++) {
      const mountain = [];
      for (let x = -3; x < 607; x += 3) {
        let y =
          328 +
          i * 46 +
          52 * Math.sin(x / 94 + i * 0.94) +
          15 * Math.sin(x / 31 + i) +
          Math.sin(x / 7) * 4 +
          random() * 4;
        mountain.push([x, y]);
      }
      stroke(
        [...mountain, [610, 632], [-6, 632]],
        ['#fee5ac', '#f6ae6b', '#f28653', '#bf4836', '#812b30', '#361e36'][i],
        1,
        true,
      );
      for (let j = 0; j < 8; j++)
        stroke(
          mountain.map(([x, y]) => [x, y + j * 6]),
          ivory + '62',
          1.3,
        );
    }
    for (let i = 0; i < 4; i++) {
      const x = 93 + i * 42,
        y = 204 - i * 15 + 12 * Math.cos(i);
      c.beginPath();
      c.moveTo(x - 15, y - 6);
      c.quadraticCurveTo(x - 4, y - 6, x, y + 4);
      c.quadraticCurveTo(x + 2, y - 3, x + 19, y - 5);
      c.strokeStyle = ivory;
      c.lineWidth = 3;
      c.stroke();
    }
    fill(base, 0, 612, 600, 21);
  } else if (id === 5) {
    c.translate(300, 354);
    c.rotate(-0.33);
    const r = 206;
    dot(0, 0, r, '#69c9d7');
    screen(0, 0, r, '#007da3');
    c.save();
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    c.clip();
    stroke(
      [
        [-214, -164],
        [-84, -184],
        [-63, -149],
        [8, -155],
        [27, -123],
        [66, -125],
        [74, -153],
        [141, -136],
        [200, -102],
        [113, -83],
        [159, -42],
        [105, -20],
        [88, 36],
        [55, -19],
        [30, 22],
        [8, 11],
        [11, -28],
        [-26, -51],
        [-70, -57],
        [-77, -28],
        [-117, -26],
        [-97, -63],
        [-161, -91],
      ],
      lemon,
      1,
      true,
    );
    stroke(
      [
        [-126, -18],
        [-50, -25],
        [-20, 35],
        [28, 49],
        [-8, 90],
        [-36, 165],
        [-69, 151],
        [-87, 70],
        [-144, 39],
      ],
      lemon,
      1,
      true,
    );
    stroke(
      [
        [97, 103],
        [163, 69],
        [184, 148],
        [119, 176],
        [89, 137],
      ],
      lemon,
      1,
      true,
    );
    for (let i = -6; i <= 6; i++) fill(base + 'c0', -r, r * Math.sin(i * 0.233), r * 2, 2);
    for (let i = 1; i <= 7; i++) orbit(0, 0, r * Math.sin(0.2244 * i), r, 0, base, 2);
    fill(base + 'af', 0, -r, 2, r * 2);
    c.restore();
    arrow(0, 268, 0, -249, ivory, 3);
    orbit(0, 0, r, r, 0, ivory, 3);
    ticks(0, 0, 215, 0.1, 2.82, ivory);
    orbit(0, 0, 275, 83, 0, ivory, 3, 0, Math.PI);
    dot(-227, 46, 16, peach);
  } else if (id === 6) {
    c.translate(300, 356);
    c.rotate(0.61);
    orbit(0, 0, 220, 220, 0, ivory + 'ab');
    for (let j = -14; j <= 14; j++) {
      const y = j * 16,
        x = Math.cos(j * 0.26) * 109;
      stroke(
        [
          [-x, y],
          [x, y],
        ],
        ivory + 'ad',
        3,
      );
      dot(-x, y, 10, lemon);
      dot(x, y, 10, '#ffaf85');
    }
    ticks(0, 0, 220, -1.25, 2.1, ivory);
  } else if (id === 7) {
    c.translate(300, 356);
    dot(48, -67, 140, '#ffc766');
    screen(48, -67, 140, base);
    fill(base, -220, -120, 440, 355);
    for (let j = -2; j <= 2; j++) {
      const x = j * 83;
      fill(ivory, x - 26, -32, 52, 185);
      for (let t = -2; t <= 2; t++) fill(base, x + t * 9, -30, 3, 182);
      fill(ivory, x - 33, -49, 66, 13);
      fill(ivory, x - 33, 157, 66, 13);
    }
    stroke(
      [
        [-243, -69],
        [0, -174],
        [243, -69],
        [-243, -69],
      ],
      ivory,
      10,
    );
    stroke(
      [
        [-183, -84],
        [0, -155],
        [183, -84],
        [-183, -84],
      ],
      ivory,
      3,
    );
    for (let j = 0; j < 3; j++) fill(ivory, -218 - j * 12, 181 + j * 16, 436 + j * 24, 9);
  } else if (id === 8) {
    c.translate(300, 356);
    for (let x = -12; x < 13; x++)
      for (let y = -10; y <= 10; y++) if (random() > 0.65) fill(ivory + '40', x * 20, y * 20, 12, 12);
    label('</>', -250, 64, 'bold 252px monospace', lemon);
    stroke(
      [
        [-240, 133],
        [176, 133],
      ],
      ivory,
      5,
    );
    fill(peach, 173, 104, 52, 32);
  } else {
    const phase = hash % 7;
    for (let x = 14; x < 600; x += 24) for (let y = 115; y < 625; y += 24) dot(x, y, 1.5, ivory + '57');
    c.translate(300, 356);
    c.rotate(-0.45);
    orbit(0, 0, 222, 222, 0, ivory + 'aa', 2);
    ticks(0, 0, 226, -1.1, 2.85, ivory);
    if (pattern === 1) {
      for (let t = 0; t < 28; t++) {
        c.rotate(0.055);
        c.strokeStyle = t % 6 ? ivory + 'bb' : lemon;
        c.lineWidth = 2;
        c.strokeRect(-158 + t * 3, -158 + t * 3, 316 - 6 * t, 316 - 6 * t);
      }
    } else if (pattern === 2) {
      for (let t = -10; t <= 10; t++)
        orbit(0, t * 17, Math.sqrt(1 - (t * t) / 121) * 195, 54, 0.1, t % 5 ? ivory : lemon, 2.3);
    } else
      for (let i = 0; i < 33; i++) {
        const angle = (tau * i) / 33;
        orbit(
          Math.cos(angle) * 99,
          Math.sin(angle) * 99,
          120,
          43 + phase * 9,
          angle * 0.5 + phase,
          ivory + 'cf',
          2.4,
        );
      }
    dot(0, 0, 42, lemon);
    screen(0, 0, 42, base, 5);
    dot(205, -84, 20, peach);
  }
  c.restore();
  label('温故', 44, 68, 'bold 29px "Microsoft YaHei",sans-serif');
  label('/   WENGU', 116, 67, 'bold 22px Arial,sans-serif');
  c.textAlign = 'right';
  label(num(index + 1), 554, 70, 'bold 35px Arial,sans-serif');
  c.textAlign = 'left';
  label(title, 38, 736, '900 100px Arial,sans-serif', ivory, 500);
  label(subject + '错题本', 46, 836, 'bold 41px "Microsoft YaHei",sans-serif');
  c.beginPath();
  c.moveTo(45, 764);
  c.quadraticCurveTo(217, 747, Math.min(555, 41 + title.length * 45), 756);
  c.lineWidth = 6;
  c.strokeStyle = id === 4 ? '#ffd173' : peach;
  c.stroke();
  const raster = c.getImageData(0, 0, 600, 900),
    pix = raster.data;
  for (let i = 0; i < pix.length; i += 4) {
    const delta = (random() + random() - 1) * 45 + (i % 12 === 0 ? 3 : -1);
    pix[i] += delta;
    pix[i + 1] += delta;
    pix[i + 2] += delta;
  }
  c.putImageData(raster, 0, 0);
  return sheet.toDataURL('image/jpeg', 0.935);
}
