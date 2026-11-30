// 波次生成：出怪时刻表。rng 可注入（默认 Math.random），便于用固定种子断言总数守恒等不变量。

// E24：某些僵尸要等关卡进度过半才登场。
//
// 起因：铁门僵尸原实现最早就 66 秒出现，而每局平均只有 2.1 只——
// 既是「突然袭击」（玩家刚铺好防线，没有心理准备），又不是「反复出现的威胁」（没机会学会）。
// 两个问题合起来，玩家只会觉得"莫名其妙就杀穿了"，而不是"我该换个打法"。
//
// 解法：给它一个进度门槛（前半场不出现），同时把权重放大（后半场更常见）。
// 这样它先"明确登场"、再"反复出现"，玩家有时间反应，也有机会试错。
const SPAWN_GATE = {
  // 类型: [首次出现的进度下限, 权重加成]
  // E32 追记：出怪池到 9 种后，所有"改变打法"僵尸的加成都被稀释了一档——
  // 铁门与射手的"后半场常见"断言在瞬移入场后变红（2.08/1.85），
  // 加成各提一档。新僵尸入池时记得回来量一遍老牌的分布。
  screen: [0.55, +3],
  // E30：射手同样走"后半场登场"。远程拆防如果在铺防期出现，玩家还没建好坚果就先被拆，
  // 和 E24 里铁门的问题同构：先"明确登场"，再"反复出现"。
  archer: [0.5, +2],
  // E31：炸弹同样。自爆敌人要是混在铺防期出现，一次交换就能拆掉刚建好的防线，
  // 前 150 秒的节奏应该是"先学会打它"，而不是"先被它吓到"。
  // 门槛加成 +2（射手是 +1）：实测 +1 时每局平均 1.9 只差一点，而且炸弹成群冲来
  // 本来就是方块游戏的画面语言——后半场常见比稀客好。
  bomber: [0.5, +2],
  // E32：瞬移同样走"后半场登场"。机动型敌人要在铺防期出现，等于告诉玩家
  // "前排布满也没用"——布防观念得先靠常规波次建立，再被它打破。
  // 门槛加成 +2（与铁门、炸弹同档）：+1 实测 L4 每局平均 1.4 只，
  // 池子已经 9 种，加成不跟上就稀释成稀客。
  blinker: [0.55, +2],
};

function pickType(lv, prog, rng){
  const pool = lv.types.map(([t,w])=>{
    let ww = w;
    if(t==='bucket'||t==='vault') ww += prog*3;
    if(t==='cone') ww += prog*1.5;
    if(t==='newspaper') ww += prog*2;
    const gate = SPAWN_GATE[t];
    if(gate){
      // 未到门槛：权重归零，但保留一个极小值，避免"如果这是唯一类型"时选出 undefined
      if(prog < gate[0]) return [t, 0.001];
      ww += gate[1];
    }
    return [t, ww];
  });
  let sum = pool.reduce((a,p)=>a+p[1],0), r = rng()*sum;
  for(const [t,w] of pool){ if((r-=w) <= 0) return t; }
  return 'normal';
}

export function buildSpawns(lv, rng = Math.random){
  // rand 就地派生自 rng：出怪间隔与批量判定都跟着同一个随机源
  const rand = (a, b) => a + rng() * (b - a);
  const n = lv.count;
  const finalCount = Math.max(4, Math.round(n*0.33));
  const pre = n - finalCount;
  const ev = [];
  let t = 26, i = 0, spawned = 0;
  while(i < pre){
    const progress = i/pre;
    // 前期保持单只出怪，让玩家有时间布局
    let size = 1;
    if(progress > 0.15) size += (rng() < 0.26 + 0.3*progress ? 1 : 0);
    if(progress > 0.55) size += (rng() < 0.35 ? 1 : 0);
    size = Math.min(size, pre-i);
    for(let k=0;k<size;k++){
      // 前 3 只固定为普通僵尸，之后才逐渐出现其它种类
      const type = spawned < 3 ? 'normal' : pickType(lv, Math.max(0, progress-0.2), rng);
      ev.push({ t: t + k*0.9, type });
      spawned++;
    }
    i += size;
    t += rand(12,21) * (1 - 0.38*progress);
  }
  const finalT = Math.max(t+7, 90);
  ev.push({ t: finalT-3.2, announce:true });
  for(let k=0;k<finalCount;k++){
    ev.push({ t: finalT + k*0.4, type: k===0 ? 'flag' : pickType(lv, 1, rng) });
  }
  ev.sort((a,b)=>a.t-b.t);
  return { events:ev, total:n };
}
