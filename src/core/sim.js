// 关卡推进：一帧之内的全部模拟步骤。渲染字段（AT/hoverCell/mouse/hotspots）不在这里出现。
// E3：按实体类型切成 step* 函数，updatePlay 只做编排。
// 步骤顺序即规则顺序：调换任意两步都会改变随机数消耗次序，进而改变整局结果——不要重排。

import { CH, COLS, CW, LX, LY, ROWS, W } from './constants.js';
import { clamp, easeOut, lerp, rand, randi } from './util.js';
import { ZTYPES } from './data/zombies.js';
import { LEVELS } from './data/levels.js';
import { damageZombie, explode, explodeBomber, explodeMissile, findEatTarget, removePlant, spawnQBlock, spawnSun, spawnZombie, triggerMower, cellFY } from './entities.js';
import { addBlinkPuff, addDirtPuff, addFlamePuff, addLeafBurst, addPeaSplat } from './particles.js';

// 出怪 → 植物 → 弹丸 → 僵尸（可能判负并中断本帧）→ 小推车 → 阳光 → 表现 → 结算。
// E24：首次登场的提示语。只对"玩家需要改变打法"的僵尸有意义——
// 普通/路障/铁桶不需要解释，玩家一看就懂。
const FIRST_SPAWN_HINT = {
  // E28：原文「豌豆打不动，换火豌豆或炸弹」与规则不符——E23 起弹道是削到 1/4 而不是无效，
  // 火豌豆直击同样是弹道（只有溅射穿门）。提示必须和 SCREEN_BALLISTIC_MULT 说同一件事。
  screen: '铁门僵尸来了！豌豆伤害只剩 1/4，快用炸弹！',
  // E30：射手僵尸。远程拆防对第一次见的玩家是"植物莫名其妙掉了血"，
  // 首见必须把"远处放箭 + 坚果挡箭"这个反制说出来。
  archer: '射手僵尸来了！它在远处放箭，快种坚果墙挡住！',
  // E31：炸弹僵尸。自爆的"交换"不解释的话只是"莫名其妙炸了"——
  // 首见把"提前打爆"说出来，拆引信是留给玩家自己发现的进阶技巧。
  bomber: '炸弹僵尸来了！它靠近植物会自爆，快提前打爆它！',
  // E32：瞬移僵尸。不解释的话它是"莫名其妙就到家门口了"——
  // 首见把"寒冰冻住"说出来，中段布防是留给玩家自己悟的进阶技巧。
  blinker: '瞬移僵尸来了！它会闪现跳过防线，快用寒冰射手冻住它！',
};

// E30：射手的规则数值。平衡旋钮都在这里。
const ARCHER_RANGE = CW * 4.25;   // 停下放箭的距离：够远拆防线，又躲不开豌豆（射程整行）
const ARCHER_DMG = 55;            // 一箭：豌豆射手 300 血吃 6 箭，是持续放血不是秒杀
const ARCHER_INTERVAL = 2.4;      // 放箭间隔：与啃食完全不同的伤害节奏
const ARCHER_WINDUP = 1.0;        // 进入射击后的第一箭蓄力，给玩家反应时间
const ARROW_VX = -300;           // 箭速：比豌豆慢一点，看得清轨迹

// E31：炸弹僵尸的规则数值。平衡旋钮都在这里。
const BOMBER_TRIGGER = 70;       // 贴到植物脸上才起爆——"提前打爆"的窗口就是这段路
const BOMBER_FUSE = 1.5;         // 引信：闪烁报警的可读窗口；寒冰可拖长它

// E32：瞬移僵尸的规则数值。平衡旋钮都在这里。
const BLINK_MIN = CW * 1.2;      // 闪现最短一跳：跳得过一株坚果
const BLINK_MAX = CW * 2.2;     // 最长一跳：跳不过整片草坪
const BLINK_ROW_CHANCE = 0.3;   // 换行概率：威胁不是常态，三回合一回
const BLINK_FLOOR = LX + 20;    // 落点下限：不允许闪过小推车线直接判负，最后一段必须用脚走

export function updatePlay(world, dt){
  world.t += dt;
  if(world.visual.nightHint > 0) world.visual.nightHint -= dt;

  stepSpawns(world, dt);
  stepPlants(world, dt);
  stepProjectiles(world, dt);
  if(stepZombies(world, dt)) return;    // 已判负：小推车、阳光、结算都不再推进
  stepMowers(world, dt);
  stepSuns(world, dt);
  stepQBlocks(world, dt);
  stepVisual(world, dt);
  stepProgress(world, dt);
}

// E37：答题方块的掉落时刻表。首掉 40s、每 65s 一枚——
// L1 全程约 170s 能见 3 枚；夜战不掉阳光但照掉方块（技能收入）。
const QBLOCK_FIRST = 40, QBLOCK_EVERY = 65;

// 出怪时刻表与天降阳光。两者都受 t > 0 门控（开场 3.2 秒的白给时间）。
function stepSpawns(world, dt){
  const t = world.t;
  const lv = LEVELS[world.level];
  const v = world.visual;
  if(t > 0){
    // E37：按时刻表掉答题方块（不受 night 门控：方块是题目不是阳光）
    while(t >= QBLOCK_FIRST + world.qblockIdx * QBLOCK_EVERY){
      spawnQBlock(world, rand(world.rng, LX + 40, LX + COLS * CW - 40), rand(world.rng, LY + 60, LY + ROWS * CH - 40));
      world.qblockIdx++;
    }
    while(world.evIdx < world.events.length && world.events[world.evIdx].t <= t){
      const e = world.events[world.evIdx++];
      if(e.announce){
        v.waveText = { text:'一大波僵尸正在接近！', t:0 };
        world.ports.sound('horn');
      } else {
        // E24：某种僵尸第一次在场上出现时给一句提示。
        // 铁门僵尸原来是"莫名其妙就杀穿"——玩家既不知道它来了，也不知道为什么豌豆打不动。
        // 首次登场明确喊一声，比让玩家事后在失败里悟要友好得多。
        const firstSeen = !world.seenTypes.has(e.type);
        spawnZombie(world, e.type);
        if(firstSeen) world.seenTypes.add(e.type);
        const hint = FIRST_SPAWN_HINT[e.type];
        if(firstSeen && hint && !v.waveText){
          // 28px：整句约 20 字 × 28 ≈ 560px，在 1024 宽里放得下，也不会盖住战场。
          v.waveText = { text: hint, t:0, size: 28 };
          world.ports.sound('horn');
        }
      }
    }
    // 夜间关卡：天上不会掉太阳，只能靠向日葵
    if(!lv.night){
      world.skyTimer -= dt;
      if(world.skyTimer <= 0){
        // E21：天降阳光改成随关卡时间递减。
        //
        // E20 把间隔从 4.5~6.5s 一刀切到 9~12s，解决了"后期阳光过剩"，
        // 但同时把开局也弄紧了——而开局恰恰是最需要容错的地方。
        // 现在按两段线性衰减：
        //   0 → 45s   : 4.5~6.5s（比 E20 更宽松，照顾上手）
        //   45 → 120s : 平滑过渡
        //   120s 之后 : 10~13s（比 E20 略紧，压住后期）
        // 用世界时钟 world.t 而不是出怪进度：后者会被波次随机性影响，
        // 且"第几波"对玩家不可见，不如"玩了几分钟"直观。
        const SUN_EARLY = [4.5, 6.5];
        const SUN_LATE  = [10, 13];
        const RAMP_A = 45, RAMP_B = 120;
        const k = Math.min(1, Math.max(0, (world.t - RAMP_A) / (RAMP_B - RAMP_A)));
        const lo = SUN_EARLY[0] + (SUN_LATE[0] - SUN_EARLY[0]) * k;
        const hi = SUN_EARLY[1] + (SUN_LATE[1] - SUN_EARLY[1]) * k;
        world.skyTimer = rand(world.rng, lo, hi);
        // E33：天降不再是一律 50 的太阳，而是方块游戏的掉落物——煤 25（一半）、
        // 铁 50（三成半）、钻石 100（一成半）。期望值约 45，比原来略紧（向日葵地位略升）。
        // 钻石只落后排三行且快落 1.5 倍：奖励落在僵尸堆里，捡它要冒风险、要反应。
        // 经济属于战斗随机流：档位、落点、行深共用 world.rng。
        const roll = world.rng();
        let ore, value;
        if(roll < 0.15){ ore = 'gem'; value = 100; }
        else if(roll < 0.5){ ore = 'iron'; value = 50; }
        else { ore = 'coal'; value = 25; }
        // 落点决定落地时刻与可点击位置，属于战斗可见状态，不能交给表现流
        const deep = ore === 'gem';
        const tyLo = deep ? LY + (ROWS - 3) * CH + 20 : LY + 60;
        spawnSun(world, rand(world.rng, LX+30, LX+COLS*CW-30), -30, rand(world.rng, tyLo, LY+ROWS*CH-40), true, value, ore);
      }
    }
  }
}

// 植物行为。每种植物一个 case：产阳光、开火、武装、引爆、限时退场。
function stepPlants(world, dt){
  const t = world.t;
  const v = world.visual;
  for(let i=world.plants.length-1;i>=0;i--){
    const p = world.plants[i];
    if(p.hp <= 0){ removePlant(world, p); addLeafBurst(world, p.cx, p.fy-30); continue; }
    p.recoil = Math.max(0, p.recoil - dt*(p.type==='qiuqiu' ? 4 : 1.4));
    p.flash = Math.max(0, (p.flash||0) - dt);
    if(p.enchantT > 0) p.enchantT -= dt;   // E36：附魔增益倒计时（×2 伤害见发射处）
    if(p.asleep) continue;   // 白天没被咖啡豆唤醒的蘑菇：占着格子、能被啃，但什么都不干
    switch(p.type){
      case 'sunflower': case 'sunshroom':
        if(t > 0){
          p.sunT -= dt;
          if(p.sunT <= 0){
            // E20：8~10s → 10~12s。单株向日葵整场产出从约 930 降到约 760，
            // 与天降阳光一起把总产压缩到原来的一半左右。
            p.sunT = rand(world.rng,10, 12);
            // 阳光菇的代价：产量只有向日葵的一半；落点同样属于战斗可见状态
            const small = p.type === 'sunshroom';
            spawnSun(world, p.cx + rand(world.rng,-14,14), p.fy - (small ? 46 : 88), p.fy-30, false, small ? 25 : 50);
          }
        }
        break;
      case 'puff': case 'peashooter': case 'snowpea': case 'repeater': case 'qiuqiu': {
        p.fireT -= dt;
        const reach = p.type==='puff' ? p.cx + CW*2 : W + 50;   // 小喷菇免费换来的短射程
        let has = false;
        for(const z of world.zombies){
          if(z.row===p.row && z.state!=='dying' && z.x > p.cx-8 && z.x < reach){ has = true; break; }
        }
        if(has && p.fireT <= 0 && t > 0){
          if(p.type==='qiuqiu'){
            p.fireT = 0.4; p.recoil = 1; p.flash = 0.1;
            const py = p.fy - 44;
            // E20：导弹 15%→8%、子弹 25→18。球球 DPS 从 87 降到约 49，
            // 每阳光效率从 0.579 降到 0.33（仍是最高，但不再是一骑绝尘的 4 倍）。
            // E20：导弹 15%→8%、子弹 25→15。球球 DPS 从 87 降到约 52.8，
            // 每阳光效率 0.352（豌豆的 2.5 倍）——仍是最高，但不再是"种了它别的都不用种"。
            // 15%/8% 那次只降到 2.8 倍，实测不够。
            const isMissile = world.rng() < 0.08;
            const type = isMissile ? 'missile' : 'bullet';
            const dmg = (isMissile ? 90 : 15) * (p.enchantT > 0 ? 2 : 1);   // E36：附魔 ×2
            const vx = isMissile ? 300 : 520;
            world.peas.push({ x:p.cx+52, y:py, row:p.row, type, dmg, vx, prevX:p.cx+52 });
            if(isMissile) world.ports.sound('missile'); else world.ports.sound('gatling');
          } else if(p.type==='puff'){
            p.fireT = 1.5; p.recoil = 1; p.flash = 0.09;
            const py = p.fy - 28;
            world.peas.push({ x:p.cx+14, y:py, row:p.row, type:'spore', dmg:20 * (p.enchantT > 0 ? 2 : 1), vx:300, prevX:p.cx+14 });   // E36：附魔 ×2
            world.ports.sound('shoot');
          } else {
            p.fireT = 1.4; p.recoil = 1; p.flash = 0.09;
            const py = p.fy - 52;
            const kind = p.type==='snowpea' ? 'snow' : 'pea';
            const dmg = 20 * (p.enchantT > 0 ? 2 : 1);   // E36：附魔 ×2
            world.peas.push({ x:p.cx+30, y:py, row:p.row, type:kind, dmg, vx:340, prevX:p.cx+30 });
            if(p.type==='repeater'){
              world.peas.push({ x:p.cx+12, y:py+6, row:p.row, type:kind, dmg, vx:340, prevX:p.cx+12 });
            }
            if(kind==='snow') world.ports.sound('snowShoot'); else world.ports.sound('shoot');
          }
        }
        break;
      }
      case 'potato':
        if(!p.armed){
          p.armT += dt;
          if(p.armT >= 14){ p.armed = true; addDirtPuff(world, p.cx, p.fy); }
        } else {
          for(const z of world.zombies){
            if(z.row===p.row && z.state!=='dying' && Math.abs(z.x - p.cx) < 34){
              removePlant(world, p);
              explode(world, p.cx, p.row, false);
              break;
            }
          }
        }
        break;
      case 'cherry':
        p.fuse -= dt;
        if(p.fuse <= 0){
          removePlant(world, p);
          explode(world, p.cx, p.row, true);
        }
        break;
      case 'tiga': {
        // 彩色计时器：光之巨人只留 PLANTS.tiga.life 秒，到点自行飞走——用高伤害换限时，免得变成永久炮台
        if(t > 0){
          p.lifeT -= dt;
          if(p.lifeT <= 0){
            removePlant(world, p);
            for(let k=0;k<12;k++){
              v.parts.push({ x:p.cx+rand(world.fxRng,-16,16), y:p.fy-rand(world.fxRng,6,84),
                vx:rand(world.fxRng,-28,28), vy:rand(world.fxRng,-200,-90), g:-30,
                life:rand(world.fxRng,0.35,0.7), max:0.7, size:rand(world.fxRng,2,5), color:'#9fe4ff' });
            }
            world.ports.sound('hop');
            break;
          }
        }
        p.fireT -= dt;
        let has = false;
        for(const z of world.zombies){
          if(z.row===p.row && z.state!=='dying' && z.x > p.cx-8 && z.x < W+50){ has = true; break; }
        }
        if(has && p.fireT <= 0 && t > 0){
          p.fireT = 6.5; p.recoil = 1; p.flash = 0.4;
          // 起点放在巨人身体左侧：光线扫过整行，贴脸啃它的僵尸也算被照到
          world.peas.push({ x:p.cx-30, y:p.fy-58, row:p.row, type:'beam', dmg:400 * (p.enchantT > 0 ? 2 : 1), vx:720, prevX:p.cx-30 });   // E36：附魔 ×2
          v.shake = Math.max(v.shake, 0.22);
          world.ports.sound('missile');
        }
        break;
      }
    }
  }
}

// 弹丸。光束单独一条语义：每帧只结算「本帧扫过僵尸前沿」的那一刻，因此贯穿且不消失。
function stepProjectiles(world, dt){
  const v = world.visual;
  for(let i=world.peas.length-1;i>=0;i--){
    const pea = world.peas[i];
    pea.prevX = pea.x;
    pea.x += pea.vx * dt;
    // E30：箭是僵尸→植物的弹道，语义与豌豆相反：不碰火炬、不碰僵尸，
    // 越过本行植物的右缘那一刻命中（与火炬点燃同一条区间穿越判定）。
    // 土豆雷不接箭——它贴地，和不会被啃是同一条理由。
    if(pea.type === 'arrow'){
      let hit = false;
      for(const p of world.plants){
        if(p.row !== pea.row || p.type === 'potato') continue;
        const front = p.cx + 26;
        if(pea.prevX > front && pea.x <= front){
          p.hp -= pea.dmg;
          addPeaSplat(world, front, pea.y, 'arrow');
          world.ports.sound('bulletHit');
          hit = true;
          break;
        }
      }
      if(hit || pea.x < LX - 80) world.peas.splice(i,1);
      continue;
    }
    if(pea.type==='fire' && world.fxRng()<0.6){
      v.parts.push({ x:pea.x-8, y:pea.y+rand(world.fxRng,-3,3), vx:rand(world.fxRng,-30,-10), vy:rand(world.fxRng,-25,5), g:-60, life:rand(world.fxRng,0.15,0.3), max:0.3, size:rand(world.fxRng,2,4), color:'#ffb347' });
    }
    if(pea.type === 'pea' || pea.type === 'snow'){
      for(const p of world.plants){
        if(p.type==='torch' && p.row===pea.row && pea.prevX < p.cx && pea.x >= p.cx){
          pea.type = 'fire'; pea.dmg *= 2;
          addFlamePuff(world, p.cx, pea.y);
        }
      }
    }
    let hit = false;
    const beam = pea.type === 'beam';
    for(const z of world.zombies){
      if(z.row!==pea.row || z.state==='dying') continue;
      if(beam){
        // 光线一帧能跑十几到几十像素，命中窗口有 40 像素宽：按区间判重叠会连着结算好几帧。
        // 所以只在本帧扫过僵尸前沿那一刻结算，天然保证「一只僵尸一发光线只吃一次、且不消失」。
        const front = z.x - 24;
        if(pea.prevX < front && pea.x >= front){
          damageZombie(world, z, pea.dmg, true);   // 哉佩利敖光线：贯穿一切
          addPeaSplat(world, pea.x, pea.y, 'beam');
        }
        continue;              // 贯穿：不置 hit，光线飞到屏幕右缘才消失
      }
      if(!(pea.x >= z.x-24 && pea.x <= z.x+16)) continue;
      if(pea.type==='missile'){
        explodeMissile(world, pea.x, pea.row, Math.floor((pea.x - LX)/CW));
        hit = true;
        break;
      }
      damageZombie(world, z, pea.dmg);
      if(pea.type==='snow'){ z.slowT = 6; }
      if(pea.type==='fire'){
        for(const z2 of world.zombies){
          if(z2!==z && z2.row===pea.row && z2.state!=='dying' && Math.abs(z2.x-z.x)<45){
            damageZombie(world, z2, 20, true);   // 火豌豆的溅射：火焰绕过铁门
          }
        }
      }
      addPeaSplat(world, pea.x, pea.y, pea.type);
      if(pea.type==='bullet') world.ports.sound('bulletHit'); else world.ports.sound('splat');
      hit = true;
      break;
    }
    if(hit || pea.x > W+60) world.peas.splice(i,1);
  }
}

// E30：射手的目标——本行前方射程内最靠前的植物。
// 与 findEatTarget 同构但方向相反：找的是"要拆的那株"而不是"要啃的那株"。
// 土豆雷不算（贴地，不接箭也不被它瞄准）；每帧重算，不存引用。
function archerTarget(world, z){
  let best = null;
  for(const p of world.plants){
    if(p.row !== z.row || p.type === 'potato') continue;
    if(p.cx >= z.x - 20) continue;               // 太近：留给啃食分支
    if(p.cx < z.x - ARCHER_RANGE) continue;      // 太远：够不着，继续走
    if(!best || p.cx > best.cx) best = p;
  }
  return best;
}

// E31：炸弹僵尸的目标——本行前方引信距离内的植物。
// 土豆雷不算（贴地，不触发引信）：武装好的土豆雷会在它踩上时先炸——用炸弹拆炸弹。
// 每帧重算，不存引用；fuse 态期间目标消失即"拆弹"。
function bomberTarget(world, z){
  for(const p of world.plants){
    if(p.row !== z.row || p.type === 'potato') continue;
    if(p.cx < z.x && z.x - p.cx <= BOMBER_TRIGGER) return p;
  }
  return null;
}

// 僵尸。返回 true 表示本帧已判负——调用方必须中断后续步骤，与拆分前一致。
function stepZombies(world, dt){
  const t = world.t;
  const v = world.visual;
  let lost = false;
  for(let i=world.zombies.length-1;i>=0;i--){
    const z = world.zombies[i];
    if(z.state==='dying'){
      z.deathT += dt;
      if(z.deathT > 0.95) world.zombies.splice(i,1);
      continue;
    }
    if(z.slowT > 0) z.slowT -= dt;
    if(z.screenHitT > 0) z.screenHitT = Math.max(0, z.screenHitT - dt);
    if(z.blinkFxT > 0) z.blinkFxT = Math.max(0, z.blinkFxT - dt);   // E32：闪现残影
    const slowMul = z.slowT > 0 ? 0.45 : 1;
    if(t <= 0) continue;

    if(z.state==='walk'){
      const animMul = (z.type==='vault' && !z.poleLost) ? 1.7 : (z.angry ? 2.1 : 1);
      z.animT += dt * slowMul * animMul;
      z.x -= z.speed * slowMul * dt;
      // 脚步扬尘
      z.dustT = (z.dustT||0) + dt;
      if(z.dustT > 0.5 && z.x > LX-30 && z.x < W){
        z.dustT = 0;
        v.parts.push({ x:z.x+rand(world.fxRng,-6,10), y:LY+(z.row+1)*CH-6, vx:rand(world.fxRng,-14,6), vy:rand(world.fxRng,-22,-8), g:30, life:rand(world.fxRng,0.3,0.55), max:0.55, size:rand(world.fxRng,2,4), color:'rgba(150,140,110,0.4)' });
      }
      if(z.type==='vault' && !z.poleLost){
        let target = null;
        for(let c=COLS-1;c>=0;c--){
          const p = world.grid[z.row][c];
          if(p && !(p.type==='potato' && !p.armed) && p.cx < z.x-6 && p.cx > z.x-150){ target = p; break; }
        }
        if(target){
          z.state = 'vault'; z.vt = 0; z.fromX = z.x;
          z.toX = Math.max(target.cx - CW + 18, LX - 10);
          world.ports.sound('hop');
          continue;
        }
      }
      // E31：炸弹僵尸不吃任何东西，只想炸——啃食判定对它整条跳过。
      // （它的引信距离 70px 与啃食窗口 26~92px 重叠，先判啃的话它永远只会啃。）
      if(z.type === 'bomber'){
        if(bomberTarget(world, z)){
          z.state = 'fuse';
          z.fuseT = BOMBER_FUSE;
          world.ports.sound('fuse');
        }
      } else {
        const food = findEatTarget(world, z);
        if(food){
          z.state = 'eat'; z.eatT = 0; z.eatPlant = food;
          z.x = Math.max(z.x, food.cx + 40);
        } else if(z.type === 'archer'){
          // E30：本行前方射程内有植物就停下放箭。不存目标引用——
          // shoot 态每帧重算，目标死了/被铲了自然回 walk，不会悬挂。
          if(archerTarget(world, z)){
            z.state = 'shoot';
            z.fireT = ARCHER_WINDUP;
            world.ports.sound('groan');
          }
        } else if(z.type === 'blinker'){
          // E32：充能与闪现只发生在走路态——正在啃食的瞬移僵尸不跳，
          // "用坚果抓住它再集火"这条反制靠的就是这个顺序。
          z.blinkT -= dt * slowMul;               // 寒冰不只拖脚步，也拖充能
          if(z.blinkT <= 0){
            const fromX = z.x, fromRow = z.row;
            z.x = Math.max(z.x - rand(world.rng, BLINK_MIN, BLINK_MAX), BLINK_FLOOR);
            if(world.rng() < BLINK_ROW_CHANCE){
              z.row = (z.row + randi(world.rng, 1, ROWS - 1)) % ROWS;
            }
            z.blinkT = rand(world.rng, 4, 6);
            z.blinkFxT = 0.25;
            addBlinkPuff(world, fromX, LY + (fromRow + 1) * CH - 40);
            addBlinkPuff(world, z.x, LY + (z.row + 1) * CH - 40);
            world.ports.sound('blink');
          }
        }
      }
    } else if(z.state==='shoot'){
      // E30：射手的固定炮位。减速不只拖脚步，也拖放箭（寒冰射手的反制位）。
      z.animT += dt * slowMul;
      z.fireT -= dt * slowMul;
      const food = findEatTarget(world, z);
      if(food){
        z.state = 'eat'; z.eatT = 0; z.eatPlant = food; z.x = Math.max(z.x, food.cx + 40);
      } else if(!archerTarget(world, z)){
        z.state = 'walk';                     // 防线没了：接着走
      } else if(z.fireT <= 0){
        z.fireT = ARCHER_INTERVAL;
        // 箭从胸口高度出发，飞向本行最靠前的植物；土豆雷例外见 stepProjectiles
        world.peas.push({ x:z.x-14, y:cellFY(z.row)-58, row:z.row, type:'arrow', dmg:ARCHER_DMG, vx:ARROW_VX, prevX:z.x-14 });
        world.ports.sound('arrow');
      }
    } else if(z.state==='fuse'){
      // E31：引信倒计时。减速不只拖脚步，也拖引信（寒冰的反制位）。
      // 每帧重验目标：目标被铲掉/被打掉就是"拆弹"，退回走路。
      z.animT += dt * slowMul * 2;
      z.fuseT -= dt * slowMul;
      if(z.fuseT <= 0){
        explodeBomber(world, z);            // 引爆：3×3 植物清场 + 友军伤害 + 自身灰烬化
      } else if(!bomberTarget(world, z)){
        z.state = 'walk';
      }
    } else if(z.state==='vault'){
      z.vt += dt / 0.55;
      if(z.vt >= 1){
        z.x = z.toX; z.state = 'walk'; z.poleLost = true;
        z.speed = ZTYPES.normal.speed * rand(world.rng,0.92,1.08);
        z.vy = 0;
        addDirtPuff(world, z.x, LY+(z.row+1)*CH-6);
      } else {
        z.x = lerp(z.fromX, z.toX, easeOut(z.vt));
        z.vy = -Math.sin(Math.PI * z.vt) * 72;
      }
    } else if(z.state==='eat'){
      z.eatT += dt;
      if(Math.floor(z.eatT/0.62) !== Math.floor((z.eatT-dt)/0.62)) world.ports.sound('chomp');
      const p = z.eatPlant;
      if(!p || p.hp <= 0 || world.grid[z.row][p.col] !== p){
        z.state = 'walk'; z.eatPlant = null;
      } else {
        p.hp -= 100 * dt;
        if(p.hp <= 0){
          addLeafBurst(world, p.cx, p.fy-30);
          removePlant(world, p);
          z.state = 'walk'; z.eatPlant = null;
          world.ports.sound('chomp');
        }
      }
    }
    if(z.state!=='dying' && z.x < LX + 14){
      const m = world.mowers.find(m=>m.row===z.row && m.state==='idle');
      if(m) triggerMower(world, z.row);
      else if(z.x < LX - 72){ lost = true; world.loseZombie = z; }
    }
  }
  if(lost){
    world.state = 'lost';
    world.ports.sound('lose');
    return true;
  }
  return false;
}

// 小推车：一次性保险，推完即 gone，不回收。
function stepMowers(world, dt){
  const v = world.visual;
  for(const m of world.mowers){
    if(m.state==='run'){
      m.x += 330 * dt;
      if(world.fxRng()<0.55){
        v.parts.push({ x:m.x+rand(world.fxRng,6,26), y:LY+m.row*CH+CH-8, vx:rand(world.fxRng,-60,20), vy:rand(world.fxRng,-140,-60), g:300, life:rand(world.fxRng,0.25,0.5), max:0.5, size:rand(world.fxRng,2,4), color:'#7cc24a' });
      }
      for(const z of world.zombies){
        if(z.row===m.row && z.state!=='dying' && z.x < m.x+52 && z.x > m.x-70){
          damageZombie(world, z, 9999, true);   // 小推车：碾过去，铁门也一样
        }
      }
      if(m.x > W+80) m.state = 'gone';
    }
  }
}

// 阳光：下落 → 停留 → 飞向资源栏。到账发生在飞行结束那一帧，不在点击那一帧。
function stepSuns(world, dt){
  for(let i=world.suns.length-1;i>=0;i--){
    const s = world.suns[i];
    s.t += dt;
    if(s.state==='fall'){
      s.y += (s.spd || (s.fromSky?130:105)) * dt;   // E33：钻石快落，速度随档位存在实体上
      s.x = s.sx + Math.sin(s.t*2.4) * (s.fromSky?9:4);
      if(s.y >= s.ty){ s.y = s.ty; s.state='idle'; s.t=0; }
    } else if(s.state==='idle'){
      s.life -= dt;
      if(s.life <= 0){ world.suns.splice(i,1); }
    } else if(s.state==='fly'){
      s.ft += dt / 0.42;
      if(s.ft >= 1){
        world.sun = Math.min(9990, world.sun + s.value);
        world.sunFlash = 0.35;
        world.ports.sound('sun');
        world.suns.splice(i,1);
      }
    }
  }
  if(world.sunFlash > 0) world.sunFlash -= dt;
}

// E37：答题方块。下落（100px/s）→ 停留 14 秒 → 消失。
// 不吃随机数；点击它才出题（那一刻才消耗战斗流）。
function stepQBlocks(world, dt){
  for(let i = world.qblocks.length - 1; i >= 0; i--){
    const b = world.qblocks[i];
    b.t += dt;
    if(b.state === 'fall'){
      b.y += 100 * dt;
      if(b.y >= b.ty){ b.y = b.ty; b.state = 'idle'; b.t = 0; }
    } else if(b.state === 'idle'){
      b.life -= dt;
      if(b.life <= 0) world.qblocks.splice(i, 1);
    }
  }
}

// 纯表现：粒子、焦痕、呻吟节奏、波次文字。全部只写 world.visual。
function stepVisual(world, dt){
  const v = world.visual;
  for(let i=v.parts.length-1;i>=0;i--){
    const p = v.parts[i];
    p.life -= dt;
    if(p.life <= 0){ v.parts.splice(i,1); continue; }
    p.x += p.vx*dt; p.y += p.vy*dt;
    if(p.g) p.vy += p.g*dt;
  }
  for(let i=v.decals.length-1;i>=0;i--){
    v.decals[i].ttl -= dt;
    if(v.decals[i].ttl <= 0) v.decals.splice(i,1);
  }

  if(world.zombies.length > 0){
    v.groanTimer -= dt;
    if(v.groanTimer <= 0){ v.groanTimer = rand(world.fxRng,4,9); world.ports.sound('groan'); }
  }

  if(v.waveText){
    v.waveText.t += dt;
    if(v.waveText.t > 2.6) v.waveText = null;
  }
}

// 结算与计时器：通关判定、卡片冷却、震屏与白闪衰减。
function stepProgress(world, dt){
  const v = world.visual;
  if(world.evIdx >= world.events.length && world.zombies.length === 0 && world.t > 0){
    world.winT += dt;
    if(world.winT > 1.0){
      world.state = 'won';
      if(world.level + 2 > world.unlocked){ world.unlocked = clamp(world.level+2, 1, LEVELS.length); world.ports.saveProgress(world.unlocked); }
      world.ports.sound('win');
    }
  }

  for(const s of world.slots) if(s.cool > 0) s.cool = Math.max(0, s.cool - dt);
  if(world.enchantCool > 0) world.enchantCool = Math.max(0, world.enchantCool - dt);   // E36：附魔冷却

  if(v.shake > 0) v.shake -= dt;
  if(v.flash > 0) v.flash = Math.max(0, v.flash - dt*1.4);
}
