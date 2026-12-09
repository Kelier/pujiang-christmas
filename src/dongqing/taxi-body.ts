import * as THREE from 'three';
import {ModelKit,type Point3} from './kit';
import {architecturalProbe} from './architectural-surfaces';

const PAINT=['#49968e','#b99647','#93483d','#568391','#c6a762','#649287'];
export const TAXI_SIZE={x:1.04,y:1.31,z:1.23,baseY:.031};
export const TAXI_LAMP={x:.281,z:.867,rear:-.878,y:.338};
const CHROME='#acb3ae',SEAL='#2c3231',TRIM='#3a4343';
const CAR_PAINT=new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.275,metalness:.40,clearcoat:1,
  clearcoatRoughness:.105,ior:1.5,envMapIntensity:1.18,side:THREE.DoubleSide});
const GLASS=new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.135,metalness:.035,clearcoat:.80,clearcoatRoughness:.065,
  specularIntensity:1,ior:1.52,envMapIntensity:.76,transparent:true,opacity:.39,depthWrite:false,side:THREE.DoubleSide});
const LENS=new THREE.MeshPhysicalMaterial({color:'#c7d5da',roughness:.10,metalness:.025,clearcoat:.96,clearcoatRoughness:.060,
  ior:1.49,envMapIntensity:1.2,transparent:true,opacity:.18,depthWrite:false,side:THREE.FrontSide});
CAR_PAINT.name='出租车 · 金属底漆与烤漆清漆层';GLASS.name='出租车 · 略带青灰色的汽车安全玻璃';GLASS.forceSinglePass=true;
LENS.name='出租车 · 压制树脂灯罩';
type Section=[number,number,number,number,number];
const SECTIONS:Section[]=[[-.894,.314,.212,.327,.354],[-.855,.378,.188,.372,.399],[-.76,.413,.163,.397,.417],
  [-.54,.431,.153,.407,.433],[-.22,.441,.145,.415,.439],[.17,.441,.145,.416,.447],
  [.48,.436,.154,.409,.435],[.67,.417,.161,.391,.408],[.79,.393,.171,.365,.383],[.868,.355,.191,.321,.346]];
/** 分开建出辐条上缘的实轮拱、肩线和有轻微拱度的车盖，前后保险杠顺着截面收进。 */
function bodywork():THREE.BufferGeometry{
  const pos:number[]=[],color:number[]=[],indices:number[]=[];
  const sections:Section[]=[];
  for(let i=1;i<SECTIONS.length;i++){
    const a=SECTIONS[i-1],b=SECTIONS[i],steps=Math.ceil((b[0]-a[0])/.046);
    for(let j=0;j<steps;j++){
      const t=j/steps;sections.push(a.map((v,axis)=>THREE.MathUtils.lerp(v,b[axis],t)) as Section);
    }
  }
  sections.push(SECTIONS[SECTIONS.length-1]);
  for(const [z,w,low,shoulder,top] of sections){
    const wheelDist=Math.min(Math.abs(z+.539),Math.abs(z-.526));
    const cut=wheelDist<.181?Math.max(low,.193+Math.sqrt(.181*.181-wheelDist*wheelDist)):low;
    const profile=[[-w*.80,low],[-w*.958,cut],[-w,Math.max(cut+.008,shoulder-.072)],[-w,shoulder-.021],[-w*.96,shoulder+.002],
      [-w*.77,top-.011],[-w*.44,top+.002],[0,top+.007],[w*.44,top+.002],[w*.77,top-.011],[w*.96,shoulder+.002],
      [w,shoulder-.021],[w,Math.max(cut+.008,shoulder-.072)],[w*.958,cut],[w*.80,low]];
    for(const [x,y] of profile){
      pos.push(x,y,z);
      const v=.87+.13*THREE.MathUtils.smoothstep(y,.16,top);
      color.push(v,v,v);
    }
  }
  const n=15;
  for(let i=1;i<sections.length;i++)for(let j=0;j<n;j++){
    const a=(i-1)*n+j,b=(i-1)*n+(j+1)%n;indices.push(a,a+n,b,b,a+n,b+n);
  }
  for(let j=1;j<n-1;j++){indices.push(0,j,j+1);const e=(sections.length-1)*n;indices.push(e,e+j+1,e+j);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));g.setIndex(indices);g.computeVertexNormals();return g;
}

/** 分段玻璃向外微弯，前风挡受光时能呈现从车顶到引擎盖的不同反射角。 */
function windshield(k:ModelKit,front:boolean):void{
  const sign=front?1:-1,w0=front?.356:.353,w1=front?.294:.297;
  const y0=front?.455:.445,y1=front?.678:.651,z0=front?.462:-.546,z1=front?.135:-.260;
  const pos:number[]=[],idx:number[]=[],nx=10,ny=3;
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
    const v=j/ny,u=i/nx*2-1;
    pos.push(u*THREE.MathUtils.lerp(w0,w1,v),THREE.MathUtils.lerp(y0,y1,v)+.008*(1-u*u),
      THREE.MathUtils.lerp(z0,z1,v)+sign*(.013+.015*Math.sin(Math.PI*v))*(1-u*u));
    if(i&&j){const b=j*(nx+1)+i;idx.push(b-nx-2,b-nx-1,b-1,b-1,b-nx-1,b);}
  }
  if(sign<0)idx.reverse();
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
  k.mesh(g,0,0,0,front?'#adbdba':'#a1b5b8',{finish:'glass'});
  k.beam([-w0,y0,z0],[w0,y0,z0],.008,SEAL,7);
  if(!front){
    for(let j=1;j<6;j++){
      const t=j/7,w=THREE.MathUtils.lerp(w0,w1,t)*.92,y=THREE.MathUtils.lerp(y0,y1,t)+.004,z=THREE.MathUtils.lerp(z0,z1,t)-.012;
      k.beam([-w,y,z],[0,y+.006,z-.013],.0018,'#887363',4);k.beam([0,y+.006,z-.013],[w,y,z],.0018,'#887363',4);
    }
  }else{
    for(const x of [-.174,.137]){
      k.beam([x-.04,.448,.463],[x+.052,.469,.449],.0055,SEAL,6);
      k.beam([x-.034,.465,.452],[x+.124,.472,.442],.0054,TRIM,5);
    }
  }
}
/** 双曲顶板的四角与 A/C 柱相接，前后风挡上方留薄薄的压边。 */
function roofSkin():THREE.BufferGeometry{
  const strips=[[.163,.279,.670],[.142,.295,.679],[.074,.306,.689],[-.055,.309,.693],
    [-.179,.308,.682],[-.250,.300,.661],[-.277,.286,.651]];
  const vertices:number[]=[],triangles:number[]=[],nx=12;
  for(const [j,[z,w,y]] of strips.entries())for(let i=0;i<=nx;i++){
    const u=i/nx*2-1;
    vertices.push(u*w,y+.022*(1-u*u),z);
    if(i&&j){const n=j*(nx+1)+i;triangles.push(n-nx-2,n-nx-1,n-1,n-1,n-nx-1,n);}
  }
  const outer:number[]=[];
  for(let i=0;i<=nx;i++)outer.push(i);
  for(let j=1;j<strips.length;j++)outer.push(j*(nx+1)+nx);
  for(let i=nx-1;i>=0;i--)outer.push((strips.length-1)*(nx+1)+i);
  for(let j=strips.length-2;j>0;j--)outer.push(j*(nx+1));
  const bottom=vertices.length/3;
  for(const index of outer)vertices.push(vertices[index*3],vertices[index*3+1]-.016,vertices[index*3+2]);
  for(let i=0;i<outer.length;i++){
    const next=(i+1)%outer.length;triangles.push(outer[i],bottom+i,outer[next],outer[next],bottom+i,bottom+next);
    if(i>0&&i<outer.length-1)triangles.push(bottom,bottom+i+1,bottom+i);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex(triangles);g.computeVertexNormals();return g;
}
/** 车顶只覆盖顶板；玻璃后的座椅、方向盘和衣着明确的司机真实占据座舱。 */
function cabin(k:ModelKit,paint:string,index:number):void{
  k.mesh(roofSkin(),0,0,0,paint,{finish:'ceramic'});
  k.box(0,.423,-.010,.693,.030,.936,'#424448',{finish:'fabric'});
  k.sphere(0,.444,.321,.329,.045,.093,'#4c504f');
  k.box(0,.467,-.405,.640,.037,.103,'#4c504e',{finish:'fabric'});
  for(const side of [-1,1]){
    const c=(x:number,y:number,z:number):Point3=>[side*x,y,z];
    k.beam(c(.354,.448,.462),c(.296,.677,.140),.023,paint,8);
    k.beam(c(.297,.677,.14),c(.298,.661,-.250),.018,paint,7);
    k.beam(c(.298,.661,-.250),c(.356,.447,-.545),.031,paint,8);
    k.beam(c(.349,.456,-.087),c(.303,.669,-.091),.019,SEAL,7);
    k.beam(c(.358,.449,-.511),c(.360,.449,.438),.009,CHROME,6);
    const glazing=(corners:Point3[]):void=>{
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(corners.flat(),3));
      g.setIndex(side>0?[0,1,2,0,2,3]:[2,1,0,3,2,0]);g.computeVertexNormals();k.mesh(g,0,0,0,'#a2b7b7',{finish:'glass'});
    };
    glazing([c(.356,.454,-.496),c(.299,.651,-.244),c(.303,.670,-.106),c(.353,.454,-.104)]);
    glazing([c(.354,.454,-.067),c(.303,.668,-.069),c(.295,.670,.138),c(.354,.454,.422)]);
    for(const z of [.053,-.240]){
      const cloth=index%3===0?'#69625c':'#5a5956';
      k.sphere(side*.166,.418,z,.118,.047,.105,cloth,{finish:'fabric'});
      k.sphere(side*.166,.474,z-.064,.111,.099,.043,cloth,{finish:'fabric',rx:-.10});
      k.sphere(side*.166,.570,z-.062,.062,.042,.031,cloth,{finish:'fabric'});
    }
  }
  // 司机低于顶棚，脸和肩部与后方座枕分层，前风挡不再由车漆封死。
  k.sphere(-.168,.505,.073,.085,.087,.061,index%2?'#43545b':'#3e515c',{finish:'fabric'});
  k.sphere(-.169,.600,.073,.051,.060,.049,'#b28c70');k.sphere(-.169,.632,.071,.052,.031,.049,'#51463b');
  for(const sign of [-1,1])k.beam([-.170+sign*.061,.528,.107],[-.168+sign*.049,.486,.200],.019,'#525b59',7);
  const wheel=new THREE.TorusGeometry(.052,.008,6,18);wheel.rotateX(-.62);k.mesh(wheel,-.162,.491,.211,SEAL);
  windshield(k,true);windshield(k,false);
}
/** 车头灯是嵌进翼子板的双单元灯组，具有暗色内胆、镀铬反光碗及保护罩。 */
function lamps(k:ModelKit):void{
  for(const sign of [-1,1]){
    const x=sign*TAXI_LAMP.x,y=TAXI_LAMP.y,z=TAXI_LAMP.z;
    k.sphere(x,y,z-.009,.111,.047,.029,'#565d59',{ry:sign*.16,rz:sign*.076,finish:'metal'});
    for(const [j,offset] of [-.037,.042].entries()){
      const lx=x+sign*offset,lz=z-.002-sign*(lx-x)*.18,r=j?.033:.038;
      k.cylinder(lx,y+.003,lz+.013,r,r*.86,.025,'#c0c3b7',14,{rx:Math.PI*.5,finish:'metal'});
      k.cylinder(lx,y+.003,lz+.027,r*.78,r*.78,.013,j?'#b7b8a4':'#8b9893',14,{rx:Math.PI*.5,finish:'metal'});
      k.sphere(lx,y+.002,lz+.036,r*.61,r*.61,.013,j?'#fff1cf':'#fff0ce',{glow:j?1.25:2.75});
    }
    k.beam([x-sign*.079,y-.024,z+.023],[x+sign*.055,y-.021,z+.010],.006,'#ffebc4',6,.75);
    k.sphere(x+sign*.090,y+.006,z-.002,.016,.023,.017,'#dc9254',{glow:.50});
    const tx=sign*.290,tz=TAXI_LAMP.rear;
    k.sphere(tx,.343,tz,.110,.035,.024,'#862f2f',{ry:-sign*.13,finish:'ceramic'});
    k.beam([tx-sign*.067,.347,tz-.022],[tx+sign*.048,.352,tz-.021],.012,'#fa5038',7,1.25);
    k.beam([tx+sign*.048,.352,tz-.021],[tx+sign*.077,.360,tz+.004],.012,'#e93935',7,.75);
    k.sphere(tx-sign*.070,.330,tz-.013,.017,.009,.008,'#c9bfa9');
  }
  k.group('出租车灯组 · 透明灯罩',()=>{for(const sign of [-1,1]){
    k.sphere(sign*TAXI_LAMP.x,.340,TAXI_LAMP.z+.019,.110,.043,.031,'#ffffff',{ry:sign*.16,rz:sign*.076});
  }});
}
/** 钢圈、轮胎侧墙和轮拱唇各有厚度，侧灯和门把手与车门使用相同的局部基准。 */
function wheelsAndDoors(k:ModelKit,side:number,paint:string):void{
  const c=(x:number,y:number,z:number):Point3=>[side*x,y,z];
  k.beam(c(.432,.255,-.355),c(.435,.253,.345),.009,'#b7b9ac',7);
  for(const z of [-.106,.391])k.beam(c(.438,.402,z),c(.432,.204,z-.025),.0037,'#485451',6);
  for(const z of [-.32,.056]){
    k.beam(c(.440,.378,z-.045),c(.442,.378,z+.027),.009,'#abb2aa',7);
  }
  k.beam(c(.343,.455,.301),c(.423,.474,.282),.014,SEAL,7);
  k.sphere(...c(.447,.473,.277),.054,.032,.060,paint,{finish:'ceramic'});
  k.sphere(...c(.449,.475,.238),.044,.022,.012,'#a5b5af',{finish:'metal'});
  for(const z of [-.539,.526]){
    k.cylinder(side*.418,.197,z,.172,.172,.087,'#25292a',26,{rz:Math.PI/2});
    k.cylinder(side*.463,.197,z,.125,.129,.012,'#343a3c',24,{rz:Math.PI/2});
    k.cylinder(side*.470,.197,z,.107,.111,.014,'#949d98',24,{rz:Math.PI/2,finish:'metal'});
    k.cylinder(side*.478,.197,z,.092,.095,.013,'#515b5e',20,{rz:Math.PI/2,finish:'metal'});
    for(let j=0;j<8;j++){
      const a=j*Math.PI/4;
      k.beam(c(.489,.197+.029*Math.sin(a),z+.029*Math.cos(a)),c(.489,.197+.089*Math.sin(a+.19),z+.089*Math.cos(a+.19)),.011,'#b8bcb4',6);
    }
    k.cylinder(side*.490,.197,z,.034,.034,.014,'#aeb3a8',12,{rz:Math.PI/2,finish:'metal'});
  }
}
/** 以可导出的清漆、略透的车窗和可见驾驶室构造一辆上海三厢出租车。 */
export function buildTaxi(index:number):THREE.Group{
  GLASS.envMap=architecturalProbe('street');
  const k=new ModelKit(),paint=PAINT[index%PAINT.length];k.mesh(bodywork(),0,0,0,paint,{finish:'ceramic'});
  cabin(k,paint,index);
  for(const side of [-1,1])wheelsAndDoors(k,side,paint);
  lamps(k);
  k.box(0,.293,.867,.328,.065,.025,'#2d3637');
  for(let j=0;j<4;j++)k.box(0,.269+j*.015,.883,.308,.004,.009,'#a7ada4',{finish:'metal'});
  k.box(0,.236,.860,.311,.055,.019,'#374041');
  k.beam([-.309,.260,.848],[.309,.260,.848],.007,'#b6b5a5',7);
  for(const side of [-1,1])k.box(0,.244,side*(side>0?.887:.898),.156,.040,.008,'#4790a4');
  k.box(0,.723,-.033,.241,.018,.128,'#52605b');
  k.box(0,.752,-.035,.225,.050,.106,'#c7c5a2',{glow:.25});
  k.sphere(0,.773,-.035,.115,.013,.053,'#dcd9b0',{glow:.25});
  k.sign('TAXI',0,.753,.019,.189,.039,{ink:'#264536',paper:'#cac9a5'});
  k.sign('TAXI',0,.753,-.089,.189,.039,{ry:Math.PI,ink:'#264536',paper:'#cac9a5'});
  const result=k.finish('出租车 '+(index+1));
  result.traverse(obj=>{
    if(!(obj instanceof THREE.Mesh)||Array.isArray(obj.material))return;
    if(obj.parent?.name==='出租车灯组 · 透明灯罩'){obj.material=LENS;obj.castShadow=false;obj.renderOrder=2;}
    else if(obj.material.userData.architecturalFinish==='glass'||obj.material.name==='幕墙玻璃'){obj.material=GLASS;obj.castShadow=false;obj.renderOrder=2;}
    else if(obj.material.userData.architecturalFinish==='ceramic'||obj.material.name==='釉面与烤漆')obj.material=CAR_PAINT;
  });
  result.scale.set(TAXI_SIZE.x,TAXI_SIZE.y,TAXI_SIZE.z);return result;
}
