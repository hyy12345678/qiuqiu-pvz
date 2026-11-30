// E34：第 5 关 · 烈焰下界的规则。
// nether 建立在 night 之上：夜战规则全部继承（无天降、蘑菇不眠、+100 开局），
// 新增的只有主题与"全明星投放"。这组断言钉住的是这三条。
import test from 'node:test';
import assert from 'node:assert';
import { createWorld, beginPlay, startLevel } from '../src/core/world.js';
import { updatePlay } from '../src/core/sim.js';
import { placePlant } from '../src/core/entities.js';
import { LEVELS } from '../src/core/data/levels.js';
import { buildSpawns } from '../src/core/waves.js';
import { mulberry32 } from '../src/core/rng.js';

const DT = 1 / 60;

function mk(level = 4){
  const w = createWorld({ seed: 7 });
  w.level = level; w.slots = [];
  w.ports = { sound(){}, saveProgress(){}, saveUnlockAll(){} };
  beginPlay(w, 50);
  w.events = []; w.evIdx = 0; w.t = 0;
  return w;
}

test('E34：第 5 关存在、是终关，nether 建立在 night 之上', () => {
  assert.strictEqual(LEVELS.length, 5, '加下界后应是 5 关');
  const lv = LEVELS[4];
  assert.strictEqual(lv.nether, true, '第 5 关应带 nether 标记');
  assert.strictEqual(lv.night, true, 'nether 必须建立在 night 之上（继承全部夜战规则）');
  assert.strictEqual(lv.slots, 8, '终关应带满 8 个卡位');
});

test('E34：下界继承夜战经济——开局 +100 补偿、天上不掉矿石', () => {
  const w = mk();
  assert.strictEqual(w.sun, 150, '下界开局 = 基础 50 + 夜战补偿 100');
  w.skyTimer = 0.01;
  let guard = 0;
  while(guard++ < 300) updatePlay(w, DT);
  assert.strictEqual(w.suns.filter(s => s.fromSky).length, 0, '下界不该有天降矿石');
});

test('E34：蘑菇在下界不眠——night 免费带过来的规则，不能用新分支破坏', () => {
  const w = mk();
  w.sun = 9999;
  placePlant(w, 'puff', 2, 4);
  const puff = w.grid[2][4];
  assert.strictEqual(puff.asleep, false, '下界种下的蘑菇不该打盹');
  // 与普通夜战对照：同样不眠（同一条 isNight 分支，不是 nether 特判）
  const nw = mk(3);
  nw.sun = 9999;
  placePlant(nw, 'puff', 2, 4);
  assert.strictEqual(nw.grid[2][4].asleep, false, '普通夜战也不眠');
  // 与白天对照：打盹
  const dw = mk(0);
  dw.sun = 9999;
  placePlant(dw, 'puff', 2, 4);
  assert.strictEqual(dw.grid[2][4].asleep, true, '白天照常打盹');
});

test('E34：全明星总攻——9 种僵尸全部出场，且都不再是稀客', () => {
  const lv = LEVELS[4];
  const types = lv.types.map(t => t[0]);
  for(const t of ['normal','cone','bucket','vault','newspaper','screen','archer','bomber','blinker']){
    assert.ok(types.includes(t), '第 5 关应包含 ' + t);
  }
  assert.strictEqual(lv.count, 52, '终关应是最重的一关');
  // 投放节奏：40 局统计，每种"改变打法"的僵尸都要够见
  for(const t of ['screen','archer','bomber','blinker']){
    let total = 0;
    for(let s = 1; s <= 40; s++){
      const b = buildSpawns(lv, mulberry32(s * 7919));
      total += b.events.filter(e => e.type === t).length;
    }
    assert.ok(total / 40 >= 2.0, t + ' 在下界每局平均应至少 2 只，实际 ' + (total / 40).toFixed(1));
  }
});

test('E34：通关第 4 关解锁第 5 关', () => {
  const w = mk(3);                 // 第 4 关
  w.unlocked = 4;
  w.evIdx = w.events.length;       // 出怪表放完
  w.zombies.length = 0;            // 场上干净
  w.t = 1;
  let guard = 0;
  while(w.state !== 'won' && guard++ < 300) updatePlay(w, DT);
  assert.strictEqual(w.state, 'won');
  assert.strictEqual(w.unlocked, 5, '通关第 4 关应解锁第 5 关');
});

test('E34：下界的出怪总数守恒（count = 表内事件数）', () => {
  const w = mk();
  // beginPlay 已按 world.rng 建过表；重建一条固定流的表来对账
  const w2 = createWorld({ seed: 11 });
  w2.level = 4; w2.slots = [];
  w2.ports = { sound(){}, saveProgress(){}, saveUnlockAll(){} };
  beginPlay(w2, 50);
  assert.strictEqual(w2.total, LEVELS[4].count, 'total 应等于关卡表 count');
  assert.strictEqual(w2.events.filter(e => e.type).length, w2.total, '出怪事件数应与 total 守恒');
});
