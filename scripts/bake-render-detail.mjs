/** 从实际 WebGPU 场景采集与机位无关的高低模索引。可指定已安装的 Playwright 与 Chromium。 */
import {MeshoptEncoder} from 'meshoptimizer/encoder';
import {gzipSync} from 'node:zlib';
import {writeFile,rename} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_CORE??'playwright-core');
const url=new URL(process.argv[2]??'http://127.0.0.1:4173/');
url.searchParams.set('renderer','webgpu');url.hash='elevation';
await MeshoptEncoder.ready;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:process.platform==='darwin'?['--use-angle=metal']:[]});
try{
  const page=await browser.newPage({reducedMotion:'reduce',viewport:{width:640,height:400}});
  const entries=[],blocks=[];
  await page.exposeFunction('saveDetailLevel',({key,partition,levels})=>{
    const record={key,partition,levels:[]};
    for(const {indices,cells} of levels){
      const bytes=Buffer.from(indices,'base64');
      const compressed=MeshoptEncoder.encodeIndexSequence(bytes,bytes.length/4,4);
      record.levels.push({count:bytes.length/4,length:compressed.length,cells});blocks.push(compressed);
    }
    entries.push(record);
  });
  await page.addInitScript(()=>{
    const Original=window.Worker;let pending=Promise.resolve();
    window.Worker=class extends Original{
      constructor(...args){
        super(...args);
        this.addEventListener('message',event=>{
          const {key,levels,pages}=event.data;
          if(!key||!levels)return;
          if(!levels.length){window.bakeFailed=key;return;}
          pending=pending.then(async()=>{
            const items=pages.length?pages:levels.map(indices=>({indices,cells:[]}));
            const payload=[];
            for(const item of items){
              const bytes=new Uint8Array(item.indices.buffer,item.indices.byteOffset,item.indices.byteLength);
              const base64=await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(new Blob([bytes]));});
              payload.push({indices:base64,cells:item.cells});
            }
            await window.saveDetailLevel({key,partition:!!pages.length,levels:payload});
          });
        });
      }
      postMessage(job,...rest){super.postMessage(job.init?{...job,url:'',embedded:''}:job,...rest);}
      terminate(){pending.then(()=>{window.bakeComplete=true;});super.terminate();}
    };
  });
  await page.goto(url.href);await page.waitForSelector('[data-ready=true]',{timeout:120000});
  await page.waitForFunction(()=>window.bakeComplete||window.bakeFailed,null,{timeout:180000});
  const version=await page.locator('meta[name="shanghai-detail-version"]').getAttribute('content');
  const status=await page.locator('#museum').getAttribute('data-detail-ready');
  if(!version||!entries.length||Number(status?.split('/')[1])!==entries.length)throw Error('轮廓包不完整');
  const header=Buffer.from(JSON.stringify({version,entries})),length=Buffer.alloc(4);length.writeUInt32LE(header.length);
  const bytes=gzipSync(Buffer.concat([length,header,...blocks]),{level:8});
  const file='shanghai-detail.bin.gz';await writeFile(file+'.tmp',bytes);await rename(file+'.tmp',file);
  console.log(entries.length+' 个网格，'+bytes.length+' 字节');
}finally{await browser.close();}
