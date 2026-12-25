from pathlib import Path
import base64
def data(file,kind):
 return 'data:image/'+kind+';base64,'+base64.b64encode(Path('dist/'+file).read_bytes()).decode()
def asset(ext):
 return next(Path('dist/assets').glob('*.'+ext)).read_text()
html=Path('dist/index.html').read_text().split('<script')[0].replace('/adam_os/logo.svg',data('logo.svg','svg+xml')).replace('/adam_os/192.png',data('192.png','png'))
css=asset('css').replace('/adam_os/lake.webp',data('lake.webp','webp'))
js=asset('js').replace('/adam_os/logo.svg',data('logo.svg','svg+xml')).replace('</script','<\\/script')
Path('../Adam-OS.html').write_text(html+'<style>'+css+'</style></head><body><div id="root"></div><script type="module">'+js+'</script></body></html>')
