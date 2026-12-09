import * as THREE from 'three';
import { ModelKit, type Point3 } from './kit';
import {planZ} from './geography';

export interface FerryPose {
  x: number;
  z: number;
  heading: number;
  way: number;
  speed: number;
}

/** 填入渡轮当前的原始河道坐标；航向用拓宽后的水面比例计算。 */
export function ferryPose(time: number, out: FerryPose): void {
  const clock = ((time % 48) + 48) % 48,
    back = clock >= 24,
    part = back ? clock - 24 : clock;
  const u = THREE.MathUtils.clamp((part - 3.2) / 17.6, 0, 1),
    smooth = u * u * (3 - 2 * u);
  const s = back ? 1 - smooth : smooth,
    a = Math.PI * s;
  const tide = s * s * s * (10 + s * (-15 + 6 * s)),
    dt = 30 * s * s * (1 - s) * (1 - s);
  const lon = 10.35 * Math.PI * Math.cos(a),
    lat = (-3.03 + 0.98) * dt;
  out.x = -18.05 + 10.35 * Math.sin(a);
  out.z = -0.98 + (-3.03 + 0.98) * tide;
  const h=.001;
  const slopeX=(planZ(out.x+h,out.z)-planZ(out.x-h,out.z))/(2*h);
  const slopeZ=(planZ(out.x,out.z+h)-planZ(out.x,out.z-h))/(2*h);
  const cross=lon*slopeX+lat*slopeZ;
  out.heading=Math.atan2(-cross,lon);
  out.way = back ? -1 : 1;
  out.speed = (Math.hypot(lon,cross) * 6 * u * (1 - u)) / 17.6;
}

const IVORY = '#d8d1b7',
  GREEN = '#446962',
  DARK = '#3c5555';
/** 椭圆折面截线带出双端渡船的收束艏艉、中央船腹与水线擦痕。 */
function hullShell(k: ModelKit): void {
  const rings = [
    [-1.91, 0.025, 0.24],
    [-1.73, 0.22, 0.21],
    [-1.36, 0.43, 0.15],
    [-0.87, 0.53, 0.14],
    [0.8, 0.53, 0.14],
    [1.34, 0.42, 0.15],
    [1.71, 0.22, 0.21],
    [1.91, 0.025, 0.24],
  ];
  const x: number[] = [],
    colors: number[] = [];
  /** 船壳面按水线、上舷侧和防擦带设色。 */
  function quad(a: Point3, b: Point3, c: Point3, d: Point3, color: string): void {
    const t = new THREE.Color(color);
    for (const v of [a, c, b, a, d, c]) {
      x.push(...v);
      colors.push(t.r, t.g, t.b);
    }
  }
  /** 船体分为吃水红、墨绿上舷和浅色甲板。 */
  function ring(i: number): Point3[] {
    const [xx, beam, sheer] = rings[i];
    return [
      [xx, -0.135, -beam * 0.58],
      [xx, -0.035, -beam * 0.92],
      [xx, 0.024, -beam],
      [xx, sheer, -beam],
      [xx, sheer, beam],
      [xx, 0.024, beam],
      [xx, -0.035, beam * 0.92],
      [xx, -0.135, beam * 0.58],
    ];
  }
  for (let i = 0; i < rings.length - 1; i++) {
    const a = ring(i),
      b = ring(i + 1);
    for (let j = 0; j < a.length; j++) {
      const n = (j + 1) % a.length;
      quad(
        a[j],
        b[j],
        b[n],
        a[n],
        ['#855444', '#ab745a', '#355552', '#988d75', '#355552', '#ab745a', '#855444', '#505153'][j],
      );
    }
    for (const side of [-1, 1]) {
      const [xa, ra, ya] = rings[i],
        [xb, rb, yb] = rings[i + 1];
      k.beam([xa, ya - 0.047, side * ra], [xb, yb - 0.047, side * rb], 0.025, '#373f3e', 7);
      k.beam([xa, ya + 0.003, side * ra], [xb, yb + 0.003, side * rb], 0.012, '#b6a883', 6);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(x, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  k.mesh(geometry, 0, 0, 0, '#ffffff', { finish: 'metal' });
}
/** 沿两舷设置真实窗洞、亮暗舱内、敞廊扶手及供乘客辨认的救生圈。 */
function cabin(k: ModelKit): void {
  k.box(0, 0.205, 0, 2.83, 0.13, 0.89, IVORY, { finish: 'ceramic' });
  k.box(0, 0.298, 0, 2.29, 0.125, 0.78, GREEN, { finish: 'metal' });
  k.box(0, 0.571, 0, 2.5, 0.061, 0.86, IVORY);
  for (const side of [-1, 1]) {
    const z = side * 0.39;
    k.box(0, 0.37, z, 2.28, 0.105, 0.035, IVORY);
    k.box(0, 0.551, z, 2.31, 0.049, 0.039, IVORY);
    for (let j = 0; j < 9; j++) {
      const x = -1.12 + j * 0.28;
      k.box(x, 0.463, z, 0.028, 0.188, 0.041, IVORY);
      if (j === 8) continue;
      k.box(x + 0.139, 0.462, z - side * 0.02, 0.24, 0.15, 0.01, ['#73918a', '#9aab92', '#696e64', '#879484'][j % 4], {
        finish: 'glass',
      });
      if (j % 3 === 1) k.box(x + 0.204, 0.475, z - side * 0.011, 0.024, 0.135, 0.009, '#b9ae85');
    }
    k.box(0, 0.625, side * 0.341, 1.81, 0.049, 0.042, DARK);
    for (let j = 0; j < 8; j++) {
      const xx = -0.86 + j * 0.245;
      k.beam([xx, 0.648, side * 0.342], [xx, 0.813, side * 0.342], 0.01, IVORY, 6);
    }
    k.beam([-0.89, 0.813, side * 0.342], [0.89, 0.813, side * 0.342], 0.013, IVORY, 6);
    k.beam([-0.89, 0.728, side * 0.342], [0.89, 0.728, side * 0.342], 0.008, GREEN, 5);
    for (const end of [-1, 1]) {
      const x = end * 1.02;
      k.mesh(new THREE.TorusGeometry(0.068, 0.016, 6, 16), x, 0.376, side * 0.425, '#bf6846');
      for (const zz of [-1, 1]) k.box(x + zz * 0.053, 0.376, side * 0.435, 0.026, 0.043, 0.017, '#dfd2ae');
    }
    for (const x of [-0.71, 0, 0.71]) k.box(x, 0.568, side * 0.435, 0.2, 0.015, 0.018, '#ffdfad', { glow: 1.1 });
  }
  // 两个驾驶端能在靠岸后换向，船体不用在泊位原地调头。
  for (const side of [-1, 1]) {
    const xx = side * 0.83;
    k.box(xx, 0.709, 0, 0.51, 0.215, 0.53, IVORY);
    k.box(xx, 0.866, 0, 0.59, 0.061, 0.62, GREEN);
    for (const edge of [-1, 1]) {
      k.box(xx, 0.776, edge * 0.27, 0.413, 0.096, 0.012, '#536d71', { finish: 'glass' });
      k.box(xx, 0.774, edge * 0.279, 0.023, 0.098, 0.019, IVORY);
    }
    for (const zz of [-0.13, 0.13])
      k.box(xx + side * 0.261, 0.778, zz, 0.018, 0.092, 0.198, '#8c9f93', { finish: 'glass' });
    k.box(side * 1.59, 0.238, 0, 0.25, 0.068, 0.43, '#acaa8e');
    k.cylinder(side * 1.49, 0.268, 0.33, 0.035, 0.044, 0.12, DARK, 8);
    for (const z of [-0.4, 0.4]) {
      for (let i = 0; i < 3; i++)
        k.beam(
          [side * (1.18 + i * 0.19), 0.17, z * (1 - i * 0.11)],
          [side * (1.18 + i * 0.19), 0.405, z * (1 - i * 0.11)],
          0.009,
          IVORY,
          5,
        );
      k.beam([side * 1.17, 0.405, z], [side * 1.57, 0.405, z * 0.77], 0.012, IVORY, 6);
    }
  }
  for (const x of [-0.55, -0.28, 0.02, 0.32, 0.58]) {
    k.box(x, 0.639, -0.086, 0.115, 0.071, 0.24, '#8b6a52');
    k.box(x - 0.034, 0.694, -0.088, 0.043, 0.119, 0.245, '#9c7859');
  }
  k.cylinder(0, 0.732, 0.098, 0.079, 0.094, 0.314, '#a97454', 12);
  k.cylinder(0, 0.893, 0.098, 0.09, 0.089, 0.031, DARK, 12);
  k.cylinder(0.55, 1.003, 0, 0.011, 0.016, 0.28, IVORY, 7);
  k.box(0.637, 1.064, 0.003, 0.164, 0.067, 0.009, '#a84c45');
  k.sphere(0.91, 0.884, 0.245, 0.019, 0.018, 0.019, '#6bbaa5', { glow: 1.4 });
  k.sphere(0.91, 0.884, -0.245, 0.018, 0.018, 0.018, '#d9826b', { glow: 1.4 });
}
/** 标准 GLB 中的两道碎白沫由细小弯月形网格组成，分叉、收尖并露出底下的江水。 */
function bakedWake():THREE.Group{
  const points:number[]=[],colors:number[]=[],indices:number[]=[];
  const shades=['#7d9a96','#9aadaa','#adbdb6','#708c8a'].map(shade=>new THREE.Color(shade));
  let seed=0xba0672;
  /** 固定碎沫位置，重复导出不会改变模型的顶点和索引。 */
  function random():number{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
  for(const side of [-1,1])for(let jet=0;jet<2;jet++)for(let i=0;i<23;i++){
    if(random()<.16)continue;
    const age=(i+random()*.85)/23,x=-.03-age*2.72;
    const z=side*(jet?.29+.66*age:.14+.24*age)+.07*(random()-.5);
    const length=(.092+random()*.115)*(1+.45*age),width=(.014+.019*random())*(1-.4*age);
    const lean=side*(.14+random()*.27),bend=(random()-.49)*width*2.35;
    const shade=shades[Math.floor(random()*shades.length)],start=points.length/3;
    for(let j=0;j<=5;j++){
      const t=j/5,along=(t-.5)*length,weight=.025+.975*Math.sin(Math.PI*t);
      for(const edge of [-1,1]){
        points.push(x+along,.0048+.0034*weight,z-along*lean+bend*weight+edge*width*weight);
        const light=.84+.14*weight+(edge+1)*.012;
        colors.push(shade.r*light,shade.g*light,shade.b*light);
      }
      if(j){const n=start+2*j;indices.push(n-2,n-1,n,n,n-1,n+1);}
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:.025,side:THREE.DoubleSide});
  material.name='导出水面 · 抛开的碎小气泡';
  const mesh=new THREE.Mesh(geometry,material);mesh.name='双推进器 · 离散沫丝';
  const group=new THREE.Group();group.name='船尾 · 导出碎沫';group.userData.exportOnlyWake=true;
  group.visible=false;group.add(mesh);return group;
}
/** 东金线意象的双端轮渡，在金陵东路与东昌路两座浮台间缓入、靠泊、离岸。 */
export function huangpuFerry(): {root:THREE.Group;animate:(time:number)=>void;setExportMode:(enabled:boolean)=>void} {
  const k = new ModelKit();
  k.group('铆接船壳与水线', () => hullShell(k));
  k.group('双层客舱与敞廊', () => cabin(k));
  const root = k.finish('黄浦江 · 东金线双端轮渡'),
    foam = bakedWake();
  root.add(foam);
  const state: FerryPose = { x: 0, z: 0, heading: 0, way: 1, speed: 0 };
  /** 波浪与靠泊使用共同的 48 秒时钟，旋转和平移每帧恢复原始坐标。 */
  function animate(time: number): void {
    ferryPose(time, state);
    const a = (time * Math.PI) / 24,
      amp = Math.min(1, state.speed * 0.82);
    root.position.set(state.x, -0.636 + 0.014 * Math.sin(11 * a + 0.3) + 0.007 * Math.sin(17 * a), state.z);
    root.rotation.set(0.017 * Math.sin(9 * a + 0.44), state.heading, 0.008 * Math.sin(8 * a + 0.4), 'YXZ');
    foam.position.set(-state.way * 1.54, -root.position.y - 0.618, 0);
    foam.rotation.y = state.way > 0 ? 0 : Math.PI;
    foam.scale.set(Math.max(0.001, amp), 1, Math.max(0.001, amp));
  }
  animate(0);
  /** 仅在导出器复制场景时纳入几何尾沫；现场渲染由两端水面着色器重建。 */
  function setExportMode(enabled:boolean):void{foam.visible=enabled;}
  return {root,animate,setExportMode};
}
