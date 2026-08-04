/**
 * Mobile push registration + notification routing (design doc §7).
 *
 * On a successful connect where the daemon advertises the `push` capability,
 * request notification permission, fetch this device's Expo push token, and
 * register it with the daemon. The daemon then sends a CONTENT-BLIND wake-up
 * (an opaque session id only) when one of this user's sessions blocks on
 * approval; tapping it deep-links into that session, where the P2 approval bar
 * shows what's pending.
 *
 * Expo Go caveat: remote push tokens require a dev/standalone build with the
 * project's EAS credentials — `getExpoPushTokenAsync` throws in Expo Go for a
 * custom bundle id. We degrade gracefully (log + skip) so the rest of the app
 * works unchanged; push lights up in a dev build.
 */
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import type { Connection } from "./connection";
import {
  PUSH_CAPABILITY,
  PUSH_NATIVE_CAPABILITY,
  sendPushMsg,
  type PushPlatform,
} from "./push-protocol";

/** Token registered this session, so sign-out can unregister exactly it. */
let registeredToken: string | null = null;

/** A session id from a notification tapped before a connection existed (cold
 *  launch) — the sessions screen consumes it once connected. */
let pendingSessionId: string | null = null;

function nativePlatform(): PushPlatform | null {
  if (Platform.OS === "ios") return "ios";
  if (Platform.OS === "android") return "android";
  return null; // web / unsupported — no mobile push
}

function easProjectId(): string | undefined {
  return (
    Constants.expoConfig?.extra?.eas?.projectId ??
    (Constants as { easConfig?: { projectId?: string } }).easConfig?.projectId
  );
}

/**
 * Register this device for push if the daemon supports it. Fire-and-forget:
 * any failure (permission denied, Expo Go, no EAS project) logs and returns
 * without disturbing the connection.
 */
export async function registerForPush(
  conn: Connection,
  daemonCapabilities: readonly string[] | undefined,
): Promise<void> {
  const platform = nativePlatform();
  if (!platform) return;
  // Which token type does the daemon want? `push.native` (transport native/relay
  // → APNs/FCM directly) wants this device's NATIVE token; `push` (transport
  // expo) wants an Expo token. Neither advertised → the daemon has no push
  // transport configured, so skip (avoids a needless permission prompt).
  const wantsNative = daemonCapabilities?.includes(PUSH_NATIVE_CAPABILITY) ?? false;
  const wantsExpo = daemonCapabilities?.includes(PUSH_CAPABILITY) ?? false;
  if (!wantsNative && !wantsExpo) return;
  if (!Device.isDevice) return; // simulators/emulators can't get a push token

  try {
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) {
      perm = await Notifications.requestPermissionsAsync();
    }
    if (!perm.granted) return;

    let token: string;
    if (wantsNative) {
      // Raw APNs (iOS) / FCM (Android) device token — the self-hosted daemon or
      // relay sends via APNs/FCM directly. No EAS projectId needed.
      // `DevicePushToken.data` is typed `any` (the ImplicitlySupportedDevicePushToken
      // union arm), not `string`, so coerce to guarantee a string at runtime.
      const device = await Notifications.getDevicePushTokenAsync();
      token = typeof device.data === "string" ? device.data : String(device.data);
    } else {
      const projectId = easProjectId();
      token = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
    }
    if (conn.client.status.kind !== "connected") return;
    sendPushMsg(conn.client, { type: "push.register", id: conn.client.nextId(), token, platform });
    registeredToken = token;
  } catch (err) {
    console.warn("[push] registration skipped:", err instanceof Error ? err.message : err);
  }
}

/** Unregister this device (sign-out). Best-effort; sent before the socket closes. */
export async function unregisterForPush(conn: Connection | null): Promise<void> {
  const token = registeredToken;
  registeredToken = null;
  if (!conn || !token) return;
  try {
    if (conn.client.status.kind === "connected") {
      sendPushMsg(conn.client, { type: "push.unregister", id: conn.client.nextId(), token });
    }
  } catch {
    // Socket may already be gone — the daemon prunes tokens that fail delivery.
  }
}

/** The session id a notification carries (opaque routing id), or null. */
export function sessionIdFromNotification(
  response: Notifications.NotificationResponse | null | undefined,
): string | null {
  const data = response?.notification.request.content.data;
  const sessionId =
    data && typeof data === "object" ? (data as Record<string, unknown>).sessionId : undefined;
  return typeof sessionId === "string" && sessionId.length > 0 ? sessionId : null;
}

export function setPendingSession(sessionId: string): void {
  pendingSessionId = sessionId;
}

/** Consume a pending cold-launch deep-link target (single-shot). */
export function consumePendingSession(): string | null {
  const id = pendingSessionId;
  pendingSessionId = null;
  return id;
}
