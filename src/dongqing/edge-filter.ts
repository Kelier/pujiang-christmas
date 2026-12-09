import { wgslFn } from 'three/tsl';

/** 像素中心与四邻的亮度构成台阶时，沿两条异色边估算覆盖率。直窗框、独立灯芯和发丝保留中心采样。 */
export const COVERAGE_COLOR=wgslFn(`
fn coverageColor(image:texture_2d<f32>,st:vec2f)->vec4f {
  let limit=vec2i(textureDimensions(image))-1;
  let p=clamp(vec2i(st*vec2f(limit+1)),vec2i(0),limit);
  let center=textureLoad(image,p,0);let c=center.rgb;
  let lSample=textureLoad(image,clamp(p+vec2i(-1,0),vec2i(0),limit),0);let l=lSample.rgb;
  let rSample=textureLoad(image,clamp(p+vec2i(1,0),vec2i(0),limit),0);let r=rSample.rgb;
  let uSample=textureLoad(image,clamp(p+vec2i(0,-1),vec2i(0),limit),0);let u=uSample.rgb;
  let dSample=textureLoad(image,clamp(p+vec2i(0,1),vec2i(0),limit),0);let d=dSample.rgb;
  let w=vec3f(.2126,.7152,.0722);
  let lc=dot(c,w);let lv=vec4f(dot(l,w),dot(r,w),dot(u,w),dot(d,w));
  let dl=lv/(lv+.30)-vec4f(lc/(lc+.30));
  let magnitude=abs(dl);
  let small=vec2f(min(magnitude.x,magnitude.y),min(magnitude.z,magnitude.w));
  let large=vec2f(max(magnitude.x,magnitude.y),max(magnitude.z,magnitude.w));
  let h=magnitude.x>magnitude.y;let v=magnitude.z>magnitude.w;
  let edge=min(large.x,large.y);
  if(edge<.072||max(small.x,small.y)>edge*.45||select(dl.y,dl.x,h)*select(dl.w,dl.z,v)<=0.){return center;}
  let opposite=.5*(select(r,l,h)+select(d,u,v));
  let coverage=.23*smoothstep(.072,.27,edge)*(1.-max(small.x,small.y)/edge);
  let display=mix(c/(1.+c),opposite/(1.+opposite),coverage);
  let oppositeAlpha=.5*(select(rSample.a,lSample.a,h)+select(dSample.a,uSample.a,v));
  return vec4f(display/max(vec3f(.001),1.-display),mix(center.a,oppositeAlpha,coverage));
}`);
