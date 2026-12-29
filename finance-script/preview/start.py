"""Serve only the isolated UI on localhost. The deployment ID is public."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import re

PUBLIC = Path(__file__).resolve().parent / 'web'
DEPLOYMENT = input("New test deployment ID (AKfy...): ").strip()
if not re.fullmatch(r'AKfy[\w-]{30,240}', DEPLOYMENT, flags=re.ASCII):
    raise SystemExit('Expected a public API executable deployment ID.')
# Do not serve scripts from the archive or install a service worker.
MIME = {'.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css',
        '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml'}
assets = {}
for file in PUBLIC.rglob('*'):
    if not file.is_file() or file.suffix not in MIME or file.name in ('sw.js','registerSW.js'):
        continue
    data = file.read_bytes()
    if file.suffix == '.js':
        data = data.replace(b'LOCAL_EDIT_DEPLOYMENT_PLACEHOLDER', DEPLOYMENT.encode('ascii'))
    assets['/adam_os/' + file.relative_to(PUBLIC).as_posix()] = (data, MIME[file.suffix])

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.headers.get('Host') != 'localhost:3010':
            return self.send_error(403)
        path = urlsplit(self.path).path
        if path == '/adam_os/':
            path += 'index.html'
        if path not in assets:
            return self.send_error(404)
        data, content_type = assets[path]
        self.send_response(200)
        self.send_header('Cache-Control','no-store')
        self.send_header('Content-Type',content_type)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"frame-ancestors 'none'; worker-src 'none'")
        self.end_headers()
        self.wfile.write(data)

with ThreadingHTTPServer(('127.0.0.1',3010), Handler) as server:
    print('Open in a NEW private window: http://localhost:3010/adam_os/#/finance', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
