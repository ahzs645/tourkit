import type { Document } from "../model";
export function writeHtml(source: Document, options?: { responsive?: boolean; offline?: boolean }): string;
export function writeHtmlFragments(source: Document, options?: { responsive?: boolean }): { css: string; bodies: string[] };
