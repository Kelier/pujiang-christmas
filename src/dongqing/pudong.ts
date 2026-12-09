import * as THREE from "three";
import { ModelKit, type PartOptions } from "./kit";
import {buildOrientalPearl} from "./oriental-pearl";
import { buildRearQuarter, buildTowerLobby } from "./rear-quarter";

type V3 = [number, number, number];
type Ring = V3[];

const GLASS_BLUE = ["#223742","#2b454f","#34545d","#405e69","#466779","#55798a"];
const GLASS_SILVER = ["#343e47","#40494c","#4d5555","#585d5b","#656863","#71736a"];
const GLASS_TEAL = ["#263e48","#304b52","#395760","#476671","#52737c","#65818a"];
const WINDOW_LIT = ["#a58c68","#728784","#b09970","#807d69","#647c85"];
const BRASS = "#b8a37a";
const JIN_X = -1.15;
const JIN_Z = -8.20;
const FIN_X = 6.10;
const FIN_Z = -8.20;
const TWIST_X = 13.30;
const TWIST_Z = -8.00;
const COLORS = new Map<string, THREE.Color>();

/** 复用线性色值，避免每一格幕墙都分配颜色对象。 */
function rgb(hex: string): THREE.Color {
  let item=COLORS.get(hex);
  if(!item){item=new THREE.Color(hex);COLORS.set(hex,item);}
  return item;
}

/** 把数千块带差异的幕墙玻璃烘成两批顶点色，常亮格可独立于环境光显示。 */
class Surface {
  private xyz: number[] = [];
  private tint: number[] = [];
  private normals: number[] = [];
  /** 写入平面三角形及三顶点颜色。 */
  tri(a:V3,b:V3,c:V3,hex:string):void {
    const col=rgb(hex);
    this.xyz.push(...a,...b,...c);
    for(let j=0;j<3;j++)this.tint.push(col.r,col.g,col.b);
  }
  /** 写入四边形，可做轻度非共面的扭转玻璃片。 */
  quad(a:V3,b:V3,c:V3,d:V3,hex:string):void {
    this.tri(a,b,c,hex);this.tri(a,c,d,hex);
  }
  /** 天空色和室内吊顶的亮度沿玻璃高度渐变，裙板底部保持较暗。 */
  glass(a:V3,b:V3,c:V3,d:V3,tone:string,lower:number,upper:number):void{
    const col=rgb(tone);
    this.xyz.push(...a,...b,...c,...a,...c,...d);
    for(const factor of [lower,lower,upper,lower,upper,upper])
      this.tint.push(col.r*factor,col.g*factor,col.b*factor);
  }
  /** 以连续曲面的端点法线衔接外皮，灯带经过分片边界时保持完整。 */
  curvedGlass(a:V3,b:V3,c:V3,d:V3,normals:V3[],tone:string):void {
    this.glass(a,b,c,d,tone,.98,1.02);
    const first=this.tint.length-18;
    for(const [corner,index] of [0,1,2,0,2,3].entries()){
      const normal=normals[index];
      this.normals.push(...normal);
      const skyWrap=.82+.80*Math.max(0,normal[0]*-.82+normal[2]*.57)**5;
      for(let channel=0;channel<3;channel++)this.tint[first+corner*3+channel]*=skyWrap;
    }
  }
  /** 将该塔的全部幕墙一次交给公共合批器。 */
  finish(k:ModelKit,glow=0,finish?:PartOptions['finish']):void {
    if(!this.xyz.length)return;
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(this.xyz,3));
    g.setAttribute("color",new THREE.Float32BufferAttribute(this.tint,3));
    if(this.normals.length===this.xyz.length)g.setAttribute("normal",new THREE.Float32BufferAttribute(this.normals,3));
    else g.computeVertexNormals();
    k.mesh(g,0,0,0,"#ffffff",{glow,finish});
  }
}

/** 三维线性插值用于在倾斜及扭转的塔身上对齐楼层和窗格。 */
function lerp(a:V3,b:V3,t:number):V3 {
  return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
}

/** 四向切角方管，环绕方向与幕墙外法线一致。 */
function bevelRect(x:number,z:number,y:number,hw:number,hd:number,cx:number,cz:number):Ring {
  return [[x-hw+cx,y,z+hd],[x+hw-cx,y,z+hd],[x+hw,y,z+hd-cz],[x+hw,y,z-hd+cz],
    [x+hw-cx,y,z-hd],[x-hw+cx,y,z-hd],[x-hw,y,z-hd+cz],[x-hw,y,z+hd-cz]];
}

/** 利用实心截面构成体、挑檐或女儿墙。 */
function shell(s:Surface,lo:Ring,hi:Ring,color:string,cap=true):void{
  for(let i=0;i<lo.length;i++){
    const j=(i+1)%lo.length;
    s.quad(lo[i],lo[j],hi[j],hi[i],color);
  }
  if(cap)for(let i=1;i+1<lo.length;i++){
    s.tri(hi[0],hi[i],hi[i+1],color);
    s.tri(lo[0],lo[i+1],lo[i],color);
  }
}

/** 稳定的房间占用序列；切换观察视角不会改变灯光分布。 */
function noise(face:number,floor:number,col:number,seed:number):number {
  let x=Math.imul(face+23,69371)^Math.imul(floor+71,14407)^Math.imul(col+3,29123)^Math.imul(seed,8017);
  x=Math.imul(x^(x>>>15),0x45d9f3b);
  return (x>>>0)/4294967296;
}

/** 将当前层分成窗格与横向裙板。玻璃与接缝采用连续的四边形拼接。 */
function facade(s:Surface,frame:Surface,light:Surface,lo:Ring,hi:Ring,palette:string[],seed:number,floor:number,spacing:number,
  rail:string,occupancy=.15):void {
  for(let i=0;i<lo.length;i++){
    const j=(i+1)%lo.length, width=Math.hypot(lo[i][0]-lo[j][0],lo[i][2]-lo[j][2]);
    const cells=Math.max(1,Math.round(width/spacing));
    const u0=lerp(lo[i],hi[i],.14),u1=lerp(lo[j],hi[j],.14);
    const v0=lerp(lo[i],hi[i],.93),v1=lerp(lo[j],hi[j],.93);
    frame.quad(lo[i],lo[j],u1,u0,rail);
    frame.quad(v0,v1,hi[j],hi[i],rail);
    for(let c=0;c<cells;c++){
      const t0=c/cells,t1=(c+.957)/cells,t2=(c+1)/cells;
      const a=lerp(u0,u1,t0),b=lerp(u0,u1,t1),d=lerp(v0,v1,t0),e=lerp(v0,v1,t1);
      // 相邻工位属于同一间办公室。塔的凹凸面反射不同方位的一段天空。
      const curve=lo.length>12,face=curve?Math.floor(i/3):i;
      const suite=Math.floor((c+((floor>>2)%2))/3),bay=curve?i%3:c%3;
      const lit=noise(face,floor,suite,seed)<occupancy && !(bay===2&&noise(face,floor,suite,seed+11)>.82);
      const reflected=.46+.32*Math.cos((i+.5)*Math.PI*2/lo.length-.65)+.12*Math.sin(floor*.052+i*.31)
        +.06*noise(face,Math.floor(floor/12),suite,seed+41);
      // 相邻的玻璃格共享一片天空，在大立面上形成缓慢移动的宽反射带。
      const faceU=curve?(i+.5)/lo.length:(c+.5)/cells;
      const azimuth=faceU*Math.PI*2+(curve?.7:.28)+.52*Math.sin(floor*.028);
      const skyBand=Math.pow(.5+.5*Math.cos(azimuth),3);
      const strip=Math.max(0,Math.min(palette.length-1,Math.floor(reflected*palette.length)));
      const tone=lit ? WINDOW_LIT[Math.floor(noise(face,floor,suite,seed+1)*WINDOW_LIT.length)] : palette[strip];
      const tint=lit?1:.80+.92*skyBand;
      (lit?light:s).glass(a,b,e,d,tone,lit?.52:tint*.92,lit?1.09:tint*1.04);
      frame.quad(b,lerp(u0,u1,t2),lerp(v0,v1,t2),e,rail);
    }
  }
}

/** 沿一圈布设真实凸缘，使窗墙收分在背光轮廓上也能显现。 */
function rim(k:ModelKit,ring:Ring,r:number,color:string,glow=0):void{
  for(let i=0;i<ring.length;i++)k.beam(ring[i],ring[(i+1)%ring.length],r,color,5,glow);
}

/** 金茂的退台冠随高度逐级缩短单段；每一道凸出的银铜檐均有自己的底部阴影。 */
function jinMao(k:ModelKit):void{
  k.group('金茂 · 石柱庭与铜门斗',()=>buildTowerLobby(k,JIN_X,JIN_Z,4.45,3.65,'金茂'));
  // 建筑师在塔基庭院设置倒影池与座位。小池嵌入浅石边，可绕行。
  const px=JIN_X+.58,pz=JIN_Z+1.98;
  k.box(px,.073,pz,1.58,.103,.314,'#b4ada0');
  k.box(px,.128,pz,1.47,.019,.239,'#517b79',{finish:'glass'});
  for(const dx of [-.56,.56])k.box(px+dx,.176,pz-.03,.12,.071,.13,'#8c8f79');
  const s=new Surface(),frame=new Surface(),l=new Surface();
  const levels:[number,number,number][]=[
    [.91,4.94,1.25],[4.94,6.96,1.17],[6.96,8.53,1.070],[8.53,9.75,.974],
    [9.75,10.73,.855],[10.73,11.55,.739],[11.55,12.19,.618],[12.19,12.68,.503],
    [12.68,13.07,.406],[13.07,13.41,.311],[13.41,13.68,.216]
  ];
  let floorIndex=0;
  for(const [start,end,half] of levels){
    const ring=(height:number,extent=half):Ring=>bevelRect(JIN_X,JIN_Z,height,extent,extent*.92,extent*.36,extent*.33);
    const floors=Math.max(2,Math.round((end-start)/.184));
    for(let n=0;n<floors;n++,floorIndex++){
      const low=Math.max(1.86,start+n*(end-start)/floors),high=start+(n+1)*(end-start)/floors;
      if(high>low)facade(s,frame,l,ring(low),ring(high),GLASS_SILVER,29,floorIndex,.203,"#4c5352",.16);
    }
    const base=ring(Math.max(start,1.86)),top=ring(end-.07);
    for(let j=0;j<base.length;j++)k.beam(base[j],top[j],half*.020+.013,"#8b9695",7);
    shell(s,ring(end-.105,half+.025),ring(end-.048,half+.078),"#737a76");
    shell(s,ring(end-.049,half+.078),ring(end+.023,half+.078),"#9b9b85");
    rim(k,ring(end+.024,half+.079),.013,"#b8a580",.23);
    // 切角斜撑在每层檐下形成微小的折线，与毗邻玻璃塔区分。
    for(const a of [0,2,4,6]) {
      const j=(a+1)%base.length;
      for(const t of [.17,.83]) {
        const p=lerp(base[a],base[j],t),q=lerp(top[a],top[j],t);
        if(end-start>.72)k.beam([p[0],Math.max(1.86,start+.10),p[2]],[q[0],end-.09,q[2]],.023,"#7c8988",5);
      }
    }
  }
  k.cylinder(JIN_X,13.89,JIN_Z,.132,.19,.42,"#9ba29a",8);
  k.cylinder(JIN_X,14.24,JIN_Z,.044,.083,.42,"#b4aa8a",10);
  k.cylinder(JIN_X,14.56,JIN_Z,.007,.028,.31,"#c6bc9b",8);
  k.group('金茂 · 幕墙镀膜玻璃',()=>s.finish(k));k.group('幕墙 · 阳极氧化铝框',()=>frame.finish(k,0,'metal'));l.finish(k,.22);
}

/** 从较宽的方形塔底收成窄刃形塔冠，两面玻璃的退进曲线各自独立。 */
function financeBody(y:number):Ring{
  const t=Math.min(1,Math.max(0,(y-.77)/(15.48-.77)));
  const hw=1.51-.242*t+.035*Math.sin(t*Math.PI);
  const hd=1.31-.92*(t*.40+t*t*.60);
  const corner=.13+.21*t;
  return bevelRect(FIN_X,FIN_Z,y,hw,hd,corner,Math.min(hd*.55,.14+.068*t));
}

/** 梯形洞的塔冠用两条实心侧柱和单独的天桥构成，可用射线从前面穿到后面。 */
function worldFinancial(k:ModelKit):void{
  k.group('环球 · 斜撑挑高门厅',()=>buildTowerLobby(k,FIN_X,FIN_Z,4.14,3.31,'环球'));
  const s=new Surface(),frame=new Surface(),l=new Surface();
  const floors=65,base=.74,eave=15.48;
  for(let i=0;i<floors;i++) {
    const low=Math.max(1.70,base+(eave-base)*i/floors),high=base+(eave-base)*(i+1)/floors;
    if(high<=low)continue;
    const lo=financeBody(low),hi=financeBody(high);
    facade(s,frame,l,lo,hi,GLASS_BLUE,43,i,.258,"#344955",.16);
    if(i%9===0||i===floors-1)rim(k,hi,.012,"#7893a4",.13);
    for(const j of [0,1,2,3,4,5,6,7]) k.beam(lo[j],hi[j],j%2?.016:.023,j%2?"#728995":"#8ba0a9",5);
  }
  // 巨柱之间的斜撑隔数层才与水平桁架相交，可从正反两面观察到连续的构造线。
  for(const face of [0,2,4,6]){
    const next=(face+1)%8;
    for(const [j,a,b] of [[0,2.21,6.05],[1,6.05,9.99],[2,9.99,13.65]]){
      const lo=financeBody(a),hi=financeBody(b);
      const start=lerp(lo[face],lo[next],j%2?.94:.07),end=lerp(hi[face],hi[next],j%2?.07:.94);
      const cx=(start[0]+end[0])/2-FIN_X,cz=(start[2]+end[2])/2-FIN_Z,ln=Math.hypot(cx,cz);
      for(const p of [start,end]){p[0]+=.019*cx/ln;p[2]+=.019*cz/ln;}
      k.beam(start,end,.020,'#657f8b',6);
    }
  }
  const foot=financeBody(eave);
  shell(s,foot,financeBody(eave+.041),"#99a7aa");
  /** 洞口柱截面，内侧界线从 0.53 向 0.88 外展。 */
  const jambRing=(sign:number,y:number,t:number):Ring=>{
    const inside=.523+.35*t,outside=1.267-.072*t;
    const halfDepth=.388-.075*t;
    const mid=FIN_X+sign*(inside+outside)/2;
    return bevelRect(mid,FIN_Z,y,(outside-inside)/2,halfDepth,.043,.055);
  };
  for(const side of [-1,1]) {
    for(let i=0;i<10;i++){
      const lo=jambRing(side,eave+(17.34-eave)*i/10,i/10);
      const hi=jambRing(side,eave+(17.34-eave)*(i+1)/10,(i+1)/10);
      facade(s,frame,l,lo,hi,GLASS_BLUE,59+i%2,i,.19,"#637c87",.06);
      // 空洞内外沿为有厚度的金属框。此处不生成跨越开口的幕墙。
      for(const j of [0,1,4,5])k.beam(lo[j],hi[j],.020,"#8ca9b4",6,.32);
    }
  }
  const crown=(y:number,r:number,dep:number):Ring=>bevelRect(FIN_X,FIN_Z,y,r,dep,.048,.056);
  const lower=crown(17.34,1.198,.32),middle=crown(17.66,1.197,.319),top=crown(17.99,1.196,.318);
  shell(s,lower,crown(17.39,1.199,.321),"#acb9bb");
  facade(s,frame,l,crown(17.39,1.197,.318),middle,GLASS_BLUE,29,3,.145,"#82949c",.26);
  shell(s,middle,top,"#667e8a");
  rim(k,top,.024,"#a9c6cd",.50);
  rim(k,lower,.021,"#a5c4cb",.32);
  k.group('环球金融中心 · 幕墙镀膜玻璃',()=>s.finish(k));k.group('幕墙 · 阳极氧化铝框',()=>frame.finish(k,0,'metal'));l.finish(k,.36);
}

/** 旋转 120 度的圆角三角截面同时收分，竖向立缝跟随截面转动。 */
function twistRing(t:number,y:number,delta=0,peak=0):Ring{
  const r=1.68*(1-.30*t-.15*t*t)+delta;
  const theta=-.37+t*Math.PI*2/3,N=36;
  const ring:Ring=[];
  for(let i=0;i<N;i++){
    const a=i*Math.PI*2/N,rad=r*(1+.135*Math.cos(3*a)+.018*Math.cos(6*a));
    const tip=peak*(.53+.47*Math.cos(a-.35));
    ring.push([TWIST_X+Math.sin(a+theta)*rad,y+tip,TWIST_Z+Math.cos(a+theta)*rad]);
  }
  return ring;
}

/** 圆形内筒保持固定方位；外围曲面另行扭转，两层之间形成真正的中庭。 */
function coreRing(t:number,y:number):Ring{
  const r=1.68*(1-.30*t-.15*t*t)*.834;
  return Array.from({length:36},(_,i):V3=>{
    const a=i*Math.PI/18+.15;return [TWIST_X+r*Math.sin(a),y,TWIST_Z+r*Math.cos(a)];
  });
}

/** 上海中心用可观察的双层表皮、转动的竖肋、空中大堂和不对称冠缘形成螺旋轮廓。 */
function shanghaiTower(k:ModelKit):void{
  k.group('上海中心 · 双层玻璃骑楼',()=>buildTowerLobby(k,TWIST_X,TWIST_Z,4.80,3.98,'上海中心'));
  const s=new Surface(),frame=new Surface(),l=new Surface(),screen=new Surface();
  const floorCount=84,y0=.80,y1=19.86;
  for(let j=0;j<floorCount;j++){
    const t=Math.max((1.99-y0)/(y1-y0),j/floorCount),u=(j+1)/floorCount;
    if(u<=t)continue;
    const yl=y0+t*(y1-y0),yh=y0+u*(y1-y0);
    const lo=coreRing(t,yl),hi=coreRing(u,yh);
    facade(s,frame,l,lo,hi,GLASS_TEAL,403,j,.27,"#3e565b",.14);
    const lowerOuter=twistRing(t,yl),higherOuter=twistRing(u,yh);
    // 三叶曲面与内层工位窗之间留空气层，外皮跨过楼板并沿冠部逐渐旋转。
    if(j%10===0&&j>0){
      const radius=Math.hypot(lo[0][0]-TWIST_X,lo[0][2]-TWIST_Z);
      for(let i=0;i<36;i++){
        const a=lowerOuter[i],b=lowerOuter[(i+1)%36];
        const inner=(p:V3):V3=>{const dx=p[0]-TWIST_X,dz=p[2]-TWIST_Z,dist=Math.hypot(dx,dz);
          return [TWIST_X+radius*dx/dist,yl+.034,TWIST_Z+radius*dz/dist];};
        s.quad(inner(a),[a[0],yl+.034,a[2]],[b[0],yl+.034,b[2]],inner(b),'#85918a');
        if(i%12===1||i%12===3){
          const p=lerp(a,inner(a),.48);
          k.box(p[0],yl+.089,p[2],.135,.103,.106,'#6b7562');
          k.sphere(p[0],yl+.171,p[2],.081,.107,.071,'#788e71');
        }
      }
      shell(s,twistRing(t,yl+.008,-.035),twistRing(t,yl+.095,-.035),"#788e8e",false);
      rim(k,lowerOuter,.013,"#7dabb2",.14);
    }
    for(let i=0;i<36;i+=2) {
      const main=i%12===0;
      k.beam(lowerOuter[i],higherOuter[i],main?.026:.009,main?"#799596":"#5f787b",5);
      if(main&&j%3===0)k.beam(lerp(lowerOuter[i],higherOuter[i],.04),lerp(lowerOuter[i],higherOuter[i],.80),.014,"#89aeb2",5,.21);
    }
  }
  // 法线取自扭转面上下两圈的切向导数，三片玻璃翼共享边界的光滑法线。
  const start=(1.99-y0)/(y1-y0);
  const section=(t:number):Ring=>twistRing(t,y0+t*(y1-y0));
  /** 环向与轴向切线的叉积给出外皮各顶点的世界法线。 */
  function skinNormals(t:number,ring:Ring):V3[] {
    const below=section(t-.0001),above=section(t+.0001);
    return ring.map((_,i)=>{
      const prev=ring[(i+35)%36],next=ring[(i+1)%36];
      const across=new THREE.Vector3(next[0]-prev[0],next[1]-prev[1],next[2]-prev[2]);
      const up=new THREE.Vector3().fromArray(above[i]).sub(new THREE.Vector3().fromArray(below[i]));
      return across.cross(up).normalize().toArray() as V3;
    });
  }
  let lower=section(start),lowerNormals=skinNormals(start,lower);
  for(let floor=6;floor<=floorCount;floor+=3){
    const t=floor/floorCount,upper=section(t),upperNormals=skinNormals(t,upper);
    for(let i=0;i<36;i++){
      const next=(i+1)%36;
      screen.curvedGlass(lower[i],lower[next],upper[next],upper[i],
        [lowerNormals[i],lowerNormals[next],upperNormals[next],upperNormals[i]],
        i%12<3?'#8eafba':'#708e9c');
    }
    lower=upper;lowerNormals=upperNormals;
  }
  // 最上方内层为设备平台，外层独立升起，顶部没有遮住内腔的实心盖。
  const inner=twistRing(1,y1-.02,-.13),deck=twistRing(1,y1+.13,-.15);
  shell(s,inner,deck,"#58686b");
  const rimLow=twistRing(1,y1-.02),rimHigh=twistRing(1,20.48,-.052,.91);
  for(let i=0;i<36;i++){
    const j=(i+1)%36;
    const a=lerp(rimLow[i],rimHigh[i],.23),b=lerp(rimLow[j],rimHigh[j],.23);
    s.quad(rimLow[i],rimLow[j],b,a,"#526d73");
    const p=lerp(rimLow[i],rimHigh[i],.89),q=lerp(rimLow[j],rimHigh[j],.89);
    // 交替玻璃片与开口保留二层皮的深浅，而冠缘维持连续。
    if(i%3!==1)s.quad(a,b,q,p,GLASS_TEAL[(i+1)%GLASS_TEAL.length]);
    s.quad(p,q,rimHigh[j],rimHigh[i],"#7d999e");
    if(i%2===0)k.beam(rimLow[i],rimHigh[i],.022,"#91a6a6",6);
  }
  rim(k,rimHigh,.019,"#9ab5bb",.24);
  k.cylinder(TWIST_X,y1+.22,TWIST_Z,.34,.39,.25,"#657575",18);
  k.cylinder(TWIST_X,y1+.37,TWIST_Z,.25,.33,.065,"#8b9792",18);
  k.group('上海中心 · 幕墙镀膜玻璃',()=>s.finish(k));k.group('幕墙 · 阳极氧化铝框',()=>frame.finish(k,0,'metal'));l.finish(k,.24);
  k.group('上海中心 · 外层曲面玻璃',()=>screen.finish(k));
}

/** 沿黄浦江北侧布置四个可从任意一岸识别的陆家嘴地标与其裙房。 */
export function buildPudong(k: ModelKit): void{
  k.group("东方明珠 · 三筒与观景球",()=>buildOrientalPearl(k));
  k.group("金茂大厦 · 逐级退台",()=>jinMao(k));
  k.group("上海环球金融中心 · 贯通塔冠",()=>worldFinancial(k));
  k.group("上海中心 · 双层螺旋幕墙",()=>shanghaiTower(k));
  k.group("北岸街坊 · 临街橱窗与后勤小巷",()=>buildRearQuarter(k));
}
