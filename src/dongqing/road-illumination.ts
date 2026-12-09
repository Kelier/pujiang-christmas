import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {cameraWorldMatrix,int,positionWorld,texture,uniform,uniformArray,vec3,vec4,wgsl,wgslFn} from 'three/tsl';
import {planZ} from './geography';
import {TAXI_LAMP,TAXI_SIZE} from './taxi-body';

const POLE_X=[-18.65,-11.65,-3.65,4.75,13.05,20.85] as const;
const SURFACE=wgslHelpers();
let filmTexture:THREE.CanvasTexture|undefined;

/** 生成固定在路面的含水率、石料散射和微表面粗糙度；各尺度独立且可无缝平铺。 */
function asphaltFilm():THREE.CanvasTexture{
  if(filmTexture)return filmTexture;
  const width=384,height=192,canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const context=canvas.getContext('2d')!,image=context.createImageData(width,height),data=image.data;
  /** 整点噪声只依赖编号；采样和汽车位置无关。 */
  function grain(x:number,y:number,seed:number):number{
    let h=Math.imul(x+271,1597334677)^Math.imul(y+37,3812015801)^seed;
    h=Math.imul(h^(h>>>16),2246822519);return ((h^(h>>>13))>>>0)/4294967295;
  }
  /** 周期值噪声让干湿交界顺着既有的车辙自然破碎。 */
  function patch(u:number,v:number,sx:number,sy:number,seed:number):number{
    const x=u*sx,y=v*sy,ix=Math.floor(x),iy=Math.floor(y);
    let a=x-ix,b=y-iy;a=a*a*(3-2*a);b=b*b*(3-2*b);
    const sample=(i:number,j:number)=>grain((i%sx+sx)%sx,(j%sy+sy)%sy,seed);
    const top=THREE.MathUtils.lerp(sample(ix,iy),sample(ix+1,iy),a);
    const base=THREE.MathUtils.lerp(sample(ix,iy+1),sample(ix+1,iy+1),a);
    return THREE.MathUtils.lerp(top,base,b);
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const u=(x+.5)/width,v=(y+.5)/height,scatter=grain(x,y,18785);
    const warp=patch(u,v,9,8,303)-.5;
    const puddle=.55*patch(u,v,8,10,842)+.30*patch(u+warp*.045,v,23,31,976)+.15*patch(u,v+warp*.020,69,56,193);
    const wet=THREE.MathUtils.smoothstep(puddle,.30,.73);
    const fleck=.44*scatter+.34*patch(u,v+warp*.013,82,75,961)+.22*patch(u,v,37,55,2182);
    const at=(y*width+x)*4;
    data[at]=Math.round(255*wet);
    data[at+1]=Math.round(255*(.94-.24*wet-.095*fleck));
    data[at+2]=Math.round(255*fleck);data[at+3]=255;
  }
  context.putImageData(image,0,0);
  const map=new THREE.CanvasTexture(canvas);map.flipY=false;
  map.name='南京西路 · 沥青含水膜与石料';map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;
  map.anisotropy=4;map.needsUpdate=true;filmTexture=map;return map;
}

/** 半向量分布为湿膜的镜反射。源高度和观察方位共同决定路灯拖影与轮胎前的反射位置。 */
function wgslHelpers():string{
  return `
fn rWetGlint(l:vec3f,eye:vec3f,grain:vec3f,wet:f32)->f32 {
  let h:vec3f=normalize(l+eye+vec3f(0.0,0.0001,0.0));
  let heading:vec2f=normalize(eye.xz+vec2f(0.0003,-0.0007));
  let transverse:f32=dot(h.xz,vec2f(-heading.y,heading.x));
  let along:f32=dot(h.xz,heading);
  let rough:f32=0.063+(1.0-wet)*0.105+(1.0-grain.r)*0.054;
  let crossSlope:f32=transverse/rough;
  let longSlope:f32=along/(rough*1.9+0.064);
  let q:f32=crossSlope*crossSlope+longSlope*longSlope;
  let film:f32=0.44+grain.r*0.78;
  return film*(0.70+0.55*grain.b)/(1.0+q*(1.40+0.82*q));
}
fn rHeadPair(p:vec2f,eye:vec3f,grain:vec3f,pose:vec4f,wet:f32)->vec3f {
  let d:vec2f=p-pose.xy;
  if(dot(d,d)>45.0){return vec3f(0.0);}
  let right:vec2f=vec2f(pose.w,-pose.z);
  let lon:f32=dot(d,pose.zw);
  let across:f32=dot(d,right);
  var white:f32=0.0;
  var red:f32=0.0;
  for(var j:i32=0;j<2;j++){
    let side:f32=f32(j)*2.0-1.0;
    let lateral:f32=across-side*${(TAXI_LAMP.x*TAXI_SIZE.x).toFixed(5)};
    let ahead:f32=lon-${(TAXI_LAMP.z*TAXI_SIZE.z).toFixed(5)};
    if(ahead>-0.055){
      let z:f32=max(0.0,ahead);
      let x:f32=lateral-side*z*0.025;
      let core:f32=x/(0.098+0.170*z);
      let skirt:f32=x/(0.187+0.321*z);
      let beam:f32=(0.62*exp(-core*core)+0.38*exp(-skirt*skirt))*
        smoothstep(-0.045,0.43,z)*(1.0-smoothstep(3.85,6.40,z))/(0.68+0.48*z+0.24*z*z);
      let source:vec2f=-pose.zw*ahead-right*lateral;
      let incident:vec3f=normalize(vec3f(source.x,0.395,source.y));
      let mirror:f32=rWetGlint(incident,eye,grain,wet);
      white+=beam*((0.065+0.063*wet)*(0.60+0.66*grain.b)+wet*(0.11+0.76*mirror));
    }
    let behind:f32=-lon-${(-TAXI_LAMP.rear*TAXI_SIZE.z).toFixed(5)};
    if(behind>-0.035 && behind<2.7){
      let z:f32=max(0.0,behind);
      let width:f32=0.089+0.20*z;
      let spot:f32=exp(-lateral*lateral/(width*width))*smoothstep(-0.03,0.22,z)*exp(-1.70*z);
      let source:vec2f=pose.zw*behind-right*lateral;
      let incident:vec3f=normalize(vec3f(source.x,0.385,source.y));
      red+=spot*(0.056+wet*(0.12+0.76*rWetGlint(incident,eye,grain,wet)));
    }
  }
  return white*vec3f(1.0,0.875,0.685)+red*vec3f(1.0,0.062,0.021);
}
fn rLantern(p:vec2f,eye:vec3f,grain:vec3f,x:f32,poleZ:f32,wet:f32)->vec3f {
  let d:vec2f=vec2f(x,poleZ)-p;
  let planar:f32=dot(d,d);
  if(planar>79.0){return vec3f(0.0);}
  let delta:vec3f=vec3f(d.x,2.55,d.y);
  let inv:f32=inverseSqrt(dot(delta,delta));
  let incident:vec3f=delta*inv;
  let diffuse:f32=0.090*incident.y*inv*inv*(0.60+0.55*grain.b);
  let gloss:f32=rWetGlint(incident,eye,grain,wet);
  let sheen:f32=wet*gloss*incident.y*(0.076+0.112*wet)/(1.0+0.043*planar);
  return vec3f(1.0,0.623,0.315)*(diffuse+sheen)*(1.0-smoothstep(45.0,79.0,planar));
}`;
}

const GLSL_TYPES:Record<string,string>={vec2f:'vec2',vec3f:'vec3',vec4f:'vec4',f32:'float',i32:'int'};
/** 两个图形后端使用相同的灯具和介质表达式，只转换声明语法。 */
function asGlsl(source:string):string{
  return source.replace(/fn (\w+)\(([^)]*)\)->(\w+)/g,(_m,name:string,params:string,result:string)=>
    GLSL_TYPES[result]+' '+name+'('+params.split(',').map(param=>{
      const [id,type]=param.split(':');return GLSL_TYPES[type]+' '+id;
    }).join(',')+')')
    .replace(/\b(?:let|var) (\w+):(\w+)=/g,(_m,name:string,type:string)=>GLSL_TYPES[type]+' '+name+'=')
    .replace(/\b(vec2f|vec3f|vec4f|f32|i32)\b/g,type=>GLSL_TYPES[type])
    .replaceAll('inverseSqrt','inversesqrt');
}

const FIELD=`
  let wet:f32=conditions.y;
  let eye:vec3f=normalize(vec3f(orientation.x,max(0.032,orientation.y),orientation.z));
  var light:vec3f=vec3f(0.0);
  for(var i:i32=0;i<6;i++){
    light+=rHeadPair(p,eye,grain,poses[i],wet);
    light+=rLantern(p,eye,grain,poles[i],curb.x,wet);
  }
  let distance:f32=min(min(p.x-curb.y,curb.z-p.x),min(p.y-edge.x,edge.y-p.y));
  let feather:f32=smoothstep(0.0,0.055,distance);
  return light*conditions.x*feather;`;
const GPU_FIELD=wgslFn(`
fn roadLightField(p:vec2f,orientation:vec3f,grain:vec3f,conditions:vec2f,curb:vec3f,edge:vec2f,
  a:vec4f,b:vec4f,c:vec4f,d:vec4f,e:vec4f,f:vec4f)->vec3f{
  let poses=array<vec4f,6>(a,b,c,d,e,f);
  let poles=array<f32,6>(${POLE_X.map(v=>v.toFixed(2)).join(',')});
  ${FIELD}
}`,[wgsl(SURFACE)]);

/** 在真实路面网格上做一次加色绘制，车转向时只更新灯源姿态。 */
export function createRoadLighting(road:THREE.Mesh,cars:THREE.Group,gpu:boolean){
  road.updateWorldMatrix(true,false);road.geometry.computeBoundingBox();
  const bounds=road.geometry.boundingBox!.clone().applyMatrix4(road.matrixWorld);
  const positions=Array.from({length:6},()=>new THREE.Vector4()),conditions=new THREE.Vector2(1,.34);
  const curb=new THREE.Vector3(planZ(0,8.64),bounds.min.x,bounds.max.x),edge=new THREE.Vector2(bounds.min.z,bounds.max.z);
  const film=asphaltFilm(),previous=road.material as THREE.MeshStandardMaterial;
  const surface=new THREE.MeshPhysicalMaterial({map:previous.map,roughnessMap:film,roughness:.95,metalness:.024,
    clearcoat:.28,clearcoatRoughness:.28,ior:1.42,envMapIntensity:.87});
  surface.color.copy(previous.color);surface.name='旧沥青 · 颗粒与透明水膜';road.material=surface;
  let material:THREE.Material;
  if(gpu){
    const m=new MeshBasicNodeMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,fog:false});
    const pose=uniformArray(positions,'vec4');
    m.fragmentNode=vec4(vec3(GPU_FIELD(positionWorld.xz,vec4(cameraWorldMatrix.element(int(2))).xyz,
      texture(film,positionWorld.xz.mul(.217)).rgb,uniform(conditions),uniform(curb),uniform(edge),
      pose.element(int(0)),pose.element(int(1)),pose.element(int(2)),pose.element(int(3)),pose.element(int(4)),pose.element(int(5)))),1);
    material=m;
  }else{
    material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,fog:false,
      uniforms:{poses:{value:positions},conditions:{value:conditions},curb:{value:curb},edge:{value:edge},film:{value:film}},
      vertexShader:`varying vec2 surfaceCoord;varying vec3 surfaceEye;
      void main(){vec4 p=modelMatrix*vec4(position,1.);surfaceCoord=p.xz;
        surfaceEye=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);gl_Position=projectionMatrix*viewMatrix*p;}`,
      fragmentShader:`uniform vec4 poses[6];uniform vec2 conditions,edge;uniform vec3 curb;uniform sampler2D film;
      varying vec2 surfaceCoord;varying vec3 surfaceEye;
      const float poles[6]=float[6](${POLE_X.map(v=>v.toFixed(2)).join(',')});
      ${asGlsl(SURFACE)}
      vec3 illumination(vec2 p,vec3 orientation,vec3 grain){${asGlsl(FIELD)}}
      void main(){gl_FragColor=vec4(illumination(surfaceCoord,surfaceEye,texture2D(film,surfaceCoord*.217).rgb),1.);}`});
  }
  // HDR 画布中的 alpha 是场景覆盖率；路面光只相加辐射颜色，须保留目标覆盖率。
  material.blending=THREE.CustomBlending;material.blendSrc=THREE.OneFactor;material.blendDst=THREE.OneFactor;
  material.blendSrcAlpha=THREE.ZeroFactor;material.blendDstAlpha=THREE.OneFactor;
  const mesh=new THREE.Mesh(road.geometry,material);mesh.name='路面照明 · 近光、示宽灯与湿膜反射';
  let scene:THREE.Object3D=road;while(scene.parent)scene=scene.parent;
  mesh.matrix.copy(road.matrixWorld);mesh.matrix.elements[13]+=.009;
  mesh.matrixAutoUpdate=false;mesh.renderOrder=1;scene.add(mesh);
  const point=new THREE.Vector3(),q=new THREE.Quaternion(),direction=new THREE.Vector3();
  /** 昼夜改变灯具亮度，路面在无雨时保留直接漫射；湿度只增强清漆与镜反射。 */
  function update(night:boolean,wetness=1,practical=1):void{
    const wet=THREE.MathUtils.clamp(wetness,0,1);conditions.set((night?1:.36)*practical,wet);
    surface.roughness=.99-.25*wet;surface.clearcoat=.075+.78*wet;surface.clearcoatRoughness=.39-.22*wet;
    for(let i=0;i<positions.length;i++){
      const car=cars.children[i];if(!car){positions[i].set(-200,-200,0,1);continue;}
      car.getWorldPosition(point);car.getWorldQuaternion(q);direction.set(0,0,1).applyQuaternion(q);
      positions[i].set(point.x,point.z,direction.x,direction.z);
    }
  }
  return {update};
}
