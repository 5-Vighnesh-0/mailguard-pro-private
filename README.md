# MailGuard Pro — Email Authentication Analyzer

A production-ready tool for analyzing SPF, DKIM, and DMARC records.

## Features

- **SPF Analysis**: Parse records, count DNS lookups, detect misconfigurations
- **DKIM Verification**: Probe selectors, check key strength, detect testing mode
- **DMARC Analysis**: Check policy strength, enforcement, reporting
- **Rollout Advisor**: Phased plan to move from monitoring to enforcement
- **Web Interface**: Modern dark theme with charts and visualizations
- **REST API**: JSON endpoint for programmatic access
- **Caching**: In-memory DNS cache to reduce latency
- **Validation**: Input sanitization and error handling

## Installation

```bash
# Clone the repository
git clone https://github.com/yourusername/email-checker.git
cd email-checker

# Create virtual environment
python3 -m venv venv
source venv/bin/activate  # On Linux/Mac
# venv\Scripts\activate  # On Windows

# Install dependencies
pip install -r requirements.txt

# Copy environment template
cp .env.example .env

# Edit .env with your settings
