/**
 * React bindings over the framework-agnostic @codeoid/core primitives.
 * The store/client own the state; these hooks only subscribe and re-render.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { findPendingApproval, type ClientStatus } from "@codeoid/core";
import type {
  SessionInfo,
  SessionListResultMsg,
  SessionMessage,
  SessionStatus,
  ToolInfo,
  ToolWaitingConfirmationState,
} from "@codeoid/protocol";

import type { Connection } from "./connection";

/** Live transport status (idle / connecting / connected / reconnecting / failed). */
export function useConnectionStatus(conn: Connection): ClientStatus {
  return useSyncExternalStore(
    useCallback((onChange: () => void) => conn.client.onStatus(onChange), [conn]),
    () => conn.client.status,
  );
}

/**
 * The daemon's session list. Fetched on every `connected` transition (initial
 * connect and reconnects), then kept live from `session.status_change` /
 * `session.info_update` broadcasts. `refresh()` re-pulls on demand.
 */
export function useSessions(conn: Connection): {
  sessions: SessionInfo[] | null;
  error: string | null;
  refresh: () => Promise<void>;
} {
  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (conn.client.status.kind !== "connected") return;
    const id = conn.client.nextId();
    try {
      const result = await conn.client.request<SessionListResultMsg>(
        { type: "session.list", id },
        {
          waitForResult: (m) =>
            m.type === "session.list.result" && m.requestId === id ? m : undefined,
        },
      );
      setSessions(result.sessions);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [conn]);

  // Re-pull on every `connected` transition (initial connect + reconnects).
  // onStatus fires the handler immediately on subscribe, covering the case
  // where the client connected before this hook mounted.
  useEffect(() => {
    let last: string | null = null;
    return conn.client.onStatus((s) => {
      if (s.kind === "connected" && last !== "connected") void refresh();
      last = s.kind;
    });
  }, [conn, refresh]);

  useEffect(
    () =>
      conn.client.onMessage((msg) => {
        if (msg.type === "session.status_change") {
          setSessions((prev) =>
            prev
              ? prev.map((s) => (s.id === msg.sessionId ? { ...s, status: msg.status } : s))
              : prev,
          );
        } else if (msg.type === "session.info_update") {
          setSessions((prev) => {
            if (!prev) return prev;
            const known = prev.some((s) => s.id === msg.session.id);
            return known
              ? prev.map((s) => (s.id === msg.session.id ? msg.session : s))
              : [...prev, msg.session];
          });
        }
      }),
    [conn],
  );

  return { sessions, error, refresh };
}

/**
 * Subscribe to a MessageStore, coalescing bursty streaming notifications to one
 * repaint per animation frame (the web UI's `createFrameThrottled` equivalent)
 * so a fast token stream can't thrash renders. `match` filters which
 * (sessionId, messageId) notifications are relevant. The caller's `getSnapshot`
 * still reads fresh state on every render, so there is no tearing — only the
 * repaint cadence is bounded.
 */
function subscribeStoreFrame(
  store: Connection["store"],
  match: (sessionId: string, messageId: string | null) => boolean,
  onChange: () => void,
): () => void {
  let frame = 0;
  const flush = () => {
    frame = 0;
    onChange();
  };
  const off = store.onChange((sid, mid) => {
    if (!match(sid, mid)) return;
    if (frame === 0) frame = requestAnimationFrame(flush);
  });
  return () => {
    if (frame !== 0) cancelAnimationFrame(frame);
    off();
  };
}

/**
 * A session's transcript, re-read on every store epoch bump (message upsert,
 * streaming delta, replay). Returns a fresh array per epoch so the list sees a
 * new `data` identity when messages are added/replayed. Individual rows track
 * their own content via {@link useMessageVersion} — the store mutates message
 * objects in place, so array identity alone can't drive per-row updates.
 */
export function useTranscript(conn: Connection, sessionId: string): SessionMessage[] {
  const epoch = useSyncExternalStore(
    useCallback(
      (onChange: () => void) =>
        subscribeStoreFrame(conn.store, (sid) => sid === sessionId, onChange),
      [conn, sessionId],
    ),
    () => conn.store.epochOf(sessionId),
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps -- epoch is the change signal for the store's live array
  return useMemo(() => [...conn.store.messagesFor(sessionId)], [conn, sessionId, epoch]);
}

/**
 * A single message's monotonic version, bumped on every in-place mutation
 * (streaming content append, tool-state transition). A memoized row subscribes
 * to this so it re-renders as ITS OWN message changes — independent of the
 * list's reconciliation. The store mutates message objects in place, so a row
 * memoized on the message reference would otherwise freeze mid-stream; the
 * version bump is the reliable change signal (mirrors the web `versionOf`).
 */
export function useMessageVersion(conn: Connection, messageId: string): number {
  return useSyncExternalStore(
    useCallback(
      (onChange: () => void) =>
        subscribeStoreFrame(
          conn.store,
          (_sid, mid) => mid === messageId || mid === null,
          onChange,
        ),
      [conn, messageId],
    ),
    () => conn.store.versionOf(messageId),
  );
}

/**
 * A single session's live status, sourced the same way the web UI sources it:
 * a `session.list` snapshot on every `connected` transition (initial connect
 * and reconnects) kept live by the daemon's canonical `session.status_change`
 * / `session.info_update` broadcasts. Returns `undefined` until the first
 * snapshot lands.
 *
 * `findPendingApproval` needs this status to decide whether an approval can be
 * pending — see {@link usePendingApproval}.
 */
export function useSessionStatus(conn: Connection, sessionId: string): SessionStatus | undefined {
  const [status, setStatus] = useState<SessionStatus | undefined>(undefined);

  useEffect(() => {
    let last: string | null = null;
    return conn.client.onStatus((s) => {
      if (s.kind === "connected" && last !== "connected") {
        const id = conn.client.nextId();
        conn.client
          .request<SessionListResultMsg>(
            { type: "session.list", id },
            {
              waitForResult: (m) =>
                m.type === "session.list.result" && m.requestId === id ? m : undefined,
            },
          )
          .then((result) => {
            const found = result.sessions.find((x) => x.id === sessionId);
            if (found) setStatus(found.status);
          })
          .catch(() => {
            // A failed snapshot just leaves status undefined; the next
            // status_change broadcast (or reconnect) recovers it.
          });
      }
      last = s.kind;
    });
  }, [conn, sessionId]);

  useEffect(
    () =>
      conn.client.onMessage((msg) => {
        if (msg.type === "session.status_change" && msg.sessionId === sessionId) {
          setStatus(msg.status);
        } else if (msg.type === "session.info_update" && msg.session.id === sessionId) {
          setStatus(msg.session.status);
        }
      }),
    [conn, sessionId],
  );

  return status;
}

/** The tool + narrowed waiting-confirmation state of a resolved pending approval. */
export interface PendingApproval {
  message: SessionMessage;
  tool: ToolInfo;
  state: ToolWaitingConfirmationState;
}

/**
 * The session's current pending tool approval, or null. Composes the throttled
 * transcript (the change signal, incl. in-place tool-state deltas) with the
 * live session status and delegates the turn-bounded scan to the shared
 * `@codeoid/core` `findPendingApproval` kernel — so mobile stays byte-for-byte
 * consistent with the web bar and desktop notifications, and provider-agnostic:
 * every backend's native gate is already normalized to this one wire contract.
 */
export function usePendingApproval(conn: Connection, sessionId: string): PendingApproval | null {
  const messages = useTranscript(conn, sessionId);
  const status = useSessionStatus(conn, sessionId);
  return useMemo(() => {
    const m = findPendingApproval(messages, status);
    if (!m || !m.tool || m.tool.state.phase !== "waiting_confirmation") return null;
    return { message: m, tool: m.tool, state: m.tool.state };
  }, [messages, status]);
}
