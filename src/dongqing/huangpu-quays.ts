import * as THREE from 'three';
import {quayStone} from './quay-stone';
import { ModelKit, type Point3 } from './kit';

const EDGE_X = 22.25,
  IRON = '#475954',
  BRASS = '#ae956c';
/** 长构件沿 x 分片，使模型的实体侧壁和顶面同样适应弯曲岸线。 */
export function longBlock(
  k: ModelKit,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: string,
): void {
  const geo = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.ceil(w / 0.55)), 1, 1);
  k.mesh(geo, x, y, z, color);
}
/** 甲板截面在过道两端使用给定高度，水平投影与扶手完全一致。 */
function ramp(k: ModelKit, x: number, width: number, z0: number, z1: number, y0: number, y1: number): void {
  const geo = new THREE.BufferGeometry(),
    v: number[] = [];
  /** 上、下及四条封边均使用有厚度的钢板。 */
  const quad = (a: Point3, b: Point3, c: Point3, d: Point3): void => {
    v.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  const y = (z: number) => THREE.MathUtils.lerp(y0, y1, (z - z0) / (z1 - z0));
  for (let i = 0; i < 5; i++) {
    const za = z0 + ((z1 - z0) * i) / 5,
      zb = z0 + ((z1 - z0) * (i + 1)) / 5,
      a: Point3 = [x - width / 2, y(za), za],
      b: Point3 = [x + width / 2, y(za), za],
      c: Point3 = [x + width / 2, y(zb), zb],
      d: Point3 = [x - width / 2, y(zb), zb];
    const aa: Point3 = [a[0], a[1] - 0.098, a[2]],
      bb: Point3 = [b[0], b[1] - 0.098, b[2]],
      cc: Point3 = [c[0], c[1] - 0.098, c[2]],
      dd: Point3 = [d[0], d[1] - 0.098, d[2]];
    quad(a, d, c, b);
    quad(aa, bb, cc, dd);
    quad(a, aa, dd, d);
    quad(c, cc, bb, b);
    if (i === 0) quad(b, bb, aa, a);
    if (i === 4) quad(d, dd, cc, c);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.computeVertexNormals();
  k.mesh(geo, 0, 0, 0, '#747e79', { finish: 'metal' });
  for (let j = 1; j < 15; j++) {
    const zz = THREE.MathUtils.lerp(z0, z1, j / 15);
    k.box(x, y(zz) + 0.005, zz, width - 0.05, 0.008, Math.abs(z1 - z0) / 126, '#9b9d8c', { finish: 'metal' });
  }
  for (const side of [-1, 1]) {
    const xx = x + side * (width / 2 - 0.04);
    for (let j = 0; j < 4; j++) {
      const zz = THREE.MathUtils.lerp(z0, z1, j / 3);
      k.beam([xx, y(zz) - 0.02, zz], [xx, y(zz) + 0.66, zz], 0.024, IRON, 7);
    }
    for (const h of [0.32, 0.66])
      k.beam([xx, y0 + h, z0], [xx, y1 + h, z1], h > 0.5 ? 0.029 : 0.016, h > 0.5 ? BRASS : IRON, 8);
  }
}
/** 金陵东路和东昌路浮台各自接到本岸；两座浮台之间保留航道。 */
function landing(k: ModelKit, east: boolean): void {
  const x = -18.05,
    z = east ? -3.455 : -0.53,
    side = east ? 1 : -1,
    inner = z - side * 0.17,
    outer = z + side * 0.17;
  const shore = east ? -4.09 : 0.3,
    tip = east ? -3.45 : -0.42;
  k.box(x, -0.433, z, 4.0, 0.24, 0.345, '#515f5d', { finish: 'metal' });
  k.box(x, -0.332, z, 4.03, 0.064, 0.355, '#6e7264');
  // 防滑木条、铆钉和外缘的间隔警示漆，踏面高度为 -.30。
  for (let j = 0; j < 37; j++) {
    const xx = x - 1.94 + j * 0.108;
    k.box(xx, -0.302, z, 0.104, 0.004, 0.337, ['#9d8a6e', '#9b876c', '#94846d'][j % 3], { finish: 'timber' });
    if (j % 3 === 0) k.box(xx, -0.298, outer - side * 0.012, 0.096, 0.004, 0.023, '#d4b56f');
  }
  for (const dx of [-1.83, -1.1, 0.98, 1.83]) {
    const xx = x + dx;
    k.cylinder(xx, -0.233, outer - side * 0.057, 0.032, 0.041, 0.13, IRON, 9);
    k.beam([xx - 0.069, -0.168, outer - side * 0.057], [xx + 0.069, -0.168, outer - side * 0.057], 0.027, '#897e64', 8);
    const ring = new THREE.TorusGeometry(0.099, 0.025, 6, 14);
    k.mesh(ring, xx, -0.48, outer + side * 0.031, '#303b3b');
    k.beam([xx - 0.055, -0.329, outer], [xx - 0.069, -0.401, outer + side * 0.036], 0.008, '#8e8265', 5);
  }
  for (const dx of [-1.96, 1.96]) {
    const xx = x + dx;
    k.cylinder(xx, -0.25, inner, 0.066, 0.079, 0.94, '#596461', 10);
    k.cylinder(xx, 0.198, inner, 0.082, 0.079, 0.053, '#a18f6d', 10);
    k.box(xx, 0.038, inner, 0.142, 0.049, 0.134, '#d4bf8d');
    for (const dz of [inner, outer]) k.beam([xx, -0.3, dz], [xx, 0.221, dz], 0.021, IRON, 7);
    k.beam([xx, 0.22, inner], [xx, 0.22, outer], 0.022, BRASS, 8);
  }
  ramp(k, x, 1.21, shore, tip, 0.02, -0.3);
  // 柱与标牌沿着两翼摆放，扶桥正中通行带保持完整。
  const gx = x + (east ? -1 : 1) * 1.21,
    gz = east ? -4.15 : 0.34;
  k.cylinder(gx, 0.7, gz, 0.042, 0.055, 1.39, IRON, 8);
  k.box(gx, 1.24, gz, 0.99, 0.41, 0.064, '#35594f');
  k.sign(east ? '东昌路渡口' : '金陵东路渡口', gx, 1.285, gz + 0.035, 0.92, 0.22, {
    ink: '#ede0bd',
    paper: '#35594f',
    font: '"Songti SC",serif',
  });
  k.sign('东 金 线', gx, 1.11, gz + 0.036, 0.61, 0.091, { ink: '#e2cc98', paper: '#35594f' });
  k.sign(east ? '东昌路' : '金陵东路', gx, 1.24, gz - 0.036, 0.9, 0.26, {
    ink: '#ead9b5',
    paper: '#35594f',
    ry: Math.PI,
  });
}
/** 把原有压顶石合并为每岸一件。只在上口留细倒角，竖向石缝与原栏杆柱、登船缺口对齐。 */
function coping(z:number,east:boolean):THREE.Mesh{
  const xyz:number[]=[],uv:number[]=[],rgb:number[]=[],index:number[]=[];
  /** 单独存每个面的法线，让倒角受光，整段湿迹沿世界坐标连续。 */
  function quad(a:Point3,b:Point3,c:Point3,d:Point3,shade:number):void{
    const start=xyz.length/3;
    const endFace=Math.abs(c[0]-a[0])<.02&&Math.abs(b[0]-a[0])<.02;
    for(const [x,y,zz] of [a,b,c,d]){
      xyz.push(x,y,zz);uv.push((endFace?x+zz-z:x)/5.65,(zz-z)/1.85+y*.81+(east?.67:.42));rgb.push(shade,shade,shade);
    }
    index.push(start,start+1,start+2,start,start+2,start+3);
  }
  for(let i=0;i<58;i++){
    const x=-21.88+i*.765;if(Math.abs(x+18.05)<.79)continue;
    const shade=.90+.10*((i*7)%13)/12,w=.372,d=east?.16:.071,cut=east?.014:.005,bottom=.0045,top=east?.1515:.017;
    const rim:Point3[]=[[x-w,top-cut,z+d],[x+w,top-cut,z+d],[x+w,top-cut,z-d],[x-w,top-cut,z-d]];
    const face:Point3[]=[[x-w+cut,top,z+d-cut],[x+w-cut,top,z+d-cut],[x+w-cut,top,z-d+cut],[x-w+cut,top,z-d+cut]];
    const base=rim.map(([xx,,zz]):Point3=>[xx,bottom,zz]);
    quad(face[0],face[1],face[2],face[3],shade);
    quad(base[3],base[2],base[1],base[0],shade);
    for(let j=0;j<4;j++){
      const k=(j+1)%4;quad(base[j],base[k],rim[k],rim[j],shade);quad(rim[j],rim[k],face[k],face[j],shade);
    }
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));geo.setIndex(index);geo.computeVertexNormals();
  const m=quayStone(east,true);m.vertexColors=true;const mesh=new THREE.Mesh(geo,m);
  mesh.name=east?'陆家嘴岸栏杆压顶石':'外滩岸栏杆压顶石';mesh.castShadow=true;mesh.receiveShadow=true;return mesh;
}

/** 外滩使用与两栋历史建筑一致的街面缩尺，细钢护栏在成年人腰际收边。 */
function bundRailing(k:ModelKit,z:number):void{
  for(const [start,end] of [[-22.12,-18.91],[-17.19,22.08]]){
    const bays=Math.ceil((end-start)/.234);
    for(let i=0;i<=bays;i++){
      const x=start+(end-start)*i/bays;
      k.cylinder(x,.049,z,.0038,.0054,.070,IRON,6);
      if(i===bays)break;
      const next=start+(end-start)*(i+1)/bays;
      for(const y of [.039,.079])k.beam([x,y,z],[next,y,z],y>.07?.0048:.0025,IRON,5);
      for(const t of [.25,.5,.75])k.box(x+(next-x)*t,.051,z,.0037,.052,.0037,IRON);
    }
  }
}

/** 修整石砌防汛墙、下层水线、铁艺观景护栏和滨江灯柱。 */
export function buildQuays(k: ModelKit): void {
  for (const [z, side] of [
    [0.22, -1],
    [-4, 1],
  ]) {
    const east = side === 1,
      wallFace = z + side * 0.125,
      stone = east ? '#929689' : '#9a9586';
    longBlock(k, 0, -0.51, z, EDGE_X * 2, 1.05, 0.25, stone);
    longBlock(k, 0, -0.594, wallFace, EDGE_X * 2, 0.107, 0.02, east ? '#727e72' : '#797c6a');
    longBlock(k, 0, -0.715, wallFace, EDGE_X * 2, 0.099, 0.024, '#656e62');
    for (let row = 0; row < 3; row++) {
      const stride = 1.08,
        y = -0.13 - row * 0.179;
      for (let start = -EDGE_X - (row % 2) * 0.53, i = 0; start < EDGE_X; start += stride, i++) {
        const left = Math.max(start, -EDGE_X),
          right = Math.min(start + stride - 0.018, EDGE_X);
        if (right - left < 0.055) continue;
        k.box(
          (left + right) / 2,
          y,
          wallFace + side * 0.014,
          right - left,
          0.164,
          0.024,
          (east ? ['#96968b', '#919286', '#949487', '#9b998b'] : ['#a19a89', '#a59a86', '#9b9485', '#9f9482'])[
            (i * 5 + row) % 4
          ],
        );
      }
    }
    k.root.add(coping(z,east));
    if(!east)bundRailing(k,z);
    for (let i = 0; i < 58; i++) {
      const x = -21.88 + i * 0.765;
      // 等候口留出登船通道，保留的混凝土结构位于脚底以下。
      if (Math.abs(x + 18.05) < 0.79) continue;
      if(!east){
        if(i%6===0){
          k.box(x,-.169,wallFace+side*.036,.32,.109,.034,'#786948');
          k.box(x,-.174,wallFace+side*.058,.215,.026,.014,'#ffd195',{glow:1.36});
        }
        continue;
      }
      k.cylinder(x, 0.428, z, 0.022, 0.031, 0.592, east ? '#75817b' : IRON, 7);
      k.cylinder(x, 0.161, z, 0.048, 0.058, 0.09, east ? '#89938d' : '#786f58', 8);
      k.sphere(x, 0.736, z, 0.036, 0.031, 0.036, east ? '#989b90' : '#9c8e6e');
      if (i % 6 === 1) {
        k.box(x, 0.253, z, 0.163, 0.34, 0.168, stone);
        k.box(x, 0.446, z, 0.177, 0.063, 0.172, '#b9b19c');

      }
      if (Math.abs(x + 0.765 + 18.05) < 0.79 || i === 57) continue;
      const rail = east ? '#819088' : '#625f4d';
      for (const y of [0.3, 0.5, 0.71])
        k.beam([x, y, z], [x + 0.765, y, z], y > 0.68 ? 0.027 : 0.013, y > 0.68 ? rail : IRON, 7);
      if (i % 6 === 0) {
        k.box(x, -0.169, wallFace + side * 0.036, 0.4, 0.162, 0.039, '#786948');
        k.box(x, -0.186, wallFace + side * 0.058, 0.276, 0.047, 0.014, '#ffd195', { glow: 1.36 });
      }
    }
    // 防汛踏梯和水尺位于堤面外侧。窄小的附属物也能从水面机位辨认。
    for (const xx of [-11.57, 0.73, 9.73, 19.92]) {
      for (const dx of [-0.103, 0.103])
        k.beam(
          [xx + dx, -0.68, wallFace + side * 0.077],
          [xx + dx, 0.055, wallFace + side * 0.077],
          0.017,
          '#756f5d',
          7,
        );
      for (let n = 0; n < 6; n++)
        k.beam(
          [xx - 0.11, -0.65 + n * 0.127, wallFace + side * 0.077],
          [xx + 0.11, -0.65 + n * 0.127, wallFace + side * 0.077],
          0.013,
          '#ac9b75',
          6,
        );
      if (xx < 0 || xx > 16) {
        k.box(xx + 0.32, -0.32, wallFace + side * 0.041, 0.089, 0.603, 0.02, '#d2c8a9');
        for (let n = 0; n < 10; n++)
          k.box(xx + 0.312, -0.58 + n * 0.055, wallFace + side * 0.054, n % 2 ? 0.034 : 0.059, 0.011, 0.008, '#635f51');
      }
    }
    landing(k, east);
  }
  for (const [x, z] of [
    ...Array.from({length:21},(_,i)=>[-20.95+2.06*i,.37]).filter(([x])=>Math.abs(x+18.05)>.9),
    [-15.3, -4.42],
    [-6.4, -4.42],
    [3.3, -4.45],
    [11, -4.42],
    [19, -4.42],
  ]) {
    const west=z>0,scale=west?.191:1;
    k.cylinder(x,.145*scale,z,.127*scale,.16*scale,.274*scale,IRON,10);
    k.cylinder(x,.418*scale,z,.073*scale,.106*scale,.33*scale,IRON,8);
    k.cylinder(x,1.385*scale,z,.038*scale,.065*scale,1.69*scale,IRON,10);
    for(const y of [.275,.59,2.12])k.cylinder(x,y*scale,z,.077*scale,.077*scale,.038*scale,BRASS,9);
    for(const side of [-1,1]){
      const dx=side*scale,xx=x+dx*.29;
      k.beam([x,1.98*scale,z],[x+dx*.205,2.17*scale,z],.023*scale,IRON,7);
      k.beam([x+dx*.205,2.17*scale,z],[x+dx*.287,2.30*scale,z],.024*scale,BRASS,7);
      k.cylinder(xx,2.316*scale,z,.077*scale,.039*scale,.092*scale,IRON,8);
      k.sphere(xx,2.443*scale,z,.089*scale,(west?.145:.12)*scale,.089*scale,'#ffe6bb',{glow:1.5});
      k.cylinder(xx,2.573*scale,z,.041*scale,.094*scale,.060*scale,IRON,8);
      k.sphere(xx,2.62*scale,z,.028*scale,.039*scale,.028*scale,BRASS);
    }
  }
}
