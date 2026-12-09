import {coatArchitecturalSurface} from './architectural-surfaces';
import * as THREE from "three";
import { ModelKit } from "./kit";

type Point = [number, number, number];
type PlanPoint = [number, number];

interface Facet {
  x: number;
  z: number;
  yaw: number;
  width: number;
  side: "front" | "arc" | "right" | "rear" | "left";
  slot: number;
}

const LEFT = 0.31;
const RIGHT = 11.43;
const FRONT = 1.13;
const BACK = -5.89;
const CORNER_RADIUS = 2.35;
const LIMESTONE = "#aa957e";
const PALE_STONE = "#c5b192";
const DEEP_STONE = "#796d60";
const DARK_BRONZE = "#393831";
const BRONZE = "#776845";
const POLISHED = "#b79c63";
const COPPER = "#44675c";
const DARK_COPPER = "#304d45";
const ROOM_TONES = ["#bc8a58","#796245","#504d43","#aa7a4c","#595447","#c59863"];
const GLAZING = ["#5f5848","#8e6d4b","#4a4c43","#cf9855","#635746","#997754","#5e5145","#b8844f"];
const STONE_VARIANTS = ["#a4917e","#b09b81","#a08e7c","#b5a089"];
const TOWER_X = 8.66;
const TOWER_Z = -1.45;

/** 从面板局部坐标变换到世界空间。u 沿立面，n 沿其外法线。 */
function onFace(f: Facet, u: number, y: number, n = 0): Point {
  const c = Math.cos(f.yaw), s = Math.sin(f.yaw);
  return [f.x+c*u+s*n,y,f.z-s*u+c*n];
}

/** 放置与环形街角或直立面相切的构件。 */
function panel(k: ModelKit, f: Facet, u: number, y: number, n: number,
  width: number, height: number, depth: number, color: string, glow = 0): void {
  const [x, yy, z] = onFace(f,u,y,n);
  k.box(x,yy,z,width,height,depth,color,{ry:f.yaw,glow});
}

/** 拼出与楼板同心的外轮廓，弧段在斜视和俯视时保留真实曲率。 */
function footprint(amount = 0): PlanPoint[] {
  const cx = RIGHT-CORNER_RADIUS, cz = FRONT-CORNER_RADIUS, r = CORNER_RADIUS+amount;
  const outline: PlanPoint[] = [[LEFT-amount, FRONT+amount]];
  for (let i=0;i<=18;i++) {
    const a = i*Math.PI/36;
    outline.push([cx+Math.sin(a)*r,cz+Math.cos(a)*r]);
  }
  outline.push([RIGHT+amount,BACK-amount],[LEFT-amount,BACK-amount]);
  return outline;
}

/** 从两个封闭轮廓生成具有独立面法线的台阶、檐口和收分屋顶。 */
function loft(k: ModelKit, low: PlanPoint[], high: PlanPoint[], y0: number, y1: number, color: string): void {
  const positions: number[] = [], uv: number[] = [];
  const avg = (ring: PlanPoint[]): PlanPoint => [
    ring.reduce((s,p)=>s+p[0],0)/ring.length,ring.reduce((s,p)=>s+p[1],0)/ring.length
  ];
  const c0=avg(low), c1=avg(high);
  /** 写入独立三角面，防止角线被平滑掉。 */
  const triangle = (a: Point,b: Point,c: Point): void => {
    positions.push(...a,...b,...c);
    uv.push(0,0,1,0,1,1);
  };
  for (let i=0;i<low.length;i++) {
    const j=(i+1)%low.length;
    const p: Point=[low[i][0],y0,low[i][1]], q: Point=[low[j][0],y0,low[j][1]];
    const r: Point=[high[j][0],y1,high[j][1]], s: Point=[high[i][0],y1,high[i][1]];
    triangle(p,q,r); triangle(p,r,s);
    triangle([c1[0],y1,c1[1]],s,r); triangle([c0[0],y0,c0[1]],q,p);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  geometry.computeVertexNormals();
  k.mesh(geometry,0,0,0,color);
}

/** 设置外轮廓平行的实心楼板。 */
function belt(k: ModelKit, y: number, height: number, outset: number, tone: string): void {
  const line = footprint(outset);
  loft(k,line,line,y,y+height,tone);
}

/** 分割沿街、圆角与背街四侧开间，圆角开间采用每三十度一道的弦面。 */
function bays(): Facet[] {
  const list: Facet[]=[];
  /** 以入口顺时针方向建立直墙开间，统一窗与门的局部轴向。 */
  const line=(ax:number,az:number,bx:number,bz:number,count:number,side:Facet["side"]):void=>{
    const dx=bx-ax,dz=bz-az;
    for(let i=0;i<count;i++) {
      const t=(i+.5)/count;
      list.push({x:ax+dx*t,z:az+dz*t,yaw:Math.atan2(-dz,dx),width:Math.hypot(dx,dz)/count,side,slot:i});
    }
  };
  const cx=RIGHT-CORNER_RADIUS,cz=FRONT-CORNER_RADIUS;
  line(LEFT,FRONT,cx,FRONT,5,"front");
  for(let i=0;i<3;i++) {
    const a=i*Math.PI/6,b=(i+1)*Math.PI/6;
    list.push({x:cx+(Math.sin(a)+Math.sin(b))*CORNER_RADIUS/2,
      z:cz+(Math.cos(a)+Math.cos(b))*CORNER_RADIUS/2,yaw:(a+b)/2,
      width:2*CORNER_RADIUS*Math.sin((b-a)/2),side:"arc",slot:i});
  }
  line(RIGHT,cz,RIGHT,BACK,3,"right");
  line(RIGHT,BACK,LEFT,BACK,7,"rear");
  line(LEFT,BACK,LEFT,FRONT,4,"left");
  return list;
}

/** 小型礼盒由折纸盒、双向丝带和结扣组成。 */
function gift(k: ModelKit,f: Facet,u: number,y: number,n: number,w: number,h: number,color: string): void {
  panel(k,f,u,y+h/2,n,w,h,w*.75,color);
  panel(k,f,u,y+h/2,n+.003,w*.14,h+.012,w*.77,POLISHED);
  panel(k,f,u,y+h+.008,n,w+.009,.016,w*.12,"#d0ad6d");
  const p=onFace(f,u,y+h+.035,n);
  k.sphere(...p,.047,.024,.024,"#d4ac62");
}

/** 陈列柜中的节日松枝、手提包和穿大衣的模特以真实轮廓露出。 */
function merchandise(k: ModelKit,f: Facet,variant: number): void {
  const u=-f.width*.15,n=-.197;
  if(variant%3===0){
    const [x,,z]=onFace(f,u,0,n);
    k.cylinder(x,.51,z,.054,.074,.26,"#896349",8);
    const branchTones=["#263e31","#34563d","#446445"];
    for(let j=0;j<3;j++) k.cylinder(x,.70+j*.19,z,.014,.251-j*.053,.49-j*.044,branchTones[j],9);
    k.sphere(x,1.285,z,.056,.065,.046,"#e1bc73",{glow:.17});
    for(let j=0;j<6;j++) {
      const a=j*2.18;
      k.sphere(x+Math.cos(a)*(.145-.009*j),.68+j*.072,z+Math.sin(a)*(.145-.009*j),
        .031,.034,.031,j%2?"#b59155":"#a74e43",{glow:.05});
    }
    gift(k,f,.17,.335,-.11,.22,.18,"#864b43");
    gift(k,f,.32,.335,-.18,.14,.13,"#507567");
  } else if(variant%3===1){
    const [x,,z]=onFace(f,-.05,0,n);
    k.cylinder(x,.406,z,.131,.151,.055,BRONZE,12);
    k.cylinder(x,.58,z,.018,.018,.32,DARK_BRONZE,8);
    k.cylinder(x,.88,z,.123,.189,.53,"#92523e",10,{ry:f.yaw});
    k.sphere(x,1.128,z,.155,.145,.098,"#ac6b48",{ry:f.yaw});
    k.cylinder(x,1.26,z,.052,.048,.13,"#c29b76",8);
    k.sphere(x,1.37,z,.079,.105,.07,"#c5a482");
    for(const side of [-1,1]) {
      k.beam(onFace(f,-.05+side*.118,1.155,n),onFace(f,-.05+side*.18,.87,n+.033),.043,"#9a5f44",7);
    }
    panel(k,f,-.037,1.14,n+.093,.057,.245,.022,"#365e56");
    gift(k,f,.35,.335,-.18,.155,.126,"#506c59");
  } else {
    for(let i=0;i<3;i++){
      const xloc=(i-1)*.25;
      panel(k,f,xloc,.42+i*.065,-.225,.24,.18+i*.13,.22,"#907650");
      gift(k,f,xloc,.51+i*.13,-.225,.169,.118,["#627e72","#894f45","#bd9a65"][i]);
    }
  }
}

/** 入口占用圆角中央一跨，两翼橱窗的陈列位于框后，与外墙保持真实深度。 */
function storefront(k: ModelKit,f: Facet,index: number): void {
  const w=f.width, street=f.side!=="rear" && (f.side!=="left" || f.slot>0);
  panel(k,f,-w/2,.18,0,.23,.36,.27,DEEP_STONE);
  panel(k,f,-w/2,1.16,-.008,.19,1.77,.235,LIMESTONE);
  panel(k,f,-w/2,2.13,0,.255,.19,.31,PALE_STONE);
  panel(k,f,-w/2,1.15,.126,.048,1.49,.029,BRONZE);
  panel(k,f,0,.22,-.13,w-.19,.35,.56,"#6d6356");
  panel(k,f,0,.352,-.067,w-.19,.083,.39,"#a59076");
  if (!street) {
    const metal=f.slot%3===1;
    panel(k,f,0,1.24,-.164,w-.25,1.72,.075,metal?"#555850":"#625d52");
    if(metal) {
      for(let j=0;j<8;j++) panel(k,f,0,.48+j*.19,-.12,w-.28,.022,.024,"#77786b");
    } else {
      panel(k,f,0,1.43,-.111,w-.42,.74,.034,"#4c5b57");
      panel(k,f,0,1.43,-.085,.034,.76,.034,"#77786d");
      panel(k,f,0,1.40,-.084,w-.41,.043,.035,"#77786d");
    }
    return;
  }
  for(const s of [-1,1]) panel(k,f,s*(w/2-.102),1.23,-.12,.057,1.75,.47,DARK_BRONZE);
  const door=f.side==="arc" && f.slot===1;
  if(door){
    for(const s of [-1,1]) {
      const center=s*(w-.24)*.246;
      panel(k,f,center,1.04,-.20,(w-.26)*.5,1.64,.061,"#4e5046");
      panel(k,f,center,1.21,-.161,(w-.36)*.42,1.13,.021,"#7d7862");
      panel(k,f,center,.51,-.152,(w-.36)*.42,.28,.027,"#62563d");
      panel(k,f,s*.095,.99,-.104,.027,.295,.051,POLISHED);
    }
    panel(k,f,0,1.971,-.159,w-.24,.297,.066,"#ba9869",.20);
    for(let j=-2;j<=2;j++) k.beam(onFace(f,0,1.843,-.115),onFace(f,j*.172,2.10,-.115),.013,DARK_BRONZE,6);
  } else {
    panel(k,f,0,1.23,-.44,w-.20,1.78,.06,ROOM_TONES[index%ROOM_TONES.length],.115);
    panel(k,f,0,.348,-.26,w-.23,.068,.39,"#b39871");
    panel(k,f,0,1.838,-.445,w-.28,.15,.030,"#9c8263");
    for(const s of [-1,1]) panel(k,f,s*(w*.40),1.13,-.35,.065,1.35,.09,"#705840");
    merchandise(k,f,index);
    if(f.side==='front'||f.side==='left'){
      // 橱窗背后的丝绒帘和端部搪瓷灯，不能用玻璃色块覆盖模特。
      drape(k,f,-w*.39,.44,1.73,-.31,w*.24,-1,index%2?'#8e5550':'#556e65');
      for(const side of [-1,1]){
        const p=onFace(f,side*w*.28,1.77,-.15);
        k.cylinder(...p,.046,.103,.093,'#8c7757',10,{finish:'metal'});
        k.cylinder(p[0],p[1]-.047,p[2],.092,.074,.018,'#ffdfab',10,{glow:.75});
      }
      panel(k,f,0,.361,.081,w-.14,.083,.199,BRONZE);
    }
    panel(k,f,0,1.81,-.031,w-.20,.036,.057,BRONZE);
    panel(k,f,0,1.96,-.045,w-.26,.211,.023,"#a08c68",.13);
    for(const s of [-1,1]) panel(k,f,s*w*.202,1.965,-.022,.023,.23,.033,BRONZE);
    const [lx,,lz]=onFace(f,0,0,-.22);
    k.sphere(lx,2.056,lz,.049,.022,.04,"#ffdaa2",{glow:.85});
  }
  for(const s of [-1,1]) panel(k,f,s*(w/2-.122),1.195,.029,.034,1.77,.050,POLISHED);
  panel(k,f,0,.402,.022,w-.20,.039,.064,BRONZE);
  panel(k,f,0,2.123,.019,w-.19,.067,.078,DARK_BRONZE);
}

/** 褶皱从布帘轨自然垂到帘脚，束腰向墙垛收紧，适用于各朝向窗洞。 */
function drape(k:ModelKit,f:Facet,u:number,bottom:number,top:number,n:number,width:number,side:number,color:string):void{
  const vertices:number[]=[],indices:number[]=[],columns=12;
  for(const [level,height] of [0,.34,.69,1].entries()){
    const spread=[.66,.48,.77,1][level];
    for(let i=0;i<=columns;i++){
      const t=i/columns,fold=Math.cos(t*Math.PI*6);
      vertices.push(...onFace(f,u-side*t*width*spread,
        bottom+height*(top-bottom)+(level===0?.021*(1-fold)+.065*t:0),
        n+.033*fold*(.55+spread*.45)+.034*Math.sin(t*Math.PI)));
      if(level>0&&i>0){const b=level*(columns+1)+i;indices.push(b-1,b-columns-2,b,b,b-columns-2,b-columns-1);}
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geometry.setIndex(indices);
  geometry.computeVertexNormals();k.mesh(geometry,0,0,0,color,{finish:'fabric'});
}

/** 窗后近墙以顶灯实际位置绘出渐弱的漫反射，灯具和窗框本身仍是独立立体构件。 */
function litWall(k:ModelKit,f:Facet,base:number,w:number,uLight:number,shade:string,lit:boolean):void{
  const vertices:number[]=[],colors:number[]=[],indices:number[]=[];
  const shadow=new THREE.Color(shade),warm=new THREE.Color(lit?'#f9c385':'#81705c');
  for(let j=0;j<=6;j++)for(let i=0;i<=8;i++){
    const t=i/8,v=j/6,u=(t-.5)*w;
    const dx=(u-uLight)/(w*(.32+.23*v)),dy=(v-.78)/.68;
    const light=(lit?.88:.28)*Math.exp(-1.48*(dx*dx+dy*dy))*(.48+.52*Math.sin(t*Math.PI));
    const c=shadow.clone().lerp(warm,light);
    vertices.push(...onFace(f,u,base+.074+v*.961,-.417));
    colors.push(c.r,c.g,c.b);
    if(i&&j){const b=j*9+i;indices.push(b-10,b-9,b-1,b-1,b-9,b);}
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();k.mesh(geometry,0,0,0,'#ffffff',{glow:.25});
}

/** 百货楼上窗后有帘轨、层板、灯绳和磨砂灯罩，亮窗按开间错落分布。 */
function visibleRoom(k:ModelKit,f:Facet,index:number,storey:number,w:number,base:number):void{
  const pattern=(index*3+storey*5+Math.floor(index/3))%8;
  const illuminated=pattern!==1&&pattern!==6;
  const lampU=f.width*(pattern%2?.16:-.17);
  litWall(k,f,base,w,lampU,['#634c40','#343b37','#5b463b','#655041'][pattern%4],illuminated);
  for(const side of [-1,1])panel(k,f,side*(w/2-.019),base+.55,-.26,.041,.98,.35,'#695342');
  panel(k,f,0,base+.096,-.26,w,.053,.35,'#a08467');
  panel(k,f,0,base+1.01,-.26,w,.046,.35,'#655747');
  if(pattern===1||pattern===5){
    const bottom=base+(pattern===1?.44:.69);
    panel(k,f,0,(bottom+base+.99)/2,-.217,w*.93,base+.99-bottom,.026,pattern===1?'#797462':'#b4a082');
    panel(k,f,0,bottom,-.205,w*.94,.023,.042,'#665a47');
    for(let y=bottom+.058;y<base+.98;y+=.076)panel(k,f,0,y,-.195,w*.92,.010,.014,'#928269');
  }else{
    const fabric=pattern%3===0?'#955b50':pattern%3===2?'#a79779':'#586d60';
    for(const side of [-1,1])drape(k,f,side*(w/2-.055),base+.13,base+.99,-.24,w*(side<0?.24:.19),side,fabric);
  }
  if(illuminated){
    const p=onFace(f,lampU,base+.777,-.335);
    k.cylinder(p[0],base+.925,p[2],.010,.010,.148,DARK_BRONZE,5);
    k.cylinder(p[0],base+.838,p[2],.025,.061,.053,'#948461',8,{finish:'metal'});
    k.cylinder(...p,.054,.115,.092,'#edc99b',12,{glow:.50});
    k.cylinder(p[0],base+.725,p[2],.101,.079,.024,'#ffdfae',12,{glow:.75});
  }
  if(storey<2&&(pattern===2||pattern===3||pattern===7)){
    // 临窗的呢帽与皮具留在室内，不会压到正面钢窗格。
    const shelfY=base+.278;
    panel(k,f,0,shelfY,-.282,w*.71,.036,.137,'#856b50');
    for(const side of [-1,1])panel(k,f,side*w*.274,base+.20,-.324,.027,.13,.042,BRONZE);
    if(pattern===2){
      for(let j=0;j<3;j++){
        const p=onFace(f,(j-1)*w*.18,shelfY+.053,-.275);
        k.cylinder(...p,.106,.111,.017,'#535748',13);
        k.sphere(p[0],p[1]+.040,p[2],.070,.057,.066,['#a07955','#98725e','#596d61'][j]);
      }
    }else{
      for(const [j,color] of ['#865f48','#56695b'].entries()){
        const u=(j-.54)*w*.28,y=shelfY+.109;
        panel(k,f,u,y,-.29,.215,.181,.104,color);
        for(const sign of [-1,1])k.beam(onFace(f,u+sign*.059,y+.088,-.284),onFace(f,u+sign*.048,y+.157,-.284),.010,BRONZE,6);
        k.beam(onFace(f,u-.048,y+.157,-.284),onFace(f,u+.048,y+.157,-.284),.010,BRONZE,6);
        panel(k,f,u,y+.04,-.229,.031,.022,.009,POLISHED);
      }
    }
  }
  const panes=f.side==='arc'?2:3;
  for(let i=1;i<panes;i++)panel(k,f,(i/panes-.5)*w,base+.548,-.083,.029,.91,.073,'#5b4c3c');
  if((index+storey)%3===0)panel(k,f,0,base+.392,-.083,w-.044,.023,.045,'#72604a');
}

/** 从石材窗洞、暗色侧衬和分扇暖窗搭建每一层窗墙。 */
function upperBay(k: ModelKit,f: Facet,index: number,storey: number): void {
  const w=f.width, base=2.77+storey*1.395, mid=base+.55;
  const street=f.side==="arc"||f.side==="right"||f.side==="front";
  const niche=w-(street?.31:.355);
  const dark=GLAZING[(storey*3+index*5)%GLAZING.length];
  const lit = dark==="#cf9855"||dark==="#b8844f"||dark==="#8e6d4b";
  if(f.side==='front'||f.side==='left'||f.side==='arc'){
    visibleRoom(k,f,index,storey,niche,base);
  }else{
    panel(k,f,0,mid,-.142,niche,.98,.042,DARK_BRONZE);
    const panes=3;
    for(let j=0;j<panes;j++){
      const u=(j-(panes-1)/2)*(niche-.061)/panes;
      const col=GLAZING[(storey*3+index*5+(j===0&&index%4===0?1:0))%GLAZING.length];
      panel(k,f,u,mid,-.11,(niche-.067)/panes-.028,.893,.025,col,lit?.235:.055);
    }
  }
  // 窗洞内衬在斜视时盖住侧向缝隙，阴影和玻璃分平面。
  for(const s of [-1,1]){
    panel(k,f,s*niche/2,mid,-.061,.035,1.006,.18,DEEP_STONE);
    panel(k,f,s*(niche/2-.026),mid,-.075,.03,.976,.059,BRONZE);
  }
  panel(k,f,0,base+.72,-.069,niche-.051,.039,.068,"#5c5746");
  panel(k,f,0,base+.071,-.012,niche+.088,.092,.19,PALE_STONE);
  panel(k,f,0,base+1.052,-.012,niche+.079,.086,.175,DEEP_STONE);
  panel(k,f,0,base+1.203,-.02,w-.10,.252,.156,STONE_VARIANTS[(index+storey)%4]);
  if(street && (index%2===0||f.side==="arc")) {
    const plate=niche*.59;
    panel(k,f,0,base+1.204,.067,plate,.151,.033,"#84785f");
    for(let j=-1;j<=1;j++)panel(k,f,j*.058,base+1.209,.091,.019,.071+(1-Math.abs(j))*.045,.019,POLISHED);
  }
  const pilaster=w-niche;
  panel(k,f,-w/2,base+.585,.012,pilaster,1.415,.24,LIMESTONE);
  if(street){
    panel(k,f,-w/2,base+.591,.138,pilaster*.68,1.401,.062,"#b5a287");
    for(const s of [-1,1]) panel(k,f,-w/2+s*pilaster*.17,base+.60,.173,.019,1.23,.023,"#97866e");
  }
  for(const mortarY of [base+.16,base+.89])panel(k,f,-w/2,mortarY,.146,pilaster*.80,.012,.077,"#907e69");
}

/** 生成四边切角的对称钟楼轮廓，第一道墙面朝向街口正面。 */
function octagon(cx: number, cz: number, half: number, cut: number): PlanPoint[] {
  return [[cx-half+cut,cz+half],[cx+half-cut,cz+half],[cx+half,cz+half-cut],[cx+half,cz-half+cut],
    [cx+half-cut,cz-half],[cx-half+cut,cz-half],[cx-half,cz-half+cut],[cx-half,cz+half-cut]];
}

/** 设置铜绿屋面的逐层收分和各转角立缝。 */
function crownTier(k: ModelKit,r0: number,r1: number,cut0: number,cut1: number,y0: number,y1: number,body: string,seams=false): void {
  const low=octagon(TOWER_X,TOWER_Z,r0,cut0), high=octagon(TOWER_X,TOWER_Z,r1,cut1);
  loft(k,low,high,y0,y1,body);
  if(!seams)return;
  for(let i=0;i<8;i++) {
    const j=(i+1)%8;
    const n=i%2===0?6:3;
    for(let q=0;q<n;q++) {
      const t=q/n;
      const a:Point=[low[i][0]*(1-t)+low[j][0]*t,y0+.008,low[i][1]*(1-t)+low[j][1]*t];
      const b:Point=[high[i][0]*(1-t)+high[j][0]*t,y1+.008,high[i][1]*(1-t)+high[j][1]*t];
      k.beam(a,b,q===0?.026:.011,q===0?"#709080":"#527369",6);
    }
  }
}

/** 钟面各层向外错开，显示独立的分钟刻度、指针和铜质表圈。 */
function clock(k: ModelKit,f:Facet,y:number):void {
  const r=.548;
  /** 用圆片制作面向当前立面的同心钟壳。 */
  const disc=(radius:number,offset:number,color:string,glow=0):void=>{
    const at=onFace(f,0,y,offset);
    k.mesh(new THREE.CircleGeometry(radius,48),...at,color,{ry:f.yaw,glow});
  };
  disc(r+.052,.046,"#4d493c");disc(r+.025,.054,POLISHED);disc(r,.062,"#766f58");
  disc(r-.030,.068,"#d9c8a2",.36);
  for(let i=0;i<60;i++){
    const a=i*Math.PI/30, major=i%5===0, end=r*.885, begin=end-(major?.074:.025);
    k.beam(onFace(f,Math.sin(a)*begin,y+Math.cos(a)*begin,.078),onFace(f,Math.sin(a)*end,y+Math.cos(a)*end,.078),
      major?.014:.006,major?DARK_BRONZE:"#88785a",5);
  }
  k.beam(onFace(f,0,y,.092),onFace(f,-.222,y+.141,.092),.025,"#39382f",7);
  k.beam(onFace(f,-.045,y+.045,.104),onFace(f,.238,y+.280,.104),.017,"#39382f",7);
  disc(.037,.12,BRONZE);
}

/** 四面钟楼下设通风百叶，屋面由切角八面的铜瓦、灯亭和避雷尖顶组成。 */
function clockTower(k: ModelKit): void {
  crownTier(k,1.88,1.82,.38,.34,8.58,8.91,DEEP_STONE);
  crownTier(k,1.85,1.85,.35,.35,8.91,9.055,PALE_STONE);
  crownTier(k,1.68,1.68,.31,.31,9.05,10.20,"#8f7e68");
  crownTier(k,1.76,1.70,.35,.32,10.14,10.31,PALE_STONE);
  crownTier(k,1.49,1.49,.28,.28,10.31,11.72,"#a18f73");
  for(let i=0;i<4;i++) {
    const yaw=i*Math.PI/2;
    const makeFace=(r:number):Facet=>({x:TOWER_X+Math.sin(yaw)*r,z:TOWER_Z+Math.cos(yaw)*r,width:2.7,yaw,side:"front",slot:i});
    const low=makeFace(1.68), face=makeFace(1.49);
    for(const s of [-1,0,1]){
      panel(k,low,s*.67,9.60,.003,.52,.74,.045,"#4e554a");
      for(let j=0;j<6;j++)panel(k,low,s*.67,9.31+j*.109,.041,.48,.045,.070,"#83785e");
    }
    for(const s of [-1,1]){
      panel(k,low,s*1.26,9.61,.028,.143,1.06,.104,"#bdab8d");
      panel(k,face,s*1.13,11.01,.032,.144,1.38,.135,PALE_STONE);
      panel(k,face,s*1.13,11.47,.102,.064,.39,.037,POLISHED);
    }
    clock(k,face,11.015);
  }
  crownTier(k,1.53,1.59,.28,.30,11.71,11.79,"#8e806b");
  crownTier(k,1.64,1.64,.32,.32,11.79,11.895,PALE_STONE);
  crownTier(k,1.72,1.72,.32,.32,11.895,11.98,DARK_COPPER);
  crownTier(k,1.72,1.52,.32,.29,11.98,12.19,COPPER,true);
  crownTier(k,1.52,.81,.29,.20,12.19,13.48,"#395c53",true);
  crownTier(k,.82,.61,.20,.15,13.48,13.77,COPPER,true);
  crownTier(k,.64,.64,.155,.155,13.77,13.86,"#658074");
  crownTier(k,.485,.485,.12,.12,13.86,14.39,"#93866a");
  for(let i=0;i<4;i++){
    const yaw=i*Math.PI/2;
    const f:Facet={x:TOWER_X+Math.sin(yaw)*.487,z:TOWER_Z+Math.cos(yaw)*.487,width:.74,yaw,side:"front",slot:i};
    panel(k,f,0,14.124,.007,.53,.369,.027,"#c7af78",.35);
    for(const col of [-.185,0,.185])panel(k,f,col,14.124,.030,.028,.37,.040,DARK_COPPER);
  }
  crownTier(k,.60,.60,.14,.14,14.38,14.46,DARK_COPPER);
  crownTier(k,.60,.082,.14,.025,14.46,15.03,COPPER,true);
  k.sphere(TOWER_X,15.075,TOWER_Z,.102,.109,.102,POLISHED);
  k.cylinder(TOWER_X,15.31,TOWER_Z,.008,.039,.424,BRONZE,8);
}

/** 折面玻璃天窗、通风口与排水构件使背面和屋顶也有可信尺度。 */
function roofPlant(k: ModelKit): void {
  k.box(3.42,8.86,-3.37,4.30,.23,1.63,"#605d53");
  const y=8.968,w=4.20,cx=3.42,cz=-3.37,d=.78,lift=.365;
  for(const side of [-1,1]) {
    const pitch=side*Math.atan2(lift,d);
    k.box(cx,y+lift*.51,cz+side*d/2,w,.037,Math.hypot(lift,d),"#566b68",{rx:pitch});
    for(let i=0;i<=10;i++){
      const x=cx-w/2+i*w/10;
      k.beam([x,y,cz+side*d],[x,y+lift,cz],.020,"#66766c",6);
    }
    k.beam([cx-w/2,y+lift/2,cz+side*d/2],[cx+w/2,y+lift/2,cz+side*d/2],.018,DARK_COPPER,6);
  }
  k.beam([cx-w/2,y+lift,cz],[cx+w/2,y+lift,cz],.028,POLISHED,6);
  for(let j=0;j<3;j++) {
    const x=1.27+j*.49;
    k.cylinder(x,9.04,-5.17,.16,.17,.57,"#687069",12);
    k.cylinder(x,9.33,-5.17,.145,.157,.069,"#3e4845",12);
    k.cylinder(x,9.40,-5.17,.188,.216,.077,"#8b9081",12);
  }
  for(const z of [-5.58,.64])for(let j=0;j<6;j++){
    const x=LEFT+.78+j*1.51;
    if(z>0&&x>7.2)continue;
    k.box(x,8.744,z,1.43,.020,.072,"#817a67");
  }
}

/** 设置正立面百货商号、截角檐下吊灯和入口前拱形的黄铜遮雨篷。 */
function canopy(k: ModelKit,faces: Facet[]):void{
  for(const f of faces) {
    if(f.side!=="arc")continue;
    panel(k,f,0,2.29,.110,f.width+.052,.088,.47,"#546257");
    panel(k,f,0,2.25,.333,f.width+.063,.075,.056,BRONZE);
    for(const u of [-.39,0,.39]){
      const p=onFace(f,u*f.width,2.201,.232);
      k.sphere(...p,.030,.020,.029,"#ffe3a1",{glow:1.15});
    }
    k.beam(onFace(f,-f.width*.39,2.48,-.008),onFace(f,-f.width*.39,2.319,.33),.014,BRONZE,6);
  }
  const f:Facet={x:4.60,z:FRONT,yaw:0,width:4.18,side:"front",slot:0};
  panel(k,f,0,2.462,.10,4.20,.42,.13,DARK_COPPER);
  for(const dy of [-.194,.194])panel(k,f,0,2.462+dy,.174,4.27,.035,.035,POLISHED);
  k.sign("冬青百货",4.60,2.464,FRONT+.183,3.53,.325,{ink:"#f0d39a",paper:"#35483e",font:"Songti SC, Noto Serif CJK SC, serif",glow:.16});
  const x0=LEFT+.11,x1=RIGHT-CORNER_RADIUS-.13,cells=12,pitch=(x1-x0)/cells;
  const rail:[number,number][]=[[.08,2.30],[.35,2.318],[.69,2.291],[.99,2.207],[1.10,2.124]];
  for(const [n,y] of [[.091,2.289],[.665,2.276],[1.102,2.119],[1.105,1.987]]){
    panel(k,{...f,x:(x0+x1)/2},0,y,n,x1-x0+.080,n>1?.048:.027,.048,n>1?'#8e7856':DARK_COPPER);
  }
  for(let i=0;i<=cells;i++){
    const x=x0+i*pitch;
    for(let j=1;j<rail.length;j++)k.beam([x,rail[j-1][1],FRONT+rail[j-1][0]],[x,rail[j][1],FRONT+rail[j][0]],.022,'#92794f',6);
    k.box(x,2.052,FRONT+1.108,.035,.137,.047,'#a28a61');
    if(i<cells){
      const mid=x+pitch*.5;
      // 漏空菱格前缘轮廓透光，下面可看见货架及行人。
      for(const sign of [-1,1]){
        k.beam([mid,2.108,FRONT+1.111],[mid+sign*pitch*.31,2.052,FRONT+1.111],.010,BRONZE,5);
        k.beam([mid+sign*pitch*.31,2.052,FRONT+1.111],[mid,1.999,FRONT+1.111],.010,BRONZE,5);
      }
    }
    if(i%3===0){
      k.beam([x,2.744,FRONT+.11],[x,2.207,FRONT+.988],.024,BRONZE,7);
      k.box(x,2.728,FRONT+.113,.112,.165,.068,DARK_BRONZE);
      k.beam([x,2.274,FRONT+.665],[x,2.104,FRONT+.665],.014,DARK_BRONZE,6);
      k.cylinder(x,2.092,FRONT+.665,.042,.103,.071,'#8a7958',12,{finish:'metal'});
      k.sphere(x,2.021,FRONT+.665,.079,.065,.079,'#ffdcad',{glow:1.0});
    }
  }
  const glazing:number[]=[];
  for(let i=0;i<cells;i++){
    const left=x0+i*pitch+.017,right=left+pitch-.034;
    for(let j=1;j<rail.length;j++)glassQuad(glazing,[left,rail[j-1][1],FRONT+rail[j-1][0]],
      [left,rail[j][1],FRONT+rail[j][0]],[right,rail[j][1],FRONT+rail[j][0]],
      [right,rail[j-1][1],FRONT+rail[j-1][0]]);
  }
  addGlass(k,glazing,true);
}

/** 玻璃只保留一个面，通过独立透明批次透出帘幕与陈列。 */
function glassQuad(glazing:number[],a:Point,b:Point,c:Point,d:Point):void{
  glazing.push(...a,...b,...c,...a,...c,...d);
}

/** 连续窗玻璃和分块雨篷分别一次绘制，以便两种清晰度均能正确导出。 */
function addGlass(k:ModelKit,vertices:number[],roof:boolean):void{
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.computeVertexNormals();
  const pos=g.attributes.position,n=g.attributes.normal,uv=new Float32Array(pos.count*2);
  for(let i=0;i<pos.count;i++){
    const horizontal=Math.abs(n.getY(i))>.76,side=Math.abs(n.getX(i))>Math.abs(n.getZ(i));
    uv[2*i]=(side?pos.getZ(i):pos.getX(i))*.52;uv[2*i+1]=(horizontal?pos.getZ(i):pos.getY(i))*.52;
  }
  g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  const material=new THREE.MeshPhysicalMaterial({color:roof?'#789d8f':'#aecbc4',metalness:roof?.19:.28,
    roughness:roof?.28:.17,clearcoat:.8,clearcoatRoughness:roof?.21:.12,transparent:true,opacity:roof?.44:.165,
    side:roof?THREE.DoubleSide:THREE.FrontSide,depthWrite:false});
  coatArchitecturalSurface(material,'glass','street',1.26);
  material.forceSinglePass=true;material.name=roof?'百货压花夹丝玻璃':'百货清玻璃';
  const mesh=new THREE.Mesh(g,material);mesh.name=material.name;mesh.renderOrder=1;k.root.add(mesh);
}

/** 建造一座四面完整、圆弧转角、首层可见节日橱窗的装饰艺术百货商店。 */
export function buildBund(k: ModelKit): void {
  const faces=bays();
  k.group("冬青百货 · 石材与橱窗",()=>{
    // 退入的主体形成室内暗部，窗扇、陈列和楼板均在不同深度。
    belt(k,.02,8.63,-.47,"#514d44");
    belt(k,.00,.114,.075,"#685f52");
    belt(k,.115,.092,.041,DEEP_STONE);
    belt(k,2.119,.123,.035,BRONZE);
    belt(k,2.239,.363,.080,LIMESTONE);
    belt(k,2.586,.073,.158,PALE_STONE);
    belt(k,2.660,.110,.088,DEEP_STONE);
    for(const [i,f] of faces.entries()){
      storefront(k,f,i);
      for(let s=0;s<4;s++)upperBay(k,f,i,s);
    }
    belt(k,8.336,.115,.037,DEEP_STONE);
    belt(k,8.45,.091,.124,PALE_STONE);
    belt(k,8.542,.112,.161,LIMESTONE);
    belt(k,8.65,.075,.23,PALE_STONE);
    belt(k,8.727,.009,-.12,"#575a52");
    for(const f of faces) {
      panel(k,f,0,8.79,-.034,f.width+.025,.145,.12,"#998c75");
      panel(k,f,0,8.868,-.034,f.width+.04,.027,.159,"#bfaf92");
    }
    canopy(k,faces);
  });
  const glazing:number[]=[];
  for(const f of faces){
      if(f.side==='rear'||f.side==='right')continue;
      const w=f.width*.5-.156;
      if(!(f.side==='left'&&f.slot===0)&&!(f.side==='arc'&&f.slot===1)){
        glassQuad(glazing,onFace(f,-w,.435,.012),onFace(f,w,.435,.012),onFace(f,w,1.810,.012),onFace(f,-w,1.810,.012));
      }
      for(let s=0;s<4;s++){
        const y=2.77+s*1.395;
        glassQuad(glazing,onFace(f,-w,y+.13,-.088),onFace(f,w,y+.13,-.088),onFace(f,w,y+.98,-.088),onFace(f,-w,y+.98,-.088));
      }
  }
  addGlass(k,glazing,false);
  k.group("冬青百货 · 铜瓦钟楼",()=>clockTower(k));
  k.group("冬青百货 · 屋顶天窗与设备",()=>roofPlant(k));
}
