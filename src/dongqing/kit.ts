import * as THREE from 'three';
import {architecturalMaterial,type ProbeLocation,type SurfaceFinish} from './architectural-surfaces';

export type Point3=[number,number,number];
type Finish=SurfaceFinish;
export interface PartOptions {finish?:Finish;rx?:number;ry?:number;rz?:number;glow?:number;}
interface SignOptions {ink:string;paper:string;ry?:number;font?:string;glow?:number;}
interface Piece { geometry:THREE.BufferGeometry;matrix:THREE.Matrix4;color:THREE.Color; }
interface Layer { node:THREE.Group;batches:Map<number,Piece[]>; }
const BOX=new THREE.BoxGeometry(1,1,1);
const BALL=new THREE.SphereGeometry(1,12,8);
const UP=new THREE.Vector3(0,1,0);
const CYLINDERS=new Map<string,THREE.CylinderGeometry>();
const COLORS=new Map<string,THREE.Color>();
const MATERIALS=new Map<number,THREE.Material>();
const SIGNS=new Map<string,THREE.MeshBasicMaterial>();

/** 缓存同色构件的线性颜色。 */
function colorOf(value:string):THREE.Color{
  let color=COLORS.get(value);
  if(!color){color=new THREE.Color(value);COLORS.set(value,color);}
  return color;
}
/** 同一截面比例和边数的柱体共用几何模板。 */
function cylinderGeometry(top:number,bottom:number,sides:number):THREE.CylinderGeometry{
  const key=top.toFixed(4)+'/'+bottom.toFixed(4)+'/'+sides;
  let geometry=CYLINDERS.get(key);
  if(!geometry){geometry=new THREE.CylinderGeometry(top,bottom,1,sides);CYLINDERS.set(key,geometry);}
  return geometry;
}
const FINISH_KEYS:Record<Finish,number>={stone:0,glass:-1,metal:-2,timber:-3,fabric:-4,ceramic:-5,wetStone:-6};
const FINISHES:SurfaceFinish[]=['stone','glass','metal','timber','fabric','ceramic','wetStone'];
const AUTO_FINISH=new Map<string,Finish>();
for(const [finish,swatches] of Object.entries({
  glass:['#40565c','#455c60','#3c4541','#464d46','#394f57','#38565a'],
  metal:['#776845','#b79c63','#44675c','#304d45','#d9ae50','#e8c673','#c39848','#ac8852','#a78654','#b8a37a','#9b8c6b','#747473','#aaada6','#b8bcb5','#4a5b50','#42433b','#415951','#a98155'],
  ceramic:['#4eaaa2','#d0a848','#a54e45','#608d96','#d7b158','#6ca59a','#e7d9c5'],
  timber:['#8e7662','#87664a','#795a40','#9a7150','#786340']
}))for(const swatch of swatches)AUTO_FINISH.set(swatch,finish as Finish);
/** 发光灯芯单独合批；玻璃、织物、路面和金属在环境光中具有不同高光宽度。 */
function materialFor(key:number,location:ProbeLocation):THREE.Material{
  if(key<=0)return architecturalMaterial(FINISHES[-key],location);
  let material=MATERIALS.get(key);
  if(!material){
    material=new THREE.MeshBasicMaterial({vertexColors:true,color:new THREE.Color().setScalar(.72+key*.90),side:THREE.DoubleSide});
    material.name='局部灯芯 '+key;
    MATERIALS.set(key,material);
  }
  return material;
}
/** 将同一构件组写成带顶点色的索引网格，以减少绘制调用并保留 GLB 分件。 */
function combine(pieces:Piece[],name:string,glow:number):THREE.Mesh{
  let count=0,indexCount=0;
  for(const {geometry} of pieces){count+=geometry.attributes.position.count;indexCount+=geometry.index?.count??geometry.attributes.position.count;}
  const positions=new Float32Array(3*count),normals=new Float32Array(3*count),colors=new Uint8Array(3*count);
  const finish=glow<=0?FINISHES[-glow]:undefined;
  const uv=finish&&finish!=='timber'&&finish!=='fabric'?new Float32Array(2*count):undefined;
  const indices=count>65535?new Uint32Array(indexCount):new Uint16Array(indexCount);
  let start=0,at=0;
  const position=new THREE.Vector3(),normal=new THREE.Vector3(),normalMatrix=new THREE.Matrix3();
  for(const {geometry,matrix,color} of pieces){
    const p=geometry.attributes.position;
    if(!geometry.attributes.normal)geometry.computeVertexNormals();
    const n=geometry.attributes.normal,cc=geometry.attributes.color;
    normalMatrix.getNormalMatrix(matrix);
    for(let i=0;i<p.count;i++){
      const j=3*(start+i);position.fromBufferAttribute(p,i).applyMatrix4(matrix);normal.fromBufferAttribute(n,i).applyNormalMatrix(normalMatrix);
      positions[j]=position.x;positions[j+1]=position.y;positions[j+2]=position.z;
      normals[j]=normal.x;normals[j+1]=normal.y;normals[j+2]=normal.z;
      if(uv){
        // 模型单位投影使窗框与大墙使用相同纹理尺度，位移与旋转均不导致游动。
        const nx=Math.abs(normal.x),ny=Math.abs(normal.y),nz=Math.abs(normal.z),k=(start+i)*2;
        const scale=finish==='glass'?.48:finish==='metal'?1.64:1.12;
        if(ny>=nx&&ny>=nz){uv[k]=position.x*scale;uv[k+1]=position.z*scale;}
        else{uv[k]=(nx>nz?position.z:position.x)*scale;uv[k+1]=position.y*scale;}
      }
      colors[j]=Math.round(255*color.r*(cc?cc.getX(i):1));colors[j+1]=Math.round(255*color.g*(cc?cc.getY(i):1));colors[j+2]=Math.round(255*color.b*(cc?cc.getZ(i):1));
    }
    const ix=geometry.index;if(ix){for(let i=0;i<ix.count;i++)indices[at++]=start+ix.getX(i);}
    else for(let i=0;i<p.count;i++)indices[at++]=start+i;
    start+=p.count;
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3));
  geometry.setAttribute('color',new THREE.BufferAttribute(colors,3,true));geometry.setIndex(new THREE.BufferAttribute(indices,1));
  if(uv)geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  geometry.computeBoundingSphere();
  const center=geometry.boundingSphere!.center,location:ProbeLocation=center.y<-3.33?'platform':center.y<-.34?'hall':center.z<-.75?'river':'street';
  const mesh=new THREE.Mesh(geometry,materialFor(glow,location));mesh.name=name;mesh.castShadow=glow<=0;mesh.receiveShadow=glow<=0;return mesh;
}

/** 以米为单位组织建筑构件，并为网页与导出器生成同一份模型。 */
export class ModelKit{
  readonly root=new THREE.Group();
  private active:Layer={node:this.root,batches:new Map()};
  private layers:Layer[]=[this.active];
  /** 创建可以在建模软件中单独选取的语义分组。 */
  group(label:string,fn:()=>void):void{
    const previous=this.active,node=new THREE.Group();node.name=label;previous.node.add(node);
    this.active={node,batches:new Map()};this.layers.push(this.active);
    try{fn();}finally{this.active=previous;}
  }
  /** 记录刚性变换；构建完毕后按材质合批。 */
  private place(geometry:THREE.BufferGeometry,x:number,y:number,z:number,sx:number,sy:number,sz:number,color:string,options:PartOptions={},quaternion?:THREE.Quaternion):void{
    if(sx<=0||sy<=0||sz<=0)return;
    const glow=Math.round(Math.min(3.5,Math.max(0,options.glow??0))*4)/4;
    const key=glow||FINISH_KEYS[options.finish??AUTO_FINISH.get(color)??'stone'];
    let batch=this.active.batches.get(key);if(!batch){batch=[];this.active.batches.set(key,batch);}
    const rotation=quaternion??new THREE.Quaternion().setFromEuler(new THREE.Euler(options.rx??0,options.ry??0,options.rz??0,'YXZ'));
    batch.push({geometry,color:colorOf(color),matrix:new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),rotation,new THREE.Vector3(sx,sy,sz))});
  }
  /** 放置有宽、高、深的箱形构件。 */
  box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,options?:PartOptions):void{this.place(BOX,x,y,z,w,h,d,color,options);}
  /** 放置圆柱、锥体或多边形塔冠。 */
  cylinder(x:number,y:number,z:number,top:number,bottom:number,h:number,color:string,sides=12,options?:PartOptions):void{
    const radius=Math.max(top,bottom);if(radius<=0)return;
    this.place(cylinderGeometry(top/radius,bottom/radius,sides),x,y,z,radius,h,radius,color,options);
  }
  /** 三个尺寸均为半径，可用于柔和轮廓和圆形饰件。 */
  sphere(x:number,y:number,z:number,sx:number,sy:number,sz:number,color:string,options?:PartOptions):void{this.place(BALL,x,y,z,sx,sy,sz,color,options);}
  /** 在两端点之间连接斜梁、栏杆、线缆与枝条。 */
  beam(a:Point3,b:Point3,r:number,color:string,sides=8,glow=0):void{
    const length=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]);if(length.lengthSq()<1e-10)return;
    const h=length.length(),q=new THREE.Quaternion().setFromUnitVectors(UP,length.normalize());
    this.place(cylinderGeometry(1,1,sides),(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,h,r,color,{glow},q);
  }
  /** 接纳雕花、屋顶与平面轮廓生成的定制几何。 */
  mesh(geometry:THREE.BufferGeometry,x:number,y:number,z:number,color:string,options?:PartOptions):void{this.place(geometry,x,y,z,1,1,1,color,options);}
  /** 按构件比例绘制牌匾与小字，纹理随离线版及 GLB 嵌入。 */
  sign(text:string,x:number,y:number,z:number,w:number,h:number,options:SignOptions):void{
    const key=[text,w/h,options.ink,options.paper,options.font,options.glow].join('|');
    let material=SIGNS.get(key);
    if(!material){
      const canvas=document.createElement('canvas');const ratio=w/h;
      canvas.width=Math.min(1024,Math.max(120,Math.round(200*ratio)));canvas.height=Math.max(80,Math.round(canvas.width/ratio));
      const ctx=canvas.getContext('2d')!;if(options.paper!=='transparent'){ctx.fillStyle=options.paper;ctx.fillRect(0,0,canvas.width,canvas.height);}
      let size=Math.round(canvas.height*.74);
      const family=options.font??'"Songti SC","Noto Serif CJK SC","SimSun",serif';
      const setFont=()=>{ctx.font=(/\d+px/.test(family)?family:'bold '+size+'px '+family);};setFont();
      const textWidth=ctx.measureText(text).width;if(textWidth>canvas.width*.91&&!/\d+px/.test(family)){size=Math.floor(size*canvas.width*.91/textWidth);setFont();}
      ctx.fillStyle=options.ink;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,canvas.width/2,canvas.height*.53,canvas.width*.94);
      const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
      material=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide,alphaTest:.15,color:new THREE.Color().setScalar(.92+(options.glow??0)*.42)});
      material.name=text;SIGNS.set(key,material);
    }
    const sign=new THREE.Mesh(new THREE.PlaneGeometry(w,h),material);sign.name=text;sign.position.set(x,y,z);sign.rotation.y=options.ry??0;this.active.node.add(sign);
  }
  /** 完成合批并释放记录，返回保有命名层级的三维对象。 */
  finish(name:string):THREE.Group{
    this.root.name=name;
    for(const layer of this.layers){for(const [glow,pieces] of layer.batches)layer.node.add(combine(pieces,layer.node.name+(glow>0?' 灯光':' 构件'),glow));layer.batches.clear();}
    return this.root;
  }
}
