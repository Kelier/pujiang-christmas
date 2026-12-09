import * as THREE from 'three';
import type { CellLevel } from './detail-cells';

declare const DETAIL_WORKER_SOURCE: string;
type DetailIndex = THREE.BufferAttribute;
interface Cell {
  start: number;
  count: number;
  box: THREE.Box3;
}
interface Selection {
  signature: string;
  scratch?: DetailIndex;
}
interface Level {
  index: DetailIndex;
  cells: Cell[];
  views: [Selection, Selection];
}
interface Entry {
  key:string;
  geometry: THREE.BufferGeometry;
  full: DetailIndex;
  partition: boolean;
  levels: Level[];
}
interface DetailReply {
  id: number;
  levels: Uint32Array[];
  pages: CellLevel[];
}

/** 筛掉机位完全看不到的街坊。连续区段直接调整绘制范围，间断区段共用一份索引缓冲。 */
function selectCells(entry: Entry, level: Level, frustum: THREE.Frustum, view: 0 | 1): void {
  const visible: Cell[] = [];
  let total = 0,
    from = Infinity,
    to = 0;
  for (const cell of level.cells) {
    if (!frustum.intersectsBox(cell.box)) continue;
    visible.push(cell);
    total += cell.count;
    from = Math.min(from, cell.start);
    to = cell.start + cell.count;
  }
  const g = entry.geometry;
  if (total === 0) {
    g.setDrawRange(0, 0);
    return;
  }
  if (to - from < total * 1.16 || total > level.index.count * 0.78) {
    g.setIndex(level.index);
    g.setDrawRange(from, to - from);
    return;
  }
  const cache = level.views[view],
    signature = visible.map((cell) => cell.start).join(',');
  if (!cache.scratch || cache.scratch.count < total) {
    const length = Math.min(level.index.count, Math.ceil(total * 1.35));
    cache.scratch =
      level.index.array instanceof Uint16Array
        ? new THREE.Uint16BufferAttribute(length, 1)
        : new THREE.Uint32BufferAttribute(length, 1);
    // 只在可见区段改变时上传，阴影、倒影与主画面可复用同一版本。
    cache.scratch.setUsage(THREE.StreamDrawUsage);
    cache.signature = '';
  }
  if (cache.signature !== signature) {
    let cursor = 0;
    for (const cell of visible) {
      cache.scratch.array.set(level.index.array.subarray(cell.start, cell.start + cell.count), cursor);
      cursor += cell.count;
    }
    cache.scratch.clearUpdateRanges();
    cache.scratch.addUpdateRange(0, total);
    cache.scratch.needsUpdate = true;
    cache.signature = signature;
  }
  g.setIndex(cache.scratch);
  g.setDrawRange(0, total);
}

/** 在后台为已有位置和颜色产生保形索引。实时人物保留完整姿态纹理，导出使用原网格。 */
export function renderDetail(staticRoot: THREE.Object3D, people: THREE.Object3D, redraw: () => void) {
  const entries: Entry[] = [];
  const seen = new Set<THREE.BufferGeometry>();
  for (const root of [staticRoot, people])
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || !object.layers.isEnabled(0) || !object.visible) return;
      const g = object.geometry,
        full = g.index,
        m = object.material;
      if (!full || full.count < 1500 || seen.has(g) || !g.hasAttribute('color')) return;
      // 透明窗与小灯的覆盖率重要，送入优化器的是不透明实体。
      if (Array.isArray(m) || m.transparent || m instanceof THREE.MeshBasicMaterial) return;
      seen.add(g);
      const position=g.getAttribute('position');
      let shape=2166136261;
      for(let i=0;i<37;i++){
        const vertex=Math.floor((position.count-1)*i/36);
        shape=Math.imul(shape^Math.round(position.getX(vertex)*2048),16777619);
        shape=Math.imul(shape^Math.round(position.getY(vertex)*2048),16777619);
        shape=Math.imul(shape^Math.round(position.getZ(vertex)*2048),16777619);
      }
      const key=[entries.length,position.count,full.count,shape>>>0].join('/');
      entries.push({key, geometry: g, partition: root === staticRoot && full.count >= 24000, full, levels: [] });
    });
  entries.sort((a, b) => b.full.count - a.full.count);
  const frustum = new THREE.Frustum(),
    matrix = new THREE.Matrix4();
  let baked=new Set<string>(),hits=0;
  let tier = 0,
    worker: Worker | undefined,
    index = 0,
    closed = false,
    wholeFrame = false;
  /** 跟随正交相机的屏幕尺度选择级别，近景剔除不可见街坊，镜面单独保留它的可见区段。 */
  function update(camera: THREE.OrthographicCamera, height: number, mirror = false): void {
    const pixel = (camera.top - camera.bottom) / (camera.zoom * Math.max(1, height));
    if (!mirror) tier = pixel > (tier === 2 ? 0.030 : 0.035) ? 2 : pixel > (tier > 0 ? 0.013 : 0.015) ? 1 : 0;
    // 镜像相机只覆盖水面的一条窄带，广角机位也可以安全裁掉带外街坊。
    const close = !wholeFrame && (mirror || (camera.right - camera.left) / camera.zoom < 34);
    const selected = mirror && pixel > 0.021 ? 2 : tier;
    if (close) {
      camera.updateWorldMatrix(true, false);
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(matrix, camera.coordinateSystem, camera.reversedDepth);
    }
    for (const entry of entries) {
      const level = entry.levels[selected];
      if (!level) continue;
      if (close && level.cells.length) {
        selectCells(entry, level, frustum, mirror ? 1 : 0);
        continue;
      }
      entry.geometry.setIndex(level.index);
      entry.geometry.setDrawRange(0, level.index.count);
    }
  }
  /** 限制后台任务在途数量，缓冲复制和索引接收分摊到不同事件循环。 */
  function send(): void {
    if (!worker || index >= entries.length) {
      if(index)document.getElementById('museum')!.dataset.detailReady=hits+'/'+index;
      worker?.terminate();
      worker = undefined;
      return;
    }
    const { geometry, full, partition,key } = entries[index];
    if(baked.has(key)){worker.postMessage({id:index,key});hits++;return;}
    const normal=geometry.getAttribute('normal'),
      color = geometry.getAttribute('color');
    worker.postMessage({
      id:index,key,normal:normal.array,normalStride:normal.itemSize,
      partition,
      position: geometry.getAttribute('position').array,
      indices: full.array,
      color: color.array,
      colorStride: color.itemSize,
    });
  }
  /** 用单独线程构建两个简化层级，首帧可以直接显示精模。 */
  function start(): void {
    if (closed || index || worker || !entries.length) return;
    const url = URL.createObjectURL(new Blob([DETAIL_WORKER_SOURCE], { type: 'application/javascript' }));
    try {
      worker = new Worker(url);
      worker.onerror = () => {
        worker?.terminate();
        worker = undefined;
      };
      worker.onmessage = (event: MessageEvent<DetailReply|{ready:string[]}>) => {
        if('ready' in event.data){baked=new Set(event.data.ready);send();return;}
        const reply = event.data,
          entry = entries[reply.id];
        if (reply.levels.length) {
          const packed = reply.pages.length
            ? reply.pages
            : [
                { indices: entry.full.array, cells: [] },
                ...reply.levels.map((indices) => ({ indices, cells: [] })),
              ];
          for (const [tier, data] of packed.entries()) {
            const indices =
              tier === 0 && !reply.pages.length
                ? entry.full
                : entry.full.array instanceof Uint16Array
                  ? new THREE.Uint16BufferAttribute(data.indices, 1)
                  : new THREE.BufferAttribute(data.indices, 1);
            const cells = data.cells.map(({ start, count, bounds }) => ({
              start,
              count,
              box: new THREE.Box3(new THREE.Vector3().fromArray(bounds), new THREE.Vector3().fromArray(bounds, 3)),
            }));
            entry.levels.push({ index: indices, cells, views: [{ signature: '' }, { signature: '' }] });
          }
          redraw();
        }
        index++;
        send();
      };
      const asset=document.querySelector<HTMLMetaElement>('meta[name="shanghai-detail"]')?.content;
      const version=document.querySelector<HTMLMetaElement>('meta[name="shanghai-detail-version"]')?.content??'';
      worker.postMessage({init:true,version,url:asset?new URL(asset,document.baseURI).href:'',
        embedded:document.getElementById('packedDetail')?.textContent??''});
    } catch {
      worker?.terminate();
      worker = undefined;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  /** 重算灯光阴影时，保留镜头外可能向当前视区投影的建筑。 */
  function setShadowFrame(active: boolean): void {
    wholeFrame = active;
  }
  /** 结束后台任务。 */
  function dispose(): void {
    closed = true;
    worker?.terminate();
    worker = undefined;
  }
  return { start, update, dispose, setShadowFrame };
}
