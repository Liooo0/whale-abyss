/* ============================================================
   深潜声呐 · 构筑版
   核心动词：走位 + 手动声呐 + 自动攻击 + 冲刺
   耐玩引擎：击杀掉光珠 → 升级三选一（4武器×6被动）→ 每局不同 Build
   局外：深潜点解锁新武器（不肝：1~2 局即可解锁）
   ============================================================ */
"use strict";

function $(s) { return document.querySelector(s); }
const rand = (a, b) => a + Math.random() * (b - a);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/* ---------------- 画布 ---------------- */
const canvas = $("#game");
const ctx = canvas.getContext("2d");
let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W * DPR; canvas.height = H * DPR;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
resize();
window.addEventListener("resize", resize);

/* ---------------- 配置 ---------------- */
const CFG = {
  SPEED: 260, ACCEL: 2400, DASH_MULT: 3.6, DASH_TIME: 0.17, DASH_CD: 1.5,
  SONAR_CD: 4.0, ATK_CD: 0.42, ATK_RANGE: 340, BUBBLE_SPEED: 350,
  LIGHT_R: 260, GEM_MAGNET: 90,
};

/* ---------------- 构筑定义 ---------------- */
const WEAPONS = {
  bubble: { name: "泡泡连射", icon: "🫧", max: 5, desc: (lv) => `自动发射追踪泡泡 ×${1 + Math.floor(lv / 2)}，伤害 ${1}` },
  sonar:  { name: "声呐冲击", icon: "📡", max: 5, desc: (lv) => `声呐脉冲对全场敌人造成 ${14 + 6 * lv} 伤害并击退` },
  fish:   { name: "鱼群环绕", icon: "🐟", max: 5, desc: (lv) => `环绕小鱼 ×${1 + lv}，接触伤害 ${7 + 3 * lv}`, cost: 30 },
  song:   { name: "鲸歌脉冲", icon: "🐋", max: 5, desc: (lv) => `每 ${(5 - 0.4 * lv).toFixed(1)}s 释放鲸歌，范围 ${90 + 14 * lv} 伤害 ${8 + 4 * lv}`, cost: 50 },
};
const PASSIVES = {
  speed:   { name: "疾泳", icon: "💨", max: 5, desc: (lv) => `移动速度 +${8 * lv}%` },
  atkcd:   { name: "音速", icon: "⏩", max: 5, desc: (lv) => `攻击速度 +${7 * lv}%` },
  dmg:     { name: "深压", icon: "💥", max: 5, desc: (lv) => `全部伤害 +${15 * lv}%` },
  sonarcd: { name: "回声", icon: "🔔", max: 5, desc: (lv) => `声呐冷却 -${8 * lv}%` },
  light:   { name: "微光", icon: "💡", max: 5, desc: (lv) => `光区半径 +${12 * lv}%` },
  hp:      { name: "鲸脂", icon: "❤️", max: 5, desc: () => `生命上限 +1（并回复 1 点）` },
};
const WEAPON_IDS = Object.keys(WEAPONS);
const PASSIVE_IDS = Object.keys(PASSIVES);

/* ---------------- 局外存档 ---------------- */
const META_KEY = "wa_meta_v1";
let meta = { pts: 0, unlocked: [], tickets: 0, freeDate: "", freeLeft: 0, cards: {}, equipped: "whale_abyss", pity: 0,
  bestTime: 0, bestKills: 0, bestChallenge: 0, challengeDate: "", challengeDone: false, runs: 0 };
try { meta = Object.assign(meta, JSON.parse(localStorage.getItem(META_KEY) || "{}")); } catch (e) {}
function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) {} }

/* ---------------- 状态机 ---------------- */
let state = "menu";                 /* menu | playing | levelup | dead */
let mode = "normal";                 /* normal | challenge */
const CHALLENGE_TIME = 90;
const CHALLENGE_TARGET = 25;
let challengeT = CHALLENGE_TIME;
let bestNotified = false;
let sonarDemo = false;
let t = 0, kills = 0, wave = 1;
let waveT = 0, spawnQueue = 3, spawnTimer = 0;
let sonarCount = 0;
let level = 1, xp = 0, xpNeed = 7;

/* ---------------- 构筑状态 ---------------- */
let build = { weapons: {}, passives: {} };
function baseBuild() {
  return { weapons: { bubble: 1, sonar: 1 }, passives: {} };
}
build = baseBuild();
function wLv(id) { return build.weapons[id] || 0; }
function pLv(id) { return build.passives[id] || 0; }
function dmgMul() { return 1 + 0.15 * (pLv("dmg") - 1); }
function atkCd() { return CFG.ATK_CD * (1 - 0.07 * (pLv("atkcd") - 1)); }
function moveSpeed() { return CFG.SPEED * (1 + 0.08 * (pLv("speed") - 1)); }
function sonarCd() { return CFG.SONAR_CD * (1 - 0.08 * (pLv("sonarcd") - 1)); }
function lightR() { return CFG.LIGHT_R * (1 + 0.12 * (pLv("light") - 1)); }
function maxHp() { return 5 + (pLv("hp") - 1); }

/* ---------------- 玩家 ---------------- */
const player = { x: 0, y: 0, vx: 0, vy: 0, r: 26, hp: 5, inv: 0, sonarCd: 0, dashCd: 0, dashT: 0, face: 1, trail: [] };

/* ---------------- 实体池 ---------------- */
let enemies = [], bullets = [], particles = [], popups = [], sonarRings = [], songRings = [], gems = [], fishies = [];
let hurtFlash = 0, sonarFlash = 0, shake = 0, songTimer = 2;
let fishHitCd = 0;

/* ---------------- 音效 ---------------- */
const AudioFX = {
  ac: null, master: null,
  ensure() {
    if (!this.ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ac = new AC();
      this.master = this.ac.createGain();
      this.master.gain.value = 0.8;
      this.master.connect(this.ac.destination);
      this.rev = this.ac.createConvolver();
      this.rev.buffer = this.makeIR(1.8, 2.6);
      this.revG = this.ac.createGain();
      this.revG.gain.value = 0.5;
      this.rev.connect(this.revG); this.revG.connect(this.master);
    }
    if (this.ac.state === "suspended") this.ac.resume();
    return this.ac;
  },
  makeIR(sec, dec) {
    const rate = this.ac.sampleRate, len = Math.floor(rate * sec);
    const b = this.ac.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) { const tt = i / len; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - tt, dec); }
    }
    return b;
  },
  tone({ f = 440, f2 = null, dur = 0.3, vol = 0.2, pan = 0, delay = 0, lp = null, send = 0, type = "sine" }) {
    const ac = this.ensure(); if (!ac) return;
    const t0 = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let n = o;
    if (lp) { const fl = ac.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = lp; o.connect(fl); n = fl; }
    n.connect(g);
    if (pan !== 0 && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.master); if (send) p.connect(this.rev); }
    else { g.connect(this.master); if (send) g.connect(this.rev); }
    o.start(t0); o.stop(t0 + dur + 0.05);
  },
  ping() { this.tone({ f: 1500, f2: 720, dur: 0.1, vol: 0.22, send: 0.5 }); this.tone({ f: 340, dur: 0.16, vol: 0.12, send: 0.6 }); },
  shoot() { this.tone({ f: 900, f2: 520, dur: 0.07, vol: 0.05, pan: rand(-0.3, 0.3) }); },
  pop() { this.tone({ f: 620, f2: 180, dur: 0.12, vol: 0.16, send: 0.4 }); this.tone({ f: 1240, f2: 500, dur: 0.09, vol: 0.08, send: 0.3 }); },
  hurt() { this.tone({ f: 110, f2: 55, dur: 0.28, vol: 0.3, send: 0.6 }); this.tone({ f: 90, f2: 45, dur: 0.32, vol: 0.2, delay: 0.03, send: 0.6 }); },
  dash() { this.tone({ f: 300, f2: 900, dur: 0.16, vol: 0.12, send: 0.4 }); },
  waveSwell() { this.tone({ f: 65, f2: 48, dur: 1.6, vol: 0.14, send: 0.9 }); },
  dieSound() { this.tone({ f: 220, f2: 40, dur: 1.4, vol: 0.24, send: 0.9 }); },
  gem() { this.tone({ f: 1320, f2: 1760, dur: 0.09, vol: 0.07, pan: rand(-0.3, 0.3) }); },
  levelup() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone({ f, dur: 0.5, vol: 0.1, delay: i * 0.08, send: 0.4 })); },
  song() { this.tone({ f: 140, f2: 90, dur: 0.9, vol: 0.16, send: 0.9 }); this.tone({ f: 210, f2: 130, dur: 0.9, vol: 0.08, send: 0.9 }); },
  unlock() { [659.25, 880, 1174.7].forEach((f, i) => this.tone({ f, dur: 0.45, vol: 0.1, delay: i * 0.1, send: 0.5 })); },
  startAmb() {
    const ac = this.ensure(); if (!ac || this.amb) return;
    this.amb = true;
    const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 340;
    this.ambGain = ac.createGain(); this.ambGain.gain.value = 0.0;
    this.ambGain.gain.linearRampToValueAtTime(0.028, ac.currentTime + 3);
    const o1 = ac.createOscillator(); o1.frequency.value = 110;
    const o2 = ac.createOscillator(); o2.frequency.value = 164.8;
    o1.connect(lp); o2.connect(lp); lp.connect(this.ambGain).connect(this.master);
    o1.start(); o2.start();
  },
  stopAmb() { if (this.ambGain && this.ac) this.ambGain.gain.linearRampToValueAtTime(0, this.ac.currentTime + 1); this.amb = false; },
};

/* ---------------- 背景粒子 ---------------- */
let motes = [], bubbles = [];
for (let i = 0; i < 46; i++) motes.push({ x: Math.random(), y: Math.random(), r: rand(0.5, 2), vx: rand(-0.00008, 0.00008), vy: rand(-0.00005, 0.00005), ph: rand(0, 6.28) });
for (let i = 0; i < 14; i++) bubbles.push({ x: Math.random(), y: Math.random(), r: rand(2, 7), v: rand(0.0003, 0.0009), wob: rand(0, 6.28) });

/* ---------------- 输入 ---------------- */
const keys = {};
window.addEventListener("keydown", (e) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (state === "playing") {
    if (e.code === "Space") trySonar();
    if (e.code === "ShiftLeft" || e.code === "ShiftRight") tryDash();
  }
  if (state === "levelup") {
    if (e.code === "Digit1" && cards[0]) chooseCard(cards[0]);
    if (e.code === "Digit2" && cards[1]) chooseCard(cards[1]);
    if (e.code === "Digit3" && cards[2]) chooseCard(cards[2]);
  }
});
window.addEventListener("keyup", (e) => { keys[e.code] = false; });
canvas.addEventListener("pointerdown", () => { if (state === "playing") trySonar(); });

/* 按键卫生管理：防止失焦/切标签导致按键卡死（角色一直走） */
function resetKeys() { for (const k in keys) keys[k] = false; }
window.addEventListener("blur", resetKeys);
document.addEventListener("visibilitychange", () => { if (document.hidden) resetKeys(); });

/* ---------------- 技能 ---------------- */
function trySonar() {
  if (player.sonarCd > 0) return;
  player.sonarCd = sonarCd();
  sonarCount++;
  sonarRings.push({ x: player.x, y: player.y, t0: performance.now() });
  sonarFlash = 0.5;
  shake = Math.max(shake, 4);
  AudioFX.ping();
  hudSonarWrap.classList.remove("ready");
  /* 声呐冲击武器：全场伤害+击退 */
  const slv = wLv("sonar");
  if (slv > 0) {
    const dmg = (14 + 6 * slv) * dmgMul();
    for (const e of [...enemies]) damageEnemy(e, dmg, player.x, player.y, 150);
  }
}
function tryDash() {
  if (player.dashCd > 0 || player.dashT > 0) return;
  player.dashCd = CFG.DASH_CD;
  player.dashT = CFG.DASH_TIME;
  player.inv = Math.max(player.inv, CFG.DASH_TIME + 0.06);
  AudioFX.dash();
}

/* ---------------- 敌人 ---------------- */
function spawnEnemy() {
  const kinds = wave >= 3 ? ["angler", "jelly", "swarm"] : ["angler", "jelly"];
  const kind = pick(kinds);
  const ang = Math.random() * Math.PI * 2;
  const r = Math.max(W, H) * 0.62;
  let x = clamp(player.x + Math.cos(ang) * r, 30, W - 30);
  let y = clamp(player.y + Math.sin(ang) * r, 30, H - 30);
  if (dist(x, y, player.x, player.y) < 240) { x = W - x; y = H - y; }
  const baseHp = kind === "angler" ? 2 : 1;
  enemies.push({
    x, y, kind,
    hp: Math.round(baseHp * (1 + (wave - 1) * 0.12)),
    maxHp: Math.round(baseHp * (1 + (wave - 1) * 0.12)),
    r: kind === "angler" ? 22 : kind === "jelly" ? 18 : 11,
    speed: kind === "angler" ? 52 : kind === "jelly" ? 74 : 118,
    wob: rand(0, 6.28), flash: 0,
    pulsePh: kind === "jelly" ? rand(0, 2.6) : 0,
  });
}
function spawnWave() {
  wave++;
  spawnQueue += 2 + wave;
  AudioFX.waveSwell();
  hudWave.textContent = `第 ${wave} 波`;
  popup(player.x, player.y - 60, `第 ${wave} 波`, "wave");
}

/* ---------------- 伤害与击杀（唯一入口） ---------------- */
function damageEnemy(e, dmg, sx, sy, knock = 0) {
  e.hp -= dmg;
  e.flash = 1;
  if (knock > 0) {
    const a = Math.atan2(e.y - sy, e.x - sx);
    e.x = clamp(e.x + Math.cos(a) * knock, 24, W - 24);
    e.y = clamp(e.y + Math.sin(a) * knock, 24, H - 24);
  }
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  kills++;
  hudKills.textContent = `击杀 ${kills}`;
  burst(e.x, e.y, 14, ["rgba(150,225,255,1)", "rgba(255,150,190,1)", "rgba(120,190,255,1)"], 190);
  popup(e.x, e.y - 14, "+1", "kill");
  AudioFX.pop();
  shake = Math.max(shake, 2.5);
  dropGem(e.x, e.y);
  e.dead = true;
}
function dropGem(x, y) {
  if (gems.length > 300) return;
  gems.push({ x: x + rand(-8, 8), y: y + rand(-8, 8), vx: rand(-60, 60), vy: rand(-60, 60), t: 0 });
}

/* ---------------- 射击 ---------------- */
let atkTimer = 0;
function shoot() {
  let target = null, best = CFG.ATK_RANGE;
  for (const e of enemies) {
    const d = dist(player.x, player.y, e.x, e.y);
    if (d < best) { best = d; target = e; }
  }
  if (!target) return;
  const n = 1 + Math.floor(wLv("bubble") / 2);
  for (let i = 0; i < n; i++) {
    const a = Math.atan2(target.y - player.y, target.x - player.x) + rand(-0.12, 0.12);
    bullets.push({ x: player.x, y: player.y - 14, vx: Math.cos(a) * CFG.BUBBLE_SPEED, vy: Math.sin(a) * CFG.BUBBLE_SPEED, life: 1.7, r: 7, wob: rand(0, 6.28) });
  }
  AudioFX.shoot();
}

/* ---------------- 鱼群（环绕武器） ---------------- */
function rebuildFishies() {
  const lv = wLv("fish");
  fishies = [];
  if (lv <= 0) return;
  const n = 1 + lv;
  for (let i = 0; i < n; i++) fishies.push({ a: (i / n) * Math.PI * 2, r: 66 + 6 * lv, hitCd: 0 });
}

/* ---------------- 受击 / 死亡 / 结算 ---------------- */
function hurtPlayer(dmg) {
  if (player.inv > 0) return;
  player.hp -= dmg;
  player.inv = 0.8;
  hurtFlash = 0.55;
  shake = Math.max(shake, 9);
  AudioFX.hurt();
  renderHearts();
  if (player.hp <= 0) die();
}
function die() {
  state = "dead";
  AudioFX.stopAmb();
  AudioFX.dieSound();
  meta.runs = (meta.runs || 0) + 1;
  if (mode === "challenge") { challengeEnd(); return; }
  /* 深潜点 + 打捞券结算 */
  const pts = kills + Math.floor(t / 10);
  const tk = Math.floor(kills / 5) + Math.floor(t / 45);
  meta.pts += pts;
  meta.tickets += tk;
  /* 个人最佳纪录 */
  let newRec = false;
  if (t > (meta.bestTime || 0) && t > 5) { meta.bestTime = Math.round(t); newRec = true; }
  if (kills > (meta.bestKills || 0) && kills > 0) { meta.bestKills = kills; newRec = true; }
  saveMeta();
  $("#dead h2").textContent = "你被深海吞没了";
  $("#dead-time").textContent = fmtTime(t);
  $("#dead-kills").textContent = kills;
  $("#dead-wave").textContent = wave;
  $("#dead-pts").textContent = "+" + pts;
  $("#dead-tickets").textContent = "+" + tk;
  $("#dead-total").textContent = meta.pts;
  $("#dead-tickets-total").textContent = meta.tickets;
  $("#dead-newrecord").classList.toggle("hidden", !newRec);
  $("#dead-note").textContent = `最佳战绩 ${fmtTime(meta.bestTime)} · ${meta.bestKills} 杀 · 挑战最佳 ${meta.bestChallenge || 0} 杀`;
  $("#hud").classList.add("hidden");
  $("#dead").classList.remove("hidden");
}

/* 挑战结算（90 秒或提前死亡） */
function challengeEnd() {
  const passed = kills >= CHALLENGE_TARGET;
  let reward = 0;
  if (passed && meta.challengeDate !== todayStr()) {
    reward = 3;
    meta.tickets += reward;
    meta.challengeDate = todayStr();
    meta.challengeDone = true;
  }
  if (passed && meta.challengeDate === todayStr() && !meta.challengeDone) meta.challengeDone = true;
  meta.bestChallenge = Math.max(meta.bestChallenge || 0, kills);
  saveMeta();
  $("#dead h2").textContent = "挑战结束";
  $("#dead-time-label").textContent = "用时";
  $("#dead-time").textContent = fmtTime(CHALLENGE_TIME - challengeT);
  $("#dead-kills-label").textContent = "击杀";
  $("#dead-kills").textContent = kills;
  $("#dead-wave-label").textContent = "目标";
  $("#dead-wave").textContent = `${passed ? "达成 ✓" : "未达成"} / ${CHALLENGE_TARGET}`;
  $("#dead-pts-label").textContent = "奖励";
  $("#dead-pts").textContent = reward > 0 ? "+" + reward + " 券" : (passed ? "已领过" : "+0");
  $("#dead-tickets-label").textContent = "挑战最佳";
  $("#dead-tickets").textContent = meta.bestChallenge;
  $("#dead-total").textContent = meta.pts;
  $("#dead-tickets-total").textContent = meta.tickets;
  $("#dead-newrecord").classList.toggle("hidden", !(kills > 0 && kills >= (meta.bestChallenge || 0) && reward > 0));
  $("#dead-note").textContent = passed ? "目标达成！打捞券 +" + reward + "（每日限领一次）" : "还差 " + (CHALLENGE_TARGET - kills) + " 只，再试一次？";
  $("#hud").classList.add("hidden");
  $("#dead").classList.remove("hidden");
  renderMenuMeta();
}

/* ---------------- 升级 ---------------- */
let cards = [];
function gainXp(n) {
  xp += n;
  if (xp >= xpNeed && state === "playing") openLevelup();
}
function openLevelup() {
  resetKeys();
  state = "levelup";
  xp -= xpNeed;
  level++;
  xpNeed = 4 + level * 3;
  hudLevel.textContent = `Lv ${level}`;
  hudXpFill.style.width = "0%";
  cards = rollCards();
  renderCards();
  $("#levelup").classList.remove("hidden");
  AudioFX.levelup();
}
function rollCards() {
  const pool = [];
  for (const id of WEAPON_IDS) {
    if (wLv(id) < WEAPONS[id].max && (WEAPONS[id].cost === undefined || meta.unlocked.includes(id))) pool.push({ kind: "weapon", id });
  }
  for (const id of PASSIVE_IDS) {
    if (pLv(id) < PASSIVES[id].max) pool.push({ kind: "passive", id });
  }
  const out = [];
  while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  if (out.length < 3 && player.hp < maxHp()) out.push({ kind: "heal", id: "heal" });
  return out;
}
function renderCards() {
  const el = $("#cards");
  el.innerHTML = "";
  cards.forEach((c, i) => {
    const isWeapon = c.kind === "weapon";
    const def = isWeapon ? WEAPONS[c.id] : c.kind === "passive" ? PASSIVES[c.id] : null;
    const lv = isWeapon ? wLv(c.id) : c.kind === "passive" ? pLv(c.id) : 0;
    const div = document.createElement("div");
    div.className = "card" + (lv === 0 && def ? " new" : "");
    if (def) {
      const next = lv + 1;
      div.innerHTML = `
        <div class="card-icon">${def.icon}</div>
        <div class="card-name">${def.name}</div>
        <div class="card-kind">${isWeapon ? "武器" : "被动"}</div>
        <div class="card-desc">${def.desc(next)}</div>
        <div class="card-pips">${Array.from({ length: def.max }, (_, k) => `<i class="${k < next ? "on" : ""}"></i>`).join("")}</div>`;
    } else {
      div.innerHTML = `<div class="card-icon">💗</div><div class="card-name">海之恩赐</div><div class="card-kind">回复</div><div class="card-desc">恢复 1 点生命</div>`;
    }
    div.addEventListener("click", () => chooseCard(c));
    el.appendChild(div);
  });
}
function chooseCard(c) {
  if (c.kind === "heal") {
    player.hp = Math.min(maxHp(), player.hp + 1);
    renderHearts();
  } else if (c.kind === "weapon") {
    build.weapons[c.id] = (build.weapons[c.id] || 0) + 1;
    if (c.id === "fish") rebuildFishies();
  } else {
    build.passives[c.id] = (build.passives[c.id] || 0) + 1;
    if (c.id === "hp") { player.hp = Math.min(maxHp(), player.hp + 1); renderHearts(); }
  }
  $("#levelup").classList.add("hidden");
  cards = [];
  state = "playing";
  AudioFX.gem();
}

/* ---------------- 粒子 ---------------- */
function burst(x, y, n, colors, spd = 160) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, 6.28), s = rand(spd * 0.3, spd);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.35, 0.8), t: 0, r: rand(1.5, 4), c: pick(colors) });
  }
}
function popup(x, y, text, kind) { popups.push({ x, y, text, t: 0, kind }); }

/* ---------------- HUD ---------------- */
const hudTime = $("#hud-time"), hudKills = $("#hud-kills"), hudWave = $("#hud-wave");
const hudHearts = $("#hud-hearts"), hudSonarFill = $("#hud-sonar-fill"), hudSonarWrap = $("#hud-sonar-wrap");
const hudDashDot = $("#hud-dash-dot"), hudHint = $("#hud-hint");
const hudLevel = $("#hud-level"), hudXpFill = $("#hud-xp-fill");
function renderHearts() {
  hudHearts.innerHTML = "";
  for (let i = 0; i < maxHp(); i++) {
    const s = document.createElement("span");
    s.textContent = "♥";
    if (i >= player.hp) s.classList.add("lost");
    hudHearts.appendChild(s);
  }
}
function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
}

/* ---------------- 更新 ---------------- */
function update(dt) {
  if (state !== "playing") return;
  t += dt;
  waveT += dt;

  /* 挑战模式倒计时 */
  if (mode === "challenge") {
    challengeT -= dt;
    if (challengeT <= 0) { challengeT = 0; die(); return; }
  }

  /* 首局声呐演示（第 1.2 秒自动打一次） */
  if (!sonarDemo && t > 1.2 && meta.runs === 0) { sonarDemo = true; trySonar(); }

  /* 超越个人最佳 */
  if (mode === "normal" && meta.bestTime > 10 && !bestNotified && t >= meta.bestTime) {
    bestNotified = true;
    popup(player.x, player.y - 56, "超越最佳！", "wave");
    AudioFX.levelup();
  }

  /* 移动 */
  let ax = 0, ay = 0;
  if (keys["KeyW"] || keys["ArrowUp"]) ay -= 1;
  if (keys["KeyS"] || keys["ArrowDown"]) ay += 1;
  if (keys["KeyA"] || keys["ArrowLeft"]) ax -= 1;
  if (keys["KeyD"] || keys["ArrowRight"]) ax += 1;
  const len = Math.hypot(ax, ay) || 1;
  const mult = player.dashT > 0 ? CFG.DASH_MULT : 1;
  const spd = moveSpeed();
  /* 帧率无关物理：加速度 px/s²，阻尼等效每帧 0.86 */
  player.vx += (ax / len) * CFG.ACCEL * mult * dt;
  player.vy += (ay / len) * CFG.ACCEL * mult * dt;
  const fr = Math.pow(0.86, dt * 60);
  player.vx *= fr; player.vy *= fr;
  const sp = Math.hypot(player.vx, player.vy);
  if (sp > spd * mult) { player.vx *= (spd * mult) / sp; player.vy *= (spd * mult) / sp; }
  const PM = 46; /* 精灵半宽，保证 Q 版身体不出画布 */
  player.x = clamp(player.x + player.vx * dt, PM, W - PM);
  player.y = clamp(player.y + player.vy * dt, 26, H - 20);
  if (Math.abs(player.vx) > 14) player.face = player.vx > 0 ? 1 : -1;
  player.inv = Math.max(0, player.inv - dt);
  player.sonarCd = Math.max(0, player.sonarCd - dt);
  player.dashCd = Math.max(0, player.dashCd - dt);
  if (player.dashT > 0) {
    player.dashT -= dt;
    player.trail.push({ x: player.x, y: player.y, t: 0 });
  }

  /* 出怪 */
  spawnTimer -= dt;
  const cap = mode === "challenge" ? 50 : 42;
  if (spawnQueue > 0 && spawnTimer <= 0 && enemies.length < cap) {
    spawnEnemy();
    spawnQueue--;
    spawnTimer = mode === "challenge" ? Math.max(0.3, 0.62 - wave * 0.04) : Math.max(0.45, 1.1 - wave * 0.07);
  }
  if (waveT > (mode === "challenge" ? 5 : 10)) { waveT = 0; spawnWave(); }

  /* 自动攻击 */
  atkTimer -= dt;
  if (atkTimer <= 0) { atkTimer = atkCd(); shoot(); }

  /* 鲸歌脉冲 */
  if (wLv("song") > 0) {
    songTimer -= dt;
    if (songTimer <= 0) {
      const lv = wLv("song");
      songTimer = 5 - 0.4 * lv;
      songRings.push({ x: player.x, y: player.y, t0: performance.now(), r: 90 + 14 * lv });
      AudioFX.song();
      const dmg = (8 + 4 * lv) * dmgMul();
      for (const e of [...enemies]) {
        if (dist(e.x, e.y, player.x, player.y) < 90 + 14 * lv) damageEnemy(e, dmg, player.x, player.y, 60);
      }
    }
  }

  /* 鱼群环绕 */
  fishHitCd = Math.max(0, fishHitCd - dt);
  if (fishies.length) {
    for (const f of fishies) {
      f.a += 2.2 * dt;
      f.hitCd = Math.max(0, f.hitCd - dt);
      const fx = player.x + Math.cos(f.a) * f.r;
      const fy = player.y + Math.sin(f.a) * f.r;
      if (f.hitCd <= 0) {
        for (const e of enemies) {
          if (dist(fx, fy, e.x, e.y) < f.r * 0.3 + e.r) {
            damageEnemy(e, (7 + 3 * wLv("fish")) * dmgMul(), fx, fy, 40);
            f.hitCd = 0.4;
            break;
          }
        }
      }
    }
  }

  /* 敌人 */
  for (const e of enemies) {
    e.wob += dt * 2;
    const a = Math.atan2(player.y - e.y, player.x - e.x);
    const wob = Math.sin(e.wob) * 0.35;
    e.x += Math.cos(a + wob) * e.speed * dt;
    e.y += Math.sin(a + wob) * e.speed * dt;
    e.flash = Math.max(0, e.flash - dt * 4);
    if (e.kind === "jelly") e.pulsePh = (e.pulsePh + dt) % 2.6;
    if (dist(e.x, e.y, player.x, player.y) < e.r + player.r) hurtPlayer(1);
  }
  enemies = enemies.filter((e) => !e.dead);

  /* 子弹 */
  for (const b of bullets) {
    b.life -= dt; b.wob += 0.3;
    let target = null, best = 260;
    for (const e of enemies) {
      const d = dist(b.x, b.y, e.x, e.y);
      if (d < best) { best = d; target = e; }
    }
    if (target) {
      const want = Math.atan2(target.y - b.y, target.x - b.x);
      const cur = Math.atan2(b.vy, b.vx);
      let diff = want - cur;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const turn = clamp(diff, -6.5 * dt, 6.5 * dt);
      const spb = Math.hypot(b.vx, b.vy);
      const na = cur + turn;
      b.vx = Math.cos(na) * spb; b.vy = Math.sin(na) * spb;
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
    for (const e of enemies) {
      if (dist(b.x, b.y, e.x, e.y) < e.r + b.r) {
        b.life = 0;
        damageEnemy(e, 1 * dmgMul(), b.x, b.y, 30);
        burst(b.x, b.y, 5, ["rgba(150,225,255,1)", "rgba(120,190,255,1)"], 120);
        break;
      }
    }
  }
  bullets = bullets.filter((b) => b.life > 0 && b.x > -20 && b.x < W + 20 && b.y > -20 && b.y < H + 20);

  /* 光珠 */
  for (const g of gems) {
    g.t += dt;
    g.x += g.vx * dt; g.y += g.vy * dt;
    g.vx *= 0.9; g.vy *= 0.9;
    const d = dist(g.x, g.y, player.x, player.y);
    if (d < CFG.GEM_MAGNET) {
      const a = Math.atan2(player.y - g.y, player.x - g.x);
      g.x += Math.cos(a) * (260 - d * 1.8) * dt;
      g.y += Math.sin(a) * (260 - d * 1.8) * dt;
    }
    if (d < 22) {
      g.done = true;
      gainXp(1);
      AudioFX.gem();
      burst(g.x, g.y, 3, ["rgba(160,235,255,1)"], 70);
    }
  }
  gems = gems.filter((g) => !g.done && g.t < 30);
  hudXpFill.style.width = clamp(xp / xpNeed * 100, 0, 100).toFixed(1) + "%";

  /* 粒子/特效 */
  for (const p of particles) {
    p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92;
  }
  particles = particles.filter((p) => p.t < p.life);
  for (const p of popups) p.t += dt;
  popups = popups.filter((p) => p.t < 1.1);
  for (const tr of player.trail) tr.t += dt;
  player.trail = player.trail.filter((tr) => tr.t < 0.4);

  sonarFlash = Math.max(0, sonarFlash - dt);
  hurtFlash = Math.max(0, hurtFlash - dt);
  shake *= 0.88;
}

/* ---------------- 绘制 ---------------- */
const darkCanvas = document.createElement("canvas");
darkCanvas.width = 1; darkCanvas.height = 1;

const spriteImgs = { idle: new Image(), run: new Image(), jump: new Image() };
spriteImgs.idle.src = "assets/whale-idle.gif";
spriteImgs.run.src = "assets/whale-run.gif";
spriteImgs.jump.src = "assets/whale-jump.gif";
let keyedCanvas = document.createElement("canvas");
function keyOut(img) {
  const w = img.naturalWidth || 192, h = img.naturalHeight || 208;
  if (keyedCanvas.width !== w) { keyedCanvas.width = w; keyedCanvas.height = h; }
  const c = keyedCanvas.getContext("2d", { willReadFrequently: true });
  c.clearRect(0, 0, w, h);
  c.drawImage(img, 0, 0);
  const id = c.getImageData(0, 0, w, h);
  const d = id.data;
  const br = d[8], bg = d[9], bb = d[10];
  const tol = 56;
  for (let i = 0; i < d.length; i += 4) {
    if (Math.abs(d[i] - br) <= tol && Math.abs(d[i + 1] - bg) <= tol && Math.abs(d[i + 2] - bb) <= tol) d[i + 3] = 0;
  }
  c.putImageData(id, 0, 0);
  return keyedCanvas;
}

function drawEnemy(e) {
  ctx.save();
  ctx.translate(e.x, e.y);
  if (e.kind === "angler") {
    const grad = ctx.createLinearGradient(0, -e.r, 0, e.r);
    grad.addColorStop(0, "#123a52"); grad.addColorStop(1, "#071a28");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(e.r, 0); ctx.quadraticCurveTo(0, -e.r, -e.r * 0.9, 0);
    ctx.quadraticCurveTo(0, e.r, e.r, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(220,240,255,0.8)";
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(-e.r * 0.85, i * 5);
      ctx.lineTo(-e.r * 0.55, i * 5 + 3);
      ctx.lineTo(-e.r * 0.85, i * 5 + 6);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = "#9fd8ff";
    ctx.beginPath(); ctx.arc(e.r * 0.25, -e.r * 0.45, 4, 0, 6.29); ctx.fill();
  } else if (e.kind === "jelly") {
    const visible = 0.55 + 0.4 * Math.sin(e.pulsePh * 2.42);
    ctx.globalAlpha = 0.75 + visible * 0.25;
    const grad = ctx.createRadialGradient(0, -e.r * 0.2, 2, 0, 0, e.r);
    grad.addColorStop(0, "rgba(190,160,255,0.85)");
    grad.addColorStop(1, "rgba(120,80,200,0.5)");
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, e.r * 0.85, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(190,160,255,0.45)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      const ox = (i - 1.5) * 8;
      ctx.moveTo(ox, 2);
      for (let k = 0; k <= 4; k++) ctx.lineTo(ox + Math.sin(e.wob + k) * 5 + i, 6 + k * e.r * 0.42);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else {
    ctx.fillStyle = "#2b5f86";
    ctx.beginPath();
    ctx.ellipse(0, 0, e.r * 1.15, e.r * 0.6, 0, 0, 6.29); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-e.r * 1.05, 0); ctx.lineTo(-e.r * 1.7, -e.r * 0.5); ctx.lineTo(-e.r * 1.7, e.r * 0.5);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#cfeaff";
    ctx.beginPath(); ctx.arc(e.r * 0.6, -e.r * 0.2, 1.8, 0, 6.29); ctx.fill();
  }
  if (e.flash > 0) {
    ctx.globalAlpha = e.flash * 0.85;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(0, 0, e.r + 2, 0, 6.29); ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (sonarFlash > 0) {
    ctx.strokeStyle = "rgba(150,225,255,0.9)";
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(0, 0, e.r + 5, 0, 6.29); ctx.stroke();
  }
  ctx.restore();
}

let maxR = 1;
function draw() {
  ctx.clearRect(0, 0, W, H);
  maxR = Math.hypot(W, H) * 0.62;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0a2444"); bg.addColorStop(0.5, "#051426"); bg.addColorStop(1, "#020a14");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  for (const m of motes) {
    m.x += m.vx; m.y += m.vy; m.ph += 0.02;
    if (m.x < 0) m.x = 1; if (m.x > 1) m.x = 0;
    if (m.y < 0) m.y = 1; if (m.y > 1) m.y = 0;
    const tw = 0.3 + 0.7 * Math.abs(Math.sin(m.ph));
    ctx.beginPath(); ctx.arc(m.x * W, m.y * H, m.r, 0, 6.29);
    ctx.fillStyle = `rgba(170,220,255,${0.35 * tw})`;
    ctx.fill();
  }
  for (const b of bubbles) {
    b.y -= b.v; b.wob += 0.01;
    if (b.y < -0.05) { b.y = 1.05; b.x = Math.random(); }
    ctx.beginPath(); ctx.arc(b.x * W, b.y * H, b.r, 0, 6.29);
    ctx.strokeStyle = "rgba(150,220,255,0.22)"; ctx.lineWidth = 1; ctx.stroke();
  }

  ctx.save();
  if (shake > 0.3) ctx.translate(rand(-shake, shake), rand(-shake, shake));
  for (const e of enemies) drawEnemy(e);
  for (const tr of player.trail) {
    const a = clamp(0.3 - tr.t * 0.7, 0, 0.3);
    if (a > 0.01) {
      ctx.globalAlpha = a;
      ctx.fillStyle = "#7fd8ff";
      ctx.beginPath(); ctx.arc(tr.x, tr.y, player.r * 0.8, 0, 6.29); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();

  /* 黑暗遮蔽 */
  drawDarkness();

  /* 黑暗中的光点：诱饵灯 / 眼睛 / 水母脉冲 */
  for (const e of enemies) {
    if (e.kind === "angler") {
      const lx = e.x + Math.cos(e.wob * 0.7) * e.r * 0.4, ly = e.y - e.r * 1.35;
      const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, 13);
      g.addColorStop(0, "rgba(255,190,90,0.95)");
      g.addColorStop(0.4, "rgba(255,150,60,0.45)");
      g.addColorStop(1, "rgba(255,150,60,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(lx, ly, 13, 0, 6.29); ctx.fill();
      ctx.strokeStyle = "rgba(255,170,80,0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(e.x, e.y - e.r * 0.6); ctx.lineTo(lx, ly); ctx.stroke();
    } else if (e.kind === "swarm") {
      ctx.fillStyle = "rgba(200,235,255,0.85)";
      ctx.beginPath(); ctx.arc(e.x + e.r * 0.6, e.y - e.r * 0.2, 1.6, 0, 6.29); ctx.fill();
    } else if (e.kind === "jelly") {
      const pulse = Math.sin(e.pulsePh * 2.42);
      if (pulse > 0.72) {
        const a = (pulse - 0.72) / 0.28 * 0.55;
        const g = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, e.r * 2.2);
        g.addColorStop(0, `rgba(190,160,255,${a})`);
        g.addColorStop(1, "rgba(190,160,255,0)");
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r * 2.2, 0, 6.29); ctx.fill();
      }
    }
  }

  /* 光珠 */
  for (const g of gems) {
    const tw = 0.7 + 0.3 * Math.sin(g.t * 6);
    const gd = ctx.createRadialGradient(g.x, g.y, 0.5, g.x, g.y, 9);
    gd.addColorStop(0, `rgba(200,245,255,${tw})`);
    gd.addColorStop(0.6, `rgba(110,215,255,${tw * 0.6})`);
    gd.addColorStop(1, "rgba(110,215,255,0)");
    ctx.fillStyle = gd;
    ctx.beginPath(); ctx.arc(g.x, g.y, 9, 0, 6.29); ctx.fill();
    ctx.fillStyle = "rgba(230,250,255,0.9)";
    ctx.beginPath();
    ctx.moveTo(g.x, g.y - 4); ctx.lineTo(g.x + 2, g.y); ctx.lineTo(g.x, g.y + 4); ctx.lineTo(g.x - 2, g.y);
    ctx.closePath(); ctx.fill();
  }

  /* 子弹 */
  for (const b of bullets) {
    const g = ctx.createRadialGradient(b.x, b.y, 0.5, b.x, b.y, b.r * 1.6);
    g.addColorStop(0, "rgba(220,245,255,0.95)");
    g.addColorStop(0.6, "rgba(140,215,255,0.5)");
    g.addColorStop(1, "rgba(140,215,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 1.6, 0, 6.29); ctx.fill();
    ctx.strokeStyle = "rgba(190,240,255,0.8)";
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.29); ctx.stroke();
  }

  /* 鱼群环绕 */
  for (const f of fishies) {
    const fx = player.x + Math.cos(f.a) * f.r;
    const fy = player.y + Math.sin(f.a) * f.r;
    const g = ctx.createRadialGradient(fx, fy, 1, fx, fy, 14);
    g.addColorStop(0, "rgba(160,235,255,0.8)");
    g.addColorStop(1, "rgba(160,235,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(fx, fy, 14, 0, 6.29); ctx.fill();
    ctx.fillStyle = "#9fe8ff";
    ctx.beginPath();
    ctx.ellipse(fx, fy, 9, 4.5, f.a + Math.PI / 2, 0, 6.29); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(fx, fy); ctx.lineTo(fx - 9, fy - 4); ctx.lineTo(fx - 9, fy + 4);
    ctx.closePath(); ctx.fill();
  }

  /* 鲸歌脉冲环 */
  const now = performance.now();
  for (const r of songRings) {
    const prog = (now - r.t0) / 900;
    if (prog > 1) continue;
    const rad = r.r * (0.4 + 0.6 * prog);
    ctx.strokeStyle = `rgba(190,170,255,${(1 - prog) * 0.65})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, 6.29); ctx.stroke();
    ctx.strokeStyle = `rgba(190,170,255,${(1 - prog) * 0.25})`;
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, 6.29); ctx.stroke();
  }
  songRings = songRings.filter((r) => now - r.t0 < 1000);

  /* 玩家 */
  if (player.inv > 0 && Math.floor(now / 90) % 2 === 0 && player.dashT <= 0) ctx.globalAlpha = 0.45;
  const spr = player.dashT > 0 ? spriteImgs.jump : (Math.abs(player.vx) > 24 || Math.abs(player.vy) > 24 ? spriteImgs.run : spriteImgs.idle);
  const kc = keyOut(spr);
  const pw = 86;
  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.scale(player.face, 1);
  ctx.drawImage(kc, -pw / 2, -pw / 2 - 6, pw, pw * 1.08);
  ctx.restore();
  ctx.globalAlpha = 1;

  /* 粒子 */
  for (const p of particles) {
    const a = 1 - p.t / p.life;
    ctx.globalAlpha = a;
    ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * a + 0.5, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;

  /* 弹字 */
  ctx.font = "600 15px 'PingFang SC', sans-serif";
  ctx.textAlign = "center";
  for (const p of popups) {
    const a = 1 - p.t / 1.1;
    ctx.fillStyle = p.kind === "wave" ? `rgba(150,225,255,${a})` : `rgba(190,240,255,${a})`;
    ctx.fillText(p.text, p.x, p.y - p.t * 30);
  }

  /* 受伤红晕 */
  if (hurtFlash > 0) {
    const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, "rgba(255,60,80,0)");
    g.addColorStop(1, `rgba(255,50,70,${hurtFlash * 0.4})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  /* HUD */
  hudTime.textContent = mode === "challenge" ? fmtTime(Math.max(0, challengeT)) : fmtTime(t);
  const cdP = 1 - player.sonarCd / sonarCd();
  hudSonarFill.style.width = (cdP * 100).toFixed(1) + "%";
  if (player.sonarCd <= 0) hudSonarWrap.classList.add("ready"); else hudSonarWrap.classList.remove("ready");
  if (player.dashCd <= 0) hudDashDot.classList.add("ready"); else hudDashDot.classList.remove("ready");
}

function drawDarkness() {
  const dc = darkCanvas.getContext("2d");
  if (darkCanvas.width !== W * DPR) { darkCanvas.width = W * DPR; darkCanvas.height = H * DPR; }
  dc.setTransform(DPR, 0, 0, DPR, 0, 0);
  dc.clearRect(0, 0, W, H);
  dc.globalCompositeOperation = "source-over";
  dc.globalAlpha = sonarFlash > 0 ? 0.28 : 1;
  dc.fillStyle = "rgba(2,7,18,0.94)";
  dc.fillRect(0, 0, W, H);
  dc.globalCompositeOperation = "destination-out";

  const LR = lightR();
  const g = dc.createRadialGradient(player.x, player.y, 16, player.x, player.y, LR);
  g.addColorStop(0, "rgba(0,0,0,1)");
  g.addColorStop(0.72, "rgba(0,0,0,0.8)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  dc.fillStyle = g;
  dc.beginPath(); dc.arc(player.x, player.y, LR, 0, 6.29); dc.fill();

  const now = performance.now();
  for (const r of sonarRings) {
    const prog = (now - r.t0) / 900;
    if (prog > 1) continue;
    const rad = 30 + prog * maxR * 1.15;
    const g2 = dc.createRadialGradient(r.x, r.y, Math.max(0, rad - 36), r.x, r.y, rad + 36);
    g2.addColorStop(0, "rgba(0,0,0,0)");
    g2.addColorStop(0.5, "rgba(0,0,0,1)");
    g2.addColorStop(1, "rgba(0,0,0,0)");
    dc.fillStyle = g2;
    dc.beginPath(); dc.arc(r.x, r.y, rad + 36, 0, 6.29); dc.fill();
  }

  dc.globalCompositeOperation = "source-over";
  dc.globalAlpha = 1;

  for (const r of sonarRings) {
    const prog = (now - r.t0) / 900;
    if (prog > 1) continue;
    const rad = 30 + prog * maxR * 1.15;
    const a = 1 - prog;
    ctx.strokeStyle = `rgba(150,225,255,${a * 0.8})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, 6.29); ctx.stroke();
    ctx.strokeStyle = `rgba(150,225,255,${a * 0.3})`;
    ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, 6.29); ctx.stroke();
  }
  sonarRings = sonarRings.filter((r) => (now - r.t0) < 1000);

  ctx.drawImage(darkCanvas, 0, 0, W, H);
}

/* ---------------- 主循环 ---------------- */
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ---------------- 开始 / 重开 / 菜单 ---------------- */
function resetGame() {
  enemies = []; bullets = []; particles = []; popups = []; sonarRings = []; songRings = []; gems = [];
  t = 0; kills = 0; wave = 1; waveT = 0;
  spawnQueue = mode === "challenge" ? 8 : 3;
  spawnTimer = mode === "challenge" ? 0.3 : 0.4;
  challengeT = CHALLENGE_TIME;
  bestNotified = false;
  resetKeys();
  level = 1; xp = 0; xpNeed = 7;
  build = baseBuild();
  player.x = W / 2; player.y = H / 2; player.vx = 0; player.vy = 0;
  player.hp = maxHp(); player.inv = 1; player.sonarCd = 0; player.dashCd = 0; player.dashT = 0;
  player.trail = []; hurtFlash = 0; sonarFlash = 0; shake = 0; songTimer = 2; fishHitCd = 0;
  rebuildFishies();
  hudWave.textContent = "第 1 波";
  hudKills.textContent = "击杀 0";
  hudLevel.textContent = "Lv 1";
  hudXpFill.style.width = "0%";
  renderHearts();
  hudHint.textContent = mode === "challenge" ? `90 秒内击杀 ${CHALLENGE_TARGET} 只！` : "WASD 移动 · 空格 声呐 · Shift 冲刺 · 击杀收集光珠升级";
  hudHint.classList.add("show");
  setTimeout(() => hudHint.classList.remove("show"), 6500);
}
function startGame(nextMode) {
  mode = nextMode || mode || "normal";
  AudioFX.ensure();
  AudioFX.startAmb();
  resetGame();
  state = "playing";
  $("#menu").classList.add("hidden");
  $("#hud").classList.remove("hidden");
  $("#dead").classList.add("hidden");
  $("#levelup").classList.add("hidden");
}
$("#start-btn").addEventListener("click", () => startGame("normal"));
$("#challenge-btn").addEventListener("click", () => startGame("challenge"));
$("#restart-btn").addEventListener("click", () => startGame(mode));
$("#menu-btn").addEventListener("click", () => {
  state = "menu";
  $("#dead").classList.add("hidden");
  $("#hud").classList.add("hidden");
  $("#menu").classList.remove("hidden");
  renderWorkshop();
  renderMenuMeta();
});

/* ---------------- 深潜工坊 ---------------- */
function renderMenuMeta() {
  $("#meta-best").textContent = `${fmtTime(meta.bestTime || 0)} · ${meta.bestKills || 0} 杀`;
  $("#meta-chbest").textContent = meta.bestChallenge || 0;
  $("#meta-chstate").textContent = meta.challengeDate === todayStr() ? "已完成 ✓" : "未完成";
  $("#challenge-btn").classList.toggle("done", meta.challengeDate === todayStr());
}
function renderWorkshop() {
  updateMetaDisplays();
  renderMenuMeta();
  const el = $("#workshop");
  el.innerHTML = "";
  for (const id of WEAPON_IDS) {
    const w = WEAPONS[id];
    if (w.cost === undefined) continue;
    const owned = meta.unlocked.includes(id);
    const item = document.createElement("div");
    item.className = "ws-item" + (owned ? " unlocked" : "");
    if (owned) {
      item.innerHTML = `<span class="ws-icon">${w.icon}</span><span class="ws-name">${w.name}</span><span class="ws-done">已解锁 ✓</span>`;
    } else {
      item.innerHTML = `<span class="ws-icon">${w.icon}</span><span class="ws-name">${w.name}</span><span class="ws-cost">${w.cost} 点</span><button ${meta.pts < w.cost ? "disabled" : ""}>解锁</button>`;
      const btn = item.querySelector("button");
      btn.addEventListener("click", () => {
        meta.pts -= w.cost;
        meta.unlocked.push(id);
        saveMeta();
        AudioFX.ensure(); AudioFX.unlock();
        renderWorkshop();
      });
    }
    el.appendChild(item);
  }
}

/* ================= 深潜打捞收集 ================= */
const CARD_DB = window.CARD_DB || [];
const RARITY_CFG = window.RARITY_CFG || {};
const FREE_PER_DAY = window.FREE_DRAWS_PER_DAY || 5;
const CARD_MAP = Object.fromEntries(CARD_DB.map((c) => [c.id, c]));
const FILTERS = {
  none: "",
  pink: "hue-rotate(320deg) saturate(1.25) brightness(1.06)",
  gold: "sepia(0.55) saturate(1.5) hue-rotate(-15deg) brightness(1.05)",
  night: "hue-rotate(200deg) saturate(0.9) brightness(0.84)",
  mint: "hue-rotate(140deg) saturate(1.12) brightness(1.03)",
};

function todayStr() { const d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }
function refreshDailyFree() {
  const td = todayStr();
  if (meta.freeDate !== td) { meta.freeDate = td; meta.freeLeft = FREE_PER_DAY; saveMeta(); }
}
function totalCards() { return CARD_DB.length; }
function ownedCount() { return Object.keys(meta.cards).filter((id) => CARD_MAP[id]).length; }
function updateMetaDisplays() {
  $("#meta-pts").textContent = `深潜点 ${meta.pts}`;
  $("#meta-tickets").textContent = `打捞券 ${meta.tickets}`;
  $("#meta-collect").textContent = `收集 ${ownedCount()}/${totalCards()}`;
}

/* 抽一张（免费优先，然后扣券） */
function pullOnce() {
  refreshDailyFree();
  const free = meta.freeLeft > 0;
  if (!free && meta.tickets < 1) return null;
  if (free) meta.freeLeft--; else meta.tickets--;
  let rar = null;
  const roll = Math.random();
  let acc = 0;
  for (const [k, v] of Object.entries(RARITY_CFG)) {
    acc += v.rate;
    if (roll < acc) { rar = k; break; }
  }
  meta.pity = (meta.pity || 0) + 1;
  if (meta.pity >= 15) rar = "SSR";
  if (rar === "SSR") meta.pity = 0;
  const pool = CARD_DB.filter((c) => c.rarity === rar);
  const card = pick(pool);
  let isNew = false, dupPts = 0;
  if (meta.cards[card.id]) { dupPts = RARITY_CFG[rar].pts; meta.pts += dupPts; }
  else { meta.cards[card.id] = 1; isNew = true; }
  saveMeta();
  return { card, rar, isNew, dupPts, free };
}

/* 打捞揭示 */
let revealOpen = false;
function showReveal(results) {
  revealOpen = true;
  const el = $("#reveal-cards");
  el.innerHTML = "";
  results.forEach((r, i) => {
    const div = document.createElement("div");
    div.className = "rev-card";
    div.style.animationDelay = (i * 0.09) + "s";
    const c = r.card, rc = RARITY_CFG[r.rar];
    div.style.border = `1.5px solid ${rc.color}`;
    div.style.boxShadow = `0 0 ${r.rar === "SSR" ? 36 : 18}px ${rc.glow}`;
    const inner = c.img
      ? `<img class="rev-img" src="${c.img}" style="filter:${FILTERS[c.filter] || ""}">`
      : `<div class="rev-icon">${c.icon}</div>`;
    div.innerHTML = inner + `
      <div class="rev-rarity" style="color:${rc.color}">${rc.label}</div>
      ${r.isNew ? '<div class="rev-tag">NEW</div>' : `<div class="rev-tag" style="background:rgba(140,200,255,0.92)">+${r.dupPts} 深潜点</div>`}
      <div class="rev-name">${c.name}</div>
      ${c.type === "character" && r.isNew ? '<div class="rev-equip">点击装备</div>' : ""}`;
    if (c.type === "character") {
      div.addEventListener("click", (e) => {
        e.stopPropagation();
        equipCard(c.id);
        const tag = div.querySelector(".rev-equip");
        if (tag) tag.textContent = "已装备 ✓";
      });
    }
    el.appendChild(div);
  });
  const f = document.createElement("div");
  f.className = "rev-flash";
  document.body.appendChild(f);
  setTimeout(() => f.remove(), 1000);
  if (results.some((r) => r.rar === "SSR")) AudioFX.unlock(); else AudioFX.levelup();
  $("#reveal-cards").classList.toggle("multi", results.length > 1);
  $("#reveal").classList.remove("hidden");
  updateSalvage();
  /* 图鉴即时刷新 + 新卡高亮 */
  renderAlbum(results.filter((r) => r.isNew).map((r) => r.card.id));
}
$("#reveal").addEventListener("click", () => {
  if (!revealOpen) return;
  revealOpen = false;
  $("#reveal").classList.add("hidden");
});

/* 打捞站面板 */
function openSalvage() {
  refreshDailyFree();
  renderAlbum();
  updateSalvage();
  $("#salvage").classList.remove("hidden");
}
function closeSalvage() { $("#salvage").classList.add("hidden"); updateMetaDisplays(); }
function updateSalvage() {
  $("#salvage-tickets").textContent = meta.tickets;
  $("#salvage-free").textContent = `${meta.freeLeft}/${FREE_PER_DAY}`;
  $("#salvage-collect").textContent = `${ownedCount()}/${totalCards()}`;
  const free = meta.freeLeft > 0;
  $("#draw-one").textContent = free ? `单抽 · 今日免费（剩 ${meta.freeLeft}）` : "单抽 · 1 券";
  $("#draw-one").disabled = !free && meta.tickets < 1;
  $("#draw-ten").disabled = meta.tickets < 10;
}
function renderAlbum(freshIds = []) {
  const el = $("#album");
  el.innerHTML = "";
  for (const c of CARD_DB) {
    const owned = !!meta.cards[c.id];
    const div = document.createElement("div");
    div.className = "alb-card " + (owned ? "owned" : "locked") + (meta.equipped === c.id ? " equipped" : "") + (freshIds.includes(c.id) ? " fresh" : "");
    const rc = RARITY_CFG[c.rarity];
    if (owned) {
      div.innerHTML = (c.img ? `<img src="${c.img}" style="filter:${FILTERS[c.filter] || ""}">` : `<div class="alb-icon">${c.icon}</div>`)
        + `<div class="alb-rarity" style="color:${rc.color}">${rc.label}</div><div class="alb-name">${c.name}</div>`;
      if (c.type === "character") {
        div.title = "点击装备此皮肤";
        div.addEventListener("click", () => equipCard(c.id));
      }
    } else {
      div.innerHTML = `<div class="alb-new">???</div><div class="alb-name">未获得</div>`;
    }
    el.appendChild(div);
  }
}

/* 换装：应用到菜单与结算立绘 */
function applyEquippedSkin() {
  const c = CARD_MAP[meta.equipped] || CARD_DB[0];
  if (!c || !c.img) return;
  const f = FILTERS[c.filter] || "";
  $("#menu-portrait").src = c.img;
  $("#menu-portrait").style.filter = "drop-shadow(0 12px 46px rgba(30,120,220,0.5))" + (f ? " " + f : "");
  $("#dead-portrait").src = c.img;
  $("#dead-portrait").style.filter = "drop-shadow(0 8px 30px rgba(30,120,220,0.4))" + (f ? " " + f : "");
  /* 打捞站内预览同步 + 菜单装扮名 */
  $("#salvage-preview-img").src = c.img;
  $("#salvage-preview-img").style.filter = f || "";
  $("#salvage-preview-name").textContent = c.name;
  $("#menu-outfit").textContent = "当前装扮：" + c.name;
}
let toastTimer = null;
function showToast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.classList.remove("hidden", "fade");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("fade"), 1400);
  toastTimer = setTimeout(() => t.classList.add("hidden"), 2000);
}
function equipCard(id) {
  meta.equipped = id;
  saveMeta();
  applyEquippedSkin();
  renderAlbum();
  AudioFX.ensure();
  AudioFX.gem();
  showToast("已装备：" + CARD_MAP[id].name);
}

/* 按钮 */
$("#salvage-btn").addEventListener("click", () => { AudioFX.ensure(); openSalvage(); });
$("#salvage-close").addEventListener("click", closeSalvage);
$("#draw-one").addEventListener("click", () => {
  AudioFX.ensure();
  const r = pullOnce();
  if (r) showReveal([r]);
});
$("#draw-ten").addEventListener("click", () => {
  AudioFX.ensure();
  const results = [];
  for (let i = 0; i < 10; i++) {
    const r = pullOnce();
    if (r) results.push(r); else break;
  }
  if (results.length) showReveal(results);
});

/* 启动初始化：清理已下架卡的装备状态 */
if (!CARD_MAP[meta.equipped] || CARD_MAP[meta.equipped].type !== "character") {
  const firstChar = CARD_DB.find((c) => c.type === "character");
  if (firstChar) { meta.equipped = firstChar.id; saveMeta(); }
}
refreshDailyFree();
renderWorkshop();
updateMetaDisplays();
applyEquippedSkin();

/* ---------------- 调试钩子 ---------------- */
window.__dbg = {
  phase: () => state,
  stats: () => ({
    time: +t.toFixed(1), kills, wave, level, xp, xpNeed,
    enemies: enemies.length, bullets: bullets.length, gems: gems.length, sonar: sonarCount, hp: player.hp,
    build: JSON.parse(JSON.stringify(build)),
  }),
  meta: () => JSON.parse(JSON.stringify(meta)),
  killPlayer: () => { if (state === "playing") { player.inv = 0; player.hp = 1; hurtPlayer(999); } },
  spawnNow: (n = 2) => { while (n-- > 0) spawnEnemy(); },
  spawnNear: (n = 3) => {
    while (n-- > 0) {
      spawnEnemy();
      const e = enemies[enemies.length - 1];
      if (e) { e.x = player.x + rand(-160, 160); e.y = player.y + rand(-160, 160); }
    }
  },
  giveXp: (n) => { for (let i = 0; i < n; i++) gainXp(1); },
  god: (s = 60) => { player.inv = s; },
  setMeta: (pts, unlocked) => { meta = { pts, unlocked }; saveMeta(); },
  step: (frames = 60) => { let n = frames; while (n-- > 0) update(1 / 60); },
  mode: () => mode,
  setChallengeT: (s) => { challengeT = s; },
  setBest: (t2, k) => { meta.bestTime = t2; meta.bestKills = k; saveMeta(); },
  giveTickets: (n) => { meta.tickets += n; saveMeta(); },
  forcePlay: () => { $("#levelup").classList.add("hidden"); cards = []; state = "playing"; },
  pull: (n = 1) => { const out = []; for (let i = 0; i < n; i++) out.push(pullOnce()); return out; },
  resetMeta: () => { meta = { pts: 0, unlocked: [], tickets: 0, freeDate: "", freeLeft: 0, cards: {}, equipped: "whale_abyss", pity: 0 }; saveMeta(); },
};
