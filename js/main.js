import './render'; // 初始化 Canvas
import BackGround from './runtime/background';
import GameInfo from './runtime/gameinfo';
import Gem, { GEM_TYPES } from './gem';

const ctx = canvas.getContext('2d');

// ── 棋盘配置 ──────────────────────────────────
const GRID_ROWS = 8;
const GRID_COLS = 8;

// 根据屏幕宽度动态计算
const CELL_SIZE = Math.floor(
  (canvas.width * 0.92) / GRID_COLS
);
const GRID_OFFSET_X = (canvas.width - GRID_COLS * CELL_SIZE) / 2;
const GRID_OFFSET_Y = 72; // 顶部留白放分数

// 动画阶段
const PHASE = { IDLE: 0, ELIMINATING: 1, GRAVITY: 2, FILLING: 3 };

/**
 * 消消乐游戏主类
 */
export default class Main {
  aniId = 0;
  bg = new BackGround();
  gameInfo = new GameInfo();

  constructor() {
    this.grid = [];
    this.gems = [];
    this.selectedGem = null;
    this.score = 0;
    this.isProcessing = false;

    // 动画状态
    this.phase = PHASE.IDLE;
    this.animGems = [];    // 当前正在做动画的 gem 列表
    this.errorFrames = 0;  // 交换失败效果剩余帧数
    this.errorSwap = null; // { r1, c1, r2, c2 } 失败时待换回的坐标

    this.initGrid();
    this.initEvents();
    this.start();
  }

  // ── 棋盘初始化 ──────────────────────────────

  /** 随机填充棋盘，保证无初始三消 */
  initGrid() {
    for (let row = 0; row < GRID_ROWS; row++) {
      this.grid[row] = [];
      this.gems[row] = [];
      for (let col = 0; col < GRID_COLS; col++) {
        let type;
        do {
          type = Math.floor(Math.random() * GEM_TYPES);
        } while (this.wouldMatch(row, col, type));
        this.grid[row][col] = type;
        this.gems[row][col] = new Gem(
          type, row, col, CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y
        );
      }
    }
  }

  /**
   * 检测在 (row, col) 放置 type 是否会立刻形成 3 连
   * 只检查左侧 2 个和上方 2 个（因为填充顺序是左上→右下）
   */
  wouldMatch(row, col, type) {
    // 水平：左侧两个是否为同类型
    if (
      col >= 2 &&
      this.grid[row][col - 1] === type &&
      this.grid[row][col - 2] === type
    ) {
      return true;
    }
    // 垂直：上方两个是否为同类型
    if (
      row >= 2 &&
      this.grid[row - 1][col] === type &&
      this.grid[row - 2][col] === type
    ) {
      return true;
    }
    return false;
  }

  resetGrid() {
    this.grid = [];
    this.gems = [];
    this.selectedGem = null;
    this.score = 0;
    this.isProcessing = false;
    this.initGrid();
  }

  // ── 触摸事件 ────────────────────────────────

  initEvents() {
    wx.onTouchStart((e) => {
      const { clientX, clientY } = e.touches[0];

      // 先检测重开按钮
      if (this.gameInfo.isRestartPressed(clientX, clientY)) {
        this.restart();
        return;
      }

      if (this.isProcessing) return;

      // 计算点击的格子
      const col = Math.floor((clientX - GRID_OFFSET_X) / CELL_SIZE);
      const row = Math.floor((clientY - GRID_OFFSET_Y) / CELL_SIZE);

      // 点击棋盘外 → 取消选中
      if (row < 0 || row >= GRID_ROWS || col < 0 || col >= GRID_COLS) {
        this.deselectGem();
        return;
      }

      this.onGemTap(row, col);
    });
  }

  // ── 宝石选择与交换 ──────────────────────────

  onGemTap(row, col) {
    if (!this.selectedGem) {
      // 第一次选中
      this.selectGem(row, col);
    } else if (
      this.selectedGem.row === row &&
      this.selectedGem.col === col
    ) {
      // 再次点击同一个 → 取消选中
      this.deselectGem();
    } else if (this.isAdjacent(this.selectedGem, { row, col })) {
      // 点击相邻宝石 → 尝试交换（先保存坐标，deselectGem 会清空 selectedGem）
      const { row: r1, col: c1 } = this.selectedGem;
      this.deselectGem();
      this.trySwap(r1, c1, row, col);
    } else {
      // 点击不相邻宝石 → 切换选中
      this.deselectGem();
      this.selectGem(row, col);
    }
  }

  selectGem(row, col) {
    this.selectedGem = { row, col };
    this.gems[row][col].selected = true;
  }

  deselectGem() {
    if (this.selectedGem) {
      const gem = this.gems[this.selectedGem.row]?.[this.selectedGem.col];
      if (gem) gem.selected = false;
      this.selectedGem = null;
    }
  }

  isAdjacent(a, b) {
    return Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;
  }

  // ── 交换逻辑 ────────────────────────────────

  trySwap(r1, c1, r2, c2) {
    this.isProcessing = true;

    // 执行交换
    this.swapGems(r1, c1, r2, c2);

    // 检查是否产生消除
    const matches = this.findMatches();

    if (matches.length > 0) {
      // 有效交换 → 启动消除动画
      this.startElimination(matches);
    } else {
      // 无效交换 → 显示失败效果后换回来（逐帧计时）
      const gem1 = this.gems[r1][c1];
      const gem2 = this.gems[r2][c2];
      if (gem1) gem1.isError = true;
      if (gem2) gem2.isError = true;
      this.errorFrames = 24; // ~400ms @60fps
      this.errorSwap = { r1, c1, r2, c2 };
    }
  }

  /** 交换两个宝石（数据 + 实例 + 坐标） */
  swapGems(r1, c1, r2, c2) {
    // 交换 grid 数据
    const tmpType = this.grid[r1][c1];
    this.grid[r1][c1] = this.grid[r2][c2];
    this.grid[r2][c2] = tmpType;

    // 交换 Gem 实例
    const tmpGem = this.gems[r1][c1];
    this.gems[r1][c1] = this.gems[r2][c2];
    this.gems[r2][c2] = tmpGem;

    // 更新坐标
    this.gems[r1][c1].setPosition(r1, c1);
    this.gems[r2][c2].setPosition(r2, c2);
  }

  // ── 三消检测 ────────────────────────────────

  /** 扫描整个棋盘，返回所有被匹配的格子坐标数组 */
  findMatches() {
    const matched = new Set(); // 用字符串 "row,col" 去重

    // 水平方向扫描
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS - 2; col++) {
        const type = this.grid[row][col];
        if (type === -1) continue;
        if (
          this.grid[row][col + 1] === type &&
          this.grid[row][col + 2] === type
        ) {
          // 找到至少3连，向右扩展
          let end = col + 2;
          while (
            end + 1 < GRID_COLS &&
            this.grid[row][end + 1] === type
          ) {
            end++;
          }
          for (let c = col; c <= end; c++) {
            matched.add(`${row},${c}`);
          }
        }
      }
    }

    // 垂直方向扫描
    for (let col = 0; col < GRID_COLS; col++) {
      for (let row = 0; row < GRID_ROWS - 2; row++) {
        const type = this.grid[row][col];
        if (type === -1) continue;
        if (
          this.grid[row + 1][col] === type &&
          this.grid[row + 2][col] === type
        ) {
          let end = row + 2;
          while (
            end + 1 < GRID_ROWS &&
            this.grid[end + 1][col] === type
          ) {
            end++;
          }
          for (let r = row; r <= end; r++) {
            matched.add(`${r},${col}`);
          }
        }
      }
    }

    return [...matched].map((s) => {
      const [r, c] = s.split(',').map(Number);
      return { row: r, col: c };
    });
  }

  // ═══════════════════════════════════════════════
  // 逐帧动画系统（消除 → 重力下落 → 填充 → 连锁检测）
  // ═══════════════════════════════════════════════

  /** 启动消除动画 */
  startElimination(matches) {
    this.phase = PHASE.ELIMINATING;
    this.score += matches.length * 10;
    this.animGems = [];

    for (const { row, col } of matches) {
      const gem = this.gems[row]?.[col];
      if (gem) {
        gem.dying = true;
        gem.scale = 1;
        this.animGems.push({ gem, row, col });
      }
    }
  }

  /** 每帧推进消除动画 */
  updateElimination() {
    let allDone = true;
    for (const item of this.animGems) {
      item.gem.scale -= 0.07;
      if (item.gem.scale > 0.01) allDone = false;
    }

    if (!allDone) return;

    // 消除完成 → 从格子中移除
    for (const { row, col } of this.animGems) {
      this.grid[row][col] = -1;
      this.gems[row][col] = null;
    }
    this.animGems = [];
    this.startGravity();
  }

  /** 计算重力移动目标，设置 visualY 偏移准备滑落动画 */
  startGravity() {
    this.phase = PHASE.GRAVITY;
    this.animGems = [];

    for (let c = 0; c < GRID_COLS; c++) {
      let writeRow = GRID_ROWS - 1;
      for (let r = GRID_ROWS - 1; r >= 0; r--) {
        if (this.grid[r][c] === -1) continue;
        if (r !== writeRow) {
          const gem = this.gems[r][c];
          gem.visualY = gem.y; // 记录旧渲染位置
          // 逻辑移动
          this.grid[writeRow][c] = this.grid[r][c];
          this.gems[writeRow][c] = gem;
          gem.setPosition(writeRow, c);
          this.grid[r][c] = -1;
          this.gems[r][c] = null;
          this.animGems.push(gem);
        }
        writeRow--;
      }
    }

    // 无宝石需要下落 → 直接填充
    if (this.animGems.length === 0) {
      this.startFilling();
    }
  }

  /** 每帧推进重力滑落 */
  updateGravity() {
    let allDone = true;
    for (const gem of this.animGems) {
      if (gem.visualY === null) continue; // 已到位，跳过
      gem.visualY += (gem.y - gem.visualY) * 0.32;
      if (Math.abs(gem.visualY - gem.y) > 0.5) {
        allDone = false;
      } else {
        gem.visualY = null;
      }
    }

    if (allDone) {
      this.animGems = [];
      this.startFilling();
    }
  }

  /** 创建新宝石填充空位（避免产生即时的三消匹配） */
  startFilling() {
    this.phase = PHASE.FILLING;
    this.animGems = [];

    for (let c = 0; c < GRID_COLS; c++) {
      for (let r = 0; r < GRID_ROWS; r++) {
        if (this.grid[r][c] === -1) {
          let type;
          do {
            type = Math.floor(Math.random() * GEM_TYPES);
          } while (this.wouldMatch(r, c, type));
          this.grid[r][c] = type;
          const gem = new Gem(type, r, c, CELL_SIZE, GRID_OFFSET_X, GRID_OFFSET_Y);
          this.gems[r][c] = gem;
          gem.visualY = GRID_OFFSET_Y - CELL_SIZE * (r + 1);
          this.animGems.push(gem);
        }
      }
    }

    if (this.animGems.length === 0) {
      this.checkChains();
    }
  }

  /** 每帧推进填充下落 */
  updateFilling() {
    let allDone = true;
    for (const gem of this.animGems) {
      if (gem.visualY === null) continue; // 已到位，跳过
      gem.visualY += (gem.y - gem.visualY) * 0.22;
      if (Math.abs(gem.visualY - gem.y) > 0.5) {
        allDone = false;
      } else {
        gem.visualY = null;
      }
    }

    if (allDone) {
      this.animGems = [];
      this.checkChains();
    }
  }

  /** 检测连锁，有则回到消除阶段，无则结束 */
  checkChains() {
    const matches = this.findMatches();
    if (matches.length > 0) {
      this.startElimination(matches);
    } else {
      this.phase = PHASE.IDLE;
      this.isProcessing = false;
    }
  }

  // ── 游戏循环 ────────────────────────────────

  restart() {
    // 清除所有动画状态
    this.phase = PHASE.IDLE;
    this.animGems = [];
    this.errorFrames = 0;
    this.errorSwap = null;
    this.isProcessing = false;
    this.resetGrid();
  }

  start() {
    this.aniId = requestAnimationFrame(this.loop.bind(this));
  }

  /** 每帧推进动画 */
  update() {
    // 交换失败计时（独立于消除动画流水线）
    if (this.errorFrames > 0) {
      this.errorFrames--;
      if (this.errorFrames <= 0 && this.errorSwap) {
        const { r1, c1, r2, c2 } = this.errorSwap;
        this.swapGems(r1, c1, r2, c2);
        const gem1 = this.gems[r1]?.[c1];
        const gem2 = this.gems[r2]?.[c2];
        if (gem1) gem1.isError = false;
        if (gem2) gem2.isError = false;
        this.errorSwap = null;
        this.isProcessing = false;
      }
    }

    // 消除流水线动画
    if (this.phase === PHASE.ELIMINATING) {
      this.updateElimination();
    } else if (this.phase === PHASE.GRAVITY) {
      this.updateGravity();
    } else if (this.phase === PHASE.FILLING) {
      this.updateFilling();
    }
  }

  render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 背景
    this.bg.render(ctx);

    // 棋盘半透明背景
    this.drawBoardBg(ctx);

    // 裁剪区域：宝石只在棋盘范围内可见（下落/填充动画不溢出）
    ctx.save();
    ctx.beginPath();
    ctx.rect(
      GRID_OFFSET_X - 2,
      GRID_OFFSET_Y - 2,
      GRID_COLS * CELL_SIZE + 4,
      GRID_ROWS * CELL_SIZE + 4
    );
    ctx.clip();

    // 所有宝石
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const gem = this.gems[row]?.[col];
        if (gem) {
          gem.render(ctx);
        }
      }
    }

    ctx.restore();

    // 棋盘网格线
    this.drawGridLines(ctx);

    // UI（分数 + 重开按钮）
    this.gameInfo.render(ctx, this.score);
  }

  drawBoardBg(ctx) {
    const padding = 6;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(
      GRID_OFFSET_X - padding,
      GRID_OFFSET_Y - padding,
      GRID_COLS * CELL_SIZE + padding * 2,
      GRID_ROWS * CELL_SIZE + padding * 2
    );
  }

  drawGridLines(ctx) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1;

    // 竖线
    for (let col = 0; col <= GRID_COLS; col++) {
      const x = GRID_OFFSET_X + col * CELL_SIZE;
      ctx.beginPath();
      ctx.moveTo(x, GRID_OFFSET_Y);
      ctx.lineTo(x, GRID_OFFSET_Y + GRID_ROWS * CELL_SIZE);
      ctx.stroke();
    }

    // 横线
    for (let row = 0; row <= GRID_ROWS; row++) {
      const y = GRID_OFFSET_Y + row * CELL_SIZE;
      ctx.beginPath();
      ctx.moveTo(GRID_OFFSET_X, y);
      ctx.lineTo(GRID_OFFSET_X + GRID_COLS * CELL_SIZE, y);
      ctx.stroke();
    }
  }

  loop() {
    this.update();
    this.render();
    this.aniId = requestAnimationFrame(this.loop.bind(this));
  }
}
