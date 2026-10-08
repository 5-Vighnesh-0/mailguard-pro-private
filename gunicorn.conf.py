
import os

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
errorlog = "-"
loglevel = "info"
proc_name = "mailguard"
max_requests = 1000
max_requests_jitter = 50
