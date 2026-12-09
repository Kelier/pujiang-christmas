import * as THREE from 'three';
import {ModelKit,type Point3} from './kit';

const TAU=Math.PI*2;
const AXIS_RADIUS=16/Math.sqrt(3);
const LEG_AZIMUTH=59*Math.PI/180;
const LINK_LEVELS=[141,164,186,209,231];
const CONCRETE='#bcb8ac',SEAM='#a4a298',STEEL='#969b98';
type Band='silver'|'rose'|'window';
interface Globe {name:string;center:number;radius:number;floors:number[];rose:[number,number];windows:[number,number];sectors:number;}
const GLOBES:Globe[]=[
  {name:'下球',center:93,radius:25,floors:[68,70,74,77,80,82,85.5,89,90,93.5,96.8,100.5,103,107,111,115,117,118],rose:[80,100.5],windows:[89,93.5],sectors:48},
  {name:'上球',center:272.5,radius:22.5,floors:[250,251,253,255,257,259,261.5,263,265,267,270,272.5,276,279.5,283,286.5,290,293,294.4,295],rose:[263,290],windows:[257,267],sectors:48},
  {name:'太空舱',center:342,radius:8,floors:[334,334.6,336,338,340,342,344,346,347.8,349.2,350],rose:[338,347.8],windows:[340,344],sectors:32},
];
const PALETTE:Record<Band,string[]>={
  silver:['#a8a9aa','#b7b8b4','#adadac','#c3c2bc'],
  rose:['#aa5774','#bc6c83','#b76680','#c37c8e','#b25e79'],
  window:['#65566a','#765e70','#514d5c','#846873'],
};

/** 所有塔件使用米制局部坐标，地块统一缩放；正角从 +Z 向 +X。 */
function radial(radius:number,angle:number,y:number):Point3{
  return [radius*Math.sin(angle),y,radius*Math.cos(angle)];
}

/** 放射构件沿周向摆放，门窗的正面与塔轴相背。 */
function ringBox(k:ModelKit,r:number,a:number,y:number,w:number,h:number,d:number,color:string):void{
  k.box(...radial(r,a,y),w,h,d,color,{ry:a,finish:'metal'});
}

/** 盘状构件用起止标高定位，避免把楼层标高误作中心。 */
function drum(k:ModelKit,low:number,high:number,bottomR:number,topR:number,color:string,sides=48,glow=0):void{
  k.cylinder(0,(low+high)/2,0,topR,bottomR,high-low,color,sides,{finish:'metal',glow});
}

/** 球面上指定标高处的半径，用于把玻璃、楼层压条和灯具贴在同一外壳。 */
function shellRadius(g:Globe,y:number):number{
  return Math.sqrt(Math.max(0,g.radius*g.radius-(y-g.center)**2));
}

interface Skin {position:number[];normal:number[];color:number[];}

/** 三角幕墙的接缝保留细折光，顶点法线沿球面过渡。 */
function globeSkin(k:ModelKit,g:Globe):void{
  const skins:Record<Band,Skin>={silver:{position:[],normal:[],color:[]},rose:{position:[],normal:[],color:[]},window:{position:[],normal:[],color:[]}};
  const colors=new Map<string,THREE.Color>();
  /** 玻璃铺在错缝三角网格上，颜色为线性顶点色。 */
  function panel(key:Band,a:Point3,b:Point3,c:Point3,tint:number):void{
    const skin=skins[key],hex=PALETTE[key][tint%PALETTE[key].length];
    let col=colors.get(hex);if(!col){col=new THREE.Color(hex);colors.set(hex,col);}
    for(const p of [a,b,c]){
      skin.position.push(...p);
      skin.normal.push(p[0]/g.radius,(p[1]-g.center)/g.radius,p[2]/g.radius);
      skin.color.push(col.r,col.g,col.b);
    }
  }
  /** 在同一纬圈排布错半格的玻璃顶点。 */
  function vertex(row:number,column:number):Point3{
    const y=g.floors[row];
    return radial(shellRadius(g,y),TAU*(column+(row%2)*.5)/g.sectors,y);
  }
  for(let row=0;row<g.floors.length-1;row++){
    const h=(g.floors[row]+g.floors[row+1])/2;
    const band:Band=h>=g.windows[0]&&h<g.windows[1]?'window':h>=g.rose[0]&&h<g.rose[1]?'rose':'silver';
    for(let i=0;i<g.sectors;i++){
      const j=row%2===0?i:i+1;
      const a=vertex(row,i),b=vertex(row,i+1),c=vertex(row+1,j),d=vertex(row+1,j-1);
      const tint=i*5+row*7+Math.round((1+Math.sin(i*.71+row*.24))*2);
      if(row>0)panel(band,a,b,c,tint);
      if(row<g.floors.length-2)panel(band,a,c,d,tint+(i%4===0?1:0));
      if(band==='rose'){
        k.beam(a,c,.063,'#b0949b',4);k.beam(b,c,.063,'#b0949b',4);
      }
    }
  }
  for(const key of ['silver','rose','window'] as const){
    const skin=skins[key],geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(skin.position,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(skin.normal,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(skin.color,3));
    k.group(g.name+(key==='silver'?' · 银灰金属壳':' · 观景球玻璃'),()=>k.mesh(geo,0,0,0,'#ffffff',{finish:key==='silver'?'metal':'glass'}));
  }
  const bandFloor=g.name==='上球'?[259,263,267]:g.name==='下球'?[90,98]:[340,344];
  for(const y of bandFloor){
    const r=shellRadius(g,y)+.14;
    drum(k,y-.16,y+.16,r,r,'#bfabb0');
    for(let i=0;i<g.sectors;i++){
      const a=TAU*i/g.sectors;
      ringBox(k,r,a,y+.66,.17,.94,.16,'#b1a4a4');
      if(i%2===0)k.sphere(...radial(r+.13,a,y+.13),.13,.11,.13,'#ffc6b3',{glow:1.25});
    }
  }
}

/** 底层圆厅在三脚之间，矮屋顶、退台和门洞提供入口尺度。 */
function entrance(k:ModelKit):void{
  drum(k,0,.46,31,31,'#a59e91',72);
  drum(k,.46,.88,28.2,27.9,'#b8b3a5',72);
  drum(k,.88,5.3,23.4,23.4,'#6e6564',72);
  for(let i=0;i<42;i++){
    const a=TAU*i/42;
    ringBox(k,23.47,a,2.47,2.43,2.90,.22,i%5===0?'#be9d79':'#52656b');
    ringBox(k,23.60,a,2.46,.12,2.90,.22,'#a9a6a0');
    ringBox(k,23.61,a,3.94,2.66,.19,.29,'#bcb4a6');
  }
  drum(k,4.89,5.6,24.5,24.7,'#a4aba9',72);
  drum(k,5.6,7.02,24.7,21.2,'#cdcbc1',72);
  drum(k,7.02,7.37,21.25,21.15,'#9a9e9d',72);
  for(let i=0;i<3;i++){
    const a=LEG_AZIMUTH+TAU*(i+.5)/3;
    ringBox(k,25.7,a,3.48,5.2,.19,3.4,'#a7aaa4');
    for(const sign of [-1,1]){
      const p=radial(26.8,a+sign*.081,1.93);
      k.cylinder(...p,.12,.14,3.02,'#a49d90',8);
    }
  }
}

/** 三根独立承重直筒和旋转半个跨距的斜筒共同托起下球。 */
function frame(k:ModelKit):void{
  for(let i=0;i<3;i++){
    const a=LEG_AZIMUTH+TAU*i/3;
    const c=radial(AXIS_RADIUS,a+Math.PI/3,0);
    k.cylinder(c[0],143,c[2],4.5,4.5,286,CONCRETE,32);
    for(let y=15;y<285;y+=8.4){
      k.cylinder(c[0],y,c[2],4.515,4.515,.10,SEAM,32);
    }
    // 60° 斜撑的顶部位于两根直筒之间，根部与中下段球铰分别落地。
    const topR=AXIS_RADIUS*.5,baseR=topR+(93-1.5)/Math.tan(Math.PI/3);
    const foot=radial(baseR,a,1.5),top=radial(topR,a,93);
    k.cylinder(foot[0],.82,foot[2],5.55,6.24,1.64,'#a8a59e',24);
    k.beam(foot,top,3.5,CONCRETE,28);
    const t=(36-1.5)/(93-1.5),join=radial(THREE.MathUtils.lerp(baseR,topR,t),a,36);
    k.beam(radial(13.0,a,5.3),join,2.05,'#b9b7ad',20);
    k.sphere(...join,5.28,5.28,5.28,'#aaaeb0',{finish:'metal'});
  }
  for(const [i,y] of LINK_LEVELS.entries()){
    k.group('空中联系层 '+(i+1),()=>{
      k.group('空中联系层球冠',()=>k.sphere(0,y,0,5.85,5.85,5.85,'#9b9297',{finish:'metal'}));
      for(let j=0;j<3;j++){
        const a=LEG_AZIMUTH+TAU*j/3,r=AXIS_RADIUS*.5;
        ringBox(k,r+.67,a,y,14.45,3.25,3.0,'#c1b1b1');
        ringBox(k,r+2.17,a,y+.06,10.1,1.31,.12,'#574b58');
        for(let w=-2;w<=2;w++){
          const x=(r+2.28)*Math.sin(a)+w*1.8*Math.cos(a),z=(r+2.28)*Math.cos(a)-w*1.8*Math.sin(a);
          k.box(x,y+.06,z,.16,1.44,.14,'#b4a6a7',{ry:a,finish:'metal'});
        }
      }
    });
  }
  drum(k,282,295,5.7,5.4,CONCRETE);
  drum(k,295,341.5,5.4,5.4,CONCRETE);
  for(let i=0;i<7;i++){
    const y=298+i*5.2;drum(k,y,y+.14,5.41,5.41,SEAM);
  }
}

/** 天线从混凝土塔顶逐级收分，以桁架、检修平台及小截面顶杆勾出轮廓。 */
function antenna(k:ModelKit):void{
  for(const [low,high,r0,r1,cells] of [[350,382,2.65,1.96,8],[382,413,1.99,1.51,8],[413,451,1.52,.86,9]]){
    const sides=4;
    for(let j=0;j<cells;j++){
      const t=j/cells,u=(j+1)/cells,y=THREE.MathUtils.lerp(low,high,t),yy=THREE.MathUtils.lerp(low,high,u);
      const r=THREE.MathUtils.lerp(r0,r1,t),rr=THREE.MathUtils.lerp(r0,r1,u);
      const paint=(j>>1)%2===0?'#d6c7bb':'#a86b69';
      for(let i=0;i<sides;i++){
        const a=Math.PI/4+TAU*i/sides,b=a+TAU/sides;
        const p=radial(r,a,y),q=radial(rr,a,yy);
        k.beam(p,q,.18,paint,6);k.beam(p,radial(r,b,y),.11,STEEL,5);
        k.beam(p,radial(rr,b,yy),.11,paint,5);
      }
    }
    drum(k,low-.22,low+.32,r0*1.25,r0*1.23,'#a1a4a4',20);
  }
  drum(k,349.7,350.8,3.54,3.34,'#b1adab',24);
  drum(k,451,458.2,.85,.64,'#d6c9c2',12);
  drum(k,458.2,464.6,.64,.42,'#aa7978',12);
  drum(k,464.6,467.7,.42,.25,'#ddd1c3',10);
  k.sphere(0,467.74,0,.25,.26,.25,'#e3a094',{glow:1.0});
}

/** 以实际米制建造塔体，地块统一换算到陆家嘴微缩场景的 1:28。 */
export function buildOrientalPearl(k:ModelKit):void{
  k.group('东方明珠 · 地面环厅',()=>entrance(k));
  k.group('东方明珠 · 三筒与斜撑',()=>frame(k));
  for(const globe of GLOBES){
    k.group('东方明珠 · '+globe.name,()=>globeSkin(k,globe));
  }
  k.group('东方明珠 · 发射桅杆',()=>antenna(k));
}
