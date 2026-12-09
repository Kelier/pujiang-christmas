import {Group,Mesh,Object3D} from 'three';
import {MODEL_LAYER} from './gpu-static-light';

/** 同材质原件已合批，由单独的原模型层供导出使用。将整棵仅供导出的子树移出逐帧遍历。 */
export function modelArchive(roots:Group[]){
  const hiddenOnly=new WeakSet<Object3D>();
  /** 从叶子向上标记，带显示或投影部件的父节点保留在场景中。 */
  function classify(node:Object3D):boolean{
    const children=node.children.map(classify);
    const onlyModel=node instanceof Mesh?node.layers.mask===(1<<MODEL_LAYER):node instanceof Group;
    const hidden=onlyModel&&children.every(Boolean);
    if(hidden)hiddenOnly.add(node);
    return hidden;
  }
  const branches:{parent:Object3D;child:Object3D;index:number}[]=[];
  for(const root of roots){
    classify(root);
    root.traverse(node=>{if(node===root||!node.parent||!hiddenOnly.has(node))return;
      if(node.parent!==root&&hiddenOnly.has(node.parent))return;
      branches.push({parent:node.parent,child:node,index:node.parent.children.indexOf(node)});
    });
  }
  /** 导出时按原顺序挂回，保留命名父节点和所有原始材质。 */
  function restore():void{
    for(const {parent,child,index} of branches){
      parent.add(child);
      parent.children.splice(parent.children.length-1,1);
      parent.children.splice(index,0,child);
    }
  }
  /** 显示用代理保留在原处。被摘下的子树仍由归档持有。 */
  function detach():void{for(const {parent,child} of branches)parent.remove(child);}
  detach();return {restore,detach};
}
