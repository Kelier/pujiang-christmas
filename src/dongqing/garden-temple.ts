import * as THREE from 'three';
import {threadTreeLights} from './tree-lights';
import { ModelKit,type PartOptions } from './kit';

type Point = [number,number,number];
type Plan = [number,number];
interface RoofPalette { tile:string[]; ridge:string; lip:string; soffit:string }
interface RoofFace { a:Plan; b:Plan; ra:Plan; rb:Plan }
const GOLD:RoofPalette={tile:['#c1973f','#cba34b','#c69e46','#d5ac54','#bd913d'],ridge:'#e1bc65',lip:'#dbb158',soffit:'#8d5b31'};
const GREY:RoofPalette={tile:['#434e4d','#4e5855','#535a54','#495251','#59605a'],ridge:'#626963',lip:'#72756b',soffit:'#583f30'};
const CLAY='#98523a';
const WOOD='#694328';
const WOOD_DARK='#433529';
const WHITE='#d9d4bd';
const STONE='#c3b9a4';
const IRON='#554e40';

/** 稳定的细部扰动使瓦垄、岸石与树叶保留自然的色差。 */
function noise(a:number,b:number):number{
  const v=Math.sin(a*83.271+b*31.73)*8281.305;
  return v-Math.floor(v);
}

/** 把若干面片与逐顶点色合并成可导出的真实几何。 */
class Skin {
  private xyz:number[]=[];
  private rgb:number[]=[];
  private faces:number[]=[];
  private readonly color=new THREE.Color();
  /** 在局部面片上写入一个独立着色顶点。 */
  vertex(p:Point,color:string):number{
    const id=this.xyz.length/3;this.xyz.push(...p);this.color.set(color);
    this.rgb.push(this.color.r,this.color.g,this.color.b);return id;
  }
  /** 写入按指定方向排列的三角面。 */
  triangle(a:number,b:number,c:number):void{this.faces.push(a,b,c);}
  /** 添加带独立棱线的四边形。 */
  quad(a:Point,b:Point,c:Point,d:Point,color:string):void{
    const ids=[a,b,c,d].map(v=>this.vertex(v,color));
    this.triangle(ids[0],ids[1],ids[2]);this.triangle(ids[0],ids[2],ids[3]);
  }
  /** 将材质颜色交给 ModelKit 的合批器。 */
  finish(k:ModelKit,finish:PartOptions['finish']='stone'):void{
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.xyz,3));g.setAttribute('color',new THREE.Float32BufferAttribute(this.rgb,3));
    g.setIndex(this.faces);g.computeVertexNormals();k.mesh(g,0,0,0,'#ffffff',{finish});
  }
}

/** 生成歇山或攒尖顶的一片弯曲瓦坡，外缘与翼角分别起翘。 */
function roofSurface(k:ModelKit,cx:number,cz:number,y:number,rise:number,lift:number,faces:RoofFace[],palette:RoofPalette,tiling:number):void{
  const skin=new Skin(),underside=new Skin(),eaveThickness=Math.max(.032,Math.min(.09,rise*.103));
  for(const [faceIndex,f] of faces.entries()){
    const w=Math.hypot(f.b[0]-f.a[0],f.b[1]-f.a[1]);
    const troughs=Math.max(5,Math.round(w/tiling)),columns=troughs*3,rows=7;
    /** 飞檐内侧连续下凹，最外层筒瓦的垄端向上挑出。 */
    function spot(u:number,t:number,ripple:number):Point{
      const ex=f.a[0]+(f.b[0]-f.a[0])*u,ez=f.a[1]+(f.b[1]-f.a[1])*u;
      const tx=f.ra[0]+(f.rb[0]-f.ra[0])*u,tz=f.ra[1]+(f.rb[1]-f.ra[1])*u;
      const tip=lift*Math.abs(2*u-1)**3.7*t**2.4;
      return [cx+tx+(ex-tx)*t,y+rise*(1-t)**1.64+tip+ripple*(.25+t*.75),cz+tz+(ez-tz)*t];
    }
    const ids:number[][]=[];
    for(let j=0;j<=rows;j++){
      const line:number[]=[];
      for(let i=0;i<=columns;i++){
        const roll=(i%3===1||i%3===2) ? tiling*.115 : 0;
        const p=spot(i/columns,j/rows,roll);
        const col=palette.tile[Math.floor(noise(Math.floor(i/3)+faceIndex*4,Math.floor(j/2))*palette.tile.length)];
        line.push(skin.vertex(p,col));
      }
      ids.push(line);
    }
    for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
      skin.triangle(ids[j][i],ids[j+1][i],ids[j+1][i+1]);
      skin.triangle(ids[j][i],ids[j+1][i+1],ids[j][i+1]);
    }
    // 檐口下是有厚度的封檐板，角梁与脊饰从屋身一直连到檐端。
    for(let i=0;i<columns;i++){
      const a=spot(i/columns,1,0),b=spot((i+1)/columns,1,0);
      const al:Point=[a[0],a[1]-eaveThickness,a[2]],bl:Point=[b[0],b[1]-eaveThickness,b[2]];
      skin.quad(a,b,bl,al,palette.lip);
      if(i%3===0)k.beam(a,spot((i+2)/columns,1,0),.012,palette.ridge,5);
    }
    for(let i=0;i<12;i++){
      const a=spot(i/12,1,0),b=spot((i+1)/12,1,0);
      const c=spot((i+1)/12,.68,0),d=spot(i/12,.68,0);
      a[1]-=eaveThickness;b[1]-=eaveThickness;c[1]-=eaveThickness;d[1]-=eaveThickness;
      underside.quad(a,b,c,d,palette.soffit);
    }
    for(let j=0;j<6;j++){
      const p=spot(0,j/6,.019),q=spot(0,(j+1)/6,.019);
      k.beam(p,q,Math.min(.043,Math.max(.021,tiling*.31)),palette.ridge,7);
    }
    const end=spot(0,1,.02),prev=spot(0,.92,.02);
    const tip:Point=[end[0]+(end[0]-prev[0])*.34,end[1]+Math.max(.045,lift*.49),end[2]+(end[2]-prev[2])*.34];
    k.beam(end,tip,.027,palette.ridge,6);
    k.sphere(tip[0],tip[1]+.008,tip[2],.027,.034,.027,palette.ridge);
  }
  skin.finish(k,palette===GOLD?'ceramic':'stone');underside.finish(k,'timber');
}

/** 矩形屋顶可以保留正脊，也可收成四角攒尖。 */
function rectRoof(k:ModelKit,x:number,z:number,y:number,w:number,d:number,ridge:number,rise:number,lift:number,p:RoofPalette,pitch=.13):void{
  const corners:Plan[]=[[-w/2,d/2],[w/2,d/2],[w/2,-d/2],[-w/2,-d/2]];
  const tops:Plan[]=[[-ridge/2,0],[ridge/2,0],[ridge/2,0],[-ridge/2,0]];
  roofSurface(k,x,z,y,rise,lift,corners.map((a,i)=>({a,b:corners[(i+1)%4],ra:tops[i],rb:tops[(i+1)%4]})),p,pitch);
  if(ridge>.01){
    const r=Math.min(.080,.043+rise*.025);
    k.beam([x-ridge/2,y+rise+.024,z],[x+ridge/2,y+rise+.024,z],r,p.ridge,10);
    for(const side of [-1,1]){
      const sx=x+side*ridge/2;
      k.beam([sx,y+rise+.04,z],[sx+side*.062,y+rise+.18,z],r*.73,p.ridge,7);
      k.sphere(sx+side*.046,y+rise+.159,z,.053,.072,.047,p.ridge);
    }
  }
}

/** 根据六边形截面生成向上卷起的江南亭顶。 */
function pavilionRoof(k:ModelKit,x:number,z:number,y:number,r:number,rise:number,lift:number):void{
  const corners:Plan[]=Array.from({length:6},(_,i)=>[Math.sin(Math.PI/6+i*Math.PI/3)*r,Math.cos(Math.PI/6+i*Math.PI/3)*r]);
  roofSurface(k,x,z,y,rise,lift,corners.map((a,i)=>({a,b:corners[(i+1)%6],ra:[0,0],rb:[0,0]})),GREY,.098);
}

/** 沿指定朝向摆放窗、扇、护栏等平行于立面的构件。 */
function faceBox(k:ModelKit,x:number,z:number,y:number,a:number,offset:number,width:number,height:number,depth:number,color:string,glow=0):void{
  k.box(x+Math.sin(a)*offset,y,z+Math.cos(a)*offset,width,height,depth,color,{ry:a,glow});
}

/** 一组有内外出跳的斗、栱和昂，位于真正的受力柱位。 */
function bracket(k:ModelKit,x:number,y:number,z:number,scale:number,temple:boolean):void{
  const base=temple?'#795235':'#624233',edge=temple?'#b6884a':'#986047';
  k.box(x,y,z,.23*scale,.13*scale,.23*scale,base);
  for(const [i,w] of [.36,.51,.68].entries()){
    const yy=y+(.10+i*.065)*scale;
    k.box(x,yy,z,w*scale,.077*scale,.12*scale,i%2?base:edge);
    k.box(x,yy+.036*scale,z,.12*scale,.071*scale,w*scale,base);
    for(const sign of [-1,1])k.box(x+sign*(w*.39)*scale,yy+.06*scale,z,.09*scale,.08*scale,.15*scale,edge);
  }
}

/** 将木柱稳稳落在莲瓣石柱础上。 */
function post(k:ModelKit,x:number,z:number,bottom:number,top:number,r:number,temple:boolean):void{
  k.cylinder(x,bottom+.037,z,r*1.58,r*1.68,.074,temple?STONE:'#9f9988',10);
  k.cylinder(x,bottom+.099,z,r*1.29,r*1.52,.068,temple?'#d9ceb4':'#b7ad98',10);
  k.cylinder(x,(top+bottom+.12)/2,z,r*.88,r,top-bottom-.12,temple?'#955339':'#833e2b',12);
  k.cylinder(x,top-.045,z,r*1.15,r*1.07,.09,'#69422f',10);
}

/** 木隔扇保留竖梃、横档与独立透光窗面。 */
function screen(k:ModelKit,x:number,z:number,bottom:number,w:number,h:number,angle:number,lit:boolean):void{
  const c=Math.cos(angle),s=Math.sin(angle);
  faceBox(k,x,z,bottom+h/2,angle,0,w,h,.072,WOOD);
  faceBox(k,x,z,bottom+h*.65,angle,.048,w*.82,h*.51,.026,lit?'#b29a67':'#676e5e',lit ? .28 : 0);
  faceBox(k,x,z,bottom+h*.23,angle,.052,w*.79,h*.30,.042,'#704c36');
  for(const t of [-.34,-.16,.02,.20,.36]){
    faceBox(k,x+c*w*t,z-s*w*t,bottom+h*.65,angle,.078,.022,h*.535,.033,WOOD_DARK);
  }
  for(const f of [.48,.65,.82])faceBox(k,x,z,bottom+h*f,angle,.081,w*.84,.026,.036,WOOD_DARK);
}

/** 在木构殿堂的四周布置进深、隔扇、立柱和檐下斗栱。 */
function hallBody(k:ModelKit,x:number,z:number,base:number,w:number,d:number,h:number,bays:number):void{
  k.box(x,base+.044,z,w+.33,.088,d+.29,STONE);
  k.box(x,base+.13,z,w+.22,.087,d+.18,'#d3c8aa');
  k.box(x,base+h*.49,z,w*.81,h*.80,d*.73,'#6e452f');
  for(const side of [-1,1]){
    const zz=z+side*d*.463;
    for(let i=0;i<=bays;i++){
      const xx=x+w*(i/bays-.5);
      post(k,xx,zz,base+.17,base+h-.18,.069,true);
      bracket(k,xx,base+h-.17,zz,.62,true);
    }
    for(let i=0;i<bays;i++){
      const xx=x+w*((i+.5)/bays-.5);
      screen(k,xx,z+side*d*.371,base+.21,w/bays*.88,h-.52,side===1?0:Math.PI,i%3!==0);
    }
    k.box(x,base+h-.047,zz,w+.22,.12,.148,'#97683a');
    k.box(x,base+h+.026,zz,w+.27,.041,.156,'#b99752');
  }
  for(const side of [-1,1]){
    const xx=x+side*w*.5;
    post(k,xx,z,base+.17,base+h-.18,.068,true);
    bracket(k,xx,base+h-.17,z,.61,true);
    k.box(xx,base+h-.04,z,.145,.13,d+.10,WOOD);
    for(const t of [-.25,.25])screen(k,x+side*w*.408,z+d*t,base+.21,d*.38,h-.52,side*Math.PI/2,true);
  }
}

/** 静安宝塔的金刚宝座式塔刹，由中央宝塔与四角小塔组成。 */
function smallStupa(k:ModelKit,x:number,z:number,bottom:number,s:number,large:boolean):void{
  const gold='#d9ae50',bright='#e8c673';
  for(const [h,top,base,thick] of [[.075,.265,.29,.15],[.23,.264,.25,.16],[.335,.20,.267,.07],[.413,.13,.21,.09]]){
    k.cylinder(x,bottom+h*s,z,top*s,base*s,thick*s,gold,large?16:10);
  }
  k.sphere(x,bottom+.49*s,z,.181*s,.197*s,.181*s,gold);
  const rings=large?13:9;
  for(let i=0;i<rings;i++){
    const t=i/(rings-1),rr=(.154-.107*t)*s,yy=bottom+(.675+t*.73)*s;
    k.cylinder(x,yy,z,rr*.78,rr,.042*s,i%2?gold:bright,large?16:10);
    k.cylinder(x,yy+.023*s,z,rr*.70,rr*.70,.032*s,'#c39848',10);
  }
  k.cylinder(x,bottom+1.50*s,z,0,.052*s,.20*s,bright,10);
  k.sphere(x,bottom+1.50*s,z,.052*s,.060*s,.052*s,bright);
}

/** 七层方形木塔的檐下设回廊及护栏，屋顶另立五座贴金塔刹。 */
function pagoda(k:ModelKit):void{
  const x=-9.979,z=2.925,base=.20;
  k.box(x,.12,z,2.12,.24,2.12,'#ada58d');
  k.box(x,.273,z,1.99,.091,1.99,'#d0c4a4');
  for(let floor=0;floor<7;floor++){
    const bottom=base+.12+floor*.905,half=.84-floor*.035,balcony=2*half+.20;
    k.box(x,bottom+.028,z,balcony,.08,balcony,'#80643e');
    k.box(x,bottom+.09,z,balcony+.035,.046,balcony+.035,'#c0a57b');
    k.box(x,bottom+.395,z,2*half*.73,.63,2*half*.73,'#594332');
    for(let j=0;j<4;j++){
      const angle=j*Math.PI/2,c=Math.cos(angle),s=Math.sin(angle),windowZ=half*.75;
      for(const f of [-.42,0,.42]){
        screen(k,x+s*windowZ+c*f*half,z+c*windowZ-s*f*half,bottom+.17,half*.38,.45,angle,(floor+j)%3===0);
      }
      faceBox(k,x,z,bottom+.31,angle,half+.025,balcony-.10,.035,.026,'#ceba91');
      faceBox(k,x,z,bottom+.18,angle,half+.025,balcony-.10,.023,.025,'#ad8c5d');
      for(let q=-2;q<=2;q++){
        const dx=half*q/2,xx=x+c*dx+s*half,zz=z-s*dx+c*half;
        k.box(xx,bottom+.24,zz,.028,.28,.028,'#b39768');
      }
      const x1=x+s*half+c*half,z1=z+c*half-s*half;
      post(k,x1,z1,bottom+.11,bottom+.64,.043,true);
      bracket(k,x1,bottom+.62,z1,.40,true);
    }
    const roofWidth=2*half+.40;
    rectRoof(k,x,z,bottom+.72,roofWidth,roofWidth,.16,.22,.095, floor===6?GOLD:GREY,.14);
    // 镏金边带把木色塔身的七层细檐串联起来。
    for(const side of [-1,1]){
      k.box(x,bottom+.68,z+side*(roofWidth*.44),roofWidth*.90,.044,.044,'#c09b52');
      k.box(x+side*(roofWidth*.44),bottom+.68,z,.044,.044,roofWidth*.90,'#c09b52');
    }
  }
  const crown=7.09;
  // 顶层金刹承托在连续的收分方座上，檐与座之间留出阴影线。
  k.box(x,6.776,z,1.02,.399,1.02,'#94763c');
  k.box(x,6.902,z,1.30,.119,1.30,'#ba974d');
  k.box(x,6.969,z,1.42,.075,1.42,'#d4b363');
  k.box(x,crown,z,1.52,.34,1.52,'#c09642');
  for(let i=0;i<3;i++)k.box(x,crown+.18+.11*i,z,1.60-.075*i,.075,1.60-.075*i,i%2?'#b5893e':'#edc369');
  for(let j=0;j<4;j++){
    const a=j*Math.PI/2,c=Math.cos(a),n=Math.sin(a);
    for(let petal=-3;petal<=3;petal++){
      const v=petal*.185;
      k.sphere(x+c*v+n*.762,crown+.048,z-n*v+c*.762,.057,.076,.057,'#edc774');
    }
  }
  for(const d of [-1,1]) for(const e of [-1,1])smallStupa(k,x+d*.48,z+e*.48,crown+.425,.77,false);
  smallStupa(k,x,z,crown+.425,1.48,true);
}

/** 古寺前部的石拱券山门，中央门洞保持通透。 */
function gateArch(k:ModelKit,x:number,z:number,width:number):void{
  const spring=.74,r=width/2;
  const shape=new THREE.Shape();
  shape.moveTo(-r-.12,0);shape.lineTo(-r,0);shape.lineTo(-r,spring);shape.absarc(0,spring,r,Math.PI,0,true);
  shape.lineTo(r,0);shape.lineTo(r+.12,0);shape.lineTo(r+.12,1.33);shape.lineTo(-r-.12,1.33);shape.closePath();
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:.37,bevelEnabled:false,curveSegments:12});
  k.mesh(geometry,x,.12,z-.19,'#bdae91');
  for(let i=0;i<11;i++){
    const a=i*Math.PI/11,b=(i+1)*Math.PI/11;
    k.beam([x+Math.cos(a)*(r+.041),spring+.12+Math.sin(a)*(r+.041),z+.217],
      [x+Math.cos(b)*(r+.041),spring+.12+Math.sin(b)*(r+.041),z+.217],.047,i%2?STONE:'#d8c9a9',5);
  }
}

/** 山门旁的梵幢由高石柱、双层莲座、四向狮像组成；保持寺门中线通行。 */
function prayerPillar(k:ModelKit,x:number,z:number):void{
  k.box(x,.175,z,.66,.20,.66,'#a28d75');
  k.cylinder(x,.363,z,.269,.327,.18,'#bcad94',8);
  k.cylinder(x,.551,z,.193,.238,.22,'#a8896e',8);
  k.cylinder(x,1.56,z,.125,.162,1.91,'#b7997b',12);
  for(const y of [.68,1.91,2.51,2.57])k.cylinder(x,y,z,.166,.17,.035,'#c9af87',12);
  k.cylinder(x,2.64,z,.246,.158,.119,'#bc965a',12);
  for(let n=0;n<12;n++){
    const a=n*Math.PI/6;k.sphere(x+.177*Math.sin(a),2.675,z+.177*Math.cos(a),.071,.081,.051,'#d6ae65',{ry:a,finish:'metal'});
  }
  for(let n=0;n<4;n++){
    const a=n*Math.PI*.5,dx=Math.sin(a),dz=Math.cos(a);
    k.sphere(x+dx*.103,2.785,z+dz*.103,.103,.12,.107,'#b99654',{ry:a,finish:'metal'});
    k.sphere(x+dx*.136,2.917,z+dz*.136,.091,.106,.083,'#d8b571',{ry:a,finish:'metal'});
    k.sphere(x+dx*.211,2.901,z+dz*.211,.056,.044,.047,'#c7a05b',{finish:'metal'});
    for(const h of [-1,1])k.sphere(x+dx*.104+dz*h*.063,2.992,z+dz*.104-dx*h*.063,.031,.038,.027,'#cdab65');
  }
  k.sign('正法久住',x,1.89,z+.135,.24,.058,{ink:'#665038',paper:'#baa17c'});
}

/** 龙墙采用起伏的灰瓦龙身、独立瓦脊、鹿角状双角与拱起的龙爪。 */
function dragonWall(k:ModelKit):void{
  const z=1.295,x0=7.17,x1=11.98,body:THREE.Vector3[]=[];
  for(let j=0;j<=35;j++){
    const t=j/35,x=x0+(x1-x0)*t,y=1.79+.151*Math.sin(t*3*Math.PI)+.17*t;
    body.push(new THREE.Vector3(x,y,z));
    if(j>0&&j<35){
      k.sphere(x,y+.040,z,.071,.107,.105,j%4?'#667266':'#798172');
      k.beam([x-.025,y+.107,z],[x+.033,y+.178+.023*Math.cos(j*1.7),z],.023,'#687366',5);
    }
  }
  const curve=new THREE.CatmullRomCurve3(body);k.mesh(new THREE.TubeGeometry(curve,50,.087,8,false),0,0,0,'#5a665e');
  for(const j of [6,19,28]){
    const p=body[j];k.beam([p.x,p.y-.02,z],[p.x+.071,p.y-.16,z-.165],.038,'#6c7569',7);
    for(let n=-1;n<2;n++)k.beam([p.x+.071,p.y-.16,z-.165],[p.x+.154+n*.043,p.y-.208,z-.186+n*.015],.012,'#818478',5);
  }
  const y=body[35].y;
  k.sphere(x1,y+.08,z,.141,.146,.126,'#6d786d');
  k.sphere(x1+.115,y+.079,z-.019,.126,.066,.083,'#849084');
  k.sphere(x1+.127,y+.028,z-.019,.112,.023,.077,'#59675e');
  for(const s of [-1,1]){
    k.sphere(x1+.062,y+.149,z+s*.09,.032,.031,.026,'#a4a489');
    k.beam([x1-.04,y+.174,z+s*.06],[x1-.077,y+.304,z+s*.110],.025,'#8d8d77',6);
    k.beam([x1-.077,y+.304,z+s*.110],[x1-.142,y+.364,z+s*.126],.016,'#8d8d77',6);
    k.beam([x1-.08,y+.298,z+s*.108],[x1-.035,y+.362,z+s*.153],.014,'#8d8d77',6);
  }
}

/** 金铜屋面的大殿、前山门、香炉与两端钟鼓小阁构成前寺后塔的序列。 */
function jingan(k:ModelKit):void{
  const x=-7.40,z=3.84;
  k.box(-7.55,.045,4.49,7.17,.09,5.66,'#aaa392');
  for(let i=0;i<16;i++) k.box(-10.97+i*.454,.094,4.52,.012,.009,5.54,'#938c7b');
  for(let j=0;j<12;j++) k.box(-7.55,.096,1.86+j*.47,7.09,.009,.013,'#958e7d');
  k.group('静安宝塔 · 七层方塔与五刹',()=>pagoda(k));
  k.group('重檐殿堂',()=>{
    k.box(x,.23,z,4.07,.30,2.13,'#ac9c82');
    k.box(x,.409,z,4.16,.10,2.19,'#d5c5a6');
    hallBody(k,x,z,.44,3.77,1.85,1.73,5);
    rectRoof(k,x,z,2.26,4.53,2.37,2.18,.56,.20,GOLD,.104);
    hallBody(k,x,z,2.47,2.88,1.18,.87,5);
    rectRoof(k,x,z,3.38,3.89,1.93,1.83,.96,.23,GOLD,.108);
    k.sign('大雄宝殿',x,2.078,z+.990,1.04,.222,{ink:'#e5c578',paper:'#503b25'});
    for(let i=0;i<4;i++) k.box(x,.105+i*.084,5.40-i*.116,1.27,.095,.26,i%2?'#c6b89b':STONE);
  });
  k.group('山门与钟鼓楼',()=>{
    const gx=-7.40,gz=6.48;
    for(const dx of [-.86,0,.86]) gateArch(k,gx+dx,gz,.626);
    // 两扇古铜门藏在拱券进深之内，中间保留穿行通道。
    for(const side of [-1,1]){
      const doorX=gx+side*.86;
      const door=new THREE.Shape();door.moveTo(-.304,0);door.lineTo(.304,0);
      door.lineTo(.304,.724);door.absarc(0,.724,.304,0,Math.PI,false);door.closePath();
      const leaf=new THREE.ExtrudeGeometry(door,{depth:.044,bevelEnabled:false,curveSegments:12});
      k.mesh(leaf,doorX,.135,gz-.03,'#71503b');
      k.box(doorX,.62,gz+.019,.014,.92,.012,'#44372b');
      for(const dd of [-1,1])for(let j=0;j<5;j++){
        k.sphere(doorX+dd*.17,.29+j*.138,gz+.024,.014,.014,.012,'#ac905a');
      }
    }
    for(let i=0;i<3;i++)k.box(gx,.108+i*.034,7.158-i*.135,3.04,.056,.24,i%2?STONE:'#cfc4a9');
    for(const d of [-1,1]) k.box(gx+d*1.58,.785,gz,.53,1.32,.68,'#c8b99b');
    k.box(gx,1.48,gz,3.72,.12,.92,'#d1c7b1');
    hallBody(k,gx,gz,1.51,2.93,.78,.84,5);
    rectRoof(k,gx,gz,2.39,3.58,1.36,2.1,.67,.166,GOLD,.105);
    k.sign('静 安 寺',gx,1.46,gz+.475,1.20,.28,{ink:'#ead18a',paper:'#5e422a'});
    for(const dx of [-1.36,1.36]){
      for(const e of [-.24,0,.24])k.box(gx+dx+e,1.70,gz+.44,.038,.34,.039,WHITE);
      k.box(gx+dx,1.85,gz+.44,.61,.048,.043,WHITE);
    }
    for(const sx of [-10.05,-4.85]){
      k.box(sx,.30,6.19,1.26,.38,1.17,'#c3b399');
      hallBody(k,sx,6.19,.50,1.09,.93,1.13,2);
      rectRoof(k,sx,6.19,1.69,1.54,1.41,.22,.40,.15,GREY,.103);
      hallBody(k,sx,6.19,1.88,.78,.67,.68,2);
      rectRoof(k,sx,6.19,2.55,1.43,1.31,.28,.48,.16,GOLD,.10);
    }
  });
  k.group('正法久住梵幢',()=>prayerPillar(k,-5.59,7.08));
  k.group('石栏与香炉',()=>{
    const bx=-8.52,bz=5.25;
    for(const sign of [-1,1])k.cylinder(bx+sign*.16,.28,bz+.13,.043,.066,.31,'#816642',7);
    k.cylinder(bx,.5,bz,.32,.18,.26,'#806743',12);k.cylinder(bx,.655,bz,.347,.324,.062,'#b29459',14);
    k.cylinder(bx,.702,bz,.29,.29,.025,'#4d4e40',12);
    for(const side of [-1,1]){
      k.beam([bx+side*.29,.53,bz],[bx+side*.40,.75,bz],.035,'#a78b54',7);
      k.beam([bx+side*.40,.75,bz],[bx+side*.34,.80,bz],.033,'#a78b54',7);
    }
    for(const [dx,dz] of [[-.044,.06],[.075,.01],[.11,-.07]])k.beam([bx+dx,.7,bz+dz],[bx+dx,.96,bz+dz],.009,'#9f6740',5);
    for(const side of [-1,1]){
      const xx=side<0?-11.0:-4.10;
      for(let i=0;i<10;i++)k.box(xx,.34,1.91+i*.535,.082,.51,.083,STONE);
      k.box(xx,.52,4.31,.071,.054,4.95,'#d2c7ab');
      k.box(xx,.29,4.31,.059,.043,4.95,'#bdaf96');
    }
  });
}

/** 环绕楼层铺设六边形地板，形成挑出的真实回廊。 */
function hexFloor(k:ModelKit,x:number,z:number,y:number,r:number,h:number,color:string):void{
  k.cylinder(x,y,z,r,r,h,color,6,{ry:Math.PI/6});
}

/** 湖心亭两层六角亭台，面水一侧设通向九曲桥的入口。 */
function teaPavilion(k:ModelKit,x:number,z:number):void{
  hexFloor(k,x,z,.255,1.32,.32,'#9e9681');
  hexFloor(k,x,z,.452,1.36,.107,'#d1c8ac');
  const radius=1.105;
  const ring:Plan[]=Array.from({length:6},(_,i)=>[x+Math.sin(Math.PI/6+i*Math.PI/3)*radius,z+Math.cos(Math.PI/6+i*Math.PI/3)*radius]);
  for(const [i,[xx,zz]] of ring.entries()){
    post(k,xx,zz,.505,1.65,.063,false);bracket(k,xx,1.60,zz,.55,false);
    post(k,xx,zz,1.82,2.83,.056,false);bracket(k,xx,2.75,zz,.51,false);
    const next=ring[(i+1)%6],mx=(xx+next[0])/2,mz=(zz+next[1])/2;
    const a=Math.atan2(mx-x,mz-z);
    const refract=i%2===1;
    screen(k,x+(mx-x)*.855,z+(mz-z)*.855,.54,radius*.92,1.10,a,refract);
    screen(k,x+(mx-x)*.86,z+(mz-z)*.86,1.88,radius*.88,.84,a,true);
    k.beam([xx,1.67,zz],[next[0],1.67,next[1]],.055,'#7e4834',6);
    k.beam([xx,2.82,zz],[next[0],2.82,next[1]],.058,'#9a6348',6);
    for(const yy of [2.01,2.16]){
      k.beam([xx,yy,zz],[next[0],yy,next[1]],.026,'#8f5540',6);
    }
    for(let j=1;j<5;j++){
      const q=j/5,sx=xx+(next[0]-xx)*q,sz=zz+(next[1]-zz)*q;
      k.beam([sx,1.87,sz],[sx,2.16,sz],.013,WOOD_DARK,5);
    }
  }
  hexFloor(k,x,z,1.792,1.27,.118,'#915d43');
  pavilionRoof(k,x,z,1.72,1.54,.41,.24);
  pavilionRoof(k,x,z,2.89,1.47,.87,.36);
  k.cylinder(x,3.84,z,.067,.14,.15,'#747568',10);
  k.sphere(x,3.98,z,.092,.113,.092,'#aaa07e');
  k.cylinder(x,4.106,z,0,.052,.162,'#867c66',10);
  k.sign('湖 心 亭',x,1.51,z+radius*.865+.069,.833,.205,{ink:'#d6b56c',paper:'#483a2b'});
  // 临水茶座、茶壶和栏杆位于外廊，可从侧面观察。
  for(const side of [-1,1]){
    const xx=x+side*.55;
    k.cylinder(xx,.77,z+.84,.141,.141,.043,'#7c5a3e',12);
    k.cylinder(xx,.638,z+.84,.041,.048,.24,'#664b37',8);
    k.sphere(xx,.82,z+.84,.043,.035,.038,'#9c5a3d');
    for(const d of [-1,1])k.cylinder(xx+side*.04,.817,z+.84+d*.071,.021,.013,.028,'#d4c4a3',8);
  }
}

/** 后侧方形茶屋与短翼楼沿用粉墙、明间隔扇和错落屋脊。 */
function teaWing(k:ModelKit,x:number,z:number,w:number,d:number,top:number):void{
  k.box(x,.34,z,w,.47,d,'#b2a78e');
  k.box(x,(top+.54)/2,z,w*.87,top-.54,d*.72,'#ded5bf');
  for(const side of [-1,1]){
    const zz=z+side*d*.36;
    for(const dx of [-.26,.26]) screen(k,x+dx*w,zz,.71,w*.35,top-.88,side===1?0:Math.PI,dx>0);
    for(const dx of [-.44,0,.44]){
      post(k,x+dx*w,z+side*d*.44,.56,top-.09,.046,false);
      bracket(k,x+dx*w,top-.13,z+side*d*.44,.39,false);
    }
  }
  for(const side of [-1,1]) screen(k,x+side*w*.437,z,.72,d*.50,top-.89,side*Math.PI/2,true);
  rectRoof(k,x,z,top,w+.30,d+.36,w*.40,.48,.19,GREY,.093);
}

/** 利用连续的内外偏移线做九折桥，转角处护栏与踏面都精确相交。 */
function crookedBridge(k:ModelKit):void{
  const path:Plan[]=[[12.17,6.81],[11.29,6.81],[11.29,6.04],[10.48,6.04],[10.48,6.61],[9.66,6.61],
    [9.66,5.76],[8.48,5.76],[8.48,5.08],[8.95,5.08],[8.95,4.63]];
  const half=.168,deck=.474;
  const normals=path.slice(1).map(([x,z],i):Plan=>{
    const dx=x-path[i][0],dz=z-path[i][1],len=Math.hypot(dx,dz);
    return [-dz/len,dx/len];
  });
  const edges:[Plan[],Plan[]]=[[],[]];
  for(const [i,p] of path.entries()){
    const n1=normals[Math.max(0,i-1)],n2=normals[Math.min(i,normals.length-1)];
    const divisor=1+n1[0]*n2[0]+n1[1]*n2[1];
    const offset:Plan=[(n1[0]+n2[0])*half/divisor,(n1[1]+n2[1])*half/divisor];
    for(const [j,side] of [-1,1].entries())edges[j].push([p[0]+side*offset[0],p[1]+side*offset[1]]);
    k.box(p[0],.283,p[1],.144,.36,.144,'#aea996');
  }
  const skin=new Skin();
  for(let i=0;i<path.length-1;i++){
    const a=edges[0][i],b=edges[0][i+1],c=edges[1][i+1],d=edges[1][i];
    skin.quad([a[0],deck,a[1]],[b[0],deck,b[1]],[c[0],deck,c[1]],[d[0],deck,d[1]],i%2?'#c0b89f':'#cfc4ac');
    for(const row of edges){
      const p=row[i],q=row[i+1];
      skin.quad([p[0],deck,p[1]],[q[0],deck,q[1]],[q[0],deck-.10,q[1]],[p[0],deck-.10,p[1]],'#9c9683');
      k.beam([p[0],deck+.27,p[1]],[q[0],deck+.27,q[1]],.022,'#99523b',6);
      k.beam([p[0],deck+.115,p[1]],[q[0],deck+.115,q[1]],.019,'#864832',6);
      const span=Math.hypot(q[0]-p[0],q[1]-p[1]),bays=Math.max(1,Math.ceil(span/.38));
      for(let j=0;j<bays;j++){
        const s=j/bays,xx=p[0]+(q[0]-p[0])*s,zz=p[1]+(q[1]-p[1])*s;
        k.box(xx,deck+.15,zz,.046,.32,.046,'#934d36');
        k.sphere(xx,deck+.326,zz,.032,.034,.032,'#b1734d');
      }
    }
    const n=normals[i],length=Math.hypot(path[i][0]-path[i+1][0],path[i][1]-path[i+1][1]);
    for(let t=.23;t<length-.10;t+=.24){
      const s=t/length,xx=path[i][0]+(path[i+1][0]-path[i][0])*s,zz=path[i][1]+(path[i+1][1]-path[i][1])*s;
      k.beam([xx-n[0]*half,deck+.002,zz-n[1]*half],[xx+n[0]*half,deck+.002,zz+n[1]*half],.005,'#a99e88',4);
    }
  }
  skin.finish(k);
  for(const row of edges){
    const p=row[row.length-1];k.box(p[0],deck+.14,p[1],.045,.31,.045,'#934d36');
  }
  for(let i=0;i<3;i++) k.box(12.25+i*.090,.408-i*.09,6.81,.14,.116,.43,STONE);
}

/** 构成有自然曲折驳岸的碧池，水面的轻微色差沿岸线向中心渐深。 */
function pool(k:ModelKit):void{
  const rim:Plan[]=[[5.16,3.10],[5.72,2.66],[6.57,2.38],[7.28,2.54],[8.17,2.29],[9.63,2.37],
    [10.53,2.46],[11.44,2.82],[12.05,3.19],[12.37,3.87],[12.43,4.92],[12.37,5.76],
    [12.11,6.81],[11.62,7.14],[10.41,7.32],[9.49,7.19],[8.75,7.30],[7.66,7.08],
    [6.82,6.87],[6.45,6.51],[5.76,6.49],[5.24,5.91],[4.89,5.31],[4.89,4.31]];
  k.box(8.60,.042,4.255,8.01,.084,6.52,'#bab29a');
  const cx=8.65,cz=4.86,skin=new Skin(),rings:number[][]=[];
  const colors=['#456958','#4c7969','#588372','#659383','#7c9b83'];
  for(let row=0;row<5;row++){
    const t=.001+row*.2497,ids:number[]=[];
    for(const [i,p] of rim.entries()){
      const x=cx+(p[0]-cx)*t,z=cz+(p[1]-cz)*t;
      ids.push(skin.vertex([x,.117+.006*Math.sin(t*5+i*1.5),z],colors[row]));
    }
    rings.push(ids);
  }
  for(let j=0;j<rings.length-1;j++) for(let i=0;i<rim.length;i++){
    const next=(i+1)%rim.length;
    skin.triangle(rings[j][i],rings[j+1][next],rings[j+1][i]);
    skin.triangle(rings[j][i],rings[j][next],rings[j+1][next]);
  }
  k.group('豫园 · 池水表面',()=>skin.finish(k));
  for(const [i,p] of rim.entries()){
    const q=rim[(i+1)%rim.length],len=Math.hypot(q[0]-p[0],q[1]-p[1]),n=Math.max(1,Math.ceil(len/.25));
    for(let j=0;j<n;j++){
      const t=(j+.5)/n,x=p[0]+(q[0]-p[0])*t,z=p[1]+(q[1]-p[1])*t;
      k.box(x,.159,z,len/n-.011,.145,.14,i%3?'#b7b29d':'#a29d88',{ry:-Math.atan2(q[1]-p[1],q[0]-p[0])});
    }
  }
  for(let i=0;i<30;i++){
    const x=5.68+noise(i,18)*5.82,z=3.02+noise(i,33)*3.25;
    const ll=.076+noise(i,5)*.22;
    k.beam([x,.128,z],[x+ll,.128,z+.014],.006,i%3?'#86a99a':'#7a9e8d',4);
  }
  // 莲叶略高于水面；少量游鱼与环纹提供池塘的尺度参照。
  for(let i=0;i<12;i++){
    const x=5.41+noise(i,7)*1.42,z=4.47+noise(i,26)*1.59;
    k.cylinder(x,.143,z,.077+noise(i,50)*.047,.078,.017,i%3?'#7d965e':'#98a170',9);
    if(i===2||i===5)for(let j=0;j<5;j++){
      const a=j*Math.PI*.4;k.sphere(x+.032*Math.cos(a),.176,z+.032*Math.sin(a),.025,.036,.025,'#ce9c8f');
    }
  }
  for(let i=0;i<4;i++){
    const x=7.03+noise(i,54)*.65,z=5.78+noise(i,39)*.48;
    k.sphere(x,.130,z,.066,.011,.028,i%2?'#bc7450':'#c5955a');
    k.sphere(x-.057,.131,z+.012,.033,.010,.021,'#aa714c');
  }
}

/** 岸边挂灯以木格笼、薄纸与下缘灯芯组成，茶亭后巷可见相同的背面细部。 */
function teaLamp(k:ModelKit,x:number,y:number,z:number):void{
  k.beam([x,y+.11,z],[x,y+.28,z],.009,'#6d6650',6);
  k.cylinder(x,y,z,.072,.071,.176,'#e4be84',8,{glow:.50});
  for(const sign of [-1,1])k.cylinder(x,y+sign*.091,z,.082,.082,.023,'#6d4c3a',8,{finish:'timber'});
  for(let j=0;j<4;j++){
    const a=j*Math.PI*.5+.39;
    k.box(x+.071*Math.cos(a),y,z+.071*Math.sin(a),.013,.173,.013,'#927454',{finish:'timber'});
  }
  k.sphere(x,y-.108,z,.027,.014,.027,'#e3bc79',{glow:.65});
}

/** 小廊的净空与两侧粉墙交错。细竹、照壁、挂灯和池面在步行视高形成前中后景。 */
function teaLane(k:ModelKit):void{
  const x=4.90;
  k.box(x,.167,3.44,.52,.16,2.59,'#a19883');
  for(const z of [2.26,3.39,4.58]){
    k.box(x-.191,.709,z,.066,1.03,.068,'#806049',{finish:'timber'});
    k.box(x+.191,.709,z,.066,1.03,.068,'#806049',{finish:'timber'});
  }
  for(const sign of [-1,1]){
    const xx=x+sign*.180;
    k.box(xx,1.25,3.43,.124,.094,2.62,'#77644b',{finish:'timber'});
    k.box(xx,1.355,3.43,.436,.065,2.71,'#5d665b',{rz:-sign*.34});
    for(let i=0;i<17;i++)k.beam([xx-sign*.190,1.442,2.12+i*.165],[xx+sign*.192,1.311,2.12+i*.165],.016,'#748174',6);
  }
  k.box(x,1.46,3.43,.075,.063,2.77,'#828978');
  k.box(x-.175,.44,2.81,.100,.41,1.08,'#d0cab2');
  for(const z of [2.46,2.69,2.92,3.15]){
    k.beam([x-.18,.65,z],[x-.18,.907,z+.115],.016,'#796c53',6);
    k.beam([x-.18,.907,z+.115],[x-.18,.65,z+.23],.016,'#796c53',6);
  }
  for(const z of [2.69,4.16])teaLamp(k,x,1.025,z);
  for(const [xx,zz] of [[7.34,3.14],[9.95,3.27],[9.76,4.36]])teaLamp(k,xx,1.22,zz);
  const skin=new Skin();
  for(const [sx,sz] of [[5.2,2.03],[6.72,2.17],[11.94,2.10]]){
    for(let j=0;j<6;j++){
      const a=j*2.4,x0=sx+.112*Math.cos(a),z0=sz+.097*Math.sin(a);
      const h=.63+noise(j,Math.round(sx*10))*.66;
      const tip:Point=[x0+.124*Math.cos(a),h,z0+.11*Math.sin(a)];
      k.beam([x0,.17,z0],tip,.013,'#7f8457',5);
      for(let q=0;q<5;q++){
        const f=(q+3)/8,by=.17+(h-.17)*f,xx=x0+(tip[0]-x0)*f,zz=z0+(tip[2]-z0)*f,theta=a+q*2.4;
        const dx=Math.cos(theta),dz=Math.sin(theta);
        const base=skin.vertex([xx,by,zz],'#54694a'),side=skin.vertex([xx+dx*.099-dz*.035,by+.063,zz+dz*.099+dx*.035],'#7d895e');
        const end=skin.vertex([xx+dx*.224,by+.035,zz+dz*.224],'#617650');
        const back=skin.vertex([xx+dx*.099+dz*.030,by+.049,zz+dz*.099-dx*.030],'#728459');
        skin.triangle(base,side,end);skin.triangle(base,end,back);
      }
    }
  }
  skin.finish(k);
}

/** 粉墙内嵌真实月洞与漏窗；起伏的墙帽由两层黛瓦构成。 */
function gardenWall(k:ModelKit):void{
  const x0=4.72,z=1.19,width=7.66;
  const heights:[number,number][]=[[0,1.67],[.53,1.72],[.85,1.91],[1.16,2.09],[1.53,1.93],[1.89,1.70],
    [2.68,1.62],[3.60,1.72],[4.32,1.70],[5.04,1.62],[5.72,1.72],[6.43,1.88],[6.97,1.78],[7.66,1.66]];
  const shape=new THREE.Shape();shape.moveTo(0,.09);shape.lineTo(width,.09);
  for(const [x,h] of [...heights].reverse())shape.lineTo(x,h);
  shape.closePath();
  const moon=new THREE.Path();moon.absellipse(1.16,.85,.604,.735,0,2*Math.PI,true,0);shape.holes.push(moon);
  for(const u of [2.86,5.15,6.77]){
    const hole=new THREE.Path();hole.moveTo(u-.28,.81);hole.lineTo(u-.28,1.30);hole.lineTo(u+.28,1.30);hole.lineTo(u+.28,.81);hole.closePath();
    shape.holes.push(hole);
  }
  const g=new THREE.ExtrudeGeometry(shape,{depth:.21,bevelEnabled:false,curveSegments:22});
  k.mesh(g,x0,0,z,'#e3dfcb');
  for(let i=1;i<heights.length;i++){
    const [a,y]=heights[i-1],[b,v]=heights[i];
    for(const [dy,depth,r,color] of [[0,.07,.087,'#55605a'],[.070,.10,.091,'#4a5551'],[.121,.11,.044,'#758077']] as const){
      k.beam([x0+a,y+dy,z+depth],[x0+b,v+dy,z+depth],r,color,6);
    }
  }
  for(let i=0;i<30;i++){
    const a=i*Math.PI/15,b=(i+1)*Math.PI/15;
    const p:Point=[x0+1.16+.63*Math.cos(a),.85+.753*Math.sin(a),z+.226];
    const q:Point=[x0+1.16+.63*Math.cos(b),.85+.753*Math.sin(b),z+.226];
    k.beam(p,q,.042,'#8f9386',6);
  }
  for(const u of [2.86,5.15,6.77]){
    const xx=x0+u,zz=z+.115;
    for(const d of [-1,1]){
      k.box(xx+d*.294,1.055,zz,.045,.59,.25,'#8b9083');
      k.box(xx,1.055+d*.266,zz,.62,.048,.25,'#94998b');
      k.beam([xx+d*.269,1.055,zz],[xx,1.30,zz],.016,'#738378',5);
      k.beam([xx+d*.269,1.055,zz],[xx,.81,zz],.016,'#738378',5);
      k.box(xx+d*.13,1.055,zz,.023,.49,.034,'#819083');
    }
    k.box(xx,1.055,zz,.56,.021,.036,'#7d887b');
  }
  k.sign('豫 園',x0+1.16,1.80,z+.218,.51,.19,{ink:'#484b41',paper:'#d6d0b7'});
  k.box(x0+1.16,.106,z+.17,1.37,.071,.49,'#b0ac97');
  for(const xx of [4.81,12.29]){
    k.box(xx,.60,2.01,.15,1.01,1.48,'#dbd8c4');
    k.box(xx,1.14,2.01,.23,.11,1.56,'#626a5e');
  }
}

/** 雕出贯穿的涡穴，太湖石的轮廓和背面都能独立查看。 */
function limestone(k:ModelKit,x:number,z:number,y:number,w:number,h:number,seed:number,angle:number):void{
  const shape=new THREE.Shape(),steps=24;
  for(let i=0;i<steps;i++){
    const a=i*Math.PI*2/steps,r=.84+.12*Math.cos(a*3+seed)+.094*Math.sin(a*5+seed*.3);
    const xx=Math.cos(a)*w*.49*r+Math.sin(a)*w*.107,yy=h*.52+Math.sin(a)*h*.56*r;
    if(i===0)shape.moveTo(xx,yy);else shape.lineTo(xx,yy);
  }
  shape.closePath();
  for(const [cx,cy,wx,wy] of [[-.106,.58,.15,.105],[.091,.37,.089,.068]]){
    const hole=new THREE.Path();hole.absellipse(cx*w,cy*h,wx*w,wy*h,0,Math.PI*2,true,-.51);shape.holes.push(hole);
  }
  const geometry=new THREE.ExtrudeGeometry(shape,{depth:w*.23,bevelEnabled:true,bevelThickness:.05,bevelSize:.040,bevelSegments:2,curveSegments:6});
  geometry.translate(0,0,-w*.115);
  const pos=geometry.getAttribute('position'),cols=new Float32Array(pos.count*3);
  for(let i=0;i<pos.count;i++){
    const xx=pos.getX(i),yy=pos.getY(i),zz=pos.getZ(i);
    const fold=.031*Math.sin(xx*23+yy*11+zz*5+seed)+.019*Math.cos(yy*20+zz*9);
    pos.setXYZ(i,xx+fold*.39,yy+.012*Math.sin(xx*21+zz*11),zz+fold);
    const v=.79+.17*Math.cos(yy*8+xx*7+zz*3);
    cols[3*i]=v;cols[3*i+1]=v*.99;cols[3*i+2]=v*.94;
  }
  geometry.computeVertexNormals();geometry.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
  k.mesh(geometry,x,y,z,seed%2?'#99998a':'#858a80',{ry:angle});
}

/** 枝干逐级收细，扁平松冠让园景在环绕时仍有层次。 */
function pine(k:ModelKit,x:number,z:number,h:number,seed:number):void{
  const p0:Point=[x,.18,z],p1:Point=[x-.11,h*.43,z+.07],p2:Point=[x+.12,h*.72,z-.06],p3:Point=[x+.05,h*.91,z+.02];
  k.beam(p0,p1,.074,'#655444',8);k.beam(p1,p2,.055,'#715c48',8);k.beam(p2,p3,.035,'#715d48',8);
  for(let i=0;i<6;i++){
    const a=i*2.4+seed,r=.20+((i+1)%3)*.12,b=p1[1]+(i/6)*h*.44;
    const out:Point=[x+Math.cos(a)*r,b+.23,z+Math.sin(a)*r];
    k.beam([x,b,z],out,.034,'#745c43',6);
    for(let j=0;j<4;j++){
      const t=j*Math.PI/2,ox=out[0]+.168*Math.cos(t),oz=out[2]+.15*Math.sin(t);
      k.sphere(ox,out[1]+.055+noise(i,j)*.08,oz,.217,.125,.19,['#50644b','#607450','#637957','#4a634d'][(j+i)%4]);
    }
    // 一枝一串，沿扁平松冠下缘悬起细灯，让层层松针间保留暗部。
    const loop:Point[]=[];
    for(let j=0;j<=18;j++){
      const a=j*Math.PI/9;
      loop.push([out[0]+.374*Math.cos(a),out[1]+.055-.025*Math.sin(2*a+seed),out[2]+.319*Math.sin(a)]);
    }
    threadTreeLights(k,loop,.26,Math.round(seed*4)+2*i,true);
  }
  k.sphere(p3[0],p3[1]+.09,p3[2],.31,.19,.29,'#5e7652');
}

/** 江南园林与园外水岸风貌组合成开放的独立地块。 */
function yuyuan(k:ModelKit):void{
  k.group('绿波池与驳岸',()=>pool(k));
  k.group('湖心亭与临水茶屋',()=>{
    teaWing(k,7.52,2.66,1.30,.82,1.57);
    teaWing(k,10.10,2.77,1.26,.87,1.76);
    teaPavilion(k,8.95,3.62);
  });
  k.group('九曲桥 · 九次折转',()=>crookedBridge(k));
  k.group('庭园粉墙、龙脊与漏窗',()=>{gardenWall(k);dragonWall(k);});
  k.group('临水茶廊 · 隔扇、竹与灯',()=>teaLane(k));
  k.group('太湖石与松庭',()=>{
    limestone(k,5.55,3.19,.11,.83,1.39,5,.40);
    limestone(k,5.92,3.32,.11,.70,.75,4,-.39);
    limestone(k,6.16,2.88,.14,.66,1.04,3,.74);
    limestone(k,11.59,3.26,.10,.54,.88,9,-.44);
    limestone(k,11.98,3.04,.11,.62,1.19,8,.35);
    pine(k,6.46,2.30,1.70,.8);
    pine(k,11.39,2.47,1.98,2.15);
    for(let i=0;i<9;i++){
      const x=5.45+noise(i,7)*.78,z=5.85+noise(i,15)*.37;
      k.sphere(x,.25,z,.15,.18,.14,i%2?'#778760':'#687b59');
    }
  });
}

/** 建立静安寺与豫园周边的实景特征，街块与高度采用这座合成城区的比例。 */
export function buildTempleGarden(k:ModelKit):void{
  k.group('静安寺',()=>jingan(k));
  k.group('豫园及湖心亭、九曲桥',()=>yuyuan(k));
}
