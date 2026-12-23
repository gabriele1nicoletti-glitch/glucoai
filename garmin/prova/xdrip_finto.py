# Finge xDrip sul telefono: una lettura inventata al minuto. Scrive quando l'orologio chiede
import http.server, json, math, time
T0 = time.time()
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        ora = time.time(); u = int((ora - T0) // 60)
        l = [{"date": int((T0 - 5 + 60 * k) * 1000), "sgv": int(120 + 25 * math.sin(k / 8)), "direction": "FortyFiveUp"} for k in range(u, u - 15, -1)]
        c = json.dumps(l).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(c))); self.end_headers(); self.wfile.write(c)
        print("xDrip finto: secondo %d, %s, risponde %d" % (ora - T0, self.path.split("?")[0], l[0]["sgv"]), flush=True)
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("127.0.0.1", 17580), H).serve_forever()
