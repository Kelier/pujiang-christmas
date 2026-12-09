import {CanvasTexture, StreamDrawUsage, InstancedMesh, MeshBasicMaterial, PlaneGeometry} from 'three';

/** 共用一张透明度纹理，把贴地的近影和逐渐消失的外缘合成一次实例绘制。 */
export function contactShadows(count:number,opacity:number) {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const ctx=canvas.getContext('2d')!,ink=ctx.createRadialGradient(32,32,0,32,32,31);
  ink.addColorStop(0,'rgba(17,20,23,.98)');ink.addColorStop(.33,'rgba(17,20,23,.80)');
  ink.addColorStop(.63,'rgba(17,20,23,.38)');ink.addColorStop(1,'rgba(17,20,23,0)');
  ctx.fillStyle=ink;ctx.fillRect(0,0,64,64);
  const material=new MeshBasicMaterial({map:new CanvasTexture(canvas),transparent:true,opacity,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  const geometry=new PlaneGeometry(1,1);geometry.rotateX(-Math.PI/2);
  const mesh=new InstancedMesh(geometry,material,count);
  mesh.name='近地柔影';mesh.frustumCulled=false;mesh.renderOrder=-1;
  mesh.instanceMatrix.setUsage(StreamDrawUsage);
  /** 直接写水平面的朝向与尺度，避免逐脚分配矩阵或重新上传几何。 */
  function write(index:number,x:number,y:number,z:number,yaw:number,width:number,length:number):void {
    const values=mesh.instanceMatrix.array,at=index*16,cs=Math.cos(yaw),sn=Math.sin(yaw);
    values[at]=cs*width;values[at+2]=-sn*width;values[at+8]=sn*length;values[at+10]=cs*length;
    values[at+12]=x;values[at+13]=y+.0015;values[at+14]=z;
  }
  return {mesh,write};
}
