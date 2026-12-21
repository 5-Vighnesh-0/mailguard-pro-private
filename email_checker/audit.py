"""
audit.py — Security log of scan requests (IP address and domain), for abuse
and rate-limit investigations.

It holds personal data (IP addresses), so it is kept only AUDIT_LOG_DAYS
(default 30): each day gets its own file, logs/audit-YYYY-MM-DD.log, and older
files are deleted. Every gunicorn worker appends to the same day file, which
is safe for single-line appends; a rotating handler would race between workers.
"""

import glob
import logging
import os
import time

LOG_DIR = os.getenv("LOG_DIR", "logs")  # serverless hosts allow writes only under /tmp
KEEP_DAYS = int(os.getenv("AUDIT_LOG_DAYS", "30"))

os.makedirs(LOG_DIR, exist_ok=True)


class DailyFileHandler(logging.Handler):
    """Append to today's file; on the first write of a new day, prune old ones."""

    def __init__(self, folder: str, keep_days: int):
        super().__init__()
        self.folder, self.keep_days, self.day, self.stream = folder, keep_days, None, None

    def _path(self, day: str) -> str:
        return os.path.join(self.folder, f"audit-{day}.log")

    def emit(self, record):
        try:
            day = time.strftime("%Y-%m-%d")
            stream = self.stream
            if stream is None or day != self.day:
                if stream:
                    stream.close()
                stream = self.stream = open(self._path(day), "a", encoding="utf-8")
                self.day = day
                prune(self.folder, self.keep_days)
            stream.write(self.format(record) + "\n")
            stream.flush()
        except Exception:
            self.handleError(record)


def prune(folder: str, keep_days: int, now: float | None = None) -> list:
    """Keep today's file and the keep_days - 1 before it; delete older ones."""
    cutoff = time.strftime("%Y-%m-%d", time.localtime((now or time.time()) - (keep_days - 1) * 86400))
    removed = []
    for path in glob.glob(os.path.join(folder, "audit-*.log")):
        if os.path.basename(path)[6:16] < cutoff:
            os.remove(path)
            removed.append(path)
    return removed


audit_logger = logging.getLogger("audit")
audit_logger.setLevel(logging.INFO)
audit_logger.propagate = False  # IP addresses stay out of the general (unpruned) logs
handler = DailyFileHandler(LOG_DIR, KEEP_DAYS)
handler.setFormatter(logging.Formatter("%(asctime)s - %(message)s", datefmt="%Y-%m-%d %H:%M:%S"))
audit_logger.addHandler(handler)


def log_audit_event(ip: str, method: str, path: str, event: str, details: str = ""):
    """Log a security-relevant event."""
    audit_logger.info(
        f"IP={ip} | Method={method} | Path={path} | Event={event} | {details}"
    )
