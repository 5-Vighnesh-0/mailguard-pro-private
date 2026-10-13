
import os
import re

from gunicorn.glogging import Logger

# Monitor manage links carry a secret token in the path; keep it out of the access log (audit L2)
_TOKEN = re.compile(r"(/monitor/)[^/?\s]+")


class RedactingLogger(Logger):
    def atoms(self, resp, req, environ, request_time):
        a = super().atoms(resp, req, environ, request_time)
        for k in ("r", "U", "q"):
            if isinstance(a.get(k), str):
                a[k] = _TOKEN.sub(r"\1[token]", a[k])
        return a


# Hosts like Render set PORT and size memory per plan; WEB_CONCURRENCY trims workers to fit
bind = f"0.0.0.0:{os.getenv('PORT', '5002')}"
workers = int(os.getenv("WEB_CONCURRENCY", "4"))
worker_class = "sync"
threads = 8  # I/O-bound: scans mostly wait on DNS, so more threads cost little memory
timeout = 120
graceful_timeout = 30
# stdout/stderr: the platform (Docker, Render, Fly...) collects and rotates them.
# Files here would keep every visitor IP forever.
accesslog = "-"
logger_class = RedactingLogger
errorlog = "-"
loglevel = "info"
proc_name = "mailguard"
max_requests = 1000
max_requests_jitter = 50
