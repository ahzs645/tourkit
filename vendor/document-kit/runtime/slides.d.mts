import type { Document } from "../model";
export function writeSlides(source: Document, options?: { creator?: string; introLabel?: string }): Promise<Uint8Array<ArrayBuffer>>;
