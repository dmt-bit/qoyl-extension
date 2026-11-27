// Retailer-specific DOM selectors and product extraction logic.
// Each entry describes how to pull the product name from a product page.
// Add new retailers here without touching content.js.

export const RETAILERS = [
  {
    name: "Amazon",
    hostname: /amazon\./,
    getProductName: () => {
      const title = document.getElementById("productTitle");
      if (title) return title.textContent?.trim() ?? null;
      // Mobile Amazon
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
    // Where to inject the badge — just above the add-to-cart button area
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
      const h1 = document.querySelector("h1.ProductMainSection__productName, h1[class*='productName'], .ProductDetail h1");
      return h1?.textContent?.trim() ?? null;
    },
    getBrandName: () => {
      const brand = document.querySelector(".ProductMainSection__brandName, [class*='brandName'], .brand-name");
      return brand?.textContent?.trim() ?? null;
    },
    getInjectTarget: () =>
      document.querySelector(".ProductMainSection__price, [class*='ProductAddToCart'], .product-add-to-bag") ??
      document.querySelector("h1"),
    injectPosition: "beforebegin",
  },
  {
    name: "Sally Beauty",
    hostname: /sallybeauty\.com/,
    getProductName: () => {
      const h1 = document.querySelector("h1.product-name, h1[itemprop='name'], .product-detail h1");
      return h1?.textContent?.trim() ?? null;
    },
    getBrandName: () => {
      const brand = document.querySelector(".product-brand, [class*='brand'], [itemprop='brand']");
      return brand?.textContent?.trim() ?? null;
    },
    getInjectTarget: () =>
      document.querySelector(".add-to-cart-btn, .product-add-to-cart, [class*='addToCart']") ??
      document.querySelector("h1"),
    injectPosition: "beforebegin",
  },
  {
    name: "Target",
    hostname: /target\.com/,
    getProductName: () => {
      const h1 = document.querySelector("[data-test='product-title'], h1[class*='Heading']");
      return h1?.textContent?.trim() ?? null;
    },
    getBrandName: () => {
      const brand = document.querySelector("[data-test='product-brand'], a[class*='brand']");
      return brand?.textContent?.trim() ?? null;
    },
    getInjectTarget: () =>
      document.querySelector("[data-test='addToCartButton'], [data-test='shippingBlock']") ??
      document.querySelector("h1"),
    injectPosition: "beforebegin",
  },
  {
    name: "Walmart",
    hostname: /walmart\.com/,
    getProductName: () => {
      const h1 = document.querySelector("h1[itemprop='name'], [class*='prod-ProductTitle'], h1.f3");
      return h1?.textContent?.trim() ?? null;
    },
    getBrandName: () => {
      const brand = document.querySelector("[class*='prod-brandName'], [itemprop='brand']");
      return brand?.textContent?.trim() ?? null;
    },
    getInjectTarget: () =>
      document.querySelector("[class*='prod-blitz-copy'], [class*='add-to-cart']") ??
      document.querySelector("h1"),
    injectPosition: "beforebegin",
  },
  {
    name: "CVS",
    hostname: /cvs\.com/,
    getProductName: () => {
      const h1 = document.querySelector("h1.productName, h1[class*='product-name'], .product-details h1");
      return h1?.textContent?.trim() ?? null;
    },
    getBrandName: () => null,
    getInjectTarget: () =>
      document.querySelector(".add-to-cart, [class*='addToCart']") ??
      document.querySelector("h1"),
    injectPosition: "beforebegin",
  },
  {
    name: "Walgreens",
    hostname: /walgreens\.com/,
    getProductName: () => {
      const h1 = document.querySelector("h1.product-name, h1[class*='productName'], #productTitle");
      return h1?.textContent?.trim() ?? null;
    },
    getBrandName: () => null,
    getInjectTarget: () =>
      document.querySelector(".add-to-cart-btn, [class*='AddToCart']") ??
      document.querySelector("h1"),
    injectPosition: "beforebegin",
  },
];

export function detectRetailer() {
  const hostname = window.location.hostname;
  return RETAILERS.find((r) => r.hostname.test(hostname)) ?? null;
}
