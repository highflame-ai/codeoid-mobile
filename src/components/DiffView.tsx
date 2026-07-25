/**
 * Renders the `DiffRow[]` produced by src/lib/diff.ts — a compact, monospace
 * before/after view with +/- rails and old/new line numbers, collapsed to ±2
 * context lines. No syntax highlighting (the web uses shiki, which injects
 * HTML and doesn't translate to RN); colored rails carry the signal instead.
 */
import React from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";

import type { DiffRow } from "@/lib/diff";
import { palette } from "@/lib/theme";

const MONO = Platform.OS === "ios" ? "Menlo" : "monospace";

function gutter(row: DiffRow): string {
  if (row.type === "add") return "+";
  if (row.type === "del") return "-";
  return " ";
}

const DiffLine = React.memo(function DiffLine({ row }: { row: DiffRow }) {
  if (row.type === "gap") {
    return (
      <View style={styles.gapRow}>
        <Text style={styles.gapText}>{row.text}</Text>
      </View>
    );
  }
  const rowStyle =
    row.type === "add" ? styles.addRow : row.type === "del" ? styles.delRow : styles.ctxRow;
  const textStyle =
    row.type === "add" ? styles.addText : row.type === "del" ? styles.delText : styles.ctxText;
  return (
    <View style={[styles.row, rowStyle]}>
      <Text style={styles.lineNo}>{row.newLine ?? row.oldLine ?? ""}</Text>
      <Text style={[styles.sign, textStyle]}>{gutter(row)}</Text>
      <Text style={[styles.code, textStyle]}>{row.text === "" ? " " : row.text}</Text>
    </View>
  );
});

export function DiffView({ rows }: { rows: DiffRow[] }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <View>
        {rows.map((row, i) => (
          <DiffLine key={i} row={row} />
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    borderRadius: 8,
    backgroundColor: palette.bg,
  },
  content: { paddingVertical: 4 },
  row: { flexDirection: "row", alignItems: "flex-start", minWidth: "100%" },
  addRow: { backgroundColor: "rgba(63,185,80,0.12)" },
  delRow: { backgroundColor: "rgba(248,81,73,0.12)" },
  ctxRow: { backgroundColor: "transparent" },
  lineNo: {
    width: 40,
    paddingRight: 8,
    textAlign: "right",
    color: palette.textDim,
    fontFamily: MONO,
    fontSize: 11,
    lineHeight: 18,
  },
  sign: { width: 12, fontFamily: MONO, fontSize: 12, lineHeight: 18 },
  code: { fontFamily: MONO, fontSize: 12, lineHeight: 18, paddingRight: 12 },
  addText: { color: palette.green },
  delText: { color: palette.red },
  ctxText: { color: palette.textDim },
  gapRow: { paddingVertical: 2, paddingLeft: 52 },
  gapText: { color: palette.textDim, fontFamily: MONO, fontSize: 11, fontStyle: "italic" },
});
