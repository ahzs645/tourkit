import type { Document } from "../model";
export function writeDocx(source: Document, options?: { creator?: string }): Promise<Uint8Array<ArrayBuffer>>;
