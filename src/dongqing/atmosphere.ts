import * as THREE from 'three';
import {ModelKit} from './kit';
import {marketFir} from './tree-lights';
export {riverLights} from './huangpu-water';
export {huangpuFerry} from './huangpu-ferry';
/** 在反向步道设置休息处、成对的冬季枞树以及沿街连续的灯笼。 */
export function buildPromenade(k:ModelKit):void{
  // 灯树摆在汇丰入口外侧的两处前庭，树盆避开沿堤步行环线。
  for(const [i,[x,z,scale]] of [[6.28,2.10,.29],[13.94,1.80,.235]].entries()){
    const planter=new ModelKit();
    marketFir(planter,0,0,2.62,i+4);
    const tree=planter.finish('外滩圣诞枞树 '+(i+1));
    tree.scale.setScalar(scale);tree.position.set(x,.006,z);tree.userData.rigidCityPlot=[x,z];
    k.root.add(tree);
  }
  k.group('浦东滨江 · 圣诞散步道',()=>{
    for(const [i,[x,z,h]] of [[-8.2,-10.97,3.03],[2.1,-11.83,2.49],[12.75,-11.08,2.86],[-17.19,-5.23,2.15]].entries()){
      marketFir(k,x,z,h,i);
    }
    for(let i=0;i<9;i++){
      const x=-19.6+i*4.88,z=-12.34;k.cylinder(x,1.21,z,.037,.062,2.38,'#456058',8);
      k.beam([x,2.34,z],[x+.28,2.34,z],.037,'#aa8d5f');k.sphere(x+.27,2.19,z,.115,.14,.115,'#ffcc8c',{glow:1.7});
      if(i%2===0){
        const xx=i===8?20.96:x+1.58,zz=i===8?-10.47:z+.36;
        // 木条之间真实透空，靠背略后仰，两端铸铁扶手在侧视时呈弧形。
        for(let row=0;row<4;row++)k.box(xx,.423,zz+(row-1.5)*.091,1.37,.055,.078,row%2?'#906547':'#aa7e59');
        for(let row=0;row<3;row++)k.box(xx,.584+row*.093,zz+.172+row*.019,1.37,.074,.044,'#997452',{rx:.18});
        for(const side of [-1,1]){
          const u=xx+.50*side;
          k.beam([u,.052,zz-.16],[u,.393,zz-.092],.029,'#465951',8);
          k.beam([u,.052,zz+.18],[u,.795,zz+.222],.030,'#465951',8);
          k.box(u,.385,zz,.073,.049,.41,'#53635b');
          k.beam([u,.403,zz-.12],[u,.565,zz-.12],.018,'#4a6057',8);
          k.beam([u,.565,zz-.12],[u,.594,zz-.067],.018,'#4a6057',8);
          k.beam([u,.594,zz-.067],[u,.604,zz+.162],.018,'#4a6057',8);
        }
      }
      if(i===8)continue;
      for(let j=0;j<20;j++){const t=j/20,t2=(j+1)/20,yy=(v:number)=>2.32-.31*4*v*(1-v);
        k.beam([x+4.88*t,yy(t),z],[x+4.88*t2,yy(t2),z],.012,'#58674f',5);
        if(j%2===1)k.sphere(x+4.88*t,yy(t)-.042,z,.029,.05,.029,'#ffe4b0',{glow:1.6});}
    }
    const x=-5.91,z=-11.3;k.box(x,.58,z,1.42,1.10,.78,'#456355');k.box(x,1.17,z,1.59,.11,.94,'#a98155');
    for(const s of [-1,1])for(const d of [-1,1])k.box(x+s*.66,1.58,z+d*.30,.047,.78,.048,'#9d7952');
    k.box(x,2.03,z,1.77,.12,1.06,'#813640');k.sign('浦江冬市',x,.75,z-.408,1.14,.28,{ry:Math.PI,paper:'#3a5548',ink:'#f6d29b'});
    k.sign('滨江步道',1.12,1.17,-11.14,1.7,.37,{ry:Math.PI,paper:'#325548',ink:'#f0e4c6'});
    for(const xx of [.51,1.73])k.box(xx,.56,-11.08,.064,1.12,.08,'#586858');

  });
}
const VERDIGRIS='#506861',BRONZE='#9e8458';
/** 小轮渡候船廊在引桥旁围成一处避风空间；售票窗和座椅向江面开放。 */
export function buildFerryShelter(k:ModelKit):void{
  k.group('东岸轮渡 · 候船廊与系船台',()=>{
    const cx=-19.21,cz=-6.37;
    k.box(cx,.095,cz,4.1,.17,1.60,'#88857b');k.box(cx,.165,cz+.80,4.1,.065,.095,'#b9a88b');
    for(const side of [-1,1])for(const x of [-1.92,-.64,.64,1.92]){
      const xx=cx+x,zz=cz+.69*side;
      k.cylinder(xx,.37,zz,.085,.115,.40,VERDIGRIS,8);k.cylinder(xx,1.23,zz,.047,.068,1.59,VERDIGRIS,8);
      k.cylinder(xx,1.90,zz,.087,.064,.16,BRONZE,8);
      for(const dx of [-1,1])k.beam([xx,1.63,zz],[xx+dx*.27,1.975,zz],.019,VERDIGRIS,6);
    }
    for(const side of [-1,1]){
      k.box(cx,2.09,cz+side*.43,4.27,.083,.91,'#67786e',{rx:side*.21,finish:'metal'});
      k.box(cx,1.995,cz+side*.871,4.32,.10,.056,'#8d8b77',{finish:'metal'});
      for(let i=0;i<=22;i++){const x=cx-2.08+i*.189;k.beam([x,2.221,cz],[x,2.035,cz+side*.858],.009,'#8d9a89',5);}
    }
    k.cylinder(cx,2.224,cz,.04,.04,4.32,VERDIGRIS,8,{rz:Math.PI/2});
    k.box(cx+.55,1.16,cz-.66,2.63,1.19,.069,'#58655b');k.box(cx+.58,1.25,cz-.61,2.31,.73,.027,'#ddc9a2');
    k.sign('东昌路渡口',cx+.57,1.42,cz-.575,1.82,.31,{paper:'#ded0b1',ink:'#34554f',font:'"Songti SC",serif'});
    k.sign('HUANGPU  FERRY',cx+.57,1.11,cz-.575,1.60,.15,{paper:'#ded0b1',ink:'#685c49'});
    for(const y of [.60,.73,.85])k.box(cx+.50,y,cz-.40,2.19,.069,.038,'#8c6951',{finish:'timber'});
    k.box(cx+.50,.49,cz-.24,2.23,.076,.36,'#a47c58',{finish:'timber'});
    for(const dx of [-.89,.89])k.box(cx+.5+dx,.33,cz-.24,.08,.28,.25,VERDIGRIS);
    k.box(cx-1.36,.66,cz-.21,.86,.96,.59,'#495b50');
    k.box(cx-1.36,1.18,cz-.16,.95,.084,.72,'#91775b');
    k.sign('船  票',cx-1.35,.77,cz+.092,.61,.28,{paper:'#40554b',ink:'#f2d39f'});
    for(const xx of [cx-.74,cx+.72])k.box(xx,1.946,cz,.59,.046,.15,'#ffdaa0',{glow:1.6});
    for(const xx of [-20.72,-17.23,-3.61,12.25,20.92]){
      k.cylinder(xx,.224,-4.07,.095,.078,.28,'#5b5c50',10);k.cylinder(xx,.377,-4.07,.119,.127,.052,'#957a54',10,{finish:'metal'});
    }
    for(const xx of [-16.13,4.49,15.59]){
      const ring=new THREE.TorusGeometry(.167,.040,7,20);k.mesh(ring,xx,.42,-4.04,'#c86f4a');
      for(const t of [-1,1])k.box(xx+t*.139,.42,-4.005,.061,.088,.066,'#d8cdb7');
    }
  });
}
/** 使光源附近的空气产生局部散射，光晕不参与建筑 GLB 的材质。 */
export function glowTexture():THREE.CanvasTexture{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=96;const c=canvas.getContext('2d')!;
  const fill=c.createRadialGradient(48,48,0,48,48,48);fill.addColorStop(0,'rgba(255,255,255,.60)');fill.addColorStop(.11,'rgba(255,255,255,.40)');fill.addColorStop(.37,'rgba(255,255,255,.13)');fill.addColorStop(1,'rgba(255,255,255,0)');
  c.fillStyle=fill;c.fillRect(0,0,96,96);return new THREE.CanvasTexture(canvas);
}
