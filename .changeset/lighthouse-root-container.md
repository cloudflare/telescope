---
"@corridora/cross-browser-test.agent": patch
---

Allow the separate Lighthouse Chromium process to start when running as root,
matching the existing capture browser policy. Keep sandboxing enabled for
non-root users.
