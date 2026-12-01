// v0.2 · 零件数据层（对接 机甲-策划 docs/parts_catalog.json v0.2.0）
// 优先 fetch('docs/parts_catalog.json')；失败时回退 src/catalog_fallback.js（同一份 JSON 的打包副本）。
// 品质缩放：stat × scale(m, part.scaling[stat])，mul / soft / div / none；词缀按 rarityTiers[t].affixes 从 affixPool 抽取。
import FALLBACK from './catalog_fallback.js';

/** 引擎内部槽位名（catalog defaultLoadouts 用 leftArm/rightArm，这里统一成下划线） */
export const SLOTS = ['legs', 'torso', 'head', 'left_arm', 'right_arm', 'backpack'];
export const HANDS = ['left_arm', 'right_arm'];
const LOADOUT_KEY = { legs: 'legs', torso: 'torso', head: 'head', backpack: 'backpack', leftArm: 'left_arm', rightArm: 'right_arm' };
export const SLOT_INFO = {
  legs: { name: '脚', short: 'LEG', icon: '⏃' }, torso: { name: '身体', short: 'BODY', icon: '⬢' }, head: { name: '头部', short: 'HEAD', icon: '◉' },
  left_arm: { name: '左手', short: 'L', icon: '◧' }, right_arm: { name: '右手', short: 'R', icon: '◨' }, backpack: { name: '背包', short: 'PACK', icon: '⧉' },
};
export const FIRE_MODE_NAME = { auto: '连射', shotgun: '霰弹', beam: '光束', spinup: '转管', lockon: '锁定导弹', melee: '近战连斩', guard: '护盾' };

export const catalog = { data: null, source: 'none', byId: {}, tiers: {}, tierList: [] };

function install(data, source) {
  catalog.data = data; catalog.source = source;
  catalog.byId = Object.fromEntries(data.parts.map((p) => [p.id, p]));
  catalog.tierList = data.rarityTiers.map((t) => t.id);
  catalog.tiers = Object.fromEntries(data.rarityTiers.map((t) => [t.id, t]));
  catalog.loadouts = Object.fromEntries((data.defaultLoadouts || []).map((l) => [l.id, l]));
}
install(FALLBACK, 'builtin-fallback');

/** 加载策划零件表（失败时保留内置兜底） */
export async function loadCatalog(url = 'docs/parts_catalog.json') {
  if (!url || url === 'none') { install(FALLBACK, 'builtin-fallback'); return catalog; }
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    if (!Array.isArray(j.parts) || !Array.isArray(j.rarityTiers)) throw new Error('字段缺失 parts[] / rarityTiers[]');
    install(j, `json:${url} v${j.version}`);
  } catch (e) {
    console.info('[parts] parts_catalog.json 不可用，使用内置兜底：', e.message);
    install(FALLBACK, 'builtin-fallback');
  }
  return catalog;
}

// ---------------- 品质缩放 / 词缀 ----------------
export function scaleStat(v, mode, m) {
  if (typeof v !== 'number') return v;
  switch (mode) {
    case 'mul': return v * m;
    case 'soft': return v * (1 + (m - 1) * 0.25);
    case 'div': return v / Math.sqrt(m);
    default: return v;
  }
}
const slotPool = (p) => (p.slot === 'arm' ? 'arm' : p.slot);
function rollAffixes(def, tier, rnd) {
  const out = [], A = catalog.data.affixPool || {}, want = tier.affixes || {};
  for (const kind of ['minor', 'major']) {
    for (let n = 0; n < (want[kind] || 0); n++) {
      const pool = (A[kind] || []).filter((a) => a.slots.includes(slotPool(def)) && !(a.excludeFireModes || []).includes(def.behavior?.fireMode) && !out.some((o) => o.id === a.id));
      if (pool.length) out.push({ ...pool[Math.floor(rnd() * pool.length)], kind });
    }
  }
  return out;
}

let uidN = 0;
/** 实例化零件：{ uid, id, slot, rarity, stats(已缩放), affixes[], mods(词缀合计), def } */
export function makePart(id, rarity = 'common', { affixes = null, rnd = Math.random } = {}) {
  const def = catalog.byId[id]; if (!def) return null;
  const tier = catalog.tiers[rarity] || catalog.tiers.common, m = tier.multiplier;
  const stats = {};
  for (const [k, v] of Object.entries(def.stats || {})) stats[k] = scaleStat(v, def.scaling?.[k] || 'none', m);
  const aff = affixes ?? rollAffixes(def, tier, rnd);
  const mods = {};
  for (const a of aff) for (const [k, v] of Object.entries(a.mod || {})) mods[k] = (mods[k] || 0) + v;
  return { uid: ++uidN, id, slot: def.slot, rarity, name: def.name, archetype: def.archetype, stats, affixes: aff, mods, def, legendary: !!tier.affixes?.legendary, fireMode: def.behavior?.fireMode || null };
}

/** catalog.defaultLoadouts[id] → { legs, torso, head, left_arm, right_arm, backpack } */
export function defaultLoadout(id) {
  const L = catalog.loadouts[id] || catalog.data.defaultLoadouts[0];
  const out = {};
  for (const [k, pid] of Object.entries(L.parts)) out[LOADOUT_KEY[k] || k] = makePart(pid, L.rarity || 'common', { affixes: [] });
  return out;
}
export const loadoutIds = () => (catalog.data.defaultLoadouts || []).map((l) => l.id);

// ---------------- 掉落抽取（dropRules）----------------
export function waveBand(wave) { return wave <= 2 ? '1-2' : wave <= 4 ? '3-4' : wave <= 6 ? '5-6' : '7+'; }
/** P(p, t) ∝ slotWeights[slot] × dropWeight × waveWeights[t][band] × rarityWeights[t]；minRarity 用于保底/精英 */
export function rollDrop(wave = 1, { minRarity = null, equip = null, rnd = Math.random } = {}) {
  const D = catalog.data.dropRules, band = waveBand(wave);
  const minIdx = minRarity ? catalog.tierList.indexOf(minRarity) : 0;
  const pick = () => {
    const opts = [];
    for (const p of catalog.data.parts) {
      const sw = D.slotWeights[slotPool(p)] ?? 10;
      for (const t of catalog.data.rarityTiers) {
        if (catalog.tierList.indexOf(t.id) < minIdx) continue;
        const w = sw * (p.dropWeight ?? 1) * (t.waveWeights?.[band] ?? 0) * (p.rarityWeights?.[t.id] ?? 1);
        if (w > 0) opts.push([p.id, t.id, w]);
      }
    }
    if (!opts.length) return [catalog.data.parts[0].id, minRarity || 'common'];
    let x = rnd() * opts.reduce((a, o) => a + o[2], 0);
    for (const o of opts) if ((x -= o[2]) <= 0) return o;
    return opts[opts.length - 1];
  };
  let [id, t] = pick();
  // 去重：和当前装备同 id 且品质不高于当前 → 重抽 duplicateReroll 次
  for (let i = 0; i < (D.duplicateReroll ?? 1) && equip; i++) {
    const cur = Object.values(equip).find((e) => e && e.id === id);
    if (cur && catalog.tierList.indexOf(t) <= catalog.tierList.indexOf(cur.rarity)) [id, t] = pick(); else break;
  }
  return makePart(id, t, { rnd });
}

// ---------------- 显示 / 对比 ----------------
export const tierOf = (p) => catalog.tiers[p?.rarity] || catalog.tiers.common;
export const isWeapon = (p) => p?.slot === 'arm';
export function partKind(p) {
  if (!p) return '—';
  const b = p.def.behavior || {};
  if (p.slot === 'arm') return FIRE_MODE_NAME[b.fireMode] || b.fireMode;
  if (p.slot === 'head') return b.active?.name || '';
  if (p.slot === 'backpack') return b.shift?.name ? `${{ jet: '喷射', dash: '冲刺', auto_weapon: '自动武装' }[b.type] || b.type} · ${b.shift.name}` : b.type;
  if (p.slot === 'torso') return '被动 · ' + (b.passive?.name || '—');
  if (p.slot === 'legs') return b.special?.desc ? ({ biped: '标准双足', digitigrade: '反关节', heavy: '重装', hover: '悬浮' }[b.type] || b.type) : '';
  return '';
}
/** 武器期望单手 DPS（对比卡用；含 DMG_SCALE） */
export function weaponDps(p) {
  const s = p?.stats; if (!s) return 0;
  const dm = 1 + (p.mods.dmgMul || 0), rm = 1 + (p.mods.fireRateMul || 0);
  switch (p.fireMode) {
    case 'auto': return s.dmg * s.fireRate * dm * rm;
    case 'shotgun': return s.dmg * (s.pellets + (p.mods.projectiles || 0)) * s.fireRate * dm * rm;
    case 'beam': return ((s.dmgPerTickMin + s.dmgPerTickMax) / 2) / s.tick * dm;
    case 'spinup': return s.dmg * (s.fireRateMin + s.fireRateMax) / 2 * dm * rm;
    case 'lockon': return (s.dmg + s.splashDmg * 0.5) * s.maxLocks / (s.cooldown + s.maxLocks * s.lockTime) * dm;
    case 'melee': return (s.dmg1 + s.dmg2 + s.dmg3) / 1.25 * dm * rm;
    case 'guard': return s.bashDmg / s.bashCooldown * dm;
    default: return 0;
  }
}
const f0 = (v) => String(Math.round(v)), f1 = (v) => String(Math.round(v * 10) / 10), pct = (v) => Math.round(v * 100) + '%';
/** 关键属性：[标签, 数值, 越大越好, 格式化] */
export function partStats(p) {
  if (!p) return [];
  const s = p.stats;
  switch (p.slot) {
    case 'legs': return [['移速', s.speed, true, f0], ['跳高', (s.jumpVz * s.jumpVz) / (2 * 760) + (s.hoverZ || 0), true, f1], ['稳定', s.stability, true, f1], ['转向', s.turnRate, true, f0]];
    case 'torso': return [['HP', s.hpMax + (p.mods.hpMax || 0), true, f0], ['护盾', s.shieldMax || 0, true, f0], ['减伤', s.armorPct || 0, true, pct], ['移速', s.moveMul ?? 1, true, (v) => '×' + f1(v)]];
    case 'head': return [['冷却', s.cooldown, false, (v) => f1(v) + 's'], ['持续', s.duration ?? s.stun ?? s.decoyTime ?? s.maxHold ?? 0, true, (v) => f1(v) + 's'], ['范围', s.range ?? s.radius ?? s.tauntRadius ?? 0, true, f0]];
    case 'backpack': return [['能量', s.energyMax + (p.mods.energyMax || 0), true, f0], ['回复', s.energyRegen, true, (v) => f0(v) + '/s'], ['推力', s.thrust || 0, true, f0]];
    default: {
      const range = s.range ?? s.lockRange ?? s.reach3 ?? s.reach ?? 0;
      const heat = s.heatMax ? (s.heatMax / (s.heatPerSec ?? s.heatPerSecAtMax ?? 1)) : null;
      return [['DPS', weaponDps(p), true, f0], ['射程', range, true, f0], heat ? ['过热', heat, true, (v) => f1(v) + 's'] : ['冷却', s.cooldown ?? s.bashCooldown ?? (1 / (s.fireRate || 1)), false, (v) => f1(v) + 's']];
    }
  }
}
/** 当前 vs 地面零件：[{label, cur, next, diff, better}] */
export function compareParts(cur, next) {
  const a = partStats(cur), b = partStats(next);
  return b.map(([label, nv, up, fmt]) => {
    const m = a.find((r) => r[0] === label), cv = m ? m[1] : null;
    const d = cv == null ? 0 : nv - cv, eps = Math.abs(d) < 1e-6;
    return { label, cur: cv == null ? '—' : fmt(cv), next: fmt(nv), diff: eps ? '' : (d > 0 ? '+' : '−') + fmt(Math.abs(d)).replace(/^×/, ''), better: eps ? 0 : (d > 0) === up ? 1 : -1 };
  });
}
