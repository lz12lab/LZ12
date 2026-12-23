import json, os, socket, threading, time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path

host, peer = os.environ['BIND'], os.environ['PEER']
origin = 'http://'+host+':3004'
parent = 'http://'+host+':3002'
lock = threading.Lock()
state = dict(phase='idle')
current = None

def channel(path, timeout):
    sock = socket.socket(socket.AF_UNIX)
    sock.settimeout(timeout)
    sock.connect(path)
    return sock

def status():
    with lock:
        data = dict(state, busy=current is not None)
    data['seconds'] = max(0,round(data.pop('until',0)-time.monotonic()))
    try:
        with channel('/run/lz12-muse/chat.sock',2) as s:
            s.sendall(b'{"op":"muse_name"}\n')
            info = json.loads(s.makefile('rb').readline(2048))
            data.update(paired=info['paired'], connected=info['ok'])
    except Exception:
        data.update(paired=None, connected=False)
    return data

def monitor(sock):
    global current
    result = 'failed'
    try:
        with sock, sock.makefile('rb') as stream:
            for line in stream:
                value = line.decode().strip()
                if value.startswith('device '):
                    with lock:
                        if state['phase']!='stopping':
                            state.update(phase='waiting',device=value[7:80],until=time.monotonic()+600)
                elif value in ('invalid','paired','expired','removed','cancelled','exists','check'):
                    result = value
    finally:
        with lock:
            state.clear()
            state.update(phase=result)
            current = None

def action(data):
    global current
    op = data.get('op')
    with lock:
        if op=='cancel' and current and state['phase'] in ('pair','waiting'):
            current.shutdown(socket.SHUT_WR)
            state.update(phase='stopping')
            return 200
        if current:
            return 409
        if op=='pair' and isinstance(data.get('token'),str) and len(data['token'])<=100:
            body = dict(op=op,token=data['token'])
        elif op in ('reset','unpair') and data.get('confirm')==op.upper():
            body = dict(op=op,confirm=data['confirm'])
        else:
            return 400
        sock = channel('/run/lz12-muse-control.sock',750)
        sock.sendall(json.dumps(body).encode()+b'\n')
        current = sock
        state.update(phase=op)
        threading.Thread(target=monitor,args=(sock,),daemon=True).start()
        return 200

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass
    def setup(self):
        super().setup()
        self.connection.settimeout(6)
    def respond(self,code,body=b'',mime='application/json'):
        self.send_response(code)
        self.send_header('Content-Type',mime+'; charset=utf-8')
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; frame-ancestors "+parent)
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def allowed(self):
        return self.client_address[0]==peer and self.headers.get('Host')==origin[7:]
    def do_GET(self):
        if not self.allowed():
            return self.respond(403)
        if self.path=='/status':
            return self.respond(200,json.dumps(status()).encode())
        files={'/zh':('zh.html','text/html'),'/':('index.html','text/html'),'/pair.js':('pair.js','text/javascript'),'/pair.css':('pair.css','text/css')}
        if self.path not in files:
            return self.respond(404)
        name,mime = files[self.path]
        self.respond(200,Path(__file__).with_name(name).read_bytes(),mime)
    def do_POST(self):
        if not (self.allowed() and self.path=='/action' and self.headers.get('Origin')==origin and
                self.headers.get('X-Muse')=='1' and self.headers.get('Content-Type')=='application/json'):
            return self.respond(403)
        try:
            size = int(self.headers['Content-Length'])
            if not 0<size<=512:
                return self.respond(400)
            data = json.loads(self.rfile.read(size))
            code = action(data) if isinstance(data,dict) else 400
        except Exception:
            code = 503
        self.respond(code,b'{}')

if __name__=='__main__':
    ThreadingHTTPServer((host,3004),Handler).serve_forever()
