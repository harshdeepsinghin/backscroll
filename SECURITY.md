# Security policy

## Reporting

Please email the maintainer privately rather than opening a public issue. If you
cannot find a private channel, open an issue titled "security contact requested"
with no details, and a private channel will be arranged.

Include what you can: affected version or commit, steps to reproduce, and the
impact you believe it has.

## Scope

BackScroll processes untrusted archives on-device. The threats that matter most:

- **Malicious archive contents** — oversized entries, zip bombs, path traversal,
  `javascript:` URLs, deeply nested JSON.
- **Data exfiltration** — any code path that can send export contents off-device.
- **Stored XSS** — message text and captions rendered into the UI.
- **Third-party privacy** — leaking other people's message content or contact data.

Reports in these areas are prioritised.

## Commitments

- We do not run analytics or telemetry, and we will not add them.
- The app's Content Security Policy blocks outbound connections by default.
- Fixes are shipped as soon as practical and credited unless you ask otherwise.
