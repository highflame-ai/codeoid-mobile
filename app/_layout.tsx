import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";

import { getConnection } from "@/lib/connection";
import { sessionIdFromNotification, setPendingSession } from "@/lib/push";

// Approvals are time-sensitive — show the banner even while the app is
// foregrounded (the in-app approval bar handles the actual decision).
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export default function RootLayout() {
  const router = useRouter();

  useEffect(() => {
    // Route a tapped push to its session. If we're already connected, open it
    // now; otherwise (cold launch / mid-connect) stash it — the sessions screen
    // opens it once the connection is up.
    const openSession = (sessionId: string) => {
      if (getConnection()?.client.status.kind === "connected") {
        router.navigate({ pathname: "/session/[id]", params: { id: sessionId } });
      } else {
        setPendingSession(sessionId);
      }
    };

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const sessionId = sessionIdFromNotification(response);
      if (sessionId) openSession(sessionId);
    });

    // Cold launch straight from a notification: stash for the sessions screen.
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      const sessionId = sessionIdFromNotification(response);
      if (sessionId) setPendingSession(sessionId);
    });

    return () => sub.remove();
  }, [router]);

  return (
    <>
      <Stack screenOptions={{ headerShown: false }} />
      <StatusBar style="auto" />
    </>
  );
}
