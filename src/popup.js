// Qoyl extension popup
// Sign-in flow: email input directly in the popup — no tabs opened, no redirects.
// POSTs to qoyl.live/api/auth/extension-token, gets access_token back, saves to
// chrome.storage.local, shows signed-in state.

const QOYL = "https://www.qoyl.live";
const API_ENDPOINT = `${QOYL}/api/auth/extension-token`;

function $(id) { return document.getElementById(id); }

function openQoyl(path) {
  chrome.tabs.create({ url: `${QOYL}${path}` });
}

async function getSession() {
  return new Promise((resolve) =>
    chrome.runtime.sendMessage({ type: "GET_SESSION" }, resolve)
  );
}

async function saveSession(data) {
  return new Promise((resolve) =>
    chrome.runtime.sendMessage({ type: "SAVE_SESSION", data }, resolve)
  );
}

async function clearSession() {
  return new Promise((resolve) =>
    chrome.runtime.sendMessage({ type: "CLEAR_SESSION" }, resolve)
  );
}

function showSignIn() {
  $("state-signin").style.display = "block";
  $("state-signed-in").style.display = "none";
  $("error-msg").style.display = "none";
  $("error-msg").textContent = "";
  $("btn-signin").disabled = false;
  $("btn-signin").textContent = "Sign In";
}

function showSignedIn(session) {
  $("state-signin").style.display = "none";
  $("state-signed-in").style.display = "block";

  const email = session.qoyl_email ?? "";
  $("profile-email").textContent = email || "Signed in";
  $("avatar-initial").textContent = email ? email[0].toUpperCase() : "Q";

  const curl = session.qoyl_curl_type;
  $("profile-curl").textContent = curl
    ? `Curl type ${curl.toUpperCase()} · scores personalized`
    : "Complete your hair profile on Qoyl";
}

function showError(msg) {
  const el = $("error-msg");
  el.textContent = msg;
  el.style.display = "block";
  $("btn-signin").disabled = false;
  $("btn-signin").textContent = "Sign In";
}

async function signIn() {
  const emailInput = $("email-input");
  const email = emailInput.value.trim().toLowerCase();

  if (!email || !email.includes("@")) {
    showError("Please enter a valid email address.");
    return;
  }

  $("btn-signin").disabled = true;
  $("btn-signin").textContent = "Signing in…";
  $("error-msg").style.display = "none";

  try {
    const res = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });

    const data = await res.json();

    if (!res.ok || !data.access_token) {
      showError(data.error ?? "Sign-in failed. Please try again.");
      return;
    }

    // Build the session object the extension uses
    const session = {
      qoyl_access_token: data.access_token,
      qoyl_refresh_token: data.refresh_token ?? "",
      qoyl_user_id: data.user?.id ?? "",
      qoyl_email: data.user?.email ?? email,
      qoyl_curl_type: "",
    };

    await saveSession(session);
    showSignedIn(session);
  } catch (err) {
    console.error("[Qoyl popup] sign-in error:", err);
    showError("Could not reach Qoyl. Check your connection and try again.");
  }
}

// Wire up buttons
$("btn-signin").addEventListener("click", (e) => {
  e.preventDefault();
  signIn();
});

$("email-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") signIn();
});

$("btn-shelf").addEventListener("click", () => openQoyl("/dashboard"));
$("btn-style-match").addEventListener("click", () => openQoyl("/style-match"));

$("btn-signout").addEventListener("click", async () => {
  await clearSession();
  showSignIn();
});

// Init: check for existing session
async function init() {
  const session = await getSession();
  if (session?.qoyl_access_token) {
    showSignedIn(session);
  } else {
    showSignIn();
  }
}

init();
