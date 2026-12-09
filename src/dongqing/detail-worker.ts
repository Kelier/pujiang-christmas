import {loadDetailPack,type DetailInit} from './detail-pack';
import { splitCells } from './detail-cells';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

interface DetailRequest {
  id: number;
  key:string;
  normal:Int16Array|Float32Array;
  normalStride:number;
  partition: boolean;
  position: Float32Array;
  indices: Uint32Array | Uint16Array;
  color: Uint8Array | Float32Array;
  colorStride: number;
}

/** 保留原顶点编号，姿态纹理、窗格色和已有 UV 在两个精度间可以继续共用。 */
async function simplify(request: DetailRequest): Promise<void> {
  const { id, position, indices, color, colorStride } = request;
  await MeshoptSimplifier.ready;
  const original = indices instanceof Uint32Array ? indices : Uint32Array.from(indices);
  // 分开保护法线折角和颜色边界，窗梃与细枝保留连通分量。
  const attributes=new Float32Array(position.length*2);
  const colorUnit=color instanceof Uint8Array?1/255:1;
  const normalUnit=request.normal instanceof Int16Array?1/32767:1;
  for(let i=0;i<position.length/3;i++)for(let c=0;c<3;c++){
    attributes[6*i+c]=colorUnit*color[colorStride*i+c];
    attributes[6*i+3+c]=normalUnit*request.normal[request.normalStride*i+c];
  }
  const levels: Uint32Array[] = [];
  for (const [ratio, error] of [
    [0.49, 0.0035],
    // 全景时每像素至少约 0.03 个场景单位；这一档的几何误差控制在一个像素内。
    [0.14, 0.020],
  ]) {
    const target = 3 * Math.floor((original.length * ratio) / 3);
    const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
      original,
      position,
      3,
      attributes,
      6,
      [0.10, 0.10, 0.10, 0.075, 0.075, 0.075],
      null,
      target,
      error,
      ['ErrorAbsolute', 'Permissive'],
    );
    levels.push(reduced);
  }
  const pages = request.partition ? [original, ...levels].map((level) => splitCells(level, position)) : [];
  const buffers = pages.length ? pages.map((page) => page.indices.buffer) : levels.map((level) => level.buffer);
  self.postMessage({ id, key:request.key,levels, pages }, { transfer: buffers });
}

let pack:Awaited<ReturnType<typeof loadDetailPack>>;
/** 命中发布资产时只解码索引。源码变更后仍可为新几何生成同样的轮廓层级。 */
self.onmessage=async(event:MessageEvent<DetailInit|DetailRequest|{key:string;id:number}>)=>{
  const job=event.data;
  if('init' in job){
    try{pack=await loadDetailPack(job);}catch{pack=undefined;}
    self.postMessage({ready:pack?.keys??[]});
    return;
  }
  try{
    if('position' in job){await simplify(job);return;}
    const result=pack?.decode(job.key);
    if(!result)throw Error('找不到对应网格');
    const buffers=result.pages.length?result.pages.map(p=>p.indices.buffer):result.levels.map(l=>l.buffer);
    self.postMessage({id:job.id,key:job.key,...result},{transfer:buffers});
  }catch{self.postMessage({id:job.id,key:job.key,levels:[],pages:[]});}
};
