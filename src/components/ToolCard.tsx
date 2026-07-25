/**
 * A tool_call message rendered across its lifecycle phases, mirroring the web
 * UI's ToolBlock (web/src/components/transcript/MessageRow.tsx):
 *
 *   - Edit / Write tools render a persistent before/after DIFF across every
 *     phase, derived from `tool.input` (which survives phase transitions) with
 *     a fallback to the waiting-confirmation input.
 *   - Every other tool renders a phase-specific body: the confirmation
 *     description, running progress/elapsed, completed output, or the
 *     cancellation reason.
 *
 * The pending-approval ACTION lives in the docked ApprovalBar, not here — this
 * card is the read-only record of what the tool is/was doing.
 */
import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import type { SessionMessage, ToolState } from "@codeoid/protocol";

import { asEditInput, asWriteInput, computeEditRows, computeWriteRows } from "@/lib/diff";
import { palette } from "@/lib/theme";
import { DiffView } from "./DiffView";

const MONO = Platform.OS === "ios" ? "Menlo" : "monospace";
const MAX_OUTPUT = 4000;

function phaseColor(phase: ToolState["phase"]): string {
  switch (phase) {
    case "completed":
      return palette.green;
    case "executing":
    case "streaming":
      return palette.amber;
    case "waiting_confirmation":
      return palette.accent;
    case "cancelled":
      return palette.red;
    default:
      return palette.textDim;
  }
}

function phaseLabel(state: ToolState): string {
  switch (state.phase) {
    case "completed":
      return state.success ? "done" : "failed";
    case "waiting_confirmation":
      return "awaiting approval";
    default:
      return state.phase.replace(/_/g, " ");
  }
}

function formatDuration(ms?: number): string | null {
  if (ms == null) return null;
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n… (${text.length - max} more chars)` : text;
}

function ToolBody({ state }: { state: ToolState }) {
  switch (state.phase) {
    case "waiting_confirmation":
      return <Text style={styles.desc}>{state.description}</Text>;
    case "executing": {
      const elapsed = formatDuration(state.elapsedMs);
      const text = [state.progress, elapsed ? `(${elapsed})` : null].filter(Boolean).join(" ");
      return text ? <Text style={styles.dim}>{text}</Text> : null;
    }
    case "completed":
      return state.output ? (
        <Text style={styles.output}>{truncate(state.output, MAX_OUTPUT)}</Text>
      ) : null;
    case "cancelled":
      return (
        <Text style={styles.dim}>
          {state.reason}
          {state.message ? ` — ${state.message}` : ""}
        </Text>
      );
    default:
      return null;
  }
}

export const ToolCard = React.memo(function ToolCard({ message }: { message: SessionMessage }) {
  const tool = message.tool;
  if (!tool) return null;
  const { state } = tool;
  const input = tool.input ?? (state.phase === "waiting_confirmation" ? state.input : undefined);
  const edit = asEditInput(input);
  const write = edit ? null : asWriteInput(input);
  const failed = state.phase === "completed" && !state.success;

  return (
    <View style={[styles.card, failed && styles.cardFailed]}>
      <View style={styles.header}>
        <Text style={styles.name}>{tool.name}</Text>
        <Text style={[styles.badge, { color: phaseColor(state.phase) }]}>{phaseLabel(state)}</Text>
      </View>

      {edit ? (
        <>
          <Text style={styles.path}>{edit.file_path}</Text>
          <DiffView rows={computeEditRows(edit.old_string, edit.new_string)} />
        </>
      ) : write ? (
        <>
          <Text style={styles.path}>{write.file_path}</Text>
          <DiffView rows={computeWriteRows(write.content)} />
        </>
      ) : (
        <ToolBody state={state} />
      )}

      {failed ? <Text style={styles.failed}>edit failed</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    borderRadius: 10,
    backgroundColor: palette.surface,
    padding: 10,
    gap: 8,
  },
  cardFailed: { borderColor: palette.red },
  header: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, color: palette.text, fontFamily: MONO, fontSize: 13, fontWeight: "600" },
  badge: { fontSize: 11, fontWeight: "600", textTransform: "lowercase" },
  path: { color: palette.textDim, fontFamily: MONO, fontSize: 12 },
  desc: { color: palette.text, fontSize: 14, lineHeight: 20 },
  dim: { color: palette.textDim, fontSize: 13, lineHeight: 18 },
  output: {
    color: palette.textDim,
    fontFamily: MONO,
    fontSize: 12,
    lineHeight: 17,
  },
  failed: { color: palette.red, fontSize: 12, fontWeight: "600" },
});
