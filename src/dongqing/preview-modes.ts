export const PREVIEW_MODES = [
  {key:'natural',label:'圣诞原景',description:'原有材质、天气与城市灯光'},
  {key:'clay',label:'石膏白模',description:'柔光下的建筑体量与构件'},
  {key:'depth',label:'线性深度',description:'相机距离，近亮远暗'},
  {key:'splat',label:'高斯泼溅',description:'1,310,720 个三维高斯点，支持旋转及下载'},
  {key:'pixel',label:'像素夜景',description:'低分辨率、限定色板与有序抖动'},
  {key:'blueprint',label:'建筑蓝图',description:'深蓝底上的轮廓与结构折线'},
] as const;

export type PreviewMode = typeof PREVIEW_MODES[number]['key'];

/** 未识别的老链接和常规入口使用原景。 */
export function readPreviewMode(value:unknown):PreviewMode {
  return PREVIEW_MODES.find(mode=>mode.key===value)?.key??'natural';
}
