# Finge xDrip e Nightscout: una lettura inventata al minuto. Scrive quando l'orologio chiede. Se c'è /tmp/guasto, xDrip non risponde
import http.server, json, math, os, time
T0 = time.time()
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        ora = time.time(); u = int((ora - T0) // 60); chi = self.path.split("?")[0]
        if chi == "/sgv.json" and os.path.exists("/tmp/guasto"): return self.send_error(404)
        l = [{"date": int((T0 - 5 + 60 * k) * 1000), "sgv": int(120 + 25 * math.sin(k / 8)), "direction": "FortyFiveUp"} for k in range(u, u - 15, -1)]
        c = json.dumps(l).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(c))); self.end_headers(); self.wfile.write(c)
        print("%s finto: secondo %d, risponde %d, lettura di %d secondi prima" % (chi[1:].split(".")[0], ora - T0, l[0]["sgv"], ora - l[0]["date"] / 1000), flush=True)
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("127.0.0.1", 17580), H).serve_forever()
