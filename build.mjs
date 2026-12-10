import { build } from 'esbuild';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

/** 将严格类型检查后的程序打包为可离线运行的浏览器脚本。 */
async function buildScene() {
  await mkdir('dist', { recursive: true });
  const [worker,cloudWorker]=await Promise.all(['detail-worker','cloud-sort-worker'].map(name=>
    build({entryPoints:['src/dongqing/'+name+'.ts'],bundle:true,minify:true,write:false,metafile:true,format:'iife',target:'es2022'})));
  const preview=await build({entryPoints:['src/dongqing/arrival-client.ts'],bundle:true,minify:true,write:false,target:'es2022',format:'iife',
    define:{ARRIVAL_LIGHTS:await readFile('shanghai-lantern-cues.json','utf8')}});
  const bundle=await build({
    metafile:true,
    define:{CLOUD_WORKER_SOURCE:JSON.stringify(cloudWorker.outputFiles[0].text),DETAIL_WORKER_SOURCE:JSON.stringify(worker.outputFiles[0].text)},
    entryPoints: {shanghai:'src/dongqing/view.ts'},
    outdir:'dist',
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2022'],
    legalComments: 'eof',
  });
  const revision=createHash('sha256').update(await readFile('dist/shanghai.js')).digest('hex').slice(0,12);
  const atlasName='shanghai-preview-atlas.webp';
  const atlas=await readFile(atlasName);
  const atlasRevision=createHash('sha256').update(atlas).digest('hex').slice(0,12);
  const css=(await readFile('shanghai.css','utf8')).replace(atlasName,atlasName+'?v='+atlasRevision);
  await writeFile('dist/'+atlasName,atlas);
  await writeFile('dist/shanghai.css',css);
  const styleRevision=createHash('sha256').update(css).digest('hex').slice(0,12);
  let html=(await readFile('index.html','utf8')).replace('href="shanghai.css"','href="shanghai.css?v='+styleRevision+'"');
  html=html.replace('/* ARRIVAL_CLIENT */',()=>preview.outputFiles[0].text);
  // 将预制轮廓绑定到模型源码版本，修改场景后自动走逐网格重建。
  const sceneHash=createHash('sha256');
  const sources=new Set([bundle,worker,cloudWorker].flatMap(result=>Object.keys(result.metafile.inputs)).filter(name=>name.startsWith('src/')));
  for(const name of [...sources].sort())sceneHash.update(name).update(await readFile(name));
  const sceneVersion=sceneHash.digest('hex').slice(0,16);
  // 优先取得首次交互需要的程序，街区已有完整精模，细节索引可并行低优先读取。
  let detailMeta='<link rel="preload" as="script" fetchpriority="high" href="shanghai.js?v='+revision+'"><meta name="shanghai-detail-version" content="'+sceneVersion+'">';
  const detailName='shanghai-detail.bin.gz';
  let detailBytes;
  try{detailBytes=await readFile(detailName);}catch(error){if(error.code!=='ENOENT')throw error;}
  if(detailBytes){
    const hash=createHash('sha256').update(detailBytes).digest('hex').slice(0,12);
    await writeFile('dist/'+detailName,detailBytes);
    const versionedDetail=detailName+'?v='+hash;
    detailMeta+='<meta name="shanghai-detail" content="'+versionedDetail+'"><link rel="preload" as="fetch" crossorigin fetchpriority="low" href="'+versionedDetail+'">';
  }
  html=html.replace('</head>',detailMeta+'</head>');
  // 静态托管与离线页面共用一份有版本号的压缩点云，只在泼溅视图中解码。
  const cloudName='shanghai-gaussians.bin.gz';
  const packed=gzipSync(await readFile('shanghai-gaussians.bin'),{level:6});
  const cloudRevision=createHash('sha256').update(packed).digest('hex').slice(0,12);
  await writeFile('dist/'+cloudName,packed);
  html=html.replace(cloudName,cloudName+'?v='+cloudRevision);
  for(const file of ['shanghai-christmas-waltz.mp3','shanghai-lantern-wide-plate.webp','shanghai-lantern-wide-lights.webp','shanghai-lantern-portrait-plate.webp','shanghai-lantern-portrait-lights.webp']){
    const bytes=await readFile(file);
    const imageRevision=createHash('sha256').update(bytes).digest('hex').slice(0,12);
    html=html.replace(file,file+'?v='+imageRevision);
    await writeFile('dist/'+file,bytes);
  }
  // Brotli 仅在构建时计算，部署服务器按浏览器协商直接发送压缩字节。
  for(const file of ['shanghai.js','shanghai.css']){
    const bytes=await readFile('dist/'+file);
    await writeFile('dist/'+file+'.br',brotliCompressSync(bytes,{params:{[constants.BROTLI_PARAM_QUALITY]:8}}));
    await writeFile('dist/'+file+'.gz',gzipSync(bytes,{level:8}));
  }
  await writeFile('dist/index.html',html.replace('src="shanghai.js"','src="shanghai.js?v='+revision+'"'));

}
await buildScene();
