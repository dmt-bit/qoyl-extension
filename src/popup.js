// Qoyl extension popup script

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
  $("state-waiting").style.display = "none";
}

function showWaiting() {
  $("state-signed-out").style.display = "none";
  $("state-signed-in").style.display = "none";
  $("state-waiting").style.display = "block";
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

async function init() {
  const session = await getSession();
  if (session?.qoyl_access_token) {
    showSignedIn(session);
  } else {
    showSignedOut();
  }
}

// Poll for session after sign-in tab is opened
function waitForSession() {
  showWaiting();
  const interval = setInterval(async () => {
    const session = await getSession();
    if (session?.qoyl_access_token) {
      clearInterval(interval);
      showSignedIn(session);
    }
  }, 800);

  // Stop polling after 2 minutes
  setTimeout(() => clearInterval(interval), 120000);
}

// Wire up buttons
$("btn-signin").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.sendMessage({ type: "OPEN_SIGNIN" });
  waitForSession();
});

$("btn-signup").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.sendMessage({ type: "OPEN_SIGNIN" });
  waitForSession();
});

$("btn-shelf").addEventListener("click", () => openQoyl("/dashboard"));
$("btn-style-match").addEventListener("click", () => openQoyl("/style-match"));

$("btn-signout").addEventListener("click", async () => {
  await clearSession();
  showSignedOut();
});

init();
