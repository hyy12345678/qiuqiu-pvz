// 战斗场景的界面层：战场本身由 3D 视图画，这里只画 HUD、提示条、暂停幕与铲子光标。
import { W, H, TAU } from '../../core/constants.js';
import { clamp } from '../../core/util.js';
import { LEVELS } from '../../core/data/levels.js';
import { isNight, isNether } from '../../core/world.js';
import { ctx } from '../target.js';
import { rr, drawText } from '../paint.js';
import { shovelIcon, pixelText } from '../skin.js';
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
