import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, CircleCheck, CircleHelp, Lightbulb, Pause, Play, Quote, RotateCcw, Volume2 } from "lucide-react";
import { applyProjectAction, type ProjectPriority } from "../studio/project-model";
import { Board, Priorities } from "./board";
import { openProject, replay, selectPriority, trainer, trySave, type Lesson, type Interpretation } from "./lesson";

export const time = (ms: number) => [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60].map(n => String(n).padStart(2, "0")).join(":");

export function Evidence({rule}: {rule: Interpretation}) {
  return <>
    <div className="quote">
      <div className="kicker"><Quote size={16} fill="currentColor"/> Trainer’s explanation</div>
      <blockquote>“{rule.evidence}”</blockquote>
    </div>
    <div className="rule">
      <div className="kicker"><Lightbulb size={16}/> Decision rule</div>
      {(["standard", "enterprise"] as const).map(tier => <div className="mapping" key={tier}>
        <span>{tier} agreement</span><ArrowRight size={15}/><b className={"badge " + rule[tier]}>{rule[tier]}</b>
      </div>)}
    </div>
  </>;
}

function Watch({ lesson, practice, audio }: { lesson: Lesson; practice: () => void; audio?: string }) {
  const { demo, rule } = lesson;
  const preview = Math.max(demo.namedAt, demo.selectedAt);
  const [ms, seek] = useState(preview);
  const [previewing, setPreviewing] = useState(true);
  const [playFrom, setPlayFrom] = useState<number | null>(null);
  const playing = playFrom !== null;
  const audioRef = useRef<HTMLAudioElement>(null);
  const end = demo.savedAt + 700;
  useEffect(() => {
    if (playFrom === null) return;
    const player = audioRef.current;
    const start = performance.now() - playFrom;
    const timer = setInterval(() => {
      const tick = performance.now() - start;
      seek(Math.min(end, tick));
      if (tick >= end) setPlayFrom(null);
    }, 40);
    return () => { clearInterval(timer); player?.pause(); };
  }, [playFrom, end]);
  function toggle() {
    if (playing) { setPlayFrom(null); return; }
    const position = ms >= end || previewing ? 0 : ms;
    setPreviewing(false);
    seek(position);
    const player = audioRef.current;
    if (player) {
      player.currentTime = position / 1000;
      void player.play().catch(() => {});
    }
    setPlayFrom(position);
  }
  const state = replay(demo, ms);
  const cursor = ms >= demo.savedAt ? undefined
    : ms > preview + 1300 ? "save"
    : ms < demo.namedAt && (ms >= demo.selectedAt || demo.namedAt <= demo.selectedAt) ? "name"
    : demo.priority;
  return <div className="layout">
    <Board customer={trainer} state={state} cursor={cursor}>
      <div className="transport">
        <button className="play" onClick={toggle} aria-label={playing ? "Pause" : "Play demonstration"}>
          {playing ? <Pause size={15} fill="currentColor"/> : <Play size={15} fill="currentColor"/>}
        </button>
        <input aria-label="Demonstration time" type="range" min={0} max={end} value={Math.floor(ms)}
          style={{ "--progress": (ms / end * 100) + "%" } as React.CSSProperties}
          onChange={e => { setPlayFrom(null); setPreviewing(false); seek(e.target.valueAsNumber); }}/>
        <span>{time(ms)} / {time(end)}</span>
        {audio && <><audio ref={audioRef} src={audio}/><Volume2 size={17}/></>}
      </div>
    </Board>
    <aside>
      <Evidence rule={rule}/>
      <button className="primary" onClick={practice}>Try a new customer <ArrowRight size={18}/></button>
    </aside>
  </div>;
}

function Practice({ rule, assess }: {rule: Interpretation; assess: () => void}) {
  const [state, update] = useState(() => openProject(rule.project));
  const [message, feedback] = useState("");
  const [tried, count] = useState(0);
  const saved = !!state.projects.length;
  function save() {
    const { state: next, error } = trySave(state, rule);
    count(n => n + 1);
    update(next);
    feedback(error);
  }
  return <div className="layout">
    <Board customer={rule.customer} state={state} onSave={save}
      onName={name => { update(applyProjectAction(state, "projects.set-name", {name}).state); feedback(""); }}
      onPriority={p => { update(selectPriority(state, p)); feedback(""); }}>
      <div className="under"><span>Practice workspace</span><span>{tried === 1 ? "1 attempt" : tried + " attempts"}</span></div>
    </Board>
    <aside>
      <div className="brief">
        <div className="kicker">Your assignment</div>
        <h2>{rule.customer}</h2>
        <p>Save “{rule.project}” with the right priority for this customer’s agreement.</p>
      </div>
      <div aria-live="polite">
        {message ? <div className="coach warning">
          <div className="kicker"><Lightbulb size={17}/> Coach · Try again</div>
          <p>{message}</p><blockquote>“{rule.evidence}”</blockquote>
        </div> : saved ? <div className="coach">
          <div className="kicker"><CircleCheck size={17}/> Correct priority</div>
          <p>{rule.reason}</p>
        </div> : <details><summary><CircleHelp size={16}/> Need a hint?</summary><p>Check the badge beside the customer’s name. Did the trainer describe an exception for that agreement?</p></details>}
      </div>
      {saved && <button className="primary" onClick={assess}>Check your understanding <ArrowRight size={18}/></button>}
    </aside>
  </div>;
}

function Assessment({ rule, restart, download }: { rule: Interpretation; restart: () => void; download?: () => void }) {
  const [answer, choose] = useState<ProjectPriority>();
  const correct = answer === rule.standard;
  return <section className="assessment">
    <div className="quiz">
      <div className="kicker">{correct ? <><CircleCheck size={18}/> Lesson complete</> : "One last customer"}</div>
      <h2>{rule.assessmentCustomer} has a <em>standard</em> agreement. What priority applies?</h2>
      <Priorities value={answer} change={correct ? undefined : choose}/>
      <div aria-live="polite">
        {answer && <div className={"coach " + (correct ? "" : "warning")}>
          {correct ? <><Check size={16}/> Correct. {rule.reason}</> :
          <>{answer === rule.enterprise ? "That was the enterprise exception." : "That choice doesn’t match the trainer’s usual priority."} Which priority applies without the exception?</>}
        </div>}
      </div>
      {correct && <div className="finish">
        <button className="plain" onClick={restart}><RotateCcw size={16}/> Replay lesson</button>
        {download && <button className="primary" onClick={download}>Export lesson <ArrowRight size={17}/></button>}
      </div>}
    </div>
  </section>;
}

export function Player({lesson, audio, download}: {lesson: Lesson; audio?: string; download?: () => void}) {
  const [step, setStep] = useState(0);
  function go(index: number) {
    setStep(index);
    window.scrollTo({top: 0});
  }
  const titles = ["Show it once.", "Your turn.", "What changes"];
  const accents = ["Teach everyone.", "New customer.", "this time?"];
  return <>
    <div className="intro">
      <div><h1>{titles[step]} <em>{accents[step]}</em></h1>
        <p>{step === 0 ? lesson.rule.objective : step === 1 ? "Use the trainer’s reasoning to save a new project." : "Apply the rule to a different agreement."}</p>
      </div>
      <nav aria-label="Lesson progress">
        {["Watch", "Practice", "Check"].map((name, i) => <button key={name} disabled={i > Math.max(1, step)}
          onClick={() => go(i)} aria-current={step === i ? "step" : undefined}><span>{i < step ? <Check size={13}/> : i + 1}</span>{name}</button>)}
      </nav>
    </div>
    {step === 0 ? <Watch lesson={lesson} practice={() => go(1)} audio={audio}/> :
      step === 1 ? <Practice rule={lesson.rule} assess={() => go(2)}/> :
      <Assessment rule={lesson.rule} restart={() => go(0)} download={download}/>}
  </>;
}
