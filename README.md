# Admit One: event booking app

FastAPI + SQLite backend, React + Tailwind (Vite) single-page frontend.

## Run it

**Backend** (http://localhost:8000, docs at /docs)
```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload
```
**Frontend** (http://localhost:5173, proxies /api to the backend)
```bash
cd frontend
npm install
npm run dev
```
**Tests:** `cd backend && pytest -q`

First start creates `events.db`, an admin account and 8 sample events.
Admin login: `admin@example.com` / `admin123` (override with `ADMIN_EMAIL`, `ADMIN_PASSWORD`).
Set `JWT_SECRET` in any real deployment. Optional frontend env: `VITE_API_URL`, `VITE_CURRENCY` (default USD).

## API (all event/booking routes need `Authorization: Bearer <token>`)
| Method | Path | Notes |
|---|---|---|
| POST | /api/auth/register, /api/auth/login | returns `{token, user}` |
| GET | /api/events | upcoming events |
| GET | /api/events/search | `q, venue, category, date_from, date_to, min_price, max_price, include_past` |
| POST / PUT / DELETE | /api/events, /api/events/:id | admin only |
| POST | /api/events/:id/add-seats | admin only, `{ "seats": 50 }` |
| POST | /api/events/:id/book | `{ "tickets": 2 }` |
| GET | /api/bookings/me | your bookings |
| POST | /api/bookings/:id/cancel | owner only, before the event starts |

Errors always look like `{ "error": "clear message" }`.

## Business rules and where they live (backend/main.py)
- Unique event code: `ensure_unique_code` + DB unique constraint (409).
- Ticket count: whole number >= 1 (`StrictInt`) and <= seats left; rejected requests change nothing (400).
- No booking past events; booking stores user, event, tickets, total at booking-time price, timestamp, status.
- Seats are decremented with a conditional `UPDATE`, so two people can't both take the last seats.
- Cancel: owner only, only before start, returns seats, can't be done twice.
- Deleting an event also deletes its bookings.

## Look and feel
The opening image is `frontend/public/opening.jpg`; replace the file to change it. Colours and fonts are tokens at the top of `frontend/src/index.css`.
