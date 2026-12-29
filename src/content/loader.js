/**
 * Content script bootstrapper: dynamically imports the ESM content module.
 */
(async () => {
  try {
    const mod = await import(chrome.runtime.getURL('src/content/main.js'));
    await mod.bootLeetify();
  } catch (err) {
    console.error('[Leetify] Failed to load:', err);
  }
})();
