# SELLERGUARD v1.22 AURORA — HTML attribute guard

Public static bundle auditing now rejects inline HTML event handler attributes and scriptable URL schemes (`javascript:`, `vbscript:`, `data:`) in href/src/action/formaction/xlink:href, including numeric HTML entities for colons. Normal external navigation links remain allowed. The guard is defense-in-depth, not a substitute for browser CSP or server-side security review. No cloud operations are performed.

Validation: `npm test`, `npm run prepare:yandex`, repeat both from freshly extracted release ZIP. YDB storage remains disabled; previously exposed service-account key must be revoked.
