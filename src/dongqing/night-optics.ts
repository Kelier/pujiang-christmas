import type {StageBackdrop} from './stage-backdrop';
import type {PreviewMode} from './preview-modes';
import type {PreviewFrame} from './preview-frame';
import {glStyleOptics} from './style-gl';
import * as THREE from 'three';

type Uniforms = Record<string, THREE.IUniform>;

/** 从同一帧的颜色与深度提取接触阴影、湿地倒影和高亮光晕。 */
export function nightOptics(renderer: THREE.WebGLRenderer, camera: THREE.OrthographicCamera,stage:StageBackdrop) {
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  const type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const frame = new THREE.WebGLRenderTarget(1, 1, {
    type, samples: Math.min(2, renderer.capabilities.maxSamples), depthBuffer: true,
  });
  frame.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const glow = Array.from({length: 4}, () => new THREE.WebGLRenderTarget(1, 1, {type, depthBuffer: false}));
  const wide=new THREE.WebGLRenderTarget(1,1,{type,depthBuffer:false});
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const screen = new THREE.Camera();
  quad.frustumCulled = false;
  /** 全屏处理只读取已绘制的图像，不重复绘制建筑和行人。 */
  function filter(uniforms: Uniforms, code: string): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: 'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: 'varying vec2 st;\n' + code });
  }
  const blur = filter({source:{value:null}, texel:{value:new THREE.Vector2()}, cut:{value:0}}, `
    uniform sampler2D source; uniform vec2 texel; uniform float cut;
    vec3 energy(vec2 uv) {
      vec3 c = min(texture2D(source, uv).rgb, vec3(16.));
      return c * max(0., 1. - cut / max(.001,max(c.r,max(c.g,c.b))));
    }
    void main(){
      vec3 c=energy(st)*4.;
      c+=energy(st+texel)+energy(st-texel)+energy(st+vec2(texel.x,-texel.y))+energy(st+vec2(-texel.x,texel.y));
      gl_FragColor=vec4(c*.125,1.);
    }`);
  const spread=filter({source:{value:null},stepUv:{value:new THREE.Vector2()}},`
    uniform sampler2D source;uniform vec2 stepUv;
    void main(){
      vec3 c=texture2D(source,st).rgb*.227027;
      c+=(texture2D(source,st+1.384615*stepUv).rgb+texture2D(source,st-1.384615*stepUv).rgb)*.316216;
      c+=(texture2D(source,st+3.230769*stepUv).rgb+texture2D(source,st-3.230769*stepUv).rgb)*.070270;
      gl_FragColor=vec4(c,1.);
    }`);
  const film = filter({
    backdrop:{value:stage.solid},skyMap:{value:stage.texture},skyUV:{value:stage.uvTransform},airTint:{value:stage.air},atmospheric:{value:1},colorMap:{value:frame.texture}, depthMap:{value:frame.depthTexture}, b0:{value:glow[0].texture},
    b1:{value:glow[1].texture}, b2:{value:glow[2].texture}, b3:{value:glow[3].texture},
    projection:{value:camera.projectionMatrix}, inverseProjection:{value:camera.projectionMatrixInverse},
    atmosphere:{value:new THREE.Vector4(1,1,24,1)},weather:{value:new THREE.Vector2()}, world:{value:camera.matrixWorld}, night:{value:1}, exposure:{value:1},
  }, `
    uniform sampler2D colorMap,depthMap,b0,b1,b2,b3;
    uniform mat4 projection,inverseProjection,world;
    uniform sampler2D skyMap;uniform vec4 skyUV;uniform vec3 airTint,backdrop;uniform float atmospheric;uniform float night,exposure;uniform vec2 weather;uniform vec4 atmosphere;
    vec3 atDepth(vec2 uv){
      return (inverseProjection*vec4(uv*2.-1.,texture2D(depthMap,uv).r*2.-1.,1.)).xyz;
    }
    float contact(vec3 p, vec3 n, float spin){
      vec2 v=vec2(cos(spin),sin(spin)); float occ=0.;
      vec2 toUv=.5*vec2(projection[0].x,projection[1].y);
      for(int j=0;j<14;j++){
        float f=(float(j)+.5)/14., r=.038+.87*f*f; v=mat2(-.737,.676,-.676,-.737)*v;
        vec3 d=atDepth(st+v*r*toUv)-p; float l=length(d);
        occ+=max(0.,(dot(d,n)-.016)/(l+.01)-.07)*max(0.,1.-l/1.32);
      }
      return clamp(1.-occ*.23,.31,1.);
    }
    vec3 reflection(vec3 p,vec3 n,vec3 w,vec3 color,float grain){
      float street=float(abs(w.z-13.4)<1.275 && abs(w.y-.065)<.012);
      float tile=float(abs(w.y+2.49)<.055||abs(w.y+6.03)<.055);
      float sidewalk=float(abs(w.y-.006)<.018 && abs(w.x)<22.0 && (w.z>3.3||w.z< -6.5));
      float amount=street*(.04+.39*weather.x)+tile*.14+sidewalk*(.012+.11*weather.x);
      vec3 wn=mat3(world)*n;
      if(amount<.01||wn.y<.93)return color;
      vec3 dir=reflect(vec3(0.,0.,-1.),n); float distance=.10+grain*.022;
      float rough=.13;
      for(int j=0;j<23;j++){
        vec3 s=p+distance*dir; vec2 uv=(projection*vec4(s,1.)).xy*.5+.5;
        if(any(lessThanEqual(uv,vec2(.002)))||any(greaterThanEqual(uv,vec2(.998))))break;
        vec3 hit=atDepth(uv); float err=hit.z-s.z;
        if(err>0. && err<.085+distance*.12 && (world*vec4(hit,1.)).y>w.y+.06){
          vec2 dx=vec2(projection[0].x,projection[1].y)*(.002+rough*.012*distance);
          vec3 reflected=texture2D(colorMap,uv).rgb*.48+.26*(texture2D(colorMap,uv+dx).rgb+texture2D(colorMap,uv-dx).rgb);
          float fade=1.-smoothstep(4.,11.,distance);
          float border=smoothstep(.002,.047,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
          float facing=1.-max(dot(n,vec3(0.,0.,1.)),0.);
          return mix(color,min(vec3(2.2),reflected),amount*fade*border*(.66+1.4*facing*facing));
        }
        distance=distance*1.15+.066;
      }
      return color;
    }
    void main(){
      vec4 base=texture2D(colorMap,st);
      vec3 p=atDepth(st),w=(world*vec4(p,1.)).xyz;
      vec3 n=normalize(cross(dFdx(p),dFdy(p)));
      if(n.z<0.)n=-n;
      float d=texture2D(depthMap,st).r;
      float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      vec3 c=base.rgb;
      if(d<.9999){c=reflection(p,n,w,c,grain);c*=contact(p,n,grain*6.283185);}
      float path=max(0.,-p.z-atmosphere.z*.59);
      float density=atmosphere.y*(.35+.65*atmosphere.y)*(.014+.018*weather.y);
      float outdoor=.20+.80*smoothstep(-.8,0.,w.y);
      float veil=(1.-exp(-path*density))*(.23+.18*atmosphere.y)*outdoor*float(d<.9999);
      vec3 air=mix(vec3(.24,.245,.25),vec3(.079,.109,.155),night)*atmosphere.w;
      c=mix(c,mix(air,airTint,atmospheric),veil);
      vec3 halo=(texture2D(b0,st).rgb*.11+texture2D(b1,st).rgb*.16+texture2D(b2,st).rgb*.24+texture2D(b3,st).rgb*(.45+.14*weather.y))*atmosphere.x;
      float uncovered=clamp(1.-base.a,0.,1.);
      vec2 offCenter=st*2.-1.;
      c=(c+halo+texture2D(skyMap,st*skyUV.xy+skyUV.zw).rgb*uncovered*atmospheric)
        *(1.-atmospheric*min(.13,.065*dot(offCenter,offCenter)));
      c=max(vec3(0.),c*exposure-.0015);
      c=clamp(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14),0.,1.);
      c=clamp(c+backdrop*uncovered*(1.-atmospheric),0.,1.);
      c=mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
      gl_FragColor=vec4(c+(grain-.5)/255.,1.);
    }`);
  const previews=glStyleOptics(renderer,quad,screen,frame.texture,frame.depthTexture);
  /** 让后处理像素密度与画布一致，分级光晕独立缩小。 */
  function resize(width:number,height:number):void {
    frame.setSize(width,height);wide.setSize(Math.max(1,width>>3),Math.max(1,height>>3));
    for(const [i,level] of glow.entries()){const shift=Math.min(3,i+1);level.setSize(Math.max(1,width>>shift),Math.max(1,height>>shift));}
  }
  /** 渲染线性光照，再按镜头条件组织近景材质、倒影及输出色彩。 */
  function draw(scene:THREE.Scene, night:boolean,wetness=1,haze=0,mode:PreviewMode='natural',previewFrame?:PreviewFrame):void {
    film.uniforms.atmospheric.value=stage.atmospheric?1:0;
    if(mode==='splat'){
      renderer.setRenderTarget(null);scene.background=stage.atmospheric?stage.texture:stage.solid;
      try{renderer.render(scene,camera);}finally{scene.background=null;}
      return;
    }
    renderer.setRenderTarget(frame);renderer.setClearColor(0x000000,0);renderer.render(scene,camera);
    if(mode!=='natural'&&previewFrame){previews.draw(mode,previewFrame);return;}
    quad.material=blur;
    let input=frame;
    for(let i=0;i<3;i++){
      const level=glow[i];
      blur.uniforms.source.value=input.texture;
      blur.uniforms.cut.value=i===0?(hdr?.68:.55):0;
      blur.uniforms.texel.value.set((1.15+i*.44)/input.width,(1.15+i*.44)/input.height);
      renderer.setRenderTarget(level);renderer.render(quad,screen);input=level;
    }
    // 横向、纵向低分辨率高斯散射只作用于亮部，不会软化人物及建筑轮廓。
    quad.material=spread;spread.uniforms.source.value=glow[2].texture;
    spread.uniforms.stepUv.value.set(1.12/wide.width,0);renderer.setRenderTarget(wide);renderer.render(quad,screen);
    spread.uniforms.source.value=wide.texture;spread.uniforms.stepUv.value.set(0,1.12/wide.height);
    renderer.setRenderTarget(glow[3]);renderer.render(quad,screen);
    film.uniforms.weather.value.set(wetness,haze);film.uniforms.night.value=night?1:0;film.uniforms.exposure.value=renderer.toneMappingExposure;
    quad.material=film;renderer.setRenderTarget(null);renderer.render(quad,screen);
  }
  /** 设置亮芯周围的扩散、随景深变化的空气密度和空气受光。 */
  function setAtmosphere(softness:number,air:number,focusDistance:number,illumination:number):void{
    film.uniforms.atmosphere.value.set(softness,air,focusDistance,illumination);
  }
  return {resize,draw,setAtmosphere};
}
