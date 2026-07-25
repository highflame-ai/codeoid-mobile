/**
 * Edit/Write tool-input → renderable diff rows.
 *
 * Mirrors the web UI's approach (web/src/components/transcript/EditDiff.tsx):
 * compute a real line diff from the tool's own `input` with jsdiff, then
 * collapse long unchanged runs to keep the card readable on a phone. The
 * daemon carries the diff summary as a `DiffPart` too, but only as a chip
 * (path + counts); the rich before/after view is reconstructed client-side
 * from `Edit`/`Write` input, exactly as the web does.
 */
import { diffLines } from "diff";

export interface EditInput {
  file_path: string;
  old_string: string;
  new_string: string;
}

export interface WriteInput {
  file_path: string;
  content: string;
}

/** Narrow an unknown tool input to the `Edit` shape, or null. */
export function asEditInput(input: unknown): EditInput | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  if (
    typeof o.file_path === "string" &&
    typeof o.old_string === "string" &&
    typeof o.new_string === "string"
  ) {
    return { file_path: o.file_path, old_string: o.old_string, new_string: o.new_string };
  }
  return null;
}

/** Narrow an unknown tool input to the `Write` shape, or null. */
export function asWriteInput(input: unknown): WriteInput | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  if (typeof o.file_path === "string" && typeof o.content === "string") {
    return { file_path: o.file_path, content: o.content };
  }
  return null;
}

export type DiffRowType = "add" | "del" | "context" | "gap";

export interface DiffRow {
  type: DiffRowType;
  /** Line text (no trailing newline); for `gap`, a "N unchanged lines" summary. */
  text: string;
  /** 1-based line number in the old file (context + del rows). */
  oldLine?: number;
  /** 1-based line number in the new file (context + add rows). */
  newLine?: number;
}

function splitLines(value: string): string[] {
  const lines = value.split("\n");
  // A value ending in "\n" yields a trailing "" — drop it so we don't render a
  // phantom blank line per hunk.
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function gapLabel(n: number): string {
  return `⋯ ${n} unchanged line${n === 1 ? "" : "s"}`;
}

/**
 * Collapse runs of unchanged lines to a single `gap` row, keeping `context`
 * lines on each side of every change (the ±2 convention the web uses).
 */
function collapseContext(rows: DiffRow[], context: number): DiffRow[] {
  const keep = new Array<boolean>(rows.length).fill(false);
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].type !== "context") {
      const lo = Math.max(0, i - context);
      const hi = Math.min(rows.length - 1, i + context);
      for (let j = lo; j <= hi; j++) keep[j] = true;
    }
  }
  const out: DiffRow[] = [];
  let hidden = 0;
  for (let i = 0; i < rows.length; i++) {
    if (keep[i]) {
      if (hidden > 0) {
        out.push({ type: "gap", text: gapLabel(hidden) });
        hidden = 0;
      }
      out.push(rows[i]);
    } else {
      hidden++;
    }
  }
  if (hidden > 0) out.push({ type: "gap", text: gapLabel(hidden) });
  return out;
}

/** Two-sided line diff for an `Edit`, collapsed to ±`context` lines. */
export function computeEditRows(oldStr: string, newStr: string, context = 2): DiffRow[] {
  const rows: DiffRow[] = [];
  let oldNo = 1;
  let newNo = 1;
  for (const part of diffLines(oldStr, newStr)) {
    const kind: DiffRowType = part.added ? "add" : part.removed ? "del" : "context";
    for (const text of splitLines(part.value)) {
      if (kind === "add") rows.push({ type: "add", text, newLine: newNo++ });
      else if (kind === "del") rows.push({ type: "del", text, oldLine: oldNo++ });
      else rows.push({ type: "context", text, oldLine: oldNo++, newLine: newNo++ });
    }
  }
  return collapseContext(rows, context);
}

/** Single-sided "added" view for a `Write`, capped at `maxLines`. */
export function computeWriteRows(content: string, maxLines = 400): DiffRow[] {
  const lines = splitLines(content);
  const shown = lines.slice(0, maxLines);
  const rows: DiffRow[] = shown.map((text, i) => ({ type: "add", text, newLine: i + 1 }));
  if (lines.length > maxLines) rows.push({ type: "gap", text: gapLabel(lines.length - maxLines) });
  return rows;
}
