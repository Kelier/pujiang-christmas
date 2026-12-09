import {Box3,OrthographicCamera,Vector2,Vector3} from 'three';

export interface PreviewFrame {
  texel:Vector2; span:Vector2; depthRange:Vector2; clipPlanes:Vector2; pixelGrid:Vector2;
}

/** 按可见城市范围标定深度。近景也以当前机位中心和视幅为依据，避免整张变成相同灰度。 */
export function previewFraming(camera:OrthographicCamera,bounds:Box3){
  const center=bounds.getCenter(new Vector3()),halfExtent=bounds.getSize(new Vector3()).multiplyScalar(.5),axis=new Vector3(),offset=new Vector3();
  const frame:PreviewFrame={texel:new Vector2(),span:new Vector2(),depthRange:new Vector2(),clipPlanes:new Vector2(),pixelGrid:new Vector2()};
  /** 计算正交像素尺度和观察轴上模型包围盒的投影。坐标与原生深度贴图处在同一相机空间。 */
  function update(target:Vector3,buffer:Vector2,cssWidth:number,cssHeight:number):PreviewFrame {
    frame.texel.set(1/buffer.x,1/buffer.y);
    frame.span.set((camera.right-camera.left)/camera.zoom,(camera.top-camera.bottom)/camera.zoom);
    frame.clipPlanes.set(camera.near,camera.far);
    camera.getWorldDirection(axis);
    const extent=Math.abs(axis.x)*halfExtent.x+Math.abs(axis.y)*halfExtent.y+Math.abs(axis.z)*halfExtent.z;
    const mid=offset.copy(center).sub(camera.position).dot(axis),focus=offset.copy(target).sub(camera.position).dot(axis);
    const radius=Math.max(3.2,.80*Math.sqrt(frame.span.x*frame.span.y));
    const lo=Math.max(camera.near,mid-extent-.45,focus-radius),hi=Math.min(camera.far,mid+extent+.45,focus+1.15*radius);
    if(hi-lo>.8)frame.depthRange.set(lo,hi);else frame.depthRange.set(Math.max(camera.near,focus-radius),Math.max(camera.near+.8,focus+radius));
    const shortSide=Math.min(cssWidth,cssHeight),step=Math.max(2.35,Math.min(4.6,shortSide/178));
    frame.pixelGrid.set(Math.max(1,Math.round(cssWidth/step)),Math.max(1,Math.round(cssHeight/step)));
    return frame;
  }
  return {frame,update};
}
