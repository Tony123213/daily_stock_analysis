from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEPLOY_DIR = ROOT / "deploy" / "render"


def test_blueprint_defines_free_docker_web_service() -> None:
    blueprint = (ROOT / "render.yaml").read_text(encoding="utf-8")

    assert "type: web" in blueprint
    assert "runtime: docker" in blueprint
    assert "plan: free" in blueprint
    assert "dockerfilePath: ./deploy/render/Dockerfile" in blueprint
    assert "healthCheckPath: /api/health" in blueprint


def test_dockerfile_uses_render_port_and_serves_web_app() -> None:
    dockerfile = (DEPLOY_DIR / "Dockerfile").read_text(encoding="utf-8")

    assert "EXPOSE 10000" in dockerfile
    assert "--serve-only" in dockerfile
    assert '${PORT:-10000}' in dockerfile
    assert "COPY --from=web-builder /app/static ./static/" in dockerfile


def test_entrypoint_protects_fresh_public_instance() -> None:
    entrypoint = (DEPLOY_DIR / "entrypoint.sh").read_text(encoding="utf-8")

    assert "ADMIN_AUTH_ENABLED=true" in entrypoint
    assert "grep -q '^ADMIN_AUTH_ENABLED='" in entrypoint
    assert "exec /usr/local/bin/docker-entrypoint.sh" in entrypoint
