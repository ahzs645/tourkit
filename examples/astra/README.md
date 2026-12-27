# Teach the decision behind a click

This example adds an optional GPT-6.3 Astra authoring step to Tourkit's synthetic project workspace. It uses the Studio project actions, TutorialRecorder and the core state checker. It covers a specific decision about priority for two customer agreement types. The existing extension and general-purpose Studio do not send recordings to a model.

## Run offline

Run `npm ci` from the repository root. Use `npm run build:astra` and open `.tmp-tourkit-astra/index.html`, or run `npm run astra` with no API key and visit [the local app](http://127.0.0.1:4178/). The static site build also includes `site/astra/index.html`.

* Play the sample or select **Try a new customer**. Attempt to save Medium, review the evidence, save High and answer Medium for the standard agreement.
* Choose **Record lesson**. Use synthetic details only. Select notes or microphone, start recording, enter a project name, explicitly pick a priority, then **Save and stop**. Explain both the usual priority and the enterprise exception. Takes stop after two minutes. If microphone access is unavailable, use notes.
* In the offline template, provide the usual priority yourself. For microphone recordings, type a short quote from the take. Check the two priorities and read the proposed coaching before approving. This mode uses fixed scenarios and trainer-confirmed values. The sample is hand-authored.
* **Export** creates a separate interactive learner HTML file. Its contents include the project name, timings, approved quote, rules, scenarios and coaching. It excludes the raw screenshot and audio. The recipient can inspect all answers, so this is for practice only. Recordings stay in memory until the page closes, the take is replaced or discarded.

## Optional Astra authoring

Only the local server can call the Responses API. With a server-side `OPENAI_API_KEY` set, restart `npm run astra`. Never add credentials to the client, an exported file or a commit. The server binds to 127.0.0.1 and checks the request origin. It is a single-user development service. Do not host that server publicly.

On the review screen, **Generate with Astra** sends one JPEG of the project form, the final name and priority edits with millisecond timing, the save event, and either the trainer's notes or a microphone clip. It can incur API charges. The request uses `gpt-6.3-astra` and `store: false`. See [audio understanding](https://developers.openai.com/api/docs/guides/audio-understanding) and [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs). No browser video or full desktop is sent.

The static app also offers a manual handoff under **Use GPT-6.3 Astra manually**. Its ZIP contains the raw screenshot, a prompt with the timed edits and any notes, and audio when present. Unzip it and inspect the contents before giving those files to a model. Paste the resulting JSON into the review screen. This action is labelled as an import because the app cannot verify which model produced it.

The model proposes evidence, priorities, an objective, fictional customers and feedback. The host checks the response shape, distinct customer names, a distinct default, the saved priority, and whether the excerpt occurs in supplied notes. A trainer must verify meaning and audio accuracy. The app does not execute model-supplied actions. It grades the proposed save against a new project in the expected state and leaves a failed draft open. Coaching is generated once and selected locally on each attempt.

To check a live integration, teach a different policy using only synthetic data. For example, say “Our standard priority is Low. For an enterprise agreement use High.” Save High, verify the new quote and both priorities, then confirm the standard question accepts Low. Repeat without explaining a default and verify the model declines to infer it. Never publish real customer records or identifiable workplace recordings.

## Verify

`npm run check`, `npm test`, `npm run test:astra` and `npm run build:site` exercise type checks, policy validation, playback, offline export, the synthetic microphone, and site integration. The browser suite needs Playwright Chromium and injects a test response. It makes no live OpenAI call. Set `TOURKIT_ASTRA_EVIDENCE` to a local path to save the test screens.
