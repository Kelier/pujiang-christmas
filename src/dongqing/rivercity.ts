import {quayStone} from './quay-stone';
import * as THREE from 'three';
import {ModelKit,type Point3} from './kit';
import {buildQuays,longBlock} from './huangpu-quays';
import {bakedHuangpu} from './huangpu-water';
import {buildBund} from './bund';
import {buildChristmas} from './christmas';
import {buildFestivalFront} from './festival';
import {buildMarketDetails} from './winter-market';

const BRASS='#ac8852',IRON='#415951';
/** 生成独立缩尺街坊，把百货商号、张园式弄口和节庆橱窗接到南京西路。 */
export function westNanjing():THREE.Group{
  const root=new THREE.Group();root.name='南京西路 · 冬季商业街';
  const store=new ModelKit();buildBund(store);buildFestivalFront(store,false);
  const shop=store.finish('南京西路百货');shop.scale.setScalar(.58);shop.position.set(-2.55,.035,5.66);root.add(shop);
  const holiday=new ModelKit();buildChristmas(holiday);const court=holiday.finish('南京西路圣诞陈设');
  for(const feature of [...court.children]){
    if(feature.name.includes('灯柱'))continue;
    if(feature.name.includes('推车')){feature.scale.setScalar(.65);feature.position.set(2.60,.06,4.63);}
    else{feature.scale.setScalar(.78);feature.position.set(1.84,.065,4.0);}
    root.add(feature);
  }
  const small=new ModelKit();small.group('南京西路街牌与圣诞橱窗',()=>{
    small.box(-2.24,.54,7.36,1.08,1.06,.42,'#405747');small.sign('南京西路',-2.24,.67,7.583,1.0,.33,{paper:'#315849',ink:'#f9efd3'});
    small.sign('WEST NANJING RD',-2.24,.38,7.584,.91,.15,{paper:'#315849',ink:'#e3dfc1'});
    for(const x of [-3.36,-1.26,-.13]){
      small.box(x,1.15,5.92,.64,2.30,1.32,'#9d6954');small.box(x,2.39,5.92,.76,.16,1.50,'#bfad8e');
      small.box(x,1.25,6.61,.5,1.24,.09,'#604a3d');
      for(const s of [-1,1])small.box(x+s*.14,1.41,6.675,.22,.53,.024,'#d4a367',{glow:.57});
    }
    small.box(-2.24,2.14,6.64,3.04,.36,.16,'#792e38');
    small.sign('海 上 冬 市',-2.24,2.14,6.735,2.68,.27,{paper:'#762d34',ink:'#f4d5a0',glow:.4});
    for(let i=0;i<26;i++)small.sphere(-3.65+i*.115,1.91,6.72,.032,.035,.032,'#ffde94',{glow:2});
  });root.add(small.finish('南京西路街景'));return root;
}
/** 将两岸铺地、江堤与码头布置在有厚度的双面地块上。 */
function banks(k:ModelKit):void{
  // 两侧的开口一直贯穿石板与结构层，分别露出北岸的格栅竖井与折返楼梯。
  for(const [z,depth] of [[6.51,12.66],[-8.55,9.17]]){
    const lo=z-depth/2,hi=z+depth/2;
    const panels=z<0?[[-22.20,22.20,-10.94,hi],[-20.05,19.90,lo,-10.94]]:[[-22.20,22.20,lo,hi]];
    for(const [left,right,near,far] of panels){
      const x=(left+right)/2,cz=(near+far)/2;
      longBlock(k,x,-.30,cz,right-left,.57,far-near,'#786f62');
      const geo=new THREE.PlaneGeometry(right-left,far-near,Math.max(1,Math.ceil((right-left)/.48)),Math.max(2,Math.ceil((far-near)/1.2)));
      // 在切口两边延续整幅铺地的 UV，使石材接缝连续。
      const uv=geo.attributes.uv;
      for(let i=0;i<uv.count;i++)uv.setXY(i,(left+22.2+uv.getX(i)*(right-left))/44.4,(hi-far+uv.getY(i)*(far-near))/depth);
      const surface=new THREE.Mesh(geo,quayStone(z<0));
      surface.name=z<0?'浦东青灰石板':'浦西旧花岗岩';surface.rotation.x=-Math.PI/2;surface.position.set(x,.006,cz);
      surface.receiveShadow=true;k.root.add(surface);
    }
  }
  for(const [edge,outer] of [[-20.05,-22.2],[19.9,22.2]]){
    const direction=Math.sign(outer-edge),x=edge-direction*.035,z=-10.905;
    // 栏杆固定在保留的楼板上，包边在地坪和下层井口之间闭合。
    k.box((edge+outer)/2,-.034,z,Math.abs(outer-edge),.105,.11,'#ab9570',{finish:'metal'});
    k.box(x,-.034,-12.025,.11,.105,2.23,'#ab9570',{finish:'metal'});
    for(const [a,b] of [[[x,.006,-13.115],[x,.006,z]],[[x,.006,z],[outer,.006,z]]] as [Point3,Point3][]){
      for(let j=0;j<=5;j++){
        const u=j/5,xx=a[0]+(b[0]-a[0])*u,zz=a[2]+(b[2]-a[2])*u;
        k.beam([xx,.02,zz],[xx,.77,zz],j%5===0?.032:.018,'#4e6463',7);
      }
      for(const y of [.22,.74])k.beam([a[0],y,a[2]],[b[0],y,b[2]],y>.5?.029:.016,y>.5?'#ac9168':'#536866',8);
    }
  }
  buildQuays(k);
  longBlock(k,0,-.805,-1.89,44.44,.20,4.17,'#414e4f');
  k.root.add(bakedHuangpu());
}
/** 折纸星灯用前后两片锥面合拢。交替暖金与蜜色折面在灯下仍可分辨。 */
function paperStar(radius:number):THREE.BufferGeometry {
  const vertices:number[]=[],colors:number[]=[];
  const folds=Array.from({length:10},(_,i):Point3=>{
    const a=Math.PI/2+i*Math.PI/5,r=i%2?radius*.43:radius;
    return [Math.cos(a)*r,Math.sin(a)*r,0];
  });
  for(const depth of [-1,1]){
    for(let i=0;i<folds.length;i++){
      const a=folds[i],b=folds[(i+1)%folds.length];
      vertices.push(0,0,depth*radius*.32,...(depth>0?a:b),...(depth>0?b:a));
      const shade=i%2?[1,.79,.42]:[.80,.44,.17];
      colors.push(...shade,...shade,...shade);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();return geometry;
}
/** 铸铁灯臂和分片乳玻璃灯罩围绕原光源中心，夜间仍能辨认压边与腰圈。 */
function boulevardLantern(k:ModelKit,x:number,z:number):void{
  const xx=x+.35,zz=z+.08;
  for(const [h,rt,rb,thickness] of [[.045,.161,.176,.067],[.30,.101,.133,.063],
    [.365,.085,.103,.071],[1.482,.067,.070,.028],[2.306,.073,.072,.045],[2.554,.060,.067,.058]]){
    k.cylinder(x,h,z,rt,rb,thickness,'#5c6054',12,{finish:'metal'});
  }
  // 铸铁挑臂回弯至钟形灯座；下方的斜撑构成小三角桁架。
  const arm:Point3[]=[[x,2.41,z],[x+.049,2.51,z+.014],[x+.13,2.645,z+.033],
    [x+.232,2.762,z+.054],[x+.304,2.78,z+.070],[xx,2.745,zz]];
  for(let i=1;i<arm.length;i++)k.beam(arm[i-1],arm[i],.029,'#415951',8);
  k.beam([x,2.366,z],[x+.20,2.675,z+.05],.015,'#596250',7);
  k.cylinder(xx,2.736,zz,.044,.084,.038,'#53614f',12,{finish:'metal'});
  k.cylinder(xx,2.703,zz,.071,.117,.050,'#526351',12,{finish:'metal'});
  k.cylinder(xx,2.679,zz,.117,.109,.017,'#a49972',12,{finish:'metal'});
  k.cylinder(xx,2.621,zz,.100,.093,.107,'#ffe2ac',8,{glow:1.5});
  k.cylinder(xx,2.547,zz,.093,.060,.043,'#f4cd91',8,{glow:1.0});
  k.cylinder(xx,2.519,zz,.065,.052,.023,'#8c805c',8,{finish:'metal'});
  k.sphere(xx,2.499,zz,.023,.026,.023,'#8c805c',{finish:'metal'});
  for(let j=0;j<4;j++){
    const a=j*Math.PI*.5+.38,dx=Math.cos(a),dz=Math.sin(a);
    k.beam([xx+dx*.100,2.675,zz+dz*.100],[xx+dx*.091,2.567,zz+dz*.091],.0053,BRASS,6);
    k.beam([xx+dx*.091,2.567,zz+dz*.091],[xx+dx*.061,2.524,zz+dz*.061],.0053,BRASS,6);
  }
}

/** 布置双向出租车道、斑马线、站外导向与临街节庆灯串。 */
function boulevard(k:ModelKit):void{
  longBlock(k,0,.037,10.40,44.0,.052,2.55,'#495152');
  for(const z of [9.08,11.73]){
    longBlock(k,0,.078,z,44.12,.10,.14,'#ada899');
    for(let j=0;j<30;j++)k.box(-21.52+j*1.47,.080,z+(z>10?-.11:.11),.97,.012,.045,'#c9b783');
  }
  for(let j=0;j<36;j++)k.box(-21.1+j*1.21,.081,10.40,.55,.019,.047,'#c5c2aa');
  for(const x of [-10.95,4.37,18.15])for(let j=0;j<7;j++)k.box(x,.087,9.36+j*.344,1.04,.019,.173,'#cfcdb9');
  const mainStar=paperStar(.20),smallStar=paperStar(.115);
  for(const [i,x] of [-19,-12,-4,4.4,12.7,20.5].entries()){
    const z=8.56;k.cylinder(x,1.34,z,.056,.091,2.66,IRON,9);k.cylinder(x,.14,z,.14,.18,.27,'#514f44',9);
    boulevardLantern(k,x,z);
    k.box(x+.18,1.84,z,.30,.73,.045,i%2?'#852f36':'#334e40');
    k.sign(i%2?'冬':'沪',x+.18,1.88,z+.026,.23,.36,{paper:i%2?'#852f36':'#334e40',ink:'#f8d496'});
    for(const y of [1.477,2.212])k.beam([x-.014,y,z],[x+.361,y,z],.014,BRASS,7);
    for(const xx of [x+.057,x+.309])k.box(xx,1.84,z+.025,.007,.668,.006,'#b69261');
    if(i===5)continue;
    const nx=[-12,-4,4.4,12.7,20.5][i];let last:Point3=[x,2.55,z];
    for(const t of [.34,.50,.66]){
      const middle=t===.50,xx=x+(nx-x)*t,top=2.55-.32*4*t*(1-t),bottom=top-(middle?.22:.10);
      k.beam([xx,top,z],[xx,bottom,z],.009,BRASS,5);
      k.mesh(middle?mainStar:smallStar,xx,bottom-(middle?.20:.115),z,'#ffde9e',{ry:(i%3-1)*.22,glow:.75});
    }
    for(let j=1;j<=26;j++){const t=j/26,p:Point3=[x+(nx-x)*t,2.55-.32*4*t*(1-t),z];
      k.beam(last,p,.013,'#52634e',5);
      if(j%2===0)k.sphere(p[0],p[1]-.055,z,.036,.051,.036,j%4?'#ffe1a8':'#ffcf88',{glow:1.85});last=p;}
  }
}
/** 建造双岸地面和沿街车行道，地下空间由独立车站模块构建。 */
export function buildWaterfront(k:ModelKit):void{
  k.group('浦江两岸 · 滨江步道',()=>banks(k));
  k.group('南京西路 · 车道与节庆灯饰',()=>{boulevard(k);buildMarketDetails(k);});
}
