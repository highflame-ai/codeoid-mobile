/**
 * Markdown rendering for assistant / thinking content.
 *
 * Uses react-native-marked's `useMarkdown` hook (not its `<Markdown>`
 * component, which renders its own FlatList — we must never nest a virtualized
 * list inside the transcript FlashList row). The hook returns an array of
 * elements we drop into a plain View.
 *
 * We deliberately chose a PURE-JS renderer (react-native-marked, whose only
 * native peer — react-native-svg — ships inside Expo Go) over the design doc's
 * react-native-streamdown, whose native peers (react-native-enriched-markdown)
 * are NOT in Expo Go and would force a custom dev build. Keeping this slice
 * Expo-Go-runnable is the whole point of shipping approvals + streaming first.
 *
 * `React.memo` on `text` is load-bearing: transcript deltas mutate the message
 * object in place, so every visible row re-renders on each frame. Memoizing by
 * the `text` string means only the row whose content actually changed (the one
 * being streamed) re-parses; every settled message is parsed exactly once.
 */
import React, { Fragment } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useMarkdown, type MarkedStyles } from "react-native-marked";

import { palette } from "@/lib/theme";

const MONO = Platform.OS === "ios" ? "Menlo" : "monospace";

const mdStyles: MarkedStyles = {
  text: { color: palette.text, fontSize: 15, lineHeight: 21 },
  paragraph: { paddingVertical: 4 },
  strong: { color: palette.text, fontWeight: "700" },
  em: { color: palette.text, fontStyle: "italic" },
  link: { color: palette.accent },
  h1: { color: palette.text, fontSize: 20, fontWeight: "700" },
  h2: { color: palette.text, fontSize: 18, fontWeight: "700" },
  h3: { color: palette.text, fontSize: 16, fontWeight: "700" },
  h4: { color: palette.text, fontSize: 15, fontWeight: "700" },
  h5: { color: palette.text, fontSize: 15, fontWeight: "600" },
  h6: { color: palette.text, fontSize: 15, fontWeight: "600" },
  codespan: {
    color: palette.text,
    backgroundColor: palette.surface,
    fontFamily: MONO,
    fontSize: 13,
  },
  code: {
    backgroundColor: palette.surface,
    borderColor: palette.border,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    padding: 10,
  },
  blockquote: {
    borderLeftColor: palette.border,
    borderLeftWidth: 3,
    paddingLeft: 10,
    opacity: 0.9,
  },
  li: { color: palette.text, fontSize: 15, lineHeight: 21 },
  hr: { backgroundColor: palette.border },
};

export const MarkdownText = React.memo(function MarkdownText({ text }: { text: string }) {
  const elements = useMarkdown(text, { colorScheme: "dark", styles: mdStyles });
  return (
    <View>
      {elements.map((el, i) => (
        <Fragment key={i}>{el}</Fragment>
      ))}
    </View>
  );
});
