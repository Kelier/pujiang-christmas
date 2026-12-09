import * as THREE from 'three';
import {positionWorld,normalWorld,texture3D,smoothstep,vec3,vec4,materialEmissive,diffuseColor,uniform} from 'three/tsl';
import type {MeshPhysicalNodeMaterial} from 'three/webgpu';
import {CITY_LAMPS} from './city-light-sources';
import {planZ} from './geography';

interface Fixture {x:number;y:number;z:number;power:number;radius:number;color:THREE.Color;}
const X_COUNT=110,Y_COUNT=7,Z_COUNT=84,MIN_X=-22,MIN_Z=-16.8,STEP=.4;
const BUFFERS=new Map<boolean,THREE.Data3DTexture>();
const DAYLIGHT={value:1};
const LIGHT_GAIN=uniform(1);

/** 移动人物共享街灯的开灯比例，暮色下保留较弱的店面与灯串受光。 */
export function setPedestrianNight(night:boolean,practical=1):void{
  LIGHT_GAIN.value=DAYLIGHT.value=(night?1:.53)*practical;
}

/** 在实际的灯泡和灯罩处布样。原生静态批次已有的店面灯在此补给移动角色。 */
function fixtures(native:boolean):Fixture[]{
  const sources:Fixture[]=[];
  /** 灯位从弯折前的街道坐标换到人物行走的世界坐标。 */
  function lamp(x:number,y:number,z:number,power:number,radius:number,tint:number):void{
    sources.push({x,y,z:planZ(x,z),power,radius,color:new THREE.Color(tint)});
  }
  for(let i=0;i<9;i++){
    const x=-19.6+4.88*i;
    lamp(x+.27,2.19,-12.34,4.8,4.5,0xffd0a2);
    if(i===8)break;
    for(let j=1;j<20;j+=2){
      const t=j/20;
      lamp(x+4.88*t,2.32-1.24*t*(1-t)-.042,-12.34,.27,2.8,0xffe5bf);
    }
  }
  const poles=[-19,-12,-4,4.4,12.7,20.5];
  for(const [i,x] of poles.entries()){
    lamp(x+.35,2.62,8.64,5.3,5.1,0xffd0a3);
    if(i+1===poles.length)break;
    for(let j=2;j<=26;j+=2){
      const t=j/26;
      lamp(THREE.MathUtils.lerp(x,poles[i+1],t),2.55-1.28*t*(1-t)-.055,8.56,.20,2.9,0xffe1af);
    }
  }
  // WebGL 已按真实点光实时计算店面照度，原生后端的同批灯仅作用于烘焙层。
  if(native)for(const [x,y,z,tint,power,radius] of CITY_LAMPS){
    if(y>0&&y<4.0)lamp(x,y,z,power,radius,tint);
  }
  return sources;
}

/** 按 R/G/B 分别存入入射方向的一阶系数，三线性插值覆盖走动、身高和抬手。 */
function lightField(native:boolean):THREE.Data3DTexture{
  const cached=BUFFERS.get(native);if(cached)return cached;
  const values=Array.from({length:3},()=>new Float32Array(X_COUNT*Y_COUNT*Z_COUNT*4));
  for(const source of fixtures(native)){
    const {x,y,z,power,radius,color}=source;
    const loX=Math.max(0,Math.floor((x-radius-MIN_X)/STEP)),hiX=Math.min(X_COUNT-1,Math.ceil((x+radius-MIN_X)/STEP));
    const loZ=Math.max(0,Math.floor((z-radius-MIN_Z)/STEP)),hiZ=Math.min(Z_COUNT-1,Math.ceil((z+radius-MIN_Z)/STEP));
    for(let iz=loZ;iz<=hiZ;iz++)for(let iy=0;iy<Y_COUNT;iy++)for(let ix=loX;ix<=hiX;ix++){
      const dx=x-(MIN_X+(ix+.5)*STEP),dy=y-(iy+.5)*STEP,dz=z-(MIN_Z+(iz+.5)*STEP);
      const d2=dx*dx+dy*dy+dz*dz,r2=d2/(radius*radius);
      if(r2>=1)continue;
      // 有面积的灯罩形成宽高光；漫反射远离灯体按距离平方衰减，低端保留少量石面反照。
      const flux=power*(1-r2*r2)**2/(Math.PI*(d2+.38)),invDistance=1/Math.sqrt(d2+.12);
      const adr=((iz*Y_COUNT+iy)*X_COUNT+ix)*4;
      for(let c=0;c<3;c++){
        const value=flux*(c===0?color.r:c===1?color.g:color.b),dst=values[c];
        dst[adr]+=.63*value*dx*invDistance;dst[adr+1]+=.63*value*dy*invDistance;
        dst[adr+2]+=.63*value*dz*invDistance;dst[adr+3]+=.36*value;
      }
    }
  }
  // 三通道沿较短的 Y 轴分页，一张纹理只占一个片元采样槽。
  const packed=new Uint16Array(X_COUNT*Y_COUNT*Z_COUNT*4*3);
  const sliceSize=X_COUNT*Y_COUNT*4;
  for(let iz=0;iz<Z_COUNT;iz++)for(let channel=0;channel<3;channel++){
    const input=values[channel],base=iz*sliceSize,out=(iz*3+channel)*sliceSize;
    for(let i=0;i<sliceSize;i++)packed[out+i]=THREE.DataUtils.toHalfFloat(input[base+i]);
  }
  const result=new THREE.Data3DTexture(packed,X_COUNT,Y_COUNT*3,Z_COUNT);
  result.name='滨江灯具方向照度';result.type=THREE.HalfFloatType;result.format=THREE.RGBAFormat;
  result.minFilter=result.magFilter=THREE.LinearFilter;result.generateMipmaps=false;result.needsUpdate=true;
  BUFFERS.set(native,result);return result;
}

/** 将沿岸灯柱作为标准点光源写入模型，离线查看器也可重现灯区。 */
export function pedestrianModelLights():THREE.Group{
  const group=new THREE.Group();group.name='滨江步道灯';
  for(const fixture of fixtures(false)){
    if(fixture.power<1)continue;
    const light=new THREE.PointLight(fixture.color,fixture.power,fixture.radius,2);
    light.name='滨江灯柱 '+(group.children.length+1);
    light.position.set(fixture.x,fixture.y,fixture.z);light.layers.set(30);group.add(light);
  }
  return group;
}

/** GPU 在真实姿态的世界法线上求取照度，仅把经过衣服或皮肤底色调制的漫反射合成到主色。 */
export function lightGpuPedestrian(material:MeshPhysicalNodeMaterial):void{
  const map=lightField(true),p=positionWorld;
  const coords=p.sub(vec3(MIN_X,0,MIN_Z)).div(vec3(X_COUNT*STEP,Y_COUNT*STEP,Z_COUNT*STEP));
  const n=vec4(normalWorld,1);
  // 每个分区钳制在端层中心，三线性过滤不会串入相邻色通道。
  const y=coords.y.clamp(.5/Y_COUNT,1-.5/Y_COUNT);
  /** 采样单个色通道的方向照度。 */
  const channel=(index:number)=>vec4(texture3D(map,vec3(coords.x,y.add(index).div(3),coords.z))).dot(n);
  const irradiance=vec3(channel(0),channel(1),channel(2)).max(0);
  const heightMask=smoothstep(-.12,.12,p.y).mul(smoothstep(2.55,3.1,p.y).oneMinus());
  material.emissiveNode=vec3(materialEmissive).add(irradiance.mul(diffuseColor.rgb).mul(heightMask).mul(LIGHT_GAIN));
}

/** WebGL 对活动人群叠加同一灯串照度；沿用原有步态、受光层和阴影代码。 */
export function lightGlPedestrian(material:THREE.MeshStandardMaterial):void{
  const map=lightField(false),previous=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+'-festoon-irradiance';
  material.onBeforeCompile=function(shader,renderer){
    previous.call(this,shader,renderer);
    // 金属度和粗糙度来自同一张打包贴图，复用采样槽以兼容 16 槽的移动 GPU。
    if(material.metalnessMap&&material.metalnessMap===material.roughnessMap){
      const metalness=THREE.ShaderChunk.metalnessmap_fragment.replace(/\bmetalnessMap\b/g,'roughnessMap');
      shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',metalness);
    }
    shader.uniforms.streetPractical={value:map};shader.uniforms.streetPracticalGain=DAYLIGHT;
    shader.fragmentShader=`uniform highp sampler3D streetPractical;
uniform float streetPracticalGain;
`+shader.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
    vec3 streetPoint=cameraPosition+vec3(dot(viewMatrix[0].xyz,geometryPosition),dot(viewMatrix[1].xyz,geometryPosition),dot(viewMatrix[2].xyz,geometryPosition));
    vec3 streetUV=(streetPoint-vec3(${MIN_X.toFixed(1)},0.,${MIN_Z}))/vec3(${(X_COUNT*STEP).toFixed(1)},${(Y_COUNT*STEP).toFixed(1)},${(Z_COUNT*STEP).toFixed(1)});
    vec4 streetN=vec4(inverseTransformDirection(normal,viewMatrix),1.);
    streetUV.y=clamp(streetUV.y,${.5/Y_COUNT},${1-.5/Y_COUNT})/3.;
    vec3 row=vec3(0.,1./3.,0.);
    vec3 lux=max(vec3(0.),vec3(dot(texture(streetPractical,streetUV),streetN),dot(texture(streetPractical,streetUV+row),streetN),dot(texture(streetPractical,streetUV+2.*row),streetN)));
    reflectedLight.directDiffuse+=lux*diffuseColor.rgb*streetPracticalGain*smoothstep(-.12,.12,streetPoint.y)*(1.-smoothstep(2.55,3.1,streetPoint.y));`);
  };
}
