import {Vector4,MathUtils} from 'three';
import {ferryPose,type FerryPose} from './huangpu-ferry';
import {planZ} from './geography';

const AGES=[0,.48,1.07,1.82,2.73,3.85,5.25] as const;
const STERN=1.76;

/** 以当前演出时间直接重建五秒内的桨后流。拖动时间或回到第零帧也能得到相同轨迹。 */
export function createFerryWake(){
  const bounds=new Vector4(),hull=new Vector4(),knots=AGES.map(()=>new Vector4());
  const state:FerryPose={x:0,z:0,heading:0,way:1,speed:0};
  let previous=NaN;
  /** 在真实、已弯折的水面记录排水船首和发泡的双桨位置，以包围盒跳过远处水面。 */
  function update(time:number):void{
    const t=MathUtils.euclideanModulo(time,48);
    if(t===previous)return;
    previous=t;bounds.set(1e3,1e3,-1e3,-1e3);
    for(let i=0;i<AGES.length;i++){
      const age=AGES[i];ferryPose(t-age,state);
      const dx=Math.cos(state.heading)*state.way,dz=-Math.sin(state.heading)*state.way;
      const centreZ=planZ(state.x,state.z),speed=MathUtils.smoothstep(state.speed,.035,1.70);
      // 离开螺旋桨的水受反冲沿旧航向推进，另有小幅顺江漂移；船转弯后不会带着旧浪旋转。
      const jet=STERN+.24*state.speed*age/(1+.46*age);
      const x=state.x-dx*jet+.046*age,z=centreZ-dz*jet;
      knots[i].set(x,z,speed,age);
      if(i===0){
        hull.set(state.x,centreZ,dx,dz);
        if(speed>.0001)bounds.set(state.x-3.15,centreZ-3.15,state.x+3.15,centreZ+3.15);
      }
      const pad=1.01+.265*age;
      if(speed>.0001){
        bounds.x=Math.min(bounds.x,x-pad);bounds.y=Math.min(bounds.y,z-pad);
        bounds.z=Math.max(bounds.z,x+pad);bounds.w=Math.max(bounds.w,z+pad);
      }
    }
  }
  update(0);return {bounds,hull,knots,update};
}

const PARAMS='p:vec2f,bounds:vec4f,hull:vec4f,phase:f32,a:vec4f,b:vec4f,c:vec4f,d:vec4f,e:vec4f,f:vec4f,g:vec4f';
const HELPERS=`
fn ferryWakeHash(v:vec2f)->f32{
  var q:vec3f=fract(vec3f(v.x,v.y,v.x)*0.1031);
  q+=vec3f(dot(q,q.yzx+vec3f(33.33)));
  return fract((q.x+q.y)*q.z);
}
fn ferryWakeNoise(v:vec2f)->f32{
  let cell:vec2f=floor(v);
  let f:vec2f=fract(v);
  let w:vec2f=f*f*(3.0-2.0*f);
  return mix(mix(ferryWakeHash(cell),ferryWakeHash(cell+vec2f(1.0,0.0)),w.x),
    mix(ferryWakeHash(cell+vec2f(0.0,1.0)),ferryWakeHash(cell+vec2f(1.0)),w.x),w.y);
}`;
const FIELD=`
  if(p.x<bounds.x || p.y<bounds.y || p.x>bounds.z || p.y>bounds.w){return vec3f(0.0);}
  let rel:vec2f=p-hull.xy;
  let perpendicular:vec2f=vec2f(-hull.w,hull.z);
  let fore:f32=dot(rel,hull.zw);
  let lateral:f32=dot(rel,perpendicular);
  let bowDistance:f32=1.91-fore;
  let bankZ:f32=p.y-1.10*sin(.132*p.x+.21);
  let riverMask:f32=smoothstep(.30,.62,min(bankZ+7.00,3.22-bankZ));
  let pierSide:f32=abs(p.x+18.05)-2.04;
  let pierGap:f32=max(pierSide,min(.968-bankZ,bankZ+5.254));
  let shoreMask:f32=riverMask*smoothstep(.004,.25,pierGap);
  if(shoreMask<.002){return vec3f(0.0);}
  let cycle:vec2f=vec2f(cos(phase),sin(phase));
  // 第一层水纹让波峰扭曲，第二层把连片白沫打成半透明的沫丝和露水小孔。
  let whorl:f32=ferryWakeNoise(p*2.63+cycle*.90);
  let cellular:f32=ferryWakeNoise(p*10.9+vec2f(whorl*2.31,-whorl*1.74)+cycle*1.46);
  let speckle:f32=smoothstep(.25,.81,cellular);
  let torn:f32=smoothstep(.23,.73,.55*cellular+.45*whorl);
  let warp:f32=(whorl-.51)*.143+(cellular-.5)*.039;
  var slope:vec2f=vec2f(0.0);
  var foam:f32=0.0;
  if(a.z>.0001 && bowDistance>-.34 && bowDistance<4.8 && abs(lateral)<2.1){
    let run:f32=max(bowDistance,0.0);
    let span:f32=.045+.35*(1.0-exp(-1.54*run))+.261*run;
    let edge:f32=abs(lateral)-span+warp*(.39+.13*run);
    let width:f32=.083+.022*run;
    let q:f32=edge/width;
    let bowCrest:f32=exp(-q*q);
    let shell:f32=.36+.58*(1.0-exp(-run));
    let q2:f32=(edge-.207-.045*run)/(.117+.019*run);
    let shoulder:f32=exp(-q2*q2);
    let fade:f32=smoothstep(-.28,.16,bowDistance)*(1.0-smoothstep(2.05,4.75,bowDistance));
    let gradient:vec2f=sign(lateral)*perpendicular+(.261+.54*exp(-1.54*run))*hull.zw;
    slope+=a.z*fade*gradient*(.27*q*bowCrest+.13*q2*shoulder);
    foam+=a.z*fade*shell*(.69*bowCrest+.15*shoulder)*(.31+.64*torn);
    // 船腹挤开的平滑近场水膜，削弱内侧高光，在轮廓外留下未破碎的反方向波坡。
    let widthAtHull:f32=.54*sqrt(max(0.0,1.0-fore*fore/3.65));
    let flank:f32=(abs(lateral)-widthAtHull-.025)/.13;
    slope+=perpendicular*sign(lateral)*a.z*.098*exp(-flank*flank)*(1.0-smoothstep(1.27,1.95,abs(fore)));
  }
  var best:f32=99.0;
  var side:f32=0.0;
  var age:f32=0.0;
  var energy:f32=0.0;
  var endFade:f32=0.0;
  var across:vec2f=vec2f(0.0,1.0);
  for(var i:i32=0;i<6;i++){
    let k0:vec4f=knots[i];let k1:vec4f=knots[i+1];
    let delta:vec2f=k1.xy-k0.xy;
    let len2:f32=dot(delta,delta);
    if(len2>.00045 && max(k0.z,k1.z)>.0003){
      let raw:f32=dot(p-k0.xy,delta)/len2;
      let u:f32=clamp(raw,0.0,1.0);
      let offset:vec2f=p-k0.xy-delta*u;
      let dx2:f32=dot(offset,offset);
      if(dx2<best){
        best=dx2;age=mix(k0.w,k1.w,u);energy=mix(k0.z,k1.z,u);
        across=vec2f(-delta.y,delta.x)/sqrt(len2);
        side=dot(offset,across);
        endFade=1.0-smoothstep(.0,.39,abs(raw-u)*sqrt(len2));
      }
    }
  }
  if(best<5.7 && energy>.0001){
    let life:f32=exp(-.315*age)*(1.0-smoothstep(3.90,5.25,age))*endFade*energy;
    let s:f32=abs(side);
    // 双道螺旋桨水柱从船尾向外扩散，随龄期扭曲涡心；宽道中有透出的江水。
    let twist:f32=sin(2.72*age+whorl*3.4+phase*4.0);
    let core:f32=.137+.074*age+.040*twist;
    let sx:f32=(s-core+warp*(.48+.17*age))/(.115+.065*age);
    let prop:f32=exp(-sx*sx);
    let arm:f32=.346+(.166+.054*energy)*age;
    let rim:f32=(s-arm+warp*(.58+.21*age))/(.115+.033*age);
    let roller:f32=exp(-rim*rim);
    let swash:f32=(s-arm-.252-.029*age+warp)/(.129+.035*age);
    let outer:f32=exp(-swash*swash);
    let turbulence:f32=.42+.47*speckle+.11*twist;
    let grad:vec2f=across*sign(side);
    slope+=life*grad*(.24*rim*roller+.12*swash*outer+.12*sx*prop*turbulence);
    slope+=life*vec2f(across.y,-across.x)*(.043*twist+.030*(cellular-.5))*prop;
    foam+=life*(prop*(.20+.65*torn)+roller*(.14+.42*speckle)+.10*outer*torn);
  }
  return shoreMask*vec3f(slope,min(.86,foam));`;

/** 提供给原生 WebGPU 的水面函数，输出世界 XZ 斜率与未乘色的沫面覆盖率。 */
export const WAKE_WGSL=`fn ferryWakeField(${PARAMS})->vec3f{
  let knots=array<vec4f,7>(a,b,c,d,e,f,g);${FIELD}
}
${HELPERS}`;

const GL_TYPES:Record<string,string>={vec2f:'vec2',vec3f:'vec3',vec4f:'vec4',f32:'float',i32:'int'};
/** 只转换类型声明，确保 WebGL2 与 WebGPU 共享同一套波包、岸线和时间函数。 */
function asGlsl(source:string):string{
  return source.replace(/fn (\w+)\(([^)]*)\)->(\w+)/g,(_m,name:string,params:string,result:string)=>
    GL_TYPES[result]+' '+name+'('+params.split(',').map(param=>{
      const [id,type]=param.split(':');return GL_TYPES[type]+' '+id;
    }).join(',')+')')
    .replace(/\b(?:let|var) (\w+):(\w+)=/g,(_m,name:string,type:string)=>GL_TYPES[type]+' '+name+'=')
    .replace(/\b(vec2f|vec3f|vec4f|f32|i32)\b/g,type=>GL_TYPES[type]);
}
/** WebGL2 版本可直接嵌入现有江面片元着色器，参数次序与 WGSL 完全相同。 */
export const WAKE_GLSL=asGlsl(`${HELPERS}
fn ferryWakeField(${PARAMS})->vec3f{
  vec4 knots[7]=vec4[7](a,b,c,d,e,f,g);${FIELD}
}`);
