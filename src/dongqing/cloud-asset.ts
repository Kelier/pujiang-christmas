import {Matrix4,Quaternion,Vector3} from 'three';

/** 只在选择泼溅时读取点云。离线页面从内嵌的压缩数据走相同的解码路径。 */
export async function loadGaussianAsset():Promise<ArrayBuffer> {
  const embedded=document.getElementById('packedGaussians');
  let compressed:ArrayBuffer;
  if(embedded){
    const raw=atob(embedded.textContent??'');
    const bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    compressed=bytes.buffer;
  }else{
    const url=document.querySelector<HTMLMetaElement>('meta[name="shanghai-cloud"]')?.content;
    if(!url)throw new Error('缺少点云文件地址');
    const response=await fetch(url);
    if(!response.ok)throw new Error('点云文件读取失败 '+response.status);
    compressed=await response.arrayBuffer();
  }
  const signature=new Uint8Array(compressed,0,2);
  if(signature[0]!==0x1f||signature[1]!==0x8b)return compressed;
  const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

/** 将显示中的量化数据写成通用的每点 32 字节 .splat 格式，坐标与材质直接来自同一条记录。 */
export async function downloadGaussians(bytes:ArrayBuffer):Promise<void> {
  const input=new DataView(bytes),count=input.getUint32(8,true),stride=input.getUint32(12,true);
  const positionUnit=input.getFloat32(16,true),scaleUnit=input.getFloat32(20,true);
  const data=new ArrayBuffer(count*32),floats=new Float32Array(data),colors=new Uint8Array(data);
  const normal=new Vector3(),tangent=new Vector3(),bitangent=new Vector3();
  const up=new Vector3(0,1,0),side=new Vector3(1,0,0),basis=new Matrix4(),rotation=new Quaternion();
  for(let row=0;row<count;row++){
    const at=24+row*stride,word=row*8,byte=row*32;
    for(let axis=0;axis<3;axis++)floats[word+axis]=input.getInt16(at+axis*2,true)*positionUnit;
    const first=input.getUint16(at+8,true)*scaleUnit,second=input.getUint16(at+10,true)*scaleUnit;
    floats[word+3]=first;floats[word+4]=second;floats[word+5]=Math.max(.0015,.15*Math.min(first,second));
    let x=input.getInt8(at+6)/127,y=input.getInt8(at+7)/127;
    const z=1-Math.abs(x)-Math.abs(y);
    if(z<0){const oldX=x;x=(1-Math.abs(y))*(x<0?-1:1);y=(1-Math.abs(oldX))*(y<0?-1:1);}
    normal.set(x,y,z).normalize();
    tangent.crossVectors(Math.abs(normal.y)>.92?side:up,normal).normalize();
    bitangent.crossVectors(normal,tangent);
    rotation.setFromRotationMatrix(basis.makeBasis(tangent,bitangent,normal));
    colors[byte+24]=input.getUint8(at+12);colors[byte+25]=input.getUint8(at+13);
    colors[byte+26]=input.getUint8(at+14);colors[byte+27]=input.getUint8(at+15);
    const factor=rotation.w<0?-128:128;
    colors[byte+28]=Math.min(255,Math.round(128+rotation.w*factor));
    colors[byte+29]=Math.min(255,Math.round(128+rotation.x*factor));
    colors[byte+30]=Math.min(255,Math.round(128+rotation.y*factor));
    colors[byte+31]=Math.min(255,Math.round(128+rotation.z*factor));
    // 转码只在手动下载时进行。分段让出主线程，让城市动画和设置面板继续响应。
    if((row&65535)===65535)await new Promise<void>(resolve=>setTimeout(resolve,0));
  }
  const url=URL.createObjectURL(new Blob([data],{type:'application/octet-stream'}));
  const link=document.createElement('a');link.href=url;link.download='Shanghai-Christmas-'+count+'.splat';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
