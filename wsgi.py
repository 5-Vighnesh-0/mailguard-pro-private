"""
wsgi.py — WSGI entry point for production servers.

This file is what gunicorn loads. It imports the Flask app
from app.py and exposes it as 'app'.
"""

from app import app  # noqa: F401 (the WSGI entry point gunicorn loads)

# This is the object gunicorn looks for
# Usage: gunicorn -w 4 -b 0.0.0.0:5000 wsgi:app
