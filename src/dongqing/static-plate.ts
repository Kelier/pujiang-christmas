import * as THREE from 'three';
import { MeshBasicNodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { Discard, Fn, If, screenUV, texture, vec4, positionGeometry } from 'three/tsl';

const CAPTURE_LAYER = 27;

/** 固定机位复用建筑的线性颜色和深度，行人、列车、天气、水面仍逐帧与它做真实深度测试。 */
export function staticPlate(
  renderer: WebGPURenderer,
  scene: THREE.Scene,
  root: THREE.Group,
  camera: THREE.OrthographicCamera,
) {
  const depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  depth.minFilter = depth.magFilter = THREE.NearestFilter;
  const target = new THREE.RenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthTexture: depth,
  });
  target.texture.colorSpace = THREE.LinearSRGBColorSpace;
  const mat = new MeshBasicNodeMaterial({ fog: false, toneMapped: false, depthWrite: true, depthTest: true });
  // 缓存采用与主通道相同的光栅尺寸与投影，顶点直接覆盖裁剪空间。
  mat.vertexNode = vec4(positionGeometry.xy, 0, 1);
  mat.fragmentNode = Fn(() => {
    // 无建筑深度的像素保留主通道的天空与透明物件。
    If(texture(depth, screenUV).r.greaterThanEqual(0.99999), () => {
      Discard();
    });
    return texture(target.texture, screenUV);
  })();
  mat.depthNode = texture(depth, screenUV).r;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  plate.frustumCulled = false;
  plate.renderOrder = -100000;
  plate.visible = false;
  plate.name = '固定机位 · 建筑原色与深度';
  scene.add(plate);
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.layers.enable(CAPTURE_LAYER);
  });
  scene.traverse((o) => {
    if (o instanceof THREE.Light && o.layers.isEnabled(0)) o.layers.enable(CAPTURE_LAYER);
  });
  const lastView = new THREE.Matrix4(),
    lastProjection = new THREE.Matrix4(),
    size = new THREE.Vector2();
  let valid = false,
    stable = 0;
  /** 在专用图层绘制一次，随后恢复相机和附件。背景由主通道实时生成。 */
  function capture(): void {
    const viewMask = camera.layers.mask,
      previous = renderer.getRenderTarget(),
      mrt = renderer.getMRT();
    const background = scene.background,
      sky = scene.backgroundNode;
    try {
      renderer.setMRT(null);
      renderer.setRenderTarget(target);
      camera.layers.set(CAPTURE_LAYER);
      scene.background = null;
      scene.backgroundNode = null;
      renderer.clear();
      renderer.render(scene, camera);
      valid = true;
    } finally {
      camera.layers.mask = viewMask;
      scene.background = background;
      scene.backgroundNode = sky;
      renderer.setRenderTarget(previous);
      renderer.setMRT(mrt);
    }
  }
  /** 稳定数帧才采集，转动、缩放、改变灯光时立即恢复直接渲染。 */
  function begin(dirty: boolean): boolean {
    renderer.getDrawingBufferSize(size);
    if (size.x !== target.width || size.y !== target.height) {
      target.setSize(size.x, size.y);
      valid = false;
      stable = 0;
    }
    camera.updateWorldMatrix(true, false);
    if (dirty || !lastView.equals(camera.matrixWorld) || !lastProjection.equals(camera.projectionMatrix)) {
      lastView.copy(camera.matrixWorld);
      lastProjection.copy(camera.projectionMatrix);
      valid = false;
      stable = 0;
      return false;
    }
    if (++stable < 5) return false;
    if (!valid) capture();
    root.visible = false;
    plate.visible = true;
    return true;
  }
  /** 恢复原物体以供河面反射及其他机位捕捉。 */
  function end(): void {
    root.visible = true;
    plate.visible = false;
  }
  /** 材质、窗口或几何改变后下一次稳定画面重新采集。 */
  function invalidate(): void {
    valid = false;
    stable = 0;
  }
  return { begin, end, invalidate };
}
