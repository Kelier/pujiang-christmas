import * as THREE from 'three';
import {ModelKit, type Point3} from './kit';
import {wrapTreeBranch} from './tree-lights';

/** 固定每棵树和每块路面纹理的差异，离线打开和模型导出均可复现。 */
function sequence(seed:number):()=>number {
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
}

/** 用紧贴树干的分叉、节疤、剥皮与细枝构建冬季悬铃木。 */
function planeTree(k:ModelKit, x:number, z:number, height:number, seed:number):void {
  const rand=sequence(seed);
  const crownNoise=sequence(seed+9351);
  const bark=['#65564b','#83715d','#6b5f50','#93826a','#595249'];
  const fork:Point3=[x+.12, height*.52,z-.07];
  const trunk:Point3=[x-.04,height*.27,z+.01];
  k.cylinder(x,.075,z,.32,.35,.065,'#544f44',14);
  for(let j=-3;j<=3;j++){
    k.box(x+j*.069,.11,z,.022,.032,.43-.026*Math.abs(j),'#333b3c');
    k.box(x,.11,z+j*.069,.43-.026*Math.abs(j),.032,.022,'#333b3c');
  }
  /** 两端不同粗细，使小枝在街灯的逆光里自然收细。 */
  function bough(a:Point3,b:Point3,r0:number,r1:number):void {
    const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b);
    const direction=end.clone().sub(start);
    const geo=new THREE.CylinderGeometry(r1,r0,direction.length(),r0>.08?9:6);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),direction.normalize()));
    k.mesh(geo,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,bark[Math.floor(rand()*bark.length)]);
  }
  bough([x,.08,z],trunk,.127,.107);bough(trunk,fork,.111,.095);
  wrapTreeBranch(k,[x,.21,z],trunk,.127,.107,2.2,seed);
  wrapTreeBranch(k,trunk,fork,.111,.095,2.45,seed+4);
  for(let j=0;j<12;j++) {
    const y=.12+rand()*1.6,a=rand()*Math.PI*2;
    k.sphere(x+Math.cos(a)*.103+.08*y/1.6,y,z+Math.sin(a)*.103,.036,.07+rand()*.11,.029,bark[j%5]);
  }
  for(let j=0;j<5;j++){
    const a=j*2.4+rand()*.65, reach=.46+rand()*.36;
    const elbow:Point3=[fork[0]+reach*Math.cos(a),fork[1]+.29+rand()*.4,fork[2]+reach*Math.sin(a)];
    // 粗枝从连续主干的不同高度长出。分叉并肩生长，树冠不在同一平面摊开。
    const split=.51+.117*j;
    const crotch:Point3=[trunk[0]+split*(fork[0]-trunk[0]),trunk[1]+split*(fork[1]-trunk[1]),trunk[2]+split*(fork[2]-trunk[2])];
    const heel:Point3=[crotch[0]+.32*(elbow[0]-crotch[0]),crotch[1]+.46*(elbow[1]-crotch[1]),crotch[2]+.32*(elbow[2]-crotch[2])];
    bough(crotch,heel,.082,.068);bough(heel,elbow,.070,.052);
    wrapTreeBranch(k,crotch,heel,.082,.068,.56,seed+2*j);
    wrapTreeBranch(k,heel,elbow,.070,.052,.88,seed+2*j+1);
    for(let b=0;b<3;b++){
      const angle=a+(b-1)*.72+rand()*.35;
      const tip:Point3=[elbow[0]+(.47+rand()*.43)*Math.cos(angle),height*(.79+rand()*.19),elbow[2]+(.47+rand()*.4)*Math.sin(angle)];
      bough(elbow,tip,.049,.019);
      if(b!==1)wrapTreeBranch(k,elbow,tip,.049,.019,1.15,seed+3*j+b);
      for(let t=0;t<3;t++){
        const mix=.33+.23*t, aa=angle+(t%2?1:-1)*(.55+rand()*.55);
        const joint:Point3=[elbow[0]+(tip[0]-elbow[0])*mix,elbow[1]+(tip[1]-elbow[1])*mix,elbow[2]+(tip[2]-elbow[2])*mix];
        const twig:Point3=[joint[0]+(.31+rand()*.36)*Math.cos(aa),joint[1]+.24+rand()*.46,joint[2]+(.31+rand()*.36)*Math.sin(aa)];
        bough(joint,twig,.019,.007);
        // 末级枝梢从节间分岔，枝尖留空；悬铃果由细梗垂挂。
        const ix=twig[0]-.19*(twig[0]-joint[0]),iy=twig[1]-.19*(twig[1]-joint[1]),iz=twig[2]-.19*(twig[2]-joint[2]);
        for(const sign of [-1,1]){
          const heading=aa+sign*(.38+crownNoise()*.46),reach=.115+crownNoise()*.185;
          bough([ix,iy,iz],[twig[0]+reach*Math.cos(heading),twig[1]+.115+crownNoise()*.21,twig[2]+reach*Math.sin(heading)],.008,.0023);
        }
        if(rand()<.41){
          k.beam([ix,iy,iz],[ix+.014,iy-.12,iz+.008],.0038,'#716751',4);
          k.sphere(ix+.014,iy-.143,iz+.008,.026,.029,.025,'#927451');
        }
        for(let l=0;l<2;l++)if(rand()>.27){
          const tt=.74+rand()*.25,xx=joint[0]+(twig[0]-joint[0])*tt,yy=joint[1]+(twig[1]-joint[1])*tt,zz=joint[2]+(twig[2]-joint[2])*tt;
          k.sphere(xx,yy,zz,.058,.014,.039,['#8d643b','#a6793e','#b18b4c','#73583b'][Math.floor(rand()*4)],{rz:rand()*1.7-.85,ry:rand()*6});
        }
      }
    }
  }
}

/** 用可随 GLB 携带的颜色、粗糙度和凹凸贴图记录补路裂缝与细沥青。 */
function asphalt():THREE.Mesh {
  const w=1024,h=256,rand=sequence(7403);
  const albedo=document.createElement('canvas'),rough=document.createElement('canvas');
  albedo.width=rough.width=w;albedo.height=rough.height=h;
  const color=albedo.getContext('2d')!,surface=rough.getContext('2d')!;
  const pixels=color.createImageData(w,h),microsurface=surface.createImageData(w,h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const idx=4*(x+y*w),grain=rand(),patch=Math.sin(x*.021+Math.cos(y*.051))*1.5+Math.sin(x*.043-y*.035)*1.9;
    const v=46+patch+23*Math.pow(grain,5),wet=91+24*Math.sin(x*.017+Math.sin(y*.03))+65*grain;
    pixels.data.set([v-4,v,v+3,255],idx);
    microsurface.data.set([wet,wet,wet,255],idx);
  }
  color.putImageData(pixels,0,0);surface.putImageData(microsurface,0,0);
  for(let i=0;i<19;i++){
    let x=rand()*w,y=rand()*h;
    color.beginPath();color.moveTo(x,y);
    for(let j=0;j<5;j++){x+=rand()*23-5;y+=rand()*14-6;color.lineTo(x,y);}
    color.strokeStyle='rgba(13,23,25,.5)';color.lineWidth=.8+rand();color.stroke();
  }
  const map=new THREE.CanvasTexture(albedo),roughMap=new THREE.CanvasTexture(rough);
  map.colorSpace=THREE.SRGBColorSpace;
  for(const tex of [map,roughMap]){tex.wrapS=THREE.RepeatWrapping;tex.repeat.set(2,1);tex.anisotropy=4;}
  const m=new THREE.MeshStandardMaterial({map,roughnessMap:roughMap,roughness:.91,metalness:.16,bumpMap:roughMap,bumpScale:.012});
  m.name='湿沥青 · 旧补丁、石粒与轮胎磨光面';
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(43.99,2.53),m);mesh.rotation.x=-Math.PI/2;mesh.position.set(0,.065,10.40);
  mesh.name='南京西路 · 雨后车道';mesh.receiveShadow=true;return mesh;
}

/** 将树穴、排水箅、街角消防栓和落叶压到街面实际位置。 */
export function buildPavement():THREE.Group{
  const kit=new ModelKit(),rand=sequence(581);
  const trees=[[-16.4,8.91,3.72],[-8.55,8.92,3.16],[-.42,8.90,3.74],[7.22,8.92,3.44],[15.16,8.91,3.92],[-11.4,-5.04,3.25],[7.32,-5.04,3.54],[18.10,-11.78,3.27]];
  kit.group('冬季悬铃木 · 裸枝与缠枝彩灯',()=>{
    trees.forEach(([x,z,h],i)=>planeTree(kit,x,z,h,131+i*101));
  });
  kit.group('街边落叶、铸铁箅子与地面检修盖',()=>{
    for(const x of [-18.2,-11.6,-3.6,3.4,11.5,18.3]){
      for(const z of [9.27,11.52]){
        kit.box(x,.074,z,.49,.013,.23,'#394044');
        for(let j=0;j<8;j++)kit.box(x-.19+j*.053,.084,z,.027,.009,.175,'#747473');
      }
    }
    for(const [x,z] of [[-15.81,10],[-2.7,10.72],[9.25,9.85],[19.3,10.98]]){
      kit.cylinder(x,.072,z,.203,.203,.009,'#515253',18);
      kit.mesh(new THREE.TorusGeometry(.176,.009,4,20),x,.082,z,'#7c7973',{rx:Math.PI/2});
      for(let d=-2;d<=2;d++)kit.box(x+d*.049,.081,z,.012,.007,.237-Math.abs(d)*.027,'#666867');
    }
    for(let i=0;i<164;i++){
      const t=trees[i%5],x=t[0]+(rand()-.5)*3.6,z=t[1]+(rand()-.45)*1.28;
      kit.box(x,z>9.14?.081:.024,z,.037+rand()*.047,.008,.017+rand()*.023,['#8b623d','#8d7448','#725b43'][i%3],{ry:Math.PI*rand()});
    }
    for(const x of [-13.15,9.12]){
      const z=8.96;kit.cylinder(x,.20,z,.082,.099,.37,'#8e3d37',10);
      kit.sphere(x,.402,z,.089,.056,.089,'#aa513e');
      kit.cylinder(x,.067,z,.117,.129,.041,'#633d33',16);
      kit.cylinder(x,.364,z,.098,.101,.027,'#713c34',16);
      kit.cylinder(x,.462,z,.031,.036,.031,'#a99973',5);
      for(const side of [-1,1]){
        kit.beam([x+side*.053,.25,z],[x+side*.123,.25,z],.047,'#834c3b',10);
        kit.cylinder(x+side*.126,.25,z,.056,.056,.021,'#b09d77',10,{rz:Math.PI/2});
        kit.cylinder(x+side*.143,.25,z,.024,.024,.021,'#77664e',5,{rz:Math.PI/2});
      }
    }
  });
  const root=kit.finish('雨后的上海街面');root.add(asphalt());return root;
}
