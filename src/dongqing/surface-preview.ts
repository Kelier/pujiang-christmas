import {abs, clamp, dot, float, max, min, mix, normalize, select, smoothstep, uv, vec2, vec3} from 'three/tsl';
import type TextureNode from 'three/src/nodes/accessors/TextureNode.js';
import type Node from 'three/src/nodes/core/Node.js';

type SurfaceMode = 'clay'|'depth'|'blueprint';
const SKY_DEPTH = .999999;
const AO_DIRECTIONS = [[1,0],[-1,0],[.5,.866],[-.5,-.866],[-.5,.866],[.5,-.866]] as const;

/** 用当前正交相机的深度成像，直接返回屏幕 sRGB；人物、车门等已变形轮廓与主渲染一致。 */
export function gpuSurfacePreview(mode:SurfaceMode,depth:TextureNode,texel:Node<'vec2'>,span:Node<'vec2'>,range:Node<'vec2'>,clip:Node<'vec2'>):Node<'vec3'> {
  const st=uv(),center=depth.sample(st).r.toVar(),visible=center.lessThan(SKY_DEPTH);
  const zScale=max(clip.y.sub(clip.x),.0001),distance=clip.x.add(center.mul(zScale));
  if(mode==='depth'){
    const t=clamp(distance.sub(range.x).div(max(range.y.sub(range.x),.0001)),0,1);
    return select(visible,vec3(float(.97).sub(t.mul(.87))),vec3(.025));
  }
  const pixel=max(span.mul(texel),vec2(.00001));
  /** RenderPipeline 的全屏 UV 以左上为原点。此函数接受向右、向上的屏幕像素位移。 */
  function sample(dx:Node<'float'>|number,dy:Node<'float'>|number):Node<'float'>{
    return depth.sample(st.add(vec2(dx,dy).mul(vec2(1,-1)).mul(texel))).r;
  }
  const left=sample(-1,0).toVar(),right=sample(1,0).toVar(),up=sample(0,1).toVar(),down=sample(0,-1).toVar();
  const ax=center.sub(left).mul(zScale).div(pixel.x).toVar(),bx=right.sub(center).mul(zScale).div(pixel.x).toVar();
  const ay=center.sub(down).mul(zScale).div(pixel.y).toVar(),by=up.sub(center).mul(zScale).div(pixel.y).toVar();
  // 断层处优先采用同一表面的一侧；平斜面上两次估计相等，因此保留连续的坡度。
  const sx=select(abs(ax).lessThanEqual(abs(bx)),ax,bx),sy=select(abs(ay).lessThanEqual(abs(by)),ay,by);
  const normal=normalize(vec3(sx,sy,1)).toVar();
  const key=max(dot(normal,vec3(-.50,.71,.496)),0),fill=max(dot(normal,vec3(.75,.25,.61)),0);
  if(mode==='clay'){
    const radius=clamp(float(.24).div(pixel.y),2,11);
    let sum:Node<'float'>=float(0);
    for(const [x,y] of AO_DIRECTIONS){
      const dx=radius.mul(x),dy=radius.mul(y),neighbor=sample(dx,dy);
      const delta=vec3(pixel.x.mul(dx),pixel.y.mul(dy),center.sub(neighbor).mul(zScale)).toVar();
      const length=delta.length(),bias=pixel.y.mul(.14).add(.006);
      const horizon=clamp(dot(delta,normal).sub(bias).div(max(length,.0001)).sub(.055),0,1);
      sum=sum.add(horizon.mul(smoothstep(.24,.91,length).oneMinus()));
    }
    const shade=clamp(key.mul(.81).add(fill.mul(.16)),0,1);
    const rock=mix(vec3(.55,.535,.515),vec3(.985,.966,.923),shade);
    const clay=rock.mul(float(1).sub(sum.div(AO_DIRECTIONS.length).mul(.84)));
    const sky=mix(vec3(.777,.787,.792),vec3(.892,.890,.878),smoothstep(-.10,1.12,st.y.oneMinus()));
    return select(visible,clay,sky);
  }
  // 两侧法线夹角给出实体折线；相邻平斜面的深度差不产生装饰性杂线。
  const foldX=normalize(vec3(ax,sy,1)).sub(normalize(vec3(bx,sy,1))).length();
  const foldY=normalize(vec3(sx,ay,1)).sub(normalize(vec3(sx,by,1))).length();
  const fold=smoothstep(.16,.71,max(foldX,foldY));
  const opposite=max(max(left,right),max(up,down));
  const silhouette=select(opposite.greaterThanEqual(SKY_DEPTH),float(1),float(0));
  const jumpX=abs(ax.sub(bx)).div(min(abs(ax),abs(bx)).add(1));
  const jumpY=abs(ay.sub(by)).div(min(abs(ay),abs(by)).add(1));
  const edge=max(silhouette,max(fold.mul(.82),smoothstep(2.4,8,max(jumpX,jumpY))));
  const paperCoord=st.sub(.5).div(texel);
  /** 用屏幕像素设置图纸方格，只在空白纸面画线。 */
  function gridLine(spacing:number):Node<'float'>{
    const d=abs(paperCoord.div(spacing).add(.5).fract().sub(.5)).mul(spacing);
    return smoothstep(.2,1,min(d.x,d.y)).oneMinus();
  }
  const grid=gridLine(24).mul(.40).add(gridLine(120).mul(.60));
  const paper=mix(vec3(.060,.136,.223),vec3(.105,.211,.305),grid);
  const face=mix(vec3(.105,.235,.352),vec3(.183,.344,.463),key.mul(.82).add(fill.mul(.12)));
  return select(visible,mix(face,vec3(.843,.931,.983),edge),paper);
}

/** WebGL 2 后处理片段，与 WebGPU 使用同一距离、法线及图纸配方；屏幕向上对应正 V。 */
export const SURFACE_PREVIEW_GLSL = `
float pvDepth(vec2 st,vec2 delta){return texture2D(depthMap,st+delta*texel).r;}
float pvRuling(vec2 p,float spacing){
  vec2 d=abs(fract(p/spacing+.5)-.5)*spacing;
  return 1.-smoothstep(.2,1.,min(d.x,d.y));
}
float pvContact(vec2 st,float center,vec2 offset,vec3 n,vec2 pixel,float scale){
  vec3 delta=vec3(pixel*offset,(center-pvDepth(st,offset))*scale);
  float l=length(delta),bias=pixel.y*.14+.006;
  float horizon=clamp((dot(delta,n)-bias)/max(l,.0001)-.055,0.,1.);
  return horizon*(1.-smoothstep(.24,.91,l));
}
vec3 surfacePreview(int mode,vec2 st){
  float center=texture2D(depthMap,st).r,scale=max(clipPlanes.y-clipPlanes.x,.0001);
  const float skyDepth=.999999;
  if(mode==2){
    float z=clipPlanes.x+center*scale;
    float t=clamp((z-depthRange.x)/max(depthRange.y-depthRange.x,.0001),0.,1.);
    return vec3(center<skyDepth?.97-.87*t:.025);
  }
  if(center>=skyDepth){
    if(mode==1)return mix(vec3(.777,.787,.792),vec3(.892,.890,.878),smoothstep(-.10,1.12,st.y));
    vec2 p=(st-.5)/texel;
    return mix(vec3(.060,.136,.223),vec3(.105,.211,.305),.40*pvRuling(p,24.)+.60*pvRuling(p,120.));
  }
  vec2 pixel=max(span*texel,vec2(.00001));
  float l=pvDepth(st,vec2(-1.,0.)),r=pvDepth(st,vec2(1.,0.));
  float b=pvDepth(st,vec2(0.,-1.)),u=pvDepth(st,vec2(0.,1.));
  float ax=(center-l)*scale/pixel.x,bx=(r-center)*scale/pixel.x;
  float ay=(center-b)*scale/pixel.y,by=(u-center)*scale/pixel.y;
  float sx=abs(ax)<=abs(bx)?ax:bx,sy=abs(ay)<=abs(by)?ay:by;
  vec3 n=normalize(vec3(sx,sy,1.));
  float key=max(dot(n,vec3(-.50,.71,.496)),0.),fill=max(dot(n,vec3(.75,.25,.61)),0.);
  if(mode==1){
    float radius=clamp(.24/pixel.y,2.,11.);
    float ao=pvContact(st,center,vec2(1.,0.)*radius,n,pixel,scale)+pvContact(st,center,vec2(-1.,0.)*radius,n,pixel,scale);
    ao+=pvContact(st,center,vec2(.5,.866)*radius,n,pixel,scale)+pvContact(st,center,vec2(-.5,-.866)*radius,n,pixel,scale);
    ao+=pvContact(st,center,vec2(-.5,.866)*radius,n,pixel,scale)+pvContact(st,center,vec2(.5,-.866)*radius,n,pixel,scale);
    return mix(vec3(.55,.535,.515),vec3(.985,.966,.923),clamp(key*.81+fill*.16,0.,1.))*(1.-ao*(.84/6.));
  }
  float fx=length(normalize(vec3(ax,sy,1.))-normalize(vec3(bx,sy,1.)));
  float fy=length(normalize(vec3(sx,ay,1.))-normalize(vec3(sx,by,1.)));
  float wire=.82*smoothstep(.16,.71,max(fx,fy));
  float jump=max(abs(ax-bx)/(1.+min(abs(ax),abs(bx))),abs(ay-by)/(1.+min(abs(ay),abs(by))));
  float edge=max(step(skyDepth,max(max(l,r),max(u,b))),max(wire,smoothstep(2.4,8.,jump)));
  vec3 face=mix(vec3(.105,.235,.352),vec3(.183,.344,.463),.82*key+.12*fill);
  return mix(face,vec3(.843,.931,.983),edge);
}`;
