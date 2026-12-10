import * as THREE from 'three';
import {architecturalProbe} from './architectural-surfaces';
import {createFerryWake,WAKE_GLSL} from './ferry-wake';
import {FLOW_HEIGHT_GLSL,FLOW_SURFACE_GLSL} from './water-flow';
import {REFLECTION_POINT_GL,WATER_COLOR_GL} from './river-optics';
import type {riverMirror} from './river-mirror';

const LEFT = -22.22,
  RIGHT = 22.22,
  EAST = -3.97,
  WEST = 0.195,
  WIDTH = RIGHT - LEFT,
  DEPTH = WEST - EAST;
type RGB = [number, number, number];

/** 水面 UV 始终指向原始两岸，几何顶点可在外层按 x 弯折。 */
export function riverSheet(y: number, xSteps: number, zSteps: number): THREE.PlaneGeometry {
  const geometry = new THREE.PlaneGeometry(WIDTH, DEPTH, xSteps, zSteps);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate((LEFT + RIGHT) / 2, y, (WEST + EAST) / 2);
  return geometry;
}
/** 稳定的随机序列供原创材质与反射图集使用。 */
function random(seed: number): () => number {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
/** 为可导出的水面烘焙长涌、短风浪及两岸沿江灯带。 */
function exportMaps(): { map: THREE.CanvasTexture; normal: THREE.CanvasTexture; emission: THREE.CanvasTexture } {
  const width = 1280,
    height = 320;
  const textures = Array.from({ length: 3 }, () => {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d')!;
    return { c, ctx, im: ctx.createImageData(width, height) };
  });
  const sources: [number, number, RGB, number][] = [
    [-9.8, 0, [220, 115, 142], 1.22],
    [1.42, 0, [174, 158, 115], 0.96],
    [5.28, 0, [123, 181, 194], 1.14],
    [9.32, 0, [118, 163, 192], 1.34],
    [-7.8, 1, [209, 152, 94], 1.12],
    [13.33, 1, [217, 172, 91], 1.36],
    [16.94, 1, [221, 169, 94], 1.1],
    [-18.05, 1, [199, 173, 115], 0.51],
  ];
  const rng = random(9472);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const x = LEFT + (WIDTH * (i + 0.5)) / width,
        v = (j + 0.5) / height,
        z = v * 10.22,
        river = 1 - Math.abs(v * 2 - 1);
      const bend = Math.sin(x * 0.62 + z * 1.38) * 0.29 + Math.sin(z * 4.69 - x * 0.36) * 0.11;
      const swell = Math.sin(1.31 * x + z * 0.65) + 0.59 * Math.sin(x * 0.51 - 1.81 * z);
      const wind = Math.sin(x * 2.26 + z * 24.5 + 1.32 * Math.sin(x * 0.92 - z * 1.04));
      const short = Math.sin(1.77 * x + z * 45.6 + 2.8 * Math.sin(x * 0.64 + z * 2.34));
      const strength = Math.max(0, wind * 0.62 + short * 0.38),
        crest = strength * strength;
      const patina = (rng() - 0.5) * 3.8,
        silt = 0.5 + 0.5 * Math.sin(x * 0.34 - 0.71 * z);
      let red = 35 + river * 1.4 + 7 * silt + swell * 1.8 + wind * 3 + patina;
      let green = 53 + river * 5.2 + 3 * silt + swell * 2.8 + wind * 4 + patina;
      let blue = 59 + river * 7 - silt * 3 + swell * 2.5 + wind * 4 + patina;
      let er = 0,
        eg = 0,
        eb = 0;
      for (const [sx, bank, hue, r] of sources) {
        const dist = bank === 0 ? v : 1 - v,
          cx = x - sx + bend + dist * 0.73 * Math.sin(4.2 * z + 0.83 * x);
        const width = r * (0.42 + 0.95 * dist),
          shape = Math.exp((-cx * cx) / (width * width));
        const glint =
          shape *
          (0.13 + 0.76 * crest) *
          (0.26 + 0.74 * Math.exp(-1.56 * dist)) *
          (0.73 + 0.27 * Math.sin(4 * x + 9 * z));
        red += hue[0] * glint * 0.67;
        green += hue[1] * glint * 0.62;
        blue += hue[2] * glint * 0.58;
        er += hue[0] * glint * 0.54;
        eg += hue[1] * glint * 0.49;
        eb += hue[2] * glint * 0.47;
      }
      const n = 4 * (i + j * width);
      textures[0].im.data.set([red, green, blue, 255], n);
      // 法线方向对应 UV 中的下游与横向，给外部渲染器保留小浪的窄高光。
      textures[1].im.data.set(
        [
          128 + 9 * Math.cos(x * 1.31 + z * 0.65) + 5 * Math.cos(2.26 * x + z * 24.5),
          128 + 18 * wind + 12 * short,
          249,
          255,
        ],
        n,
      );
      textures[2].im.data.set([er, eg, eb, 255], n);
    }
  const maps = textures.map(({ c, ctx, im }, i) => {
    ctx.putImageData(im, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    if (i !== 1) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  });
  return { map: maps[0], normal: maps[1], emission: maps[2] };
}
/** 嵌入 GLB 的有色河体在主界面着色器关闭后也保有两岸的映光。 */
export function bakedHuangpu(): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({
    normalScale: new THREE.Vector2(.49,.49), roughness:.31, metalness:.29,
    emissive:'#c5d4ca', emissiveIntensity:.66,
  });
  material.name = '黄浦江 · 泥沙青水、碎金与珠光';
  const mesh = new THREE.Mesh(riverSheet(-0.682, 136, 24), material);
  mesh.name = '黄浦江水体 · 可编辑水面';
  // GLB 导出器保留该层；现场相机只绘制实时水面。
  mesh.layers.set(30);
  return mesh;
}

/** 现场使用独立的流水着色器。首次导出时才生成供外部查看器使用的三张贴图。 */
export function prepareExportWater(root: THREE.Object3D): void {
  const mesh = root.getObjectByName('黄浦江水体 · 可编辑水面');
  if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial) || mesh.material.map) return;
  const {map,normal,emission} = exportMaps();
  mesh.material.map=map;mesh.material.normalMap=normal;mesh.material.emissiveMap=emission;
  mesh.material.needsUpdate=true;
}

const VERTEX=`
varying vec3 p;
varying float shore;
uniform float t;
${FLOW_HEIGHT_GLSL}
void main(){
  shore=uv.y;
  p=(modelMatrix*vec4(position,1.0)).xyz;
  p.y+=riverHeight(p.xz,shore,t);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);
}`;
const FRAGMENT=`
varying vec3 p;
varying float shore;
uniform float t,rain,dark,phase;
uniform vec2 levels;
uniform vec4 bounds,hull,track[7];
uniform sampler2D liveMirror,skyProbe;
uniform mat4 reflectMatrix;
${FLOW_SURFACE_GLSL}
${WAKE_GLSL}
${REFLECTION_POINT_GL}
${WATER_COLOR_GL}
void main(){
  float footprint=max(length(dFdx(p.xz)),length(dFdy(p.xz)));
  vec4 flow=riverFlow(p.xz,shore,t,rain,footprint);
  vec3 wake=ferryWakeField(p.xz,bounds,hull,phase,track[0],track[1],track[2],track[3],track[4],track[5],track[6]);
  vec2 slope=flow.xy+wake.xy;
  vec3 normal=normalize(vec3(-slope.x,1.,-slope.y));
  vec3 eye=isOrthographic?normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])):normalize(cameraPosition-p);
  vec4 q=reflectMatrix*vec4(riverReflectionPoint(p,eye,normal,shore,hull),1.);
  vec2 st=q.xy/q.w,margin=min(st,1.-st);
  float spread=.78+.6*flow.z;
  vec2 dx=clamp(.36*dFdx(st),vec2(-.017),vec2(.017))+vec2(.0023,0.)*spread;
  vec2 dy=clamp(.36*dFdy(st),vec2(-.017),vec2(.017))+vec2(0.,.0026)*spread;
  vec4 hit=.4*texture2D(liveMirror,st)+.15*(texture2D(liveMirror,st-dx)+texture2D(liveMirror,st+dx)+texture2D(liveMirror,st-dy)+texture2D(liveMirror,st+dy));
  vec3 dir=reflect(-eye,normal);
  vec3 probe=texture2D(skyProbe,vec2(.5+atan(dir.z,dir.x)*.15915494,.5+asin(clamp(dir.y,-1.,1.))*.31830989)).rgb;
  gl_FragColor=vec4(riverColor(normal,eye,shore,flow,hit,probe,smoothstep(0.,.035,min(margin.x,margin.y)),wake.z,dark,levels),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** WebGL 2 使用同一套波浪、航迹和反射方程，镜面矩阵使用该后端的纹理坐标约定。 */
export function riverLights(group:THREE.Group,mirror:ReturnType<typeof riverMirror>){
  const wake=createFerryWake();
  const uniforms={levels:{value:new THREE.Vector2(1,1)},t:{value:0},rain:{value:0},dark:{value:1},phase:{value:0},
    bounds:{value:wake.bounds},hull:{value:wake.hull},track:{value:wake.knots},
    liveMirror:{value:mirror.texture},reflectMatrix:{value:mirror.matrix},skyProbe:{value:architecturalProbe('river')}};
  const material=new THREE.ShaderMaterial({uniforms,vertexShader:VERTEX,fragmentShader:FRAGMENT});
  const root=new THREE.Mesh(riverSheet(-.631,160,32),material);
  root.name='实时黄浦江 · 水流与渡轮排水';root.userData.riverSurface=true;group.add(root);
  /** 水流使用连续时间，渡轮尾迹从相同时间重建。 */
  function update(time:number,night:boolean,ambient=1,directional=1):void{uniforms.levels.value.set(ambient,directional);uniforms.t.value=time;uniforms.dark.value=night?1:0;uniforms.phase.value=THREE.MathUtils.euclideanModulo(time,48)*Math.PI/24;wake.update(time);}
  /** 将雨量传给水面，用于控制雨滴环纹。 */
  function setRain(amount:number):void{uniforms.rain.value=THREE.MathUtils.clamp(amount,0,1);}
  return {root,update,setRain};
}
