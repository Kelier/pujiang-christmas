import {HALL_LIGHT_X,HALL_LIGHT_Z,PLATFORM_LIGHT_X,PLATFORM_LIGHT_Z} from './station-fixtures';
import * as THREE from 'three';
import {architecturalProbe} from './architectural-surfaces';

type Lamp = [x:number,y:number,z:number,tint:number,candela:number,range:number];

export const CITY_LAMPS: readonly Lamp[] = [
    [-17.42,2.10,7.18,0xffc48b,12.5,6.9],[-2.85,1.45,5.73,0xffb763,18,5.6],[-5.18,1.41,7.61,0xffb15a,4.5,5.1],
    [-9.38,3.12,5.73,0xfcc98a,15,5.7],[6.76,1.58,6.87,0xff833d,15,5.6],
    [10.29,1.45,-.04,0xffc48d,8.4,7.5],[14.82,1.66,.20,0xffc18a,5.5,7.2],
    [-10.62,3.60,-5.85,0xe98eb7,5.3,7.5],[5.84,8.41,-6.67,0x77a7cb,3.1,10.1],[11.80,13.8,-6.19,0x86a9ce,3.5,12.2],
    [-16.4,-.98,8.08,0xffda97,8.1,5.8],[-10.10,-1.03,7.75,0xffd4ae,5.3,4.0],[-20.2,-.97,-2.45,0xffb576,7.2,6.0],
    [HALL_LIGHT_X[1],-.97,HALL_LIGHT_Z,0xf9d1a0,9.2,5.6],[HALL_LIGHT_X[2],-.97,HALL_LIGHT_Z,0xffdfac,9.5,5.8],[7,-.89,8.68,0xff863b,17,6.5],[15.1,-.83,8.65,0xffc18d,13,6.8],
    [PLATFORM_LIGHT_X[1],-3.45,PLATFORM_LIGHT_Z,0xc3dfe3,11,6.1],[PLATFORM_LIGHT_X[5],-3.45,PLATFORM_LIGHT_Z,0xdce8dc,11.5,6.2],[PLATFORM_LIGHT_X[8],-3.45,PLATFORM_LIGHT_Z,0xbdd3df,10,6.4],
    [-19.16,1.66,-6.16,0xffb475,11,5.4],[16.49,1.48,-10.42,0xffb980,7.5,5.6],[-15.38,1.54,-10.15,0xff9b65,8.2,6.6],[1.56,1.57,-8.42,0xffd29e,6.8,5.4],[5.38,1.48,-10.99,0xb7dbe2,5,4.6],[9.95,1.72,-9.50,0xffbe78,6.4,5.8],[-4.06,1.45,-9.78,0xf9a15a,4.1,4.4],
    [-12.8,-.99,-11.99,0xffab6c,8,6.7],[-3.5,-.98,-12.04,0xffc282,9,7.4],[-19.45,-2.81,-12.22,0xf2a15a,7.6,6],
    [-3.35,-3.72,-11.59,0x9ad7ce,8.8,7.6],[17.1,-3.89,-12,0xa7d3ea,8,6.9],
];

/** 以黄浦江心实景作为露天物体默认反射环境，另有街口、站厅和站台局部探针。 */
export function cityEnvironmentMap():THREE.DataTexture{const sky=architecturalProbe('river').clone();sky.needsUpdate=true;return sky;}

/** 用 glTF 的局部负 Z 轴表示灯具朝向，使导入建模软件后保持相同投射方向。 */
export function aim(light:THREE.DirectionalLight|THREE.SpotLight,x:number,y:number,z:number):void {
  light.lookAt(x,y,z);light.target.name='灯具轴向';light.target.position.set(0,0,-1);light.add(light.target);
}
