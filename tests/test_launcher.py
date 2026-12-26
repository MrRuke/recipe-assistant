import launcher


def started_host(monkeypatch) -> str:
    calls = []
    monkeypatch.setattr(launcher.uvicorn, "run", lambda app, **kw: calls.append(kw))
    launcher.run_server()
    return calls[0]["host"]


def test_only_this_computer_can_reach_the_app_by_default(monkeypatch):
    monkeypatch.delenv("APP_HOST", raising=False)
    assert started_host(monkeypatch) == "127.0.0.1"


def test_docker_can_open_the_app_to_its_container_network(monkeypatch):
    monkeypatch.setenv("APP_HOST", "0.0.0.0")
    assert started_host(monkeypatch) == "0.0.0.0"
