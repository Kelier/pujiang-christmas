import {NearestFilter,UnsignedByteType,Vector2} from 'three';
import {RenderPipeline,WebGPURenderer} from 'three/webgpu';
import {rtt,uniform,vec2,vec4} from 'three/tsl';
import type TextureNode from 'three/src/nodes/accessors/TextureNode.js';
import type {PreviewFrame} from './preview-frame';
import type {PreviewMode} from './preview-modes';
import {gpuSurfacePreview} from './surface-preview';
import {gpuPixelPreview} from './pixel-preview';

type Style=Exclude<PreviewMode,'natural'|'splat'>;

/** 按首次选择编译单独管线。观察深度时直接读取场景深度，不执行夜景光晕和色调映射。 */
export function gpuStyleOptics(renderer:WebGPURenderer,color:TextureNode,depth:TextureNode){
  const texel=uniform(new Vector2()),span=uniform(new Vector2()),range=uniform(new Vector2()),clip=uniform(new Vector2());
  const grid=uniform(vec2(320,180)),pipelines=new Map<Style,RenderPipeline>();
  let pixelLayer:ReturnType<typeof rtt>|undefined;
  /** 像素画的调色运算在低分辨率纹理中执行，放大时保持像素边缘。 */
  function create(mode:Style):RenderPipeline {
    let output;
    if(mode==='pixel'){
      pixelLayer=rtt(vec4(gpuPixelPreview(color,grid),1),1,1,{type:UnsignedByteType});
      const target=pixelLayer.renderTarget!;
      target.depthBuffer=false;target.texture.minFilter=target.texture.magFilter=NearestFilter;
      output=pixelLayer;
    }else output=vec4(gpuSurfacePreview(mode,depth,texel,span,range,clip),1);
    const pipeline=new RenderPipeline(renderer,output);pipeline.outputColorTransform=false;
    pipelines.set(mode,pipeline);return pipeline;
  }
  /** 更新机位投影与当前缓冲尺寸，复用原场景的颜色和深度。 */
  function draw(mode:Style,frame:PreviewFrame):void {
    texel.value.copy(frame.texel);span.value.copy(frame.span);range.value.copy(frame.depthRange);clip.value.copy(frame.clipPlanes);
    grid.value.copy(frame.pixelGrid);
    const pipeline=pipelines.get(mode)??create(mode);
    if(mode==='pixel'&&pixelLayer&&(pixelLayer.width!==grid.value.x||pixelLayer.height!==grid.value.y))pixelLayer.setSize(grid.value.x,grid.value.y);
    pipeline.render();
  }
  return {draw};
}
