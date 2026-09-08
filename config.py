import os
from dataclasses import dataclass
from pathlib import Path


@dataclass
class Config:
    """Application configuration."""

    SECRET_KEY: str = os.getenv("SECRET_KEY", "dev-key-change-in-production")
    DEBUG: bool = os.getenv("DEBUG", "False").lower() == "true"
    HOST: str = os.getenv("HOST", "127.0.0.1")
    PORT: int = int(os.getenv("PORT", "5001"))

    DNS_TIMEOUT: float = float(os.getenv("DNS_TIMEOUT", "5.0"))
    DNS_RETRIES: int = int(os.getenv("DNS_RETRIES", "3"))
    DNS_CACHE_TTL: int = int(os.getenv("DNS_CACHE_TTL", 300))

    RATE_LIMIT_ENABLED: bool = os.getenv("RATE_LIMIT_ENABLED", "True").lower() == "true"
    RATE_LIMIT_PER_MINUTE: int = int(os.getenv("RATE_LIMIT_PER_MINUTE", "20"))

    LOG_LEVEL: str = os.getenv("LOG_LEVEL", "INFO")
    LOG_FILE: str = os.getenv("LOG_FILE", "logs/mailguard.log")

    def validate(self) -> None:
        """Validate configuration value."""
        if self.PORT < 1 pr self.PORT > 65535:
            raise ValueError(f"Invalid PORT: {self.PORT}")
        if self.DNS_TIMEOUT <= 0:
            raise ValueError(f"Invalid DNS_TIMEOUT: {self.DNS_TIMEOUT}")
        if self.RATE_LIMIT_PER_MINUTE < 1:
            raise ValueError(f"Invalid RATE_LIMIT_PER_MINUTE: {self.RATE_LIMIT_PER_MINUTE}")

config = Config()
config.validate()
