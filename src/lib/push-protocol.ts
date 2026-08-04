/**
 * Local mirror of the daemon's push wire messages (`@codeoid/protocol`'s
 * `push.register` / `push.unregister` + the `"push"` capability).
 *
 * The daemon's push backbone is merged but NOT yet in a published
 * `@codeoid/protocol` release, and this app pins the registry version — so the
 * installed protocol predates `push.*`. These shims let the client speak the
 * (already-live, daemon-validated) push contract now. When mobile bumps to the
 * release that ships `push.*`, delete this file and import from
 * `@codeoid/protocol` instead — the shapes are identical by construction.
 */
import type { CodeoidClient } from "@codeoid/core";
import type { ClientMessage } from "@codeoid/protocol";

/** Capability the client declares; the daemon advertises it back on `auth.ok`
 *  only when a push transport is configured. Matches `CAPABILITIES.PUSH`. */
export const PUSH_CAPABILITY = "push";

/** Advertised by the daemon when it delivers via NATIVE APNs/FCM tokens
 *  (transport `native` or `relay`) rather than Expo — the client then registers
 *  its `getDevicePushTokenAsync` token instead of the Expo token. Matches
 *  `CAPABILITIES.PUSH_NATIVE`. */
export const PUSH_NATIVE_CAPABILITY = "push.native";

export type PushPlatform = "ios" | "android";

export interface PushRegisterMsg {
  type: "push.register";
  id: string;
  token: string;
  platform: PushPlatform;
}

export interface PushUnregisterMsg {
  type: "push.unregister";
  id: string;
  token: string;
}

/**
 * Send a `push.*` frame. Cast at this single boundary: the installed
 * `@codeoid/protocol` predates `push.*` in its `ClientMessage` union, but the
 * daemon validates the shape server-side, so the wire contract holds.
 */
export function sendPushMsg(
  client: CodeoidClient,
  msg: PushRegisterMsg | PushUnregisterMsg,
): void {
  client.send(msg as unknown as ClientMessage);
}
