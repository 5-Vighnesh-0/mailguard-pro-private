"""DNS-side evaluation: scoring engine vs presence-only baseline, latency, cache effect."""
import json, os, time, statistics
from email_checker.spf_analyzer import analyze_spf
from email_checker.dkim_analyzer import analyze_dkim
from email_checker.dmarc_analyzer import analyze_dmarc
from email_checker.mx_analyzer import analyze_mx
from email_checker.blacklist_analyzer import analyze_blacklists
from email_checker.scoring import calculate_overall_score
from email_checker.cache import dns_cache

DOMAINS = ["google.com","facebook.com","youtube.com","twitter.com","instagram.com",
           "linkedin.com","apple.com","microsoft.com","amazon.com","netflix.com",
           "github.com","wikipedia.org","paypal.com","dropbox.com","adobe.com",
           "salesforce.com","shopify.com","zoom.us","slack.com","discord.com"]

def analyze(domain):
    r = {}
    r["spf"]=analyze_spf(domain); r["dkim"]=analyze_dkim(domain); r["dmarc"]=analyze_dmarc(domain)
    r["mx"]=analyze_mx(domain); r["blacklist"]=analyze_blacklists(domain)
    return r

rows=[]; cold=[]; warm=[]
for d in DOMAINS:
    dns_cache.clear()
    t0=time.perf_counter(); res=analyze(d); t_cold=(time.perf_counter()-t0)*1000
    t0=time.perf_counter(); analyze(d); t_warm=(time.perf_counter()-t0)*1000
    cold.append(t_cold); warm.append(t_warm)
    overall = calculate_overall_score(spf_result=res["spf"], dkim_result=res["dkim"],
        dmarc_result=res["dmarc"], mx_result=res["mx"], blacklist_result=res["blacklist"])
    issues=[]
    for comp,cr in res.items():
        for i in cr.get("issues",[]):
            issues.append(dict(comp=comp, type=i.get("type"), sev=i.get("severity")))
    # presence-only baseline: does SPF/DKIM/DMARC exist at all
    presence = sum([res["spf"]["exists"], res["dkim"]["exists"], res["dmarc"]["exists"]])
    rows.append(dict(domain=d, score=overall["overall_score"], grade=overall["grade"],
        spf=res["spf"]["exists"], dkim=res["dkim"]["exists"], dmarc=res["dmarc"]["exists"],
        dmarc_policy=res["dmarc"]["analysis"].get("policy"),
        spf_lookups=res["spf"]["analysis"].get("lookup_count"),
        spf_all=res["spf"]["analysis"].get("all_mechanism"),
        mx_count=res["mx"]["analysis"].get("server_count"),
        blacklisted=len(res["blacklist"]["analysis"].get("blacklisted") or []),
        presence_baseline=presence, n_issues=len(issues),
        crit=sum(1 for i in issues if i["sev"]=="critical"),
        high=sum(1 for i in issues if i["sev"]=="high"),
        med=sum(1 for i in issues if i["sev"]=="medium"),
        issue_types=sorted({i["type"] for i in issues}),
        cold_ms=round(t_cold,1), warm_ms=round(t_warm,1)))
    print(f"{d:18s} score={overall['overall_score']:3d} {overall['grade']} "
          f"dmarc={rows[-1]['dmarc_policy']} issues={len(issues)} cold={t_cold:.0f}ms warm={t_warm:.0f}ms")

summary=dict(
  n=len(rows),
  spf_pct=round(sum(r["spf"] for r in rows)/len(rows)*100,1),
  dkim_pct=round(sum(r["dkim"] for r in rows)/len(rows)*100,1),
  dmarc_pct=round(sum(r["dmarc"] for r in rows)/len(rows)*100,1),
  dmarc_reject_pct=round(sum(1 for r in rows if r["dmarc_policy"]=="reject")/len(rows)*100,1),
  dmarc_none_pct=round(sum(1 for r in rows if r["dmarc_policy"]=="none")/len(rows)*100,1),
  blacklisted_pct=round(sum(1 for r in rows if r["blacklisted"])/len(rows)*100,1),
  mean_score=round(statistics.mean(r["score"] for r in rows),1),
  median_score=statistics.median(r["score"] for r in rows),
  min_score=min(r["score"] for r in rows), max_score=max(r["score"] for r in rows),
  # domains that pass a presence-only check (all 3 records exist) but still have issues
  presence_pass=sum(1 for r in rows if r["presence_baseline"]==3),
  presence_pass_with_issues=sum(1 for r in rows if r["presence_baseline"]==3 and r["n_issues"]>0),
  total_issues=sum(r["n_issues"] for r in rows),
  cold_mean_ms=round(statistics.mean(cold),1), cold_p95_ms=round(sorted(cold)[int(len(cold)*0.95)],1),
  warm_mean_ms=round(statistics.mean(warm),1),
  speedup=round(statistics.mean(cold)/max(statistics.mean(warm),0.001),1),
)
print(json.dumps(summary, indent=2))
json.dump(dict(rows=rows, summary=summary), open(os.path.join(os.path.dirname(__file__),"eval_dns.json"),"w"), indent=2)
