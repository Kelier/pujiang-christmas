import {Vector3} from 'three';

/** 每格仅保留最高和最低的实物顶点，供环绕时拟合天际线和展台底边。 */
export function tourFraming(points:Float32Array){
  const cells=new Map<number,[number,number]>();
  for(let i=0;i<points.length;i+=3){
    const key=(Math.round(points[i])+128)*256+Math.round(points[i+2])+128;
    const ends=cells.get(key);
    if(!ends){cells.set(key,[i,i]);continue;}
    if(points[i+1]<points[ends[0]+1])ends[0]=i;
    if(points[i+1]>points[ends[1]+1])ends[1]=i;
  }
  const outline=new Float32Array(cells.size*6);
  let next=0;
  for(const ends of cells.values())for(const i of ends){
    outline[next++]=points[i];outline[next++]=points[i+1];outline[next++]=points[i+2];
  }
  const right=new Vector3(),up=new Vector3();
  const shot={target:new Vector3(),direction:new Vector3(),span:1,width:1};
  /** 将稀疏轮廓投影到当前观察平面，全程复用向量，构图随方位和俯仰连续变化。 */
  function sample(yaw:number,tilt:number){
    const sin=Math.sin(yaw),cos=Math.cos(yaw),elevation=Math.sin(tilt),horizontal=Math.cos(tilt);
    right.set(cos,0,-sin);shot.direction.set(horizontal*sin,elevation,horizontal*cos);
    up.crossVectors(shot.direction,right);
    let left=Infinity,bottom=Infinity,top=-Infinity,edge=-Infinity;
    for(let i=0;i<outline.length;i+=3){
      const x=outline[i],z=outline[i+2];
      const u=right.x*x+right.z*z,v=up.x*x+up.y*outline[i+1]+up.z*z;
      left=Math.min(left,u);edge=Math.max(edge,u);bottom=Math.min(bottom,v);top=Math.max(top,v);
    }
    shot.target.copy(right).multiplyScalar((edge+left)*.5).addScaledVector(up,(top+bottom)*.5).addScaledVector(shot.direction,1.15);
    shot.width=(edge-left)*1.085;shot.span=(top-bottom)*1.085;
    return shot;
  }
  return {sample,right,up};
}
