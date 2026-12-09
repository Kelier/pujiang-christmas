/** 弯曲河槽两侧的慢波与江心快波分别平移；按河宽混合，长时间运行仍保持原来的波长。 */
const SWELL = `
  float s=clamp(shore,0.0,1.0);
  float channel=4.0*s*(1.0-s);
  vec2 bendK=vec2(0.53,-0.62);
  vec2 eddyK=vec2(0.41,0.77);
  float bend=dot(p,bendK)-t*0.144;
  float eddy=dot(p,eddyK)-t*0.263;
  vec2 bankK=vec2(1.31,0.64);
  vec2 fastK=vec2(0.89,-0.92);
  vec2 crossK=vec2(1.82,1.31);
  float bankPhase=dot(p,bankK)-t*0.301+0.61*sin(bend);
  float fastPhase=dot(p,fastK)-t*0.579-0.74*sin(eddy);
  float crossPhase=dot(p,crossK)-t*0.922+0.42*sin(eddy);
  float bankAmp=0.0160-0.0090*channel;
  float fastAmp=0.0035+0.0215*channel;
  float crossAmp=0.0041+0.0049*channel;
`;

/** 岸线由总图的同一条正弦曲线弯折。用世界空间河宽求横向梯度，使岸边的高度与法线吻合。 */
const SLOPE = `
  vec2 channelGrad=(4.0-8.0*s)*vec2(0.01440*cos(0.132*p.x+0.21),-0.09914);
  vec2 bankGrad=bankK+0.61*cos(bend)*bendK;
  vec2 fastGrad=fastK-0.74*cos(eddy)*eddyK;
  vec2 crossGrad=crossK+0.42*cos(eddy)*eddyK;
  vec2 slope=bankAmp*cos(bankPhase)*bankGrad+fastAmp*cos(fastPhase)*fastGrad+crossAmp*cos(crossPhase)*crossGrad;
  slope+=channelGrad*(-0.0090*sin(bankPhase)+0.0215*sin(fastPhase)+0.0049*sin(crossPhase));
`;

/** 在旋转伸缩后的三角网格做局部波包卷积。每个波头的弧度、朝向、间距和相位独立。 */
function packetBand(id:string,axisU:string,axisV:string,drift:string,offset:string,frequency:number):string{
  return `
  vec2 ${id}U=${axisU};
  vec2 ${id}V=${axisV};
  vec2 ${id}Q=vec2(dot(p,${id}U),dot(p,${id}V))-${drift}*t+${offset};
  vec2 ${id}I=floor(${id}Q+dot(${id}Q,vec2(0.366025404)));
  vec2 ${id}A=${id}Q-${id}I+dot(${id}I,vec2(0.211324865));
  float ${id}Half=step(${id}A.y,${id}A.x);
  vec2 ${id}Offset=vec2(${id}Half,1.0-${id}Half);
  vec3 ${id}X=vec3(${id}A.x,${id}A.x-${id}Offset.x+0.211324865,${id}A.x-0.577350269);
  vec3 ${id}Z=vec3(${id}A.y,${id}A.y-${id}Offset.y+0.211324865,${id}A.y-0.577350269);
  vec3 ${id}Ix=${id}I.x+vec3(0.0,${id}Offset.x,1.0);
  vec3 ${id}Iz=${id}I.y+vec3(0.0,${id}Offset.y,1.0);
  vec3 ${id}H=fract(${id}Ix*0.1031+${id}Iz*0.11369);
  vec3 ${id}J=fract(${id}Iz*0.1271-${id}Ix*0.0973);
  vec3 ${id}Seed=fract((${id}H+${id}J+19.19)*${id}H*(${id}J+11.71));
  vec3 ${id}Roll=fract((${id}J+0.41)*(${id}H+17.83)*(${id}J+9.73));
  vec3 ${id}Kx=(${id}Roll-0.5)*${frequency.toFixed(2)}*1.65;
  vec3 ${id}Kz=(0.68+0.65*${id}Seed)*${frequency.toFixed(2)};
  vec3 ${id}Bend=(${id}Seed-0.5)*6.0;
  vec3 ${id}Angle=${id}X*${id}Kx+${id}Z*${id}Kz+${id}Bend*${id}X*${id}X+6.2831853*fract(${id}Roll+2.17*${id}Seed);
  vec3 ${id}Sin=sin(${id}Angle);
  vec3 ${id}Cos=cos(${id}Angle);
  vec3 ${id}Edge=max(vec3(0.0),1.0-2.0*(${id}X*${id}X+${id}Z*${id}Z));
  vec3 ${id}Weights=0.38+0.74*${id}Roll;
  vec3 ${id}Window=${id}Edge*${id}Edge*${id}Weights;
  float ${id}Height=dot(${id}Window,${id}Sin);
  vec3 ${id}Carrier=${id}Window*${id}Cos;
  vec3 ${id}Rim=8.0*${id}Edge*${id}Weights*${id}Sin;
  vec2 ${id}Grad=${id}U*(dot(${id}Carrier,${id}Kx+2.0*${id}Bend*${id}X)-dot(${id}Rim,${id}X))
    +${id}V*(dot(${id}Carrier,${id}Kz)-dot(${id}Rim,${id}Z));
  `;
}

// 每个局部波包仅在约一两个波长内有贡献。两档尺度、偏转角及不同流速让波头交错、消隐。
const RIPPLES=packetBand('meso','vec2(0.72,0.38)','vec2(-0.58,1.28)','vec2(0.226,-0.168)','vec2(3.1,-4.27)',6.05)
  +packetBand('chop','vec2(1.34,-0.45)','vec2(0.94,2.48)','vec2(0.837,0.627)','vec2(-10.78,11.31)',7.65)+`
  float mesoPass=1.0-smoothstep(0.86,3.0,17.0*footprint);
  float chopPass=1.0-smoothstep(0.86,3.0,33.0*footprint);
  float windPhase=0.76*bend+0.43*eddy;
  float capPhase=0.57*eddy-0.41*bend+0.83;
  float windCover=0.83+0.19*sin(windPhase);
  float capCover=0.70+0.28*cos(capPhase);
  float mesoAmp=(0.0152-0.0046*channel)*mesoPass;
  float chopAmp=(0.0021+0.0043*channel)*chopPass;
  slope+=mesoAmp*(windCover*mesoGrad+mesoHeight*0.19*cos(windPhase)*(0.76*bendK+0.43*eddyK));
  slope+=chopAmp*(capCover*chopGrad-chopHeight*0.28*sin(capPhase)*(0.57*eddyK-0.41*bendK));
  slope+=channelGrad*(-0.0046*mesoPass*mesoHeight*windCover+0.0043*chopPass*chopHeight*capCover);
  float longCrest=0.5+0.5*mix(sin(bankPhase),sin(fastPhase),channel);
  float crest=0.085+0.14*longCrest+0.32*mesoPass*windCover*max(0.0,mesoHeight)+0.45*chopPass*capCover*max(0.0,chopHeight);
  float grain=0.34+0.11*channel+0.23*mesoPass*windCover*mesoHeight+0.27*chopPass*capCover*abs(chopHeight);
`;

/** 雨滴在倾斜格内错时出现，每次换落点。最外圈接近边界前已衰减，远景按像素大小抑制细环。 */
const RAIN = `
  float rainPass=1.0-smoothstep(0.012,0.060,footprint);
  if(rain>0.001 && rainPass>0.001){
    vec2 gridX=vec2(0.93885,0.34432);
    vec2 gridZ=vec2(-0.34432,0.93885);
    vec2 rc=vec2(dot(p,gridX),dot(p,gridZ))*1.96;
    vec2 ic=floor(rc);
    vec3 seed=fract(vec3(ic.x,ic.y,ic.x+ic.y)*vec3(0.1031,0.11369,0.13787));
    seed+=vec3(dot(seed,seed.yzx+vec3(33.33)));
    vec3 rnd=fract((seed.xxy+seed.yzz)*seed.zyx);
    float clock=t*(0.68+0.57*rnd.x)+rnd.y;
    float life=fract(clock);
    float epoch=floor(clock);
    vec2 offset=(fract(rnd.yz+epoch*vec2(0.618034,0.414214))-0.5)*0.34;
    vec2 radial=fract(rc)-0.5-offset;
    float radius=length(radial);
    float phase=(radius-(0.027+0.245*life))/(0.025+0.50*footprint);
    float front=phase*exp(-phase*phase);
    float trailing=(phase+2.42)*exp(-0.78*(phase+2.42)*(phase+2.42));
    float impact=4.0*life*(1.0-life)*(0.45+0.55*rnd.z)*rainPass*rain;
    vec2 radialWorld=gridX*radial.x+gridZ*radial.y;
    slope+=radialWorld/max(radius,0.005)*(0.27*front-0.095*trailing)*impact;
    crest+=0.23*abs(front-0.3*trailing)*impact;
    grain+=0.055*impact;
  }
`;

type ShaderLanguage='wgsl'|'glsl';

/** 同一份算式生成两个后端的独立函数，使几何位移和片元法线共用相位及振幅。 */
function shader(language:ShaderLanguage,height:boolean):string{
  const body=height?SWELL+'return bankAmp*sin(bankPhase)+fastAmp*sin(fastPhase)+crossAmp*sin(crossPhase);':
    SWELL+SLOPE+RIPPLES+RAIN+'return vec4(slope,clamp(grain,0.0,1.0),clamp(crest,0.0,1.0));';
  if(language==='glsl'){
    const signature=height?'float riverHeight(vec2 p,float shore,float t)':'vec4 riverFlow(vec2 p,float shore,float t,float rain,float footprint)';
    return signature+'{\n'+body+'\n}';
  }
  const signature=height?'fn riverHeight(p:vec2f,shore:f32,t:f32)->f32':'fn riverFlow(p:vec2f,shore:f32,t:f32,rain:f32,footprint:f32)->vec4f';
  const source=body.replace(/\b(?:float|vec[234]) (\w+)=/g,'var $1=').replace(/\b(vec[234])\(/g,'$1f(');
  return signature+'{\n'+source+'\n}';
}

/** 世界坐标与连续秒输入，返回用于网格顶点的低频水面高度。 */
export const FLOW_HEIGHT_WGSL=shader('wgsl',true);
export const FLOW_HEIGHT_GLSL=shader('glsl',true);
/** footprint 以每像素世界单位输入。xy 为水面斜率，z 为流纹调制，w 为破碎波峰强度。 */
export const FLOW_SURFACE_WGSL=shader('wgsl',false);
export const FLOW_SURFACE_GLSL=shader('glsl',false);
