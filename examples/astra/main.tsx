import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CircleDot, Download, X, ShieldCheck } from "lucide-react";
import { sample, type Lesson } from "./lesson";
import { Player } from "./player";
import { RecordLesson } from "./record";
import { download, learnerHTML } from "./files";
import "./style.css";

const initial: { connected?: boolean; lesson?: Lesson } = JSON.parse(document.getElementById("lesson")!.textContent!);
function App() {
  const [lesson, setLesson] = useState(initial.lesson ?? sample);
  const [audio, setAudio] = useState<string>();
  const [author, setAuthor] = useState(false);
  const [exported, setExported] = useState(false);
  const label = {sample: "Sample lesson", astra: "GPT-6.3 Astra", import: "Imported lesson", local: "Local template"}[lesson.source];
  function exportLesson() {
    download(learnerHTML(lesson), "Tourkit-Practice.html");
    setExported(true);
  }
  return <>
    <header><div className="wrap">
      <div className="brand">
        <svg width="33" height="34" viewBox="0 0 36 36" fill="none" aria-hidden="true">
          <path d="M6 5.5v25M13 8v20" stroke="#ed6039" strokeWidth="4.7" strokeLinecap="round"/>
          <path d="M18 11q0-3.5 3.2-1.5l11 6.6q3.1 1.9 0 3.8l-11 6.6Q18 28.4 18 25Z" fill="#ed6039"/>
        </svg>Tourkit
      </div>
      <span className="label">{author ? "Recorder" : label}</span>
      <div className="tools">
        {!initial.lesson && <button className="plain" onClick={() => { setAuthor(!author); setExported(false); window.scrollTo({top: 0}); }}>
          {author ? <><X size={16}/> Close recorder</> : <><CircleDot size={16}/> Record lesson</>}
        </button>}
        {!author && !initial.lesson && <button className="secondary" onClick={exportLesson}><Download size={16}/> Export</button>}
      </div>
    </div></header>
    <main className="wrap">
      {author ? <RecordLesson connected={!!initial.connected} finish={(next, track) => {
        setLesson(next); setAudio(track); setAuthor(false); window.scrollTo({top: 0});
      }}/> : <Player lesson={lesson} audio={audio} download={initial.lesson ? undefined : exportLesson}/>}
      {exported && <div className="notice" role="status">Offline HTML exported with the quoted explanation. Raw audio and screenshots stay out.
        <button aria-label="Dismiss" className="plain" onClick={() => setExported(false)}><X size={16}/></button></div>}
      <footer><span><ShieldCheck size={15}/> Synthetic workspace · No real projects affected</span>
        {author ? <span>{initial.connected ? "GPT-6.3 Astra · Review before sending" : "Offline · Local template"}</span> :
          <span>{lesson.source === "sample" ? "Handcrafted example · No live AI" : lesson.source === "local" ? "Trainer-defined rule · No live AI" : "Trainer-reviewed lesson"}</span>}
      </footer>
    </main>
  </>;
}

createRoot(document.getElementById("root")!).render(<App/>);
