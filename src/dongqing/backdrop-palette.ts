export const COLOR_KEY='pujiang.scene-colors';
export type BackdropMode='air'|'solid';
export interface ColorPreferences{background?:string;ambient?:string;mode?:BackdropMode}

/** 读取旧版 RGB 时保留用户明确选过的纯色，新访客采用夜景渐变。 */
export function readColors():ColorPreferences{
  const requested=new URLSearchParams(location.search).get('backdrop');
  const result:ColorPreferences={};
  try{
    const saved=JSON.parse(localStorage.getItem(COLOR_KEY)??'{}');
    for(const key of ['background','ambient'] as const){
      if(typeof saved?.[key]==='string'&&/^#[\da-f]{6}$/i.test(saved[key]))result[key]=saved[key].toLowerCase();
    }
    if(saved?.mode==='air'||saved?.mode==='solid')result.mode=saved.mode;
    else if(result.background)result.mode='solid';
  }catch{/* 禁用本地存储时仍能使用预览链接。 */}
  if(requested==='air'||requested==='solid')result.mode=requested;
  return result;
}

/** 画布材质与开场点云共用同一组墨色、天光和沿街灯色。 */
export function backdropPalette(night:boolean,base:string,ambient:string,cover:number,gain:number){
  /** 在 sRGB 调色样本中加入天气、底色及天光偏色，生成可直接绘制的 CSS 色值。 */
  function shade(rgb:number[],lift:number):string{
    const channels=rgb.map((v,i)=>{
      const fill=parseInt(ambient.slice(1+i*2,3+i*2),16)/255;
      const tint=parseInt(base.slice(1+i*2,3+i*2),16);
      const value=v*(.77+.23*fill/.77)*(.74+.26*Math.min(1.8,gain))*(1+lift*cover);
      return Math.round(Math.min(255,value+tint*(1-value/255))).toString(16).padStart(2,'0');
    });
    return '#'+channels.join('');
  }
  return {rim:shade(night?[29,33,40]:[42,42,47],.13),sky:shade(night?[54,62,74]:[75,75,84],.25),
    street:shade(night?[66,61,57]:[95,82,73],.17)};
}

/** 让加载画面的 CSS 颜色接近入夜曝光后的实景输出。 */
export function nightDisplay(hex:string):string{
  let encoded='#';
  for(let i=0;i<3;i++){
    const s=parseInt(hex.slice(1+2*i,3+2*i),16)/255;
    const linear=s<=.04045?s/12.92:((s+.055)/1.055)**2.4;
    const x=Math.max(0,linear*1.16-.0015),f=Math.min(1,x*(2.51*x+.03)/(x*(2.43*x+.59)+.14));
    const v=f<=.0031308?12.92*f:1.055*f**(1/2.4)-.055;
    encoded+=Math.round(255*v).toString(16).padStart(2,'0');
  }
  return encoded;
}
