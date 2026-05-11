// FI MOM — DOM polling helper
// Content scripts share one global scope; namespace prevents collisions.
window.FiMom = window.FiMom || {};

/**
 * Poll for a CSS selector until found or timeout.
 * Returns first matching element, or null on timeout.
 */
window.FiMom.waitFor = function waitFor(selector, timeoutMs = 20000, intervalMs = 500) {
  return new Promise(resolve => {
    const found = document.querySelector(selector);
    if (found) { resolve(found); return; }

    const start = Date.now();
    const timer = setInterval(() => {
      const el = document.querySelector(selector);
      if (el) {
        clearInterval(timer);
        resolve(el);
      } else if (Date.now() - start >= timeoutMs) {
        clearInterval(timer);
        resolve(null);
      }
    }, intervalMs);
  });
};
