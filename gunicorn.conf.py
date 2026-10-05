
bind = "0.0.0.0:5002"
workers = 4
worker_class = "sync"
threads = 8  # I/O-bound: scans mostly wait on DNS, so more threads cost little memory
timeout = 120
graceful_timeout = 30
accesslog = "logs/access.log"
errorlog = "logs/error.log"
loglevel = "info"
proc_name = "mailguard"
max_requests = 1000
max_requests_jitter = 50
