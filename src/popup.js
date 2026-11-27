// Qoyl extension popup script
// Sign-in flow: popup opens auth tab, then polls that tab's localStorage
// directly using chrome.scripting — no background service worker needed.

const QOYL = "https://qoyl.live";
const QOYL_WWW = "https://www.qoyl.live";

function $(id) { return document.getElementById(id); }

function openQoyl(path) {
  chrome.tabs.create({ url: `${QOYL}${path}` });
}

async function getSession() {
  return new Promise((resolve) =>
    chrome.runtime.sendMessage({ type: "GET_SESSION" }, resolve)
  );
}

async function clearSession() {
  return new Promise((resolve) =>
    chrome.runtime.sendMessage({ type: "CLEAR_SESSION" }, resolve)
  );
}

function showSignedOut() {
  $("state-signed-out").style.display = "block";
  $("state-signed-in").style.display = "none";
  $("state-waiting").style.display = "none";
}

function showWaiting(msg) {
  $("state-signed-out").style.display = "none";
  $("state-signed-in").style.display = "none";
  $("state-waiting").style.display = "block";
  $("waiting-msg").textContent = msg || "Waiting for sign-in…";
}

function showSignedIn(session) {
  $("state-signed-out").style.display = "none";
  $("state-signed-in").style.display = "block";
  $("state-waiting").style.display = "none";

  const email = session.qoyl_email ?? "";
  $("profile-email").textContent = email || "Signed in";
  $("avatar-initial").textContent = email ? email[0].toUpperCase() : "Q";

  const curl = session.qoyl_curl_type;
  $("profile-curl").textContent = curl
    ? `Curl type ${curl.toUpperCase()} · scores personalized`
    : "Complete your hair profile on Qoyl";
}

// Read the Supabase session from a tab's localStorage directly
function readSessionFromTab(tabId) {
  return new Promise((resolve) => {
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
          resolve(null);
          return;
        }
        resolve(results?.[0]?.result ?? null);
      }
    );
  });
}

// Watch a tab until it reaches the callback URL, then extract the session
function watchTabForSession(tabId) {
  showWaiting("Sign in with your email in the tab…");

  let resolved = false;
  let pollTimer = null;

  function cleanup() {
    resolved = true;
    if (pollTimer) clearTimeout(pollTimer);
    chrome.tabs.onUpdated.removeListener(onTabUpdated);
    chrome.tabs.onRemoved.removeListener(onTabRemoved);
  }

  function isCallbackUrl(url) {
    try {
      const u = new URL(url);
      return (
        (u.origin === QOYL || u.origin === QOYL_WWW) &&
        u.pathname.startsWith("/auth/extension-callback")
      );
    } catch { return false; }
  }

  async function pollSession(attempt) {
    if (resolved) return;
    if (attempt > 20) {
      cleanup();
      showSignedOut();
      return;
    }

    const session = await readSessionFromTab(tabId);
    if (session?.qoyl_access_token) {
      cleanup();
      // Save to extension storage
      chrome.runtime.sendMessage({ type: "SAVE_SESSION", data: session });
      // Close the auth tab
      chrome.tabs.remove(tabId);
      showSignedIn(session);
    } else {
      pollTimer = setTimeout(() => pollSession(attempt + 1), 500);
    }
  }

  function onTabUpdated(updatedTabId, changeInfo, tab) {
    if (updatedTabId !== tabId) return;

    // Tab was closed by user before sign-in
    if (!tab.url) return;

    // Reached callback — start polling for session in localStorage
    if (changeInfo.status === "complete" && isCallbackUrl(tab.url)) {
      showWaiting("Signing you in…");
      pollSession(0);
    }
  }

  function onTabRemoved(removedTabId) {
    if (removedTabId !== tabId && !resolved) {
      cleanup();
      showSignedOut();
    }
  }

  chrome.tabs.onUpdated.addListener(onTabUpdated);
  chrome.tabs.onRemoved.addListener(onTabRemoved);

  // Timeout: give up after 3 minutes
  setTimeout(() => {
    if (!resolved) {
      cleanup();
      showSignedOut();
    }
  }, 180000);
}

async function startSignIn() {
  // Open auth tab and keep the popup open to watch it
  chrome.tabs.create({ url: `${QOYL}/auth?from=extension` }, (tab) => {
    watchTabForSession(tab.id);
  });
}

async function init() {
  const session = await getSession();
  if (session?.qoyl_access_token) {
    showSignedIn(session);
  } else {
    showSignedOut();
  }
}

$("btn-signin").addEventListener("click", (e) => {
  e.preventDefault();
  startSignIn();
});

$("btn-signup").addEventListener("click", (e) => {
  e.preventDefault();
  startSignIn();
});

$("btn-shelf").addEventListener("click", () => openQoyl("/dashboard"));
$("btn-style-match").addEventListener("click", () => openQoyl("/style-match"));

$("btn-signout").addEventListener("click", async () => {
  await clearSession();
  showSignedOut();
});

init();
