import { ArrowUpRight, Check, CheckCircle2, Layers, LockKeyhole, Signal, SignalLow, SignalMedium, MousePointer2 } from "lucide-react";
import { PROJECT_PRIORITIES, type ProjectPriority, type ProjectState } from "../studio/project-model";
import type { ReactNode } from "react";

export function Priorities({ value, change }: { value?: ProjectPriority; change?: (p: ProjectPriority) => void }) {
  return <div className="choices" role="group" aria-label="Project priority">
    {PROJECT_PRIORITIES.map(({ value: p, label }, i) => {
      const Icon = [SignalLow, SignalMedium, Signal][i];
      return <button key={p} type="button" className={"choice " + p} aria-pressed={value === p}
        disabled={!change} onClick={() => change?.(p)}><Icon size={19} strokeWidth={2.6}/>{label}</button>;
    })}
  </div>;
}

export function Board({ customer, state, onName, onPriority, onSave, children, cursor, saveLabel, captureRef }: {
  customer: string; state: ProjectState; onName?: (name: string) => void; onPriority?: (priority: ProjectPriority) => void;
  onSave?: () => void; children?: ReactNode; cursor?: "name" | ProjectPriority | "save"; saveLabel?: string;
  captureRef?: React.Ref<HTMLDivElement>;
}) {
  const result = state.projects.at(-1);
  return <section className="stage" aria-label="Project simulator">
    <div className="scene">
      <div className="window" ref={captureRef}>
        <div className="bar">
          <span className="relay"><Layers size={18} strokeWidth={2.6}/>Relay</span>
          <span className="crumb">/</span> Projects
          <span className="sandbox"><LockKeyhole size={13}/> Sandbox</span>
        </div>
        <div className="sheet">
          <h2>{result ? <><CheckCircle2 size={22}/> Project saved</> : "New project"}</h2>
          <div className="customer">
            <span className="monogram">{customer[0]}</span>
            <strong>{customer}</strong><span className="tier">Enterprise</span>
          </div>
          <label htmlFor="name">Project name</label>
          <input id="name" value={result?.name ?? state.draft.name} maxLength={80}
            placeholder="Enter a project name" readOnly={!onName || !!result} autoComplete="off"
            onChange={e => onName?.(e.target.value)}/>
          <div className="field">Priority</div>
          <div className="target">
            <Priorities value={result?.priority ?? state.draft.priority} change={result ? undefined : onPriority}/>
            {cursor && <span aria-hidden="true" className={"pointer " + cursor}>
              <MousePointer2 size={29} fill="currentColor" stroke="white" strokeWidth={1.6}/><span>Trainer</span>
            </span>}
          </div>
          {result ? <div className="saved"><Check size={17}/> Added to Projects</div> :
          <button type="button" className="save" onClick={onSave} disabled={!onSave || !state.draft.name.trim()}>
            {saveLabel ?? "Save project"} <ArrowUpRight size={16}/></button>}
        </div>
      </div>
    </div>
    {children}
  </section>;
}
