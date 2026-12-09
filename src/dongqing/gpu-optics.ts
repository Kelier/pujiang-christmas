import type {StageBackdrop} from './stage-backdrop';
import {COVERAGE_COLOR} from './edge-filter';
import {CITY_REFLECTIONS} from './city-reflections';
import type {PreviewMode} from './preview-modes';
import type {PreviewFrame} from './preview-frame';
import {gpuStyleOptics} from './style-optics';
import {HalfFloatType, Matrix4, NoToneMapping, OrthographicCamera, Scene, SRGBColorSpace} from 'three';
import {RenderPipeline, WebGPURenderer} from 'three/webgpu';
import {interleavedGradientNoise, viewportCoordinate, luminance, max, mix, pass, renderOutput, rtt, smoothstep, texture, uniform, uv, vec2, vec3, vec4} from 'three/tsl';
import type TextureNode from 'three/src/nodes/accessors/TextureNode.js';

/** 用缩小的亮部图扩散灯光，用正交深度在鞋底、窗框和柱脚附近补足接触阴影。 */
export function gpuOptics(renderer:WebGPURenderer,scene:Scene,camera:OrthographicCamera,stage:StageBackdrop) {
  const exposure=uniform(1.16),night=uniform(1),haze=uniform(.08);
  const soft=uniform(1),mist=uniform(1),focus=uniform(24),skyLight=uniform(1);
  const texel=uniform(vec2(1/1000,1/700)),span=uniform(vec2(48,30)),wet=uniform(.34);
  const backdrop=uniform(stage.solid),atmospheric=uniform(1),airTint=uniform(stage.air);
  const mapping=uniform(stage.uvTransform);
  const skyUv=vec2(uv().x,uv().y.oneMinus()).mul(mapping.xy).add(mapping.zw);
  const sky=texture(stage.texture,skyUv).rgb;

  const mainPass=pass(scene,camera);
  mainPass.renderTarget.samples=0;
  const color=mainPass.getTextureNode('output'),depth=mainPass.getTextureNode('depth');

  /** 对四个象限各取一次双线性纹理值，低分辨率纹理同时覆盖灯芯内外的像素。 */
  function gather(map:TextureNode,radius:number){
    const step=texel.mul(radius);
    return map.sample(uv().add(step)).rgb.add(map.sample(uv().sub(step)).rgb)
      .add(map.sample(uv().add(step.mul(vec2(-1,1)))).rgb)
      .add(map.sample(uv().add(step.mul(vec2(1,-1)))).rgb).mul(.25);
  }
  /** 每次双线性读取覆盖四个源像素，先分离高亮再将十六个像素合进四分之一尺寸附件。 */
  function lampSample(x:number,y:number){
    const rgb=color.sample(uv().add(texel.mul(vec2(x,y)))).rgb;
    return rgb.mul(smoothstep(.48,1.22,luminance(rgb)));
  }
  const energy=lampSample(-1,-1).add(lampSample(1,-1)).add(lampSample(-1,1)).add(lampSample(1,1)).mul(.25);
  const quarter=rtt(vec4(energy,1),2,2,{type:HalfFloatType});
  const far=rtt(vec4(gather(quarter,4.0),1),2,2,{type:HalfFloatType});
  // 两个一维线性卷积的外积直接在最小附件上求值，省去中间的整次通道提交。
  const offsets=[0,1.384615,-1.384615,3.230769,-3.230769];
  const weights=[.227027,.316216,.316216,.070270,.070270];
  let halo=far.sample(uv()).rgb.mul(weights[0]*weights[0]);
  for(let y=0;y<offsets.length;y++)for(let x=0;x<offsets.length;x++){
    if(x===0&&y===0)continue;
    const st=uv().add(texel.mul(vec2(offsets[x]*9,offsets[y]*9)));
    halo=halo.add(far.sample(st).rgb.mul(weights[x]*weights[y]));
  }
  const broad=rtt(vec4(halo,1),2,2,{type:HalfFloatType});
  for(const layer of [quarter,far,broad])if(layer.renderTarget)layer.renderTarget.depthBuffer=false;
  // 仅在缩小的附件上做宽高斯；全分辨率合成只取三个层级，灯芯留在原主画面。
  const glow=quarter.rgb.mul(.12).add(far.rgb.mul(.22)).add(broad.rgb.mul(haze.mul(.14).add(.48))).mul(soft);

  const surfaceColor=vec3(CITY_REFLECTIONS({base:color.rgb,st:uv(),colors:color,depths:depth,span,
    clip:vec2(camera.near,camera.far),eye:uniform(camera.matrixWorld),wet}));
  // 半尺寸附件只存遮蔽与反射的差值。深度不连续处抑制跨轮廓插值，保留原色细节。
  const bounce=rtt(vec4(surfaceColor.sub(color.rgb),depth.r),2,2,{type:HalfFloatType});
  if(bounce.renderTarget)bounce.renderTarget.depthBuffer=false;
  // 隔帧的间接光沿世界坐标重投影。深度不符的像素立即采用本帧原色。
  const bounceVP=uniform(new Matrix4()),reproject=uniform(0);
  const viewDepth=depth.r.mul(camera.far-camera.near).add(camera.near);
  const viewXY=uv().sub(.5).mul(span).mul(vec2(1,-1));
  const world=uniform(camera.matrixWorld).mul(vec4(viewXY,viewDepth.negate(),1));
  const projected=bounceVP.mul(world),oldUv=projected.xy.mul(vec2(.5,-.5)).add(.5);
  const lookup=mix(uv(),oldUv,reproject),stored=bounce.sample(lookup);
  const expected=mix(depth.r,projected.z,reproject);
  const inside=lookup.x.greaterThanEqual(0).and(lookup.x.lessThanEqual(1)).and(lookup.y.greaterThanEqual(0)).and(lookup.y.lessThanEqual(1));
  const difference=stored.a.sub(expected).abs().mul(camera.far-camera.near);
  const covered=vec4(COVERAGE_COLOR({image:color,st:uv()})).toVar();
  const shaded=covered.rgb.add(stored.rgb.mul(smoothstep(.10,.58,difference).oneMinus()).mul(inside.toFloat()));
  const passes=[quarter,far,broad,bounce];
  for(const target of passes)target.autoUpdate=false;
  // 先在线性光下叠加局部散射和遮挡，最后统一压缩灯芯高光并转到屏幕色彩空间。
  const path=viewDepth.sub(focus.mul(.59)).max(0);
  const worldY=world.y;
  const outdoor=smoothstep(-.8,0,worldY).mul(.80).add(.20);
  const density=mist.mul(mist.mul(.65).add(.35)).mul(haze.mul(.018).add(.014));
  const veil=path.mul(density).negate().exp().oneMinus().mul(mist.mul(.18).add(.23))
    .mul(outdoor).mul(depth.r.lessThan(.9999).toFloat());
  const air=mix(vec3(.24,.245,.25),vec3(.079,.109,.155),night).mul(skyLight);
  // 窗灯散射、场景覆盖率与天幕在线性色域相加，共同进入曝光。
  const uncovered=covered.a.oneMinus().clamp(0,1);
  const offCenter=uv().sub(.5).mul(2);
  const falloff=offCenter.dot(offCenter).mul(.065).min(.13).mul(atmospheric).oneMinus();
  const radiance=mix(shaded,mix(air,airTint,atmospheric),veil).add(glow).add(sky.mul(uncovered).mul(atmospheric));
  const lit=max(radiance.mul(falloff).mul(exposure).sub(.0015),vec3(0));
  const filmic=lit.mul(lit.mul(2.51).add(.03)).div(lit.mul(lit.mul(2.43).add(.59)).add(.14)).clamp(0,1);
  const display=renderOutput(vec4(filmic.add(backdrop.mul(uncovered).mul(atmospheric.oneMinus())),1),NoToneMapping,SRGBColorSpace);
  // 静态的亚灰阶抖动消除夜幕色带，巡游时不会闪烁。
  const dither=interleavedGradientNoise(viewportCoordinate.xy).sub(.5).mul(.85/255).mul(uncovered).mul(atmospheric);
  const pipeline=new RenderPipeline(renderer,vec4(display.rgb.add(dither),1));
  pipeline.outputColorTransform=false;
  const previews=gpuStyleOptics(renderer,color,depth);
  const glowProjection=new Matrix4(),viewProjection=new Matrix4();
  let lastGlow=-Infinity,lastBounce=-Infinity;
  /** 机位、气候或光源突变后立即更新宽光晕。 */
  function invalidate():void{lastGlow=lastBounce=-Infinity;}
  /** 正交投影是仿射变换；用模型边界估计宽光晕在屏幕上可能移动的最大像素数。 */
  function refreshGlow():boolean{
    const now=performance.now();
    viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    let moved=0;
    for(let axis=0;axis<2;axis++){
      const a=viewProjection.elements,b=glowProjection.elements;
      const extent=28*Math.abs(a[axis]-b[axis])+36*Math.abs(a[4+axis]-b[4+axis])+
        22*Math.abs(a[8+axis]-b[8+axis])+Math.abs(a[12+axis]-b[12+axis]);
      moved=Math.max(moved,extent*.5/(axis===0?texel.value.x:texel.value.y));
    }
    if(now-lastGlow<42&&moved<2.5&&span.value.y>=13)return false;
    lastGlow=now;glowProjection.copy(viewProjection);return true;
  }
  /** 每次真实缓冲区变化时同步三个光晕层级，不按窗口的标称像素分配。 */
  function resize(width:number,height:number,effects=1):void {
    invalidate();texel.value.set(1/width,1/height);
    bounce.setSize(Math.max(1,Math.ceil(width*effects/2)),Math.max(1,Math.ceil(height*effects/2)));
    quarter.setSize(Math.max(1,Math.ceil(width*effects/4)),Math.max(1,Math.ceil(height*effects/4)));
    far.setSize(Math.max(1,Math.ceil(width*effects/8)),Math.max(1,Math.ceil(height*effects/8)));
    broad.setSize(Math.max(1,Math.ceil(width*effects/8)),Math.max(1,Math.ceil(height*effects/8)));
  }
  /** 接触半径随相机缩放，以微缩街区的实体尺寸为基准。 */
  function draw(_scene:Scene,isNight:boolean,_wetness:number,fog:number,mode:PreviewMode='natural',frame?:PreviewFrame):void {
    atmospheric.value=stage.atmospheric?1:0;
    span.value.set((camera.right-camera.left)/camera.zoom,(camera.top-camera.bottom)/camera.zoom);wet.value=_wetness;
    night.value=isNight?1:0;haze.value=fog;exposure.value=renderer.toneMappingExposure;
    if(mode==='splat'){
      renderer.setRenderTarget(null);
      scene.background=stage.atmospheric?stage.texture:stage.solid;
      try{renderer.render(scene,camera);}finally{scene.background=null;}
      return;
    }
    if(mode!=='natural'&&frame){previews.draw(mode,frame);return;}
    // 共用的缩小图在本次合成里只生成一次，多个光晕分支可直接读取同一附件。
    camera.updateWorldMatrix(true,false);
    viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const now=performance.now(),a=viewProjection.elements,b=bounceVP.value.elements;
    const movement=Math.max(Math.abs(a[12]-b[12]),Math.abs(a[13]-b[13]),20*Math.abs(a[0]-b[0]),20*Math.abs(a[8]-b[8]));
    const refresh=span.value.y<12||now-lastBounce>=32||movement>.045;
    if(refresh){bounceVP.value.copy(viewProjection);lastBounce=now;bounce.textureNeedsUpdate=true;}
    reproject.value=refresh?0:1;
    // 光芯留在全分辨率颜色内随物体移动。远景宽光晕的更新按屏幕误差和时间双重限定。
    if(refreshGlow())for(const target of [quarter,far,broad])target.textureNeedsUpdate=true;
    pipeline.render();
  }
  /** 相机到观察中心的距离限定雾幕的起点，切换正交机位时前景维持清楚。 */
  function setAtmosphere(softness:number,air:number,focusDistance:number,illumination:number):void{
    soft.value=softness;mist.value=air;focus.value=focusDistance;skyLight.value=illumination;
  }
  return {resize,draw,setAtmosphere,invalidate};
}
