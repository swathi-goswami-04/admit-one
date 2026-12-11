import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

const CUR = import.meta.env.VITE_CURRENCY || "USD";
const money = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: CUR }).format(n);
const fmtTime = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const fmtFull = (iso) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const pad = (n) => String(n).padStart(2, "0");
const toLocalInput = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const CATS = ["concert", "conference", "sports", "theatre"];
const CAT_COLOR = { concert: "bg-hot", conference: "bg-sky", sports: "bg-sun", theatre: "bg-plum" };
const EMPTY_FILTERS = { q: "", venue: "", category: "", date_from: "", date_to: "", min_price: "", max_price: "" };

/* ---------- shared bits ---------- */
function Modal({ title, onClose, children }) {
  useEffect(() => {
    const h = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-30 grid place-items-center bg-black/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl bg-card p-6 shadow-xl">
        <h2 className="font-display mb-4 text-2xl font-bold">{title}</h2>
        {children}
      </div>
    </div>
  );
}
const Field = ({ label, children }) => (
  <label className="block text-sm font-semibold">{label}<div className="mt-1 font-normal">{children}</div></label>
);

/* ---------- auth ---------- */
function Auth({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError("");
    try { onLogin(await api(`/auth/${mode}`, { method: "POST", body: mode === "login" ? { email: f.email, password: f.password } : f })); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <main className="grid min-h-screen md:grid-cols-2">
      <section className="flex min-h-[48vh] flex-col justify-end p-8 text-white md:min-h-screen md:p-14"
        style={{ background: "linear-gradient(to top, #0e0809 3%, rgb(14 8 9 / .2) 65%), url(/opening.jpg) center 35% / cover" }}>
        <p className="font-display text-lg font-semibold text-white/80">Admit One</p>
        <h1 className="font-display mt-3 max-w-md text-5xl font-extrabold leading-[1.02] md:text-6xl">Find a night out. Claim your seats.</h1>
        <p className="mt-3 max-w-sm text-white/80">Concerts, conferences, matches and plays. Book in a few taps and cancel any time before doors.</p>
      </section>
      <section className="grid place-items-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <h2 className="font-display text-3xl font-bold">{mode === "login" ? "Welcome back" : "Create your account"}</h2>
          {mode === "register" && <Field label="Name"><input className="field" required value={f.name} onChange={set("name")} autoComplete="name" /></Field>}
          <Field label="Email"><input className="field" type="email" required value={f.email} onChange={set("email")} autoComplete="email" /></Field>
          <Field label="Password"><input className="field" type="password" required minLength={6} value={f.password} onChange={set("password")} autoComplete={mode === "login" ? "current-password" : "new-password"} /></Field>
          {error && <p role="alert" className="rounded-lg bg-hot/10 px-3 py-2 text-sm font-semibold text-hot">{error}</p>}
          <button className="btn btn-ink w-full" disabled={busy}>{busy ? "One moment…" : mode === "login" ? "Log in" : "Create account"}</button>
          <p className="text-sm text-ink/70">
            {mode === "login" ? "New here?" : "Already have an account?"}{" "}
            <button type="button" className="font-bold underline" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}>
              {mode === "login" ? "Create an account" : "Log in"}
            </button>
          </p>
        </form>
      </section>
    </main>
  );
}

/* ---------- events ---------- */
function EventCard({ e, admin, onBook, onEdit, onDelete, onSeats }) {
  const d = new Date(e.starts_at);
  const started = d <= new Date(), soldOut = e.seats_available <= 0;
  const low = !soldOut && e.seats_available <= 10;
  return (
    <article className="flex flex-col rounded-3xl bg-card shadow-sm sm:flex-row">
      <div className={`${CAT_COLOR[e.category] || "bg-ink"} h-2 rounded-t-2xl sm:h-auto sm:w-2.5 sm:rounded-l-2xl sm:rounded-tr-none`} />
      <div className="flex flex-1 gap-4 p-5">
        <div className="w-14 shrink-0 text-center">
          <div className="font-display text-3xl font-extrabold leading-none">{d.getDate()}</div>
          <div className="mt-1 text-sm text-ink/60">{d.toLocaleString(undefined, { month: "short" })}</div>
        </div>
        <div className="min-w-0">
          <h3 className="font-display text-xl font-bold leading-tight">{e.name}</h3>
          <p className="mt-1 text-sm text-ink/70">{e.venue}, {fmtTime(e.starts_at)}</p>
          <p className="mt-2 text-sm"><span className="font-semibold capitalize">{e.category}</span> <span className="text-ink/50">({e.code})</span></p>
          <p className={`mt-1 text-sm font-semibold ${soldOut ? "text-hot" : low ? "text-sun" : "text-ok"}`}>
            {started ? "Already started" : soldOut ? "No seats left" : `${e.seats_available} seats left`}
          </p>
        </div>
      </div>
      <div className="perf" />
      <div className="flex items-center justify-between gap-3 p-5 sm:w-44 sm:flex-col sm:justify-center">
        <div className="font-display text-2xl font-extrabold">{money(e.price)}</div>
        <button className="btn btn-hot sm:w-full" disabled={started || soldOut} onClick={() => onBook(e)}>
          {started ? "Started" : soldOut ? "Sold out" : "Book"}
        </button>
        {admin && (
          <div className="flex gap-3 text-xs font-bold text-ink/70">
            <button className="hover:text-ink hover:underline" onClick={() => onEdit(e)}>Edit</button>
            <button className="hover:text-ink hover:underline" onClick={() => onSeats(e)}>Add seats</button>
            <button className="text-hot hover:underline" onClick={() => onDelete(e)}>Delete</button>
          </div>
        )}
      </div>
    </article>
  );
}

function Filters({ f, setF }) {
  const [open, setOpen] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const days = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return d; });
  const pill = (on) => `shrink-0 rounded-full px-4 py-2 text-sm font-bold ${on ? "bg-hot text-white" : "bg-card text-ink/80 hover:text-ink"}`;
  const dirty = JSON.stringify(f) !== JSON.stringify(EMPTY_FILTERS);
  return (
    <section aria-label="Search and filter" className="mb-6 space-y-3">
      <div className="flex gap-2">
        <input className="field !rounded-full !px-5 !py-3" placeholder="Search events" aria-label="Event name" value={f.q} onChange={set("q")} />
        <button className="btn btn-line" aria-expanded={open} onClick={() => setOpen(!open)}>Filters</button>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {["", ...CATS].map((c) => <button key={c} className={pill(f.category === c)} onClick={() => setF({ ...f, category: c })}>{c ? c[0].toUpperCase() + c.slice(1) : "All"}</button>)}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {days.map((d) => { const v = ymd(d), on = f.date_from === v && f.date_to === v;
          return <button key={v} className={pill(on)} onClick={() => setF({ ...f, date_from: on ? "" : v, date_to: on ? "" : v })}>{d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</button>; })}
      </div>
      {open && (
        <div className="grid gap-3 rounded-3xl bg-card p-4 sm:grid-cols-2">
          <input className="field" placeholder="Venue" aria-label="Venue" value={f.venue} onChange={set("venue")} />
          <div className="flex gap-2">
            <input className="field" type="number" min="0" placeholder="Min price" aria-label="Minimum price" value={f.min_price} onChange={set("min_price")} />
            <input className="field" type="number" min="0" placeholder="Max price" aria-label="Maximum price" value={f.max_price} onChange={set("max_price")} />
          </div>
          <label className="text-sm font-semibold">From<input className="field mt-1 font-normal" type="date" value={f.date_from} onChange={set("date_from")} /></label>
          <label className="text-sm font-semibold">To<input className="field mt-1 font-normal" type="date" value={f.date_to} onChange={set("date_to")} /></label>
        </div>
      )}
      {dirty && <button className="text-sm font-bold underline" onClick={() => setF(EMPTY_FILTERS)}>Clear filters</button>}
    </section>
  );
}

function BookModal({ e, call, done, onClose, notify }) {
  const [n, setN] = useState(1);
  const [busy, setBusy] = useState(false);
  const clamp = (v) => Math.max(1, Math.min(e.seats_available, Number.isFinite(v) ? v : 1));
  const confirm = async () => {
    setBusy(true);
    try { await call(`/events/${e.id}/book`, { method: "POST", body: { tickets: n } }); notify(`Booked ${n} ticket${n > 1 ? "s" : ""} for ${e.name}`); done(); }
    catch (err) { notify(err.message, "err"); setBusy(false); }
  };
  return (
    <Modal title={`Book ${e.name}`} onClose={onClose}>
      <p className="text-sm text-ink/70">{fmtFull(e.starts_at)} at {e.venue}</p>
      <div className="my-5 flex items-center justify-between">
        <span className="font-semibold">Tickets</span>
        <div className="flex items-center gap-2">
          <button className="btn btn-line !px-3" aria-label="Fewer tickets" onClick={() => setN(clamp(n - 1))} disabled={n <= 1}>−</button>
          <input className="field !w-16 text-center" type="number" min="1" max={e.seats_available} value={n} onChange={(ev) => setN(clamp(parseInt(ev.target.value, 10)))} aria-label="Number of tickets" />
          <button className="btn btn-line !px-3" aria-label="More tickets" onClick={() => setN(clamp(n + 1))} disabled={n >= e.seats_available}>+</button>
        </div>
      </div>
      <div className="flex items-baseline justify-between border-t-2 border-dashed border-ink/15 pt-4">
        <span className="text-sm text-ink/70">{n} × {money(e.price)}</span>
        <span className="font-display text-3xl font-extrabold">{money(n * e.price)}</span>
      </div>
      <div className="mt-6 flex gap-3">
        <button className="btn btn-line flex-1" onClick={onClose}>Not now</button>
        <button className="btn btn-hot flex-1" onClick={confirm} disabled={busy}>{busy ? "Booking…" : "Confirm booking"}</button>
      </div>
    </Modal>
  );
}

function EventForm({ e, call, done, onClose, notify }) {
  const [f, setF] = useState(e ? { ...e, starts_at: toLocalInput(e.starts_at) } : { code: "", name: "", venue: "", category: "concert", starts_at: "", price: "", seats_available: "" });
  const [error, setError] = useState("");
  const set = (k) => (ev) => setF({ ...f, [k]: ev.target.value });
  const submit = async (ev) => {
    ev.preventDefault(); setError("");
    const body = { code: f.code, name: f.name, venue: f.venue, category: f.category, starts_at: new Date(f.starts_at).toISOString(), price: Number(f.price), seats_available: Number(f.seats_available) };
    try { await call(e ? `/events/${e.id}` : "/events", { method: e ? "PUT" : "POST", body }); notify(e ? "Event updated" : "Event added"); done(); }
    catch (err) { setError(err.message); }
  };
  return (
    <Modal title={e ? "Edit event" : "Add event"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Event code"><input className="field" required value={f.code} onChange={set("code")} /></Field>
          <Field label="Category"><select className="field" value={f.category} onChange={set("category")}>{CATS.map((c) => <option key={c} value={c}>{c}</option>)}</select></Field>
        </div>
        <Field label="Name"><input className="field" required value={f.name} onChange={set("name")} /></Field>
        <Field label="Venue"><input className="field" required value={f.venue} onChange={set("venue")} /></Field>
        <Field label="Date and time"><input className="field" type="datetime-local" required value={f.starts_at} onChange={set("starts_at")} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ticket price"><input className="field" type="number" min="0" step="0.01" required value={f.price} onChange={set("price")} /></Field>
          <Field label="Seats available"><input className="field" type="number" min="0" step="1" required value={f.seats_available} onChange={set("seats_available")} /></Field>
        </div>
        {error && <p role="alert" className="rounded-lg bg-hot/10 px-3 py-2 text-sm font-semibold text-hot">{error}</p>}
        <div className="flex gap-3 pt-2">
          <button type="button" className="btn btn-line flex-1" onClick={onClose}>Cancel</button>
          <button className="btn btn-ink flex-1">{e ? "Save changes" : "Add event"}</button>
        </div>
      </form>
    </Modal>
  );
}

function SeatsModal({ e, call, done, onClose, notify }) {
  const [seats, setSeats] = useState(10);
  const [error, setError] = useState("");
  const submit = async (ev) => {
    ev.preventDefault();
    try { await call(`/events/${e.id}/add-seats`, { method: "POST", body: { seats: Number(seats) } }); notify(`Added ${seats} seats to ${e.name}`); done(); }
    catch (err) { setError(err.message); }
  };
  return (
    <Modal title="Add seats" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink/70">{e.name} has {e.seats_available} seats available now.</p>
        <Field label="Seats to add"><input className="field" type="number" min="1" step="1" required value={seats} onChange={(ev) => setSeats(ev.target.value)} /></Field>
        {error && <p role="alert" className="text-sm font-semibold text-hot">{error}</p>}
        <div className="flex gap-3"><button type="button" className="btn btn-line flex-1" onClick={onClose}>Cancel</button><button className="btn btn-ink flex-1">Add seats</button></div>
      </form>
    </Modal>
  );
}

function Confirm({ title, body, action, onYes, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-sm text-ink/70">{body}</p>
      <div className="mt-6 flex gap-3">
        <button className="btn btn-line flex-1" onClick={onClose}>Keep it</button>
        <button className="btn btn-hot flex-1" onClick={onYes}>{action}</button>
      </div>
    </Modal>
  );
}

function Events({ call, admin, name, notify }) {
  const [f, setF] = useState(EMPTY_FILTERS);
  const [events, setEvents] = useState(null);
  const [modal, setModal] = useState(null);
  const load = useCallback(() => {
    const p = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== ""));
    return call(`/events/search?${p}`).then(setEvents).catch((e) => notify(e.message, "err"));
  }, [f]); // eslint-disable-line
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);
  const close = () => setModal(null);
  const done = () => { close(); load(); };
  const del = async () => {
    try { await call(`/events/${modal.e.id}`, { method: "DELETE" }); notify("Event deleted"); done(); } catch (err) { notify(err.message, "err"); }
  };
  return (
    <>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-ink/70">Hi, {name}</p>
          <h1 className="font-display text-4xl font-extrabold">Explore upcoming events</h1>
          <p className="text-ink/70">{events ? `${events.length} event${events.length === 1 ? "" : "s"} to choose from` : "Loading events…"}</p>
        </div>
        {admin && <button className="btn btn-ink" onClick={() => setModal({ t: "form", e: null })}>Add event</button>}
      </div>
      <Filters f={f} setF={setF} />
      {events && events.length === 0 && (
        <div className="rounded-3xl border-2 border-dashed border-ink/20 p-10 text-center">
          <p className="font-display text-xl font-bold">No events match those filters</p>
          <p className="mt-1 text-ink/70">Widen the dates or price range, or start fresh.</p>
          <button className="btn btn-ink mt-4" onClick={() => setF(EMPTY_FILTERS)}>Clear filters</button>
        </div>
      )}
      <div className="space-y-4">
        {events?.map((e) => (
          <EventCard key={e.id} e={e} admin={admin} onBook={(e) => setModal({ t: "book", e })} onEdit={(e) => setModal({ t: "form", e })}
            onSeats={(e) => setModal({ t: "seats", e })} onDelete={(e) => setModal({ t: "delete", e })} />
        ))}
      </div>
      {modal?.t === "book" && <BookModal e={modal.e} call={call} done={done} onClose={close} notify={notify} />}
      {modal?.t === "form" && <EventForm e={modal.e} call={call} done={done} onClose={close} notify={notify} />}
      {modal?.t === "seats" && <SeatsModal e={modal.e} call={call} done={done} onClose={close} notify={notify} />}
      {modal?.t === "delete" && <Confirm title="Delete this event?" body={`${modal.e.name} and all of its bookings will be removed. This can't be undone.`} action="Delete event" onYes={del} onClose={close} />}
    </>
  );
}

/* ---------- my bookings ---------- */
function Bookings({ call, notify }) {
  const [rows, setRows] = useState(null);
  const [target, setTarget] = useState(null);
  const load = useCallback(() => call("/bookings/me").then(setRows).catch((e) => notify(e.message, "err")), []); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  const cancel = async () => {
    try { await call(`/bookings/${target.id}/cancel`, { method: "POST" }); notify("Booking cancelled. Your seats were released."); }
    catch (err) { notify(err.message, "err"); }
    setTarget(null); load();
  };
  return (
    <>
      <h1 className="font-display mb-5 text-4xl font-extrabold">My bookings</h1>
      {rows && rows.length === 0 && <div className="rounded-3xl border-2 border-dashed border-ink/20 p-10 text-center"><p className="font-display text-xl font-bold">No bookings yet</p><p className="mt-1 text-ink/70">Pick an event from the Events page and your tickets will show up here.</p></div>}
      <div className="space-y-4">
        {rows?.map((b) => (
          <article key={b.id} className={`flex flex-col gap-3 rounded-3xl bg-card p-5 shadow-sm sm:flex-row sm:items-center ${b.status === "cancelled" ? "opacity-60" : ""}`}>
            <div className="flex-1">
              <h3 className="font-display text-xl font-bold">{b.event.name}</h3>
              <p className="text-sm text-ink/70">{fmtFull(b.event.starts_at)} at {b.event.venue}</p>
              <p className="mt-1 text-sm">{b.tickets} ticket{b.tickets > 1 ? "s" : ""}, booked {fmtFull(b.booked_at)}</p>
            </div>
            <div className="font-display text-2xl font-extrabold">{money(b.total_price)}</div>
            <span className={`w-fit rounded-full px-3 py-1 text-sm font-bold ${b.status === "confirmed" ? "bg-ok/15 text-ok" : "bg-ink/10 text-ink/70"}`}>{b.status === "confirmed" ? "Confirmed" : "Cancelled"}</span>
            {b.can_cancel && <button className="btn btn-line" onClick={() => setTarget(b)}>Cancel booking</button>}
          </article>
        ))}
      </div>
      {target && <Confirm title="Cancel this booking?" body={`${target.tickets} ticket(s) for ${target.event.name} will be released.`} action="Cancel booking" onYes={cancel} onClose={() => setTarget(null)} />}
    </>
  );
}

/* ---------- shell ---------- */
export default function App() {
  const [auth, setAuth] = useState(() => { try { return JSON.parse(localStorage.getItem("auth")); } catch { return null; } });
  const [page, setPage] = useState("events");
  const [toast, setToast] = useState(null);
  const notify = (msg, type = "ok") => { setToast({ msg, type }); setTimeout(() => setToast(null), 3500); };
  const login = (a) => { localStorage.setItem("auth", JSON.stringify(a)); setAuth(a); };
  const logout = () => { localStorage.removeItem("auth"); setAuth(null); setPage("events"); };
  const call = (path, opts) => api(path, { ...opts, token: auth?.token }).catch((e) => { if (e.status === 401) logout(); throw e; });

  if (!auth) return <Auth onLogin={login} />;
  const tab = (id, label) => (
    <button onClick={() => setPage(id)} aria-current={page === id} className={`rounded-full px-5 py-2 text-sm font-bold ${page === id ? "bg-hot text-white" : "text-ink/70 hover:text-ink"}`}>{label}</button>
  );
  return (
    <>
      <header className="sticky top-0 z-20 bg-mist/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <span className="font-display text-xl font-extrabold">Admit One</span>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span>{auth.user.name}{auth.user.role === "admin" && <span className="ml-2 rounded-full bg-hot px-2 py-0.5 text-xs font-bold text-white">Admin</span>}</span>
            <button className="font-bold text-ink/70 hover:text-ink" onClick={logout}>Log out</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-32 pt-4">
        {page === "events" ? <Events call={call} name={auth.user.name} admin={auth.user.role === "admin"} notify={notify} /> : <Bookings call={call} notify={notify} />}
      </main>
      <nav aria-label="Main" className="fixed bottom-5 left-1/2 z-20 flex -translate-x-1/2 gap-1 rounded-full bg-card p-1.5 shadow-2xl ring-1 ring-white/10">{tab("events", "Events")}{tab("bookings", "My bookings")}</nav>
      {toast && <div role="status" className={`fixed bottom-24 left-1/2 z-40 -translate-x-1/2 rounded-full px-5 py-3 text-sm font-bold text-white shadow-lg ${toast.type === "err" ? "bg-hot" : "bg-ok !text-[#06241e]"}`}>{toast.msg}</div>}
    </>
  );
}
