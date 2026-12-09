export interface DetailCell {
  start: number;
  count: number;
  bounds: number[];
}
export interface CellLevel {
  indices: Uint32Array;
  cells: DetailCell[];
}
/** 按街坊和楼层整理索引，跨区的大三角形将自己的三个顶点计入包围盒。 */
export function splitCells(indices: Uint32Array, position: Float32Array): CellLevel {
  const buckets = new Map<number, number>();
  const cells: DetailCell[] = [];
  const membership = new Uint32Array(indices.length / 3);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const x = (position[a] + position[b] + position[c]) / 3;
    const y = (position[a + 1] + position[b + 1] + position[c + 1]) / 3;
    const z = (position[a + 2] + position[b + 2] + position[c + 2]) / 3;
    const floor = y < -0.34 ? (y < -3.15 ? 0 : 1) : 2 + Math.floor(y / 5);
    const key = (floor * 32 + Math.floor(x / 7) + 16) * 32 + Math.floor(z / 6) + 16;
    let slot = buckets.get(key);
    if (slot === undefined) {
      slot = cells.length;
      buckets.set(key, slot);
      cells.push({ start: 0, count: 0, bounds: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] });
    }
    const bucket = cells[slot];
    membership[i / 3] = slot;
    bucket.count += 3;
    for (let axis = 0; axis < 3; axis++) {
      bucket.bounds[axis] = Math.min(
        bucket.bounds[axis],
        position[a + axis],
        position[b + axis],
        position[c + axis],
      );
      bucket.bounds[axis + 3] = Math.max(
        bucket.bounds[axis + 3],
        position[a + axis],
        position[b + axis],
        position[c + axis],
      );
    }
  }
  let start = 0;
  const cursors = new Uint32Array(cells.length);
  for (let i = 0; i < cells.length; i++) {
    cells[i].start = start;
    cursors[i] = start;
    start += cells[i].count;
  }
  // 一次分配连续的索引空间，避免大网格在逐个街坊扩展 JS 数组时出现内存峰值。
  const packed = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    const slot = membership[i / 3],
      to = cursors[slot];
    packed[to] = indices[i];
    packed[to + 1] = indices[i + 1];
    packed[to + 2] = indices[i + 2];
    cursors[slot] += 3;
  }
  indices.set(packed);
  return { indices, cells };
}
