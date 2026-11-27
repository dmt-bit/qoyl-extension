// Qoyl extension — service worker (background)

const QOYL_AUTH_URL = "https://qoyl.live/auth?from=extension";
const QOYL_ORIGINS = new Set(["https://qoyl.live", "https://www.qoyl.live"]);
const QOYL_CALLBACK_PATH = "/auth/extension-callback";
const STORAGE_KEYS = ["qoyl_access_token", "qoyl_user_id", "qoyl_curl_type", "qoyl_email"];

// ── Message handler (popup ↔ background) ─────────────────────────────────────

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
    openSignInTab();
    sendResponse({ ok: true });
  }
  if (msg.type === "OPEN_QOYL") {
    chrome.tabs.create({ url: msg.url ?? "https://qoyl.live" });
    sendResponse({ ok: true });
  }
});

// ── Sign-in tab management ───────────────────────────────────────────────────
// Opens the auth page, watches for the tab to land on the callback URL,
// then polls localStorage for the Supabase session and saves it.

function isCallbackUrl(url) {
  try {
    const u = new URL(url);
    return QOYL_ORIGINS.has(u.origin) && u.pathname.startsWith(QOYL_CALLBACK_PATH);
  } catch { return false; }
}

function openSignInTab() {
  chrome.tabs.create({ url: QOYL_AUTH_URL }, (tab) => {
    const signInTabId = tab.id;

    function onUpdated(tabId, changeInfo, updatedTab) {
      if (tabId !== signInTabId) return;
      if (changeInfo.status !== "complete") return;
      if (!isCallbackUrl(updatedTab.url ?? "")) return;

      // Callback page loaded — poll localStorage until session appears
      chrome.tabs.onUpdated.removeListener(onUpdated);
      pollForSession(signInTabId);
    }

    chrome.tabs.onUpdated.addListener(onUpdated);

    // Safety: remove listener if tab is closed before callback fires
    function onRemoved(tabId) {
      if (tabId === signInTabId) {
        chrome.tabs.onUpdated.removeListener(onUpdated);
        chrome.tabs.onRemoved.removeListener(onRemoved);
      }
    }
    chrome.tabs.onRemoved.addListener(onRemoved);
  });
}

function pollForSession(tabId, attempt = 0) {
  if (attempt > 20) {
    console.warn("[Qoyl] Session poll timed out.");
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
        // Retry — tab may still be loading
        setTimeout(() => pollForSession(tabId, attempt + 1), 500);
        return;
      }

      const sessionData = results?.[0]?.result;
      if (sessionData?.qoyl_access_token) {
        chrome.storage.local.set(sessionData, () => {
          console.log("[Qoyl] Session saved for", sessionData.qoyl_email);
          // Close the sign-in tab
          chrome.tabs.remove(tabId);
        });
      } else {
        // Session not in localStorage yet — wait and retry
        setTimeout(() => pollForSession(tabId, attempt + 1), 500);
      }
    }
  );
}

// ── Install hook ─────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    chrome.tabs.create({ url: `${QOYL_AUTH_URL}&welcome=1` });
  }
});
