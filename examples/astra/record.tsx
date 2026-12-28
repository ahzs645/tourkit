import { useEffect, useRef, useState } from "react";
import { ArrowRight, Download, Mic, Pencil, RotateCcw, Square } from "lucide-react";
import html2canvas from "html2canvas-pro";
import { TutorialRecorder } from "../../recording/recorder";
import type { TutorialRecorderAction } from "../../recording/types";
import { applyProjectAction, type ProjectPriority } from "../studio/project-model";
import { localRule, openProject, recordingSchema, sample, trainer, validateRule, type Lesson, type Recording } from "./lesson";
import { Board, Priorities } from "./board";
import { exchange } from "./files";
import { Evidence, time } from "./player";

function audioURL(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the microphone recording."));
    reader.readAsDataURL(blob.slice(0, blob.size, blob.type.split(";")[0]));
  });
}

function Review({ recording, connected, reset, accept }: {
  recording: Recording; connected: boolean; reset: () => void; accept: (lesson: Lesson) => void;
}) {
  const [standard, select] = useState<ProjectPriority>();
  const [quote, transcribe] = useState(recording.notes.slice(0, 600));
  const [reply, paste] = useState("");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [lesson, set] = useState<Lesson>();
  function review(raw: unknown, source: Lesson["source"]) {
    set({ source, demo: recording.demo, rule: validateRule(recording.demo, raw, recording.notes) });
    window.scrollTo({top: 0});
  }
  async function generate() {
    wait(true);
    warn("");
    try {
      const response = await fetch("./lesson", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(recording), signal: AbortSignal.timeout(100_000) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Generation failed. Try again.");
      review(result.rule, "astra");
    } catch (err) {
      warn(err instanceof Error ? err.message : "Generation failed.");
    } finally { wait(false); }
  }
  return <>
    <div className="intro"><div><h1>{lesson ? "Check the rule." : "Review your take."}</h1>
      <p>{lesson ? "Compare the suggested lesson with what you taught." : "Only the project form, timed actions and your explanation are included."}</p></div>
      <button className="plain" disabled={busy} onClick={reset}><RotateCcw size={16}/> Record again</button>
    </div>
    <div className="layout">
      <section className="take">
        <img alt="Project form at the moment of save" src={recording.frame}/>
        <div className="under">Selected {recording.demo.priority} at {time(recording.demo.selectedAt)} · Saved at {time(recording.demo.savedAt)}</div>
        {recording.audio ? <audio controls src={recording.audio}/> : <blockquote>“{recording.notes}”</blockquote>}
      </section>
      <aside>
        {lesson ? <>
          <div className="brief"><div className="kicker">{lesson.source === "astra" ? "GPT-6.3 Astra" : lesson.source === "local" ? "Local template" : "Imported lesson"}</div>
            <p>{lesson.rule.objective}</p></div>
          <Evidence rule={lesson.rule}/>
          <details><summary>Review coaching and scenarios</summary>
            <p>Enterprise · {lesson.rule.customer} / {lesson.rule.project}</p>
            <p>Standard · {lesson.rule.assessmentCustomer}</p>
            <p>{lesson.rule.reason}</p>
            {Object.entries(lesson.rule.feedback).map(([p, text]) => <p key={p}><b>{p}</b> · {text}</p>)}
          </details>
          <button className="primary" onClick={() => accept(lesson)}>Approve and play <ArrowRight size={17}/></button>
          <button className="plain" onClick={() => set(undefined)}>Back to recording</button>
        </> : <>
          {connected ? <div className="brief"><h2>Generate a lesson</h2>
            <p>This sends the reviewed take to OpenAI using GPT-6.3 Astra. API charges may apply.</p>
            <button disabled={busy} className="primary" onClick={generate}>{busy ? "Reading the demonstration…" : "Generate with Astra"}<ArrowRight size={17}/></button>
          </div> : <div className="brief local">
            <div className="kicker">Local template · No live AI</div>
            <h2>Teach the exception</h2>
            <p>You saved an enterprise project at <b>{recording.demo.priority}</b> priority. Which priority would a standard customer get?</p>
            <Priorities value={standard} change={select}/>
            {standard === recording.demo.priority && <p role="alert">Choose a different default or record the exception again.</p>}
            {(recording.audio || recording.notes.length > 600) && <label>Trainer quote
              <textarea maxLength={600} value={quote} placeholder="Type the sentence that explains both choices" onChange={e => transcribe(e.target.value)}/>
            </label>}
            <button disabled={!standard || standard === recording.demo.priority || !quote.trim()} className="primary" onClick={() => {
              if (!standard) return;
              try { review(localRule(recording.demo, standard, quote), "local"); }
              catch { warn("Use a direct quote from the trainer’s explanation."); }
            }}>Build offline lesson <ArrowRight size={17}/></button>
          </div>}
          <details>
            <summary>Use GPT-6.3 Astra manually</summary>
            <p>Unzip and review the screenshot, prompt and trainer notes or audio. To use Astra separately, give it those files and paste the JSON reply here.</p>
            <button className="plain" disabled={busy} onClick={() => exchange(recording).catch(() => warn("Couldn’t create the ZIP file."))}><Download size={16}/> Download ZIP</button>
            <textarea aria-label="Astra JSON" placeholder="Paste the JSON reply" value={reply} onChange={e => paste(e.target.value)} maxLength={12000}/>
            <button className="secondary" disabled={busy || !reply.trim()} onClick={() => {
              warn("");
              try { review(JSON.parse(reply.trim().replace(/^```(?:json)?|```$/gi, "")), "import"); }
              catch (err) { warn(err instanceof Error && err.name === "Error" ? err.message : "Paste a complete JSON reply matching the request."); }
            }}>Review lesson</button>
          </details>
          {error && <p role="alert">{error}</p>}
        </>}
      </aside>
    </div>
  </>;
}

function createRecordingSession() {
  let emit: ((action: TutorialRecorderAction) => void) | undefined;
  let hasAudio = false;
  const recorder = new TutorialRecorder({
    // A requested voice lesson needs an explanation even when the kit
    // falls back to capturing only actions after a permission denial.
    createMediaRecorder: stream => {
      const media = new MediaRecorder(stream);
      hasAudio = true;
      return media;
    },
    subscribeToActions(listener) { emit = listener; return () => { emit = undefined; }; },
  });
  return {
    recorder,
    send(action: TutorialRecorderAction) { emit?.(action); },
    async begin(microphone: boolean) {
      hasAudio = false;
      await recorder.start({ microphone });
      if (microphone && !hasAudio) throw new Error("Microphone unavailable");
    },
  };
}

export function RecordLesson({ connected, finish }: { connected: boolean; finish: (lesson: Lesson, audio?: string) => void }) {
  const [mic, setMic] = useState(false);
  const [notes, write] = useState(sample.rule.evidence);
  const [project, update] = useState(() => openProject(""));
  const [mode, change] = useState<"setup" | "starting" | "recording" | "stopping">("setup");
  const [selected, markSelected] = useState(false);
  const [take, save] = useState<Recording>();
  const [error, warn] = useState("");
  const [seconds, tick] = useState(0);
  const capture = useRef<HTMLDivElement>(null);
  const [{ recorder, send, begin }] = useState(createRecordingSession);
  const active = mode === "recording";
  useEffect(() => () => recorder.clear(), [recorder]);
  useEffect(() => {
    if (!active) return;
    const start = performance.now();
    const timer = setInterval(() => {
      const value = Math.floor((performance.now() - start) / 1000);
      tick(value);
      if (value >= 120) {
        recorder.clear();
        change("setup");
        warn("Recording stopped at two minutes. Try a shorter take.");
      }
    }, 250);
    return () => clearInterval(timer);
  }, [recorder, active]);

  function reset() {
    recorder.clear(); save(undefined); markSelected(false); change("setup"); update(openProject("")); tick(0); warn("");
  }
  async function start() {
    reset();
    change("starting");
    try {
      await begin(mic);
      send({ id: "projects.open-create" });
      change("recording");
      window.scrollTo({top: 0});
    } catch { reset(); warn("Couldn’t start recording. Allow microphone access or use written notes."); }
  }
  function edit(id: string, args: Record<string, string>) {
    update(applyProjectAction(project, id, args).state);
    send({id, args});
  }
  async function stop() {
    if (!capture.current || !active) return;
    const { result } = applyProjectAction(project, "projects.save");
    if (!result) return;
    send({id: "projects.save"});
    change("stopping");
    try {
      const [data, canvas] = await Promise.all([
        recorder.stop(), html2canvas(capture.current, { scale: 1.5, logging: false, backgroundColor: "#ffffff" }),
      ]);
      if (mic && !data.audio) throw new Error("No microphone audio was captured. Allow microphone access or use trainer notes.");
      const at = (name: string) => data.actions.findLast(a => a.id === "projects." + name)?.atMs ?? 0;
      const parsed = recordingSchema.safeParse({
        demo: {project: result.name, priority: result.priority, namedAt: at("set-name"), selectedAt: at("set-priority"), savedAt: at("save")},
        frame: canvas.toDataURL("image/jpeg", 0.91),
        notes: mic ? "" : notes,
        audio: data.audio ? await audioURL(data.audio.blob) : undefined,
      });
      if (!parsed.success) throw new Error("Try a shorter take with a supported browser or use trainer notes.");
      save(parsed.data);
      window.scrollTo({top: 0});
    } catch (err) {
      reset();
      warn(err instanceof Error ? err.message : "Capture failed. Try again.");
    }
  }
  if (take) return <Review recording={take} reset={reset} connected={connected} accept={lesson => finish(lesson, take.audio)}/>;
  return <>
    <div className="intro"><div><h1>Show the decision. <em>Explain why.</em></h1>
      <p>Use made-up details. Nothing leaves this page while you record.</p></div></div>
    <div className={"layout " + (mode === "setup" ? "setup" : "recording")}>
      <Board customer={trainer} state={project} captureRef={capture}
        onName={active ? name => edit("projects.set-name", {name}) : undefined}
        onPriority={active ? priority => { markSelected(true); edit("projects.set-priority", {priority}); } : undefined}
        onSave={active && selected ? stop : undefined} saveLabel="Save and stop">
        <div className="under"><span>{active ? <><i/> Recording {mic ? "with microphone" : "actions"} · {time(seconds * 1000)}</> : "Project sandbox"}</span>
          {active && <button className="plain" onClick={reset}><Square size={13}/> Discard take</button>}</div>
      </Board>
      <aside>
        <div className="brief">
          <div className="kicker">Trainer setup</div>
          <h2>Set a project priority</h2>
          <p>Start recording, name the project and choose its priority. Explain the usual priority and the enterprise exception before saving.</p>
        </div>
        <div className="modes">
          <button aria-pressed={!mic} disabled={mode !== "setup"} onClick={() => setMic(false)}><Pencil size={16}/> Notes</button>
          <button aria-pressed={mic} disabled={mode !== "setup"} onClick={() => setMic(true)}><Mic size={16}/> Microphone</button>
        </div>
        {!mic ? <label>Trainer notes<textarea maxLength={1200} value={notes} readOnly={mode !== "setup"} onChange={e => write(e.target.value)}/></label> :
          <div className="quote"><div className="kicker">Example narration</div><p>“{sample.rule.evidence}”</p></div>}
        {error && <p role="alert">{error}</p>}
        {!active ? <button className="primary" onClick={start} disabled={mode !== "setup" || (!mic && !notes.trim())}>
          <i/>{mode === "starting" ? "Starting…" : mode === "stopping" ? "Capturing…" : "Start recording"}</button> :
          <p role="status">Select a priority in Relay and press <b>Save and stop</b>. Recording stops after two minutes.</p>}
      </aside>
    </div>
  </>;
}
