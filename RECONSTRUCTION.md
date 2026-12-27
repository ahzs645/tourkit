# Reconstructing a practice lesson

Open Capture Studio, import a .tourkit file and select **Analyze and reconstruct**. You can use Studio and its exported lesson offline. The model option needs a reachable endpoint during authoring.

| Mode | What it does |
| --- | --- |
| Standard | Lists recorded and simulated steps and unresolved controls. Save a report without editing the lesson. |
| Enhanced | Suggests input names, required checks, correction routes, result text, Cancel links, unique target repairs, sample file controls, switches and eligible service collections. Runs locally. |
| AI reconstruction | Lets a selected model review the suggestions and propose additional structured changes. The author chooses which changes to keep. |

1. Inspect the evidence and each proposed rule. For example, a single correction after Save could mean the field is required, the value is already taken or another condition failed. Check the specific cause.
2. Use **Screen inventory and custom rules** to select the screen, inspect its node numbers and edit a proposed change. Templates support double braces such as `{{title}}`. Step numbers start at one. Hotspots use the destination step ID.
3. Select **Validate plan**, then apply the checked changes together. Invalid node numbers, missing assignments, unsupported operations and unknown destinations are rejected. The editable lesson returns to unreviewed status. The input file stays unchanged.
4. Use **Preview** to exercise success, bad input, correction, alternate actions, Back and Reset. Remove unwanted rules under **Simulation rules** on the selected step. Review privacy before saving a new package or exporting interactive HTML.
5. **Save report** records the evidence and proposed changes at review time. Store this file privately. It can include titles, field names, authored text and paths. It is separate from the package.

The inventory uses the nearest full snapshot. Changes between snapshots, styles, frame boundaries or inaccessible content can affect what is present at playback time. Use **Interaction coverage** to inspect controls at the current checkpoint. Unmapped actions can be linked to an existing step or another recording. A static suggestion never verifies a business rule.

## Simulations

| Control or behavior | Supported practice behavior | Remaining scope |
| --- | --- | --- |
| Protected frame, canvas, WebGL, missing image | Supply an authorized PNG under **Replace a visual region**. Choose a destination and drag a rectangle. Add more hotspot rules for other regions. | A flat visual and links. Frame access restrictions remain intact. Drawing tools, continuous motion, camera movement and arbitrary hit testing need an integration. |
| Custom widget | Named toggle and finite choice controls | A substitute for a known interaction. Use the owned frontend for complete widget behavior. |
| Upload and download | Select a prewritten text sample, use its name and the variable with a `_content` suffix, then create a text report in **Practice files**. Learners can download it explicitly. | No real upload. Filenames are restricted to simple .txt names. Sample contents are part of the lesson. Reset cannot erase a downloaded file. |
| Large or virtual lists | Page through authored items and locally saved records. Update or remove keyed records on a successful transition. | Unseen rows require a data source. |
| Realtime content | A finite sequence of local messages. Trusted demos also support scripted WebSocket and event stream messages. | Timing and unseen traffic need application knowledge. |
| Calculations and state | Add, subtract, multiply or divide numeric constants or named inputs. Commit writes together on a successful step. | Floating-point arithmetic with 0–6 displayed decimals. Use only for practice. |
| Services | A matching list and create request can be converted to a simulated collection with unique record IDs. Review the seed and required fields. | Exact fixtures for the converted pair are replaced. Services run with the owned demo frontend. Standalone captured lessons omit service fixtures. |
| Unvisited screens | Add a take and link a control or hotspot. The CLI below can also probe a small form in a trusted local demo. | Unknown pages and decisions remain unresolved until demonstrated or authored. |

Back keeps practice state. Reset clears the history, values, files and record tables. Rebuilding a screen cancels its running timers. Captured scripts stay disabled. The rule format accepts data only. See [the rule schema](browser-capture/reconstruction/rules.ts) and [the proposal schema](browser-capture/reconstruction/analysis.ts).

## Optional model review

Choose Ollama chat, OpenAI chat completions or an OpenAI-compatible endpoint. Inspect **Review data sent to the model** before consenting. The endpoint must allow the editor origin and JSON requests. Prefer a local endpoint or a controlled relay with short-lived credentials. Use HTTPS for remote endpoints. HTTP is accepted only on loopback. A file-opened Studio has a null origin in many browsers. Avoid broadly enabling cross-origin access to a private server.

Studio sends instructions, control metadata and candidate changes. Derived field names, roles, paths and templates can still be sensitive. The request excludes raw DOM, event logs, field contents, fixture bodies and screenshots. The supplied key is sent as an authorization header to the chosen endpoint, cleared after the request and excluded from the export. The provider may retain requests under its own policies.

The response is a JSON object such as `{"accept":[1,2],"add":[]}`. Use `"all"` to retain every candidate. Additions must match the proposal schema. Invalid decisions receive bounded diagnostic feedback, with up to three attempts per review. The model has no browser tools or authority to run scripts. It can still suggest incorrect behavior. The exported player requires no model or key.

## Verify a small form against a trusted demo

Use only a reviewed, synthetic [local demo archive](CHROME_RECORDER.md#advanced-capture-for-a-local-demo) you control. This command executes its frontend code in a fresh offline Chromium context. An archive is executable content. Treat it as trusted code. Ordinary .tourkit recordings are inert and cannot serve as an independent reference.

With TourKit dependencies and Playwright Chromium installed, run the following command with a fresh output directory.

```sh
npm run reconstruct -- --trust-local-demo demo.json new-results
```

The explorer tries up to eight visible enabled buttons marked `data-tourkit-explore`, one hop after reset. It uses the first eligible form or the starting page. The form must have a single visible text or numeric input or textarea, a submit control and an output element or `data-tourkit-result` region. Submission must visibly change the result. Keep submitted data synthetic and resources local. The generated lesson starts at the form.

The runner probes blank input plus four nonempty values. It learns simple required checks, text substitution and linear numeric relationships from the first three cases. It replays the resulting lesson in a second offline browser context and compares the displayed outputs, including two examples excluded from rule generation. Screenshots of nonblank result elements are compared separately. Different sizes, pixel differences and unavailable comparisons are reported. Neither the whole screen nor every possible input is verified.

For optional chat-completions review set `TOURKIT_MODEL_URL`, `TOURKIT_MODEL_NAME` and, if needed, `TOURKIT_MODEL_KEY` outside the archive. Append one flag to the command.

- `--model` sends the inventory and initial suggestions for review.
- `--model-examples` additionally permits a second review after a mismatch, sending the first three synthetic inputs and displayed outputs, the learner results and candidate repair rules. Neither held-out example is included. The local rules are a fallback if the reviewed repair still fails.

The report distinguishes **Recorded** checkpoints, **Simulated** behavior, **Inferred** changes and **Unresolved** gaps. The CLI marks the listed outputs **Verified** only when all five match with at least three distinct results. Success creates evidence.json, practice.tourkit and practice.html. Failed comparisons write evidence.json alone and set a nonzero exit code. Failure to open the archive or create the output folder can stop the command before a report exists.

Run `npm run test:reconstruction` for offline browser checks, including a mock provider, a nonlinear mismatch and an unavailable resource. Run `npm test` for schema, provider and state tests. No hosted credentials are required for these tests.
