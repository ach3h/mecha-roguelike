"""v0.2 验收自测：临时 HTTP 服务 → 无头 Chrome（/usr/bin/google-chrome）
→ 0 console error / 0 pageerror / 0 warning / 0 失败请求
→ v0.2 美术 PNG 全量加载（24 零件 + emissive + 无人机 + 补给舱 4 态 + 掉落模块 + 品质特效 + 22 HUD 图标）
→ 上身合成 vs 美术参考条逐像素比对（A/B/C）+ 4×4×4×7×7 跨风格挂点接触校验（0 悬空）
→ HUD / 7 种武器模式 / 5 种头部技能 / 背包 3+ 模式 / 跳跃高度 / 空投→裂纹→开箱→对比→换装
→ 手机竖屏 390×844 / 横屏 844×390 多点触控 + 按钮 / 对比卡 / 换装按钮无重叠
→ previews/v02-0*.png → 关闭服务。
用法: /workspace/pwvenv/bin/python tools/verify.py
"""
import functools, http.server, json, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'previews')
PORT = int(os.environ.get('PORT', '8777'))
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
os.makedirs(OUT, exist_ok=True)
COMPOSE_JS = open(os.path.join(ROOT, 'tools', 'compose_check.js'), encoding='utf-8').read()

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd

# v0.2 美术资源检查：每个 manifest 条目都必须是真实 PNG（source = png:...）
ART_JS = '''(() => {
  const A = MECHA.assets, S = A.stacks, M = A.manifest, bad = [], out = { parts: 0, masks: 0 };
  for (const [id, d] of Object.entries(M.parts)) { if (id.startsWith('_')) continue; const st = S['part:' + id];
    if (!st || !String(st.source).startsWith('png:')) bad.push('part ' + id); else out.parts++; if (st?.mask) out.masks++; }
  out.catalogIdsCovered = MECHA.catalog.data.parts.every(p => S['part:' + p.id]?.source?.startsWith('png:'));
  out.drone = S['drone:pack_wraith_drones']?.source || 'MISSING';
  for (const k of ['chest', 'chest_crack66', 'chest_crack33', 'chest_open', 'drop_common', 'drop_rare', 'drop_epic', 'drop_legendary']) { const st = S['loot:' + k]; out[k] = st ? st.source + ` ${st.w}x${st.h}x${st.count} s${st.scale}` : 'MISSING'; if (!st || !String(st.source).startsWith('png:')) bad.push('loot ' + k); }
  for (const k of ['rarityBeam', 'groundRing', 'hoverHalo']) { const v = A.vfx[k]; out['vfx ' + k] = !!(v && v.img && v.img.naturalWidth); if (!out['vfx ' + k]) bad.push('vfx ' + k); }
  out.rarityFx = !!A.rarityFx; out.hudIcons = Object.keys(A.hud.icons).length; out.hudIconsExpected = Object.keys(M.hud.icons).length; out.cdSweep = !!A.hud.cdSweep?.img;
  if (out.hudIcons !== out.hudIconsExpected) bad.push('hud icons');
  out.procedural = A.report.filter(r => r.includes('procedural'));
  out.bad = bad; return out;
})()'''

# 跨风格挂点校验：任意 torso × (head / backpack / 左右手 × 全部帧) 至少 1 个面接触身体或已挂部件 = 0 悬空
FLOAT_JS = '''async () => {
  const A = await import('/src/assets.js'), P = await import('/src/parts.js');
  const ids = (slot) => P.catalog.data.parts.filter(p => p.slot === slot).map(p => p.id);
  const vox = (st, pl, frame) => { // 返回 Set("x,y,z")（合成条坐标）
    const c = document.createElement('canvas'); c.width = st.canvas.width; c.height = st.canvas.height; const x = c.getContext('2d'); x.drawImage(st.canvas, 0, 0);
    const d = x.getImageData(0, frame * st.h, st.canvas.width, st.h).data, W = st.canvas.width, s = new Set();
    for (let i = 0; i < st.count; i++) for (let yy = 0; yy < st.h; yy++) for (let xx = 0; xx < st.w; xx++) {
      if (d[(yy * W + i * st.w + xx) * 4 + 3] === 0) continue;
      const X = 32 + pl.dx + xx, Y = pl.mirror ? 32 - (pl.dy + yy) - 1 : 32 + pl.dy + yy; s.add(X + ',' + Y + ',' + (pl.L0 + i));
    } return s; };
  const touches = (child, body) => { for (const k of child) { const [x, y, z] = k.split(',').map(Number);
    for (const [a, b, c] of [[0,0,0],[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) if (body.has((x+a)+','+(y+b)+','+(z+c))) return true; } return false; };
  let checked = 0; const floating = [];
  for (const t of ids('torso')) {
    const tst = A.partArt(t);
    for (let tf = 0; tf < (tst.frames || 1); tf++) {
      const body = vox(tst, A.partPlacement('torso', tst, tst), tf);
      for (const slot of ['head', 'backpack', 'left_arm', 'right_arm']) for (const id of ids(slot === 'left_arm' || slot === 'right_arm' ? 'arm' : slot)) {
        const st = A.partArt(id); for (let f = 0; f < (st.frames || 1); f++) { checked++; if (!touches(vox(st, A.partPlacement(slot, st, tst), f), body)) floating.push(`${t}#${tf}+${slot}:${id}#${f}`); }
      }
    }
  }
  return { checked, floating };
}'''

LAYOUT_JS = '''((ids) => {
  const r = {}; for (const id of ids) { const el = document.getElementById(id); if (!el || el.classList.contains('hidden') || !el.offsetParent && getComputedStyle(el).position !== 'fixed') continue; const b = el.getBoundingClientRect(); if (!b.width) continue; r[id] = [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; }
  const ks = Object.keys(r), hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const overlaps = []; for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) if (hit(r[ks[i]], r[ks[j]])) overlaps.push(ks[i] + '×' + ks[j]);
  const W = innerWidth, H = innerHeight, off = ks.filter(id => r[id][0] < 0 || r[id][1] < 0 || r[id][2] > W || r[id][3] > H);
  const btns = ks.filter(k => k.startsWith('btn') || k.startsWith('stick')); let minGap = 1e9;
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) { const a = r[btns[i]], b = r[btns[j]]; const gx = Math.max(0, Math.max(a[0], b[0]) - Math.min(a[2], b[2])), gy = Math.max(0, Math.max(a[1], b[1]) - Math.min(a[3], b[3])); minGap = Math.min(minGap, Math.max(gx, gy)); }
  return { visible: ks, overlaps, offscreen: off, minButtonGapPx: minGap, rects: r };
})'''

HUD_JS = '''(() => {
  const s = [...document.querySelectorAll('#slots .slot')].map(el => ({ slot: el.dataset.slot, icon: el.dataset.icon || null, rc: el.style.getPropertyValue('--rc'), keyImg: !!el.querySelector('.key img'), label: el.querySelector('.lb').textContent }));
  const hud = getComputedStyle(document.getElementById('hud'));
  return { slots: s, hudBg: hud.backgroundColor, backdrop: hud.backdropFilter || hud.webkitBackdropFilter, bars: !!document.getElementById('bars').width,
           packLabel: document.getElementById('packLbl').textContent + ' ' + document.getElementById('packSub').textContent, packColor: document.getElementById('btnPack').style.getPropertyValue('--pc'),
           skillLabel: document.getElementById('skillLbl').textContent, keyhint: document.getElementById('keyhint').textContent };
})()'''

def main():
    httpd = serve(); errors, warns, failed = [], [], []; R = {}
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required'])
            def open_page(url, vp, touch=False, dpr=1):
                ctx = browser.new_context(viewport=vp, has_touch=touch, is_mobile=touch, device_scale_factor=dpr)
                pg = ctx.new_page()
                pg.on('console', lambda m: errors.append(f'[console.{m.type}] {m.text}') if m.type == 'error' else (warns.append(m.text) if m.type == 'warning' else None))
                pg.on('pageerror', lambda e: errors.append(f'[pageerror] {e}'))
                pg.on('requestfailed', lambda q: failed.append(q.url))
                pg.on('response', lambda r: failed.append(f'{r.status} {r.url}') if r.status >= 400 else None)
                pg.goto(url); pg.wait_for_function('window.MECHA && window.MECHA.game', timeout=15000); pg.wait_for_timeout(400)
                pg.evaluate('MECHA.game.player.invuln = 1e9')
                return ctx, pg
            ev = lambda pg, js, arg=None: pg.evaluate(js, arg) if arg is not None else pg.evaluate(js)
            def equip(pg, mx, rar=None):
                return ev(pg, '''async ([mx, rar]) => { const P = await import('/src/parts.js'); const g = MECHA.game, p = g.player, R = ['common', 'rare', 'epic', 'legendary']; let i = 0;
                  for (const [s, id] of Object.entries(mx)) p.equip[s] = P.makePart(id, rar || R[(i++) % 4]); g.applyLoadout('verify'); return Object.fromEntries(Object.entries(p.equip).map(([k, v]) => [k, v.id + ':' + v.rarity])); }''', [mx, rar])
            def sample_max(pg, ms, expr):
                return ev(pg, f'() => new Promise(res => {{ let m = -1e9; const t0 = performance.now(); const f = () => {{ m = Math.max(m, {expr}); if (performance.now() - t0 < {ms}) requestAnimationFrame(f); else res(Math.round(m * 10) / 10); }}; f(); }})')
            def aim_at(pg, wx, wy, wz=10):
                x, y = ev(pg, f'(() => {{ const r = MECHA.renderer, [sx, sy] = r.cam.project({wx}, {wy}, {wz}, r.ox, r.oy), k = innerWidth / r.canvas.width; return [sx * k, sy * k]; }})()')
                pg.mouse.move(x, y); return x, y
            def clear(pg): ev(pg, 'MECHA.game.spawnQueue = []; MECHA.game.enemies = []; MECHA.game.bullets = []; MECHA.game.waveBreak = 1e9; MECHA.game.waveTimer = 1e9; if (window.HOME) { const p = MECHA.game.player; p.x = HOME[0]; p.y = HOME[1]; p.z = 0; p.vx = p.vy = p.vz = 0; }')

            # ================= 桌面 =================
            ctx, pg = open_page(f'http://127.0.0.1:{PORT}/index.html?touch=0&loadout=A&seed=3', {'width': 1280, 'height': 720})
            ev(pg, 'window.HOME = [MECHA.game.player.x, MECHA.game.player.y]')  # 出生点（中央着陆坪，开阔）
            R['art'] = ev(pg, ART_JS)
            R['compose_vs_art_reference'] = ev(pg, COMPOSE_JS)
            R['mix_floating_check'] = ev(pg, FLOAT_JS)
            R['catalog_source'] = ev(pg, 'MECHA.catalog.source')
            # A/B/C 数值 + 跳跃高度（腿部基础跳，不按 Shift）
            stats = {}
            for L in ['A', 'B', 'C']:
                ev(pg, f"MECHA.game.applyPreset('{L}', true)"); clear(pg); pg.wait_for_timeout(150)
                st = ev(pg, '(() => { const p = MECHA.game.player; return { hp: p.maxHp, speed: Math.round(p.st.speed), pack: p.st.packType, skill: p.st.skill, legs: p.equip.legs.id, upperZ: p.upperZ }; })()')
                ev(pg, 'MECHA.game.player.energy = MECHA.game.player.energyMax')
                pg.keyboard.down('Space'); pg.wait_for_timeout(60); pg.keyboard.up('Space')
                st['jumpApex'] = sample_max(pg, 1400, 'MECHA.game.player.z')
                stats[L] = st
            R['loadouts'] = stats
            # 喷射背包：按住 Space 推力，上限 72
            ev(pg, "MECHA.game.applyPreset('A', true)"); clear(pg); ev(pg, 'MECHA.game.player.energy = MECHA.game.player.energyMax = 999')
            pg.keyboard.down('Space'); jet = sample_max(pg, 3000, 'MECHA.game.player.z'); pg.keyboard.up('Space'); pg.wait_for_timeout(1800)
            R['jetpack_hold_space_max_z'] = jet
            ev(pg, 'MECHA.game.player.energyMax = 100; MECHA.game.player.energy = 100')

            # ---- 武器：7 种开火模式（左右手同装，打冻结的重甲靶） ----
            weapons = {}
            for wid in ['arm_pulse_rifle', 'arm_scatter_cannon', 'arm_lance_beam', 'arm_gatling', 'arm_micro_missile', 'arm_hf_blade', 'arm_riot_shield']:
                clear(pg); equip(pg, {'left_arm': wid, 'right_arm': wid}, 'rare')
                ev(pg, '''(() => { const g = MECHA.game, p = g.player; p.x = HOME[0]; p.y = HOME[1]; p.z = 0; p.vx = p.vy = 0; g.telemetry = {};
                  const near = %s; const e = g.spawnEnemy('heavy', [p.x + near, p.y - 4]); e.state = 'live'; e.z = 0; e.vz = 0; e.cd = 99; e.frozen = true; e.def = { ...e.def, speed: 0 }; e.hp = e.maxHp = 1e6; })()''' % ('22' if wid in ('arm_hf_blade', 'arm_riot_shield') else '90'))
                ex, ey = ev(pg, '[MECHA.game.enemies[0].x, MECHA.game.enemies[0].y]'); aim_at(pg, ex, ey, 10); pg.wait_for_timeout(60)
                if wid == 'arm_riot_shield':  # 按住 ≥0.2s 举盾，轻点 = 盾击
                    ev(pg, 'MECHA.game.forceFire = { left_arm: true }'); pg.wait_for_timeout(500); guard = ev(pg, 'MECHA.game.player.arms.left_arm.guard'); ev(pg, 'MECHA.game.forceFire = null')
                    pg.wait_for_timeout(150); ev(pg, 'MECHA.game.forceFire = { right_arm: true }'); pg.wait_for_timeout(70); ev(pg, 'MECHA.game.forceFire = null'); pg.wait_for_timeout(500)
                else:
                    ev(pg, 'MECHA.game.forceFire = { left_arm: true, right_arm: true }'); pg.wait_for_timeout(1500); ev(pg, 'MECHA.game.forceFire = null'); pg.wait_for_timeout(900)
                    guard = None
                T = ev(pg, 'MECHA.game.telemetry')
                weapons[wid] = {k: (round(v, 1) if isinstance(v, float) else v) for k, v in T.items() if k.startswith(('mode_', 'shots_', 'hits_', 'missiles', 'locks', 'beamTicks', 'bladeHits', 'guards', 'bashes', 'overheats'))}
                if guard is not None: weapons[wid]['guardRaised'] = guard
            R['weapons'] = weapons
            # 真实鼠标键位：LMB = 左手、RMB = 右手、L 切换联动（LMB 同时开两手远程）
            clear(pg); equip(pg, {'left_arm': 'arm_pulse_rifle', 'right_arm': 'arm_pulse_rifle'}, 'common'); ev(pg, 'MECHA.game.player.x = HOME[0]; MECHA.game.player.y = HOME[1]; MECHA.game.linked = false')
            pg.mouse.move(900, 300); pg.mouse.click(900, 300); pg.wait_for_timeout(200)
            mouse = {}
            for name, btns in [('LMB', ['left']), ('RMB', ['right'])]:
                ev(pg, 'MECHA.game.telemetry = {}')
                for bt in btns: pg.mouse.down(button=bt)
                pg.wait_for_timeout(700)
                for bt in btns: pg.mouse.up(button=bt)
                T = ev(pg, 'MECHA.game.telemetry'); mouse[name] = {'left': T.get('shots_left_arm', 0), 'right': T.get('shots_right_arm', 0)}
            pg.keyboard.press('l'); pg.wait_for_timeout(100); ev(pg, 'MECHA.game.telemetry = {}')
            pg.mouse.down(button='left'); pg.wait_for_timeout(700); pg.mouse.up(button='left')
            T = ev(pg, 'MECHA.game.telemetry'); mouse['LMB_linked'] = {'left': T.get('shots_left_arm', 0), 'right': T.get('shots_right_arm', 0), 'linked': ev(pg, 'MECHA.game.linked')}
            pg.keyboard.press('l')
            R['mouse_split_hands'] = mouse
            R['fire_modes_seen'] = sorted({k[5:] for w in weapons.values() for k in w if k.startswith('mode_')} | ({'guard'} if weapons['arm_riot_shield'].get('guardRaised') else set()))
            R['split_hands_ok'] = all(('shots_left_arm' in w and 'shots_right_arm' in w) for k, w in weapons.items() if k in ('arm_pulse_rifle', 'arm_scatter_cannon', 'arm_gatling', 'arm_micro_missile'))

            # ---- 头部技能 ×5 ----
            skills = {}
            for hid in ['head_vanguard_scanner', 'head_bulwark_emp', 'head_wraith_phantom', 'head_tactical_salvo', 'head_chrono_core']:
                clear(pg); ev(pg, 'MECHA.game.showcase(); MECHA.game.player.invuln = 1e9'); equip(pg, {'head': hid}, 'epic'); ev(pg, 'MECHA.game.player.skillCd = 0; MECHA.game.lastSkill = null')
                pg.keyboard.down('e'); pg.wait_for_timeout(700 if hid == 'head_tactical_salvo' else 80); pg.keyboard.up('e'); pg.wait_for_timeout(700)
                skills[hid] = ev(pg, '(() => { const g = MECHA.game, p = g.player; return { skill: p.st.skill, used: g.lastSkill, cd: Math.round(p.skillCd * 10) / 10, marked: g.enemies.filter(e => e.marked > 0).length, stunned: g.enemies.filter(e => e.stun > 0).length, decoy: !!g.decoy, chrono: Math.round((g.chronoT || 0) * 10) / 10, missiles: g.telemetry.missiles || 0 }; })()')
            R['skills'] = skills
            # ---- 背包 ×4 ----
            packs = {}
            for pid in ['pack_bulwark_jet', 'pack_vanguard_vector', 'pack_missile_nest', 'pack_wraith_drones']:
                clear(pg); ev(pg, 'MECHA.game.showcase(); MECHA.game.player.invuln = 1e9'); equip(pg, {'backpack': pid}, 'rare')
                ev(pg, 'MECHA.game.player.energy = MECHA.game.player.energyMax; MECHA.game.player.packCd = 0; MECHA.game.telemetry = {}')
                e0 = ev(pg, 'MECHA.game.player.energy'); pg.keyboard.down('w'); pg.keyboard.press('Shift'); pg.wait_for_timeout(120)
                mid = ev(pg, '(e0) => ({ energyUsedAt120ms: Math.round(e0 - MECHA.game.player.energy), packCdAt120ms: +(MECHA.game.player.packCd || 0).toFixed(2), z: Math.round(MECHA.game.player.z) })', e0)
                pg.wait_for_timeout(1300); pg.keyboard.up('w')
                packs[pid] = ev(pg, '''(e0) => { const g = MECHA.game, p = g.player; return { type: p.st.packType, label: document.getElementById('packLbl').textContent, color: document.getElementById('btnPack').style.getPropertyValue('--pc'),
                  energyUsed: Math.round(e0 - p.energy), packCd: Math.round((p.packCd || 0) * 10) / 10, drones: (p.drones || []).length, droneArt: !!p.droneSt, missiles: g.telemetry.missiles || 0, nozzles: (p.parts.backpack?.nozzles || []).length, packTelemetry: Object.fromEntries(Object.entries(g.telemetry).filter(([k]) => k.startsWith('pack') || k === 'droneShots')) }; }''', e0)
                packs[pid].update(mid)
            R['packs'] = packs

            # ---- 01 HUD + 战斗（跨风格混搭：C 腿 + A 身体 + B 头 + C 刃 + B 步枪 + C 无人机） ----
            clear(pg); ev(pg, 'MECHA.game.applyPreset("B", true)')
            equip(pg, {'legs': 'legs_wraith_digitigrade', 'torso': 'torso_bulwark_frame', 'head': 'head_vanguard_scanner', 'left_arm': 'arm_lance_beam', 'right_arm': 'arm_pulse_rifle', 'backpack': 'pack_wraith_drones'})
            ev(pg, 'MECHA.game.showcase(); MECHA.game.player.invuln = 1e9; MECHA.game.player.hp = Math.round(MECHA.game.player.maxHp * 0.62); MECHA.game.player.shield = Math.round((MECHA.game.player.maxShield || 0) * 0.5)')
            aim_at(pg, ev(pg, 'MECHA.game.enemies[1].x'), ev(pg, 'MECHA.game.enemies[1].y'))
            pg.mouse.down(button='left'); pg.mouse.down(button='right'); pg.wait_for_timeout(700)
            R['hud'] = ev(pg, HUD_JS)
            pg.screenshot(path=f'{OUT}/v02-01-hud-combat.png'); pg.mouse.up(button='left'); pg.mouse.up(button='right')

            # ---- 02 空投：裂纹 4 态 + 开箱选择暂停 + 换装后恢复 ----
            clear(pg); ev(pg, 'MECHA.game.applyPreset("A", true); MECHA.game.chests = []; MECHA.game.loot = []')
            flow = ev(pg, """async () => { const P = await import('/src/parts.js'); const g = MECHA.game, p = g.player; p.x = HOME[0]; p.y = HOME[1]; p.aim = -0.5;
              const c0 = g.spawnChest([p.x + 50, p.y - 40]); const out = { incoming: c0.state, warnT: c0.T };
              await new Promise(r => setTimeout(r, (c0.T + 0.4) * 1000)); out.landed = c0.state; out.zAfterLand = c0.z;
              const mk = (dx, dy) => { const c = g.spawnChest([p.x + dx, p.y + dy]); c.t = c.T; c.z = 0; return c; };
              const c1 = mk(-60, -55), c2 = mk(-20, -75), c3 = mk(25, -85);
              await new Promise(r => setTimeout(r, 300));
              g.damageChest(c1, c1.maxHp * 0.4); g.damageChest(c2, c2.maxHp * 0.75);
              out.hpStates = [c0, c1, c2].map(c => Math.round(c.hp / c.maxHp * 100) + '%');
              const e = g.spawnEnemy('ripper', [p.x + 80, p.y - 60]); e.state = 'live'; e.z = 0; e.vz = 0;
              g.forcedDrops = [P.makePart('arm_lance_beam', 'legendary'), P.makePart('torso_wraith_shell', 'epic')];
              g.openChest(c3, 'test'); out.opened = c3.opened;
              out.snap = { time: g.time, chestTimer: g.chestTimer, waveBreak: g.waveBreak, px: p.x, py: p.y, ex: e.x, ey: e.y };
              return out; }""")
            ev(pg, 'MECHA.setView(2)'); pg.mouse.move(640, 200); pg.wait_for_timeout(800)
            flow['chestPickVisible'] = ev(pg, "!document.getElementById('chestPick').classList.contains('hidden')")
            flow['pausedFreeze'] = ev(pg, "(b) => { const g = MECHA.game, p = g.player, e = g.enemies[0]; return { time: g.time, chestTimer: g.chestTimer, ex: e && e.x, ey: e && e.y, px: p.x, py: p.y, selecting: !!g.chestSelect, frozen: !!b && g.time === b.time && g.chestTimer === b.chestTimer && e && e.x === b.ex && e.y === b.ey && !!g.chestSelect }; }", flow.get('snap'))
            flow['compareRows'] = ev(pg, "[...document.querySelectorAll('#cpCompare .up')].length + ' up / ' + [...document.querySelectorAll('#cpCompare .dn')].length + ' down'")
            flow['chestPickPause'] = ev(pg, "document.querySelector('#chestPick .cp-pause')?.textContent || ''")
            pg.screenshot(path=f'{OUT}/v02-02-chest-loot-compare.png')
            ev(pg, 'MECHA.setView(1)'); pg.keyboard.press('g'); pg.wait_for_timeout(300)
            flow['swapG_left'] = ev(pg, '(() => { const g = MECHA.game; return { lastSwap: g.lastSwap, leftNow: g.player.equip.left_arm.id + ":" + g.player.equip.left_arm.rarity, leftArt: g.player.parts.left_arm.st.partId, tinted: g.player.parts.left_arm.st.rarity || "common", stillPaused: !!g.chestSelect, remaining: (g.chestSelect && g.chestSelect.items || []).map(p => p.id) }; })()')
            pg.keyboard.press('f'); pg.wait_for_timeout(400)
            flow['swapF_torso'] = ev(pg, '(() => { const g = MECHA.game; return { torso: g.player.equip.torso.id, art: g.player.parts.torso.st.partId, headPlacement: [g.player.parts.head.dx, g.player.parts.head.dy, g.player.parts.head.L0], chestSelect: !!g.chestSelect, modalHidden: document.getElementById("chestPick").classList.contains("hidden") }; })()')
            pg.wait_for_timeout(400)
            flow['resumed'] = ev(pg, '(() => { const g = MECHA.game; return { time: g.time, chestSelect: !!g.chestSelect }; })()')
            R['chest_flow'] = flow

            # ---- 03 武器 / 技能特效：光束 + 导弹 + EMP ----
            clear(pg); ev(pg, 'MECHA.game.loot = []; MECHA.game.chests = []')
            equip(pg, {'legs': 'legs_skimmer_hover', 'torso': 'torso_reactor_core', 'head': 'head_bulwark_emp', 'left_arm': 'arm_micro_missile', 'right_arm': 'arm_lance_beam', 'backpack': 'pack_missile_nest'}, 'epic')
            ev(pg, 'MECHA.game.showcase(); MECHA.game.player.invuln = 1e9; MECHA.game.player.skillCd = 0')
            aim_at(pg, ev(pg, 'MECHA.game.enemies[1].x'), ev(pg, 'MECHA.game.enemies[1].y'))
            pg.mouse.down(button='left'); pg.mouse.down(button='right'); pg.wait_for_timeout(900); pg.mouse.up(button='left')
            pg.keyboard.press('e'); pg.keyboard.press('Shift'); pg.wait_for_timeout(560)
            pg.screenshot(path=f'{OUT}/v02-03-weapons-skills.png'); pg.mouse.up(button='right')
            R['preview03_telemetry'] = ev(pg, 'MECHA.game.telemetry')

            # ---- 06 机甲特写：真实 PNG 跨风格混搭（同一合成规则，放大 5×） ----
            ev(pg, '''async () => { const A = await import('/src/assets.js'), P = await import('/src/parts.js');
              const sets = [['A 默认', P.defaultLoadout('A')], ['B 默认', P.defaultLoadout('B')], ['C 默认', P.defaultLoadout('C')],
                ['混搭 1', { legs: 'legs_wraith_digitigrade', torso: 'torso_bulwark_frame', head: 'head_vanguard_scanner', left_arm: 'arm_hf_blade', right_arm: 'arm_pulse_rifle', backpack: 'pack_wraith_drones' }],
                ['混搭 2', { legs: 'legs_skimmer_hover', torso: 'torso_wraith_shell', head: 'head_bulwark_emp', left_arm: 'arm_gatling', right_arm: 'arm_riot_shield', backpack: 'pack_missile_nest' }],
                ['混搭 3', { legs: 'legs_bulwark_stabilizer', torso: 'torso_reactor_core', head: 'head_chrono_core', left_arm: 'arm_scatter_cannon', right_arm: 'arm_lance_beam', backpack: 'pack_vanguard_vector' }]];
              const K = 5, cw = 320, ch = 350, cv = document.createElement('canvas'); cv.width = cw * 3; cv.height = ch * 2; const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
              c.fillStyle = '#1c2029'; c.fillRect(0, 0, cv.width, cv.height); const R = ['common', 'rare', 'epic', 'legendary'];
              sets.forEach(([name, L], n) => { const id = (s) => typeof L[s] === 'string' ? L[s] : L[s].id, torso = A.partArt(id('torso')), ox = (n % 3) * cw + cw / 2, oy = Math.floor(n / 3) * ch + ch - 60;
                const legs = A.partArt(id('legs')), upZ = legs.def.mountLayer, ang = -0.55, ca = Math.cos(ang), sa = Math.sin(ang);
                const items = [{ st: legs, dx: -24, dy: -24, L0: -upZ }];
                for (const s of ['backpack', 'torso', 'left_arm', 'right_arm', 'head']) { const b = A.partArt(id(s)); items.push({ st: n > 2 ? A.partVariant(b, R[(n + s.length) % 4], P.catalog.tiers[R[(n + s.length) % 4]].color) : b, ...A.partPlacement(s, b, torso) }); }
                let maxL = 0; for (const T of items) maxL = Math.max(maxL, T.L0 + T.st.count);
                c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(ox, oy, 26 * K / 2, 12 * K / 2, 0, 0, 7); c.fill();
                for (let Lv = -upZ; Lv < maxL; Lv++) for (const T of items) { const i = Lv - T.L0; if (i < 0 || i >= T.st.count) continue;
                  for (let r = 0; r < 2; r++) { c.setTransform(ca * K * 0.5, sa * K * 0.5 * 0.55, -sa * K * 0.5 * (T.mirror ? -1 : 1), ca * K * 0.5 * 0.55 * (T.mirror ? -1 : 1), ox, oy - (Lv + upZ + r / 2) * K * 0.5 * 0.9);
                    c.drawImage(T.st.canvas, i * T.st.w, 0, T.st.w, T.st.h, T.dx, T.dy, T.st.w, T.st.h); } }
                c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#e8eef5'; c.font = 'bold 15px monospace'; c.textAlign = 'center'; c.fillText(name, ox, Math.floor(n / 3) * ch + 22);
                c.font = '10px monospace'; c.fillStyle = '#8b96a8'; const sh = (s) => id(s).replace(/^(legs|torso|head|pack|arm)_/, ''), by = Math.floor(n / 3) * ch + ch - 38;
                c.fillText('腿 ' + sh('legs') + ' · 躯干 ' + sh('torso'), ox, by); c.fillText('头 ' + sh('head') + ' · 背包 ' + sh('backpack'), ox, by + 13); c.fillText('左 ' + sh('left_arm') + ' · 右 ' + sh('right_arm'), ox, by + 26); });
              const im = document.createElement('img'); im.id = 'gallery'; im.src = cv.toDataURL(); im.style.cssText = 'position:fixed;left:0;top:0;z-index:99'; document.body.appendChild(im); await im.decode(); }''')
            pg.locator('#gallery').screenshot(path=f'{OUT}/v02-06-mech-mix-closeup.png'); ev(pg, "document.getElementById('gallery').remove()")
            ctx.close()

            # ================= 手机多点触控 =================
            def mobile(vp, name):
                ctx, pg = open_page(f'http://127.0.0.1:{PORT}/index.html?loadout=B&seed=5', vp, touch=True, dpr=3)
                clear(pg); ev(pg, 'MECHA.game.showcase(); MECHA.game.player.invuln = 1e9')
                IDS = ['hud', 'topbar', 'stickL', 'stickR', 'btnJump', 'btnSlam', 'btnPack', 'btnSkill', 'btnLArm', 'btnRArm', 'compare', 'btnSwapL', 'btnSwapR', 'btnSwap']
                lay = pg.evaluate(LAYOUT_JS + '(%s)' % json.dumps(IDS))
                cdp = ctx.new_cdp_session(pg)
                c = lambda k: [(lay['rects'][k][0] + lay['rects'][k][2]) / 2, (lay['rects'][k][1] + lay['rects'][k][3]) / 2]
                L, Rr, J = c('stickL'), c('stickR'), c('btnJump')
                tp = lambda pts: [{'x': x, 'y': y, 'id': i, 'radiusX': 8, 'radiusY': 8, 'force': 1} for i, (x, y) in pts]
                send = lambda t, pts: cdp.send('Input.dispatchTouchEvent', {'type': t, 'touchPoints': tp(pts)})
                send('touchStart', [(0, L), (1, Rr)])
                for k in range(1, 6): send('touchMove', [(0, (L[0] + 9 * k, L[1] - 7 * k)), (1, (Rr[0] - 6 * k, Rr[1] - 9 * k))]); pg.wait_for_timeout(30)
                pg.wait_for_timeout(300)
                two = ev(pg, "({move: MECHA.game.input.touch.move.map(v=>+v.toFixed(2)), aimOn: MECHA.game.input.touch.aimOn, playerBullets: MECHA.game.bullets.filter(b=>!b.enemy).length})")
                LM, RM = (L[0] + 45, L[1] - 35), (Rr[0] - 30, Rr[1] - 45)
                send('touchStart', [(0, LM), (1, RM), (2, J)]); pg.wait_for_timeout(300)
                three = ev(pg, "({jumpHeld: MECHA.game.input.touch.jump, z: Math.round(MECHA.game.player.z), stillMoving: Math.hypot(...MECHA.game.input.touch.move) > 0.3, stillAiming: MECHA.game.input.touch.aimOn})")
                send('touchEnd', [(2, J)]); pg.wait_for_timeout(1300)  # 落地后再测背包（冲刺空中次数有限）
                # 第三指：PACK（冲刺）→ SKILL → 右手 ARM（摇杆保持按住）
                ev(pg, 'MECHA.game.player.packCd = 0; MECHA.game.player.skillCd = 0; MECHA.game.player.energy = MECHA.game.player.energyMax; MECHA.game.telemetry = {}')
                pre = ev(pg, '({ grounded: MECHA.game.player.grounded, z: Math.round(MECHA.game.player.z), airDashes: MECHA.game.player.airDashes, hit: (() => { const b = document.getElementById("btnPack").getBoundingClientRect(); const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return el && (el.id || el.className); })() })')
                e0 = ev(pg, 'MECHA.game.player.energy')
                send('touchStart', [(0, LM), (1, RM), (3, c('btnPack'))]); pg.wait_for_timeout(80); send('touchEnd', [(3, c('btnPack'))]); pg.wait_for_timeout(200)
                pack = ev(pg, '(e0) => ({ energyUsed: Math.round(e0 - MECHA.game.player.energy), packCd: +(MECHA.game.player.packCd || 0).toFixed(2), label: document.getElementById("packLbl").textContent, dashes: MECHA.game.telemetry.pack_dash || 0 })', e0); pack['pre'] = pre
                send('touchStart', [(0, LM), (1, RM), (4, c('btnSkill'))]); pg.wait_for_timeout(80); send('touchEnd', [(4, c('btnSkill'))]); pg.wait_for_timeout(200)
                skill = ev(pg, '({ used: MECHA.game.lastSkill, cd: +(MECHA.game.player.skillCd || 0).toFixed(1) })')
                ev(pg, 'MECHA.game.telemetry = {}')
                send('touchStart', [(0, LM), (1, RM), (5, c('btnLArm'))]); pg.wait_for_timeout(500); send('touchEnd', [(5, c('btnLArm'))]); pg.wait_for_timeout(100)
                larm = ev(pg, '({ shotsLeft: MECHA.game.telemetry.shots_left_arm || 0, locks: MECHA.game.telemetry.locks || 0, missiles: MECHA.game.telemetry.missiles || 0 })')
                send('touchEnd', []); pg.wait_for_timeout(80)
                # 地面武器 → 对比卡 + 装左手 / 装右手
                ev(pg, '''async () => { const P = await import('/src/parts.js'); const g = MECHA.game, p = g.player; g.loot = [];
                  g.dropPart(P.makePart('arm_scatter_cannon', 'epic'), p.x + 10, p.y, 4, 0, 0, 0); g.dropPart(P.makePart('torso_reactor_core', 'legendary'), p.x + 160, p.y + 40, 4, 0, 0, 0); }''')
                pg.wait_for_timeout(900)
                lay2 = pg.evaluate(LAYOUT_JS + '(%s)' % json.dumps(IDS))
                send('touchStart', [(1, Rr)]); send('touchMove', [(1, (Rr[0] - 20, Rr[1] - 30))]); pg.wait_for_timeout(300)
                pg.screenshot(path=f'{OUT}/{name}')
                send('touchEnd', []); pg.wait_for_timeout(100)
                ev(pg, 'const g = MECHA.game, L = g.loot.find(l => l.part.id === "arm_scatter_cannon"); g.player.x = L.x - 8; g.player.y = L.y; g.player.vx = g.player.vy = 0'); pg.wait_for_timeout(400)
                before = ev(pg, 'MECHA.game.player.equip.left_arm.id')
                pg.tap('#btnSwapL'); pg.wait_for_timeout(300)
                swap = ev(pg, '(b) => ({ before: b, after: MECHA.game.player.equip.left_arm.id, last: MECHA.game.lastSwap && MECHA.game.lastSwap.slot })', before)
                ev(pg, 'const g = MECHA.game, L = g.loot.find(l => l.part.id === "torso_reactor_core"); g.player.x = L.x - 8; g.player.y = L.y')
                pg.wait_for_timeout(500)
                lay3 = pg.evaluate(LAYOUT_JS + '(%s)' % json.dumps(IDS))
                pg.tap('#btnSwap'); pg.wait_for_timeout(300)
                swap['torsoAfter'] = ev(pg, 'MECHA.game.player.equip.torso.id')
                strip = lambda l: {k: v for k, v in l.items() if k != 'rects'}
                res = {'layout_idle': strip(lay), 'layout_weaponLoot': strip(lay2), 'layout_partLoot': strip(lay3), 'canvas': ev(pg, '[MECHA.renderer.canvas.width, MECHA.renderer.canvas.height]'),
                       'twoFingers_moveAndAim': two, 'threeFingers_withJump': three, 'pack3rdFinger': pack, 'skill3rdFinger': skill, 'leftArm3rdFinger': larm, 'swapButtons': swap, 'fps': round(ev(pg, 'MECHA.fps'))}
                ctx.close(); return res
            R['mobile_portrait'] = mobile({'width': 390, 'height': 844}, 'v02-04-mobile-portrait.png')
            R['mobile_landscape'] = mobile({'width': 844, 'height': 390}, 'v02-05-mobile-landscape.png')
            browser.close()
    finally:
        httpd.shutdown(); httpd.server_close()
    R['http_server_closed'] = True
    R['console_errors'] = errors; R['console_warnings'] = warns[:8]; R['failed_requests'] = failed
    L = R.get('loadouts', {}); M = R.get('mouse_split_hands', {}); F = R.get('chest_flow', {})
    checks = {
      'no_console_errors_warnings_failed_requests': not errors and not warns and not failed,
      'all_v02_png_loaded': not R['art']['bad'] and R['art']['parts'] == 24 and R['art']['masks'] == 24 and R['art']['hudIcons'] == 22,
      'compose_pixel_identical_ABC': all(v['diffPixels'] == 0 and v['layersRef'] == v['layersMine'] for v in R['compose_vs_art_reference'].values()),
      'mix_0_floating': not R['mix_floating_check']['floating'],
      'ABC_hp_speed': [L[k]['hp'] for k in 'ABC'] == [160, 120, 80] and [abs(L[k]['speed'] - t) <= 2 for k, t in zip('ABC', (101, 132, 164))] == [True] * 3,
      'jump_apex_41.8_48_56': all(abs(L[k]['jumpApex'] - t) <= 0.8 for k, t in zip('ABC', (41.8, 48, 56))),
      'jet_cap_72': R['jetpack_hold_space_max_z'] <= 72.5,
      'seven_fire_modes': len(R['fire_modes_seen']) == 7,
      'split_hands': R['split_hands_ok'] and M.get('LMB', {}).get('right') == 0 and M.get('RMB', {}).get('left') == 0 and M.get('LMB_linked', {}).get('right', 0) > 0,
      'five_skills': all(v['used'] == v['skill'] and v['cd'] > 0 for v in R['skills'].values()),
      'packs_3plus_modes': len({v['type'] + v['label'] for v in R['packs'].values()}) >= 3 and all(v['packTelemetry'] for v in R['packs'].values()),
      'chest_crack_open_loot_swap': F.get('landed') == 'idle' and F.get('opened') and F.get('chestPickVisible') and (F.get('pausedFreeze') or {}).get('frozen') and F.get('swapG_left', {}).get('lastSwap', {}).get('slot') == 'left_arm' and F.get('swapF_torso', {}).get('art') == 'torso_wraith_shell' and F.get('swapF_torso', {}).get('modalHidden') and F.get('resumed', {}).get('time', 0) > F.get('snap', {}).get('time', 0),
      'mobile_no_overlap': all(not R[m][k]['overlaps'] and not R[m][k]['offscreen'] for m in ('mobile_portrait', 'mobile_landscape') for k in ('layout_idle', 'layout_weaponLoot', 'layout_partLoot')),
      'mobile_multitouch': all(R[m]['twoFingers_moveAndAim']['aimOn'] and R[m]['threeFingers_withJump']['jumpHeld'] and R[m]['threeFingers_withJump']['stillMoving'] and R[m]['pack3rdFinger']['dashes'] == 1 and R[m]['skill3rdFinger']['used'] and R[m]['swapButtons']['after'] == 'arm_scatter_cannon' and R[m]['swapButtons']['torsoAfter'] == 'torso_reactor_core' for m in ('mobile_portrait', 'mobile_landscape')),
    }
    R['checks'] = checks; ok = all(checks.values())
    R['PASS'] = ok
    print(json.dumps(R, ensure_ascii=False, indent=1, default=list))
    sys.exit(0 if ok else 1)

if __name__ == '__main__':
    main()
