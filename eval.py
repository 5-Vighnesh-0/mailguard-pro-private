"""Offline evaluation of MailGuard Pro's content analyzer on the SpamAssassin corpus.

Held-out protocol: the heuristic rules were tuned only on files [500:] of each
corpus folder; every metric below is measured on the untouched files [:500].
"""
import json, os, time, statistics
from email_checker.email_analyzer import (analyze_email, parse_email, check_heuristics,
                                          check_authentication, check_reputation,
                                          extract_domain, SPAM_KEYWORDS)

DATA = "data"
def load(d, n=500):
    out=[]
    for fn in sorted(os.listdir(os.path.join(DATA,d)))[:n]:
        try:
            out.append(open(os.path.join(DATA,d,fn), errors="ignore").read())
        except Exception: pass
    return out

spam = load("spam_2"); ham = load("easy_ham_2")
print(f"loaded spam={len(spam)} ham={len(ham)}")

def metrics(tp,fn,tn,fp):
    tpr = tp/(tp+fn) if tp+fn else 0
    fpr = fp/(fp+tn) if fp+tn else 0
    prec = tp/(tp+fp) if tp+fp else 0
    acc = (tp+tn)/(tp+fn+tn+fp)
    f1 = 2*prec*tpr/(prec+tpr) if prec+tpr else 0
    return dict(TPR=round(tpr*100,1), FPR=round(fpr*100,1), precision=round(prec*100,1),
                accuracy=round(acc*100,1), f1=round(f1*100,1), tp=tp, fn=fn, tn=tn, fp=fp)

# --- collect per-email feature scores once ---
records=[]
lat=[]
for label, corpus in (("spam", spam), ("ham", ham)):
    for raw in corpus:
        t0=time.perf_counter()
        r = analyze_email(raw)
        lat.append((time.perf_counter()-t0)*1000)
        if "error" in r:
            continue
        p = r["parsed"]
        auth_hdr_present = bool(p.get("auth_results") or p.get("spf_results"))
        records.append(dict(
            label=label,
            deployed=r["spam_score"],
            heuristic=r["heuristic"]["spam_score"],
            rep_penalty=100-r["reputation"]["trust_score"],
            auth=r["auth"],
            auth_hdr_present=auth_hdr_present,
            subject=(p.get("subject") or "").lower(),
            body=(p.get("body") or "").lower(),
            n_ind=len(r["indicators"]),
        ))

print(f"latency_ms mean={statistics.mean(lat):.2f} p50={statistics.median(lat):.2f} "
      f"p95={sorted(lat)[int(len(lat)*0.95)]:.2f} max={max(lat):.2f}")

def evaluate(scorefn, thr, name):
    tp=fn=tn=fp=0
    for r in records:
        flagged = scorefn(r) >= thr
        if r["label"]=="spam":
            if flagged: tp+=1
            else: fn+=1
        else:
            if flagged: fp+=1
            else: tn+=1
    m=metrics(tp,fn,tn,fp); m["config"]=name; m["threshold"]=thr
    return m

out={}
out["latency_ms"]=dict(mean=round(statistics.mean(lat),2), p50=round(statistics.median(lat),2),
                       p95=round(sorted(lat)[int(len(lat)*0.95)],2), max=round(max(lat),2),
                       n=len(lat))
out["corpus"]=dict(spam=len(spam), ham=len(ham), parsed=len(records))

# A) deployed pipeline as shipped
out["deployed"]=evaluate(lambda r: r["deployed"], 20, "Deployed (heuristic+reputation+auth penalty), thr=20")
out["deployed_thr40"]=evaluate(lambda r: r["deployed"], 40, "Deployed, thr=40")
out["deployed_thr60"]=evaluate(lambda r: r["deployed"], 60, "Deployed, thr=60")

# B) baseline 1: subject keyword match only
def kw_only(r):
    return 100 if any(k in r["subject"] for k in SPAM_KEYWORDS) else 0
out["baseline_keyword_subject"]=evaluate(kw_only, 50, "Baseline: subject keyword match")

# C) baseline 2: content heuristic only (keywords+URLs, subject+body)
out["heuristic_only"]={t: evaluate(lambda r: r["heuristic"], t, f"Heuristic only, thr={t}")
                       for t in (10,20,30,40,50)}

# D) auth-aware variant: apply auth penalty only when auth headers exist and fail
def auth_aware(r):
    s = r["heuristic"]*0.7 + r["rep_penalty"]*0.3
    if r["auth_hdr_present"]:
        a=r["auth"]
        if not a["spf_pass"]: s+=10
        if not a["dkim_pass"]: s+=10
        if not a["dmarc_pass"]: s+=10
    return min(s,100)
out["auth_aware"]={t: evaluate(auth_aware, t, f"Auth-aware variant, thr={t}") for t in (20,30,40,50)}

# E) auth header coverage in corpus
out["auth_header_coverage"]=round(sum(1 for r in records if r["auth_hdr_present"])/len(records)*100,1)

# F) ML Naive Bayes baseline (toy training set shipped in repo)
try:
    from email_checker.ml_spam_classifier import ml_classifier
    tp=fn=tn=fp=0
    for r in records:
        text = (r["subject"]+" "+r["body"])[:3000]
        pred = ml_classifier.predict(text)
        flagged = pred["spam_probability"] >= 50
        if r["label"]=="spam":
            tp+=flagged; fn+= not flagged
        else:
            fp+=flagged; tn+= not flagged
    out["baseline_ml_nb"]=metrics(int(tp),int(fn),int(tn),int(fp))
    out["baseline_ml_nb"]["config"]="Baseline: bundled MultinomialNB (16 toy training docs)"
except Exception as e:
    out["baseline_ml_nb"]={"error":str(e)}

print(json.dumps(out, indent=2))
json.dump(out, open(os.path.join(os.path.dirname(__file__),"eval_results.json"),"w"), indent=2)
