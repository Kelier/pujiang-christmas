import {HALL_LIGHT_X,HALL_LIGHT_Z,PLATFORM_LIGHT_X,PLATFORM_LIGHT_Z,TUNNEL_LIGHT_Z} from './station-fixtures';
import {coatArchitecturalSurface,type ProbeLocation,type SurfaceFinish} from './architectural-surfaces';
import * as THREE from 'three';
import { ModelKit, type Point3 } from './kit';
import {buildShoppingArcade} from './metro-commerce';
import {carriageFittings,carriageRoofRibs,platformPier,saloonPrints,stationCeiling,waitingBench,windowBezel} from './metro-finishes';
import {LINE_GREEN,lineTwoPlatform,platformScreens} from './metro-boarding';

const B1=-2.49;
const B2=-6.03;
const TRACK_Z=7.53;
const EXTENT=22.31;
const B1_FRONT=13.13;
const B2_FRONT=13.24;
const NORTH_REAR=-13.19;
const NORTH_CUTS:[number,number,number][]=[[-22.31,-17.55,-10.04],[-2.64,2.18,-12.76],[6.85,10.62,-12.74],[15.23,22.31,-10.18]];
const STAIR_LEFT=-17.55;
const STAIR_RIGHT=-9.25;
const STAIR_Z=10.72;
const STAIR_HALF=.86;
const FRAME='#243b40';
const BRASS='#a58351';
const INDIGO='#284d68';
const COOLED='#a6babd';
const LATIN='"Helvetica Neue",Arial,"PingFang SC",sans-serif';
const DISPLAY='"Songti SC","Noto Serif CJK SC","SimSun",serif';
type Rect=[number,number,number,number];
type SurfaceMap=(c:CanvasRenderingContext2D,w:number,h:number)=>void;

interface StationTextures{
  warmFloor:THREE.Material;
  coolFloor:THREE.Material;
  tile:THREE.Material;
  tunnel:THREE.Material;
  soil:THREE.Material;
  serviceFloor:THREE.Material;
  art:THREE.Material;
}

/** 生成固定的材质细节，使每次打开、导出得到相同的站场。 */
function hash(a:number,b:number):number{
  const r=Math.sin(a*98.32+b*17.76)*39110.516;
  return r-Math.floor(r);
}

/** 使用浏览器画布构造可由 GLB 直接嵌入的纹理。 */
function surfaceTexture(w:number,h:number,draw:SurfaceMap,name:string):THREE.CanvasTexture{
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d',{alpha:false})!;
  draw(ctx,w,h);
  const map=new THREE.CanvasTexture(canvas);map.name=name;map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  return map;
}

/** 把一个椭圆光池或软阴影叠到烘焙漫反射图上。 */
function pool(c:CanvasRenderingContext2D,x:number,y:number,rx:number,ry:number,color:string):void{
  c.save();c.translate(x,y);c.scale(rx,ry);
  const gradient=c.createRadialGradient(0,0,.05,0,0,1);gradient.addColorStop(0,color);gradient.addColorStop(1,'rgba(0,0,0,0)');
  c.fillStyle=gradient;c.fillRect(-1,-1,2,2);c.restore();
}

/** 墙地砖都有拼缝、细骨料与轻微的使用痕迹。 */
function patina(c:CanvasRenderingContext2D,w:number,h:number,amount:number):void{
  c.save();
  for(let i=0;i<amount;i++){
    const v=hash(i,6),x=hash(i,3)*w,y=hash(i,2)*h;
    c.fillStyle=v>.54?'rgba(251,237,209,.18)':'rgba(45,41,40,.16)';
    c.fillRect(x,y,.4+v*1.4,.4+hash(i,83)*.87);
  }
  c.lineWidth=.65;c.strokeStyle='rgba(64,54,48,.16)';
  for(let i=0;i<28;i++){
    const x=hash(i,9)*w,y=hash(i,15)*h;
    c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+5+hash(i,11)*4,y+1,x+10+hash(i,32)*3,y-2);c.stroke();
  }
  c.restore();
}

/** 以世界坐标铺设两种不同的铺地图案，预烘焙顶灯、商铺和闸机的局部光照。 */
function floorMap(warm:boolean):THREE.Texture{
  return surfaceTexture(1024,warm?544:288,(c,w,h)=>{
    const zMin=warm?-13.19:8.79,zMax=warm?B1_FRONT:B2_FRONT;
    const px=(x:number)=>(x+EXTENT)/(2*EXTENT)*w;
    const py=(z:number)=>(zMax-z)/(zMax-zMin)*h;
    c.fillStyle=warm?'#aca08d':'#89989a';c.fillRect(0,0,w,h);
    const size=warm?.56:.73,stepX=size*w/(2*EXTENT),stepY=size*h/(zMax-zMin);
    let row=0;
    for(let yy=-stepY;yy<h;yy+=stepY,row++)for(let col=-1;col<w/stepX+1;col++){
      const xx=(col+(row%2 && !warm?.5:0))*stepX;
      const n=hash(row,col);
      c.fillStyle=warm?`rgb(${145+n*16},${133+n*16},${112+n*16})`:`rgb(${102+n*15},${120+n*17},${124+n*16})`;
      c.fillRect(xx+.6,yy+.55,stepX-.9,stepY-.83);
    }
    if(warm){
      // 深色边带由小块马赛克组成，漆金细线顺着人流主轴延伸。
      for(const z of [12.92,11.88,5.99,-12.83,-10.92]){
        const y=py(z);
        c.fillStyle='#415d57';c.fillRect(0,y-2.7,w,5.4);c.fillStyle='#bda271';c.fillRect(0,y-3.6,w,.9);
        for(let x=0;x<w;x+=4.7){c.fillStyle='rgba(202,197,169,.45)';c.fillRect(x,y-2.7,.5,5.4);}
      }
      for(const x of HALL_LIGHT_X){
        pool(c,px(x),py(HALL_LIGHT_Z),65,25,'rgba(255,219,159,.55)');
      }
      for(let i=0;i<17;i++)pool(c,px(-21+i*2.6),py(-11.7),49,22,'rgba(255,224,160,.35)');
      for(const x of [4.8,6.82,9.46,14.44,16.43])pool(c,px(x),py(8.35),37,31,'rgba(255,191,102,.49)');
      for(const x of [-4.7,-3.7,-2.7,-1.7,-.7,.3])pool(c,px(x),py(9.14),8.5,16,'rgba(35,37,34,.49)');
      for(const [x,z] of [[-8.0,7.32],[2.10,7.32],[11.63,7.32],[20.05,7.32]]){
        pool(c,px(x),py(z),12,9,'rgba(44,41,34,.45)');
      }
    }else{
      // 车厢窗光和候车区长灯的照射范围不同，边缘保留青灰阴影。
      for(const x of PLATFORM_LIGHT_X){
        pool(c,px(x),py(PLATFORM_LIGHT_Z),49,92,'rgba(208,224,218,.54)');
        pool(c,px(x+.95),py(9.32),37,61,'rgba(150,194,209,.36)');
      }
      for(const x of [-20.1,-7.4,3.0,10.45,18.4]){
        pool(c,px(x),py(11.59),26,24,'rgba(25,45,49,.54)');
        for(const dx of [-.665,.665])pool(c,px(x+dx),py(11.547),4.5,13,'rgba(22,34,37,.78)');
      }
      for(const x of [-8.77,8.98])pool(c,px(x),py(11.42),12,27,'rgba(26,41,43,.73)');
      c.fillStyle='#454f55';c.fillRect(0,py(12.965),w,2.6);
    }
    patina(c,w,h,warm?30000:16500);
  },warm?'水磨石与铜界条':'候车区石英砖');
}

/** 绘制上海街区原创版画、路线图与旧码头展板。 */
function posterMap():THREE.Texture{
  return surfaceTexture(1024,768,(c)=>{
    const specs=[
      ['石 门 书 亭','晚风，在下一页','SHIMEN BOOKS','#173e47','#eadcb9','#ab583d'],
      ['吴 江 点 心','今晨出炉','SHANGHAI PASTRY','#e2bb76','#774b37','#e9d8aa'],
      ['南京西路','商街导览','WEST NANJING ROAD','#e0daca','#364e58','#b85647'],
      ['浦江影展','河岸来信','LETTERS FROM THE QUAY','#7b413c','#efdab1','#b89467'],
      ['码头旧日','岸线图志','THE WATERFRONT ARCHIVE','#d3c7a8','#4d635a','#967252'],
      ['夜 航','列车到站以后','NIGHT FERRY','#243c58','#95b9c1','#d1a568'],
      ['读 者 来 信','旧书与新刊','SECOND EDITION','#67816d','#ede9d4','#36463f'],
      ['集市地图','南岸 · 江畔','WAYFINDING','#e4d8bb','#2c5651','#a1704a']
    ];
    specs.forEach(([title,sub,en,paper,ink,accent],i)=>{
      const x=(i%4)*256,y=Math.floor(i/4)*384;
      c.save();c.translate(x,y);c.fillStyle=paper;c.fillRect(0,0,256,384);
      c.fillStyle=ink;c.font='bold 31px '+DISPLAY;c.fillText(title,16,48);c.font='bold 10px '+LATIN;c.fillText(en,17,67);
      c.strokeStyle=ink;c.lineWidth=1;c.strokeRect(13.5,78.5,229,236);
      if(i===2||i===7){
        for(let j=0;j<8;j++){
          const yy=94+j*27;c.strokeStyle=j%3===0?accent:j%3===1?'#688e79':'#9b9b79';c.lineWidth=j%2?3:5;
          c.beginPath();c.moveTo(21,yy);c.lineTo(57+j*6,yy);c.lineTo(82+j*6,yy+22);c.lineTo(219-j*2,yy+22);c.stroke();
          for(let n=0;n<4;n++){const xx=92+j*6+n*23;if(xx>226)continue;c.fillStyle=paper;c.beginPath();c.arc(xx,yy+22,3,0,Math.PI*2);c.fill();c.stroke();}
        }
      }else if(i===1){
        for(let j=0;j<6;j++){const xx=61+j%2*108,yy=116+Math.floor(j/2)*77;
          c.fillStyle=j%2?ink:accent;c.beginPath();c.ellipse(xx,yy+34,41,24,-.32,0,Math.PI*2);c.fill();
          c.strokeStyle=paper;c.lineWidth=4;for(let q=0;q<3;q++){c.beginPath();c.moveTo(xx-17+q*12,yy+29-q*2);c.quadraticCurveTo(xx-16+q*12,yy+38,xx-6+q*12,yy+40-q*2);c.stroke();}}
      }else{
        c.fillStyle=accent;c.beginPath();c.arc(171,136,33,0,Math.PI*2);c.fill();c.fillStyle=ink;
        for(let j=0;j<12;j++){const xx=21+j*18,hh=37+noiseBand(i,j)*111;c.fillRect(xx,256-hh,14,hh);
          for(let q=0;q<hh/12-1;q++){c.fillStyle=paper;c.fillRect(xx+3,250-hh+q*12,2.3,3.7);c.fillRect(xx+8,250-hh+q*12,2.3,3.7);c.fillStyle=ink;}}
        c.strokeStyle=ink;c.lineWidth=1.5;
        for(let q=0;q<7;q++){c.beginPath();c.moveTo(19,263+q*6);c.bezierCurveTo(68,251+q*7,144,286+q*3,234,262+q*7);c.stroke();}
      }
      c.fillStyle=ink;c.font='bold 22px '+DISPLAY;c.fillText(sub,17,345);
      c.fillRect(17,360,64,2);c.font='9px '+LATIN;c.fillText('PUJIANG  /  SHANGHAI',90,365);c.restore();
    });
  },'车站原创印刷品');
}

/** 小标题的版画建筑高度使用种子差异。 */
function noiseBand(i:number,j:number):number{return hash(i*5+31,j*2+11);}

/** 制作通行面、瓷砖墙、隧道混凝土和海报共用的一组材质。 */
function stationTextures():StationTextures{
  const lit=(map:THREE.Texture,value:number,name:string):THREE.MeshStandardMaterial=>{
    const mat=new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:value,roughness:.78,metalness:.04,side:THREE.DoubleSide});
    mat.name=name;return mat;
  };
  const tile=surfaceTexture(512,256,(c,w,h)=>{
    c.fillStyle='#917e67';c.fillRect(0,0,w,h);
    for(let r=0;r<8;r++)for(let i=-1;i<17;i++){
      const t=hash(r,i),x=i*32+(r%2)*16;c.fillStyle=`rgb(${174+t*13},${152+t*15},${114+t*18})`;
      c.fillRect(x+.7,r*32+.7,30.8,30.4);c.fillStyle='rgba(255,243,194,.31)';c.fillRect(x+1,r*32+1,29,.8);
    }
    patina(c,w,h,5000);
  },'琥珀色釉面拼砖');tile.wrapS=tile.wrapT=THREE.RepeatWrapping;
  const concrete=surfaceTexture(512,256,(c,w,h)=>{
    c.fillStyle='#5a6c70';c.fillRect(0,0,w,h);
    for(let j=0;j<12;j++){const xx=hash(j,4)*w;c.fillStyle='rgba(41,48,48,.21)';c.fillRect(xx,0,1+hash(j,8)*4,h*.55);}
    for(let r=0;r<4;r++)for(let n=-1;n<8;n++){c.strokeStyle='rgba(31,45,49,.53)';c.strokeRect(n*75+(r%2)*35,r*64,75,64);}
    patina(c,w,h,12000);
  },'隧道管片与渗水痕');concrete.wrapS=concrete.wrapT=THREE.RepeatWrapping;
  const mineral=surfaceTexture(768,384,(c,w,h)=>{
    c.fillStyle='#e2d9cb';c.fillRect(0,0,w,h);
    // 细层理随粉砂和砾石透镜体交替，纹理在岩壁两端连续。
    for(let band=0;band<97;band++){
      const yy=band*h/96;
      c.beginPath();
      for(let j=0;j<=48;j++){
        const x=w*j/48,y=yy+Math.sin(j/48*Math.PI*4+band*.05)*3.5+Math.cos(j/48*Math.PI*6+band*.16)*1.7;
        if(!j)c.moveTo(x,y);else c.lineTo(x,y);
      }
      c.strokeStyle=band%4?'rgba(76,65,50,.20)':'rgba(255,245,216,.57)';c.lineWidth=.35+hash(band,39)*1.1;c.stroke();
    }
    for(let j=0;j<13100;j++){
      const x=hash(j,17)*w,y=hash(j,41)*h,r=.22+hash(j,82)*1.75;
      c.fillStyle=j%3?'rgba(93,88,75,.29)':'rgba(255,249,229,.68)';
      c.fillRect(x,y,r*1.5,r*.67);
      if(j%31===0){c.fillStyle='rgba(94,83,72,.41)';c.beginPath();c.ellipse(x,y,r*3.6,r*1.6,-.33,0,2*Math.PI);c.fill();c.fillStyle='rgba(252,239,211,.58)';c.fillRect(x-r,y-.4,r*2.8,.90);}
    }
  },'沉积岩层、砾石与粉砂');mineral.wrapS=mineral.wrapT=THREE.RepeatWrapping;
  const soil=new THREE.MeshStandardMaterial({map:mineral,vertexColors:true,roughness:.95,side:THREE.DoubleSide});soil.name='浦江沉积剖面';
  const serviceMap=surfaceTexture(1024,192,(c,w,h)=>{
    c.fillStyle='#707e78';c.fillRect(0,0,w,h);
    const px=(x:number)=>w*(x+EXTENT)/(2*EXTENT),py=(z:number)=>h*(z+8.46)/(-4.74);
    for(let j=0;j<12;j++)for(let i=0;i<4;i++){
      const x=j*w/12,y=i*h/4;c.strokeStyle='rgba(54,65,63,.45)';c.lineWidth=.85;c.strokeRect(x,y,w/12,h/4);
    }
    for(const [a,b] of [[-22,-14],[3.39,12.80],[15.65,21.95]]){
      const x1=px(a),x2=px(b),yy=py(-11.53);
      c.fillStyle='#b5a56c';c.fillRect(x1,yy,x2-x1,1.74);
      for(let j=x1+3.5;j<x2;j+=9.1){c.strokeStyle='rgba(172,154,102,.73)';c.lineWidth=1.3;c.beginPath();c.moveTo(j,yy-1.5);c.lineTo(j+2.4,yy-5);c.stroke();}
    }
    for(const x of [-19.5,-17.8,-15.9,15.7,18.9]){pool(c,px(x),py(-11.77),23,36,'rgba(49,54,47,.47)');}
    for(const x of [-19.15,-11.1,-2.59,5.33,13.68,19.90]){
      pool(c,px(x),py(-12.37),26,24,'rgba(152,174,154,.29)');
      const xx=px(x),yy=py(-12.68);c.fillStyle='#465b58';c.fillRect(xx-5.8,yy-3.2,11.5,6.3);c.fillStyle='#83958a';
      for(let i=0;i<6;i++)c.fillRect(xx-4.9+i*1.75,yy-2.4,.64,4.45);
    }
    patina(c,w,h,18100);
  },'潮汐泵房 · 磨旧防尘地坪');
  const serviceFloor=lit(serviceMap,.22,'泵房防尘地坪');
  const art=lit(posterMap(),.67,'广告灯箱印刷层');
  const tunnel=lit(concrete,.105,'盾构管片与拱顶反射光');
  tunnel.vertexColors=true;
  /** 瓷釉、打磨水磨石保留原拼缝和印刷图，局部反射取自各自楼层。 */
  function finish(map:THREE.Texture,name:string,emission:number,roughness:number,finish:SurfaceFinish,probe:ProbeLocation):THREE.MeshPhysicalMaterial{
    const mat=new THREE.MeshPhysicalMaterial({map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:emission,roughness,metalness:.025,
      clearcoat:finish==='ceramic'?.57:.28,clearcoatRoughness:finish==='ceramic'?.18:.29,side:THREE.DoubleSide});
    mat.name=name;coatArchitecturalSurface(mat,finish,probe,finish==='ceramic'?.9:.63);return mat;
  }
  return {warmFloor:finish(floorMap(true),'暖色水磨石',.36,.48,'wetStone','hall'),coolFloor:finish(floorMap(false),'冷灰候车面',.36,.51,'wetStone','platform'),
    tile:finish(tile,'琥珀釉砖',.19,.33,'ceramic','hall'),tunnel,soil,serviceFloor,art};
}

/** 自定义 UV 面片支持连贯铺纹及同一图集内的竖幅印刷品。 */
function panel(group:THREE.Group,material:THREE.Material,points:Point3[],uv:number[],name:string):void{
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex([0,1,2,0,2,3]);geometry.computeVertexNormals();
  const item=new THREE.Mesh(geometry,material);item.name=name;group.add(item);
}

/** 补齐各个独立楼板对应的石材纹理；孔洞保持可通行。 */
function floorPiece(k:ModelKit,g:THREE.Group,mat:THREE.Material,level:number,rect:Rect,minZ:number,maxZ:number):void{
  const [x0,x1,z0,z1]=rect;
  k.box((x0+x1)/2,level-.161,(z0+z1)/2,x1-x0,.294,z1-z0,'#6c716a');
  const uv=(x:number,z:number):number[]=>[(x+EXTENT)/(2*EXTENT),(z-minZ)/(maxZ-minZ)];
  panel(g,mat,[[x0,level,z1],[x1,level,z1],[x1,level,z0],[x0,level,z0]],
    [...uv(x0,z1),...uv(x1,z1),...uv(x1,z0),...uv(x0,z0)],'拼砖楼面');
}

/** 含有薄片、扭曲层理和侧向色变的真实地质剖面。 */
function earthFace(g:THREE.Group,mat:THREE.Material,a:[number,number],b:[number,number],top:number,bottom:number,seed:number,relief:number):void{
  const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz),nx=-dz/length,nz=dx/length;
  const cols=Math.max(6,Math.ceil(length/.55)),rows=Math.max(7,Math.ceil((top-bottom)/.145));
  const xyz:number[]=[],rgb:number[]=[],uv:number[]=[],indices:number[]=[];
  const colors=['#524a41','#625549','#75614f','#534f47','#655545','#836b53','#6b6255','#4d4944','#74644f','#5d5145'].map(v=>new THREE.Color(v));
  for(let r=0;r<=rows;r++){
    const v=r/rows;
    for(let j=0;j<=cols;j++){
      const u=j/cols,x=a[0]+dx*u,z=a[1]+dz*u,streak=.41*Math.sin(u*13.5+v*4+seed)+.19*Math.sin(u*26+seed);
      const layer=v*18+streak,stone=colors[((Math.floor(layer*1.4)%colors.length)+colors.length)%colors.length];
      const n=(.045*Math.sin(layer*4)+.04*Math.sin(22*u+18*v)+.05*(hash(j,r+seed)-.5))*relief;
      const ends=Math.sin(Math.PI*u)*Math.sin(Math.PI*v);
      xyz.push(x+nx*n*ends,top+(bottom-top)*v+(.05*Math.sin(u*18+seed)+.033*Math.sin(43*u+v*5))*Math.sin(v*Math.PI),z+nz*n*ends);
      const f=1.06+.30*hash(j+seed,r*3);rgb.push(stone.r*f,stone.g*f,stone.b*f);uv.push(u*length/5.35,(top-bottom)*v/2.66);
      if(j<cols&&r<rows){const h=r*(cols+1)+j;indices.push(h,h+1,h+cols+1,h+1,h+cols+2,h+cols+1);}
    }
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));geo.setIndex(indices);geo.computeVertexNormals();
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const cut=new THREE.Mesh(geo,mat);cut.name='含砾砂土岩壁剖面';cut.receiveShadow=true;g.add(cut);
}

/** 车站外壳和剖面基座，两个开放的观察面分别朝向城市两岸。 */
function geology(k:ModelKit,g:THREE.Group,t:StationTextures):void{
  k.box(0,-7.748,0,44.82,.283,26.55,'#454440');
  k.box(0,-7.47,0,44.65,.28,26.44,'#5c5448');
  // B1 的两个连通口贯穿完整岩芯；其下的设备区仍保有连贯剖面。
  k.box(0,-5.0675,-2.29,44.10,4.515,12.34,'#58584e');
  for(const [a,b] of [[-18.75,.43],[3.03,22.04]])k.box((a+b)/2,-1.714,-2.29,b-a,2.078,12.34,'#77796b');
  earthFace(g,t.soil,[-22.34,13.202],[22.34,13.202],B2-.24,-7.83,41,.88);
  earthFace(g,t.soil,[22.34,-13.196],[-22.34,-13.196],B2-.26,-7.83,13,.84);
  for(const side of [-1,1]){
    const x=side*22.223;
    earthFace(g,t.soil,[x,-8.45],[x,3.87],side<0?B1-.15:-.60,-7.44,11+side,1.1);
    earthFace(g,t.soil,[x,3.88],[x,13.22],B2-.32,-7.77,31,1);
    earthFace(g,t.soil,[x,-13.22],[x,-8.45],B2-.30,-7.77,12,1);
    // 切口中露出不同直径的总管与封套，横向视角也有可辨识的层次。
    for(let i=0;i<5;i++){
      const z=-7.83+i*.78,y=(side<0?-4.10:-1.75)-(i%2)*.28,r=.14+.04*(i%3);
      k.beam([x-side*.012,y,z],[x+side*.087,y,z],r+.051,'#8e7b68',12);
      k.beam([x+side*.09,y,z],[x+side*.106,y,z],r,'#3f4240',12);
      k.beam([x+side*.109,y,z],[x+side*.117,y,z],r*.69,'#292f2d',10);
    }
    for(const yy of [-3.36,-3.51,-3.70]) k.beam([x+side*.05,yy,-7.95],[x+side*.05,yy,3.16],.054,yy===-3.36?'#8a5f46':'#4d5654',6);
    for(let j=0;j<11;j++)k.box(x+side*.078,-3.53,-7.75+j*1.02,.13,.50,.055,'#a0957e');
  }
  for(const front of [-1,1]){
    k.box(0,-7.77,front*13.235,44.68,.069,.08,'#847b61');
    k.box(0,B2-.267,front*13.21,44.62,.082,.09,'#515b56');
  }
}

/** 从同一张高分辨率图集中嵌入窄边灯箱，整座站共用一份源图。 */
function poster(k:ModelKit,g:THREE.Group,mat:THREE.Material,cell:number,x:number,y:number,z:number,w:number,h:number,side=1):void{
  k.box(x,y,z,w+.071,h+.074,.068,'#665e4e');
  const front=z+side*.041,dx=side*w/2,u=(cell%4)/4,v=1-Math.floor(cell/4)/2;
  panel(g,mat,[[x-dx,y-h/2,front],[x+dx,y-h/2,front],[x+dx,y+h/2,front],[x-dx,y+h/2,front]],
    [u+.002,v-.498,u+.248,v-.498,u+.248,v-.002,u+.002,v-.002],'灯箱 · 浦江街区印刷品');
  k.box(x,y+h/2+.031,z+side*.054,w*.95,.018,.02,side>0?'#ffdaa0':'#c3f1f3',{glow:1.25});
}

/** 安装可辨方向的双语吊牌，以导向色标明车站的不同层级。 */
function board(k:ModelKit,x:number,y:number,z:number,text:string,w:number,h:number,face=1,warm=true):void{
  const color=warm?'#263e37':'#1e3447';
  k.box(x,y,z,w+.032,h+.035,.07,warm?'#766d53':'#495769');
  k.sign(text,x,y,z+face*.041,w,h,{paper:color,ink:warm?'#f3dfaa':'#d9eef0',ry:face===1?0:Math.PI,glow:.34,font:'"PingFang SC",Arial,sans-serif'});
}

/** 暖色新艺术风格列柱与条形吊灯，柱芯和灯罩保留层次。 */
function hallColumn(k:ModelKit,x:number,z:number):void{
  k.box(x,B1+.065,z,.47,.13,.45,'#645d4e');
  k.box(x,B1+.236,z,.39,.24,.39,'#8f7e61');
  k.box(x,B1+1.08,z,.33,1.50,.32,'#b8a27a');
  for(const side of [-1,1]){
    k.box(x+side*.12,B1+1.05,z+.172,.019,1.18,.018,'#9a7a4f');
    k.box(x+side*.196,B1+.44,z,.052,.155,.33,'#506a58');
  }
  k.box(x,-.808,z,.42,.19,.43,'#b39d70');
  k.box(x,-.676,z,.56,.085,.52,'#c6ac78');
}

/** 留出转身空间的闸机线，逐只构建读卡台、灯条和三杆。 */
function barriers(k:ModelKit):void{
  for(const x of [-4.7,-3.7,-2.7,-1.7,-.7,.3]){
    const z=9.01;
    k.box(x,B1+.035,z,.267,.07,1.19,'#454e4a');k.box(x,B1+.389,z,.286,.65,1.23,'#8f9d91');
    k.box(x,B1+.751,z,.309,.085,1.25,'#b0b7a4');k.box(x,B1+.798,z+.25,.204,.032,.36,'#253a38');
    k.box(x,B1+.816,z+.33,.126,.012,.12,'#a9ccb8',{glow:.5});
    k.box(x,B1+.790,z+.55,.249,.037,.071,'#6de3a0',{glow:1.65});
    k.box(x,B1+.54,z+.621,.148,.19,.021,'#336d56');
    k.box(x,B1+.552,z+.636,.036,.102,.013,'#c1f6bb',{glow:1.22});
    for(const s of [-1,1]) k.beam([x,B1+.61,z+.642],[x+s*.041,B1+.552,z+.642],.014,'#c1f6bb',5,1.05);
    for(const [dy,dz] of [[-.27,.02],[.10,.23],[.115,-.22]])k.beam([x+.11,B1+.53,z],[x+.38,B1+.53+dy,z+dz],.025,'#c1bfab',6);
  }
  board(k,-2.2,-.995,8.96,'2 号线 进站    LINE 2   ↓',4.74,.25);
  for(const x of [-4.13,-.27])k.box(x,-.78,8.96,.031,.31,.031,'#8f7750');
}

/** 做出能从剖面看到糕点内部的烘焙店与图书铺，避免沿墙复制同一套摆设。 */
function market(k:ModelKit,g:THREE.Group,t:StationTextures):void{
  const bx=7.34,bz=6.91,base=B1;
  k.group('江畔烘焙 · 黄铜展柜',()=>{
    k.box(bx,base+.93,bz-1.20,5.73,1.82,.13,'#875b3f');
    for(const side of [-1,1]) k.box(bx+side*2.77,base+.92,bz-.66,.17,1.82,1.01,'#8a6041');
    k.box(bx,base+1.53,bz-1.114,5.34,.28,.13,'#ceaa79');
    for(const ox of [-1.97,-.61,1.84]){
      k.box(bx+ox,base+.926,bz-1.092,1.06,.78,.137,'#322e26');
      k.box(bx+ox,base+.86,bz-1.013,.84,.41,.051,'#a47a46',{glow:.17});
      for(let n=0;n<3;n++)k.box(bx+ox,base+.73+n*.154,bz-.973,.88,.027,.081,'#c4ac79');
    }
    k.box(bx,base+.457,7.57,5.72,.885,.528,'#804c35');
    for(let i=0;i<29;i++)k.box(bx-2.68+i*.193,base+.426,7.842,.076,.71,.035,i%3?'#926547':'#906046');
    k.box(bx,base+.908,7.57,5.89,.085,.64,'#d4c4a5');
    for(const [tray,off] of [-2.04,-.81,.47].entries()){
      k.box(bx+off,base+1.045,7.54,1.12,.054,.47,'#bca57c');
      for(let j=0;j<6;j++) {
        const xx=bx+off+(j%3-1)*.279,zz=7.43+Math.floor(j/3)*.18;
        if(tray===0){
          k.sphere(xx,base+1.127,zz,.107,.078,.086,j%2?'#8d9e60':'#9cad6b');
          k.box(xx,base+1.078,zz,.18,.009,.146,'#d2b98c');
        }else if(tray===1){
          for(const side of [-1,1]){
            k.sphere(xx+side*.047,base+1.113,zz,.064,.035,.078,'#cc9454',{ry:side*.33});
            k.sphere(xx+side*.043,base+1.143,zz,.035,.009,.048,'#d9ad71',{ry:side*.33});
          }
        }else{
          k.sphere(xx,base+1.125,zz,.105,.075,.083,j%2?'#d0ac72':'#daba85');
          for(let n=0;n<3;n++)k.sphere(xx-.04+n*.037,base+1.188,zz+(n%2)*.026,.013,.008,.011,n%2?'#787c49':'#6f684a');
        }
      }
      k.sign(['青团','蝴蝶酥','生煎'][tray],bx+off,base+.939,7.903,.638,.10,{paper:'#e6d4a7',ink:'#605139',font:DISPLAY});
    }

    for(const offset of [-2.69,-1.43,-.19,1.19])k.box(bx+offset,base+1.217,7.824,.025,.56,.024,BRASS);
    k.box(bx-.78,base+1.489,7.58,3.88,.042,.53,'#ab8b5e');
    k.box(bx-.78,base+1.465,7.84,3.82,.028,.027,'#ffde9f',{glow:1.8});
    k.box(bx+1.99,base+1.103,7.55,.51,.33,.25,'#363d34');k.box(bx+1.99,base+1.15,7.686,.43,.16,.02,'#a69f79');
    k.box(bx,-.866,7.65,6.03,.35,.37,'#845034');
    k.sign('吴 江 点 心     SHANGHAI PASTRY',bx,-.866,7.845,5.72,.28,{ink:'#ffe4ad',paper:'#865336',glow:.72,font:DISPLAY});
    for(const x of [4.88,7.02,9.33]){
      k.cylinder(x,-.826,7.04,.025,.03,.23,BRASS,6);
      k.cylinder(x,-1.01,7.04,.052,.198,.143,'#c39054',12);
      k.cylinder(x,-1.086,7.04,.17,.17,.019,'#ffdea3',12,{glow:2.2});
    }
    poster(k,g,t.art,1,bx+2.40,base+1.37,bz-1.10,.49,.77);
  });
  k.group('沿江书局 · 岛式书摊',()=>{
    const xx=15.52,zz=7.27;
    k.box(xx,base+.077,zz,4.10,.15,1.34,'#625b47');
    k.box(xx,base+.90,zz-.53,4.08,1.67,.19,'#405342');
    for(const dx of [-1.99,-.68,.68,1.99])k.box(xx+dx,base+.89,zz,.074,1.68,1.13,'#685840');
    for(let j=0;j<3;j++){
      const y=base+.23+j*.47;k.box(xx,y,zz,4.03,.056,1.11,'#9a8059');
      for(let q=0;q<31;q++){
        const x=xx-1.87+q*.122,h=.25+hash(q,j)*.16;
        k.box(x,y+.029+h/2,zz+.37,.079+hash(j,q+6)*.037,h,.201,['#a76d50','#62796d','#c4ac77','#914e47','#818888','#c6b594'][(q+j*3)%6],{rz:(q%9===3?.085:0)});
        if(q%3===0)k.box(x,y+.114,zz+.477,.045,.016,.008,'#dbccb0');
      }
    }
    k.box(xx,-.891,zz,4.31,.307,1.48,'#44614c');
    k.sign('石 门 书 亭   |   BOOKS',xx,-.89,zz+.749,4.00,.254,{ink:'#f3e1bc',paper:'#405944',glow:.58,font:DISPLAY});
    k.box(xx,-1.071,zz+.57,3.98,.028,.04,'#efd9a2',{glow:1.43});
    poster(k,g,t.art,0,xx-2.12,base+1.03,zz+.058,.39,.67);
  });
}

/** 暖厅墙面沿南岸朝向铺砌，北端用旧码头档案与实物橱窗组织游线。 */
function concourse(k:ModelKit,g:THREE.Group,t:StationTextures):void{
  const left=STAIR_LEFT-.34,right=STAIR_RIGHT+.039,near=STAIR_Z-STAIR_HALF-.14,far=STAIR_Z+STAIR_HALF+.14;
  // 靠北两端把整块楼板退入井壁，中央小缺口与保留的人行廊桥交错。
  const northern:Rect[]=[];let cursor=-EXTENT;
  for(const [min,max,edge] of NORTH_CUTS){
    if(min>cursor)northern.push([cursor,min,NORTH_REAR,-8.44]);
    northern.push([min,max,edge,-8.44]);cursor=max;
    const mid=(min+max)/2;
    k.box(mid,B1-.127,edge-.015,max-min,.217,.077,'#777969',{finish:'metal'});
    k.box(mid,B1-.058,edge-.060,max-min-.027,.039,.022,'#b49d6d');
    if(edge>-11)for(const side of [min,max]){
      if(Math.abs(side)>22)continue;
      const len=edge-NORTH_REAR;
      k.box(side,B1-.156,(edge+NORTH_REAR)/2,.065,.218,len,'#626e67');
    }
  }
  for(const rect of [...northern,[-EXTENT,EXTENT,-8.44,near],[-EXTENT,EXTENT,far,B1_FRONT],[-EXTENT,left,near,far],[right,EXTENT,near,far]] as Rect[]){
    floorPiece(k,g,t.warmFloor,B1,rect,-13.19,B1_FRONT);
  }
  for(const side of [-1,1]){
    const zz=side>0?3.898:-8.489,y1=B1+.039,y2=-.622;
    for(const [a,b] of [[-18.75,.43],[3.03,22.21]]){
      const x1=side>0?a:b,x2=side>0?b:a,xx=(a+b)/2,width=b-a;
      panel(g,t.tile,[[x1,y1,zz],[x2,y1,zz],[x2,y2,zz],[x1,y2,zz]],[0,0,width*.206,0,width*.206,.91,0,.91],'琥珀色釉砖墙');
      k.box(xx,B1+.093,zz+side*.024,width,.184,.061,'#43615a');
      for(const yy of [B1+1.139,B1+1.230])k.box(xx,yy,zz+side*.029,width,yy>B1+1.2?.026:.080,.064,'#446255');
      k.box(xx,-.66,zz+side*.071,width,.064,.13,BRASS);
    }
  }
  for(const x of [-21.28,-8.0,3.54,11.63,20.05])hallColumn(k,x,7.32);
  for(const x of HALL_LIGHT_X){
    k.box(x,-.719,HALL_LIGHT_Z,2.64,.105,.22,'#796a52',{finish:'metal'});
    for(const dx of [-.64,.64])k.box(x+dx,-.777,HALL_LIGHT_Z,1.16,.024,.138,'#f4d4a3',{glow:1.05});
    for(const dx of [-1.26,0,1.26])k.box(x+dx,-.770,HALL_LIGHT_Z,.047,.049,.209,'#a29277',{finish:'metal'});
  }
  // 高低差处用实体铆钉、焊接包角和维护线槽收边。
  k.box(0,B1-.126,B1_FRONT-.003,44.61,.24,.077,'#665b4b');
  k.box(0,B1-.090,B1_FRONT+.042,44.60,.034,.039,'#b29a6c');
  for(let i=0;i<46;i++)k.box(-21.94+i*.977,B1-.160,B1_FRONT+.044,.023,.108,.029,'#7f7764');
  for(const [i,x] of [-18.08,-17.00,-15.86,-14.46].entries())poster(k,g,t.art,(i+2)%7,x,-1.54,3.965,.84,1.29);
  k.box(-16.10,-.743,4.03,4.77,.095,.18,'#baa271');
  board(k,-10.91,-1.03,4.02,'吴江路  ↗   WAY OUT',3.50,.37,1,true);
  for(const [i,x] of [-8.00,-6.93,-5.86].entries()){
    k.box(x,B1+.595,4.49,.84,1.17,.53,'#37534f');
    k.box(x,B1+1.244,4.44,.91,.16,.49,'#8a7958');
    k.box(x,B1+.841,4.763,.65,.53,.067,'#374a45');
    k.box(x,B1+.877,4.806,.55,.34,.024,'#a1c8ab',{glow:.58});
    for(let j=0;j<4;j++)k.box(x-.04,B1+.966-j*.056,4.824,.35-j*.032,.018,.008,'#557a68');
    k.box(x,B1+.414,4.771,.41,.096,.054,'#252f2b');k.box(x+.287,B1+.614,4.796,.074,.116,.021,'#d0b976');
    if(i===1)k.sign('自助票务',x,B1+1.243,4.70,.76,.125,{ink:'#ffdf91',paper:'#475345',glow:.34});
  }
  board(k,-2.36,-1.37,3.993,'南京西路   ·   商业连廊',4.76,.52);
  for(const [i,x] of [3.72,4.68,10.84,12.12,18.29,19.50].entries())poster(k,g,t.art,[3,6,2,0,7,3][i],x,-1.51,3.967,.82,1.25);
  northGallery(k,g,t);
  barriers(k);market(k,g,t);buildShoppingArcade(k);
}

/** 宽梯两端与楼面贴合，整幅投影从 B1 楼板切除，中央行走带保持净空。 */
function openStair(k:ModelKit):void{
  const count=31,dx=(STAIR_RIGHT-STAIR_LEFT)/count,dy=(B1-B2)/count;
  for(let i=0;i<count;i++){
    const xx=STAIR_LEFT+(i+.5)*dx,yy=B2+(i+1)*dy;
    k.box(xx,yy-dy/2,STAIR_Z,dx+.003,dy,STAIR_HALF*2,'#899895');
    k.box(xx-dx/2+.021,yy+.006,STAIR_Z,.039,.012,2*STAIR_HALF-.085,i%4===0?'#c9b479':'#bdc7be');
    for(const dz of [-.52,.52]) k.box(xx,yy+.006,STAIR_Z+dz,.15,.008,.016,'#6e7875');
  }
  const m=new THREE.Matrix4();
  for(const side of [-1,1]){
    const zz=STAIR_Z+side*(STAIR_HALF+.035),start:Point3=[STAIR_LEFT,B2,zz],end:Point3=[STAIR_RIGHT,B1,zz];
    const shape=new THREE.Shape();
    shape.moveTo(start[0],B2-.179);shape.lineTo(end[0],B1-.179);shape.lineTo(end[0],B1+.099);shape.lineTo(start[0],B2+.099);shape.closePath();
    const sidePanel=new THREE.ExtrudeGeometry(shape,{depth:.085,bevelEnabled:false});sidePanel.applyMatrix4(m.makeTranslation(0,0,zz-.042));
    k.mesh(sidePanel,0,0,0,'#657b80');
    for(const [offset,r,color,light] of [[.11,.023,'#d3eff0',1.40],[.37,.021,'#a8b5b3',0],[.66,.042,'#344e55',0]] as const){
      k.beam([STAIR_LEFT,B2+offset,zz],[STAIR_RIGHT,B1+offset,zz],r,color,7,light);
    }
    for(let i=0;i<=11;i++){
      const f=i/11,xx=STAIR_LEFT+(STAIR_RIGHT-STAIR_LEFT)*f,yy=B2+(B1-B2)*f;
      k.beam([xx,yy+.05,zz],[xx,yy+.65,zz],.023,'#91a4a3',6);
    }
    // 上层洞口外沿的固定栏杆，留出上下两端进出。
    const outside=STAIR_Z+side*(STAIR_HALF+.176);
    for(let i=0;i<=18;i++){
      const xx=STAIR_LEFT-.23+i*(STAIR_RIGHT-STAIR_LEFT+.20)/18;
      k.box(xx,B1+.328,outside,.032,.634,.034,'#5e716b');
    }
    for(const yy of [B1+.126,B1+.635])k.beam([STAIR_LEFT-.23,yy,outside],[STAIR_RIGHT-.03,yy,outside],.033,'#8e8e78',7);
  }
  board(k,-12.25,B1+.37,STAIR_Z+STAIR_HALF+.223,'↙  2 号线站台   ·   PLATFORM',2.32,.244,1,false);
}

/** 带接缝、螺栓与排水边沟的盾构半拱。中央剖开，端部保留全拱门。 */
function barrel(k:ModelKit,g:THREE.Group,t:StationTextures):void{
  const axisZ=7.00,axisY=-6.26,r=3.22;
  /** 隧道内弧的一点。 */
  const arc=(x:number,a:number,radius:number):Point3=>[x,axisY+Math.sin(a)*radius,axisZ+Math.cos(a)*radius];
  /** 按比例映射纹理，形成真实的纵向台车管片分缝。 */
  function shell(from:number,to:number,start:number,end:number):void{
    const n=26,m=Math.max(1,Math.ceil((to-from)/.46)),pos:number[]=[],uv:number[]=[],ix:number[]=[],tints:number[]=[];
    for(let j=0;j<=n;j++)for(let i=0;i<=m;i++){
      const a=start+(end-start)*j/n,x=from+(to-from)*i/m;
      // 每个轨旁灯对拱面的反照从灯位向相邻管片连续衰减。
      let wash=0;
      for(const center of PLATFORM_LIGHT_X){
        const distance=(x-center-.62)/1.72;
        if(Math.abs(distance)<3)wash+=Math.exp(-distance*distance);
      }
      wash*=Math.exp(-(((a-2.00)/.77)**2));
      tints.push(.51+.46*wash,.59+.48*wash,.63+.49*wash);
      pos.push(...arc(x,a,r));uv.push((x+EXTENT)/5.7,a/Math.PI*2.86);
      if(j<n&&i<m){const q=j*(m+1)+i;ix.push(q,q+m+1,q+1,q+1,q+m+1,q+m+2);}
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(ix);geo.computeVertexNormals();
    geo.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
    const skin=new THREE.Mesh(geo,t.tunnel);skin.name='盾构管片内弧';g.add(skin);
  }
  shell(-22.21,22.21,1.28,Math.PI);
  for(const [lo,hi] of [[-22.22,-20.24],[20.24,22.22]])shell(lo,hi,0,1.278);
  k.box(0,-6.512,3.793,44.36,.51,.13,'#68767a');
  for(let x=-21.86;x<22.2;x+=2.35){
    for(let j=0;j<12;j++){
      const a=1.28+(Math.PI-1.28)*j/12,b=1.28+(Math.PI-1.28)*(j+1)/12;
      k.beam(arc(x,a,r-.020),arc(x,b,r-.020),.028,'#50646b',5);
      if(j%3===1)k.sphere(...arc(x+.046,b,r-.031),.029,.029,.029,'#9da5a0');
    }
  }
  for(const side of [-1,1]){
    const xx=side*22.145;
    for(let j=0;j<29;j++){
      const a=j*Math.PI/29,b=(j+1)*Math.PI/29;
      k.beam(arc(xx,a,r-.013),arc(xx,b,r-.013),.108,j%3===0?'#889694':'#778988',7);
    }
    for(const dz of [-1,1])k.box(xx,-6.52,axisZ+dz*r,.17,.50,.20,'#7d8783');
  }
  for(const yy of [-6.00,-5.79,-5.61])k.beam([-22.10,yy,3.884],[22.10,yy,3.884],yy===-6?.068:.046,yy===-5.79?'#775953':'#455459',8);
  for(let i=0;i<22;i++) k.box(-21.32+i*2.06,-5.78,3.931,.053,.52,.096,'#899391');
}

/** 用连续钢轨、碎石道床、轨枕和扣件构成独立轨行区。 */
function tracks(k:ModelKit):void{
  k.box(0,-7.089,TRACK_Z,44.53,.39,3.5,'#484d4b');
  for(let i=0;i<70;i++){
    const x=-21.94+i*.635;
    k.box(x,-6.846,TRACK_Z,.18,.14,2.48,'#696b62');
    for(const dz of [-.68,.68])k.box(x,-6.758,TRACK_Z+dz,.251,.046,.204,'#363e41');
    if(i%2===0)for(let d=0;d<4;d++){
      const xx=x+.25+hash(i,d)*.32,zz=TRACK_Z-1.54+d*.96+hash(d,i)*.28;
      k.box(xx,-6.859,zz,.11+hash(i+1,d)*.16,.044,.079,'#72736b',{ry:hash(i+3,d)*2});
    }
  }
  for(const dz of [-.68,.68]){
    k.box(0,-6.733,TRACK_Z+dz,44.48,.056,.116,'#626f72');k.box(0,-6.674,TRACK_Z+dz,44.48,.071,.078,'#64757a');
    k.box(0,-6.633,TRACK_Z+dz,44.50,.025,.091,'#b0b7af');
  }
  k.box(0,-6.84,TRACK_Z-1.33,44.42,.071,.066,'#976e44');
}

/** 站台边做出真正凸起的触觉铺装，保留发车屏、长凳与窄边灯带。 */
function platform(k:ModelKit,g:THREE.Group,t:StationTextures):void{
  floorPiece(k,g,t.coolFloor,B2,[-EXTENT,EXTENT,8.79,B2_FRONT],8.79,B2_FRONT);
  k.box(0,-6.439,8.849,44.60,.68,.14,'#778180');
  k.box(0,B2+.011,8.943,44.53,.022,.283,'#d7b960');
  k.box(0,B2+.018,9.109,44.53,.024,.028,'#b7a560');
  // 按小型几何阵列直接生成凸点，避免数千个渲染对象和重复三角形。
  const bumps:number[]=[],idx:number[]=[];
  for(let i=0;i<223;i++)for(let j=0;j<2;j++){
    const x=-22.15+i*.200,z=8.889+j*.116,base=bumps.length/3;
    bumps.push(x-.026,B2+.024,z-.024,x+.026,B2+.024,z-.024,x+.026,B2+.024,z+.024,x-.026,B2+.024,z+.024,x,B2+.040,z);
    idx.push(base,base+4,base+1,base+1,base+4,base+2,base+2,base+4,base+3,base+3,base+4,base);
  }
  const dots=new THREE.BufferGeometry();dots.setAttribute('position',new THREE.Float32BufferAttribute(bumps,3));dots.setIndex(idx);dots.computeVertexNormals();k.mesh(dots,0,0,0,'#c8a84f');
  for(const x of [-20.1,-7.4,3.0,10.45,18.4])waitingBench(k,x);
  for(const x of [-8.77,8.98])platformPier(k,x);
  stationCeiling(k);
  for(const [i,x] of PLATFORM_LIGHT_X.entries()){
    const w=i%3===0?2.37:2.11;
    for(const dx of [-.68,.68])k.box(x+dx,B1-.273,PLATFORM_LIGHT_Z,.055,.35,.089,'#83908e',{finish:'metal'});
    k.box(x,B1-.478,PLATFORM_LIGHT_Z,w,.115,.236,'#66777a',{finish:'metal'});
    k.box(x,B1-.541,PLATFORM_LIGHT_Z,w-.22,.022,.16,'#deebdf',{glow:1.05});
    for(const side of [-1,1]){
      k.box(x,B1-.528,PLATFORM_LIGHT_Z+side*.108,w,.058,.029,'#92a09c',{finish:'metal'});
      k.box(x+side*(w*.5-.05),B1-.52,PLATFORM_LIGHT_Z,.092,.066,.24,'#788a88',{finish:'metal'});
    }
    const trackLamp=x+.62;
    k.box(trackLamp,-3.178,TUNNEL_LIGHT_Z,1.43,.106,.23,'#40575d',{finish:'metal'});
    k.box(trackLamp,-3.238,TUNNEL_LIGHT_Z,1.27,.023,.168,'#bfdbdb',{glow:.85});
  }
  lineTwoPlatform(k);
  for(const x of [-19.3,19.20]){
    k.box(x,-5.45,5.82,.105,2.43,.10,'#505c5b');k.box(x,-4.20,5.82,.265,.57,.19,'#293d43');
    for(const [dy,color] of [[.15,'#e86e49'],[-.11,'#55645b']] as const){
      k.sphere(x,-4.20+dy,5.938,.073,.073,.027,color,{glow:dy>0?1.4:0});
    }
  }
  k.box(0,-6.192,B2_FRONT-.011,44.58,.25,.111,'#41525b');
  for(const yy of [-6.17,-6.267])k.beam([-22.2,yy,B2_FRONT+.032],[22.2,yy,B2_FRONT+.032],.025,yy===-6.17?'#8fa2a4':'#606f70',6);
  k.box(0,-7.33,13.259,6.25,.36,.056,'#625d50');
  k.sign('南京西路  ·  2 号线设计剖面',0,-7.33,13.294,6.07,.29,{ink:'#dfcb9d',paper:'#57574f',font:DISPLAY});
}

/** 只建立地下剖面，所有部件与动画列车均使用整座城市的绝对米制坐标。 */
export function buildStation(k:ModelKit):void{
  const stat=new ModelKit(),g=new THREE.Group();g.name='南京西路意象 · 材质细节';
  const maps=stationTextures();
  stat.group('剖面岩层与管廊',()=>geology(stat,g,maps));
  stat.group('B1 暖色集市与售票厅',()=>concourse(stat,g,maps));
  stat.group('B2 盾构区间与轨道',()=>{barrel(stat,g,maps);tracks(stat);platform(stat,g,maps);});
  stat.group('B1—B2 通高换乘阶梯',()=>openStair(stat));
  stat.group('北岸地下机务中心',()=>controlRoom(stat,g,maps));
  const root=stat.finish('南京西路意象 · 商业与轨道剖面');root.add(g);k.root.add(root);
}

/** 沿车厢长向放样多个横断面，构成真实有厚度的弧顶、铸铝车头与挡风玻璃。 */
function shellSection(rings:{x:number;profile:[number,number][]}[]):THREE.BufferGeometry{
  const pos:number[]=[],idx:number[]=[];
  const sides=rings[0].profile.length;
  for(let i=0;i<rings.length;i++){
    const ring=rings[i];for(const [y,z] of ring.profile)pos.push(ring.x,y,z);
    if(i+1<rings.length)for(let j=0;j<sides;j++){
      const a=i*sides+j,b=i*sides+(j+1)%sides;
      idx.push(a,b,a+sides,b,b+sides,a+sides);
    }
  }
  for(let j=1;j<sides-1;j++){const last=(rings.length-1)*sides;idx.push(0,j+1,j,last,last+j,last+j+1);}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals();return geo;
}

/** 乘客可以透过车窗看见吊环、靠背与对面车门；玻璃网格在三节车间共享。 */
function trainGlass(group:THREE.Group,panes:{x:number;y:number;z:number;w:number;h:number}[],name:string):void{
  const pos:number[]=[],idx:number[]=[];
  for(const {x,y,z,w,h} of panes){
    const at=pos.length/3;pos.push(x-w/2,y-h/2,z,x+w/2,y-h/2,z,x+w/2,y+h/2,z,x-w/2,y+h/2,z);idx.push(at,at+1,at+2,at,at+2,at+3);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeVertexNormals();
  const mat=new THREE.MeshStandardMaterial({color:'#9cc4c5',metalness:.12,roughness:.22,side:THREE.DoubleSide,transparent:true,opacity:.16,depthWrite:false});
  mat.name='浅青隔热玻璃';const mesh=new THREE.Mesh(geo,mat);mesh.name=name;group.add(mesh);
}

/** 一对车门使用可独立移动的钢骨窗扇，开门时露出连续地面与真实车厢。 */
function doorLeaf():THREE.Group{
  const k=new ModelKit();
  k.box(0,.34,0,.564,.65,.053,'#bcc5bc',{finish:'metal'});
  k.box(0,.404,.030,.563,.16,.017,LINE_GREEN,{finish:'ceramic'});
  k.box(0,.494,.041,.561,.025,.011,'#d38455');
  k.box(0,1.532,0,.563,.235,.053,'#bec9c2',{finish:'metal'});
  k.box(0,1.420,.004,.502,.041,.062,'#324648');
  k.box(0,.693,.003,.500,.053,.060,'#34474b');
  for(const dx of [-.253,.253]){
    k.box(dx,1.057,0,.058,.765,.056,'#b0bdb8',{finish:'metal'});
    k.box(dx*.892,1.058,.018,.025,.747,.042,'#304347');
  }
  k.box(0,.152,.033,.563,.034,.018,'#94a6a1');
  k.box(0,1.558,.03,.067,.047,.012,'#c5a257');
  windowBezel(k,0,1.059,.017,.438,.679,1);
  const node=k.finish('单扇内藏式移门');
  trainGlass(node,[{x:0,y:1.059,z:0,w:.438,h:.679}],'车门观察窗');return node;
}

/** 单节通透车厢，候车面和背侧均有完整的车架、座椅、转向架与贯通门。 */
function carriage():THREE.Group{
  const k=new ModelKit();
  const panes:{x:number;y:number;z:number;w:number;h:number}[]=[];
  k.box(0,-.051,0,7.70,.15,2.22,'#596762',{finish:'metal'});
  k.box(0,.015,0,7.63,.045,2.20,'#a79e85');
  k.box(0,-.215,0,5.95,.231,1.84,'#465052');
  for(const dx of [-1.48,0,1.48])k.box(dx,-.353,0,1.04,.239,.96,'#55605d');
  for(const dx of [-2.70,2.70]){
    k.box(dx,-.306,0,1.18,.105,1.45,'#505956');
    for(const off of [-.42,.42])for(const side of [-1,1]){
      k.cylinder(dx+off,-.353,side*.68,.244,.244,.124,'#40494a',12,{rx:Math.PI/2,finish:'metal'});
      k.cylinder(dx+off,-.353,side*.751,.10,.10,.039,'#8d9185',9,{rx:Math.PI/2});
    }
  }
  const roof:[number,number][]=[[1.682,-1.107],[1.86,-1.084],[1.969,-.954],[2.045,-.666],[2.076,-.26],[2.076,.26],[2.045,.666],[1.969,.954],[1.86,1.084],[1.682,1.107],[1.686,.997],[1.820,.91],[1.894,.610],[1.916,-.610],[1.820,-.91],[1.686,-.997]];
  k.mesh(shellSection([{x:-3.848,profile:roof},{x:3.848,profile:roof}]),0,0,0,'#b2bdba',{finish:'ceramic'});
  for(const x of [-2.11,2.11]){
    k.box(x,2.087,0,1.93,.134,1.03,'#8f9a97',{finish:'metal'});
    for(let i=0;i<9;i++)k.box(x-.72+i*.18,2.158,0,.064,.023,.81,'#62726f');
  }
  for(const s of [-1,1]){
    const z=s*1.094,face=s*1.127;
    k.box(0,1.72,z,7.68,.143,.072,'#657c7e',{finish:'metal'});
    k.box(0,1.675,face,7.65,.041,.019,'#314551');
    for(const [a,b] of [[-3.842,-2.837],[-1.663,1.663],[2.837,3.842]]){
      const x=(a+b)/2,w=b-a;
      k.box(x,.357,z,w,.667,.073,'#c2ccc6',{finish:'ceramic'});
      k.box(x,.398,face,w,.165,.017,LINE_GREEN,{finish:'ceramic'});
      k.box(x,.5,s*1.139,w,.035,.012,'#c77652');
      k.box(x,1.550,z,w,.229,.073,'#b8c6bf',{finish:'ceramic'});
      for(const ey of [.690,1.433])k.box(x,ey,s*1.108,w,.053,.065,'#3c4d50');
      const bars=w>2?[a+.041,a+1.10,b-1.10,b-.041]:[a+.041,b-.041];
      for(const xx of bars){k.box(xx,1.062,z,.090,.738,.077,'#798d8c',{finish:'metal'});k.box(xx,1.064,face,.049,.727,.021,'#3d4e50');}
      for(let i=0;i+1<bars.length;i++)panes.push({x:(bars[i]+bars[i+1])/2,y:1.061,z,w:bars[i+1]-bars[i]-.071,h:.697});
    }
    for(const x of [-2.25,2.25]){
      k.box(x,.053,s*1.095,1.172,.058,.196,'#d9cf95');
      k.box(x,1.674,z,1.18,.095,.078,'#3d5155');
      for(const edge of [-.574,.574]) k.box(x+edge,.836,z,.035,1.600,.064,'#647a7a');
      k.box(x+.41,1.746,face,.136,.042,.025,'#f0b069',{glow:1});
      if(s<0){
        k.box(x,.348,z,1.147,.621,.068,'#bbc7be');
        k.box(x,.397,face,1.145,.16,.019,LINE_GREEN);
        k.box(x,1.539,z,1.144,.208,.063,'#bac7be');
        for(const edge of [-.53,0,.53])k.box(x+edge,1.025,z,.055,.799,.066,'#566e71');
        for(const edge of [-.268,.268])panes.push({x:x+edge,y:1.055,z,w:.479,h:.739});
      }
    }
    k.beam([-3.47,1.645,s*.723],[3.47,1.645,s*.723],.018,'#b5baa7',7);
    k.box(0,1.848,s*.717,6.97,.034,.09,'#ffedc5',{glow:1.25});
    for(const x of [-2.87,-1.63,1.63,2.87]){
      k.beam([x,.056,s*.78],[x,1.694,s*.78],.021,'#abb3a6',7);
      k.beam([x+.179,1.64,s*.723],[x+.179,1.475,s*.723],.010,'#b4ac8d',5);
      k.beam([x+.111,1.423,s*.723],[x+.248,1.423,s*.723],.016,'#cfb77a',6);
      for(const side of [-1,1])k.beam([x+.179,1.485,s*.723],[x+.179+side*.068,1.426,s*.723],.013,'#cfb77a',5);
    }
  }
  k.sign('S H A N G H A I   ·   0 2',0,.265,1.142,1.29,.114,{ink:'#3a5457',paper:'#c2ccc6',font:LATIN});
  k.sign('2 号线   人民广场  →',0,1.568,1.141,1.44,.14,{ink:'#ffbd68',paper:'#273b3d',font:LATIN,glow:.65});
  for(const s of [-1,1]){
    const x=s*3.802;
    for(const z of [-.731,.731])k.box(x,.822,z,.074,1.618,.706,'#8b9390',{finish:'metal'});
    k.box(x,1.702,0,.07,.174,.803,'#859491');
    for(const z of [-.362,.362])k.box(x,.833,z,.083,1.586,.034,'#bcc2ad');
  }
  for(const p of panes)windowBezel(k,p.x,p.y,Math.sign(p.z)*1.108,p.w,p.h,Math.sign(p.z));
  carriageRoofRibs(k);carriageFittings(k);
  const node=k.finish('地铁车厢与室内');node.add(saloonPrints());trainGlass(node,panes,'两侧全景车窗');return node;
}

/** 流线型两端司机室，曲面玻璃、腰线和底部排障器沿行进方向倾斜。 */
function drivingCab():THREE.Group{
  const k=new ModelKit();
  // 挡风玻璃和铝板共用同一组轮廓边；车头从最宽处向上、向底部收束。
  const slices:[number,number,number][]=[[-.044,4.12,.93],[.16,4.34,1.02],[.51,4.382,1.064],[.711,4.36,1.069],[.764,4.347,1.07],[1.15,4.271,1.051],[1.58,4.15,1.014],[1.682,4.10,.981],[1.907,3.974,.842],[2.034,3.895,.50]];
  const lateral=[-1,-.963,-.74,-.36,0,.36,.74,.963,1];
  const front=(y:number,n:number):Point3=>{
    const i=Math.max(0,Math.min(slices.length-2,slices.findIndex((_,j)=>j<slices.length-1&&y<=slices[j+1][0])));
    const a=slices[i],b=slices[i+1],t=(y-a[0])/(b[0]-a[0]);
    const xx=a[1]+(b[1]-a[1])*t,half=a[2]+(b[2]-a[2])*t;
    return [3.852+(xx-3.852)*(1-Math.abs(n)**5.5),y,half*n];
  };
  for(let i=0;i+1<slices.length;i++)for(let j=0;j+1<lateral.length;j++){
    const glass=i>=4&&i<7,band=i===3;
    const a=lateral[j],b=lateral[j+1],lo=slices[i][0],hi=slices[i+1][0];
    const xyz=[front(lo,a),front(lo,b),front(hi,b),front(hi,a)];
    const patch=new THREE.BufferGeometry();patch.setAttribute('position',new THREE.Float32BufferAttribute(xyz.flat(),3));patch.setIndex([0,1,2,0,2,3]);patch.computeVertexNormals();
    k.mesh(patch,0,0,0,glass?(j<=1||j>=6?'#476374':'#405c6a'):band?'#456877':i<2?'#7d9392':'#a9bbb7',{finish:glass?'glass':'ceramic'});
  }
  for(const s of [-1,1]){
    const ax=front(.47,s*.46),bx=front(.553,s*.84);ax[0]+=.014;bx[0]+=.014;
    k.beam(ax,bx,.056,'#394f56',8);ax[0]+=.032;bx[0]+=.032;k.beam(ax,bx,.028,'#d6eee9',8,1.6);
    const w1=front(.845,s*.10),w2=front(1.13,s*.57);w1[0]+=.014;w2[0]+=.025;
    k.beam(w1,w2,.014,'#283f44',6);
    const c1=front(.717,s*.83),c2=front(.96,s*.976);c1[0]+=.009;c2[0]+=.007;k.beam(c1,c2,.016,'#c77c55',6);
  }
  const mullion0=front(.783,0),mullion1=front(1.679,0);mullion0[0]+=.016;mullion1[0]+=.016;k.beam(mullion0,mullion1,.020,'#65767c',7);
  k.box(4.173,.032,0,.13,.16,1.59,'#626e6d',{finish:'metal'});
  k.box(4.241,-.067,0,.162,.163,.296,'#424d4d');
  return k.finish('全景司机室');
}

/** 在停站和行车之间平滑变速；停站后先开门，再关门。 */
function easeTravel(t:number):number{
  const f=Math.max(0,Math.min(1,t));return f*f*(3-2*f);
}

/** 原创三节滨江接驳列车，48 秒内在两处停靠，动作可直接烘焙至 glTF。 */
export function stationTrain():{root:THREE.Group;readonly revision:number;animate(t:number):void}{
  let revision=0,lastTravel=-1,lastOpen=-1;
  const root=new THREE.Group();root.name='2 号线意象 · 演示列车与站台门';
  const fixed=carriage(),leaf=doorLeaf(),cab=drivingCab();
  const screens=platformScreens();screens.root.position.z=8.838-TRACK_Z;root.add(screens.root);
  const sealKit=new ModelKit();sealKit.box(.278,.839,.034,.032,1.608,.026,'#35494a');
  const seal=sealKit.finish('合门防夹胶条');
  const doors:{part:THREE.Group;rest:number;side:number}[]=[];
  for(const [i,x] of [-8,0,8].entries()){
    const car=new THREE.Group();car.name='2 号线展演车厢 '+(i+1);car.position.x=x;root.add(car);
    car.add(fixed.clone(true));
    for(const door of [-2.25,2.25])for(const side of [-1,1]){
      const part=leaf.clone(true),rest=door+side*.2825;
      if(side<0)part.add(seal.clone(true));
      part.name='滑移车门 '+(i+1)+' '+(door<0?'西':'东')+(side<0?'左':'右');
      part.position.set(rest,0,1.143);car.add(part);doors.push({part,rest,side});
    }
    if(i===0||i===2){const end=cab.clone(true);if(i===0)end.rotation.y=Math.PI;car.add(end);}
    if(i<2){
      const joints=new ModelKit();
      for(let j=0;j<5;j++)joints.box(3.87+j*.065,.801,0,.054,1.70,1.86,j%2?'#4c5c5a':'#374747');
      joints.box(4,-.112,0,.36,.106,.78,'#58605b');car.add(joints.finish('柔性贯通道'));
    }
  }
  /** 左右门扇同步向各自门袋退让，往返都保持车顶和站台标高不变。 */
  function animate(time:number):void{
    const t=((time%48)+48)%48;
    const travel=t<9?0:t<19?easeTravel((t-9)/10):t<30?1:t<41?1-easeTravel((t-30)/11):0;
    const open=t<6?1:t<8.75?1-easeTravel((t-6)/2.75):t<19?0:t<21?easeTravel((t-19)/2):
      t<27?1:t<30?1-easeTravel((t-27)/3):t<41?0:t<44?easeTravel((t-41)/3):1;
    if(travel!==lastTravel||open!==lastOpen){revision++;lastTravel=travel;lastOpen=open;}
    root.position.set(-4.5+9.6*travel,B2+.004,TRACK_Z);
    screens.pose(root.position.x,open);
    for(const {part,rest,side} of doors){part.position.x=rest+side*.551*open;part.position.z=1.143+.032*open;}
  }
  animate(0);return {root,animate, get revision(){return revision;}};
}

/** 有真实拱腹和拱肩的浅券廊；分块券石在斜视下也能读出墙厚。 */
function galleryArch(k:ModelKit,x:number,z:number,width:number):void{
  const base=B1,spring=base+.92,rx=(width-.31)/2,ry=.76,top=-.63;
  const outline=new THREE.Shape();outline.moveTo(x-width/2,top);outline.lineTo(x-width/2,base);
  outline.lineTo(x-rx,base);outline.lineTo(x-rx,spring);
  for(let j=1;j<=18;j++){const a=Math.PI-Math.PI*j/18;outline.lineTo(x+rx*Math.cos(a),spring+ry*Math.sin(a));}
  outline.lineTo(x+rx,base);outline.lineTo(x+width/2,base);outline.lineTo(x+width/2,top);outline.closePath();
  const intrados=new THREE.ExtrudeGeometry(outline,{depth:.209,bevelEnabled:false,curveSegments:12});
  k.mesh(intrados,0,0,z,'#8f715b');
  for(let i=0;i<11;i++){
    const a=i*Math.PI/11+.014,b=(i+1)*Math.PI/11-.014,stone=new THREE.Shape();
    const p=(r:number,h:number,t:number)=>[x+r*Math.cos(t),spring+h*Math.sin(t)] as const;
    stone.moveTo(...p(rx,ry,a));stone.lineTo(...p(rx,ry,b));stone.lineTo(...p(rx+.102,ry+.112,b));stone.lineTo(...p(rx+.102,ry+.112,a));stone.closePath();
    k.mesh(new THREE.ExtrudeGeometry(stone,{depth:.039,bevelEnabled:false}),0,0,z-.050,i===5?'#e0c99e':i%3?'#c3ad8d':'#b49a76');
  }
  for(const dx of [-1,1]){
    const xx=x+dx*(width/2-.092);k.box(xx,base+.58,z+.078,.205,.91,.242,'#a88c70');
    k.box(xx,base+.119,z+.075,.284,.224,.29,'#687364');
    k.box(xx,spring+.004,z+.075,.289,.126,.292,'#c9b697');
  }
}

/** 夜间售票窗的木格、磨砂纹玻璃、检票弧口与带编号的台面。 */
function ferryCounter(k:ModelKit,x:number,z:number,number:number):void{
  k.box(x,B1+.91,z+.265,1.72,1.75,.51,'#394c41');
  k.box(x,B1+.405,z-.016,1.70,.764,.096,'#725239',{finish:'timber'});
  for(let q=0;q<4;q++)k.box(x-.62+q*.406,B1+.42,z-.071,.340,.516,.035,'#815d43',{finish:'timber'});
  k.box(x,B1+.822,z-.119,1.79,.091,.35,'#b7a17a');
  k.box(x,B1+1.220,z-.028,1.59,.703,.109,'#73846e');
  k.box(x,B1+1.390,z-.091,1.47,.319,.032,'#c6b27f',{glow:.30});
  for(let j=0;j<6;j++)k.box(x-.645+j*.258,B1+1.212,z-.113,.026,.658,.037,'#a8895b',{finish:'metal'});
  k.box(x,B1+1.275,z-.114,1.52,.027,.039,'#956f45');
  for(const s of [-1,1])k.box(x+s*.799,B1+1.230,z-.08,.077,.800,.163,'#795c40');
  k.box(x,B1+.98,z-.113,.385,.23,.029,'#2b3e34');
  k.sign(String(number).padStart(2,'0'),x,B1+1.624,z-.103,.276,.148,{ink:'#fff0bd',paper:'#526b54',font:LATIN,ry:Math.PI});
}

/** 北侧站厅位于后街铺面下方。临切口设置票房、拱廊与码头展柜。 */
function northGallery(k:ModelKit,g:THREE.Group,t:StationTextures):void{
  for(const [i,x] of [-18.4,-15.4,-8.2,-6.72,3.75,5.21,17.20,18.67].entries())poster(k,g,t.art,[4,3,5,7,0,4,5,2][i],x,-1.55,-8.553,.94,1.21,-1);
  // 北岸步行带中心从 z=-11.76 到 -12.39。所有固定展台贴在其内侧，外侧只设薄拱柱。
  const west=-12.95;
  k.box(west,B1+.877,-10.59,8.00,1.72,.37,'#544d3e');
  for(let i=0;i<4;i++){
    const x=west-2.97+i*1.98;
    k.box(x,B1+.403,-11.053,1.83,.79,.62,'#79583e',{finish:'timber'});
    for(const s of [-1,1])k.box(x+s*.444,B1+.399,-11.377,.742,.535,.041,'#8e6a47',{finish:'timber'});
    k.box(x,B1+.849,-11.092,1.89,.106,.70,'#c6ae82');
    poster(k,g,t.art,[4,5,3,0][i],x-.20,B1+1.277,-10.90,.614,.753,-1);
    k.beam([x+.34,B1+.895,-11.15],[x+.34,B1+1.267,-11.15],.101,'#a18358',10);
    k.cylinder(x+.34,B1+1.287,-11.15,.125,.164,.083,'#b5a47d',12);
    k.box(x+.45,B1+.739,-11.388,.378,.117,.033,'#cec39b');
  }
  for(const x of [-15.88,-13.00,-10.12])galleryArch(k,x,-13.065,2.879);
  board(k,-12.94,-.875,-11.06,'北岸档案   ·   旧码头',4.20,.287,-1,true);
  for(const x of [-16.5,-14.09,-11.60,-9.30]){
    k.box(x,-.79,-11.16,1.69,.08,.272,'#574e3c');k.box(x,-.846,-11.23,1.46,.031,.095,'#ffd299',{glow:1.75});
  }
  k.box(-3.51,B1+.88,-10.57,8.09,1.74,.26,'#304538');
  for(let j=0;j<4;j++)ferryCounter(k,-6.13+j*1.73,-11.047,j+1);
  k.box(-3.56,-.781,-11.23,7.57,.246,.47,'#476252');
  k.sign('北 岸 轮 渡   ·   售 票 处',-3.56,-.784,-11.477,5.77,.193,{ink:'#ffe3a4',paper:'#405949',font:DISPLAY,glow:.82,ry:Math.PI});
  k.box(-3.56,-.922,-11.44,7.50,.036,.049,'#ffdca3',{glow:2});
  for(const x of [-7.36,-.10]){
    k.box(x,B1+.882,-11.21,.141,1.72,.25,'#957750');
    k.box(x,B1+1.22,-11.369,.079,.565,.043,'#ffdb9d',{glow:1.3});
  }
  // 东翼为沿江夜航候船室，长椅、双面灯柱和深色折叠百叶在票窗之间留出视线。
  for(const x of [3.92,6.16,8.40,10.64,12.88]){
    k.box(x,B1+.93,-10.55,2.16,1.80,.22,'#384c45');
    for(const dx of [-.52,.52]){
      k.box(x+dx,B1+1.09,-10.683,.843,1.03,.058,'#93a08b',{finish:'glass'});
      for(let q=0;q<5;q++)k.box(x+dx,B1+.696+q*.205,-10.729,.847,.045,.048,'#66796b');
      k.box(x+dx,B1+1.102,-10.748,.036,1.01,.039,'#c3b591');
    }
    k.box(x,B1+.42,-11.07,1.84,.133,.51,'#a3794f',{finish:'timber'});
    for(const off of [-.65,.65])k.box(x+off,B1+.19,-11.07,.12,.34,.37,'#697268');
    k.box(x,B1+.64,-10.90,1.82,.277,.088,'#897954',{finish:'timber'});
  }
  for(const x of [4.98,9.44,13.92]){
    k.box(x,B1+.91,-11.15,.165,1.77,.208,'#577469');
    k.box(x,B1+1.26,-11.288,.137,.762,.114,'#ffdaa5',{glow:1.43});
    for(const y of [B1+.86,B1+1.65])k.box(x,y,-11.289,.196,.071,.148,'#6d6649');
  }
  board(k,8.61,-.82,-10.87,'末班夜航   LAST FERRY  ·  22:40',5.4,.24,-1,true);
  // 靠切面的历史票亭和夜航时刻牌均落在未回切的窄边，整条行人带从其背后通过。
  const kiosk=-5.39,edge=-13.026;
  k.box(kiosk,B1+.327,edge,3.02,.619,.254,'#796047',{finish:'timber'});
  for(let j=0;j<6;j++)k.box(kiosk-1.25+j*.5,B1+.325,edge-.141,.406,.40,.044,'#9b7852',{finish:'timber'});
  k.box(kiosk,B1+.682,edge,3.13,.092,.360,'#c7ad81');
  for(const dx of [-1.44,-.52,.52,1.44]){
    k.box(kiosk+dx,B1+1.19,edge,.059,.939,.168,'#88744e');
    k.box(kiosk+dx,B1+1.192,edge-.101,.022,.82,.021,'#c2a575');
  }
  k.box(kiosk,B1+1.705,edge,3.19,.106,.34,'#a48c68');
  k.box(kiosk,B1+1.548,edge,2.83,.190,.138,'#416256');
  k.sign('北 岸 渡 口    FERRY',kiosk,B1+1.55,edge-.079,2.57,.151,{ink:'#ffdb9f',paper:'#416256',font:DISPLAY,ry:Math.PI,glow:.59});
  k.box(kiosk+.86,B1+.857,edge,.565,.265,.19,'#324e45');
  k.box(kiosk+.86,B1+.884,edge-.105,.472,.149,.025,'#a8b490',{glow:.28});
  k.box(kiosk-.76,B1+.755,edge,.53,.057,.219,'#b39973');
  const timetable=12.07;
  k.box(timetable,B1+.102,edge,1.67,.198,.285,'#697767');
  for(const dx of [-.62,.62])k.box(timetable+dx,B1+.679,edge,.063,1.18,.091,'#8a7655');
  k.box(timetable,B1+1.107,edge,1.52,1.061,.125,'#536555');
  k.box(timetable,B1+1.113,edge-.073,1.39,.934,.034,'#d2c49d');
  k.sign('黄浦江 · 航班',timetable,B1+1.374,edge-.10,1.25,.181,{ink:'#4a6355',paper:'#d2c49d',font:DISPLAY,ry:Math.PI});
  for(let j=0;j<4;j++){
    const yy=B1+.854+j*.104;k.box(timetable+.08,yy,edge-.104,1.09,.018,.012,'#7e8a73');k.box(timetable-.508,yy,edge-.109,.054,.047,.014,j%2?'#a45f47':'#557f6e');
  }
  for(const [x,label] of [[-16.53,'码头档案'],[2.93,'轮渡售票'],[13.63,'东 岸']] as const){
    k.box(x,B1+.977,-12.946,.231,1.87,.238,'#607d6c');
    k.box(x,B1+.097,-12.95,.385,.187,.39,'#887b60');
    k.box(x,-.732,-12.924,.377,.185,.366,'#ae9871');
    k.box(x,B1+1.15,-13.088,.093,.586,.026,'#f6d49c',{glow:1.28});
    k.sign(label,x,B1+.664,-13.083,.202,.086,{ink:'#f3deb0',paper:'#3c594d',ry:Math.PI});
  }
}

/** 带法兰的铸铁管道沿折线接入泵体，在切面保留软弯及对接螺栓。 */
function pipeRun(k:ModelKit,points:Point3[],radius:number,body:string,flange:string):void{
  for(let i=0;i+1<points.length;i++){
    const a=points[i],b=points[i+1],dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2],len=Math.hypot(dx,dy,dz);
    k.beam(a,b,radius,body,10);
    if(len>.75)for(const f of [.18,.82]){
      const p:Point3=[a[0]+dx*f,a[1]+dy*f,a[2]+dz*f],q:Point3=[p[0]+dx*.06/len,p[1]+dy*.06/len,p[2]+dz*.06/len];
      k.beam(p,q,radius*1.29,flange,12);
    }
    if(i>0)k.sphere(...a,radius*1.09,radius*1.09,radius*1.09,body,{finish:'metal'});
  }
}

/** 带轮缘、辐条和轴芯的阀轮，轮廓从两个斜前方均可识别。 */
function valveWheel(k:ModelKit,x:number,y:number,z:number,r:number):void{
  const p=(a:number):Point3=>[x+r*Math.cos(a),y+r*Math.sin(a),z];
  for(let j=0;j<12;j++){const a=j*Math.PI/6;k.beam(p(a),p(a+Math.PI/6),.023,'#bf6748',6);if(j%3===0)k.beam([x,y,z],p(a),.015,'#b56c4a',5);}
  k.beam([x,y,z-.035],[x,y,z+.103],.044,'#bba37c',8);
}

/** 可从高机位看见的双层泵井；罐体、联轴器、电机散热筋和上部管架共同构成设备。 */
function pumpHall(k:ModelKit):void{
  const x=-19.67;
  k.box(x,B2+.068,-11.64,4.92,.134,2.60,'#566467');
  for(const [i,xx] of [-21.18,-18.80].entries()){
    k.cylinder(xx,-4.35,-11.48,.556,.556,2.69,i?'#536e70':'#687d75',16,{finish:'ceramic'});
    k.sphere(xx,-3.015,-11.48,.555,.229,.555,'#7d8b7e',{finish:'metal'});
    for(const y of [-5.60,-4.95,-3.68,-3.08]){
      k.cylinder(xx,y,-11.48,.582,.582,.072,'#ac9e81',16,{finish:'metal'});
    }
    k.box(xx-.164,-4.24,-12.043,.31,.31,.025,'#ad9e7b');
    pipeRun(k,[[xx,-2.835,-11.48],[xx,-2.57,-11.48],[xx-.22,-2.361,-11.48],[xx-.22,-1.50,-11.48],[xx-.22,-1.27,-11.24],[xx-.22,-1.27,-10.12]],.112,'#779292','#9fa89c');
    pipeRun(k,[[xx,-4.70,-11.64],[xx,-4.70,-12.28],[xx,-4.89,-12.45],[xx,-5.42,-12.45],[xx+.148,-5.56,-12.45],[xx+.54,-5.56,-12.45]],.124,'#8b7156','#bd9c6f');
    valveWheel(k,xx,-4.78,-12.51,.173);
  }
  k.box(-16.00,B2+.115,-10.73,2.65,.217,1.26,'#737e75');
  k.beam([-17.12,-5.45,-10.73],[-16.10,-5.45,-10.73],.34,'#506b67',14);
  for(let j=0;j<9;j++)k.beam([-17.04+j*.095,-5.45,-10.73],[-16.998+j*.095,-5.45,-10.73],.385,'#72877f',12);
  k.sphere(-15.66,-5.41,-10.73,.48,.43,.47,'#829489',{finish:'metal'});
  pipeRun(k,[[-15.63,-5.42,-10.73],[-15.63,-4.71,-10.73],[-15.91,-4.45,-10.73],[-17.68,-4.45,-10.73]],.147,'#758d88','#a3aa93');
  for(const z of [-12.79,-10.39])for(const xx of [-21.97,-17.73]){
    k.box(xx,-3.29,z,.134,5.38,.143,'#6d7770',{finish:'metal'});
    for(const y of [B2+.12,-3.73,-1.06])k.box(xx,y,z,.239,.091,.243,'#9e977f');
  }
  k.box(-19.83,-1.08,-12.8,4.37,.17,.143,'#bd994b');k.box(-19.83,-1.26,-12.80,4.27,.083,.19,'#806e47');
  for(const xx of [-21.71,-17.92])k.beam([xx,-1.17,-12.79],[xx+(xx< -20? .62:-.62),-1.75,-12.79],.057,'#8d805c',7);
  k.box(-19.84,-1.37,-12.79,.42,.27,.31,'#b99146');k.beam([-19.84,-1.52,-12.79],[-19.84,-2.18,-12.79],.021,'#425557',6);
  valveWheel(k,-19.84,-2.27,-12.79,.09);
  board(k,-19.86,-1.48,-10.10,'潮 汐 泵 房   ·   PUMP HOUSE',3.64,.37,-1,false);
}

/** 井口内是连续的通行梯，扶手、踏步和梁板边分别收口。 */
function rearStair(k:ModelKit):void{
  const x1=15.22,x2=21.13,z=-11.54,half=.59,count=27,dx=(x2-x1)/count,dy=(B1-B2)/count;
  for(let i=0;i<count;i++){
    const xx=x1+(i+.5)*dx,yy=B1-i*dy;
    k.box(xx,yy-.115,z,dx+.002,.227,half*2,'#89908a');
    k.box(xx+dx*.42,yy+.002,z,.035,.014,half*2-.058,i%4?'#bec3aa':'#d4b46e');
  }
  for(const side of [-1,1]){
    const zz=z+side*(half+.047);
    for(const [u,r,c] of [[-.13,.063,'#72807d'],[.35,.021,'#8b9a93'],[.72,.037,'#beab82']] as const)
      k.beam([x1,B1+u,zz],[x2,B2+u,zz],r,c,7);
    for(let j=0;j<=12;j++){
      const f=j/12,x=x1+(x2-x1)*f,y=B1+(B2-B1)*f;k.beam([x,y-.096,zz],[x,y+.70,zz],.019,'#8a9690',6);
    }
  }
  k.box(14.86,B1+.008,z,.65,.026,1.28,'#b7a476');
  for(const s of [-1,1]){
    const zz=z+s*(half+.054);k.beam([14.57,B1+.72,zz],[15.23,B1+.72,zz],.036,'#b7a47d',7);
    k.box(14.61,B1+.341,zz,.042,.68,.044,'#8b9890');
  }
  k.box(21.48,B2+.01,z,.72,.022,1.29,'#a5a18b');
  board(k,18.47,-1.42,-10.30,'↘  机 务 层   ·   B2',3.73,.39,-1,false);
  for(let j=0;j<3;j++){
    const off=j*.172;
    pipeRun(k,[[16.11,-3.02-off,-10.30],[20.38,-3.02-off,-10.30],[20.73+off,-3.35-off,-10.30],[20.73+off,-4.81,-10.30]],j===0?.068:.047,j===0?'#977d56':'#687d79','#a6a691');
  }
  for(const xx of [16.23,19.09])k.box(xx,-3.19,-10.3,.057,.572,.139,'#9a9c86');

}

/** 北侧下层由近景泵房、调度席、配电间与穿层检修梯组成，与南面运营站台共用同一标高。 */
function controlRoom(k:ModelKit,g:THREE.Group,t:StationTextures):void{
  const y=B2;
  k.box(0,y-.170,-10.84,44.58,.33,4.76,'#626e69');
  k.box(0,y+.003,-10.824,44.49,.024,4.73,'#7f8c86');
  const xf=22.245,front=-13.189,back=-8.459;
  panel(g,t.serviceFloor,[[-xf,y+.025,back],[xf,y+.025,back],[xf,y+.025,front],[-xf,y+.025,front]],[0,1,1,1,1,0,0,0],'泵房排水沟与划线地坪');
  // 深青墙分隔不同时期的泵房和控制中心；近切口的斜梁同时显出空间进深。
  k.box(0,y+1.54,-8.507,44.33,3.07,.095,'#4a605e');
  for(let j=0;j<24;j++)k.box(-21.24+j*1.83,y+1.54,-8.561,.043,3.03,.026,'#3f5757');
  for(const yy of [y+2.53,y+2.75,y+2.93])pipeRun(k,[[-21.97,yy,-9.03],[0,yy,-9.03],[21.96,yy,-9.03]],yy>y+2.86?.054:.075,yy>y+2.86?'#9e9375':'#7a9290','#abab94');
  for(const xx of [-13.58,-6.76,.38,7.22,13.88]){
    k.box(xx,y+1.602,-12.966,.168,3.16,.229,'#4b666e',{finish:'metal'});
    for(const near of [-.119,.119])k.box(xx+near,y+1.603,-12.97,.041,3.19,.315,'#798a85',{finish:'metal'});
    k.box(xx,y+.11,-12.97,.435,.217,.406,'#909b8e');
    k.beam([xx,y+2.24,-12.93],[xx,y+3.06,-12.12],.067,'#87958a',6);
    k.box(xx,y+1.79,-13.108,.128,.47,.045,'#d9e4d3',{glow:1.05});
  }
  // 运行图并列组成大幅调度墙，着色线路、画面刻度和调度时间都可在近看时阅读。
  const center=-3.32;
  k.box(center,y+1.42,-10.16,10.94,2.73,.162,'#374c50');
  k.box(center,y+1.57,-10.315,9.88,1.59,.158,'#233c43');
  for(let j=0;j<5;j++){
    const xx=-7.14+j*1.88;
    k.box(xx,y+1.59,-10.422,1.815,1.34,.076,'#527e81',{glow:.26});
    for(let q=0;q<3;q++){
      const by=y+1.18+.314*q;const col=['#c5cb9c','#87c1af','#d69a70'][q];
      const way:Point3[]=[[xx-.82,by,-10.470],[xx-.51,by,-10.470],[xx-.26,by+.11,-10.470],[xx+.10,by+.11,-10.470],[xx+.34,by-.023,-10.470],[xx+.80,by-.023,-10.470]];
      for(let n=0;n<way.length-1;n++)k.beam(way[n],way[n+1],.016,col,5,.55);
      for(const n of [1,3,4])k.sphere(...way[n],.037,.037,.015,'#d7dec3',{glow:.53});
    }
    k.box(xx,y+.56,-10.97,1.75,.92,.67,'#4f6666');
    k.box(xx,y+1.048,-11.025,1.83,.098,.741,'#8a9991');
    k.box(xx+.20,y+1.235,-10.87,.79,.335,.116,'#283e40',{rx:-.13});
    k.box(xx+.20,y+1.24,-10.946,.67,.216,.02,'#88c5bd',{glow:.58});
    for(let n=0;n<6;n++)k.box(xx-.64+n*.093,y+1.119,-11.20,.057,.034,.047,n%4?'#697d76':'#d99564');
  }
  board(k,center,y+2.52,-10.33,'浦 江 运 行 中 心    ·    CONTROL',6.72,.30,-1,false);
  for(const [i,xx] of [4.11,5.63,7.15,8.67,10.19,11.71].entries()){
    k.box(xx,y+1.22,-10.73,1.40,2.38,.79,i%2?'#58716d':'#6b8178');
    k.box(xx,y+1.25,-11.145,1.26,2.12,.06,'#788c80');
    for(let n=0;n<6;n++)k.box(xx,y+1.66+n*.091,-11.188,.943,.042,.022,'#42595a');
    k.box(xx+.429,y+.97,-11.208,.053,.265,.026,'#bebca8');
    k.box(xx-.34,y+1.469,-11.20,.123,.122,.026,i%3?'#abe0ad':'#f1ae64',{glow:1.05});
    k.box(xx,y+.69,-11.20,.77,.288,.021,'#6c7f70');
  }
  board(k,8.18,y+2.68,-10.79,'动力配电  6 kV',4.18,.308,-1,false);
  for(const [x,label] of [[-12.11,'排风'],[-10.09,'进风']] as const){
    k.box(x,y+1.36,-10.53,1.86,2.27,.40,'#536965');
    k.beam([x,y+1.31,-10.72],[x,y+1.31,-11.18],.848,'#8d988a',22);k.beam([x,y+1.31,-11.19],[x,y+1.31,-11.21],.730,'#334c4d',20);
    for(let q=0;q<6;q++){const a=q*Math.PI/3;k.box(x+.388*Math.cos(a),y+1.31+.388*Math.sin(a),-11.247,.588,.155,.066,'#859286',{rz:a+.47});}
    k.beam([x,y+1.31,-11.20],[x,y+1.31,-11.32],.14,'#b2ac8f',12);
    board(k,x,y+2.23,-10.88,label,.69,.213,-1,false);
  }
  pumpHall(k);rearStair(k);
  for(const [x,width] of [[-15.54,3.20],[-9.77,3.19],[-4.62,4.12],[2.63,3.72],[8.90,3.73],[13.41,2.81]]){
    k.box(x,-2.912,-11.62,width,.087,.197,'#566d71');k.box(x,-2.968,-11.66,width-.138,.027,.111,'#c2f0ed',{glow:1.94});
  }
  poster(k,g,t.art,2,14.21,-4.31,-10.83,.69,1.17,-1);
  for(const x of [-20.96,-18.78,18.9,21.58]){
    k.box(x,-4.12,-10.31,.165,.82,.187,'#466267');k.box(x,-4.12,-10.416,.122,.675,.048,'#dbf2dc',{glow:1.72});
  }
}
