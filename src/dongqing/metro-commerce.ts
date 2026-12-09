import * as THREE from 'three';
import {ModelKit} from './kit';

const FLOOR=-2.49;
const TYPE='"PingFang SC","Microsoft YaHei",Arial,sans-serif';
const SERIF='"Songti SC","Noto Serif CJK SC",serif';
const GREEN='#296b54';
const OAK='#a67f50';

/** 纸盒、货罐、热水瓶共用的低面数球体。 */
const APPLE=new THREE.IcosahedronGeometry(.102,0);
const CITRUS=new THREE.IcosahedronGeometry(.096,0);
const CABBAGE=new THREE.IcosahedronGeometry(.133,0);
const LEAF=new THREE.IcosahedronGeometry(.111,0).scale(.58,1.18,.63);
const SACK=new THREE.IcosahedronGeometry(1,1).scale(.175,.216,.12);

/** 短文字在货架的真实标签托中朝向过道。 */
function shelfLabel(k:ModelKit,txt:string,x:number,y:number,z:number,w:number,h:number):void{
  k.sign(txt,x,y,z,w,h,{paper:'#efe5bd',ink:'#384f43',font:TYPE});
}

/** 超市的冷链靠墙设置，四扇不同品类的陈列柜均有把手、层架、内灯与包装商品。 */
function coldCases(k:ModelKit):void{
  const colors=['#eee8cf','#c7d7bb','#b1c1c4','#e2c697','#b6c7c7','#c9bd99'];
  for(let j=0;j<4;j++){
    const x=-19.31+j*1.76,z=6.53;
    k.box(x,FLOOR+.081,z,1.68,.15,.69,'#4c5d53');
    k.box(x,FLOOR+.887,z-.29,1.67,1.46,.15,'#769089',{finish:'metal'});
    for(const dx of [-.832,.832])k.box(x+dx,FLOOR+.902,z,.068,1.53,.605,'#a7b4a6',{finish:'metal'});
    k.box(x,FLOOR+1.683,z,1.74,.172,.723,'#668475',{finish:'ceramic'});
    k.box(x,FLOOR+1.568,z+.263,1.55,.036,.076,'#e3f4cf',{glow:1.55});
    for(let level=0;level<3;level++){
      const yy=FLOOR+.218+level*.427;
      k.box(x,yy,z+.014,1.581,.034,.488,'#c3c7b6');
      k.box(x,yy+.019,z+.273,1.563,.065,.039,'#b6c2aa');
      for(let item=0;item<6;item++){
        const xx=x-.66+item*.265,zz=z+.122,c=colors[(j+level+Math.floor(item/2))%colors.length];
        if(j%2===0){
          k.box(xx,yy+.144,zz,.152,.228,.136,c,{finish:'ceramic'});
          k.box(xx,yy+.281,zz,.144,.046,.077,'#e1dfc8');
          k.box(xx,yy+.162,zz+.074,.132,.064,.012,['#659486','#648ba1','#a68b4d'][level]);
        }else{
          k.cylinder(xx,yy+.113,zz,.068,.070,.188,c,8);k.cylinder(xx,yy+.227,zz,.052,.068,.047,c,8);
          k.cylinder(xx,yy+.265,zz,.042,.043,.042,'#e0d8b4',8);
          k.box(xx,yy+.132,zz+.065,.090,.045,.012,level%2?'#a78358':'#779687');
        }
      }
    }
    for(const dx of [-.39,.39]){
      k.box(x+dx,FLOOR+.905,z+.306,.023,1.301,.038,'#899d92');
      k.box(x+dx+.236,FLOOR+.899,z+.338,.031,.285,.036,'#aeb5a5');
    }
  }
  k.box(-16.68,FLOOR+1.801,6.60,7.08,.186,.71,'#396751');
  k.sign('鲜 奶    ·    豆 品    ·    冷 藏',-16.68,FLOOR+1.802,6.968,6.64,.135,{ink:'#fff0c6',paper:'#396751',font:TYPE});
}

/** 木周转筐里有卷心菜、青菜、柑橘与苹果，货色与堆叠轮廓各不相同。 */
function produce(k:ModelKit):void{
  const forms=[CABBAGE,LEAF,CITRUS,APPLE],colors=[['#879956','#a1aa66'],['#5f8a50','#4d794a'],['#d18b37','#ebb052'],['#9d5146','#bb6752']];
  for(let j=0;j<4;j++){
    const x=-18.83+j*1.57,z=8.43,yy=FLOOR+.615;
    k.box(x,FLOOR+.084,z,1.37,.167,.76,'#5f614a');
    k.box(x,FLOOR+.33,z,1.30,.38,.675,'#897451',{finish:'timber'});
    k.box(x,yy-.091,z,1.45,.14,.888,OAK,{finish:'timber'});
    for(const dx of [-.718,.718])k.box(x+dx,yy+.031,z,.050,.22,.899,'#b49967',{finish:'timber'});
    for(const dz of [-.432,.432])k.box(x,yy+.018,z+dz,1.45,.19,.040,'#9b8159',{finish:'timber'});
    for(let row=0;row<3;row++)for(let i=0;i<6;i++){
      const jitter=.025*Math.sin(i*13+row*46+j*22),xx=x-.552+i*.218+jitter,zz=z-.252+row*.224;
      k.mesh(forms[j],xx,yy+.127+jitter*.5,zz,colors[j][(i+j+row)%2],{ry:i*1.93});
      if(row===1&&i>0&&i<5)k.mesh(forms[j],xx-.032,yy+.237+jitter,zz+.06,colors[j][i%2],{ry:i*.7});
    }
    k.box(x,yy+.089,z+.464,.795,.164,.036,'#e4d7a6');
    shelfLabel(k,['崇明卷心菜','上海青','蜜橘','红苹果'][j],x,yy+.089,z+.486,.726,.130);
  }
  for(const x of [-18.05,-14.97]){
    k.box(x,FLOOR+1.034,8.1,.043,.971,.04,'#777762');
    k.box(x,FLOOR+1.536,8.1,.67,.308,.065,'#495f4c');
    k.sign(x< -16?'时令蔬菜':'当季水果',x,FLOOR+1.538,8.139,.584,.212,{paper:'#54694d',ink:'#f4e2a1',font:TYPE});
  }
}

/** 调味品、米面与罐头的双面干货货架。 */
function groceryShelf(k:ModelKit,x:number,z:number):void{
  k.box(x,FLOOR+.080,z,2.81,.137,.715,'#606e60');k.box(x,FLOOR+.698,z,2.69,1.19,.064,'#768571');
  for(const s of [-1,1])for(let row=0;row<3;row++){
    const y=FLOOR+.19+row*.327;k.box(x,y,z+s*.162,2.71,.046,.299,'#c1b79a');
    k.box(x,y+.022,z+s*.314,2.71,.061,.036,'#ba995e');
    for(let i=0;i<9;i++){
      const xx=x-1.172+i*.293,zz=z+s*.207;
      const c=['#c79c57','#b07656','#c5c6a9','#78958a','#d6b67c'][(Math.floor(i/2)+row)%5];
      if(row===0)k.mesh(SACK,xx,y+.168,zz,c,{ry:(i%3-1)*.05});
      else if(row===1)k.cylinder(xx,y+.122,zz,.087,.088,.185,c,8);
      else{k.box(xx,y+.145,zz,.166,.242,.13,c);k.box(xx,y+.14,zz+s*.075,.126,.045,.014,'#eee1b2');}
    }
  }
}

/** 错列两台带传送带、扫描台和朝向顾客显示器的收银台。 */
function checkout(k:ModelKit,x:number,z:number,n:number):void{
  k.box(x,FLOOR+.34,z,.70,.648,1.13,n===1?'#6d8569':'#748c71');
  k.box(x,FLOOR+.712,z,.759,.095,1.22,'#c2bca9');
  k.box(x,FLOOR+.772,z+.17,.557,.032,.668,'#43524a');
  k.box(x-.166,FLOOR+.931,z-.335,.055,.29,.051,'#69786e');
  k.box(x-.166,FLOOR+1.106,z-.33,.437,.285,.095,'#354c47');
  k.box(x-.166,FLOOR+1.11,z-.269,.356,.198,.029,'#acd1b7',{glow:.42});
  k.box(x+.192,FLOOR+.81,z-.255,.172,.08,.237,'#4d5d50',{rx:-.18});
  k.box(x+.291,FLOOR+1.141,z-.462,.033,1.07,.039,'#718674');
  k.box(x+.291,FLOOR+1.648,z-.462,.42,.309,.069,GREEN);
  k.sign('0'+n,x+.291,FLOOR+1.65,z-.422,.318,.237,{paper:GREEN,ink:'#f9edd1',font:TYPE});
}

/** 一条剖开侧壁的海派商业长廊，与中庭和两侧的 B1 人行道在几何上连通。 */
function shoppingPassages(k:ModelKit):void{
  const lo=-8.43,hi=3.85,mid=(lo+hi)/2;
  for(const [x,sign] of [[-20.66,'石门商廊'],[1.70,'商场连廊']] as const){
    const half=x<0?1.53:1.13;
    for(const s of [-1,1])k.box(x+s*(half-.16),FLOOR+.016,mid,.085,.023,hi-lo,'#ac986b');
    for(const zz of [-7.14,-3.75,-.36,2.51]){
      k.box(x,-.734,zz,half*1.49,.082,.126,'#8f9480');
      k.box(x,-.783,zz,half*1.40,.029,.086,'#ffeece',{glow:1.73});
    }
    for(const face of [-1,1]){
      const zz=face>0?3.90:-8.5;
      k.box(x,-.732,zz,half*1.90,.180,.135,face>0?'#3d6253':'#456355');
      k.sign(sign+'  ·  B1',x,-.735,zz+face*.076,half*1.70,.149,{paper:'#3d6253',ink:'#fee4ac',font:TYPE,ry:face>0?0:Math.PI,glow:.49});
    }
  }
  for(const [zz,title,en] of [[-6.78,'石门花笺','PAPER & INK'],[-3.72,'海派点心','SHANGHAI PASTRY'],[-.68,'日用杂货','PROVISIONS'],[2.14,'丝巾手作','SILK STUDIO']] as const){
    k.box(-18.98,FLOOR+.838,zz,.247,1.63,2.65,'#675b49');
    k.box(-19.139,FLOOR+1.14,zz,.063,.854,2.36,'#9a9276');
    k.box(-19.25,FLOOR+.362,zz,.53,.70,2.30,'#97714f',{finish:'timber'});
    k.box(-19.29,FLOOR+.765,zz,.58,.067,2.38,'#c4ad83');
    k.box(-19.23,FLOOR+1.566,zz,.48,.252,2.61,GREEN);
    k.sign(title,-19.481,FLOOR+1.59,zz,2.21,.19,{ry:-Math.PI/2,paper:GREEN,ink:'#f5dfaa',font:SERIF});
    for(let j=0;j<5;j++){
      const z=zz-.88+j*.427;k.box(-19.376,FLOOR+.898,z,.238,.205,.289,['#cb9b65','#cdbaa0','#829a86','#be7661','#d6b97c'][j]);
    }
    k.sign(en,-19.537,FLOOR+.403,zz,1.91,.135,{ry:-Math.PI/2,paper:'#987654',ink:'#f4deb3',font:TYPE});
  }
  k.box(-22.03,-.944,-3.04,.165,.313,3.63,'#466b5d');
  k.sign('石 门 商 廊   ·   B1',-22.122,-.944,-3.04,3.42,.245,{ry:-Math.PI/2,paper:'#466b5d',ink:'#f9e6b1',font:SERIF,glow:.48});
  for(const z of [-8.12,-4.96,-1.79,1.38,3.61]){
    k.box(-22.03,FLOOR+.836,z,.174,1.61,.191,'#536a5c');
    k.box(-22.03,FLOOR+.093,z,.286,.167,.306,'#9d947a');
    k.box(-22.03,FLOOR+1.70,z,.288,.178,.369,'#bdab85');
    k.box(-22.131,FLOOR+1.27,z,.039,.505,.091,'#ecd7a3',{glow:1.22});
  }
}

/** 建造原创超市、零售部和两条贯通步道，柜台、货架及商品均为三维构件。 */
export function buildShoppingArcade(k:ModelKit):void{
  k.group('石门里鲜市 · 冷柜、货架与收银',()=>{
    coldCases(k);produce(k);groceryShelf(k,-10.82,6.50);checkout(k,-11.54,8.34,1);checkout(k,-9.72,8.24,2);
    k.box(-19.0,-.970,8.94,3.68,.32,.245,GREEN);
    k.sign('石 门 里 鲜 市',-19.0,-.973,9.078,3.45,.253,{paper:GREEN,ink:'#f8e8b7',font:SERIF});
    for(const x of [-20.57,-17.42])k.box(x,FLOOR+.889,8.93,.095,1.72,.108,'#557358');
    k.box(-19,-1.153,8.987,3.52,.032,.059,'#ffeeaf',{glow:1.45});
    for(const xx of [-18.0,-15.0,-11.77]){
      k.cylinder(xx,-.841,7.70,.046,.197,.135,'#97a286',12);k.cylinder(xx,-.916,7.70,.150,.150,.019,'#ffe6b6',12,{glow:1.8});
    }
  });
  k.group('商业中庭与石门巷侧廊',()=>shoppingPassages(k));
}
