"""Small security helpers: encrypt stored GitHub tokens and mask secrets in any text
(logs, AI prompts, reports). Repository content is untrusted, so it is always redacted
before it is sent to the AI or shown in a report."""

import os
import re

from cryptography.fernet import Fernet, InvalidToken


def _fernet() -> Fernet:
    return Fernet(os.environ["TOKEN_ENC_KEY"].encode())


def encrypt(value: str) -> str:
    return _fernet().encrypt(value.encode()).decode()


def decrypt(value: str) -> str:
    try:
        return _fernet().decrypt(value.encode()).decode()
    except (InvalidToken, ValueError):
        return ""


_SECRET_PATTERNS = [
    re.compile(r"sk-[A-Za-z0-9_\-]{16,}"),                 # OpenAI style keys
    re.compile(r"gh[pousr]_[A-Za-z0-9]{20,}"),              # GitHub tokens
    re.compile(r"github_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"AKIA[0-9A-Z]{16}"),                        # AWS access keys
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"(?i)((?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*)['\"]?[^\s'\"]{4,}"),
]


def redact(text: str) -> str:
    """Replace anything that looks like a secret with ***REDACTED***."""
    if not text:
        return text
    for pattern in _SECRET_PATTERNS:
        if pattern.groups:
            text = pattern.sub(lambda m: m.group(1) + "***REDACTED***", text)
        else:
            text = pattern.sub("***REDACTED***", text)
    return text
