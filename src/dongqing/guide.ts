import {FILM_ROUTES,SHOT_SECONDS} from './film-routes';
import {LIGHT_CHANNELS,LIGHT_LABELS,SOURCE_CHANNELS,type LightMix,type SourceChannel,type LightChannel} from './light-mix';
import {PREVIEW_MODES,type PreviewMode} from './preview-modes';

export const WEATHER_LABELS = {clear:'晴朗',snow:'小雪',rain:'冬雨',mist:'江雾'} as const;
export type Weather = keyof typeof WEATHER_LABELS;
const GROUPS = [
  ['两岸', [['tour','全城大环绕'],['river','黄浦江全景'],['ferry','随船看江'],['home','浦西全景'],['back','浦东全景'],['show','无人机烟花']]],
  ['浦西', [['wukang','武康大楼'],['temple','静安寺'],['nanjing','南京西路'],['treeLights','圣诞街树'],['crossing','路口灯下'],['garden','豫园'],['bund','外滩建筑群'],['bundRoof','穹顶与钟楼'],['crowd','街边看行人'],['taxi','沿街看出租车']]],
  ['浦东', [['pearl','东方明珠'],['lanterns','滨江灯下'],['lujiazui','陆家嘴三塔'],['rearLane','滨江背街']]],
  ['地下', [['metro','两层剖面'],['hall','B1 地下商街'],['platform','B2 地铁站台'],['passage','地下步行廊'],['rearSection','轮渡与泵井']]],
  ['模型观察', [['axon','等距全景'],['plan','两岸俯视'],['elevation','滨江立面'],['streetElevation','街区正立面'],['cutaway','地下侧剖']]]
] as const;
const ICONS:Record<string,string> = {
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  map:'<path d="m3 6 6-2 6 3 6-2v13l-6 2-6-3-6 2zM9 4v13m6-10v13"/>',
  snow:'<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5M4.7 10.1l3.5-.9-.9-3.4m9.4 12.4-.9-3.4 3.5-.9m0-3.8-3.5-.9.9-3.4m-9.4 12.4.9-3.4-3.5-.9"/>',
  clear:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  rain:'<path d="M6 14h11a3.5 3.5 0 0 0 .1-7 5.2 5.2 0 0 0-9.9.1A3.5 3.5 0 0 0 6 14zm1 3-1 2m6-2-1 3m6-3-1 2"/>',
  mist:'<path d="M4 10h16M2 14h15m-9 4h14M5.5 6.5a4 4 0 0 1 7.5-.7 3.3 3.3 0 0 1 4.4 1"/>',
  full:'<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  pause:'<path d="M8 5v14m8-14v14" stroke-width="3"/>',play:'<path d="m8 5 11 7-11 7z" fill="currentColor" stroke="none"/>'
};
/** 字形以统一描边绘制，按键名称由正文或无障碍标签给出。 */
function icon(key:string):string {return '<svg aria-hidden="true" viewBox="0 0 24 24">'+ICONS[key]+'</svg>';}
/** 将机位、环境、风格和巡游动作收进罗盘，默认只显示正在运行的街景。 */
export function cityGuide(onView:(key:string)=>void,onWeather:(weather:Weather)=>void,onLight:(night:boolean)=>void,onTour:()=>void,onStyle:(style:PreviewMode)=>void,onMix:(key:LightChannel,value:number)=>void,onSolo:(key:SourceChannel)=>void,onReset:()=>void) {
  /** 获取页面模板中的控件。 */
  function elem(id:string):HTMLElement { return document.getElementById(id)!; }
  const controls=elem('controls'),compass=elem('compass'),desk=elem('desk'),canvas=elem('scene');
  const tabs=[elem('guide'),elem('env'),elem('styles'),elem('studio')],panels=[elem('guidePanel'),elem('skyPanel'),elem('stylePanel'),elem('studioPanel')];
  const styleButtons:HTMLButtonElement[]=[];
  let hideTimer=0,selectedTab=0,tabNavigation=false;
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach(node=>node.innerHTML=icon(node.dataset.icon!));
  /** 闲置后隐去罗盘，键盘焦点和正在使用的面板始终可见。 */
  function wake():void {
    controls.dataset.awake='';
    clearTimeout(hideTimer);
    hideTimer=window.setTimeout(()=>{
      if(desk.hidden&&!compass.matches(':focus-visible')&&!compass.matches(':hover'))delete controls.dataset.awake;
    },2500);
  }
  /** 开合面板时保持焦点可预测，防止焦点滞留在隐藏的面板内。 */
  function setOpen(open:boolean,restore=false):void {
    desk.hidden=!open;compass.setAttribute('aria-expanded',String(open));
    wake();
    if(open)tabs[selectedTab].focus({preventScroll:true});
    else if(restore)compass.focus({preventScroll:true});
  }
  /** 标签页共用一个焦点入口，左右键循环选择，首尾键直达两端。 */
  function selectTab(index:number):void {
    selectedTab=index;
    tabs.forEach((tab,i)=>{
      tab.setAttribute('aria-selected',String(index===i));tab.tabIndex=index===i?0:-1;panels[i].hidden=index!==i;
    });
    tabs[index].focus({preventScroll:true});
  }
  compass.onclick=()=>setOpen(desk.hidden,true);
  elem('dismiss').onclick=()=>setOpen(false,true);
  tabs.forEach((tab,i)=>{
    tab.onclick=()=>selectTab(i);
    tab.onkeydown=event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
      const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:
        (i+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
      event.preventDefault();selectTab(next);
    };
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Tab'){tabNavigation=true;wake();}
    if(event.key==='Escape'&&!desk.hidden){event.preventDefault();setOpen(false,true);}
  });
  controls.addEventListener('focusout',event=>{
    // 部分触屏浏览器轻点按钮的 relatedTarget 为 null；仅键盘离开或焦点确实移出才收起。
    const next=event.relatedTarget as Node|null;
    if(!desk.hidden&&!controls.contains(next)&&(next!==null||tabNavigation))setOpen(false);
  });
  controls.addEventListener('pointerleave',wake);
  document.addEventListener('pointerdown',event=>{
    tabNavigation=false;
    if(!desk.hidden&&!controls.contains(event.target as Node))setOpen(false);
  },true);
  document.addEventListener('pointermove',event=>{
    if(event.pointerType==='mouse'&&!event.buttons&&desk.hidden)wake();
  },{passive:true});
  // 触屏轻点唤出罗盘；拖动或双指缩放只操纵模型。
  let touch:{id:number;x:number;y:number}|null=null;
  canvas.addEventListener('pointerdown',event=>{
    touch=event.pointerType!=='mouse'&&event.isPrimary?{id:event.pointerId,x:event.clientX,y:event.clientY}:null;
  });
  canvas.addEventListener('pointermove',event=>{
    if(touch?.id===event.pointerId&&Math.hypot(event.clientX-touch.x,event.clientY-touch.y)>6)touch=null;
  });
  canvas.addEventListener('pointerup',event=>{
    if(touch?.id===event.pointerId)wake();
    touch=null;
  });
  canvas.addEventListener('pointercancel',()=>{touch=null;});
  const routes=document.createElement('fieldset');routes.className='film-routes';
  const heading=document.createElement('legend');heading.textContent='电影巡游 · '+SHOT_SECONDS+' 秒 / 段';routes.append(heading);
  for(const [key,route] of Object.entries(FILM_ROUTES)){
    const button=document.createElement('button');button.type='button';button.dataset.view=key;
    const label=document.createElement('span'),movement=document.createElement('small');
    label.textContent=route.label;movement.textContent=route.move;
    button.append(label,movement);button.onclick=()=>{setOpen(false,true);onView(key);};routes.append(button);
  }
  elem('viewList').append(routes);
  for(const [group,items] of GROUPS){
    const block=document.createElement('div');block.className='guide-group';
    if(group==='模型观察')block.classList.add('model-views');
    const title=document.createElement('strong');title.textContent=group;block.append(title);
    for(const [key,label] of items){
      const b=document.createElement('button');b.textContent=label;b.dataset.view=key;
      b.onclick=()=>{setOpen(false,true);onView(key);};block.append(b);
    }
    elem('viewList').append(block);
  }
  for(const [index,mode] of PREVIEW_MODES.entries()){
    const button=document.createElement('button');button.type='button';button.className='style-choice';button.dataset.style=mode.key;
    button.title=mode.description;button.setAttribute('aria-description',mode.description);
    const swatch=document.createElement('span');swatch.className='style-swatch';swatch.setAttribute('aria-hidden','true');
    swatch.style.backgroundPositionX=(100*index/(PREVIEW_MODES.length-1))+'%';
    const caption=document.createElement('span');caption.className='style-caption';caption.textContent=mode.label;
    button.append(swatch,caption);button.onclick=()=>onStyle(mode.key);
    // 横排两格，与触屏相同；键盘可按方向键定位，再用回车或空格对照风格。
    button.onkeydown=event=>{
      const offset=({ArrowLeft:-1,ArrowRight:1,ArrowUp:-2,ArrowDown:2} as Record<string,number>)[event.key];
      if(!offset)return;
      event.preventDefault();styleButtons[index+offset]?.focus();
    };
    styleButtons.push(button);elem('styleChoices').append(button);
  }
  for(const [key,label] of Object.entries(WEATHER_LABELS)){
    const b=document.createElement('button');b.dataset.weather=key;
    b.innerHTML='<span class="choice-icon">'+icon(key)+'</span>'+label;
    b.onclick=()=>onWeather(key as Weather);elem('weatherChoices').append(b);
  }
  document.querySelectorAll<HTMLButtonElement>('[data-light]').forEach(b=>b.onclick=()=>onLight(b.dataset.light==='night'));
  const inputs=new Map<LightChannel,{row:HTMLDivElement;slider:HTMLInputElement;output:HTMLOutputElement;solo?:HTMLButtonElement}>();
  for(const key of LIGHT_CHANNELS){
    const channel=SOURCE_CHANNELS.find(source=>source===key);
    const [name,description]=LIGHT_LABELS[key],row=document.createElement('div');
    row.className='mix-row'+(channel?'':' mix-effects');
    const label=document.createElement('label'),title=document.createElement('span'),caption=document.createElement('span');
    label.className='mix-label';title.className='mix-title';caption.className='mix-caption';
    title.textContent=name;caption.textContent=description;caption.id='mix-desc-'+key;
    const slider=document.createElement('input');slider.type='range';slider.min='0';slider.max='200';slider.step='5';slider.id='mix-'+key;
    label.htmlFor=slider.id;slider.setAttribute('aria-label',name);slider.setAttribute('aria-describedby',caption.id);
    slider.oninput=()=>onMix(key,slider.valueAsNumber/100);
    const output=document.createElement('output');output.className='mix-value';output.htmlFor=slider.id;output.setAttribute('aria-live','off');
    label.append(title,caption);row.append(label,slider,output);
    let solo:HTMLButtonElement|undefined;
    if(channel){
      solo=document.createElement('button');solo.type='button';solo.className='mix-solo';solo.dataset.solo=channel;solo.textContent='独看';
      solo.setAttribute('aria-label','单独查看'+name);solo.onclick=()=>onSolo(channel);row.append(solo);
    }
    elem(channel?'sourceControls':'opticControls').append(row);inputs.set(key,{row,slider,output,solo});
  }
  elem('mixReset').onclick=onReset;elem('mixNatural').onclick=()=>onStyle('natural');
  /** 推子显示组合中的原始值；独看状态下其余光源可继续预调。 */
  function mixState(mix:LightMix):void{
    for(const [key,{row,slider,output,solo}] of inputs){
      const percent=Math.round(mix[key]*100);slider.value=String(percent);slider.setAttribute('aria-valuetext',percent+'%');
      output.value=percent+'%';solo?.setAttribute('aria-pressed',String(mix.solo===key));
      row.dataset.muted=String(Boolean(solo&&mix.solo&&mix.solo!==key));
    }
    const status=mix.solo?'仅看'+LIGHT_LABELS[mix.solo][0]:'组合照明';
    if(elem('mixStatus').textContent!==status)elem('mixStatus').textContent=status;
    const note=elem('mixTechnique');note.hidden=mix.solo!=='practical';
    if(!note.hidden)note.textContent=elem('museum').dataset.renderer==='webgpu'
      ?'建筑使用烘焙点光，行人沿路接收灯串和实时补光。'
      :'点光与聚光实时照明，行人另接收附近灯串的漫射光。';
  }
  elem('tour').onclick=()=>{setOpen(false,true);onTour();};
  /** 同步自由机位、巡游状态与按键朗读文字。 */
  function cameraState(key:string|null,touring:boolean):void {
    document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===key)));
    elem('tourIcon').innerHTML=icon(touring?'pause':'play');
    elem('tourLabel').textContent=touring?'暂停巡游':'继续巡游';elem('tour').setAttribute('aria-pressed',String(touring));
  }
  /** 在天气和天光选项中标出当前环境。 */
  function environmentState(weather:Weather,night:boolean):void {
    document.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.weather===weather)));
    document.querySelectorAll<HTMLButtonElement>('[data-light]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.light==='night')===night)));
  }
  /** 渲染器切换或恢复进度时，同步选中框与读屏状态，并保留当前焦点。 */
  function styleState(style:PreviewMode):void {
    elem('mixPreview').hidden=style==='natural';
    for(const button of styleButtons)button.setAttribute('aria-pressed',String(button.dataset.style===style));
  }
  styleState('natural');
  return {cameraState,environmentState,styleState,mixState};
}
