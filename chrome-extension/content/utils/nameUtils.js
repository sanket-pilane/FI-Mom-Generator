// FI MOM — shared name utilities for scrapers
window.FiMom = window.FiMom || {};

(function () {
  function dedupeRepeatedName(value) {
    const trimmed = String(value || '').replace(/\s+/g, ' ').trim();
    if (!trimmed) return trimmed;

    const tokens = trimmed.split(' ');
    if (tokens.length < 2) return trimmed;

    for (let k = Math.min(4, tokens.length); k >= 2; k--) {
      if (tokens.length % k !== 0) continue;
      const seg = tokens.length / k;
      const first = tokens.slice(0, seg).join(' ').toLowerCase();
      let allMatch = true;
      for (let i = 1; i < k; i++) {
        const next = tokens.slice(i * seg, (i + 1) * seg).join(' ').toLowerCase();
        if (next !== first) { allMatch = false; break; }
      }
      if (allMatch) return tokens.slice(0, seg).join(' ');
    }

    return trimmed;
  }

  function normalizeNameKey(value) {
    return dedupeRepeatedName(String(value || ''))
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  window.FiMom.nameUtils = { dedupeRepeatedName, normalizeNameKey };
})();
