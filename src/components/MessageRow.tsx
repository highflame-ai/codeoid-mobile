/**
 * Transcript row dispatcher. Maps a SessionMessage's role to a renderer:
 *   - user            → plain text (accent)
 *   - assistant       → streaming markdown
 *   - thinking        → dimmed markdown, labelled
 *   - tool_call       → ToolCard (state machine + Edit/Write diff)
 *   - tool_result     → dimmed monospace (output usually shown on the card)
 *   - system / info   → status line
 *
 * Rich `parts[]` rendering (code/table/tree/image/… beyond plain text) is a
 * follow-up; assistant text renders from the authoritative `content` string,
 * matching the web UI, which reserves `parts` for genuinely rich content.
 */
import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { identityLabel } from "@codeoid/core";
import type { SessionMessage } from "@codeoid/protocol";

import type { Connection } from "@/lib/connection";
import { useMessageVersion } from "@/lib/hooks";
import { palette } from "@/lib/theme";
import { MarkdownText } from "./MarkdownText";
import { ToolCard } from "./ToolCard";

const MONO = Platform.OS === "ios" ? "Menlo" : "monospace";

function Body({ msg }: { msg: SessionMessage }) {
  switch (msg.role) {
    case "tool_call":
      return <ToolCard message={msg} />;
    case "assistant":
      return msg.content ? <MarkdownText text={msg.content} /> : null;
    case "thinking":
      return (
        <View style={styles.thinking}>
          {msg.content ? <MarkdownText text={msg.content} /> : null}
        </View>
      );
    case "user":
      return <Text style={styles.userText}>{msg.content}</Text>;
    case "tool_result":
      return msg.content ? <Text style={styles.toolResult}>{msg.content}</Text> : null;
    case "system":
      return <Text style={styles.system}>{msg.content}</Text>;
    case "info":
    default:
      return msg.content ? <Text style={styles.info}>{msg.content}</Text> : null;
  }
}

function roleLabel(msg: SessionMessage): string {
  return msg.role === "thinking" ? "thinking" : msg.role;
}

export const MessageRow = React.memo(function MessageRow({
  conn,
  msg,
}: {
  conn: Connection;
  msg: SessionMessage;
}) {
  // Re-render this row when its own message mutates in place (streaming append,
  // tool-state transition) — the memo skips list churn, this subscription
  // drives the live updates.
  useMessageVersion(conn, msg.messageId);
  const who = identityLabel(msg.identity);
  return (
    <View style={styles.row}>
      <Text style={styles.meta}>
        {who} · {roleLabel(msg)}
      </Text>
      <Body msg={msg} />
    </View>
  );
});

const styles = StyleSheet.create({
  row: { gap: 4 },
  meta: { fontSize: 12, color: palette.textDim },
  userText: { fontSize: 15, lineHeight: 21, color: palette.accent },
  thinking: { opacity: 0.7 },
  toolResult: { fontFamily: MONO, fontSize: 12, lineHeight: 17, color: palette.textDim },
  system: { fontSize: 13, lineHeight: 19, color: palette.amber },
  info: { fontSize: 13, lineHeight: 19, color: palette.textDim, fontStyle: "italic" },
});
