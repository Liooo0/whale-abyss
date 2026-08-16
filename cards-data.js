/* ============================================================
   卡池数据 · Mod 友好设计
   —— 想加新卡：改这个文件 + 在 assets/ 放一张图
   —— 换皮：直接替换 assets/ 同名图片
   —— 设计原则：每张装备卡必须有独立的立绘。没有新立绘，宁可不加卡。
   rarity: R / SR / SSR
   type: character（可装备）| scene（仅收藏）| weapon（武器图鉴）
   ============================================================ */
window.CARD_DB = [
  /* ---- SSR：独立立绘 ---- */
  { id: "whale_abyss", name: "鲸鱼娘 · 深渊回响", rarity: "SSR", type: "character", img: "assets/whale-full.png", filter: "none", desc: "深蓝星语的主视觉立绘，也是她等你的样子。" },
  { id: "whale_maid",   name: "鲸鱼娘 · 深蓝女仆", rarity: "SSR", type: "character", img: "assets/whale-maid.png", filter: "none", desc: "深海女仆装束，认真值勤时的她。" },

  /* ---- SR：独立立绘 ---- */
  { id: "whale_origin", name: "鲸鱼娘 · 概念原画", rarity: "SR", type: "character", img: "assets/whale-origin.png", filter: "none", desc: "最初的概念设计稿，青涩的模样。" },
  { id: "whale_bigfish",name: "鲸鱼娘 · 蓝色大肥鱼", rarity: "SR", type: "scene", img: "assets/whale-bigfish.png", filter: "none", desc: "社区同人：吃白饭的蓝色大肥鱼（误）。" },

  /* ---- R：武器图鉴 ---- */
  { id: "w_bubble", name: "泡泡连射 · 图鉴", rarity: "R", type: "weapon", icon: "🫧", desc: "自动追踪的泡泡，深海最温柔的武器。" },
  { id: "w_sonar",  name: "声呐脉冲 · 图鉴", rarity: "R", type: "weapon", icon: "📡", desc: "黑暗中的眼睛，也是全场范围的冲击。" },
  { id: "w_fish",   name: "鱼群环绕 · 图鉴", rarity: "R", type: "weapon", icon: "🐟", desc: "环绕身边的小鱼群，最忠诚的护卫。" },
  { id: "w_song",   name: "鲸歌脉冲 · 图鉴", rarity: "R", type: "weapon", icon: "🐋", desc: "以鲸歌为武器，波纹所及之处皆是她的领域。" },
];

/* 稀有度配置（无 N 卡：宁缺毋滥） */
window.RARITY_CFG = {
  R:   { label: "R",   color: "#5ad7ff", glow: "rgba(90,215,255,0.45)",   pts: 20,  rate: 0.58 },
  SR:  { label: "SR",  color: "#b58aff", glow: "rgba(181,138,255,0.55)",  pts: 40,  rate: 0.32 },
  SSR: { label: "SSR", color: "#ffd98a", glow: "rgba(255,217,138,0.7)",   pts: 80,  rate: 0.10 },
};

/* 每日免费打捞次数 */
window.FREE_DRAWS_PER_DAY = 5;
