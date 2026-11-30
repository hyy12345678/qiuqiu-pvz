// E32：瞬移僵尸的规则。
// 与 E30/E31 同一立意：钉的是规则而不是数值——"空间规则"一旦走样，
// 中段布防、寒冰冻结、坚果抓人这三条玩法就悄悄失效了。
import test from 'node:test';
import assert from 'node:assert';
import { createWorld, beginPlay } from '../src/core/world.js';
import { spawnZombie, placePlant } from '../src/core/entities.js';
import { updatePlay } from '../src/core/sim.js';
import { LEVELS } from '../src/core/data/levels.js';
import { buildSpawns } from '../src/core/waves.js';
import { mulberry32 } from '../src/core/rng.js';

const DT = 1 / 60;

function mk(){
  const w = createWorld({ seed: 7 });
  w.level = 0; w.slots = [];
  const sounds = [];
  w.ports = { sound: n => sounds.push(n), saveProgress(){}, saveUnlockAll(){} };
  beginPlay(w, 50);
  w.events = []; w.evIdx = 0; w.t = 0;
  return { w, sounds };
}

function blinkerAt(w, x, row){
  spawnZombie(w, 'blinker');
  const z = w.zombies[w.zombies.length - 1];
  z.row = row; z.x = x;
  return z;
}

function pump(w, frames){ for(let i = 0; i < frames; i++) updatePlay(w, DT); }

test('E32：充能到点闪现前进，跳变远大于步速，且残影与音效都发', () => {
  const { w, sounds } = mk();
  const z = blinkerAt(w, 940, 2);
  z.blinkT = 0.1;                       // 免得等首次充能
  let jumped = false, before = z.x;
  for(let i = 0; i < 40 && !jumped; i++){
    updatePlay(w, DT);
    if(before - z.x > 80) jumped = true;   // 一帧掉 80+ 像素只能是闪现（步速每帧 0.2px）
    before = z.x;
  }
  assert.ok(jumped, '充能到点应闪现前进（向前 1.2~2.2 格）');
  assert.ok(z.blinkT >= 4 && z.blinkT <= 6, '闪现后充能应重置到 4~6s，实际 ' + z.blinkT.toFixed(2));
  assert.ok(z.blinkFxT > 0, '闪现后应有 0.25s 残影计时（渲染层紫闪的依据）');
  assert.ok(sounds.includes('blink'), '闪现应发 blink 音效');
  assert.strictEqual(z.state, 'walk', '闪现后仍是走路态');
});

test('E32：闪现不允许越过小推车线——落点有下限，最后一段必须用脚走', () => {
  const { w } = mk();
  const z = blinkerAt(w, 265 + 40, 2);   // LX + 40：一跳就能越线的位置
  z.blinkT = 0.01;
  updatePlay(w, DT);                     // 只推一帧：落点本身，不含落定后的继续步行
  assert.ok(z.x >= 265 + 20, '落点不该低于 LX+20，实际 ' + z.x.toFixed(0));
  assert.strictEqual(w.state, 'play', '一次闪现不该直接判负');
});

test('E32：换行确实会发生（30% 概率，多种子统计验证）', () => {
  let switched = 0;
  for(let s = 1; s <= 40; s++){
    const { w } = mk();
    w.rng = mulberry32(s * 104729);      // 每个种子一条独立随机流
    const z = blinkerAt(w, 940, 2);
    z.blinkT = 0.01;
    const r0 = z.row;
    pump(w, 5);
    if(z.row !== r0) switched++;
  }
  assert.ok(switched > 0, '40 个种子里应至少有一次换行，实际 ' + switched);
});

test('E32：正在啃食的瞬移僵尸不充能——用坚果抓住它是合法反制', () => {
  const { w } = mk();
  w.sun = 9999;
  placePlant(w, 'wallnut', 2, 4);
  const wall = w.grid[2][4];
  const z = blinkerAt(w, wall.cx + 50, 2);
  z.blinkT = 0;                          // 充能已满，就差一帧
  pump(w, 90);                           // 1.5s：足够闪现好几次的时长
  assert.strictEqual(z.state, 'eat', '落进啃食窗口应开吃');
  const eatX = z.x;
  pump(w, 30);
  assert.ok(Math.abs(z.x - eatX) < 1, '啃食期间位置该钉在植物前，不该闪现走人');
});

test('E32：寒冰减速不只拖脚步，也拖充能', () => {
  const { w } = mk();
  const z = blinkerAt(w, 940, 2);
  z.slowT = 6;
  z.blinkT = 1.0;
  updatePlay(w, DT);
  const delta = 1.0 - z.blinkT;
  assert.ok(Math.abs(delta - DT * 0.45) < 1e-9,
    '减速下充能应按 slowMul（0.45）推进，实际推进 ' + delta.toFixed(4));
});

test('E32：首次登场弹提示，且提示说得出反制手段', () => {
  const { w } = mk();
  w.events = [{ t: 0.5, type: 'blinker' }]; w.evIdx = 0; w.t = 0.4;
  updatePlay(w, 0.2);
  assert.ok(w.visual.waveText, '瞬移僵尸首次登场应弹出提示');
  const text = w.visual.waveText.text;
  assert.ok(text.includes('瞬移'), '提示应点出名字：' + text);
  assert.ok(text.includes('寒冰'), '提示应说出冻结手段：' + text);
  assert.ok(w.seenTypes.has('blinker'), '登场后应记入 seenTypes');
});

// ---- 投放节奏（E24 的铁门先例：晚出现、要够见）----

const RUNS = 40;

function blinkerStats(lvIndex){
  const lv = LEVELS[lvIndex];
  const firsts = [];
  let total = 0;
  for(let s = 1; s <= RUNS; s++){
    const b = buildSpawns(lv, mulberry32(s * 7919));
    const f = b.events.find(e => e.type === 'blinker');
    if(f) firsts.push(f.t);
    total += b.events.filter(e => e.type === 'blinker').length;
  }
  return { firsts: firsts.sort((a,b)=>a-b), avg: total / RUNS };
}

test('E32：瞬移不会在关卡前半场出现，L1/L2 不投放', () => {
  for(const i of [0, 1]){
    const { firsts } = blinkerStats(i);
    assert.strictEqual(firsts.length, 0, 'L' + (i+1) + ' 不该出瞬移僵尸');
  }
  for(const i of [2, 3]){
    const { firsts } = blinkerStats(i);
    assert.ok(firsts.length > 0, 'L' + (i+1) + ' 应该会出瞬移僵尸');
    assert.ok(firsts[0] >= 150,
      'L' + (i+1) + ' 首次出现应晚于 150 秒（前半场是准备期），实际 ' + firsts[0].toFixed(0) + 's');
  }
});

test('E32：L4 绝大多数局都该见到瞬移僵尸；L3 同样常见', () => {
  const l3 = blinkerStats(2), l4 = blinkerStats(3);
  assert.ok(l3.avg >= 2.0, 'L3 每局平均应至少 2 只，实际 ' + l3.avg.toFixed(1));
  assert.ok(l4.avg >= 2.0, 'L4 每局平均应至少 2 只，实际 ' + l4.avg.toFixed(1));
  // 40 局里 ≥34 局见得到它：概率池不保证 40/40（E24 的"常见"从来不是"必出"），
  // 但 6 局以上空手就是权重又稀释了。
  assert.ok(l4.firsts.length >= 34, 'L4 40 局里应至少 34 局见得到瞬移僵尸，实际 ' + l4.firsts.length + '/40');
});

