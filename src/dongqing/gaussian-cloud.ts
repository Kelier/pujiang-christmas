import {cloudDepth,type Direction} from './cloud-depth';
import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {exp,instanceIndex,ivec2,positionGeometry,smoothstep,textureLoad,uint,uniform,uv,varying,vec4,viewportSize,wgslFn} from 'three/tsl';

const HEADER_SIZE=24;
const RECORD_SIZE=16;
declare const CLOUD_WORKER_SOURCE:string;
const TEXTURE_WIDTH=1024;
const SORT_COSINE=Math.cos(Math.PI/180);

/*
 * 先用相机投影的雅可比将沿表面切线、副切线、法线的三个标准差投影到屏幕；
 * 对 2×2 协方差作 Cholesky 分解，可得到非轴对齐的椭圆以及同处的条件深度。
 * 两种后端共用运算主体，只有标量、向量、局部变量的语法不同。
 */
const PROJECT_BODY=`
  let lo:vec3f=vec3f(f32(rec.x & 65535u),f32(rec.x >> 16u),f32(rec.y & 65535u));
  let center:vec3f=(lo-65536.0*step(vec3f(32768.0),lo))*units.x;
  let clip:vec4f=mvp*vec4f(center,1.0);
  let sig:vec2f=vec2f(f32(rec.z&65535u),f32(rec.z >> 16u))*units.y;
  let radius:f32=3.0*max(0.0015,max(sig.x,sig.y));
  let lim:vec2f=vec2f(clip.w)+radius*extent+2.0*max(clip.w,0.0)/pixels;
  if(clip.w<=0.0001 || abs(clip.x)>lim.x || abs(clip.y)>lim.y){return vec4f(2.0,2.0,2.0,1.0);}
  let oct:vec2f=vec2f(f32((rec.y >> 16u)&255u),f32(rec.y >> 24u));
  let xy:vec2f=(oct-256.0*step(vec2f(128.0),oct))/127.0;
  let nz:f32=1.0-abs(xy.x)-abs(xy.y);
  let n:vec3f=normalize(vec3f(xy-sign(xy)*max(-nz,0.0),nz));
  var up:vec3f=vec3f(0.0,1.0,0.0);
  if(abs(n.y)>0.92){up=vec3f(1.0,0.0,0.0);}
  let t:vec3f=normalize(cross(up,n));
  let axisT:vec4f=mvp*vec4f(t*sig.x,0.0);
  let axisB:vec4f=mvp*vec4f(cross(n,t)*sig.y,0.0);
  let axisN:vec4f=mvp*vec4f(n*max(0.0015,min(sig.x,sig.y)*0.15),0.0);
  let w:f32=max(clip.w,0.0001);
  let ndc:vec3f=clip.xyz/w;
  let persp:vec3f=vec3f(axisT.w,axisB.w,axisN.w);
  let jx:vec3f=(vec3f(axisT.x,axisB.x,axisN.x)-ndc.x*persp)*(0.5*pixels.x/w);
  let jy:vec3f=(vec3f(axisT.y,axisB.y,axisN.y)-ndc.y*persp)*(0.5*pixels.y/w);
  let jz:vec3f=(vec3f(axisT.z,axisB.z,axisN.z)-ndc.z*persp)/w;
  let xx:f32=dot(jx,jx)+0.085;
  let l00:f32=sqrt(xx);
  let l10:f32=dot(jx,jy)/l00;
  let l11:f32=sqrt(max(0.085,dot(jy,jy)+0.085-l10*l10));
  let z0:f32=dot(jz,jx)/l00;
  let z1:f32=(dot(jz,jy)-l10*z0)/l11;
  let delta:vec2f=vec2f(l00*p.x,l10*p.x+l11*p.y)*2.0/pixels;
  return clip+vec4f(delta,dot(vec2f(z0,z1),p),0.0)*w;
`;
const COLOR_BODY=`
  let rgb:vec3f=vec3f(f32(word&255u),f32((word >> 8u)&255u),f32((word >> 16u)&255u))/255.0;
  let linear:vec3f=mix(rgb/12.92,pow((rgb+0.055)/1.055,vec3f(2.4)),step(vec3f(0.04045),rgb));
  return vec4f(linear,f32(word >> 24u)/255.0);
`;
const PROJECT=wgslFn(`fn projectGaussian(rec:vec4u,p:vec2f,mvp:mat4x4f,pixels:vec2f,units:vec2f,extent:vec2f)->vec4f{${PROJECT_BODY}}`);
const COLOR=wgslFn(`fn gaussianColor(word:u32)->vec4f{${COLOR_BODY}}`);
const GLSL_TYPES:Record<string,string>={vec4f:'vec4',vec3f:'vec3',vec2f:'vec2',f32:'float'};

/** 将无副作用的公共数学表达式展开为 GLSL ES 3.0 的局部变量语法。 */
function glsl(body:string):string{
  return body.replace(/\b(?:let|var) (\w+):(\w+)=/g,(_match,name:string,type:string)=>GLSL_TYPES[type]+' '+name+'=')
    .replace(/\b(vec4f|vec3f|vec2f|f32)\b/g,t=>GLSL_TYPES[t]);
}

/** 按原始相机矩阵一次投影一个实例；颜色在顶点阶段解码，片元只计算高斯核。 */
function gpuMaterial(data:THREE.DataTexture,orderMap:THREE.DataTexture,mvp:THREE.Matrix4,units:THREE.Vector2,extent:THREE.Vector2,width:number):THREE.Material{
  const mat=new MeshBasicNodeMaterial({transparent:true,depthWrite:false,depthTest:true,toneMapped:false,fog:false});
  const instance=uint(instanceIndex),dim=uint(width);
  const id=uint(textureLoad(orderMap,ivec2(instance.mod(dim),instance.div(dim))).r);
  const record=textureLoad(data,ivec2(id.mod(uint(width)),id.div(uint(width)))).toVar('gaussianRecord');
  mat.vertexNode=vec4(PROJECT({rec:record,p:positionGeometry.xy.mul(3),mvp:uniform(mvp),pixels:viewportSize,units:uniform(units),extent:uniform(extent)}));
  const rgba=varying(vec4(COLOR({word:record.w})),'gaussianLinear');
  const d=uv().mul(2).sub(1).mul(3),r2=d.dot(d);
  mat.colorNode=rgba.rgb;
  mat.opacityNode=rgba.a.mul(exp(r2.mul(-.5))).mul(smoothstep(6.9,9,r2).oneMinus());
  mat.alphaTest=.0005;return mat;
}

/** WebGL2 直接以整型纹素读 16 字节记录，和原生 GPU 保持相同的输出颜色及透明度。 */
function glMaterial(data:THREE.DataTexture,orderMap:THREE.DataTexture,mvp:THREE.Matrix4,pixels:THREE.Vector2,units:THREE.Vector2,extent:THREE.Vector2,width:number):THREE.Material{
  return new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,transparent:true,depthWrite:false,depthTest:true,toneMapped:false,fog:false,
    uniforms:{records:{value:data},depthOrder:{value:orderMap},mvp:{value:mvp},pixels:{value:pixels},units:{value:units},extent:{value:extent}},
    vertexShader:`
      uniform highp usampler2D records,depthOrder;uniform mat4 mvp;uniform vec2 pixels,units,extent;
      out vec2 localGaussian;out vec4 linearTint;
      vec4 projectGaussian(uvec4 rec,vec2 p){${glsl(PROJECT_BODY)}}
      vec4 gaussianColor(uint word){${glsl(COLOR_BODY)}}
      void main(){int id=int(texelFetch(depthOrder,ivec2(gl_InstanceID%${width},gl_InstanceID/${width}),0).r);uvec4 rec=texelFetch(records,ivec2(id%${width},id/${width}),0);
        localGaussian=position.xy*3.0;linearTint=gaussianColor(rec.w);gl_Position=projectGaussian(rec,localGaussian);}
    `,fragmentShader:`
      in vec2 localGaussian;in vec4 linearTint;layout(location=0) out vec4 outputColor;
      #define gl_FragColor outputColor
      void main(){float r2=dot(localGaussian,localGaussian);
        float alpha=linearTint.a*exp(-0.5*r2)*(1.0-smoothstep(6.9,9.0,r2));if(alpha<0.0005)discard;
        outputColor=vec4(linearTint.rgb,alpha);
        #include <colorspace_fragment>
      }
    `});
}

interface PackedCloud {count:number;units:THREE.Vector2;records:Uint32Array;coordinates:Int16Array;}

/** 检查魔数、版本、量化尺度及文件边界，避免半截载荷创建错误的纹理。 */
function parseCloud(bytes:ArrayBuffer):PackedCloud{
  if(bytes.byteLength<HEADER_SIZE)throw Error('高斯数据头不完整');
  const head=new DataView(bytes,0,HEADER_SIZE);
  if(head.getUint32(0,false)!==0x53484753||head.getUint32(4,true)!==1||head.getUint32(12,true)!==RECORD_SIZE)throw Error('不支持的高斯数据格式');
  const count=head.getUint32(8,true),units=new THREE.Vector2(head.getFloat32(16,true),head.getFloat32(20,true));
  if(!count||count>0xffffff||count*RECORD_SIZE!==bytes.byteLength-HEADER_SIZE)throw Error('高斯记录数量与载荷长度不符');
  if(!Number.isFinite(units.x)||!Number.isFinite(units.y)||units.x<=0||units.y<=0)throw Error('高斯数据量化尺度无效');
  return {count,units,records:new Uint32Array(bytes,HEADER_SIZE,count*4),coordinates:new Int16Array(bytes,HEADER_SIZE,count*8)};
}

/** 使用相机空间 Z 的计数排序；只在观察方向转动时重传索引，位置、色彩和协方差常驻 GPU。 */
function depthSorter(coords:Int16Array,count:number,order:Uint32Array,notify:()=>void){
  const xyz=new Int16Array(count*3),bounds=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
  for(let i=0;i<count;i++)for(let k=0;k<3;k++){
    const value=coords[i*8+k];xyz[i*3+k]=value;
    bounds[k]=Math.min(bounds[k],value);bounds[k+3]=Math.max(bounds[k+3],value);
  }
  const fallback=cloudDepth(xyz,bounds),last=new THREE.Vector3(),direction=new THREE.Vector3();
  let worker:Worker|undefined,first=true,busy=false,updated=false;
  let spare=new Uint32Array(order.length);
  const url=URL.createObjectURL(new Blob([CLOUD_WORKER_SOURCE],{type:'application/javascript'}));
  try{
    worker=new Worker(url);worker.postMessage({xyz,bounds});
    worker.onmessage=(event:MessageEvent<Uint32Array<ArrayBuffer>>)=>{
      spare=event.data;order.set(spare);busy=false;updated=true;notify();
    };
    worker.onerror=()=>{worker?.terminate();worker=undefined;busy=false;last.set(0,0,0);notify();};
  }catch{worker?.terminate();worker=undefined;}
  finally{URL.revokeObjectURL(url);}
  /** 首帧同步得到完整排序。后续旋转在上一次结果显示期间处理最新视角。 */
  function sort(view:THREE.Matrix4):boolean{
    const e=view.elements;direction.set(e[2],e[6],e[10]).normalize();
    const upload=updated;updated=false;
    if(busy||direction.dot(last)>=SORT_COSINE)return upload;
    last.copy(direction);
    const axis=direction.toArray() as Direction;
    if(first||!worker){fallback(axis,order);first=false;return true;}
    busy=true;worker.postMessage({direction:axis,order:spare},[spare.buffer]);return upload;
  }
  return {sort,dispose:()=>worker?.terminate(),bounds:new THREE.Box3(new THREE.Vector3().fromArray(bounds),new THREE.Vector3().fromArray(bounds,3))};
}

/** 从完整 SHGS 记录实例化世界空间椭圆；与同一渲染目标的其他不透明物体共用深度。 */
export function makeGaussianCloud(bytes:ArrayBuffer,gpu:boolean,redraw:()=>void):THREE.Group{
  const {count,units,records,coordinates}=parseCloud(bytes);
  const width=Math.min(TEXTURE_WIDTH,count),height=Math.ceil(count/width);
  const pixels=width*height===count?records:new Uint32Array(width*height*4);
  if(pixels!==records)pixels.set(records);
  const data=new THREE.DataTexture(pixels,width,height,THREE.RGBAIntegerFormat,THREE.UnsignedIntType);
  data.name='高斯量化属性 · RGBA32UI';data.needsUpdate=true;
  const order=new Uint32Array(width*height),sorter=depthSorter(coordinates,count,order,redraw);
  // 排序索引是顶点纹理。即使旧 WebGLRenderer 在 onBeforeRender 之前已上传几何，这一帧也能拿到正确次序。
  const orderMap=new THREE.DataTexture(order,width,height,THREE.RedIntegerFormat,THREE.UnsignedIntType);
  orderMap.name='当帧远近顺序 · R32UI';orderMap.needsUpdate=true;
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setIndex([0,1,2,0,2,3]);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));
  geometry.instanceCount=count;
  geometry.boundingBox=sorter.bounds;geometry.boundingBox.min.multiplyScalar(units.x);geometry.boundingBox.max.multiplyScalar(units.x);
  geometry.boundingSphere=geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
  const mvp=new THREE.Matrix4(),view=new THREE.Matrix4(),size=new THREE.Vector2(1,1),viewport=new THREE.Vector4();
  const extent=new THREE.Vector2();
  const mat=gpu?gpuMaterial(data,orderMap,mvp,units,extent,width):glMaterial(data,orderMap,mvp,size,units,extent,width);mat.name='各向异性 3D 高斯 · 深度排序';
  const mesh=new THREE.Mesh(geometry,mat);mesh.name='共享四边形 · 全量高斯实例';mesh.frustumCulled=false;
  mesh.onBeforeRender=(renderer,_scene,camera)=>{
    view.multiplyMatrices(camera.matrixWorldInverse,mesh.matrixWorld);mvp.multiplyMatrices(camera.projectionMatrix,view);
    // 每个轴取裁剪面法向长度的上界。连同三个标准差与一像素滤波外延，近景可安全跳过离屏椭圆的协方差计算。
    const e=mvp.elements,w=Math.hypot(e[3],e[7],e[11]);
    extent.set(Math.hypot(e[0],e[4],e[8])+w,Math.hypot(e[1],e[5],e[9])+w);
    if(!gpu){renderer.getCurrentViewport(viewport);size.set(viewport.z,viewport.w);}
    if(sorter.sort(view))orderMap.needsUpdate=true;
  };
  mat.addEventListener('dispose',()=>{sorter.dispose();data.dispose();orderMap.dispose();});
  const root=new THREE.Group();root.name='上海 · 三维高斯点云';root.userData.splatCount=count;root.add(mesh);return root;
}
