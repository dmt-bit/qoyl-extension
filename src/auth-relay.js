// Auth relay content script — runs only on qoyl.live/auth/extension-callback
// Two strategies to capture the session:
//   1. Listen for the postMessage from the page (fires after Supabase processes the hash).
//   2. Poll localStorage for the Supabase token directly (belt-and-suspenders).

// Match both www and non-www
const QOYL_ORIGINS = new Set(["https://qoyl.live", "https://www.qoyl.live"]);

function relaySession(data) {
  chrome.runtime.sendMessage({
    type: "QOYL_EXT_SESSION_FROM_CS",
    data,
  });
}

// Strategy 1: postMessage listener
// The extension-callback page posts QOYL_EXT_SESSION once it has the session.
window.addEventListener("message", (event) => {
  if (
    QOYL_ORIGINS.has(event.origin) &&
    event.data?.type === "QOYL_EXT_SESSION" &&
    event.data?.data
  ) {
    relaySession(event.data.data);
  }
});

// Strategy 2: read Supabase token directly from localStorage
// Supabase stores the session under a key like "sb-<project>-auth-token".
// We try immediately (page may already be fully loaded) and poll a few times.
function tryReadLocalStorage() {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith("sb-") || !key.endsWith("-auth-token")) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const session = parsed?.access_token ? parsed : parsed?.currentSession;
      if (!session?.access_token || !session?.user) continue;

      // We have a valid session. Send it to the background.
      relaySession({
        qoyl_access_token: session.access_token,
        qoyl_user_id: session.user.id,
        qoyl_email: session.user.email ?? "",
        qoyl_curl_type: "", // background/popup will fetch this on demand
      });
      return true;
    }
  } catch {
    // localStorage inaccessible — not fatal
  }
  return false;
}

// Try immediately, then poll up to ~5 seconds
if (!tryReadLocalStorage()) {
  let attempts = 0;
  const poll = setInterval(() => {
    attempts++;
    if (tryReadLocalStorage() || attempts >= 10) {
      clearInterval(poll);
    }
  }, 500);
}
