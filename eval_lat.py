import asyncio, time, statistics, json, os
from app import _run_all_analyzers
from email_checker.cache import dns_cache
D=["google.com","facebook.com","twitter.com","apple.com","microsoft.com","amazon.com",
   "netflix.com","github.com","paypal.com","adobe.com","shopify.com","slack.com"]
cold=[];warm=[]
for d in D:
    dns_cache.clear()
    t=time.perf_counter(); asyncio.run(_run_all_analyzers(d)); cold.append((time.perf_counter()-t)*1000)
    t=time.perf_counter(); asyncio.run(_run_all_analyzers(d)); warm.append((time.perf_counter()-t)*1000)
    print(f"{d:16s} cold={cold[-1]:7.1f}ms warm={warm[-1]:6.1f}ms")
r=dict(n=len(D),
  cold_mean=round(statistics.mean(cold),1), cold_p50=round(statistics.median(cold),1),
  cold_p95=round(sorted(cold)[int(len(cold)*0.95)],1), cold_max=round(max(cold),1),
  warm_mean=round(statistics.mean(warm),1), warm_p95=round(sorted(warm)[int(len(warm)*0.95)],1),
  speedup=round(statistics.mean(cold)/statistics.mean(warm),1))
print(json.dumps(r,indent=2))
json.dump(r,open(os.path.join(os.path.dirname(__file__),"eval_lat.json"),"w"),indent=2)
