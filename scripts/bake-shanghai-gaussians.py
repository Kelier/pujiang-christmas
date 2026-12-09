#!/usr/bin/env python3
"""离线从上海 GLB 的静态三角面采样夜景高斯椭圆；需要 Python 3、NumPy、Pillow。

用法：python3 scripts/bake-shanghai-gaussians.py 上海.glb shanghai-gaussians.bin --splat 上海.splat
SHGS 使用右手、Y 向上的原场景坐标；颜色是已经照明及色调映射的 sRGB。
"""
from __future__ import annotations

import argparse
import io
import json
import math
import struct
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image

COUNT = 1_310_720
SCALE_UNIT = 1 / 4096
SEED = 0x53484753
STATIC_ROOTS = {'雨后的上海街面', '黄浦江两岸与车站剖面'}
COMPONENT = {5126: '<f4', 5125: '<u4', 5123: '<u2', 5122: '<i2', 5121: 'u1', 5120: 'i1'}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
RECORD = np.dtype([('xyz', '<i2', (3,)), ('oct', 'i1', (2,)), ('sigma', '<u2', (2,)), ('rgba', 'u1', (4,))])
SPLAT = np.dtype([('xyz', '<f4', (3,)), ('sigma', '<f4', (3,)), ('rgba', 'u1', (4,)), ('rotation', 'u1', (4,))])


def unit(v):
    """归一化末轴三向量，退化向量暂保留为零。"""
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def local_matrix(node):
    """遵守 glTF 列主序矩阵和 T×R×S 次序。"""
    if 'matrix' in node:
        return np.asarray(node['matrix']).reshape(4, 4).T
    x, y, z, w = node.get('rotation', (0, 0, 0, 1))
    mat = np.eye(4)
    mat[:3, :3] = [[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)],
                    [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
                    [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]
    mat[:3, :3] *= node.get('scale', (1, 1, 1))
    mat[:3, 3] = node.get('translation', (0, 0, 0))
    return mat


class Source:
    """读取内嵌图像和具有 byteStride 的 glTF 顶点属性。"""
    def __init__(self, path):
        self.raw = path.read_bytes()
        magic, version, total, size, kind = struct.unpack_from('<4s4I', self.raw)
        if (magic, version, total, kind) != (b'glTF', 2, len(self.raw), 0x4e4f534a):
            raise ValueError('无效 glTF 2.0 容器')
        self.g = json.loads(self.raw[20:20+size])
        self.bin = memoryview(self.raw)[28+size:]
        self.images = {}

    def attribute(self, index):
        """按声明的整数归一化或浮点格式解码一个访问器。"""
        a = self.g['accessors'][index]
        view = self.g['bufferViews'][a['bufferView']]
        w = WIDTH[a['type']]
        dtype = np.dtype(COMPONENT[a['componentType']])
        arr = np.ndarray((a['count'], w), dtype=dtype, buffer=self.bin,
                         offset=view.get('byteOffset', 0)+a.get('byteOffset', 0),
                         strides=(view.get('byteStride', w*dtype.itemsize), dtype.itemsize))
        if a.get('normalized'):
            return np.maximum(-1, arr.astype('f4') / np.iinfo(dtype).max)
        return arr

    def texture(self, info, uv):
        """按 glTF 左上 UV、纹理变换及环绕模式双线性采样；线性化 RGB，保持 Alpha。"""
        tex = self.g['textures'][info['index']]
        image_id = tex['source']
        if image_id not in self.images:
            image = self.g['images'][image_id]
            view = self.g['bufferViews'][image['bufferView']]
            offset = view.get('byteOffset', 0)
            self.images[image_id] = np.asarray(Image.open(io.BytesIO(self.bin[offset:offset+view['byteLength']])).convert('RGBA'))
        pixels = self.images[image_id]
        height, width = pixels.shape[:2]
        transform = info.get('extensions', {}).get('KHR_texture_transform', {})
        coord = uv * transform.get('scale', (1, 1))
        angle = transform.get('rotation', 0)
        if angle:
            c, s = math.cos(angle), math.sin(angle)
            coord = coord @ np.array([[c, s], [-s, c]])
        coord = (coord + transform.get('offset', (0, 0))) * (width, height) - .5
        base = np.floor(coord).astype('i4')
        frac = (coord-base).astype('f4')
        sampler = self.g['samplers'][tex['sampler']] if 'sampler' in tex else {}
        def address(values, size, mode):
            """每个相邻样本分别绕回或钳制，使纹理接缝连续。"""
            if mode == 33071:
                return values.clip(0, size-1)
            if mode == 33648:
                return np.minimum(values % (size*2), size*2-1-values % (size*2))
            return values % size
        dest = np.zeros((len(uv), 4), dtype='f4')
        for x, y in ((0, 0), (1, 0), (0, 1), (1, 1)):
            weight = (frac[:, 0] if x else 1-frac[:, 0]) * (frac[:, 1] if y else 1-frac[:, 1])
            sample = pixels[address(base[:, 1]+y, height, sampler.get('wrapT', 10497)),
                            address(base[:, 0]+x, width, sampler.get('wrapS', 10497))]
            dest[:, :3] += SRGB_LUT[sample[:, :3]] * weight[:, None]
            dest[:, 3] += sample[:, 3] * weight / 255
        return dest


def srgb_to_linear(x):
    """转换基色贴图的 sRGB 编码。"""
    return np.where(x <= .04045, x/12.92, ((x+.055)/1.055)**2.4)


SRGB_LUT = srgb_to_linear(np.arange(256, dtype='f4')/255)


@dataclass
class Surface:
    path: str
    mat: dict
    xyz: np.ndarray
    tri: np.ndarray
    normal: np.ndarray | None
    color: np.ndarray | None
    uv: np.ndarray | None
    area: np.ndarray
    centers: np.ndarray
    face: np.ndarray
    weight: np.ndarray | None = None


def unpack_scene(src):
    """只进入两个静态根；动态车、船、人员、灯阵及其子树由主程序动画保留。"""
    g = src.g
    surfaces, lamps, found = [], [], set()
    lights = g['extensions']['KHR_lights_punctual']['lights']
    def walk(index, parent, route, include):
        """传递父级刚性地块的变换，以及是否进入静态语义根。"""
        node = g['nodes'][index]
        name = node.get('name', '')
        if name in STATIC_ROOTS:
            found.add(name)
            include = True
        path = route + '/' + name
        mat = parent @ local_matrix(node)
        lamp = node.get('extensions', {}).get('KHR_lights_punctual')
        if lamp:
            light = lights[lamp['light']]
            lamps.append((light, mat[:3, 3].astype('f4'), unit(-mat[:3, 2]).astype('f4')))
        if include and 'mesh' in node:
            for prim in g['meshes'][node['mesh']]['primitives']:
                if prim.get('mode', 4) != 4:
                    continue
                attr = prim['attributes']
                p = (src.attribute(attr['POSITION']) @ mat[:3, :3].T + mat[:3, 3]).astype('f4')
                ix = (src.attribute(prim['indices']).flatten() if 'indices' in prim else np.arange(len(p))).reshape(-1, 3)
                verts = p[ix]
                cross = np.cross(verts[:, 1]-verts[:, 0], verts[:, 2]-verts[:, 0])
                area = np.linalg.norm(cross, axis=1)*.5
                good = area > 1e-10
                if not np.any(good):
                    continue
                normals = unit(src.attribute(attr['NORMAL']) @ np.linalg.inv(mat[:3, :3])).astype('f4') if 'NORMAL' in attr else None
                surf = Surface(path, g['materials'][prim['material']], p, ix[good], normals,
                               src.attribute(attr['COLOR_0']) if 'COLOR_0' in attr else None,
                               src.attribute(attr['TEXCOORD_0']) if 'TEXCOORD_0' in attr else None,
                               area[good], verts[good].mean(axis=1), unit(cross[good]))
                surfaces.append(surf)
        for child in node.get('children', []):
            walk(child, mat, path, include)
    for root in g['scenes'][g.get('scene', 0)]['nodes']:
        walk(root, np.eye(4), '', False)
    if found != STATIC_ROOTS:
        raise ValueError('缺少静态场景根：'+str(STATIC_ROOTS-found))
    return surfaces, lamps


def stable_axes(n):
    """按约定以 y 轴或 x 轴构建右手切线 T、B。"""
    up = np.zeros_like(n)
    use_x = np.abs(n[:, 1]) > .92
    up[:, 0], up[:, 1] = use_x, ~use_x
    t = unit(np.cross(up, n))
    return t, np.cross(n, t)


def probe_maps(surfaces, rng):
    """从各侧做低分辨率表面深度探测，给被楼板完全包住的面较少配额。"""
    areas = np.concatenate([s.area for s in surfaces])
    centers = np.concatenate([s.centers for s in surfaces])
    total = float(areas.sum(dtype='f8'))
    support = [centers]
    for s in surfaces:
        count = int(540_000*s.area.sum(dtype='f8')/total)
        if not count:
            continue
        j = np.searchsorted(np.cumsum(s.area, dtype='f8'), rng.random(count)*s.area.sum(dtype='f8'))
        support.append(surface_lerp(s.xyz[s.tri[j]], random_bary(rng, count)))
    support = np.vstack(support)
    votes = np.zeros(len(centers), dtype='f4')
    for turn in range(16):
        ang = math.tau*turn/16
        height = (.10, .40, .03, .62)[turn%4]
        direction = unit(np.array([math.sin(ang), height, math.cos(ang)], dtype='f4'))
        horizontal = unit(np.cross(np.array([0, 1, 0], dtype='f4'), direction))
        vertical = np.cross(direction, horizontal)
        # 逐分量运算避免为这个窄矩阵启动外部 BLAS 线程。
        def dot3(p, axis):
            """投影至单个视空间轴。"""
            return p[:, 0]*axis[0]+p[:, 1]*axis[1]+p[:, 2]*axis[2]
        x = np.floor(dot3(support, horizontal)*8).astype('i4')
        y = np.floor(dot3(support, vertical)*8).astype('i4')
        z = dot3(support, direction)
        x -= x.min(); y -= y.min()
        width = x.max()+1
        keys = y*width+x
        depth = np.full((y.max()+1)*width, -1000., dtype='f4')
        np.maximum.at(depth, keys, z)
        votes += z[:len(centers)] > depth[keys[:len(centers)]]-.29
    start = 0
    for s in surfaces:
        v = votes[start:start+len(s.area)];start += len(v)
        # 内部站厅、背面和被窄窗遮住的室内仍能留下样本。
        visible = .32+.68*np.minimum(v/3.5, 1)
        gain = 1.+.40/(1.+s.area/.022)
        mat = s.mat; name = mat.get('name', '')
        if mat.get('alphaMode') == 'MASK':
            gain *= 13.0
        elif 'KHR_materials_unlit' in mat.get('extensions', {}):
            gain *= 3.25
        elif mat.get('alphaMode') == 'BLEND':
            gain *= .49
        elif '玻璃' in name:
            gain *= 1.45
        if '泥沙青水' in name:
            gain *= 1.48
        if '剖面岩层与管廊' in s.path:
            gain *= .77
        # 大块朝下的封底、埋在地坪里的底面不会挤占窗格和站内设施的配额。
        underside = np.where((s.face[:, 1] < -.90) & (s.area > .4), .46, 1.)
        s.weight = s.area * visible * gain * underside
    return total


def random_bary(rng, n):
    """按面积在一个三角形内均匀随机取点。"""
    root = np.sqrt(rng.random(n, dtype='f4')); v = rng.random(n, dtype='f4')
    return np.column_stack((1-root, root*(1-v), root*v))


def surface_lerp(attr, bary):
    """三顶点重心插值；兼容位置、法线、颜色和 UV。"""
    return np.einsum('ijk,ij->ik', attr, bary, optimize=False)


def allocate(weights, total, phase):
    """带固定相位的系统采样，精确满足预算同时保留小面被选中的机会。"""
    cumulative = np.cumsum(weights, dtype='f8')
    ends = np.floor(cumulative*(total/cumulative[-1])+phase).astype('i8')
    ends[-1] = total
    return np.diff(ends, prepend=0)


def samples(s, count, src, rng, density_count=None):
    """每个三角形内部使用带相位的低差异样本，贴图透明裁切失败时重新取真点。"""
    counts = allocate(s.weight, count, rng.random())
    j = np.repeat(np.arange(len(counts), dtype='i4'), counts)
    k = np.arange(count)-np.repeat(np.cumsum(counts)-counts, counts)
    u = (k+rng.random(count)) / counts[j]
    v = (k*.6180339887498949+rng.random(len(counts))[j])%1
    root = np.sqrt(u); bary = np.column_stack((1-root, root*(1-v), root*v)).astype('f4')
    mat = s.mat; pbr = mat.get('pbrMetallicRoughness', {})
    def base_at(tri, coords):
        """在线性光下混合材质因子、顶点色及双线性基色贴图。"""
        ix = s.tri[tri]
        uv = surface_lerp(s.uv[ix], coords) if s.uv is not None else None
        base = np.ones((len(ix),4), dtype='f4');base *= pbr.get('baseColorFactor', (1,1,1,1))
        if s.color is not None:
            colors = surface_lerp(s.color[ix],coords);base[:,:colors.shape[1]] *= colors
        if 'baseColorTexture' in pbr:
            base *= src.texture(pbr['baseColorTexture'],uv)
        return base, uv
    base, uv = base_at(j,bary)
    if mat.get('alphaMode') == 'MASK':
        rejected = np.flatnonzero(base[:,3]<mat.get('alphaCutoff',.5));tries=0
        while len(rejected):
            tries+=1
            if tries>48:
                raise ValueError('透明材质没有足够有效纹素：'+str(mat.get('name')))
            size=max(96,len(rejected)*3)
            picks=np.searchsorted(np.cumsum(s.area,dtype='f8'),rng.random(size)*s.area.sum(dtype='f8'))
            coords=random_bary(rng,size);values,tex=base_at(picks,coords)
            ok=np.flatnonzero(values[:,3]>=mat.get('alphaCutoff',.5))[:len(rejected)];take=rejected[:len(ok)]
            j[take],bary[take],base[take]=picks[ok],coords[ok],values[ok]
            if uv is not None: uv[take]=tex[ok]
            rejected=rejected[len(ok):]
    ix=s.tri[j];verts=s.xyz[ix];points=surface_lerp(verts,bary)
    normals=unit(surface_lerp(s.normal[ix],bary)) if s.normal is not None else s.face[j].copy()
    bad=np.linalg.norm(normals,axis=1)<.1;normals[bad]=s.face[j[bad]]
    # 用期望密度，而非某一个小面恰巧抽中一次的结果估计邻域间距。
    lambda_per_area=(count if density_count is None else density_count)*s.weight[j]/(s.weight.sum(dtype='f8')*s.area[j])
    sigma=(.81/np.sqrt(lambda_per_area)).clip(.006,.245)
    tangent,bitangent=stable_axes(normals)
    # 整体表面上的小三角仍须连成片；仅显著的狭长三角压窄横轴，保护细窗梃与招牌边沿。
    et=np.einsum('ijk,ik->ij',verts-verts[:,0:1],tangent)
    eb=np.einsum('ijk,ik->ij',verts-verts[:,0:1],bitangent)
    wt=np.ptp(et,axis=1);wb=np.ptp(eb,axis=1)
    t_sigma=np.where(wt < .40*wb,np.minimum(sigma,np.maximum(.006,wt*.57)),sigma)
    b_sigma=np.where(wb < .40*wt,np.minimum(sigma,np.maximum(.006,wb*.57)),sigma)
    return points,normals,np.column_stack((t_sigma,b_sigma)),base,uv


def night_color(s, points, n, base, uv, src, lamps):
    """由 GLB 中的月色、橱窗灯及站内照明烘焙夜景；自发光和纸面标牌保留原有色彩。"""
    mat=s.mat; ext=mat.get('extensions',{});pbr=mat.get('pbrMetallicRoughness',{})
    rgb=base[:,:3];y=points[:,1]
    if 'KHR_materials_unlit' in ext:
        radiance=rgb.copy()
    else:
        up=np.maximum(n[:,1],0)[:,None]
        # 无遮蔽的余弦天空与月光按漫反射的 1/π 标定，玻璃幕墙仅留薄的环境反射。
        illumination=np.array([.048,.060,.081],dtype='f4')+up*np.array([.034,.050,.073],dtype='f4')
        underground=y<-.34
        illumination[underground] += [.052,.052,.051]
        spec=np.zeros_like(illumination)
        for light,pos,direction in lamps:
            color=np.array(light.get('color',[1,1,1]),dtype='f4')
            power=light.get('intensity',1)
            if light['type']=='directional':
                cosine=np.maximum(0,n@(-direction))
                amount=power*cosine*np.where(underground,.068,.315)
                illumination+=amount[:,None]*color
                continue
            radius=light.get('range',10)
            use=(np.abs(y-pos[1])<radius)&(underground==(pos[1]<-.34))&((y<-3.33)==(pos[1]<-3.33))
            delta=pos-points;d2=np.einsum('ij,ij->i',delta,delta);use&=d2<radius*radius
            ids=np.flatnonzero(use)
            if not len(ids): continue
            rays=delta[ids]/np.sqrt(d2[ids,None]+.001)
            cosine=np.maximum(0,np.einsum('ij,ij->i',n[ids],rays))
            power_fade=power*(1-(d2[ids]/radius**2)**2)**2/(math.pi*(d2[ids]+.5))
            if light['type']=='spot':
                cone=light.get('spot',{});outer=math.cos(cone.get('outerConeAngle',math.pi/4));inner=math.cos(cone.get('innerConeAngle',0));t=np.clip(((-rays)@direction-outer)/max(1e-5,inner-outer),0,1)
                power_fade*=t*t*(3-2*t)
            illumination[ids]+=((.13+.87*cosine)*power_fade)[:,None]*color
            spec[ids]+=(cosine**9*np.minimum(power_fade,.8))[:,None]*color
        metal=pbr.get('metallicFactor',1);rough=pbr.get('roughnessFactor',1)
        radiance=rgb*illumination*(1-.25*metal)
        if rough<.75:
            reflection=(1-rough)**2*(.024+.07*metal)
            radiance+=reflection*(spec+np.array([.12,.23,.36],dtype='f4')*(.50+.50*up))
        emit=np.asarray(mat.get('emissiveFactor',(0,0,0)),dtype='f4')*ext.get('KHR_materials_emissive_strength',{}).get('emissiveStrength',1)
        if np.any(emit):
            radiance+=emit*(src.texture(mat['emissiveTexture'],uv)[:,:3] if 'emissiveTexture' in mat else 1)
    # 与原夜景相同的 ACES 近似曲线，再转为可直接显示的 sRGB。
    value=np.maximum(radiance*1.16-.0015,0)
    value=np.clip(value*(2.51*value+.03)/(value*(2.43*value+.59)+.14),0,1)
    srgb=np.where(value<=.0031308,value*12.92,1.055*value**(1/2.4)-.055)
    alpha=base[:,3].clip(0,1) if mat.get('alphaMode')=='BLEND' else np.ones(len(value))
    return np.column_stack((np.rint(srgb*255),np.rint(alpha*.92*255))).astype('u1')


def oct_pack(n):
    """标准以 Z 为极轴的八面体法线编码；零分量取正号。"""
    v=n/np.maximum(np.abs(n).sum(axis=1,keepdims=True),1e-12)
    xy=v[:,:2].copy();back=v[:,2]<0
    xy[back]=(1-np.abs(xy[back,::-1]))*np.where(xy[back]<0,-1,1)
    return np.rint(np.clip(xy,-1,1)*127).astype('i1')


def oct_unpack(octets):
    """从已经量化的紧凑记录重建法线，实现两个输出文件的方向一致。"""
    xy=octets.astype('f4')/127;z=1-np.abs(xy).sum(axis=1);back=z<0
    xy[back]=(1-np.abs(xy[back,::-1]))*np.where(xy[back]<0,-1,1)
    return unit(np.column_stack((xy,z)))


def morton_order(q):
    """三轴量化坐标交错成 Morton 编号，同空间小块在文件中相邻。"""
    def spread(values):
        """把一轴的 16 位分别放进 64 位字中的每第三位。"""
        v=values.astype('u8')
        v=(v | (v<<32))&0x1f00000000ffff
        v=(v | (v<<16))&0x1f0000ff0000ff
        v=(v | (v<<8))&0x100f00f00f00f00f
        v=(v | (v<<4))&0x10c30c30c30c30c3
        return (v | (v<<2))&0x1249249249249249
    u=q.astype('i4')+32768
    return np.argsort(spread(u[:,0])|(spread(u[:,1])<<1)|(spread(u[:,2])<<2),kind='stable')


def rotations(t,b,n):
    """用矩阵最大对角量求稳定四元数，避免半周旋转时的除零。"""
    R=np.stack((t,b,n),axis=2);diag=np.diagonal(R,axis1=1,axis2=2);trace=diag.sum(axis=1)
    candidates=np.column_stack((1+trace,1+2*diag-trace[:,None]));choice=candidates.argmax(axis=1)
    out=np.empty((len(n),4),dtype='f4')
    for pick in range(4):
        use=choice==pick;m=R[use];q=out[use];s=np.sqrt(np.maximum(candidates[use,pick],1e-12))*.5
        q[:,pick]=s;factor=.25/s
        if pick==0:
            q[:,1]=(m[:,2,1]-m[:,1,2])*factor;q[:,2]=(m[:,0,2]-m[:,2,0])*factor;q[:,3]=(m[:,1,0]-m[:,0,1])*factor
        else:
            i=pick-1;j=(i+1)%3;k=(i+2)%3
            q[:,0]=(m[:,k,j]-m[:,j,k])*factor;q[:,j+1]=(m[:,j,i]+m[:,i,j])*factor;q[:,k+1]=(m[:,k,i]+m[:,i,k])*factor
        out[use]=q
    return np.where(out[:,:1]<0,-out,out)


def unique_centers(surfaces, budget, xyz, records, src, rng, lamps):
    """极少数不同的表面样本量化到同一格时，在各自原基元上重新采样并重新计算材质。"""
    unit_pos=1/1024 if np.max(np.abs(xyz))<31.998 else 1/512
    ends=np.cumsum(budget)
    for _ in range(10):
        q=np.rint(xyz/unit_pos).astype('i8')+32768
        keys=(q[:,0]<<32)|(q[:,1]<<16)|q[:,2]
        order=np.argsort(keys,kind='stable');repeat=order[1:][keys[order[1:]]==keys[order[:-1]]]
        if not len(repeat): return
        owners=np.searchsorted(ends,repeat,side='right')
        for idx in np.unique(owners):
            rows=repeat[owners==idx];s=surfaces[idx]
            pos,n,sigma,base,uv=samples(s,len(rows),src,rng,density_count=budget[idx])
            xyz[rows]=pos;records['oct'][rows]=oct_pack(n)
            records['sigma'][rows]=np.maximum(1,np.rint(sigma/SCALE_UNIT)).astype('<u2')
            records['rgba'][rows]=night_color(s,pos,n,base,uv,src,lamps)
    raise RuntimeError('无法得到独立的量化中心')


def write_models(path, standard, world, records):
    """检查量化空间，写入紧凑二进制与可选的标准 32 字节 .splat。"""
    position_unit=1/1024 if np.max(np.abs(world))<31.998 else 1/512
    q=np.rint(world/position_unit)
    if q.min()<-32768 or q.max()>32767: raise ValueError('坐标超过位置量化范围')
    records['xyz']=q.astype('<i2');records=records[morton_order(records['xyz'])]
    path.parent.mkdir(parents=True,exist_ok=True)
    with path.open('wb') as f:
        f.write(struct.pack('<4sIIIff',b'SHGS',1,len(records),16,position_unit,SCALE_UNIT));records.tofile(f)
    if standard:
        standard.parent.mkdir(parents=True,exist_ok=True)
        with standard.open('wb') as f:
            for batch in np.array_split(records,16):
                out=np.empty(len(batch),dtype=SPLAT);out['xyz']=batch['xyz']*position_unit
                sigma=batch['sigma']*SCALE_UNIT;out['sigma'][:,:2]=sigma;out['sigma'][:,2]=np.maximum(.0015,np.min(sigma,axis=1)*.15)
                n=oct_unpack(batch['oct']);t,b=stable_axes(n);q=rotations(t,b,n)
                out['rgba']=batch['rgba'];out['rotation']=np.clip(np.rint(128+128*q),0,255).astype('u1');out.tofile(f)
    return position_unit


def main():
    """按固定顺序及固定种子生成可重建的静态高斯城市。"""
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('source',type=Path);parser.add_argument('compact',type=Path);parser.add_argument('--splat',type=Path);args=parser.parse_args()
    src=Source(args.source);surfaces,lamps=unpack_scene(src);rng=np.random.Generator(np.random.PCG64(SEED))
    print(f'解析 {len(surfaces)} 个静态网格基元与 {len(lamps)} 个灯位',flush=True)
    area=probe_maps(surfaces,rng);budget=allocate(np.asarray([s.weight.sum(dtype="f8") for s in surfaces]),COUNT,rng.random())
    xyz=np.empty((COUNT,3),dtype='f4');records=np.empty(COUNT,dtype=RECORD);at=0;groups={}
    for s,count in zip(surfaces,budget):
        if not count: continue
        pos,n,sigma,base,uv=samples(s,int(count),src,rng);target=slice(at,at+count)
        xyz[target]=pos;records['oct'][target]=oct_pack(n);records['sigma'][target]=np.maximum(1,np.rint(sigma/SCALE_UNIT)).astype('<u2');records['rgba'][target]=night_color(s,pos,n,base,uv,src,lamps)
        category='河面' if '可编辑水面' in s.path else ('招牌' if s.mat.get('alphaMode')=='MASK' else ('灯芯' if 'KHR_materials_unlit' in s.mat.get('extensions',{}) else '实体'))
        groups[category]=groups.get(category,0)+int(count);at+=count
    assert at==COUNT and np.isfinite(xyz).all()
    unique_centers(surfaces,budget,xyz,records,src,rng,lamps)
    unit_pos=write_models(args.compact,args.splat,xyz,records)
    print(json.dumps({'count':COUNT,'surfaceArea':round(area,2),'triangles':sum(len(s.tri) for s in surfaces),'pointUnit':unit_pos,'groups':groups,'b1Points':int(np.sum((xyz[:,1]<-.34)&(xyz[:,1]>=-3.33))),'b2Points':int(np.sum(xyz[:,1]<-3.33)),'bounds':[xyz.min(axis=0).tolist(),xyz.max(axis=0).tolist()],'sigmaQuantiles':(np.quantile(records['sigma'],[.05,.5,.95])*SCALE_UNIT).tolist()},ensure_ascii=False))


if __name__=='__main__':
    main()
