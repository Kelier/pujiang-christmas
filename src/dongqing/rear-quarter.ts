import {coatArchitecturalSurface} from './architectural-surfaces';
import {quayStone} from './quay-stone';
import * as THREE from 'three';
import {ModelKit,type PartOptions,type Point3} from './kit';

type FloorPoint=[number,number];
type LobbyKind='金茂'|'环球'|'上海中心';
const COPPER='#947e5a',IRON='#384d4b',WALNUT='#73523e',PLASTER='#b3a38a',WOOD='#a68762';
const STONE=['#a59c89','#b4a995','#9e998a','#bcb19b'];
const GOODS=['#a46452','#c3b18a','#728979','#9d855e','#766d72','#bcbbaa'];
const BRICK=['#895e4d','#986951','#ab785b','#9b6b54','#996c58','#926550'];

/** 合并透明玻璃，门框、窗后家具与灯具各有独立的深度。 */
class Panes{
  private points:number[]=[];
  /** 允许四点随转角轮廓变化。 */
  quad(a:Point3,b:Point3,c:Point3,d:Point3):void{this.points.push(...a,...b,...c,...a,...c,...d);}
  /** 写入有独立材质的命名网格，供页面与 GLB 共用。 */
  finish(k:ModelKit):void{
    if(!this.points.length)return;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.points,3));g.computeVertexNormals();
    k.group('北岸 · 透明隔热玻璃',()=>k.mesh(g,0,0,0,'#b8d4d0',{finish:'glass'}));
  }
}

/** 北侧窗外向 -Z，几何的实体进深沿 +Z。 */
function frontPane(p:Panes,x:number,z:number,w:number,y0:number,y1:number):void{
  p.quad([x-w/2,y0,z],[x-w/2,y1,z],[x+w/2,y1,z],[x+w/2,y0,z]);
}

/** 沿任意水平边布置搁板、窗台或金属连杆。 */
function span(k:ModelKit,a:FloorPoint,b:FloorPoint,y:number,h:number,d:number,color:string,options:PartOptions={}):void{
  const dx=b[0]-a[0],dz=b[1]-a[1];
  k.box((a[0]+b[0])/2,y,(a[1]+b[1])/2,Math.hypot(dx,dz),h,d,color,{...options,ry:-Math.atan2(dz,dx)});
}

/** 水磨石或钢的水平切片，按周边轮廓封口。 */
function slab(k:ModelKit,r:FloorPoint[],low:number,high:number,col:string,finish:PartOptions['finish']='stone'):void{
  const v:number[]=[];
  for(let i=0;i<r.length;i++){
    const a=r[i],b=r[(i+1)%r.length];
    v.push(a[0],low,a[1],b[0],low,b[1],b[0],high,b[1],a[0],low,a[1],b[0],high,b[1],a[0],high,a[1]);
  }
  for(const ix of THREE.ShapeUtils.triangulateShape(r.map(p=>new THREE.Vector2(...p)),[])){
    for(const i of [...ix].reverse())v.push(r[i][0],high,r[i][1]);
    for(const i of ix)v.push(r[i][0],low,r[i][1]);
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();
  k.mesh(g,0,0,0,col,{finish});
}

/** 橱窗里的暖灯有独立灯芯、铜罩、吊线；玻璃只反射其中一部分。 */
function pendant(k:ModelKit,x:number,z:number,y:number,ceiling:number,wide=false):void{
  const r=wide?.16:.091;
  k.beam([x,y+.05,z],[x,ceiling,z],.009,'#555d51',5);
  k.cylinder(x,y,z,r*.34,r,.082,COPPER,14,{finish:'metal'});
  k.cylinder(x,y-.045,z,r*.80,r*.70,.018,'#ffdca0',12,{glow:.78});
}

/** 出入口安装内退门斗。推开的一扇玻璃门显露门轴和黄铜长拉手。 */
function lobbyDoor(k:ModelKit,g:Panes,x:number,z:number,w:number,h:number):void{
  for(const side of [-1,1]){
    k.box(x+side*w*.5,h*.5,z,.051,h,.111,IRON,{finish:'metal'});
    const hinge=x+side*(w*.5-.028),tip=hinge-side*w*.449;
    const off=side>0?.185:0;
    g.quad([hinge,.10,z],[hinge,h-.083,z],[tip,h-.083,z+off],[tip,.10,z+off]);
    for(const y of [.096,h-.087])span(k,[hinge,z],[tip,z+off],y,.031,.034,COPPER,{finish:'metal'});
    k.box(tip,h*.48,z+off-.024,.014,.247,.029,COPPER,{finish:'metal'});
  }
  k.box(x,h,z,w+.102,.083,.132,'#776f5a',{finish:'metal'});
  k.box(x,.056,z-.122,w+.09,.059,.377,'#6f7166');
}

/** 咖啡台具备带扶手的高脚椅、杯架、研磨机和旋转式台灯。 */
function coffeeCounter(k:ModelKit,x:number,z:number,w:number):void{
  k.box(x,.435,z,w,.76,.43,WALNUT,{finish:'timber'});
  for(let i=0;i<Math.round(w/.11);i++)k.box(x-w/2+.07+i*.11,.432,z-.225,.020,.68,.024,'#8f6c50',{finish:'timber'});
  k.box(x,.848,z,w+.12,.072,.56,'#c4b296');
  k.box(x+w*.20,1.047,z+.025,.35,.304,.26,'#969b8f',{finish:'metal'});
  k.box(x+w*.20,1.112,z-.116,.30,.078,.043,IRON);
  for(const s of [-1,1])k.cylinder(x+w*.20+s*.082,.929,z-.12,.043,.026,.074,'#e1d0a9',10,{finish:'ceramic'});
  for(let q=0;q<4;q++)k.cylinder(x-w*.36+q*.104,.926,z-.095,.039,.027,.07,'#dfcaa5',10,{finish:'ceramic'});
  for(const s of [-1,1]){
    const xx=x+s*w*.25;
    k.cylinder(xx,.411,z-.56,.031,.046,.65,IRON,8,{finish:'metal'});
    k.cylinder(xx,.117,z-.56,.118,.139,.051,'#565e52',10);
    k.cylinder(xx,.757,z-.56,.146,.131,.065,'#996c4b',14,{finish:'timber'});
  }
}

/** 报刊墙的每册封面有截然不同的倾角，玻璃前可见层板、封面与白色夹条。 */
function periodicals(k:ModelKit,x:number,z:number,w:number,h:number):void{
  k.box(x,h*.52,z,w,h,.097,'#7a6047',{finish:'timber'});
  for(let row=0;row<3;row++){
    const count=7,y=.23+row*h*.269;
    k.box(x,y,z-.074,w+.035,.035,.158,'#a0805e',{finish:'timber'});
    for(let n=0;n<count;n++){
      const xx=x+((n+.5)/count-.5)*w,ww=w/count*.77,hh=.137+((n+3*row)%4)*.023;
      k.box(xx,y+hh/2+.029,z-.089,ww,hh,.035,GOODS[(n+row*2)%GOODS.length],{rx:-.19,rz:(n%3-1)*.053,finish:'fabric'});
      k.box(xx,y+hh*.80+.018,z-.12,ww*.66,.017,.007,'#d2c6a7');
    }
  }
}

/** 磨砂玻璃内的墙面与浅色护墙分开。石板接缝和画框显示门厅的尺度。 */
function stoneWall(k:ModelKit,x:number,z:number,w:number,h:number):void{
  const cols=Math.ceil(w/.76),rows=Math.ceil(h/.43);
  k.box(x,h/2,z,w,h,.15,'#766e61');
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++)
    k.box(x+((i+.5)/cols-.5)*w,(j+.5)*h/rows,z-.080,w/cols-.017,h/rows-.015,.025,
      STONE[(i*3+j*2+Math.floor(i*j/3))%4]);
}

/** 把整片西区拱廊的砖砌表面、券石与实体拱腹写入同一个顶点色网格。 */
class Brickwork{
  private points:number[]=[];
  private colors:number[]=[];
  private swatches=new Map<string,THREE.Color>();
  /** 顶点色在线性光空间保存。 */
  quad(a:Point3,b:Point3,c:Point3,d:Point3,hex:string):void{
    const tint=this.swatches.get(hex)??new THREE.Color(hex);this.swatches.set(hex,tint);
    this.points.push(...a,...b,...c,...a,...c,...d);
    for(let i=0;i<6;i++)this.colors.push(tint.r,tint.g,tint.b);
  }
  /** 错缝砖面上留出实际砂浆宽度。 */
  panel(x:number,low:number,high:number,z:number,w:number):void{
    const rows=Math.ceil((high-low)/.118),rowH=(high-low)/rows;
    for(let j=0;j<rows;j++)for(let i=-1;i<Math.ceil(w/.255)+1;i++){
      const a=Math.max(-w/2,-w/2+i*.255+(j%2)*.128),b=Math.min(w/2,-w/2+(i+1)*.255+(j%2)*.128);
      if(b-a<.013)continue;
      const y=low+j*rowH;
      this.quad([x+a+.006,y+.005,z],[x+a+.006,y+rowH-.004,z],[x+b-.006,y+rowH-.004,z],[x+b-.006,y+.005,z],
        BRICK[(j*11+i*3+28)%6]);
    }
  }
  /** 用楔形砖面和内弧面构成贯穿屋檐的厚拱。 */
  arch(x:number,z:number,spring:number,r:number,thick:number,depth:number):void{
    for(let i=0;i<17;i++){
      const a=Math.PI*i/17,b=Math.PI*(i+1)/17;
      const p=(angle:number,rad:number,zz:number):Point3=>[x+Math.cos(angle)*rad,spring+Math.sin(angle)*rad,zz];
      this.quad(p(a,r,z),p(a,r+thick,z),p(b,r+thick,z),p(b,r,z),i%5===3?'#b89371':'#bf9b78');
      this.quad(p(a,r,z),p(b,r,z),p(b,r,z+depth),p(a,r,z+depth),i%3?'#806b57':'#95785e');
      const left=p(a,r+thick,z),right=p(b,r+thick,z);
      this.quad(left,[left[0],spring+r+thick+.055,z],[right[0],spring+r+thick+.055,z],right,BRICK[i%6]);
    }
  }
  /** 保留每块石的独立法线和线性颜色。 */
  geometry():THREE.BufferGeometry{
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.points,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));g.computeVertexNormals();
    return g;
  }
  /** 将砖墙和券石交回建筑的材质批次。 */
  finish(k:ModelKit):void{k.mesh(this.geometry(),0,0,0,'#ffffff');}
}

/** 由旧装卸仓改设的咖啡与读报廊；拉开外拱、玻璃、柜台和后墙四层进深。 */
function warehouse(k:ModelKit):void{
  const z=-11.23,x=-16.24,w=7.04,d=3.37,r=.737,step=1.721,spring=1.18,top=2.18;
  const panes=new Panes(),brick=new Brickwork();
  k.box(x,.064,z+d/2,w+.11,.117,d+.10,'#8f8979');
  k.box(x,top-.03,z+d/2,w+.15,.16,d+.17,'#6d756d',{finish:'metal'});
  stoneWall(k,x,z+d-.12,w-.25,1.94);
  for(const s of [-1,1]){
    const xx=x+s*(w*.5-.117);
    k.box(xx,1.08,z+d/2,.23,2.09,d,'#896a56');
    for(const j of [.26,.58,.88]){
      const zz=z+d*j;
      k.box(xx+s*.126,1.43,zz,.027,.75,.39,'#526361',{finish:'glass'});
      k.box(xx+s*.148,1.43,zz,.036,.73,.022,'#505749',{finish:'metal'});
      k.box(xx+s*.148,1.51,zz,.036,.022,.39,'#505749',{finish:'metal'});
      k.box(xx+s*.149,1.024,zz,.109,.06,.48,'#b49775');
      k.box(xx+s*.141,1.839,zz,.081,.052,.49,'#ac8e70');
    }
    for(let row=0;row<15;row++)for(let col=-1;col<16;col++){
      const a=Math.max(.011,col*.217+(row%2)*.108),b=Math.min(d-.006,(col+1)*.217+(row%2)*.108),yy=.236+row*.118;
      if(b-a<.017||(yy>1.001&&yy<1.84&&[.26,.58,.88].some(n=>a<=d*n+.21&&b>=d*n-.21)))continue;
      const xp=xx+s*.119;
      brick.quad([xp,yy,z+a+.006],[xp,yy+.11,z+a+.006],[xp,yy+.11,z+b-.006],[xp,yy,z+b-.006],
        BRICK[(col*3+row*13+24)%6]);
    }
    k.beam([xx+s*.157,.16,z+d*.077],[xx+s*.157,2.111,z+d*.077],.028,'#827c64',8);
  }
  for(let b=0;b<4;b++){
    const cx=x+(b-1.5)*step;
    brick.arch(cx,z,spring,r,.101,.303);
    if(b===1)lobbyDoor(k,panes,cx,z+.58,1.11,1.54);
    else{
      frontPane(panes,cx,z+.50,1.40,.14,1.59);
      for(const sign of [-1,1])k.box(cx+sign*.70,.859,z+.49,.037,1.50,.066,IRON,{finish:'metal'});
      k.box(cx,1.56,z+.49,1.42,.041,.071,IRON,{finish:'metal'});
    }
    for(let q=0;q<5;q++){
      const a=Math.PI*q/4;
      k.beam([cx,spring,z+.277],[cx+r*Math.cos(a),spring+r*Math.sin(a),z+.277],.012,IRON,6);
    }
    k.box(cx,spring,z+.27,1.44,.037,.048,'#6b6650',{finish:'metal'});
    pendant(k,cx,z+.88,1.55,2.09,b!==2);
    if(b===0)periodicals(k,cx,z+1.44,1.52,1.26);
    if(b===2)coffeeCounter(k,cx,z+1.57,1.80);
    if(b===3){
      k.box(cx,.67,z+1.89,1.23,1.19,.20,'#72543d',{finish:'timber'});
      for(let j=0;j<2;j++){
        k.box(cx,.52+j*.41,z+1.74,1.23,.042,.22,WOOD);
        for(let n=0;n<7;n++)k.cylinder(cx+(n-3)*.148,.64+j*.41,z+1.748,.047,.053,.165,
          ['#a9aa8c','#bf9b66','#9a7756'][n%3],8,{finish:'ceramic'});
      }
    }
  }
  for(let i=0;i<5;i++){
    const xx=x+(i-2)*step,ww=i===0||i===4?.197:step-2*r;
    k.box(xx,.64,z+.145,ww,1.26,.31,'#8a6b59');brick.panel(xx,.25,1.22,z-.014,ww);
    k.box(xx,.151,z+.14,ww+.12,.28,.387,'#9a927c');k.box(xx,1.204,z+.14,ww+.096,.07,.384,'#b69772');
  }
  brick.panel(x,2.06,2.19,z-.019,w);
  k.box(x,2.211,z+.14,w+.20,.074,.416,'#a99576');
  k.box(x,2.271,z+.14,w+.21,.044,.438,'#666e62');
  brick.finish(k);
  // 两道锯齿采光顶与屋底三角桁架相连；一侧高窗采光，一侧为旧锌皮斜顶。
  for(let s=0;s<2;s++){
    const zz=z+.32+s*1.53;
    k.box(x,2.402,zz+.58,w-.28,.074,1.36,'#6b7b72',{rx:-.30,finish:'metal'});
    frontPane(panes,x,zz+1.209,w-.33,2.19,2.610);
    for(let j=0;j<=10;j++){
      const xx=x+((j/10)-.5)*(w-.33);
      k.beam([xx,2.244,zz-.055],[xx,2.653,zz+1.22],.019,'#9a9e88',5);
      k.box(xx,2.403,zz+1.222,.029,.435,.044,'#62736c',{finish:'metal'});
    }
    k.box(x,2.647,zz+1.219,w-.20,.041,.106,'#9a9d8b',{finish:'metal'});
    for(const sign of [-1,1]){
      const xx=x+sign*(w*.5-.14);
      const roofEnd=new THREE.BufferGeometry();
      roofEnd.setAttribute('position',new THREE.Float32BufferAttribute([xx,2.193,zz-.059,
        xx,2.193,zz+1.233,xx,2.602,zz+1.233],3));roofEnd.computeVertexNormals();
      k.mesh(roofEnd,0,0,0,'#788276',{finish:'metal'});
    }
  }
  k.cylinder(x+2.73,2.70,z+2.67,.084,.103,.47,'#766f5f',10,{finish:'metal'});
  k.cylinder(x+2.73,2.953,z+2.67,.129,.116,.046,COPPER,10,{finish:'metal'});
  // 两枚吊耳把店名立在突出砖檐之前，反向俯看也能读到牌面。
  for(const sx of [-.52,.52])k.beam([x+1.68+sx,2.189,z-.058],[x+1.68+sx,2.121,z-.176],.016,COPPER,6);
  k.box(x+1.68,2.061,z-.181,1.42,.229,.049,'#49594d',{finish:'timber'});
  k.sign('申江咖啡',x+1.68,2.06,z-.212,1.28,.174,{ry:Math.PI,ink:'#ede0b2',paper:'#455643'});
  panes.finish(k);
}

/** 街角写字楼平面为长圆端：上下两层完整包角，办公室灯箱与窗墙之间留净距。 */
function modernPress(k:ModelKit):void{
  const panes=new Panes(),ox=16.29,zc=-9.62,r=1.52,end=19.68;
  const outline:FloorPoint[]=[];
  for(let i=0;i<=12;i++){
    const a=-Math.PI/2-i*Math.PI/12;outline.push([ox+Math.cos(a)*r,zc+Math.sin(a)*r]);
  }
  outline.push([end,zc+r],[end,zc-r]);
  slab(k,outline,.049,.146,'#9d9a87');
  for(const y of [1.69,2.42,3.08]){
    slab(k,outline,y,y+.084,y===1.69?'#b1aa90':'#a59f89');
    for(let j=0;j<outline.length;j++)span(k,outline[j],outline[(j+1)%outline.length],y+.091,.041,.068,'#697871',{finish:'metal'});
  }
  const win:FloorPoint[]=[];
  for(let i=0;i<=12;i++){
    const a=-Math.PI/2-i*Math.PI/12;win.push([ox+Math.cos(a)*(r-.10),zc+Math.sin(a)*(r-.10)]);
  }
  // 直翼细分为不同开间，与弯曲部分共用连续窗槛。
  for(const [side,from,to] of [[1,ox,end-.10],[-1,end-.10,ox]]){
    if(side===-1)for(let i=1;i<=5;i++)win.push([from,zc+r-.10-2*(r-.10)*i/5]);
    for(let j=1;j<=7;j++)win.push([from+(to-from)*j/7,zc+side*(r-.10)]);
  }
  for(let j=0;j+1<win.length;j++)for(const [floor,y] of [1.79,2.51].entries()){
    const a=win[j],b=win[j+1],light=(j>=1&&j<=4&&floor===0)||(j>=20&&j<=21&&floor===1)||(j>=27&&j<=29&&floor===1);
    const len=Math.hypot(b[0]-a[0],b[1]-a[1]),nx=(b[1]-a[1])/len,nz=(a[0]-b[0])/len;
    const inset=(p:FloorPoint,dist:number):FloorPoint=>[p[0]+nx*dist,p[1]+nz*dist];
    const aa=inset(a,.175),bb=inset(b,.175),yy=y+.238;
    // 套内光打在后退的隔墙，外玻璃与铜立梃之间仍能看见阴影和百叶层次。
    span(k,aa,bb,yy,.46,.026,light?'#a59577':j%5===0?'#67726a':'#485d5d',{glow:light?.18:0});
    panes.quad([a[0],y+.046,a[1]],[a[0],y+.454,a[1]],[b[0],y+.454,b[1]],[b[0],y+.046,b[1]]);
    for(const h of [.035,.471])span(k,a,b,y+h,.041,.086,'#748275',{finish:'metal'});
    k.box(a[0],yy,a[1],.046,.506,.046,'#7e8272',{finish:'metal'});
    if(light){
      const a1=inset(a,.078),b1=inset(b,.078);
      for(let i=0;i<(j%2?2:4);i++)span(k,a1,b1,y+.407-i*.051,.019,.043,'#adac93',{finish:'metal'});
      if(j%2===0)k.box(aa[0]*.46+bb[0]*.54,y+.17,aa[1]*.46+bb[1]*.54,.13,.09,.087,'#7f705c');
    }else if(j%4===0)span(k,inset(a,.066),inset(b,.066),y+.34,.033,.034,'#7e8d80');
  }
  // 实体的后墙与内柱承重，北侧底层腾给临街橱窗及报刊柜。
  k.box(18.04,.89,zc+1.27,3.20,1.49,.22,'#8f8c76');
  stoneWall(k,17.33,zc+.257,4.44,1.66);
  for(let j=0;j<13;j++){
    const a=win[j];
    if(j%3===0){k.cylinder(a[0],.919,a[1],.055,.067,1.57,COPPER,9,{finish:'metal'});}
    if(j<12){const b=win[j+1];panes.quad([a[0],.16,a[1]],[a[0],1.66,a[1]],[b[0],1.66,b[1]],[b[0],.16,b[1]]);}
  }
  for(const xx of [16.38,17.26,18.16,19.03,19.62]){
    k.box(xx,.90,zc-r+.12,.065,1.53,.113,IRON,{finish:'metal'});
    if(xx<19.60)frontPane(panes,xx+(xx>19?.27:.36),zc-r+.125,xx>19?.49:.649,.157,1.655);
  }
  lobbyDoor(k,panes,18.36,zc-r+.53,.93,1.53);
  periodicals(k,16.49,zc-.277,1.77,1.22);
  k.box(16.64,.51,zc-.57,1.69,.62,.30,'#7b634b',{finish:'timber'});
  k.box(16.64,.851,zc-.57,1.81,.067,.41,'#baab88');
  for(let i=0;i<5;i++)k.box(16.10+i*.18,.917,zc-.61,.133,.072,.15,GOODS[i],{rx:-.21});
  periodicals(k,19.02,zc+.046,.90,.92);
  for(let j=0;j<3;j++){
    const xx=18.74+j*.236;
    k.box(xx,.275,zc-.50,.189,.30+j*.059,.29,'#b7ab8a',{finish:'fabric'});
    k.box(xx,.278,zc-.50,.012,.32+j*.059,.302,'#816d50');
    for(let h=0;h<3;h++)k.box(xx,.204+h*.075,zc-.653,.18,.010,.008,'#908b78');
  }
  for(const xx of [15.59,16.83,18.24,19.53])pendant(k,xx,zc-.95,1.36,1.70);
  k.sign('浦江书报社',16.64,1.726,zc-r-.039,1.55,.157,{ry:Math.PI,ink:'#d9c8a3',paper:'#53675a'});
  // 屋面小印刷机房、卷帘检修口和风机群打断规整的轮廓。
  k.box(18.46,3.41,zc+.279,2.14,.54,1.06,'#858777');
  k.box(18.46,3.714,zc+.279,2.25,.067,1.17,'#a2a38e');
  for(const a of [18.09,18.54,18.99])for(let j=0;j<4;j++)k.box(a,3.31+j*.063,zc-.268,.32,.038,.044,'#55635c',{finish:'metal'});
  for(const a of [16.62,17.09]){k.box(a,3.28,zc+.15,.377,.177,.464,'#758278');k.cylinder(a,3.387,zc+.15,.131,.138,.04,'#596a60',12);}
  for(let i=0;i<5;i++)k.box(18.02+i*.435,3.175,zc, .013,.012,2.68,'#67776c');
  for(let j=0;j<5;j++)k.box(17.61,3.177,zc-1.07+j*.515,3.63,.013,.012,'#6d7b70');
  panes.finish(k);
}

/** 大金属雨篷与玻璃厅有真正通风开口；两翼和转角均可斜向看进室内。 */
export function buildTowerLobby(k:ModelKit,x:number,z:number,w:number,d:number,kind:LobbyKind):void{
  const curtain=new Panes(),jin=kind==='金茂',finance=kind==='环球',h=jin?1.86:finance?1.70:1.99,hw=w/2,hd=d/2;
  const zf=z-hd,zb=z+hd,metal=jin?'#897756':finance?'#667f83':'#6d7970',rich=jin?'#d2bb87':'#a9906c';
  const ring:FloorPoint[]=[[x-hw+.35,zf+.04],[x-hw*.37,zf-.055],[x+hw*.40,zf-.055],[x+hw-.30,zf+.04],
    [x+hw,zf+.35],[x+hw,zb-.36],[x+hw-.32,zb],[x-hw+.30,zb],[x-hw,zb-.31],[x-hw,zf+.34]];
  slab(k,ring,.00,.106,'#9e9c8d');
  slab(k,ring,h-.132,h-.025,finance?'#899294':'#a39578',finance?'metal':'stone');
  slab(k,ring,h-.023,h+.029,metal,'metal');
  for(let i=0;i<ring.length;i++)span(k,ring[i],ring[(i+1)%ring.length],h-.146,.034,.052,rich,{finish:'metal'});
  // 折边金属和防滑石板在檐上产生近景可见的接缝，尺寸随轴网变化。
  for(let i=0;i<Math.floor(w/.37);i++){
    const xx=x-hw+.33+i*.37;
    k.box(xx,h+.038,zf+.36,.012,.011,.48,jin?'#8e8872':'#748078');
    k.box(xx,h+.039,zb-.36,.012,.011,.47,'#758478');
  }
  for(let i=0;i<Math.floor(d/.42);i++)for(const s of [-1,1]){
    k.box(x+s*(hw-.275),h+.039,zf+.36+i*.415,.31,.011,.016,'#798273');
  }
  // 后场承重，到客大堂背墙向核心筒退进，接待员与候客席之间留下通道。
  const coreDepth=d*.50,coreWidth=w*.68;
  k.box(x,(h-.19)*.5,z+.14,coreWidth,h-.19,coreDepth,'#969588');
  stoneWall(k,x,z+(.14-coreDepth*.5)-.055,coreWidth-.06,h-.16);
  const backWall=z+(.14-coreDepth*.5)-.137;
  if(jin){
    const ww=coreWidth*.48;
    for(let i=0;i<13;i++)k.box(x+coreWidth*.18+(i-6)*ww/13,h*.58,backWall-.01,.028,h*.54,.049,'#a99874',{finish:'metal'});
    k.box(x-coreWidth*.25,h*.62,backWall-.026,.64,.414,.057,'#6d6b55');
    k.box(x-coreWidth*.25,h*.62,backWall-.064,.56,.336,.012,'#a99a75');
  }else{
    k.box(x+.12,h*.61,backWall-.015,.695,.347,.047,finance?'#425a61':'#66674f',{finish:'metal'});
    for(let i=0;i<3;i++)k.box(x-.06+i*.14,h*.63,backWall-.046,.084,.18-i*.035,.012,finance?'#a3bfbd':'#c2a87b');
  }
  const desk=x+(jin?-.56:finance?.69:-.69);
  k.box(desk,.363,backWall-.275,1.13,.50,.307,jin?'#7d6e53':'#7d6b55',{finish:'timber'});
  k.box(desk,.642,backWall-.275,1.23,.066,.401,'#c1b69e');
  k.box(desk-.19,.738,backWall-.247,.118,.142,.039,'#394747',{rx:-.17});
  // 门框退入骑廊，门外立柱跨过门洞。透过门洞可见内墙、柜台及两侧座椅。
  const doorX=x+(jin?-.02:finance?.32:.52),doorZ=zf+.36;
  lobbyDoor(k,curtain,doorX,doorZ,1.05,h-.218);
  for(const [left,right] of [[x-hw+.16,doorX-.60],[doorX+.60,x+hw-.17]]){
    if(right-left<.09)continue;
    const yy=(h-.14+.15)/2,zz=zf+.255,count=Math.max(1,Math.round((right-left)/.49));
    for(let i=0;i<count;i++){
      const a=left+(right-left)*i/count,b=left+(right-left)*(i+1)/count;
      frontPane(curtain,(a+b)/2,zz,b-a-.025,.147,h-.158);
      k.box(a,yy,zz,.029,h-.3,.069,metal,{finish:'metal'});
    }
    k.box((left+right)/2,h*.68,zz,right-left,.029,.059,metal,{finish:'metal'});
    k.box((left+right)/2,.182,zz,right-left,.058,.10,metal,{finish:'metal'});
  }
  for(const s of [-1,1]){
    const xx=x+s*(hw-.107);
    for(let j=0;j<4;j++){
      const a=zf+.34+j*(d-.71)/4,b=a+(d-.71)/4;
      curtain.quad([xx,.17,a],[xx,h-.16,a],[xx,h-.16,b],[xx,.17,b]);
      k.box(xx,(h+.01)/2,a,.060,h-.26,.038,metal,{finish:'metal'});
    }
    k.box(xx,h*.68,z,.076,.029,d-.69,metal,{finish:'metal'});
    // 向江的一侧为通勤廊，反向观察能越过后场看到百叶与入口。
    const wing=x+s*w*.391;
    k.box(wing,.421,z+.61,.35,.18,1.08,'#957e5f',{finish:'timber'});
    for(const q of [-1,1])k.box(wing,.246,z+.61+q*.369,.25,.20,.067,metal,{finish:'metal'});
    frontPane(curtain,wing,zb-.105,.48,.143,h-.16);
    k.box(x+s*(hw-.28),h*.49,zb-.11,.076,h-.24,.078,metal,{finish:'metal'});
  }
  k.box(x,.83,zb-.106,w*.52,1.41,.150,finance?'#677a78':'#827c67');
  for(let j=0;j<13;j++)k.box(x+(j-6)*w*.035,.94,zb-.019,.027,1.13,.039,metal,{finish:'metal'});
  k.box(x+.49,.752,zb-.021,.42,1.25,.080,'#535d52',{finish:'metal'});
  if(finance){
    for(const q of [-1,1]){
      const xx=x+q*hw*.63;
      k.beam([xx,.12,zf+.096],[xx-q*.47,h-.138,zf+.052],.071,'#8c9d9b',8);
      k.beam([xx,.12,zf+.096],[xx+q*.438,h-.138,zf+.096],.058,'#9aa6a3',8);
    }
  }else{
    for(const a of [-.84,-.43,.45,.84]){
      const xx=x+hw*a;
      k.cylinder(xx,h*.474,zf+.124,jin?.058:.040,jin?.079:.061,h-.243,metal,jin?8:12,{finish:'metal'});
      if(jin)k.cylinder(xx,.158,zf+.124,.092,.10,.086,PLASTER,8);
    }
  }
  for(let j=0;j<Math.round(w/.162);j++){
    const xx=x-hw+.22+j*.157;
    k.box(xx,h-.187,zf+.45,.044,.047,.77,jin?'#9b8766':finance?'#708280':'#a28766',{finish:finance?'metal':'timber'});
  }
  for(const q of [-1,1]){
    const xx=x+q*w*.265;
    k.box(xx,h-.169,zf+.64,.55,.021,.042,'#efd4a4',{glow:.63});
    pendant(k,xx,zf+.885,h-.40,h-.151);
  }
  // 连通楼内的实心脚部覆盖塔身原底面，顶上的露天维修席留空。
  k.box(x,.47,z+.15,w*.50,.93,d*.46,'#74817b');
  curtain.finish(k);
}

/** 三轮货板车和一辆自行车形成靠墙的服务区，不占临江步道。 */
function delivery(k:ModelKit,x:number,z:number):void{
  for(const dx of [-.31,.31]){
    const wheel=new THREE.TorusGeometry(.203,.024,6,16);
    k.mesh(wheel,x+dx,.292,z,'#444b3f',{finish:'metal'});
    for(let j=0;j<4;j++){const a=j*Math.PI/4;k.beam([x+dx-.18*Math.cos(a),.292-.18*Math.sin(a),z],
      [x+dx+.18*Math.cos(a),.292+.18*Math.sin(a),z],.006,'#879082',4);}
  }
  const a:Point3=[x-.31,.292,z],b:Point3=[x-.10,.606,z],c:Point3=[x+.31,.292,z],d:Point3=[x+.145,.64,z];
  for(const [p,q] of [[a,b],[a,[x+.019,.291,z]],[b,[x+.019,.291,z]],[[x+.019,.291,z],d],[d,c],[d,b]] as [Point3,Point3][])
    k.beam(p,q,.015,'#677866',6);
  k.box(x-.103,.646,z,.147,.042,.088,'#654f3c');
  k.beam(d,[x+.201,.756,z],.013,'#879387',6);k.box(x+.196,.764,z,.045,.017,.176,'#6a7469');
  for(const xx of [x+1.00,x+1.51])for(const zz of [z-.120,z+.12])
    k.cylinder(xx,.127,zz,.079,.079,.047,'#515a4e',8,{rx:Math.PI/2});
  k.box(x+1.26,.252,z,.76,.112,.39,'#9b7c58',{finish:'timber'});
  for(const dx of [1.04,1.43])k.box(x+dx,.425,z,.318,.22,.292,'#b39b74',{finish:'fabric'});
  k.beam([x+1.63,.247,z+.11],[x+1.77,.709,z+.11],.017,IRON,6);
}

/** 工务作坊与一间独立的工具房共用长屋檐，门口为雨水槽与自行车位。 */
function repairLane(k:ModelKit):void{
  const x=-4.53,z=-10.44,w=3.12;
  k.box(x,.09,z+.83,w+.18,.158,1.91,'#928e7a');
  k.box(x,1.04,z+1.46,w,1.92,.37,'#938d75');
  for(const s of [-1,1])k.box(x+s*(w/2-.08),1.01,z+.75,.15,1.85,1.43,'#94816a');
  k.box(x,1.977,z+.72,w+.21,.115,1.89,'#718073',{rx:-.09,finish:'metal'});
  for(let i=0;i<17;i++)k.beam([x-w*.5+i*w/16,1.958,z-.205],[x-w*.5+i*w/16,2.129,z+1.655],.016,'#849184',5);
  for(const xx of [x-.84,x+.04]){
    k.box(xx,2.195,z+.98,.37,.227,.334,'#768274',{finish:'metal'});
    k.cylinder(xx,2.331,z+.98,.134,.141,.056,'#596a5f',12,{finish:'metal'});
    for(let i=0;i<5;i++)k.box(xx,2.362,z+.98,.218,.014,.012,'#909a86',{ry:i*.628,finish:'metal'});
  }
  k.box(x-.79,.81,z+.51,1.14,1.47,.115,'#6f776c',{finish:'metal'});
  for(let i=0;i<14;i++)k.box(x-.79,.168+i*.099,z+.445,1.16,.027,.021,'#98a08d',{finish:'metal'});
  k.box(x-.79,1.659,z+.465,1.23,.14,.219,'#727c71');
  k.box(x+.47,.597,z+.79,.80,.133,.44,WOOD,{finish:'timber'});
  for(const q of [-1,1])k.box(x+.47+q*.30,.342,z+.79,.08,.448,.281,IRON);
  for(let j=0;j<4;j++)k.box(x+.25+j*.17,.764,z+.80,.130,.193,.15,GOODS[j]);
  k.sign('修 配 间',x+.45,1.376,z+1.253,.54,.203,{ry:Math.PI,paper:'#6e7360',ink:'#ded2a9'});
  k.box(x+.47,1.798,z+.487,.64,.048,.131,'#e4d3a8',{glow:.61});
  delivery(k,x-.755,z+.085);
  k.box(x+1.28,1.01,z+.23,.083,1.78,.09,'#616e61',{finish:'metal'});
  for(const y of [.41,.94,1.50])k.box(x+1.28,y,z+.23,.121,.044,.136,'#9c9e84');
}

/** 连接上海中心裙房与书报社二层，用独立玻璃、桁架和防滑楼板跨过后勤小巷。 */
function bridge(k:ModelKit):void{
  const x=13.19,z=-9.12,w=4.30,d=.673,panes=new Panes();
  const pitch=-.046,level=(xx:number)=>1.994+(xx-x)*pitch;
  k.box(x,level(x),z,w,.135,d+.14,'#7f8779',{finish:'metal',rz:pitch});
  k.box(x,level(x)+.788,z,w+.08,.085,d+.19,'#849484',{finish:'metal',rz:pitch});
  for(const sg of [-1,1]){
    const zz=z+sg*d/2;
    for(let j=0;j<6;j++){
      const a=x-w/2+j*w/6,b=a+w/6;
      k.beam([a,level(a)+.10,zz],[b,level(b)+.738,zz],.019,'#7d8c7e',6);
      panes.quad([a,level(a)+.08,zz],[a,level(a)+.74,zz],[b,level(b)+.74,zz],[b,level(b)+.08,zz]);
      k.box(a,level(a)+.41,zz,.026,.689,.041,IRON,{finish:'metal'});
    }
    k.box(x,level(x)+.393,zz,w,.031,.062,'#9f9f86',{finish:'metal',rz:pitch});
  }
  for(const xx of [x-.90,x+.39])k.box(xx,level(xx)-.078,z,.387,.024,.119,'#e8d4a4',{glow:.59,rz:pitch});
  panes.finish(k);
}

/** 轮渡方向的广场使用嵌钢铺条、长椅与共享小桌，便于从转角读出真实动线。 */
function landing(k:ModelKit):void{
  const x=-13.92,z=-7.05;
  const tile=new Brickwork(),stone=['#8d8c7d','#8b897a','#8e8f80','#919081','#88897b'];
  /** 水磨石随门口收边，表面紧贴路基且低于人物鞋底的可见厚度。 */
  function pave(left:number,right:number,near:number,far:number,w:number,d:number,seed:number):void{
    const lines=Math.ceil((far-near)/d);
    for(let j=0;j<lines;j++){
      const z0=near+j*(far-near)/lines+.004,z1=near+(j+1)*(far-near)/lines-.004;
      for(let i=-1;i<=Math.ceil((right-left)/w);i++){
        const shift=(j%2)*.5*w,l=Math.max(left,left+i*w+shift)+.005,r=Math.min(right,left+(i+1)*w+shift)-.005;
        if(r<=l)continue;
        tile.quad([l,.014,z0],[l,.014,z1],[r,.014,z1],[r,.014,z0],stone[(seed+i*7+j*9)%stone.length]);
      }
    }
  }
  // 光井与既有行道树之间保留完整路面，入口前石材换向，自然导入三个门厅。
  pave(-19.81,19.64,-13.02,-11.65,.72,.26,57);
  for(const [l,r,n,f] of [[-19.68,-12.66,-11.65,-11.23],[-1.88,1.90,-11.65,-9.43],
      [3.04,6.40,-11.65,-10.98],[8.29,12.89,-11.65,-9.53],[14.82,19.61,-11.65,-10.94]])
    pave(l,r,n,f,.31,.59,91);
  // 前排门厅石板高出公共铺装八毫米。沿用真实板缝，以连续 UV 使潮迹跨过相邻短砖。
  const g=tile.geometry(),positions=g.attributes.position,colors=g.attributes.color,uv:number[]=[];
  const whitePoint=new THREE.Color(0x9e9b8e);
  for(let i=0;i<positions.count;i++){
    uv.push(positions.getX(i)/4.8,positions.getZ(i)/2.4+.68);
    colors.setXYZ(i,colors.getX(i)/whitePoint.r,colors.getY(i)/whitePoint.g,colors.getZ(i)/whitePoint.b);
  }
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const material=quayStone(true,true);material.vertexColors=true;
  const pavers=new THREE.Mesh(g,material);pavers.name='北岸门厅 · 长条花岗石';pavers.receiveShadow=true;
  k.root.getObjectByName('轮渡与门厅之间的石铺庭院')!.add(pavers);
  for(const xx of [-18.93,-12.24,-3.41,6.52,12.22,18.60]){
    k.box(xx,.023,-11.62,.315,.014,.160,'#65736a',{finish:'metal'});
    for(let j=0;j<8;j++)k.box(xx-.134+j*.038,.035,-11.62,.010,.012,.144,'#939383',{finish:'metal'});
  }
  for(let row=0;row<6;row++)for(let col=0;col<8;col++){
    const xx=x+(col-3.5)*.625,zz=z+(row-2.5)*.406;
    k.box(xx,.034,zz,.612,.044,.393,STONE[(Math.floor(col/2)+row)%4]);
  }
  for(const xx of [x-.92,x+.83]){
    k.box(xx,.241,z+.60,1.12,.28,.41,'#a89d86');
    for(let j=0;j<4;j++)k.box(xx,.406,z+.45+j*.10,1.19,.047,.073,'#927755',{finish:'timber'});
  }
  // 石砌花池端部收圆，常绿灌木与直立的观赏草组成连续岸角。
  for(const [xx,zz] of [[-11.98,-8.08],[14.87,-6.11],[18.82,-6.15]]){
    k.box(xx,.158,zz,1.08,.287,.52,'#a39e86');
    for(const s of [-1,1])k.cylinder(xx+s*.527,.157,zz,.259,.26,.285,'#a39e86',12);
    k.box(xx,.319,zz,1.17,.055,.455,'#666c50');
    for(let j=0;j<7;j++){
      const a=j*2.51,dx=(j-3)*.151;
      k.sphere(xx+dx,.419+.038*Math.cos(a),zz+.093*Math.sin(a),.154,.178,.143,j%3?'#5b7456':'#788564');
      if(j%2===0)for(let q=-1;q<=1;q++)k.beam([xx+dx,.43,zz],[xx+dx+.068*q,.709+.087*Math.cos(a+q),zz+.057*q],.010,'#969265',4);
    }
  }
  for(const [xx,zz] of [[-12.65,-10.04],[-12.31,-8.88],[14.38,-10.08]]){
    k.cylinder(xx,.37,zz,.036,.065,.53,IRON,7,{finish:'metal'});
    k.cylinder(xx,.647,zz,.235,.231,.048,'#b19972',15,{finish:'timber'});
    for(const sign of [-1,1]){
      const cx=xx+sign*.312;
      k.box(cx,.36,zz,.198,.045,.185,WOOD,{finish:'timber'});
      for(const dz of [-.058,.058])k.beam([cx+sign*.063,.075,zz+dz],[cx-sign*.061,.347,zz+dz],.011,IRON,5);
      k.box(cx+sign*.089,.493,zz,.029,.198,.187,'#956f4e',{finish:'timber'});
    }
  }
}

/** 用两座尺度不同、入口后退的街坊、工务巷和空中连廊串起浦东背街。 */
export function buildRearQuarter(k:ModelKit):void{
  k.group('申江旧货仓 · 拱廊咖啡与读报室',()=>warehouse(k));
  k.group('浦江书报社 · 圆角办公与临街报刊厅',()=>modernPress(k));
  k.group('设备后街 · 工务间与货车',()=>repairLane(k));
  k.group('跨巷玻璃连廊',()=>bridge(k));
  k.group('轮渡与门厅之间的石铺庭院',()=>landing(k));
}

/** 门厅共享同一组有实际透视的中性玻璃材质，透射效果亦可在 GLB 中保留。 */
export function finishRearGlass(root:THREE.Group):void{
  const mat=new THREE.MeshPhysicalMaterial({color:0xbfd9d1,roughness:.15,metalness:.28,clearcoat:.82,
    clearcoatRoughness:.14,transparent:true,opacity:.17,depthWrite:false,side:THREE.DoubleSide});
  coatArchitecturalSurface(mat,'glass','river',1.28);mat.name='市街玻璃 · 薄片反射与透视';
  root.traverse(obj=>{
    if(!(obj instanceof THREE.Mesh)||obj.parent?.name!=='北岸 · 透明隔热玻璃')return;
    obj.material=mat;obj.castShadow=false;obj.receiveShadow=false;
  });
}
