// Qoyl extension — service worker (background)
// Handles auth token storage and relay between popup and content scripts.

const QOYL_AUTH_URL = "https://qoyl.live/auth?from=extension";
// Site redirects to www — match both origins
const QOYL_ORIGINS = new Set(["https://qoyl.live", "https://www.qoyl.live"]);
const QOYL_CALLBACK_PATH = "/auth/extension-callback";
const STORAGE_KEYS = ["qoyl_access_token", "qoyl_user_id", "qoyl_curl_type", "qoyl_email"];

// Listen for messages from the popup
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "GET_SESSION") {
    chrome.storage.local.get(STORAGE_KEYS, sendResponse);
    return true; // async
  }

  if (msg.type === "SAVE_SESSION") {
    chrome.storage.local.set(msg.data, () => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === "CLEAR_SESSION") {
    chrome.storage.local.remove(STORAGE_KEYS, () => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === "OPEN_QOYL") {
    chrome.tabs.create({ url: msg.url ?? "https://qoyl.live" });
    sendResponse({ ok: true });
  }
});

// Listen for session handoff from auth-relay.js content script
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (
    msg.type === "QOYL_EXT_SESSION_FROM_CS" &&
    QOYL_ORIGINS.has(sender.origin) &&
    msg.data
  ) {
    // Only save non-empty tokens
    if (msg.data.qoyl_access_token) {
      chrome.storage.local.set(msg.data);
      console.log("[Qoyl] Session saved from content script relay.");
    }
  }
});

// Tab watcher: when a qoyl.live/auth/extension-callback tab finishes loading,
// inject a script to read the Supabase session from localStorage directly.
// This is a belt-and-suspenders fallback in case the content script relay fails.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const isCallback = QOYL_ORIGINS.has(new URL(tab.url ?? "http://x").origin) &&
    new URL(tab.url ?? "http://x").pathname.startsWith(QOYL_CALLBACK_PATH);
  if (changeInfo.status !== "complete" || !tab.url || !isCallback) {
    return;
  }

  chrome.scripting.executeScript(
    {
      target: { tabId },
      func: () => {
        // Read the Supabase session from localStorage.
        // Key format: sb-<project-ref>-auth-token
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (!key || !key.startsWith("sb-") || !key.endsWith("-auth-token")) continue;
          try {
            const raw = localStorage.getItem(key);
            if (!raw) continue;
            const parsed = JSON.parse(raw);
            const session = parsed?.access_token ? parsed : parsed?.currentSession;
            if (session?.access_token && session?.user) {
              return {
                qoyl_access_token: session.access_token,
                qoyl_user_id: session.user.id,
                qoyl_email: session.user.email ?? "",
                qoyl_curl_type: "",
              };
            }
          } catch {
            // ignore parse errors
          }
        }
        return null;
      },
    },
    (results) => {
      if (chrome.runtime.lastError) {
        console.warn("[Qoyl] scripting.executeScript error:", chrome.runtime.lastError.message);
        return;
      }
      const sessionData = results?.[0]?.result;
      if (sessionData?.qoyl_access_token) {
        chrome.storage.local.set(sessionData);
        console.log("[Qoyl] Session saved via tab watcher.");
      }
    }
  );
});

// On install: open a welcome/sign-in tab
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    chrome.tabs.create({ url: `${QOYL_AUTH_URL}&welcome=1` });
  }
});
