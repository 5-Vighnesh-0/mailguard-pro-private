
bind = "0.0.0.0:5002"
workers = 4
worker_class = "sync"
threads = 2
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
