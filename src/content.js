// Qoyl Hair Score — content script
// Runs on product pages at supported retailers. Detects the product,
// fetches a Qoyl score, and injects a badge near the add-to-cart button.

import { detectRetailer } from "./retailers.js";

const QOYL_API = "https://qoyl.live/api/extension/score";
const BADGE_ID = "qoyl-score-badge";
const DEBOUNCE_MS = 800; // wait for SPAs to settle

// ── Helpers ──────────────────────────────────────────────────────────────────

function getTierColor(tier) {
  if (tier === "green")  return { bg: "#F0FAF0", border: "#4CAF50", text: "#2E7D32", dot: "#4CAF50" };
  if (tier === "amber")  return { bg: "#FFF8F0", border: "#C8A86A", text: "#8B6914", dot: "#C8A86A" };
  return                        { bg: "#FFF5F5", border: "#E57373", text: "#C62828", dot: "#E57373" };
}

function getTierLabel(tier, score) {
  if (tier === "green") return `Great match · ${score}/100`;
  if (tier === "amber") return `Decent match · ${score}/100`;
  return `Poor match · ${score}/100`;
}

function getTierSublabel(tier) {
  if (tier === "green") return "Works well for your hair type";
  if (tier === "amber") return "May work — check the ingredients";
  return "Not recommended for your hair type";
}

// ── Badge rendering ───────────────────────────────────────────────────────────

function removeBadge() {
  document.getElementById(BADGE_ID)?.remove();
}

function renderLoading(target, position) {
  removeBadge();
  const el = document.createElement("div");
  el.id = BADGE_ID;
  el.innerHTML = `
    <div class="qoyl-badge qoyl-loading">
      <div class="qoyl-logo-row">
        <span class="qoyl-wordmark">qoyl</span>
        <span class="qoyl-pill qoyl-pill--loading">Scoring…</span>
      </div>
    </div>
  `;
  target.insertAdjacentElement(position, el);
}

function renderScore(target, position, data) {
  removeBadge();
  const { score, tier, productName, curType, notInCatalog } = data;
  const colors = getTierColor(tier);

  const el = document.createElement("div");
  el.id = BADGE_ID;

  if (notInCatalog) {
    el.innerHTML = `
      <div class="qoyl-badge" style="border-color:#E8E0D5">
        <div class="qoyl-logo-row">
          <a href="https://qoyl.live" target="_blank" class="qoyl-wordmark">qoyl</a>
          <span class="qoyl-pill" style="background:#F5F0EA;color:#9A8E82">Not in catalog yet</span>
        </div>
        <p class="qoyl-sub">We don't have this product yet. <a href="https://qoyl.live/search" target="_blank" class="qoyl-link">Search on Qoyl →</a></p>
      </div>
    `;
  } else {
    el.innerHTML = `
      <div class="qoyl-badge" style="background:${colors.bg};border-color:${colors.border}">
        <div class="qoyl-logo-row">
          <a href="https://qoyl.live" target="_blank" class="qoyl-wordmark">qoyl</a>
          <span class="qoyl-score-pill" style="background:${colors.dot};color:#fff">${score}</span>
          <span class="qoyl-tier-label" style="color:${colors.text}">${getTierLabel(tier, score)}</span>
        </div>
        <p class="qoyl-sub" style="color:${colors.text}">${getTierSublabel(tier)}${curType ? ` for <strong>${curType}</strong>` : ""}</p>
        <div class="qoyl-actions">
          <a href="https://qoyl.live/search?q=${encodeURIComponent(productName ?? '')}" target="_blank" class="qoyl-link">Full breakdown →</a>
          <a href="https://qoyl.live/store/checkout" target="_blank" class="qoyl-link">Add to Qoyl cart</a>
        </div>
      </div>
    `;
  }

  target.insertAdjacentElement(position, el);
}

function renderSignIn(target, position) {
  removeBadge();
  const el = document.createElement("div");
  el.id = BADGE_ID;
  el.innerHTML = `
    <div class="qoyl-badge" style="border-color:#E8E0D5">
      <div class="qoyl-logo-row">
        <a href="https://qoyl.live" target="_blank" class="qoyl-wordmark">qoyl</a>
        <span class="qoyl-pill" style="background:#F5F0EA;color:#9A8E82">Sign in for your score</span>
      </div>
      <p class="qoyl-sub"><a href="https://qoyl.live/auth" target="_blank" class="qoyl-link">Sign in to Qoyl</a> to see how this product matches your hair type.</p>
    </div>
  `;
  target.insertAdjacentElement(position, el);
}

function renderError(target, position) {
  removeBadge();
  const el = document.createElement("div");
  el.id = BADGE_ID;
  el.innerHTML = `
    <div class="qoyl-badge" style="border-color:#E8E0D5">
      <div class="qoyl-logo-row">
        <a href="https://qoyl.live" target="_blank" class="qoyl-wordmark">qoyl</a>
        <span class="qoyl-pill" style="background:#FFF5F5;color:#C62828">Couldn't load score</span>
      </div>
    </div>
  `;
  target.insertAdjacentElement(position, el);
}

// ── Core logic ────────────────────────────────────────────────────────────────

async function getSession() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["qoyl_user_id", "qoyl_curl_type", "qoyl_access_token"], resolve);
  });
}

async function run() {
  const retailer = detectRetailer();
  if (!retailer) return;

  const productName = retailer.getProductName();
  if (!productName || productName.length < 3) return;

  const brandName = retailer.getBrandName?.() ?? null;

  // Wait for inject target — some SPAs render it late
  let target = retailer.getInjectTarget();
  if (!target) {
    await new Promise((r) => setTimeout(r, 1200));
    target = retailer.getInjectTarget();
  }
  if (!target) return;

  const position = retailer.injectPosition ?? "beforebegin";

  // Show loading state immediately
  renderLoading(target, position);

  // Re-resolve target after inserting loading badge (DOM may shift)
  const freshTarget = retailer.getInjectTarget() ?? target;

  try {
    const session = await getSession();
    const { qoyl_access_token: token, qoyl_curl_type: curlType } = session;

    const res = await fetch(QOYL_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ productName, brandName }),
    });

    if (res.status === 401) {
      renderSignIn(freshTarget, position);
      return;
    }

    if (!res.ok) {
      renderError(freshTarget, position);
      return;
    }

    const data = await res.json();
    renderScore(freshTarget, position, { ...data, curType: curlType ?? data.curlType });
  } catch {
    renderError(freshTarget, position);
  }
}

// ── Entry point ───────────────────────────────────────────────────────────────
// Debounce handles SPAs where the URL changes without a full page load
// (Amazon, Target). MutationObserver watches for major DOM changes.

let debounceTimer = null;
let lastUrl = location.href;

function scheduleRun() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(run, DEBOUNCE_MS);
}

// Initial run
scheduleRun();

// SPA navigation detection
const observer = new MutationObserver(() => {
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    removeBadge();
    scheduleRun();
  }
});

observer.observe(document.body, { childList: true, subtree: true });
