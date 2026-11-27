// Auth relay content script — runs only on qoyl.live/auth/extension-callback
// Listens for the session postMessage from the page and forwards it to
// the background service worker, which saves it to chrome.storage.local.

window.addEventListener("message", (event) => {
  if (
    event.origin === "https://qoyl.live" &&
    event.data?.type === "QOYL_EXT_SESSION" &&
    event.data?.data
  ) {
    chrome.runtime.sendMessage({
      type: "QOYL_EXT_SESSION_FROM_CS",
      data: event.data.data,
    });
  }
});
