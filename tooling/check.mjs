import path from "node:path";
import { fileURLToPath } from "node:url";
import { tourkitBoundaryIssues } from "./boundaries.mjs";
import { verifyDocumentKit, verifyTutorialVendor } from "./verify-vendor.mjs";
const directory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const issues = await tourkitBoundaryIssues(directory);
try { await verifyTutorialVendor(directory); } catch (error) { issues.push(error.message); }
try { await verifyDocumentKit(directory); } catch (error) { issues.push(error.message); }
if (issues.length) { console.error("Tourkit boundary check failed:\n" + issues.map((issue) => `- ${issue}`).join("\n")); process.exitCode = 1; }
else console.log("TourKit boundaries and vendored dependencies verified.");
