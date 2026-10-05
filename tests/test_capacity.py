import asyncio
import socket
import threading
import time

import app as A
import urllib3
from email_checker.mtasts_analyzer import read_capped

ANALYZERS = ("analyze_spf", "analyze_dkim", "analyze_dmarc", "analyze_mx", "analyze_dnssec", "analyze_tlsrpt",
             "analyze_bimi", "analyze_mtasts", "analyze_dane", "analyze_blacklists", "analyze_ptr")


def test_slow_domains_do_not_starve_other_scans(monkeypatch):
    def fast(*a, **k):
        return {"analysis": {}, "score": 1, "max_score": 1}

    def slow_for_attacker(domain, *a, **k):
        if domain == "slow.test":
            time.sleep(3)  # a hostile host that never finishes in time
        return fast()

    for name in ANALYZERS:
        monkeypatch.setattr(A, name, fast)
    monkeypatch.setattr(A, "analyze_mtasts", slow_for_attacker)
    monkeypatch.setattr(A, "SCAN_DEADLINE", 0.2)
    for _ in range(12):  # more leftovers than the old shared pool had threads
        asyncio.run(A._run_all_analyzers("slow.test"))
    res = asyncio.run(A._run_all_analyzers("good.test"))
    assert not [k for k, v in res.items() if v["analysis"].get("timed_out")]


def test_read_capped_gives_up_on_a_dribbling_host():
    srv = socket.socket()
    srv.bind(("127.0.0.1", 0))
    srv.listen(1)
    stop = threading.Event()

    def serve():
        conn, _ = srv.accept()
        conn.recv(4096)
        conn.sendall(b"HTTP/1.1 200 OK\r\nContent-Length: 100000\r\n\r\n")
        try:
            while not stop.is_set():
                conn.sendall(b"x")
                time.sleep(0.05)
        except OSError:
            pass
        conn.close()

    threading.Thread(target=serve, daemon=True).start()
    pm = urllib3.PoolManager()
    resp = pm.request("GET", f"http://127.0.0.1:{srv.getsockname()[1]}/", preload_content=False,
                      timeout=urllib3.Timeout(read=5))
    out = []

    def run():
        try:
            read_capped(resp, 10**6, 0.5)
        except Exception as e:
            out.append(e)

    t = threading.Thread(target=run, daemon=True)
    t0 = time.monotonic()
    t.start()
    t.join(3)
    stop.set()
    resp.close()
    srv.close()
    assert not t.is_alive() and time.monotonic() - t0 < 2.5, "read_capped hung on a dribbling host"
    assert isinstance(out[0], TimeoutError)
