"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  analyzeCapture,
  applyProposals,
  modelInventory,
  reviewWithModel,
  type Proposal,
  type Suggestion,
} from "../browser-capture";
import type { BrowserCaptureAsset, BrowserCapturePackage, ModelSettings } from "../browser-capture";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { CHECKBOX_ROW } from "../ui/control-styles";
import { Input } from "../ui/input";
import { Modal } from "../ui/modal";
import { Select } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { downloadCaptureFile } from "./model";
import { SegmentedControl } from "./segmented-control";

const modes = ["Standard", "Enhanced", "AI reconstruction"] as const;
type Mode = (typeof modes)[number];
const endpoints = {
  openai: "https://api.openai.com/v1/chat/completions",
  compatible: "http://127.0.0.1:1234/v1/chat/completions",
  ollama: "http://127.0.0.1:11434/api/chat",
};
const models = { openai: "gpt-4.1-mini", compatible: "", ollama: "qwen2.5:7b" };
const describe = (change: Proposal) => {
  switch (change.kind) {
    case "name":
      return "Save input as " + change.variable;
    case "link":
      return "Link control " + change.node + " to step " + change.to;
    case "check":
      return "Check " + change.variable + " · " + change.operator;
    case "target":
      return "Point to control " + change.node;
    case "bind":
      return "Display " + change.template;
    case "adapter":
      return "Simulate " + change.rule.kind;
    case "collection":
      return "Create collection " + change.name;
  }
};

export function ReconstructionEditor({
  capture,
  selected,
  apply,
  close,
  imageFromFile,
}: {
  imageFromFile: (file: File) => Promise<{ dataUrl: string }>;
  capture: BrowserCapturePackage;
  selected: number;
  apply: (value: BrowserCapturePackage) => void;
  close: () => void;
}) {
  const cancel = useRef<AbortController | null>(null);
  const [mode, setMode] = useState<Mode>("Enhanced");
  const [provider, setProvider] = useState<ModelSettings["provider"]>("ollama");
  const [endpoint, setEndpoint] = useState(endpoints.ollama);
  const [model, setModel] = useState(models.ollama);
  const [key, setKey] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState(selected);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const analysis = useMemo(() => analyzeCapture(capture), [capture]);
  const [plan, setPlan] = useState<Suggestion[]>(analysis.suggestions);
  const [excluded, setExcluded] = useState<number[]>([]);
  const [manual, setManual] = useState("");
  const [images, setImages] = useState<BrowserCaptureAsset[]>([]);
  const [modelReviewed, setModelReviewed] = useState(false);
  const nodes = analysis.screens[screen] ?? [];
  const current = capture.steps[screen]!;
  const withImages = (changes: Proposal[], extra: BrowserCaptureAsset[] = []) => {
    const used = [...images, ...extra].filter((asset) =>
      changes.some((change) => change.kind === "adapter" && change.rule.kind === "image" && change.rule.asset === asset.id),
    );
    const source = used.length ? { ...capture, assets: [...(capture.assets ?? []), ...used] } : capture;
    return applyProposals(source, changes, analysis.screens);
  };
  const selectedChanges = plan.filter((_, index) => !excluded.includes(index)).map((s) => s.change);
  useEffect(() => () => cancel.current?.abort(), []);
  const reset = (value: Mode) => {
    setImages([]);
    setMode(value);
    setConsent(false);
    setKey("");
    setExcluded([]);
    setError("");
    setMessage("");
    setModelReviewed(false);
    setPlan(value === "Standard" ? [] : analysis.suggestions);
  };
  const runModel = async () => {
    const controller = new AbortController();
    cancel.current = controller;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await reviewWithModel(capture, analysis, { model, provider, endpoint, key, signal: controller.signal });
      if (controller.signal.aborted) return;
      setPlan(result.suggestions);
      setExcluded([]);
      setModelReviewed(true);
      setMessage("Model review complete in " + result.attempts + " attempt(s). Test the proposed behavior in Preview.");
    } catch (e) {
      setError(
        controller.signal.aborted ? "Review cancelled." : e instanceof Error ? e.message : "Could not reach the model.",
      );
    } finally {
      setBusy(false);
      setKey("");
      setConsent(false);
    }
  };
  const attempt = (fn: () => void) => {
    setError("");
    setMessage("");
    try {
      fn();
    } catch (error) {
      setError(error instanceof Error ? error.message.slice(0, 500) : "Invalid change.");
    }
  };
  const saveReport = () => {
    const findings = [
      ...analysis.findings,
      ...selectedChanges.map((c) => ({ step: c.step, status: "Inferred", detail: describe(c) })),
    ];
    const file = JSON.stringify({ version: 1, mode, modelReviewed, findings, proposals: selectedChanges }, null, 2);
    downloadCaptureFile(new Blob([file], { type: "application/json" }), "reconstruction-report.json");
  };
  return (
    <Modal open onClose={close} size="lg" dismissOnBackdrop={false} className="tk-capture">
      <Modal.Header title="Analyze and reconstruct" hideClose actions={<Button size="sm" onClick={close}>Close</Button>} />
      <Modal.Body className="tk-capture-dialog-body tk-reconstruct-content">
        <fieldset disabled={busy} className="contents">
          <SegmentedControl label="Reconstruction mode" value={mode} options={modes.map((value) => ({ value, label: value }))} onChange={reset} />
        </fieldset>
        <p>
          {mode === "Standard"
            ? "Review the recorded screens and unresolved controls without changing the lesson."
            : "Review suggested changes. Checked items are applied together to the editable lesson. The original file stays unchanged."}
        </p>
        {mode === "AI reconstruction" && (
          <fieldset disabled={busy}>
            <legend>Model for this review</legend>
            <div className="tk-reconstruct-grid">
              <label className="tk-capture-field">
                Provider
                <Select
                  size="sm"
                  value={provider}
                  onChange={(e) => {
                    const p = e.target.value as ModelSettings["provider"];
                    setProvider(p);
                    setEndpoint(endpoints[p]);
                    setModel(models[p]);
                    setKey("");
                    setConsent(false);
                  }}
                >
                  <option value="ollama">Ollama</option>
                  <option value="compatible">OpenAI compatible</option>
                  <option value="openai">OpenAI</option>
                </Select>
              </label>
              <label className="tk-capture-field">
                Model name
                <Input size="sm" value={model} onChange={(e) => setModel(e.target.value)} />
              </label>
              <label className="tk-capture-field">
                API endpoint
                <Input
                  size="sm"
                  type="url"
                  value={endpoint}
                  disabled={provider === "openai"}
                  onChange={(e) => {
                    setEndpoint(e.target.value);
                    setKey("");
                    setConsent(false);
                  }}
                />
              </label>
              <label className="tk-capture-field">
                API key if required
                <Input size="sm" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />
              </label>
            </div>
            <details>
              <summary>Review data sent to the model</summary>
              <pre>{JSON.stringify(modelInventory(capture, analysis), null, 2)}</pre>
            </details>
            <p>
              Only the displayed inventory and suggestions are sent with the review instructions. Check field names, paths
              and templates for sensitive text. The key is cleared after the request. The endpoint must allow this editor’s
              origin.
            </p>
            <label className={CHECKBOX_ROW}>
              <Checkbox checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              Send this inventory to the selected provider for up to three attempts
            </label>
            <Button
              size="sm"
              variant="primary"
              disabled={!consent || !model.trim() || !endpoint}
              onClick={() => void runModel()}
            >
              Review with model
            </Button>
          </fieldset>
        )}
        {busy && (
          <Button size="sm" onClick={() => cancel.current?.abort()}>
            Cancel model review
          </Button>
        )}
        <details open={mode === "Standard"}>
          <summary>Evidence and unresolved items · {analysis.findings.length}</summary>
          {analysis.findings.map((f, i) => (
            <p key={i}>
              <strong>{f.status}</strong> {f.step ? "· Step " + f.step : ""} {f.node ? "· Node " + f.node : ""} · {f.detail}
            </p>
          ))}
        </details>
        {mode !== "Standard" && (
          <>
            <h3>
              {modelReviewed ? "Model review" : "Local suggestions"} · {plan.length}
            </h3>
            {!plan.length && <p>No automatic changes suggested. Inspect the screen inventory or add a rule.</p>}
            {plan.map(({ change, reason }, index) => (
              <div key={index} className="tk-reconstruct-row">
                <Checkbox
                  aria-label={"Include change " + (index + 1)}
                  disabled={busy}
                  checked={!excluded.includes(index)}
                  onChange={(e) =>
                    setExcluded(e.target.checked ? excluded.filter((id) => id !== index) : [...excluded, index])
                  }
                />
                <div>
                  <strong>
                    {change.step} · {describe(change)}
                  </strong>
                  <p>{reason}</p>
                  <details>
                    <summary>Inferred · inspect rule</summary>
                    <pre>{JSON.stringify(change, null, 2)}</pre>
                  </details>
                </div>
              </div>
            ))}
            <details>
              <summary>Screen inventory and custom rules</summary>
              <label className="tk-capture-field">
                Screen
                <Select
                  size="sm"
                  value={screen}
                  onChange={(e) => {
                    setScreen(Number(e.target.value));
                    setManual("");
                  }}
                >
                  {capture.steps.map((s, i) => (
                    <option key={s.id} value={i}>
                      {i + 1}. {s.title}
                    </option>
                  ))}
                </Select>
              </label>
              <p>
                Step ID · {current.id}. Node numbers come from the nearest full snapshot. Check timing and visibility in
                Preview.
              </p>
              <pre>{nodes.map((n) => n.id + " · " + n.role + " · " + n.label).join("\n")}</pre>
              {nodes.some((n) => n.visual) && (
                <VisualFallback
                  key={screen}
                  capture={capture}
                  screen={screen}
                  targets={nodes.filter((n) => n.visual)}
                  read={imageFromFile}
                  disabled={busy}
                  report={setError}
                  add={(changes, image) =>
                    attempt(() => {
                      withImages([...selectedChanges, ...changes], [image]);
                      setImages([...images, image]);
                      setPlan([...plan, ...changes.map((change) => ({ change, reason: "Added from your reviewed PNG." }))]);
                      setMessage("Visual fallback added for review.");
                    })
                  }
                />
              )}
              <p>
                Available image IDs ·{" "}
                {capture.assets
                  ?.filter((a) => a.mime.startsWith("image/"))
                  .map((a) => a.id)
                  .join(", ") || "None"}
              </p>
              <label className="tk-capture-field">
                Rule example
                <Select
                  size="sm"
                  value=""
                  onChange={(e) => {
                    const visual = nodes.find((n) => n.visual)?.id ?? 1;
                    const node = nodes.find((n) => n.control)?.id ?? 1;
                    const examples: Record<string, unknown> = {
                      calculate: { variable: "total", left: "quantity", operator: "multiply", right: 5, decimals: 2 },
                      put: { collection: "orders", key: "{{title}}", value: "{{title}} / {{total}}" },
                      remove: { collection: "orders", key: "{{title}}" },
                      rows: { collection: "orders", items: ["Sample row"], pageSize: 5, node },
                      choice: { node, variable: "size", options: ["Small", "Large"] },
                      toggle: { node, variable: "enabled" },
                      upload: { node, variable: "attachment", files: [{ name: "example.txt", content: "Example" }] },
                      download: { node, file: { name: "result.txt", content: "{{title}}" } },
                      hotspot: {
                        node: visual,
                        x: 0.1,
                        y: 0.1,
                        width: 0.4,
                        height: 0.25,
                        label: "Continue",
                        destination: capture.steps[screen + 1]?.id ?? "",
                      },
                      image: { node: visual, asset: capture.assets?.find((a) => a.mime.startsWith("image/"))?.id ?? "" },
                      stream: { node, messages: ["Loading", "Ready"], intervalMs: 800 },
                    };
                    setManual(
                      JSON.stringify(
                        {
                          kind: "adapter",
                          step: screen + 1,
                          rule: { kind: e.target.value, ...(examples[e.target.value] as object) },
                        },
                        null,
                        2,
                      ),
                    );
                  }}
                >
                  <option value="">Choose an adapter</option>
                  {[
                    "calculate",
                    "put",
                    "remove",
                    "rows",
                    "choice",
                    "toggle",
                    "upload",
                    "download",
                    "hotspot",
                    "image",
                    "stream",
                  ].map((kind) => (
                    <option key={kind}>{kind}</option>
                  ))}
                </Select>
              </label>
              <label className="tk-capture-field">
                Proposed change
                <Textarea size="sm" rows={8} value={manual} onChange={(e) => setManual(e.target.value)} />
              </label>
              <Button
                size="sm"
                disabled={busy || !manual}
                onClick={() =>
                  attempt(() => {
                    const change = JSON.parse(manual);
                    withImages([...selectedChanges, change]);
                    setPlan([...plan, { change, reason: "Added manually." }]);
                    setManual("");
                    setMessage("Rule added for review.");
                  })
                }
              >
                Add to plan
              </Button>
            </details>
          </>
        )}
      </Modal.Body>
      <Modal.Footer className="flex-wrap">
        {error && <div role="alert" className="tk-reconstruct-message tk-capture-error">{error}</div>}
        {message && <div role="status" className="tk-reconstruct-message">{message}</div>}
        <Button size="sm" onClick={saveReport}>
          Save report
        </Button>
        {mode !== "Standard" && (
          <>
            <Button
              size="sm"
              disabled={busy || !selectedChanges.length}
              onClick={() =>
                attempt(() => {
                  withImages(selectedChanges);
                  setMessage("Structure and references passed. Check the behavior in Preview.");
                })
              }
            >
              Validate plan
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={busy || !selectedChanges.length}
              onClick={() => attempt(() => apply(withImages(selectedChanges)))}
            >
              Apply {selectedChanges.length} changes
            </Button>
          </>
        )}
      </Modal.Footer>
    </Modal>
  );
}

function VisualFallback({
  capture,
  screen,
  targets,
  read,
  disabled,
  report,
  add,
}: {
  capture: BrowserCapturePackage;
  screen: number;
  targets: { id: number; tag: string; label: string }[];
  read: (file: File) => Promise<{ dataUrl: string }>;
  disabled: boolean;
  report: (message: string) => void;
  add: (changes: Proposal[], image: BrowserCaptureAsset) => void;
}) {
  const [node, setNode] = useState(targets[0]!.id);
  const [asset, setAsset] = useState<BrowserCaptureAsset>();
  const [destination, setDestination] = useState("");
  const [label, setLabel] = useState("Continue");
  const [rect, setRect] = useState({ x: 0, y: 0, width: 1, height: 1 });
  const start = useRef<{ x: number; y: number } | null>(null);
  const serial = useRef(0);
  const load = async (file?: File) => {
    const current = ++serial.current;
    setAsset(undefined);
    setRect({ x: 0, y: 0, width: 1, height: 1 });
    if (!file) return;
    try {
      const { dataUrl } = await read(file);
      if (current !== serial.current) return;
      const id = crypto.randomUUID();
      setAsset({ id, url: "urn:tourkit:asset:" + id, mime: "image/png", dataUrl });
      report("");
    } catch (e) {
      if (current === serial.current) report(e instanceof Error ? e.message : "Check this image.");
    }
  };
  const point = (event: React.PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const clamp = (n: number) => Math.max(0, Math.min(n, 1));
    return {
      x: clamp((event.clientX - bounds.left) / bounds.width),
      y: clamp((event.clientY - bounds.top) / bounds.height),
    };
  };
  return (
    <fieldset disabled={disabled}>
      <legend>Replace a visual region</legend>
      <p>
        Choose a reviewed PNG you have permission to use. The file is bundled with the lesson. Remove sensitive details
        first.
      </p>
      <label className="tk-capture-field">
        Visual target
        <Select size="sm" value={node} onChange={(e) => setNode(Number(e.target.value))}>
          {targets.map((n) => (
            <option value={n.id} key={n.id}>
              {n.id} · {n.tag} · {n.label}
            </option>
          ))}
        </Select>
      </label>
      <label className="tk-capture-field">
        Fallback PNG
        <Input size="sm" type="file" className="h-auto" accept="image/png" onChange={(e) => void load(e.target.files?.[0])} />
      </label>
      {asset && (
        <>
          <label className="tk-capture-field">
            When clicked
            <Select size="sm" value={destination} onChange={(e) => setDestination(e.target.value)}>
              <option value="">Display only</option>
              {capture.steps.map(
                (s, i) =>
                  !s.disabled &&
                  i !== screen && (
                    <option value={s.id} key={s.id}>
                      {i + 1}. {s.title}
                    </option>
                  ),
              )}
            </Select>
          </label>
          {destination && (
            <>
              <label className="tk-capture-field">
                Region label
                <Input size="sm" value={label} onChange={(e) => setLabel(e.target.value)} />
              </label>
              <p>Drag a rectangle to narrow the clickable area. The whole image is selected by default.</p>
            </>
          )}
          <div
            className="tk-reconstruct-image"
            onPointerDown={(e) => {
              if (!destination) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              start.current = point(e);
            }}
            onPointerCancel={() => {
              start.current = null;
            }}
            onPointerUp={() => {
              start.current = null;
            }}
            onPointerMove={(e) => {
              if (!start.current) return;
              const a = start.current,
                b = point(e);
              const w = Math.abs(a.x - b.x),
                h = Math.abs(a.y - b.y);
              if (w > 0.01 && h > 0.01) setRect({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: w, height: h });
            }}
          >
            <img src={asset.dataUrl} draggable={false} alt="Fallback preview" />
            {destination && (
              <span
                style={{
                  left: rect.x * 100 + "%",
                  top: rect.y * 100 + "%",
                  width: rect.width * 100 + "%",
                  height: rect.height * 100 + "%",
                }}
              />
            )}
          </div>
          <Button
            size="sm"
            onClick={() => {
              const changes: Proposal[] = [
                { kind: "adapter", step: screen + 1, rule: { kind: "image", node, asset: asset.id } },
              ];
              if (destination)
                changes.push({
                  kind: "adapter",
                  step: screen + 1,
                  rule: { kind: "hotspot", node, destination, label, ...rect },
                });
              add(changes, asset);
            }}
          >
            Add visual fallback
          </Button>
        </>
      )}
    </fieldset>
  );
}
