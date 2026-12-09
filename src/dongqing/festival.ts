import * as THREE from 'three';
import {ModelKit,type Point3} from './kit';
const LEAVES=['#243e30','#31513c','#46674a','#39583d'];
/** 节庆缎带使用连续的双曲面，两条包金边随绸面共同弯折。 */
function bow(k:ModelKit,x:number,y:number,z:number,scale:number):void{
  for(const side of [-1,1]){
    const pos:number[]=[],idx:number[]=[];let last:Point3|undefined;
    for(let i=0;i<=22;i++){
      const a=(2*Math.PI*i)/22,t=i/22;
      const px=x+side*scale*(.49*(1-Math.cos(a))+.045),py=y+scale*(.24*Math.sin(a)+.13*(1-Math.cos(a)));
      const pz=z+scale*(.04+.22*Math.sin(Math.PI*t)),width=scale*(.068+.11*Math.sin(Math.PI*t));
      pos.push(px,py-width,pz-.025*scale,px,py+width,pz+.035*scale);
      if(i){const q=2*i;idx.push(q-2,q-1,q,q,q-1,q+1);}
      const edge:Point3=[px,py+width,pz+.037*scale];if(last)k.beam(last,edge,.011*scale,'#c99a63',5);last=edge;
    }
    const band=new THREE.BufferGeometry();band.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));band.setIndex(idx);band.computeVertexNormals();k.mesh(band,0,0,0,'#a22c36');
    const tail:number[]=[];const faces:number[]=[];
    for(let i=0;i<=9;i++){const t=i/9,xx=x+side*scale*(.02+.49*t+.08*Math.sin(t*5)),yy=y-scale*t*.85,zz=z+scale*(.045+.056*Math.sin(t*6));tail.push(xx-.098*scale,yy-(i===9?.08*scale:0),zz,xx+.098*scale,yy+.022*scale,zz+.018);if(i){const n=i*2;faces.push(n-2,n-1,n,n,n-1,n+1);}}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(tail,3));geo.setIndex(faces);geo.computeVertexNormals();k.mesh(geo,0,0,0,'#ab3440');
  }
  k.sphere(x,y,z+.1*scale,.16*scale,.138*scale,.12*scale,'#9c2734');
}
/** 把松枝、红果与细灯泡编进悬垂的街面装饰。 */
function garland(k:ModelKit,a:Point3,b:Point3,sag:number):void{
  const length=Math.hypot(b[0]-a[0],b[2]-a[2]),count=Math.ceil(length/.095);let previous:Point3|undefined;
  for(let i=0;i<=count;i++){
    const t=i/count,x=THREE.MathUtils.lerp(a[0],b[0],t),y=THREE.MathUtils.lerp(a[1],b[1],t)-4*t*(1-t)*sag,z=THREE.MathUtils.lerp(a[2],b[2],t);
    const p:Point3=[x,y,z];if(previous)k.beam(previous,p,.06,'#2b4335',5);
    k.sphere(x,y-.028+.022*Math.sin(i*3.3),z,.10,.083,.095,LEAVES[i%4]);
    if(i%4===1)k.sphere(x,y-.087,z+.068,.037,.039,.037,i%3?'#a23b38':'#c99a5e');
    if(i%3===0)k.sphere(x,y+.012,z+.095,.025,.025,.025,'#ffe0a0',{glow:2});
    previous=p;
  }
}
/** 百货圆角外檐与塔冠上的灯沿服从同一个建筑平面。 */
export function buildFestivalFront(k:ModelKit,withAtrium=true):void{
  k.group('百货节庆花饰与霓虹商号',()=>{
    const route:Point3[]=[[.18,8.62,1.37],[9.08,8.62,1.37]];
    for(let i=1;i<=14;i++){const a=i*Math.PI/28;route.push([9.08+Math.sin(a)*2.59,8.62,-1.22+Math.cos(a)*2.59]);}
    route.push([11.67,8.62,-5.94]);
    for(let i=1;i<route.length;i++){
      const a=route[i-1],b=route[i],count=Math.ceil(Math.hypot(a[0]-b[0],a[2]-b[2])/.196);
      k.beam(a,b,.020,'#8e7555',5);
      for(let j=0;j<count;j++){const t=j/count;k.sphere(THREE.MathUtils.lerp(a[0],b[0],t),a[1]-.033,THREE.MathUtils.lerp(a[2],b[2],t),.035,.037,.035,'#ffdd99',{glow:2.2});}
    }
    for(let i=0;i<4;i++)garland(k,[.34+i*2.13,4.02,1.36],[.34+(i+1)*2.13,4.02,1.36],.34);
    for(let i=0;i<2;i++)garland(k,[11.63,4.02,-1.25-i*2.17],[11.63,4.02,-1.25-(i+1)*2.17],.28);
    for(const x of [.34,2.47,4.60,6.73,8.86])bow(k,x,4.02,1.48,x===4.60?.67:.31);
    // 铸铁托臂承托外挑的双面搪瓷招牌，夜间能够从街角读到字号。
    const x=.84,z=1.72;
    for(const y of [4.78,7.76])k.beam([x,y,1.16],[x,y,z],.052,'#766344',7);
    k.box(x,6.24,z,.88,3.55,.20,'#ac8755');k.box(x,6.24,z+.113,.76,3.40,.065,'#79332f');
    for(const [i,c] of Array.from('冬青百貨').entries())k.sign(c,x,7.37-i*.754,z+.152,.69,.68,{ink:'#ffdda2',paper:'#79332f',glow:.9});
    for(const xx of [x-.41,x+.41])for(let i=0;i<17;i++)k.sphere(xx,4.66+i*.199,z+.123,.021,.023,.021,'#ffe0a1',{glow:1.8});
    // 一只真正开孔的花环依附玻璃连廊，远景也能看清中心空隙。
    if(!withAtrium)return;
    const cx=-1.39,cy=5.52,cz=2.29;
    for(let i=0;i<60;i++){
      const a=i*2*Math.PI/60,xx=cx+.68*Math.cos(a),yy=cy+.68*Math.sin(a);
      k.sphere(xx,yy,cz,.14,.15,.117,LEAVES[(i*5)%4]);
      if(i%4===0)k.sphere(xx,yy,cz+.103,.042,.041,.041,i%3?'#ba413b':'#dbb06b');
      if(i%3===1)k.sphere(xx+.035,yy+.025,cz+.112,.023,.023,.023,'#ffe0ac',{glow:1.8});
    }
    bow(k,cx,cy+.62,cz+.12,.46);
  });
}
