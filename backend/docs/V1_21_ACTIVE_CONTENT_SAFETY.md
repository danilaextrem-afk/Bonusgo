# v1.21 — Public active-content boundary

The static-only showcase now fails closed if HTML includes external `script src`, `iframe src`, or `link href` URLs using `https://`, `http://` or protocol-relative `//`. This avoids loading third-party executable code, embedded pages, or remote styles without review. Ordinary outbound `<a href>` links are unaffected. The check is a release-time defense in depth, not a substitute for a browser-enforced Content Security Policy. No Yandex Cloud deployment or live YDB access was performed.
