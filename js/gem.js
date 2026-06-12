// 宝石类型对应的图片资源（8 种 icon）
const GEM_IMAGES = [
  'images/icon1.png',
  'images/icon2.png',
  'images/icon3.png',
  'images/icon4.png',
  'images/icon5.png',
  // 'images/icon6.png',
  // 'images/icon7.png',
  // 'images/icon8.png',
];

export const GEM_TYPES = 5;

/**
 * 宝石类
 * 棋盘上的每一个格子对应一个 Gem 实例
 */
export default class Gem {
  constructor(type, row, col, cellSize, offsetX, offsetY) {
    this.type = type;
    this.row = row;
    this.col = col;
    this.cellSize = cellSize;
    this.offsetX = offsetX;
    this.offsetY = offsetY;
    this.selected = false;
    this.isError = false;

    // 动画属性
    this.visualY = null;  // 非 null 时覆盖 y 用于渲染（平滑滑动）
    this.scale = 1;       // 1=正常, 0=消失（消除动画）
    this.dying = false;   // 正在被消除

    this.updatePosition();
    this.img = wx.createImage();
    this.img.src = GEM_IMAGES[type];
  }

  /** 逻辑坐标 → 像素 */
  updatePosition() {
    this.x = this.offsetX + this.col * this.cellSize;
    this.y = this.offsetY + this.row * this.cellSize;
  }

  /** 移动宝石到新的行列位置（逻辑坐标，渲染可被 visualY 覆盖） */
  setPosition(row, col) {
    this.row = row;
    this.col = col;
    this.updatePosition();
  }

  /** 实际渲染用的 Y 坐标 */
  getRenderY() {
    return this.visualY !== null ? this.visualY : this.y;
  }

  /** 绘制宝石 */
  render(ctx) {
    // 完全缩小消失则跳过绘制
    if (this.dying && this.scale <= 0.01) return;

    const renderY = this.getRenderY();
    const padding = 4;
    const imgSize = (this.cellSize - padding * 2) * this.scale;

    // 抖动偏移（交换失败）
    let shakeX = 0;
    if (this.isError) {
      shakeX = Math.sin(Date.now() / 30) * 4;
    }

    ctx.save();

    // 消除时整体透明度随 scale 降低
    if (this.dying) {
      ctx.globalAlpha = this.scale;
    }

    // 以格子中心为锚点绘制，使缩小动画居中
    const cx = this.x + this.cellSize / 2 + shakeX;
    const cy = renderY + this.cellSize / 2;
    ctx.drawImage(
      this.img,
      cx - imgSize / 2,
      cy - imgSize / 2,
      imgSize,
      imgSize
    );

    // 选中高亮
    if (this.selected) {
      ctx.strokeStyle = '#FFD700';
      ctx.lineWidth = 3;
      ctx.strokeRect(this.x + 2, renderY + 2, this.cellSize - 4, this.cellSize - 4);
    }

    // 交换失败红色遮罩 + 边框
    if (this.isError) {
      ctx.fillStyle = 'rgba(255, 0, 0, 0.25)';
      ctx.fillRect(this.x + 2, renderY + 2, this.cellSize - 4, this.cellSize - 4);
      ctx.strokeStyle = '#FF0000';
      ctx.lineWidth = 3;
      ctx.strokeRect(this.x + 2, renderY + 2, this.cellSize - 4, this.cellSize - 4);
    }

    ctx.restore();
  }
}
