# SELLERGUARD v1.18 — Public bundle binary safety

Public Yandex Object Storage bundle audit now decodes files with a fatal UTF-8 decoder. Invalid UTF-8 is rejected, rather than silently replaced with U+FFFD. NUL and forbidden control characters in files with allowed extensions are rejected. This prevents a binary payload from passing as a text asset. Valid Cyrillic UTF-8 remains accepted.

Tests added: malformed UTF-8, NUL, valid Cyrillic. No cloud deployment or real-data handling. Source remains SQLite-backed; YDB live storage adapter is not implemented.

Run `npm test` and `npm run prepare:yandex`. Publication remains opt-in and requires cloud credentials configured outside source files. Rotate previously disclosed service-account key before use.
