"""v0.1 验收自测：临时 HTTP 服务 → 无头 Chrome（系统 /usr/bin/google-chrome）→ 0 console error / 0 pageerror
→ 资产、默认视角、SLAM、敌机 AI、子弹遮挡、机体热切换、手机竖/横屏多点触控与布局重叠检查 → previews/*.png → 关闭服务。
用法: /workspace/pwvenv/bin/python tools/verify.py
"""
import functools, http.server, json, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'previews')
PORT = int(os.environ.get('PORT', '8765'))
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
os.makedirs(OUT, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd

LAYOUT_JS = '''(() => {
  const ids = ['hud', 'topbar', 'stickL', 'stickR', 'btnJump', 'btnSlam', 'btnView', 'btnMech'];
  const r = {}; for (const id of ids) { const b = document.getElementById(id).getBoundingClientRect(); r[id] = [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; }
  const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const overlaps = []; for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (hit(r[ids[i]], r[ids[j]])) overlaps.push(ids[i] + '×' + ids[j]);
  const W = innerWidth, H = innerHeight, off = ids.filter(id => r[id][0] < 0 || r[id][1] < 0 || r[id][2] > W || r[id][3] > H);
  // 按钮之间最小间距（防误触）
  const btns = ['btnJump', 'btnSlam', 'btnView', 'btnMech', 'stickR', 'stickL']; let minGap = 1e9;
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) { const a = r[btns[i]], b = r[btns[j]]; const gx = Math.max(0, Math.max(a[0], b[0]) - Math.min(a[2], b[2])), gy = Math.max(0, Math.max(a[1], b[1]) - Math.min(a[3], b[3])); minGap = Math.min(minGap, Math.max(gx, gy)); }
  const cs = getComputedStyle(document.body);
  return { overlaps, offscreen: off, minButtonGapPx: minGap, rects: r, bodyTouchAction: cs.touchAction, userSelect: cs.userSelect || cs.webkitUserSelect,
           viewport: document.querySelector('meta[name=viewport]').content, touchClass: document.body.classList.contains('touch') };
})()'''

def main():
    httpd = serve(); errors, warns = [], []; R = {}
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required'])
            def open_page(url, vp, touch=False, dpr=1):
                ctx = browser.new_context(viewport=vp, has_touch=touch, is_mobile=touch, device_scale_factor=dpr)
                pg = ctx.new_page()
                pg.on('console', lambda m: errors.append(f'[console.{m.type}] {m.text}') if m.type == 'error' else (warns.append(m.text) if m.type == 'warning' else None))
                pg.on('pageerror', lambda e: errors.append(f'[pageerror] {e}'))
                pg.goto(url); pg.wait_for_function('window.MECHA && window.MECHA.game', timeout=15000); pg.wait_for_timeout(500)
                return ctx, pg
            ev = lambda pg, js: pg.evaluate(js)

            # ---------------- 桌面 ----------------
            ctx, pg = open_page(f'http://127.0.0.1:{PORT}/index.html?touch=0', {'width': 1280, 'height': 720})
            R['assets'] = ev(pg, 'MECHA.assets.report')
            # 全美术版：每个交付 PNG 都必须真实加载（而不是程序化回退）
            R['art_check'] = ev(pg, '''(() => {
              const A = MECHA.assets, S = A.stacks, O = A.obstacleSpecs, src = (k) => S[k] ? S[k].source : 'MISSING';
              const out = {};
              for (const id of ['industrial_a', 'vanguard_b', 'cyber_c']) for (const part of ['player_legs', 'player_torso']) out[`${id}/${part}`] = src(`skin:${id}:${part}`);
              for (const k of ['ripper', 'bastion_base', 'bastion_turret']) out[k] = src(k);
              out['ripper telegraph'] = A.report.some(r => r.startsWith('ripper: PNG telegraph')); out['bastion_turret telegraph'] = A.report.some(r => r.startsWith('bastion_turret: PNG telegraph'));
              for (const k of ['sandbag', 'sandbag:v', 'wall', 'wall:v', 'pillar']) out['obstacle ' + k] = O[k] ? O[k].source : 'MISSING';
              out['pillar layers drawn (h64, layerHeight 0.5)'] = (() => { const o = MECHA.game.world.obstacles.find(o => o.type === 'pillar'); return MECHA.obstacleStack(o.type, o.w, o.d, o.h).count; })();
              out['vertical cover uses slices_v'] = (() => { const o = MECHA.game.world.obstacles.find(o => (o.type === 'sandbag' || o.type === 'wall') && o.d > o.w); return o ? MECHA.obstacleStack(o.type, o.w, o.d, o.h).source : 'no N-S cover in map'; })();
              for (const k of ['jet', 'ring', 'muzzle']) out['vfx ' + k] = !!(A.vfx[k] && A.vfx[k].img && A.vfx[k].img.naturalWidth);
              out['vfx palette'] = !!A.vfx.palette;
              out['muzzles'] = { ripper: S.ripper.muzzles, bastion_turret: S.bastion_turret.muzzles, mountZ: S.bastion_turret.mountZ };
              return out;
            })()''')
            R['all_art_png'] = all((('png:' in str(v)) or v is True) for k, v in R['art_check'].items() if k not in ('muzzles',) and not k.startswith('pillar layers'))
            R['default_view'] = ev(pg, 'MECHA.game.cam.view.id')
            R['touch_auto_off_on_desktop'] = not ev(pg, "document.body.classList.contains('touch')")
            # 01 战斗（默认斜45°）
            ev(pg, 'MECHA.game.player.invuln = 999; MECHA.game.showcase()')
            pg.mouse.move(700, 250); pg.wait_for_timeout(250)
            pg.mouse.down(); pg.wait_for_timeout(420)
            pg.screenshot(path=f'{OUT}/01-combat-iso.png'); pg.mouse.up()
            R['01_combat'] = ev(pg, "({view: MECHA.game.cam.view.id, bullets: MECHA.game.bullets.length, casings: MECHA.game.particles.filter(p=>p.type==='casing').length, sparks: MECHA.game.particles.filter(p=>p.type==='spark').length, flashed: MECHA.game.enemies.filter(e=>e.hp<e.maxHp).map(e=>e.type)})")
            # C 在地面：不误触发
            pg.keyboard.press('c'); pg.wait_for_timeout(100)
            R['c_on_ground'] = ev(pg, "({diving: !!MECHA.game.player.diving, hint: MECHA.game.particles.some(p=>p.type==='text' && p.text.includes('起跳'))})")
            # 02 起跳 → 空中 C 俯冲重击
            ev(pg, '(() => { const g = MECHA.game, p = g.player, es = g.enemies; p.x = es.reduce((a,e)=>a+e.x,0)/es.length; p.y = es.reduce((a,e)=>a+e.y,0)/es.length + 20; p.energy = 100; g.lastDiveSlam = null; })()')
            pg.wait_for_timeout(250)
            pg.keyboard.down(' '); pg.wait_for_timeout(380); pg.keyboard.up(' ')
            R['02_airborne_before_C'] = ev(pg, '({z: Math.round(MECHA.game.player.z), canDive: MECHA.game.canDive()})')
            pg.keyboard.press('c')
            for _ in range(60):
                if ev(pg, '!!MECHA.game.lastDiveSlam'): break
                pg.wait_for_timeout(15)
            pg.wait_for_timeout(110)
            pg.screenshot(path=f'{OUT}/02-jump-slam.png')
            R['02_dive_slam'] = ev(pg, "({...MECHA.game.lastDiveSlam, kills: MECHA.game.kills, rings: MECHA.game.particles.filter(p=>p.type==='ring').length, playerZ: MECHA.game.player.z})")
            # 03 俯视
            pg.wait_for_timeout(600); ev(pg, 'MECHA.game.showcase()'); pg.keyboard.press('1'); pg.wait_for_timeout(1200)
            pg.mouse.move(760, 260); pg.mouse.down(); pg.wait_for_timeout(300)
            pg.screenshot(path=f'{OUT}/03-view-topdown.png'); pg.mouse.up()
            R['03_view'] = ev(pg, '({view: MECHA.game.cam.view.id, squash: +MECHA.game.cam.squash.toFixed(2)})')
            # 04 跟拍 + 点 MECH 按钮切机体
            pg.keyboard.press('3'); pg.click('#btnSkin'); pg.wait_for_timeout(1300)
            pg.mouse.move(700, 230); pg.mouse.down(); pg.wait_for_timeout(300)
            pg.screenshot(path=f'{OUT}/04-view-chase.png'); pg.mouse.up()
            R['04_chase_mech'] = ev(pg, '({view: MECHA.game.cam.view.id, skin: MECHA.game.skin, upper: MECHA.game.player.assetUpper, src: MECHA.assets.stacks[MECHA.game.player.assetUpper].source})')
            # 键位 V / Q / E / N
            pg.keyboard.press('v'); pg.wait_for_timeout(50); R['V_cycles_to'] = ev(pg, 'MECHA.game.cam.view.id')
            pg.keyboard.press('e'); pg.wait_for_timeout(60); R['E_userYaw'] = ev(pg, '+MECHA.game.cam.targetUserYaw.toFixed(3)'); pg.keyboard.press('q')
            skins = []
            for _ in range(4): pg.keyboard.press('n'); pg.wait_for_timeout(40); skins.append(ev(pg, '[MECHA.game.skin, MECHA.assets.stacks[MECHA.game.player.assetUpper].source]'))
            R['N_cycle_skins'] = skins
            # 子弹 z 遮挡 + 落在矮掩体顶
            R['sim'] = ev(pg, '''(() => {
              const g = MECHA.game, w = g.world, p = g.player, dt = 1/60;
              const sb = w.obstacles.find(o => o.type === 'sandbag' && o.w > o.d);
              const shoot = (z) => { g.bullets = [{x: sb.cx, y: sb.y - 30, z, vx: 0, vy: 600, vz: 0, life: 1, dmg: 1, enemy: false}]; for (let i = 0; i < 10; i++) g.updateBullets(dt); return g.bullets.length; };
              const low = shoot(12), high = shoot(30);
              g.enemies = []; Object.assign(p, {x: sb.cx, y: sb.cy, z: 45, vz: 0, vx: 0, vy: 0, grounded: false, diving: false});
              for (let i = 0; i < 90; i++) g.updatePlayer(p, dt);
              return { sandbagH: sb.h, bulletZ12_blocked: low === 0, bulletZ30_passes: high === 1, landedOnTop: +p.z.toFixed(1) };
            })()''')
            # 真实波次：第 1 波 ripper + bastion，观察 AI 状态
            ev(pg, 'MECHA.game.reset(); MECHA.game.player.invuln = 999')
            seen = {'types': set(), 'ripperWindup': False, 'ripperPounce': False, 'bastionTelegraph': False, 'enemyBullets': 0}
            for _ in range(40):
                pg.wait_for_timeout(200)
                st = ev(pg, "({t: MECHA.game.enemies.map(e=>e.type), w: MECHA.game.enemies.some(e=>e.mode==='windup'), p: MECHA.game.enemies.some(e=>e.mode==='pounce'), b: MECHA.game.enemies.some(e=>e.telegraph>0), eb: MECHA.game.bullets.filter(b=>b.enemy).length, wave: MECHA.game.wave})")
                seen['types'].update(st['t']); seen['ripperWindup'] |= st['w']; seen['ripperPounce'] |= st['p']; seen['bastionTelegraph'] |= st['b']; seen['enemyBullets'] = max(seen['enemyBullets'], st['eb']); seen['wave'] = st['wave']
            seen['types'] = sorted(seen['types']); seen['fps'] = round(ev(pg, 'MECHA.fps'))
            R['wave1_ai'] = seen
            ctx.close()

            # ---------------- 手机（自动检测触屏，不带 ?touch 参数） ----------------
            def mobile(vp, name):
                ctx, pg = open_page(f'http://127.0.0.1:{PORT}/index.html', vp, touch=True, dpr=3)
                ev(pg, 'MECHA.game.player.invuln = 999; MECHA.game.showcase()')
                lay = ev(pg, LAYOUT_JS)
                ev(pg, "(() => { MECHA.game.player.invuln = 1e9; return 1; })()")  # 触控测试期间无敌，避免被波次击杀导致重开
                cdp = ctx.new_cdp_session(pg)
                c = lambda k: [(lay['rects'][k][0] + lay['rects'][k][2]) / 2, (lay['rects'][k][1] + lay['rects'][k][3]) / 2]
                L, Rr, J = c('stickL'), c('stickR'), c('btnJump')
                tp = lambda pts: [{'x': x, 'y': y, 'id': i, 'radiusX': 8, 'radiusY': 8, 'force': 1} for i, (x, y) in pts]
                # 两指：左摇杆 + 右摇杆同时按下
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': tp([(0, L), (1, Rr)])})
                for k in range(1, 6):
                    cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': tp([(0, (L[0] + 9 * k, L[1] - 7 * k)), (1, (Rr[0] - 6 * k, Rr[1] - 9 * k))])}); pg.wait_for_timeout(30)
                pg.wait_for_timeout(250)
                two = ev(pg, "({move: MECHA.game.input.touch.move.map(v=>+v.toFixed(2)), aimOn: MECHA.game.input.touch.aimOn, bullets: MECHA.game.bullets.filter(b=>!b.enemy).length, firingClass: document.getElementById('stickR').classList.contains('firing')})")
                # 第三指：JUMP（左右摇杆保持按住）
                LM, RM = (L[0] + 45, L[1] - 35), (Rr[0] - 30, Rr[1] - 45)
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': tp([(0, LM), (1, RM), (2, J)])})
                pg.wait_for_timeout(330)
                three = ev(pg, "({jumpHeld: MECHA.game.input.touch.jump, z: Math.round(MECHA.game.player.z), stillMoving: Math.hypot(...MECHA.game.input.touch.move) > 0.3, stillAiming: MECHA.game.input.touch.aimOn, slamReady: document.getElementById('btnSlam').classList.contains('ready')})")
                pg.screenshot(path=f'{OUT}/{name}')
                # 松开 JUMP，按 SLAM（第三指），两摇杆仍按住
                # 注意：CDP touchEnd 抬起的是"列出的"手指 → 只列 JUMP 指
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': tp([(2, J)])}); pg.wait_for_timeout(30)
                jumpReleased = not ev(pg, 'MECHA.game.input.touch.jump')
                S = c('btnSlam')
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': tp([(0, LM), (1, RM), (3, S)])})
                pg.wait_for_timeout(60)
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': tp([(3, S)])})
                pg.wait_for_timeout(600)
                slam = ev(pg, '({diveSlam: !!MECHA.game.lastDiveSlam, z: Math.round(MECHA.game.player.z), diving: MECHA.game.player.diving, jumpHeld: MECHA.game.input.touch.jump, energy: Math.round(MECHA.game.player.energy), vz: Math.round(MECHA.game.player.vz), sticksStillHeld: MECHA.game.input.touch.aimOn && Math.hypot(...MECHA.game.input.touch.move) > 0.3})'); slam['jumpReleased'] = jumpReleased
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); pg.wait_for_timeout(100)
                released = ev(pg, '({move: MECHA.game.input.touch.move, aimOn: MECHA.game.input.touch.aimOn})')
                # VIEW / MECH 按钮
                v0 = ev(pg, 'MECHA.game.cam.view.id'); pg.tap('#btnView'); pg.wait_for_timeout(80); v1 = ev(pg, 'MECHA.game.cam.view.id')
                s0 = ev(pg, 'MECHA.game.skin'); pg.tap('#btnMech'); pg.wait_for_timeout(80); s1 = ev(pg, 'MECHA.game.skin')
                pg.tap('#btnView'); pg.tap('#btnView'); pg.wait_for_timeout(50)
                res = {'layout': {k: v for k, v in lay.items() if k != 'rects'}, 'canvas': ev(pg, '[MECHA.renderer.canvas.width, MECHA.renderer.canvas.height]'),
                       'twoFingers_moveAndAim': two, 'threeFingers_withJump': three, 'slamButton': slam, 'releaseAll': released,
                       'VIEW_button': [v0, v1], 'MECH_button': [s0, s1], 'fps': round(ev(pg, 'MECHA.fps'))}
                ctx.close(); return res
            R['05_mobile_portrait'] = mobile({'width': 390, 'height': 844}, '05-mobile-portrait.png')
            R['06_mobile_landscape'] = mobile({'width': 844, 'height': 390}, '06-mobile-landscape.png')

            # PNG 链路（参考切片）
            ctx, pg = open_page(f'http://127.0.0.1:{PORT}/index.html?touch=0&manifest=assets/manifest.pngtest.json', {'width': 800, 'height': 450})
            R['png_pipeline_reference'] = len(ev(pg, 'MECHA.assets.report.filter(r => r.includes("PNG"))'))
            ctx.close(); browser.close()
    finally:
        httpd.shutdown(); httpd.server_close()
    R['console_errors'] = errors; R['console_warnings'] = warns[:8]
    print(json.dumps(R, ensure_ascii=False, indent=1, default=list))
    sys.exit(1 if errors else 0)

if __name__ == '__main__':
    main()
