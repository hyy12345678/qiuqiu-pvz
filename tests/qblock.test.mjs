// E37：答题方块的规则。
// 战中间歇题的载体：40s 起每 65s 一枚、落地停 14 秒、点中开题、
// 答对 +100 阳光 / 答错即碎。模态整趟复用 E36 的 enchant 状态机。
import test from 'node:test';
import assert from 'node:assert';
import { createWorld, beginPlay, answerEnchant, updateEnchant } from '../src/core/world.js';
import { updatePlay } from '../src/core/sim.js';
import { collectQBlock, pressCell } from '../src/core/actions.js';
import { placePlant } from '../src/core/entities.js';

const DT = 1 / 60;

function mk(level = 0){
  const w = createWorld({ seed: 7 });
  w.level = level; w.slots = [];
  w.ports = { sound(){}, saveProgress(){}, saveUnlockAll(){} };
  beginPlay(w, 50);
  w.events = [{ t: 9999, type: 'normal' }]; w.evIdx = 0; w.t = 0;
  return w;
}

function pump(w, frames){ for(let i = 0; i < frames; i++) updatePlay(w, DT); }

test('E37：40 秒起每 65 秒掉一枚方块，夜战照掉（技能收入）', () => {
  const w = mk();
  pump(w, 39 * 60);
  assert.strictEqual(w.qblocks.length, 0, '40 秒前不该有方块');
  pump(w, 3 * 60);
  assert.strictEqual(w.qblocks.length, 1, '40 秒应掉下第一枚');
  // 第一枚 14 秒后自动消失，所以用时刻表计数断言后续投放
  pump(w, 65 * 60);
  assert.strictEqual(w.qblockIdx, 2, '65 秒后应掉到第二枚（第一枚已自然消失）');
  assert.ok(w.qblocks.length >= 1, '场上应至少有最新一枚');
  const nw = mk(3);                        // 夜战
  pump(nw, 43 * 60);
  assert.strictEqual(nw.qblocks.length, 1, '夜战也应该掉方块——没有天降收入，方块是技能收入');
});

test('E37：落地后 14 秒不点就消失', () => {
  const w = mk();
  pump(w, 43 * 60);
  assert.strictEqual(w.qblocks.length, 1);
  const b = w.qblocks[0];
  // 快进到它落地后再过 15 秒
  let guard = 0;
  while(b.state === 'fall' && guard++ < 3000) updatePlay(w, DT);
  assert.strictEqual(b.state, 'idle', '方块应落到地上');
  pump(w, 15 * 60);
  assert.strictEqual(w.qblocks.length, 0, '14 秒不点应消失');
});

test('E37：点中方块开题——暂停、方块当场扣走、题目来自本关档位', () => {
  const w = mk();
  pump(w, 43 * 60);
  const b = w.qblocks[0];
  const r = collectQBlock(w, b.x + 5, b.y + 5);
  assert.strictEqual(r.ok, true, '40px 内应命中');
  assert.strictEqual(w.qblocks.length, 0, '方块应当场扣走（答错即碎的依据）');
  assert.strictEqual(w.paused, true, '开题即暂停');
  assert.ok(w.enchant && w.enchant.question.options.includes(w.enchant.question.answer));
  assert.strictEqual(w.enchant.plant, null, '方块题不带 plant——模态按方块文案渲染');
});

test('E37：答对 +100 阳光，答错机会没了', () => {
  const w = mk();
  pump(w, 43 * 60);
  const b = w.qblocks[0];
  collectQBlock(w, b.x, b.y);
  const sun0 = w.sun;
  answerEnchant(w, w.enchant.question.answer);
  assert.strictEqual(w.sun, sun0 + 100, '答对应 +100 阳光');
  for(let i = 0; i < 60; i++) updateEnchant(w, DT);
  assert.strictEqual(w.paused, false, '反馈结束应恢复战斗');
  // 答错：另开一枚
  pump(w, 65 * 60);
  const b2 = w.qblocks[0];
  collectQBlock(w, b2.x, b2.y);
  const wrong = w.enchant.question.options.find(o => o !== w.enchant.question.answer);
  answerEnchant(w, wrong);
  assert.strictEqual(w.sun, sun0 + 100, '答错不该加阳光');
  for(let i = 0; i < 60; i++) updateEnchant(w, DT);
  assert.strictEqual(w.enchantCool, 0, '方块题不该占附魔冷却——玩家的附魔 CD 不该被搞没');
});

test('E37：40px 外点不中；暂停（附魔开着）时点方块无效', () => {
  const w = mk();
  w.sun = 200;
  pump(w, 43 * 60);
  const b = w.qblocks[0];
  const far = collectQBlock(w, b.x + 60, b.y);
  assert.strictEqual(far.ok, false, '40px 外不该命中');
  assert.strictEqual(w.qblocks.length, 1, '没点中不该扣方块');
  // 附魔模态开着（paused）时点方块：拒绝
  placePlant(w, 'peashooter', 2, 4);
  const u = { sel: -1, shovel: false, hotspots: [], mouse: { x: -1, y: -1 } };
  pressCell(w, u, 2, 4);
  assert.strictEqual(w.paused, true, '附魔应先开题');
  const busy = collectQBlock(w, b.x, b.y);
  assert.strictEqual(busy.ok, false, '模态开着时不该再开一题');
  assert.strictEqual(busy.reason, 'paused');
});

test('E37：每局重置——beginPlay 清空方块与时刻表', () => {
  const w = mk();
  pump(w, 43 * 60);
  assert.ok(w.qblocks.length > 0);
  beginPlay(w, 50);
  assert.strictEqual(w.qblocks.length, 0, '新局不该带旧方块');
  assert.strictEqual(w.qblockIdx, 0, '新局时刻表应从头数');
});
