import {COLOR_KEY,readColors,type BackdropMode} from './backdrop-palette';
const DEFAULT_BACKGROUND='#000000';
const CHANNELS=['R','G','B'] as const;
type Target='background'|'ambient';
/** 同步色块与三个 8 位通道，背景和半球天光分别提交给渲染器。 */
export function sceneColors(apply:(background:string,ambient:string,mode:BackdropMode)=>void){
  const saved=readColors();
  let night=true;
  const rows=document.getElementById('colorRows')!;
  const modeSelect=document.getElementById('backdropMode') as HTMLSelectElement;
  /** 主动改动配色后，清除本次演示链接的机位外观覆盖。 */
  function clearOverride():void{
    const url=new URL(location.href);
    if(url.searchParams.has('backdrop')){
      url.searchParams.delete('backdrop');try{history.replaceState(history.state,'',url);}catch{/* 嵌入时保持现有地址。 */}
    }
  }
  modeSelect.onchange=()=>{saved.mode=modeSelect.value==='solid'?'solid':'air';clearOverride();sync();persist();};
  const editors:ReadonlyArray<{key:Target;name:string}>=[
    {key:'background',name:'背景'},{key:'ambient',name:'环境光'},
  ];
  const inputs=new Map<Target,{picker:HTMLInputElement;channels:HTMLInputElement[]}>();
  /** 写入已提交的选择，系统禁用存储时仍可调色。 */
  function persist():void{
    try{localStorage.setItem(COLOR_KEY,JSON.stringify({...saved,mode:saved.mode??'air'}));}catch{/* 私密模式仅保留本页设置。 */}
  }
  /** 切换天光时，沿用自选色或取该时段默认值。 */
  function sync():void{
    const colors={background:saved.background??DEFAULT_BACKGROUND,ambient:saved.ambient??(night?'#c4c4c4':'#dce5e9')};
    for(const [key,{picker,channels}] of inputs){
      const hex=colors[key];
      picker.value=hex;
      channels.forEach((input,i)=>{
        const decimal=String(parseInt(hex.slice(1+2*i,3+2*i),16));
        if(input.value!==decimal)input.value=decimal;
      });
    }
    modeSelect.value=saved.mode??'air';
    apply(colors.background,colors.ambient,saved.mode??'air');
  }
  for(const {key,name} of editors){
    const label=document.createElement('label'),picker=document.createElement('input');
    picker.type='color';picker.id=key+'Color';label.htmlFor=picker.id;label.textContent=name;
    picker.setAttribute('aria-label',name+'选色器');rows.append(label,picker);
    const channels=CHANNELS.map((channel,i)=>{
      const input=document.createElement('input');input.type='number';input.inputMode='numeric';
      input.min='0';input.max='255';input.step='1';input.setAttribute('aria-label',name+' '+channel);
      input.oninput=()=>{
        if(!input.validity.valid||input.value==='')return;
        const start=1+2*i,part=input.valueAsNumber.toString(16).padStart(2,'0');
        saved[key]=picker.value.slice(0,start)+part+picker.value.slice(start+2);sync();
      };
      input.onchange=()=>{sync();persist();};input.onblur=sync;rows.append(input);return input;
    });
    inputs.set(key,{picker,channels});
    picker.oninput=()=>{saved[key]=picker.value;sync();};
    picker.onchange=()=>{saved[key]=picker.value;sync();persist();};
  }
  document.getElementById('colorReset')!.onclick=()=>{delete saved.background;delete saved.ambient;delete saved.mode;clearOverride();sync();persist();};
  /** 灯光面板的还原同时恢复天光色。 */
  function resetAmbient():void{delete saved.ambient;sync();persist();}
  /** 每次昼夜转换只同步一次色值。 */
  function setNight(value:boolean):void{night=value;sync();}
  sync();
  return {setNight,resetAmbient};
}
