// 世界工厂与关卡流程：每个实例持有自己的状态。装配层创建实例并显式传入，核心不持有单例。
// R1b：createWorld() 取代模块级 G；渲染与输入仍只通过传入的实例读写状态。
// R2a：每个世界带两条互不影响的随机流——rng 决定战斗，fxRng 只影响表现。
// R2b：声音 / 存档走注入的 ports；粒子与震屏等收进 world.visual。
// R3：鼠标、悬停、选卡、铲子与热点移入 ui 状态；world 只保留流程与战斗数据。

import { COLS, LX, ROWS } from './constants.js';
import { LEVELS } from './data/levels.js';
import { createPorts } from './ports.js';
import { FX_SEED_XOR, mulberry32, randomSeed } from './rng.js';
import { makeQuestion, makeQuiz } from './quiz.js';
import { buildSpawns } from './waves.js';

export function createWorld(init = {}){
  const seed = init.seed === undefined ? randomSeed() : (init.seed >>> 0);
  return {
    seed,
    rng: init.rng || mulberry32(seed),                       // 战斗：出怪、速度、射击概率、资源时刻
    fxRng: init.fxRng || mulberry32((seed ^ FX_SEED_XOR) >>> 0),   // 表现：粒子、动画初相、表现计时
    ports: createPorts(init.ports),                          // 声音与存档：装配层注入，核心只发同步调用
    state:'menu',           // menu | help | select | play | won | lost
    level:0, unlocked: init.unlocked === undefined ? 1 : init.unlocked,
    unlockAll: init.unlockAll === undefined ? false : init.unlockAll,   // 主页特殊开关：打开后所有关卡直接进入
    paused:false,
    t:0,                    // 关卡时钟（负数为开场白）
    sun:50, sunFlash:0,
    slots:[],
    grid:null, plants:[], zombies:[], peas:[], suns:[], mowers:[], qblocks:[],   // E37：答题方块
    qblockIdx:0,                        // E37：时刻表走到第几枚
    events:[], evIdx:0, total:0, killed:0,
    seenTypes: new Set(),          // E24：本局已登场过的僵尸类型，用于首次提示
    skyTimer:5, lastRows:[],
    visual:{
      parts:[], decals:[], shake:0, flash:0,
      waveText:null, nightHint:0, groanTimer:4,
    },
    winT:0, loseZombie:null,
    quiz:null,
    craft:null, craftBonus:0,             // E38：合成台配方与奖励
    enchant:null,         // E36：附魔模态（开着时战斗暂停）
    enchantCool:0,        // E36：附魔冷却（全局共享）
  };
}

export function startLevel(world, li){
  world.level = li;
  world.state = 'select';
  world.slots = [];
  // E38：合成台配方。走 fxRng：配方是界面内容、奖励是固定值，
  // 不该动战斗流（startLevel 之后 beginPlay 要用 world.rng 重建出怪表）。
  // 目标取数块中 2~3 块之和：生成时就保证可解，不会出现凑不出的死题。
  const blocks = Array.from({ length: 6 }, () => 2 + Math.floor(world.fxRng() * 8));   // 2..9
  const pickCount = world.fxRng() < 0.5 ? 2 : 3;
  const chosen = new Set();
  while(chosen.size < pickCount) chosen.add(Math.floor(world.fxRng() * 6));
  let target = 0;
  for(const i of chosen) target += blocks[i];
  world.craft = { target, blocks, picked: [], solved: false };
  world.craftBonus = 0;
  world.ports.sound('click');
}

// 昼夜判定：背景、天降太阳、蘑菇是否打盹都读这一处
export function isNight(world){ return !!(LEVELS[world.level] && LEVELS[world.level].night); }

// 下界判定：建立在 night 之上，继承全部夜战规则，额外切主题（E34）。
// 核心逻辑不读它——蘑菇不眠与无天降都由 night 免费带过来；只有视图与文案读它。
export function isNether(world){ return !!(LEVELS[world.level] && LEVELS[world.level].nether); }

// 主页的特殊开关：打开后所有关卡都能直接进，关掉则回到真实进度（真实进度始终单独保存）
export function toggleUnlockAll(world){
  world.unlockAll = !world.unlockAll;
  world.ports.saveUnlockAll(world.unlockAll);
  world.ports.sound('click');
}

export function beginPlay(world, startSun){
  startSun = (startSun === undefined) ? 50 : startSun;
  const lv = LEVELS[world.level];
  if(lv.night) startSun += 100;   // 夜战没有天降太阳，开局多给一些补偿
  startSun += world.craftBonus || 0;   // E38：合成台奖励（每关一次，此处并入后由 startLevel 重置）
  world.state = 'play';
  world.paused = false;
  world.t = -3.2;
  world.sun = startSun; world.sunFlash = 0;
  world.grid = Array.from({length:ROWS}, ()=>Array(COLS).fill(null));
  world.plants=[]; world.zombies=[]; world.peas=[]; world.suns=[];
  world.visual.parts=[]; world.visual.decals=[];
  world.lastRows = [];
  world.mowers = Array.from({length:ROWS}, (_,r)=>({row:r, x:LX-52, state:'idle'}));
  world.slots = world.slots.map(s=>({type:s.type, cool:0}));
  const built = buildSpawns(lv, world.rng);
  world.events = built.events; world.total = built.total;
  world.evIdx = 0; world.killed = 0;
  world.seenTypes = new Set();
  world.skyTimer = 2; world.visual.groanTimer = 4;
  world.visual.waveText = null; world.winT = 0; world.loseZombie = null;
  world.visual.nightHint = lv.night ? 8 : 0;
  world.enchant = null; world.enchantCool = 0;   // E36：每局重置附魔状态
  world.qblocks = []; world.qblockIdx = 0;       // E37：每局重置答题方块
  world.visual.shake = 0; world.visual.flash = 0;
  world.ports.sound('click');
}

export function startQuiz(world){
  world.state = 'quiz';
  world.quiz = { idx: 0, energy: 50, questions: makeQuiz(world.rng, world.level), feedback: 0, correct: true };   // E35：难度跟关卡走
  world.ports.sound('click');
}
export function answerQuiz(world, a){
  if(world.state !== 'quiz') return { ok:false, reason:'wrong-state' };
  if(world.quiz.feedback > 0) return { ok:false, reason:'busy' };
  const q = world.quiz;
  const correct = a === q.questions[q.idx].answer;
  if(correct){
    q.energy *= 2;
    q.correct = true;
    world.ports.sound('select');
  } else {
    q.correct = false;
    world.ports.sound('error');
  }
  q.feedback = 0.9;
  return { ok:true, correct };
}
export function updateQuiz(world, dt){
  const q = world.quiz;
  if(q.feedback > 0){
    q.feedback -= dt;
    if(q.feedback <= 0){
      if(q.correct && q.idx < 2){ q.idx++; q.feedback = 0; }
      else { beginPlay(world, q.energy); }
    }
  }
}

// ---- E36：附魔台（战中答题换增益） ----
// 状态机与 quiz 三件套同构：开题即暂停（敌人不会趁你答题偷家），
// 反馈 0.9 秒，关闭时恢复并起冷却。花费 25 阳光在开题时扣——
// 不花钱就能"答题暂停扫"，答错不退是自然惩罚，不加僵尸加速式的赌桌惩罚。
export const ENCHANT = { COST: 25, BUFF: 30, COOL: 40, FEEDBACK: 0.9 };

export function startEnchant(world, plant){
  if(world.state !== 'play') return { ok:false, reason:'wrong-state' };
  if(world.paused || world.enchant) return { ok:false, reason:'busy' };
  if(world.enchantCool > 0){
    world.ports.sound('error');
    return { ok:false, reason:'cooling' };
  }
  if(world.sun < ENCHANT.COST){
    world.ports.sound('error');
    world.sunFlash = 0.5;
    return { ok:false, reason:'not-enough-sun' };
  }
  world.sun -= ENCHANT.COST;
  // 题目用本关档位（E35 爬坡）：战前热身练什么，附魔就考什么
  world.enchant = { plant, question: makeQuestion(world.rng, world.level), feedback: 0, correct: null };
  world.paused = true;
  world.ports.sound('select');
  return { ok:true };
}

export function answerEnchant(world, value){
  const e = world.enchant;
  if(!e || e.feedback > 0) return { ok:false, reason:'busy' };
  e.correct = value === e.question.answer;
  if(e.correct){
    if(e.plant){
      e.plant.enchantT = ENCHANT.BUFF;      // 附魔：30 秒火力 ×2，倒计时在 stepPlants
      world.ports.sound('select');
    } else {
      // E37：答题方块。+100 阳光（两颗钻石的价值）；方块在开题时已扣走，答错即碎
      world.sun = Math.min(9990, world.sun + 100);
      world.sunFlash = 0.5;
      world.ports.sound('sun');
    }
  } else {
    world.ports.sound('error');           // 附魔答错：阳光不退；方块答错：机会没了
  }
  e.feedback = ENCHANT.FEEDBACK;
  return { ok:true, correct: e.correct };
}

export function updateEnchant(world, dt){
  const e = world.enchant;
  if(!e) return;
  if(e.feedback > 0){
    e.feedback -= dt;
    if(e.feedback <= 0){
      // E37：只有附魔题（带 plant）才起附魔冷却——
      // 答题方块是奖励机会，不该把玩家自己的附魔 CD 搞没。
      const wasEnchant = !!e.plant;
      world.enchant = null;
      world.paused = false;
      if(wasEnchant) world.enchantCool = ENCHANT.COOL;
    }
  }
}
