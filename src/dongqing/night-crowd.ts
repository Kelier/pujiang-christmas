import {lightGlPedestrian} from './pedestrian-light';
import {actorMaterial,writeActorUv,type ActorSurface} from './actor-fabrics';
import {contactShadows} from './contact-shadows';
import {planZ,placeOnPlan} from './geography';
import {gpuCrowdRenderer,type CrowdBuffer} from './gpu-actors';
import * as THREE from 'three';

type Point = [number, number, number];
type Ring = [number, number, number, number?, number?, number?];
type ClothCut=(row:number,sine:number,cosine:number,bend:number)=>[number,number,number];
interface Pressing{
  first:number;driver:readonly [number,number];joint:number;columns:number;hinge:number;mixes:number[];
  dp:Float32Array;dn:Float32Array;
}
type Task = 'commute' | 'shop' | 'cup' | 'camera' | 'phone' | 'talk' | 'umbrella' | 'vendor' | 'child' | 'senior';
type Rng = () => number;
interface Look {
  task: Task;
  coat: string;
  trim: string;
  pants: string;
  shoes: string;
  skin: string;
  hair: string;
  cut: number;
  hairstyle: number;
  bag: boolean;
  id: number;
}
interface VertexPart {
  joint: number;
  start: number;
  end: number;
}
interface Dressed {
  look: Look;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  soles: THREE.Vector3[][];
  footBlend: THREE.BufferAttribute;
  batch?: THREE.InstancedMesh;
  stream?: CrowdBuffer;
  actors: Actor[];
}
interface PathNode {
  x: number;
  z: number;
  stop?: number;
  look?: number;
}
interface Mark {
  x: number;
  z: number;
  d: number;
}
interface Route {
  marks: Mark[];
  stops: number[];
  length: number;
  laps: number;
  floor: (x: number, z: number) => number;
  /** 微缩外滩的实尺步法已经映入最终江岸，模型、步距和鞋影共用该比例。 */
  bundScale?: number;
}
interface Sample {
  x: number;
  y: number;
  z: number;
  heading: number;
  distance: number;
  speed: number;
  glance: number;
}
interface Actor {
  mesh: THREE.Mesh;
  template: Dressed;
  firstPose: number;
  route?: Route;
  boards?: boolean;
  plan?: WalkPlan;
  spacing: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  offset: number;
  phase: number;
  scale: number;
  stride: number;
  lateral: number;
  zone: string;
}

const CYCLE = 48,
  TAU = Math.PI * 2,
  GAIT_FRAMES = 10;
const TORSO = 0,
  HEAD = 1,
  L_THIGH = 2,
  L_SHIN = 3,
  L_FOOT = 4,
  R_THIGH = 5,
  R_SHIN = 6,
  R_FOOT = 7;
const L_ARM = 8,
  L_ELBOW = 9,
  L_HAND = 10,
  L_PROP = 11,
  R_ARM = 12,
  R_ELBOW = 13,
  R_HAND = 14,
  R_PROP = 15;
const JOINTS = 16,
  THIGH = 0.367,
  SHIN = 0.353,
  ARM = 0.234,
  FOREARM = 0.206;
const BALL = new THREE.SphereGeometry(1, 10, 7);
const SMALL_BALL = new THREE.SphereGeometry(1, 6, 4);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const PIPE = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
const UP = new THREE.Vector3(0, 1, 0);
const SKINS = ['#c19b7f', '#d2aa8a', '#ac8067', '#ddb79a', '#c7977b', '#ba9175', '#986f58'];
const HAIR = ['#322d2a', '#453b31', '#28292a', '#564438', '#73655b', '#343334', '#403735'];
const COATS = [
  '#703841',
  '#456366',
  '#c59667',
  '#485e78',
  '#a75a43',
  '#53664c',
  '#806b7a',
  '#6e6452',
  '#a08973',
  '#374958',
  '#b58243',
  '#8f585f',
  '#637987',
  '#633e37',
  '#6d7760',
  '#b1a18a',
];
const TRIMS = ['#c9ae89', '#92714f', '#b4b7a5', '#dac4a1', '#98483d', '#5e7573', '#b6a0a7'];
const PANTS = ['#424d5a', '#514e48', '#4b5462', '#6a5f53', '#41494b', '#5f5963'];
const SHOES = ['#403731', '#4a453e', '#504235', '#373739', '#65594c'];
const TASKS: Task[] = ['commute', 'shop', 'cup', 'camera', 'phone', 'talk', 'umbrella', 'vendor', 'child', 'senior'];
const COLOR_CACHE = new Map<string, THREE.Color>();

/** 每次加载得到相同的演员、服装和队形。 */
function seeded(seed: number): Rng {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
/** 缓存面料的线性颜色。 */
function colorOf(hex: string): THREE.Color {
  let color = COLOR_CACHE.get(hex);
  if (!color) {
    color = new THREE.Color(hex);
    COLOR_CACHE.set(hex, color);
  }
  return color;
}
/** 正模用于把动作的最后一帧精确接回第一帧。 */
function wrap(value: number, period: number): number {
  return ((value % period) + period) % period;
}
/** 缓入缓出以免停步和转头在关键帧处突变。 */
function smooth(value: number): number {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

/** 每件衣物在关节局部建模，颜色与法线随几何一起烘焙成可导出的形态键。 */
class Tailor {
  readonly pos: number[] = [];
  readonly norm: number[] = [];
  readonly rgb: number[] = [];
  readonly uv: number[] = [];
  private readonly pressings:Pressing[]=[];
  coatHem?:{first:number;rings:Ring[];sides:number};
  readonly hipPanels:{first:number;end:number;edges:number[]}[]=[];
  readonly seamCopies = new Set<number>();
  phoneScreenVertex?:number;
  /** 每个部件按实际用途指定面料；肤色、发色和冬装裁片继承本人的搭配。 */
  constructor(private readonly look:Look){}
  /** 用服装搭配区分衣身、裤、头发、靴面和手脸；配件可显式覆盖。 */
  private surface(hex:string,joint:number):ActorSurface{
    const l=this.look;
    if(hex===l.skin)return 'skin';
    if(hex===l.hair)return 'hair';
    if(hex===l.shoes)return 'leather';
    if(hex===l.coat)return l.cut===1||l.cut===5?'nylon':'wool';
    if(hex===l.trim)return 'wool';
    if(hex===l.pants)return 'cotton';
    if(joint===HEAD)return 'skin';
    return 'cotton';
  }
  readonly indices: number[] = [];
  readonly runs: VertexPart[] = [];
  private matrix = new THREE.Matrix4();
  private normalMatrix = new THREE.Matrix3();
  private v = new THREE.Vector3();
  /** 记录一段连续顶点所属的骨骼。 */
  private attach(joint: number, start: number): void {
    const end = this.pos.length / 3,
      prev = this.runs[this.runs.length - 1];
    if (prev?.joint === joint && prev.end === start) prev.end = end;
    else this.runs.push({ joint, start, end });
  }
  /** 顶点色上的明暗表示领口、衣褶与裤脚的遮蔽。 */
  private tint(color: THREE.Color, factor: number): void {
    this.rgb.push(
      Math.round(255 * Math.min(1, color.r * factor)),
      Math.round(255 * Math.min(1, color.g * factor)),
      Math.round(255 * Math.min(1, color.b * factor)),
    );
  }
  /** 低多边形椭圆切面沿高度缝合，控制肩、腰、下摆与前后体积。 */
  form(joint: number, rings: Ring[], hex: string, sides = 12, surface=this.surface(hex,joint)): void {
    const base = this.pos.length / 3,
      col = colorOf(hex);
    const columns=sides+1,lo=rings[0][0],hi=rings[rings.length-1][0];
    // 在衣身后片复制一列缝边，形态顶点和纹理一同折回，避免整圈花纹在一道三角形上倒放。
    for (let j = 0; j < rings.length; j++) {
      const [y, rx, rz, ox = 0, oz = 0, shade = 1] = rings[j],
        below = rings[Math.max(0, j - 1)],
        above = rings[Math.min(j + 1, rings.length - 1)];
      const dy = Math.max(0.001, above[0] - below[0]);
      for (let i = 0; i <= sides; i++) {
        const a = TAU*(i/sides-.5),
          si = Math.sin(a),
          co = Math.cos(a);
        if(i===sides)this.seamCopies.add(this.pos.length/3);
        this.pos.push(ox + si * rx, y, oz + co * rz);
        const nx = si / Math.max(0.003, rx),
          nz = co / Math.max(0.003, rz);
        const ny =
          -(
            nx * ((above[3] ?? 0) - (below[3] ?? 0) + si * (above[1] - below[1])) +
            nz * ((above[4] ?? 0) - (below[4] ?? 0) + co * (above[2] - below[2]))
          ) / dy;
        this.v.set(nx, ny, nz).normalize();
        this.norm.push(this.v.x, this.v.y, this.v.z);
        this.tint(col, shade * (0.92 + 0.08 * Math.abs(co)));
        writeActorUv(this.uv,surface,i/sides,(y-lo)/Math.max(.001,hi-lo));
        if (j > 0 && i<sides) {
          const a0=base+(j-1)*columns+i,a1=a0+1;
          this.indices.push(a0,a1,a1+columns,a0,a1+columns,a0+columns);
        }
      }
    }
    for (const j of [0, rings.length - 1]) {
      const [y, , , ox = 0, oz = 0, shade = 1] = rings[j],
        ci = this.pos.length / 3;
      this.pos.push(ox, y, oz);
      this.norm.push(0, j ? 1 : -1, 0);
      this.tint(col, shade * 0.88);writeActorUv(this.uv,surface,.5,.5);
      for (let i = 0; i < sides; i++) {
        const a = base + j * columns + i,b=a+1;
        this.indices.push(ci, j ? a : b, j ? b : a);
      }
    }
    this.attach(joint, base);
  }
  /** 把裁片环沿实缝弯曲，重算法线；额外的压缩形态只在建模时采样。 */
  sewn(joint:number,rings:Ring[],hex:string,sides:number,cut:ClothCut,driver?:readonly [number,number]):void{
    const first=this.pos.length/3,cols=sides+1,rowCount=rings.length,count=cols*rowCount;
    this.form(joint,rings,hex,sides);
    const original=this.pos.slice(first*3,(first+count)*3);
    const around=new THREE.Vector3(),up=new THREE.Vector3(),a=new THREE.Vector3(),b=new THREE.Vector3();
    /** 由相邻裁片的真实切线求顶点法线，接缝复制列沿用另一端的切线。 */
    const shape=(bend:number):[Float32Array,Float32Array]=>{
      const p=Float32Array.from(original),n=new Float32Array(p.length);
      for(let row=0;row<rowCount;row++)for(let col=0;col<=sides;col++){
        const angle=TAU*((col%sides)/sides-.5),sn=Math.sin(angle),cs=Math.cos(angle);
        const [rise,relief,light]=cut(row,sn,cs,bend),i=3*(row*cols+col);
        p[i]+=sn*relief;p[i+1]+=rise;p[i+2]+=cs*relief;
        if(bend===0)for(let axis=0;axis<3;axis++){
          const j=3*first+i+axis;this.rgb[j]=Math.min(255,Math.round(this.rgb[j]*light));
        }
      }
      for(let row=0;row<rowCount;row++)for(let col=0;col<=sides;col++){
        const below=Math.max(0,row-1),above=Math.min(rowCount-1,row+1);
        a.fromArray(p,3*(row*cols+(col+1)%sides));b.fromArray(p,3*(row*cols+(col+sides-1)%sides));around.subVectors(a,b);
        a.fromArray(p,3*(above*cols+col));b.fromArray(p,3*(below*cols+col));up.subVectors(a,b);
        around.cross(up).normalize().toArray(n,3*(row*cols+col));
      }
      return [p,n];
    };
    const [p,n]=shape(0);for(let i=0;i<p.length;i++){this.pos[3*first+i]=p[i];this.norm[3*first+i]=n[i];}
    if(driver){
      const [dp,dn]=shape(1);
      for(let i=0;i<p.length;i++){dp[i]-=p[i];dn[i]-=n[i];}
      const proximal=joint===driver[0],leg=driver[0]===L_THIGH||driver[0]===R_THIGH;
      const hinge=proximal?-(leg?THIGH:ARM):0,reach=leg?.073:.058;
      const mixes=rings.map(row=>{
        const up=THREE.MathUtils.smoothstep(row[0]-hinge,-reach,reach);return proximal?1-up:up;
      });
      this.pressings.push({first,driver,joint,columns:cols,hinge,mixes,dp,dn});
    }
  }
  /** 根据相邻骨段的实际弯角收拢内侧皱褶，让伸直的腿与弯起的膝盖具有不同折线。 */
  compressCloth(matrices:THREE.Matrix4[],position:Float32Array,normal:Float32Array):void{
    const parent=new THREE.Quaternion(),child=new THREE.Quaternion(),relative=new THREE.Quaternion(),turn=new THREE.Quaternion();
    const v=new THREE.Vector3();
    for(const {first,driver,joint,columns,hinge,mixes,dp,dn} of this.pressings){
      const a=matrices[driver[0]].elements,b=matrices[driver[1]].elements;
      const dot=a[4]*b[4]+a[5]*b[5]+a[6]*b[6],flex=THREE.MathUtils.smoothstep(1-dot,.012,.92);
      if(flex)for(let i=0;i<dp.length;i++){position[3*first+i]+=dp[i]*flex;normal[3*first+i]+=dn[i]*flex;}
      // 靠关节的裁片在两段骨骼间分摊转角；球面插值让深屈肘时袖筒仍保有厚度。
      parent.setFromRotationMatrix(matrices[driver[0]]);child.setFromRotationMatrix(matrices[driver[1]]);
      if(joint===driver[0])relative.copy(parent).invert().multiply(child);
      else relative.copy(child).invert().multiply(parent);
      for(let row=0;row<mixes.length;row++){
        const weight=mixes[row];if(weight<.001)continue;
        turn.identity().slerp(relative,weight);
        for(let j=first+row*columns;j<first+(row+1)*columns;j++){
          v.fromArray(position,3*j);v.y-=hinge;v.applyQuaternion(turn);v.y+=hinge;v.toArray(position,3*j);
          v.fromArray(normal,3*j).applyQuaternion(turn).toArray(normal,3*j);
        }
        if(row===0||row===mixes.length-1){
          const cap=3*(first+columns*mixes.length+(row===0?0:1));
          v.fromArray(position,cap);v.y-=hinge;v.applyQuaternion(turn);v.y+=hinge;v.toArray(position,cap);
          v.fromArray(normal,cap).applyQuaternion(turn).toArray(normal,cap);
        }
      }
    }
  }
  /** 让鞋、扣件、包袋等小物共用模板几何。 */
  primitive(
    joint: number,
    geometry: THREE.BufferGeometry,
    p: Point,
    scale: Point,
    hex: string,
    q = new THREE.Quaternion(),
    surface=this.surface(hex,joint),
  ): void {
    const start = this.pos.length / 3,
      col = colorOf(hex),
      v = geometry.getAttribute('position'),
      n = geometry.getAttribute('normal'), coords=geometry.getAttribute('uv');
    this.matrix.compose(new THREE.Vector3(...p), q, new THREE.Vector3(...scale));
    this.normalMatrix.getNormalMatrix(this.matrix);
    for (let i = 0; i < v.count; i++) {
      this.v.fromBufferAttribute(v, i).applyMatrix4(this.matrix);
      this.pos.push(this.v.x, this.v.y, this.v.z);
      this.v.fromBufferAttribute(n, i).applyNormalMatrix(this.normalMatrix);
      this.norm.push(this.v.x, this.v.y, this.v.z);
      this.tint(col, 0.89 + 0.11 * Math.max(0, this.v.y));
      writeActorUv(this.uv,surface,coords.getX(i),coords.getY(i));
    }
    const ix = geometry.index;
    if (ix) for (let i = 0; i < ix.count; i++) this.indices.push(start + ix.getX(i));
    else for (let i = 0; i < v.count; i++) this.indices.push(start + i);
    this.attach(joint, start);
  }
  /** 绘制有柔和外形的椭圆体。 */
  oval(j: number, p: Point, r: Point, c: string, small = false,surface?:ActorSurface): void {
    this.primitive(j, small ? SMALL_BALL : BALL, p, r, c,undefined,surface);
  }
  /** 绘制鞋底、皮包或衣袋。 */
  box(j: number, p: Point, s: Point, c: string,surface?:ActorSurface): void {
    this.primitive(j, BOX, p, s, c,undefined,surface);
  }
  /** 圆管用于衔接衣领、包带、伞骨和眼镜。 */
  line(j: number, a: Point, b: Point, r: number, c: string,surface?:ActorSurface): void {
    const axis = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      len = axis.length();
    if (len < 0.00001) return;
    this.primitive(
      j,
      PIPE,
      [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5],
      [r, len, r],
      c,
      new THREE.Quaternion().setFromUnitVectors(UP, axis.multiplyScalar(1 / len)),surface,
    );
  }
  /** 三角面片可表示翻领、帽檐及伞布。 */
  tri(j: number, a: Point, b: Point, c: Point, hex: string,surface=this.surface(hex,j)): void {
    const start = this.pos.length / 3,
      col = colorOf(hex),
      ab = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const normal = ab.cross(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize();
    for (const p of [a, b, c]) {
      this.pos.push(...p);
      this.norm.push(normal.x, normal.y, normal.z);
      this.tint(col, 1);
    }
    writeActorUv(this.uv,surface,.5,1);writeActorUv(this.uv,surface,0,0);writeActorUv(this.uv,surface,1,0);
    this.indices.push(start, start + 1, start + 2);
    this.attach(j, start);
  }
}

/** 脸部只用连续的下颌、面颊与额头截面承接光照，侧影由发际线和耳廓识别。 */
function faceAndHair(t: Tailor, l: Look): void {
  const narrow = l.cut === 3 || l.cut === 6,
    w = narrow ? 0.958 : 1;
  t.form(
    HEAD,
    [
      [0.005, 0.039, 0.04, 0, 0.015, 0.82],
      [0.027, 0.056 * w, 0.056, 0, 0.02, 0.91],
      [0.065, 0.081 * w, 0.067, 0, 0.011, 0.96],
      [0.108, 0.092 * w, 0.08, 0, 0.002, 1.02],
      [0.156, 0.09 * w, 0.08, 0, -0.003, 1.0],
      [0.19, 0.078 * w, 0.069, 0, -0.006],
      [0.211, 0.047, 0.045, 0, -0.009],
    ],
    l.skin,
    14,
  );
  for (const side of [-1, 1]) {
    t.oval(HEAD, [side * 0.084 * w, 0.102, -0.007], [0.012, 0.023, 0.014], l.skin, true);
  }
  const hair = l.hair;
  t.form(
    HEAD,
    [
      [0.147, 0.089 * w, 0.081, 0, -0.008, 0.91],
      [0.177, 0.095 * w, 0.085, 0, -0.01],
      [0.208, 0.075, 0.071, -0.005, -0.01],
      [0.228, 0.044, 0.048, -0.009, -0.006],
      [0.232, 0.016, 0.021, -0.01, 0],
    ],
    hair,
    14,
  );
  t.oval(HEAD, [0, 0.119, -0.052], [0.084 * w, 0.096, 0.046], hair);
  if (l.hairstyle === 1 || l.hairstyle === 4) {
    for (const side of [-1, 1]) t.oval(HEAD, [side * 0.078 * w, 0.09, -0.026], [0.03, 0.089, 0.059], hair, true);
    if (l.hairstyle === 4) t.oval(HEAD, [0.012, 0.013, -0.076], [0.045, 0.085, 0.035], hair);
  } else if (l.hairstyle === 2) {
    t.oval(HEAD, [0, 0.105, -0.102], [0.05, 0.065, 0.045], hair);
    t.oval(HEAD, [0, 0.042, -0.109], [0.033, 0.079, 0.032], hair);
  } else if (l.hairstyle === 3) {
    t.form(
      HEAD,
      [
        [0.14, 0.094, 0.09, 0, -0.008, 0.82],
        [0.158, 0.1, 0.094, 0, -0.006],
        [0.178, 0.1, 0.093, 0, -0.006],
        [0.209, 0.091, 0.083, -0.003, -0.004],
        [0.235, 0.065, 0.062, -0.008, -0.007],
        [0.248, 0.022, 0.026, -0.012, -0.014],
      ],
      l.trim,
      14,
    );
    for (let i = 0; i < 12; i++) {
      const a = (TAU * i) / 12;
      t.line(
        HEAD,
        [Math.sin(a) * 0.098, 0.153, Math.cos(a) * 0.091 - 0.006],
        [Math.sin(a) * 0.097, 0.174, Math.cos(a) * 0.092 - 0.006],
        0.0027,
        l.trim,
      );
    }
    if (l.task === 'child') t.oval(HEAD, [-0.014, 0.26, -0.015], [0.034, 0.029, 0.033], l.coat, true);
  } else {
    t.oval(HEAD, [-0.034, 0.162, 0.055], [0.048, 0.02, 0.027], hair, true);
    t.oval(HEAD, [-0.065, 0.151, 0.037], [0.024, 0.024, 0.025], hair, true);
    t.oval(HEAD, [0.023, 0.17, 0.058], [0.046, 0.014, 0.023], hair, true);
  }
  if (l.task === 'senior' || (l.task !== 'child' && l.id % 9 === 4)) {
    for (const side of [-1, 1]) {
      const x = side * 0.038;
      t.line(HEAD, [x - 0.023, 0.12, 0.079], [x + 0.023, 0.12, 0.079], 0.0037, '#6a6257','hardware');
      t.line(HEAD, [x - 0.021, 0.116, 0.077], [x - 0.015, 0.101, 0.081], 0.0028, '#6a6257','hardware');
      t.line(HEAD, [x + 0.023, 0.116, 0.076], [x + 0.015, 0.101, 0.081], 0.0028, '#6a6257','hardware');
      t.line(HEAD, [x - 0.016, 0.101, 0.082], [x + 0.016, 0.101, 0.082], 0.0028, '#6a6257','hardware');
    }
    t.line(HEAD, [-0.013, 0.115, 0.083], [0.013, 0.115, 0.083], 0.003, '#786856','hardware');
  }
}

/** 上下绗线随侧缝提起，胸前拉链处收住羽绒；上肩保留一整块平缓的育克裁片。 */
function quiltedTorso(t:Tailor,l:Look):void{
  const levels=l.cut===1?[-.082,-.014,.086,.200,.286,.383]:[-.082,.006,.115,.191,.302,.386];
  const rows:Ring[]=[],profiles=[0,.23,.61,.84];
  for(let band=0;band<levels.length-1;band++){
    for(const [j,f] of profiles.entries()){
      const y=THREE.MathUtils.lerp(levels[band],levels[band+1],f),v=(y+.082)/.468;
      const width=.164+.013*Math.sin(v*Math.PI),depth=.107+.006*Math.sin(v*Math.PI);
      const loft=[-.004,.007,.011,.005][j];
      rows.push([y,width+loft,depth+loft,0,-.002,[.79,1.0,1.045,.965][j]]);
    }
  }
  rows.push([levels[5],.169,.108,0,-.002,.84],[.411,.179,.115,0,-.002,1.02],
    [.436,.157,.096,0,-.003],[.455,.112,.076,0,-.004],[.467,.068,.054,0,-.004,.85]);
  t.sewn(TORSO,rows,l.coat,16,(row,sn,cs)=>{
    const v=(rows[row][0]+.082)/.55,weight=Math.sin(Math.PI*v);
    const front=Math.max(0,cs),zip=Math.pow(front,32),underarm=Math.pow(Math.abs(sn),6);
    const rise=weight*(.018*sn*sn-.011*front+.008*sn*(v-.33)+.004*Math.cos(v*8.2)*sn);
    const valley=row<20&&row%4===0;
    return [rise,-weight*(.0105*zip+.0046*underarm),1-weight*(zip*.072+underarm*(valley?.12:.044))];
  });
}

/** 大衣、衬衫夹克、羽绒服和裙装各有独立衣身与领口剪影。 */
function wardrobe(t: Tailor, l: Look): void {
  const wide = [1, 4, 5].includes(l.cut),
    long = l.cut === 0 || l.cut === 3 || l.cut === 6;
  const shoulder = wide ? 0.18 : 0.165,
    hem = long ? -0.224 : -0.082;
  const radii: Ring[] = [
    [hem, 0.157 + (long ? 0.025 : 0), 0.11, 0, -0.005, 0.73],
    [hem + 0.023, 0.164 + (long ? 0.025 : 0), 0.115, 0, -0.003, 0.93],
    [0.024, wide ? 0.165 : 0.143, 0.11, 0, -0.004, 0.98],
    [0.154, wide ? 0.176 : 0.138, 0.109, 0, -0.005],
    [0.3, 0.166, 0.118, 0, 0.003],
    [0.396, shoulder, 0.113, 0, 0.001],
    [0.441, shoulder * 0.9, 0.092, 0, -0.003],
    [0.46, 0.074, 0.066, 0, -0.004, 0.87],
  ];
  if(l.cut===1||l.cut===5)quiltedTorso(t,l);
  else {
    if(l.cut===2&&l.task!=='child')t.coatHem={first:t.pos.length/3,rings:radii,sides:14};
    t.form(TORSO,radii,l.coat,14);
  }
  t.form(
    TORSO,
    [
      [0.424, 0.065, 0.053, 0, -0.001],
      [0.506, 0.048, 0.048, 0, 0.001],
    ],
    l.skin,
    10,
  );
  const jacket = l.cut === 2 || l.cut === 4;
  if (jacket) {
    t.tri(TORSO, [-0.084, 0.443, 0.055], [0, 0.23, 0.122], [0.011, 0.442, 0.071], l.trim);
    t.tri(TORSO, [0.084, 0.441, 0.058], [-0.006, 0.244, 0.125], [-0.003, 0.434, 0.073], l.trim);
    t.tri(TORSO, [-0.135, 0.389, 0.076], [-0.057, 0.359, 0.112], [-0.006, 0.251, 0.127], l.coat);
    t.tri(TORSO, [0.134, 0.395, 0.078], [0.018, 0.259, 0.125], [0.069, 0.361, 0.11], l.coat);
  } else {
    t.form(
      TORSO,
      [
        [0.422, 0.08, 0.067, 0, 0.002, 0.84],
        [0.446, 0.093, 0.085, 0, 0.004],
        [0.48, 0.086, 0.074, 0, 0.004, 0.91],
        [0.497, 0.064, 0.06, 0, 0.002],
      ],
      l.trim,
      12,
    );
    if (l.cut !== 5) {
      // 三条纵向折线将围巾从肩头带过胸前，背侧也有厚度，侧光能读出垂坠。
      const folds:Point[][]=[
        [[.010,.463,.090],[.046,.455,.098],[.084,.443,.079]],
        [[.018,.370,.119],[.047,.365,.134],[.078,.369,.111]],
        [[.018,.261,.120],[.046,.262,.137],[.072,.269,.124]],
        [[.023,.168,.127],[.044,.165,.138],[.073,.174,.122]],
      ];
      for(let r=1;r<folds.length;r++)for(let c=0;c<2;c++){
        const a=folds[r-1][c],b=folds[r][c],d=folds[r-1][c+1],e=folds[r][c+1];
        t.tri(TORSO,a,b,d,l.trim,'wool');t.tri(TORSO,b,e,d,l.trim,'wool');
      }
      for(const c of [0,2])for(let r=1;r<folds.length;r++)t.line(TORSO,folds[r-1][c],folds[r][c],.0028,l.trim,'wool');

      for (let j = 0; j < 4; j++)
        t.line(TORSO, [0.027 + j * 0.012, 0.172, 0.126], [0.029 + j * 0.012, 0.151, 0.123], 0.0024, l.trim);
    }
  }
  if (l.cut === 3) {
    t.form(
      TORSO,
      [
        [0.106, 0.143, 0.112, 0, -0.005],
        [0.137, 0.146, 0.114, 0, -0.005],
      ],
      '#695046',
      14,'leather',
    );
    t.box(TORSO, [0.02, 0.122, 0.111], [0.047, 0.026, 0.014], '#b89c68','hardware');
  }
  for (const side of [-1, 1]) {
    t.line(TORSO, [side * 0.106, 0.124, 0.082], [side * 0.136, 0.063, 0.065], 0.0065, l.trim);
    if (l.cut === 4) t.box(TORSO, [side * 0.102, 0.262, 0.091], [0.059, 0.041, 0.012], l.coat);
  }
  if (l.cut === 2 || l.cut === 3 || l.cut === 0) {
    for (let i = 0; i < 4; i++)
      t.oval(TORSO, [-0.012, 0.025 + i * 0.066, 0.116], [0.008, 0.008, 0.006], '#927e61', true,'hardware');
  } else t.line(TORSO, [0.002, -0.045, 0.111], [0.002, 0.399, 0.12], 0.0046, '#b0a38a','hardware');
  if (l.bag) {
    t.form(
      TORSO,
      [
        [0.025, 0.1, 0.048, 0, -0.112, 0.75],
        [0.058, 0.122, 0.07, 0, -0.13],
        [0.253, 0.119, 0.068, 0, -0.14],
        [0.338, 0.089, 0.049, 0, -0.112],
      ],
      l.trim,
      10,'leather',
    );
    for (const side of [-1, 1]) t.line(TORSO, [side * 0.11, 0.397, 0.061], [side * 0.1, 0.14, 0.094], 0.015, '#665846','leather');
    t.box(TORSO, [0, 0.115, -0.196], [0.146, 0.079, 0.026], '#745d45','leather');
  }
  if (l.task === 'vendor') {
    t.tri(TORSO, [-0.098, 0.353, 0.104], [0.104, 0.352, 0.106], [0.151, -0.196, 0.113], '#b5a076');
    t.tri(TORSO, [-0.098, 0.353, 0.104], [0.151, -0.196, 0.113], [-0.149, -0.194, 0.111], '#b5a076');
    t.box(TORSO, [0, 0.056, 0.116], [0.113, 0.075, 0.015], '#947f5e');
  }
}

/** 生成圆角窄边框。正面从本地 +Z 观察，屏幕独有的 UV 正好铺满显示区。 */
function handsetPanel(width:number,height:number,radius:number,depth=0):THREE.BufferGeometry{
  const rim:THREE.Vector2[]=[];
  for(let j=0;j<4;j++){
    const cx=(j===0||j===3?1:-1)*(width*.5-radius),cy=(j<2?1:-1)*(height*.5-radius);
    for(let i=0;i<=3;i++){
      const angle=(j+i/3)*Math.PI*.5;
      rim.push(new THREE.Vector2(cx+radius*Math.cos(angle),cy+radius*Math.sin(angle)));
    }
  }
  const xyz:number[]=[],normal:number[]=[],uv:number[]=[],indices:number[]=[];
  /** 盖面使用独立法线与完整 UV，生成单面屏时不会残留侧壁或背面。 */
  function cap(z:number,sign:number):void{
    const start=xyz.length/3;xyz.push(0,0,z);normal.push(0,0,sign);uv.push(.5,.5);
    for(const p of rim){xyz.push(p.x,p.y,z);normal.push(0,0,sign);uv.push(.5+p.x/width,.5+p.y/height);}
    for(let i=0;i<rim.length;i++){
      const a=start+i+1,b=start+1+(i+1)%rim.length;indices.push(start,sign>0?a:b,sign>0?b:a);
    }
  }
  cap(depth*.5,1);
  if(depth>0){
    cap(-depth*.5,-1);
    for(let i=0;i<rim.length;i++){
      const a=rim[i],b=rim[(i+1)%rim.length],n=new THREE.Vector2(b.y-a.y,a.x-b.x).normalize(),j=xyz.length/3;
      xyz.push(a.x,a.y,-depth*.5,b.x,b.y,-depth*.5,b.x,b.y,depth*.5,a.x,a.y,depth*.5);
      for(let q=0;q<4;q++)normal.push(n.x,n.y,0);
      uv.push(0,0,1,0,1,1,0,1);indices.push(j,j+1,j+2,j,j+2,j+3);
    }
  }
  const g=new THREE.BufferGeometry();g.setIndex(indices);
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return g;
}
const PHONE_SHELL=handsetPanel(.068,.139,.009,.010);
const PHONE_BEZEL=handsetPanel(.0654,.1358,.0082);
const PHONE_DISPLAY=handsetPanel(.059,.124,.0058);
const PHONE_BACK=handsetPanel(.0652,.1357,.0077);
const PHONE_GRIP=new THREE.Vector3(-.045,-.045,-.014);
const FINGER_PAD=new THREE.SphereGeometry(1,8,5);
/** 单板屏、玻璃周围的黑边、哑光背壳和小摄像模组分开。指腹稍搭在屏边。 */
function handset(t:Tailor,l:Look):void{
  const j=R_PROP;
  t.primitive(j,PHONE_SHELL,[0,0,0],[1,1,1],l.id%2?'#515851':'#56575a',undefined,'hardware');
  t.primitive(j,PHONE_BEZEL,[0,0,.00525],[1,1,1],'#202423',undefined,'rubber');
  t.phoneScreenVertex=t.pos.length/3;
  t.primitive(j,PHONE_DISPLAY,[0,-.0007,.00570],[1,1,1],'#778283',undefined,'screen');
  const reverse=new THREE.Quaternion().setFromAxisAngle(UP,Math.PI);
  t.primitive(j,PHONE_BACK,[0,0,-.00527],[1,1,1],l.id%2?'#535951':'#504d50',reverse,'rubber');
  t.box(j,[.017,.046,-.0066],[.019,.033,.0038],'#343b39','rubber');
  for(const y of [.040,.052]){
    t.oval(j,[.017,y,-.0082],[.0062,.0062,.0022],'#545c60',true,'hardware');
    t.oval(j,[.017,y,-.0100],[.0044,.0044,.0013],'#27373b',true,'glass');
  }
  t.box(j,[.0341,.020,0],[.0019,.016,.0033],'#525651','hardware');
  t.box(j,[0,.0653,.0057],[.011,.0015,.0007],'#292d2c','rubber');
  // 手掌托住背面外缘，拇指越过近侧边框，留下中间显示区可读。
  // 从袖口内侧连续收束到指根，手腕弯起时仍与握机的手掌共用同一条轮廓。
  t.form(j,[
    [-.079,.021,.015,-.047,-.010],[-.066,.022,.014,-.045,-.013],
    [-.045,.023,.013,-.042,-.015],[-.028,.022,.012,-.040,-.015],
    [-.012,.019,.010,-.040,-.013],[.001,.011,.008,-.043,-.011],[.006,.005,.005,-.044,-.010],
  ],l.skin,12,'skin');
  for(let i=0;i<4;i++){
    const y=.004-.0125*i,tip=-.014-.0026*i,r=.0062-.00044*i;
    const base:Point=[-.045,y-.010,-.009],bend:Point=[-.035,y-.002,-.0155],pad:Point=[tip,y+.001-.001*i,-.0118];
    t.line(j,base,bend,r*1.13,l.skin);t.primitive(j,FINGER_PAD,bend,[r*1.10,r*1.06,r],l.skin);
    t.line(j,bend,pad,r,l.skin);t.primitive(j,FINGER_PAD,pad,[r*1.24,r*.95,r*.91],l.skin);
  }
  t.line(j,[-.050,-.034,-.006],[-.038,-.024,.0057],.0079,l.skin);
  t.primitive(j,FINGER_PAD,[-.038,-.024,.0057],[.0080,.0073,.0072],l.skin);
  t.line(j,[-.038,-.024,.0057],[-.022,-.015,.0083],.0065,l.skin);
  t.primitive(j,FINGER_PAD,[-.0195,-.0137,.0085],[.0070,.0064,.0049],l.skin);
}
/** 纸袋由开放袋口、折入的侧褶、哑光印签和两根棉绳组成，袋身自然偏离大腿。 */
function shoppingBag(t:Tailor,l:Look):void{
  const cx=.031,h=.103,d=.049,top=-.138,bottom=-.349,j=R_PROP;
  const paper=['#ab8060','#818f87','#a48c6c'][l.id%3],inside='#756456',cord='#9a896f';
  /** 各片沿边折叠，顶部不封盖。 */
  function face(a:Point,b:Point,c:Point,e:Point,shade:string):void{
    t.tri(j,a,b,c,shade,'paper');t.tri(j,a,c,e,shade,'paper');
  }
  for(const sign of [-1,1]){
    const z=sign*d;
    const a:Point=[cx-h,bottom,z*.91],b:Point=[cx+h,bottom,z*.91],c:Point=[cx+h,top,z],e:Point=[cx-h,top,z];
    if(sign>0)face(a,b,c,e,paper);else face(b,a,e,c,paper);
    // 折回的深色内壁在袋口可见；印章只印在外侧纸面。
    face([cx-h+.002,top-.052,z-sign*.004],[cx+h-.002,top-.052,z-sign*.004],
      [cx+h,top,z-sign*.002],[cx-h,top,z-sign*.002],inside);
    t.box(j,[cx,top+.0004,z],[h*2,.0033,.003],paper,'paper');
    for(const end of [-1,1]){
      const a:Point=[cx+end*.058,top-.009,z+sign*.001],b:Point=[end*.028,-.056,sign*.017],c:Point=[end*.015,-.037,sign*.0065];
      t.line(j,a,b,.0037,cord,'cotton');t.line(j,b,c,.0037,cord,'cotton');
      t.oval(j,a,[.006,.005,.0019],'#7b6958',true,'paper');
    }
    t.line(j,[-.015,-.037,sign*.0065],[.015,-.037,sign*.0065],.0037,cord,'cotton');
  }
  for(const sign of [-1,1]){
    const x=cx+sign*h;
    const creaseTop:Point=[x-sign*.020,top-.008,0],creaseBase:Point=[x-sign*.008,bottom+.035,0];
    for(const s of [-1,1]){
      face([x,bottom,s*d*.91],[x,top,s*d],creaseTop,creaseBase,paper);
      t.tri(j,[x,bottom,s*d*.91],creaseBase,[x-sign*.003,bottom,0],paper,'paper');
    }
  }
  t.box(j,[cx,bottom+.004,0],[h*1.94,.006,d*1.8],inside,'paper');
  t.box(j,[cx-.023,top-.086,d+.0012],[.049,.018,.0015],'#b5a68a','paper');
}
/** 手机以手腕为接触点，屏幕朝向简化头像的视线锚点，阅读方向由颈部姿态表现。 */
function readingPose(ms:THREE.Matrix4[],look:number,gesture:number):void{
  const eye=new THREE.Vector3(0,.111,.081).applyMatrix4(ms[HEAD]);
  const grip=new THREE.Vector3(0,-.023,.006).applyMatrix4(ms[R_HAND]);
  const roll=new THREE.Matrix4().makeRotationZ(-.095+.041*gesture);
  const orient=new THREE.Matrix4().lookAt(eye,grip,UP).multiply(roll);
  const centre=grip.clone().sub(PHONE_GRIP.clone().applyMatrix4(orient));
  const local=centre.clone().applyMatrix4(ms[TORSO].clone().invert()).sub(new THREE.Vector3(0,.477,0));
  const headYaw=.88*Math.atan2(local.x,local.z)+.043*look;
  // 视线锚点位于颈前上方，手机略低于头部朝向。
  const headPitch=readingNeckPitch(local);
  ms[HEAD]=ms[TORSO].clone().multiply(transform(0,.477,0,headPitch,headYaw,-.026+.012*gesture));
  eye.set(0,.111,.081).applyMatrix4(ms[HEAD]);
  orient.lookAt(eye,centre,UP).multiply(roll);
  centre.copy(grip).sub(PHONE_GRIP.clone().applyMatrix4(orient));
  ms[R_PROP]=orient.setPosition(centre);
}
/** 约束低头阅读时的颈部俯仰范围。 */
function readingNeckPitch(local:THREE.Vector3):number{
  const radial=Math.hypot(local.x,local.z);
  return THREE.MathUtils.clamp(Math.asin(Math.min(.98,.111/local.length()))-Math.atan2(local.y,radial)-.095,.21,.66);
}

/** 膝前布料被拉挺，膝后提起两条斜褶；鞋筒上方保留偏向外踝的松量。 */
function trouserLeg(t:Tailor,l:Look,side:number,thigh:number,shin:number):void{
  const wide=l.cut===0||l.cut===3||l.cut===6,slack=wide?.006:.001;
  const upper:Ring[]=[
    [-THIGH-.018,.049,.054,0,.003,.85],[-.348,.057,.062,0,.006,.97],
    [-.327,.059,.064,0,.005,1.03],[-.304,.061,.063,0,.001,.97],
    [-.245,.064+slack,.071,0,-.002,1.04],[-.102,.075+slack,.078,0,-.005,1.06],
    [.025,.070,.073,0,-.003,.91],
  ];
  const upperFirst=t.pos.length/3,upperIndex=t.indices.length;
  t.sewn(thigh,upper,l.pants,10,(r,sn,cs,bend)=>{
    const lower=[.18,1,.91,.47,.15,0,0][r],rear=Math.max(0,-cs);
    const diagonal=(side*sn*.012+.006*cs)*lower;
    const pinch=lower*rear*[0,-.0050,.0075,-.0060,.002,0,0][r]*(.37+bend);
    return [diagonal*(.63+.37*bend),pinch,1+lower*(.055*Math.max(0,cs)-.07*rear)];
  },[thigh,shin]);
  if(t.coatHem){
    const edges:number[]=[];
    // 只保留可接触短外套的四圈大腿布片，下方裤膝无须参与试衣。
    const firstEdge=upperFirst+3*11,seen=new Set<number>();
    for(let i=upperIndex;i<t.indices.length;i+=3)for(let k=0;k<3;k++){
      const a=t.indices[i+k],b=t.indices[i+(k+1)%3];
      if(a<firstEdge||b<firstEdge)continue;
      const key=Math.min(a,b)*128+Math.abs(a-b);
      if(!seen.has(key)){seen.add(key);edges.push(a,b);}
    }
    t.hipPanels.push({first:firstEdge,end:t.pos.length/3,edges});
  }
  const lower:Ring[]=[
    [-SHIN+.002,.047+slack,.047,0,-.004,.76],[-.335,.054+slack,.058,0,.002,.96],
    [-.319,.050+slack,.054,0,-.001,.86],[-.293,.057+slack,.060,0,.003,1.075],
    [-.268,.053+slack,.057,0,-.003,.95],[-.207,.051+slack,.055,0,-.006,1.01],
    [-.128,.059+slack,.064,0,-.009,1.035],[-.077,.058,.063,0,-.008,.96],
    [-.052,.060,.064,0,-.005,1.04],[-.031,.056,.059,0,-.002,.93],
    [-.013,.055,.062,0,.003,1.02],[.017,.050,.058,0,.002,.94],
  ];
  t.sewn(shin,lower,l.pants,10,(r,sn,cs,bend)=>{
    const cuff=[0,.58,1,.92,.66,.17,0,0,0,0,0,0][r],knee=[0,0,0,0,0,0,.12,.74,1,.96,.63,.16][r];
    const outer=.52+.48*side*sn,back=Math.max(0,-cs),front=Math.max(0,cs);
    const diagonal=cuff*(side*sn*.0115+cs*.009)+knee*(side*sn*.009+cs*.005);
    const pile=cuff*outer*[0,.006,-.004,.006,-.003,0,0,0,0,0,0,0][r];
    const crook=knee*(.36+bend)*back*[0,0,0,0,0,0,0,-.002,.008,-.007,.004,0][r];
    return [diagonal+knee*bend*.005*back,pile+crook+knee*bend*.005*front,
      1+.042*front-.062*knee*back-.042*cuff*(1-outer)];
  },[thigh,shin]);
}
/** 袖山一整片顺到肩头，绗缝在外侧转低；弯肘时袖内挤出的布量由同一组形态键带动。 */
function coatSleeve(t:Tailor,l:Look,s:number,arm:number,elbow:number):void{
  const down=l.cut===1||l.cut===5,loft=down?.006:0;
  const upper:Ring[]=[
    [-ARM-.011,.040,.046,0,.001,.89],[-.214,.049+loft,.054+loft,0,.004,.98],
    [-.190,.054+loft,.058+loft,0,.002,1.03],[-.169,.050+loft,.055+loft,0,-.001,.92],
    [-.135,.057+loft,.064+loft,0,-.002,1.04],[-.096,.060+loft,.068+loft,0,-.003,1.045],
    [-.075,.057+loft,.064+loft,0,-.003,.95],[-.049,.063+loft,.071+loft,0,-.003,1.02],
    [-.012,.062,.066,0,-.004],[.022,.050,.054,0,-.003],[.042,.027,.031,0,-.002,.90],
  ];
  t.sewn(arm,upper,l.coat,12,(r,sn,cs,bend)=>{
    const near=[.13,1,.87,.64,.14,0,0,0,0,0,0][r],front=Math.max(0,cs);
    const seam=(r>0&&r<8?1:0)*(.005*cs-.007*s*sn);
    const pinch=front*near*(.32+bend)*[0,-.0055,.006,-.005,.003,0,0,0,0,0,0][r];
    return [seam+bend*near*front*.004,pinch,1-.053*near*front];
  },[arm,elbow]);
  const fore:Ring[]=[
    [-FOREARM+.014,.030,.032,0,.001,.78],[-.173,.037,.038,0,.0005,.97],
    [-.150,.044+loft*.5,.047+loft*.5,0,.001,1.02],[-.132,.043,.045,0,.002,.96],
    [-.094,.049+loft*.5,.054,0,.001,1.035],[-.071,.046+loft*.5,.049,0,.002,.93],
    [-.050,.051+loft*.5,.057,0,.003,1.045],[-.032,.047,.051,0,.001,.89],
    [-.014,.052,.057,0,-.002,1.035],[.018,.041,.047,0,.002,.94],
  ];
  t.sewn(elbow,fore,l.coat,12,(r,sn,cs,bend)=>{
    const near=[0,0,0,.06,.34,.74,.96,1,.83,.12][r],front=Math.max(0,cs),outside=.5+.5*s*sn;
    const bias=near*(.009*s*sn+.005*cs);
    const crease=near*(.28+bend)*(.14+.86*front)*[0,0,0,0,.004,-.004,.007,-.008,.005,0][r];
    return [bias+bend*near*front*.006,crease,1+outside*.027-near*front*.075];
  },[arm,elbow]);
}

/** 裤管的膝部、脚踝、鞋面和鞋底分开运动；袖口、手腕和手拎物亦分开。 */
function limbsAndProps(t: Tailor, l: Look): void {
  const puffer = l.cut === 1 || l.cut === 5;
  for (const s of [-1, 1]) {
    const thigh = s < 0 ? L_THIGH : R_THIGH,
      shin = s < 0 ? L_SHIN : R_SHIN,
      foot = s < 0 ? L_FOOT : R_FOOT;
    const arm = s < 0 ? L_ARM : R_ARM,
      elbow = s < 0 ? L_ELBOW : R_ELBOW,
      hand = s < 0 ? L_HAND : R_HAND;
    trouserLeg(t,l,s,thigh,shin);
    t.form(
      foot,
      [
        [-0.073, 0.055, 0.098, 0, 0.032, 0.76],
        [-0.055, 0.06, 0.107, 0, 0.034],
        [-0.037, 0.06, 0.108, 0, 0.031],
      ],
      l.id % 4 === 0 ? '#a49c85' : '#45403b',
      12,'rubber',
    );
    t.form(
      foot,
      [
        [-0.042, 0.058, 0.105, 0, 0.031, 0.85],
        [-0.021, 0.059, 0.101, 0, 0.031],
        [0.006, 0.053, 0.085, 0, 0.01],
        [0.025, 0.049, 0.049, 0, -0.003],
        [0.071, 0.048, 0.047, 0, -0.004],
      ],
      l.shoes,
      12,
    );
    t.line(foot, [-0.027, 0.005, 0.068], [0.028, 0.003, 0.068], 0.0045, '#9a8e76');
    coatSleeve(t,l,s,arm,elbow);
    t.form(
      elbow,
      [
        [-FOREARM + 0.001, 0.036, 0.037, 0, 0, 0.79],
        [-FOREARM + 0.03, 0.041, 0.042, 0, 0],
      ],
      puffer ? l.trim : l.coat,
      10,
    );
    if(l.task==='phone'&&s>0)continue;
    t.oval(hand, [0, -0.031, 0.002], [0.032, 0.05, 0.025], l.task === 'child' ? l.trim : l.skin, true);
    t.oval(hand, [-s * 0.023, -0.023, 0.016], [0.014, 0.026, 0.014], l.task === 'child' ? l.trim : l.skin, true);
  }
  if(l.task==='shop')shoppingBag(t,l);
  if (l.task === 'cup' || l.task === 'vendor') {
    t.form(
      R_PROP,
      [
        [-0.052, 0.025, 0.025, 0, 0, 0.78],
        [-0.036, 0.03, 0.03, 0, 0],
        [0.044, 0.038, 0.038, 0, 0],
      ],
      '#d3ad81',
      10,'paper',
    );
    t.form(
      R_PROP,
      [
        [0.044, 0.041, 0.041],
        [0.056, 0.039, 0.039],
      ],
      '#e3d9be',
      10,'nylon',
    );
    if (l.task === 'vendor') t.box(L_PROP, [0, -0.046, 0.041], [0.144, 0.043, 0.112], '#b39164');
  }
  if(l.task==='phone')handset(t,l);
  if (l.task === 'camera') {
    t.box(R_PROP, [-0.035, 0.013, 0.018], [0.16, 0.086, 0.053], '#403c38','rubber');
    t.box(R_PROP, [-0.056, 0.062, 0.02], [0.052, 0.018, 0.026], '#625c51','hardware');
    t.oval(R_PROP, [-0.037, 0.013, 0.052], [0.035, 0.035, 0.021], '#37494a', true,'hardware');
    t.oval(R_PROP, [-0.037, 0.013, 0.068], [0.025, 0.025, 0.014], '#506b73', true,'glass');
    t.line(TORSO, [-0.041, 0.462, 0.066], [-0.081, 0.342, 0.105], 0.0045, '#655745','leather');
  }
  if (l.task === 'umbrella') {
    t.line(R_PROP, [0, -0.11, 0], [0, 0.68, 0], 0.0075, '#888982','hardware');
    t.line(R_PROP, [0, -0.11, 0], [0.03, -0.121, 0], 0.009, '#655440','leather');
    const n = 12,
      r = 0.386,
      y = 0.701;
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n,
        b = (TAU * (i + 1)) / n,
        c = (a + b) * 0.5;
      /** 极坐标定位伞布和伞骨的接缝。 */
      const edge = (q: number, rad: number, h: number): Point => [Math.cos(q) * rad, h, Math.sin(q) * rad];
      const aa = edge(a, r, y - 0.103),
        bb = edge(b, r, y - 0.103),
        cc = edge(c, r * 0.965, y - 0.134);
      const ma = edge(a, r * 0.56, y - 0.023),
        mb = edge(b, r * 0.56, y - 0.023);
      const col = i % 3 === 0 ? l.trim : l.coat;
      t.tri(R_PROP, [0, y + 0.038, 0], mb, ma, col,'canopy');
      t.tri(R_PROP, ma, mb, cc, col,'canopy');
      t.tri(R_PROP, ma, cc, aa, col,'canopy');
      t.tri(R_PROP, mb, bb, cc, col,'canopy');
      t.line(R_PROP, [0, y + 0.029, 0], ma, 0.003, '#726f65','hardware');
      t.line(R_PROP, ma, aa, 0.003, '#726f65','hardware');
    }
    t.oval(R_PROP, [0, 0.753, 0], [0.014, 0.021, 0.014], '#645c51', true,'hardware');
  }
}

/** 用欧拉角指定单个刚性骨段的矩阵。 */
function transform(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  m.setPosition(x, y, z);
  return m;
}

/** 站立、步行和互动动作均以同一套骨架求解，再采样成可由 GPU 实例混合的形态键。 */
function pose(l: Look, phase: number, walk: number, gesture = 0, look = 0): THREE.Matrix4[] {
  const ms: Array<THREE.Matrix4> = Array.from({ length: JOINTS }, () => new THREE.Matrix4());
  const wave = Math.sin(phase * TAU),
    twist = walk * 0.058 * wave;
  const bob = walk * (-0.018 - 0.028 * Math.cos(phase * TAU * 2)) + 0.004 * gesture;
  const pelvisY = 0.759 + bob,
    frontLean = l.task === 'senior' ? 0.075 : 0.027;
  ms[TORSO] = transform(0.009 * wave * walk, pelvisY, 0, frontLean, twist, 0.019 * wave * walk);
  const headTurn = l.task === 'talk' ? 0.1 : 0;
  const headTilt = l.task === 'phone' ? 0.245 : l.task === 'camera' ? 0.023 : 0;
  ms[HEAD] = ms[TORSO].clone().multiply(
    transform(
      0,
      0.477,
      0,
      headTilt + gesture * 0.025,
      headTurn - 0.62 * twist + look * 0.51,
      (l.task === 'talk' ? 0.047 : 0) + gesture * 0.023,
    ),
  );
  for (const s of [-1, 1]) {
    const thigh = s < 0 ? L_THIGH : R_THIGH,
      shin = s < 0 ? L_SHIN : R_SHIN,
      foot = s < 0 ? L_FOOT : R_FOOT;
    const ua = s < 0 ? L_ARM : R_ARM,
      la = s < 0 ? L_ELBOW : R_ELBOW,
      hand = s < 0 ? L_HAND : R_HAND,
      prop = s < 0 ? L_PROP : R_PROP;
    const p = wrap(phase + (s < 0 ? 0 : 0.5), 1),
      stance = 0.56,
      extent = (modelStride(l.task) * stance) / 2;
    let z = extent - modelStride(l.task) * p,
      lift = 0,
      roll = 0;
    if (p >= stance) {
      const g = (p - stance) / (1 - stance);
      z = -extent + 2 * extent * smooth(g) - modelStride(l.task) * (1 - stance) * g * (1 - g) * (1 - 2 * g);
      lift = 0.081 * Math.pow(Math.sin(g * Math.PI), 1.12);
      roll = 0.109 * Math.sin(g * TAU);
    }
    const ankleY = 0.074 + lift * walk,
      ankleZ = z * walk + (1 - walk) * s * 0.021;
    const vertical = pelvisY - ankleY;
    const reach = Math.min(THIGH + SHIN - 0.0002, Math.hypot(vertical, ankleZ));
    const thighAngle =
      Math.atan2(ankleZ, vertical) +
      Math.acos(THREE.MathUtils.clamp((THIGH * THIGH + reach * reach - SHIN * SHIN) / (2 * THIGH * reach), -1, 1));
    const kneeAngle =
      Math.PI -
      Math.acos(THREE.MathUtils.clamp((THIGH * THIGH + SHIN * SHIN - reach * reach) / (2 * THIGH * SHIN), -1, 1));
    ms[thigh] = transform(s * 0.076, pelvisY, 0, -thighAngle);
    ms[shin] = ms[thigh].clone().multiply(transform(0, -THIGH, 0, kneeAngle));
    ms[foot] = transform(s * 0.076, ankleY, ankleZ, roll * walk, s * 0.047);
    let upper = 0.045 - s * 0.39 * Math.cos((phase - 0.025) * TAU) * walk,
      elbow = -0.32 - 0.055 * (1 + s * wave) * walk,
      spread = s * 0.073;
    const left = s < 0;
    if (l.task === 'shop' && !left) {
      upper *= 0.3;
      elbow = -0.16;
      spread = 0.118;
    }
    if ((l.task === 'cup' || l.task === 'vendor') && !left) {
      upper = -0.35 - 0.025 * gesture;
      elbow = -1.12 - 0.1 * gesture;
      spread = -0.05;
    }
    if (l.task === 'vendor' && left) {
      upper = -0.24 - 0.18 * gesture;
      elbow = -0.77 - 0.22 * gesture;
    }
    if (l.task === 'phone' && !left) {
      upper = -.58-.055*gesture;
      elbow = -1.64-.055*gesture;
      spread = -.155;
    }
    if (l.task === 'camera') {
      upper = -1.2 - 0.14 * gesture + (left ? 0.04 : 0);
      elbow = -1.49 - 0.11 * gesture;
      spread = -s * 0.37;
    }
    if (l.task === 'umbrella' && !left) {
      upper = -0.63;
      elbow = -1.42;
      spread = 0.075;
    }
    if (l.task === 'talk' && !left) {
      upper = -0.26 - 0.34 * gesture;
      elbow = -0.66 - 0.38 * gesture;
      spread = 0.16 + 0.18 * gesture;
    }
    if (l.task === 'child') {
      upper -= 0.12;
      elbow -= 0.13;
    }
    ms[ua] = ms[TORSO].clone().multiply(transform(s * 0.151, 0.397, 0, upper, 0, spread));
    ms[la] = ms[ua].clone().multiply(transform(0, -ARM, 0, elbow, 0, -s * 0.04));
    ms[hand] = ms[la].clone().multiply(transform(0, -FOREARM, 0, -0.05));
    const wrist = new THREE.Vector3(0, -0.033, 0.012).applyMatrix4(ms[hand]);
    ms[prop] = transform(
      wrist.x,
      wrist.y,
      wrist.z,
      l.task === 'shop' ? 0.06 * s * wave * walk : 0,
      0,
      l.task === 'shop' ? 0.035 * wave * walk : 0,
    );
  }
  if(l.task==='phone')readingPose(ms,look,gesture);
  return ms;
}

/** 在骨骼形态烘焙时试合短外套，以两条实际裤管的截面撑开侧摆。 */
function drapeHipPanels(t:Tailor,torso:THREE.Matrix4,p:Float32Array,n:Float32Array):void{
  const hem=t.coatHem;if(!hem)return;
  const {rings,sides,first}=hem,cols=sides+1;
  const toBody=torso.clone().invert(),v=new THREE.Vector3(),points:THREE.Vector3[]=[];
  for(const panel of t.hipPanels)for(let i=panel.first;i<panel.end;i++)
    points[i]=new THREE.Vector3().fromArray(p,3*i).applyMatrix4(toBody);
  for(let row=0;row<3;row++){
    const [y,rx,rz,ox=0,oz=0]=rings[row],prev=rings[Math.max(0,row-1)][0],next=rings[row+1][0];
    const lo=(prev+y)*.5-.009,hi=(y+next)*.5+.009,section:THREE.Vector3[]=[];
    for(const panel of t.hipPanels){
      for(let i=panel.first;i<panel.end;i++)if(points[i].y>=lo&&points[i].y<=hi)section.push(points[i]);
      for(let j=0;j<panel.edges.length;j+=2){
        const a=points[panel.edges[j]],b=points[panel.edges[j+1]];
        for(const plane of [lo,hi])if((a.y-plane)*(b.y-plane)<0)
          section.push(a.clone().lerp(b,(plane-a.y)/(b.y-a.y)));
      }
    }
    // 各片只在该面受裤腿挤压时张开。邻接的两片共享缝边，并给足步间插值的松量。
    const faces=Array.from({length:sides},(_,j)=>{
      const angle=TAU*((j+.5)/sides-.5),nx=Math.sin(angle)/rx,nz=Math.cos(angle)/rz;
      let support=0;
      for(const q of section)support=Math.max(support,nx*(q.x-ox)+nz*(q.z-oz));
      return Math.max(1,(support+.010*Math.hypot(nx,nz))/Math.cos(Math.PI/sides));
    });
    for(let j=0;j<=sides;j++){
      const i=3*(first+row*cols+j);
      const scale=Math.max(faces[j%sides],faces[(j+sides-1)%sides]);
      v.set(ox+(t.pos[i]-ox)*scale,y,oz+(t.pos[i+2]-oz)*scale).applyMatrix4(torso).toArray(p,i);
    }
  }
  const a=new THREE.Vector3(),b=new THREE.Vector3(),up=new THREE.Vector3();
  for(let row=0;row<4;row++)for(let j=0;j<=sides;j++){
    a.fromArray(p,3*(first+row*cols+(j+1)%sides));b.fromArray(p,3*(first+row*cols+(j+sides-1)%sides));a.sub(b);
    up.fromArray(p,3*(first+(row+1)*cols+j));b.fromArray(p,3*(first+Math.max(0,row-1)*cols+j));
    a.cross(up.sub(b)).normalize().toArray(n,3*(first+row*cols+j));
  }
}

/** 一套衣服仅保存一份几何与关键姿态，所有穿此原型的人共享。 */
function dress(l: Look): Dressed {
  const tailor = new Tailor(l);
  wardrobe(tailor, l);
  faceAndHair(tailor, l);
  limbsAndProps(tailor, l);
  const localPos = Float32Array.from(tailor.pos),
    localN = Float32Array.from(tailor.norm);
  const geometry = new THREE.BufferGeometry();
  const vp = new THREE.Vector3(),
    vn = new THREE.Vector3(),
    ns = new THREE.Matrix3();
  /** 把刚性骨段的变换分批应用到顶点及其法线。 */
  const bake = (matrices: THREE.Matrix4[]): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] => {
    const p=localPos.slice(),n=localN.slice();
    tailor.compressCloth(matrices,p,n);
    for (const { joint, start, end } of tailor.runs) {
      const m = matrices[joint];
      ns.getNormalMatrix(m);
      for (let j = start * 3; j < end * 3; j += 3) {
        vp.fromArray(p, j).applyMatrix4(m);
        if (l.task === 'child') {
          // 幼儿的腿短，头部相对躯干更宽大；不改变与路面的接触高度。
          vp.y -= Math.min(0.1125, Math.max(0, vp.y * 0.15));
          if (joint === HEAD) {
            vp.x *= 1.2;
            vp.z *= 1.2;
            vp.y = 1.125 + (vp.y - 1.125) * 1.18;
          }
        }
        vp.toArray(p, j);
        vn.fromArray(n, j).applyNormalMatrix(ns).toArray(n, j);
      }
    }
    drapeHipPanels(tailor,matrices[TORSO],p,n);
    return [p, n];
  };
  const [base, normals] = bake(pose(l, 0, 0));
  geometry.setAttribute('position', new THREE.BufferAttribute(base, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Uint8BufferAttribute(tailor.rgb, 3, true));
  geometry.setIndex(tailor.indices);
  if(tailor.phoneScreenVertex!==undefined)geometry.userData.phoneDisplay={center:tailor.phoneScreenVertex,width:.059,height:.124};
  geometry.setAttribute('uv',new THREE.Uint16BufferAttribute(tailor.uv,2,true));
  geometry.morphTargetsRelative = true;
  const morphs: THREE.BufferAttribute[] = [],
    mn: THREE.BufferAttribute[] = [];
  const poses = [
    ...Array.from({ length: GAIT_FRAMES }, (_, i) => pose(l, i / GAIT_FRAMES, 1)),
    pose(l, 0, 0, 1),
    pose(l, 0, 0, 0, 1),
    pose(l, 0, 0, 0, -1),
  ];
  for (const [i, ms] of poses.entries()) {
    const [p, n] = bake(ms);
    for (let j = 0; j < p.length; j++) {
      p[j] -= base[j];
      n[j] -= normals[j];
    }
    const attr = new THREE.BufferAttribute(p, 3),
      normal = new THREE.BufferAttribute(n, 3);
    attr.name = i < GAIT_FRAMES ? '步态' + i : ['互动', '左顾', '右望'][i - GAIT_FRAMES];
    morphs.push(attr);
    mn.push(normal);
  }
  geometry.morphAttributes.position = morphs;
  geometry.morphAttributes.normal = mn;
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-0.57, -0.009, -0.46), new THREE.Vector3(0.64, 1.89, 0.58));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.91, 0.02), 1.24);
  // 以鞋底中心为支点补偿支撑足，裤管从膝至踝连续分配偏移。
  const blend = new Float32Array((base.length / 3) * 2);
  const zero = new THREE.Float32BufferAttribute(new Float32Array(base.length), 3);
  for (const side of [-1, 1]) {
    const thigh = side < 0 ? L_THIGH : R_THIGH,
      shin = side < 0 ? L_SHIN : R_SHIN,
      foot = side < 0 ? L_FOOT : R_FOOT;
    const arrays = Array.from({ length: 3 }, () => new Float32Array(base.length));
    for (const { joint, start, end } of tailor.runs) {
      if (joint !== thigh && joint !== shin && joint !== foot) continue;
      for (let i = start; i < end; i++) {
        const localY = localPos[3 * i + 1],
          w =
            joint === foot
              ? 1
              : joint === shin
                ? 0.25 + 0.75 * THREE.MathUtils.clamp(-localY / SHIN, 0, 1)
                : 0.25 * THREE.MathUtils.clamp(-localY / THIGH, 0, 1);
        blend[i * 2] = side * w;
        blend[i * 2 + 1] = joint === foot ? 1 : 0;
        for (let axis = 0; axis < 3; axis++) arrays[axis][i * 3 + axis] = w;
      }
    }
    for (const [axis, array] of arrays.entries()) {
      const channel = new THREE.BufferAttribute(array, 3);
      channel.name = (side < 0 ? '左' : '右') + '脚接地' + 'XYZ'[axis];
      morphs.push(channel);
      mn.push(zero);
    }
  }
  const material=actorMaterial();
  const soles: THREE.Vector3[][] = [];
  for (const foot of [L_FOOT, R_FOOT]) {
    const ids: number[] = [];
    for (const run of tailor.runs)
      if (run.joint === foot) for (let i = run.start; i < run.end; i++) if (base[i * 3 + 1] < 0.005&&!tailor.seamCopies.has(i)) ids.push(i);
    soles.push(
      [geometry.getAttribute('position'), ...morphs.slice(0, GAIT_FRAMES)].map((attr) => {
        const center = new THREE.Vector3(),
          point = new THREE.Vector3();
        for (const id of ids) center.add(point.fromBufferAttribute(attr, id));
        return center.divideScalar(Math.max(1, ids.length));
      }),
    );
  }
  // 用正弦项和余弦项精确旋转鞋底，弯道支撑时鞋尖、鞋跟和重心同时留在原处。
  for (const [side, foot] of [L_FOOT, R_FOOT].entries()) {
    const center = soles[side][0],
      pSin = new Float32Array(base.length),
      pCos = new Float32Array(base.length);
    const nSin = new Float32Array(base.length),
      nCos = new Float32Array(base.length);
    for (const run of tailor.runs)
      if (run.joint === foot)
        for (let index = run.start; index < run.end; index++) {
          const i = index * 3,
            x = base[i] - center.x,
            z = base[i + 2] - center.z;
          pSin[i] = z;
          pSin[i + 2] = -x;
          pCos[i] = x;
          pCos[i + 2] = z;
          nSin[i] = normals[i + 2];
          nSin[i + 2] = -normals[i];
          nCos[i] = normals[i];
          nCos[i + 2] = normals[i + 2];
        }
    for (const [p, n, label] of [
      [pSin, nSin, '横摆'],
      [pCos, nCos, '转轴'],
    ] as const) {
      const channel = new THREE.BufferAttribute(p, 3);
      channel.name = (side === 0 ? '左' : '右') + '鞋朝向' + label;
      morphs.push(channel);
      mn.push(new THREE.BufferAttribute(n, 3));
    }
  }
  return { look: l, geometry, material, soles, footBlend: new THREE.BufferAttribute(blend, 2), actors: [] };
}

/** 实时只上传步态和表情的形态纹理；鞋底的刚性位移与旋转由实例数据直接求值。 */
function liveBatch(group: Dressed): THREE.InstancedMesh {
  const original = group.geometry,
    geometry = new THREE.BufferGeometry();
  for (const name of ['position', 'color', 'normal','uv']) geometry.setAttribute(name, original.getAttribute(name));
  geometry.setIndex(original.index);
  geometry.setAttribute('footBlend', group.footBlend);
  geometry.morphTargetsRelative = true;
  for (const key of ['position', 'normal'] as const)
    geometry.morphAttributes[key] = original.morphAttributes[key]!.slice(0, GAIT_FRAMES + 3);
  geometry.boundingBox = original.boundingBox;
  geometry.boundingSphere = original.boundingSphere;
  /** 颜色、方向光阴影和点光阴影采用同一套鞋底变换。 */
  function contactMaterial<M extends THREE.Material>(material: M): M {
    material.onBeforeCompile = (shader) => {
      if(material instanceof THREE.MeshPhysicalMaterial){
        // 多盏站内灯同时位于背面时，零入射乘无穷可令 HDR 高光溢出。光照半球以外没有直接镜面贡献。
        const lighting=THREE.ShaderChunk.lights_physical_pars_fragment
          .replace('float v = 0.5 / ( gv + gl );','if(dotNL <= 0.0 || dotNV <= 0.0)return 0.0; float v = 0.5 / max(gv + gl, 1e-7);')
          .replace('float w2 = a2 / v2;','float w2 = a2 / max(v2, 1e-12);');
        shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',lighting);
      }
      // 裁片 UV 的长宽各异。三维法线贴图可使用有尺度的导数基，GGX 各向异性要求单位正交基。
      shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_fragment>',`
        #ifdef USE_ANISOTROPY
          vec3 clothT=tbn[0]-normal*dot(normal,tbn[0]);
          if(dot(clothT,clothT)<1e-8)clothT=cross(tbn[1],normal);
          if(dot(clothT,clothT)<1e-8)clothT=cross(abs(normal.z)<0.90?vec3(0.,0.,1.):vec3(0.,1.,0.),normal);
          clothT=normalize(clothT);
          vec3 clothB=cross(normal,clothT);
          if(dot(clothB,tbn[1])<0.0)clothB=-clothB;
          tbn=mat3(clothT,clothB,normal);
        #endif
        #include <lights_physical_fragment>
      `);
      shader.uniforms.soleLeft = { value: group.soles[0][0] };
      shader.uniforms.soleRight = { value: group.soles[1][0] };
      // 实例纹理的第一列为基础权重，后续列与导出网格的形态键顺序相同。
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <morphtarget_pars_vertex>',
          `#include <morphtarget_pars_vertex>
        attribute vec2 footBlend;
        uniform vec3 soleLeft;
        uniform vec3 soleRight;
        float supportWeight(int i){return texelFetch(morphTexture,ivec2(i,gl_InstanceID),0).r;}
      `,
        )
        .replace(
          '#include <morphtarget_vertex>',
          `#include <morphtarget_vertex>
        if(footBlend.x!=0.0){
          bool rightFoot=footBlend.x>0.0;
          int index=rightFoot?17:14;
          transformed+=abs(footBlend.x)*vec3(supportWeight(index),supportWeight(index+1),supportWeight(index+2));
          if(footBlend.y>.5){
            int spin=rightFoot?22:20;
            vec2 relative=position.xz-(rightFoot?soleRight.xz:soleLeft.xz);
            transformed.xz+=vec2(relative.y,-relative.x)*supportWeight(spin)+relative*supportWeight(spin+1);
          }
        }
      `,
        )
        .replace(
          '#include <morphnormal_vertex>',
          `#include <morphnormal_vertex>
        if(footBlend.y>.5){
          int spin=footBlend.x>0.0?22:20;
          objectNormal.xz+=vec2(normal.z,-normal.x)*supportWeight(spin)+normal.xz*supportWeight(spin+1);
        }
      `,
        );
    };
    return material;
  }
  const material=contactMaterial(group.material.clone());
  lightGlPedestrian(material);
  const batch=new THREE.InstancedMesh(geometry,material,group.actors.length);
  batch.customDepthMaterial = contactMaterial(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  batch.customDistanceMaterial = contactMaterial(new THREE.MeshDistanceMaterial());
  return batch;
}

type Floor = (x: number, z: number) => number;
type Stop = { index: number; wait: number; look: number };

/** 在拐角两侧倒圆，让脚步沿实际街道转身；在目的地之前渐慢、等候再出发。 */
function roundedRoute(nodes: PathNode[], floor: Floor, laps = 1): Route {
  const outline: Mark[] = [],
    stops: Stop[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[(i + nodes.length - 1) % nodes.length],
      b = nodes[i],
      c = nodes[(i + 1) % nodes.length];
    const ba = Math.hypot(a.x - b.x, a.z - b.z),
      bc = Math.hypot(c.x - b.x, c.z - b.z);
    const r = Math.min(0.4, ba * 0.43, bc * 0.43),
      entryX = b.x + ((a.x - b.x) * r) / ba,
      entryZ = b.z + ((a.z - b.z) * r) / ba;
    const exitX = b.x + ((c.x - b.x) * r) / bc,
      exitZ = b.z + ((c.z - b.z) * r) / bc;
    for (let j = 0; j <= 8; j++) {
      const u = j / 8,
        v = 1 - u;
      outline.push({
        x: v * v * entryX + 2 * u * v * b.x + u * u * exitX,
        z: v * v * entryZ + 2 * u * v * b.z + u * u * exitZ,
        d: 0,
      });
      if (j === 4 && b.stop) stops.push({ index: outline.length - 1, wait: b.stop, look: b.look ?? 0 });
    }
  }
  // 以一个真实停靠点作为循环接缝，减少导出动画在第 48 秒附近的速度误差。
  const origin = stops[0]?.index ?? 0,
    n = outline.length;
  const marks = [...outline.slice(origin), ...outline.slice(0, origin), { ...outline[origin] }];
  for (let i = 1; i < marks.length; i++)
    marks[i].d = marks[i - 1].d + Math.hypot(marks[i].x - marks[i - 1].x, marks[i].z - marks[i - 1].z);
  const length = marks.at(-1)!.d;
  const destinations = stops.map((stop) => marks[wrap(stop.index - origin, n)].d);
  return { marks, stops: destinations, length, laps, floor };
}

/** 按实距在折线查找位置，不同长度的路段保持相同的步速。 */
function locate(route: Route, d: number, target: THREE.Vector2): void {
  const m = route.marks,
    value = wrap(d, route.length);
  let lo = 0,
    hi = m.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (m[mid].d <= value) lo = mid;
    else hi = mid;
  }
  const a = m[lo],
    b = m[hi],
    f = (value - a.d) / (b.d - a.d || 1);
  target.set(THREE.MathUtils.lerp(a.x, b.x, f), THREE.MathUtils.lerp(a.z, b.z, f));
}

const PATH_POSITION = new THREE.Vector2(),
  PATH_BEFORE = new THREE.Vector2(),
  PATH_AFTER = new THREE.Vector2();

interface Footfall {
  x: number;
  y: number;
  z: number;
  heading: number;
}
interface WalkLeg {
  d: Float64Array;
  v: Float64Array;
  q: Float64Array;
  t: Float64Array;
  time: number;
  rest: number;
  end: number;
  steps: number;
  feet: Footfall[];
  lead: number;
  look: number;
}
interface WalkPlan {
  legs: WalkLeg[];
  period: number;
  cruise: number;
}
interface WalkSample extends Sample {
  step: number;
  amount: number;
  left: Footfall;
  right: Footfall;
}
/** 可重复使用的鞋底采样值。 */
const NEW_FOOT = (): Footfall => ({ x: 0, y: 0, z: 0, heading: 0 });
const PACE: Record<Task, number> = {
  commute: 1.36,
  shop: 1.08,
  cup: 1.02,
  phone: 1.04,
  talk: 1.09,
  umbrella: 1.07,
  senior: 0.86,
  child: 1.03,
  camera: 0.91,
  vendor: 0,
};
/** 各衣型的完整左右步幅，按演员实际体型继续缩放。 */
function modelStride(task: Task): number {
  return task === 'commute'
    ? 1.28
    : task === 'senior'
      ? 1.02
      : task === 'shop' || task === 'talk'
        ? 1.16
        : task === 'child'
          ? 1.15
          : 1.11;
}
/** 沿曲线估计当前行进方向。 */
function pathHeading(route: Route, d: number): number {
  const probe=.095*(route.bundScale??1);
  locate(route, d - probe, PATH_BEFORE);
  locate(route, d + probe, PATH_AFTER);
  return Math.atan2(PATH_AFTER.x - PATH_BEFORE.x, PATH_AFTER.y - PATH_BEFORE.y);
}
/** 有限角差用于跨过正负 π 时保持连续。 */
function angleGap(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}
/** 找到小于等于查询值的最后一个采样格。 */
function cell(values: Float64Array, value: number): number {
  let lo = 0,
    hi = values.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (values[mid] <= value) lo = mid;
    else hi = mid;
  }
  return lo;
}
/** 从弧长求每只脚踩下去的世界位置；楼梯读取实际踏面的高度。 */
function footprint(a: Actor, d: number, side: number): Footfall {
  const route = a.route!,
    position = PATH_POSITION,
    arc = d + a.spacing,
    heading = pathHeading(route, arc);
  locate(route, arc, position);
  const lateral = a.lateral + side * 0.076 * a.mesh.scale.x,
    x = position.x + Math.cos(heading) * lateral,
    z = position.y - Math.sin(heading) * lateral;
  const y =
    route.floor === stairFloor
      ? -6.03 + (3.54 / 31) * THREE.MathUtils.clamp(Math.ceil(((x + 17.55) / 8.3) * 31 - 1e-7), 0, 31)
      : route.floor(x, z);
  return { x, y, z, heading };
}
/** 选择橱窗、江边或站台的停留点；停靠之间有完整的连续旅程。 */
function destinations(route: Route, count: number): number[] {
  const stops: number[] = [];
  const first = route.stops[0] ?? route.length * 0.2;
  for (let i = 0; i < count; i++) {
    const base = first + (i * route.length) / count;
    let choice = base,
      best = Infinity;
    for (let j = -10; j <= 10; j++) {
      const d = base + j * Math.min(0.19, (route.length / count) * 0.025);
      const k = Math.abs(angleGap(pathHeading(route, d - 0.42), pathHeading(route, d + 0.42)));
      const merit = k * 2.2 + Math.abs(j) * 0.025;
      if (merit < best) {
        best = merit;
        choice = d;
      }
    }
    stops.push(wrap(choice, route.length));
  }
  return stops.sort((a, b) => a - b);
}
/** 给定净距、弯道与停靠点，先反推刹车速度，再正推起步速度并积分实际走时。 */
function makeLeg(route: Route, d0: number, d1: number, cruise: number, companionTrail: number): WalkLeg {
  const last = Math.ceil((d1 - d0) / 0.095),
    size = last + 1,
    ds = (d1 - d0) / last;
  const d = new Float64Array(size),
    v = new Float64Array(size),
    q = new Float64Array(size),
    t = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    d[i] = d0 + i * ds;
    let curvature = 0.01;
    // 两人同行时为大人和尾随的孩子都预留转弯时间。
    const offsets = companionTrail ? [0, companionTrail] : [0];
    for (const trail of offsets)
      for (const delta of [-0.072, 0, 0.072]) {
        const arc = d[i] + trail + delta;
        curvature = Math.max(
          curvature,
          Math.abs(angleGap(pathHeading(route, arc - 0.044), pathHeading(route, arc + 0.044))) / 0.088,
        );
      }
    v[i] = Math.min(cruise, Math.sqrt(1.1 / curvature), 1.87 / curvature);
  }
  v[0] = 0;
  v[last] = 0;
  for (let i = last - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * 1.3 * ds));
  for (let i = 1; i < size; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] * v[i - 1] + 2 * 1.08 * ds));
  for (let i = 1; i < size; i++) t[i] = t[i - 1] + (2 * ds) / (v[i] + v[i - 1]);
  return { d, v, q, t, time: t[last], rest: 0, end: 0, steps: 0, feet: [], lead: 0, look: 0 };
}
/** 为每个演员将加速、弯道限速和逗留排入 48 秒。速度由活动和身高决定。 */
function planWalk(a: Actor, dests: number[], groupSize: number, pace: number, companionTrail = 0): WalkPlan {
  const route = a.route!,
    period = CYCLE / route.laps;
  const legs = dests.map((d, i) =>
    makeLeg(route, d, i + 1 < dests.length ? dests[i + 1] : dests[0] + route.length, pace, companionTrail),
  );
  const walkTime = legs.reduce((sum, l) => sum + l.time, 0);
  const maxWait = (period / groupSize) * 0.64;
  const allowedWalking = Math.min(period - 0.65 * legs.length, Math.max(walkTime, period - maxWait * legs.length));
  const stretch = allowedWalking / walkTime,
    rest = (period - allowedWalking) / legs.length;
  let elapsed = 0;
  for (let index = 0; index < legs.length; index++) {
    const leg = legs[index],
      last = leg.t.length - 1;
    for (let j = 0; j <= last; j++) {
      leg.t[j] *= stretch;
      leg.v[j] /= stretch;
    }
    leg.time = leg.t[last];
    leg.rest = rest;
    leg.end = elapsed + leg.time + rest;
    elapsed = leg.end;
    leg.look = index % 2 ? -0.68 : 0.76;
    const nominal = route.floor === stairFloor ? 0.7 * a.scale : a.stride;
    for (let i = 1; i <= last; i++) {
      // 转身与起步时步距缩短，仍以可辨识的左右脚节奏换重心。
      const velocity = (leg.v[i] + leg.v[i - 1]) * 0.5,
        shorten = THREE.MathUtils.clamp(0.36 + (0.64 * velocity) / pace, 0.39, 1.05);
      leg.q[i] = leg.q[i - 1] + (2 * (leg.d[i] - leg.d[i - 1])) / (nominal * shorten);
    }
    const total = leg.q[last];
    leg.steps = Math.max(3, Math.round(total));
    leg.lead = (index + Math.round(a.phase * 7)) % 2 ? 1 : -1;
    for (let i = 1; i <= last; i++) leg.q[i] *= leg.steps / total;
    // 首步与收步的前后支撑面重合；途中支撑点留在地面，身体从其上方经过。
    for (let k = -1; k <= leg.steps; k++) {
      const target = k <= 0 ? 0 : k >= leg.steps - 1 ? leg.steps : k + 0.48;
      const j = cell(leg.q, target),
        fraction = (target - leg.q[j]) / (leg.q[j + 1] - leg.q[j]);
      const d = THREE.MathUtils.lerp(leg.d[j], leg.d[j + 1], fraction);
      leg.feet.push(footprint(a, d, k % 2 === 0 ? leg.lead : -leg.lead));
    }
  }
  return { legs, period, cruise: pace / stretch };
}
/** 将个人的整段步道与足迹一次性铺在外滩地块上。时间与步频沿用原步法，所有空间量同尺换算。 */
function placeBundWalk(a:Actor,anchorX:number,anchorZ:number):void{
  // 两座地标每世界单位约 13.55 米；基础演员身高约 1.50 单位，折合真人约 1.63 米。
  const unit=1.09/13.55,floor=.0064,source=a.route!,plan=a.plan!;
  const xs=source.marks.map(m=>m.x),zs=source.marks.map(m=>m.z);
  const midX=(Math.min(...xs)+Math.max(...xs))*.5,midZ=(Math.min(...zs)+Math.max(...zs))*.5;
  /** 以各自观景点为原点，两只脚和身体沿同一条实际堤岸曲线前进。 */
  const onBank=(x:number,z:number):[number,number]=>{
    const xx=anchorX+(x-midX)*unit;
    return [xx,planZ(xx,anchorZ+(z-midZ)*unit)];
  };
  a.route={...source,bundScale:unit,length:source.length*unit,floor:()=>floor,
    marks:source.marks.map(m=>{const [x,z]=onBank(m.x,m.z);return {x,z,d:m.d*unit};}),
    stops:source.stops.map(d=>d*unit)};
  a.scale*=unit;a.mesh.scale.multiplyScalar(unit);a.stride*=unit;a.spacing*=unit;a.lateral*=unit;
  plan.cruise*=unit;
  for(const leg of plan.legs){
    for(let i=0;i<leg.d.length;i++){leg.d[i]*=unit;leg.v[i]*=unit;}
    for(const f of leg.feet){
      const [x,z]=onBank(f.x,f.z),[aheadX,aheadZ]=onBank(f.x+.04*Math.sin(f.heading),f.z+.04*Math.cos(f.heading));
      f.heading=Math.atan2(aheadX-x,aheadZ-z);f.x=x;f.y=floor;f.z=z;
    }
  }
}
/** 从支撑点到落脚点做一条有抬脚高度的摆动弧，两端保留双脚着地的交接。 */
function swingFoot(out: Footfall, from: Footfall, to: Footfall, u: number, scale: number, unit:number): void {
  const f = THREE.MathUtils.clamp((u - 0.075) / 0.84, 0, 1),
    s = smooth(f);
  out.x = THREE.MathUtils.lerp(from.x, to.x, s);
  out.z = THREE.MathUtils.lerp(from.z, to.z, s);
  const travel = Math.hypot(to.x - from.x, to.z - from.z);
  out.y =
    THREE.MathUtils.lerp(from.y, to.y, s) +
    Math.sin(Math.PI * f) ** 1.3 * Math.min(0.105 * scale, travel * 0.105 + 0.012*unit);
  out.heading = from.heading + angleGap(from.heading, to.heading) * s;
}
/** 按实际时间读取步行位置、速度、支撑足与摆动足，停下后双脚并拢。 */
function sampleWalk(a: Actor, time: number, out: WalkSample): void {
  const plan = a.plan!,
    route = a.route!,
    local = wrap(time + a.offset, plan.period);
  const leg = plan.legs.find((l) => local < l.end) ?? plan.legs[plan.legs.length - 1],
    elapsed = local - (leg.end - leg.time - leg.rest);
  const t = THREE.MathUtils.clamp(elapsed, 0, leg.time),
    i = cell(leg.t, t),
    dt = t - leg.t[i],
    dtAll = leg.t[i + 1] - leg.t[i];
  const velocity = THREE.MathUtils.lerp(leg.v[i], leg.v[i + 1], dt / dtAll);
  const d = Math.min(leg.d[i + 1], leg.d[i] + 0.5 * (leg.v[i] + velocity) * dt);
  const q = THREE.MathUtils.lerp(leg.q[i], leg.q[i + 1], (d - leg.d[i]) / (leg.d[i + 1] - leg.d[i]));
  const k = Math.min(leg.steps - 1, Math.floor(q)),
    u = q - k,
    support = leg.feet[k + 1],
    left = k % 2 === 0 ? leg.lead === -1 : leg.lead === 1;
  Object.assign(left ? out.left : out.right, support);
  swingFoot(left ? out.right : out.left, leg.feet[k], leg.feet[k + 2], u, a.scale,route.bundScale??1);
  out.step = wrap((q + (leg.lead === -1 ? 0 : 1)) / 2, 1);
  out.amount = smooth(q / 0.8) * smooth((leg.steps - q) / 0.8) * (0.56 + 0.44 * Math.min(1, velocity / plan.cruise));
  const arc = d + a.spacing;
  out.heading = pathHeading(route, arc);
  locate(route, arc, PATH_POSITION);
  out.x = PATH_POSITION.x;
  out.z = PATH_POSITION.y;
  out.y = route.floor(out.x, out.z);
  out.distance = d;
  out.speed = velocity;
  const wait = elapsed - leg.time;
  out.glance = wait > 0 ? leg.look * smooth(wait / 0.78) * smooth((leg.rest - wait) / 0.88) : 0;
}

/** 生成两侧人流分开的窄步道，停步地点在橱窗一侧。 */
function promenade(
  left: number,
  right: number,
  near: number,
  far: number,
  floor: Floor,
  laps: number,
  pause = 0,
  look = 0,
): Route {
  const mid = left + (right - left) * 0.43;
  return roundedRoute(
    [
      { x: left, z: near },
      { x: mid, z: near, stop: pause, look },
      { x: right, z: near },
      { x: right, z: far },
      { x: left, z: far },
    ],
    floor,
    laps,
  );
}

/** 远岸的双向步道在路灯前向店铺侧绕，步道边缘仍完全落在岸堤内。 */
function backStreet(left: number, right: number, pause: number): Route {
  const nodes: PathNode[] = [{ x: left, z: -12.47 }];
  for (let i = 0; i < 10; i++) {
    const x = -19.6 + i * 4.88;
    if (x < left + 0.74 || x > right - 0.74) continue;
    nodes.push({ x: x - 0.73, z: -12.47 }, { x, z: -11.84 }, { x: x + 0.73, z: -12.47 });
  }
  nodes.push(
    { x: right, z: -12.48 },
    { x: right, z: -12.96 },
    { x: (right + left) / 2, z: -12.96, stop: pause, look: -0.7 },
    { x: left, z: -12.96 },
  );
  return roundedRoute(nodes, GROUND);
}

/** 一位乘客在 A 站下车，走过站台后于 B 站从同一组车门上车，再随列车返回 A 站。 */
function boardingPassenger(t: number, s: Sample): void {
  const startX = -6.75,
    endX = 2.85,
    inside = 7.96,
    outside = 9.69;
  // 台面和车厢地板略有高度差，只在通过门槛时过渡。
  s.x = startX;
  s.z = inside;
  s.heading = 0;
  s.speed = 0;
  s.distance = 0;
  s.glance = 0;
  /** 匀速行走，起步和收步各用半秒缓冲。 */
  function travel(now: number, begin: number, end: number, length: number): [number, number] {
    const u = THREE.MathUtils.clamp((now - begin) / (end - begin), 0, 1),
      r = 0.56 / (end - begin);
    if (u < r) return [(length * u * u) / (2 * r * (1 - r)), (length * u) / (r * (1 - r) * (end - begin))];
    if (u > 1 - r)
      return [
        length * (1 - ((1 - u) * (1 - u)) / (2 * r * (1 - r))),
        (length * (1 - u)) / (r * (1 - r) * (end - begin)),
      ];
    return [(length * (u - r / 2)) / (1 - r), length / ((1 - r) * (end - begin))];
  }
  if (t < 4.65) {
    const [d, v] = travel(t, 0.89, 4.65, outside - inside);
    s.z += d;
    s.speed = v;
    s.distance = d;
  } else if (t < 20.85) {
    const [d, v] = travel(t, 5.48, 13.93, endX - startX);
    s.x += d;
    s.z = outside;
    s.distance = outside - inside + d;
    s.speed = v;
    s.heading = Math.PI * 0.5 * (smooth((t - 4.65) / 0.83) + smooth((t - 19.62) / 1.23));
  } else if (t < 26.27) {
    const [d, v] = travel(t, 21.33, 24.8, outside - inside);
    s.x = endX;
    s.z = outside - d;
    s.distance = outside - inside + endX - startX + d;
    s.speed = v;
    s.heading = Math.PI * (1 + smooth((t - 24.8) / 1.47));
  } else {
    s.x = endX - (endX - startX) * smooth((t - 30) / 11);
  }
  s.y = -6.03 + 0.042 * smooth((8.86 - s.z) / 0.28);
}

/** 衣着由有限的演员原型共享，身高、横向体型、步幅和动作节奏在场内继续变化。 */
function makeLook(task: Task, variant: number): Look {
  const role = TASKS.indexOf(task),
    id = role * 5 + variant,
    r = seeded(233 + id * 6551);
  const cut =
    task === 'vendor'
      ? 4
      : task === 'child'
        ? 1
        : task === 'senior'
          ? [0, 3][variant % 2]
          : [0, 1, 2, 3, 4, 5, 6][(role + variant * 3) % 7];
  return {
    task,
    id,
    cut,
    coat: COATS[(role * 7 + variant * 5 + 1) % COATS.length],
    trim: TRIMS[(role + variant * 3) % TRIMS.length],
    pants: PANTS[(role * 2 + variant) % PANTS.length],
    shoes: SHOES[(role + variant * 2) % SHOES.length],
    skin: SKINS[Math.floor(r() * SKINS.length)],
    hair: task === 'senior' ? ['#8e8982', '#a5a096'][variant % 2] : HAIR[Math.floor(r() * HAIR.length)],
    hairstyle: task === 'child' ? 3 : task === 'senior' ? variant % 2 : (role + variant * 2) % 5,
    bag: (task === 'commute' && variant % 2 === 0) || (task === 'child' && variant % 2 === 1),
  };
}

const GROUND: Floor = () => 0.009;
const HALL: Floor = () => -2.49;
const PLATFORM: Floor = () => -6.03;
/** 东西向扶梯与车站的斜面共用两个端点和同一坡度。 */
function stairFloor(x: number, _z: number): number {
  return -6.03 + 3.54 * THREE.MathUtils.clamp((x + 17.55) / 8.3, 0, 1);
}
const ROLE_NAMES: Record<Task, string> = {
  commute: '通勤客',
  shop: '购物客',
  cup: '咖啡客',
  camera: '摄影者',
  phone: '看手机的行人',
  talk: '交谈者',
  umbrella: '持伞行人',
  vendor: '摊主',
  child: '小朋友',
  senior: '长者',
};

/** 上海双岸的街坊、游客和通勤客。实时批量渲染，导出时转换为共享网格的独立动画演员。 */
export function buildNightCrowd(gpu=false): {
  root: THREE.Group;
  animate: (t: number) => void;
  footShadows: THREE.InstancedMesh;
  prepareView: (camera:THREE.Camera, waterLevel?:number)=>void;
  setExportMode: (value: boolean) => void;
  people: number;
  zones: Record<string, number>;
} {
  const root = new THREE.Group(),
    actors: Actor[] = [],
    wardrobes = new Map<string, Dressed>(),
    zones: Record<string, number> = {};
  const roleCount: Partial<Record<Task, number>> = {},
    random = seeded(21004522);
  root.name = '双岸夜行 · 人物群像';
  /** 给每位演员分配衣服、名字、所在层、同行间距和步幅。 */
  function actor(
    task: Task,
    zone: string,
    x: number,
    y: number,
    z: number,
    heading: number,
    route?: Route,
    offset = 0,
    lateral = 0,
  ): Actor {
    const seen = roleCount[task] ?? 0;
    roleCount[task] = seen + 1;
    const variants =
      task === 'commute'
        ? 4
        : task === 'shop' || task === 'talk'
          ? 3
          : task === 'vendor' || task === 'umbrella'
            ? 1
            : 2;
    const variant = seen % variants,
      key = task + variant;
    let template = wardrobes.get(key);
    if (!template) {
      template = dress(makeLook(task, variant));
      wardrobes.set(key, template);
    }
    const mesh = new THREE.Mesh(template.geometry, template.material),
      index = actors.length + 1;
    mesh.name = zone + '·' + ROLE_NAMES[task] + ' ' + String(index).padStart(3, '0');
    mesh.userData = { person: index, role: task, zone };
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const scale =
      task === 'child'
        ? 0.67 + 0.107 * random()
        : task === 'senior'
          ? 0.94 + 0.075 * random()
          : 0.98 + 0.129 * random();
    const breadth = scale * (0.9 + 0.13 * random() + 0.06 * random());
    mesh.scale.set(breadth, scale, breadth);
    const nominal = modelStride(task) * mesh.scale.z;
    const stride = nominal;
    const record: Actor = {
      mesh,
      template,
      firstPose: 0,
      route,
      x,
      y,
      z,
      heading,
      offset,
      phase: random(),
      scale,
      stride,
      lateral,
      spacing: 0,
      zone,
    };
    actors.push(record);
    template.actors.push(record);
    zones[zone] = (zones[zone] ?? 0) + 1;
    return record;
  }
  /** 让一队人依次经过目的地；不同队伍的停靠时间和起点各自独立。 */
  function flow(zone: string, route: Route, tasks: Task[], shift: number): void {
    const stair = route.floor === stairFloor;
    const mean = tasks.reduce((sum, t) => sum + PACE[t], 0) / tasks.length;
    route.laps = Math.max(1, Math.min(2, Math.floor((CYCLE * (stair ? 0.56 : mean) * 0.69) / route.length)));
    const period = CYCLE / route.laps;
    const n = stair ? 2 : Math.max(2, Math.min(6, Math.ceil(tasks.length * 0.57)));
    const dests = destinations(route, n);
    for (let i = 0; i < tasks.length; i++) {
      const a = actor(tasks[i], zone, 0, 0, 0, 0, route, shift + (period * i) / tasks.length);
      const pace = (stair ? 0.64 : PACE[tasks[i]]) * (0.988 + 0.042 * a.phase) * Math.sqrt(a.scale);
      a.plan = planWalk(a, dests, tasks.length, pace);
    }
  }
  const mall = '沿街商店',
    front = '林荫人行道',
    quay = '南岸观景道',
    north = '北岸码头',
    back = '北岸后街',
    landing = '金陵东路与东昌路渡口',
    b1 = '站厅与商铺',
    stairs = '换乘楼梯',
    b2 = '候车站台';
  // 两条连续购物街各经过数个门面。在飞檐和车道之间绕过路灯，与单独观景的家庭错开。
  /** 把沿街步道织在路灯与树池之间。 */
  const shopStreet = (left: number, right: number): Route => {
    const nodes: PathNode[] = [
      { x: left, z: 8.08 },
      { x: right, z: 8.08 },
      { x: right, z: 8.48 },
    ];
    for (const lamp of [20.5, 12.7, 4.4, -4, -12, -19]) {
      if (lamp < left + 0.98 || lamp > right - 0.98) continue;
      nodes.push(
        { x: lamp + 1.2, z: 8.48 },
        { x: lamp + 0.31, z: 8.97 },
        { x: lamp - 0.31, z: 8.97 },
        { x: lamp - 1.2, z: 8.48 },
      );
    }
    nodes.push({ x: left, z: 8.48 });
    return roundedRoute(nodes, GROUND);
  };
  flow(mall, shopStreet(-18.56, -1.14), ['shop', 'cup', 'senior', 'talk', 'shop', 'commute', 'phone', 'talk'], 2.3);
  flow(
    mall,
    shopStreet(4.96, 19.72),
    ['shop', 'commute', 'cup', 'shop', 'phone', 'talk', 'commute', 'shop', 'senior'],
    4.5,
  );
  actor('vendor', mall, -1.66, 0.009, 6.4, -0.42);
  actor('cup', mall, -2.24, 0.009, 7.64, 2.73);
  actor('shop', mall, -3.74, 0.009, 7.66, 2.78);
  actor('camera', mall, 2.3, 0.009, 8.44, -1.52);
  actor('talk', mall, 0.78, 0.009, 8.28, 1.34);
  actor('child', mall, 0.71, 0.009, 8.68, 1.68);
  const outerWest = promenade(-19.69, -4.2, 12.04, 12.61, GROUND, 1, 2.3, 0.95);
  const outerEast = promenade(1.72, 19.94, 12.05, 12.64, GROUND, 1, 0);
  flow(front, outerWest, ['cup', 'talk', 'senior', 'umbrella', 'commute', 'shop', 'phone'], 1.9);
  flow(front, outerEast, ['commute', 'shop', 'talk', 'phone', 'cup', 'shop', 'commute', 'umbrella'], 4.0);
  const parent = actors.find((a) => a.route === outerEast && a.template.look.task === 'talk')!;
  const child = actor('child', front, 0, 0, 0, 0, outerEast, parent.offset, -0.018);
  child.spacing = -0.67;
  const familyStops = parent.plan!.legs.map((l) => l.d[0]),
    familyPace = PACE.talk * (0.988 + 0.042 * parent.phase) * Math.sqrt(parent.scale);
  parent.plan = planWalk(parent, familyStops, 8, familyPace, child.spacing);
  child.plan = planWalk(child, familyStops, 8, familyPace, child.spacing);
  actor('talk', front, -2.48, 0.009, 12.24, 1.52);
  actor('cup', front, -1.67, 0.009, 12.37, -1.86);
  flow(
    quay,
    promenade(-16.68, -0.42, 0.425, 1.075, GROUND, 1, 2.5, 0.8),
    ['camera', 'talk', 'shop', 'talk', 'commute', 'senior', 'shop'],
    5.3,
  );
  flow(
    quay,
    promenade(1.91, 18.98, 0.425, 1.075, GROUND, 1, 2.9, 0.8),
    ['cup', 'talk', 'phone', 'commute', 'commute', 'shop', 'senior'],
    12.4,
  );
  // 访客在不同堤段散步、停留和回望。整条观景路线采用同一建筑尺度，各步段互不穿过花池和楼梯。
  const viewpoints:readonly (readonly [number,number])[]=[
    [-15.32,.87],[-13.58,.78],[-9.37,.89],[-7.26,.72],[-5.91,.97],[-3.38,.81],[-.82,.93],
    [4.53,.87],[7.91,.83],[9.58,.73],[10.39,.98],[14.79,.83],[15.81,1.00],[18.33,.89],
  ];
  actors.filter(a=>a.zone===quay).forEach((a,i)=>placeBundWalk(a,...viewpoints[i]));
  flow(north, promenade(-14.66, -7.07, -4.31, -4.71, GROUND, 2, 2.2, -1), ['talk', 'commute', 'phone'], 2.8);
  flow(north, promenade(-5.66, 2.57, -4.57, -5.04, GROUND, 2, 0), ['commute', 'shop', 'cup', 'commute'], 8.4);
  flow(north, promenade(4.02, 10.32, -4.31, -4.71, GROUND, 2, 3.2, -1), ['phone', 'senior', 'talk'], 14.8);
  actor('camera', north, 13.44, 0.009, -4.72, 0.43);
  actor('cup', north, 16.36, 0.009, -4.71, -0.52);
  // 乘客只沿实体浮码头和岸上候船区行走，跨江段由轮渡完成。
  flow(landing,promenade(-21.3,-17.0,.79,1.40,GROUND,1,0),['commute','shop'],7.31);
  flow(landing,promenade(-20.7,-17.1,-4.43,-4.87,GROUND,1,0),['cup'],11.6);
  actor('camera',landing,-19.15,-.30,-.51,.36);
  actor('commute',landing,-16.85,-.30,-3.47,2.8);
  // 远岸避开长椅脚和路灯所在的一线，途经码头小卖部。
  flow(back, backStreet(-18.98, -6.23, 3.9), ['commute', 'cup', 'talk'], 16.6);
  flow(back, backStreet(-4.18, 17.74, 1.2), ['commute', 'shop', 'talk', 'phone', 'commute'], 7.89);
  actor('vendor', back, -5.87, 0.009, -12.21, 0.1);
  // 站厅南侧通道、北侧廊道、过闸通勤客与两间零售铺均有各自的人流。
  flow(b1, promenade(-20.3, -4.75, 12.08, 12.6, HALL, 1, 1.6, 0.6), ['commute', 'phone', 'shop', 'cup'], 11.4);
  flow(b1, promenade(-3.22, 20.16, 12.07, 12.62, HALL, 1, 0), ['phone', 'commute', 'talk', 'shop', 'commute'], 14.4);
  const backOfShops = roundedRoute(
    [
      { x: -12.68, z: 5.12 },
      { x: -6, z: 5.13 },
      { x: 2.05, z: 4.95 },
      { x: 10.83, z: 4.95 },
      { x: 10.83, z: 5.4 },
      { x: 2.05, z: 5.4 },
      { x: -6, z: 5.68 },
      { x: -12.68, z: 5.68 },
    ],
    HALL,
  );
  flow(b1, backOfShops, ['commute', 'cup', 'commute', 'phone'], 7.12);
  flow(b1, promenade(-11.7, 8.84, -12.39, -11.76, HALL, 1, 0), ['commute', 'senior'], 7.11);
  const gates = roundedRoute(
    [
      { x: -4.16, z: 10.65 },
      { x: -4.16, z: 9.71, stop: 2.6, look: -0.38 },
      { x: -4.16, z: 7.56 },
      { x: -1.22, z: 7.56 },
      { x: -1.22, z: 10.65 },
    ],
    HALL,
    2,
  );
  flow(b1, gates, ['commute', 'phone', 'commute'], 1.1);
  actor('vendor', b1, 6.02, -2.49, 6.99, 0.05);
  actor('shop', b1, -16.6, -2.49, 7.46, 2.9);
  actor('cup', b1, 6.23, -2.49, 9.28, -2.7);
  actor('phone', b1, -10.65, -2.49, 8.46, -2.7);
  actor('shop', b1, 15.91, -2.49, 8.68, 2.88);
  actor('child', b1, 16.34, -2.49, 8.83, -2.93);
  const stair = roundedRoute(
    [
      { x: -17.85, z: 10.33 },
      { x: -8.93, z: 10.33 },
      { x: -8.93, z: 11.13 },
      { x: -17.85, z: 11.13 },
    ],
    stairFloor,
    1,
  );
  flow(stairs, stair, ['commute', 'talk', 'shop', 'commute'], 3.39);
  flow(b2, promenade(-20.12, -2.64, 12.02, 12.64, PLATFORM, 1, 1.3, 0.72), ['commute', 'shop', 'phone'], 6.04);
  flow(b2, promenade(-1.05, 20.2, 12.01, 12.65, PLATFORM, 1, 2.5, -0.68), ['commute', 'cup', 'talk', 'phone'], 19.75);
  actor('phone', b2, -11.01, -6.03, 9.49, -3.02);
  actor('commute', b2, -7.55, -6.03, 9.45, 3.03);
  actor('shop', b2, 4.29, -6.03, 9.44, 2.99);
  actor('talk', b2, 7.03, -6.03, 9.54, -2.47);
  actor('cup', b2, 7.58, -6.03, 9.72, -2.14);
  flow(b2, promenade(-13.0, 11.2, -12.34, -11.79, PLATFORM, 1, 3.6, -0.66), ['commute', 'commute'], 13.68);

  actor('commute', b2, 0, 0, 0, 0).boards = true;
  const contacts=contactShadows(actors.length*2,gpu?.61:.36);
  const batches: THREE.Mesh[] = [];
  const makeGpuBatch=gpu?gpuCrowdRenderer(Array.from(wardrobes.values(),group=>group.geometry),GAIT_FRAMES):null;
  for (const group of wardrobes.values()) {
    if(makeGpuBatch)group.stream=makeGpuBatch(group.geometry,group.footBlend,group.soles,group.actors.length);
    else {group.batch=liveBatch(group);group.batch.instanceMatrix.setUsage(THREE.StreamDrawUsage);}
    const batch = group.stream?.mesh??group.batch!;
    batch.name = '人群·' + group.look.task + '·' + group.look.id;
    batch.castShadow = true;
    batch.receiveShadow = true;
    batch.frustumCulled = false;
    batches.push(batch);
    root.add(batch);
  }
  let exporting = false, lastTime=NaN;
  const sample: WalkSample = {
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    distance: 0,
    speed: 0,
    glance: 0,
    step: 0,
    amount: 0,
    left: NEW_FOOT(),
    right: NEW_FOOT(),
  };
  /** 依据实际行进距离锁住支撑脚，转身、摆臂和停步各自使用不同相位。 */
  function animate(seconds: number): void {
    const time = wrap(seconds, CYCLE);
    if(time===lastTime)return;
    lastTime=time;
    for (const group of wardrobes.values()) {
      for (const [i, a] of group.actors.entries()) {
        const { mesh, route } = a;
        let speed = 0,
          d = 0,
          glance = 0;
        if (route || a.boards) {
          if (route) sampleWalk(a, time, sample);
          else boardingPassenger(time, sample);
          mesh.position.set(
            sample.x + a.lateral * Math.cos(sample.heading),
            sample.y,
            sample.z - a.lateral * Math.sin(sample.heading),
          );
          mesh.rotation.y = sample.heading + sample.glance * 0.28;
          speed = sample.speed;
          d = sample.distance;
          glance = sample.glance;
        } else {
          mesh.position.set(a.x, a.y, a.z);
          mesh.rotation.y = a.heading;
        }
        const weight = mesh.morphTargetInfluences!;
        weight.fill(0);
        const gait = (route ? sample.step : wrap(d / a.stride + a.phase, 1)) * GAIT_FRAMES;
        const i0 = Math.min(GAIT_FRAMES - 1, Math.floor(gait)),
          i1 = (i0 + 1) % GAIT_FRAMES,
          frac = gait - i0;
        const walking = route ? sample.amount : smooth(speed / 0.48);
        weight[i0] = walking * (1 - frac);
        weight[i1] = walking * frac;
        if (route) {
          if (route.floor === stairFloor) mesh.position.y += 0.057;
          const sn = Math.sin(mesh.rotation.y),
            cs = Math.cos(mesh.rotation.y);
          for (let j = 0; j < 2; j++) {
            const goal = j === 0 ? sample.left : sample.right,
              dx = goal.x - mesh.position.x,
              dz = goal.z - mesh.position.z;
            const sole = group.soles[j],
              rest = sole[0],
              from = sole[i0 + 1],
              to = sole[i1 + 1],
              base = GAIT_FRAMES + 3 + j * 3;
            const x = rest.x + weight[i0] * from.x + weight[i1] * to.x;
            const y = rest.y + weight[i0] * from.y + weight[i1] * to.y;
            const z = rest.z + weight[i0] * from.z + weight[i1] * to.z;
            weight[base] = (cs * dx - sn * dz) / mesh.scale.x - x;
            weight[base + 1] = (goal.y + 0.001*(route.bundScale??1) - mesh.position.y) / mesh.scale.y - y;
            weight[base + 2] = (sn * dx + cs * dz) / mesh.scale.z - z;
            const yaw = angleGap(mesh.rotation.y, goal.heading),
              rotation = GAIT_FRAMES + 9 + j * 2;
            weight[rotation] = Math.sin(yaw);
            weight[rotation + 1] = Math.cos(yaw) - 1;
          }
        }
        const beat = TAU * ((time / CYCLE) * (2 + (group.look.id % 5)) + a.phase);
        const action = 0.5 + 0.5 * Math.sin(beat + 0.48 * Math.sin(TAU * (time / CYCLE + a.phase)));
        weight[GAIT_FRAMES] = 0.14 + 0.76 * smooth(action);
        // 远眺、看招牌、转头交谈的幅度受所做的事约束。
        const restLook = Math.sin(TAU * ((time / CYCLE) * (1 + (group.look.id % 3)) + a.phase * 1.83));
        const attention =
          group.look.task === 'phone' || group.look.task === 'camera' ? 0.2 : group.look.task === 'talk' ? 0.67 : 0.48;
        const head = THREE.MathUtils.clamp(glance + attention * restLook, -1, 1);
        weight[GAIT_FRAMES + 1] = Math.max(0, head);
        weight[GAIT_FRAMES + 2] = Math.max(0, -head);
        if(!exporting){
          // 跟随两只鞋的落点。摆动脚离地时仅保留很淡的接触；台阶按离散踏面求高。
          for(let side=0;side<2;side++){
            const sole=group.soles[side][0],goal=side===0?sample.left:sample.right;
            const yaw=route?goal.heading:mesh.rotation.y;
            const xx=route?goal.x:mesh.position.x+Math.cos(yaw)*sole.x*mesh.scale.x+Math.sin(yaw)*sole.z*mesh.scale.z;
            const zz=route?goal.z:mesh.position.z-Math.sin(yaw)*sole.x*mesh.scale.x+Math.cos(yaw)*sole.z*mesh.scale.z;
            let floor=route?route.floor(xx,zz):mesh.position.y;
            if(route?.floor===stairFloor)floor=-6.03+(3.54/31)*THREE.MathUtils.clamp(Math.ceil((xx+17.55)/8.3*31-1e-7),0,31);
            const unit=route?.bundScale??1;
            const strength=route?1-THREE.MathUtils.smoothstep((goal.y-floor)/unit,.01,.16):1;
            const size=(route?.bundScale?mesh.scale.x:a.scale)*(.30+.70*strength);
            // 柔影组件默认上抬 .0015；缩微石板只保留同尺的防闪间隙。
            const shadowFloor=floor-.0015*(1-unit);
            contacts.write(2*(mesh.userData.person-1)+side,xx,shadowFloor,route?.bundScale?zz:planZ(xx,zz),yaw,size*.31,size*.48);
          }
        }
        if(!route?.bundScale)placeOnPlan(mesh.position);
        if(exporting||!group.stream)mesh.updateMatrix();
        a.firstPose=i0;
        if(!exporting&&!group.stream){
          group.batch!.setMatrixAt(i, mesh.matrix);
          group.batch!.setMorphAt(i, mesh);
        }
      }
      if(!exporting&&!group.stream){
        group.batch!.instanceMatrix.needsUpdate = true;
        group.batch!.morphTexture!.needsUpdate = true;
      }
    }
    if(!exporting)contacts.mesh.instanceMatrix.needsUpdate=true;
  }
  const frustum=new THREE.Frustum(),viewProjection=new THREE.Matrix4(),bound=new THREE.Sphere();
  /** 广角按全员展示，贴近橱窗时只把可能进入镜头的演员送入姿态着色器。 */
  function prepareView(camera:THREE.Camera, waterLevel = -Infinity):void {
    if(!gpu||exporting)return;
    camera.updateMatrixWorld();
    viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProjection,camera.coordinateSystem);
    for(const group of wardrobes.values()){
      const stream=group.stream!;
      let visible=0;
      for(const actor of group.actors){
        // 保守包围帽顶、伞沿与跨步中的鞋，不会从画面边缘突然消失。
        bound.center.copy(actor.mesh.position);bound.center.y+=.70*actor.scale;bound.radius=1.25*actor.scale;
        if(bound.center.y+bound.radius>=waterLevel && frustum.intersectsSphere(bound))stream.write(visible++,actor.mesh,actor.firstPose);
      }
      stream.flush(visible);
    }
  }
  /** GLB 采样时换出可逐人录制的节点；恢复交互后马上回到少量实例批次。 */
  function setExportMode(value: boolean): void {
    if (value === exporting) return;
    exporting = value;lastTime=NaN;
    root.clear();
    root.add(...(exporting ? actors.map((a) => a.mesh) : batches));
  }
  root.userData = { population: actors.length, zones: { ...zones }, period: CYCLE };
  animate(0);
  return { root, animate, footShadows:contacts.mesh, prepareView, setExportMode, people: actors.length, zones };
}
