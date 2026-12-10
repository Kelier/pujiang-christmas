import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('./dist/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.json': 'application/json',
  '.bin': 'application/octet-stream',
};

const versions = new Map();

/** 读取浏览器声明的内容编码权重，缺省发送原文件。 */
function encodingWeight(header, encoding) {
  const accepted = new Map();
  for (const option of header.split(',')) {
    const [token, quality] = option
      .trim()
      .toLowerCase()
      .split(/\s*;\s*q=/);
    if (token) accepted.set(token, quality === undefined ? 1 : Number(quality));
  }
  return accepted.get(encoding) ?? accepted.get('*') ?? 0;
}

/** 从成品目录提供页面与纹理，将访问范围限制在该目录。 */
async function serveFile(request, response) {
  try {
    const url = new URL(request.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    const path = resolve(ROOT, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!path.startsWith(resolve(ROOT) + sep)) {
      response.writeHead(403).end();
      return;
    }
    const meta = await stat(path);
    let version = versions.get(path);
    if (!version || version.mtime !== meta.mtimeMs || version.size !== meta.size) {
      const digest = createHash('sha256')
        .update(await readFile(path))
        .digest('hex')
        .slice(0, 12);
      version = { mtime: meta.mtimeMs, size: meta.size, digest };
      versions.set(path, version);
    }
    const headers = {
      'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream',
      'Cache-Control':
        url.searchParams.get('v') === version.digest ? 'public, max-age=31536000, immutable' : 'no-cache',
      ETag: 'W/"' + version.digest + '"',
    };
    let asset = path;
    if (['.css', '.js'].includes(extname(path))) {
      headers.Vary = 'Accept-Encoding';
      const accepted = String(request.headers['accept-encoding'] ?? '');
      const formats = ['br', 'gzip'].map((name) => ({ name, weight: encodingWeight(accepted, name) }));
      for (const { name, weight } of formats.sort((a, b) => b.weight - a.weight)) {
        if (!(weight > 0)) continue;
        const alternative = path + (name === 'br' ? '.br' : '.gz');
        try {
          await stat(alternative);
          asset = alternative;
          headers['Content-Encoding'] = name;
          break;
        } catch {
          /* 未部署预压缩附件时使用原文件。 */
        }
      }
    }
    if (request.headers['if-none-match']?.split(/,\s*/).includes(headers.ETag)) {
      response.writeHead(304, headers).end();
      return;
    }
    // 视频解码器可只取首段或从中间重读，移动 Safari 也能显示同一段点云动画。
    if (extname(path) === '.mp4') {
      headers['Accept-Ranges'] = 'bytes';
      const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
      if (range && (range[1] || range[2])) {
        const from = range[1] ? Number(range[1]) : Math.max(0, meta.size - Number(range[2]));
        const to = range[1] && range[2] ? Math.min(Number(range[2]), meta.size - 1) : meta.size - 1;
        if (from > to) { response.writeHead(416, {'Content-Range':'bytes */'+meta.size}).end(); return; }
        headers['Content-Range'] = 'bytes '+from+'-'+to+'/'+meta.size;
        headers['Content-Length'] = to-from+1;
        response.writeHead(206, headers).end(request.method==='HEAD' ? undefined : (await readFile(asset)).subarray(from,to+1));
        return;
      }
    }
    headers['Content-Length'] = asset === path ? meta.size : (await stat(asset)).size;
    response.writeHead(200, headers);
    response.end(request.method === 'HEAD' ? undefined : await readFile(asset));
  } catch {
    response.writeHead(404).end();
  }
}

const server = createServer(serveFile);
server.listen(Number(process.env.PORT || 4173), '127.0.0.1', () => {
  console.log('http://127.0.0.1:' + server.address().port);
});
