import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Coordinates are local to the book: the spine lies on Z and Y is the page normal.
const width = 3.04,
  depth = 3.95,
  segments = 40;
const tau = 2 * Math.PI;
const wave = (t: number, seconds: number) => Math.sin((t * tau) / seconds);
const arch = (u: number) => 0.435 * Math.sin(Math.PI * u * 0.93) + u * 0.22;
function texture(paint: (ctx: CanvasRenderingContext2D) => void) {
  const surface = document.createElement('canvas');
  surface.width = 512;
  surface.height = 640;
  paint(surface.getContext('2d')!);
  const map = new T.CanvasTexture(surface);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function paper(side: number, printed: boolean) {
  return texture((c) => {
    const shade = c.createLinearGradient(0, 0, 512, 0);
    shade.addColorStop(0, '#948baf');
    shade.addColorStop(0.055, '#e4d8ed');
    shade.addColorStop(0.23, '#fff6f4');
    shade.addColorStop(0.54, '#fffefb');
    shade.addColorStop(1, side > 0 ? '#ffedde' : '#a2deff');
    c.fillStyle = shade;
    c.fillRect(0, 0, 512, 640);
    if (!printed) return;
    if (side < 0) {
      c.translate(512, 0);
      c.scale(-1, 1);
    }
    c.lineCap = 'round';
    function line(x: number, y: number, length: number, color: string, weight: number) {
      c.strokeStyle = color;
      c.lineWidth = weight;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + length, y);
      c.stroke();
    }
    const x = side > 0 ? 76 : 54;
    line(x, 98, 174, side > 0 ? '#283aa4' : '#263383', 22);
    if (side < 0) {
      const sun = c.createRadialGradient(156, 191, 2, 255, 279, 178);
      sun.addColorStop(0, '#ffebb0');
      sun.addColorStop(0.28, '#ffac27');
      sun.addColorStop(0.63, '#fb4081');
      sun.addColorStop(1, '#333fcb');
      c.fillStyle = sun;
      c.beginPath();
      c.arc(220, 306, 144, 0, tau);
      c.fill();
      c.strokeStyle = 'white';
      c.lineWidth = 8;
      c.beginPath();
      c.ellipse(220, 306, 196, 39, -0.55, 0, tau);
      c.stroke();
      c.beginPath();
      c.arc(339, 192, 18, 0, tau);
      c.fillStyle = '#233075';
      c.fill();
      line(x, 510, 310, '#8592ba', 11);
      line(x, 558, 230, '#8592ba', 11);
      return;
    }
    const lengths = [324, 345, 244, 306, 330, 281, 195];
    for (let i = 0; i < 7; i++) {
      const y = 176 + i * 60;
      if (side === 1 && i === 3) line(x - 4, y, 246, '#ffce54', 38);
      line(x, y, lengths[(side > 0 ? i + 2 : i) % 7], side === 1 && i === 3 ? '#8d6f38' : '#98a3c8', 11);
    }
    if (side > 0) {
      // Diffuse shadow just below the suspended nib.
      c.translate(244, 251);
      c.rotate(-0.73);
      c.scale(2.6, 0.7);
      const shadow = c.createRadialGradient(0, 0, 3, 0, 0, 96);
      shadow.addColorStop(0, '#4424514a');
      shadow.addColorStop(1, '#58243700');
      c.fillStyle = shadow;
      c.fillRect(-100, -100, 200, 200);
    }
  });
}

function material(color: string, shine = 0x101010) {
  return new T.MeshPhongMaterial({ color, specular: shine, shininess: 12 });
}
function part<M extends T.Material>(parent: T.Object3D, geo: T.BufferGeometry, mat: M, x = 0, y = 0, z = 0) {
  const mesh = new T.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
function group(parent: T.Object3D, x: number, y: number, z: number) {
  const obj = new T.Group();
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}
function sheet(
  parent: T.Object3D,
  side: number,
  height: number,
  spread: number,
  map: T.Texture,
  lift = 0,
  curl = 0,
) {
  const geom = new T.PlaneGeometry(1, 1, segments, 8);
  const mat = new T.MeshLambertMaterial({ map, side: T.DoubleSide });
  const mesh = part(parent, geom, mat);
  const p = geom.attributes.position;
  const uv = geom.attributes.uv;
  // Bend each strip around the binding, adding a travelling curl from the leading corner.
  function shape(progress = 0, direction = side) {
    const a = progress * Math.PI,
      turn = Math.sin(a);
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i);
      const angle = a + turn * (0.38 * (1 - u) + 0.12 * (v - 0.5));
      const radius = spread * u;
      const y = height + arch(u) + lift * u * u + curl * u * u * (1 - v);
      p.setXYZ(
        i,
        direction * radius * Math.cos(angle),
        y + Math.sin(angle) * radius * 0.89 - turn * 0.18 * u,
        (0.5 - v) * depth + turn * u * 0.14,
      );
    }
    p.needsUpdate = true;
    geom.computeVertexNormals();
  }
  shape();
  return { mesh, shape };
}
function pageBlock(parent: T.Group, side: number) {
  // The solid edges hold together even when the camera looks under the flying pages.
  const geo = new T.BoxGeometry(1, 1, 1, segments, 1, 1);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = side * p.getX(i) + 0.5;
    const f = p.getY(i) + 0.5;
    p.setXYZ(i, side * u * width, 0.04 + f * (0.34 + arch(u) - 0.22 * u) + 0.22 * u, p.getZ(i) * depth);
  }
  geo.computeVertexNormals();
  const pageEdges = texture((c) => {
    const gradient = c.createLinearGradient(0, 0, 0, 640);
    gradient.addColorStop(0, '#9379bc');
    gradient.addColorStop(0.5, '#f3def9');
    gradient.addColorStop(1, '#eeaab5');
    c.fillStyle = gradient;
    c.fillRect(0, 0, 512, 640);
    for (let line = 10; line < 640; line += 57) {
      c.fillStyle = '#5d457a70';
      c.fillRect(0, line, 512, 6);
      c.fillStyle = '#fffbf0';
      c.fillRect(0, line + 6, 512, 6);
    }
  });
  part(parent, geo, new T.MeshBasicMaterial({ map: pageEdges }));
  const edges = texture((c) => {
    const g = c.createLinearGradient(0, 0, 512, 0);
    g.addColorStop(0, '#928da2');
    g.addColorStop(0.24, '#e8dcca');
    g.addColorStop(1, '#f6eadb');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 640);
  });
  for (let i = 0; i < 6; i++) {
    const leaf = sheet(parent, side, 0.39 + i * 0.043, width - 0.01 - i * 0.027, edges, 0.009 * i * i);
    leaf.mesh.position.z = 0.022 * (i % 2);
    leaf.mesh.scale.z = 1 + i * 0.003;
    if (i % 2 === 0) leaf.mesh.material.color.set('#daccc0');
  }
  sheet(parent, side, 0.678, width - 0.19, paper(side, true), 0.43, side > 0 ? 0.12 : 0.06);
  const cover = part(
    parent,
    new RoundedBoxGeometry(width + 0.22, 0.185, depth + 0.34, 3, 0.085),
    material('#241583'),
    (side * (width + 0.12)) / 2,
    0.025,
    0,
  );
  cover.rotation.z = side * 0.068;
  const lining = part(
    parent,
    new RoundedBoxGeometry(width + 0.16, 0.07, depth + 0.25, 2, 0.03),
    material('#1adacc'),
    (side * (width + 0.1)) / 2,
    0.148,
    0,
  );
  lining.rotation.z = side * 0.068;
}

function bookmark(book: T.Group) {
  const geometry = new T.PlaneGeometry(1, 1, 2, 26);
  const p = geometry.attributes.position,
    uv = geometry.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i),
      v = 1 - uv.getY(i);
    const drop = Math.max(0, v - 0.42);
    p.setXYZ(
      i,
      -1.82 + u * 0.43 + drop * 0.08,
      0.41 - drop * 1.28,
      1.38 + v * 1.5 - Math.max(0, v - 0.85) * (u === 0.5 ? 1.14 : 0),
    );
  }
  geometry.computeVertexNormals();
  const ribbon = material('#ed224a');
  ribbon.side = T.DoubleSide;
  part(book, geometry, ribbon);
}

function pencil(parent: T.Object3D) {
  const pen = group(parent, 2.38, 1.6, 2.5);
  const ring = (top: number, bottom: number, h: number, y: number, col: string, n = 32) => {
    const item = part(pen, new T.CylinderGeometry(top, bottom, h, n), material(col), 0, y);
    item.rotation.y = 0.2;
  };
  ring(0.192, 0.192, 2.8, 0, '#ff7e0b', 8);
  ring(0.195, 0.195, 0.075, 1.32, '#ffbc1c', 8);
  ring(0.185, 0.035, 0.53, -1.665, '#ffe0ad', 8);
  ring(0.066, 0.005, 0.21, -1.97, '#162941', 8);
  ring(0.197, 0.197, 0.29, 1.535, '#314067');
  for (const y of [1.41, 1.48, 1.61, 1.68]) ring(0.202, 0.202, 0.028, y, '#ffdf81');
  ring(0.185, 0.185, 0.24, 1.82, '#ff6755');
  const cap = part(pen, new T.SphereGeometry(0.185, 26, 16), material('#ff6755'), 0, 1.94);
  cap.scale.y = 0.47;
  return pen;
}

function memo(parent: T.Object3D) {
  const card = group(parent, -0.53, 1.94, -1.3);
  const map = texture((c) => {
    c.fillStyle = '#fffdf1';
    c.fillRect(0, 0, 512, 640);
    c.fillStyle = '#0ca5b2';
    c.fillRect(0, 0, 512, 98);
    for (let i = 0; i < 3; i++) {
      c.fillStyle = '#b3bfcc';
      c.fillRect(162, 190 + i * 135, i === 2 ? 146 : 250, 20);
      c.beginPath();
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.lineWidth = 18;
      c.strokeStyle = i === 2 ? '#bbc8ca' : '#127483';
      c.moveTo(62, 189 + i * 135);
      c.lineTo(89, 218 + i * 135);
      c.lineTo(133, 164 + i * 135);
      c.stroke();
    }
  });
  const geo = new T.PlaneGeometry(1.38, 1.64, 14, 14);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, -0.21 * p.getY(i) ** 2 + 0.14 * p.getX(i) ** 2);
  geo.computeVertexNormals();
  part(card, geo, new T.MeshLambertMaterial({ map, side: T.DoubleSide }));
  return card;
}

export function createScene(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return;
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-5, 5, 3.5, -3.5, 0.1, 60);
  camera.position.set(0, 0, 16);
  const sun = new T.DirectionalLight(0xffeddf, 2.19);
  sun.position.set(-4, 7, 4);
  const fill = new T.DirectionalLight(0xc6eaff, 1.05);
  fill.position.set(4, 2, -3);
  scene.add(sun, fill, new T.HemisphereLight(0xfffaff, 0xb8c6ee, 1.73));
  const root = group(scene, 0, 0, 0);
  const book = group(root, -0.12, -0.94, 0);
  pageBlock(book, -1);
  pageBlock(book, 1);
  const spine = part(book, new T.CylinderGeometry(0.2, 0.2, depth + 0.26, 28), material('#134979'), 0, 0.03);
  spine.rotation.x = Math.PI / 2;
  bookmark(book);
  const turning = sheet(book, 1, 0.71, width - 0.2, paper(1, false), 0.47);
  turning.mesh.frustumCulled = false;
  const pen = pencil(root),
    card = memo(root);
  const hoop = part(root, new T.TorusGeometry(0.51, 0.133, 28, 68), material('#4445e5'), -3.43, 1.34, -1.5);
  const ball = (r: number, col: string, x: number, y: number, z: number) =>
    part(root, new T.SphereGeometry(r, 40, 28), material(col, 0x242424), x, y, z);
  const sky = ball(0.37, '#00c1d6', -3.98, -1.53, 3);
  const gold = ball(0.21, '#ffad14', 3.99, -0.55, 2.2);
  const coral = ball(0.2, '#ff6043', 0.92, 2.46, -1.2);
  const dot = ball(0.1, '#faffff', -2.18, 2.5, 0);
  const resources = new Set<{ dispose: () => void }>();
  scene.traverse((node) => {
    if (node instanceof T.Mesh) {
      resources.add(node.geometry);
      resources.add(node.material);
      if (node.material.map) resources.add(node.material.map);
    }
  });
  return {
    resize(w: number) {
      renderer.setSize(w, Math.round(0.7 * w), false);
    },
    draw(t: number, dx: number, dy: number, progress: number, direction: number) {
      book.position.y = -0.94 + 0.082 * wave(t, 5);
      book.rotation.set(
        0.722 + dy * 0.036 + 0.013 * wave(t, 6.3),
        -0.32 + dx * 0.055,
        -0.016 + wave(t, 7) * 0.012,
        'ZXY',
      );
      pen.position.y = 1.56 + 0.14 * wave(t + 0.1, 5.8);
      pen.rotation.set(0.14, 0.15 * wave(t, 5), -0.67 + 0.052 * wave(t, 8.4));
      card.position.y = 2.01 + 0.126 * wave(t + 1.5, 6.7);
      card.rotation.set(-0.16, 0.25 + 0.2 * wave(t, 8.4), 0.26 + 0.052 * wave(t, 5));
      hoop.position.y = 1.71 + 0.124 * wave(t + 0.76, 4.7);
      hoop.rotation.set(0.46 + 0.2 * wave(t, 13), 0.6 + 0.29 * wave(t, 16), t * 0.18);
      sky.position.y = -1.56 + 0.12 * wave(t, 4.7);
      gold.position.y = -0.55 + 0.18 * wave(t + 2, 5.6);
      coral.position.y = 2.45 + 0.11 * wave(t, 4.1);
      dot.position.y = 2.5 + 0.105 * wave(t, 5.2);
      root.rotation.set(-dy * 0.041, dx * 0.049, 0);
      root.position.set(dx * 0.079, dy * 0.07, 0);
      turning.mesh.visible = progress > 0 && progress < 1;
      if (turning.mesh.visible) turning.shape(progress, direction);
      renderer.render(scene, camera);
    },
    dispose() {
      resources.forEach((item) => item.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
