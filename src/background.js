// Qoyl extension — service worker (background)
// MV3 service workers can go dormant between events, so ALL listeners
// must be registered at the top level (not inside callbacks/handlers).

const QOYL_AUTH_URL = "https://qoyl.live/auth?from=extension";
const QOYL_ORIGINS = new Set(["https://qoyl.live", "https://www.qoyl.live"]);
const QOYL_CALLBACK_PATH = "/auth/extension-callback";
const STORAGE_KEYS = ["qoyl_access_token", "qoyl_refresh_token", "qoyl_user_id", "qoyl_curl_type", "qoyl_email"];

// ── Top-level tab watcher ────────────────────────────────────────────────────
// Registered at the top level so it survives service worker dormancy.
// Fires whenever ANY tab finishes loading the callback URL.

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete" || !tab.url) return;

  let origin, pathname;
  try {
    const u = new URL(tab.url);
    origin = u.origin;
    pathname = u.pathname;
  } catch { return; }

  if (!QOYL_ORIGINS.has(origin) || !pathname.startsWith(QOYL_CALLBACK_PATH)) return;

  console.log("[Qoyl] Callback tab detected, polling for session...", tabId);
  pollForSession(tabId, 0);
});

// ── Session polling ───────────────────────────────────────────────────────────

function pollForSession(tabId, attempt) {
  if (attempt > 20) {
    console.warn("[Qoyl] Session poll timed out after 10s.");
    return;
  }

  chrome.scripting.executeScript(
    {
      target: { tabId },
      func: () => {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (!key?.startsWith("sb-") || !key?.endsWith("-auth-token")) continue;
          try {
            const parsed = JSON.parse(localStorage.getItem(key) ?? "");
            const s = parsed?.access_token ? parsed : parsed?.currentSession;
            if (s?.access_token && s?.user?.id) {
              return {
                qoyl_access_token: s.access_token,
                qoyl_user_id: s.user.id,
                qoyl_email: s.user.email ?? "",
                qoyl_curl_type: "",
              };
            }
          } catch { /* ignore */ }
        }
        return null;
      },
    },
    (results) => {
      if (chrome.runtime.lastError) {
        console.warn("[Qoyl] executeScript error:", chrome.runtime.lastError.message);
        setTimeout(() => pollForSession(tabId, attempt + 1), 500);
        return;
      }

      const data = results?.[0]?.result;
      if (data?.qoyl_access_token) {
        chrome.storage.local.set(data, () => {
          console.log("[Qoyl] Session saved for", data.qoyl_email);
          chrome.tabs.remove(tabId);
        });
      } else {
        setTimeout(() => pollForSession(tabId, attempt + 1), 500);
      }
    }
  );
}

// ── Message handler ───────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.type === "GET_SESSION") {
    chrome.storage.local.get(STORAGE_KEYS, sendResponse);
    return true;
  }
  if (msg.type === "SAVE_SESSION") {
    chrome.storage.local.set(msg.data, () => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type === "CLEAR_SESSION") {
    chrome.storage.local.remove(STORAGE_KEYS, () => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type === "OPEN_SIGNIN") {
    chrome.tabs.create({ url: QOYL_AUTH_URL });
    sendResponse({ ok: true });
  }
  if (msg.type === "OPEN_QOYL") {
    chrome.tabs.create({ url: msg.url ?? "https://qoyl.live" });
    sendResponse({ ok: true });
  }
});

// ── Install hook ──────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    chrome.tabs.create({ url: `${QOYL_AUTH_URL}&welcome=1` });
  }
});
