import { SCREEN_WIDTH } from '../render';

/**
 * 游戏 UI 类
 * 负责绘制分数和重开按钮
 */
export default class GameInfo {
  constructor() {
    const btnW = 90;
    const btnH = 36;
    this.restartBtn = {
      x: SCREEN_WIDTH - btnW - 14,
      y: 14,
      w: btnW,
      h: btnH,
    };
  }

  /** 判断某个触摸点是否落在重开按钮区域内 */
  isRestartPressed(x, y) {
    const btn = this.restartBtn;
    return (
      x >= btn.x &&
      x <= btn.x + btn.w &&
      y >= btn.y &&
      y <= btn.y + btn.h
    );
  }

  /** 每一帧绘制 UI */
  render(ctx, score) {
    // ── 分数 ──
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px Arial';
    ctx.textAlign = 'left';
    ctx.fillText(`🏆 ${score}`, 16, 42);

    // ── 重开按钮 ──
    const btn = this.restartBtn;
    ctx.fillStyle = '#ff6b35';
    ctx.fillRect(btn.x, btn.y, btn.w, btn.h);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(
      '重新开始',
      btn.x + btn.w / 2,
      btn.y + btn.h / 2 + 5
    );
    ctx.textAlign = 'left'; // 恢复默认
  }
}
