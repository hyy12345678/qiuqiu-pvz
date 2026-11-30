// E31：炸弹僵尸的规则。
// 与 E30 射手同一立意：钉的是规则而不是数值——「交换比」的规则一旦走样，
// 提前击杀 / 埋雷 / 拆引信 / 引爆点操纵这四条玩法就悄悄失效了。
import test from 'node:test';
import assert from 'node:assert';
import { createWorld, beginPlay } from '../src/core/world.js';
import { spawnZombie, placePlant, removePlant } from '../src/core/entities.js';
import { updatePlay } from '../src/core/sim.js';
import { LEVELS } from '../src/core/data/levels.js';
import { buildSpawns } from '../src/core/waves.js';
import { mulberry32 } from '../src/core/rng.js';

const DT = 1 / 60;

function mk(){
  const w = createWorld({ seed: 7 });
  w.level = 0; w.slots = [];
  w.ports = { sound(){}, saveProgress(){}, saveUnlockAll(){} };
  beginPlay(w, 50);
  w.events = []; w.evIdx = 0; w.t = 0;
  return w;
}

function plant(w, type, row, col){
  w.sun = 9999;
  placePlant(w, type, row, col);
  return w.grid[row][col];
}

/** 站在指定植物前方 dist 像素处的炸弹僵尸 */
function bomberAt(w, p, dist, row){
  spawnZombie(w, 'bomber');
  const z = w.zombies[w.zombies.length - 1];
  z.row = row; z.x = p.cx + dist;
  return z;
}

function pump(w, frames){ for(let i = 0; i < frames; i++) updatePlay(w, DT); }

test('E31：贴脸起爆——引信 1.5s，3×3 内植物无豁免全毁', () => {
  const w = mk();
  const target = plant(w, 'peashooter', 2, 4);
  const diag = plant(w, 'wallnut', 1, 4);      // 同爆炸区（行 1-3 × 列 4-6）
  const near = plant(w, 'sunflower', 3, 6);    // 同爆炸区的对角
  const far = plant(w, 'sunflower', 0, 0);     // 爆炸区外
  const z = bomberAt(w, target, 60, 2);
  pump(w, 3);
  assert.strictEqual(z.state, 'fuse', '贴脸应立刻进入引信');
  const x0 = z.x;
  pump(w, 3);
  assert.ok(Math.abs(z.x - x0) < 0.01, '引信期间位置不该再移动');
  assert.strictEqual(target.hp, 300, '引信期间植物还没掉血');
  let guard = 0;
  while(z.state === 'fuse' && guard++ < 300) updatePlay(w, DT);
  assert.strictEqual(z.state, 'dying', '引信烧完应自爆（自身转 dying）');
  assert.ok(!w.plants.includes(target) && !w.plants.includes(diag) && !w.plants.includes(near),
    '3×3 内的植物应全部被摧毁');
  assert.ok(w.plants.includes(far), '爆炸区外的植物应完好');
  assert.strictEqual(w.killed, 0, '自爆不是玩家的击杀，不该计入 killed');
  assert.ok(w.visual.decals.some(d => d.r === 80), '爆炸应留下焦痕（渲染层灰烬化的线索）');
});

test('E31：友军伤害——在啃墙的同伴会被一并带走', () => {
  const w = mk();
  const wall = plant(w, 'wallnut', 2, 4);
  spawnZombie(w, 'normal');
  const eater = w.zombies[w.zombies.length - 1];
  eater.row = 2; eater.x = wall.cx + 45;      // 正在啃墙的位置
  pump(w, 2);
  assert.strictEqual(eater.state, 'eat', '普通僵尸应先进入啃食');
  const z = bomberAt(w, wall, 60, 2);
  let guard = 0;
  while(z.state !== 'dying' && guard++ < 300) updatePlay(w, DT);
  assert.strictEqual(eater.state, 'dying', '啃墙的同伴应被友军伤害带走');
});

test('E31：引信期间铲掉目标植物即拆弹，退回走路', () => {
  const w = mk();
  const target = plant(w, 'wallnut', 2, 4);
  const z = bomberAt(w, target, 60, 2);
  pump(w, 3);
  assert.strictEqual(z.state, 'fuse');
  removePlant(w, target);                      // 玩家铲子做的事
  pump(w, 2);
  assert.strictEqual(z.state, 'walk', '目标没了应解除引信回走路');
  const x0 = z.x;
  pump(w, 60);
  assert.ok(z.x < x0, '应继续朝左走');
  assert.strictEqual(w.visual.decals.length, 0, '不该有爆炸');
});

test('E31：土豆雷不触发引信；武装好的土豆雷会先炸掉它', () => {
  const w = mk();
  const potato = plant(w, 'potato', 2, 6);
  const z = bomberAt(w, potato, 60, 2);
  pump(w, 10);
  assert.strictEqual(z.state, 'walk', '土豆雷不该触发引信（贴地）');
  assert.strictEqual(w.visual.decals.length, 0, '未武装的土豆雷不该炸');
  // 拆弹不成反被拆：武装好的土豆雷在它踩上时先爆
  potato.armed = true;
  potato.armT = 14;
  let guard = 0;
  while(z.state !== 'dying' && guard++ < 400) updatePlay(w, DT);
  assert.strictEqual(z.state, 'dying', '武装土豆雷应先把炸弹僵尸炸死');
});

test('E31：寒冰减速不只拖脚步，也拖引信', () => {
  const w = mk();
  const target = plant(w, 'wallnut', 2, 4);
  const z = bomberAt(w, target, 60, 2);
  pump(w, 3);
  assert.strictEqual(z.state, 'fuse');
  z.slowT = 6;
  z.fuseT = 1.5;
  pump(w, 1);
  const delta = 1.5 - z.fuseT;
  assert.ok(Math.abs(delta - DT * 0.45) < 1e-9,
    '减速下引信应按 slowMul（0.45）推进，实际推进 ' + delta.toFixed(4));
});

test('E31：首次登场弹提示，且提示说得出反制手段', () => {
  const w = mk();
  w.events = [{ t: 0.5, type: 'bomber' }]; w.evIdx = 0; w.t = 0.4;
  updatePlay(w, 0.2);
  assert.ok(w.visual.waveText, '炸弹僵尸首次登场应弹出提示');
  const text = w.visual.waveText.text;
  assert.ok(text.includes('炸弹'), '提示应点出名字：' + text);
  assert.ok(text.includes('提前打爆'), '提示应说出提前击杀：' + text);
  assert.ok(w.seenTypes.has('bomber'), '登场后应记入 seenTypes');
});

// ---- 投放节奏（E24 的铁门先例：晚出现、要够见）----

const RUNS = 40;

function bomberStats(lvIndex){
  const lv = LEVELS[lvIndex];
  const firsts = [];
  let total = 0;
  for(let s = 1; s <= RUNS; s++){
    const b = buildSpawns(lv, mulberry32(s * 7919));
    const f = b.events.find(e => e.type === 'bomber');
    if(f) firsts.push(f.t);
    total += b.events.filter(e => e.type === 'bomber').length;
  }
  return { firsts: firsts.sort((a,b)=>a-b), avg: total / RUNS };
}

test('E31：炸弹不会在关卡前半场出现，L1/L2 不投放', () => {
  for(const i of [0, 1]){
    const { firsts } = bomberStats(i);
    assert.strictEqual(firsts.length, 0, 'L' + (i+1) + ' 不该出炸弹僵尸');
  }
  for(const i of [2, 3]){
    const { firsts } = bomberStats(i);
    assert.ok(firsts.length > 0, 'L' + (i+1) + ' 应该会出炸弹僵尸');
    assert.ok(firsts[0] >= 150,
      'L' + (i+1) + ' 首次出现应晚于 150 秒（前半场是准备期），实际 ' + firsts[0].toFixed(0) + 's');
  }
});

test('E31：炸弹后半场要够常见，不能只来一两只', () => {
  for(const i of [2, 3]){
    const { avg } = bomberStats(i);
    assert.ok(avg >= 2.0, 'L' + (i+1) + ' 每局平均应至少 2 只，实际 ' + avg.toFixed(1));
  }
});
