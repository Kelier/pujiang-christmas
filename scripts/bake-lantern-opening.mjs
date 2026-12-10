/** 用实际长镜头的首帧和三维高斯烘焙两层开场画面，只在开发时运行。 */
import {build} from 'esbuild';
import {writeFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_CORE??'playwright-core');
const rigModule=await build({entryPoints:['src/dongqing/film-routes.ts'],format:'esm',bundle:true,write:false,platform:'node'});
const {filmRouteCamera}=await import('data:text/javascript;base64,'+Buffer.from(rigModule.outputFiles[0].contents).toString('base64'));
const camera=filmRouteCamera();
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,args:process.platform==='darwin'?['--use-angle=metal']:[]});
const tracks={};
try{
  for(const [aspect,width,height] of [['wide',1120,700],['portrait',432,900]]){
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,reducedMotion:'reduce'});
    const url=new URL(process.argv[2]??'http://127.0.0.1:4514/');
    url.searchParams.set('renderer','webgpu');url.hash='lanternTake';
    await page.goto(url.href);await page.waitForFunction(()=>document.querySelector('#museum')?.dataset.detailReady==='65/65',null,{timeout:90000});
    await page.waitForFunction(()=>document.querySelector('#museum')?.dataset.ready==='true');
    const download=page.waitForEvent('download');
    await page.locator('#photo').evaluate(button=>button.click());await download;
    const {span,direction,target,distance}=camera.sample('lanternTake',0,width/height);
    const result=await page.evaluate(async ({span,target,eye,distance})=>{
      const photo=new Image();photo.src=document.querySelector('#captureFile').href;await photo.decode();
      const w=photo.naturalWidth,h=photo.naturalHeight;
      /** 生成同一画幅的离线画布。 */
      function layer(){const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas.getContext('2d',{willReadFrequently:true});}
      const plate=layer(),far=layer(),near=layer();
      plate.drawImage(photo,0,0);const pixels=plate.getImageData(0,0,w,h),rgb=pixels.data;
      const res=await fetch(document.querySelector('meta[name=shanghai-cloud]').content);
      if(!res.ok)throw Error('未取得原始高斯');
      const data=new DataView(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
      const count=data.getUint32(8,true),stride=data.getUint32(12,true),unit=data.getFloat32(16,true),scale=data.getFloat32(20,true);
      const [ex,ey,ez]=eye,ground=Math.hypot(ex,ez),rx=ez/ground,rz=-ex/ground,ux=ey*rz,uy=ground,uz=-ey*rx;
      const ppm=h/span,gridWidth=Math.ceil(w/4),depth=new Float32Array(gridWidth*Math.ceil(h/4)).fill(-Infinity);
      const hits=[];
      for(let i=0;i<count;i++){
        const at=24+i*stride,x=data.getInt16(at,true)*unit-target[0],y=data.getInt16(at+2,true)*unit-target[1],z=data.getInt16(at+4,true)*unit-target[2];
        const px=w*.5+(x*rx+z*rz)*ppm,py=h*.5-(x*ux+y*uy+z*uz)*ppm,d=x*ex+y*ey+z*ez;
        if(px<0||px>=w||py<0||py>=h||d>=distance-.1)continue;
        const cell=(py>>2)*gridWidth+(px>>2);
        depth[cell]=Math.max(depth[cell],d);hits.push({at,px,py,d,cell});
      }
      // 用原始椭球的法线与切向尺度求屏幕协方差。分层前先做深度筛选，避免背面灯点穿墙。
      const lamps=new Map();let visible=0;const stamp=document.createElement('canvas');stamp.width=stamp.height=24;
      const ctx=stamp.getContext('2d'),tints=new Map();
      for(const {at,px,py,d,cell} of hits){
        if(d<depth[cell]-.30)continue;
        const src=4*((py|0)*w+(px|0)),r=rgb[src],g=rgb[src+1],b=rgb[src+2];
        const lum=(r*.25+g*.62+b*.13)/255;if(lum<.17)continue;
        let nx=data.getInt8(at+6)/127,ny=data.getInt8(at+7)/127,nz=1-Math.abs(nx)-Math.abs(ny);
        if(nz<0){const oldX=nx;nx=(1-Math.abs(ny))*Math.sign(nx||1);ny=(1-Math.abs(oldX))*Math.sign(ny||1);}
        const n=Math.hypot(nx,ny,nz);nx/=n;ny/=n;nz/=n;
        let ax,ay,az;
        if(Math.abs(ny)>.92){ax=0;ay=-nz;az=ny;}else{ax=nz;ay=0;az=-nx;}
        const norm=Math.hypot(ax,ay,az);ax/=norm;ay/=norm;az/=norm;
        const bx=ny*az-nz*ay,by=nz*ax-nx*az,bz=nx*ay-ny*ax;
        const sa=Math.min(3.1,data.getUint16(at+8,true)*scale*ppm),sb=Math.min(2.6,data.getUint16(at+10,true)*scale*ppm);
        const a=(ax*rx+az*rz)*sa,b0=(bx*rx+bz*rz)*sb,c=-(ax*ux+ay*uy+az*uz)*sa,e=-(bx*ux+by*uy+bz*uz)*sb;
        const close=d>.4,blur=close?.85:.48;
        const l=Math.sqrt(a*a+b0*b0+blur*blur),m=(a*c+b0*e)/l,k=Math.sqrt(Math.max(.07,c*c+e*e+blur*blur-m*m));
        const rr=Math.min(255,Math.round((r*1.08+14)/24)*24),gg=Math.min(255,Math.round((g*1.03+9)/24)*24),bb=Math.min(255,Math.round((b*.91+8)/24)*24);
        const color='rgb('+rr+','+gg+','+bb+')';
        if(d>-.8&&lum>.68&&r>=b*.92){
          const bucket=Math.floor(px/w*7)+7*Math.floor(py/h*5),score=lum+.08*(r-b)/255;
          if(!lamps.has(bucket)||lamps.get(bucket).score<score){
            const seed=at%997/997;
            // 保留局部投影位置以及时域均值、速度和寿命，仅输出近处可见灯的代表椭球。
            lamps.set(bucket,{score,cue:[+(px/w).toFixed(4),+(py/h).toFixed(4),rr,gg,bb,+(l+1.8).toFixed(2),
              +(k+1.4).toFixed(2),+Math.atan2(m,l).toFixed(2),+(seed*3.8).toFixed(2),+(.75+.45*seed).toFixed(2)]});
          }
        }
        if(!tints.has(color)){
          ctx.clearRect(0,0,24,24);const gradient=ctx.createRadialGradient(12,12,0,12,12,12);
          for(const [radius,alpha] of [[0,1],[.33,.65],[.66,.16],[1,0]])gradient.addColorStop(radius,'rgba('+rr+','+gg+','+bb+','+alpha+')');
          ctx.fillStyle=gradient;ctx.fillRect(0,0,24,24);tints.set(color,await createImageBitmap(stamp));
        }
        const ink=close?near:far;ink.globalAlpha=Math.min(.95,.055+lum*lum*.92);ink.setTransform(l/4,m/4,0,k/4,px,py);
        ink.drawImage(tints.get(color),-12,-12);visible++;
      }
      for(const ink of [far,near]){ink.resetTransform();ink.globalAlpha=1;}
      // 保留橱窗与行人的形体，压暗低亮度铺地，使真实灯具和云点成为开场的高光。
      for(let i=0;i<rgb.length;i+=4){
        const light=(rgb[i]*.25+rgb[i+1]*.62+rgb[i+2]*.13)/255;
        const gain=.39+.50*light;
        rgb[i]=rgb[i]*gain*1.05+3;rgb[i+1]=rgb[i+1]*gain+5;rgb[i+2]=rgb[i+2]*gain*.97+9;
      }
      plate.putImageData(pixels,0,0);plate.globalCompositeOperation='screen';plate.globalAlpha=.34;plate.drawImage(far.canvas,0,0);
      // 前景以黑底屏幕混合编码，可用普通有损 WebP 保留很细的光尾。
      near.globalCompositeOperation='screen';near.globalAlpha=.65;near.drawImage(far.canvas,0,0);near.globalAlpha=1;
      near.globalCompositeOperation='destination-over';near.fillStyle='black';near.fillRect(0,0,w,h);
      return {visible,cues:[...lamps.values()].map(lamp=>lamp.cue),plate:plate.canvas.toDataURL('image/webp',.76),lights:near.canvas.toDataURL('image/webp',.70)};
    },{span,target:target.toArray(),eye:direction.toArray(),distance});
    for(const name of ['plate','lights'])await writeFile('shanghai-lantern-'+aspect+'-'+name+'.webp',Buffer.from(result[name].split(',')[1],'base64'));
    tracks[aspect]=result.cues;console.log(aspect,result.visible+' 个可见投影样本、'+result.cues.length+' 个时域光点');await page.close();
  }
  await writeFile('shanghai-lantern-cues.json',JSON.stringify(tracks));
}finally{await browser.close();}
