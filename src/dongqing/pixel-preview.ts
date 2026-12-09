import {uv,vec2,vec3,wgslFn} from 'three/tsl';
import type Node from 'three/src/nodes/core/Node.js';
import type TextureNode from 'three/src/nodes/accessors/TextureNode.js';

// 同一组显示色给江面留出青蓝层次，为窗火、红砖和圣诞灯保留暖色阶。
const PALETTE=['111727','1c2740','303552','404562','315269','507889','8fa6ac','bbc8bf',
  '254045','366359','668169','27232e','463244','66404b','884a4c','b85e51','ce815f',
  '67554e','92745b','b99a71','d0ae80','edc78d','f9dea8','fff1cc','ad727e','d99c9a'];

/** 展开常量色板，两个图形后端共用色距系数与抖动阈值。 */
function nearestCode(wgsl:boolean):string {
  const vector=wgsl?'vec3f':'vec3';
  return PALETTE.map((hex,index)=>{
    const rgb=[0,2,4].map(ch=>(parseInt(hex.slice(ch,ch+2),16)/255).toFixed(5)).join(',');
    return '{ '+(wgsl?'let c=':'vec3 c=')+vector+'('+rgb+'); '+(wgsl?'let d=':'vec3 d=')+'c-paintColor; '
      +(wgsl?'let score=':'float score=')+'dot(d*d,'+vector+'(.28,.54,.18)); '
      +(index===0?'best=score;chosen=c;':'if(score<best){best=score;chosen=c;}')+' }';
  }).join('\n');
}
const PAINT=wgslFn(`
fn palettePaint(raw:vec3f,cell:vec2f)->vec3f {
  let film=clamp((raw*(2.51*raw+.03))/(raw*(2.43*raw+.59)+.14),vec3f(0),vec3f(1));
  let low=fract(cell*.5)*2.;let high=fract(floor(cell*.5)*.5)*2.;
  let first=2.*low.x+3.*low.y-4.*low.x*low.y;
  let second=2.*high.x+3.*high.y-4.*high.x*high.y;
  let dither=((4.*first+second+.5)/16.-.5)*.089;
  let paintColor=clamp(pow(film,vec3f(.455))+dither,vec3f(0),vec3f(1));
  var best=10.;var chosen=vec3f(0);
  ${nearestCode(true)}
  return chosen;
}`);

/** 在虚拟像素的四个子样本处采光，再映射到共享的 26 色调色板。 */
export function gpuPixelPreview(color:TextureNode,grid:Node<'vec2'>):Node<'vec3'> {
  const cell=uv().mul(grid).floor(),center=cell.add(.5).div(grid),off=vec2(.23).div(grid);
  const raw=color.sample(center.add(off)).add(color.sample(center.sub(off)))
    .add(color.sample(center.add(off.mul(vec2(-1,1))))).add(color.sample(center.add(off.mul(vec2(1,-1))))).mul(.25);
  return vec3(PAINT({raw:raw.rgb.add(vec3(.010,.017,.035).mul(raw.a.oneMinus())).mul(1.13),cell}));
}
export const PIXEL_PREVIEW_GLSL=`
vec3 pixelPreview(vec2 st) {
  vec2 cell=floor(st*pixelGrid), center=(cell+.5)/pixelGrid, off=vec2(.23)/pixelGrid;
  vec4 src=.25*(texture2D(colorMap,center+off)+texture2D(colorMap,center-off)+texture2D(colorMap,center+off*vec2(-1,1))+texture2D(colorMap,center+off*vec2(1,-1)));
  vec3 raw=(src.rgb+vec3(.010,.017,.035)*(1.-src.a))*1.13;
  vec3 film=clamp((raw*(2.51*raw+.03))/(raw*(2.43*raw+.59)+.14),0.,1.);
  vec2 low=fract(cell*.5)*2., high=fract(floor(cell*.5)*.5)*2.;
  float first=2.*low.x+3.*low.y-4.*low.x*low.y, second=2.*high.x+3.*high.y-4.*high.x*high.y;
  float dither=((4.*first+second+.5)/16.-.5)*.089;
  vec3 paintColor=clamp(pow(film,vec3(.455))+dither,0.,1.);
  float best=10.;vec3 chosen=vec3(0.);
  ${nearestCode(false)}
  return chosen;
}`;
