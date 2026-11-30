// E33：矿石雨的规则。
// 天降不再是一律 50 的太阳，而是三档掉落物：煤 25（一半）、铁 50（三成半）、
// 钻石 100（一成半，快落且只落后排）。这组断言钉的是分布、价值阶梯与风险设定。
import test from 'node:test';
import assert from 'node:assert';
import { createWorld, beginPlay } from '../src/core/world.js';
import { updatePlay } from '../src/core/sim.js';
import { placePlant } from '../src/core/entities.js';
import { LY, CH, ROWS } from '../src/core/constants.js';

const DT = 1 / 60;

function mk(seed = 7){
  const w = createWorld({ seed });
  w.level = 0; w.slots = [];
  w.ports = { sound(){}, saveProgress(){}, saveUnlockAll(){} };
  beginPlay(w, 50);
  w.events = []; w.evIdx = 0; w.t = 0;
  return w;
}

/** 收集 seconds 秒内的全部天降（不等点击，落地即计），然后清场 */
function collectOres(seconds, seed = 7){
  const w = mk(seed);
  w.skyTimer = 0.01;                       // 立即开始掉
  const ores = [];
  let guard = 0;
  while(w.t < seconds && guard++ < seconds * 60 * 2){
    updatePlay(w, DT);
    for(const s of w.suns) if(s.fromSky && !ores.includes(s)) ores.push(s);
    w.suns.length = 0;                      // 落地即计，不让 idle 满屏
  }
  return ores;
}

test('E33：三档矿石的价值阶梯是 25/50/100，档位与价值一一对应', () => {
  const ores = collectOres(120);
  assert.ok(ores.length >= 12, '120 秒内应掉下足够多的矿石做统计，实际 ' + ores.length);
  const byValue = { 25: 'coal', 50: 'iron', 100: 'gem' };
  for(const s of ores){
    assert.ok(byValue[s.value], '价值应是 25/50/100 之一，实际 ' + s.value);
    assert.strictEqual(s.ore, byValue[s.value], '档位与价值应一致');
  }
});

test('E33：分布大致是煤一半、铁三成半、钻石一成半；期望值收在 45 左右', () => {
  // 单种子的 240 秒只有 ~29 颗，方差太大（seed 7 实测铁只有 14%）。
  // 跨 12 个种子聚合出 ~350 颗，分布断言才站得住。
  const ores = [];
  for(let s = 1; s <= 20; s++) ores.push(...collectOres(120, s * 7331));
  const n = ores.length;
  assert.ok(n >= 300, '聚合样本应至少 300 颗，实际 ' + n);
  const coal = ores.filter(s => s.ore === 'coal').length / n;
  const iron = ores.filter(s => s.ore === 'iron').length / n;
  const gem = ores.filter(s => s.ore === 'gem').length / n;
  assert.ok(coal > 0.4 && coal < 0.6, '煤应约一半，实际 ' + (coal * 100).toFixed(0) + '%');
  assert.ok(iron > 0.28 && iron < 0.42, '铁应约三成半，实际 ' + (iron * 100).toFixed(0) + '%');
  assert.ok(gem > 0.09 && gem < 0.21, '钻石应约一成半，实际 ' + (gem * 100).toFixed(0) + '%');
  const ev = ores.reduce((a, s) => a + s.value, 0) / n;
  assert.ok(ev >= 40 && ev <= 50, '期望值应落在 40~50（设计点 45），实际 ' + ev.toFixed(1));
});

test('E33：钻石快落 1.5 倍，且只落后排三行——奖励落在僵尸堆里', () => {
  // 设计是"钻石只落后排"，不是"煤/铁不落后排"——后者照样能落深行，
  // 断言钉住的是钻石的落点下限，不是别人的上限。
  const ores = [];
  for(let s = 1; s <= 8; s++) ores.push(...collectOres(90, s * 31337));
  const gems = ores.filter(s => s.ore === 'gem');
  const others = ores.filter(s => s.ore !== 'gem');
  assert.ok(gems.length >= 3, '应等到至少三颗钻石做断言，实际 ' + gems.length);
  const deepFloor = LY + (ROWS - 3) * CH + 20;      // 后排三行的下沿起点
  for(const g of gems){
    assert.strictEqual(g.spd, 200, '钻石下落应快 1.5 倍（200px/s）');
    assert.ok(g.ty >= deepFloor, '钻石只该落后排三行，实际 ty=' + g.ty.toFixed(0));
  }
  assert.ok(others.some(s => s.spd === 130), '煤/铁照常 130px/s');
  assert.ok(others.some(s => s.ty < deepFloor), '煤/铁落点任意，浅行也该见得到');
});

test('E33：向日葵的产出不受影响——仍是阳光，不携带矿石档位', () => {
  const w = mk();
  w.skyTimer = 1e9;                        // 关掉天降
  w.sun = 9999;
  placePlant(w, 'sunflower', 1, 2);
  const f = w.grid[1][2];
  f.sunT = 0.01;
  let guard = 0;
  while(w.suns.length === 0 && guard++ < 600) updatePlay(w, DT);
  const s = w.suns[0];
  assert.ok(s, '向日葵应照常产出');
  assert.strictEqual(s.value, 50, '向日葵阳光仍值 50');
  assert.strictEqual(s.ore, null, '向日葵产出不该带矿石档位');
  assert.strictEqual(s.spd, 105, '植物阳光仍按植物速度下落（105px/s）');
});
