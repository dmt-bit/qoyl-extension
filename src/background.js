// Qoyl extension — service worker (background)
// Handles auth token storage and relay between popup and content scripts.

const QOYL_AUTH_URL = "https://qoyl.live/auth?from=extension";
const QOYL_ORIGIN = "https://qoyl.live";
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

// Listen for session handoff from the qoyl.live extension-callback page.
// The page posts a QOYL_EXT_SESSION message; we save it to chrome.storage.local
// so the popup and content scripts can read it.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (
    msg.type === "QOYL_EXT_SESSION_FROM_CS" &&
    sender.origin === QOYL_ORIGIN &&
    msg.data
  ) {
    chrome.storage.local.set(msg.data);
  }
});

// On install: open a welcome/sign-in tab
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    chrome.tabs.create({ url: `${QOYL_AUTH_URL}&welcome=1` });
  }
});
