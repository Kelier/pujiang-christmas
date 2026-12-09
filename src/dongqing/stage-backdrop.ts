import {CanvasTexture,Color,LinearFilter,OrthographicCamera,SRGBColorSpace,Vector3,Vector4} from 'three';
import {backdropPalette,type BackdropMode} from './backdrop-palette';

/** 构造低分辨率的连续天幕。相机只更新纹理坐标，换天气或配色才重画纹理。 */
export function stageBackdrop(){
  const canvas=document.createElement('canvas');canvas.width=384;canvas.height=256;
  const ctx=canvas.getContext('2d')!,texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;texture.generateMipmaps=false;texture.minFilter=LinearFilter;texture.magFilter=LinearFilter;
  texture.matrixAutoUpdate=false;texture.name='浦江夜空与街面散射';
  const anchor=new Vector3(),uvTransform=new Vector4(),air=new Color(),solid=new Color();
  let mode:BackdropMode='air',base='#000000',fill='#c4c4c4',dirty=true;
  let lastNight:boolean|undefined,lastHaze=-1,lastGain=-1;
  /** 椭圆光场的中心和宽度以世界尺寸定义，近景与环绕经过同一片空气。 */
  function halo(radiusX:number,radiusY:number,color:string):void{
    ctx.save();ctx.translate(canvas.width/2,canvas.height/2);ctx.scale(radiusX,radiusY);
    const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
    gradient.addColorStop(0,color);gradient.addColorStop(.36,color+'cd');
    gradient.addColorStop(.72,color+'54');gradient.addColorStop(1,color+'00');
    ctx.fillStyle=gradient;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  /** 显式的纯色绕过摄影背景，按界面的 sRGB 原值输出。 */
  function set(hex:string,ambient:string,next:BackdropMode):void{
    if(base===hex&&fill===ambient&&mode===next)return;
    base=hex;fill=ambient;mode=next;solid.set(hex);dirty=true;
  }
  /** 将江面上方的散射中心投影到机位，缩放和拖动时一起移动。 */
  function update(camera:OrthographicCamera,night:boolean,haze:number,gain:number):void{
    if(mode!=='air')return;
    if(dirty||lastNight!==night||lastHaze!==haze||lastGain!==gain){
      const palette=backdropPalette(night,base,fill,haze,gain);
      ctx.fillStyle=palette.rim;ctx.fillRect(0,0,canvas.width,canvas.height);
      halo(161,101,palette.sky);ctx.globalAlpha=.42;halo(124,32,palette.street);ctx.globalAlpha=1;
      air.set(palette.sky).multiplyScalar(1.35+.28*haze);texture.needsUpdate=true;
      dirty=false;lastNight=night;lastHaze=haze;lastGain=gain;
    }
    camera.updateWorldMatrix(true,false);anchor.set(0,2.5,0).project(camera);
    const sx=(camera.right-camera.left)/(camera.zoom*102),sy=(camera.top-camera.bottom)/(camera.zoom*74);
    uvTransform.set(sx,sy,.5-sx*(anchor.x*.5+.5),.5-sy*(anchor.y*.5+.5));
    texture.matrix.set(sx,0,uvTransform.z,0,sy,uvTransform.w,0,0,1);
  }
  return {texture,air,solid,uvTransform,set,update,get atmospheric(){return mode==='air';}};
}
export type StageBackdrop=ReturnType<typeof stageBackdrop>;
