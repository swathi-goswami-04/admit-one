"""Admit One: events & ticket booking API (FastAPI + SQLAlchemy + SQLite)."""
import hashlib, hmac, os, secrets
from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta, timezone
from typing import Optional

import jwt
from fastapi import Depends, FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field, StrictInt
from sqlalchemy import ForeignKey, create_engine, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker
from starlette.exceptions import HTTPException

SECRET = os.getenv("JWT_SECRET", "dev-secret-change-me-please-use-32+bytes")
DB_URL = os.getenv("DATABASE_URL", "sqlite:///./events.db")
engine = create_engine(DB_URL, connect_args={"check_same_thread": False} if DB_URL.startswith("sqlite") else {})
SessionLocal = sessionmaker(engine, expire_on_commit=False)


# ---------- helpers ----------
def now():  # naive UTC, used everywhere in the DB
    return datetime.now(timezone.utc).replace(tzinfo=None)

def utc(dt: datetime):
    return dt.astimezone(timezone.utc).replace(tzinfo=None) if dt.tzinfo else dt

def iso(dt: datetime):
    return dt.isoformat(timespec="seconds") + "Z"

def err(status: int, msg: str):
    raise HTTPException(status, msg)

def hash_pw(p: str, salt: Optional[str] = None):
    salt = salt or secrets.token_hex(8)
    return f"{salt}${hashlib.pbkdf2_hmac('sha256', p.encode(), salt.encode(), 120_000).hex()}"

def check_pw(p: str, stored: str):
    return hmac.compare_digest(hash_pw(p, stored.split("$")[0]), stored)


# ---------- models ----------
class Base(DeclarativeBase):
    pass

class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    email: Mapped[str] = mapped_column(unique=True, index=True)
    password_hash: Mapped[str]
    role: Mapped[str] = mapped_column(default="user")  # user | admin

class Event(Base):
    __tablename__ = "events"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(unique=True, index=True)
    name: Mapped[str]
    venue: Mapped[str]
    category: Mapped[str]
    starts_at: Mapped[datetime]
    price: Mapped[float]
    seats_available: Mapped[int]
    bookings: Mapped[list["Booking"]] = relationship(back_populates="event", cascade="all, delete-orphan")

class Booking(Base):
    __tablename__ = "bookings"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id"), index=True)
    tickets: Mapped[int]
    total_price: Mapped[float]
    booked_at: Mapped[datetime]
    status: Mapped[str] = mapped_column(default="confirmed")  # confirmed | cancelled
    event: Mapped[Event] = relationship(back_populates="bookings")


# ---------- schemas ----------
class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=6, max_length=128)

class LoginIn(BaseModel):
    email: str
    password: str

class EventIn(BaseModel):
    code: str = Field(min_length=1, max_length=30)
    name: str = Field(min_length=1, max_length=150)
    venue: str = Field(min_length=1, max_length=150)
    category: str = Field(min_length=1, max_length=40)
    starts_at: datetime
    price: float = Field(ge=0)
    seats_available: StrictInt = Field(ge=0)

class BookIn(BaseModel):
    tickets: StrictInt = Field(ge=1)

class SeatsIn(BaseModel):
    seats: StrictInt = Field(ge=1)


# ---------- serializers ----------
def user_out(u): return dict(id=u.id, name=u.name, email=u.email, role=u.role)

def ev_out(e):
    return dict(id=e.id, code=e.code, name=e.name, venue=e.venue, category=e.category,
                starts_at=iso(e.starts_at), price=e.price, seats_available=e.seats_available,
                has_started=e.starts_at <= now())

def bk_out(b):
    e = b.event
    return dict(id=b.id, user_id=b.user_id, event_id=b.event_id, tickets=b.tickets,
                total_price=b.total_price, booked_at=iso(b.booked_at), status=b.status,
                can_cancel=b.status == "confirmed" and e.starts_at > now(),
                event=dict(code=e.code, name=e.name, venue=e.venue, category=e.category, starts_at=iso(e.starts_at)))

def token_for(u):
    exp = datetime.now(timezone.utc) + timedelta(days=7)
    return jwt.encode({"sub": str(u.id), "role": u.role, "exp": exp}, SECRET, algorithm="HS256")


# ---------- app / deps ----------
def seed(db):
    if not db.scalar(select(func.count(User.id))):
        db.add(User(name="Admin", email=os.getenv("ADMIN_EMAIL", "admin@example.com"),
                    password_hash=hash_pw(os.getenv("ADMIN_PASSWORD", "admin123")), role="admin"))
    if not db.scalar(select(func.count(Event.id))):
        base = now().replace(minute=0, second=0, microsecond=0)
        rows = [("CON-101", "Neon Tides Live", "Harbour Arena", "concert", 3, 45, 120),
                ("CON-102", "Strings Under Stars", "Botanic Amphitheatre", "concert", 9, 60, 8),
                ("CNF-201", "DevSummit 2027", "Grand Exhibition Hall", "conference", 14, 199, 300),
                ("CNF-202", "Design Futures Forum", "Loft 9 Studio", "conference", 21, 120, 0),
                ("SPT-301", "City Derby: United vs Rovers", "Riverside Stadium", "sports", 5, 35, 2000),
                ("SPT-302", "Night Marathon Expo", "Central Park Gate", "sports", 30, 15, 500),
                ("THR-401", "The Glass Orchard", "Playhouse Theatre", "theatre", 7, 55, 40),
                ("THR-402", "Midsummer, Reimagined", "Old Vic Hall", "theatre", 18, 70, 75)]
        for code, name, venue, cat, days, price, seats in rows:
            db.add(Event(code=code, name=name, venue=venue, category=cat,
                         starts_at=base + timedelta(days=days, hours=19), price=price, seats_available=seats))
    db.commit()

@asynccontextmanager
async def lifespan(_):
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        seed(db)
    yield

app = FastAPI(title="Admit One API", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

@app.exception_handler(HTTPException)
async def http_err(_, exc):
    return JSONResponse({"error": exc.detail}, status_code=exc.status_code)

@app.exception_handler(RequestValidationError)
async def validation_err(_, exc):
    e = exc.errors()[0]
    field = ".".join(str(x) for x in e["loc"][1:]) or "request"
    return JSONResponse({"error": f"{field}: {e['msg']}"}, status_code=400)

def get_db():
    with SessionLocal() as db:
        yield db

bearer = HTTPBearer(auto_error=False)

def current_user(creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer), db=Depends(get_db)):
    if not creds:
        err(401, "Authentication required")
    try:
        sub = jwt.decode(creds.credentials, SECRET, algorithms=["HS256"])["sub"]
    except jwt.PyJWTError:
        err(401, "Invalid or expired token")
    user = db.get(User, int(sub))
    if not user:
        err(401, "Invalid or expired token")
    return user

def admin_user(user=Depends(current_user)):
    if user.role != "admin":
        err(403, "Admin access required")
    return user


# ---------- auth ----------
@app.post("/api/auth/register", status_code=201)
def register(body: RegisterIn, db=Depends(get_db)):
    email = body.email.strip().lower()
    if db.scalar(select(User.id).where(User.email == email)):
        err(409, "An account with this email already exists")
    u = User(name=body.name.strip(), email=email, password_hash=hash_pw(body.password))
    db.add(u); db.commit()
    return {"token": token_for(u), "user": user_out(u)}

@app.post("/api/auth/login")
def login(body: LoginIn, db=Depends(get_db)):
    u = db.scalar(select(User).where(User.email == body.email.strip().lower()))
    if not u or not check_pw(body.password, u.password_hash):
        err(401, "Incorrect email or password")
    return {"token": token_for(u), "user": user_out(u)}


# ---------- events ----------
def query_events(db, q=None, venue=None, category=None, date_from=None, date_to=None,
                 min_price=None, max_price=None, include_past=False):
    s = select(Event)
    if not include_past:
        s = s.where(Event.starts_at > now())
    if q: s = s.where(Event.name.ilike(f"%{q}%"))
    if venue: s = s.where(Event.venue.ilike(f"%{venue}%"))
    if category: s = s.where(func.lower(Event.category) == category.lower())
    if date_from: s = s.where(Event.starts_at >= datetime.combine(date_from, datetime.min.time()))
    if date_to: s = s.where(Event.starts_at < datetime.combine(date_to + timedelta(days=1), datetime.min.time()))
    if min_price is not None: s = s.where(Event.price >= min_price)
    if max_price is not None: s = s.where(Event.price <= max_price)
    return [ev_out(e) for e in db.scalars(s.order_by(Event.starts_at))]

@app.get("/api/events")
def list_events(_=Depends(current_user), db=Depends(get_db)):
    return query_events(db)

@app.get("/api/events/search")
def search_events(q: Optional[str] = None, venue: Optional[str] = None, category: Optional[str] = None,
                  date_from: Optional[date] = None, date_to: Optional[date] = None,
                  min_price: Optional[float] = None, max_price: Optional[float] = None,
                  include_past: bool = False, _=Depends(current_user), db=Depends(get_db)):
    return query_events(db, q, venue, category, date_from, date_to, min_price, max_price, include_past)

def apply_event(e, b: EventIn):
    e.code, e.name, e.venue = b.code.strip().upper(), b.name.strip(), b.venue.strip()
    e.category, e.starts_at = b.category.strip().lower(), utc(b.starts_at)
    e.price, e.seats_available = b.price, b.seats_available

def ensure_unique_code(db, code, exclude_id=None):
    s = select(Event.id).where(Event.code == code.strip().upper())
    if exclude_id:
        s = s.where(Event.id != exclude_id)
    if db.scalar(s):
        err(409, f"Event code '{code.strip().upper()}' is already in use")

@app.post("/api/events", status_code=201)
def create_event(body: EventIn, _=Depends(admin_user), db=Depends(get_db)):
    ensure_unique_code(db, body.code)
    e = Event(); apply_event(e, body); db.add(e)
    try:
        db.commit()
    except IntegrityError:
        db.rollback(); err(409, "Event code is already in use")
    return ev_out(e)

@app.put("/api/events/{eid}")
def update_event(eid: int, body: EventIn, _=Depends(admin_user), db=Depends(get_db)):
    e = db.get(Event, eid) or err(404, "Event not found")
    ensure_unique_code(db, body.code, eid)
    apply_event(e, body)
    try:
        db.commit()
    except IntegrityError:
        db.rollback(); err(409, "Event code is already in use")
    return ev_out(e)

@app.delete("/api/events/{eid}")
def delete_event(eid: int, _=Depends(admin_user), db=Depends(get_db)):
    e = db.get(Event, eid) or err(404, "Event not found")
    db.delete(e); db.commit()  # its bookings are removed with it
    return {"deleted": eid}

@app.post("/api/events/{eid}/add-seats")
def add_seats(eid: int, body: SeatsIn, _=Depends(admin_user), db=Depends(get_db)):
    if not db.get(Event, eid):
        err(404, "Event not found")
    db.execute(update(Event).where(Event.id == eid).values(seats_available=Event.seats_available + body.seats))
    db.commit()
    return ev_out(db.get(Event, eid, populate_existing=True))


# ---------- bookings ----------
@app.post("/api/events/{eid}/book", status_code=201)
def book(eid: int, body: BookIn, user=Depends(current_user), db=Depends(get_db)):
    e = db.get(Event, eid) or err(404, "Event not found")
    if e.starts_at <= now():
        err(400, "This event has already started and can no longer be booked")
    if e.seats_available == 0:
        err(400, "This event is sold out")
    if body.tickets > e.seats_available:
        err(400, f"Only {e.seats_available} seat(s) left; you asked for {body.tickets}")
    # atomic decrement guards against two people grabbing the last seats at once
    res = db.execute(update(Event).where(Event.id == eid, Event.seats_available >= body.tickets)
                     .values(seats_available=Event.seats_available - body.tickets))
    if res.rowcount == 0:
        db.rollback(); err(409, "Those seats were just taken. Please try again")
    b = Booking(user_id=user.id, event_id=eid, tickets=body.tickets, booked_at=now(),
                total_price=round(e.price * body.tickets, 2), status="confirmed")
    db.add(b); db.commit()
    db.refresh(e)
    return {"booking": bk_out(b), "event": ev_out(e)}

@app.get("/api/bookings/me")
def my_bookings(user=Depends(current_user), db=Depends(get_db)):
    rows = db.scalars(select(Booking).where(Booking.user_id == user.id).order_by(Booking.booked_at.desc()))
    return [bk_out(b) for b in rows]

@app.post("/api/bookings/{bid}/cancel")
def cancel(bid: int, user=Depends(current_user), db=Depends(get_db)):
    b = db.get(Booking, bid) or err(404, "Booking not found")
    if b.user_id != user.id:
        err(403, "You can only cancel your own bookings")
    if b.status == "cancelled":
        err(400, "This booking is already cancelled")
    if b.event.starts_at <= now():
        err(400, "This event has already started, so the booking can't be cancelled")
    db.execute(update(Event).where(Event.id == b.event_id).values(seats_available=Event.seats_available + b.tickets))
    b.status = "cancelled"
    db.commit()
    return {"booking": bk_out(b), "event": ev_out(db.get(Event, b.event_id, populate_existing=True))}
