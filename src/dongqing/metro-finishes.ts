import * as THREE from 'three';
import {ModelKit,type Point3} from './kit';

const FLOOR=-6.03;
const BRUSHED='#abc1c2';
const DARK='#344d53';
const TYPE='"PingFang SC","Helvetica Neue",Arial,sans-serif';

/** 由折线冲压出有卷边的座壳，侧面收窄使扶手间留出真实间隙。 */
function pressedSeat(width:number,length:number,height:number):THREE.BufferGeometry{
  const path=[
    [.98,.01],[1,.095],[.86,.15],[.33,.11],[.18,.14],
    [.12,.24],[-.045,.87],[-.05,.98],[-.12,1],[-.16,.96],[-.02,.18],[.12,.055],[.86,.045]
  ];
  const positions:number[]=[],indices:number[]=[];
  for(let j=0;j<path.length;j++){
    const [z,y]=path[j],upper=y>.54,half=width*(upper?.45:.50);
    const rounded=upper?.025:.015;
    for(const [x,dy] of [[-half,.009],[-half+rounded,0],[half-rounded,0],[half,.009]]){
      positions.push(x,y*height+dy,z*length);
    }
  }
  for(let j=0;j<path.length;j++){
    const n=(j+1)%path.length;
    for(let i=0;i<3;i++){const a=j*4+i,b=n*4+i;indices.push(a,b,a+1,a+1,b,b+1);}
  }
  const triangles=THREE.ShapeUtils.triangulateShape(path.map(([z,y])=>new THREE.Vector2(z,y)),[]);
  for(const side of [0,3])for(const [a,b,c] of triangles){
    if(side===0)indices.push(side+4*a,side+4*b,side+4*c);else indices.push(side+4*c,side+4*b,side+4*a);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}
const PLATFORM_SEAT=pressedSeat(.59,.395,.442);
const CABIN_SEAT=pressedSeat(.63,.387,.617);

/** 三座候车椅使用压制钢壳、卷边、可落地的承载横梁及螺栓脚。 */
export function waitingBench(k:ModelKit,x:number):void{
  const z=11.41;
  k.box(x,FLOOR+.298,z+.135,1.95,.088,.106,DARK,{finish:'metal'});
  for(const s of [-1,1]){
    const u=x+s*.665;
    k.box(u,FLOOR+.027,z+.137,.20,.048,.338,'#677776',{finish:'metal'});
    k.box(u,FLOOR+.163,z+.135,.106,.235,.152,'#496066',{finish:'metal'});
    for(const v of [-.112,.112])k.cylinder(u,FLOOR+.061,z+.137+v,.032,.031,.020,'#c5ccc1',6,{finish:'metal'});
  }
  for(const i of [-1,0,1]){
    const u=x+i*.65;
    k.mesh(PLATFORM_SEAT,u,FLOOR+.345,z,i===0?'#88a8a7':'#79979a',{finish:'ceramic'});
    // 靠背的格栅用三个有深度的横向压槽，远看也能读出椅背的厚度。
    for(let j=0;j<3;j++)k.box(u,FLOOR+.715-j*.047,z+.019+j*.012,.37,.021,.013,'#425f65',{rx:.22});
    k.box(u,FLOOR+.392,z+.383,.48,.022,.022,'#bacdc4',{finish:'metal'});
  }
  for(const s of [-1,1]){
    const u=x+s*.98;
    const tube:Point3[]=[[u,FLOOR+.36,z+.293],[u,FLOOR+.56,z+.293],[u,FLOOR+.591,z+.25],[u,FLOOR+.591,z+.041],[u,FLOOR+.50,z+.02]];
    for(let j=1;j<tube.length;j++)k.beam(tube[j-1],tube[j],.022,BRUSHED,8);
  }
}

/** 站内双面石英钟，钟框、玻璃封边、分钟刻度及表针均为独立实体。 */
function platformClock(k:ModelKit,x:number,z:number):void{
  const y=-3.53;
  k.box(x,-2.842,z,.26,.072,.26,DARK,{finish:'metal'});
  k.cylinder(x,-3.014,z,.031,.031,.308,BRUSHED,8,{finish:'metal'});
  k.cylinder(x,y,z,.33,.33,.168,'#445b61',36,{rx:Math.PI/2,finish:'metal'});
  for(const s of [-1,1]){
    k.cylinder(x,y,z+s*.094,.314,.314,.021,'#bdcac4',36,{rx:Math.PI/2,finish:'metal'});
    k.cylinder(x,y,z+s*.110,.282,.282,.017,'#f5e8bd',36,{rx:Math.PI/2,glow:.24});
    const face=z+s*.122;
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,r=i%3===0?.224:.237;
      k.box(x+Math.sin(a)*r,y+Math.cos(a)*r,face,i%3===0?.021:.012,i%3===0?.064:.032,.008,'#354349',{rz:-a});
    }
    // 仪表固定在展演的傍晚时刻，镜片两侧各有可读表盘。
    k.beam([x,y,face+s*.011],[x-s*.074,y-.117,face+s*.011],.014,'#283e45',6);
    k.beam([x,y,face+s*.020],[x+s*.163,y+.102,face+s*.020],.011,'#283e45',6);
    k.cylinder(x,y,face+s*.028,.022,.022,.013,'#b75f48',8,{rx:Math.PI/2});
  }
}

/** 在低净高夹层安装分段灯槽、光栅端帽、灯管和悬架，楼梯通高部分保持敞开。 */
export function stationCeiling(k:ModelKit):void{
  const y=-3.042,z=10.43;
  for(const [left,right] of [[-22.19,-18.12],[-9.05,22.13]]){
    const length=right-left,c=(left+right)/2;
    k.box(c,-2.846,z,length,.123,.221,'#485c61',{finish:'metal'});
    k.box(c,-2.914,z+.088,length,.048,.076,'#98a5a1',{finish:'metal'});
    const count=Math.max(1,Math.round(length/3.5));
    for(let i=0;i<count;i++){
      const x=left+(i+.5)*length/count,w=length/count-.34;
      for(const dx of [-w*.34,w*.34])k.box(x+dx,-2.948,z,.044,.135,.11,'#859291',{finish:'metal'});
      k.box(x,y,z,w,.115,.43,DARK,{finish:'metal'});
      for(const v of [-.196,.196])k.box(x,y-.034,z+v,w,.086,.046,'#afbdba',{finish:'metal'});
      for(const v of [-.101,.101]){
        // 下垂的圆柱扩散片从站台和列车两侧均可见，灯之间可透视到槽底。
        k.cylinder(x,y-.077,z+v,.045,.045,w-.32,'#ccdfdf',8,{rz:Math.PI/2,glow:.65});
      }
      for(const s of [-1,1]){
        k.box(x+s*(w*.5-.056),y-.022,z,.107,.146,.434,'#76898b',{finish:'metal'});
        for(let j=0;j<3;j++)k.box(x+s*(w*.5-.17-j*.043),y-.088,z,.022,.052,.381,'#738588',{finish:'metal'});
      }
    }
  }
  for(const x of [-2.62,15.1])platformClock(k,x,10.08);
}

/** 近候车椅的釉砖立柱带有设备检修盖、消防通话盒和两片折钢牛腿。 */
export function platformPier(k:ModelKit,x:number):void{
  const z=11.42;
  k.box(x,FLOOR+.066,z,.556,.126,.531,'#536968',{finish:'metal'});
  k.box(x,FLOOR+1.544,z,.418,2.875,.402,'#748581');
  for(let row=0;row<8;row++){
    const yy=FLOOR+.314+row*.343,swatch=['#c0c5b3','#c6c6b4','#b5c3b6'][row%3];
    k.box(x,yy,z,.446,.317,.421,row<2?'#667f79':swatch,{finish:'ceramic'});
  }
  k.box(x,FLOOR+2.989,z,.509,.148,.48,'#73928b',{finish:'metal'});
  k.box(x,-2.956,z,.587,.107,.54,'#839690',{finish:'metal'});
  for(const s of [-1,1])k.beam([x+s*.205,-3.11,z],[x+s*.53,-2.829,z],.049,'#829595',6);
  const face=z+.222;
  k.box(x,FLOOR+1.45,face,.303,.526,.073,'#6e7970',{finish:'metal'});
  k.box(x,FLOOR+1.45,face+.044,.262,.478,.033,'#af5844',{finish:'ceramic'});
  k.box(x,FLOOR+1.528,face+.067,.203,.159,.013,'#d7c8a9',{finish:'metal'});
  for(let i=0;i<4;i++)k.box(x,FLOOR+1.575-i*.028,face+.078,.147,.009,.009,'#5d665e');
  k.cylinder(x,FLOOR+1.332,face+.077,.049,.049,.029,'#d9c396',12,{rx:Math.PI/2,finish:'metal'});
  k.cylinder(x,FLOOR+1.332,face+.098,.030,.030,.016,'#993f35',10,{rx:Math.PI/2});
  k.box(x,FLOOR+2.23,face,.318,.364,.041,'#58766b',{finish:'ceramic'});
  k.sign('2',x,FLOOR+2.23,face+.025,.264,.297,{paper:'#557560',ink:'#f5ecd5',font:TYPE});
}

/** 增添车窗后的双色模压座椅、下部护板、暖光檐和两幅原创车内灯箱。 */
export function carriageFittings(k:ModelKit):void{
  for(const side of [-1,1]){
    for(const [i,x] of [-3.24,-.88,.01,.90,3.24].entries()){
      const swatch=i===0||i===4?'#b47554':i===2?'#769a99':'#678d91';
      const rotationY=side>0?Math.PI:0;
      k.mesh(CABIN_SEAT,x,.315,side*.921,swatch,{ry:rotationY,finish:'ceramic'});
      k.box(x,.182,side*.82,.099,.241,.19,'#778780',{finish:'metal'});
      k.box(x,.879,side*.932,.50,.028,.038,'#c7bf9b',{finish:'metal'});
    }
    k.box(0,1.551,side*.996,3.23,.192,.098,'#a9a492',{finish:'ceramic'});
    k.box(0,1.562,side*.934,3.18,.106,.034,'#f2daa5',{glow:.50});
    for(let i=0;i<13;i++)k.box(-1.39+i*.23,1.561,side*.907,.042,.041,.012,i===6?'#a64a33':'#356659');
    k.box(0,1.708,side*.917,7.52,.098,.109,'#bcb59b',{finish:'metal'});
    k.box(0,1.675,side*.851,7.36,.042,.048,'#ffdf9e',{glow:.75});
    for(const x of [-3.24,-1.3,0,1.3,3.24]){
      k.box(x,.117,side*1.138,x===0?1.65:.53,.033,.020,'#8f9f98',{finish:'metal'});
    }
  }
  for(const x of [-1.13,1.13]){
    for(const dx of [-.176,.176])k.box(x+dx,1.437,-.965,.021,.314,.024,'#a5aaa0',{finish:'metal'});
    k.box(x,1.096,-.959,.559,.664,.065,'#786f5c',{finish:'metal'});
    k.box(x,1.096,-.916,.517,.625,.025,'#d5c4a4',{finish:'ceramic'});
  }
}

/** 固定车窗用折弯不锈钢翻边包住深色橡胶圈；四个弧角占据原方窗的空隙。 */
export function windowBezel(k:ModelKit,x:number,y:number,z:number,w:number,h:number,side:number):void{
  const p:number[]=[],colors:number[]=[],ix:number[]=[];
  const rubber=new THREE.Color('#37494b'),lip=new THREE.Color('#b5bfb7'),shell=new THREE.Color('#acbab5');
  const cx=w/2-.083,cy=h/2-.083;
  const rings:[number,number,THREE.Color][]=[[.066,.014,rubber],[.087,.035,rubber],[.102,.036,lip],[.115,.016,shell]];
  for(let band=1;band<rings.length;band++){
    const [inner,zi,ci]=rings[band-1],[outer,zo,co]=rings[band],first=p.length/3;
    for(let corner=0;corner<4;corner++){
      const sx=corner===0||corner===3?1:-1,sy=corner<2?1:-1;
      for(let step=0;step<=4;step++){
        const a=(corner+step/4)*Math.PI/2,dx=Math.cos(a),dy=Math.sin(a);
        p.push(cx*sx+inner*dx,cy*sy+inner*dy,side*zi,cx*sx+outer*dx,cy*sy+outer*dy,side*zo);
        colors.push(ci.r,ci.g,ci.b,co.r,co.g,co.b);
      }
    }
    for(let j=0;j<20;j++){
      const a=first+2*j,b=first+2*((j+1)%20);
      ix.push(a,a+1,b+1,a,b+1,b);
    }
  }
  for(const [sx,sy] of [[-1,-1],[-1,1],[1,-1],[1,1]]){
    const at=p.length/3;
    p.push(sx*(cx+.114),sy*(cy+.114),.014*side);colors.push(shell.r,shell.g,shell.b);
    for(let step=0;step<=4;step++){
      const a=step*Math.PI/8;p.push(sx*(cx+.114*Math.cos(a)),sy*(cy+.114*Math.sin(a)),.014*side);
      colors.push(shell.r,shell.g,shell.b);if(step>0)ix.push(at,at+step,at+step+1);
    }
  }
  // 正反面的主法线都朝向各自车外，使铝边在掠射光下依然平滑。
  if(side<0)for(let i=0;i<ix.length;i+=3){const tmp=ix[i+1];ix[i+1]=ix[i+2];ix[i+2]=tmp;}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(p,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(ix);geometry.computeVertexNormals();k.mesh(geometry,x,y,z,'#ffffff',{finish:'ceramic'});
}

/** 压制车顶蒙皮由纵肋和可拆盖板构成；铝合金滴水槽与窗框之间留出深色胶缝。 */
export function carriageRoofRibs(k:ModelKit):void{
  for(const s of [-1,1]){
    k.box(0,1.838,s*1.095,7.63,.039,.047,'#97a7a4',{finish:'metal'});
    k.box(0,1.815,s*1.111,7.62,.017,.022,'#4f6264',{finish:'metal'});
    for(const [y,z] of [[1.915,1.018],[2.033,.715]]){
      k.cylinder(0,y,s*z,.011,.011,7.58,'#aeb9b4',6,{rz:Math.PI/2,finish:'ceramic'});
    }
    for(const x of [-3.71,-1.55,1.55,3.71]){
      const points:Point3[]=[[x,1.845,s*1.089],[x,1.953,s*.985],[x,2.024,s*.773],[x,2.065,s*.49]];
      for(let i=1;i<points.length;i++)k.beam(points[i-1],points[i],.008,'#83928c',5);
    }
  }
}

let prints:THREE.MeshBasicMaterial|undefined;
/** 把玉兰花与江岸夜航插画只印制一次，沿车厢背侧悬挂，周围保留通透车窗。 */
export function saloonPrints():THREE.Mesh{
  if(!prints){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=320;
    const c=canvas.getContext('2d')!;
    c.fillStyle='#e4c999';c.fillRect(0,0,256,320);c.fillStyle='#b95242';c.fillRect(0,220,256,100);
    c.strokeStyle='#54604d';c.lineWidth=6;c.beginPath();c.moveTo(30,225);c.bezierCurveTo(93,171,106,111,197,66);c.stroke();
    for(const [x,y,size] of [[98,157,1.05],[146,103,.83],[197,67,.60]]){
      for(let i=0;i<5;i++){
        c.save();c.translate(x,y);c.rotate(-1.3+i*.51);c.scale(size,size);c.beginPath();c.moveTo(0,1);
        c.bezierCurveTo(-19,-13,-17,-43,-6,-58);c.bezierCurveTo(12,-42,23,-16,0,1);
        c.fillStyle=['#bd7161','#d6957e','#efe0b7','#fcf0cd','#d68e74'][i];c.fill();c.restore();
      }
    }
    c.fillStyle='#f8e9c9';c.font='bold 37px '+TYPE;c.fillText('玉兰花期',20,271);
    c.font='13px Helvetica,Arial';c.fillText('MAGNOLIAS OF SHANGHAI',21,296);
    c.fillStyle='#244953';c.fillRect(256,0,256,320);c.fillStyle='#e5c890';c.beginPath();c.arc(440,86,31,0,2*Math.PI);c.fill();
    c.fillStyle='#468087';c.beginPath();c.moveTo(256,177);c.quadraticCurveTo(372,99,512,156);c.lineTo(512,224);c.lineTo(256,224);c.fill();
    c.fillStyle='#233c45';for(const [x,y,w] of [[263,160,18],[285,143,27],[317,135,18],[340,112,20],[365,151,27],[402,135,18],[427,151,32],[466,146,18],[490,131,20]])c.fillRect(x,y,w,227-y);
    c.strokeStyle='#d1a15c';c.lineWidth=4;c.beginPath();c.moveTo(260,229);c.bezierCurveTo(329,193,402,245,504,198);c.stroke();
    c.fillStyle='#efe0b6';c.font='bold 36px '+TYPE;c.fillText('浦江夜航',276,270);
    c.font='13px Helvetica,Arial';c.fillText('NIGHT FERRY  /  HUANGPU',277,296);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
    prints=new THREE.MeshBasicMaterial({map:texture});prints.name='上海地铁车厢原创灯箱插画';
  }
  const pos:number[]=[],uv:number[]=[],ix:number[]=[];
  for(const [i,x] of [-1.13,1.13].entries()){
    const a=i*4,z=-.899;
    pos.push(x-.245,.801,z,x+.245,.801,z,x+.245,1.389,z,x-.245,1.389,z);
    uv.push(i*.5+.006,.009,i*.5+.494,.009,i*.5+.494,.991,i*.5+.006,.991);ix.push(a,a+1,a+2,a,a+2,a+3);
  }
  const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geom.setIndex(ix);geom.computeVertexNormals();
  const mesh=new THREE.Mesh(geom,prints);mesh.name='背侧窗间 · 玉兰与夜航画框';return mesh;
}
