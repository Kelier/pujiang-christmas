import * as THREE from 'three';
import {gpuSkyMotion} from './gpu-actors';
import glyphRows from './drone-formation.json';

type Point = [number, number, number];
type Kind = 'palm' | 'peony' | 'willow' | 'aster';
interface Pixel { x:number; y:number; side:number; stroke:number; phase:number; u:number; lane:number; }
interface Burst { kind:Kind; at:number; center:Point; size:number; seed:number; }
interface Trail { azimuth:number; elevation:number; speed:number; duration:number; drift:number; delay:number; tint:THREE.Color; daughter:boolean; }
interface Motion { mesh:THREE.Mesh; exportMode:(enabled:boolean)=>void; setTime:(seconds:number,exporting:boolean)=>void; }
const PERIOD=48, TAU=Math.PI*2;
const BURSTS:Burst[]=[
  {kind:'palm',at:9.6, center:[-12,21.8,-3.3],size:2.5,seed:3},
  {kind:'aster',at:11.2,center:[10.6,23.0,-3.9],size:2.10,seed:11},
  {kind:'peony',at:14.9,center:[-13.2,25.3,-4.6],size:2.83,seed:25},
  {kind:'willow',at:16.2,center:[9.7,25.0,-4.2],size:3.44,seed:48},
  {kind:'aster',at:19.75,center:[-9.9,22.1,-4.8],size:1.64,seed:67},
  {kind:'peony',at:20.37,center:[-15.3,23.1,-3.2],size:2.05,seed:88},
  {kind:'palm',at:22.02,center:[10.8,21.4,-2.4],size:2.57,seed:103},
  {kind:'willow',at:23.65,center:[-3.2,26.1,-4.8],size:3.1,seed:126},
];
/** 固定种子使编舞在时间轴拖动、逐帧导出和重放时一致。 */
function noise(n:number):number { const h=Math.sin(n*127.1+19.9)*43758.545312;return h-Math.floor(h); }
/** 将一段局部时间映射为平滑的进出节奏。 */
function ease(t:number,a:number,b:number):number {return THREE.MathUtils.smootherstep(t,a,b);}
/** 在空间里衔接两段轨迹。 */
function blend(a:Point,b:Point,t:number):Point {return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];}

/** 将三维编舞轨迹预烘焙成标准几何形态键；相邻四帧用正权重 B 样条平滑衔接。 */
function animatedGeometry(name:string,colors:number[],indices:number[],duration:number,interval:number,
  draw:(time:number)=>Float32Array,doubleSided:boolean,gpu:boolean):Motion {
  const count=Math.ceil(duration/interval),dt=duration/count,base=draw(0),g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(base,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.setIndex(indices);
  const targets:THREE.BufferAttribute[]=[];
  for(let i=0;i<=count;i++){
    const data=draw(i*dt);
    for(let j=0;j<data.length;j++)data[j]-=base[j];
    const shape=new THREE.BufferAttribute(data,3);shape.name='时刻 '+(i*dt).toFixed(2);targets.push(shape);
  }
  g.morphTargetsRelative=true;g.morphAttributes.position=targets;
  const material=new THREE.MeshBasicMaterial({vertexColors:true,color:new THREE.Color(2.6,2.4,2.25),
    side:doubleSided?THREE.DoubleSide:THREE.FrontSide,toneMapped:false});
  const mesh:THREE.Mesh=new THREE.Mesh(g,material);mesh.name=name;mesh.frustumCulled=false;
  const weights=mesh.morphTargetInfluences!,fast=gpu?gpuSkyMotion(g,material):null;
  /** 保留同一对象和世界变换，仅在导出时换回完整的 glTF 形态键与标准材质。 */
  function exportMode(enabled:boolean):void{
    if(!fast)return;
    mesh.geometry=enabled?g:fast.geometry;mesh.material=enabled?material:fast.material;
  }
  exportMode(false);
  const previous=new Int16Array(4);let hasWeights=false;
  /** 只写当前局部曲线的支撑节点，零面积的首尾停放在同一位置。 */
  function setTime(seconds:number,exporting:boolean):void {
    mesh.visible=exporting||(seconds>0&&seconds<duration);
    if((!fast||exporting)&&hasWeights){
      // 仅前一段样条的四个槽可能非零，因而停放的焰火无需不断抹掉整列形态键。
      for(let j=0;j<4;j++)weights[previous[j]]=0;
      hasWeights=false;
    }
    if(seconds<=0||seconds>=duration)return;
    const position=seconds/dt,k=Math.floor(position),u=position-k,u2=u*u,u3=u2*u;
    const a=Math.max(0,k-1),b=k,c=Math.min(count,k+1),d=Math.min(count,k+2);
    const wa=(1-u)**3/6,wb=(4-6*u2+3*u3)/6,wc=(1+3*u+3*u2-3*u3)/6,wd=u3/6;
    if(fast&&!exporting){fast.stages.set(a,b,c,d);fast.mix.set(wa,wb,wc,wd);}
    else{
      weights[a]+=wa;weights[b]+=wb;weights[c]+=wc;weights[d]+=wd;
      previous[0]=a;previous[1]=b;previous[2]=c;previous[3]=d;hasWeights=true;
    }
  }
  return {mesh,setTime,exportMode};
}

/** 按笔顺为两岸分配交错像素，朝向不同的灯珠在固定空间里各自拼成正字。 */
function pixels():Pixel[]{
  const lights:Pixel[]=[];
  for(const [row,line] of glyphRows.entries())for(let col=0;col<line.length;col++){
    if(line[col]!=='#')continue;
    const n=lights.length,side=(col+row)%2===0?1:-1;
    let stroke:number;
    if(col<35){stroke=row>=27?.24+(col-6)/29*.11:col<=19?.02+(row-3)/25*.1:.14+(col-18)/14*.10;}
    else if(col<49){stroke=.36+row*.008;}
    else{stroke=row<10?.49+(col-49)*.004+(row-3)*.008:.59+(row-9)*.013+(col-49)*.005;}
    lights.push({x:(5+col*3-116)*.066,y:(58-(4+row*3))*.065,side,stroke,phase:TAU*noise(n+31),u:noise(n*1.33+3),lane:n%3});
  }
  return lights;
}

/** 每个灯位独立经历水面起伏、三股光带交织、逐笔聚字和随风散场。 */
function flight(p:Pixel,t:number):{at:Point; size:number; gold:number; aim:number}{
  const u=p.u,a=p.phase,l=p.lane,delay=.30+u*.98+l*.32;
  const lift=ease(t,delay,delay+3.85),braid=ease(t,6.4+u*.65,9.1+u*.55);
  const rank=TAU*(u*1.24+l/3)+t*.54;
  const dock:Point=[(u-.5)*20.8,-.43+.06*Math.cos(a),.87*Math.sin(a)];
  const silk:Point=[(u-.5)*23.1+1.4*Math.sin(rank*.63),8.4+3.2*Math.sin(rank)+1.5*l,1.75*Math.cos(rank)+.22*Math.sin(a+t)];
  const swirl:Point=[(7.0+.69*l+1.7*Math.sin(2*a+l))*Math.cos(a+t*.26)+1.1*Math.sin(rank),18.4+(2.7+l*.58)*Math.sin(a+t*.26)+.77*Math.sin(2*a+l)+.55*l,2.6*Math.sin(rank)+l*.26];
  let at=blend(blend(dock,silk,lift),swirl,braid);
  const ink=ease(t,8.2+3.38*p.stroke,11.8+3.84*p.stroke);
  const letter:Point=[p.side*p.x+.014*Math.sin(a+t*.70),23.25+p.y+.023*Math.cos(a+t*.49),
    p.side*(.43+.19*Math.cos(p.x*.30))+.025*Math.sin(a+t*.58)];
  at=blend(at,letter,ink);
  const peel=ease(t,18.8+2.75*(1-p.stroke)+u*.46,24.0+2.6*(1-p.stroke));
  const down=ease(t,23.9+u*2.6,30.6+u);
  const sweep:Point=[(u-.5)*25.2+2.3*Math.cos(rank),16.7+3.9*Math.sin(rank*.89)+2.2*l,2.45*Math.cos(rank)];
  at=blend(blend(at,sweep,peel),dock,down);
  const power=ease(t,delay-.32,delay+.71)*(1-ease(t,28.1+u*1.85,30.8+u));
  const alongStroke=Math.pow(.5+.5*Math.cos(TAU*(p.stroke-t*.28)),8);
  const shimmer=.90+.11*Math.sin(a+t*1.39)+.12*Math.cos(p.x*.51-t*1.62)+(ink*(1-peel))*.39*alongStroke;
  return {at,size:power*(.081+.009*Math.cos(a))*shimmer,gold:ink*(1-.93*peel),aim:ink*(1-peel)};
}

/** 每盏灯的冷暖两枚透镜沿同一轨迹交接亮度；聚字时分别朝向两岸，绕行有真实视差。 */
function fleet(gpu:boolean):{motion:Motion;count:number}{
  const lamps=pixels(),colors:number[]=[],indices:number[]=[],sides=6,vertices=sides+1;
  for(const [i,p] of lamps.entries())for(let optic=0;optic<2;optic++){
    const color=new THREE.Color(optic?(i%8===0?'#ffcd83':'#fff0cb'):['#80e1e9','#aca4fa','#b8eaff'][p.lane]);
    for(let j=0;j<vertices;j++)colors.push(color.r,color.g,color.b);
    const start=(2*i+optic)*vertices;
    for(let j=0;j<sides;j++){
      const b=start+1+j,c=start+1+(j+1)%sides;indices.push(start,p.side>0?b:c,p.side>0?c:b);
    }
  }
  const motion=animatedGeometry('无人机灯阵 · 上海',colors,indices,32.5,.48,t=>{
    const positions=new Float32Array(colors.length);let ptr=0;
    for(const p of lamps){
      const {at,size,gold,aim}=flight(p,t);
      for(let optic=0;optic<2;optic++){
        const factor=optic?Math.sqrt(gold):Math.sqrt(1-gold),r=size*factor;
        const cz=at[2]+p.side*(optic?.014:-.014);
        positions[ptr++]=at[0];positions[ptr++]=at[1];positions[ptr++]=cz+p.side*r*(.1+.46*(1-aim));
        for(let k=0;k<sides;k++){const angle=TAU*k/sides;
          positions[ptr++]=at[0]+r*Math.cos(angle);positions[ptr++]=at[1]+r*Math.sin(angle);positions[ptr++]=cz;
        }
      }
    }
    return positions;
  },false,gpu);
  motion.mesh.userData.droneCount=lamps.length;return {motion,count:lamps.length};
}

/** 建立每一簇星火的个体方向、二次分叉、蓄光时间与色温。 */
function trails(cue:Burst):Trail[]{
  const n={palm:30,peony:76,willow:57,aster:46}[cue.kind],list:Trail[]=[];
  for(let i=0;i<n;i++){
    const key=i*5.83+cue.seed,azimuth=i*2.399963+noise(key)*.27;
    let elevation=Math.asin(1-2*(i+.5)/n);
    if(cue.kind==='palm')elevation=.12+noise(key+1)*.99;
    if(cue.kind==='willow')elevation=-.17+noise(key+1)*1.36;
    const palette=cue.kind==='peony'?['#f36691','#ff8f9b','#ffccae']:cue.kind==='aster'?['#8ee3ff','#c6a5ff','#ebf6ff']:
      cue.kind==='willow'?['#e0a251','#ffcc81','#e7b462']:['#ffc086','#ffdbad','#f4935c'];
    const branch:Trail={azimuth,elevation,speed:(.76+.34*noise(key+2))*cue.size,duration:(cue.kind==='willow'?3.3:cue.kind==='palm'?2.65:1.94)*(.77+.40*noise(key+3)),drift:(noise(key+4)-.33)*.48,
      delay:.19*noise(key+5),tint:new THREE.Color(palette[i%palette.length]),daughter:false};
    list.push(branch);
    if(i%3===0 && cue.kind!=='palm')list.push({...branch,daughter:true,tint:new THREE.Color('#ffedb6')});
  }
  return list;
}
/** 星屑先沿初始方向展开，再受减速、下坠与横风影响；次级火星从母轨迹侧面分出。 */
function sparkAt(cue:Burst,s:Trail,t:number):Point{
  const drag=1-Math.exp(-1.67*t),cr=Math.cos(s.elevation),side=s.azimuth;
  const x=Math.cos(side)*cr*s.speed*drag,y=Math.sin(s.elevation)*s.speed*drag,z=Math.sin(side)*cr*s.speed*drag;
  const fork=s.daughter?Math.max(0,t-.68):0;
  return [x+s.drift*t*t*.20+Math.cos(side+1.33)*fork*.48,y-(cue.kind==='willow'?.43:.33)*t*t+.10*fork,z+Math.sin(side+1.33)*fork*.44];
}
/** 连续截面形成真正弯曲的光丝，各自缩短、闪断和消失；升空彗尾也由沿途历史位置生成。 */
function burst(cue:Burst,gpu:boolean):Motion {
  const particles=trails(cue),bands=9,colors:number[]=[],indices:number[]=[];
  const lead=1.53,tail=4.65,duration=lead+tail;
  // 前两根光丝是升空尾迹与中心闪光，其余光丝对应各自的飞行曲线。
  for(let i=-2;i<particles.length;i++){
    const tint=i<0?new THREE.Color(i===-2?'#ffd48d':'#fff3d0'):particles[i].tint;
    for(let j=0;j<bands;j++){
      const u=j/(bands-1),light=i<0?.38+.62*u:.18+.82*u;
      for(let s=0;s<4;s++)colors.push(tint.r*light,tint.g*light,tint.b*light);
      if(!j)continue;
      const p=(i+2)*bands*4+j*4;
      for(let k=0;k<4;k++){const a=p-4+k,b=p-4+(k+1)%4;indices.push(a,b,a+4,b,b+4,a+4);}
    }
  }
  const path=animatedGeometry('烟花 · '+({palm:'棕榈',peony:'双层牡丹',willow:'垂柳',aster:'碎银'}[cue.kind])+' '+cue.seed,colors,indices,duration,.155,local=>{
    const t=local-lead,positions=new Float32Array(colors.length);let ptr=0;
    for(let i=-2;i<particles.length;i++){
      const s=i>=0?particles[i]:null;
      for(let j=0;j<bands;j++){
        const u=j/(bands-1);let point:Point,radius:number;
        if(i===-2){
          const a=THREE.MathUtils.clamp((local-(1-u)*.42)/lead,0,1);
          point=[-.88*(1-a)+Math.sin(a*Math.PI)*.40,-9.8*(1-a)**1.40,.52*(1-a)];
          radius=.044*(.24+.76*u)*ease(local,0,.22)*(1-ease(t,0,.13));
        }else if(!s){
          point=[0,(u-.5)*.27,0];radius=.17*Math.sin(Math.PI*u)*ease(t,-.06,.10)*(1-ease(t,.10,.36));
        }else{
          const age=t-s.delay,lifespan=s.duration,history=(cue.kind==='willow'?.82:cue.kind==='palm'?.61:.37);
          const past=Math.max(0,age-(1-u)*history);point=sparkAt(cue,s,past);
          const birth=s.daughter?.67:0;
          const blink=.64+.36*Math.sin(17*past+s.azimuth*13);
          radius=(s.daughter?.025:.040)*(.33+.67*u)*ease(past,birth,birth+.12)*(1-ease(age,lifespan*.56,lifespan))*(s.daughter||cue.kind==='willow'?blink:1);
        }
        // 四边管采用非共面的菱形截面，侧看和俯看都能辨认每条拖尾。
        positions[ptr++]=point[0]+radius;positions[ptr++]=point[1];positions[ptr++]=point[2];
        positions[ptr++]=point[0];positions[ptr++]=point[1]+radius*.54;positions[ptr++]=point[2]+radius;
        positions[ptr++]=point[0]-radius;positions[ptr++]=point[1];positions[ptr++]=point[2];
        positions[ptr++]=point[0];positions[ptr++]=point[1]-radius*.54;positions[ptr++]=point[2]-radius;
      }
    }
    return positions;
  },true,gpu);
  path.mesh.position.set(...cue.center);
  return path;
}

export interface SkyShow {root:THREE.Group;reflections:THREE.Vector4[];swarm:THREE.Mesh;animate:(time:number)=>void;count:number;setExportMode:(value:boolean)=>void;}
/** 雕塑和字阵固定在江面空间；两岸均可看正字，摄像机不驱动任何表演道具。 */
export function skyShow(gpu=false):SkyShow{
  const root=new THREE.Group(),{motion,count}=fleet(gpu);root.name='黄浦江 · 流光与焰火';
  motion.mesh.position.set(-1.25,0,-1.73);root.add(motion.mesh);
  const suite=BURSTS.map(cue=>({cue,track:burst(cue,gpu)}));
  for(const {track} of suite)root.add(track.mesh);
  const reflections=BURSTS.map(c=>new THREE.Vector4(0,0,0,c.center[0]));
  const tint:Record<Kind,Point>={palm:[1.4,.74,.29],willow:[1.3,.87,.38],peony:[1.3,.22,.43],aster:[.50,.85,1.4]};
  let exporting=false,lastTime=NaN;
  /** 时间可前后跳转；所有焰火均从自己的起始时刻独立取样。 */
  function animate(time:number):void{
    const t=THREE.MathUtils.euclideanModulo(time,PERIOD);
    if(t===lastTime)return;lastTime=t;
    motion.setTime(t,exporting);
    for(const [i,{cue,track}] of suite.entries()){
      const age=t-cue.at;track.setTime(age+1.53,exporting);
      const power=ease(age,-.08,.16)*Math.exp(-Math.max(0,age)*1.32);
      const [r,g,b]=tint[cue.kind];reflections[i].set(r*power,g*power,b*power,cue.center[0]);
    }
  }
  animate(0);return {root,reflections,swarm:motion.mesh,animate,count,setExportMode:(value:boolean)=>{
    if(value===exporting)return;
    exporting=value;lastTime=NaN;motion.exportMode(value);for(const {track} of suite)track.exportMode(value);
  }};
}
