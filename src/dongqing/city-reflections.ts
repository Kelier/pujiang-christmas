import {wgslFn} from 'three/tsl';

// 站厅、站台和地面使用模型的实际标高。视空间正交射线与城市主通道共享颜色和深度。
// 光线命中后才读颜色，靠近画面边缘、掠射深度错误或粗糙表面都会减弱返回亮度。
export const CITY_REFLECTIONS=wgslFn(`
fn cityReflections(base:vec3f, st:vec2f, colors:texture_2d<f32>, depths:texture_depth_2d,
  span:vec2f, clip:vec2f, eye:mat4x4f, wet:f32)->vec3f {
  let size=vec2f(textureDimensions(depths));
  let ip=clamp(vec2i(st*size),vec2i(0),vec2i(size)-1);
  let d=textureLoad(depths,ip,0);
  let viewXY=(st-0.5)*vec2f(span.x,-span.y);
  let view=vec3f(viewXY,-mix(clip.x,clip.y,d));
  let world=(eye*vec4f(view,1)).xyz;
  let dx=dpdx(view);let dy=dpdy(view);
  let n=cross(dy,dx);let normal=n*inverseSqrt(max(dot(n,n),1e-12));
  if(d>0.99998){return base;}
  let seed=fract(52.9829189*fract(dot(vec2f(ip),vec2f(.06711056,.00583715))));
  // 一次固定 12 点的近场遮蔽，只接受落在真实模型半径内的邻居。
  let theta=6.2831853*seed;
  var direction=vec2f(cos(theta),sin(theta));var shadow=0.0;
  for(var i=0;i<12;i++){
    direction=vec2f(-.7369*direction.x-.676*direction.y,.676*direction.x-.7369*direction.y);
    let progress=(f32(i)+.7)/12.0;let step=direction*(.042+.92*progress*progress);
    let coord=clamp(ip+vec2i(round(step*size/span)),vec2i(0),vec2i(size)-1);
    let hit=textureLoad(depths,coord,0);
    let delta=vec3f(vec2f(coord-ip)*vec2f(span.x,-span.y)/size,(d-hit)*(clip.y-clip.x));
    let dist=length(delta);
    shadow+=max(0.0,(dot(normal,delta)-.018)/(dist+.007)-.07)*(1.0-smoothstep(.24,.96,dist));
  }
  let lum=dot(base,vec3f(.2126,.7152,.0722));
  let shaded=base*(1.0-clamp(.152*shadow,0.0,.55)*(1.0-.82*smoothstep(.24,1.2,lum)));
  let road=abs(world.z-13.4)<1.275 && abs(world.y-.065)<.012;
  let tile=min(abs(world.y+2.49),abs(world.y+6.03))<.026;
  let walk=abs(world.y-.006)<.018 && abs(world.x)<22.0 && (world.z>3.3 || world.z< -6.5);
  let up=vec3f(eye[0].y,eye[1].y,eye[2].y);
  if(!(road||tile||walk)||dot(up,normal)<.94){return shaded;}
  let ray=reflect(vec3f(0,0,-1),up);
  let uvStep=ray.xy*vec2f(1.0/span.x,-1.0/span.y);
  let facing=clamp(1.0-up.z,0.0,1.0);
  let weight=select(select(.012+.11*wet,.04+.39*wet,road),.14,tile)*(.66+1.4*facing*facing);
  var len=.07+seed*.032;
  for(var i=0;i<22;i++){
    let uvHit=st+uvStep*len;
    if(any(uvHit<=vec2f(.002))||any(uvHit>=vec2f(.998))){break;}
    let pix=vec2i(uvHit*size);
    let z=-mix(clip.x,clip.y,textureLoad(depths,pix,0));
    let err=z-(view.z+ray.z*len);
    if(err>.012&&err<.13+len*.17){
      let sampleView=vec3f((uvHit-.5)*vec2f(span.x,-span.y),z);
      if(dot(up,sampleView-view)>.065){
        let gap=clamp(min(min(uvHit.x,1.0-uvHit.x),min(uvHit.y,1.0-uvHit.y))/.045,0.0,1.0);
        let rad=clamp(len*size.y/span.y*.019,1.0,7.0);
        let off=vec2i(i32(round(rad)),0);let lim=vec2i(size)-1;
        let tint=textureLoad(colors,pix,0).rgb*.50+
          (textureLoad(colors,clamp(pix+off,vec2i(0),lim),0).rgb+textureLoad(colors,clamp(pix-off,vec2i(0),lim),0).rgb)*.25;
        let strength=weight*gap*(1.0-smoothstep(3.6,9.2,len))*(1.0-smoothstep(.10+len*.105,.13+len*.17,err));
        return mix(shaded,min(tint,vec3f(2.2)),strength);
      }
    }
    len=len*1.16+.055;
  }
  return shaded;
}`);
