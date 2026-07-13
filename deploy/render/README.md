# Render deployment

The repository-root `render.yaml` creates one free Docker web service that
serves both the FastAPI backend and the built Web UI.

## Deploy

1. Push this repository to GitHub.
2. In Render, choose **New > Blueprint** and connect the repository.
3. Select the branch containing `render.yaml`, then apply the Blueprint.
4. Wait for `/api/health` to become healthy and use the generated
   `https://<service>.onrender.com` URL as `API_ORIGIN` for the Sites frontend.

No secret is committed by this deployment adapter. Add market-data and LLM
credentials in Render's environment settings or in the authenticated Web UI.

## Free-tier state warning

Render's free web-service filesystem is ephemeral. The SQLite database,
administrator password hash, reports, and managed settings under `/app/data`
can be lost on restart or redeploy. The entrypoint therefore enables
administrator authentication whenever a fresh settings file is created, and
the first visit asks for a new administrator password.

Use a paid persistent disk, or migrate the state to an external durable store,
before relying on this deployment for production data.
