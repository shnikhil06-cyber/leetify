import { LANGUAGES } from '../shared/languages.js';
import { getSettings, saveSettings } from '../shared/storage.js';

async function initPopup() {
  const settings = await getSettings();

  const enabledToggle = document.getElementById('enabled-toggle');
  const themeSelect = document.getElementById('theme-select');
  const langSelect = document.getElementById('lang-select');
  const runnerSelect = document.getElementById('runner-select');
  const autoSplitToggle = document.getElementById('autosplit-toggle');
  const localDot = document.getElementById('local-dot');
  const localText = document.getElementById('local-text');

  for (const l of LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = l.id;
    opt.textContent = l.label;
    langSelect.appendChild(opt);
  }

  enabledToggle.checked = settings.enabled !== false;
  themeSelect.value = settings.theme || 'dark';
  langSelect.value = settings.defaultLanguage || 'cpp20';
  runnerSelect.value = settings.runnerMode || 'auto';
  autoSplitToggle.checked = settings.autoSplitExamples !== false;

  enabledToggle.addEventListener('change', () => saveSettings({ enabled: enabledToggle.checked }));
  themeSelect.addEventListener('change', () => saveSettings({ theme: themeSelect.value }));
  langSelect.addEventListener('change', () => saveSettings({ defaultLanguage: langSelect.value }));
  runnerSelect.addEventListener('change', () => saveSettings({ runnerMode: runnerSelect.value }));
  autoSplitToggle.addEventListener('change', () =>
    saveSettings({ autoSplitExamples: autoSplitToggle.checked })
  );

  chrome.runtime.sendMessage(
    { type: 'CHECK_LOCAL_RUNNER', localRunnerUrl: settings.localRunnerUrl },
    (resp) => {
      if (chrome.runtime.lastError || !resp?.connected) {
        localDot.classList.remove('ok');
        localText.textContent = 'Local Runner offline (using cloud / browser runners)';
      } else {
        localDot.classList.add('ok');
        const active = Object.entries(resp.compilers || {})
          .filter(([, ok]) => ok)
          .map(([k]) => k)
          .slice(0, 4);
        localText.textContent = `Local Runner connected (${active.join(', ') || 'ready'})`;
      }
    }
  );
}

initPopup();
