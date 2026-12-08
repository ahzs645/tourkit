import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

export async function verifyTutorialVendor(directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")) {
  const vendor = path.join(directory, "vendor/json-url");
  const manifest = JSON.parse(await readFile(path.join(vendor, "provenance.json"), "utf8"));
  // These checks need only the extracted kit. Do not import the maintainer
  // builder or resolve any upstream codec dependencies during normal builds.
  const identities = [
    ["vendor/json-url/web-share.js", manifest.sha256],
    ["vendor/json-url/LICENSE", manifest.notices?.LICENSE],
    ["vendor/json-url/THIRD_PARTY_NOTICES.txt", manifest.notices?.["THIRD_PARTY_NOTICES.txt"]],
    ["tooling/share-codec.lock.json", manifest.lockSha256],
    ["tooling/build-share-codec.mjs", manifest.builderSha256],
  ];
  for (const [name, expected] of identities) {
    if (typeof expected !== "string" || !/^[a-f0-9]{64}$/.test(expected)) throw new Error(`Missing pinned share-codec provenance hash: ${name}`);
    const bytes = await readFile(path.join(directory, name));
    if (!bytes.toString("utf8").trim()) throw new Error(`Empty pinned share-codec file: ${name}`);
    const checksum = createHash("sha256").update(bytes).digest("hex");
    if (checksum !== expected) throw new Error(`The pinned share-codec file changed without matching provenance: ${name}`);
  }
  return manifest;
}

export async function verifyDocumentKit(directory) {
  const documentKit = path.join(directory, "vendor/document-kit");
  const documents = JSON.parse(await readFile(path.join(documentKit, "provenance.json"), "utf8"));
  for (const [file, expected] of Object.entries(documents.files)) {
    const hash = createHash("sha256").update(await readFile(path.join(documentKit, file))).digest("hex");
    if (hash !== expected) throw new Error(`The pinned Document Kit file changed without matching provenance: ${file}`);
  }
}

export async function writeDocumentKitNotices(directory, output) {
  const vendor = path.join(directory, "vendor/document-kit");
  const notices = await Promise.all(["LICENSE", "NOTICE-REAMKIT.md", "fonts/LICENSE-OFL-Roboto.txt", "LICENSE-OFL-Noto-Sans-Symbols.txt"]
    .map(file => readFile(path.join(vendor, file), "utf8")));
  await writeFile(path.join(output, "document-kit-notices.txt"), notices.join("\n\n"));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const value = await verifyTutorialVendor();
  console.log(`Pinned share codec verified: ${value.version} at ${value.revision}.`);
}
