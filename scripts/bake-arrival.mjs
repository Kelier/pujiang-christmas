import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';

const COUNT=32768, STRIDE=20, YAW=.19, TILT=.11;
const source=await readFile('shanghai-gaussians.bin');
const count=source.readUInt32LE(8),unit=source.readFloatLE(16);
if(source.toString('ascii',0,4)!=='SHGS'||source.readUInt32LE(12)!==16||count<COUNT)throw Error('城市点云格式不匹配');
const result=Buffer.alloc(24+COUNT*STRIDE);
result.write('SH4D');result.writeUInt32LE(1,4);result.writeUInt32LE(COUNT,8);result.writeUInt32LE(STRIDE,12);
result.writeFloatLE(unit,16);result.writeFloatLE(source.readFloatLE(20),20);
let seed=0x912023;
/** 固定种子让同一份三维点云总是生成相同的时域采样。 */
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;}
const bands=[{rows:[],quota:17000},{rows:[],quota:5800},{rows:[],quota:5900},{rows:[],quota:COUNT-28700}];
for(let i=0;i<count;i++){
  const y=source.readInt16LE(24+i*16+2)*unit;
  bands[y<3?0:y<7?1:y<14?2:3].rows.push(i);
}
const samples=[];
for(const {rows,quota} of bands)for(let i=0;i<quota;i++){
  // Morton 区段按空间分层抽样，兼顾暗部几何和细小的亮窗。
  const from=Math.floor(i*rows.length/quota),to=Math.floor((i+1)*rows.length/quota);
  let choice=rows[from],best=-Infinity;
  for(let j=from;j<to;j++){
    const p=24+rows[j]*16,lum=(source[p+12]*.26+source[p+13]*.62+source[p+14]*.12)/255;
    const score=Math.log(Math.max(1e-8,random()))/(.12+lum*lum*2.8);
    if(score>best){best=score;choice=rows[j];}
  }
  const offset=24+choice*16, x=source.readInt16LE(offset)*unit,y=source.readInt16LE(offset+2)*unit,z=source.readInt16LE(offset+4)*unit;
  const depth=Math.cos(TILT)*(x*Math.sin(YAW)+z*Math.cos(YAW))+y*Math.sin(TILT);
  const persistent=random()<.56;
  const phase=((x+23)/48*.65+(y+8)/38*.24+random()*.24)%1;
  samples.push({offset,depth,phase,tau:persistent?0:Math.round(42+random()*33),
    vx:persistent?0:Math.round((.35+random()*.65)*65),vy:persistent?0:Math.round((random()-.35)*115)});
}
samples.sort((a,b)=>a.depth-b.depth);
for(const [i,s] of samples.entries()){
  const dest=24+i*STRIDE;source.copy(result,dest,s.offset,s.offset+16);
  result[dest+16]=Math.round(s.phase*255);result[dest+17]=s.tau;
  result.writeInt8(s.vx,dest+18);result.writeInt8(s.vy,dest+19);
}
const packed=gzipSync(result,{level:9});
await writeFile('shanghai-arrival.bin.gz',packed);console.log(COUNT+' 个时空高斯，'+packed.length+' 字节');
