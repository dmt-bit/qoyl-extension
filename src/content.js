// Qoyl Hair Score — content script (bundled, no ES module imports)
// Runs on product pages at supported retailers. Detects the product,
// fetches a Qoyl score, and injects a badge near the add-to-cart button.

const QOYL_API = "https://www.qoyl.live/api/extension/score";
const BADGE_ID = "qoyl-score-badge";
const DEBOUNCE_MS = 800;

// ── Retailer detection (inlined from retailers.js) ────────────────────────────

const RETAILERS = [
  {
    name: "Amazon",
    hostname: /amazon\./,
    getProductName: () => {
      const title = document.getElementById("productTitle");
      if (title) return title.textContent?.trim() ?? null;
      const mTitle = document.querySelector("#title span");
      return mTitle?.textContent?.trim() ?? null;
    },
    getBrandName: () => {
      const byline = document.getElementById("bylineInfo");
      if (byline) {
        const text = byline.textContent?.trim() ?? "";
        return text.replace(/^(Visit the|Brand:|by)\s*/i, "").replace(/\s+Store$/, "").trim() || null;
      }
      return null;
    },
    getInjectTarget: () =>
      document.getElementById("addToCart_feature_div") ??
      document.getElementById("desktop_buybox") ??
      document.getElementById("rightCol"),
    injectPosition: "beforebegin",
  },
  {
    name: "Ulta",
    hostname: /ulta\.com/,
    getProductName: () => {
      // Ulta's h1 has two spans: brand in the first, product name in the
      // second (class Text-ds--title-5). Grab the title span specifically,
      // fall back to full h1 text with brand stripped if needed.
      const titleSpan = document.querySelector("h1 span[class*='title']");
      if (titleSpan?.textContent?.trim()) return titleSpan.textContent.trim();

      const h1 = document.querySelector("h1");
      if (!h1) return null;

      // If h1 has a link (brand) followed by more text, grab text after the link
      const link = h1.querySelector("a");
      if (link) {
        // Clone h1, remove the brand link span, return remaining text
        const clone = h1.cloneNode(true);
        clone.querySelectorAll("a, span:first-child").forEach((el) => {
          if (el.querySelector("a") || el.tagName === "A") el.remove();
        });
        const remaining = clone.textContent?.trim();
        if (remaining && remaining.length > 2) return remaining;
      }

      return h1.textContent?.trim() ?? null;
    },
    getBrandName: () => {
      // Brand is in the first span's link inside h1
      const brandLink = document.querySelector("h1 a[href*='/brand/']");
      if (brandLink?.textContent?.trim()) return brandLink.textContent.trim();
      const el =
        document.querySelector(".ProductMainSection__brandName") ??
        document.querySelector("[class*='brandName']") ??
        document.querySelector(".brand-name");
      return el?.textContent?.trim() ?? null;
    },
    getInjectTarget: () =>
      document.querySelector("[class*='ProductAddToCart']") ??
      document.querySelector("[class*='AddToCart']") ??
      document.querySelector(".product-add-to-bag") ??
      document.querySelector("[class*='ProductMainSection__price']") ??
      document.querySelector("[class*='price']") ??
      document.querySelector("h1"),
    injectPosition: "beforebegin",
  },
  {
    name: "Sally Beauty",
    hostname: /sallybeauty\.com/,
    getProductName: () => {
      const el =
        document.querySelector("h1.product-name") ??
        document.querySelector("h1[itemprop='name']") ??
        document.querySelector(".product-detail h1") ??
        document.querySelector("h1");
      return el?.textContent?.trim() ?? null;
    },
    getBrandName: () => {
      // Sally puts brand only in <title> as "Brand ProductName | Sally Beauty"
      // The on-page .product-brand-pdp-by-sm contains the product line, not the brand.
      const productName = document.querySelector("h1.product-name")?.textContent?.trim() ?? "";
      const titleText = document.title ?? "";
      // Title format: "Brand ProductName | ..." — strip everything after " | "
      const beforePipe = titleText.split("|")[0].trim();
      if (productName && beforePipe.endsWith(productName)) {
        const brand = beforePipe.slice(0, beforePipe.length - productName.length).trim();
        if (brand) return brand;
      }
      return null;
    },
    // Inject above the price block — ".prices" is reliable on Sally PDP pages
    getInjectTarget: () =>
      document.querySelector(".prices") ??
      document.querySelector(".product-price") ??
      document.querySelector("h1.product-name") ??
      document.querySelector("h1"),
    injectPosition: "beforebegin",
  },
  {
    name: "Target",
    hostname: /target\.com/,
    getProductName: () => {
      const el =
        document.querySelector("[data-test='product-title']") ??
        document.querySelector("h1[class*='Heading']");
      return el?.textContent?.trim() ?? null;
    },
    getBrandName: () => {
      const el =
        document.querySelector("[data-test='product-brand']") ??
        document.querySelector("a[class*='brand']");
      return el?.textContent?.trim() ?? null;
    },
    getInjectTarget: () =>
      document.querySelector("[data-test='addToCartButton']") ??
      document.querySelector("[data-test='shippingBlock']") ??
      document.querySelector("h1"),
    injectPosition: "beforebegin",
  },
  {
    name: "Walmart",
    hostname: /walmart\.com/,
    getProductName: () => {
      const el =
        document.querySelector("h1[itemprop='name']") ??
        document.querySelector("[class*='prod-ProductTitle']") ??
        document.querySelector("h1.f3");
      return el?.textContent?.trim() ?? null;
    },
    getBrandName: () => {
      const el =
        document.querySelector("[class*='prod-brandName']") ??
        document.querySelector("[itemprop='brand']");
      return el?.textContent?.trim() ?? null;
    },
    getInjectTarget: () =>
      document.querySelector("[class*='prod-blitz-copy']") ??
      document.querySelector("[class*='add-to-cart']") ??
      document.querySelector("h1"),
    injectPosition: "beforebegin",
  },
  {
    name: "CVS",
    hostname: /cvs\.com/,
    getProductName: () => {
      const el =
        document.querySelector("h1.productName") ??
        document.querySelector("h1[class*='product-name']") ??
        document.querySelector(".product-details h1");
      return el?.textContent?.trim() ?? null;
    },
    getBrandName: () => null,
    getInjectTarget: () =>
      document.querySelector(".add-to-cart") ??
      document.querySelector("[class*='addToCart']") ??
      document.querySelector("h1"),
    injectPosition: "beforebegin",
  },
  {
    name: "Walgreens",
    hostname: /walgreens\.com/,
    getProductName: () => {
      const el =
        document.querySelector("h1.product-name") ??
        document.querySelector("h1[class*='productName']") ??
        document.querySelector("#productTitle");
      return el?.textContent?.trim() ?? null;
    },
    getBrandName: () => null,
    getInjectTarget: () =>
      document.querySelector(".add-to-cart-btn") ??
      document.querySelector("[class*='AddToCart']") ??
      document.querySelector("h1"),
    injectPosition: "beforebegin",
  },
];

function detectRetailer() {
  const hostname = window.location.hostname;
  return RETAILERS.find((r) => r.hostname.test(hostname)) ?? null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function getTierColor(tier) {
  if (tier === "green") return { bg: "#F0FAF0", border: "#4CAF50", text: "#2E7D32", dot: "#4CAF50" };
  if (tier === "amber") return { bg: "#FFF8F0", border: "#C8A86A", text: "#8B6914", dot: "#C8A86A" };
  return                       { bg: "#FFF5F5", border: "#E57373", text: "#C62828", dot: "#E57373" };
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
          <a href="https://qoyl.live/search?q=${encodeURIComponent(productName ?? "")}" target="_blank" class="qoyl-link">Full breakdown →</a>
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


  let target = retailer.getInjectTarget();
  if (!target) {
    await new Promise((r) => setTimeout(r, 1200));
    target = retailer.getInjectTarget();
  }
  if (!target) return;

  const position = retailer.injectPosition ?? "beforebegin";

  renderLoading(target, position);

  // Do NOT re-query the inject target after inserting the loading badge —
  // the DOM shift can cause the selector to return null or the badge itself.
  // Reuse the same `target` reference throughout.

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
      renderSignIn(target, position);
      return;
    }

    if (!res.ok) {
      renderError(target, position);
      return;
    }

    const data = await res.json();
    renderScore(target, position, { ...data, curType: curlType ?? data.curlType });
  } catch {
    renderError(target, position);
  }
}

// ── Entry point ───────────────────────────────────────────────────────────────

let debounceTimer = null;
let lastUrl = location.href;
let runInProgress = false;  // prevent concurrent runs from stomping each other

async function runOnce() {
  if (runInProgress) return;
  runInProgress = true;
  try {
    await run();
  } finally {
    runInProgress = false;
  }
}

function scheduleRun() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(runOnce, DEBOUNCE_MS);
}

scheduleRun();

const observer = new MutationObserver(() => {
  // If the badge is already on the page, Ulta's React DOM churn is not our
  // concern — don't re-run just because something else changed.
  if (document.getElementById(BADGE_ID)) return;
  // If a run is already in flight, the badge will appear shortly — skip.
  if (runInProgress) return;

  // Only re-run when the URL actually changes (SPA navigation).
  if (location.href !== lastUrl) {
    lastUrl = location.href;
    scheduleRun();
  }
});

observer.observe(document.body, { childList: true, subtree: true });
