"""把程序化切片导出为 PNG 参考切片条（assets/reference/），给 机甲-美术 作为尺寸/朝向/层序模板。
同时生成 assets/manifest.pngtest.json 用于验证 PNG 加载链路。"""
import base64, functools, http.server, json, os, socketserver, threading
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8766
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
httpd = socketserver.ThreadingTCPServer(('127.0.0.1', PORT), functools.partial(Q, directory=ROOT))
threading.Thread(target=httpd.serve_forever, daemon=True).start()
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome')); pg = b.new_page()
        pg.goto(f'http://127.0.0.1:{PORT}/index.html?touch=0'); pg.wait_for_function('window.MECHA')
        man = json.load(open(os.path.join(ROOT, 'assets/manifest.json')))
        test = json.loads(json.dumps(man))
        for name in man['stacks']:
            d = pg.evaluate(f'MECHA.exportProcedural({json.dumps(name)})')
            out = os.path.join(ROOT, 'assets/reference', f'{name}.png')
            open(out, 'wb').write(base64.b64decode(d['dataURL'].split(',')[1]))
            test['stacks'][name]['src'] = f'reference/{name}.png'
            print(name, d['sliceWidth'], d['sliceHeight'], d['sliceCount'], d['frames'])
        json.dump(test, open(os.path.join(ROOT, 'assets/manifest.pngtest.json'), 'w'), ensure_ascii=False, indent=1)
        b.close()
finally:
    httpd.shutdown(); httpd.server_close()
