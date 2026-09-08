import logging
import os

os.makedirs("logs", exist_ok=True)

audit_logger = logging.getLogger("audit")
audit_logger.setLevel(logging.INFO)

handler = logging.FileHandler("logs/audit.log")
handler.setFormatter(
    logging.Formatter("%(asctime)s - %(message)s", datefmt="%Y-%m-%d %H:%M:%S")
)

audit_logger.addHandler(handler)


def log_audit_event(ip: str, method: str, path: str, event: str, details: str = ""):
    """Log a security-relevant event."""
    audit_logger.info(
        f"IP={ip} | Method={method} | Path={path} | Event={event} | {details}"
    )
