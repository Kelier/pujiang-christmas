import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, StreamDrawUsage, MathUtils, Mesh,
  MeshBasicMaterial, type OrthographicCamera, type Scene, type Vector3,
} from 'three';

const TILE = 80;
const VARIANTS = 3;
const MAX_FLAKES = 860;
const TWO_PI = 2 * Math.PI;

/** 在同一张透明纹理上绘制六枝冰晶。各行提前散焦，主画面不需要模糊通道。 */
function crystalAtlas(): CanvasTexture {
  const atlas = document.createElement('canvas');
  atlas.width = VARIANTS * TILE;
  atlas.height = 3 * TILE;
  const ctx = atlas.getContext('2d')!;
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = TILE;
  const ink = stamp.getContext('2d')!;
  for (let variant = 0; variant < VARIANTS; variant++) {
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.clearRect(0, 0, TILE, TILE);
    ink.translate(TILE / 2, TILE / 2);
    ink.strokeStyle = ink.fillStyle = '#fff';
    ink.lineCap = 'round';
    for (let arm = 0; arm < 6; arm++) {
      ink.save();
      ink.rotate(arm * TWO_PI / 6);
      const length = 27 + 2 * Math.sin(arm * 2.3 + variant);
      ink.lineWidth = 2.8 + variant * .55;
      ink.beginPath();
      ink.moveTo(0, 0);
      ink.lineTo(0, -length);
      ink.stroke();
      for (let branch = 0; branch < 2 + (variant % 2); branch++) {
        const root = 7 + branch * (variant === 1 ? 6 : 9);
        const side = (11 - branch * 2.1) * (1 + .15 * Math.cos(variant + arm));
        ink.lineWidth = 2.9 - branch * .55;
        ink.beginPath();
        ink.moveTo(-side, -root - side * .56);
        ink.lineTo(0, -root);
        ink.lineTo(side, -root - side * .56);
        ink.stroke();
      }
      ink.restore();
    }
    ink.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = TWO_PI * i / 6;
      ink.lineTo(Math.sin(angle) * (5 + variant), Math.cos(angle) * (5 + variant));
    }
    ink.fill();
    for (let layer = 0; layer < 3; layer++) {
      const x = variant * TILE, y = layer * TILE;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, TILE, TILE);
      ctx.clip();
      // 前景有更宽的弥散圈，中景保留枝杈，远景亚像素细节收拢为细雪。
      ctx.filter = 'blur(' + [6, .35, 2.5][layer] + 'px)';
      ctx.drawImage(stamp, x, y);
      ctx.restore();
    }
  }
  const texture = new CanvasTexture(atlas);
  texture.name = '雪晶 · 三种枝形与三层焦距';
  return texture;
}

/** 环绕屏幕边缘外的余量，确保雪片整片离开画面才重新出现。 */
function wrap(value: number, period: number): number {
  return value - period * (Math.floor(value / period) + .5);
}

/** 共用一个透明批次，将雪片放入相机可见的三维空间，让建筑深度自然遮住后方落雪。 */
export function snowField(scene: Scene) {
  let seed = 67987;
  /** 固定初始种子，切换机位或后端后保留同一场降雪。 */
  function random(): number {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const geometry = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(MAX_FLAKES * 12), 3).setUsage(StreamDrawUsage);
  const uvs = new Float32Array(MAX_FLAKES * 8);
  const colors = new Float32Array(MAX_FLAKES * 16);
  const indices = new Uint16Array(MAX_FLAKES * 6);
  const flakes = Array.from({ length: MAX_FLAKES }, (_, i) => {
    const bucket = i % 20, layer = bucket < 2 ? 0 : bucket < 9 ? 1 : 2;
    const variant = Math.floor(random() * VARIANTS);
    const u = variant / VARIANTS, v = (2 - layer) / 3;
    uvs.set([u, v, u + 1/3, v, u + 1/3, v + 1/3, u, v + 1/3], i * 8);
    const a = i * 4;
    indices.set([a, a+1, a+2, a, a+2, a+3], i * 6);
    const alpha = [.28, .50, .33][layer] * (.56 + .44 * random());
    const color = new Color().setRGB(.72 + random() * .18, .80 + random() * .13, .92);
    for (let k = 0; k < 4; k++) colors.set([color.r, color.g, color.b, alpha], i * 16 + k * 4);
    const diameter = layer === 0 ? 16 + 15 * random() : layer === 1 ? 6 + 15 * random() ** 2 : 2.5 + 4 * random();
    const depth = layer === 0 ? .28 + .34 * random() : layer === 1 ? -.15 + .43 * random() : -.62 + .42 * random();
    return { x: random(), y: random(), phase: random() * TWO_PI, roll: (random() - .5) * 1.7,
      sway: .34 + .48 * random(), speed: [60, 35, 17][layer] * (.67 + .68 * random()), diameter, depth };
  });
  geometry.setIndex(new BufferAttribute(indices, 1));
  geometry.setAttribute('position', positions);
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new BufferAttribute(colors, 4));
  const material = new MeshBasicMaterial({ map: crystalAtlas(), vertexColors: true, transparent: true,
    depthWrite: false, fog: false, toneMapped: false });
  const mesh = new Mesh(geometry, material);
  mesh.name = '冬雪 · 六枝雪晶';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.userData.excludeRiverMirror = true;
  mesh.renderOrder = 5;
  scene.add(mesh);
  let enabled = false, previousYaw = 0, unwrappedYaw = 0;
  /** 关闭降雪后，逐帧跳过所有顶点更新。 */
  function set(active: boolean): void { enabled = active; mesh.visible = active; }
  /** 按实际视幅回收边缘粒子，并以焦平面为基准产生各层视差、翻转和下落速度。 */
  function update(camera: OrthographicCamera, target: Vector3, time: number, width: number, height: number, interior: boolean): void {
    if (!enabled || width < 1 || height < 1) return;
    const span = (camera.top - camera.bottom) / camera.zoom, perPixel = span / height;
    const close = 1 - MathUtils.smoothstep(Math.min(span, perPixel * width), 8, 19);
    const exterior = interior ? 0 : 1 - close * (1 - MathUtils.smoothstep(target.y, -1.15, -.2));
    mesh.visible = exterior > .01;
    if (!mesh.visible) return;
    camera.updateWorldMatrix(true, false);
    mesh.matrix.copy(camera.matrixWorld);
    mesh.matrixWorldNeedsUpdate = true;
    const m = camera.matrixWorld.elements, inv = camera.matrixWorldInverse.elements;
    const yaw = Math.atan2(m[8], m[10]), tilt = Math.asin(MathUtils.clamp(m[9], -1, 1));
    const change = yaw - previousYaw;
    unwrappedYaw += Math.atan2(Math.sin(change), Math.cos(change));
    previousYaw = yaw;
    const focus = camera.position.distanceTo(target), reach = Math.min(36, Math.max(7, span * .84));
    const count = Math.min(MAX_FLAKES, Math.max(110, Math.round(width * height / 2250)));
    const w = width + 40, h = height + 40, shiftX = inv[12] / perPixel, shiftY = inv[13] / perPixel;
    const scale = MathUtils.clamp(Math.min(width, height) / 740, .73, 1.12);
    const data = positions.array;
    for (let i = 0; i < count; i++) {
      const f = flakes[i], drift = time * f.sway + f.phase;
      const depth = Math.min(focus - camera.near - .18, f.depth * reach);
      const z = depth - focus;
      const x = wrap(f.x*w + shiftX - unwrappedYaw*depth/perPixel + time*f.speed*.14 + Math.sin(drift)*f.diameter*.74, w) * perPixel;
      const y = wrap(f.y*h + shiftY - tilt*depth/perPixel - time*f.speed + Math.cos(drift*.65)*f.diameter*.22, h) * perPixel;
      const worldY = m[1]*x + m[5]*y + m[9]*z + m[13];
      const worldX = m[0]*x + m[4]*y + m[8]*z + m[12];
      const worldZ = m[2]*x + m[6]*y + m[10]*z + m[14];
      // 实体展台内收住地表以下的雪；展台外靠镜头的位置仍可飘过画幅下缘。
      const outside = MathUtils.smoothstep(Math.max(Math.abs(worldX)-21.6, Math.abs(worldZ)-14.8), 0, 2);
      const above = MathUtils.smoothstep(worldY, -.08, .44);
      const radius = f.diameter * scale * perPixel * .5 * exterior * Math.max(outside, above);
      const roll = drift * f.roll + f.phase, cosine = Math.cos(roll)*radius, sine = Math.sin(roll)*radius;
      const squash = .48 + .52 * Math.abs(Math.cos(drift * .74));
      const ax = cosine*squash, ay = sine*squash, bx = -sine, by = cosine;
      const j = 12*i;
      data[j]=x-ax-bx; data[j+1]=y-ay-by; data[j+2]=z;
      data[j+3]=x+ax-bx; data[j+4]=y+ay-by; data[j+5]=z;
      data[j+6]=x+ax+bx; data[j+7]=y+ay+by; data[j+8]=z;
      data[j+9]=x-ax+bx; data[j+10]=y-ay+by; data[j+11]=z;
    }
    positions.clearUpdateRanges();
    positions.addUpdateRange(0, count * 12);
    positions.needsUpdate = true;
    geometry.setDrawRange(0, count * 6);
  }
  return { set, update };
}
