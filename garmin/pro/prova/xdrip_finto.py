# Finge xDrip e Nightscout con gli intervalli veri del sensore (1, 2, 1, 5 minuti...). Per ogni lettura scrive dopo quanto l'orologio l'ha avuta
import http.server, json, math, os, time
T0 = time.time() - 5
SALTI = [1, 2, 1, 2, 2, 1, 5, 1, 1, 2, 2, 1]
ARRIVI, m = [], 0
for i in range(200): ARRIVI.append(m); m += SALTI[i % len(SALTI)]
viste = set()
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        ora = time.time(); chi, _, q = self.path.partition("?")
        if chi == "/sgv.json" and os.path.exists("/tmp/guasto"): return self.send_error(404)
        n = int(dict(p.split("=") for p in q.split("&") if p.count("=") == 1).get("count", 15))
        t = [a for a in range(-90, 0, 2)] + [a for a in ARRIVI if T0 + a * 60 <= ora]
        l = [{"date": int((T0 + a * 60) * 1000), "sgv": int(120 + 25 * math.sin(a / 12)), "direction": "FortyFiveUp"} for a in t[::-1][:n]]
        c = json.dumps(l).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(c))); self.end_headers(); self.wfile.write(c)
        nuova = t[-1] not in viste; viste.add(t[-1])
        print("%s finto: secondo %d, count %d%s" % (chi[1:].split(".")[0], ora - T0, n, ", LETTURA NUOVA presa dopo %.1f s" % (ora - T0 - t[-1] * 60) if nuova else ""), flush=True)
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(("127.0.0.1", 17580), H).serve_forever()
