"""Catalog barcodes: nullable, leading zeroes, old rows, tenant isolation.

Run with the local-only test database from conftest. No external data or charges.
"""
from tests.conftest import register_and_login


def test_product_barcode_roundtrip_and_tenant_isolation(client):
    owner = register_and_login(client, "barcode-shop", "owner@barcode-shop.example.com")
    other = register_and_login(client, "barcode-second-shop", "owner@barcode-second-shop.example.com")
    assert client.get("/api/products/capabilities", headers=owner).json() == {"barcode": True}
    sample = {"name": "Demo product", "price": "25.00", "stock_quantity": 5}
    old_style = client.post("/api/products/", headers=owner, json=sample)
    assert old_style.status_code == 201, old_style.text
    assert old_style.json()["barcode"] is None
    created = client.post("/api/products/", headers=owner, json={**sample, "barcode": " 0123456789012 "})
    assert created.status_code == 201, created.text
    product_id = created.json()["id"]
    assert created.json()["barcode"] == "0123456789012"
    assert client.get(f"/api/products/{product_id}", headers=other).status_code == 404
    assert all(p["id"] != product_id for p in client.get("/api/products/", headers=other).json())
    updated = client.put(f"/api/products/{product_id}", headers=owner, json={"barcode": "00042"})
    assert updated.status_code == 200
    assert updated.json()["barcode"] == "00042"
    assert client.get(f"/api/products/{product_id}", headers=owner).json()["barcode"] == "00042"
    assert client.put(f"/api/products/{product_id}", headers=owner, json={"barcode": "x"*129}).status_code == 422
    cleared = client.put(f"/api/products/{product_id}", headers=owner, json={"barcode": None})
    assert cleared.status_code == 200
    assert cleared.json()["barcode"] is None


def test_barcode_additive_migration_preserves_legacy_rows(client, db_session):
    from sqlalchemy import text
    owner = register_and_login(client, "barcode-legacy", "owner@barcode-legacy.example.com")
    legacy = client.post("/api/products/", headers=owner, json={"name":"Legacy demo","price":"12.50","stock_quantity":3})
    assert legacy.status_code == 201, legacy.text
    product_id = legacy.json()["id"]
    # Disposable test schema only: model the schema before the new field was introduced.
    db_session.execute(text("ALTER TABLE products DROP COLUMN barcode"))
    db_session.execute(text("ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode VARCHAR(128)"))
    db_session.execute(text("ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode VARCHAR(128)"))
    db_session.commit()
    r = client.get(f"/api/products/{product_id}", headers=owner)
    assert r.status_code == 200, r.text
    assert r.json()["name"] == "Legacy demo" and r.json()["barcode"] is None
    assert r.json()["stock_quantity"] == 3
