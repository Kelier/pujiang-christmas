import {NearestFilter,ShaderMaterial,Vector2,WebGLRenderTarget,WebGLRenderer} from 'three';
import type {Camera,Mesh,Texture} from 'three';
import type {PreviewFrame} from './preview-frame';
import type {PreviewMode} from './preview-modes';
import {SURFACE_PREVIEW_GLSL} from './surface-preview';
import {PIXEL_PREVIEW_GLSL} from './pixel-preview';

type Style=Exclude<PreviewMode,'natural'|'splat'>;
const VERTEX='varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}';
const PRELUDE='varying vec2 st; uniform sampler2D colorMap,depthMap; uniform vec2 texel,span,depthRange,clipPlanes,pixelGrid;\n';

/** 兼容渲染器使用与原生后端相同的显示色和距离标定。每种预览独立编译。 */
export function glStyleOptics(renderer:WebGLRenderer,quad:Mesh,screen:Camera,colorMap:Texture,depthMap:Texture){
  const uniforms={colorMap:{value:colorMap},depthMap:{value:depthMap},texel:{value:new Vector2()},span:{value:new Vector2()},depthRange:{value:new Vector2()},
    clipPlanes:{value:new Vector2()},pixelGrid:{value:new Vector2()}};
  const modes=new Map<Style,ShaderMaterial>();
  let pixel:WebGLRenderTarget|undefined,copy:ShaderMaterial|undefined;
  /** 只把选择的着色函数写入片元程序，避免移动设备常驻所有分支。 */
  function material(mode:Style):ShaderMaterial {
    let code:string,call:string;
    if(mode==='pixel'){code=PIXEL_PREVIEW_GLSL;call='pixelPreview(st)';}
    else{code=SURFACE_PREVIEW_GLSL;call='surfacePreview('+({clay:1,depth:2,blueprint:5}[mode])+',st)';}
    const mat=new ShaderMaterial({vertexShader:VERTEX,fragmentShader:PRELUDE+code+'\nvoid main(){gl_FragColor=vec4('+call+',1.);}',uniforms,depthTest:false,depthWrite:false,toneMapped:false});
    modes.set(mode,mat);return mat;
  }
  /** 小画布用于像素模式调色；其他风格直接写屏。 */
  function draw(mode:Style,frame:PreviewFrame):void{
    uniforms.texel.value.copy(frame.texel);uniforms.span.value.copy(frame.span);uniforms.depthRange.value.copy(frame.depthRange);
    uniforms.clipPlanes.value.copy(frame.clipPlanes);uniforms.pixelGrid.value.copy(frame.pixelGrid);
    quad.material=modes.get(mode)??material(mode);
    if(mode==='pixel'){
      if(!pixel){
        pixel=new WebGLRenderTarget(1,1,{depthBuffer:false,minFilter:NearestFilter,magFilter:NearestFilter});
        copy=new ShaderMaterial({vertexShader:VERTEX,fragmentShader:'varying vec2 st; uniform sampler2D img; void main(){gl_FragColor=texture2D(img,st);}',
          uniforms:{img:{value:pixel.texture}},depthTest:false,depthWrite:false,toneMapped:false});
      }
      pixel.setSize(frame.pixelGrid.x,frame.pixelGrid.y);renderer.setRenderTarget(pixel);renderer.render(quad,screen);quad.material=copy!;
    }
    renderer.setRenderTarget(null);renderer.render(quad,screen);
  }
  return {draw};
}
