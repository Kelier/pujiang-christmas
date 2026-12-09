import { cloudDepth, type Direction } from './cloud-depth';
let sorter: ReturnType<typeof cloudDepth>;
type Job = { xyz: Int16Array; bounds: number[] } | { direction: Direction; order: Uint32Array<ArrayBuffer> };
/** 坐标初始化一次，每次仅交换排序索引的所有权。 */
self.onmessage = (event: MessageEvent<Job>) => {
  const job = event.data;
  if ('xyz' in job) {
    sorter = cloudDepth(job.xyz, job.bounds);
    return;
  }
  sorter(job.direction, job.order);
  self.postMessage(job.order, { transfer: [job.order.buffer] });
};
