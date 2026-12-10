import {DEFAULT_FILM_ROUTE,FILM_ROUTES,filmRouteCamera,isFilmRoute,type FilmRoute} from './film-routes';
import {stageBackdrop} from './stage-backdrop';
import {sceneColors} from './scene-colors';
import {tourFraming} from './tour-framing';
import {cinemaCapture} from './cinema-capture';
import {taxiInstances} from './taxi-instances';
import {modelArchive} from './model-archive';
import {staticPlate} from './static-plate';
import {trainInstances} from './train-instances';
import {renderDetail} from './render-detail';
import {DEFAULT_LIGHT_MIX,restoreLightMix,sourceGains,type LightChannel,type SourceChannel} from './light-mix';
import {sourceResponse} from './source-response';
import * as THREE from 'three';
import {WebGPURenderer} from 'three/webgpu';
import {openEngine,engineControl,changeEngine,preferredEngine,takeResume} from './render-engine';
import {contactShadows} from './contact-shadows';
import {winterMusic} from './winter-music';
import {gaussianView} from './cloud-view';
import {floorOptics} from './floor-optics';
import {readPreviewMode,type PreviewMode} from './preview-modes';
import {previewFraming} from './preview-frame';
import {frameBudget} from './frame-budget';
import {gpuOptics} from './gpu-optics';
import {gpuCityLighting,gpuRoadLighting} from './gpu-lighting';
import {gpuRiverLights} from './gpu-water';
import {gpuWinterWeather} from './gpu-weather';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {ModelKit} from './kit';
import {buildDistricts} from './districts';
import {buildWaterfront} from './rivercity';
import {buildStation,stationTrain} from './metro-interior';
import {taxis} from './traffic';
import {huangpuFerry} from './huangpu-ferry';
import {pedestrianModelLights,setPedestrianNight} from './pedestrian-light';
import {setQuayWetness} from './quay-stone';
import {confineGlPointLights} from './light-levels';
import {riverMirror} from './river-mirror';
import {riverLights} from './huangpu-water';
import {BANK,CUSTOMS,PEARL,WUKANG,TEMPLE,STORE,GARDEN} from './landmark-plan';
import {cityGuide,type Weather} from './guide';
import {placeOnPlan,reshapeGround} from './geography';
import {winterWeather} from './weather';
import {buildNightCrowd} from './night-crowd';
import {skyShow} from './sky';
import {buildPromenade,buildFerryShelter} from './atmosphere';
import {buildPavement} from './pavement';
import {cityLighting,roadLighting} from './illumination';
import {nightOptics} from './night-optics';
import {exportAnimatedCity} from './animation-export';

interface Shot{target:THREE.Vector3;direction:THREE.Vector3;span:number;width:number;}
const PORTRAIT_WIDTHS:Record<string,number>={streetElevation:16,bundRoof:7.0,treeLights:4.65,lanterns:2.35,ferry:5.75,taxi:4.4,cutaway:10.0,street:10.8,crowd:3.4,rearLane:7.8,rearSection:9.4,hall:5.4,platform:5.8,archive:5.4,nanjing:7,garden:6.3,metro:17,show:31};
const LANTERN_PORTRAIT_TIME=40.925;
const FOCUS_DISTANCES:Record<string,number>={streetElevation:18,bundRoof:24,treeLights:11,lanterns:24,crossing:26,ferry:9.5,taxi:12.5,cutaway:9.6,hall:5.7,platform:6.4,passage:6.5,river:24,bund:9.2,temple:10,nanjing:9,garden:7.3,wukang:13.5,pearl:24,crowd:7,rearLane:9,rearSection:9};
const TOUR_SPEED=Math.PI/120;
const OPENING_DURATION=15;
const INDOOR_VIEWS=new Set(['hall','platform','metro','passage','archive','cutaway','rearSection']);
const HOME_DIR=new THREE.Vector3(35,28,44).normalize();
/** 按区域设置观察中心与画面宽高。 */
function shot(x:number,y:number,z:number,dx:number,dy:number,dz:number,span:number,width:number):Shot{return {target:new THREE.Vector3(x,y,z),direction:new THREE.Vector3(dx,dy,dz).normalize(),span,width};}
const VIEWS:Record<string,Shot>={
 streetElevation:shot(-10.05,.44,7.3,-.65,.92,20,15.2,25.7),
 ferry:shot(-10,.32,-1,-7,4.3,4.7,5.4,8.4),
 taxi:shot(-1.17,.83,9.72,-6.6,4.65,7.5,3.8,6.9),
 cutaway:shot(-4.1,-3.53,9.1,2.1,.90,19,7.75,16.2),
 treeLights:shot(-7.55,2.1,8.2,4.3,2.6,10.2,5.25,7.8),
 street:shot(-3.6,3.2,6.8,-15.2,9.7,26.8,15.8,29), crowd:shot(-6.4,1.16,8.3,7.2,2.5,12,3.8,6.7),
 rearLane:shot(4.0,1.80,-10.9,9,4.5,-17,6.5,15),
 rearSection:shot(-3.6,-3.55,-11.45,-5,2.5,-18,7.1,16),
 archive:shot(-3.3,-1.6,-9.55,-4.3,.7,-20,4.02,11.3),
 hall:shot(-15.3,-1.66,8.15,2,.23,17,3.6,12.4),passage:shot(-20.70,-1.58,-2.33,-22,.56,-4.15,3.15,10.4),platform:shot(-4.95,-4.66,9.32,5.6,2.1,19.29,3.78,10.6),
 back:shot(0,6.5,-.5,-14,20,-39,34,50),metro:shot(1,-3.6,9.65,4,1.05,21,8.8,23),
 wukang:shot(WUKANG.at[0],3.4,WUKANG.at[1],-12.1,6.3,13,9.8,11.4),temple:shot(TEMPLE.at[0],3.05,TEMPLE.at[1],5.6,4.4,18,8.5,10),
 nanjing:shot(STORE.at[0],2.22,STORE.at[1]+.2,5.9,3.7,17,7.05,11.5),garden:shot(GARDEN.at[0],1.38,GARDEN.at[1],3.2,9.3,13.7,5.1,7.8),
 pearl:shot(PEARL.at[0],8.22,PEARL.at[1],.230938,.525900,-.818594,17.15,7.70),bund:shot((BANK.at[0]+CUSTOMS.at[0])/2,3.42,3.63,4.8,4.05,-17,10.05,17),
 lujiazui:shot(4.8,10.3,-8.5,-11,6,-24,26.4,29),river:shot(-4,2.05,-1.75,-32,14.5,4.8,13.4,29)
};
/** 获取画面模板中的固定控件。 */
function el<T extends HTMLElement=HTMLElement>(id:string):T{return document.getElementById(id) as T;}
/** 将建筑外形转换到世界坐标一次，巡游各方位可直接复用这批点。 */
function silhouettePoints(group:THREE.Group):Float32Array {
  group.updateWorldMatrix(true,true);
  const positions:number[]=[],p=new THREE.Vector3();
  group.traverse(item=>{
    if(!(item instanceof THREE.Mesh))return;
    const attribute=item.geometry.attributes.position;
    const step=Math.max(1,Math.ceil(attribute.count/520));
    for(let i=0;i<attribute.count;i+=step){p.fromBufferAttribute(attribute,i).applyMatrix4(item.matrixWorld);positions.push(p.x,p.y,p.z);}
  });
  return new Float32Array(positions);
}
/** 投影实际建筑轮廓，预计算每个方向所需的正交视幅。 */
function homeShot(points:Float32Array,direction=HOME_DIR):Shot{
  const right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),direction).normalize();
  const up=new THREE.Vector3().crossVectors(direction,right);
  let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
  for(let i=0;i<points.length;i+=3){
    const x=points[i]*right.x+points[i+1]*right.y+points[i+2]*right.z;
    const y=points[i]*up.x+points[i+1]*up.y+points[i+2]*up.z;
    xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);
  }
  const target=right.multiplyScalar((xmin+xmax)/2).addScaledVector(up,(ymin+ymax)/2).addScaledVector(direction,1.15);
  return {target,direction,span:(ymax-ymin)*1.075,width:(xmax-xmin)*1.055};
}
/** 为展台绘制柔和落影，使悬空的结构和实体地面有所区分。 */
function shadow():THREE.Mesh{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=192;
  const ctx=canvas.getContext('2d')!,fill=ctx.createRadialGradient(96,96,9,96,96,96);
  fill.addColorStop(0,'rgba(6,10,8,.76)');fill.addColorStop(.49,'rgba(7,12,10,.59)');fill.addColorStop(.76,'rgba(7,12,10,.18)');fill.addColorStop(1,'rgba(7,12,10,0)');
  ctx.fillStyle=fill;ctx.fillRect(0,0,192,192);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(66,43),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false,toneMapped:false}));
  ground.rotation.x=-Math.PI/2;ground.position.set(.2,-7.94,.15);return ground;
}
/** 先让浏览器绘制本阶段提示，再执行可能同步占用主线程的场景构建。 */
async function arrivalStage(stage:string,label:string,fraction:number):Promise<void>{
  const overlay=el('arrival');overlay.dataset.stage=stage;overlay.style.setProperty('--built',String(fraction));
  el('arrivalStatus').textContent=label;
  await new Promise<void>(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
}
/** 前台游戏循环开始前，非阻塞地确认首帧已通过图形队列。 */
async function presentFirstFrame(renderer:THREE.WebGLRenderer|WebGPURenderer,queue?:GPUQueue):Promise<void>{
  if(queue){await queue.onSubmittedWorkDone();return;}
  if(!(renderer instanceof THREE.WebGLRenderer))return;
  const gl=renderer.getContext();
  if(!(gl instanceof WebGL2RenderingContext))return;
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
  if(!fence)return;
  gl.flush();
  try{
    while(!gl.isContextLost()&&gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED){
      await new Promise<number>(resolve=>requestAnimationFrame(resolve));
    }
  }finally{gl.deleteSync(fence);}
}
/** 释放只在开场使用的点云线程。 */
function endArrival():void{
  el('arrival').hidden=true;window.dispatchEvent(new Event('arrival-finished'));
}
/** 初始化建筑、动态人偶、原景相机、浏览与下载。 */
async function start():Promise<void>{
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
  const viewport=el('viewport'),wanted=preferredEngine(),{resume,recover}=takeResume();
  await arrivalStage('device','正在连接渲染器',.17);
  const {renderer,canvas,backend}=await openEngine(el<HTMLCanvasElement>('scene'),wanted,recover);
  const gpu=renderer instanceof WebGPURenderer,budget=frameBudget();
  const queue=gpu?(renderer.backend as {device?:GPUDevice}).device?.queue:undefined;
  el('museum').dataset.renderer=backend;
  if(gpu)renderer.onDeviceLost=()=>changeEngine('webgl2',null,true);

  renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.09;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;if(!gpu){renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;}
  await arrivalStage('city','正在搭建浦江两岸',.32);
  const scene=new THREE.Scene(),world=new THREE.Group(),kit=new ModelKit();
  buildWaterfront(kit);buildStation(kit);buildPromenade(kit);buildFerryShelter(kit);
  await arrivalStage('street','正在布置行人与车流',.53);
  const train=stationTrain(),people=buildNightCrowd(gpu),cars=taxis(),boat=huangpuFerry(),skylineShow=skyShow(gpu);
  train.root.userData.excludeRiverMirror=true;
  world.name='上海 · 浦江圣诞夜';
  const pavement=buildPavement();world.add(pavement);
  const architecture=kit.finish('黄浦江两岸与车站剖面');architecture.add(buildDistricts());
  reshapeGround(architecture);reshapeGround(pavement);
  world.add(architecture,train.root,people.root,cars.root,boat.root,skylineShow.root,pedestrianModelLights());
  world.userData={title:'浦江圣诞夜',concept:'依据实景资料重排的黄浦江两岸、地下商街与二号线站台意象',droneCount:skylineShow.count,cycleSeconds:48};
  const groundShadow=shadow();scene.add(world,groundShadow);const riverGroup=new THREE.Group();
  scene.add(riverGroup);
  let detail:ReturnType<typeof renderDetail>|null=null;
  const mirror=riverMirror(renderer,scene,riverGroup,(view,waterLevel)=>{
    people.prepareView(view,waterLevel);detail?.update(view,Math.max(viewport.clientHeight,canvas.height),view!==camera);
  });
  const water=(gpu?gpuRiverLights:riverLights)(riverGroup,mirror);reshapeGround(water.root);
  const carShadows=contactShadows(cars.root.children.length,gpu?.66:.4);
  scene.add(carShadows.mesh,people.footShadows);
  let showOffset=0,exportingModel=false;
  /** 街景使用连续城市时钟，手动点播只改变空中演出的起点。 */
  function animate(t:number):void{people.animate(t);train.animate(t);placeOnPlan(train.root.position);cars.animate(t);
    for(const [i,car] of cars.root.children.entries()){
      placeOnPlan(car.position);
      if(!exportingModel)carShadows.write(i,car.position.x,.087,car.position.z,car.rotation.y,1.20,2.21);
    }
    if(!exportingModel)carShadows.mesh.instanceMatrix.needsUpdate=true;
    boat.animate(t);placeOnPlan(boat.root.position);skylineShow.animate(t+showOffset);}
  await arrivalStage('light','正在点亮街区与站台',.71);
  const lighting=gpu?gpuCityLighting(scene,world,renderer,architecture,pavement):cityLighting(scene,world,renderer,[architecture,pavement]);
  const taxiLive=gpu?taxiInstances(scene,cars.root):null;
  const trainLive=trainInstances(scene,train.root);
  const wetRoad=(gpu?gpuRoadLighting:roadLighting)(pavement.getObjectByName('南京西路 · 雨后车道') as THREE.Mesh,cars.root);
  const weatherScene=(gpu?gpuWinterWeather:winterWeather)(scene);
  if(!gpu)confineGlPointLights(scene);
  const camera=new THREE.OrthographicCamera(-20,20,15,-15,.1,230);
  const plate=gpu&&'staticRoot' in lighting&&lighting.staticRoot instanceof THREE.Group?
    staticPlate(renderer,scene,lighting.staticRoot,camera):null;
  const floorLights=gpu?floorOptics(scene,architecture):null;
  const backdrop=stageBackdrop();
  const optics=gpu?gpuOptics(renderer,scene,camera,backdrop):nightOptics(renderer,camera,backdrop);
  const updateMaterials=sourceResponse(scene);
  let lightMix=restoreLightMix(resume?.lightMix),gains=sourceGains(lightMix);
  let baseFogNear=0,baseFogFar=0;
  const orbit=new OrbitControls(camera,canvas);orbit.enableDamping=true;orbit.dampingFactor=.12;orbit.minZoom=.55;orbit.maxZoom=7;orbit.minPolarAngle=.0001;orbit.maxPolarAngle=Math.PI*.53;orbit.zoomToCursor=true;
  orbit.rotateSpeed=.67;orbit.panSpeed=.65;orbit.zoomSpeed=.82;orbit.listenToKeyEvents(canvas);
  // 建筑和铺地均已完成烘焙，环绕相机时无需反复更新它们的局部与世界矩阵。
  for(const fixed of [architecture,pavement]){
    fixed.updateWorldMatrix(true,true);
    fixed.traverse(node=>{node.matrixAutoUpdate=false;node.matrixWorldAutoUpdate=false;});
  }
  animate(9.8);
  const points=silhouettePoints(architecture);
  const bounds=new THREE.Box3().setFromArray(points),cityBounds=bounds.getBoundingSphere(new THREE.Sphere());
  const previewCamera=previewFraming(camera,bounds);
  const presets:Record<string,Shot>={...VIEWS};
  for(const preset of Object.values(presets))placeOnPlan(preset.target);
  // 三个整体观察方向分别拟合真实建筑轮廓，所有着色风格可共用机位。
  presets.axon=homeShot(points,new THREE.Vector3(1,1,1).normalize());
  presets.plan=homeShot(points,new THREE.Vector3(0,1,.00015).normalize());
  presets.elevation=homeShot(points,new THREE.Vector3(0,.005,1).normalize());
  presets.home=homeShot(points,HOME_DIR);
  presets.back=homeShot(points,new THREE.Vector3(25,24,-38).normalize());
  // 在重排后的世界坐标中取景，分别对准滨江灯下相遇的两个人和南京西路的街口。
  // 取自用户截图方向的斜俯机位，能直接比较圆穹顶、鼓座和海关钟楼。
  presets.bundRoof=shot(12.08,2.82,6.24,.504367,.814253,.287413,6.75,7.3);
  presets.lanterns=shot(-11.47672,.93449,-15.6,-.547829,.112255,-.829025,2.31036,2.50684);
  presets.crossing=shot(16.95702,.59853,12.8,.580968,.569228,.581769,6.11167,5.66);
  presets.show=shot(-.6,12.2,-1.6,6.5,12.4,43,35.9,48);
  const entry=location.hash.slice(1);
  let style=readPreviewMode(resume?.style??new URL(location.href).searchParams.get('style'));
  const entries:Record<string,string>={walk:'crowd',show:'show',quay:'rearLane',section:'rearSection',market:'hall',train:'platform'};
  let selected:string|null=entries[entry]??(isFilmRoute(entry)||Object.hasOwn(presets,entry)?entry:entry==='tour'?'tour':!entry&&style!=='natural'?'axon':DEFAULT_FILM_ROUTE);
  let touring=(selected==='tour'||isFilmRoute(selected))&&!reducedMotion.matches;
  const filmCamera=filmRouteCamera();
  let routeSeconds=resume?.routeSeconds??0,routeDetached=resume?.routeDetached??false;
  let playing=!reducedMotion.matches,night=true,weather:Weather='snow',wetness=.34,haze=.08;
  let currentSpan=presets.home.span,needsDraw=true,time=entry==='show'?.35:entry==='crossing'?19.415:entry==='lanterns'?LANTERN_PORTRAIT_TIME:33.80,previous=0,messageTimer=0,lastShadow=-1;
  const direction=new THREE.Vector3(),offset=new THREE.Vector3();
  const framing=tourFraming(points),pan=new THREE.Vector2();
  // 武康大楼转角留出沿街人行道，拉远时将街角交给天际线与江面。
  const streetCorner=shot(-15.55,2.75,7.04,-.58,.36,1,7.5,10.5);
  placeOnPlan(streetCorner.target);
  const startYaw=Math.atan2(streetCorner.direction.x,streetCorner.direction.z);
  const startTilt=Math.asin(streetCorner.direction.y);
  let openingSeconds:number|null=resume?.openingSeconds??(!resume&&selected==='tour'&&touring?0:null);
  const openingDirection=presets.elevation.direction;
  let tourAngle=Math.atan2(openingDirection.x,openingDirection.z),tourTilt=Math.asin(openingDirection.y);
  let idle=6,touching=false,adjusted=false,fitScale=1;
  let transition:{start:number;from:THREE.Vector3;to:THREE.Vector3;fromTarget:THREE.Vector3;toTarget:THREE.Vector3;span0:number;span1:number}|null=null;
  const guide=cityGuide(key=>{
    if(key==='show'){showOffset=.35-time;skylineShow.animate(.35);playing=true;}
    if(key==='lanterns'){
      // 点选近景会重放两人相遇的一刻，机位移动结束时行人刚好走进灯区。
      time=LANTERN_PORTRAIT_TIME-(playing&&!reducedMotion.matches?.85:0);
      animate(time);weatherScene.time.value=time;previous=0;
    }
    setView(key);
  },setWeather,setNight,toggleTour,setStyle,adjustMix,soloSource,resetMix);
  const capture=cinemaCapture(canvas,()=>{needsDraw=true;});
  const archive=modelArchive([architecture,pavement]);
  let reflectionDirty=true;
  let previousAmbient='';
  const palette=sceneColors((background,ambient,mode)=>{
    backdrop.set(background,ambient,mode);
    if(ambient!==previousAmbient){
      lighting.ambient.color.set(ambient);previousAmbient=ambient;
      reflectionDirty=true;plate?.invalidate();
    }
    needsDraw=true;
  });
  const staticRoots:THREE.Object3D[]=[architecture,pavement,water.root,groundShadow];
  if(floorLights)staticRoots.push(floorLights.staticRoot);
  if('staticRoot' in lighting&&lighting.staticRoot instanceof THREE.Object3D)staticRoots.push(lighting.staticRoot);
  mirror.classifyStatic(staticRoots.filter(root=>root!==water.root&&root!==groundShadow));
  const cloud=gaussianView(scene,gpu,staticRoots,()=>{needsDraw=true;},()=>{
    setStyle('natural');notice('点云未能载入，请再次选择高斯泼溅。');
  });
  guide.styleState(style);el('museum').dataset.preview=style;cloud.select(style==='splat');boat.setExportMode(style==='splat');
  /** 切换时保留当前机位、倍率、天气和城市动画的相位。 */
  function snapshot(){return {selected,style,lightMix:{...lightMix},touring,playing,openingSeconds,routeSeconds,routeDetached:routeDetached||Boolean(transition&&isFilmRoute(selected)),angle:tourAngle,time,showOffset,weather,night,
    position:camera.position.toArray(),target:orbit.target.toArray(),span:currentSpan,zoom:camera.zoom};}
  engineControl(wanted,backend,choice=>changeEngine(choice,snapshot()));
  if(gpu)renderer.onDeviceLost=()=>changeEngine('webgl2',snapshot(),true);
  /** 把当前命名机位与样式写入同一个链接，不触发导航或重建动画时钟。 */
  function rememberPreview():void {
    const url=new URL(location.href);
    if(style==='natural')url.searchParams.delete('style');else url.searchParams.set('style',style);
    url.searchParams.delete('film');url.searchParams.delete('program');
    if(entry!=='model')url.hash=selected??'';
    try{history.replaceState(history.state,'',url);}catch{/* 嵌入窗口可能限制修改地址，场景仍可浏览。 */}
  }
  /** 单独切换着色器，保留当前镜头的自由角度、倍率、巡游与天气。 */
  function setStyle(value:PreviewMode):void {
    plate?.invalidate();style=value;reflectionDirty=true;cloud.select(style==='splat');boat.setExportMode(style==='splat');guide.styleState(style);el('museum').dataset.preview=style;needsDraw=true;rememberPreview();
  }
  /** 提示导出及诊断结果。 */
  function notice(text:string):void{el('notice').textContent=text;el('notice').hidden=false;clearTimeout(messageTimer);messageTimer=window.setTimeout(()=>{el('notice').hidden=true;},4500);}
  /** 在纵横屏均留出可操作边缘。 */
  function fit(shot:Shot,name:string):number{
    const aspect=viewport.clientWidth/Math.max(1,viewport.clientHeight);
    const width=aspect<.84?(PORTRAIT_WIDTHS[name]??shot.width):shot.width;
    return Math.max(shot.span,width/aspect);
  }
  /** 重算正交视锥，同时保留用户缩放。 */
  function projection():void{const h=currentSpan/2,w=h*viewport.clientWidth/Math.max(1,viewport.clientHeight);camera.left=-w;camera.right=w;camera.top=h;camera.bottom=-h;camera.updateProjectionMatrix();needsDraw=true;}
  /** 拖动结束后从实际机位续接，保留用户的平移、俯仰与缩放。 */
  function adoptOrbit():void {
    offset.subVectors(camera.position,orbit.target).normalize();
    tourAngle=Math.atan2(offset.x,offset.z);tourTilt=Math.asin(THREE.MathUtils.clamp(offset.y,-1,1));
    const view=framing.sample(tourAngle,tourTilt);
    offset.subVectors(orbit.target,view.target);
    pan.set(offset.dot(framing.right),offset.dot(framing.up));
    fitScale=currentSpan/fit(view,'tour');adjusted=false;
  }
  /** 在同一条连续轨迹上拉开画幅，最后三秒把角速度平滑交给环绕。 */
  function openingPose(seconds:number):void{
    const aspect=viewport.clientWidth/Math.max(1,viewport.clientHeight);
    const portrait=1-THREE.MathUtils.smoothstep(aspect,.62,1.4);
    const u=THREE.MathUtils.clamp((seconds-.7)/(OPENING_DURATION-.7),0,1);
    const blend=THREE.MathUtils.smootherstep(u,0,1);
    const endYaw=-.70-.79*portrait,endTilt=.34+.51*portrait;
    const tail=THREE.MathUtils.clamp((seconds-OPENING_DURATION+3)/3,0,1);
    // smoothstep 的积分从零速度起步，到交接点的一阶导数恰为正常环绕速度。
    const travel=3*TOUR_SPEED*tail**3*(1-.5*tail);
    tourAngle=THREE.MathUtils.lerp(startYaw,endYaw,blend)-travel;
    tourTilt=THREE.MathUtils.lerp(startTilt,endTilt,blend)+.07*(Math.cos(endYaw)-Math.cos(endYaw-travel));
    const full=framing.sample(tourAngle,tourTilt);
    const nearSpan=Math.max(streetCorner.span,THREE.MathUtils.lerp(streetCorner.width,5.65,portrait)/aspect);
    const farSpan=fit(full,'tour');
    currentSpan=nearSpan*(farSpan/nearSpan)**blend;
    // 取对数插值的视幅计算平移量，让拉远过程中的街角持续留在画面内。
    const pull=(currentSpan-nearSpan)/Math.max(.001,farSpan-nearSpan);
    orbit.target.lerpVectors(streetCorner.target,full.target,pull);
    camera.position.copy(orbit.target).addScaledVector(full.direction,64);
    projection();
  }
  /** 近景路线用街区自己的尺度构图，视幅与全城轮廓独立。 */
  function routeShot(key:FilmRoute){
    return filmCamera.sample(key,routeSeconds,viewport.clientWidth/Math.max(1,viewport.clientHeight));
  }
  /** 路线播放与城市时钟分开，可停在任意一帧；拖动结束后缓慢接回原进度。 */
  function followRoute(key:FilmRoute,delta:number):void{
    if(touching)return;
    if(routeDetached){
      idle+=delta;
      if(idle>=4)setView(key,false,true);
      return;
    }
    routeSeconds=(routeSeconds+delta)%FILM_ROUTES[key].duration;
    const view=routeShot(key);
    orbit.target.copy(view.target);camera.position.copy(view.target).addScaledVector(view.direction,view.distance);
    currentSpan=view.span;projection();
  }
  /** 全速四分钟一圈；松手四秒后在两秒内加速，放大时放慢角速度。 */
  function advanceOrbit(delta:number):void{
    if(touching)return;
    if(openingSeconds!==null){
      openingSeconds=Math.min(OPENING_DURATION,openingSeconds+delta);
      openingPose(openingSeconds);
      if(openingSeconds>=OPENING_DURATION){openingSeconds=null;idle=6;}
      return;
    }
    idle+=delta;
    if(idle<=4)return;
    if(adjusted)adoptOrbit();
    const previousAngle=tourAngle;
    tourAngle-=delta*TOUR_SPEED*THREE.MathUtils.smoothstep(idle,4,6)/Math.sqrt(Math.max(1,camera.zoom));
    tourTilt=THREE.MathUtils.clamp(tourTilt+.07*(Math.cos(previousAngle)-Math.cos(tourAngle)),-.09,1.42);
    const view=framing.sample(tourAngle,tourTilt);
    orbit.target.copy(view.target).addScaledVector(framing.right,pan.x).addScaledVector(framing.up,pan.y);
    camera.position.copy(orbit.target).addScaledVector(view.direction,64);
    currentSpan=fit(view,'tour')*fitScale;projection();
  }
  /** 从真实载具读取镜头焦点，渡轮镜头留出水线和尾流。 */
  function vehicleTarget(name:'taxi'|'ferry'):THREE.Vector3{
    const point=presets[name].target;
    point.copy(name==='taxi'?cars.root.children[0].position:boat.root.position);
    point.y+=name==='taxi'?.64:.45;
    return point;
  }
  /** 随船或随车平移机位，入场转镜也会追踪行驶中的载具。 */
  function trackVehicle(name:'taxi'|'ferry'):void{
    const point=vehicleTarget(name);
    if(transition){
      transition.toTarget.copy(point);transition.to.copy(point).addScaledVector(presets[name].direction,FOCUS_DISTANCES[name]);
    }else{
      camera.position.add(offset.copy(point).sub(orbit.target));orbit.target.copy(point);
    }
  }
  /** 选中具名机位时平滑过渡，开始环绕时沿用当前位置的方位。 */
  function setView(name:string,instant=false,returning=false):void{
    const film=isFilmRoute(name);
    if(name!==selected&&!instant)routeSeconds=0;
    routeDetached=false;
    if(!instant)openingSeconds=null;
    if(name==='tour'&&!instant){
      offset.subVectors(camera.position,orbit.target).normalize();
      tourAngle=Math.atan2(offset.x,offset.z);tourTilt=THREE.MathUtils.clamp(Math.asin(offset.y),-.09,1.42);
      pan.set(0,0);fitScale=1;idle=6;adjusted=false;
    }
    if(name==='taxi'||name==='ferry')vehicleTarget(name);
    const shot=film?routeShot(name):null;
    const view=shot??(name==='tour'?framing.sample(tourAngle,tourTilt):presets[name]);if(!view)return;
    if(!instant){touring=name==='tour'||(film&&(returning||!reducedMotion.matches));if(touring)playing=true;}
    selected=name;guide.cameraState(name,touring);if(!instant)rememberPreview();
    const span=shot?.span??(fit(view,name)*(name==='tour'?fitScale:1)),distance=shot?.distance??(name==='tour'?64:FOCUS_DISTANCES[name]??56);
    const destination=view.target.clone().addScaledVector(view.direction,distance);
    const visualSpan=currentSpan/camera.zoom;camera.zoom=1;
    if(instant||reducedMotion.matches){transition=null;currentSpan=span;orbit.target.copy(view.target);camera.position.copy(destination);projection();orbit.update();}
    else transition={start:performance.now(),from:camera.position.clone(),to:destination,fromTarget:orbit.target.clone(),toTarget:view.target.clone(),span0:visualSpan,span1:span};
    needsDraw=true;
  }
  const depthAxis=new THREE.Vector3(),depthOffset=new THREE.Vector3();
  /** 在正交观察轴上给包围球留足深度；平移、缩放后继续转动时也不会切掉模型。 */
  function keepCityInDepth():void{
    depthAxis.subVectors(camera.position,orbit.target);
    const distance=depthAxis.length();
    if(distance<.001)return;
    depthAxis.divideScalar(distance);
    const center=depthOffset.subVectors(cityBounds.center,orbit.target).dot(depthAxis);
    const nearLimit=center+cityBounds.radius+camera.near+1;
    const farLimit=center-cityBounds.radius+camera.far-1;
    const safe=THREE.MathUtils.clamp(distance,Math.max(1,nearLimit),Math.max(1,farLimit));
    if(Math.abs(distance-safe)<.001)return;
    camera.position.copy(orbit.target).addScaledVector(depthAxis,safe);camera.updateMatrixWorld();needsDraw=true;
  }
  /** 手动拖动或缩放会接管镜头，街景仍然自然运行。 */
  function manual():void{
    idle=0;openingSeconds=null;
    if(isFilmRoute(selected)){routeDetached=true;transition=null;needsDraw=true;return;}
    if(touring){adjusted=true;transition=null;return;}
    if(!selected&&!transition)return;
    keepCityInDepth();transition=null;selected=null;guide.cameraState(null,false);
    plate?.invalidate();reflectionDirty=true;rememberPreview();
  }
  /** 显式暂停会保持暂停，按播放或重新选择环绕后恢复。 */
  function toggleTour():void{
    if(touring){if(isFilmRoute(selected)&&transition)routeDetached=true;touring=false;transition=null;guide.cameraState(selected,false);}
    else if(isFilmRoute(selected)){
      if(routeDetached)setView(selected,false,true);
      else {touring=true;playing=true;guide.cameraState(selected,true);}
    }
    else if(selected==='tour'){touring=true;playing=true;idle=6;adjusted=openingSeconds===null;guide.cameraState('tour',true);}
    else setView(DEFAULT_FILM_ROUTE,false,true);
  }
  /** 强度只送往对应的灯组和材质。独看与还原不移动相机，也不改城市时钟。 */
  function applyMix():void{
    gains=sourceGains(lightMix);lighting.setNight(night,haze,gains,lightMix.softness);
    setPedestrianNight(night,gains.practical);setQuayWetness(wetness,gains.ambient);updateMaterials(gains);
    if(scene.fog instanceof THREE.Fog){
      // 使用天气给出的原始能见度；反复拖动不会对已经缩放的雾距做累乘。
      const mist=lightMix.mist;
      scene.fog.near=mist>0?baseFogNear/Math.sqrt(mist):10000;
      scene.fog.far=mist>0?baseFogFar/Math.sqrt(mist):10100;
    }
    guide.mixState(lightMix);plate?.invalidate();reflectionDirty=true;needsDraw=true;
  }
  /** 更新单个推子，所有量以原场景的标称强度为一。 */
  function adjustMix(key:LightChannel,value:number):void{lightMix[key]=value;applyMix();}
  /** 再按同一类灯即可回到之前的组合。 */
  function soloSource(key:SourceChannel):void{lightMix.solo=lightMix.solo===key?null:key;applyMix();}
  /** 仅恢复调光台，不打断天气、机位、动画或游览进度。 */
  function resetMix():void{lightMix={...DEFAULT_LIGHT_MIX};palette.resetAmbient();applyMix();}
  /** 天气同时改变降水、空气、脚下反光和江面雨纹。 */
  function setWeather(value:Weather):void {
    weather=value;reflectionDirty=true;
    wetness=({clear:.06,snow:.34,rain:1,mist:.55})[value];haze=({clear:0,snow:.08,rain:.42,mist:.93})[value];
    weatherScene.set(value,night);water.setRain(value==='rain'?1:0);
    if(scene.fog instanceof THREE.Fog){baseFogNear=scene.fog.near;baseFogFar=scene.fog.far;}
    applyMix();
    el('museum').dataset.weather=value;
    guide.environmentState(weather,night);needsDraw=true;
  }
  /** 天光独立于降水，可在同一机位对照暮色与圣诞夜灯。 */
  function setNight(value:boolean):void{night=value;palette.setNight(night);el('museum').classList.toggle('night',night);setWeather(weather);}
  /** 导出命名网格、完整 48 秒动作及无人机形态键。 */
  async function exportModel():Promise<ArrayBuffer>{
    const liveOffset=showOffset;showOffset=0;exportingModel=true;
    archive?.restore();people.setExportMode(true);skylineShow.setExportMode(true);boat.setExportMode(true);
    try{return await exportAnimatedCity(world,animate,time,[train.root,people.root,cars.root,boat.root,skylineShow.root]);}
    finally{archive?.detach();exportingModel=false;showOffset=liveOffset;people.setExportMode(false);skylineShow.setExportMode(false);boat.setExportMode(style==='splat');animate(time);previous=0;needsDraw=true;}
  }
  /** 允许浏览器完成文件读取后回收下载地址。 */
  async function download():Promise<void>{
    const button=el<HTMLButtonElement>('export');button.disabled=true;button.textContent='导出中…';
    try{const bytes=await exportModel(),url=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'}));const a=document.createElement('a');a.href=url;a.download='上海浦江圣诞夜.glb';a.click();setTimeout(()=>URL.revokeObjectURL(url),20000);notice('含 48 秒动画的 GLB 已导出');}
    catch{notice('导出失败，请重试');}finally{button.disabled=false;button.textContent='下载动画模型';}
  }
  const bufferSize=new THREE.Vector2();
  /** 只改变三维缓冲区的像素密度；巡游、选中机位和手动缩放均持续有效。 */
  function resizeBuffer():void{
    const w=viewport.clientWidth,h=viewport.clientHeight;if(!w||!h)return;
    const ratio=budget.ratio(w,h,gpu);
    if(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio)||renderer.getPixelRatio()!==ratio)renderer.setDrawingBufferSize(w,h,ratio);
    renderer.getDrawingBufferSize(bufferSize);
    optics.resize(bufferSize.x,bufferSize.y,budget.effects);needsDraw=true;
  }
  let viewportWidth=0,viewportHeight=0;
  /** 真实窗口变化才重新适配机位，自适应降采样不会把镜头拉回。 */
  function resize():void{
    if(viewportWidth===viewport.clientWidth&&viewportHeight===viewport.clientHeight)return;
    const initial=viewportWidth===0;
    viewportWidth=viewport.clientWidth;viewportHeight=viewport.clientHeight;budget.reset();resizeBuffer();
    const stillOpening=initial&&!resume&&reducedMotion.matches;
    if(isFilmRoute(selected)&&routeDetached){projection();}
    else if(selected==='tour'&&(openingSeconds!==null||stillOpening)){
      if(initial)guide.cameraState('tour',touring);
      openingPose(openingSeconds??OPENING_DURATION);orbit.update();
    }else if(selected==='tour'&&!initial){
      if(!adjusted)currentSpan=fit(framing.sample(tourAngle,tourTilt),'tour')*fitScale;
      projection();
    }else if(selected)setView(selected,true);else projection();
  }
  /** 更新人物步态、列车开门、落雪以及相机转场。 */
  function render(now:number):void{
    if(document.hidden){previous=0;return;}
    const frameStart=performance.now();
    const delta=previous?THREE.MathUtils.clamp((now-previous)/1000,0,.16):0;previous=now;
    if(playing&&!exportingModel){if(budget.observe(delta,Boolean(queue)))resizeBuffer();time+=delta;animate(time);weatherScene.time.value=time;needsDraw=true;}
    if(selected==='taxi'||selected==='ferry')trackVehicle(selected);
    if(transition){
      const u=Math.min(1,(now-transition.start)/(isFilmRoute(selected)?1700:850)),blend=THREE.MathUtils.smootherstep(u,0,1);
      const a=new THREE.Spherical().setFromVector3(offset.copy(transition.from).sub(transition.fromTarget));
      const b=new THREE.Spherical().setFromVector3(direction.copy(transition.to).sub(transition.toTarget));
      const deltaAngle=Math.atan2(Math.sin(b.theta-a.theta),Math.cos(b.theta-a.theta));
      a.set(THREE.MathUtils.lerp(a.radius,b.radius,blend),THREE.MathUtils.lerp(a.phi,b.phi,blend),a.theta+blend*deltaAngle);
      orbit.target.lerpVectors(transition.fromTarget,transition.toTarget,blend);camera.position.copy(orbit.target).add(offset.setFromSpherical(a));
      currentSpan=THREE.MathUtils.lerp(transition.span0,transition.span1,blend);projection();if(u===1)transition=null;
    }else if(touring&&playing){
      if(isFilmRoute(selected))followRoute(selected,delta);else advanceOrbit(delta);
    }
    if(selected==='show'&&!transition&&playing&&!reducedMotion.matches){
      const phase=THREE.MathUtils.euclideanModulo(time+showOffset,48);
      const follow=THREE.MathUtils.smootherstep(phase,2.5,13.0)*(1-THREE.MathUtils.smootherstep(phase,23.0,31.6));
      const shot=presets.show;
      orbit.target.set(shot.target.x+.36*follow,shot.target.y+3.25*follow,shot.target.z-.9*follow);
      camera.position.set(6.5-2.6*follow,12.4-1.8*follow,43).normalize().multiplyScalar(53).add(orbit.target);
      currentSpan=fit(shot,'show')*(1-.10*follow);projection();
    }
    if(!gpu&&time-lastShadow>.54){renderer.shadowMap.needsUpdate=true;lastShadow=time;}
    orbit.update();
    if(selected===null||isFilmRoute(selected)&&routeDetached||selected==='tour'&&touring&&adjusted)keepCityInDepth();
    if(needsDraw||capture.recording){
      if((reflectionDirty||!playing)&&'invalidate' in optics)optics.invalidate();
      water.update(time,night,gains.ambient,gains.directional);
      trainLive?.update(train.revision);taxiLive?.update();
      detail?.setShadowFrame(reflectionDirty||(!gpu&&renderer.shadowMap.needsUpdate));
      detail?.update(camera,Math.max(viewportHeight,bufferSize.y));
      people.prepareView(camera);
      floorLights?.update(camera,night,wetness,gains.practical);
      wetRoad.update(night,wetness,gains.practical);
      weatherScene.updateSnow(camera,orbit.target,time,viewportWidth,viewportHeight,INDOOR_VIEWS.has(selected??''));
      backdrop.update(camera,night,haze,gains.ambient);
      optics.setAtmosphere(lightMix.softness,lightMix.mist,camera.position.distanceTo(orbit.target),.7*gains.ambient+.3*gains.directional);
      if(style!=='splat'||!cloud.draw(()=>optics.draw(scene,night,wetness,haze,'splat'))){
        // 第一份点云尚在传输时，镜头与动画仍然响应操作。
        const mode=style==='splat'?'natural':style;
        if(mode==='natural'||mode==='pixel'){mirror.update(camera,time,reflectionDirty);reflectionDirty=false;}
        const frame=mode==='natural'?undefined:previewCamera.update(orbit.target,bufferSize,viewport.clientWidth,viewport.clientHeight);
        const cached=mode==='natural'&&plate?.begin(Boolean(transition)||touring);
        try{optics.draw(scene,night,wetness,haze,mode,frame);}
        finally{if(cached)plate?.end();}
      }
      capture.afterDraw(performance.now());needsDraw=false;
      if(playing&&!exportingModel)budget.measure(queue,frameStart);
    }
  }
  // 仅在拖动、缩放或键盘平移时接管镜头。触屏轻点可唤出设置而不中断巡游。
  orbit.addEventListener('start',()=>{touching=true;idle=0;});
  orbit.addEventListener('end',()=>{touching=false;idle=0;});
  let pointerOrigin:{id:number;x:number;y:number}|null=null;
  canvas.addEventListener('pointerdown',event=>{
    if(!event.isPrimary){manual();return;}
    pointerOrigin={id:event.pointerId,x:event.clientX,y:event.clientY};
  },true);
  canvas.addEventListener('pointermove',event=>{
    if(pointerOrigin?.id===event.pointerId&&Math.hypot(event.clientX-pointerOrigin.x,event.clientY-pointerOrigin.y)>4)manual();
  },true);
  canvas.addEventListener('pointerup',()=>{pointerOrigin=null;},true);
  canvas.addEventListener('pointercancel',()=>{pointerOrigin=null;},true);
  canvas.addEventListener('wheel',manual,{capture:true,passive:true});
  canvas.addEventListener('keydown',event=>{if(event.key.startsWith('Arrow'))manual();},true);
  detail='staticRoot' in lighting&&lighting.staticRoot instanceof THREE.Object3D
    ?renderDetail(lighting.staticRoot,people.root,()=>{plate?.invalidate();needsDraw=true;}):null;
  window.addEventListener('pagehide',event=>{if(!event.persisted)detail?.dispose();});
  // 在同一个标签页内打开另一条巡游链接时，直接切换镜头，保留已经载入的街区。
  window.addEventListener('hashchange',()=>{
    const key=location.hash.slice(1)||DEFAULT_FILM_ROUTE;
    if(isFilmRoute(key)&&key!==selected)setView(key);
  });
  orbit.addEventListener('change',()=>{needsDraw=true;});
  el('export').hidden=entry!=='model';el('export').onclick=()=>void download();
  el('full').hidden=!document.fullscreenEnabled;
  el('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await el('museum').requestFullscreen();}catch{notice('当前窗口无法开启全屏');}};
  document.addEventListener('fullscreenchange',()=>{el('full').setAttribute('aria-label',document.fullscreenElement?'退出全屏':'全屏');el('full').title=el('full').getAttribute('aria-label')!;});
  document.addEventListener('keydown',e=>{if(e.metaKey||e.ctrlKey||e.altKey||e.target instanceof HTMLButtonElement||e.target instanceof HTMLAnchorElement||e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement)return;
    if(e.key===' '){e.preventDefault();toggleTour();}else if(e.key.toLowerCase()==='r')setView('home');});
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  if(!gpu)canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();renderer.setAnimationLoop(null);endArrival();el('loading').classList.remove('sr-only');el('loading').hidden=false;el('loading').textContent='图形设备连接已中断，请刷新以重新载入街区。';});
  document.addEventListener('visibilitychange',()=>{previous=0;needsDraw=true;});
  detail?.start();
  await arrivalStage('frame','正在准备第一帧',.90);
  resize();
  if(resume){
    selected=resume.selected==='cinema'?'tour':resume.selected;touring=resume.touring;playing=resume.playing;tourAngle=resume.angle;time=resume.time;showOffset=resume.showOffset;
    routeDetached=resume.routeDetached??false;routeSeconds=resume.routeSeconds??0;
    weather=resume.weather;night=resume.night;currentSpan=resume.span;camera.zoom=resume.zoom;transition=null;
    camera.position.fromArray(resume.position);orbit.target.fromArray(resume.target);projection();orbit.update();
    if(openingSeconds!==null){openingPose(openingSeconds);orbit.update();}
    else if(touring&&selected==='tour')adoptOrbit();
    guide.cameraState(selected,touring);
  }
  animate(time);setNight(night);weatherScene.time.value=time;new ResizeObserver(resize).observe(viewport);
  // 拉远后首次入镜的建筑与镜像也需要建立渲染对象。在等待画面下用真实附件生成它们。
  if(gpu&&style==='natural'&&touring&&!resume){
    const startPosition=camera.position.clone(),startTarget=orbit.target.clone(),startSpan=currentSpan;
    const wasPlaying=playing;
    touring=false;playing=false;
    try{
      for(const yaw of [-.74,2.39]){
        const overview=framing.sample(yaw,.44);
        orbit.target.copy(overview.target);
        camera.position.copy(overview.target).addScaledVector(overview.direction,64);
        currentSpan=fit(overview,'tour');projection();orbit.update();
        reflectionDirty=true;previous=0;render(performance.now());
        await presentFirstFrame(renderer,queue);
      }
    }finally{
      touring=true;playing=wasPlaying;currentSpan=startSpan;
      camera.position.copy(startPosition);orbit.target.copy(startTarget);
      projection();orbit.update();previous=0;reflectionDirty=true;
    }
  }
  // 首次使用实际渲染目标编译管线，避免在默认画布格式下预编译第二套变体。
  render(performance.now());
  // 原生后端首遍绘制会生成环境反射与阴影纹理。静态开场也需用它们重绘一次。
  if(gpu){
    const now=await new Promise<number>(resolve=>requestAnimationFrame(resolve));
    previous=0;needsDraw=true;render(now);
  }
  await presentFirstFrame(renderer,queue);
  previous=0;await renderer.setAnimationLoop(render);
  viewport.inert=false;viewport.setAttribute('aria-busy','false');
  el('arrival').setAttribute('aria-hidden','true');el('arrival').style.setProperty('--built','1');
  el<HTMLButtonElement>('export').disabled=false;el('loading').hidden=true;el('museum').dataset.ready='true';el('controls').hidden=false;
  if(reducedMotion.matches)endArrival();else window.setTimeout(endArrival,420);
}
/** 捕获异步设备初始化及首帧失败，保留可访问的回退入口。 */
async function openCity():Promise<void>{
  try{await start();}catch(error){
    console.error(error);
    if(el('museum').dataset.renderer==='webgpu'){changeEngine('webgl2',null,true);return;}
    endArrival();el('loading').hidden=false;el('loading').classList.remove('sr-only');el('loading').textContent='场景载入失败，请开启浏览器硬件加速后刷新。';
  }
}
winterMusic();
void openCity();
