import {MathUtils, Vector3} from 'three';
import {BANK, CUSTOMS, PEARL, WUKANG} from './landmark-plan';
import {planZ} from './geography';

export const FILM_ROUTES = {
  lanternTake: {label: '街灯长镜头', move: '贴街跟移 · 升臂揭景', duration: 48},
  streetWalk: {label: '武康街角漫游', move: '沿街横移', duration: 96},
  bundArc: {label: '外滩钟楼弧线', move: '双地标绕拍', duration: 76},
  pearlOrbit: {label: '明珠绕塔', move: '环塔一周', duration: 104},
  metroRise: {label: '从站台到街灯', move: '升降长镜头', duration: 72},
} as const;

export type FilmRoute = keyof typeof FILM_ROUTES;
export const DEFAULT_FILM_ROUTE: FilmRoute = 'lanternTake';
const TAU = 2 * Math.PI;

/** 只接受已编排的路线名，旧的命名机位仍按各自的镜头处理。 */
export function isFilmRoute(key: string | null): key is FilmRoute {
  return key !== null && Object.hasOwn(FILM_ROUTES, key);
}

/** 用闭合曲线控制焦点、方位和视幅，一圈首尾的位置和速度连续。 */
export function filmRouteCamera() {
  const shot = {target: new Vector3(), direction: new Vector3(), span: 1, width: 1, distance: 1};
  /** 正交镜头的景别由视幅控制。竖屏按主体宽度取景，镜头距离单独决定前景遮挡。 */
  function compose(x: number, y: number, z: number, yaw: number, tilt: number,
    height: number, portraitWidth: number, landscapeWidth: number, distance: number, aspect: number) {
    shot.target.set(x, y, z);
    shot.direction.set(Math.cos(tilt) * Math.sin(yaw), Math.sin(tilt), Math.cos(tilt) * Math.cos(yaw));
    shot.width = MathUtils.lerp(portraitWidth, landscapeWidth, MathUtils.smoothstep(aspect, .62, 1.45));
    shot.span = Math.max(height, shot.width / aspect);
    shot.distance = distance;
    return shot;
  }
  /** 取实际地块坐标。每帧只求当前路线，复用镜头向量。 */
  function sample(key: FilmRoute, seconds: number, aspect: number) {
    const a = TAU * seconds / FILM_ROUTES[key].duration;
    const side = Math.sin(a), sweep = .5 - .5 * Math.cos(a);
    const portrait = 1 - MathUtils.smoothstep(aspect, .62, 1.45);
    switch (key) {
      case 'lanternTake': {
        // 低机位先和行人并行。镜头转过街树再抬高，回程从另一侧掠过武康大楼。
        const lift = MathUtils.smootherstep(sweep, .20, .93);
        const x = -12.85 + 5.6*sweep + 2.8*side;
        return compose(x, 1.45 + 3.65*lift + .18*side, planZ(x, 8.75 - 3.7*lift - .56*side),
          -.66 + .55*side + .64*lift, .125 + .33*lift + .035*side,
          4.65 + 4.1*lift + .36*side*side, 3.7 + 2.5*lift, 7.5 + 3.6*lift, 18, aspect);
      }
      case 'streetWalk': {
        const x = WUKANG.at[0] + 1.65 + 17.4 * sweep;
        return compose(x, 2.60 + .51*sweep + .27*side, planZ(x, 7.12 - 1.18*sweep + .40*side),
          -.49 + .56*side + .34*sweep, .265 + .095*sweep + .045*side,
          7.5 + 3.0*sweep + .85*side*side, 5.65 + 1.85*sweep, 10.5 + 3.2*sweep, 23, aspect);
      }
      case 'bundArc': {
        const x = MathUtils.lerp(BANK.at[0], CUSTOMS.at[0], sweep);
        return compose(x, 2.73 + .8*sweep - .85*portrait, planZ(x, 4.25), 2.92 + .68*side - .16*sweep,
          .31 + .13*sweep + .07*side, 6.45 + 1.45*side*side, 4.65 + .60*sweep, 9.5, 11.5, aspect);
      }
      case 'pearlOrbit': {
        // 绕到塔的西侧时，镜头沿江岸向下看，以河面和码头填入球体背后的空域。
        const quay = .5 + .5 * Math.sin(a - .35);
        return compose(PEARL.at[0], 8.3 - 1.3*quay, planZ(...PEARL.at), 2.87 - a,
          .29 + .38*quay, 15.9 + 1.05*Math.cos(a), 6.25, 10.3, 8.8, aspect);
      }
      case 'metroRise':
        return compose(-5.4 - 5.8*side, -4.66 + 7.15*sweep + .78*portrait*(1-sweep), 12.32 - 2.25*sweep,
          .23 - .32*side + .07*sweep, .075 + .215*sweep,
          4.05 + 3.1*sweep + .65*side*side, 4.4 + 1.2*sweep, 7.8 + 1.9*sweep, 10.8, aspect);
    }
  }
  return {sample};
}
