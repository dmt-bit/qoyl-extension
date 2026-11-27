// Qoyl extension popup script
// NOTE: The popup closes as soon as the user clicks away (e.g. to the auth tab).
// Don't rely on the popup staying open for async flows. All session capture
// happens in the background service worker. The popup just reads storage on open.

const QOYL = "https://qoyl.live";

function $(id) { return document.getElementById(id); }

function openQoyl(path) {
  chrome.runtime.sendMessage({ type: "OPEN_QOYL", url: `${QOYL}${path}` });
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
}

function showSignedIn(session) {
  $("state-signed-out").style.display = "none";
  $("state-signed-in").style.display = "block";

  const email = session.qoyl_email ?? "";
  $("profile-email").textContent = email || "Signed in";
  $("avatar-initial").textContent = email ? email[0].toUpperCase() : "Q";

  const curl = session.qoyl_curl_type;
  $("profile-curl").textContent = curl
    ? `Curl type ${curl.toUpperCase()} · scores personalized`
    : "Complete your hair profile on Qoyl";
}

async function init() {
  const session = await getSession();
  if (session?.qoyl_access_token) {
    showSignedIn(session);
  } else {
    showSignedOut();
  }
}

// Sign in: open auth tab, then close the popup (window.close).
// Background service worker will capture the session when the callback page loads.
// User reopens the popup after signing in and will see the signed-in state.
$("btn-signin").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: `${QOYL}/auth?from=extension` });
  window.close();
});

$("btn-signup").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: `${QOYL}/auth?from=extension` });
  window.close();
});

$("btn-shelf").addEventListener("click", () => openQoyl("/dashboard"));
$("btn-style-match").addEventListener("click", () => openQoyl("/style-match"));

$("btn-signout").addEventListener("click", async () => {
  await clearSession();
  showSignedOut();
});

init();
