# xDrip finto per l'orologio simulato. Uso: xdrip_finto.py <mg> <direzione> <minuti di ritardo>
import http.server, json, math, sys, time
MG, DIR, RIT = int(sys.argv[1]), sys.argv[2], float(sys.argv[3])
class H(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def do_GET(self):
        t = int((time.time() - RIT * 60) * 1000); up = -1 if 'Up' in DIR else 1 if 'Down' in DIR else 0
        out = [{'date': t - i * 300000, 'sgv': int(max(45, min(300, MG + up * 12 * min(i, 6) + (18 * math.sin(i / 3) if i else 0)))), 'direction': DIR, 'noise': 1} for i in range(37)]
        b = json.dumps(out).encode(); self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def log_message(self, *a): print('richiesta', self.path, flush=True)
http.server.ThreadingHTTPServer.allow_reuse_address = True
http.server.ThreadingHTTPServer(('127.0.0.1', 17580), H).serve_forever()
