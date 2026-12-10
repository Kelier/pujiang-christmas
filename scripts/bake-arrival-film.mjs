/** 将上海原始点云的六秒移焦循环和同机位海报烘焙到磁盘。需要 Chrome、Playwright 与 ffmpeg。 */
import {build} from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';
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
    window.sampleArrival=(seconds,mime='image/png')=>{draw(seconds);return canvas.toDataURL(mime,.92).split(',')[1];};
  },cloud);
  const poster=await page.evaluate(()=>window.sampleArrival(0,'image/webp'));
  await writeFile('shanghai-arrival.webp',Buffer.from(poster,'base64'));
  for(let frame=0;frame<FPS*PERIOD;frame++){
    const encoded=await page.evaluate(sec=>window.sampleArrival(sec),frame/FPS);
    const pixels=Buffer.from(encoded,'base64');
    if(!encoder.stdin.write(pixels))await once(encoder.stdin,'drain');
  }
  encoder.stdin.end();const [code]=await finished;if(code!==0)throw Error('点云视频编码失败');
}finally{encoder.kill();await browser.close();}

// 窄屏保持 24fps。回到近焦时写入关键帧，减轻循环接缝处细小灯点的压缩跳变。
execFileSync('ffmpeg',['-y','-loglevel','error','-i','shanghai-arrival.mp4','-vf','scale=560:342:flags=lanczos',
  '-an','-c:v','libx264','-preset','slow','-qp','32','-force_key_frames','5.75',
  '-g','72','-movflags','+faststart','shanghai-arrival-compact.mp4'],{stdio:'inherit'});
