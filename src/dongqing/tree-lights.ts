import * as THREE from 'three';
import {type ModelKit,type Point3} from './kit';

const TAU=Math.PI*2;
const WIRE='#494e3c';
const COLORS=['#ffd694','#f85e4e','#ffdf9d','#46ceb1','#ffd694','#83c7ff','#ffd694','#e87082','#58ba88'];
const GLASS=new THREE.SphereGeometry(.031,6,4).scale(.91,1.24,.91);
const SMALL_GLASS=new THREE.SphereGeometry(.020,6,4).scale(.94,1.18,.94);

/** 电线沿树形分段走线，按真实线长等距布灯，转过树背也能看到完整的彩灯。 */
export function threadTreeLights(kit:ModelKit,path:Point3[],spacing:number,phase:number,small=false):void{
  let remaining=spacing*.43,index=phase;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2];
    const length=Math.hypot(dx,dy,dz);
    if(length<.0001)continue;
    kit.beam(a,b,small?.004:.007,WIRE,4);
    for(;remaining<=length;remaining+=spacing){
      const t=remaining/length;
      kit.mesh(small?SMALL_GLASS:GLASS,a[0]+t*dx,a[1]+t*dy-.014,a[2]+t*dz,COLORS[index%COLORS.length],{glow:2.5});
      index++;
    }
    remaining-=length;
  }
}

/** 根据真实枝段的起止点建立法向截面，灯线绕在树皮外侧，随分叉改变方向。 */
export function wrapTreeBranch(kit:ModelKit,start:Point3,end:Point3,r0:number,r1:number,turns:number,seed:number):void{
  const a=new THREE.Vector3(...start),axis=new THREE.Vector3(...end).sub(a).normalize();
  const u=new THREE.Vector3(1,0,0);
  if(Math.abs(axis.x)>.94)u.set(0,0,1);
  u.addScaledVector(axis,-axis.dot(u)).normalize();
  const v=new THREE.Vector3().crossVectors(axis,u),path:Point3[]=[];
  const count=Math.ceil(turns*8);
  for(let i=0;i<=count;i++){
    const t=i/count,angle=seed*.63+t*TAU*turns,r=THREE.MathUtils.lerp(r0,r1,t)+.015;
    const cu=r*Math.cos(angle),sv=r*Math.sin(angle);
    path.push([start[0]+(end[0]-start[0])*t+u.x*cu+v.x*sv,start[1]+(end[1]-start[1])*t+u.y*cu+v.y*sv,start[2]+(end[2]-start[2])*t+u.z*cu+v.z*sv]);
  }
  threadTreeLights(kit,path,r0>.08?.233:.214,seed);
}

/** 双岸冬市的盆栽枞树。灯线沿真实的分层枝檐绕行，保留冠尖与分枝之间的暗面。 */
export function marketFir(kit:ModelKit,x:number,z:number,h:number,seed:number):void{
  const layers=10;
  kit.cylinder(x,.16,z,.40,.46,.30,'#795c44',14);
  kit.cylinder(x,.30,z,.419,.412,.039,'#ae9264',14,{finish:'metal'});
  kit.cylinder(x,.46,z,.089,.115,.42,'#66523c',8);
  const tiers:{top:number;base:number;radius:number}[]=[];
  for(let i=0;i<layers;i++){
    const t=i/layers,radius=(1-t)*h*.225+.033,center=.58+t*h*.82,depth=h*(.21-.08*t);
    kit.cylinder(x,center,z,.025,radius,depth,['#214a3c','#355e46','#426947'][(seed+i)%3],11,{ry:i*.72});
    tiers.push({top:center+depth*.5,base:center-depth*.5,radius});
  }
  const path:Point3[]=[],turns=4.55,steps=116;
  for(let i=0;i<=steps;i++){
    const t=i/steps,angle=seed+t*turns*TAU;
    const y=THREE.MathUtils.lerp(tiers[0].base+.045,tiers[layers-1].top-.045,t)-.031*Math.sin(3*angle)**2;
    let r=.028;
    for(const tier of tiers){
      if(y>=tier.base&&y<=tier.top)r=Math.max(r,THREE.MathUtils.lerp(tier.radius,.025,(y-tier.base)/(tier.top-tier.base)));
    }
    // 电线略离开针叶外沿，灯珠在层层下垂的枝梢之外可见。
    path.push([x+(r+.036)*Math.cos(angle),y,z+(r+.036)*Math.sin(angle)]);
  }
  threadTreeLights(kit,path,.20,seed);
  const top=tiers[layers-1].top+.052,star=new THREE.Shape();
  for(let i=0;i<10;i++){
    const a=Math.PI/2+i*Math.PI/5,r=i%2===0?.141:.061;
    if(i===0)star.moveTo(r*Math.cos(a),r*Math.sin(a));else star.lineTo(r*Math.cos(a),r*Math.sin(a));
  }
  star.closePath();
  const decoration=new THREE.ExtrudeGeometry(star,{depth:.029,bevelEnabled:true,bevelThickness:.012,bevelSize:.009,bevelSegments:1});
  kit.mesh(decoration,x,top,z,'#ffe0a0',{glow:2,ry:seed*.31});
}
