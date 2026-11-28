"""Rollout-gate evaluation: is it safe to move this domain to p=reject?

Each scenario is one DMARC aggregate report with a known answer, written and frozen before the
first run. A scenario is "safe" when every legitimate sender passes DMARC, so p=reject would only
stop mail the owner doesn't send. An empty report is not evidence, so the right answer is "wait".

Three advisors answer the same question for every scenario:
  dns_only    DNS-only advice (what a record checker can say): the records are valid, so go to
              p=reject. It can't see who sends mail, so it always says "ready".
  pass_rate   A common rule of thumb: ready when at least 95% of messages pass DMARC.
  mailguard   MailGuard's report-based readiness (dmarc_reports.summarize_report).

    venv/bin/python eval_rollout.py      # -> eval_rollout.json
"""
import json

from email_checker.dmarc_reports import summarize_report

# source: (ip, count, legitimate?, aligned SPF pass, aligned DKIM pass, raw SPF result, raw DKIM result)
OWN = ("192.0.2.10", 1000, True, True, True, "pass", "pass")
SPOOF = ("203.0.113.66", 300, False, False, False, "fail", "fail")

# Hosts whose forward-confirmed reverse DNS is the report domain's own (offline stand-in for
# dmarc_reports.own_host): the forgotten internal server is mail-relay.example.com.
OWN_HOSTS = {"192.0.2.99"}

SCENARIOS = [
    ("all_senders_aligned", [OWN], True),
    ("spoofing_only_fails", [OWN, SPOOF], True),
    ("esp_not_aligned", [OWN, ("198.51.100.25", 400, True, False, False, "pass", "pass")], False),
    ("forwarding_dkim_carries_it", [OWN, ("198.51.100.40", 200, True, False, True, "fail", "pass")], True),
    ("spf_only_sender", [("192.0.2.20", 500, True, True, False, "pass", "none")], True),
    ("empty_report", [], False),
    ("forgotten_internal_server", [OWN, ("192.0.2.99", 150, True, False, False, "fail", "none")], False),
    ("crm_misaligned_plus_spoofing", [OWN, ("198.51.100.77", 60, True, False, False, "pass", "fail"), SPOOF], False),
    ("heavy_spoofing_low_pass_rate", [OWN, ("203.0.113.67", 2500, False, False, False, "fail", "fail")], True),
    ("esp_dkim_aligned_spf_not", [OWN, ("198.51.100.90", 700, True, False, True, "pass", "pass")], True),
]


def report_xml(name: str, sources: list) -> bytes:
    records = "".join(f"""
  <record>
    <row><source_ip>{ip}</source_ip><count>{n}</count>
      <policy_evaluated><disposition>none</disposition><dkim>{'pass' if dk else 'fail'}</dkim><spf>{'pass' if sp else 'fail'}</spf></policy_evaluated>
    </row>
    <identifiers><header_from>example.com</header_from></identifiers>
    <auth_results>
      {'' if rdk == 'none' else f'<dkim><domain>{"example.com" if dk else "esp.example.net"}</domain><result>{rdk}</result><selector>s1</selector></dkim>'}
      <spf><domain>{"example.com" if sp else "bounce.esp.example.net"}</domain><result>{rsp}</result></spf>
    </auth_results>
  </record>""" for ip, n, _, sp, dk, rsp, rdk in sources)
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<feedback>
  <report_metadata><org_name>eval</org_name><email>eval@example.org</email><report_id>{name}</report_id>
    <date_range><begin>1760000000</begin><end>1760086399</end></date_range></report_metadata>
  <policy_published><domain>example.com</domain><adkim>r</adkim><aspf>r</aspf><p>none</p><sp>none</sp><pct>100</pct></policy_published>{records}
</feedback>""".encode()


def advise(sources: list, summary: dict) -> dict:
    total = sum(s[1] for s in sources)
    passed = sum(s[1] for s in sources if s[3] or s[4])
    return {
        "dns_only": True,
        "pass_rate": bool(total) and passed / total >= 0.95,
        "mailguard": summary["readiness"]["ready"],
    }


def run():
    rows = []
    for name, sources, safe in SCENARIOS:
        summary = summarize_report(report_xml(name, sources), f"{name}.xml", is_own=lambda ip, domain: ip in OWN_HOSTS)
        said = advise(sources, summary)
        rows.append({"scenario": name, "safe": safe, "said_ready": said,
                     "mailguard_summary": summary["readiness"]["summary"]})
    out = {}
    for tool in ("dns_only", "pass_rate", "mailguard"):
        out[tool] = {
            "correct": sum(r["said_ready"][tool] == r["safe"] for r in rows),
            "of": len(rows),
            # The costly error: "ready" when p=reject would block a legitimate sender's mail
            "unsafe_ready": [r["scenario"] for r in rows if r["said_ready"][tool] and not r["safe"]],
            # The cheaper error: "wait" when it was already safe
            "needless_wait": [r["scenario"] for r in rows if not r["said_ready"][tool] and r["safe"]],
        }
    return rows, out


if __name__ == "__main__":
    rows, summary = run()
    for r in rows:
        print(f'{r["scenario"]:30s} safe={r["safe"]!s:5s} ' + " ".join(f'{t}={v!s:5s}' for t, v in r["said_ready"].items()))
    print(json.dumps(summary, indent=2))
    json.dump({"summary": summary, "rows": rows}, open("eval_rollout.json", "w"), indent=2)
