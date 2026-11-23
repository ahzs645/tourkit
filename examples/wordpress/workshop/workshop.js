import { runQuery } from "./query";

const byId = id => document.getElementById(id);
function showTab() {
  const tabs = ["library", "builder", "queries", "video"];
  const tab = tabs.includes(location.hash.slice(1)) ? location.hash.slice(1) : "library";
  for (const id of tabs) {
    byId(id).hidden = id !== tab;
    const link = document.querySelector('nav [href="#' + id + '"]');
    if (id === tab) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("hashchange", showTab);
showTab();
const fields = ["title", "wordpress", "php", "plugin", "pluginVersion", "startPath"];
const custom = { title: "", wordpress: "6.8.3", php: "8.3", plugin: "", pluginVersion: "", startPath: "/wp-admin/", steps: [
  { title: "Open the plugin", instruction: "Choose the plugin from the admin menu.", click: "#toplevel_page_my-plugin > a" },
  { title: "Review settings", instruction: "Review the plugin settings.", visible: ".wrap h1", contains: "Settings" }
]};
function loadRecipe() {
  const preset = byId("preset").value;
  try {
    const recipe = preset === "custom" ? custom : JSON.parse(byId("presets").textContent)[preset];
    for (const id of fields) byId(id).value = recipe[id];
    byId("steps").value = JSON.stringify(recipe.steps, null, 2);
    byId("siteOptions").value = JSON.stringify(recipe.siteOptions || {}, null, 2);
    byId("status").textContent = "";
  } catch (error) { byId("status").textContent = error.message; }
}
byId("preset").addEventListener("change", loadRecipe);
loadRecipe();
byId("recipe").addEventListener("submit", event => {
  event.preventDefault();
  try {
    const recipe = Object.fromEntries(fields.map(id => [id, byId(id).value.trim()]));
    recipe.steps = JSON.parse(byId("steps").value);
    if (!Array.isArray(recipe.steps) || !recipe.steps.length || recipe.steps.some(s => !s.title || !s.instruction || Boolean(s.click) === Boolean(s.visible)) || !recipe.steps.at(-1).visible)
      throw Error("Give each step a title, instruction and one selector. End with a visible result.");
    if (!recipe.startPath.startsWith("/") || recipe.startPath.startsWith("//")) throw Error("Enter a path starting with a single slash.");
    const options = JSON.parse(byId("siteOptions").value || "{}");
    if (!options || typeof options !== "object" || Array.isArray(options)) throw Error("Initial options must be a JSON object.");
    if (Object.keys(options).length) recipe.siteOptions = options;
    const url = URL.createObjectURL(new Blob([JSON.stringify(recipe, null, 2) + "\n"], {type:"application/json"}));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "recipe.json"; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    byId("status").textContent = "Recipe downloaded. Compile it with your plugin ZIP using the command below.";
  } catch (error) { byId("status").textContent = error.message; }
});


async function showQuery() {
  const response = await runQuery(byId("request-path").value);
  const total = response.headers.get("X-WP-Total");
  const headers = total === null ? "" : "\nX-WP-Total: " + total + "\nX-WP-TotalPages: " + response.headers.get("X-WP-TotalPages");
  byId("response").textContent = "HTTP " + response.status + headers + "\n\n" + JSON.stringify(await response.json(), null, 2);
}
byId("query-form").addEventListener("submit", event => { event.preventDefault(); void showQuery(); });
byId("members-query").addEventListener("click", () => {
  byId("request-path").value = "/wp-json/wp/v2/rtm_team_member?search=mira";
  void showQuery();
});
void showQuery();

function showVideoCommand() {
  const mode = byId("voice").value;
  const args = { auto: " --auto-voice", recorded: " --audio-dir narration", silent: "" };
  const instructions = {
    auto: "Edit each instruction in Studio to change what the voice says.",
    recorded: "Place a WAV file for each included step in the narration folder. Name them 1.wav, 2.wav and so on in playback order.",
    silent: "The reading time for each step follows its instruction length."
  };
  byId("voice-note").textContent = instructions[mode];
  byId("voice-command").textContent = "npm run export:video -- lesson.tourkit tutorial.mp4" + args[mode];
}
byId("voice").addEventListener("change", showVideoCommand);
showVideoCommand();
