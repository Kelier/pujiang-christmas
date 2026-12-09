import * as THREE from 'three';
import {ModelKit,type Point3} from './kit';

interface Stall {x:number; z:number; yaw:number;}
const TEA:Stall={x:-5.04,z:7.15,yaw:.70};
const BOOKS:Stall={x:-3.47,z:7.14,yaw:-.35};
const GATE:Stall={x:-7.86,z:6.73,yaw:.32};
const BRASS='#a78654',WOOD='#795a40',ENAMEL='#41584e';

/** 吧台和门墙各有自己的朝向，沿柜台的坐标统一转换到街区。 */
function point(f:Stall,u:number,y:number,n:number):Point3{
  const c=Math.cos(f.yaw),s=Math.sin(f.yaw);
  return [f.x+u*c+n*s,y,f.z-u*s+n*c];
}

/** 局部横板与柜台边缘对齐，可在前后两个方向看到厚度。 */
function plank(k:ModelKit,f:Stall,u:number,y:number,n:number,w:number,h:number,d:number,tone:string):void{
  k.box(...point(f,u,y,n),w,h,d,tone,{ry:f.yaw});
}

/** 在木架下悬搪瓷罩，白色内瓷、裙边与暖色灯芯各占一层。 */
function pendant(k:ModelKit,f:Stall,u:number,y:number,n:number):void{
  const p=point(f,u,y,n);
  k.beam([p[0],1.297,p[2]],[p[0],y+.039,p[2]],.006,'#514938',6);
  k.cylinder(p[0],y+.061,p[2],.023,.031,.064,BRASS,9);
  k.cylinder(...p,.030,.100,.094,ENAMEL,14,{finish:'ceramic'});
  k.cylinder(p[0],y-.049,p[2],.101,.090,.014,'#d6c6a3',14);
  k.cylinder(p[0],y-.061,p[2],.084,.065,.014,'#ffd7a0',12,{glow:.75});
  k.sphere(p[0],y-.071,p[2],.027,.025,.027,'#ffdda3',{glow:1.25});
}

/** 木托盘内的梅花糕用六瓣模、烘色饼顶和红豆点表现。 */
function pastries(k:ModelKit):void{
  const f=TEA;
  plank(k,f,-.336,.618,.207,.35,.033,.224,'#a18155');
  for(const sign of [-1,1])plank(k,f,-.336,.643,.207+sign*.106,.35,.033,.014,WOOD);
  for(let row=0;row<2;row++)for(let col=0;col<3;col++){
    const p=point(f,-.455+col*.118,.667,.154+row*.102);
    k.cylinder(...p,.046,.036,.060,'#a46e45',9);
    for(let j=0;j<5;j++){
      const a=j*2*Math.PI/5;
      k.cylinder(p[0]+.025*Math.cos(a),p[1]+.030,p[2]+.025*Math.sin(a),.023,.020,.020,'#c89662',8);
    }
    k.cylinder(p[0],p[1]+.040,p[2],.020,.021,.009,'#754332',8);
  }
  for(const u of [-.429,-.253]){
    const p=point(f,u,.676,-.109);
    k.cylinder(...p,.054,.054,.173,'#7c8e75',12,{finish:'ceramic'});
    k.cylinder(p[0],p[1]+.013,p[2],.055,.055,.059,'#dac38c',12);
    k.cylinder(p[0],p[1]+.093,p[2],.058,.054,.019,BRASS,12);
  }
}

/** 书摊有倾斜的封面展示架，铜挡条挡住书脚，书页和布面书脊分别建模。 */
function periodicals(k:ModelKit):void{
  const f=BOOKS;
  for(const sign of [-1,1])plank(k,f,sign*.414,.724,.12,.026,.295,.164,BRASS);
  plank(k,f,0,.618,.175,.84,.043,.224,WOOD);
  const covers=['#77513f','#526657','#934e42','#6d6a55'];
  for(let i=0;i<4;i++){
    const u=(i-1.5)*.188,h=.253+(i%3)*.027,tilt=-.19;
    const p=point(f,u,.632+h*.5,.142);
    k.box(...p,.163,h,.035,'#d1ba93',{ry:f.yaw,rx:tilt});
    for(const sign of [-1,1]){
      const c=point(f,u,p[1]+sign*.002,.142+sign*.021);
      k.box(...c,.173,h+.009,.009,covers[i],{ry:f.yaw,rx:tilt,finish:'fabric'});
    }
    const strip=point(f,u,p[1]+.050,.154);
    k.box(...strip,.119,.038,.012,'#c4b088',{ry:f.yaw,rx:tilt});
    const print=point(f,u,p[1]-.044,.177);
    k.box(...print,.093,.070,.008,i%2?'#ba9072':'#8e9b86',{ry:f.yaw,rx:tilt});
  }
  k.beam(point(f,-.435,.683,.23),point(f,.435,.683,.23),.010,BRASS,8);
  for(let j=0;j<4;j++){
    const p=point(f,.48,.616+j*.036,.176);
    k.box(...p,.173,.029,.214,'#d0b89a',{ry:f.yaw+j*.039});
    k.box(p[0],p[1]+.017,p[2],.182,.009,.218,covers[j],{ry:f.yaw+j*.039});
  }
}

/** 原创双色木刻风格的小海报，在纸面上画出雪树、街屋、日期与排版套色。 */
function printedSheet():THREE.MeshBasicMaterial{
  const canvas=document.createElement('canvas');canvas.width=256;canvas.height=352;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#cbbc94';ctx.fillRect(0,0,256,352);
  ctx.strokeStyle='#6a5743';ctx.lineWidth=2;ctx.strokeRect(9,9,238,334);ctx.strokeRect(13,13,230,326);
  ctx.fillStyle='#7c4237';ctx.textAlign='center';ctx.font='bold 35px "Songti SC", serif';ctx.fillText('海 上 冬 市',128,54);
  ctx.font='12px Georgia, serif';ctx.fillText('NANKING ROAD  ·  WINTER FAIR',128,76);
  ctx.fillStyle='#857b61';ctx.fillRect(25,90,206,1);
  ctx.fillStyle='#c2ac82';ctx.fillRect(25,100,206,175);
  ctx.fillStyle='#a96e50';ctx.beginPath();ctx.arc(170,135,23,0,2*Math.PI);ctx.fill();
  const ink='#4b6152';
  for(let i=0;i<5;i++){
    const x=27+39*i,y=204-(i%3)*15;
    ctx.fillStyle=i%2?'#91745a':'#a48763';ctx.fillRect(x,y,42,70);
    ctx.fillRect(x-2,y-5,44,5);ctx.fillRect(x+3,y-10,34,4);
    for(let j=0;j<3;j++)for(let row=0;row<3;row++){ctx.fillStyle=ink;ctx.fillRect(x+5+j*11,y+7+row*15,5,10);}
  }
  for(const [x,bottom,h] of [[66,270,104],[92,271,143],[190,271,71]]){
    ctx.fillStyle=ink;
    for(let j=0;j<3;j++){const y=bottom-h+j*.21*h,hw=h*(.12+j*.044);
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+hw,y+h*.55);ctx.lineTo(x-hw,y+h*.55);ctx.fill();}
    ctx.fillRect(x-2,bottom-20,4,20);
  }
  ctx.fillStyle='#785340';ctx.font='bold 21px "Songti SC", serif';ctx.fillText('十二月 · 南京西路',128,307);
  ctx.font='10px Georgia, serif';ctx.fillText('TEA  /  BOOKS  /  HANDMADE GIFTS',128,327);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const material=new THREE.MeshBasicMaterial({map,alphaTest:.15});material.name='冬市海报 · 原创双色纸印';
  return material;
}

/** 门墙嵌入木边小招贴匣，另侧已有路牌，保留弄堂通道与石柱净空。 */
function entryNotice(k:ModelKit):void{
  const f=GATE,u=.924,y=.66,n=.164,w=.359,h=.489;
  plank(k,f,u,y,n,w+.058,h+.060,.044,WOOD);
  for(const sign of [-1,1]){
    plank(k,f,u+sign*(w/2+.009),y,n+.034,.021,h+.031,.021,BRASS);
    plank(k,f,u,y+sign*(h/2+.010),n+.034,w+.031,.020,.021,BRASS);
  }
  const sheet=new THREE.Mesh(new THREE.PlaneGeometry(w,h),printedSheet());
  sheet.position.set(...point(f,u,y,n+.032));sheet.rotation.y=f.yaw;sheet.name='石库门弄口 · 冬市招贴';
  k.root.add(sheet);
}

/** 与既有两座摊台共用木金属批次；灯、食品与图书均收在既有柜面内。 */
export function buildMarketDetails(k:ModelKit):void{
  for(const f of [TEA,BOOKS]){
    for(const sign of [-1,1]){
      pendant(k,f,sign*.323,1.127,.062);
      k.beam(point(f,sign*.502,.982,-.288),point(f,sign*.502,1.281,.226),.019,WOOD,7);
      k.beam(point(f,sign*.495,1.278,-.264),point(f,sign*.306,1.116,-.264),.014,BRASS,6);
    }
    plank(k,f,0,1.233,-.251,1.036,.073,.050,'#75624a');
    for(const sign of [-1,1])plank(k,f,sign*.474,.462,.320,.028,.107,.023,BRASS);
  }
  pastries(k);periodicals(k);entryNotice(k);
}
