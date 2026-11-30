// E36：附魔台的规则。
// 「机制即题目」的第一件：算术从进关前的仪式变成战斗中的强化手段。
// 这组断言钉住的是费用门、增益管线、暂停语义与失败不部分扣费。
import test from 'node:test';
import assert from 'node:assert';
import { createWorld, beginPlay, startEnchant, answerEnchant, updateEnchant, ENCHANT } from '../src/core/world.js';
import { updatePlay } from '../src/core/sim.js';
import { placePlant, spawnZombie } from '../src/core/entities.js';
import { pressCell } from '../src/core/actions.js';
import { PLANTS } from '../src/core/data/plants.js';

const DT = 1 / 60;

function mk(){
  const w = createWorld({ seed: 7 });
  w.level = 0; w.slots = [];
  w.ports = { sound(){}, saveProgress(){}, saveUnlockAll(){} };
  beginPlay(w, 50);
  w.events = []; w.evIdx = 0; w.t = 0;
  w.sun = 200;
  return w;
}

function ui(){ return { sel: -1, shovel: false, hotspots: [], mouse: { x: -1, y: -1 } }; }

test('E36：点射手植物开附魔——扣 25 阳光、战斗暂停、题目来自本关档位', () => {
  const w = mk();
  placePlant(w, 'peashooter', 2, 4);
  const p = w.grid[2][4];
  w.sun = 100;                          // 种植已扣过卡钱，附魔费用从 100 起算
  const u = ui();
  const r = pressCell(w, u, 2, 4);
  assert.strictEqual(r.ok, true, '无选卡点射手植物应开附魔');
  assert.strictEqual(w.sun, 75, '应扣 25 阳光');
  assert.strictEqual(w.paused, true, '开题即暂停——敌人不会趁你答题偷家');
  assert.ok(w.enchant && w.enchant.question.options.includes(w.enchant.question.answer), '题目应完整');
  assert.strictEqual(w.enchant.plant, p, '模态应记着目标植物');
});

test('E36：答对给 30 秒 ×2——豌豆一发 40，增益随时间衰减回 20', () => {
  const w = mk();
  placePlant(w, 'peashooter', 2, 4);
  const p = w.grid[2][4];
  spawnZombie(w, 'normal');
  const z = w.zombies[w.zombies.length - 1];
  z.row = 2; z.x = 950;
  const u = ui();
  pressCell(w, u, 2, 4);
  answerEnchant(w, w.enchant.question.answer);
  assert.strictEqual(p.enchantT, ENCHANT.BUFF, '答对应给满 30 秒增益');
  // 走完反馈期：恢复战斗、起冷却
  for(let i = 0; i < 60; i++) updateEnchant(w, DT);
  assert.strictEqual(w.enchant, null, '反馈结束应关闭模态');
  assert.strictEqual(w.paused, false, '应恢复战斗');
  assert.strictEqual(w.enchantCool, ENCHANT.COOL, '冷却应从 40 起跳');
  // 模拟跑起来：附魔豌豆伤害 ×2
  w.t = 1;
  p.fireT = 0;
  const acc0 = z.acc, hp0 = z.hp;
  let guard = 0;
  while(w.peas.length === 0 && guard++ < 60) updatePlay(w, DT);
  assert.strictEqual(w.peas[0].dmg, 40, '附魔期豌豆应为 40（20×2）');
  // 增益耗尽后回到 20
  p.enchantT = 0.01;
  p.fireT = 0;
  w.peas.length = 0;
  guard = 0;
  while(w.peas.length === 0 && guard++ < 120) updatePlay(w, DT);
  assert.strictEqual(w.peas[0].dmg, 20, '增益耗尽应回 20');
  void acc0; void hp0;
});

test('E36：答错不给增益、不退阳光，冷却照走', () => {
  const w = mk();
  placePlant(w, 'peashooter', 2, 4);
  const p = w.grid[2][4];
  const u = ui();
  pressCell(w, u, 2, 4);
  const wrong = w.enchant.question.options.find(o => o !== w.enchant.question.answer);
  answerEnchant(w, wrong);
  assert.strictEqual(p.enchantT, undefined, '答错不该有增益');
  assert.strictEqual(w.sun, 75, '阳光不退（100 - 25 = 75，损失已成立）');
  for(let i = 0; i < 60; i++) updateEnchant(w, DT);
  assert.strictEqual(w.enchantCool, ENCHANT.COOL, '答错冷却照走');
});

test('E36：门都在 startEnchant 里——冷却中、阳光不足、非射手植物都拒之门外且不扣费', () => {
  const w = mk();
  placePlant(w, 'peashooter', 2, 4);
  placePlant(w, 'sunflower', 1, 4);
  const u = ui();
  // 非射手植物：向日葵点了没反应
  const r1 = pressCell(w, u, 1, 4);
  assert.strictEqual(r1.ok, false, '向日葵不该能附魔');
  assert.strictEqual(r1.reason, 'no-selection');
  // 阳光不足
  w.sun = 10;
  const r2 = pressCell(w, u, 2, 4);
  assert.strictEqual(r2.reason, 'not-enough-sun');
  assert.strictEqual(w.sun, 10, '失败不扣费');
  // 冷却中
  w.sun = 100;
  w.enchantCool = 39;
  const r3 = pressCell(w, u, 2, 4);
  assert.strictEqual(r3.reason, 'cooling');
  assert.strictEqual(w.sun, 100, '失败不扣费');
  // 冷却随模拟推进归零后可用
  w.t = 1;
  w.events = [{ t: 9999, type: 'normal' }]; w.evIdx = 0;   // 留一个远期事件，免得空场 40 秒直接判胜
  for(let i = 0; i < 2400; i++) updatePlay(w, DT);
  assert.strictEqual(w.enchantCool, 0, '40 秒后冷却应归零');
  assert.strictEqual(w.state, 'play', '不该判胜');
  const r4 = pressCell(w, u, 2, 4);
  assert.strictEqual(r4.ok, true);
});

test('E36：不答题模态不会自己关——暂停语义由 game.js 的帧门保证', () => {
  const w = mk();
  placePlant(w, 'peashooter', 2, 4);
  const u = ui();
  pressCell(w, u, 2, 4);
  // 只推 updateEnchant（帧循环在模态期只调它）：不答题就不结束
  for(let i = 0; i < 300; i++) updateEnchant(w, DT);
  assert.ok(w.enchant, '没答题模态不该自己关');
  assert.strictEqual(w.paused, true, '没答题应一直暂停——敌人不会趁你答题偷家');
  assert.strictEqual(w.enchantCool, 0, '没答完题冷却不该提前起跳');
});

test('E36：模态开着时答题无效化（反馈期不可连点）', () => {
  const w = mk();
  placePlant(w, 'peashooter', 2, 4);
  const u = ui();
  pressCell(w, u, 2, 4);
  answerEnchant(w, w.enchant.question.answer);
  const again = answerEnchant(w, 0);
  assert.strictEqual(again.ok, false, '反馈期再答应被拒');
});

test('E36：每局重置——beginPlay 清掉附魔与冷却', () => {
  const w = mk();
  placePlant(w, 'peashooter', 2, 4);
  const u = ui();
  pressCell(w, u, 2, 4);
  answerEnchant(w, w.enchant.question.answer);
  w.enchantCool = 5;   // 假设没走完反馈就重开一局
  beginPlay(w, 50);
  assert.strictEqual(w.enchant, null, '新局不该带旧模态');
  assert.strictEqual(w.enchantCool, 0, '新局冷却归零');
  assert.strictEqual(w.paused, false, '新局不该是暂停态');
});
