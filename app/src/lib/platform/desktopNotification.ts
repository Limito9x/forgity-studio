/**
 * Sends a native OS desktop notification (Windows Toast with system "ting" sound on Tauri Desktop),
 * falling back to the browser Notification API when running on Web.
 */
export async function sendDesktopNotification(title: string, body: string): Promise<void> {
  if (typeof window === "undefined") return;

  if ("__TAURI_INTERNALS__" in window) {
    try {
      const {
        isPermissionGranted,
        requestPermission,
        sendNotification,
      } = await import("@tauri-apps/plugin-notification");
      let granted = await isPermissionGranted();
      if (!granted) {
        const perm = await requestPermission();
        granted = perm === "granted";
      }
      if (granted) {
        sendNotification({ title, body, sound: "Default" });
      }
      return;
    } catch (err) {
      console.warn("[DesktopNotification] Tauri notification failed:", err);
    }
  }

  if ("Notification" in window) {
    try {
      if (Notification.permission === "granted") {
        new Notification(title, { body });
      } else if (Notification.permission !== "denied") {
        const perm = await Notification.requestPermission();
        if (perm === "granted") {
          new Notification(title, { body });
        }
      }
    } catch {
      // ignore web notification errors
    }
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    try {
      const { open } = await import("@tauri-apps/plugin-shell");
      await open(url);
      return;
    } catch {
      // fallback to window.open
    }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
