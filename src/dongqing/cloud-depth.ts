const DEPTH_BINS = 32768;
export type Direction = [number, number, number];

/** 稳定的深度桶排序，重用计数和深度键，两次线性遍历即可得到从远到近的次序。 */
export function cloudDepth(xyz: Int16Array, bounds: number[]) {
  const count = xyz.length / 3,
    bins = new Uint32Array(DEPTH_BINS),
    keys = new Uint16Array(count);
  return function sort(direction: Direction, order: Uint32Array): void {
    let lo = 0,
      range = 0;
    for (let k = 0; k < 3; k++) {
      lo += direction[k] * bounds[k + (direction[k] < 0 ? 3 : 0)];
      range += Math.abs(direction[k]) * (bounds[k + 3] - bounds[k]);
    }
    const factor = (DEPTH_BINS - 1.01) / Math.max(range, 0.001),
      offset = 0.005 - lo * factor;
    const dx = direction[0] * factor,
      dy = direction[1] * factor,
      dz = direction[2] * factor;
    bins.fill(0);
    for (let i = 0; i < count; i++) {
      const j = i * 3,
        key = (offset + xyz[j] * dx + xyz[j + 1] * dy + xyz[j + 2] * dz) | 0;
      keys[i] = key;
      bins[key]++;
    }
    let cursor = 0;
    for (let i = 0; i < DEPTH_BINS; i++) {
      const size = bins[i];
      bins[i] = cursor;
      cursor += size;
    }
    for (let i = 0; i < count; i++) order[bins[keys[i]]++] = i;
  };
}
