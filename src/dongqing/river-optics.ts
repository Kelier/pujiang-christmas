/** 镜面矩阵和线性 HDR 附件总是成对更新，两个后端共享水色和反射方向的算式。 */
const REFLECTED_VIEW = `
  vec3 reflected=reflect(-eye,normal);
  vec3 flatRay=reflect(-eye,vec3(0.0,1.0,0.0));
  float distanceToBank=mix(shore,1.0-shore,smoothstep(-0.15,0.15,-flatRay.z))*10.2;
  float path=min(12.0,(distanceToBank+1.4)/max(0.26,abs(flatRay.z)));
  // 船壳离水面的光程短。船身附近的小浪只轻微错开舷窗，对岸远灯的倒影可被拉得更长。
  vec2 rel=p.xz-hull.xy;
  vec2 gap=max(abs(vec2(dot(rel,hull.zw),dot(rel,vec2(-hull.w,hull.z))))-vec2(1.80,0.54),vec2(0.0));
  float nearHull=length(gap);
  float reach=mix(min(path,1.0+1.28*nearHull),path,smoothstep(0.16,1.95,nearHull));
  return p+(reflected-flatRay)*reach*0.39;`;
const COLOR = `
  float cosine=clamp(dot(eye,normal),0.0,1.0);
  float fresnel=0.021+0.979*pow(1.0-cosine,5.0);
  float bank=smoothstep(0.0,0.26,min(shore,1.0-shore));
  float variation=clamp(0.36*flow.z+0.64*bank,0.0,1.0);
  vec3 body=mix(vec3(0.049,0.052,0.038),vec3(0.023,0.045,0.049),variation);
  body*=mix(1.43,0.82,dark)*(0.81+0.28*flow.z)*mix(levels.x,levels.y,0.24);
  float grazing=1.0-cosine;
  vec3 sky=mix(vec3(0.082,0.137,0.191),vec3(0.021,0.041,0.070),dark);
  sky*=0.58+0.87*grazing;
  sky+=min(probe,vec3(1.5))*(0.075+0.065*grazing);
  sky*=levels.x;
  float coverage=clamp(radiance.a,0.0,1.0);
  vec3 reflected=sky*(1.0-coverage*edge)+min(radiance.rgb,vec3(8.0))*edge;
  float reflectance=clamp(fresnel+0.077+0.148*grazing,0.0,1.0);
  vec3 water=mix(body,reflected,reflectance);
  vec3 foamColor=mix(vec3(0.32,0.41,0.39),vec3(0.18,0.255,0.254),dark)*mix(levels.x,levels.y,0.46)+0.10*reflected;
  return mix(water,foamColor,clamp(foam,0.0,0.86));`;

/** 将纯算术的 GLSL 算式映射为同值 WGSL，避免沿用两套光学调参。 */
function wgsl(body:string):string{
  return body.replace(/\b(?:float|vec[234]) (\w+)=/g,'var $1=').replace(/\b(vec[234])\(/g,'$1f(');
}
export const REFLECTION_POINT_GL='vec3 riverReflectionPoint(vec3 p,vec3 eye,vec3 normal,float shore,vec4 hull){'+REFLECTED_VIEW+'}';
export const REFLECTION_POINT_GPU='fn riverReflectionPoint(p:vec3f,eye:vec3f,normal:vec3f,shore:f32,hull:vec4f)->vec3f{'+wgsl(REFLECTED_VIEW)+'}';
export const WATER_COLOR_GL='vec3 riverColor(vec3 normal,vec3 eye,float shore,vec4 flow,vec4 radiance,vec3 probe,float edge,float foam,float dark,vec2 levels){'+COLOR+'}';
export const WATER_COLOR_GPU='fn riverColor(normal:vec3f,eye:vec3f,shore:f32,flow:vec4f,radiance:vec4f,probe:vec3f,edge:f32,foam:f32,dark:f32,levels:vec2f)->vec3f{'+wgsl(COLOR)+'}';
