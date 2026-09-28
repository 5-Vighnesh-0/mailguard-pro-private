"""
test_generator.py — Suggested-record generation (offline).
"""

from email_checker.generator import flatten_spf, generate_records, split_txt


def leaf(domain, cost=1, ips=(), terms=(), children=(), error=None, via="include"):
    return {"domain": domain, "via": via, "cost": cost, "self_cost": 1, "ips": list(ips), "terms": list(terms), "children": list(children), "error": error}


def tree(children, ips=()):
    return {"domain": "example.com", "via": "root", "cost": sum(c["cost"] for c in children), "ips": list(ips), "terms": [], "children": children, "error": None}


class TestFlattening:
    def test_inlines_only_enough_to_reach_target(self):
        t = tree([leaf(f"v{i}.example", ips=[f"ip4:192.0.2.{i}"]) for i in range(10)])
        flat = flatten_spf(t, "-", target=8)
        assert flat["lookups"] == 8 and len(flat["flattened"]) == 2

    def test_never_inlines_macros_or_mx(self):
        t = tree([leaf("macro.example", cost=2, terms=["exists:%{i}.x.example"]), leaf("mx.example", terms=["mx"])] + [leaf(f"v{i}.example", ips=[f"ip4:192.0.2.{i}"]) for i in range(8)])
        flat = flatten_spf(t, "-", target=8)
        assert "macro.example" in flat["kept"] and "mx.example" in flat["kept"]
        assert "include:macro.example" in flat["value"]

    def test_prefers_cheap_to_inline_branches(self):
        big = leaf("big.example", ips=[f"ip4:198.51.100.{i}" for i in range(50)])
        small = leaf("small.example", cost=2, children=[leaf("inner.example", ips=["ip4:192.0.2.1"])], ips=["ip4:192.0.2.9"])
        t = tree([big, small] + [leaf(f"v{i}.example", terms=["a"]) for i in range(7)])
        flat = flatten_spf(t, "-", target=8)
        assert flat["flattened"] == ["small.example"]

    def test_keeps_qualifier(self):
        t = tree([leaf(f"v{i}.example", ips=[f"ip4:192.0.2.{i}"]) for i in range(10)])
        assert flatten_spf(t, "~")["value"].endswith("~all")

    def test_split_txt(self):
        assert [len(x) for x in split_txt("a" * 600)] == [255, 255, 90]


def base_results(**over):
    r = {
        "spf": {"exists": True, "raw_record": "v=spf1 -all", "analysis": {"lookup_count": 0, "effective_all": "-"}},
        "dmarc": {"exists": True, "raw_record": "v=DMARC1; p=reject; sp=reject; rua=mailto:d@example.com", "analysis": {"policy": "reject", "tags": {"v": "DMARC1", "p": "reject", "sp": "reject", "rua": "mailto:d@example.com"}}},
        "tlsrpt": {"exists": True},
        "bimi": {"exists": True},
        "mtasts": {"exists": True, "analysis": {"mode": "enforce", "mx_uncovered": []}},
        "mx": {"exists": True, "analysis": {"mx_servers": [{"server": "mx1.example.com"}]}},
    }
    r.update(over)
    return r


class TestGenerateRecords:
    def test_fully_configured_domain_needs_nothing(self):
        assert generate_records("example.com", base_results()) == []

    def test_dmarc_steps_up_one_stage_and_keeps_reporting(self):
        dm = {"exists": True, "raw_record": "v=DMARC1; p=none; rua=mailto:d@example.com", "analysis": {"policy": "none", "tags": {"v": "DMARC1", "p": "none", "rua": "mailto:d@example.com"}}}
        rec = next(r for r in generate_records("example.com", base_results(dmarc=dm)) if r["id"] == "dmarc")
        assert "p=quarantine" in rec["value"] and "rua=mailto:d@example.com" in rec["value"]

    def test_missing_dmarc_starts_at_none(self):
        rec = next(r for r in generate_records("example.com", base_results(dmarc={"exists": False, "analysis": {}})) if r["id"] == "dmarc")
        assert rec["status"] == "new" and "p=none" in rec["value"]

    def test_mtasts_policy_lists_every_mx(self):
        res = base_results(mtasts={"exists": False, "analysis": {}}, mx={"exists": True, "analysis": {"mx_servers": [{"server": "mx1.example.com."}, {"server": "mx2.example.com"}]}})
        policy = next(r for r in generate_records("example.com", res) if r["id"] == "mtasts-policy")
        assert "mx: mx1.example.com\n" in policy["value"] and "mx: mx2.example.com\n" in policy["value"]
        assert "mode: testing" in policy["value"]

    def test_bimi_waits_for_dmarc_enforcement(self):
        dm = {"exists": True, "raw_record": "v=DMARC1; p=none", "analysis": {"policy": "none", "tags": {"v": "DMARC1", "p": "none"}}}
        ids = [r["id"] for r in generate_records("example.com", base_results(dmarc=dm, bimi={"exists": False}))]
        assert "bimi" not in ids
