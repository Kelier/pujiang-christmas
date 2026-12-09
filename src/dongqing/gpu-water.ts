import * as THREE from 'three';
import {MeshBasicNodeMaterial} from 'three/webgpu';
import {cameraPosition,cameraProjectionMatrix,cameraWorldMatrix,dFdx,dFdy,float,int,mix,positionGeometry,positionWorld,texture,uniform,uniformArray,uv,vec2,vec3,vec4,wgslFn} from 'three/tsl';
import {riverSheet} from './huangpu-water';
import {architecturalProbe} from './architectural-surfaces';
import {createFerryWake,WAKE_WGSL} from './ferry-wake';
import {FLOW_HEIGHT_WGSL,FLOW_SURFACE_WGSL} from './water-flow';
import {REFLECTION_POINT_GPU,WATER_COLOR_GPU} from './river-optics';
import type {riverMirror} from './river-mirror';

const HEIGHT=wgslFn(FLOW_HEIGHT_WGSL),FLOW=wgslFn(FLOW_SURFACE_WGSL),WAKE=wgslFn(WAKE_WGSL);
const REFLECTED_POINT=wgslFn(REFLECTION_POINT_GPU),COLOR=wgslFn(WATER_COLOR_GPU);
const FOOTPRINT=wgslFn('fn riverPixel(p:vec2f)->f32{return max(length(dpdx(p)),length(dpdy(p)));}');
const PROBE_UV=wgslFn('fn riverSky(eye:vec3f,normal:vec3f)->vec2f{let d=reflect(-eye,normal);return vec2f(0.5+atan2(d.z,d.x)*0.15915494,0.5+asin(clamp(d.y,-1.,1.))*0.31830989);}');
const EDGE=wgslFn('fn riverEdge(st:vec2f)->f32{let d=min(st,1.-st);return smoothstep(0.0,0.035,min(d.x,d.y));}');

/** 原生 WebGPU 单次绘制整条河，长波在顶点位移，细波与尾流按实际像素尺度参与反光。 */
export function gpuRiverLights(group:THREE.Group,mirror:ReturnType<typeof riverMirror>){
  const t=uniform(0),rain=uniform(0),dark=uniform(1),phase=uniform(0),levels=uniform(new THREE.Vector2(1,1));
  const wake=createFerryWake(),bounds=uniform(wake.bounds),hull=uniform(wake.hull),track=uniformArray(wake.knots,'vec4');
  const material=new MeshBasicNodeMaterial(),shore=uv().y,p=positionWorld;
  material.name='黄浦江 · 水流与实景反射';
  material.positionNode=positionGeometry.add(vec3(0,float(HEIGHT({p:positionGeometry.xz,shore,t})),0));
  const eye=mix(cameraPosition.sub(p).normalize(),vec4(cameraWorldMatrix.element(int(2))).xyz,vec4(cameraProjectionMatrix.element(int(3))).w).normalize().toVar();
  const footprint=float(FOOTPRINT({p:p.xz}));
  const flow=vec4(FLOW({p:p.xz,shore,t,rain,footprint})).toVar();
  const wave=vec3(WAKE({p:p.xz,bounds,hull,phase,a:track.element(0),b:track.element(1),c:track.element(2),d:track.element(3),e:track.element(4),f:track.element(5),g:track.element(6)})).toVar();
  const slope=flow.xy.add(wave.xy),normal=vec3(slope.x.negate(),1,slope.y.negate()).normalize().toVar();
  const displaced=vec3(REFLECTED_POINT({p,eye,normal,shore,hull}));
  const projected=uniform(mirror.matrix).mul(vec4(displaced,1)).toVar(),st=projected.xy.div(projected.w).toVar();
  // 投影急剧弯曲的波脊按屏幕覆盖范围滤波，缓解窗格倒影的锯齿和跳亮。
  const spread=flow.z.mul(.6).add(.78);
  const dx=vec2(dFdx(st)).mul(.36).clamp(-.017,.017).add(vec2(.0023,0).mul(spread));
  const dy=vec2(dFdy(st)).mul(.36).clamp(-.017,.017).add(vec2(0,.0026).mul(spread));
  const reflected=vec4(texture(mirror.texture,st).level(float(0))).mul(.4)
    .add(vec4(texture(mirror.texture,st.sub(dx)).level(float(0))).add(vec4(texture(mirror.texture,st.add(dx)).level(float(0)))).mul(.15))
    .add(vec4(texture(mirror.texture,st.sub(dy)).level(float(0))).add(vec4(texture(mirror.texture,st.add(dy)).level(float(0)))).mul(.15));
  const probe=vec4(texture(architecturalProbe('river'),vec2(PROBE_UV({eye,normal}))).level(float(0))).rgb;
  material.colorNode=vec3(COLOR({normal,eye,shore,flow,radiance:reflected,probe,edge:float(EDGE({st})),foam:wave.z,dark,levels}));
  const root=new THREE.Mesh(riverSheet(-.631,160,32),material);
  root.name='实时黄浦江 · 水流与渡轮排水';root.userData.riverSurface=true;group.add(root);
  /** 水流使用连续时间，只有渡轮的演出以 48 秒循环。 */
  function update(time:number,night:boolean,ambient=1,directional=1):void{levels.value.set(ambient,directional);t.value=time;dark.value=night?1:0;phase.value=THREE.MathUtils.euclideanModulo(time,48)*Math.PI/24;wake.update(time);}
  /** 雨量只改变可分辨的撞水环纹。 */
  function setRain(amount:number):void{rain.value=THREE.MathUtils.clamp(amount,0,1);}
  return {root,update,setRain};
}
