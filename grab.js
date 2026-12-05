// Runs before Bale's miniapp.js: keep the bot's option list (#hm=...) even if the SDK rewrites location.hash.
window.__hugHash = location.hash;
