"""Regression: every DNS query must release its socket selector.

dnspython 2.7.0 opened an epoll selector per socket wait and never closed it,
so a long-running server leaked one file descriptor per DNS query until it hit
the open-file limit (1024) and every scan failed with "Analysis failed".
"""

import os
import socket
import time

import dns.exception
import dns.query
import pytest

PROC_FD = "/proc/self/fd"


def _open_fds() -> int:
    return len(os.listdir(PROC_FD))


@pytest.mark.skipif(not os.path.isdir(PROC_FD), reason="needs /proc (Linux)")
def test_socket_waits_do_not_leak_file_descriptors():
    # A bound UDP socket nobody writes to: each wait times out, like a
    # resolver that never answers. No network needed.
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.bind(("127.0.0.1", 0))
        before = _open_fds()
        for _ in range(200):
            with pytest.raises(dns.exception.Timeout):
                dns.query._wait_for(s, True, False, True, time.time() + 0.001)
        assert _open_fds() - before < 5, "DNS socket waits are leaking file descriptors (dnspython < 2.8?)"
