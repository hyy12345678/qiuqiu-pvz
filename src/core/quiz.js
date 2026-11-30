// 战前算数热身：题目生成。阳光结算（答对 ×2）在调用方，不在这里。
//
// E35：难度随关卡爬坡——L1/L2 两位数加减（原样保留），L3/L4 九九乘法表，
// L5 乘法找空位（除法直觉）。加减档的随机流消耗次序一字不改：
// play-day-l1 浏览器轨迹钉着它，动了就不是"零变更"了。
// E36：单题抽成 makeQuestion——战前热身连出 3 题，附魔台战中考 1 题，共用同一套档位。

import { shuffle } from './util.js';

export function makeQuestion(rng = Math.random, level = 0){
  // randi 就地派生自注入的 rng，保证整道题在给定 rng 下可复现
  const randi = (a, b) => Math.floor(a + rng() * (b - a + 1));
  let text, answer, pool;
  if(level >= 4){
    // L5：乘法找空位。题面写 7 × □ = 56 而不是 56 ÷ 7 = ?——
    // 孩子还没学除号时就能做，做多了除法就是熟面孔。
    const a = randi(2, 9), b = randi(2, 9);
    text = a + ' × □ = ' + (a * b);
    answer = b;
    pool = [b + 1, b - 1, b + 2, b - 2, b + 3, b - 3];
  } else if(level >= 2){
    // L3/L4：九九乘法表。干扰项是 ans±a / ans±b——
    // 正好是"背错一行口诀"会得到的数（3×7 答成 3×8，选到的就是 ans+a），
    // 干扰距离天然 ≤ 9，与加减档的贴身干扰同一设计语言。
    const a = randi(2, 9), b = randi(2, 9);
    text = a + ' × ' + b + ' = ?';
    answer = a * b;
    pool = [answer + a, answer - a, answer + b, answer - b];
  } else {
    // L1/L2：两位数加减（E35 之前的行为，随机流消耗次序原样保留）
    if(rng() < 0.5){
      const a = randi(30, 89);
      const b = randi(10, a - 1);
      answer = a - b;
      text = a + ' − ' + b + ' = ?';
    } else {
      const a = randi(20, 79);
      const b = randi(11, 99 - a);
      answer = a + b;
      text = a + ' + ' + b + ' = ?';
    }
    pool = null;   // 加减档的干扰项走它自己的老循环（见下）
  }
  const opts = [answer];
  if(pool){
    // 乘法/空位档：固定干扰池按序取用，除 a、b 外不多消耗随机流
    for(const d of pool){
      if(opts.length >= 4) break;
      if(d > 0 && !opts.includes(d)) opts.push(d);
    }
  } else {
    let guard = 0;
    while(opts.length < 4 && guard++ < 200){
      let d = answer + randi(-9, 9);
      if(d < 0) d = answer + randi(1, 9);
      if(!opts.includes(d)) opts.push(d);
    }
  }
  // 兜底补位：a===b 时乘法档的干扰池会撞车（ans+a 与 ans+b 相同），
  // 这里也要去重——否则选项里出现重复数字（E35 实测 seed15 的 4×4 撞出过两个 20）
  let bump = 1;
  while(opts.length < 4){
    const d = answer + bump;
    if(!opts.includes(d)) opts.push(d);
    bump++;
  }
  shuffle(opts, rng);
  return { text, answer, options: opts };
}

export function makeQuiz(rng = Math.random, level = 0){
  const qs = [];
  for(let i = 0; i < 3; i++) qs.push(makeQuestion(rng, level));
  return qs;
}
