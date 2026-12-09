import { MeshoptDecoder } from 'meshoptimizer/decoder';
import type { DetailCell } from './detail-cells';

interface PackedLevel { count:number; length:number; cells:DetailCell[]; }
interface PackedEntry { key:string; partition:boolean; levels:PackedLevel[]; }
export interface DetailInit { init:true; url:string; embedded:string; version:string; }

/** 在工作线程解压发布时烘好的索引。每次只展开当前网格，保留其原始顶点及姿态属性。 */
export async function loadDetailPack(request:DetailInit){
  if(!request.embedded&&!request.url)return;
  let response:Response;
  if(request.embedded){
    const raw=atob(request.embedded);
    response=new Response(Uint8Array.from(raw,ch=>ch.charCodeAt(0)));
  }else{
    response=await fetch(request.url);
    if(!response.ok)return;
  }
  if(!response.body)return;
  const data=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const headerSize=new DataView(data).getUint32(0,true);
  const header=JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,headerSize))) as {version:string;entries:PackedEntry[]};
  if(header.version!==request.version)return;
  let offset=4+headerSize;
  const entries=new Map(header.entries.map(entry=>{
    const levels=entry.levels.map(level=>{
      const bytes=new Uint8Array(data,offset,level.length);
      offset+=level.length;return {level,bytes};
    });
    return [entry.key,{partition:entry.partition,levels}] as const;
  }));
  if(offset!==data.byteLength)throw Error('轮廓索引长度不符');
  await MeshoptDecoder.ready;
  /** 将单个分区的索引直接写进可转交给 GPU 的连续缓冲区。 */
  function decode(key:string){
    const entry=entries.get(key);
    if(!entry)return;
    const pages=entry.levels.map(({level,bytes})=>{
      const indices=new Uint32Array(level.count);
      MeshoptDecoder.decodeIndexSequence(new Uint8Array(indices.buffer),indices.length,4,bytes);
      return {indices,cells:level.cells};
    });
    return {levels:pages.slice(entry.partition?1:0).map(p=>p.indices),pages:entry.partition?pages:[]};
  }
  return {keys:[...entries.keys()],decode};
}
