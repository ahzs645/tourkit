import type { ReactElement } from "react";
import { isTutorialReferenceLink, type TutorialStep } from "../core/schema";
import { fieldLegend, referenceHeadings } from "../core/step-reference";

const summary = { cursor: "pointer", fontWeight: 600, padding: "5px 0" };
const cell = { padding: 5, textAlign: "left", verticalAlign: "top", borderBottom: "1px solid #91a6ae66" } as const;

/** Reference material never advances Practice and stays keyboard accessible. */
export function StepReference({ step }: { step: TutorialStep }): ReactElement | null {
  const ref = step.reference;
  const table = ref?.decision;
  const labels = fieldLegend(step.highlights);
  if (!ref && !labels.length) return null;
  return <div data-tutorial-reference="" style={{ fontSize: 13, lineHeight: 1.45, overflowWrap: "anywhere" }}>
    {labels.length > 0 && <div aria-label="Numbered fields">{labels.join("   •   ")}</div>}
    {table && <details>
      <summary style={summary}>{table.title}</summary>
      <div style={{ overflowX: "auto" }} tabIndex={0} role="region" aria-label={table.title}>
        <table aria-label={table.title} style={{ borderCollapse: "collapse", width: "100%", minWidth: 310, font: "inherit" }}>
          <thead><tr>{table.columns.map((title, i) => <th scope="col" key={i} style={cell}>{title}</th>)}</tr></thead>
          <tbody>{table.rows.map((row, i) => <tr key={i}>
            <th scope="row" style={cell}>{row[0]}</th><td style={cell}>{row[1]}</td><td style={cell}>{row[2]}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>}
    {(["faq", "troubleshooting"] as const).map(key => ref?.[key]?.length ? <div key={key}>
      <strong>{referenceHeadings[key]}</strong>
      {ref[key].map((entry, i) => <details key={i}>
        <summary style={summary}>{entry.question}</summary>
        <p style={{ margin: "0 0 6px", whiteSpace: "pre-wrap" }}>{entry.answer}</p>
      </details>)}
    </div> : null)}
    {ref?.related?.length ? <details><summary style={summary}>{referenceHeadings.related}</summary>
      {ref.related.map(({ title, href }, i) => isTutorialReferenceLink(href) ?
        <a href={href} target="_blank" rel="noopener noreferrer" style={{ display: "block", color: "inherit", textDecoration: "underline" }} key={i}>{title}</a> : null)}
    </details> : null}
  </div>;
}
