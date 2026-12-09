/** 天幕、定向主光、现场灯具是独立光源；柔光和薄雾属于成像与空气。 */
export type SourceChannel='ambient'|'directional'|'practical';
export type LightChannel=SourceChannel|'softness'|'mist';
export interface LightMix {
  ambient:number;directional:number;practical:number;softness:number;mist:number;
  solo:SourceChannel|null;
}
export interface SourceGains {ambient:number;directional:number;practical:number;}
export const DEFAULT_LIGHT_MIX:Readonly<LightMix>={ambient:1,directional:1,practical:1,softness:1,mist:1,solo:null};
export const SOURCE_CHANNELS:readonly SourceChannel[]=['ambient','directional','practical'];
export const LIGHT_CHANNELS:readonly LightChannel[]=[...SOURCE_CHANNELS,'softness','mist'];
export const LIGHT_LABELS:Record<LightChannel,[string,string]>={
  ambient:['环境光','天空与周围建筑的反射光'],directional:['方向光','月光或夕照，决定投影方向'],
  practical:['局部灯','街灯点光、橱窗与站台灯'],softness:['柔光','柔化投影边缘与灯光晕圈'],mist:['空气薄雾','拉开近景与远景的层次']
};

/** 恢复上次换引擎前的调光台，对早期快照中缺失的数值使用当前缺省量。 */
export function restoreLightMix(saved?:Partial<LightMix>):LightMix{
  const mix={...DEFAULT_LIGHT_MIX};
  for(const key of LIGHT_CHANNELS){
    const value=saved?.[key];
    if(typeof value==='number'&&Number.isFinite(value))mix[key]=Math.max(0,Math.min(2,value));
  }
  if(saved?.solo&&SOURCE_CHANNELS.includes(saved.solo))mix.solo=saved.solo;
  return mix;
}

/** 独看一类光源时保留其他推子的数值，以便直接回到原先的组合。 */
export function sourceGains(mix:LightMix):SourceGains{
  return {ambient:!mix.solo||mix.solo==='ambient'?mix.ambient:0,directional:!mix.solo||mix.solo==='directional'?mix.directional:0,
    practical:!mix.solo||mix.solo==='practical'?mix.practical:0};
}
