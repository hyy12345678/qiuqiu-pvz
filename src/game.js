import { startQuiz, answerQuiz, updateQuiz, toggleUnlockAll, answerEnchant, updateEnchant } from './core/world.js';
import { pickSlot, toggleShovel, pressCell, collectSun, collectQBlock, chooseLevel, togglePause, removeSlot, pickTeamPlant, toggleCraftBlock } from './core/actions.js';
import { updatePlay } from './core/sim.js';
import { clearSelection, logicalPicker } from './ui/state.js';
import { hitHotspot } from './ui/hotspots.js';

// picker：屏幕点 → 阳光 / 格子。3D 透视下草坪在屏幕上不再是规整网格，由渲染层按镜头反投影；
// 不注入时退回逻辑网格（测试与无 WebGL 环境），行为与重构前一致。
export function createGame({ world, ui, frameState, audio, render, now, requestFrame, beforeFrame, picker = logicalPicker }){
  function dispatch(action){
    switch(action.type){
      case 'nav': world.state = action.state; audio.click(); return;
      case 'level': chooseLevel(world, ui, action.index); return;
      case 'unlockAll': toggleUnlockAll(world); return;
      case 'pickSlot': pickSlot(world, ui, action.index); return;
      case 'shovel': toggleShovel(world, ui); return;
      case 'slot': removeSlot(world, ui, action.index); return;
      case 'plantPick': pickTeamPlant(world, ui, action.plant); return;
      case 'craftToggle':
        // E38：开合合成台模态——纯界面态存 ui；关掉时顺手清合成格（配方重看一遍）
        ui.craftOpen = !ui.craftOpen;
        if(!ui.craftOpen && world.craft && !world.craft.solved) world.craft.picked.length = 0;
        audio.click();
        return;
      case 'craftBlock': toggleCraftBlock(world, ui, action.index); return;
      case 'startQuiz':
        if(world.slots.length) startQuiz(world); else audio.error();
        return;
      case 'answer': answerQuiz(world, action.value); return;
      case 'enchantAnswer': answerEnchant(world, action.value); return;
      case 'pause': togglePause(world); return;
      case 'music':
        if(action.ensure) audio.ensure();
        audio.musicOn = !audio.musicOn;
        audio.click();
        return;
    }
  }

  function handlePress(p){
    audio.ensure(); audio.resume();
    ui.mouse = p;
    const h = hitHotspot(ui, p);
    if(h){ dispatch(h.action); return; }
    if(world.state !== 'play' || world.paused) return;
    const sp = picker.sunAt(p);
    if(sp && collectSun(world, sp.x, sp.y).ok) return;
    const bp = picker.blockAt && picker.blockAt(p);                   // E37：答题方块；旧拾取器没有这一项时跳过
    if(bp && collectQBlock(world, bp.x, bp.y).ok) return;
    const cell = picker.cellAt(p);
    if(cell) pressCell(world, ui, cell.row, cell.col);
  }

  function handleKey(key){
    if(world.state==='play'){
      if(key >= '1' && key <= '8'){
        const i = parseInt(key)-1;
        if(i < world.slots.length && !world.paused) pickSlot(world, ui, i);
      } else if(key==='Escape'){ clearSelection(ui); }
      else if(key==='p' || key==='P'){ togglePause(world); }
      else if(key==='m' || key==='M'){ audio.musicOn = !audio.musicOn; }
    }
  }

  let last;
  function frame(timestamp){
    try {
      // E26：背板检查必须在绘制之前、且独立于模拟是否异常——换屏后画面发糊不是游戏逻辑
      // 的问题，不该因为一次 updatePlay 抛错就永远停在旧 DPR 上。
      if(beforeFrame) beforeFrame();
      let dt = (timestamp-last)/1000; last = timestamp;
      dt = Math.min(dt, 0.05);
      frameState.t += dt;
      frameState.musicOn = audio.musicOn;
      if(world.state==='play' && !world.paused) updatePlay(world, dt);
      else if(world.state==='quiz') updateQuiz(world, dt);
      else if(world.state==='play' && world.enchant) updateEnchant(world, dt);   // E36：附魔开着时战斗暂停，但反馈倒计时要走
      render(world, ui, frameState);
    } finally {
      // 一帧抛错也必须继续排下一帧。原来 requestFrame 在最后一行，任何一次
      // render/update 抛异常都会让 rAF 链永久断掉：玩家看到的是「画面冻住」，
      // 而控制台里只有一行错误，极难定位。
      // 代价是持续出错时会逐帧刷错误——但那至少是可见的，冻死不是。
      requestFrame(frame);
    }
  }

  function start(){
    last = now();
    requestFrame(frame);
  }

  return { dispatch, handlePress, handleKey, start };
}
