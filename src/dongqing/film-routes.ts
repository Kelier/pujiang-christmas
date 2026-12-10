import {MathUtils, Vector3} from 'three';
import {BANK, CUSTOMS, PEARL, TEMPLE, WUKANG} from './landmark-plan';
import {planZ} from './geography';

export const SHOT_SECONDS = 15;
export const FILM_ROUTES = {
  lanternTake: {label: '浦西街区', move: '摇臂升高'},
  bundArc: {label: '外滩钟楼', move: '沿岸侧移'},
  pearlOrbit: {label: '明珠与三塔', move: '江面弧绕'},
  metroRise: {label: '地铁剖面', move: '沿站台后撤'},
} as const;
export type FilmRoute = keyof typeof FILM_ROUTES;
export const DEFAULT_FILM_ROUTE: FilmRoute = 'lanternTake';

/** 只接受导览中列出的四种预制运镜。 */
export function isFilmRoute(key: string | null): key is FilmRoute {
  return key !== null && Object.hasOwn(FILM_ROUTES, key);
}

/** 旧的武康漫游链接仍通往展示同一街区的摇臂镜头。 */
export function resolveRouteAlias(key: string): string {
  return key === 'streetWalk' ? 'lanternTake' : key;
}

/** 对正交相机同时控制视幅、物理位置和焦点，每帧复用输出向量。 */
export function filmRouteCamera() {
  const shot = {target: new Vector3(), direction: new Vector3(), span: 1, width: 1, distance: 1};

  /** 一段十五秒从近到远，下一段沿弧线另一侧回近，接点的位置和速度均连续。 */
  function sample(key: FilmRoute, seconds: number, aspect: number) {
    const phase = Math.PI * seconds / SHOT_SECONDS;
    const wide = .5 - .5 * Math.cos(phase);
    const side = Math.sin(phase);
    const landscape = MathUtils.smoothstep(aspect, .62, 1.45);

    /** 按比例变化视幅，让推出和收回在视觉上保持相同的节奏。 */
    function frame(x: number, y: number, z: number, yaw: number, tilt: number,
      nearHeight: number, farHeight: number, nearWidth: number, farWidth: number, distance: number) {
      const height = nearHeight * (farHeight / nearHeight) ** wide;
      // 竖屏保住横向主体；宽屏以镜头设定的垂直视幅获得更多沿街空间。
      const width = nearWidth * (farWidth / nearWidth) ** wide;
      shot.width = MathUtils.lerp(width, height * 1.44, landscape);
      shot.span = Math.max(height, shot.width / aspect);
      shot.target.set(x, y, z);
      shot.direction.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt));
      shot.distance = distance;
      return shot;
    }

    switch (key) {
      case 'lanternTake': {
        const x = (WUKANG.at[0] + TEMPLE.at[0]) / 2 + 10.2 * wide + 1.25 * side;
        return frame(x, 3.1 + 6.4 * wide, planZ(x, 6.15 - 7.9 * wide),
          -.57 + .37 * wide + .15 * side, .27 + .27 * wide,
          11.2, 38.8, 8.9, 29.5, 36 + 27 * wide);
      }
      case 'bundArc': {
        const x = CUSTOMS.at[0] - 5.7 * wide + 1.1 * side;
        return frame(x, 2.6 + 1.55 * wide - (1 - landscape) * (.6 + .55 * wide), planZ(x, BANK.at[1] - .55 * wide),
          2.80 - .49 * wide - .16 * side, .26 + .24 * wide,
          8.7, 19.5, 6.9, 16.3, 16 + 18 * wide);
      }
      case 'pearlOrbit': {
        const x = PEARL.at[0] + 10.1 * wide;
        return frame(x, 7.25 + 2.55 * wide, planZ(PEARL.at[0], PEARL.at[1]) + 3.0 * wide,
          -.70 + .96 * wide - .16 * side, .25 + .14 * wide + .07 * side,
          15.1, 32.9, 7.9, 24.8, 25 + 30 * wide);
      }
      case 'metroRise':
        return frame(-7.5 + 5.6 * wide + 1.45 * side, -3.8 + 4.5 * wide, 12.1 - 1.1 * wide,
          .18 - .36 * wide + .09 * side, .075 + .11 * wide,
          6.2, 18.8, 5.5, 14.0, 16 + 25 * wide);
    }
  }
  return {sample};
}
