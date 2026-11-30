// 选卡场景：卡槽、植物图鉴、僵尸预告与开始按钮，压在 3D 菜单场景之上。
import { W, H, TAU } from '../../core/constants.js';
import { PLANTS, PLANT_ORDER } from '../../core/data/plants.js';
import { LEVELS } from '../../core/data/levels.js';
import { ZTYPES } from '../../core/data/zombies.js';
import { addHotspot } from '../../ui/hotspots.js';
import { hotRect, drawButton } from './common.js';
import { ctx } from '../target.js';
import { rr, drawText } from '../paint.js';
import { panel, dimmer, ribbon, portrait, sunIcon, gem } from '../skin.js';
import { getIcon } from '../icons.js';

const TIPS = {
  normal: '最基础的敌人',
  cone: '头顶路障，比较耐打',
  bucket: '铁桶护头，非常耐打',
  vault: '跑得快，会跳过第一株植物',
  newspaper: '报纸被打掉会暴怒加速',
  screen: '弹道伤害只剩 1/4，炸弹破门',
  archer: '停在远处放箭，坚果墙挡箭',
  bomber: '靠近植物会自爆，提前打爆它',
  blinker: '闪现前进还会换行，寒冰拖住它',
  flag: '总攻的领头人',
};

export function renderSelect(t, world, ui){
  const lv = LEVELS[world.level];
  dimmer(W, H, 0.5);
  panel(28, 64, W - 56, H - 84, { tone: lv.night ? 'night' : 'jade' });
  ribbon(W / 2, 64, 300, 42, '选 择 你 的 植 物', { color: 'green', size: 23 });
  drawText(lv.name + '　·　可携带 ' + lv.slots + ' 种植物' + (lv.nether ? '　·　下界：开局 +100 阳光，蘑菇不眠' : lv.night ? '　·　夜战：开局 +100 阳光' : ''), W / 2, 100, 15, '#f4ecd0', 'rgba(0,0,0,0.5)', 3, 'center', '800');

  // ---- 卡槽 ----
  const slotW = 72, slotH = 100;
  const sx0 = W / 2 - (lv.slots * (slotW + 10)) / 2 + 5;
  for(let i = 0; i < lv.slots; i++){
    const x = sx0 + i * (slotW + 10), y = 118;
    const s = world.slots[i];
    ctx.save();
    rr(x, y, slotW, slotH, 12);
    const g = ctx.createLinearGradient(0, y, 0, y + slotH);
    g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = s ? 'rgba(255,224,138,0.9)' : 'rgba(255,240,200,0.25)'; ctx.lineWidth = s ? 2.5 : 1.5; ctx.stroke();
    if(s){
      addHotspot(ui, x, y, slotW, slotH, 'slot' + i, { type: 'slot', index: i });
      const glow = ctx.createRadialGradient(x + slotW / 2, y + slotH * 0.55, 4, x + slotW / 2, y + slotH * 0.55, 46);
      glow.addColorStop(0, 'rgba(255,240,170,0.35)'); glow.addColorStop(1, 'rgba(255,240,170,0)');
      ctx.fillStyle = glow; ctx.fillRect(x, y, slotW, slotH);
      portrait(getIcon('plant', s.type), PLANTS[s.type].name, x + 4, y + 16, slotW - 8, slotH - 34, { bottom: true });
      drawText(PLANTS[s.type].name, x + slotW / 2, y + 11, 11, '#fff8e0', 'rgba(0,0,0,0.6)', 3, 'center', '800');
      sunIcon(x + 18, y + slotH - 10, 0.32, t);
      drawText(String(PLANTS[s.type].cost), x + slotW / 2 + 8, y + slotH - 10, 12, '#ffe58a', 'rgba(0,0,0,0.6)', 3, 'center', '900');
    } else {
      drawText(String(i + 1), x + slotW / 2, y + slotH / 2, 24, 'rgba(255,240,200,0.22)', null, 0, 'center', '900');
    }
    ctx.restore();
  }

  // ---- 植物图鉴：5 列，每行居中 ----
  drawText('植物图鉴 · 点击加入队伍', 60, 242, 14, '#ffe58a', 'rgba(0,0,0,0.5)', 3, 'left', '800');
  const cw = 104, ch = 78, GAP_X = 8, COLS = 5, GRID_X = 60;
  const gridW = COLS * cw + (COLS - 1) * GAP_X;
  let hovered = null;
  for(let i = 0; i < PLANT_ORDER.length; i++){
    const type = PLANT_ORDER[i];
    const def = PLANTS[type];
    const row = Math.floor(i / COLS);
    const inRow = Math.min(COLS, PLANT_ORDER.length - row * COLS);
    const rowW = inRow * cw + (inRow - 1) * GAP_X;
    const x = GRID_X + (gridW - rowW) / 2 + (i % COLS) * (cw + GAP_X), y = 254 + row * (ch + 6);
    const inTeam = world.slots.some(s => s.type === type);
    const hover = hotRect(ui, x, y, cw, ch, 'pick' + type, { type: 'plantPick', plant: type });
    if(hover) hovered = type;
    ctx.save();
    if(hover) ctx.translate(0, -3);
    ctx.shadowColor = inTeam ? 'rgba(140,255,90,0.6)' : hover ? 'rgba(255,220,120,0.55)' : 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = inTeam || hover ? 16 : 8; ctx.shadowOffsetY = 3;
    rr(x, y, cw, ch, 12);
    const bg = ctx.createLinearGradient(0, y, 0, y + ch);
    if(inTeam){ bg.addColorStop(0, '#3f8a34'); bg.addColorStop(1, '#1f5a1c'); }
    else { bg.addColorStop(0, hover ? '#3a6a62' : '#2c5450'); bg.addColorStop(1, '#14302e'); }
    ctx.fillStyle = bg; ctx.fill();
    ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = inTeam ? '#b8ff7a' : hover ? '#ffe08a' : 'rgba(255,230,170,0.45)'; ctx.lineWidth = inTeam || hover ? 2.5 : 1.5; ctx.stroke();
    // 舞台光：肖像背后的一团暖光
    const sg = ctx.createRadialGradient(x + cw / 2, y + ch * 0.62, 2, x + cw / 2, y + ch * 0.62, 40);
    sg.addColorStop(0, 'rgba(255,246,200,0.38)'); sg.addColorStop(1, 'rgba(255,246,200,0)');
    ctx.fillStyle = sg; ctx.fillRect(x, y, cw, ch);
    portrait(getIcon('plant', type), def.name, x + cw / 2 - 26, y + 14, 52, 58, { bottom: true });
    drawText(def.name, x + cw / 2, y + 11, 12, '#fff8e0', 'rgba(0,0,0,0.65)', 3, 'center', '900');
    // 价格徽章
    rr(x + 4, y + ch - 20, 46, 16, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
    sunIcon(x + 13, y + ch - 12, 0.26, t);
    drawText(String(def.cost), x + 34, y + ch - 12, 11.5, '#ffe58a', null, 0, 'center', '900');
    if(inTeam){
      ctx.beginPath(); ctx.arc(x + cw - 14, y + 14, 10, 0, TAU);
      ctx.fillStyle = '#5ad62a'; ctx.fill();
      ctx.strokeStyle = '#0f3a06'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x + cw - 19, y + 14); ctx.lineTo(x + cw - 15.5, y + 18); ctx.lineTo(x + cw - 9, y + 10); ctx.stroke();
    }
    if(def.life){
      rr(x + cw - 34, y + ch - 20, 30, 16, 8);
      ctx.fillStyle = 'rgba(40,120,220,0.85)'; ctx.fill();
      drawText(def.life + 's', x + cw - 19, y + ch - 12, 10.5, '#ffffff', null, 0, 'center', '900');
    }
    ctx.restore();
  }
  // 悬停说明
  if(hovered){
    const d = PLANTS[hovered];
    rr(60, 510, gridW, 30, 10);
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
    drawText(d.name + '：' + d.desc + '　冷却 ' + d.cool + ' 秒', 60 + gridW / 2, 525, 13.5, '#fff4d0', null, 0, 'center', '700');
  }

  // ---- 本关僵尸 ----
  const zx = 640, zy = 254;
  drawText('本关出没的僵尸', zx + 165, zy - 12, 14, '#ffe58a', 'rgba(0,0,0,0.5)', 3, 'center', '800');
  ctx.save();
  rr(zx, zy, 330, 248, 14);
  ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,230,170,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.restore();
  const types = lv.types.map(tp => tp[0]).concat(['flag']);
  // E31：条目多起来后排不下 58px 行距——按行数算肖像高度与行距（E32 从两档开关升级）：
  // 8 种回到原版观感，9 种 45px，11 种 37px；248 的面板 12 种（6 行）是这套排版的极限。
  const rows = Math.ceil(types.length / 2);
  const ph = Math.max(32, Math.min(54, Math.floor((248 - 10) / rows) - 2));
  const pitch = rows > 1 ? (238 - ph) / (rows - 1) : 0;
  const pw2 = Math.round(ph * 46 / 54);
  for(let k = 0; k < types.length; k++){
    const col = k % 2, row = Math.floor(k / 2);
    const x = zx + 12 + col * 160, y = zy + 10 + row * pitch;
    portrait(getIcon('head', types[k]), ZTYPES[types[k]].name, x, y, pw2, ph, { color: '#7f9a6c' });
    const tx = x + Math.round(pw2) + 6;
    drawText(ZTYPES[types[k]].name, tx, y + ph * 0.33, ph < 50 ? 12 : 13, '#fff8e0', null, 0, 'left', '900');
    drawText(TIPS[types[k]] || '', tx, y + ph * 0.7, ph < 50 ? 9.5 : 10.5, '#c8dcc0', null, 0, 'left', '700');
  }
  if(types.length < 8){
    const tip = lv.night ? '夜战：天上不掉太阳，靠向日葵与阳光菇' : '白天蘑菇会打盹，用咖啡豆唤醒它';
    drawText(tip, zx + 165, zy + 232, 11.5, '#ffe58a', null, 0, 'center', '700');
  }
  gem(zx + 8, zy + 8, 3.5); gem(zx + 322, zy + 8, 3.5);

  drawButton(ui, 56, 20, 128, 40, '返回', 'back', { type: 'nav', state: 'menu' }, { size: 17, color: 'blue' });
  // E38：合成台入口。配方状态画在按钮徽章上（已合成显示 +50）
  const c = world.craft;
  drawButton(ui, 196, 20, 150, 40, c && c.solved ? '合成台 ✓' : '合成台', 'craft',
    { type: 'craftToggle' }, { size: 16, color: c && c.solved ? 'green' : 'orange' });
  drawButton(ui, W - 286, H - 88, 198, 52, world.slots.length ? '开 始 战 斗' : '请先选择植物', 'go',
    { type: 'startQuiz' }, { disabled: !world.slots.length, size: 20, color: 'orange' });

  // ---- E38：合成台模态 ----
  if(ui.craftOpen && world.craft){
    const c = world.craft;
    dimmer(W, H, 0.55);
    const pw = 520, ph = 330, px = W / 2 - pw / 2, py = H / 2 - ph / 2;
    panel(px, py, pw, ph, {});
    ribbon(W / 2, py + 4, 220, 40, '合 成 台', { color: c.solved ? 'green' : 'orange', size: 21 });
    drawText(c.solved ? '已合成！本局开局 +50 阳光' : '把数字方块凑成目标数，本局开局 +50 阳光（每关一次）',
      W / 2, py + 50, 14, c.solved ? '#d0ffc0' : '#ffe8c8', null, 0, 'center', '800');
    // 目标数大字
    drawText('目标', px + 92, py + 108, 15, '#fff0c0', null, 0, 'center', '900');
    drawText(String(c.target), px + 92, py + 152, 44, '#ffffff', '#5a3a08', 6, 'center', '900');
    // 六个数字块（2 行 × 3）
    for(let i = 0; i < c.blocks.length; i++){
      const bx = px + 170 + (i % 3) * 118, by = py + 82 + Math.floor(i / 3) * 78;
      const picked = c.picked.includes(i);
      if(!c.solved) addHotspot(ui, bx, by, 96, 62, 'craftB' + i, { type: 'craftBlock', index: i });
      drawButton(ui, bx, by, 96, 62, String(c.blocks[i]), 'craftB' + i,
        c.solved ? null : { type: 'craftBlock', index: i },
        { size: 26, color: picked ? 'green' : 'purple', disabled: c.solved });
    }
    // 合成格：当前已选与总和
    const sum = c.picked.reduce((a, i) => a + c.blocks[i], 0);
    const now = c.picked.map(i => c.blocks[i]).join(' + ') || '…';
    drawText('合成格（最多 4 个，再点取回）', px + pw / 2 + 60, py + 252, 12.5, '#c8dcc0', null, 0, 'center', '700');
    drawText(now + ' = ' + sum, px + pw / 2 + 60, py + 282, 20,
      c.solved ? '#b8ff7a' : (sum === c.target ? '#ffd060' : '#fff0d0'), 'rgba(0,0,0,0.6)', 4, 'center', '900');
    if(sum === c.target && !c.solved) drawText('正好！', px + pw - 70, py + 282, 15, '#ffe58a', null, 0, 'center', '900');
    drawButton(ui, px + pw - 130, py + ph - 56, 110, 42, '关闭', 'craftClose', { type: 'craftToggle' }, { size: 16, color: 'blue' });
  }
}
