/**
 * Docked approve/deny bar for the pending tool call, mirroring the web UI's
 * ApprovalBar semantics (web/src/components/transcript/ApprovalBar.tsx):
 *
 *   - One approval at a time (the oldest pending in the current turn, resolved
 *     by the shared `findPendingApproval` kernel via `usePendingApproval`).
 *   - Deny is `session.approve` with `approved: false` — there is no separate
 *     deny verb.
 *   - v1 is BINARY approve/deny only. Input-editing (`updatedInput`) is
 *     deferred: the daemon doesn't broadcast a tool's `patchableKeys` to
 *     clients, and codex ignores `updatedInput` entirely, so a generic
 *     edit-then-approve affordance can't be honored uniformly yet.
 *   - Provider-agnostic for free: claude / codex / pi / acp all normalize to
 *     this one wire contract in the daemon; the bar never branches on provider.
 *
 * In-flight handling: once a decision is sent the buttons STAY disabled — the
 * bar dismisses only when the daemon's tool-state delta lands (the tool leaves
 * `waiting_confirmation`, so `usePendingApproval` returns null and this
 * unmounts). Re-enabling early would let a stale second decision fire. The
 * outer keys the inner by `approvalId`, so each new approval starts with fresh
 * busy/error state without manual resets.
 */
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { asEditInput, asWriteInput } from "@/lib/diff";
import { usePendingApproval, type PendingApproval } from "@/lib/hooks";
import { palette } from "@/lib/theme";
import type { Connection } from "@/lib/connection";

export function ApprovalBar({ conn, sessionId }: { conn: Connection; sessionId: string }) {
  const pending = usePendingApproval(conn, sessionId);
  if (!pending) return null;
  return (
    <ApprovalBarInner
      key={pending.state.approvalId}
      conn={conn}
      sessionId={sessionId}
      pending={pending}
    />
  );
}

function targetPath(input: unknown): string | null {
  return asEditInput(input)?.file_path ?? asWriteInput(input)?.file_path ?? null;
}

function ApprovalBarInner({
  conn,
  sessionId,
  pending,
}: {
  conn: Connection;
  sessionId: string;
  pending: PendingApproval;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Captured once at mount (keyed by approvalId) so a decision always targets
  // the approval this bar was rendered for, even if a delta races in.
  const { approvalId } = pending.state;

  const decide = useCallback(
    async (approved: boolean) => {
      if (busy) return;
      setBusy(true);
      setError(null);
      try {
        await conn.client.request({
          type: "session.approve",
          id: conn.client.nextId(),
          sessionId,
          approvalId,
          approved,
        });
        // Stay disabled — the bar unmounts when the tool-state delta arrives.
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setBusy(false);
      }
    },
    [busy, conn, sessionId, approvalId],
  );

  const path = targetPath(pending.tool.input ?? pending.state.input);

  return (
    <View style={styles.container}>
      <View style={styles.info}>
        <Text style={styles.title}>Approval needed</Text>
        <Text style={styles.tool} numberOfLines={1}>
          {pending.tool.name}
          {path ? ` · ${path}` : ""}
        </Text>
        <Text style={styles.desc} numberOfLines={3}>
          {pending.state.description}
        </Text>
        {error ? <Text style={styles.error}>approve failed: {error}</Text> : null}
      </View>
      <View style={styles.actions}>
        <Pressable
          style={[styles.button, styles.deny, busy && styles.disabled]}
          disabled={busy}
          onPress={() => decide(false)}
          accessibilityRole="button"
          accessibilityLabel="Deny tool call"
        >
          <Text style={styles.denyLabel}>Deny</Text>
        </Pressable>
        <Pressable
          style={[styles.button, styles.approve, busy && styles.disabled]}
          disabled={busy}
          onPress={() => decide(true)}
          accessibilityRole="button"
          accessibilityLabel="Approve tool call"
        >
          {busy ? (
            <ActivityIndicator size="small" color={palette.bg} />
          ) : (
            <Text style={styles.approveLabel}>Approve</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderTopWidth: 1,
    borderTopColor: palette.accent,
    backgroundColor: palette.surface,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  info: { gap: 3 },
  title: { color: palette.accent, fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  tool: { color: palette.text, fontSize: 14, fontWeight: "600" },
  desc: { color: palette.textDim, fontSize: 13, lineHeight: 18 },
  error: { color: palette.red, fontSize: 12, paddingTop: 2 },
  actions: { flexDirection: "row", gap: 10 },
  button: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  deny: { borderWidth: 1, borderColor: palette.red },
  denyLabel: { color: palette.red, fontSize: 15, fontWeight: "600" },
  approve: { backgroundColor: palette.green },
  approveLabel: { color: palette.bg, fontSize: 15, fontWeight: "700" },
  disabled: { opacity: 0.5 },
});
