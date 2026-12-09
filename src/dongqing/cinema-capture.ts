const RECORD_FPS=30;
const VIDEO_TYPES=['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/mp4','video/webm'];

/** 按浏览器可用编码录制场景；录制画布保持开拍时的画幅，调色由主渲染器完成。 */
export function cinemaCapture(canvas:HTMLCanvasElement,redraw:()=>void){
  const photo=document.querySelector<HTMLButtonElement>('#photo')!;
  const record=document.querySelector<HTMLButtonElement>('#record')!;
  const stop=document.querySelector<HTMLButtonElement>('#stopTake')!;
  const clock=stop.querySelector('time')!;
  const status=document.getElementById('captureStatus')!;
  const file=document.querySelector<HTMLAnchorElement>('#captureFile')!;
  const score=document.querySelector<HTMLAudioElement>('#score')!;
  const engine=document.querySelector<HTMLSelectElement>('#engine')!;
  const supported=typeof MediaRecorder!=='undefined'&&typeof canvas.captureStream==='function';
  let still=false,starting=false,recorder:MediaRecorder|null=null,context:CanvasRenderingContext2D|null=null;
  let audio:AudioContext|undefined,source:MediaElementAudioSourceNode|undefined;
  let lastUrl='',startAt=0,nextFrame=0,timer=0;
  record.disabled=!supported;
  status.textContent=supported?'录制当前画面，配乐开关控制视频声音。':'当前浏览器支持拍照，录像功能不可用。';
  /** 下载后仍保留一个手动保存入口，下一份作品替换它。 */
  function save(blob:Blob,extension:string):void{
    if(!blob.size){status.textContent='没有收到画面，请重试。';return;}
    const old=lastUrl;
    lastUrl=URL.createObjectURL(blob);file.href=lastUrl;
    file.download='浦江圣诞夜-'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+extension;
    file.textContent=extension==='png'?'保存这张照片':'保存这段视频';file.hidden=false;
    status.textContent=extension==='png'?'照片已生成。':'录制已完成。';file.click();
    if(old)window.setTimeout(()=>URL.revokeObjectURL(old),30000);
  }
  /** 将完整构图等比放入固定尺寸画布，窗口变形时保留全部画面。 */
  function copyFrame(ctx:CanvasRenderingContext2D):void{
    const width=ctx.canvas.width,height=ctx.canvas.height;
    const scale=Math.min(width/canvas.width,height/canvas.height);
    const w=canvas.width*scale,h=canvas.height*scale;
    ctx.fillStyle='#101b28';ctx.fillRect(0,0,width,height);
    ctx.drawImage(canvas,(width-w)/2,(height-h)/2,w,h);
  }
  /** 在真正绘制完成的同一回调内取图，兼容回调结束后会清空的图形缓冲区。 */
  function afterDraw(now:number):void{
    if(still){
      still=false;
      try{
        const target=document.createElement('canvas');target.width=canvas.width;target.height=canvas.height;
        const ctx=target.getContext('2d',{alpha:false});
        if(!ctx)throw Error();
        copyFrame(ctx);target.toBlob(blob=>{
          photo.disabled=false;
          if(blob)save(blob,'png');else status.textContent='照片生成失败，请重试。';
        },'image/png');
      }catch{photo.disabled=false;status.textContent='照片生成失败，请重试。';}
    }
    if(context&&recorder?.state==='recording'&&now>=nextFrame){
      copyFrame(context);nextFrame=now+1000/RECORD_FPS-2;
    }
  }
  photo.onclick=()=>{still=true;photo.disabled=true;redraw();};
  /** 手动停止或离开标签页时都让编码器写完最后一段。 */
  function finish():void{
    if(recorder?.state==='recording'){recorder.stop();record.disabled=true;stop.disabled=true;}
  }
  /** 仅把页面配乐接入录音，不请求设备输入。 */
  async function musicBus():Promise<MediaStreamAudioDestinationNode|undefined>{
    if(typeof AudioContext==='undefined')return;
    audio??=new AudioContext();
    if(audio.state==='suspended')await audio.resume();
    if(!source){source=audio.createMediaElementSource(score);source.connect(audio.destination);}
    const bus=audio.createMediaStreamDestination();source.connect(bus);return bus;
  }
  /** 开始一次录制并持有独立流；停止时释放所有临时轨道。 */
  async function begin():Promise<void>{
    if(starting||recorder||!supported)return;
    starting=true;record.disabled=true;engine.disabled=true;
    let stream:MediaStream|undefined,bus:MediaStreamAudioDestinationNode|undefined;
    /** 同一录制会话结束后释放临时画布和音频分支。 */
    function release():void{
      clearInterval(timer);stream?.getTracks().forEach(track=>track.stop());
      if(bus)source?.disconnect(bus);
      recorder=null;context=null;engine.disabled=false;stop.hidden=true;stop.disabled=false;record.disabled=false;record.textContent='开始录制';
    }
    try{
      const target=document.createElement('canvas'),scale=Math.min(1,1920/Math.max(canvas.width,canvas.height));
      target.width=Math.max(2,2*Math.round(canvas.width*scale/2));target.height=Math.max(2,2*Math.round(canvas.height*scale/2));
      context=target.getContext('2d',{alpha:false});if(!context)throw Error();
      stream=target.captureStream(RECORD_FPS);
      try{bus=await musicBus();}catch{/* 无音频能力时仍保留画面录制。 */}
      if(document.hidden)throw Error();
      for(const track of bus?.stream.getAudioTracks()??[])stream.addTrack(track);
      const types=VIDEO_TYPES.filter(type=>MediaRecorder.isTypeSupported(type));
      let encoder:MediaRecorder|undefined;
      for(const type of [...types,'']){
        try{encoder=new MediaRecorder(stream,type?{mimeType:type,videoBitsPerSecond:8_000_000}:undefined);break;}catch{/* 尝试系统默认编码。 */}
      }
      if(!encoder)throw Error();
      const chunks:Blob[]=[];
      const active=encoder;let failed=false;
      active.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
      active.onerror=()=>{failed=true;finish();status.textContent='视频编码中断，请重试。';};
      active.onstop=()=>{
        const type=active.mimeType||chunks[0]?.type||'video/webm';
        release();
        if(!failed&&chunks.length)save(new Blob(chunks,{type}),type.includes('mp4')?'mp4':'webm');
        else status.textContent='没有取得完整视频，请重试。';
      };
      recorder=active;active.start(1000);startAt=performance.now();nextFrame=0;
      clock.textContent='0:00';stop.hidden=false;record.textContent='停止并保存';record.disabled=false;
      status.textContent=bus?'录制中 · 当前画面与配乐':'录制中 · 仅画面';
      timer=window.setInterval(()=>{
        const seconds=Math.floor((performance.now()-startAt)/1000);
        clock.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      },500);
      redraw();
    }catch{release();status.textContent='此浏览器未能启动录像，请重试或使用支持录制的浏览器。';}
    finally{starting=false;}
  }
  record.onclick=()=>{if(recorder)finish();else void begin();};
  stop.onclick=finish;
  document.addEventListener('visibilitychange',()=>{if(document.hidden)finish();});
  window.addEventListener('pagehide',finish);
  return {afterDraw,get recording(){return recorder?.state==='recording';}};
}
