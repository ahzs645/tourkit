# WordPress plugin tutorials with Tourkit

Choose a WordPress release, an installable plugin ZIP and one task. A JSON recipe identifies the plugin entry file and version, the starting admin screen, and the real controls a learner should use. Each build runs that workflow on a disposable [WordPress Playground CLI](https://wordpress.github.io/wordpress-playground/developers/local-development/wp-playground-cli/) site. Tourkit saves the rendered screens, targets and instructions. [Tooling function catalog](FUNCTION-CATALOG.md) · [Admin integration risk assessment](ADMIN-INTEGRATION.md)

## What the two builds established

| Plugin and version | WordPress | Workflow | Observed result |
| --- | --- | --- | --- |
| Research Team Manager 1.4.0 | 6.8.3 | Open Team Settings and switch a single-team site into multiple-team mode | The settings screen reports one team and the menu changes to Research Labs. |
| Campus Manager 2.4.0 | 6.7.2 | Open Settings & Integrations from Events | The connection checks display the import endpoint. |

Both captures used PHP 8.3.36. An early Playground run requested WordPress 6.8.3 and booted 7.1.5. The compiler now unpacks the exact release archive, reads the running versions after plugin activation and checks them against the recipe before recording. The build manifests let maintainers identify both input archives by SHA-256. [Research Team build](captures/research-team.build.json) · [Campus Manager build](captures/campus-manager.build.json)

The Research Team example needs an explicit starting state. Version 1.4.0 defaults to multiple teams, so its recipe sets the initial mode to single and gives the site a sample name. The final step waits for the visible team count. This catches a failed state change even when the settings page loads successfully. [Research Team recipe](research-team.json)

## Build the example

From the Tourkit checkout, use Node 22.18+ with npm, curl and unzip. Install the Tourkit dependencies and Chromium once.

```sh
npm ci
npx playwright install chromium
```

If the Research Team Manager 1.4.0 checkout is next to Tourkit, create a distributable ZIP from its committed files. A plugin with compiled assets needs those assets in its ZIP.

```sh
git -C ../research-team-plugin archive --format=zip --prefix=research-team-manager/ --output=/tmp/research-team-manager.zip HEAD
npm exec --yes --package=@wp-playground/cli@3.1.66 -- node tooling/compile-wordpress.mjs examples/wordpress/research-team.json /tmp/research-team-manager.zip output/research-team-6.8.3
```

For Campus Manager, use the same command with `campus-manager.json`, its release ZIP (root folder `campusmanager/`) and a new output directory. An existing output directory is preserved. If the Playground CLI is already on PATH, use `node tooling/compile-wordpress.mjs RECIPE.json PLUGIN.zip OUTPUT`.

## Select a WordPress release

Set `wordpress` in the recipe or pass `--wordpress` to run the same steps against a different release. `6.0` and `7.0` select the original releases. Use an exact patch version for a reproducible build. `latest` resolves the current stable release from WordPress.org at build time. The compiler downloads that exact archive and checks the running version before recording. Check your plugin’s minimum WordPress and PHP versions before choosing a target.

From a plugin repository that keeps TourKit at `vendor/tourkit`, initialize and install it once, then run the compiler with paths relative to the plugin root.

```sh
git submodule update --init vendor/tourkit
npm --prefix vendor/tourkit ci
npm --prefix vendor/tourkit exec -- playwright install chromium
npm exec --yes --package=@wp-playground/cli@3.1.66 -- node vendor/tourkit/tooling/compile-wordpress.mjs RECIPE.json PLUGIN.zip output/tutorial-latest --wordpress latest
```

Use a separate output directory per version. On a network without access to WordPress.org, pass an exact release and set `TOURKIT_WP_CORE_ZIP` to its cached archive. `latest` still needs the version service.

## Use the result

Open `index.html` directly or serve the output directory on any static host. Learners can click the captured controls, watch the demonstration, go back and reset. For editing, open `studio/index.html` to load the lesson automatically, or open `lesson.tourkit` in Capture Studio. Studio can edit instructions, reorder steps, repair targets and export a revised Interactive HTML. The exported HTML embeds the player and its data.

`recipe.json` preserves the authored workflow. `build.json` records the requested WordPress selector, the installed WordPress and PHP versions, the archive hashes, active plugins, time and step count. Core, PHP and plugin version mismatches fail the build.

## Export reading guides with Document Kit

Build the [Document Kit repository](https://github.com/ahzs645/document-kit) in a separate checkout. Set `TOURKIT_DOCUMENT_KIT` during the TourKit build to add print-styled HTML, editable Word, and tagged PDF to Capture Studio’s **More export options** menu. The guides follow the published step order and include attached screenshots with their alt text and captions. Add a screenshot in Studio when the guide needs a picture of the admin screen.

```sh
git clone https://github.com/ahzs645/document-kit.git ../document-kit
git -C ../document-kit switch --detach 950da71fdd51cd505f7be0bbc2e44708d43356fd
npm --prefix ../document-kit ci
npm --prefix ../document-kit run build
TOURKIT_DOCUMENT_KIT=../document-kit npm run build:wordpress
```

Open a lesson's `studio/index.html`. You can use the same environment variable for `npm run build:capture-studio` or for the WordPress capture compiler. `TOURKIT_DOCUMENT_KIT` is relative to the working directory and can also be an absolute path. The built Studio includes the document writers and fonts, so authors can export offline. **Interactive HTML** is the executable practice lesson. **Save package** keeps a copy for later editing. **Markdown guide** exports the written steps.

With Document Kit built and Chromium installed, run `TOURKIT_DOCUMENT_KIT=../document-kit npm run test:wordpress` to exercise both the practice workshop and the guide downloads.

## Describe another workflow

1. Obtain a plugin release ZIP from WordPress.org, its vendor or a local release build. Set `plugin` to its installed path under `wp-content/plugins`, including the main PHP file. Set `pluginVersion` to its plugin header version.
2. Set `wordpress` and `php` to the versions to exercise. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to use an existing Chromium executable.
3. Pick the admin `startPath`. Optional `siteOptions` sets initial WordPress options in the disposable database. Use sample data and a plugin you trust. The build executes plugin PHP and records visible interface text.
4. Write ordered steps with `title`, `instruction` and either `click` (a unique CSS selector) or `visible` (a visible checkpoint). Add `contains` to wait for specific result text. End with a visible result that demonstrates success. Scope selectors to the plugin panel or admin menu when labels repeat.
5. Compile a separate output for each version. Open Practice and click each target. If the plugin changes a selector or the result text, update the recipe and rebuild.

The compiler covers top-level DOM click workflows. Use the existing [Chrome recorder](../../CHROME_RECORDER.md) for freeform input and richer interactions on a running top-level WordPress site. Workflows needing another plugin, a service, a license or a specialized PHP extension need a compatible authoring environment and demo fixtures. Learners can explore the states you captured. The query demo exercises local fixture records. Open-ended administration, plugin PHP queries and live integrations use the Playground site.

## Build the workshop from the repo

Run `npm run build:wordpress` and open `output/wordpress-workshop/index.html`. The regular `npm run build:site` command also includes the workshop at `site/wordpress/`. Both builds use the saved demonstration snapshots under `examples/wordpress/captures`. Maintain each plugin’s lesson in the plugin repository. To refresh a workshop sample, copy in its reviewed recipe, `.tourkit` and build manifest, then rebuild the workshop.

The plugin icons are in the left admin menu. The two sample WordPress versions draw them with Dashicons via CSS pseudo-elements. Research Team Manager specifies `dashicons-groups`, and Campus Manager specifies `dashicons-calendar-alt` for Events. The original captures saved the CSS character codes but discarded the embedded font because WordPress labeled it `application/x-font-woff;charset=utf-8`. The recorder now converts that label to `font/woff` for replay and still applies privacy exclusions to the original resource. New captures made with the updated Chrome recorder use the same handling. The workshop browser check loads each plugin’s actual icon font with network access disabled. [WordPress Dashicons](https://developer.wordpress.org/resource/dashicons/)

## Run a query

Open **Query demo** and try `/wp-json/wp/v2/events?search=field&per_page=1&page=2`. The example uses Tourkit’s in-memory service simulator with synthetic campus events and team members. It supports two GET collection routes, search and pagination. Its JSON shows IDs and rendered titles. Requests and records stay in the browser. For new lesson-specific datasets, edit `workshop/query.ts`.

For full PHP and `WP_Query` behavior, run the plugin in WordPress Playground with the SQLite integration. A Playground Blueprint can seed sample posts, users or settings before capture. Other projects with related implementations include the [Playground Blueprint examples](https://developer.wordpress.org/playground/blueprints/examples/), [WordPress SQLite Database Integration](https://wordpress.org/plugins/sqlite-database-integration/) and [Mock Service Worker](https://mswjs.io/docs/).

## Export a video

After editing a lesson in Studio, choose **Save package**. The checkout’s video renderer accepts that package and produces an H.264 MP4. Each included step becomes a still view of the actual player with its instruction and target highlight. The **Video export** tab shows the command for each narration option.

```sh
npm run export:video -- lesson.tourkit silent.mp4
npm run export:video -- lesson.tourkit spoken.mp4 --auto-voice
npm run export:video -- lesson.tourkit recorded.mp4 --audio-dir narration
```

Install Chromium with `npx playwright install chromium` and put FFmpeg (libx264 and AAC) and ffprobe on PATH. Automatic English narration also needs FFmpeg built with the Flite filter. For a human voice, record one WAV per included step and save the files in playback order as `narration/1.wav`, `narration/2.wav`, and so on. Each slide follows its own clip’s length with a half-second pause. Recording takes place in your preferred audio recorder. Audio and lesson data stay on your machine.

Clipchamp supports recorded, imported and synthesized narration. Playwright also supports continuous browser video for workflows that need motion during the action. [Clipchamp voice-over](https://support.microsoft.com/en-us/clipchamp/how-to-add-voiceovers-to-videos) · [Playwright video](https://playwright.dev/docs/videos) · [FFmpeg Flite](https://ffmpeg.org/ffmpeg-filters.html#flite)

## Verify and publish a workshop

Run these from the Tourkit checkout after installing dependencies and Chromium.

```sh
npm run check
npm test
npm run test:wordpress
npm run build:site
```

The browser regression test runs queries against both fixture collections, checks a missing route, and asks Chromium to load each plugin’s actual menu glyph in the replay iframe with networking disabled. For changed recipes, also practice every step offline, finish, reset, run Watch and reopen the package in Studio to edit and save it. These checks passed for both sample lessons. [Browser regression test](../../tooling/wordpress-workshop.test.mjs)

For video, check that the last instruction stays visible through the end of its narration. Instruction length can change the height of the rendered player. The exporter fits each step onto the same canvas before encoding. The included English sample has a 1280 × 960 H.264 video track and an AAC audio track, both 14.64 seconds long. The silent export and the numbered-WAV import were also exercised. [Narrated example](workshop/research-team.mp4)

The repository’s Pages workflow builds the static site on a push to `main`. The workshop is under `wordpress/` in that build. A separate private hosting trial saved the workshop but repeatedly failed while provisioning the host’s sign-in client. The extracted workshop, editor and interactive HTML worked locally, so authors could verify their lessons while private hosting was unavailable. [Pages workflow](../../.github/workflows/pages.yml)
