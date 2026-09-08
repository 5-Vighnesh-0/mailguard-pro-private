"""
attachment_scanner.py — Checks email attachments against known malware hashes.
"""

import hashlib
import logging
from typing import Dict, List

logger = logging.getLogger(__name__)

# Known malware MD5 hashes (example — in production use VirusTotal API)
KNOWN_MALWARE_HASHES = {
    "44d88612fea8a8f36de82e1278abb02f": "WannaCry ransomware",
    "99017f6eebbac24f351415dd410d522d": "Locky ransomware",
    "da2c8e8f8e2c8e8f8e2c8e8f8e2c8e8f": "Example malware",
}


def calculate_file_hash(file_bytes: bytes, algorithm: str = "md5") -> str:
    """Calculate hash of file bytes."""
    if algorithm == "md5":
        return hashlib.md5(file_bytes).hexdigest()
    elif algorithm == "sha256":
        return hashlib.sha256(file_bytes).hexdigest()
    elif algorithm == "sha1":
        return hashlib.sha1(file_bytes).hexdigest()
    return ""


def check_attachment(file_bytes: bytes, filename: str) -> Dict:
    """
    Check if attachment matches known malware.

    Returns:
        Dict with scan results
    """
    result = {
        "filename": filename,
        "size_bytes": len(file_bytes),
        "md5": "",
        "sha256": "",
        "status": "clean",
        "malware_name": None,
    }

    # Calculate hashes
    result["md5"] = calculate_file_hash(file_bytes, "md5")
    result["sha256"] = calculate_file_hash(file_bytes, "sha256")

    # Check against known malware
    if result["md5"] in KNOWN_MALWARE_HASHES:
        result["status"] = "malware_detected"
        result["malware_name"] = KNOWN_MALWARE_HASHES[result["md5"]]

    # Check file type
    extension = filename.lower().split(".")[-1] if "." in filename else ""
    dangerous_extensions = ["exe", "scr", "bat", "cmd", "js", "vbs", "ps1", "jar"]

    if extension in dangerous_extensions:
        if result["status"] == "clean":
            result["status"] = "suspicious"
        result["dangerous_extension"] = True
    else:
        result["dangerous_extension"] = False

    return result


# Note: For production, integrate with VirusTotal API
# https://developers.virustotal.com/reference
# Requires API key
