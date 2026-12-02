import { execFile } from "node:child_process";
import { promisify } from "node:util";

const stableVersion = /^(?:[1-9]\d*)\.(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*))?$/;
const versionCheck = "https://api.wordpress.org/core/version-check/1.7/";
const run = promisify(execFile);

async function fetchVersionOffers(url) {
  const { stdout } = await run("curl", ["--fail", "--silent", "--show-error", "--max-time", "15", url]);
  return JSON.parse(stdout);
}

export async function resolveWordPressVersion(requested, fetchVersion = fetchVersionOffers) {
  if (typeof requested === "string" && stableVersion.test(requested)) {
    // WordPress names its initial release in each series x.y, including in wp-includes/version.php.
    return requested.replace(/^(\d+\.\d+)\.0$/, "$1");
  }
  if (requested !== "latest") throw new Error("Choose a WordPress release such as 6.0, 7.0 or 7.0.3, or use latest.");

  try {
    const { offers } = await fetchVersion(versionCheck);
    const release = offers?.find(offer => offer.response === "upgrade" && offer.locale === "en_US")?.version;
    if (typeof release !== "string" || !stableVersion.test(release)) throw new Error("WordPress.org did not report a stable release.");
    return release.replace(/^(\d+\.\d+)\.0$/, "$1");
  } catch (error) {
    throw new Error(`Could not resolve WordPress latest. Try again or specify an exact release. ${error.message}`, { cause: error });
  }
}
