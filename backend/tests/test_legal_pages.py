"""Gizlilik ve hesap silme sayfaları: Play Store ikisini de herkese açık ister."""
import dataclasses

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.routers import platform

client = TestClient(app)


@pytest.fixture(autouse=True)
def operator(monkeypatch):
    monkeypatch.setattr(platform, "settings", dataclasses.replace(
        platform.settings, legal_entity_name="Deneme & Ortakları", privacy_contact_email="gizlilik@mihenk.test"))


@pytest.mark.parametrize("path", ["/privacy", "/hesap-silme"])
def test_legal_page_names_the_operator_and_contact(path: str) -> None:
    response = client.get(path)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert "Mihenk" in response.text
    assert "Deneme &amp; Ortakları" in response.text
    assert "mailto:gizlilik@mihenk.test" in response.text
    assert "{{" not in response.text
    assert "LEGAL_ENTITY_NAME" not in response.text


def test_privacy_page_names_the_ai_provider_and_links_to_deletion() -> None:
    page = client.get("/privacy").text
    assert "Google Gemini" in page
    assert 'href="/hesap-silme"' in page


def test_deletion_page_opens_from_an_external_link() -> None:
    response = client.get("/hesap-silme", headers={"sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate"})
    assert response.status_code == 200
