// 战斗场景的界面层：战场本身由 3D 视图画，这里只画 HUD、提示条、暂停幕与铲子光标。
import { W, H, TAU } from '../../core/constants.js';
import { clamp } from '../../core/util.js';
import { LEVELS } from '../../core/data/levels.js';
import { PLANTS } from '../../core/data/plants.js';
import { isNight, isNether } from '../../core/world.js';
import { addHotspot } from '../../ui/hotspots.js';
import { pointInRect, getUITime } from './common.js';
import { ctx } from '../target.js';
import { rr, drawText } from '../paint.js';
import { shovelIcon, pixelText, panel, ribbon, candyButton } from '../skin.js';
import { drawSeedBank, drawProgressBar, drawTopRightButtons, drawWaveText, drawIntro } from '../hud.js';

export function renderPlay(t, world, ui, musicOn){
  // 爆炸白闪：只压一层，3D 里已有真实的光
  if(world.visual.flash > 0){
    ctx.fillStyle = 'rgba(255,246,220,' + clamp(world.visual.flash * 0.8, 0, 0.28) + ')';
    ctx.fillRect(0, 0, W, H);
  }
  drawSeedBank(t, world, ui);
  drawProgressBar(world);
  drawTopRightButtons(world, ui, musicOn);
  drawText(LEVELS[world.level].name, W - 16, 60, 14, '#fff8e0', 'rgba(0,0,0,0.75)', 4, 'right', '900');
  drawWaveText(t, world);
  drawIntro(t, world);
  // E34：下界的开场提示要点出两条规则——没有天降（继承夜战）与蘑菇不眠（下界的攻略要点）
  if(world.visual.nightHint > 0 && isNight(world)){
    const nether = isNether(world);
    const a = clamp(world.visual.nightHint / 1.4, 0, 1);
    const bw = 540, bh = 46, bx = W / 2 - bw / 2, by = 150;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.shadowColor = nether ? 'rgba(255,110,50,0.6)' : 'rgba(120,140,255,0.6)'; ctx.shadowBlur = 20;
    rr(bx, by, bw, bh, 23);
    const g = ctx.createLinearGradient(0, by, 0, by + bh);
    if(nether){ g.addColorStop(0, 'rgba(130,40,18,0.95)'); g.addColorStop(1, 'rgba(60,14,8,0.95)'); }
    else { g.addColorStop(0, 'rgba(50,60,130,0.95)'); g.addColorStop(1, 'rgba(18,22,60,0.95)'); }
    ctx.fillStyle = g; ctx.fill();
    ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0;
    ctx.strokeStyle = nether ? '#ffb090' : '#b8c8ff'; ctx.lineWidth = 2; ctx.stroke();
    if(nether){
      // 一小块岩浆代替月亮图标
      ctx.fillStyle = '#ffd040';
      ctx.fillRect(bx + 22, by + bh / 2 - 9, 18, 18);
      ctx.fillStyle = '#ff7a20';
      ctx.fillRect(bx + 26, by + bh / 2 - 5, 10, 10);
      drawText('下界 · 天上不掉矿石，但蘑菇不用打盹！', bx + bw / 2 + 14, by + bh / 2 + 1, 18, '#fff4e8', '#401008', 4, 'center', '900');
    } else {
      ctx.fillStyle = '#fff4c8';
      ctx.beginPath(); ctx.arc(bx + 28, by + bh / 2, 11, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(40,50,110,1)';
      ctx.beginPath(); ctx.arc(bx + 33, by + bh / 2 - 4, 10, 0, TAU); ctx.fill();
      drawText('夜战 · 天上不会掉太阳，快种向日葵！', bx + bw / 2 + 14, by + bh / 2 + 1, 18, '#f0f4ff', '#141a40', 4, 'center', '900');
    }
    ctx.restore();
  }
  // E36：附魔模态。视觉语言与战前热身同构：黑板 + 2×2 糖果按钮，孩子不用学第二个界面。
  // 开着时战斗暂停（敌人不会趁你答题偷家），反馈闪屏后自动恢复并起冷却。
  if(world.enchant){
    const e = world.enchant, q = e.question;
    const pw = 560, ph = 350, px = W / 2 - pw / 2, py = H / 2 - ph / 2 + 6;
    panel(px, py, pw, ph, {});
    // E37：plant 为空是答题方块题——同一块黑板，两套文案
    if(e.plant){
      ribbon(W / 2, py + 4, 220, 40, '附 魔 台', { color: 'purple', size: 21 });
      drawText(PLANTS[e.plant.type].name + '：答对这题，火力翻倍 30 秒！', W / 2, py + 52, 15, '#e8d8f8', null, 0, 'center', '800');
    } else {
      ribbon(W / 2, py + 4, 220, 40, '答题方块', { color: 'orange', size: 21 });
      drawText('答对这题，立刻 +100 阳光！（答错机会就没了）', W / 2, py + 52, 15, '#ffe8c8', null, 0, 'center', '800');
    }
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(W / 2, py + 140, 210, 42, 0, 0, TAU); ctx.fill();
    ctx.restore();
    const pop = e.feedback > 0 ? 1 + Math.sin(Math.min(1, (0.9 - e.feedback) / 0.25) * Math.PI) * 0.12 : 1;
    ctx.save();
    ctx.translate(W / 2, py + 140); ctx.scale(pop, pop);
    drawText(q.text, 0, 0, 50, '#ffffff', '#2a0c58', 9, 'center', '900');
    ctx.restore();
    const bw = 230, bh = 56, bx0 = W / 2 - bw - 11, bx1 = W / 2 + 11, by0 = py + 196, by1 = py + 268;
    const ANSWER_COLORS = ['green', 'blue', 'orange', 'purple'];
    for(let i = 0; i < 4; i++){
      const bx = (i % 2 === 0) ? bx0 : bx1, by = (i < 2) ? by0 : by1;
      if(e.feedback > 0){
        // 反馈期按钮不可再点
      } else {
        addHotspot(ui, bx, by, bw, bh, 'ench' + i, { type: 'enchantAnswer', value: q.options[i] });
      }
      const hover = e.feedback <= 0 && pointInRect(ui, bx, by, bw, bh);
      candyButton(bx, by, bw, bh, String(q.options[i]), { hover, color: ANSWER_COLORS[i], size: 27, r: 16, t: getUITime() });
    }
    if(e.feedback > 0){
      ctx.fillStyle = e.correct ? 'rgba(80,200,60,0.22)' : 'rgba(220,40,30,0.25)';
      ctx.fillRect(px, py, pw, ph);
      const goodText = e.correct ? (e.plant ? '附魔成功！' : '+100 阳光！') : (e.plant ? '答错了，阳光不退哦' : '答错了，方块碎掉了');
      drawText(goodText, W / 2, py + ph - 28, 20,
        e.correct ? '#c8ffc0' : '#ffd0c0', 'rgba(0,0,0,0.6)', 4, 'center', '900');
    }
    return;   // 附魔期间只画 HUD 与模态：暂停幕、铲子光标都不必叠上来
  }
  if(ui.shovel && ui.mouse.x >= 0){
    ctx.save();
    ctx.globalAlpha = 0.95;
    shovelIcon(ui.mouse.x + 6, ui.mouse.y - 14, 1.15);
    ctx.restore();
  }
  if(world.paused){
    ctx.fillStyle = 'rgba(6,12,16,0.6)';
    ctx.fillRect(0, 0, W, H);
    pixelText('已暂停', W / 2, H / 2 - 20, 16, 4, { face: ['#ffffff', '#d0d0d0'], edge: '#111111', side: '#3a3a3a', depth: 3 });
    drawText('点击「继续」或按 P 键继续游戏', W / 2, H / 2 + 38, 18, '#e0f0e4', 'rgba(0,0,0,0.6)', 4, 'center', '800');
  }
}
