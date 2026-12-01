# Qoyl Hair Score — Chrome Extension

Chrome extension that shows a personalized Qoyl hair score on product pages while you shop, so you can see whether a product is a match for your hair before you buy.

Qoyl is a beauty intelligence platform for indie hair care. Style Match, score reports, and checkout are live on the web app. This extension brings the score to Amazon, Ulta Beauty, Sally Beauty, Target, Walmart, CVS, and Walgreens.

## Features

- **Score badge on product pages.** The extension reads the product name (and the brand, when the page has one), asks Qoyl for a score, and injects a badge near the add-to-cart button. Results are shown as a score out of 100 in three tiers: great match, decent match, or poor match. A “Full breakdown” link opens the product on Qoyl. If the product is not in the catalog yet, the badge says so and links to search.
- **Sign in from the toolbar.** Enter the email on your Qoyl account in the popup to personalize scores. Once signed in, the popup shows your email and curl type (if your hair profile is complete) and links out to Style Match and your Qoyl dashboard.
- **Nearby-store notifications.** If you are signed in and have allowed location access, the extension periodically checks whether you are near an Ulta, Sally Beauty, Target, Walmart, CVS, or Walgreens that is likely open, and can notify you with a product recommendation for your hair. Notifications are limited so they do not fire repeatedly for the same store.

## How it works

Manifest V3 Chrome extension written in vanilla JavaScript and CSS. There is no build step.

- A content script runs on supported retailer product pages, detects the product, and `POST`s to `https://www.qoyl.live/api/extension/score`. When you are signed in, the request includes your account token so the score can be personalized to your hair profile.
- The toolbar popup signs in via `https://www.qoyl.live/api/auth/extension-token` and stores the session in `chrome.storage.local`.
- A background service worker holds the session and, for signed-in users, can check location, call Qoyl’s store-location and nearby-product APIs, and show a Chrome notification.

The consumer web app is in [qoyl-beta](https://github.com/dmt-bit/qoyl-beta). The brand-facing app is in [qoyl-business](https://github.com/dmt-bit/qoyl-business).

## Install and run locally

1. Open Chrome and go to `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this folder.
4. The Qoyl icon appears in the toolbar. Pin it if you want it visible.
5. Open a product page at a supported retailer, or click the icon and sign in with your Qoyl email.

Chrome may ask for location and notification permission when those features run.

## Status

Version 1.0.0. Load this folder unpacked to run it in Chrome. The repo does not document a Chrome Web Store listing.

## Links

- Live product: [https://qoyl.live](https://qoyl.live)
- Case study: [https://www.dailytwine.xyz/case-study-qoyl.html](https://www.dailytwine.xyz/case-study-qoyl.html)
