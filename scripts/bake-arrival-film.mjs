/** 以旧版的着色器、分辨率和六秒时钟生成免实时计算的点云开场。需要 Chrome、Playwright 与 ffmpeg。 */
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
const {chromium}=await import(process.env.PLAYWRIGHT_CORE??'playwright-core');
const FPS=24,PERIOD=6;
const {outputFiles}=await build({entryPoints:['src/dongqing/arrival-worker.ts'],bundle:true,write:false,globalName:'ShanghaiCloud',format:'iife'});
const cloud=gunzipSync(await readFile('shanghai-arrival.bin.gz')).toString('base64');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:process.platform==='darwin'?['--use-angle=metal']:[]});
const encoder=spawn('ffmpeg',['-y','-loglevel','error','-f','image2pipe','-framerate',String(FPS),'-i','pipe:0','-an','-c:v','libx264','-preset','slow','-crf','24','-maxrate','330k','-bufsize','220k','-g','36','-pix_fmt','yuv420p','-movflags','+faststart','shanghai-arrival.mp4'],{stdio:['pipe','inherit','inherit']});
const finished=once(encoder,'close');
try{
  const page=await browser.newPage();await page.setContent('<canvas width="880" height="536"></canvas>');
  await page.addScriptTag({content:outputFiles[0].text});
  await page.evaluate(base64=>{
    const canvas=document.querySelector('canvas'),bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
    const draw=ShanghaiCloud.arrivalProjection(canvas,bytes.buffer);
    window.sampleArrival=seconds=>{draw(seconds);return canvas.toDataURL('image/png').split(',')[1];};
  },cloud);
  for(let frame=0;frame<FPS*PERIOD;frame++){
    const encoded=await page.evaluate(sec=>window.sampleArrival(sec),frame/FPS);
    if(!encoder.stdin.write(Buffer.from(encoded,'base64')))await once(encoder.stdin,'drain');
  }
  encoder.stdin.end();const [code]=await finished;if(code!==0)throw Error('点云视频编码失败');
}finally{encoder.kill();await browser.close();}

// 窄屏保留同一段 24fps 运镜，限制码率，让第一屏动画能在街景程序下载期间起播。
execFileSync('ffmpeg',['-y','-loglevel','error','-i','shanghai-arrival.mp4','-vf','scale=560:342:flags=lanczos',
  '-an','-c:v','libx264','-preset','slow','-b:v','126k','-maxrate','146k','-bufsize','68k',
  '-g','36','-movflags','+faststart','shanghai-arrival-compact.mp4'],{stdio:'inherit'});
