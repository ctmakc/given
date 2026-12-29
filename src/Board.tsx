import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../convex/_generated/api";
import { handover } from "../convex/lib/handover";
import { asNeededCheck, localParts, slotState } from "../convex/lib/rules";
import { explain } from "./App";

type Data = NonNullable<FunctionReturnType<typeof api.boards.get>>;
type Med = Data["meds"][number];
type Target = { med: Med; time: string };

const HOUR = 3600_000;

function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const clock = (ms: number, tz: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(ms);

export default function Board({ code }: { code: string }) {
  const now = useNow();
  // Rounded to the hour so the subscription is stable; 48 h covers today and the rolling 24 h.
  const since = Math.floor(now / HOUR) * HOUR - 48 * HOUR;
  const data = useQuery(api.boards.get, { code, since });
  const [name, setName] = useState(() => localStorage.getItem(`given:${code}`) ?? "");
  const [open, setOpen] = useState<Target | null>(null);
  const [notice, setNotice] = useState<{ good: boolean; text: string } | null>(null);
  const [handing, setHanding] = useState(false);
  const [copied, setCopied] = useState(false);

  const claim = useMutation(api.doses.claim);
  const release = useMutation(api.doses.release);
  const give = useMutation(api.doses.give);
  const undo = useMutation(api.doses.undo);
  const takeShift = useMutation(api.shifts.take);
  const remove = useMutation(api.boards.remove);

  if (data === undefined) return <p className="oops">Opening the board…</p>;
  if (data === null) return <p className="oops">This board does not exist or was deleted. <a href="#/">Go back</a></p>;

  const demo = data.demo;
  const me = name.trim() || (demo ? "You" : "");
  const { day, minutes } = localParts(now, data.tz);

  function saveName(value: string) {
    setName(value);
    localStorage.setItem(`given:${code}`, value);
  }

  function needName() {
    if (me) return false;
    setNotice({ good: false, text: "Type your name first, so the others know who gave it." });
    document.getElementById("me")?.focus();
    return true;
  }

  function refused(r: { reason: string; other: string; at: number }) {
    const at = clock(r.at, data!.tz);
    const text = {
      "already given": `Stop. ${r.other} already gave this at ${at}.`,
      "being given": `Wait. ${r.other} is giving it right now.`,
      "too early": "Too early: a dose can be logged up to 2 hours ahead.",
      "too soon": `Too soon. The next dose is allowed at ${at}.`,
      limit: `Daily maximum reached. The next dose is allowed at ${at}.`,
    }[r.reason] ?? "Not logged.";
    setNotice({ good: false, text });
  }

  async function begin(target: Target) {
    if (needName()) return;
    setNotice(null);
    try {
      const r = await claim({ code, medId: target.med._id, time: target.time, by: me });
      if (r.ok) setOpen(target);
      else refused(r);
    } catch (e) {
      setNotice({ good: false, text: explain(e) });
    }
  }

  async function confirm(target: Target) {
    setOpen(null);
    try {
      const r = await give({ code, medId: target.med._id, time: target.time, by: me });
      if (r.ok) setNotice({ good: true, text: `Logged: ${target.med.name}, given by ${me}.` });
      else refused(r);
    } catch (e) {
      setNotice({ good: false, text: explain(e) });
    }
  }

  async function takeOver() {
    setHanding(false);
    try {
      await takeShift({ code, by: me });
      setNotice({ good: true, text: `You have the watch now, ${me}. Every other screen shows it.` });
    } catch (e) {
      setNotice({ good: false, text: explain(e) });
    }
  }

  async function cancel(target: Target) {
    setOpen(null);
    await release({ code, medId: target.med._id, time: target.time, by: me }).catch(explain);
  }

  const slotDose = (med: Med, time: string) => data.doses.find((d) => d.medId === med._id && d.slot === `${day} ${time}`);
  const claimFor = (med: Med, slot: string) => data.claims.find((c) => c.medId === med._id && c.slot === slot && c.until > now);

  // The demo's proof: the same dose sent by two people in the same instant.
  const raceTarget = data.meds
    .flatMap((med) => med.times.map((time) => ({ med, time })))
    .find(({ med, time }) => !slotDose(med, time) && !claimFor(med, `${day} ${time}`) && slotState(time, minutes) !== "later");

  async function race() {
    if (!raceTarget) return;
    setNotice(null);
    const args = { code, medId: raceTarget.med._id, time: raceTarget.time };
    const other = me === "Sam" ? "Olena" : "Sam";
    try {
      const results = await Promise.all([give({ ...args, by: me }), give({ ...args, by: other })]);
      const winner = results[0].ok ? me : other;
      const loser = results[0].ok ? other : me;
      const accepted = results.filter((r) => r.ok).length;
      setNotice({
        good: accepted === 1,
        text: `Two taps sent together for ${raceTarget.med.name}: ${accepted} dose logged. ${winner} got there first, ${loser} was refused.`,
      });
    } catch (e) {
      setNotice({ good: false, text: explain(e) });
    }
  }

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: "Given", url: location.href });
      else await navigator.clipboard.writeText(location.href);
      setCopied(true);
    } catch {
      setNotice({ good: false, text: "Copy the address from the browser bar and send it to the others." });
    }
  }

  return (
    <div className="board">
      <header className="top">
        <a className="wordmark" href="#/">Given</a>
        <button className="link" onClick={share}>{copied ? "Link shared" : "Share board link"}</button>
      </header>

      <main>
        <div className="heading">
          <h1>{data.person}, today</h1>
          <label className="me" htmlFor="me">
            You are
            <input id="me" value={name} onChange={(e) => saveName(e.target.value)} placeholder={demo ? "You" : "your name"} maxLength={24} />
          </label>
        </div>
        <div className="watch">
          <p>
            {data.shift
              ? <><b>{data.shift.by === me ? "You have" : `${data.shift.by} has`} the watch</b> since {clock(data.shift.at, data.tz)}</>
              : "Nobody has taken the watch yet"}
          </p>
          {data.shift?.by !== me || !me
            ? <button className="secondary" onClick={() => !needName() && setHanding(true)}>Take over</button>
            : <button className="quiet" onClick={() => setHanding(true)}>See the handover</button>}
        </div>
        {demo && (
          <div className="demo">
            <p>Demo with invented people. Open this same address on a second screen and tap there: this one changes by itself.</p>
            <button className="secondary" onClick={race} disabled={!raceTarget}>Tap at the same instant as Sam</button>
          </div>
        )}
        <div className="notice-slot" aria-live="assertive">
          {notice && <p className={notice.good ? "notice good" : "notice stop"}>{notice.text}</p>}
        </div>

        <div className="columns">
          <section aria-label="Medicines">
            {data.meds.length === 0 && <p className="empty">No medicines yet. Add the first one below, copying the label.</p>}
            {data.meds.map((med) => (
              <article className="med" key={med._id}>
                <div className="med-name">
                  <h2>{med.name}</h2>
                  {med.note && <p>{med.note}</p>}
                </div>
                <div className="strip">
                  {med.times.map((time) => {
                    const dose = slotDose(med, time);
                    const held = claimFor(med, `${day} ${time}`);
                    const state = dose ? "popped" : held ? "held" : slotState(time, minutes);
                    return (
                      <div className={`cell ${state}`} key={time}>
                        <button
                          className="bubble"
                          aria-label={`${med.name} at ${time}: ${dose ? `given by ${dose.by}` : held ? `${held.by} is giving it` : state}`}
                          disabled={state === "later"}
                          onClick={() => begin({ med, time })}
                        >
                          <span className="pill" />
                        </button>
                        <strong>{time}</strong>
                        <span>
                          {dose ? `${dose.by}, ${clock(dose.at, data.tz)}` : held ? `${held.by} is on it` : { later: "later", open: "soon", due: "due now", late: "late" }[slotState(time, minutes)]}
                        </span>
                        {dose && (
                          <button className="link small" onClick={() => !needName() && undo({ code, doseId: dose._id, by: me }).catch((e) => setNotice({ good: false, text: explain(e) }))}>
                            Undo
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {med.times.length === 0 && <AsNeeded med={med} data={data} now={now} held={claimFor(med, "")?.by} onGive={() => begin({ med, time: "" })} />}
                </div>
              </article>
            ))}
            <AddMed code={code} />
          </section>

          <aside aria-label="Log">
            <h2>What happened</h2>
            <ol>
              {data.events.map((e) => (
                <li key={e._id} className={e.kind}>
                  <time>{clock(e.at, data.tz)}</time>
                  <span>
                    {e.kind === "given" && <><b>{e.by}</b> gave {e.med}</>}
                    {e.kind === "blocked" && <><b>{e.by}</b> was stopped on {e.med} ({e.detail})</>}
                    {e.kind === "shift" && <><b>{e.by}</b> took over {e.detail}</>}
                    {e.kind === "undone" && <><b>{e.by}</b> undid {e.med}, {e.detail}</>}
                  </span>
                </li>
              ))}
              {data.events.length === 0 && <li className="empty">Nothing logged yet.</li>}
            </ol>
          </aside>
        </div>
      </main>

      <footer>
        <p>Given keeps a record. It does not give medical advice. Follow the label and your pharmacist. Times are {data.tz} time.</p>
        <button className="link small" onClick={() => window.confirm("Delete this board and its whole log for everyone?") && remove({ code }).then(() => (location.hash = "#/"))}>
          Delete this board
        </button>
      </footer>

      {handing && <Handover data={data} now={now} mine={data.shift?.by === me} onTake={takeOver} onClose={() => setHanding(false)} />}
      {open && <Sheet target={open} person={data.person} onGive={() => confirm(open)} onCancel={() => cancel(open)} />}
    </div>
  );
}

function AsNeeded({ med, data, now, held, onGive }: { med: Med; data: Data; now: number; held?: string; onGive: () => void }) {
  const mine = data.doses.filter((d) => d.medId === med._id);
  const check = asNeededCheck(mine.map((d) => d.at), med.minGapMin, med.maxPerDay, now);
  const last = mine[0];
  return (
    <div className="needed">
      <div className="dots" aria-hidden="true">
        {Array.from({ length: med.maxPerDay }, (_, i) => <i key={i} className={i < check.used ? "used" : ""} />)}
      </div>
      <p>
        <b>{check.used} of {med.maxPerDay}</b> in the last 24 hours
        {last && <>. Last: {last.by} at {clock(last.at, data.tz)}</>}
      </p>
      <button className={check.ok && !held ? "secondary" : "secondary blocked"} onClick={onGive}>
        {held ? `${held} is on it` : check.ok ? "Give a dose" : `Not before ${clock(check.nextAt, data.tz)}`}
      </button>
    </div>
  );
}

function Sheet({ target, person, onGive, onCancel }: { target: Target; person: string; onGive: () => void; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} className="sheet" onCancel={(e) => { e.preventDefault(); onCancel(); }}>
      <h2>{target.med.name}</h2>
      <p>{target.med.note || "Check the label before you give it."}</p>
      <p className="held-note">Everyone else now sees that you have this one.</p>
      <button className="primary" onClick={onGive}>{person} has taken it</button>
      <button className="quiet" onClick={onCancel}>Not now</button>
    </dialog>
  );
}

function Handover({ data, now, mine, onTake, onClose }: { data: Data; now: number; mine: boolean; onTake: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  // Without a shift to hand over, look back twelve hours.
  const since = data.shift?.at ?? now - 12 * HOUR;
  const { day } = localParts(now, data.tz);
  const h = handover(data.meds, data.doses, since, now, data.tz);
  return (
    <dialog ref={ref} className="sheet handover" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2>{mine ? "Your watch so far" : "Before you take over"}</h2>
      <h3>Waiting now</h3>
      {h.waiting.length === 0 ? <p>Nothing. Everything due so far is logged.</p> : (
        <ul>{h.waiting.map((s) => <li key={s.med + s.time} className={s.state}><time>{s.time}</time> {s.med}, {s.state === "late" ? "late" : "due now"}</li>)}</ul>
      )}
      <h3>Given since {clock(since, data.tz)}</h3>
      {h.given.length === 0 ? <p>Nothing logged.</p> : (
        <ul>{h.given.map((d) => <li key={d.at + d.med}><time>{clock(d.at, data.tz)}</time> {d.med}, by {d.by}</li>)}</ul>
      )}
      <h3>Coming up</h3>
      <ul>
        {h.coming.map((c) => (
          <li key={c.med}>
            <time>{c.at <= now ? "any time" : clock(c.at, data.tz)}</time>
            <span>{c.med}{c.left !== null && `, ${c.left} left in 24 hours`}{localParts(c.at, data.tz).day !== day && ", tomorrow"}</span>
          </li>
        ))}
        {h.coming.length === 0 && <li>Nothing more today.</li>}
      </ul>
      {!mine && <button className="primary" onClick={onTake}>I have the watch</button>}
      <button className="quiet" onClick={onClose}>{mine ? "Close" : "Not yet"}</button>
    </dialog>
  );
}

function AddMed({ code }: { code: string }) {
  const add = useMutation(api.meds.add);
  const [asNeeded, setAsNeeded] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    try {
      await add({
        code,
        name: String(f.get("name")),
        note: String(f.get("note")),
        times: asNeeded ? [] : String(f.get("times")).split(/[,\s]+/).filter(Boolean).map((t) => t.padStart(5, "0")),
        minGapHours: asNeeded ? Number(f.get("gap")) : 0,
        maxPerDay: asNeeded ? Number(f.get("max")) : 0,
      });
      form.reset();
      setError("");
    } catch (err) {
      setError(explain(err));
    }
  }

  return (
    <details className="add">
      <summary>Add a medicine</summary>
      <form onSubmit={submit}>
        <label>Name<input name="name" maxLength={40} required /></label>
        <label>How to take it<input name="note" maxLength={80} placeholder="1 tablet with food" /></label>
        <label className="check"><input type="checkbox" checked={asNeeded} onChange={(e) => setAsNeeded(e.target.checked)} /> Only when needed</label>
        {asNeeded ? (
          <>
            <label>Hours between doses<input name="gap" type="number" min={1} max={72} step="0.5" required /></label>
            <label>Most doses in 24 hours<input name="max" type="number" min={1} max={12} required /></label>
          </>
        ) : (
          <label>Times of day<input name="times" placeholder="08:00, 20:00" required /></label>
        )}
        <button className="secondary">Add to board</button>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </details>
  );
}
