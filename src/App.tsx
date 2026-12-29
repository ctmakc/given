import * as Sentry from "@sentry/react";
import { useMutation } from "convex/react";
import { ConvexError } from "convex/values";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../convex/_generated/api";
import Board from "./Board";

const readCode = () => location.hash.match(/^#\/b\/([a-z0-9]{16})$/)?.[1] ?? null;
export const myTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export const REPO = "https://github.com/ctmakc/given";

/** Turns a failed call into a sentence; anything unexpected also goes to Sentry. */
export function explain(error: unknown) {
  if (error instanceof ConvexError) {
    const data = error.data as unknown;
    if (typeof data === "string") return data;
    return "Too many requests. Wait a minute and try again.";
  }
  Sentry.captureException(error);
  return "That did not go through. Check the log before giving anything.";
}

export default function App() {
  const [code, setCode] = useState(readCode);
  useEffect(() => {
    const onHash = () => {
      setCode(readCode());
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  return code ? <Board code={code} key={code} /> : <Landing />;
}

function Landing() {
  const createDemo = useMutation(api.boards.createDemo);
  const create = useMutation(api.boards.create);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [person, setPerson] = useState("");
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > window.innerHeight * 0.7);
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  async function open(make: () => Promise<string>) {
    setBusy(true);
    setError("");
    try {
      location.hash = `#/b/${await make()}`;
    } catch (e) {
      setError(explain(e));
      setBusy(false);
    }
  }
  const start = (e: FormEvent) => {
    e.preventDefault();
    void open(() => create({ person, tz: myTz() }));
  };

  return (
    <div className="landing">
      <header className="top">
        <span className="wordmark">Given</span>
        <a href={REPO}>Source</a>
      </header>
      <main>
        <section className="hero">
          <div className="hero-copy">
            <h1>Did anyone give Mum her 8 o'clock pill?</h1>
            <p className="lead">
              Given is one medicine log for everyone who takes turns. A dose appears on every phone the moment it is
              logged, and two people tapping at once still record one dose.
            </p>
            <div className="actions">
              <button className="primary" disabled={busy} onClick={() => open(() => createDemo({ tz: myTz() }))}>
                Try the demo board
              </button>
              <a className="quiet" href="#start" onClick={(e) => { e.preventDefault(); document.getElementById("start")?.scrollIntoView({ behavior: "smooth" }); }}>
                Start your own
              </a>
            </div>
            {error && <p className="error" role="alert">{error}</p>}
          </div>
          <img className="hero-photo" src="/hero.jpg" alt="A pill organiser, tablets and a glass of water on a kitchen table" width="1400" height="788" />
        </section>

        <section className="rules">
          <h2>What it refuses to do</h2>
          <dl>
            <div><dt>Log the same dose twice</dt><dd>The second phone is told who already gave it, and when.</dd></div>
            <div><dt>Let two people reach for the bottle</dt><dd>Tap a dose and it shows as yours on every other screen for two minutes.</dd></div>
            <div><dt>Change hands in silence</dt><dd>Whoever takes over first reads what was given, what is waiting and what comes next. Every screen shows who has the watch.</dd></div>
            <div><dt>Allow an "as needed" dose too soon</dt><dd>You copy the hours and the daily maximum from the label. The server keeps count.</dd></div>
          </dl>
        </section>

        <section className="start" id="start">
          <h2>Start a board</h2>
          <p>No account. You get a private link to send to the others. Anyone with the link can read and write, so share it like a house key.</p>
          <form onSubmit={start}>
            <label htmlFor="person">Who are you all looking after?</label>
            <div className="row">
              <input id="person" value={person} onChange={(e) => setPerson(e.target.value)} placeholder="Mum" maxLength={40} required />
              <button className="primary" disabled={busy}>Create board</button>
            </div>
          </form>
        </section>
      </main>
      <footer>
        Given keeps a record. It does not give medical advice. Follow the label and your pharmacist.
      </footer>
      <div className={scrolled ? "sticky on" : "sticky"}><button className="primary" disabled={busy} onClick={() => open(() => createDemo({ tz: myTz() }))}>Try the demo board</button></div>
    </div>
  );
}
