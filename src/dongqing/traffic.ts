import * as THREE from 'three';
import {ModelKit} from './kit';
import {buildTaxi,TAXI_SIZE} from './taxi-body';

const HALF=20.16,RADIUS=.68,LEG=2*HALF+Math.PI*RADIUS,LOOP=2*LEG;
const TURN_X=18.56,TURN_WIDTH=2.07,TURN_DEPTH=.408,STRAIGHT=2*TURN_X,TURN_SAMPLES=120;
const TURN_CLOCK=new Float32Array(TURN_SAMPLES+1);
for(let j=1;j<=TURN_SAMPLES;j++){
  const angle=Math.PI*(j-.5)/TURN_SAMPLES;
  const speed=Math.hypot(TURN_WIDTH*Math.cos(angle),TURN_DEPTH*Math.sin(angle));
  const yawRate=TURN_WIDTH*TURN_DEPTH/(speed*speed);
  // 椭圆尽端转角最紧；将转过的角度也计入耗时，防止车原地瞬时甩头。
  TURN_CLOCK[j]=TURN_CLOCK[j-1]+Math.hypot(speed,.72*yawRate)*Math.PI/TURN_SAMPLES;
}
/** 按路程和转向时间反求回转椭圆的参数，单调表在整段动画中复用。 */
function turnAngle(progress:number):number{
  const target=progress*TURN_CLOCK[TURN_SAMPLES];
  let a=0,b=TURN_SAMPLES;
  while(b-a>1){const middle=(a+b)>>1;if(TURN_CLOCK[middle]<=target)a=middle;else b=middle;}
  const t=(target-TURN_CLOCK[a])/(TURN_CLOCK[b]-TURN_CLOCK[a]);
  return (a+t)*Math.PI/TURN_SAMPLES;
}
/** 车道在尽端渐收，回转椭圆让车头和尾厢在接近侧石时沿真实轨迹转向。 */
function track(distance:number):[number,number,number]{
  const d=THREE.MathUtils.euclideanModulo(distance+TURN_X-HALF,LOOP);
  const sign=d<LEG?1:-1,progress=d%LEG;
  if(progress<STRAIGHT){
    const x=-TURN_X+progress,limit=15.9;
    const u=THREE.MathUtils.clamp((Math.abs(x)-limit)/(TURN_X-limit),0,1);
    const lane=RADIUS+(TURN_DEPTH-RADIUS)*u*u*(3-2*u);
    const dz=(TURN_DEPTH-RADIUS)*6*u*(1-u)*Math.sign(x)/(TURN_X-limit);
    return [sign*x,10.40+sign*lane,Math.atan2(sign,sign*dz)];
  }
  const a=turnAngle((progress-STRAIGHT)/(LEG-STRAIGHT));
  return [sign*(TURN_X+TURN_WIDTH*Math.sin(a)),10.40+sign*TURN_DEPTH*Math.cos(a),
    Math.atan2(sign*TURN_WIDTH*Math.cos(a),-sign*TURN_DEPTH*Math.sin(a))];
}
/** 六辆车以独立间距经过街面和尽端回转区，动画头尾在四十八秒处无缝相接。 */
export function taxis():{root:THREE.Group;animate:(time:number)=>void}{
  const root=new THREE.Group();root.name='南京西路 · 上海出租车';
  const cars=Array.from({length:6},(_,i)=>buildTaxi(i));root.add(...cars);
  return {root,animate:(time:number)=>{const phase=time/48,travel=phase*LOOP+1.24*Math.sin(phase*Math.PI*2);
    for(const [i,car] of cars.entries()){const [x,z,heading]=track(travel+LOOP*(i*.158+.061));car.position.set(x,TAXI_SIZE.baseY,z);car.rotation.y=heading;}}};
}
/** 小渡轮缓慢经过两岸，驾驶室和救生圈可从反面观察。 */
export function ferry():{root:THREE.Group;animate:(time:number)=>void}{
  const k=new ModelKit();const hull=new THREE.Shape();hull.moveTo(-1.53,0);hull.quadraticCurveTo(-1.15,-.45,-.71,-.44);hull.lineTo(.94,-.43);hull.quadraticCurveTo(1.39,-.33,1.59,0);hull.quadraticCurveTo(1.31,.36,.94,.42);hull.lineTo(-.8,.43);hull.quadraticCurveTo(-1.32,.35,-1.53,0);
  const g=new THREE.ExtrudeGeometry(hull,{depth:.24,bevelEnabled:true,bevelSize:.047,bevelThickness:.05,bevelSegments:2});g.rotateX(-Math.PI/2);
  k.mesh(g,0,0,0,'#284548');k.box(0,.29,0,2.29,.105,.72,'#dfd1b2');
  k.box(.04,.50,0,1.54,.36,.60,'#d2d0bb');k.box(.05,.715,0,1.71,.07,.72,'#547c76');
  for(const s of [-1,1]){for(let j=0;j<6;j++)k.box(-.58+j*.247,.54,s*.315,.18,.18,.022,'#b9d2c4',{glow:.47});
    for(const x of [-.72,.82])k.mesh(new THREE.TorusGeometry(.071,.020,5,10),x,.42,s*.36,'#cd6545');}
  k.box(.57,.83,0,.38,.19,.40,'#c3c5b4');k.cylinder(-.49,.84,0,.065,.085,.22,'#ba6c4d');
  const root=k.finish('黄浦江夜渡轮');
  return {root,animate:(t:number)=>{const a=t/48*Math.PI*2;root.position.set(Math.sin(a+.40)*14.5,-.63+.019*Math.sin(t*1.6),-1.91+.21*Math.sin(2*a));root.rotation.y=Math.PI*(1-Math.tanh(Math.cos(a+.4)*8))/2;root.rotation.z=.014*Math.sin(t*1.7);}};
}
