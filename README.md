# Qoyl Hair Score — Chrome Extension

Shows your personalized Qoyl hair score on any supported product page as you shop.

## Supported retailers (v1)
- Amazon
- Ulta Beauty
- Sally Beauty
- Target
- Walmart
- CVS
- Walgreens

## Development setup

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer mode** (top right toggle)
3. Click **Load unpacked** and select this folder
4. The extension icon appears in your toolbar

No build step required — this is vanilla JS/CSS (Manifest V3).

## How it works

1. User installs the extension and signs in to their Qoyl account
2. On any supported product page, the content script detects the product name
3. It calls `POST https://qoyl.live/api/extension/score` with the product name
4. The API looks up the product in Qoyl's catalog and scores it against the user's hair profile
5. A score badge is injected just above the add-to-cart button

## Auth flow

The extension stores the Qoyl access token in `chrome.storage.local` after sign-in.
The token is passed as a `Bearer` header on each score request so scores are
personalized to the user's curl type and porosity.

Scores work without auth too — they just show a generic compatibility rating
rather than a personalized one.

## Files

```
manifest.json         Chrome extension manifest (v3)
popup.html            Toolbar popup UI
src/
  popup.js            Popup logic (sign-in state, navigation)
  content.js          Injected on product pages — badge rendering
  background.js       Service worker — auth relay, install handler
  retailers.js        DOM selectors per retailer (add new ones here)
  badge.css           Badge styles (injected alongside content.js)
icons/
  icon-16.png         (copy from qoyl-beta/public/icons/icon-192.png and resize)
  icon-48.png
  icon-128.png
```

## Adding a new retailer

Edit `src/retailers.js` and add an entry to the `RETAILERS` array:

```js
{
  name: "New Retailer",
  hostname: /newretailer\.com/,
  getProductName: () => document.querySelector("h1.product-title")?.textContent?.trim() ?? null,
  getBrandName: () => null,
  getInjectTarget: () => document.querySelector(".add-to-cart"),
  injectPosition: "beforebegin",
}
```

Also add the hostname to `host_permissions` in `manifest.json` and the URL
pattern to the `content_scripts.matches` array.

## Publishing to Chrome Web Store

1. Zip the extension folder (exclude `.git`, `node_modules`, `README.md`)
2. Go to [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
3. Pay the one-time $5 developer fee if not already done
4. Upload the zip, fill in store listing, submit for review (~1-3 weeks)

## API endpoint

The extension calls `POST https://qoyl.live/api/extension/score`.
See `qoyl-beta/app/api/extension/score/route.ts` for the implementation.
