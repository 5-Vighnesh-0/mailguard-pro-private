"""Labeled misconfiguration set (eval_labeled.py): MailGuard must catch every
injected fault and stay silent on the clean controls. Offline: the harness
serves a synthetic DNS zone."""
import pytest

pytest.importorskip("checkdmarc")
import eval_labeled  # noqa: E402


def test_every_fault_detected_and_no_false_positives():
    summary = eval_labeled.summarize(eval_labeled.run())
    missed = summary["all_faults"]["mailguard"]
    assert missed["detected"] == missed["of"] == len(eval_labeled.CASES)
    assert summary["clean"]["mailguard_false_positives"] == 0
