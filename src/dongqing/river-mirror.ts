import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import type { CityRenderer } from './render-engine';

const WATER_Y = -0.631;
const CLIP_Y = WATER_Y + 0.012;
const EXCLUDED = new Set([
  '黄浦江水体 · 可编辑水面',
  '近地柔影',
  '路灯光晕',
  '镜头中的路灯光晕',
  '石面受光与局部光源倒影',
  '路面照明 · 近光、示宽灯与湿膜反射',
  '路灯水痕',
  '移动汽车灯束',
  '冬雪 · 风场',
  '冬雨 · 风场',
]);
const GL_UV_BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1);
const GPU_UV_BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, -0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1);
const REFLECT_Y = new THREE.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * WATER_Y, 0, 0, 1, 0, 0, 0, 0, 1);

/** 估算镜面采样的像素数，保留档位余量，避免水边随镜头移动时反复分配附件。 */
function captureSize(current: number, desired: number, limit: number): number {
  const next = THREE.MathUtils.clamp(32 * Math.ceil(desired / 32), 64, limit);
  return current <= 1 || Math.abs(current - next) > Math.max(32, current * 0.22) ? next : current;
}

/** 将相机的正交近裁面转向水平水面，同时保留当前后端使用的 NDC 深度区间。 */
function aboveWater(
  camera: THREE.OrthographicCamera,
  plane: THREE.Plane,
  clip: THREE.Vector4,
  farCorner: THREE.Vector4,
): boolean {
  plane.normal.set(0, 1, 0);
  plane.constant = -CLIP_Y;
  plane.applyMatrix4(camera.matrixWorldInverse);
  clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  const reverse = camera.reversedDepth,
    near = reverse ? 1 : camera.coordinateSystem === THREE.WebGPUCoordinateSystem ? 0 : -1,
    far = reverse ? 0 : 1;
  farCorner.set(clip.x < 0 ? -1 : 1, clip.y < 0 ? -1 : 1, far, 1).applyMatrix4(camera.projectionMatrixInverse);
  const range = clip.dot(farCorner);
  if (range < 0.0001) return false;
  clip.multiplyScalar((far - near) / range);
  const e = camera.projectionMatrix.elements;
  e[2] = clip.x + near * e[3];
  e[6] = clip.y + near * e[7];
  e[10] = clip.z + near * e[11];
  e[14] = clip.w + near * e[15];
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  return true;
}

/** 采集当前建筑、船只和行人的镜像。矩阵将世界坐标直接变为当前后端可采样的纹理坐标（GL 左下、GPU 左上）；空域透明。 */
export function riverMirror(
  renderer: CityRenderer,
  scene: THREE.Scene,
  water: THREE.Object3D,
  prepareActors?: (camera: THREE.OrthographicCamera, waterLevel?: number) => void,
) {
  const gpu = renderer instanceof WebGPURenderer;
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  target.texture.name = '黄浦江 · 现场倒影与覆盖率';
  target.texture.colorSpace = THREE.LinearSRGBColorSpace;
  const virtual = new THREE.OrthographicCamera(),
    matrix = new THREE.Matrix4(),
    mainVP = new THREE.Matrix4(),
    reflectedVP = new THREE.Matrix4();
  const lastWorld = new THREE.Matrix4(),
    lastProjection = new THREE.Matrix4(),
    crop = new THREE.Matrix4(),
    frustum = new THREE.Frustum();
  const area = new THREE.Box3(),
    point = new THREE.Vector3(),
    eye = new THREE.Vector3(),
    direction = new THREE.Vector3(),
    oldDirection = new THREE.Vector3();
  const plane = new THREE.Plane(),
    clip = new THREE.Vector4(),
    corner = new THREE.Vector4(),
    size = new THREE.Vector2();
  const clearColor = Object.assign(new THREE.Color(), { a: 1 });
  const omitted: THREE.Object3D[] = [],
    hidden: THREE.Object3D[] = [];
  const shadowLights: (THREE.DirectionalLight | THREE.SpotLight | THREE.PointLight)[] = [];
  let knownChildren = -1,
    previousTime = NaN,
    lastCapture = -Infinity,
    busy = false,
    valid = false,
    wasVisible = false;

  /** 记住具体后端的附件、立方体面、mip 层与 MRT，使镜面可以在后处理之前采集。 */
  function preserveTarget(): () => void {
    const face = renderer.getActiveCubeFace(),
      mip = renderer.getActiveMipmapLevel();
    if (renderer instanceof WebGPURenderer) {
      const previous = renderer.getRenderTarget(),
        mrt = renderer.getMRT();
      renderer.setMRT(null);
      return () => {
        renderer.setRenderTarget(previous, face, mip);
        renderer.setMRT(mrt);
      };
    }
    const previous = renderer.getRenderTarget();
    return () => renderer.setRenderTarget(previous, face, mip);
  }

  // 站内镜头可能永远看不到河面，预编译之前就提供完整、透明、可采样的一像素附件。
  const restoreInitial = preserveTarget(),
    initialAlpha = renderer.getClearAlpha();
  renderer.getClearColor(clearColor);
  try {
    renderer.initRenderTarget(target);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
  } finally {
    restoreInitial();
    renderer.setClearColor(clearColor, initialAlpha);
  }

  /** 缓存动态水片及合成贴片的引用；普通材质的玻璃、渡轮舷灯和真实店招都留在采集里。 */
  function gather(): void {
    knownChildren = scene.children.length;
    omitted.length = 0;
    shadowLights.length = 0;
    scene.traverse((o) => {
      if (
        !gpu &&
        o.castShadow &&
        (o instanceof THREE.DirectionalLight || o instanceof THREE.SpotLight || o instanceof THREE.PointLight)
      ) {
        shadowLights.push(o);
      }
      if (o === water || EXCLUDED.has(o.name) || o.userData.excludeRiverMirror === true) omitted.push(o);
    });
    area.setFromObject(water);
    area.min.y = WATER_Y - 0.03;
    area.max.y = WATER_Y + 0.03;
  }

  /** 按世界坐标包围盒排除整个位于水下的静态网格，避免镜面为不可见的车站材质编译管线。 */
  function classifyStatic(roots: THREE.Object3D[]): void {
    const bounds = new THREE.Box3();
    for (const root of roots) {
      root.updateWorldMatrix(true, true);
      root.traverse((node) => {
        if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh || node instanceof THREE.SkinnedMesh) return;
        const geometry = node.geometry;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        bounds.copy(geometry.boundingBox).applyMatrix4(node.matrixWorld);
        if (bounds.max.y < CLIP_Y) node.userData.excludeRiverMirror = true;
      });
    }
    knownChildren = -1;
  }

  /** 只为主画面上可能看到的江面更新，静止相机复用图像，船行及巡游则定时采集。 */
  function update(camera: THREE.OrthographicCamera, time: number, force = false): void {
    if (busy) return;
    if (knownChildren !== scene.children.length) gather();
    camera.updateWorldMatrix(true, false);
    eye.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(direction);
    mainVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(mainVP, camera.coordinateSystem, camera.reversedDepth);
    if (!water.visible || eye.y <= WATER_Y + 0.015 || direction.y > -0.001 || !frustum.intersectsBox(area)) {
      wasVisible = false;
      return;
    }
    renderer.getDrawingBufferSize(size);
    // 正立面近乎平视，水面在屏上不足两像素时可复用上次倒影或初始环境色。
    const reach=Math.abs(direction.x)*(area.max.x-area.min.x)+Math.abs(direction.z)*(area.max.z-area.min.z);
    const stripPixels=-direction.y*reach*size.y*camera.zoom/(camera.top-camera.bottom);
    if(stripPixels<2){wasVisible=false;return;}
    const now = performance.now(),
      elapsed = now - lastCapture;
    const changed = !camera.matrixWorld.equals(lastWorld) || !camera.projectionMatrix.equals(lastProjection);
    if (!force && valid && wasVisible) {
      if (!changed && time === previousTime) return;
      const e = camera.matrixWorld.elements,
        o = lastWorld.elements;
      const jump =
        (e[12] - o[12]) ** 2 + (e[13] - o[13]) ** 2 + (e[14] - o[14]) ** 2 > 9 ||
        direction.dot(oldDirection) < 0.976 ||
        Math.abs(camera.projectionMatrix.elements[5] / lastProjection.elements[5] - 1) > 0.16;
      if (!jump && Math.abs(time - previousTime) < 0.42 && elapsed < (changed ? (stripPixels<64?115:78) : 135)) return;
    }
    wasVisible = true;
    virtual.copy(camera, false);
    virtual.parent = null;
    virtual.coordinateSystem = renderer.coordinateSystem;
    // 对称变换反转绕序，再翻转相机局部 X 轴恢复右手坐标系，无须反转整城的三角剔除。
    virtual.matrix.multiplyMatrices(REFLECT_Y, camera.matrixWorld);
    const e = virtual.matrix.elements;
    e[0] *= -1;
    e[1] *= -1;
    e[2] *= -1;
    virtual.matrix.decompose(virtual.position, virtual.quaternion, virtual.scale);
    virtual.matrixWorld.copy(virtual.matrix);
    virtual.matrixWorldInverse.copy(virtual.matrix).invert();
    virtual.matrixAutoUpdate = false;
    virtual.matrixWorldAutoUpdate = false;
    if (camera.coordinateSystem !== virtual.coordinateSystem) virtual.updateProjectionMatrix();
    virtual.projectionMatrix.elements[12] *= -1;
    reflectedVP.multiplyMatrices(virtual.projectionMatrix, virtual.matrixWorldInverse);
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const x of [area.min.x, area.max.x])
      for (const z of [area.min.z, area.max.z]) {
        point.set(x, WATER_Y, z).applyMatrix4(reflectedVP);
        x0 = Math.min(x0, point.x);
        x1 = Math.max(x1, point.x);
        y0 = Math.min(y0, point.y);
        y1 = Math.max(y1, point.y);
      }
    // 给法线扰动、镜头移动及河面波峰留出取样边缘。只渲染水面在虚相机内占据的小窗口。
    x0 = Math.max(-1.06, x0 - 0.07);
    x1 = Math.min(1.06, x1 + 0.07);
    y0 = Math.max(-1.06, y0 - 0.09);
    y1 = Math.min(1.06, y1 + 0.09);
    if (x1 <= x0 || y1 <= y0) {
      wasVisible = false;
      return;
    }
    const sx = 2 / (x1 - x0),
      sy = 2 / (y1 - y0);
    crop.set(sx, 0, 0, -(x0 + x1) * sx * 0.5, 0, sy, 0, -(y0 + y1) * sy * 0.5, 0, 0, 1, 0, 0, 0, 0, 1);
    virtual.projectionMatrix.premultiply(crop);
    if (!aboveWater(virtual, plane, clip, corner)) return;
    const w = captureSize(target.width, size.x * (x1 - x0) * 0.27, 608);
    const h = captureSize(target.height, size.y * (y1 - y0) * 0.27, 384);
    if (w !== target.width || h !== target.height) target.setSize(w, h);

    const restoreTarget = preserveTarget(),
      oldXr = renderer.xr.enabled;
    const oldAuto = renderer.autoClear,
      oldColor = renderer.autoClearColor,
      oldDepth = renderer.autoClearDepth,
      oldStencil = renderer.autoClearStencil;
    const oldAlpha = renderer.getClearAlpha();
    renderer.getClearColor(clearColor);
    const oldBackground = scene.background,
      oldNode = scene.backgroundNode;
    const oldShadow = gpu ? false : renderer.shadowMap.autoUpdate,
      needsShadow = gpu ? false : renderer.shadowMap.needsUpdate;
    busy = true;
    hidden.length = 0;
    try {
      for (const o of omitted)
        if (o.visible) {
          hidden.push(o);
          o.visible = false;
        }
      prepareActors?.(virtual, CLIP_Y);
      scene.background = null;
      scene.backgroundNode = null;
      renderer.xr.enabled = false;
      if (!gpu) {
        renderer.shadowMap.autoUpdate = false;
        // 首次从江面机位进入时，主画面还没有生成 PCF 深度比较纹理。
        // 让 Three 在正常的阴影子通道中先绘好它们；后续采集可以直接复用。
        renderer.shadowMap.needsUpdate =
          renderer.shadowMap.enabled &&
          shadowLights.some((light) => light.visible && light.layers.test(virtual.layers) && light.shadow.map === null);
      }
      renderer.autoClear = true;
      renderer.autoClearColor = true;
      renderer.autoClearDepth = true;
      renderer.autoClearStencil = false;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(target);
      renderer.render(scene, virtual);
      matrix
        .copy(gpu ? GPU_UV_BIAS : GL_UV_BIAS)
        .multiply(virtual.projectionMatrix)
        .multiply(virtual.matrixWorldInverse);
      lastWorld.copy(camera.matrixWorld);
      lastProjection.copy(camera.projectionMatrix);
      oldDirection.copy(direction);
      previousTime = time;
      lastCapture = now;
      valid = true;
    } finally {
      restoreTarget();
      if (!gpu) {
        renderer.shadowMap.autoUpdate = oldShadow;
        renderer.shadowMap.needsUpdate = needsShadow;
      }
      renderer.setClearColor(clearColor, oldAlpha);
      renderer.autoClear = oldAuto;
      renderer.autoClearColor = oldColor;
      renderer.autoClearDepth = oldDepth;
      renderer.autoClearStencil = oldStencil;
      renderer.xr.enabled = oldXr;
      scene.background = oldBackground;
      scene.backgroundNode = oldNode;
      for (const o of hidden) o.visible = true;
      busy = false;
      prepareActors?.(camera);
    }
  }
  return { texture: target.texture, matrix, update, classifyStatic, dispose: () => target.dispose() };
}
