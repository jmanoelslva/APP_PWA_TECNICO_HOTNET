import json

from fastapi.testclient import TestClient

from app import config, permissoes
from app.sessions import TechnicianSession


def sessao(nome):
    return TechnicianSession(session_id="s", username=nome, controllr_cookie="c", created_at=0)


def test_primeira_subida_importa_listas_do_env(monkeypatch):
    monkeypatch.setattr(config, "AUDITORIA_USUARIOS", {"chefe"})
    monkeypatch.setattr(config, "COLETOR_USUARIOS", {"*", "joao"})
    assert permissoes.pode("Chefe", "auditoria")
    assert not permissoes.pode("joao", "auditoria")
    assert permissoes.pode("qualquer", "coletor")
    with open(config.PERMISSOES_PATH, encoding="utf-8") as f:
        assert json.load(f)["todos"]["coletor"] is True


def test_admin_tem_tudo_e_nao_e_alterado(monkeypatch):
    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    assert permissoes.pode("chefe", "coletor") and permissoes.pode("chefe", "auditoria")
    try:
        permissoes.alterar("chefe", "coletor", False, "chefe")
        raise AssertionError("admin não pode ser alterado")
    except ValueError:
        pass


def test_alterar_registra_historico_e_ignora_repeticao():
    assert permissoes.alterar("chefe", "coletor", True, "Joao")
    assert not permissoes.alterar("chefe", "coletor", True, "joao")
    assert permissoes.pode("joao", "coletor")
    h = permissoes.estado()["historico"]
    assert len(h) == 1 and h[0]["alvo"] == "joao" and h[0]["ligado"] is True
    assert permissoes.alterar("chefe", "coletor", True, None)
    assert permissoes.pode("outro", "coletor")


def test_visto_e_incluir():
    permissoes.visto("Maria", "Maria Silva")
    assert not permissoes.incluir("maria")
    assert permissoes.incluir("novo")
    usuarios = {u["usuario"]: u for u in permissoes.estado()["usuarios"]}
    assert usuarios["maria"]["nome"] == "Maria Silva" and not usuarios["maria"]["nunca_entrou"]
    assert usuarios["novo"]["nunca_entrou"]


def test_rotas_so_para_admin(monkeypatch):
    from app.deps import get_current_session
    from app.main import app

    monkeypatch.setattr(config, "ADMIN_USUARIOS", {"chefe"})
    c = TestClient(app)
    try:
        app.dependency_overrides[get_current_session] = lambda: sessao("joao")
        assert c.get("/permissoes").status_code == 403
        app.dependency_overrides[get_current_session] = lambda: sessao("chefe")
        r = c.put("/permissoes", json={"acesso": "auditoria", "ligado": True, "usuario": "joao"})
        assert r.status_code == 200 and r.json()["historico"][0]["por"] == "chefe"
        assert c.put("/permissoes", json={"acesso": "coletor", "ligado": False, "usuario": "chefe"}).status_code == 400
        assert c.post("/permissoes", json={"usuario": "x y"}).status_code == 422
        assert c.post("/permissoes", json={"usuario": "novo.tec", "coletor": True}).status_code == 200
        assert c.post("/permissoes", json={"usuario": "novo.tec"}).status_code == 409
        assert permissoes.pode("novo.tec", "coletor")
    finally:
        app.dependency_overrides.clear()
