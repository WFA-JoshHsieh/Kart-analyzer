"""瀏覽器整合測試：實際開網頁、載入 .alf2、載入影片、對齊、播放、匯出、重新整理、離線開啟。

需要：Python 3、Playwright（pip install playwright && playwright install chromium）、
      tests/data/ 裡放兩個 .alf2 檔，以及一支影片 tests/data/test.mp4。
      沒有真實影片時可以用 ffmpeg 產生一支測試影片（11 分鐘彩條）：
        ffmpeg -f lavfi -i testsrc2=size=1280x720:rate=30 -t 660 -pix_fmt yuv420p tests/data/test.mp4
      tests/data/ 不會上傳到 GitHub（.gitignore）。

執行：python3 tests/regression.py            （在專案根目錄）
      python3 tests/regression.py --headed   （看得到瀏覽器畫面）
全部通過會印出「全部通過」；有問題會列出是哪一項。"""
import asyncio, sys, glob, os, threading, functools, http.server, socketserver
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'tests', 'data')
ALF = sorted(glob.glob(os.path.join(DATA, '*.alf2')))
VID = os.path.join(DATA, 'test.mp4')
fails = []
def check(ok, what, detail=''):
    print(('✓ ' if ok else '✗ ') + what + (f'  ({detail})' if detail else ''), flush=True)
    if not ok: fails.append(what)

def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    h = functools.partial(Quiet, directory=ROOT)
    s = socketserver.TCPServer(('127.0.0.1', 0), h); threading.Thread(target=s.serve_forever, daemon=True).start()
    return s.server_address[1]

# GPS distance between what the two theo-page videos show right now (should be a few metres after a jump)
GAP = """()=>{const[T0,T1]=TVS;const a=slotT(T0),b=slotT(T1);const L=vLap(T0),I=slotInfo(T1,b);
 const g=(l,t)=>[interp(l.D.t,l.D.lat,t),interp(l.D.t,l.D.lon,t)],p=g(L,a),q=g(I.L,I.tin);
 return Math.hypot((p[0]-q[0])*110574,(p[1]-q[1])*111320*Math.cos(p[0]*Math.PI/180))}"""

async def main():
    if len(ALF) < 2 or not os.path.exists(VID):
        sys.exit('tests/data/ 需要至少兩個 .alf2 檔和 test.mp4（說明見本檔開頭）')
    port = serve(); url = f'http://127.0.0.1:{port}/index.html'
    async with async_playwright() as p:
        b = await p.chromium.launch(headless='--headed' not in sys.argv, args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 1920, 'height': 1080}, accept_downloads=True)
        pg = await ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
        ev = pg.evaluate
        await pg.goto(url); await pg.wait_for_timeout(2000)
        check(await ev("()=>document.querySelector('.tabs').innerText.replace(/\\s+/g,' ').trim()") == '數據比較 理論單圈', '分頁')
        await pg.set_input_files('#fi', ALF); await pg.wait_for_timeout(2500)
        n = await ev("()=>S.ses.length"); check(n >= 2, '載入 .alf2', f'{n} 節')
        check(await ev("()=>document.querySelectorAll('#sesbox tr.lp').length") > 5, '節次表有圈')
        # compare two laps so the sector overlay has something
        await ev("()=>{const s=S.ses[0],L=s.laps.filter(l=>l.timed&&l!==s.best)[0];addSel(L);refresh()}"); await pg.wait_for_timeout(500)
        await pg.click('#fndbtn'); await pg.wait_for_timeout(300)
        check('S1' in (await ev("()=>document.querySelector('#fnd').innerText")), '區段分析')
        await pg.click('#fndx')
        # main page video
        await pg.set_input_files('.slot[data-slot="0"] input[type=file]', VID); await pg.wait_for_timeout(1000)
        await ev("()=>{const s=document.querySelector('.slot[data-slot=\"0\"] select');s.value=S.ses[0].best.id;s.dispatchEvent(new Event('change'))}")
        await pg.wait_for_timeout(400); await ev("()=>{document.querySelector('#vw0 video').currentTime=20}"); await pg.wait_for_timeout(500)
        await pg.click('.slot[data-slot="0"] [data-a=brake]'); await pg.wait_for_timeout(300)
        check('已對齊' in (await ev("()=>document.querySelector('.slot[data-slot=\"0\"] .st').textContent")), '影片對齊')
        await pg.click('[data-fs=vbox]'); await pg.wait_for_timeout(700)
        check(await ev("()=>document.querySelector('#charts').parentNode.id") == 'vfsch', '全螢幕時下方有遙測曲線')
        await pg.click('[data-fs=vbox]'); await pg.wait_for_timeout(400)
        await pg.click('#vplay'); await pg.wait_for_timeout(2000); check(await ev("()=>!document.querySelector('#vw0 video').paused"), '同步播放'); await pg.click('#vplay')
        await pg.select_option('#xslot', '0')
        async with pg.expect_download(timeout=180000) as dl: await pg.click('.xgo:not([data-x=theo])')
        d = await dl.value; check(d.suggested_filename.endswith(('.mp4', '.webm')), '數據比較頁匯出', d.suggested_filename)
        # theo page: pick the session of the first file, use its slowest timed lap on the left
        await pg.click('.tabs [data-tab=theo]'); await pg.wait_for_timeout(400)
        check(await ev("()=>getComputedStyle(document.querySelector('main.app')).display") == 'none', '理論單圈頁不顯示數據比較內容')
        await pg.click('#tpses button:not([disabled])'); await pg.wait_for_timeout(300)
        await pg.set_input_files('[data-tslot="0"] input[type=file]', VID); await pg.wait_for_timeout(1000)
        await pg.click('#tplaps tr[data-tl]:nth-child(2)'); await pg.wait_for_timeout(300)
        await ev("()=>{document.querySelector('#tvw0 video').currentTime=120}"); await pg.wait_for_timeout(500)
        await pg.click('[data-tslot="0"] [data-a=brake]'); await pg.wait_for_timeout(500)
        k = await ev("()=>document.querySelectorAll('#tfnd .fc').length"); check(k >= 2, '區段比較卡片', f'{k} 張')
        for i in range(1, k + 1):
            await pg.click(f'#tfnd .fc:nth-child({i})'); await pg.wait_for_timeout(700)
            gap = await ev(GAP); check(gap < 6, f'跳到 S{i}：兩支影片在同一位置', f'{gap:.1f} m')
        await pg.click('#tfnd .fc:nth-child(1)'); await pg.wait_for_timeout(300); await pg.click('#tvplay'); await pg.wait_for_timeout(3000)
        check(await ev("()=>TVS[1].v.playbackRate") == 1, '理論圈原速播放'); await pg.click('#tvplay')
        await pg.click('[data-fs=tvbox]'); await pg.wait_for_timeout(600)
        check(await ev("()=>document.querySelector('#ana').parentNode.id") == 'tvana', '全螢幕時下方有最快圈 vs 理論圈')
        await pg.click('[data-fs=tvbox]'); await pg.wait_for_timeout(400)
        await pg.select_option('#txslot', 'sbs'); await pg.select_option('#tvpad', '0')
        async with pg.expect_download(timeout=180000) as dl: await pg.click('[data-x=theo]')
        d = await dl.value; check(d.suggested_filename.endswith(('.mp4', '.webm')), '理論單圈並排匯出', d.suggested_filename)
        # saved data survives a reload
        await pg.click('.tabs [data-tab=main]'); await pg.reload(); await pg.wait_for_timeout(3000)
        check(await ev("()=>S.ses.length") == n, '重新整理後數據還在')
        # offline: the service worker serves every file
        await pg.wait_for_timeout(1500); await ev("()=>navigator.serviceWorker.ready")
        await ctx.set_offline(True); await pg.reload(); await pg.wait_for_timeout(3000)
        check(await ev("()=>document.querySelector('.tabs')?.innerText.includes('理論單圈')") is True, '離線也能開啟')
        check(await ev("()=>getComputedStyle(document.body).fontFamily.includes('Barlow')"), '離線時字型與樣式正常')
        await ctx.set_offline(False)
        check(not errs, '沒有 JavaScript 錯誤', '; '.join(errs))
        await b.close()
    print('\n全部通過' if not fails else f'\n{len(fails)} 項沒過：' + '、'.join(fails))
    sys.exit(1 if fails else 0)
asyncio.run(main())
