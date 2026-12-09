import * as THREE from 'three';

const EAST_QUAY = -4;
const WEST_QUAY = .22;
const BANK_SHIFT = 3;

/** 江心轻轻偏转，两岸的街道和轨道在退入街坊后恢复平直。 */
export function planZ(x: number, z: number): number {
  const across = THREE.MathUtils.clamp((z - EAST_QUAY) / (WEST_QUAY - EAST_QUAY), 0, 1);
  const inland = Math.max(EAST_QUAY - z, z - WEST_QUAY, 0);
  const curvature = 1 - THREE.MathUtils.smoothstep(inland, 0, 3.9);
  return z + BANK_SHIFT * (2 * across - 1) + curvature * 1.10 * Math.sin(.132 * x + .21);
}

/** 船体、灯具和人物以同一条岸线定位，保留道具自身的长宽。 */
export function placeOnPlan(p: THREE.Vector3): void {
  p.z = planZ(p.x, p.z);
}

/** 只把静态几何烘焙一次。使用逆变换也能处理嵌套地块的旋转与缩尺。 */
export function reshapeGround(root: THREE.Object3D): void {
  root.updateWorldMatrix(true, true);
  const point = new THREE.Vector3(), normal = new THREE.Vector3();
  const inverse = new THREE.Matrix4(), toWorld = new THREE.Matrix3(), toLocal = new THREE.Matrix3();
  const rigidMembers=new Set<THREE.Object3D>();
  root.traverse(node => {
    if(rigidMembers.has(node))return;
    const anchor:unknown=node.userData.rigidCityPlot;
    if(Array.isArray(anchor)&&typeof anchor[0]==='number'&&typeof anchor[1]==='number'){
      // 同一楼的门窗、厚墙和屋顶保持刚性；只平移地块中心，避免大面墙吞没窗扇。
      node.getWorldPosition(point);
      point.z+=planZ(anchor[0],anchor[1])-anchor[1];
      node.parent?.worldToLocal(point);node.position.copy(point);
      node.traverse(member=>rigidMembers.add(member));
      return;
    }
    if (!(node instanceof THREE.Mesh)) return;
    const original = node.geometry;
    original.computeBoundingBox();
    const extent = original.boundingBox!.clone().applyMatrix4(node.matrixWorld);
    inverse.copy(node.matrixWorld).invert();
    if (extent.min.z >= WEST_QUAY + 3.9 || extent.max.z <= EAST_QUAY - 3.9) {
      const anchor = node.getWorldPosition(point);
      anchor.z += extent.min.z >= WEST_QUAY + 3.9 ? BANK_SHIFT : -BANK_SHIFT;
      node.parent?.worldToLocal(anchor);
      node.position.copy(anchor);
      return;
    }
    const geometry = original.clone();
    const {position, normal: normals} = geometry.attributes;
    toWorld.getNormalMatrix(node.matrixWorld);
    toLocal.getNormalMatrix(inverse);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
      const {x,z} = point;
      if (normals) {
        const dx = (planZ(x + .002, z) - planZ(x - .002, z)) / .004;
        const dz = (planZ(x, z + .002) - planZ(x, z - .002)) / .004;
        normal.fromBufferAttribute(normals, i).applyNormalMatrix(toWorld);
        normal.set(normal.x - dx * normal.z / dz, normal.y, normal.z / dz).applyNormalMatrix(toLocal);
        normals.setXYZ(i,normal.x,normal.y,normal.z);
      }
      point.z = planZ(x,z);
      point.applyMatrix4(inverse);
      position.setXYZ(i,point.x,point.y,point.z);
    }
    geometry.computeBoundingBox();geometry.computeBoundingSphere();
    node.geometry = geometry;
  });
  root.updateWorldMatrix(true,true);
}
