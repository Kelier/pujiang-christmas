import * as THREE from 'three';
import { ModelKit, type PartOptions } from './kit';

type Point = [number, number, number];
type Plan = [number, number];
interface Face {
  x: number;
  z: number;
  yaw: number;
  width: number;
}
interface Bay extends Face {
  side: 'long' | 'bow' | 'short' | 'rear';
  slot: number;
}

const STONE = '#c5ad8d',
  STONE_DARK = '#9c8771',
  STONE_BRIGHT = '#e2c9a3';
const GRANITE = '#a79884',
  GRANITE_DARK = '#817768',
  DARK_METAL = '#42433b';
const MORTAR = '#875f4f',
  BRICK = ['#955c4a', '#a96b50', '#aa6e54', '#985d48', '#925945', '#ab7056', '#a26650'];
const LIGHTS = ['#b18357', '#d2aa78', '#907c61', '#3c4541', '#b99b71', '#695e4e', '#d0a064', '#464d46'];
const TAU = 2 * Math.PI;

/** 平面局部横轴沿街，正深度朝向街道。 */
function spot(f: Face, u: number, y: number, n: number): Point {
  return [f.x + Math.cos(f.yaw) * u + Math.sin(f.yaw) * n, y, f.z - Math.sin(f.yaw) * u + Math.cos(f.yaw) * n];
}

/** 使门窗、石材和装饰服从各自的立面方向。 */
function slab(
  k: ModelKit,
  f: Face,
  u: number,
  y: number,
  n: number,
  w: number,
  h: number,
  d: number,
  color: string,
  glow = 0,
  finish?: PartOptions['finish'],
): void {
  k.box(...spot(f, u, y, n), w, h, d, color, { ry: f.yaw, glow, finish });
}

/** 从一条顺时针边计算立面轴线。 */
function wallFace(a: Plan, b: Plan): Face {
  return {
    x: (a[0] + b[0]) / 2,
    z: (a[1] + b[1]) / 2,
    yaw: -Math.atan2(b[1] - a[1], b[0] - a[0]),
    width: Math.hypot(b[0] - a[0], b[1] - a[1]),
  };
}

/** 合并无贴图的砖、拱券与钟面笔画，同时保留不同材料的顶点色。 */
class Paint {
  private positions: number[] = [];
  private colors: number[] = [];
  private swatches = new Map<string, THREE.Color>();

  /** 写入一个独立三角面，保留倒角交界的硬边。 */
  triangle(a: Point, b: Point, c: Point, value: string): void {
    let color = this.swatches.get(value);
    if (!color) {
      color = new THREE.Color(value);
      this.swatches.set(value, color);
    }
    this.positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) this.colors.push(color.r, color.g, color.b);
  }
  /** 将一个四边面分为两个三角形。 */
  quad(a: Point, b: Point, c: Point, d: Point, value: string, shade = 1): void {
    this.triangle(a, b, c, value);
    this.triangle(a, c, d, value);
    if(shade !== 1){
      for(let i=this.colors.length-18;i<this.colors.length;i++)this.colors[i]*=shade;
    }
  }
  /** 输出同组细节的静态几何。 */
  draw(k: ModelKit): void {
    if (!this.positions.length) return;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geom.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geom.computeVertexNormals();
    k.mesh(geom, 0, 0, 0, '#ffffff');
    this.positions = [];
    this.colors = [];
  }
}

/** 用带圆角的三角形生成船首，而非把矩形楼体切出一个斜面。 */
function wukangPlan(): { outline: Plan[]; bays: Bay[] } {
  const a: Plan = [-20.15, 1.97],
    tip: Plan = [-11.86, 8.54],
    b: Plan = [-14.02, 1.97],
    r = 0.61;
  const left = new THREE.Vector2(tip[0] - a[0], tip[1] - a[1]).normalize();
  const right = new THREE.Vector2(b[0] - tip[0], b[1] - tip[1]).normalize();
  const length = r / Math.tan(Math.acos(-left.dot(right)) * 0.5);
  const p: Plan = [tip[0] - left.x * length, tip[1] - left.y * length];
  const q: Plan = [tip[0] + right.x * length, tip[1] + right.y * length];
  const cx = p[0] + left.y * r,
    cz = p[1] - left.x * r;
  const start = Math.atan2(p[1] - cz, p[0] - cx);
  let end = Math.atan2(q[1] - cz, q[0] - cx);
  if (end > start) end -= TAU;
  /** 采样圆角切线间的一段圆弧。 */
  const at = (t: number): Plan => [
    cx + r * Math.cos(start + (end - start) * t),
    cz + r * Math.sin(start + (end - start) * t),
  ];
  const outline: Plan[] = [a, p];
  for (let i = 1; i <= 18; i++) outline.push(at(i / 18));
  outline.push(b);
  const bays: Bay[] = [];
  /** 长直翼按尺寸划分，船首则沿圆弧取切向窗格。 */
  function baysBetween(begin: Plan, finish: Plan, side: Bay['side']): void {
    const f = wallFace(begin, finish),
      count = Math.round(f.width / (side === 'rear' ? 0.9 : 0.87));
    for (let i = 0; i < count; i++) {
      const u = ((i + 0.5 - count / 2) * f.width) / count,
        pt = spot(f, u, 0, 0);
      bays.push({ ...f, x: pt[0], z: pt[2], width: f.width / count, side, slot: i });
    }
  }
  baysBetween(a, p, 'long');
  for (let j = 0; j < 3; j++) {
    const f = wallFace(at(j / 3), at((j + 1) / 3));
    bays.push({ ...f, side: 'bow', slot: j });
  }
  baysBetween(q, b, 'short');
  baysBetween(b, a, 'rear');
  return { outline, bays };
}

/** 梯形与曲线转角共用真实等距离外挑的楼板。 */
function footprint(k: ModelKit, points: Plan[], offset: number, bottom: number, top: number, color: string): void {
  const ring = points.map((p, i): Plan => {
    const prev = wallFace(points[(i + points.length - 1) % points.length], p),
      next = wallFace(p, points[(i + 1) % points.length]);
    const nx = Math.sin(prev.yaw) + Math.sin(next.yaw),
      nz = Math.cos(prev.yaw) + Math.cos(next.yaw);
    const d = nx * Math.sin(next.yaw) + nz * Math.cos(next.yaw);
    return [p[0] + (offset * nx) / d, p[1] + (offset * nz) / d];
  });
  const mid = ring.reduce<Plan>((v, a) => [v[0] + a[0] / ring.length, v[1] + a[1] / ring.length], [0, 0]);
  const skin = new Paint();
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i],
      q = ring[(i + 1) % ring.length];
    const a: Point = [p[0], bottom, p[1]],
      b: Point = [q[0], bottom, q[1]],
      c: Point = [q[0], top, q[1]],
      d: Point = [p[0], top, p[1]];
    skin.quad(a, b, c, d, color);
    skin.triangle([mid[0], top, mid[1]], d, c, color);
    skin.triangle([mid[0], bottom, mid[1]], b, a, color);
  }
  skin.draw(k);
}

/** 砌成半圆拱券，内壁向后延伸形成可见的拱腹和骑楼过道。 */
function arch(
  k: ModelKit,
  paint: Paint,
  f: Face,
  center: number,
  level: number,
  r: number,
  band: number,
  n: number,
  depth: number,
  top: number,
): void {
  const steps = 13;
  for (let i = 0; i < steps; i++) {
    const a = (Math.PI * i) / steps,
      b = (Math.PI * (i + 1)) / steps,
      gap = 0.011;
    const x1 = center + r * Math.cos(a),
      x2 = center + r * Math.cos(b),
      y1 = level + r * Math.sin(a),
      y2 = level + r * Math.sin(b);
    paint.quad(
      spot(f, x1, y1, n),
      spot(f, x2, y2, n),
      spot(f, x2, y2, n - depth),
      spot(f, x1, y1, n - depth),
      STONE_DARK,
    );
    if (top > 0) paint.quad(spot(f, x1, top, n), spot(f, x2, top, n), spot(f, x2, y2, n), spot(f, x1, y1, n), STONE);
    const key = i === Math.floor(steps / 2),
      extra = key ? 0.03 : 0;
    paint.quad(
      spot(f, center + r * Math.cos(a + gap), level + r * Math.sin(a + gap), n + 0.016),
      spot(f, center + r * Math.cos(b - gap), level + r * Math.sin(b - gap), n + 0.016),
      spot(
        f,
        center + (r + band + extra) * Math.cos(b - gap),
        level + (r + band + extra) * Math.sin(b - gap),
        n + 0.028,
      ),
      spot(
        f,
        center + (r + band + extra) * Math.cos(a + gap),
        level + (r + band + extra) * Math.sin(a + gap),
        n + 0.028,
      ),
      key ? '#dbc2a2' : STONE_BRIGHT,
    );
  }
  for (const s of [-1, 1]) {
    slab(k, f, center + s * (r + band * 0.45), level * 0.59, n - depth * 0.5, band, level * 0.82, depth, STONE);
    slab(
      k,
      f,
      center + s * (r + band * 0.45),
      level - 0.015,
      n - depth * 0.32,
      band + 0.036,
      0.06,
      depth * 0.8,
      STONE_BRIGHT,
    );
  }
}

/** 把每块红砖的色差与错缝直接写进模型，压缩视角下也保留红砖肌理。 */
function bricks(paint: Paint, f: Face, bottom: number, top: number): void {
  const rows = Math.round((top - bottom) / 0.105),
    h = (top - bottom) / rows,
    brick = 0.243;
  for (let row = 0; row < rows; row++) {
    const start = -f.width / 2 - ((row % 2) * brick) / 2;
    for (let i = 0; start + i * brick < f.width / 2; i++) {
      const a = Math.max(-f.width / 2, start + i * brick + 0.005),
        b = Math.min(f.width / 2, start + (i + 1) * brick - 0.005);
      if (b - a < 0.008) continue;
      const y = bottom + row * h + 0.003,
        yt = y + h - 0.006;
      const idx = (i * 19 + row * 23 + (Math.abs(i * row) % 17)) % BRICK.length;
      paint.quad(spot(f, a, y, 0.005), spot(f, b, y, 0.005), spot(f, b, yt, 0.005), spot(f, a, yt, 0.005), BRICK[idx]);
    }
  }
}

/** 在砖面开出实洞，然后将窗框和亮面放到窗膛里面。斜看时可见石灰抹面的两侧窗帮。 */
function apartmentWall(k:ModelKit,paint:Paint,b:Bay):void {
  const opening=b.width*(b.side==='bow'?.81:.55),left=-b.width/2,right=b.width/2;
  const lo=-opening/2,hi=opening/2,base=2.055,roof=6.67;
  /** 画一段墙面或券边的直立抹面。 */
  function panel(u0:number,u1:number,y0:number,y1:number,n:number,tint:string,shade=1):void {
    if(u1-u0<.001||y1-y0<.001)return;
    paint.quad(spot(b,u0,y0,n),spot(b,u1,y0,n),spot(b,u1,y1,n),spot(b,u0,y1,n),tint,shade);
  }
  // 通高砖墩和上下窗间墙在剖面上均避开窗洞。
  panel(left,lo,base,roof,0,MORTAR);panel(hi,right,base,roof,0,MORTAR);
  let last=base;
  for(let floor=0;floor<5;floor++){
    const y=2.49+.91*floor,bottom=y-.315,top=y+.315;
    panel(lo,hi,last,bottom,0,MORTAR);last=top;
    for(const u of [lo,hi])paint.quad(spot(b,u,bottom,0),spot(b,u,top,0),spot(b,u,top,-.256),spot(b,u,bottom,-.256),u<0?'#866c55':'#a88c70');
    paint.quad(spot(b,lo,top,0),spot(b,hi,top,0),spot(b,hi,top,-.256),spot(b,lo,top,-.256),'#655747');
    paint.quad(spot(b,lo,bottom,-.256),spot(b,hi,bottom,-.256),spot(b,hi,bottom,.031),spot(b,lo,bottom,.031),'#b39c80');
    apartmentRoom(k,b,y,opening,floor);
  }
  panel(lo,hi,last,roof,0,MORTAR);
  const rows=59,h=(roof-base)/rows,brick=.197;
  for(let row=0;row<rows;row++){
    const bottom=base+row*h+.002,top=bottom+h-.004;
    const center=2.49+.91*Math.round(((bottom+top)/2-2.49)/.91),windowLow=center-.315,windowHigh=center+.315;
    const across=top<=windowLow||bottom>=windowHigh;
    for(let i=0;i*brick<right-left+brick;i++){
      const x=left+(i-(row%2)*.5)*brick,a=Math.max(left,x+.004),e=Math.min(right,x+brick-.005);
      if(e-a<.003)continue;
      const col=BRICK[(i*5+row*3+b.slot+(row*i)%11)%BRICK.length];
      // 墙面接近挑窗台、阳台和窗楣时，砖缝保留一圈随距离衰减的遮蔽。
      const mid=(a+e)*.5,under=windowLow-.033-top;
      const ledge=under>=0?Math.exp(-under/.09)*Math.exp(-Math.max(0,Math.abs(mid)-hi)/.10):0;
      const weather=1-.035*Math.cos(.8*b.slot+row*.19)-.25*ledge;
      if(across||e<=lo||a>=hi)panel(a,e,bottom,top,.004,col,weather);
      else{
        panel(a,Math.min(e,lo),bottom,top,.004,col);panel(Math.max(a,hi),e,bottom,top,.004,col);
        panel(Math.max(a,lo),Math.min(e,hi),bottom,Math.min(top,windowLow),.004,col);
        panel(Math.max(a,lo),Math.min(e,hi),Math.max(bottom,windowHigh),top,.004,col);
      }
    }
  }
}

/** 帘顶整排收褶，帘腰向墙侧收束，底边的褶皱随布幅展开。 */
function windowDrape(k:ModelKit,b:Bay,y:number,w:number,side:number,seed:number,color:string):void {
  const xyz:number[]=[],tints:number[]=[],indices:number[]=[];
  const cloth=new THREE.Color(color),across=10;
  for(let row=0;row<=4;row++)for(let col=0;col<=across;col++){
    const v=row/4,u=col/across,pull=Math.exp(-((v-.38)**2)/.036);
    const width=w*((seed%2?.32:.40)-.14*pull);
    const pleat=Math.cos(u*Math.PI*5),n=-.131+.023*pleat;
    xyz.push(...spot(b,side*(w*.49-width*u),y-.293+v*.59+(1-v)*pleat*.009,n));
    const tone=.62+.19*(1+pleat)+.08*v;
    tints.push(cloth.r*tone,cloth.g*tone,cloth.b*tone);
    if(col<across&&row<4){const a=row*(across+1)+col;indices.push(a,a+1,a+across+2,a,a+across+2,a+across+1);}
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
  g.setIndex(indices);g.computeVertexNormals();k.mesh(g,0,0,0,'#ffffff',{finish:'fabric'});
}

/** 半开的室内帘、局部台灯和较暗的窗梃形成不同住户；暗窗保留幕墙材质的环境反射。 */
function apartmentRoom(k:ModelKit,b:Bay,y:number,w:number,row:number):void {
  const seed=b.slot+row*7+(b.side==='short'?10:b.side==='bow'?5:0);
  const occupied=(b.slot+Math.floor(row*.5)*3+(b.side==='bow'?2:0))%7;
  const lit=occupied===1||occupied===2||seed%5===0;
  const glass=['#45555a','#36474c','#516064','#474b48'][seed%4];
  if(lit){
    // 一个窗洞只有一张顶点色背墙。由台灯向外衰减，而窗框、窗帘保持受光的实体材质。
    const xyz:number[]=[],rgb:number[]=[],index:number[]=[];
    const shade=new THREE.Color(seed%3?'#593729':'#344651'),pool=new THREE.Color(seed%3?'#ffe2a6':'#c1d7db');
    const lightU=seed%2?.30:.70;
    for(let j=0;j<=4;j++)for(let i=0;i<=4;i++){
      const u=i/4,v=j/4,c=shade.clone().lerp(pool,.07+.93*Math.exp(-6*(u-lightU)**2-3.8*(v-.46)**2));
      xyz.push(...spot(b,(u-.5)*w,y+(v-.5)*.63,-.251));rgb.push(c.r,c.g,c.b);
      if(i<4&&j<4){const a=j*5+i;index.push(a,a+1,a+6,a,a+6,a+5);}
    }
    const panel=new THREE.BufferGeometry();panel.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    panel.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));panel.setIndex(index);panel.computeVertexNormals();k.mesh(panel,0,0,0,'#ffffff',{glow:.5});
    const side=seed%2?1:-1,material=seed%3?'#b49677':'#9b9986';
    windowDrape(k,b,y,w,side,seed,material);
    if(seed%4===0)windowDrape(k,b,y,w,-side,seed+1,'#8d8171');
    if(seed%3===1){
      const u=-side*w*.17;
      slab(k,b,u,y-.215,-.087,w*.29,.023,.072,'#695845',0,'timber');
      k.beam(spot(b,u,y-.203,-.074),spot(b,u,y-.083,-.074),.009,'#907954',6);
      k.cylinder(...spot(b,u,y-.07,-.075),w*.076,w*.15,.083,'#ecc396',8,{glow:.5});
    }
  }else{
    slab(k,b,0,y,-.25,w,.63,.014,glass,0,'glass');
    if(seed%4===1){
      slab(k,b,0,y+.188,-.108,w*.98,.238,.014,'#87897a',0,'fabric');
      for(let i=0;i<3;i++)slab(k,b,0,y+.101+i*.065,-.094,w*.97,.01,.016,'#656f65');
    }
  }
  if(!lit&&seed%3===0)windowDrape(k,b,y,w,seed%2?1:-1,seed,'#72818a');
  const oak=seed%3===2?'#675747':'#49453b';
  for(const side of [-1,1])slab(k,b,side*(w/2-.012),y,-.075,.026,.63,.048,oak,0,'timber');
  for(const v of [-.297,.098,.298])slab(k,b,0,y+v,-.073,w,.022,.045,oak,0,'timber');
  slab(k,b,0,y,-.073,.019,.60,.043,oak,0,'timber');
  slab(k,b,0,y-.336,.027,w+.091,.044,.15,STONE_BRIGHT);
  slab(k,b,0,y-.36,.014,w+.054,.012,.080,'#8e775f');
}

/** 深色窗框、玻璃、分格窗梃、石窗台以及少量窗帘。 */
function sash(
  k: ModelKit,
  f: Face,
  u: number,
  y: number,
  w: number,
  h: number,
  n: number,
  seed: number,
  stone = true,
): void {
  const color = LIGHTS[Math.abs(seed * 29 + Math.floor(seed / 3)) % LIGHTS.length];
  slab(k, f, u, y, n + 0.012, w + 0.055, h + 0.055, 0.037, stone ? STONE_DARK : '#634e40');
  slab(k, f, u, y, n + 0.033, w, h, 0.025, DARK_METAL);
  slab(k, f, u, y, n + 0.05, w - 0.049, h - 0.049, 0.009, color, seed % 4 === 0 ? 0.26 : 0, 'glass');
  if (seed % 4 === 1) {
    const curtain=['#9f886b','#b69b7d','#a69073'];
    for(let j=0;j<3;j++)slab(k,f,u+w*(-.383+j*.05),y,n+.057,w*.054,h-.056,.012,curtain[j],0,'fabric');
  }
  if(stone&&seed%5===2){
    // 一侧厚窗套、另一侧窄线脚，转角处可清楚看见玻璃比窗套后退。
    for(const side of [-1,1])slab(k,f,u+side*w*.52,y,n+.059,.031,h+.061,.121,STONE);
    slab(k,f,u,y+h*.5+.021,n+.069,w+.087,.038,.136,STONE_BRIGHT);
  }
  if(stone&&seed%13===5){
    slab(k,f,u+w*.13,y-h*.30,n+.059,w*.22,.034,.014,'#655e4a');
    slab(k,f,u+w*.13,y-h*.19,n+.061,.012,h*.19,.012,'#73634e');
    const p=spot(f,u+w*.13,y-h*.07,n+.062);
    k.cylinder(...p,.036,.066,.067,'#e8bc83',9,{glow:.30});
  }
  slab(k, f, u, y, n + 0.063, 0.02, h - 0.025, 0.017, DARK_METAL);
  slab(k, f, u, y + h * 0.145, n + 0.063, w - 0.022, 0.019, 0.017, DARK_METAL);
  if (stone) slab(k, f, u, y - h * 0.5 - 0.024, n + 0.046, w + 0.104, 0.041, 0.119, STONE_BRIGHT);
}

/** 分块浅石外墙在窗洞处截断水平刻缝，转角观看时可见真正后退的扇框。 */
function mezzanine(k:ModelKit,paint:Paint,b:Bay):void {
  const half=b.width*.5,opening=b.width*(b.side==='bow'?.72:.55),edge=opening/2;
  const bottom=1.325,top=1.955;
  /** 绘制窗间石面，窄石缝的颜色压低以保留贴近墙体的软暗部。 */
  function panel(a:number,e:number,y0:number,y1:number,n:number,tint:string):void {
    paint.quad(spot(b,a,y0,n),spot(b,e,y0,n),spot(b,e,y1,n),spot(b,a,y1,n),tint);
  }
  panel(-half,-edge,1.157,2.055,0,'#b8a083');panel(edge,half,1.157,2.055,0,'#b8a083');
  panel(-edge,edge,1.157,bottom,0,'#b6a083');panel(-edge,edge,top,2.055,0,'#ac977e');
  for(let i=0;i<6;i++){
    const y=1.212+i*.143;
    if(y<bottom||y>top)panel(-half,half,y,y+.008,.003,'#91806b');
    else{panel(-half,-edge,y,y+.008,.003,'#96846f');panel(edge,half,y,y+.008,.003,'#96846f');}
  }
  for(const s of [-1,1]){
    paint.quad(spot(b,s*edge,bottom,0),spot(b,s*edge,top,0),spot(b,s*edge,top,-.14),spot(b,s*edge,bottom,-.14),s<0?'#86735c':'#b39a79');
    slab(k,b,s*(edge+.014),1.64,.016,.034,.67,.063,'#c7af8e');
  }
  paint.quad(spot(b,-edge,top,0),spot(b,edge,top,0),spot(b,edge,top,-.14),spot(b,-edge,top,-.14),'#726150');
  slab(k,b,0,top+.022,.023,opening+.078,.041,.084,STONE_BRIGHT);
  apartmentRoom(k,b,1.64,opening,6);
}

/** 将文创邮局的陈列柜、明信片和绿邮筒安放在首跨拱廊以内。 */
function postalWindow(k:ModelKit,b:Bay):void {
  const w=b.width;
  slab(k,b,-.13*w,.54,-.353,.34,.31,.036,'#344d42',0,'timber');
  for(let i=0;i<4;i++){
    const u=-.13*w+(i%2-.5)*.146,y=.502+Math.floor(i/2)*.089;
    slab(k,b,u,y,-.329,.119,.073,.01,'#d4bc93');
    slab(k,b,u,y+.007,-.32,.092,.037,.01,i%2?'#81786a':'#8f6a55');
    slab(k,b,u,y-.023,-.318,.057,.006,.008,'#806c54');
  }
  const u=.25*w,n=-.158,green='#3d6352';
  k.cylinder(...spot(b,u,.123,n),.093,.109,.073,'#4a4d3e',12);
  k.cylinder(...spot(b,u,.357,n),.081,.089,.402,green,12,{finish:'ceramic'});
  k.cylinder(...spot(b,u,.541,n),.108,.105,.057,'#526953',12,{finish:'metal'});
  k.cylinder(...spot(b,u,.588,n),.041,.103,.068,green,12,{finish:'ceramic'});
  slab(k,b,u,.463,n+.077,.111,.033,.015,'#34413a');
  slab(k,b,u,.484,n+.084,.129,.014,.032,'#868873',0,'metal');
  slab(k,b,u,.378,n+.076,.076,.043,.013,'#c0ac7e');
  const p=spot(b,-.084,.889,-.392);
  k.sign('邮 政',...p,w*.40,.084,{ry:b.yaw,paper:'#456350',ink:'#e5cc9e'});
}

/** 骑楼后沿的橱窗和双扇木门共用一条退后的铺面线；两条街道在船首合流。 */
function arcadeRoom(k:ModelKit,paint:Paint,b:Bay):void {
  const w=b.width,door=b.slot%4===0||b.side==='bow',n=b.side==='bow'?-.41:-.48;
  const bright=!door&&(b.slot%5!==0),width=w*.83;
  slab(k,b,0,.61,n-.017,w,.99,.058,'#635144',0,'timber');
  const warm=['#be9368','#b3a184','#bd8b61','#a98c68'][b.slot%4];
  slab(k,b,0,.61,n+.018,width,.74,.036,bright?warm:'#4d5651',bright?.50:0,'glass');
  slab(k,b,0,.923,n+.039,width-.042,.132,.034,bright?'#e5bc85':'#867e68',bright?.5:0,'glass');
  for(const u of [-.5,0,.5])slab(k,b,u*width,.58,n+.048,.027,.89,.043,'#453f33',0,'timber');
  for(const y of [.272,.849,.999])slab(k,b,0,y,n+.047,width+.014,.028,.05,'#80664a',0,'timber');
  if(door){
    for(const sign of [-1,1]){
      slab(k,b,sign*width*.25,.243,n+.053,width*.45,.257,.056,'#785740',0,'timber');
      slab(k,b,sign*width*.25,.246,n+.088,width*.29,.149,.018,'#5f4d3c',0,'timber');
      slab(k,b,sign*.039,.515,n+.093,.012,.083,.023,'#b29562',0,'metal');
    }
  }else{
    // 亮的展品在玻璃后形成剪影，边框投影落在内侧上沿及柜脚。
    slab(k,b,0,.356,n+.082,width*.91,.030,.12,'#775940',0,'timber');
    for(let i=0;i<3;i++){
      const u=(i-1)*width*.234,h=.097+(i+b.slot)%3*.046;
      slab(k,b,u,.367+h/2,n+.082,width*.124,h,.061,['#556758','#b69e72','#704d40'][i],0,'ceramic');
    }
  }
  // 三条由内向外渐亮的磨石地坪，拱洞没有悬空阴影贴片。
  const depths=[n,.75*n,.28*n,.084],tile=['#5e564b','#807562','#a9977c'];
  for(let i=0;i<3;i++)paint.quad(spot(b,-w/2,.09,depths[i]),spot(b,-w/2,.09,depths[i+1]),spot(b,w/2,.09,depths[i+1]),spot(b,w/2,.09,depths[i]),tile[i]);
  const pier=w*.41;
  for(const side of [-1,1]){
    slab(k,b,side*pier,.11,-.155,.08,.043,.32,'#847463');
    for(const y of [.305,.51])slab(k,b,side*pier,y,-.128,.059,.012,.242,'#a4937d');
  }
  const r=w*.407,y=.66+r;
  const a=spot(b,-.044,y-.006,.063),c=spot(b,.044,y-.006,.063),d=spot(b,.059,y+.107,.063),e=spot(b,-.059,y+.107,.063);
  paint.quad(a,c,d,e,'#dfc9a9');paint.quad(e,d,spot(b,.059,y+.11,.024),spot(b,-.059,y+.11,.024),STONE);
}

const BALUSTER_PROFILE = new THREE.LatheGeometry([[.023,0],[.024,.019],[.012,.049],[.024,.105],[.012,.142],[.013,.157],[.022,.173]].map(([x,y])=>new THREE.Vector2(x,y)),6);

/** 连续楼座沿圆角挑出，三层石栏与上层铸铁小阳台使用同一组真实偏移的弧线。 */
function roundedBalconies(k:ModelKit,outline:Plan[]):void {
  const arc=outline.slice(1,-1),first=arc[0],last=arc[arc.length-1];
  const incoming=wallFace(outline[0],first),outgoing=wallFace(last,outline[outline.length-1]);
  const ends=[spot({...incoming,x:first[0],z:first[1]},-.13,0,0),spot({...outgoing,x:last[0],z:last[1]},.13,0,0)];
  const path:Plan[]=[[ends[0][0],ends[0][2]],...arc,[ends[1][0],ends[1][2]]];
  const normals=path.map((p,i):Plan=>{
    const a=i===0?incoming:wallFace(path[i-1],p),b=i===path.length-1?outgoing:wallFace(p,path[i+1]);
    const nx=Math.sin(a.yaw)+Math.sin(b.yaw),nz=Math.cos(a.yaw)+Math.cos(b.yaw),d=nx*Math.sin(b.yaw)+nz*Math.cos(b.yaw);
    return [nx/d,nz/d];
  });
  /** 按统一外挑量生成同心的楼板、檐边、扶手和栏杆。 */
  function at(i:number,y:number,n:number):Point{return [path[i][0]+n*normals[i][0],y,path[i][1]+n*normals[i][1]];}
  const skin=new Paint();
  for(const [floor,y,depth] of [[0,2.135,.26],[1,3.05,.26],[2,3.96,.21],[3,4.87,.30],[4,5.78,.21],[5,6.816,.265]]){
    const stone=floor===0;
    for(let i=1;i<path.length;i++){
      const j=i-1;
      skin.quad(at(j,y+.026,-.021),at(j,y+.026,depth),at(i,y+.026,depth),at(i,y+.026,-.021),STONE_DARK);
      skin.quad(at(j,y-.031,-.021),at(i,y-.031,-.021),at(i,y-.031,depth),at(j,y-.031,depth),'#847563');
      skin.quad(at(j,y-.03,depth),at(i,y-.03,depth),at(i,y+.026,depth),at(j,y+.026,depth),STONE_BRIGHT);
      for(const h of [y+.075,y+.235])k.beam(at(j,h,depth-.012),at(i,h,depth-.012),stone?.023:.009,stone?STONE:'#514f44',stone?6:5);
      if(stone&&i%2===1)k.mesh(BALUSTER_PROFILE,...at(i,y+.054,depth-.012),STONE);
      else if(!stone&&i%2===0)k.beam(at(i,y+.04,depth-.012),at(i,y+.235,depth-.012),.009,'#59594a',5);
    }
    for(const i of [0,path.length-1]){
      const j=i===0?1:i-1;
      skin.quad(at(i,y-.031,0),at(i,y-.031,depth),at(i,y+.026,depth),at(i,y+.026,0),STONE_DARK);
      k.beam(at(i,y+.235,0),at(i,y+.235,depth-.012),.012,stone?STONE:'#565447',6);
      k.beam(at(j,y-.18,.015),at(j,y-.029,depth*.72),.025,'#91806c',6);
    }
  }
  skin.draw(k);
}

/** 柱廊深处的小商铺保留柜后层架、折起的册页和真正从檐下垂落的灯罩。 */
function arcadeShop(k:ModelKit,face:Bay):void{
  const inner=spot(face,0,0,-.151),b={...face,x:inner[0],z:inner[2]};
  const w=b.width,flower=b.slot%2===0;
  slab(k,b,-w*.050,.402,-.189,w*.68,.37,.115,'#6e543c',0,'timber');
  slab(k,b,-w*.050,.609,-.135,w*.72,.046,.160,'#a68258',0,'timber');
  for(const h of [.737,.882])slab(k,b,-w*.11,h,-.211,w*.48,.023,.123,'#9b7954',0,'timber');
  for(let i=0;i<5;i++){
    const u=w*((i-2)*.092-.081),h=.083+(i%3)*.018;
    slab(k,b,u,.750+h/2,-.198,w*.054,h,.047,['#9a6250','#c2a47b','#586a60','#9e865d','#83766a'][i]);
    if(flower&&i%2===0){
      k.cylinder(...spot(b,u,.671,-.085),.034,.025,.071,'#9f775c',8);
      for(let j=0;j<3;j++)k.sphere(...spot(b,u+(j-1)*.026,.732+(j%2)*.030,-.084),.031,.039,.027,
        j===1?'#a0675a':'#65714d');
    }else slab(k,b,u,.647+(i%2)*.017,-.091,.064,.017,.067,['#c9b994','#8d6751'][i%2]);
  }
  k.beam(spot(b,w*.20,.989,-.091),spot(b,w*.20,.879,-.091),.008,'#857252',5);
  k.cylinder(...spot(b,w*.20,.859,-.091),.021,.055,.046,'#ae8d5d',10,{finish:'metal'});
  k.sphere(...spot(b,w*.20,.833,-.091),.037,.016,.032,'#ffd28d',{glow:.72});
  if(b.side==='long'&&(b.slot===2||b.slot===3)){
    const n=10;
    for(let i=0;i<n;i++){
      const u=(i+.5-n*.5)*w*.091,col=(i>>1)%2?'#7a5b4b':'#b39a7d';
      k.box(...spot(face,u,1.115,.128),w*.093,.023,.302,col,{ry:b.yaw,rx:.39,finish:'fabric'});
      slab(k,face,u,1.021,.263,w*.093,.069,.023,col,0,'fabric');
      k.sphere(...spot(face,u,.989,.263),w*.046,.026,.012,col,{ry:b.yaw,finish:'fabric'});
    }
    for(const u of [-w*.40,w*.4])k.beam(spot(face,u,.904,.004),spot(face,u,1.048,.263),.009,'#675f4c',5);
  }
}

/** 层层挑出的窄阳台用铸铁栏杆、细立筋和托臂构成。 */
function balcony(k: ModelKit, f: Face, y: number, width: number, depth: number, stone = false): void {
  const rail = stone ? STONE_BRIGHT : '#56564a';
  slab(k, f, 0, y, 0.04 + depth / 2, width, 0.062, depth + 0.06, stone ? STONE : STONE_DARK);
  slab(k, f, 0, y + 0.014, depth + 0.047, width + 0.009, 0.037, 0.046, STONE_BRIGHT);
  for (const u of [-width * 0.34, width * 0.34]) {
    k.beam(spot(f, u, y - 0.137, 0.032), spot(f, u, y - 0.027, depth * 0.8), 0.025, STONE_DARK, 5);
  }
  for (const h of [y + 0.082, y + 0.233])
    k.beam(spot(f, -width / 2, h, depth + 0.045), spot(f, width / 2, h, depth + 0.045), stone ? 0.017 : 0.012, rail, 6);
  const count = Math.max(4, Math.round(width / 0.105));
  for (let i = 0; i <= count; i++) {
    const u = width * (i / count - 0.5);
    if(stone)k.mesh(BALUSTER_PROFILE,...spot(f,u,y+.055,depth+.043),rail);
    else slab(k,f,u,y+.135,depth+.044,.011,.206,.016,rail);
  }
  for (const u of [-width / 2, width / 2])
    k.beam(spot(f, u, y + 0.233, 0.01), spot(f, u, y + 0.233, depth + 0.05), 0.014, rail, 6);
}

/** 为武康的两条长街面、连续弧面与后巷逐跨布置门窗。 */
function wukangBay(k: ModelKit, paint: Paint, b: Bay): void {
  const back = b.side === 'rear',
    bow = b.side === 'bow',
    w = b.width;
  if(back){
    slab(k,b,0,.57,-.279,w-.08,1.04,.035,'#5b5146');
    sash(k,b,0,.53,w*.62,.85,-.254,b.slot+3,false);
  }else{
    arcadeRoom(k,paint,b);if(b.side==='long'&&b.slot===0)postalWindow(k,b);
  }
  const radius = w * 0.407;
  arch(k, paint, b, 0, 0.66, radius, 0.044, 0.015, back?.24:.325, 1.178);
  if((b.side==='long'&&[2,3,6,7].includes(b.slot))||(b.side==='short'&&b.slot===1))arcadeShop(k,b);
  for (const side of [-1, 1]) {
    const pier = w / 2 - radius;
    slab(k, b, side * (w / 2 - pier * 0.5), 0.585, -0.1, pier + 0.008, 1.17, 0.236, STONE);
    slab(k, b, side * (w / 2 - pier * 0.5), 0.13, -0.09, pier + 0.025, 0.255, 0.27, STONE_DARK);
  }
  if(back)sash(k,b,0,1.64,w*.55,.57,.008,b.slot+1,true);
  else mezzanine(k,paint,b);
  if(!back)apartmentWall(k,paint,b);
  for (let row = 0; row < 5; row++) {
    const y = 2.49 + row * 0.91;
    const seed = b.slot + row * 14 + (bow ? 57 : back ? 71 : 16);
    if(back)sash(k,b,0,y,w*.54,.63,.011,seed,true);
    if (!bow && !back) {
      // 砖窗楣有压顶、滴水鼻和两端回折，檐下暗边由真实进深形成。
      slab(k,b,0,y+.343,.052,w*.62,.043,.082,'#bf9c78');
      slab(k,b,0,y+.368,.060,w*.665,.018,.108,'#d1b69a');
      for(const side of [-1,1])slab(k,b,side*w*.277,y+.312,.048,.054,.056,.066,'#a7876d');
    }
    if(!back&&!bow&&row===1&&b.slot%2===0){
      // 法式三角山花的三道檐线突出于砖面，窗楣下保留实阴影。
      const span=w*.33,edge=y+.353,crest=y+.47;
      paint.triangle(spot(b,-span,edge,.055),spot(b,span,edge,.055),spot(b,0,crest,.055),STONE);
      for(const side of [-1,1])k.beam(spot(b,side*span,edge,.072),spot(b,0,crest,.072),.017,STONE_BRIGHT,5);
    }
    const feature = bow || (b.slot + row * 2) % 4 === 1;
    if(row===0&&!back&&!bow)balcony(k,b,y-.357,w*.99,.215,true);
    else if(feature&&!back&&!bow)balcony(k,b,y-.35,w*.74,.236);
    if ((b.slot + row) % 9 === 1 && !bow && !back) slab(k, b, -w * 0.17, y - 0.201, 0.103, 0.18, 0.12, 0.13, '#aa9c83');
  }
  sash(k, b, 0, 7.055, w * (bow ? 0.87 : 0.63), 0.49, 0.004, b.slot + 56, true);
  if (!back) {
    if(!bow)balcony(k, b, 6.816, w * 0.985, 0.155, false);
    for (let j = 0; j < 3; j++) slab(k, b, (w * (j - 1)) / 3, 7.38, 0.055, 0.049, 0.089, 0.105, STONE_BRIGHT);
  }
}

/** 蜜色玻璃壁灯设在门廊内，两侧黄铜边框离开墙面。 */
function sconce(k: ModelKit, f: Face, u: number, y: number, n: number): void {
  slab(k, f, u, y, n, 0.061, 0.142, 0.028, '#6e604a');
  const p = spot(f, u, y, n + 0.047);
  k.beam(spot(f, u, y - 0.048, n), spot(f, u, y - 0.02, n + 0.044), 0.012, '#887048', 6);
  k.sphere(p[0], p[1] + 0.023, p[2], 0.036, 0.069, 0.036, '#ffdc9c', { glow: 1.1 });
  k.cylinder(p[0], p[1] + 0.095, p[2], 0.017, 0.043, 0.025, '#98794f', 8);
  k.cylinder(p[0], p[1] - 0.047, p[2], 0.038, 0.024, 0.022, '#9d8051', 8);
}

/** 门头上少量冬青、红果与金色扎束，轮廓不遮挡原有匾额。 */
function winterLintel(k: ModelKit, f: Face, y: number, width: number, n: number): void {
  const paint = new Paint();
  const count = Math.ceil(width / 0.052);
  let previous: Point | undefined;
  for (let i = 0; i <= count; i++) {
    const t = i / count,
      u = (t - 0.5) * width,
      height = y - 0.063 * Math.sin(Math.PI * t) ** 2;
    const p = spot(f, u, height, n);
    if (previous) k.beam(previous, p, 0.014, '#3b5140', 5);
    previous = p;
    for (const sign of [-1, 1]) {
      const tilt = Math.sin(i * 2.4) * 0.012,
        spread = 0.042 + 0.019 * Math.cos(i * 1.5);
      const a = spot(f, u - 0.016, height, n + 0.003),
        b = spot(f, u - 0.01 + tilt, height + sign * 0.024, n + 0.024);
      const c = spot(f, u + spread, height + sign * (0.041 + tilt), n + 0.015),
        d = spot(f, u + 0.024, height + sign * 0.006, n + 0.031);
      paint.quad(a, b, c, d, sign > 0 ? '#52664c' : '#354d3e');
    }
    if (i % 6 === 3) {
      k.sphere(...spot(f, u - 0.012, height + 0.008, n + 0.032), 0.016, 0.015, 0.012, '#a13d3e');
      k.sphere(...spot(f, u + 0.015, height - 0.009, n + 0.035), 0.013, 0.014, 0.012, '#b04c43');
    }
  }
  paint.draw(k);
}

/** 稍微抬起的玻璃天窗和金属压条组成真实可见的屋顶设备。 */
function skylight(k: ModelKit, x: number, y: number, z: number, w: number, d: number, yaw: number): void {
  k.box(x, y + 0.034, z, w + 0.049, 0.065, d + 0.049, '#706c5c', { ry: yaw });
  const face: Face = { x, z, width: w, yaw };
  const paint = new Paint();
  for (const side of [-1, 1]) {
    paint.quad(
      spot(face, -w / 2, y + 0.071, (side * d) / 2),
      spot(face, w / 2, y + 0.071, (side * d) / 2),
      spot(face, w / 2, y + 0.135, 0),
      spot(face, -w / 2, y + 0.135, 0),
      side > 0 ? '#80918b' : '#647879',
    );
    for (let i = 0; i <= 4; i++) {
      const u = w * (i / 4 - 0.5);
      k.beam(spot(face, u, y + 0.075, (side * d) / 2), spot(face, u, y + 0.137, 0), 0.01, '#626b60', 5);
    }
  }
  k.beam(spot(face, -w / 2, y + 0.14, 0), spot(face, w / 2, y + 0.14, 0), 0.013, '#7f8372', 6);
  paint.draw(k);
}

/** 防水卷材在女儿墙内按屋面轮廓裁边，相邻幅面略色差，并有少量修补接头。 */
function roofMembrane(k:ModelKit,outline:Plan[]):void{
  /** 在给定进深处求防水面的两端，避开圆角女儿墙的内缘。 */
  const span=(z:number):Plan=>{
    const found:number[]=[];
    for(let i=0;i<outline.length;i++){
      const a=outline[i],b=outline[(i+1)%outline.length];
      if(z<Math.min(a[1],b[1])||z>=Math.max(a[1],b[1]))continue;
      found.push(a[0]+(b[0]-a[0])*(z-a[1])/(b[1]-a[1]));
    }
    return [Math.min(...found)+.17,Math.max(...found)-.16];
  };
  const paint=new Paint(),tones=['#605d51','#615f52','#656054','#5f5c50','#645f52'];
  for(let row=0;row<19;row++){
    const z=2.105+row*.256,z1=z+.247,a=span(z),b=span(z1);
    if(a[1]<=a[0]||b[1]<=b[0])break;
    paint.quad([a[0],7.569,z],[b[0],7.569,z1],[b[1],7.569,z1],[a[1],7.569,z],tones[(row*3)%5]);
    if(row%3===1){
      const t=row%2?.41:.67;
      const x0=a[0]+(a[1]-a[0])*t,x1=b[0]+(b[1]-b[0])*t;
      paint.quad([x0-.008,7.573,z],[x1-.008,7.573,z1],[x1+.008,7.573,z1],[x0+.008,7.573,z],'#4b5047');
    }
  }
  paint.draw(k);
}

/** 玻璃位于暖房背板和窗框之间，骑楼的四个陈列柜另有能反映街灯的外片。 */
function wukangGlazing(k:ModelKit,bays:Bay[]):void{
  const glazing=new Paint();
  /** 直接在真实窗洞内定位，斜向观察时仍可透过玻璃看清帘幕及台灯。 */
  function pane(b:Bay,width:number,low:number,high:number,forward:number):void{
    const u=width/2;
    glazing.quad(spot(b,-u,low,forward),spot(b,u,low,forward),spot(b,u,high,forward),spot(b,-u,high,forward),'#ffffff');
  }
  for(const b of bays){
    if(b.side==='rear')continue;
    for(const row of [0,1,2,3,4,6]){
      const seed=b.slot+row*7+(b.side==='short'?10:b.side==='bow'?5:0);
      const occupancy=(b.slot+Math.floor(row*.5)*3+(b.side==='bow'?2:0))%7;
      if(occupancy!==1&&occupancy!==2&&seed%5!==0)continue;
      const y=row===6?1.64:2.49+.91*row,w=b.width*(b.side==='bow'?(row===6?.72:.81):.55);
      pane(b,w-.016,y-.298,y+.298,-.044);
    }
    if((b.side==='long'&&[2,3,6,7].includes(b.slot))||(b.side==='short'&&b.slot===1)){
      pane(b,b.width*.78,.375,.991,-.044);
    }
  }
  k.group('武康 · 骑楼与亮房间窗片',()=>glazing.draw(k));
}

/** 船首由窄长红砖楼身、下部连拱、石栏长廊及顶层圆檐识别。 */
function wukang(k: ModelKit): void {
  const { outline, bays } = wukangPlan(),
    paint = new Paint();
  footprint(k, outline, 0.095, 0.018, 0.087, '#978771');
  footprint(k, outline, -.568, .075, 1.16, '#584d41');
  footprint(k, outline, -.182, 1.157, 2.055, '#a18a70');
  footprint(k, outline, -.333, 2.055, 6.67, MORTAR);
  footprint(k, outline, -0.012, 6.67, 7.405, '#b8a184');
  for (let i = 0; i < outline.length; i++) {
    const f = wallFace(outline[i], outline[(i + 1) % outline.length]);
    if(i===outline.length-1){
      paint.quad(spot(f,-f.width/2,2.055,0),spot(f,f.width/2,2.055,0),spot(f,f.width/2,6.67,0),spot(f,-f.width/2,6.67,0),MORTAR);
      bricks(paint,f,2.055,6.67);
      paint.quad(spot(f,-f.width/2,1.157,0),spot(f,f.width/2,1.157,0),spot(f,f.width/2,2.055,0),spot(f,-f.width/2,2.055,0),'#b59f83');
      for(let row=0;row<6;row++)slab(k,f,0,1.2+row*.143,.004,f.width,.009,.006,'#aa957a');
    }
  }
  for (const [offset, bottom, top, tint] of [
    [0.045, 1.143, 1.188, STONE_BRIGHT],
    [0.079, 1.188, 1.236, STONE],
    [0.041, 1.998, 2.077, STONE_DARK],
    [0.112, 2.07, 2.131, STONE_BRIGHT],
    [0.046, 6.601, 6.655, STONE_DARK],
    [0.11, 6.65, 6.715, STONE_BRIGHT],
    [0.055, 7.389, 7.442, STONE_DARK],
    [0.12, 7.44, 7.506, STONE_BRIGHT],
    [0.078, 7.5, 7.546, STONE],
    [-0.06, 7.546, 7.565, '#615a50'],
  ] as const)
    footprint(k, outline, offset, bottom, top, tint);
  for (const bay of bays) wukangBay(k, paint, bay);
  wukangGlazing(k,bays);
  roundedBalconies(k,outline);
  paint.draw(k);
  roofMembrane(k,outline);
  k.group('五层附楼与联接楼梯间',()=>{
    const x=-16.94,z=1.32,w=2.51,d=1.21,roof=4.29;
    k.box(x,2.14,z,w,4.25,d,'#9c6b55');
    for(const face of facades(x,z,w,d)){
      const n=face.width>2?4:2;
      for(let j=0;j<n;j++)for(let row=0;row<5;row++){
        const u=face.width*((j+.5)/n-.5);
        sash(k,face,u,.48+row*.797,face.width/n*.55,.484,.012,j+row*3+9,row===0||row===4);
      }
      slab(k,face,0,roof-.18,.031,face.width+.05,.079,.102,STONE);
      slab(k,face,0,roof+.092,.012,face.width+.07,.189,.086,'#968b79');
    }
    k.box(x,roof,z,w+.11,.09,d+.11,'#68685a');
    k.box(x-.66,roof+.27,z+.16,.58,.53,.56,'#9b8067');
    k.box(x-.66,roof+.56,z+.16,.66,.06,.64,'#747365');
  });
  for (let i = 0; i < outline.length; i++) {
    const f = wallFace(outline[i], outline[(i + 1) % outline.length]);
    slab(k, f, 0, 7.61, 0.003, f.width, 0.16, 0.094, STONE);
    slab(k, f, 0, 7.701, 0.005, f.width + 0.009, 0.035, 0.117, STONE_BRIGHT);
  }
  const rear = bays.filter((f) => f.side === 'rear');
  for (const b of rear.filter((f) => f.slot === 1 || f.slot === 5)) {
    const u = b.width * 0.43;
    k.beam(spot(b, u, 0.22, 0.085), spot(b, u, 7.38, 0.085), 0.025, '#736851', 8);
    for (let j = 0; j < 6; j++) slab(k, b, u, 1.01 + j, 0.09, 0.078, 0.025, 0.049, STONE_DARK);
  }
  for (const [x, z] of [
    [-18.13, 2.48],
    [-16.37, 3.3],
    [-14.73, 3.45],
  ]) {
    k.box(x, 7.682, z, 0.24, 0.243, 0.23, '#985d43');
    k.box(x, 7.803, z, 0.29, 0.045, 0.276, '#9c8b72');
  }
  skylight(k, -17.45, 7.565, 2.59, 0.655, 0.325, 0.4);
  skylight(k, -15.5, 7.565, 3.71, 0.554, 0.301, 0.51);
  const hut:Face={x:-16.21,z:2.71,width:.88,yaw:.045};
  slab(k,hut,0,7.59,0,.99,.046,.645,'#504e43');
  slab(k,hut,0,7.86,0,.89,.55,.54,'#9b8b73');
  slab(k,hut,0,8.153,0,1.01,.061,.66,'#76776a');
  slab(k,hut,-.163,7.821,.28,.245,.435,.03,'#5f6858');
  for(let j=0;j<5;j++)slab(k,hut,.20,7.823+j*.041,.284,.234,.024,.051,'#6f7565',0,'metal');
  const p=spot(hut,-.162,8.083,.30);
  k.sphere(...p,.042,.028,.025,'#d2ac76',{glow:.35});
  for(let i=0;i<2;i++){
    const x=-15.56+i*.34,z=2.81;
    k.box(x,7.67,z,.26,.19,.32,'#74776a',{finish:'metal'});
    k.cylinder(x,7.78,z,.108,.108,.023,'#525f55',12,{finish:'metal'});
    for(let j=0;j<4;j++)k.box(x,7.798,z,.162,.012,.018,'#8b9483',{ry:j*Math.PI/4,finish:'metal'});
  }
  k.beam([-15.32,7.584,2.8],[-14.75,7.584,3.11],.023,'#807d6e',8);
  for (const bay of bays.filter((b) => b.side !== 'rear' && b.side !== 'bow' && b.slot % 3 === 1))
    sconce(k, bay, bay.width * 0.34, 0.783, -0.225);
  const entry = bays.find((f) => f.side === 'long' && f.slot === 4);
  if (entry) {
    winterLintel(k, entry, 1.078, entry.width * 0.8, -0.165);
    const p = spot(entry, 0, 1.193, 0.082);
    k.sign('武 康 大 楼', ...p, entry.width * 0.76, 0.1, { ink: '#e0ce9f', paper: '#505b4f', ry: entry.yaw });
  }
}

/** 双向临街立面与东西两个端墙按同一规则排列。 */
function facades(x: number, z: number, w: number, d: number): Face[] {
  return [
    { x, z: z + d / 2, width: w, yaw: 0 },
    { x, z: z - d / 2, width: w, yaw: Math.PI },
    { x: x + w / 2, z, width: d, yaw: Math.PI / 2 },
    { x: x - w / 2, z, width: d, yaw: -Math.PI / 2 },
  ];
}

/** 层层退进的矩形石带收束楼面，保持四角闭合。 */
function ring(k: ModelKit, x: number, z: number, w: number, d: number, y: number, h: number, color: string): void {
  k.box(x, y, z, w, h, d, color);
}

/** 首层石基上的三扇拱门、六根爱奥尼亚巨柱和上层腰线共同构成临江主入口。 */
function bankEntrance(k:ModelKit,f:Face,paint:Paint):void{
  for(const u of [-.43,0,.43]){
    const r=.128,cy=.37;
    slab(k,f,u,.263,.032,.252,.333,.052,'#584e41');
    arch(k,paint,f,u,cy,r,.029,.056,.063,0);
    slab(k,f,u,.266,.075,.016,.335,.014,'#8c765b');
    for(const v of [-.078,.078])slab(k,f,u+v,.251,.076,.010,.275,.012,'#8c765b');
  }
  for(let j=0;j<6;j++){
    const [x,,z]=spot(f,(j-2.5)*.337,0,.121),r=.067,base=.674,cap=1.875;
    k.box(x,base+.02,z,.183,.04,.179,STONE_BRIGHT);
    k.cylinder(x,base+.066,z,r*1.09,r*1.34,.052,STONE,16);
    // 用一条连续带凹槽的柱身横截面形成侧光与外轮廓，收分随高度变化。
    const shaft:THREE.Vector2[]=[];
    for(const [elevation,radius] of [[base+.08,r*.98],[base+.32,r],[cap-.14,r*.85],[cap-.077,r*.84]]){
      shaft.push(new THREE.Vector2(radius,elevation));
    }
    const shaftGeo=new THREE.LatheGeometry(shaft,96),pos=shaftGeo.getAttribute('position');
    for(let i=0;i<pos.count;i++){
      const xx=pos.getX(i),zz=pos.getZ(i),angle=Math.atan2(xx,zz);
      const groove=1-.066*(.5+.5*Math.cos(16*angle));
      pos.setXYZ(i,xx*groove,pos.getY(i),zz*groove);
    }
    shaftGeo.computeVertexNormals();k.mesh(shaftGeo,x,0,z,'#c6b6a0');
    k.cylinder(x,cap-.076,z,.068,.059,.048,STONE_BRIGHT,16);
    for(const side of [-1,1]){
      const xx=x+side*.062;
      k.mesh(new THREE.TorusGeometry(.024,.009,5,12),xx,cap-.054,z+.064,'#b9a991');
      k.mesh(new THREE.TorusGeometry(.024,.009,5,12),xx,cap-.054,z-.064,'#b9a991');
    }
    k.box(x,cap-.016,z,.180,.034,.173,STONE_BRIGHT);
  }
  for(const [y,w,h,depth,color] of [[.642,2.13,.068,.255,STONE_BRIGHT],[1.902,2.17,.069,.33,STONE_BRIGHT],[1.99,2.14,.105,.291,STONE],[2.068,2.21,.052,.32,STONE_BRIGHT]] as const)
    slab(k,f,0,y,.064,w,h,depth,color);
  for(let i=0;i<6;i++)slab(k,f,0,(6-i)*.008,.16+i*.039,1.47,(6-i)*.016,.16,i%2?STONE:GRANITE);
  k.sign('浦 发 银 行',...spot(f,0,1.992,.219),.86,.087,{ink:'#655849',paper:'#bcae97',ry:f.yaw});
}

/** 1925 年的竣工记录记有屋面马赛克。细小灰米色镶片改变局部明度，随面连续环绕圆顶。 */
function mosaicSkin(rings:THREE.Vector2[],x:number,z:number):THREE.Mesh{
  const cols=144,rows=41,cell=4,canvas=document.createElement('canvas');
  canvas.width=cols*cell;canvas.height=rows*cell;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#aaa99c';ctx.fillRect(0,0,canvas.width,canvas.height);
  for(let row=0;row<rows;row++)for(let col=-1;col<cols;col++){
    const index=(col+cols)%cols;
    const n=Math.imul(191+index*37+row*631,2654435761)>>>0;
    const t=(n^(n>>>15))>>>0,tone=(t%15)-7;
    ctx.fillStyle='rgb('+[170+tone,169+tone,157+tone].join(',')+')';
    ctx.fillRect(col*cell+(row%2)*2,row*cell,3.7,3.7);
  }
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  map.wrapS=THREE.RepeatWrapping;map.anisotropy=4;map.name='汇丰圆穹 · 灰金镶片';
  const mat=new THREE.MeshStandardMaterial({map,metalness:0,roughness:.69});
  mat.name='汇丰银行 · 外穹顶马赛克';
  const skin=new THREE.Mesh(new THREE.LatheGeometry(rings,64),mat);
  skin.name='汇丰银行 · 圆形拱壳';skin.position.set(x,0,z);skin.castShadow=true;skin.receiveShadow=true;return skin;
}

/** 后部营业厅的拱形采光天窗，以分片弯玻璃、拱框和两端的扇形山墙收口。 */
function countingHallLight(k:ModelKit,x:number,z:number):void{
  const base=1.707,width=.72,depth=2.13,r=width/2,rise=.245,steps=10;
  const pts:number[]=[],colors:number[]=[],color=new THREE.Color();
  const p=(i:number,zz:number):Point=>[x-r*Math.cos(i*Math.PI/steps),base+rise*Math.sin(i*Math.PI/steps),zz];
  /** 每片弯玻璃用单独的法线，侧向观察可读出天空的渐进反射。 */
  function pane(a:Point,b:Point,c:Point,tint:number):void{
    color.setHex(tint);pts.push(...a,...b,...c);
    for(let j=0;j<3;j++)colors.push(color.r,color.g,color.b);
  }
  const front=z+depth/2,rear=z-depth/2;
  k.box(x,base-.023,z,width+.067,.083,depth+.057,'#797468');
  for(let j=0;j<steps;j++){
    const a=p(j,rear),b=p(j,front),c=p(j+1,front),d=p(j+1,rear);
    const tint=[0x7e9694,0x859c97,0x829795][j%3];
    pane(a,b,c,tint);pane(a,c,d,tint);
    pane([x,base,front],c,b,0x879a91);pane([x,base,rear],a,d,0x748a83);
    k.beam(a,b,.005,'#74867b',5);
    for(let i=0;i<=9;i++){
      const zz=rear+depth*i/9;
      k.beam(p(j,zz),p(j+1,zz),.009,'#647165',5);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();
  k.mesh(g,0,0,0,'#ffffff',{finish:'glass'});
}

/** 八边两层鼓座承托圆形拱壳。半径在两个水平轴相同；纬环与经肋跟随同一条母线。 */
function bankCupola(k:ModelKit,x:number,z:number):void{
  const sill=2.244,base=3.193,r=.698,rise=.640;
  const drumRadius=.868,rotation=Math.PI/8;
  /** 八边石框以面心对准四个正方向，正面、侧面和背面各有窗洞。 */
  function octagon(y:number,height:number,upper:number,lower:number,color:string):void{
    k.cylinder(x,y,z,upper,lower,height,color,8,{ry:rotation});
  }
  octagon(sill+.057,.114,.911,.975,STONE_DARK);
  octagon(2.566,.534,drumRadius,drumRadius,'#b1a28d');
  octagon(2.827,.076,.907,.891,STONE_BRIGHT);
  octagon(2.995,.280,.801,.818,'#b9ac96');
  octagon(3.149,.080,.843,.850,STONE_BRIGHT);
  const facet=2*drumRadius*Math.sin(Math.PI/8);
  for(let j=0;j<8;j++){
    const a=j*Math.PI/4,nx=Math.sin(a),nz=Math.cos(a),inradius=drumRadius*Math.cos(Math.PI/8);
    const f:Face={x:x+nx*inradius,z:z+nz*inradius,yaw:a,width:facet};
    for(const s of [-1,1]){
      sash(k,f,s*.114,2.586,.162,.310,.004,j*9+(s+1),false);
      slab(k,f,s*.279,2.574,.025,.067,.445,.084,STONE);
      slab(k,f,s*.279,2.785,.036,.092,.051,.102,STONE_BRIGHT);
    }
    const upper:Face={x:x+nx*.754,z:z+nz*.754,yaw:a,width:facet};
    sash(k,upper,0,2.980,.210,.149,.005,j+2,false);
    slab(k,upper,0,3.088,.021,.302,.039,.067,STONE_BRIGHT);
    for(const s of [-1,1])slab(k,upper,s*.243,2.985,.025,.043,.221,.057,STONE);
  }
  k.cylinder(x,base,z,r+.036,r+.065,.054,'#a99c82',48);
  const rings=Array.from({length:17},(_,i)=>{
    const angle=i*Math.PI/(2*16);
    return new THREE.Vector2(r*Math.cos(angle),base+rise*Math.sin(angle));
  });
  k.root.getObjectByName('汇丰银行 · 八角鼓座与圆穹顶')!.add(mosaicSkin(rings,x,z));
  for(let j=0;j<8;j++){
    const a=j*Math.PI/4,nx=Math.sin(a),nz=Math.cos(a);
    for(let i=1;i<rings.length;i++){
      const p=rings[i-1],q=rings[i];
      k.beam([x+(p.x+.003)*nx,p.y+.004,z+(p.x+.003)*nz],[x+(q.x+.003)*nx,q.y+.004,z+(q.x+.003)*nz],.0032,'#afae9f',5);
    }
  }
  for(const a of [.16,.49,.82,1.16]){
    const hoop=new THREE.TorusGeometry(r*Math.cos(a)+.002,.003,4,48);
    k.mesh(hoop,x,base+rise*Math.sin(a),z,'#979b8d',{rx:Math.PI/2});
  }
  k.cylinder(x,3.848,z,.094,.124,.065,'#a79c82',16);
  k.cylinder(x,3.905,z,.045,.068,.086,'#888779',12);
  k.sphere(x,3.962,z,.040,.048,.040,'#c7af7c');
  k.cylinder(x,4.027,z,.005,.011,.063,'#b9a679',8);
}

/** 按同一缩尺排布长翼楼、六柱中央入口、靠江的穹顶及向后伸展的营业厅。 */
function bank(k:ModelKit):void{
  const x=15.42,z=4.37,w=6.70,front=z+2.09,back=z-.16,depth=front-back,cy=(front+back)/2;
  const paint=new Paint();
  k.box(x,1.077,cy,w,2.128,depth,'#baae9b');
  const fs=facades(x,cy,w,depth);
  for(const [j,f] of fs.entries()){
    const bays=j<2?19:9,step=f.width/bays;
    for(const [y,h,d,col] of [[.12,.12,.10,GRANITE],[.608,.067,.11,STONE_BRIGHT],[1.886,.074,.131,STONE_BRIGHT],
      [1.942,.035,.159,STONE_DARK],[1.976,.032,.159,STONE_BRIGHT],[2.198,.046,.119,STONE_BRIGHT],[2.232,.027,.134,STONE]] as const)
      slab(k,f,0,y,.005,f.width+.062,h,d,col);
    for(let n=0;n<bays;n++){
      const u=(n+.5-bays/2)*step;
      for(let row=0;row<5;row++){
        if(j===0&&row===0&&Math.abs(u)<.75)continue;
        const y=[.350,.818,1.228,1.632,2.083][row],wh=[.265,.277,.274,.270,.109][row];
        sash(k,f,u,y,step*(row===4?.47:.58),wh,.002,n+row*7+5*j,false);
        if(row===1||row===3)slab(k,f,u,y+wh*.5+.015,.023,step*.75,.029,.078,STONE);
      }
      if(n%5===0){slab(k,f,u-step*.50,1.229,.018,.082,1.186,.082,STONE);}
    }
    for(let n=0;n<5;n++)slab(k,f,0,.153+n*.084,.003,f.width,.007,.008,'#948b7c');
    for(const side of [-1,1]){
      const u=side*(f.width/2-.07);
      for(let row=0;row<12;row++)slab(k,f,u,.18+row*.153,.011,row%2?.106:.159,.132,.042,'#ccbfaa');
    }
  }
  k.box(x,2.150,cy,w-.114,.036,depth-.111,'#7c7c70');
  bankEntrance(k,fs[0],paint);
  // 后部较低的营业厅及两段后翼收进，庭院中的门、窗和采光顶都可从高处看见。
  const blocks=[[x,z-1.375,2.30,2.47,1.638],[x-2.36,z-.245,1.02,.193,1.793],[x+2.36,z-.245,1.02,.193,1.793]];
  for(const [bx,bz,bw,bd,bh] of blocks){
    k.box(bx,bh/2,bz,bw,bh,bd,'#ad9e88');
    k.box(bx,bh+.026,bz,bw+.07,.059,bd+.064,STONE);
    for(const f of facades(bx,bz,bw,bd).slice(1)){
      const count=Math.max(2,Math.round(f.width/.34));
      for(let j=0;j<count;j++)for(let row=0;row<4;row++)
        sash(k,f,(j+.5-count/2)*f.width/count,.23+row*.361,f.width/count*.58,.199,.002,11*j+row,false);
    }
  }
  countingHallLight(k,x,z-1.39);
  for(const xx of [x-2.12,x+2.12]){
    skylight(k,xx,2.17,cy-.27,.65,.34,0);
    for(const sx of [-.41,.41]){
      k.box(xx+sx,2.23,z+.11,.145,.16,.14,'#9c9380');k.box(xx+sx,2.326,z+.11,.180,.041,.17,STONE);
    }
  }
  // 中央上层从两翼挑檐后退半柱跨，遮住八角塔脚的结构接缝。
  const shoulderZ=front-.91;
  k.box(x,2.274,shoulderZ,2.02,.265,1.84,'#b4a791');
  for(const f of facades(x,shoulderZ,2.02,1.84)){
    for(let j=-2;j<=2;j++)sash(k,f,j*f.width*.17,2.291,.143,.107,.008,j+31,false);
    slab(k,f,0,2.420,.012,f.width+.079,.051,.096,STONE_BRIGHT);
  }
  paint.draw(k);
  k.group('汇丰银行 · 八角鼓座与圆穹顶',()=>bankCupola(k,x,front-.94));
}

/** 在一个表盘局部坐标下绘制有宽度的深色笔画。 */
function dialLine(paint: Paint, f: Face, y: number, n: number, a: Plan, b: Plan, width: number, color: string): void {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    len = Math.hypot(dx, dy);
  if (len < 0.00001) return;
  const tx = (-dy * width) / (2 * len),
    ty = (dx * width) / (2 * len);
  paint.quad(
    spot(f, a[0] + tx, y + a[1] + ty, n),
    spot(f, a[0] - tx, y + a[1] - ty, n),
    spot(f, b[0] - tx, y + b[1] - ty, n),
    spot(f, b[0] + tx, y + b[1] + ty, n),
    color,
  );
}

/** 表盘罗马字与六十分刻全为实体前分面，缩放或导出时仍清晰。 */
function clockFace(k: ModelKit, paint: Paint, f: Face, cy: number): void {
  const center = spot(f, 0, cy, 0.025),
    r = 0.53;
  k.mesh(new THREE.CircleGeometry(r, 64), ...center, '#efddb2', { ry: f.yaw, glow: 0.51 });
  k.mesh(new THREE.TorusGeometry(r, 0.032, 8, 64), ...spot(f, 0, cy, 0.035), '#66583f', { ry: f.yaw });
  k.mesh(new THREE.TorusGeometry(r - 0.04, 0.009, 5, 64), ...spot(f, 0, cy, 0.043), '#8c7956', { ry: f.yaw });
  for (let i = 0; i < 60; i++) {
    const a = (TAU * i) / 60,
      rad = i % 5 ? 0.472 : 0.455;
    dialLine(
      paint,
      f,
      cy,
      0.05,
      [Math.sin(a) * rad, Math.cos(a) * rad],
      [Math.sin(a) * 0.483, Math.cos(a) * 0.483],
      i % 5 ? 0.006 : 0.013,
      '#393c34',
    );
  }
  const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  for (let i = 0; i < 12; i++) {
    const a = (TAU * i) / 12,
      letters = roman[i],
      rw = 0.038,
      rh = 0.092,
      step = 0.046;
    const ox = Math.sin(a) * 0.397,
      oy = Math.cos(a) * 0.397;
    /** 字符沿表盘排列，字头指向外缘。 */
    const local = (u: number, v: number): Plan => [
      ox + Math.cos(a) * u + Math.sin(a) * v,
      oy - Math.sin(a) * u + Math.cos(a) * v,
    ];
    for (let j = 0; j < letters.length; j++) {
      const c = (j - (letters.length - 1) / 2) * step,
        lo = -rh / 2,
        hi = rh / 2;
      /** 在旋转后的字面内添加一划。 */
      const line = (u1: number, v1: number, u2: number, v2: number): void =>
        dialLine(paint, f, cy, 0.055, local(c + u1, v1), local(c + u2, v2), 0.008, '#38382e');
      if (letters[j] === 'I') line(0, lo, 0, hi);
      else if (letters[j] === 'V') {
        line(-rw / 2, hi, 0, lo);
        line(0, lo, rw / 2, hi);
      } else {
        line(-rw / 2, hi, rw / 2, lo);
        line(rw / 2, hi, -rw / 2, lo);
      }
    }
  }
  for (const [a, len, thick] of [
    [(TAU * 10.15) / 12, 0.282, 0.037],
    [(TAU * 9) / 60, 0.379, 0.027],
  ]) {
    const sx = Math.sin(a),
      sy = Math.cos(a),
      tx = sy,
      ty = -sx;
    paint.quad(
      spot(f, -sx * 0.051, cy - sy * 0.051, 0.067),
      spot(f, sx * len * 0.48 + tx * thick, cy + sy * len * 0.48 + ty * thick, 0.067),
      spot(f, sx * len, cy + sy * len, 0.067),
      spot(f, sx * len * 0.48 - tx * thick, cy + sy * len * 0.48 - ty * thick, 0.067),
      '#252921',
    );
  }
  const boss = spot(f, 0, cy, 0.071);
  k.sphere(...boss, 0.049, 0.049, 0.031, '#a28450', { ry: f.yaw });
}

/** 以钟面直径 5.4 米校准小样，保留四个盘的圆形、细分刻度和铅条花窗。 */
function clockTower(k:ModelKit,x:number,z:number):void{
  const dialY=4.727,unit=.375,room=1.52*unit;
  for(const [y,w,h,tint] of [[2.735,1.65,.169,STONE],[2.857,1.72,.075,STONE_BRIGHT],
    [3.137,1.233,.504,'#b9ac96'],[3.410,1.275,.069,STONE_BRIGHT],
    [3.692,.955,.529,'#b4a68e'],[3.982,1.010,.060,STONE_BRIGHT],
    [4.173,.703,.332,STONE],[4.356,.754,.059,STONE_BRIGHT],
    [4.720,room,.695,STONE],[5.095,.610,.061,STONE_BRIGHT],
    [5.156,.516,.067,'#a89b83']] as const)ring(k,x,z,w,w,y,h,tint);
  for(const [width,level,winH] of [[1.233,3.139,.294],[.955,3.704,.281],[.703,4.178,.176]]){
    for(const f of facades(x,z,width,width)){
      for(let j=-1;j<=1;j++){
        const u=j*width*.216,ww=width*.147;
        slab(k,f,u,level,.009,ww,winH,.030,'#555447');
        for(let r=0;r<4;r++)slab(k,f,u,level+(r-1.5)*winH*.212,.029,ww*.98,.019,.023,'#8e8672');
      }
      for(const side of [-1,1])slab(k,f,side*(width*.5-.040),level,.014,.047,winH+.15,.049,STONE_BRIGHT);
    }
  }
  const instrument=new ModelKit(),paint=new Paint();
  for(const f of facades(0,0,1.52,1.52)){
    clockFace(instrument,paint,f,0);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,b=(i+1)*Math.PI/6;
      const polar=(r:number,t:number):Plan=>[r*Math.sin(t),r*Math.cos(t)];
      dialLine(paint,f,0,.059,polar(.149,a),polar(.280,b),.009,'#454339');
      dialLine(paint,f,0,.059,polar(.280,b),polar(.149,b+Math.PI/6),.009,'#454339');
      dialLine(paint,f,0,.059,polar(.280,a),polar(.280,b),.007,'#444238');
    }
  }
  paint.draw(instrument);
  const faces=instrument.finish('江海关 · 四面花窗大钟');faces.position.set(x,dialY,z);faces.scale.setScalar(unit);
  k.root.getObjectByName('江海关 · 四面大钟与钟楼')!.add(faces);
  // 顶部两级小亭与旗杆分开计高；它们保持方形平面，和钟室共轴。
  const slope=new THREE.CylinderGeometry(.401/Math.SQRT2,.545/Math.SQRT2,.098,4);
  k.mesh(slope,x,5.233,z,'#948875',{ry:Math.PI/4});
  k.box(x,5.337,z,.369,.134,.369,'#ad9e85');
  for(const f of facades(x,z,.369,.369)){
    slab(k,f,0,5.337,.006,.152,.086,.02,'#504e41');
    for(const side of [-1,1])slab(k,f,side*.129,5.337,.014,.040,.144,.047,STONE_BRIGHT);
  }
  k.box(x,5.417,z,.397,.042,.397,STONE_BRIGHT);
  k.mesh(new THREE.CylinderGeometry(.144,.245,.128,4),x,5.494,z,'#a4947e',{ry:Math.PI/4});
  k.cylinder(x,5.588,z,.043,.098,.067,'#867c66',12);
  k.cylinder(x,5.735,z,.005,.010,.227,'#b6a58b',8);
  const flag=new Paint();
  /** 红旗与金星共用同一条飘动曲面，背面从相反方向也能读到。 */
  const flagPoint=(xx:number,yy:number,offset=0):Point=>[x+xx,5.837+yy+.008*Math.sin(xx*20),z+.022*Math.sin(xx*19)+offset];
  for(let j=0;j<7;j++){
    const u=j*.038,v=(j+1)*.038;
    const a=flagPoint(u,0),b=flagPoint(v,0),c=flagPoint(v,-.144),d=flagPoint(u,-.144);
    flag.quad(a,b,c,d,'#ad3832');flag.quad(d,c,b,a,'#ad3832');
  }
  for(const [u,v,r] of [[.048,-.037,.019],[.084,-.015,.006],[.096,-.028,.006],[.096,-.045,.006],[.083,-.058,.006]]){
    for(const side of [-1,1])for(let j=0;j<10;j++){
      /** 用交替半径排列五角星的尖与内角。 */
      const star=(n:number):Point=>flagPoint(u+Math.sin(n*Math.PI/5)*r*(n%2?.39:1),v+Math.cos(n*Math.PI/5)*r*(n%2?.39:1),side*.003);
      flag.triangle(flagPoint(u,v,side*.003),star(j+(side<0?0:1)),star(j+(side<0?1:0)),'#dfbd69');
    }
  }
  flag.draw(k);
}

/** 临江八层办公主楼、内退的五层辅楼及约一倍主楼高度的方形钟塔组成前后错落的体量。 */
function customs(k:ModelKit):void{
  const x=19.325,z=4.38,w=2.72,front=z+2.12,back=z-.30,cz=(front+back)/2,h=2.672;
  k.box(x,h/2,cz,w,h,front-back,'#b4a58c');
  const fs=facades(x,cz,w,front-back);
  for(const [index,f] of fs.entries()){
    const bays=index<2?7:6,step=f.width/bays;
    for(const [y,height,d,color] of [[.131,.095,.078,GRANITE],[.694,.081,.113,STONE_BRIGHT],[.798,.043,.073,STONE],
      [2.435,.088,.099,STONE],[2.513,.037,.117,STONE_DARK],[2.566,.061,.136,STONE_BRIGHT],[2.654,.045,.091,STONE]] as const)
      slab(k,f,0,y,.006,f.width+.051,height,d,color);
    for(let j=0;j<bays;j++){
      const u=(j+.5-bays/2)*step;
      sash(k,f,u,.416,step*.60,.310,.007,j,false);
      slab(k,f,u,1.609,.014,step*.61,1.578,.023,'#978a75');
      for(let row=0;row<5;row++)sash(k,f,u,.961+row*.317,step*.52,.219,.030,j+row*8+6,false);
      if(j!==bays-1)slab(k,f,u+step*.50,1.609,.045,.058,1.60,.083,STONE);
    }
    for(let j=0;j<Math.round(f.width/.122);j++)slab(k,f,-f.width/2+.062+j*.122,2.481,.048,.043,.058,.068,STONE_BRIGHT);
  }
  const main=fs[0];
  for(const u of [-.635,-.212,.212,.635]){
    const [xx,,zz]=spot(main,u,0,.229);
    k.box(xx,.083,zz,.194,.077,.193,STONE);
    k.cylinder(xx,.421,zz,.068,.082,.606,'#c4b8a2',20);
    k.cylinder(xx,.735,zz,.095,.073,.046,STONE_BRIGHT,16);
    k.box(xx,.773,zz,.193,.042,.193,STONE_BRIGHT);
  }
  for(let j=0;j<4;j++)slab(k,main,0,.016+.014*(3-j),.221+j*.049,1.55,.039+.032*(3-j),.151,GRANITE);
  slab(k,main,0,.834,.123,1.68,.093,.405,STONE_BRIGHT);
  k.sign('江 海 关',...spot(main,0,.841,.330),.55,.068,{ink:'#534936',paper:'#c0ac8f',ry:main.yaw});
  for(const side of [-1,1]){
    const [xx,,zz]=spot(main,side*1.116,0,-.17);
    k.box(xx,2.727,zz,.331,.163,.349,GRANITE);k.box(xx,2.831,zz,.391,.052,.379,STONE_BRIGHT);
  }
  const rz=z-1.001,bw=2.26,bd=1.411;
  k.box(x,.864,rz,bw,1.728,bd,'#a4957f');
  k.box(x,1.760,rz,bw+.067,.068,bd+.070,STONE);
  for(const f of facades(x,rz,bw,bd).slice(1)){
    const n=Math.ceil(f.width/.35);
    for(let j=0;j<n;j++)for(let row=0;row<5;row++)sash(k,f,(j+.5-n/2)*f.width/n,.246+row*.308,f.width/n*.58,.208,.002,7*j+row,false);
  }
  skylight(k,x,1.796,rz,.81,.45,0);
  clockTower(k,x,front-.80);
}

/** 沙逊大厦的临江端部从逐级退台的石基收束为四坡绿色铜顶。 */
function sassoon(k:ModelKit):void{
  const x=19.18,z=3.36,w=3.03,d=3.24;
  const shape:Plan[]=[[x-w/2,z-d/2+.22],[x-w/2,z+d/2],[x+w/2,z+d/2],[x+w/2,z-d/2+.27],
    [x+w/2-.32,z-d/2],[x-w/2+.27,z-d/2]];
  footprint(k,shape,.06,.019,.135,GRANITE_DARK);
  footprint(k,shape,0,.135,3.52,'#a58e73');
  for(let i=0;i<shape.length;i++){
    const face=wallFace(shape[i],shape[(i+1)%shape.length]);
    const count=Math.max(1,Math.round(face.width/.43)),bay=face.width/count;
    for(let j=0;j<count;j++){
      const u=(j+.5-count*.5)*bay;
      if(face.width>1)slab(k,face,u-bay*.46,2.13,.018,.047,2.32,.054,STONE);
      for(let row=0;row<5;row++)sash(k,face,u,1.33+row*.465,bay*.63,.345,.010,j*3+row*2,false);
      sash(k,face,u,.613,bay*.76,.668,.019,j+3,false);
    }
    for(const y of [.21,.99,3.48])slab(k,face,0,y,.026,face.width+.025,.081,.096,'#c9b396');
  }
  // 南京东路沿街翼的平顶与较高的临江塔身错开，冠部位置在建筑端头。
  const tx=x+.13,tz=z-.54,tw=2.32,td=2.01;
  k.box(tx,3.98,tz,tw,.88,td,'#b19e83');
  for(const face of facades(tx,tz,tw,td)){
    const n=Math.round(face.width/.37);
    for(let j=0;j<n;j++)sash(k,face,((j+.5)/n-.5)*face.width,3.98,.194,.482,.015,j*4+7,false);
    slab(k,face,0,4.406,.028,face.width+.07,.097,.124,'#cebea4');
  }
  const h=4.56,r=.90,rise=1.70;
  k.box(tx,h-.08,tz,2.06,.114,1.86,'#889080');
  const corners:Point[]=[[tx-r,h,tz-r],[tx-r,h,tz+r],[tx+r,h,tz+r],[tx+r,h,tz-r]];
  const skin=new Paint(),peak:Point=[tx,h+rise,tz];
  for(let j=0;j<4;j++){
    const a=corners[j],b=corners[(j+1)%4];skin.triangle(a,b,peak,['#50756b','#5a8073','#43695f','#648873'][j]);
    for(let n=0;n<8;n++)k.beam([a[0]+(b[0]-a[0])*n/8,h+.012,a[2]+(b[2]-a[2])*n/8],peak,.009,'#879887',5);
  }
  skin.draw(k);k.cylinder(tx,h+rise+.074,tz,.012,.026,.136,'#a49774',8);
  const f:Face={x,z:z-d/2,width:w,yaw:Math.PI};
  slab(k,f,0,1.08,.126,1.43,.103,.346,'#80745f');
  k.sign('和 平 饭 店',...spot(f,0,1.085,.31),.95,.106,{ry:Math.PI,ink:'#e8d1a0',paper:'#645f4f'});
}

/** 建立相互独立、可从庭院与滨江两面环绕观察的上海历史地标。 */
export function buildHeritage(k: ModelKit): void {
  k.group('武康大楼 · 红砖船首与拱廊', () => wukang(k));
  k.group('外滩 · 汇丰银行与六柱主立面', () => bank(k));
  k.group('江海关 · 四面大钟与钟楼', () => customs(k));
  k.group('和平饭店北楼 · 沙逊大厦铜顶',()=>sassoon(k));
}
