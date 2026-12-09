import {architecturalProbe,coatArchitecturalSurface} from './architectural-surfaces';
import * as THREE from 'three';
import { ModelKit, type PartOptions, type Point3 } from './kit';
import { buildHeritage } from './heritage';
import { buildTempleGarden } from './garden-temple';
import { buildPudong } from './pudong';
import { finishRearGlass } from './rear-quarter';
import { westNanjing } from './rivercity';
import { WUKANG,BANK,CUSTOMS,TEMPLE,GARDEN,STORE,TREE,MARKET_CART,PEARL,JIN,FINANCE,TOWER,parcelPoint,type Plot } from './landmark-plan';

type Plan = readonly [number,number];
interface Front { x:number; z:number; yaw:number; }
const BRASS='#9c8052',IRON='#393c35',SILL='#b6a087',TIMBER='#4e473a';
const LINEN='#c9b798',GLASS='#586a66';
const WRAPS=['#8b5646','#beb18a','#657a72','#9f7956','#745451'];

/** 以模型原地块中心为转轴，保留子物体本身的缩尺、材质和命名。 */
function relocate(root:THREE.Group,object:THREE.Object3D,p:Plot):void{
  const wrap=new THREE.Group();
  wrap.name=object.name+' · 地块';wrap.userData.rigidCityPlot=[...p.at];
  const [x,z]=parcelPoint(p,0,0);
  const yScale=p.height===undefined?p.scale:p.height/new THREE.Box3().setFromObject(object,true).max.y;
  wrap.position.set(x,0,z);wrap.rotation.y=p.yaw;
  wrap.scale.set(p.scale,yScale,p.depthScale??p.scale);
  wrap.add(object);root.add(wrap);
}

/** 将门面局部坐标映射到街屋实际位置。 */
function point(f:Front,u:number,y:number,n:number):Point3{
  const c=Math.cos(f.yaw),s=Math.sin(f.yaw);
  return [f.x+c*u+s*n,y,f.z-s*u+c*n];
}

/** 沿当前立面建门梃、货架和玻璃边框。 */
function part(k:ModelKit,f:Front,u:number,y:number,n:number,w:number,h:number,d:number,color:string,glow=0,finish?:PartOptions['finish']):void{
  k.box(...point(f,u,y,n),w,h,d,color,{ry:f.yaw,glow,finish});
}

/** 为小建筑生成双坡瓦顶、压脊和滴水檐。 */
function pitchedRoof(k:ModelKit,f:Front,w:number,d:number,y:number):void{
  const rise=.34,run=d/2+.11,length=Math.hypot(run,rise);
  for(const dir of [-1,1]){
    const end=dir*w*.50,polygon=[point(f,end,y,-d/2),point(f,end,y,d/2),point(f,end,y+rise,0)];
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(polygon.flat(),3));g.computeVertexNormals();
    k.mesh(g,0,0,0,'#8f755e');
    const side:Front={x:polygon[2][0],z:polygon[2][2],yaw:f.yaw+dir*Math.PI*.5};
    for(let j=0;j<3;j++)part(k,side,0,y+.083+j*.047,.006,.255-.04*j,.019,.015,'#665e4e');
  }
  for(const side of [-1,1]){
    const pos=point(f,0,y+rise/2,side*run/2);
    k.box(...pos,w+.24,.055,length,'#4c5650',{ry:f.yaw,rx:side*Math.atan2(rise,run)});
    const count=Math.ceil(w/.14);
    for(let i=0;i<=count;i++){
      const u=(i/count-.5)*(w+.17);
      k.beam(point(f,u,y+.018,side*run),point(f,u,y+rise+.017,0),.013,i%4?'#68716a':'#555e56',5);
    }
    part(k,f,0,y-.028,side*run,w+.29,.088,.055,'#575b4e');
  }
  part(k,f,0,y+rise+.021,0,w+.22,.065,.088,'#74796a');
}

/** 在窗框后布置书脊、层板和悬吊灯。顾客可从正面和斜侧面观察。 */
function bookcase(k:ModelKit,f:Front,u:number,y:number,n:number,width:number):void{
  for(let shelf=0;shelf<3;shelf++){
    const yy=y+shelf*.17;
    part(k,f,u,yy,n,width,.025,.125,'#6b533c');
    for(let j=0;j<9;j++) {
      const h=.084+((j*7+shelf*3)%5)*.012;
      part(k,f,u+width*((j+.5)/9-.5),yy+.012+h/2,n+.011,width*.078,h,.068,
        WRAPS[(j*3+shelf)%WRAPS.length]);
    }
  }
}

/** 带支杆、拼缝和圆弧垂边的布篷，斜看时能辨清布料的张力与悬挑进深。 */
function canvasAwning(k:ModelKit,f:Front,width:number,y:number,n:number,tone:string):void{
  const strips=Math.max(7,Math.round(width/.16)),sw=width/strips;
  for(let i=0;i<strips;i++){
    const u=-width*.5+sw*(i+.5);
    const col=i%4===0?LINEN:tone;
    k.box(...point(f,u,y-.095,n+.200),sw+.003,.025,.477,col,{ry:f.yaw,rx:.427,finish:'fabric'});
    part(k,f,u,y-.257,n+.420,sw+.003,.137,.028,col,0,'fabric');
    const p=point(f,u,y-.324,n+.416);
    k.sphere(...p,sw*.50,.032,.017,col,{ry:f.yaw,finish:'fabric'});
    if(i%2===0)k.beam(point(f,u-sw*.49,y+.009,n),point(f,u-sw*.49,y-.185,n+.409),.006,'#aa9071',5);
  }
  for(const u of [-width*.44,width*.44])
    k.beam(point(f,u,y-.46,n),point(f,u,y-.192,n+.40),.014,IRON,6);
}

/** 宽度两三米的小铺保留玻璃后的真实进深、墙面阴角、窗帘及屋后服务门。 */
function laneShop(k:ModelKit,f:Front,w:number,d:number,height:number,name:string,variant:number):void{
  const depth=d/2,baseTop=1.16,step=height-baseTop;
  const brick=variant%2?'#896854':'#977762';
  part(k,f,0,.59,-.23,w,1.18,d-.45,'#655343');
  part(k,f,0,(height+baseTop)/2,0,w,step,d,brick);
  for(const side of [-1,1]){
    part(k,f,side*(w/2-.072),.64,depth-.20,.145,1.25,.42,SILL);
    part(k,f,side*(w/2-.072),.10,depth-.095,.177,.16,.27,'#756957');
  }
  part(k,f,0,.18,depth-.12,w-.20,.285,.30,'#72604c');
  part(k,f,0,.70,depth-.402,w-.19,.98,.035,'#aa8057',.16);
  const counterWidth=w*.48,cu=-w*.166;
  bookcase(k,f,cu,.322,depth-.327,counterWidth);
  part(k,f,cu,.304,depth-.07,counterWidth+.08,.088,.26,'#8f7152');
  for(const u of [-w*.395,w*.08,w*.29])part(k,f,u,.67,depth-.047,.035,.891,.049,'#3b4f44');
  part(k,f,0,.922,depth-.047,w-.21,.035,.057,'#3b4f44');
  part(k,f,w*.316,.610,depth-.186,w*.221,.83,.066,'#4e5042');
  part(k,f,w*.316,.757,depth-.144,w*.172,.41,.020,'#806f54',.1);
  part(k,f,w*.26,.56,depth-.12,.017,.112,.025,BRASS);
  const lantern=point(f,-w*.29,.968,depth-.233);
  k.cylinder(lantern[0],lantern[1],lantern[2],.051,.103,.084,'#b49c77',12);
  k.sphere(lantern[0],lantern[1]-.044,lantern[2],.043,.018,.042,'#ffd69a',{glow:.75});
  part(k,f,0,1.16,depth+.009,w+.055,.095,.14,SILL);
  const windows=Math.max(2,Math.floor(w/.68));
  const sill=baseTop+.29,wh=Math.min(.59,step-.35);
  for(const side of [-1,1])for(let j=0;j<windows;j++){
    const u=((j+.5)/windows-.5)*w,ww=w/windows*.62,cy=sill+wh/2;
    part(k,f,u,cy,side*(depth+.010),ww+.075,wh+.072,.068,'#77674f');
    part(k,f,u,cy,side*(depth+.045),ww,wh,.021,(j+variant)%3===0?'#bd935b':GLASS,(j+variant)%3===0?.18:0,'glass');
    part(k,f,u,cy,side*(depth+.067),.024,wh,.028,DARK_FRAME);
    part(k,f,u,cy+wh*.18,side*(depth+.067),ww,.021,.028,DARK_FRAME);
    part(k,f,u,sill-.042,side*(depth+.036),ww+.15,.064,.126,SILL);
    part(k,f,u+ww*.31,cy,side*(depth+.056),ww*.13,wh-.03,.010,LINEN);
    if(j===0&&side===1){
      const planter=point(f,u,sill+.018,depth+.105);
      k.box(...planter,ww*.58,.079,.133,'#83654d',{ry:f.yaw});
      for(let b=0;b<4;b++)k.sphere(...point(f,u+(b-1.5)*.055,sill+.1+(b%2)*.026,depth+.116),
        .085,.088,.067,b%2?'#536340':'#68734b');
    }
  }
  const backDepth=-depth-.019;
  part(k,f,-w*.30,.513,backDepth,.48,.91,.074,'#514a3c');
  part(k,f,-w*.30,.74,backDepth-.043,.32,.28,.016,'#937953',.08);
  for(const dir of [-1,1]){
    const p=point(f,dir*w/2,0,0),side:Front={x:p[0],z:p[2],yaw:f.yaw+dir*Math.PI*.5};
    for(const n of [-1,1]){
      const u=n*d*.238,sw=d*.26,cy=height*.67,hh=.47;
      part(k,side,u,cy,.019,sw+.085,hh+.09,.065,'#7b6a54');
      part(k,side,u,cy,.056,sw,hh,.027,dir>0&&n<0?'#ac9069':GLASS,.0,'glass');
      part(k,side,u,cy,.078,.023,hh,.021,'#595549');
      part(k,side,u,cy+.077,.078,sw,.023,.021,'#595549');
      part(k,side,u,cy-hh*.5-.042,.045,sw+.127,.072,.132,SILL);
    }
    for(let n=0;n<6;n++)part(k,side,-d*.36,.39+n*.158,.014,.143,.031,.042,'#8c7963');
    if(dir>0){
      part(k,side,-d*.095,.523,.018,.372,.84,.058,'#675a46',0,'timber');
      part(k,side,-d*.095,.532,.052,.302,.752,.030,'#796c54',0,'timber');
      for(const h of [.33,.715])part(k,side,-d*.095,h,.075,.234,.196,.012,'#685d48');
      part(k,side,-d*.095+.118,.521,.080,.016,.073,.027,BRASS,0,'metal');
    }
    const gutter=point(side,d*.365,0,.058);
    k.beam([gutter[0],.115,gutter[2]],[gutter[0],height+.018,gutter[2]],.023,'#797762',7);
  }
  part(k,f,0,height-.051,0,w+.13,.099,d+.13,SILL);
  pitchedRoof(k,f,w,d,height);
  part(k,f,-w*.29,height+.315,-d*.19,.22,.51,.211,brick);
  part(k,f,-w*.29,height+.58,-d*.19,.264,.042,.256,'#a19178');
  canvasAwning(k,f,w*.79,1.12,depth+.035,variant%2?'#914d43':'#657362');
  const n=depth+.074;
  part(k,f,0,1.323,n-.031,w*.81,.19,.049,'#4f5341');
  k.sign(name,...point(f,0,1.324,n),w*.71,.136,{ry:f.yaw,ink:'#e3cba1',paper:'#4f5341',glow:.14});
}
const DARK_FRAME='#454638';

/** 沿船首两边铺设顺路收分的石条与排水沟，明确真实的街口。 */
function diagonalStreet(k:ModelKit):void{
  const a:Plan=[-21.42,4.82], b:Plan=[-13.49,6.27];
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),yaw=-Math.atan2(dz,dx);
  const f:Front={x:(a[0]+b[0])/2,z:(a[1]+b[1])/2,yaw};
  for(let row=0;row<3;row++)for(let i=0;i<21;i++){
    const n=.04+(row-1)*.246;
    part(k,f,(i-10)*len/21,.035,n,len/21-.012,.056,.239,
      ['#8a877a','#817d70','#948c7d','#8c887b'][(i*5+row*3)%4]);
  }
  for(const n of [-.341,.435])
    part(k,f,0,.053,n,len,.046,.048,'#6d7066');
  for(const u of [-len*.27,len*.15]){
    part(k,f,u,.066,.368,.36,.012,.108,'#4d544f');
    for(let i=0;i<6;i++)part(k,f,u-.140+i*.055,.076,.367,.012,.009,.103,'#797c6f');
  }
  // 第二条巷道绕过船首，在红砖与市场之间形成窄口。
  const f2:Front={x:-13.51,z:4.58,yaw:-1.07};
  part(k,f2,0,.029,0,4.50,.045,.50,'#938d80');
  for(let i=0;i<18;i++)part(k,f2,(i-8.5)*.249,.055,0,.009,.009,.49,'#76776c');
}

/** 场内开放的茶摊围绕共同空地，柜后是能被侧视看见的独立货架。 */
function marketKiosk(k:ModelKit,f:Front,w:number,tone:string,tea:boolean):void{
  const d=.66;
  part(k,f,0,.055,0,w+.08,.105,d+.09,'#76634f');
  part(k,f,0,.317,-.28,w,.447,.070,'#775f42');
  for(const u of [-w*.48,w*.48])part(k,f,u,.70,0,.065,1.39,.065,BRASS);
  if(tea){
    for(let row=0;row<2;row++)for(let n=0;n<5;n++){
      const p=point(f,(n-2)*.159,.51+row*.255,-.173);
      k.cylinder(...p,.057,.061,.175,n%3?'#9a6c4b':'#8a967d',9);
      k.cylinder(p[0],p[1]+.095,p[2],.062,.064,.026,BRASS,9);
    }
    for(let i=0;i<4;i++){
      const p=point(f,(i-1.5)*.134,.643,.207);
      k.cylinder(...p,.047,.030,.062,'#ddd1ab',10);
    }
    const pot=point(f,w*.29,.631,.15);
    k.sphere(...pot,.081,.070,.073,'#8f6449');
    k.beam([pot[0]-.04,pot[1]+.012,pot[2]],[pot[0]-.103,pot[1]+.071,pot[2]],.020,'#956d51',6);
  }else{
    bookcase(k,f,-.014,.323,-.177,w*.81);
  }
  for(const y of [.36,.62])part(k,f,0,y,-.184,w-.09,.025,.16,'#8d7151');
  part(k,f,0,.32,.197,w-.03,.43,.21,'#6c5540');
  part(k,f,0,.561,.207,w+.052,.054,.33,'#b09570');
  for(const u of [-w*.42,w*.42])part(k,f,u,.32,.315,.029,.40,.026,'#8f7251');
  canvasAwning(k,f,w+.15,1.34,-.205,tone);
  part(k,f,0,1.278,-.105,w+.17,.049,.57,tone);
  for(const u of [-w*.43,w*.43])part(k,f,u,.79,-.28,.034,.86,.047,'#69513c',0,'timber');
  for(const sign of [-1,1]){
    const zz=sign<0?-.326:.314,ry=sign<0?f.yaw+Math.PI:f.yaw;
    k.sign(tea?'桂 花 茶':'旧 书 摊',...point(f,0,.349,zz),w*.60,.130,
      {ry,ink:'#dec697',paper:tea?'#6f4c3d':'#44564b'});
  }
  part(k,f,0,1.01,-.18,w*.67,.092,.040,'#ddb57d',.2);
}

/** 两翼砖墙围成可穿行的石库门弄口。门楣和把手在临街与院内两面均能辨认。 */
function marketEntry(k:ModelKit):void{
  const f:Front={x:-7.86,z:6.73,yaw:.32},span=1.19;
  for(const sign of [-1,1]){
    const u=sign*span*.5;
    part(k,f,u,.759,0,.221,1.50,.448,'#9f735c');
    part(k,f,u,.158,0,.264,.29,.490,'#ab9b83');
    part(k,f,u,1.397,0,.288,.11,.491,'#c1b098');
    for(const face of [-1,1]){
      part(k,f,u,.84,face*.235,.162,1.13,.047,'#bca88b');
      part(k,f,u,.84,face*.262,.103,.92,.031,'#a49075');
      part(k,f,u,.84,face*.282,.067,.82,.020,'#b4a087');
    }
    const wall=u+sign*.332;
    part(k,f,wall,.578,0,.483,1.07,.28,'#936a52');
    for(let j=0;j<9;j++)for(const face of [-1,1]){
      part(k,f,wall,.13+j*.108,face*.145,.483,.009,.012,'#aa8b6d');
      part(k,f,wall+(j%2?.091:-.091),.184+j*.108,face*.145,.012,.103,.012,'#aa8b6d');
    }
    part(k,f,wall,1.143,0,.437,.11,.34,'#aaa28c');
    part(k,f,wall,1.202,0,.466,.042,.373,'#7b8072');
    for(let j=0;j<5;j++)part(k,f,sign*(span*.5-.145-j*.034),.799,-.130,.014,1.19,.017,'#4b594d',0,'metal');
    for(const h of [.42,.93,1.24])part(k,f,sign*(span*.5-.213),h,-.131,.191,.027,.029,'#596454',0,'metal');
  }
  const cornice:[number,number,number,string][]=[
    [1.474,1.54,.061,'#c3b397'],[1.551,1.57,.097,'#a39177'],[1.626,1.68,.053,'#c9bba0'],
    [1.749,1.44,.193,'#807767'],[1.871,1.57,.052,'#adab91'],[1.916,1.64,.047,'#7f8573']];
  for(const [y,w,h,col] of cornice)part(k,f,0,y,0,w,h,.48+(y>1.86?.09:0),col);
  for(const face of [-1,1])k.sign('海 上 冬 市',...point(f,0,1.75,face*.249),.934,.143,
    {ry:f.yaw+(face===1?0:Math.PI),paper:'#5d5948',ink:'#d9c39c',glow:.12});
  part(k,f,-.925,.838,.155,.43,.216,.052,'#435a49');
  k.sign('南京西路',...point(f,-.925,.838,.186),.396,.131,{ry:f.yaw,paper:'#435a49',ink:'#e6deba'});
  for(const sg of [-1,1]){
    const u=sg*.615;
    part(k,f,u,1.236,.282,.073,.114,.10,'#73664f',0,'metal');
    const p=point(f,u,1.211,.367);
    k.sphere(...p,.045,.062,.047,'#f2ce97',{glow:.72});
    k.cylinder(p[0],p[1]+.069,p[2],.025,.058,.027,'#706952',8,{finish:'metal'});
  }
}

/** 参照张园后期石库门里弄的排屋、石门框和混合式山花，沿商业街组织支弄。 */
function lilong(k:ModelKit):void{
  const f:Front={x:1.34,z:2.29,yaw:-.085},w=2.31,d=1.53;
  const bricks=['#946c59','#936953','#a27861','#9e775f','#8e6957'];
  part(k,f,0,.985,0,w,1.94,d,'#9d8772');
  const z=d/2+.009;
  for(const sign of [-1,1]){
    for(let row=0;row<17;row++)for(let col=-1;col<12;col++){
      const l=Math.max(-w/2,-w/2+(col+(row%2)*.5)*.208),r=Math.min(w/2,l+.203,
        -w/2+(col+1+(row%2)*.5)*.208);
      if(r-l<.013)continue;
      part(k,f,(l+r)/2,.099+row*.108,sign*z,r-l-.006,.098,.013,bricks[(col*3+row*2+15)%5]);
    }
    for(const s of [-1,1]){
      const xx=s*.59;
      part(k,f,xx,.549,sign*(z+.036),.468,.942,.062,'#3f4940',0,'timber');
      part(k,f,xx,.533,sign*(z+.074),.015,.889,.023,'#95836b',0,'metal');
      for(const u of [-1,1])part(k,f,xx+u*.281,.606,sign*(z+.056),.084,1.06,.149,SILL);
      part(k,f,xx,1.148,sign*(z+.061),.681,.112,.166,SILL);
      for(const dir of [-1,1])k.beam(point(f,xx+dir*.34,1.20,sign*(z+.105)),
        point(f,xx,1.37,sign*(z+.105)),.044,'#beb39a',6);
      for(const h of [1.53,1.72]){
        part(k,f,xx,h,sign*(z+.019),.442,.154,.028,'#686d61',0,'glass');
        part(k,f,xx,h,sign*(z+.043),.021,.158,.026,'#5d5b4b',0,'timber');
      }
      part(k,f,xx,1.445,sign*(z+.039),.525,.054,.107,SILL);
    }
  }
  pitchedRoof(k,f,w,d,1.97);
  part(k,f,0,2.102,0,.16,.293,d+.069,'#80705e');
  part(k,f,0,2.272,0,.19,.064,d+.107,SILL);
  k.sign('张 园 弄 堂',...point(f,0,1.766,z+.038),.45,.118,{ry:f.yaw,ink:'#e2d5b1',paper:'#49574a'});
}

/** 将寺门与市场通过小块青砖、脚灯和矮墙而非另一个孤立平台串接。 */
function courtyard(k:ModelKit):void{
  const f:Front={x:-4.0,z:6.04,yaw:-.18};
  for(let row=0;row<5;row++)for(let i=0;i<13;i++){
    part(k,f,(i-6)*.47+(row%2)*.18,.036,(row-2)*.277,.461,.051,.266,
      ['#968a79','#a39783','#928b7c','#a29b88'][(7*i+3*row)%4]);
  }
  marketKiosk(k,{x:-5.04,z:7.15,yaw:.70},1.14,'#935447',true);
  marketKiosk(k,{x:-3.47,z:7.14,yaw:-.35},1.27,'#566e5d',false);
  for(const [x,z] of [[-5.77,5.80],[-2.36,6.47]]){
    k.box(x,.14,z,.34,.27,.36,'#886f56');
    k.sphere(x,.39,z,.205,.25,.185,'#526349');
    k.sphere(x+.087,.47,z+.016,.131,.14,.13,'#677454');
    k.box(x,.095,z+.22,.135,.11,.109,'#545b50');
    k.box(x,.104,z+.277,.092,.055,.021,'#ffd59b',{glow:.78});
  }
  for(let i=0;i<8;i++)k.box(-1.55+i*.142,.070,6.95,.139,.12,.32,'#aaa28c');
}

/** 分属图库的玻璃与石材在近景共享对应粗糙度，GLB 保留物理材质。 */
function glassFinish(root:THREE.Group):void {
  const old=new Map<THREE.Material,THREE.Material>();
  const pearlFinishes=new Map<string,THREE.MeshStandardMaterial>();
  const mullion=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.53,metalness:.48,side:THREE.DoubleSide});
  mullion.name='幕墙 · 缎面氧化铝';
  mullion.envMap=architecturalProbe('river');mullion.envMapIntensity=.62;
  root.traverse(obj=>{
    if(!(obj instanceof THREE.Mesh)||Array.isArray(obj.material)||!obj.parent)return;
    const title=obj.parent.name;
    if(title==='幕墙 · 阳极氧化铝框'){obj.material=mullion;return;}
    // 球体的银色覆层是亚光饰面，反射探针只在粉红玻璃带上形成清晰高光。
    const pearlMetal=title.endsWith('银灰金属壳')||title.endsWith('联系层球冠');
    if(pearlMetal||title.endsWith('观景球玻璃')){
      const key=pearlMetal?'东方明珠 · 银灰覆板':'东方明珠 · 玫瑰色镀膜玻璃';
      let material=pearlFinishes.get(key);
      if(!material){
        material=pearlMetal
          ?new THREE.MeshStandardMaterial({vertexColors:true,roughness:.64,metalness:.31,side:THREE.DoubleSide})
          :new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.27,metalness:.21,clearcoat:.43,clearcoatRoughness:.24,side:THREE.DoubleSide});
        material.name=key;
        // 保留连续的弧面反光；工厂屋面使用的重复划痕在微缩球壳上会呈现噪点。
        material.envMap=architecturalProbe('river');material.envMapIntensity=pearlMetal?.61:.93;
        pearlFinishes.set(key,material);
      }
      obj.material=material;return;
    }
    if(title==='武康 · 骑楼与亮房间窗片'){
      const cover=new THREE.MeshPhysicalMaterial({color:0xbdc8b8,roughness:.19,metalness:.23,clearcoat:.77,
        clearcoatRoughness:.135,transparent:true,opacity:.16,depthWrite:false,side:THREE.FrontSide});
      coatArchitecturalSurface(cover,'glass','street',1.24);cover.name='武康 · 室内暖灯前的街面玻璃';
      obj.material=cover;obj.castShadow=false;return;
    }
    if(!title.includes('幕墙镀膜玻璃')&&!title.includes('池水表面')&&!title.includes('外层曲面玻璃'))return;
    const previous=obj.material;
    if(!(previous instanceof THREE.MeshStandardMaterial))return;
    if(title.includes('外层曲面玻璃')){
      obj.material=new THREE.MeshPhysicalMaterial({vertexColors:true,metalness:.22,roughness:.245,clearcoat:.48,clearcoatRoughness:.22,
        transparent:true,opacity:.375,depthWrite:false,side:THREE.FrontSide});
      obj.material.envMap=architecturalProbe('river');obj.material.envMapIntensity=.98;
      obj.material.name='上海中心 · 外层隔热曲面玻璃';obj.castShadow=false;
      return;
    }
    if(title.includes('池水表面')){
      obj.material=new THREE.MeshPhysicalMaterial({vertexColors:true,metalness:.30,roughness:.22,clearcoat:.68,clearcoatRoughness:.16});
      obj.material.envMap=architecturalProbe('street');obj.material.envMapIntensity=.8;
      obj.material.name='豫园 · 青绿池面';obj.castShadow=false;
      return;
    }
    const materialKey=previous;
    if(!old.has(materialKey)){
      const mat=new THREE.MeshPhysicalMaterial({vertexColors:true,roughness:.31,metalness:.32,clearcoat:.40,clearcoatRoughness:.25});
      coatArchitecturalSurface(mat,'glass','river',.97);mat.normalScale.setScalar(.022);mat.name='幕墙 · 镀膜玻璃/金属蒙皮';old.set(materialKey,mat);
    }
    obj.material=old.get(materialKey)!;
  });
}

/** 组织外滩、武康街角、冬季院落和浦东的建筑，不改动车道、堤岸或人物轨迹。 */
export function buildDistricts():THREE.Group {
  const root=new THREE.Group();root.name='上海街坊 · 院落、街角与江岸塔群';
  const original=new ModelKit();
  buildHeritage(original);buildTempleGarden(original);buildPudong(original);
  const assets=original.finish('建筑原型');
  const plots:Record<string,Plot>={'武康大楼':WUKANG,'外滩':BANK,'江海关':CUSTOMS,'静安寺':TEMPLE,'豫园及湖心亭、九曲桥':GARDEN,
    '东方明珠':PEARL,'金茂大厦':JIN,'上海环球金融中心':FINANCE,'上海中心':TOWER};
  for(const obj of [...assets.children]){
    const entry=Object.entries(plots).find(([prefix])=>obj.name.startsWith(prefix));
    if(entry)relocate(root,obj,entry[1]);else{
      if(obj.name.startsWith('和平饭店'))obj.userData.rigidCityPlot=[19.18,3.36];
      root.add(obj);
    }
  }
  for(const obj of [...westNanjing().children]){
    if(obj.name.includes('南京西路街景'))continue;
    const p=obj.name.includes('南京西路百货')?STORE:obj.name.includes('推车')?MARKET_CART:TREE;
    relocate(root,obj,p);
  }
  const infill=new ModelKit();
  infill.group('斜街转角 · 长街与短巷',()=>diagonalStreet(infill));

  infill.group('今雨书局',()=>laneShop(infill,{x:-20.06,z:2.54,yaw:-2.88},2.12,1.32,2.18,'今雨书局',1));
  infill.group('桂香茶栈',()=>laneShop(infill,{x:.49,z:6.39,yaw:.33},1.59,1.50,2.38,'桂香茶栈',0));
  infill.group('水仙绸庄',()=>laneShop(infill,{x:12.58,z:6.47,yaw:.16},1.40,1.62,2.54,'水仙绸庄',1));
  infill.group('华通商社',()=>laneShop(infill,{x:18.98,z:6.67,yaw:.23},2.04,1.25,2.70,'华通商社',0));
  infill.group('冬市石院与小茶摊',()=>courtyard(infill));
  infill.group('南京西路 · 石库门冬市入口',()=>marketEntry(infill));
  infill.group('南京西路支弄 · 张园式砖石门头',()=>lilong(infill));
  const detail=infill.finish('海派街巷的实景细部');
  const rigid:Record<string,Plan>={'今雨书局':[-20.06,2.54],'桂香茶栈':[.49,6.39],'水仙绸庄':[12.58,6.47],
    '华通商社':[18.98,6.67],'南京西路 · 石库门冬市入口':[-7.86,6.73],'南京西路支弄 · 张园式砖石门头':[1.34,2.29],
    '申江旧货仓 · 拱廊咖啡与读报室':[-16.24,-9.55],'浦江书报社 · 圆角办公与临街报刊厅':[17,-9.63],
    '设备后街 · 工务间与货车':[-4.53,-9.64],'跨巷玻璃连廊':[13.19,-9.12]};
  root.add(detail);
  root.traverse(obj=>{if(rigid[obj.name])obj.userData.rigidCityPlot=[...rigid[obj.name]];});
  glassFinish(root);finishRearGlass(root);return root;
}
