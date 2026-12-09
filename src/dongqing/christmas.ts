import * as THREE from 'three';
import { ModelKit } from './kit';

type Point = [number, number, number];
type Random = () => number;

const TREE_Z = 4.05;
const TWO_PI = 2 * Math.PI;
const FIR_COLORS = ['#102f29', '#14392e', '#194334', '#20503b', '#295640', '#375e44', '#45684b'];
const GOLD = '#c89149';
const GILT = '#e4b876';
const IRON = '#253837';
const PINE_WIRE = '#394735';
const VELVET = '#88313c';

/** 将随机变化锁定在这间庭院，确保每次搭建的装饰完全一致。 */
function seededRandom(seed: number): Random {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/** 合并叶簇与绸带色块，让细小的饰件共享缓冲区。 */
class ColoredSurfaces {
  private readonly batches = new Map<
    string,
    { vertices: number[]; indices: number[]; known: WeakMap<Point, number> }
  >();

  /** 将三角形添加到相同颜色的几何批次。 */
  triangle(color: string, a: Point, b: Point, c: Point): void {
    let batch = this.batches.get(color);
    if (!batch) {
      batch = { vertices: [], indices: [], known: new WeakMap<Point, number>() };
      this.batches.set(color, batch);
    }
    for (const point of [a, b, c]) {
      let index = batch.known.get(point);
      if (index === undefined) {
        index = batch.vertices.length / 3;
        batch.known.set(point, index);
        batch.vertices.push(...point);
      }
      batch.indices.push(index);
    }
  }

  /** 用顺次的顶点组成四边形。 */
  panel(color: string, a: Point, b: Point, c: Point, d: Point): void {
    this.triangle(color, a, b, c);
    this.triangle(color, a, c, d);
  }

  /** 将每组颜色写入模型，法线保留针叶折面和绸带褶皱。 */
  emit(k: ModelKit): void {
    for (const [color, batch] of this.batches) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.vertices, 3));
      geometry.setIndex(batch.indices);
      geometry.computeVertexNormals();
      k.mesh(geometry, 0, 0, 0, color);
    }
    this.batches.clear();
  }
}

/** 树腰的收分决定针叶、彩球与绕灯使用的共同轮廓。 */
function crownRadius(y: number): number {
  const t = THREE.MathUtils.clamp((y - 0.62) / 4.55, 0, 1);
  return 1.335 * Math.pow(1 - t, 0.82) + 0.018;
}

/** 建立有折脊的常绿枝片，交错齿缘在近处读作成束的细针。 */
function firSpray(
  foliage: ColoredSurfaces,
  origin: Point,
  angle: number,
  length: number,
  width: number,
  lift: number,
  shade: number,
  phase: number,
): void {
  const dx = Math.cos(angle),
    dz = Math.sin(angle);
  const ux = -dz,
    uz = dx;
  const bright = FIR_COLORS[Math.min(FIR_COLORS.length - 1, shade + 1)];
  const mid = FIR_COLORS[shade];
  let previous: [Point, Point, Point] | undefined;
  const count = 8;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const envelope = Math.sin(Math.PI * Math.pow(t, 0.82));
    const tooth = i % 2 === 0 ? 1 : 0.49;
    const w = 0.001 + width * Math.max(0, envelope) * tooth;
    const skew = Math.sin(t * 5 + phase) * width * 0.18;
    const x = origin[0] + dx * length * t + ux * skew;
    const z = origin[2] + dz * length * t + uz * skew;
    const y = origin[1] + t * lift - Math.sin(t * Math.PI) * width * 0.42;
    const ridge: Point = [x, y + w * 0.4, z];
    const left: Point = [x - ux * w, y + w * 0.08, z - uz * w];
    const right: Point = [x + ux * w, y - w * 0.07, z + uz * w];
    if (previous) {
      const [l, r, top] = previous;
      foliage.panel(bright, l, top, ridge, left);
      foliage.panel(mid, top, r, right, ridge);
    }
    previous = [left, right, ridge];
  }
}

/** 在独立枝梢后面围合树冠内膛，错层起伏的叶丛遮住贯穿树干的大块空隙。 */
function innerFoliage(foliage: ColoredSurfaces, random: Random): void {
  let previous: Point[] | undefined;
  const levels = 43,
    segments = 49;
  for (let level = 0; level <= levels; level++) {
    const fraction = level / levels;
    const y = 0.43 + 4.78 * fraction;
    const current: Point[] = [];
    const offset = 0.005 * Math.sin(level * 1.74);
    for (let j = 0; j < segments; j++) {
      const angle = (TWO_PI * j) / segments + offset;
      // 交错的梢端和阴处短枝在各方向形成不同的锯状断面。
      const fray = Math.cos(angle * 12.0 + level * 0.41) * 0.041 + Math.sin(angle * 17.0 - level * 0.94) * 0.027;
      const tier = Math.sin(y * 21.9 + 2.19 * Math.sin(angle * 4.1) + 0.82 * Math.cos(angle * 2.0));
      let r = crownRadius(y) * (0.684 + 0.107 * tier + fray + 0.021 * random());
      if (level === 0) r *= 0.75;
      const py = y + (0.05 * Math.cos(j * 2.3 + level) + 0.016 * random()) * (1 - fraction);
      current.push([Math.cos(angle) * r, py, TREE_Z + Math.sin(angle) * r]);
    }
    if (previous) {
      for (let j = 0; j < segments; j++) {
        const n = (j + 1) % segments;
        const tone = Math.min(
          5,
          Math.max(0, Math.round(2.6 + Math.sin(j * 0.52 + level * 0.89) * 0.89 + random() * 1.8 - levels * 0.008)),
        );
        foliage.triangle(FIR_COLORS[tone], previous[j], current[j], current[n]);
        foliage.triangle(FIR_COLORS[Math.max(0, tone - 1)], previous[j], current[n], previous[n]);
      }
    }
    previous = current;
  }
}

/** 枝条沿错开的轮生层次向外伸出，外圈端梢微微上扬。 */
function buildFir(k: ModelKit, random: Random): void {
  const leaves = new ColoredSurfaces();
  innerFoliage(leaves, random);
  k.cylinder(0, 0.7, TREE_Z, 0.105, 0.155, 1.25, '#513f30', 11);
  k.cylinder(0, 2.49, TREE_Z, 0.034, 0.105, 3.02, '#47392c', 9);
  let offset = 0;
  const whorls = 17;
  for (let layer = 0; layer < whorls; layer++) {
    const f = layer / (whorls - 1);
    const y = 0.61 + f * 4.44;
    const radius = crownRadius(y);
    const boughs = 5 + Math.round(8 * (1 - f));
    offset += 1.89 + random() * 0.45;
    for (let j = 0; j < boughs; j++) {
      const angle = offset + (TWO_PI * (j + (random() - 0.5) * 0.36)) / boughs;
      const dx = Math.cos(angle),
        dz = Math.sin(angle);
      const reach = radius * (0.91 + 0.095 * random());
      const rootY = y + random() * 0.067;
      const elbow: Point = [dx * reach * 0.55, rootY + 0.01, TREE_Z + dz * reach * 0.55];
      const tip: Point = [dx * reach, rootY - 0.06 * (1 - f), TREE_Z + dz * reach];
      k.beam([dx * 0.045, rootY + 0.115, TREE_Z + dz * 0.045], elbow, 0.012 + 0.01 * (1 - f), '#514b34', 5);
      k.beam(elbow, tip, 0.009 + 0.005 * (1 - f), '#485137', 5);
      const upright: Point = [dx * reach * 0.8, rootY + 0.01, TREE_Z + dz * reach * 0.8];
      firSpray(
        leaves,
        upright,
        angle + 0.2,
        reach * 0.16 + 0.055,
        reach * 0.043 + 0.022,
        0.145 + 0.041 * random(),
        4,
        angle,
      );
      const count = 3 + Math.round(reach * 2.6);
      for (let spur = 0; spur < count; spur++) {
        const t = (spur + 0.35) / count;
        const w = reach * (0.24 * (1 - t) + 0.102) + 0.049;
        const cx = dx * reach * t,
          cz = TREE_Z + dz * reach * t;
        const cy = rootY + 0.095 * (1 - t) - Math.sin(t * Math.PI) * 0.066;
        const shade = Math.min(5, 1 + Math.floor(random() * 2.7 + t * 1.22 + f * 0.32));
        for (const side of [-1, 1]) {
          const length = w * (0.86 + random() * 0.26);
          const direction = angle + side * (0.79 + random() * 0.32 + 0.13 * (1 - t));
          const base: Point = [cx, cy + 0.018 * side, cz];
          firSpray(
            leaves,
            base,
            direction,
            length,
            Math.max(0.022, length * 0.27),
            length * (0.11 + random() * 0.48) - 0.024 * (1 - f),
            shade,
            random() * TWO_PI,
          );
          // 端部辅生芽抬起，覆盖平层之间的间隙并露出明亮叶尖。
          if (spur % 2 === 0) continue;
          const bud: Point = [
            cx + Math.cos(direction) * length * 0.44,
            cy + 0.007,
            cz + Math.sin(direction) * length * 0.44,
          ];
          firSpray(
            leaves,
            bud,
            direction - side * 0.29,
            length * 0.65,
            length * 0.145,
            0.04 + length * 0.29,
            Math.min(5, shade + 1),
            random() * TWO_PI,
          );
        }
      }
      firSpray(
        leaves,
        [tip[0] - dx * 0.13, tip[1], tip[2] - dz * 0.13],
        angle,
        0.15 + reach * 0.035,
        0.04,
        0.043,
        5,
        random() * TWO_PI,
      );
    }
  }
  leaves.emit(k);
}

/** 五角星具有双面立体脊线，金色边沿在侧面也能清楚辨认。 */
function star(k: ModelKit): void {
  const surface = new ColoredSurfaces();
  const cy = 5.422,
    radius = 0.278;
  const edge: Point[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? radius * 0.44 : radius;
    edge.push([Math.cos(angle) * r, cy + Math.sin(angle) * r, TREE_Z]);
  }
  const front: Point = [0, cy, TREE_Z + 0.112],
    back: Point = [0, cy, TREE_Z - 0.092];
  for (let i = 0; i < 10; i++) {
    const a = edge[i],
      b = edge[(i + 1) % 10];
    surface.triangle(i % 2 ? '#c7883c' : '#f1c97c', front, a, b);
    surface.triangle(i % 2 ? '#ad7431' : '#dca956', back, b, a);
    k.beam(a, b, 0.009, '#ffda90', 5, 0.38);
  }
  surface.emit(k);
  k.cylinder(0, 5.16, TREE_Z, 0.028, 0.034, 0.22, GOLD, 10);
}

/** 短切铅晶灯泡沿绿电线均匀布置，顺着不规则树冠缓缓上升。 */
function treeLights(k: ModelKit): void {
  const tones = ['#ffcf82', '#e85d51', '#ffe3af', '#59c6a4', '#ffdc99', '#8ac5f1', '#ffe1ac', '#e67979'];
  let previous: Point | undefined;
  const turns = 6.55,
    steps = 255;
  let distance = 0;
  let emitted = 0;
  for (let j = 0; j <= steps; j++) {
    const t = j / steps;
    const a = 0.23 + t * TWO_PI * turns;
    const y = 0.72 + 4.32 * t + 0.046 * Math.sin(4 * a + 0.4);
    const r = crownRadius(y) * (0.988 + 0.032 * Math.sin(3 * a + 0.8)) + 0.004;
    const p: Point = [Math.cos(a) * r, y, TREE_Z + Math.sin(a) * r];
    if (previous) {
      k.beam(previous, p, 0.009, PINE_WIRE, 4);
      distance += Math.hypot(p[0] - previous[0], p[1] - previous[1], p[2] - previous[2]);
    }
    if (distance > 0.186 || j === 0) {
      distance %= 0.186;
      const center: Point = [p[0] + Math.cos(a) * 0.017, y - 0.028, p[2] + Math.sin(a) * 0.017];
      k.cylinder(p[0], y - 0.007, p[2], 0.012, 0.013, 0.03, '#544b36', 6);
      k.sphere(...center, 0.030, 0.039, 0.030, tones[emitted++ % tones.length], { glow: 2.5 });
    }
    previous = p;
  }
}

/** 用小铜帽、细吊线和点状反光呈现红金色玻璃饰球。 */
function ornaments(k: ModelKit, random: Random): void {
  const colors = ['#9e2234', '#c56e40', '#cf9b4c', '#8b2637', '#d8a657', '#a52d39', '#ac783b'];
  for (let layer = 0; layer < 8; layer++) {
    const y = 0.9 + layer * 0.5;
    const count = 9 - Math.floor(layer * 0.84);
    const offset = random() * TWO_PI;
    for (let j = 0; j < count; j++) {
      const a = offset + (TWO_PI * (j + random() * 0.32)) / count;
      const height = y + random() * 0.22;
      const size = (0.055 + random() * 0.034) * (1 - layer * 0.033);
      const radius = crownRadius(height) + size * 0.18;
      const x = Math.cos(a) * radius,
        z = TREE_Z + Math.sin(a) * radius;
      const tint = colors[(layer * 3 + j * 2) % colors.length];
      const elongated = (j + layer) % 6 === 2;
      const sy = size * (elongated ? 1.38 : 1.0);
      k.sphere(x, height, z, size, sy, size, tint);
      if (elongated) k.sphere(x, height - sy * 0.73, z, size * 0.43, sy * 0.55, size * 0.43, tint);
      k.cylinder(x, height + sy, z, size * 0.28, size * 0.35, 0.029, GILT, 9);
      k.beam(
        [x, height + sy + 0.012, z],
        [x - Math.cos(a) * 0.044, height + sy + 0.087, z - Math.sin(a) * 0.044],
        0.0046,
        GOLD,
        4,
      );
      k.sphere(
        x + size * 0.47,
        height + sy * 0.4,
        z + size * 0.74,
        size * 0.12,
        size * 0.18,
        size * 0.064,
        elongated ? '#ecc2a1' : '#f8d5a5',
        { glow: 0.14 },
      );
    }
  }
}

/** 绸带沿螺旋作轻微翻折，两条金滚边在树枝间断续露出。 */
function garlandRibbon(k: ModelKit): void {
  const surface = new ColoredSurfaces();
  const steps = 135;
  let previous: [Point, Point] | undefined;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      a = 0.64 + TWO_PI * 2.32 * t;
    const drift = Math.sin(a * 3.72 + 0.4);
    const y = 0.81 + 3.93 * t - 0.113 * (1 + drift) * 0.5;
    const r = crownRadius(y) * (0.978 + 0.04 * Math.sin(a * 3.4));
    const cx = Math.cos(a) * r,
      cz = TREE_Z + Math.sin(a) * r;
    const half = 0.033 + 0.011 * (1 - t),
      twist = 0.014 * Math.sin(a * 3.65);
    const hi: Point = [cx + Math.cos(a) * twist, y + half, cz + Math.sin(a) * twist];
    const lo: Point = [cx - Math.cos(a) * twist, y - half, cz - Math.sin(a) * twist];
    if (previous) {
      surface.panel(VELVET, previous[0], hi, lo, previous[1]);
      k.beam(previous[0], hi, 0.0042, GOLD, 4);
      k.beam(previous[1], lo, 0.0042, GOLD, 4);
    }
    previous = [hi, lo];
  }
  surface.emit(k);
}

/** 包装纸的纹理用浮起的缎带、双环蝴蝶结与两根剪尾表现。 */
function gift(
  k: ModelKit,
  x: number,
  z: number,
  w: number,
  h: number,
  d: number,
  rotation: number,
  paper: string,
  ribbon: string,
): void {
  const base = 0.082,
    y = base + h / 2,
    top = base + h + 0.023;
  const c = Math.cos(rotation),
    s = Math.sin(rotation);
  /** 将包装盒的局部坐标旋转到铺毯上的位置。 */
  const at = (u: number, py: number, v: number): Point => [x + c * u + s * v, py, z - s * u + c * v];
  const stripe = Math.min(w, d) * 0.148;
  k.box(x, y, z, w, h, d, paper, { ry: rotation });
  k.box(x, top - 0.016, z, w + 0.021, 0.048, d + 0.021, paper, { ry: rotation });
  for (const side of [-1, 1]) {
    k.box(...at(0, y, side * (d / 2 + 0.003)), stripe, h, 0.009, ribbon, { ry: rotation });
    k.box(...at(side * (w / 2 + 0.003), y, 0), 0.009, h, stripe, ribbon, { ry: rotation });
  }
  k.box(x, top + 0.013, z, w + 0.022, 0.013, stripe, ribbon, { ry: rotation });
  k.box(x, top + 0.02, z, stripe, 0.012, d + 0.022, ribbon, { ry: rotation });
  const satin = new ColoredSurfaces();
  for (const sign of [-1, 1]) {
    let last: [Point, Point] | undefined;
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const nx = Math.sin(Math.PI * t) * w * 0.24 * sign;
      const nz = (Math.sin(t * TWO_PI) * 0.04 + (t - 0.5) * 0.024) * sign;
      const py = top + 0.028 + Math.sin(Math.PI * t) * 0.048 + Math.max(0, Math.sin(TWO_PI * t)) * 0.055;
      const a = at(nx, py, nz - stripe * 0.27),
        b = at(nx, py + 0.005, nz + stripe * 0.27);
      if (last) satin.panel(ribbon, last[0], a, b, last[1]);
      last = [a, b];
    }
    const a = at(sign * 0.01, top + 0.029, 0.005),
      b = at(sign * 0.047, top + 0.03, -0.013);
    satin.panel(
      ribbon,
      a,
      b,
      at(sign * w * 0.14, top + 0.026, sign * d * 0.22),
      at(sign * w * 0.07, top + 0.026, sign * d * 0.16),
    );
  }
  satin.emit(k);
  k.sphere(x, top + 0.059, z, 0.034, 0.032, 0.031, ribbon);
}

/** 树脚的织物围裙、缝边和成组礼盒。 */
function treeSkirt(k: ModelKit): void {
  k.cylinder(0, 0.032, TREE_Z, 1.45, 1.48, 0.059, '#6f3037', 48);
  k.cylinder(0, 0.064, TREE_Z, 1.442, 1.442, 0.011, GOLD, 48);
  k.cylinder(0, 0.071, TREE_Z, 1.405, 1.405, 0.01, '#823842', 48);
  for (let i = 0; i < 12; i++) {
    const a = (TWO_PI * i) / 12;
    const x = Math.cos(a),
      z = Math.sin(a);
    k.beam([x * 0.4, 0.079, TREE_Z + z * 0.4], [x * 1.35, 0.079, TREE_Z + z * 1.35], 0.007, '#934953', 4);
  }
  gift(k, -0.44, 5.17, 0.48, 0.31, 0.39, -0.17, '#a34442', '#dcb980');
  gift(k, 0.08, 5.3, 0.43, 0.21, 0.32, 0.24, '#d4b785', '#913d41');
  gift(k, 0.54, 5.1, 0.35, 0.39, 0.34, -0.35, '#77404c', '#d9b77b');
  gift(k, 0.92, 4.76, 0.42, 0.26, 0.35, 0.2, '#496350', '#ccac6a');
  gift(k, 1.08, 4.07, 0.31, 0.38, 0.3, -0.29, '#ab7048', '#dfc79e');
  gift(k, -1.09, 4.49, 0.46, 0.27, 0.36, 0.18, '#ccaa71', '#823447');
  gift(k, -1.16, 3.99, 0.27, 0.35, 0.3, -0.32, '#496456', '#d4b879');
  gift(k, 0.53, 3.18, 0.38, 0.24, 0.32, 0.29, '#a54c45', '#dcb883');
}

/** 古铜六角庭灯，包括提梁、铸铁柱座、灯芯、玻璃面和穹顶。 */
function lanternPost(k: ModelKit, x: number, z: number, h: number): void {
  const poleTop = h - 0.54;
  k.cylinder(x, 0.049, z, 0.162, 0.195, 0.096, '#33433e', 8);
  k.cylinder(x, 0.115, z, 0.112, 0.148, 0.078, IRON, 12);
  k.cylinder(x, 0.312, z, 0.079, 0.094, 0.34, IRON, 12);
  k.cylinder(x, 0.487, z, 0.09, 0.077, 0.055, '#49554b', 14);
  k.cylinder(x, (poleTop + 0.49) / 2, z, 0.039, 0.061, poleTop - 0.49, IRON, 16);
  for (const [height, rad] of [
    [poleTop - 0.18, 0.061],
    [poleTop - 0.119, 0.077],
    [poleTop - 0.073, 0.067],
  ]) {
    k.cylinder(x, height, z, rad, rad, 0.024, '#68705a', 12);
  }
  k.cylinder(x, poleTop, z, 0.108, 0.058, 0.105, IRON, 8);
  k.cylinder(x, poleTop + 0.088, z, 0.183, 0.109, 0.095, IRON, 6);
  k.cylinder(x, poleTop + 0.23, z, 0.133, 0.105, 0.25, '#ffdfa3', 6, { glow: 1.05 });
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * TWO_PI) / 6;
    k.beam(
      [x + Math.cos(a) * 0.116, poleTop + 0.112, z + Math.sin(a) * 0.116],
      [x + Math.cos(a) * 0.167, poleTop + 0.367, z + Math.sin(a) * 0.167],
      0.012,
      IRON,
      5,
    );
  }
  k.cylinder(x, poleTop + 0.382, z, 0.181, 0.19, 0.042, IRON, 6);
  k.cylinder(x, poleTop + 0.443, z, 0.044, 0.184, 0.1, '#38483f', 6);
  k.cylinder(x, poleTop + 0.508, z, 0.013, 0.048, 0.071, '#485849', 8);
  k.sphere(x, poleTop + 0.56, z, 0.028, 0.046, 0.028, GOLD);
}

/** 让每段悬挂铜线自然下垂，小灯泡各有独立灯座。 */
function festoon(k: ModelKit, a: Point, b: Point, sag: number, num: number): void {
  /** 抛物线的端点固定在两根灯柱上。 */
  const path = (t: number): Point => [
    THREE.MathUtils.lerp(a[0], b[0], t),
    THREE.MathUtils.lerp(a[1], b[1], t) - sag * 4 * t * (1 - t),
    THREE.MathUtils.lerp(a[2], b[2], t),
  ];
  let prev = a;
  for (let i = 1; i <= num * 2; i++) {
    const p = path(i / (num * 2));
    k.beam(prev, p, 0.01, '#485047', 4);
    if (i % 2 === 1) {
      const drop = 0.064 + 0.016 * Math.sin(i);
      k.beam(p, [p[0], p[1] - drop, p[2]], 0.009, '#555345', 4);
      k.cylinder(p[0], p[1] - drop, p[2], 0.02, 0.021, 0.035, '#796b48', 6);
      k.sphere(p[0], p[1] - drop - 0.04, p[2], 0.028, 0.042, 0.028, i % 4 === 1 ? '#ffdc9b' : '#ffebc0', { glow: 1.3 });
    }
    prev = p;
  }
}

/** 吊线中间柱采用铸铁底座、古铜箍与圆顶。 */
function anchorPost(k: ModelKit, x: number, z: number, height: number): void {
  k.cylinder(x, 0.048, z, 0.108, 0.125, 0.09, IRON, 10);
  k.cylinder(x, 0.206, z, 0.065, 0.08, 0.25, IRON, 10);
  k.cylinder(x, (height + 0.3) / 2, z, 0.029, 0.041, height - 0.3, IRON, 10);
  k.cylinder(x, height - 0.068, z, 0.046, 0.046, 0.032, GOLD, 8);
  k.sphere(x, height + 0.012, z, 0.045, 0.054, 0.045, GOLD);
}

/** 门柱的松针半环、冬青果与两道下垂的酒红缎带。 */
function smallPineSwag(k: ModelKit, x: number, y: number, z: number): void {
  const foliage = new ColoredSurfaces();
  k.mesh(new THREE.TorusGeometry(0.159, 0.033, 6, 30), x, y, z, '#264833');
  for (let i = 0; i < 17; i++) {
    const a = (TWO_PI * i) / 17;
    const center: Point = [x + Math.cos(a) * 0.158, y + Math.sin(a) * 0.165, z];
    firSpray(foliage, center, a + 0.86, 0.127, 0.044, 0.077 * Math.cos(a), 3 + (i % 2), a);
  }
  foliage.emit(k);
  for (const [dx, dy] of [
    [-0.052, 0.023],
    [0.015, 0.065],
    [0.059, 0.015],
  ])
    k.sphere(x + dx, y - 0.143 + dy, z + 0.071, 0.027, 0.028, 0.027, '#9b263a');
  const satin = new ColoredSurfaces();
  satin.panel(
    VELVET,
    [x - 0.015, y - 0.14, z + 0.039],
    [x + 0.028, y - 0.147, z + 0.041],
    [x + 0.147, y - 0.353, z + 0.03],
    [x + 0.086, y - 0.312, z + 0.045],
  );
  satin.panel(
    '#a64248',
    [x + 0.015, y - 0.14, z + 0.052],
    [x - 0.025, y - 0.14, z + 0.057],
    [x - 0.144, y - 0.3, z + 0.043],
    [x - 0.119, y - 0.34, z + 0.04],
  );
  satin.emit(k);
}

/** 带木辐条的小铁轮与铜质轮毂。 */
function cartWheel(k: ModelKit, x: number, y: number, z: number, r: number): void {
  k.cylinder(x, y, z, r, r, 0.067, '#303b37', 24, { rx: Math.PI / 2 });
  k.cylinder(x, y, z + 0.002, r * 0.87, r * 0.87, 0.071, '#654d37', 24, { rx: Math.PI / 2 });
  for (const side of [-1, 1]) {
    const zz = z + side * 0.04;
    for (let j = 0; j < 10; j++) {
      const a = (TWO_PI * j) / 10;
      k.beam([x, y, zz], [x + Math.cos(a) * r * 0.83, y + Math.sin(a) * r * 0.83, zz], 0.011, '#92704a', 5);
    }
    k.cylinder(x, y, zz, 0.052, 0.052, 0.026, GOLD, 12, { rx: Math.PI / 2 });
  }
}

/** 手推车的布篷由微弧顶板、交替织物条与弧形垂幔组成。 */
function cartCanopy(k: ModelKit, x: number, z: number): void {
  const cloth = new ColoredSurfaces(),
    n = 15,
    w = 1.95;
  for (let i = 0; i < n; i++) {
    const left = x - w / 2 + (i * w) / n,
      right = left + w / n;
    const tone = i % 2 === 0 ? '#823642' : '#94434a';
    const p1: Point = [left, 1.91, z - 0.53],
      p2: Point = [right, 1.91, z - 0.53];
    const p3: Point = [left, 2.09, z - 0.11],
      p4: Point = [right, 2.09, z - 0.11];
    const p5: Point = [left, 2.08, z + 0.02],
      p6: Point = [right, 2.08, z + 0.02];
    const p7: Point = [left, 1.88, z + 0.58],
      p8: Point = [right, 1.88, z + 0.58];
    cloth.panel(tone, p1, p3, p4, p2);
    cloth.panel(tone, p3, p5, p6, p4);
    cloth.panel(tone, p5, p7, p8, p6);
    const middle = (left + right) / 2;
    for (const [edge, dir] of [
      [z + 0.58, 1],
      [z - 0.53, -1],
    ]) {
      const top = dir > 0 ? 1.88 : 1.91;
      const a: Point = [left, top, edge],
        b: Point = [right, top, edge];
      const c: Point = [right, top - 0.079, edge],
        d: Point = [left, top - 0.079, edge];
      const tip: Point = [middle, top - 0.113, edge];
      cloth.panel(tone, a, b, c, d);
      cloth.triangle(tone, d, c, tip);
      k.beam(c, tip, 0.0068, '#d2b98b', 4);
      k.beam(tip, d, 0.0068, '#d2b98b', 4);
    }
    if (i > 0) k.beam(p5, p7, 0.0042, '#b9916c', 4);
  }
  cloth.emit(k);
  k.beam([x - w * 0.5, 1.88, z + 0.58], [x + w * 0.5, 1.88, z + 0.58], 0.014, '#b79768', 6);
}

/** 小车保留四面结构，开放柜台上放置茶罐、纸杯与暖铜茶炉。 */
function drinksCart(k: ModelKit): void {
  const x = -8.7,
    z = 4.67;
  k.box(x, 0.36, z, 1.57, 0.12, 0.71, '#594333');
  k.box(x, 0.65, z, 1.5, 0.5, 0.67, '#5a4a39');
  for (const side of [-1, 1]) {
    for (let j = 0; j < 13; j++) {
      k.box(x - 0.702 + j * 0.117, 0.645, z + side * 0.344, 0.108, 0.435, 0.017, j % 3 === 0 ? '#746047' : '#80674d');
    }
    for (const xx of [x - 0.75, x + 0.75]) {
      k.box(xx, 0.65, z + side * 0.355, 0.041, 0.5, 0.043, '#a78c64');
      k.cylinder(xx, 1.4, z + side * 0.34, 0.025, 0.029, 1.05, '#746849', 8);
    }
    for (const y of [0.439, 0.846]) k.box(x, y, z + side * 0.36, 1.54, 0.035, 0.032, '#a78a5b');
    for (const xx of [x - 0.51, x + 0.51]) cartWheel(k, xx, 0.187, z + side * 0.37, 0.185);
  }
  k.box(x, 0.921, z, 1.67, 0.095, 0.827, '#8f6d4c');
  k.box(x, 0.98, z, 1.69, 0.039, 0.849, '#b79969');
  k.sign('桂花热饮', x, 0.651, z + 0.38, 0.94, 0.205, { ink: '#ead6aa', paper: '#4a5341' });
  for (const sx of [x - 0.81, x + 0.81]) {
    k.box(sx, 1.63, z, 0.028, 0.035, 0.718, GOLD);
  }
  const ux = x - 0.39,
    uz = z - 0.03;
  k.cylinder(ux, 1.059, uz, 0.15, 0.12, 0.12, '#65513d', 14);
  k.cylinder(ux, 1.248, uz, 0.153, 0.16, 0.299, '#b17c4f', 22);
  k.cylinder(ux, 1.42, uz, 0.083, 0.163, 0.057, '#bf8a59', 20);
  k.sphere(ux, 1.455, uz, 0.034, 0.024, 0.034, '#5a4434');
  for (const py of [1.14, 1.34]) k.cylinder(ux, py, uz, 0.16, 0.16, 0.016, GILT, 20);
  k.beam([ux, 1.162, uz + 0.139], [ux, 1.159, uz + 0.252], 0.024, GOLD, 8);
  k.beam([ux, 1.161, uz + 0.25], [ux, 1.117, uz + 0.25], 0.016, GOLD, 8);
  k.beam([ux, 1.17, uz + 0.201], [ux, 1.222, uz + 0.201], 0.009, IRON, 6);
  for (let j = 0; j < 4; j++) {
    const px = x + 0.12 + j * 0.076;
    for (let s = 0; s < 2 + (j % 2); s++)
      k.cylinder(px, 1.032 + s * 0.023, z + 0.159, 0.031, 0.023, 0.07, '#e5d2b6', 10);
  }
  for (let j = 0; j < 3; j++) {
    const px = x + 0.206 + j * 0.111;
    k.cylinder(px, 1.091, z - 0.162, 0.049, 0.049, 0.184, j % 2 ? '#b99b6e' : '#6c7965', 12);
    k.cylinder(px, 1.191, z - 0.162, 0.054, 0.051, 0.024, GOLD, 12);
  }
  k.box(x + 0.59, 1.035, z + 0.04, 0.22, 0.07, 0.145, '#6a5a44');
  // 茶炉上方留空散热；两侧的小灯、背架和茶盏只占原柜台范围。
  for(const sign of [-1,1]){
    const lx=x+sign*.545,lz=z+.168;
    k.beam([lx,1.985,lz],[lx,1.728,lz],.009,'#665841',6);
    k.cylinder(lx,1.704,lz,.028,.065,.064,GOLD,12,{finish:'metal'});
    k.cylinder(lx,1.659,lz,.060,.126,.056,'#7d7957',14,{finish:'metal'});
    k.cylinder(lx,1.625,lz,.121,.096,.017,'#fae0ae',14,{glow:.75});
    k.sphere(lx,1.609,lz,.055,.039,.055,'#ffdd9b',{glow:1.25});
    k.beam([x+sign*.751,1.572,z-.307],[x+sign*.565,1.912,z-.307],.019,'#886f51',7);
  }
  k.box(x+.186,1.335,z-.263,.636,.039,.181,'#87664a',{finish:'timber'});
  for(const lx of [x-.094,x+.471])k.box(lx,1.192,z-.306,.029,.271,.033,'#6a634c');
  for(let i=0;i<4;i++){
    const lx=x-.052+i*.151,lz=z-.253;
    k.cylinder(lx,1.417,lz,.048,.053,.126,i%2?'#bd8b57':'#bda67b',11,{finish:'ceramic'});
    k.cylinder(lx,1.415,lz,.053,.054,.036,'#e1c89c',11);
    k.cylinder(lx,1.486,lz,.047,.051,.022,GOLD,11,{finish:'metal'});
  }
  const trayX=x-.055,trayZ=z+.27;
  k.box(trayX,1.012,trayZ,.277,.025,.126,'#786044');
  for(const sign of [-1,1]){
    const lx=trayX+sign*.065;
    k.cylinder(lx,1.062,trayZ,.042,.031,.071,'#e6d4b3',12,{finish:'ceramic'});
    k.cylinder(lx,1.099,trayZ,.035,.035,.006,'#8e623d',12);
  }
  cartCanopy(k, x, z);
  smallPineSwag(k, x + 0.705, 1.56, z + 0.38);
}

/** 将静态街区庭院的节庆陈设分成可在建模工具里单独选择的部件组。 */
export function buildChristmas(k: ModelKit): void {
  const random = seededRandom(240125);
  k.group('圣诞树 · 针叶和枝干', () => buildFir(k, random));
  k.group('圣诞树 · 玻璃饰球与缎带', () => {
    ornaments(k, random);
    garlandRibbon(k);
  });
  k.group('圣诞树 · 绕灯与树顶星', () => {
    treeLights(k);
    star(k);
  });
  k.group('树下丝绒围裙与礼盒', () => treeSkirt(k));
  k.group('弄堂口 · 桂花热饮推车', () => drinksCart(k));
  k.group('节庆庭院 · 灯柱和悬挂灯串', () => {
    lanternPost(k, -12.45, 5.25, 2.8);
    lanternPost(k, 11.82, 4.4, 2.81);
    anchorPost(k, -9.97, 4.17, 2.65);
    anchorPost(k, -4.02, 4.29, 2.6);
    anchorPost(k, 3.34, 3.08, 2.58);
    anchorPost(k, 8.1, 3.13, 2.53);
    festoon(k, [-12.45, 2.51, 5.25], [-9.97, 2.62, 4.17], 0.173, 8);
    festoon(k, [-9.97, 2.62, 4.17], [-4.02, 2.57, 4.29], 0.265, 16);
    festoon(k, [3.34, 2.55, 3.08], [8.1, 2.5, 3.13], 0.232, 13);
    festoon(k, [8.1, 2.5, 3.13], [11.82, 2.49, 4.4], 0.223, 11);
    smallPineSwag(k, -12.45, 1.88, 5.31);
    smallPineSwag(k, 11.82, 1.87, 4.46);
  });
}
