"""Run from the repository root after building the edit executable and preview UI."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import sys

web = Path(sys.argv[1])
assert any(b'LOCAL_EDIT_DEPLOYMENT_PLACEHOLDER' in f.read_bytes() for f in (web/'assets').glob('*.js'))
with ZipFile(sys.argv[2],'w',ZIP_DEFLATED) as z:
    for name in ['Finance.gs','appsscript.json']:
        z.write(Path('finance-executable/edit')/name,name)
    for name in ['start.py','Start-Windows.cmd']:
        f = Path('finance-script/preview')/name
        z.writestr(name, f.read_text().replace('\n','\r\n'))
    z.writestr('Windows-設定說明.txt',Path('finance-script/EDIT.md').read_text().split('## 開發')[0].encode('utf-8-sig'))
    for f in web.rglob('*'):
        if f.is_file() and f.name not in ['registerSW.js','sw.js','manifest.webmanifest'] and not f.name.startswith('workbox-'):
            content=f.read_bytes()
            if f.name=='index.html':
                html=content.decode('utf-8')
                html=html.replace('<link rel="manifest" href="/adam_os/manifest.webmanifest">','').replace('<script id="vite-plugin-pwa:register-sw" src="/adam_os/registerSW.js"></script>','')
                assert 'registerSW.js' not in html
                assert 'id="root"' in html and 'type="module"' in html
                content=html.encode('utf-8')
            z.writestr('web/'+f.relative_to(web).as_posix(),content)
