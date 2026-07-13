from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DEPLOY_DIR = ROOT / "deploy" / "huggingface"


def test_space_metadata_uses_docker_port_7860() -> None:
    readme = (DEPLOY_DIR / "README.md").read_text(encoding="utf-8")

    assert readme.startswith("---\n")
    assert "sdk: docker" in readme
    assert "app_port: 7860" in readme


def test_dockerfile_serves_web_app_on_space_port() -> None:
    dockerfile = (DEPLOY_DIR / "Dockerfile").read_text(encoding="utf-8")

    assert "EXPOSE 7860" in dockerfile
    assert '"--serve-only"' in dockerfile
    assert '"--port", "7860"' in dockerfile
    assert "http://127.0.0.1:7860/api/health" in dockerfile


def test_entrypoint_seeds_auth_without_overwriting_runtime_choice() -> None:
    entrypoint = (DEPLOY_DIR / "entrypoint.sh").read_text(encoding="utf-8")

    assert "ADMIN_AUTH_ENABLED=true" in entrypoint
    assert "grep -q '^ADMIN_AUTH_ENABLED='" in entrypoint
    assert "exec /usr/local/bin/docker-entrypoint.sh" in entrypoint
