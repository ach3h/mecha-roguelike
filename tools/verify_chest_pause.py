"""开箱选择暂停 / 恢复验收：本地 HTTP + 无头 Chrome。
确认：0 console error / 0 pageerror；开箱后面板出现且战斗冻结；换装或关闭后干净恢复。
用法: /workspace/pwvenv/bin/python tools/verify_chest_pause.py
"""
import functools, http.server, json, os, socketserver, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(os.environ.get('PORT', '8788'))
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def serve():
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd

SNAPSHOT = """() => { const g = MECHA.game, p = g.player, e = g.enemies[0], b = g.bullets[0];
  return { time: g.time, chestTimer: g.chestTimer, waveBreak: g.waveBreak, comboT: g.comboT, hitstop: g.hitstop,
    px: p.x, py: p.y, pz: p.z, pvx: p.vx, pvy: p.vy, skillCd: p.skillCd, packCd: p.packCd, energy: p.energy,
    ex: e && e.x, ey: e && e.y, ez: e && e.z, evx: e && e.vx, ehp: e && e.hp,
    bx: b && b.x, by: b && b.y, bullets: g.bullets.length, loot: g.loot.length,
    selecting: !!g.chestSelect, items: (g.chestSelect && g.chestSelect.items || []).map(x => x.id),
    modal: !document.getElementById('chestPick').classList.contains('hidden'),
    pauseLabel: (document.querySelector('#chestPick .cp-pause') || {}).textContent || '' }; }"""

def same_freeze(a, b, keys=('time', 'chestTimer', 'waveBreak', 'px', 'py', 'pz', 'ex', 'ey', 'ez', 'bx', 'by', 'bullets', 'loot', 'skillCd', 'packCd')):
    diffs = {k: (a.get(k), b.get(k)) for k in keys if a.get(k) != b.get(k)}
    return diffs

def main():
    httpd = serve()
    errors, pageerrors, failed = [], [], []
    R = {}
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=CHROME, args=['--autoplay-policy=no-user-gesture-required'])
            ctx = browser.new_context(viewport={'width': 1280, 'height': 720})
            pg = ctx.new_page()
            pg.on('console', lambda m: errors.append(f'[console.{m.type}] {m.text}') if m.type == 'error' else None)
            pg.on('pageerror', lambda e: pageerrors.append(str(e)))
            pg.on('requestfailed', lambda q: failed.append(q.url) if 'favicon' not in (q.url or '') else None)
            pg.on('response', lambda r: failed.append(f'{r.status} {r.url}') if r.status >= 400 else None)
            pg.goto(f'http://127.0.0.1:{PORT}/index.html?touch=0&loadout=B&seed=3')
            pg.wait_for_function('window.MECHA && window.MECHA.game', timeout=15000)
            pg.wait_for_timeout(400)

            ev = lambda js, arg=None: pg.evaluate(js, arg) if arg is not None else pg.evaluate(js)

            ev("""() => { const g = MECHA.game, p = g.player;
              g.spawnQueue = []; g.enemies = []; g.bullets = []; g.particles = [];
              g.wave = 1; g.waveBreak = 8; g.chestTimer = 30; g.chests = []; g.loot = [];
              p.invuln = 1e9; p.x = 640; p.y = 640; p.z = 0; p.vx = p.vy = p.vz = 0; p.aim = -0.5;
              const e = g.spawnEnemy('ripper', [p.x + 90, p.y - 70]); e.state = 'live'; e.z = 0; e.vz = 0; e.cd = 0.4;
              window.HOME = [p.x, p.y]; }""")

            # ---- equip path: open chest, freeze, G then F, resume ----
            opened = ev("""async () => { const P = await import('/src/parts.js'); const g = MECHA.game, p = g.player;
              const c = g.spawnChest([p.x + 40, p.y - 30]); c.t = c.T; c.z = 0; c.state = 'idle';
              g.forcedDrops = [P.makePart('arm_lance_beam', 'legendary'), P.makePart('torso_wraith_shell', 'epic')];
              g.openChest(c, 'test');
              return { opened: c.opened, items: (g.chestSelect && g.chestSelect.items || []).map(x => x.id + ':' + x.rarity), selecting: !!g.chestSelect }; }""")
            R['opened'] = opened
            a = ev(SNAPSHOT)
            pg.wait_for_timeout(400)
            # 暂停时按住移动 / 跳跃 / 技能，不应推动模拟（不要点遮罩，点击空白会关闭面板）
            pg.keyboard.down('w'); pg.keyboard.down('d'); pg.keyboard.down(' '); pg.keyboard.down('e'); pg.keyboard.down('Shift'); pg.wait_for_timeout(500)
            pg.keyboard.up('w'); pg.keyboard.up('d'); pg.keyboard.up(' '); pg.keyboard.up('e'); pg.keyboard.up('Shift')
            b = ev(SNAPSHOT)
            R['snapA'] = a; R['snapB'] = b
            R['freezeDiffs'] = same_freeze(a, b)
            R['modal'] = { 'visible': b['modal'], 'pauseLabel': b['pauseLabel'], 'items': b['items'], 'selecting': b['selecting'] }

            pg.keyboard.press('g'); pg.wait_for_timeout(200)
            mid = ev("""() => { const g = MECHA.game; return { left: g.player.equip.left_arm.id, still: !!g.chestSelect, remain: (g.chestSelect && g.chestSelect.items || []).map(x => x.id), time: g.time }; }""")
            R['afterG'] = mid
            t_mid = mid['time']
            pg.keyboard.press('f'); pg.wait_for_timeout(200)
            after_close = ev("""() => { const g = MECHA.game; return { torso: g.player.equip.torso.id, left: g.player.equip.left_arm.id,
              selecting: !!g.chestSelect, modalHidden: document.getElementById('chestPick').classList.contains('hidden'),
              time: g.time, resumeClock: !!g._resumeClock, lootRemoved: g.loot.filter(l => l.removed).map(l => l.part.id) }; }""")
            R['afterEquip'] = after_close
            pg.wait_for_timeout(500)
            c = ev(SNAPSHOT)
            R['snapC'] = c
            R['resumedAfterEquip'] = { 'timeAdvanced': c['time'] > t_mid, 'selecting': c['selecting'], 'modal': c['modal'],
                                       'playerCanMoveSoon': True }

            # movement should work again after resume
            ev("() => { const p = MECHA.game.player; p.vx = p.vy = 0; window._px = p.x; window._py = p.y; }")
            pg.keyboard.down('a'); pg.wait_for_timeout(350); pg.keyboard.up('a')
            moved = ev("() => { const p = MECHA.game.player; return { dx: Math.round((p.x - window._px)*10)/10, dy: Math.round((p.y - window._py)*10)/10, time: MECHA.game.time }; }")
            R['movedAfterResume'] = moved

            # ---- discard / close path ----
            ev("""() => { const g = MECHA.game, p = g.player;
              g.spawnQueue = []; g.enemies = []; g.bullets = []; g.loot = g.loot.filter(l => l.removed);
              p.x = 640; p.y = 640; p.z = 0; p.vx = p.vy = p.vz = 0; }""")
            opened2 = ev("""async () => { const P = await import('/src/parts.js'); const g = MECHA.game, p = g.player;
              const c = g.spawnChest([p.x + 36, p.y + 20]); c.t = c.T; c.z = 0; c.state = 'idle';
              g.forcedDrops = [P.makePart('head_chrono_core', 'rare'), P.makePart('legs_skimmer_hover', 'common')];
              g.openChest(c, 'test');
              const e = g.spawnEnemy('bastion', [p.x - 80, p.y - 40]); e.state = 'live'; e.z = 0; e.vz = 0;
              return { items: (g.chestSelect && g.chestSelect.items || []).map(x => x.id), selecting: !!g.chestSelect }; }""")
            R['openedClose'] = opened2
            d = ev(SNAPSHOT)
            pg.wait_for_timeout(500)
            e = ev(SNAPSHOT)
            R['freezeCloseDiffs'] = same_freeze(d, e)
            # discard current (Q), then close remaining (Esc)
            pg.keyboard.press('q'); pg.wait_for_timeout(200)
            after_q = ev("""() => { const g = MECHA.game; return { remain: (g.chestSelect && g.chestSelect.items || []).map(x => x.id),
              ground: g.loot.filter(l => !l.removed).map(l => l.part.id), selecting: !!g.chestSelect, time: g.time }; }""")
            R['afterQ'] = after_q
            pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
            after_esc = ev("""() => { const g = MECHA.game; return { selecting: !!g.chestSelect,
              modalHidden: document.getElementById('chestPick').classList.contains('hidden'),
              ground: g.loot.filter(l => !l.removed).map(l => l.part.id), time: g.time }; }""")
            R['afterEsc'] = after_esc
            t_esc = after_esc['time']
            pg.wait_for_timeout(400)
            f = ev(SNAPSHOT)
            R['resumedAfterClose'] = { 'timeAdvanced': f['time'] > t_esc, 'selecting': f['selecting'], 'modal': f['modal'], 'time': f['time'] }

            # click-button path (equip via UI button)
            ev("""() => { const g = MECHA.game, p = g.player;
              g.spawnQueue = []; g.enemies = []; g.bullets = []; g.loot = [];
              p.x = 640; p.y = 640; p.z = 0; p.vx = p.vy = 0; }""")
            ev("""async () => { const P = await import('/src/parts.js'); const g = MECHA.game, p = g.player;
              const c = g.spawnChest([p.x + 20, p.y - 20]); c.t = c.T; c.z = 0; c.state = 'idle';
              g.forcedDrops = [P.makePart('pack_missile_nest', 'epic')];
              g.openChest(c, 'test'); return !!g.chestSelect; }""")
            pg.wait_for_timeout(150)
            pg.locator('#cpEquip').click()
            pg.wait_for_timeout(300)
            click = ev("""() => { const g = MECHA.game; return { pack: g.player.equip.backpack.id, selecting: !!g.chestSelect,
              modalHidden: document.getElementById('chestPick').classList.contains('hidden') }; }""")
            R['clickEquip'] = click
            pg.wait_for_timeout(300)
            g3 = ev(SNAPSHOT)
            R['resumedAfterClick'] = { 'timeAdvanced': g3['time'] >= 0 and not g3['selecting'], 'pack': click.get('pack') }

            browser.close()
    finally:
        httpd.shutdown()

    # ignore 404s on optional icons? keep them as failures if they're real game assets
    # filter browser-internal
    failed = [u for u in failed if 'favicon' not in u]
    checks = {
        'no_console_error': errors == [],
        'no_pageerror': pageerrors == [],
        'opened_two_parts': opened.get('opened') and opened.get('items') == ['arm_lance_beam:legendary', 'torso_wraith_shell:epic'],
        'modal_visible_paused': R['modal']['visible'] and R['modal']['selecting'] and '已暂停' in R['modal']['pauseLabel'],
        'gameplay_frozen': R['freezeDiffs'] == {},
        'equip_G_left_beam': mid.get('left') == 'arm_lance_beam' and mid.get('still') and mid.get('remain') == ['torso_wraith_shell'],
        'equip_F_torso_and_close': after_close.get('torso') == 'torso_wraith_shell' and after_close.get('modalHidden') and not after_close.get('selecting'),
        'resumed_after_equip': R['resumedAfterEquip']['timeAdvanced'] and not R['resumedAfterEquip']['selecting'] and not R['resumedAfterEquip']['modal'],
        'can_move_after_resume': abs(moved.get('dx', 0)) > 1,
        'close_path_frozen': R['freezeCloseDiffs'] == {},
        'discard_then_close': after_q.get('selecting') and len(after_q.get('remain') or []) == 1 and len(after_q.get('ground') or []) == 1
            and after_esc.get('modalHidden') and not after_esc.get('selecting') and len(after_esc.get('ground') or []) == 2,
        'resumed_after_close': R['resumedAfterClose']['timeAdvanced'] and not R['resumedAfterClose']['selecting'],
        'click_equip_pack': click.get('pack') == 'pack_missile_nest' and click.get('modalHidden') and not click.get('selecting'),
        'no_failed_requests': failed == [],
    }
    R['errors'] = errors
    R['pageerrors'] = pageerrors
    R['failed'] = failed
    R['checks'] = checks
    R['PASS'] = all(checks.values())
    print(json.dumps(R, ensure_ascii=False, indent=2, default=str))
    sys.exit(0 if R['PASS'] else 1)

if __name__ == '__main__':
    main()
