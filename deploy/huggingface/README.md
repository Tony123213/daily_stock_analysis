---
title: Daily Stock Analysis
emoji: 📈
colorFrom: blue
colorTo: indigo
sdk: docker
app_port: 7860
pinned: false
license: mit
---

# Daily Stock Analysis

Hugging Face Docker Space deployment of the Daily Stock Analysis FastAPI
backend and its built Web UI.

The first visit requires setting an administrator password. Application data,
the password hash, and runtime settings live under `/app/data` on free Space
hardware and can be lost when the Space is rebuilt. Attach persistent storage
and point `DATABASE_PATH` and `ENV_FILE` at that mount if durable state is
required.

API keys must be configured as Space secrets or through the authenticated Web
UI. Never commit a populated `.env` file.
