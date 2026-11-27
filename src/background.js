// Qoyl extension — service worker (background)
// MV3 service workers can go dormant between events, so ALL listeners
// must be registered at the top level (not inside callbacks/handlers).

import { RETAILER_CHAINS, COOLDOWN_MS, haversineMetres, isChainOpen } from "./retailers-geo.js";

const QOYL_AUTH_URL = "https://qoyl.live/auth?from=extension";
const QOYL_API = "https://www.qoyl.live/api";
const QOYL_ORIGINS = new Set(["https://qoyl.live", "https://www.qoyl.live"]);
const QOYL_CALLBACK_PATH = "/auth/extension-callback";
const STORAGE_KEYS = ["qoyl_access_token", "qoyl_refresh_token", "qoyl_user_id", "qoyl_curl_type", "qoyl_email"];

// Geo alarm fires every 5 minutes to check if the user is near a retailer.
const GEO_ALARM_NAME = "qoyl-geo-check";
const GEO_ALARM_PERIOD_MINUTES = 5;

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
  // Ensure the geo alarm is registered after install or update.
  registerGeoAlarm();
});

// ── Startup: re-register alarm after service worker restart ───────────────────

chrome.runtime.onStartup.addListener(registerGeoAlarm);

// ── Geo alarm: register (idempotent) ─────────────────────────────────────────

function registerGeoAlarm() {
  chrome.alarms.get(GEO_ALARM_NAME, (existing) => {
    if (!existing) {
      chrome.alarms.create(GEO_ALARM_NAME, {
        delayInMinutes: 1,
        periodInMinutes: GEO_ALARM_PERIOD_MINUTES,
      });
    }
  });
}

// Register immediately at module load (covers service worker restarts that
// don't fire onInstalled or onStartup).
registerGeoAlarm();

// ── Geo alarm handler ─────────────────────────────────────────────────────────

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === GEO_ALARM_NAME) {
    checkNearbyRetailers();
  }
});

// ── Geofencing core ───────────────────────────────────────────────────────────

async function checkNearbyRetailers() {
  // Must be signed in to get personalized recs.
  const session = await new Promise((resolve) =>
    chrome.storage.local.get(STORAGE_KEYS, resolve)
  );
  if (!session?.qoyl_access_token) return;

  // Request geolocation. Service workers can call the Geolocation API in
  // Chrome (supported since Chrome 120+). We use a one-shot getCurrentPosition.
  let position;
  try {
    position = await new Promise((resolve, reject) =>
      self.navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 10_000,
        maximumAge: 60_000,
      })
    );
  } catch (err) {
    // User may have denied location; silently skip.
    console.debug("[Qoyl geo] Location unavailable:", err?.message ?? err);
    return;
  }

  const { latitude: userLat, longitude: userLng } = position.coords;

  // Load store locations from the API — this avoids bundling a giant static
  // dataset in the extension and keeps the data fresh.
  let storeLocations;
  try {
    const res = await fetch(`${QOYL_API}/extension/store-locations`, {
      headers: { Authorization: `Bearer ${session.qoyl_access_token}` },
    });
    if (!res.ok) {
      console.debug("[Qoyl geo] Could not load store locations:", res.status);
      return;
    }
    storeLocations = await res.json(); // Array<{ chain, lat, lng }>
  } catch {
    console.debug("[Qoyl geo] Store locations fetch failed.");
    return;
  }

  // Load cooldown timestamps from storage.
  const cooldownKeys = RETAILER_CHAINS.map((c) => `qoyl_geo_last_${c.key}`);
  const cooldowns = await new Promise((resolve) =>
    chrome.storage.local.get(cooldownKeys, resolve)
  );

  // Check each known location against user position.
  for (const loc of storeLocations) {
    const chain = RETAILER_CHAINS.find(
      (c) => c.key === loc.chain || c.name.toLowerCase() === loc.chain.toLowerCase()
    );
    if (!chain) continue;

    const dist = haversineMetres(userLat, userLng, loc.lat, loc.lng);
    if (dist > chain.radius) continue;

    // Inside radius — check store hours.
    if (!isChainOpen(chain)) {
      console.debug(`[Qoyl geo] Near ${chain.name} but it's closed.`);
      continue;
    }

    // Check cooldown.
    const cooldownKey = `qoyl_geo_last_${chain.key}`;
    const lastFired = cooldowns[cooldownKey] ?? 0;
    if (Date.now() - lastFired < COOLDOWN_MS) {
      console.debug(`[Qoyl geo] ${chain.name} cooldown active.`);
      continue;
    }

    // All checks passed — fetch recommendations and fire notification.
    console.log(`[Qoyl geo] Detected entry into ${chain.name}. Fetching recs...`);
    await fireRetailerNotification(chain, session.qoyl_access_token);

    // Update cooldown.
    chrome.storage.local.set({ [cooldownKey]: Date.now() });

    // Only notify for one retailer per check to avoid flooding.
    break;
  }
}

async function fireRetailerNotification(chain, token) {
  let products = [];
  let curlType = null;

  try {
    const res = await fetch(`${QOYL_API}/extension/nearby-products`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ retailer: chain.key }),
    });

    if (res.ok) {
      const data = await res.json();
      products = data.products ?? [];
      curlType = data.curlType;
    }
  } catch {
    // Non-fatal — still fire a generic notification.
  }

  const topProduct = products[0];
  const title = `you're near ${chain.name}`;
  const topLine = topProduct
    ? `${topProduct.name} scores ${topProduct.score}/100 for your hair`
    : `see which products work for your hair type`;
  const body = curlType
    ? `${topLine} (${curlType} curl type)`
    : topLine;

  // Store the product list so the notification click handler can open the
  // right search URL without another API call.
  const notifId = `qoyl-retail-${chain.key}-${Date.now()}`;
  const pendingData = { chain: chain.key, products, curlType };
  chrome.storage.local.set({ [`qoyl_notif_${notifId}`]: pendingData });

  chrome.notifications.create(notifId, {
    type: "basic",
    iconUrl: "icons/icon-128.png",
    title,
    message: body,
    buttons: topProduct
      ? [{ title: "see your top picks →" }]
      : [{ title: "open qoyl →" }],
    priority: 2,
  });
}

// ── Notification click handlers ───────────────────────────────────────────────

chrome.notifications.onClicked.addListener((notifId) => {
  if (!notifId.startsWith("qoyl-retail-")) return;
  handleNotificationOpen(notifId);
});

chrome.notifications.onButtonClicked.addListener((notifId) => {
  if (!notifId.startsWith("qoyl-retail-")) return;
  handleNotificationOpen(notifId);
});

function handleNotificationOpen(notifId) {
  const storageKey = `qoyl_notif_${notifId}`;
  chrome.storage.local.get(storageKey, (data) => {
    const payload = data[storageKey];
    const topProduct = payload?.products?.[0];
    const url = topProduct
      ? topProduct.searchUrl
      : "https://qoyl.live/search";
    chrome.tabs.create({ url });
    chrome.notifications.clear(notifId);
    chrome.storage.local.remove(storageKey);
  });
}
