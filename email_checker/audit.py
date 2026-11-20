import logging
import os

LOG_DIR = os.getenv("LOG_DIR", "logs")  # serverless hosts allow writes only under /tmp
os.makedirs(LOG_DIR, exist_ok=True)

audit_logger = logging.getLogger("audit")
audit_logger.setLevel(logging.INFO)

handler = logging.FileHandler(os.path.join(LOG_DIR, "audit.log"))
handler.setFormatter(
    logging.Formatter("%(asctime)s - %(message)s", datefmt="%Y-%m-%d %H:%M:%S")
)

audit_logger.addHandler(handler)


def log_audit_event(ip: str, method: str, path: str, event: str, details: str = ""):
    """Log a security-relevant event."""
    audit_logger.info(
        f"IP={ip} | Method={method} | Path={path} | Event={event} | {details}"
    )
