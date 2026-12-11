import os, sys, tempfile
os.environ["DATABASE_URL"] = f"sqlite:///{tempfile.mkdtemp()}/t.db"
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))
from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient
from main import app

def when(days): return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()
def hdr(t): return {"Authorization": f"Bearer {t}"}

def test_flow():
    with TestClient(app) as c:
        admin = c.post("/api/auth/login", json={"email": "admin@example.com", "password": "admin123"}).json()["token"]
        u1 = c.post("/api/auth/register", json={"name": "A", "email": "a@x.io", "password": "secret1"}).json()["token"]
        u2 = c.post("/api/auth/register", json={"name": "B", "email": "b@x.io", "password": "secret1"}).json()["token"]
        assert c.get("/api/events").status_code == 401
        ev = {"code": "t-1", "name": "Test", "venue": "V", "category": "concert", "starts_at": when(2), "price": 10, "seats_available": 5}
        assert c.post("/api/events", json=ev, headers=hdr(u1)).status_code == 403
        e = c.post("/api/events", json=ev, headers=hdr(admin)); assert e.status_code == 201; eid = e.json()["id"]
        assert c.post("/api/events", json=ev, headers=hdr(admin)).status_code == 409          # duplicate code
        for bad in (0, -1, 1.5, "2", 6):                                                       # invalid ticket counts
            assert c.post(f"/api/events/{eid}/book", json={"tickets": bad}, headers=hdr(u1)).status_code == 400
        seats = lambda: next(x for x in c.get("/api/events", headers=hdr(u1)).json() if x["id"] == eid)["seats_available"]
        assert seats() == 5
        r = c.post(f"/api/events/{eid}/book", json={"tickets": 2}, headers=hdr(u1)); assert r.status_code == 201
        bk = r.json()["booking"]; assert bk["total_price"] == 20 and seats() == 3
        assert c.post(f"/api/bookings/{bk['id']}/cancel", headers=hdr(u2)).status_code == 403  # not the owner
        assert c.post(f"/api/bookings/{bk['id']}/cancel", headers=hdr(u1)).status_code == 200 and seats() == 5
        assert c.post(f"/api/bookings/{bk['id']}/cancel", headers=hdr(u1)).status_code == 400  # twice
        assert c.post(f"/api/events/{eid}/add-seats", json={"seats": 50}, headers=hdr(admin)).json()["seats_available"] == 55
        past = c.post("/api/events", json={**ev, "code": "OLD", "starts_at": when(-1)}, headers=hdr(admin)).json()
        assert c.post(f"/api/events/{past['id']}/book", json={"tickets": 1}, headers=hdr(u1)).status_code == 400
        assert len(c.get("/api/events/search?q=test&max_price=20", headers=hdr(u1)).json()) == 1
        assert len(c.get("/api/bookings/me", headers=hdr(u1)).json()) == 1
