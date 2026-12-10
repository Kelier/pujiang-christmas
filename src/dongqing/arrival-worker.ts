const VERTEX=`#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec2 octN;
layout(location=2) in vec2 sizes;
layout(location=3) in vec4 rgba;
layout(location=4) in vec2 lifetime;
layout(location=5) in vec2 velocity;
layout(location=6) in vec2 corner;
uniform float time,positionUnit,scaleUnit;
uniform vec2 viewport;
out vec2 uv;out vec4 tint;
void main(){
  vec3 right=vec3(cos(.19),0.,-sin(.19));
  vec3 eye=vec3(cos(.11)*sin(.19),sin(.11),cos(.11)*cos(.19));
  vec3 up=cross(eye,right);
  vec3 n=vec3(octN,1.-abs(octN.x)-abs(octN.y));
  if(n.z<0.)n.xy=(1.-abs(n.yx))*mix(vec2(-1.),vec2(1.),step(vec2(0.),n.xy));
  n=normalize(n);
  vec3 a=normalize(cross(abs(n.y)<.85?vec3(0.,1.,0.):vec3(1.,0.,0.),n));
  vec3 b=cross(n,a);
  vec3 world=pos*positionUnit;
  float tau=lifetime.y*.012,dt=mod(time-lifetime.x*(6./255.)+3.,6.)-3.;
  float envelope=tau>0.?exp(-.5*dt*dt/(tau*tau)):1.;
  // 时空高斯在当前时刻的条件均值。速度位于观察平面内，深度排序始终有效。
  world+=(right*velocity.x+up*velocity.y)*.077*dt;
  float ppm=min(viewport.x/53.,viewport.y/35.);
  vec2 mean=vec2(dot(world,right),dot(world,up)-7.05)*ppm;
  // 江面先亮，塔尖稍后跟上。每次起伏三秒，两个完整周期能首尾相接。
  float height=smoothstep(-2.,23.,world.y);
  float breath=.5-.5*cos(time*2.0943951-height*.88);
  float depth=smoothstep(-12.,12.,dot(world,eye));
  vec2 aboveBank=mean-vec2(0.,-5.*ppm);
  mean+=aboveBank*vec2(.009,.019)*depth*breath;
  vec2 sigma=clamp(sizes*scaleUnit*ppm*.86,vec2(.41),vec2(3.1));
  sigma*=1.+.22*breath;
  vec3 jx=vec3(dot(right,a)*sigma.x,dot(right,b)*sigma.y,dot(right,n)*.20);
  vec3 jy=vec3(dot(up,a)*sigma.x,dot(up,b)*sigma.y,dot(up,n)*.20);
  float xx=dot(jx,jx)+.20,xy=dot(jx,jy),yy=dot(jy,jy)+.20;
  float l=sqrt(xx),m=xy/l;
  uv=corner*2.8;
  vec2 pixel=mean+vec2(l*uv.x,m*uv.x+sqrt(max(.04,yy-m*m))*uv.y);
  gl_Position=vec4(pixel/viewport*2.,0.,1.);
  float light=dot(rgba.rgb,vec3(.26,.62,.12));
  float tower=smoothstep(3.,15.,pos.y*positionUnit);
  vec3 color=mix(vec3(.30,.41,.47)*light,rgba.rgb,.82)*1.34+vec3(.18,.26,.32)*sqrt(light)*tower;
  tint=vec4(color*(1.+.19*breath),rgba.a*envelope*(tau>0.?.98:.83));
}`;
const FRAGMENT=`#version 300 es
precision mediump float;
in vec2 uv;in vec4 tint;out vec4 outColor;
void main(){float alpha=exp(-.5*dot(uv,uv))*tint.a;if(alpha<.012)discard;outColor=vec4(tint.rgb*alpha,alpha);}`;
/** 编译轻量点云程序，仅供构建机烘焙。 */
function programFor(context:WebGL2RenderingContext):WebGLProgram{
  const program=context.createProgram()!;
  for(const [type,source] of [[context.VERTEX_SHADER,VERTEX],[context.FRAGMENT_SHADER,FRAGMENT]] as const){
    const shader=context.createShader(type)!;context.shaderSource(shader,source);context.compileShader(shader);
    context.attachShader(program,shader);context.deleteShader(shader);
  }
  context.linkProgram(program);
  if(!context.getProgramParameter(program,context.LINK_STATUS))throw Error('等待画面程序未能链接');
  return program;
}
/** 用原始 32,768 个时空高斯投影指定秒数。构建时逐帧调用，页面播放已经编码的结果。 */
export function arrivalProjection(canvas:HTMLCanvasElement,bytes:ArrayBuffer):(seconds:number)=>void{
  const header=new DataView(bytes),count=header.getUint32(8,true);
  if(header.getUint32(0)!==0x53483444||header.getUint32(4,true)!==1||header.getUint32(12,true)!==20||bytes.byteLength!==24+20*count)throw Error('等待点云不完整');
  const gl=canvas.getContext('webgl2',{alpha:false,depth:false,stencil:false,antialias:false,powerPreference:'low-power'});
  if(!gl)throw Error('烘焙点云需要 WebGL 2');
  const ctx=gl,program=programFor(ctx);
  ctx.useProgram(program);ctx.bindBuffer(ctx.ARRAY_BUFFER,ctx.createBuffer());
  ctx.bufferData(ctx.ARRAY_BUFFER,new Uint8Array(bytes,24),ctx.STATIC_DRAW);
  const fields=[[3,ctx.SHORT,0,0],[2,ctx.BYTE,1,6],[2,ctx.UNSIGNED_SHORT,0,8],[4,ctx.UNSIGNED_BYTE,1,12],[2,ctx.UNSIGNED_BYTE,0,16],[2,ctx.BYTE,0,18]];
  fields.forEach(([size,type,normalized,offset],index)=>{
    ctx.enableVertexAttribArray(index);ctx.vertexAttribPointer(index,size,type,!!normalized,20,offset);ctx.vertexAttribDivisor(index,1);
  });
  ctx.bindBuffer(ctx.ARRAY_BUFFER,ctx.createBuffer());ctx.bufferData(ctx.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),ctx.STATIC_DRAW);
  ctx.enableVertexAttribArray(6);ctx.vertexAttribPointer(6,2,ctx.FLOAT,false,0,0);
  ctx.uniform1f(ctx.getUniformLocation(program,'positionUnit'),header.getFloat32(16,true));
  ctx.uniform1f(ctx.getUniformLocation(program,'scaleUnit'),header.getFloat32(20,true));
  const size=ctx.getUniformLocation(program,'viewport'),time=ctx.getUniformLocation(program,'time');
  ctx.enable(ctx.BLEND);ctx.blendFunc(ctx.ONE,ctx.ONE_MINUS_SRC_ALPHA);ctx.clearColor(0,0,0,1);
  const {width,height}=canvas;
  ctx.viewport(0,0,width,height);ctx.uniform2f(size,width,height);
  return (seconds:number)=>{
    ctx.uniform1f(time,seconds);ctx.clear(ctx.COLOR_BUFFER_BIT);
    ctx.drawArraysInstanced(ctx.TRIANGLE_STRIP,0,4,count);
  };
}
