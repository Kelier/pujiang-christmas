export type PlanPoint=readonly [number,number];
export interface Plot {
  pivot:PlanPoint;
  at:PlanPoint;
  scale:number;
  yaw:number;
  depthScale?:number;
  height?:number;
}
/** 竖向统一按实高换算。横向街坊采用压缩的展台尺度。 */
export const TOWER_METRES_PER_UNIT=28;
export const WUKANG:Plot={pivot:[-16.20,4.70],at:[-17.20,5.46],scale:.88,yaw:.50};
export const BANK:Plot={pivot:[15.42,4.37],at:[10.37,5.10],scale:1,yaw:Math.PI+.045};
export const CUSTOMS:Plot={pivot:[19.325,4.38],at:[15.62,4.98],scale:1,yaw:Math.PI+.035};
export const TEMPLE:Plot={pivot:[-7.55,4.49],at:[-9.20,3.82],scale:.74,yaw:-.09};
export const GARDEN:Plot={pivot:[8.60,4.25],at:[6.70,6.00],scale:.68,depthScale:.48,yaw:-.095};
export const STORE:Plot={pivot:[.875,4.43],at:[-2.75,3.48],scale:.77,yaw:.065};
export const TREE:Plot={pivot:[1.84,7.15],at:[-5.94,6.44],scale:.90,yaw:.10};
export const MARKET_CART:Plot={pivot:[-3.05,7.68],at:[-1.93,6.96],scale:.97,yaw:-.40};
export const PEARL:Plot={pivot:[0,0],at:[-9.80,-7.30],scale:1/TOWER_METRES_PER_UNIT,yaw:-.12};
export const JIN:Plot={pivot:[-1.15,-8.20],at:[1.42,-7.29],scale:.79,depthScale:.78,yaw:-.14,height:420.5/TOWER_METRES_PER_UNIT};
export const FINANCE:Plot={pivot:[6.10,-8.20],at:[5.28,-10.04],scale:.79,depthScale:.72,yaw:.16,height:492/TOWER_METRES_PER_UNIT};
export const TOWER:Plot={pivot:[13.30,-8.00],at:[9.32,-8.18],scale:.88,depthScale:.84,yaw:-.13,height:632/TOWER_METRES_PER_UNIT};

/** 把模型的原始地面坐标投到所在岸区。沿江总图的偏移和弯曲另行应用。 */
export function parcelPoint(p:Plot,x:number,z:number):[number,number]{
  const dx=(x-p.pivot[0])*p.scale,dz=(z-p.pivot[1])*(p.depthScale??p.scale),c=Math.cos(p.yaw),s=Math.sin(p.yaw);
  return [p.at[0]+c*dx+s*dz,p.at[1]-s*dx+c*dz];
}
