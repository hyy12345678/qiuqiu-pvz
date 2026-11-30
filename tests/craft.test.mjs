// E38：合成台的规则。
// 组队环节的凑数练习：目标数 + 六个数字块，凑对开局 +50 阳光。
// 最重要的钉子：配方走 fxRng——战斗流必须一字不动。
import test from 'node:test';
import assert from 'node:assert';
import { createWorld, beginPlay, startLevel } from '../src/core/world.js';
import { toggleCraftBlock } from '../src/core/actions.js';
import { buildSpawns } from '../src/core/waves.js';
import { mulberry32 } from '../src/core/rng.js';
import { LEVELS } from '../src/core/data/levels.js';

function mk(li = 0){
  const w = createWorld({ seed: 7 });
  w.slots = [];
  w.ports = { sound(){}, saveProgress(){}, saveUnlockAll(){} };
  startLevel(w, li);
  return w;
}

function ui(){ return { sel: -1, shovel: false, hotspots: [], mouse: { x: -1, y: -1 } }; }

test('E38：startLevel 生成配方——目标必可由 2~3 块凑出（没有死题）', () => {
  for(let s = 1; s <= 100; s++){
    const w = mk(s % 5);
    const c = w.craft;
    assert.strictEqual(c.blocks.length, 6, '六块');
    for(const b of c.blocks) assert.ok(b >= 2 && b <= 9, '数块应落在 2~9：' + b);
    // 可解性：目标来自生成时选中的 2~3 块——存在一个 ≤4 块的子集和恰为目标
    let solvable = false;
    const n = 6;
    outer:
    for(let a = 0; a < n; a++){
      if(c.blocks[a] === c.target){ solvable = true; break outer; }
      for(let b2 = a + 1; b2 < n; b2++){
        if(c.blocks[a] + c.blocks[b2] === c.target){ solvable = true; break outer; }
        for(let d = b2 + 1; d < n; d++){
          if(c.blocks[a] + c.blocks[b2] + c.blocks[d] === c.target){ solvable = true; break outer; }
          for(let e = d + 1; e < n; e++){
            if(c.blocks[a] + c.blocks[b2] + c.blocks[d] + c.blocks[e] === c.target){ solvable = true; break outer; }
          }
        }
      }
    }
    assert.ok(solvable, `目标 ${c.target} 应可由 ${c.blocks} 凑出`);
  }
});

test('E38：点块进格、再点取回、凑对即合成（每关一次）', () => {
  const w = mk(0);
  const u = ui();
  const c = w.craft;
  // 找出可解组合
  let combo = null;
  outer:
  for(let a = 0; a < 6; a++){
    for(let b of [a]) {}
    for(let b2 = 0; b2 < 6; b2++){
      if(b2 === a) continue;
      if(c.blocks[a] + c.blocks[b2] === c.target){ combo = [a, b2]; break outer; }
    }
  }
  if(!combo){
    for(let a = 0; a < 6 && !combo; a++)
      for(let b2 = a + 1; b2 < 6 && !combo; b2++)
        for(let d = b2 + 1; d < 6 && !combo; d++)
          if(c.blocks[a] + c.blocks[b2] + c.blocks[d] === c.target) combo = [a, b2, d];
  }
  assert.ok(combo, '测试前提：这一关的配方可解');
  const r1 = toggleCraftBlock(w, u, combo[0]);
  assert.strictEqual(r1.ok, true);
  const r2 = toggleCraftBlock(w, u, combo[1]);
  assert.ok(r2.ok);
  if(combo.length === 3){
    const r3 = toggleCraftBlock(w, u, combo[2]);
    assert.strictEqual(r3.solved, true, '凑对应合成');
  } else {
    assert.strictEqual(r2.solved, true, '凑对应合成');
  }
  assert.strictEqual(c.solved, true);
  assert.strictEqual(w.craftBonus, 50, '合成奖励 50');
  // 已合成后再点：拒绝（每关一次）
  const r4 = toggleCraftBlock(w, u, combo[0]);
  assert.strictEqual(r4.ok, false, '合成过不该再来');
  // 取回路径
  const w2 = mk(1);
  const c2 = w2.craft;
  const t1 = toggleCraftBlock(w2, ui(), 0);
  const t2 = toggleCraftBlock(w2, ui(), 0);
  assert.strictEqual(t2.removed, true, '再点应取回');
  assert.strictEqual(c2.picked.length, 0);
});

test('E38：合成格最多 4 块，满了拒绝且不扣已选', () => {
  const w = mk(2);
  const u = ui();
  for(let i = 0; i < 4; i++){
    const r = toggleCraftBlock(w, u, i);
    assert.strictEqual(r.ok, true, '第 ' + (i + 1) + ' 块应能进格');
  }
  const full = toggleCraftBlock(w, u, 5);
  assert.strictEqual(full.reason, 'grid-full', '第 5 块应被拒');
  assert.strictEqual(w.craft.picked.length, 4);
});

test('E38：凑对的开局奖励并入 beginPlay，且每关重开即重置', () => {
  const w = mk(0);
  const c = w.craft;
  // 直接合成（借上一条测试的找组合逻辑省略——这里用暴力：把全部 4 块以内组合试到解）
  const u = ui();
  let solved = false;
  for(let a = 0; a < 6 && !solved; a++){
    toggleCraftBlock(w, u, a);
    if(w.craft.solved){ solved = true; break; }
    for(let b2 = a + 1; b2 < 6 && !solved; b2++){
      toggleCraftBlock(w, u, b2);
      if(w.craft.solved){ solved = true; break; }
      for(let d = b2 + 1; d < 6 && !solved; d++){
        toggleCraftBlock(w, u, d);
        if(w.craft.solved){ solved = true; break; }
        for(let e = d + 1; e < 6 && !solved; e++){
          toggleCraftBlock(w, u, e);
          if(w.craft.solved){ solved = true; break; }
          toggleCraftBlock(w, u, e);
        }
        if(!solved) toggleCraftBlock(w, u, d);
      }
      if(!solved) toggleCraftBlock(w, u, b2);
    }
    if(!solved) toggleCraftBlock(w, u, a);
  }
  assert.ok(solved, '配方必可解');
  w.slots = [{ type: 'sunflower', cool: 0 }];
  beginPlay(w, 50);
  assert.strictEqual(w.sun, 50 + 50, '白关 50 + 合成 50');
  // 重开同一关：配方与奖励重置
  startLevel(w, 0);
  assert.strictEqual(w.craftBonus, 0, '重开应清奖励');
  assert.strictEqual(w.craft.solved, false, '重开应给新配方');
});

test('E38 钉子：配方走 fxRng——生成配方后战斗流仍与同种子重建逐字节相等', () => {
  const seed = 7;
  const w = mk(2);          // startLevel 已生成配方（fxRng）
  assert.ok(w.craft, '配方应存在');
  beginPlay(w, 50);         // beginPlay 用 world.rng 建出怪表
  const expect = buildSpawns(LEVELS[2], mulberry32(seed));
  assert.deepStrictEqual(w.events, expect.events, '出怪表必须与同种子重建逐字节相等——配方绝不能动战斗流');
  assert.strictEqual(w.total, expect.total);
});
