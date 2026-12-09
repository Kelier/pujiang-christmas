import * as THREE from 'three';
import { MODEL_LAYER } from './gpu-static-light';

/** 同一副门扇、座椅和车厢在不同位置重复出现，用实例绘制共享几何及材质。 */
export function trainInstances(scene: THREE.Scene, train: THREE.Group) {
  const identical = new Map<string, THREE.Mesh[]>();
  train.traverse((node) => {
    if (
      !(node instanceof THREE.Mesh) ||
      Array.isArray(node.material) ||
      node.material.transparent ||
      node.morphTargetInfluences
    )
      return;
    const key = [node.geometry.uuid, node.material.uuid, node.castShadow, node.receiveShadow].join('/');
    const members = identical.get(key);
    if (members) members.push(node);
    else identical.set(key, [node]);
  });
  const root = new THREE.Group();
  root.name = '列车 · 实时实例';
  root.userData.excludeRiverMirror = true;
  root.matrixAutoUpdate = false;
  scene.add(root);
  const inverse = new THREE.Matrix4(),
    local = new THREE.Matrix4(),
    previous = new THREE.Matrix4();
  const groups: { mesh: THREE.InstancedMesh; sources: THREE.Mesh[] }[] = [];
  for (const sources of identical.values()) {
    if (sources.length < 2) continue;
    const first = sources[0],
      mesh = new THREE.InstancedMesh(first.geometry, first.material, sources.length);
    mesh.name = first.name;
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.instanceMatrix.setUsage(THREE.StreamDrawUsage);
    for (const source of sources) source.layers.set(MODEL_LAYER);
    groups.push({ mesh, sources });
    root.add(mesh);
  }
  let lastRevision = -1;
  /** 根矩阵负责列车行驶，仅在门扇相对车体滑动时才更新实例缓冲与包围球。 */
  function update(revision: number): void {
    if (revision === lastRevision) return;
    lastRevision = revision;
    train.updateWorldMatrix(true, true);
    root.matrix.copy(train.matrixWorld);
    root.matrixWorldNeedsUpdate = true;
    inverse.copy(train.matrixWorld).invert();
    for (const { mesh, sources } of groups) {
      let changed = false;
      for (let i = 0; i < sources.length; i++) {
        local.multiplyMatrices(inverse, sources[i].matrixWorld);
        // 实例属性使用 float32，先同精度比较，避免行驶时误判静止座椅为移动。
        for (let j = 0; j < 16; j++) local.elements[j] = Math.fround(local.elements[j]);
        mesh.getMatrixAt(i, previous);
        if (!previous.equals(local)) {
          mesh.setMatrixAt(i, local);
          changed = true;
        }
      }
      if (changed || !mesh.boundingSphere) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
  }
  return { update };
}
