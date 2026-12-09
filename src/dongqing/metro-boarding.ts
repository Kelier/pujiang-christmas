import * as THREE from 'three';
import {ModelKit} from './kit';

export const LINE_GREEN='#8bbe48';
const FLOOR=-6.03;
const CAR_CENTERS=[-8,0,8];
const STOPS=[-4.5,5.1];
const OFFSETS=[-2.25,2.25];
const TYPE='"PingFang SC","Helvetica Neue",Arial,sans-serif';
const STEEL='#879e9d';
let safetyGlass:THREE.MeshStandardMaterial|undefined;

/** 将夹层玻璃的陶瓷防撞圆点和宽反光带画在同一张透明膜上，固定构件与活动门共用。 */
function laminatedGlass():THREE.MeshStandardMaterial{
  if(safetyGlass)return safetyGlass;
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=192;
  const c=canvas.getContext('2d')!;
  c.fillStyle='rgba(150,200,196,.22)';c.fillRect(0,0,256,192);
  const reflection=c.createLinearGradient(50,94,202,121);
  reflection.addColorStop(0,'rgba(185,219,220,0)');reflection.addColorStop(.35,'rgba(207,229,222,.18)');
  reflection.addColorStop(.56,'rgba(188,218,214,.04)');reflection.addColorStop(1,'rgba(185,219,220,0)');
  c.fillStyle=reflection;c.fillRect(0,0,256,192);
  for(let x=4;x<256;x+=13){
    for(const [y,r] of [[54,2.15],[60,1.11]]){
      c.fillStyle='rgba(236,237,219,.83)';c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
    }
  }
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;texture.anisotropy=2;
  safetyGlass=new THREE.MeshStandardMaterial({name:'陶瓷点阵 · 夹层安全玻璃',map:texture,transparent:true,opacity:.69,roughness:.21,metalness:.10,side:THREE.DoubleSide,depthWrite:false});
  return safetyGlass;
}

interface Opening{x:number;stop:number;}
const OPENINGS:Opening[]=STOPS.flatMap((station,stop)=>CAR_CENTERS.flatMap(car=>OFFSETS.map(dx=>({x:station+car+dx,stop})))).sort((a,b)=>a.x-b.x);

/** 同时移动的玻璃合并为一块网格，保留每处门缝。 */
function glassRow(panes:{x:number;w:number}[],y:number,z:number,h:number,name:string):THREE.Mesh{
  const vertices:number[]=[],indices:number[]=[],uv:number[]=[];
  for(const {x,w} of panes){
    const i=vertices.length/3,u=(x-w/2)/1.52,v=(x+w/2)/1.52;uv.push(u,0,v,0,v,1,u,1);
    vertices.push(x-w/2,y-h/2,z,x+w/2,y-h/2,z,x+w/2,y+h/2,z,x-w/2,y+h/2,z);indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
  const mesh=new THREE.Mesh(geometry,laminatedGlass());mesh.name=name;return mesh;
}

/** 两级窄门扇依次退入门袋，给两个压缩停靠位之间留出足够的存放宽度。 */
function movingPane(k:ModelKit,x:number):void{
  const w=.299;
  k.box(x,.095,0,w,.158,.057,'#6c8282',{finish:'metal'});
  k.box(x,1.202,0,w,.069,.068,'#7e9490',{finish:'metal'});
  k.box(x,.714,.033,w,.043,.013,LINE_GREEN,{finish:'ceramic'});
  for(const dx of [-.143,.143])k.box(x+dx,.674,0,.014,1.013,.053,'#91a39c',{finish:'metal'});
}

/** 建造整列门机，所有门位均由同一组车厢中心和停车原点计算。 */
export function platformScreens():{root:THREE.Group;pose(trainX:number,open:number):void}{
  const k=new ModelKit();
  const panesFixed:{x:number;w:number}[]=[];
  /** 画出两处可开启门组之间的固定夹层玻璃、立柱和夹持饰条。 */
  function fixedBay(start:number,end:number):void{
    const length=end-start,count=Math.max(1,Math.ceil(length/1.55)),w=length/count;
    for(let j=0;j<count;j++){
      const x=start+w*(j+.5);
      k.box(x,.085,-.071,w,.143,.069,'#6b807b',{finish:'metal'});
      k.box(x,1.235,-.071,w,.070,.089,'#94a7a1',{finish:'metal'});
      k.box(x,.714,-.032,w,.041,.015,LINE_GREEN,{finish:'ceramic'});
      k.box(x-w/2,.677,-.070,.048,1.153,.073,STEEL,{finish:'metal'});
      // 不锈钢压盖前方带有硬质滴水边；底部的玻璃夹具固定在门槛背板上。
      k.box(x,1.218,-.018,w,.022,.019,'#b7c8be',{finish:'metal'});
      if(w>.65)for(const s of [-1,1]){
        const u=x+s*(w/2-.124);
        k.box(u,.183,-.037,.098,.135,.084,'#879b98',{finish:'metal'});
        k.cylinder(u,.188,.013,.020,.020,.013,'#445d60',8,{rx:Math.PI/2});
      }
      panesFixed.push({x,w:Math.max(.04,w-.032)});
    }
  }
  let prev=-21.95;
  for(const o of OPENINGS){
    fixedBay(prev,o.x-.607);prev=o.x+.607;
    for(const s of [-1,1]){
      const x=o.x+s*.606;
      k.box(x,.685,-.052,.083,1.353,.13,'#7c9391',{finish:'metal'});
      k.box(x,1.375,-.051,.119,.053,.148,'#5a716f');
    }
    const cabinet=o.x+.614;
    k.box(cabinet,1.046,.034,.118,.351,.058,'#adc1b7',{finish:'metal'});
    k.box(cabinet,1.071,.069,.087,.176,.02,'#445a58');
    k.box(cabinet,1.108,.085,.056,.027,.011,'#e4bf7f',{glow:.5});
    k.cylinder(cabinet,1.029,.084,.024,.024,.010,'#d5b09a',8,{rx:Math.PI/2});
    k.box(o.x,.024,-.023,1.226,.035,.147,'#b9b99a');
    k.box(o.x+.612,1.418,-.047,.112,.037,.095,'#f8b65d',{glow:1.14});
  }
  fixedBay(prev,21.95);
  const root=k.finish('2 号线 · 站台屏蔽门');root.add(glassRow(panesFixed,.674,-.074,1.017,'固定安全玻璃'));
  const moving:{group:THREE.Group;offset:number;stop:number}[]=[];
  for(const stop of [0,1])for(const side of [-1,1])for(const [idx,center] of [.151,.45].entries()){
    const groupKit=new ModelKit(),panes:{x:number;w:number}[]=[];
    for(const o of OPENINGS.filter(v=>v.stop===stop)){
      const x=o.x+side*center;movingPane(groupKit,x);panes.push({x,w:.274});
    }
    const group=groupKit.finish('屏蔽门联动组 '+(stop+1)+' '+side+' '+idx);
    group.add(glassRow(panes,.667,0,.982,'玻璃门扇'));group.position.z=idx===0?.031:-.004;root.add(group);
    moving.push({group,offset:side*(idx===0?.627:.324),stop});
  }
  /** 消去上级车体平移令整列门机固定在站台，仅对齐的一组门随车开启。 */
  function pose(trainX:number,open:number):void{
    root.position.x=-trainX;
    const stop=Math.abs(trainX-STOPS[0])<.001?0:Math.abs(trainX-STOPS[1])<.001?1:-1;
    for(const item of moving)item.group.position.x=item.stop===stop?open*item.offset:0;
  }
  return {root,pose};
}

/** 原创双语站牌：相邻站、本站站名与线路色采用真实资料，剖面比例和布局另行设计。 */
function stationBoard(k:ModelKit,x:number,y:number,z:number,side=1):void{
  k.box(x,y,z,4.37,.83,.116,'#788b86',{finish:'metal'});
  k.box(x,y,z+side*.069,4.24,.747,.052,'#d8ddd0',{finish:'ceramic'});
  const face=z+side*.104,ry=side>0?0:Math.PI;
  k.sign('南京西路',x,y+.099,face,3.92,.41,{paper:'#d8ddd0',ink:'#293d40',font:TYPE,ry});
  k.sign('West Nanjing Road',x,y-.146,face,3.63,.165,{paper:'#d8ddd0',ink:'#344c4f',font:TYPE,ry});
  k.box(x,y-.268,z+side*.106,4.24,.105,.021,LINE_GREEN,{finish:'ceramic'});
}

/** 站台嵌地箭头指向门口，门边白色等候线给下车客流保留中线。 */
function queueMarks(k:ModelKit):void{
  const pos:number[]=[],tri:number[]=[];
  for(const {x} of OPENINGS){
    for(const s of [-1,1]){
      const u=x+s*.59,v=9.43,base=pos.length/3;
      pos.push(u-.076,FLOOR+.018,v+.061,u+.076,FLOOR+.018,v+.061,u,FLOOR+.018,v-.074);tri.push(base,base+1,base+2);
      k.box(u,FLOOR+.013,v+.183,.042,.013,.207,'#d0c5a2');
      k.box(u+s*.178,FLOOR+.013,v+.042,.034,.013,.385,'#c4c8b6');
    }
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setIndex(tri);geo.computeVertexNormals();k.mesh(geo,0,0,0,'#ebe2bb');
}

/** 建造候车区标识和等候位。线路及站名参照轨道交通资料，车次和站位为微缩展演。 */
export function lineTwoPlatform(k:ModelKit):void{
  queueMarks(k);
  for(const x of [-15.10,-2.87,9.89]){
    stationBoard(k,x,-4.70,4.35);
    for(const s of [-1,1])k.box(x+s*1.63,-4.72,4.23,.111,1.27,.227,'#5f7273');
  }
  for(const [i,x] of [-18.68,-5.64,5.92,16.44].entries()){
    // 深檐下稍放低标识，斜视时灯槽的前唇也不会盖住汉字和英文。
    const y=-3.553;
    k.box(x,y,9.43,4.91,.478,.125,'#354948');
    k.box(x-2.194,y+.001,9.506,.449,.383,.036,LINE_GREEN,{finish:'ceramic'});
    k.sign('2',x-2.193,y+.002,9.536,.334,.307,{paper:LINE_GREEN,ink:'#f3f4d7',font:TYPE});
    k.sign(i%2?'南京西路    West Nanjing Road':'往人民广场   →   浦东机场方向',x+.192,y+.020,9.512,4.17,.289,{paper:'#334948',ink:'#f1ecd7',font:TYPE,glow:.39});
    k.box(x,y-.199,9.512,4.83,.043,.019,LINE_GREEN);
    for(const dx of [-1.62,1.62])k.box(x+dx,-3.160,9.43,.033,.596,.033,'#526a65');
  }
  // 小站名牌与排队区错开，并且全部落在前侧通勤步道以外。
  for(const x of [-18.83,14.32]){
    k.box(x,FLOOR+.568,12.99,.123,1.106,.126,'#83958d',{finish:'metal'});
    k.box(x,FLOOR+1.258,12.995,2.69,.537,.113,'#708882',{finish:'metal'});
    k.box(x-1.095,FLOOR+1.259,13.062,.422,.485,.023,LINE_GREEN);
    k.sign('2',x-1.095,FLOOR+1.259,13.082,.323,.342,{ink:'#f4f1d5',paper:LINE_GREEN,font:TYPE});
    k.sign('南京西路',x+.211,FLOOR+1.298,13.063,1.954,.267,{ink:'#e5ebd5',paper:'#435d58',font:TYPE});
    k.sign('West Nanjing Road',x+.215,FLOOR+1.096,13.063,1.956,.112,{ink:'#e1e9da',paper:'#435d58',font:TYPE});
  }
  k.sign('静安寺     ● ━━ 南京西路 ━━ ●     人民广场 →',.58,FLOOR+.151,13.178,6.90,.266,{ink:'#dfe8c9',paper:'#415a50',font:TYPE});
}
