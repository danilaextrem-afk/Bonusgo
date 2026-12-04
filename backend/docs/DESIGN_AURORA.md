# SELLERGUARD Aurora v1.6 — visual redesign

This is a redesign of v1.5. The financial engine, server endpoints, and underlying data calculations remain unchanged. No new payment systems or production deployment are claimed.

## Design system
- Marketplace-inspired, independently designed color system: violet / plum / magenta + cobalt blue. This is not an official affiliation with Wildberries or Ozon.
- Marketing site: dark indigo canvas, luminous purple-blue gradient, light dashboard preview.
- Public demo: deep indigo sidebar, light porcelain workspace, violet-to-blue analytic charts, clean data tables.
- Authenticated dashboard, SEO pages, calculator and auth modal updated via a shared color override.
- Responsive mobile and desktop layouts, visible keyboard focus, reduced-motion handling.

## Files changed
- `public/premium-theme.css`: marketing, workspace, SEO visual design.
- `public/demo-premium.css`: live demo visual design.
- `public/index.html` and `public/demo.html`: new CSS links, color and content adjustments.
- `public/favicon.svg`: new gradient identity.
- `SELLERGUARD-DEMO-OFFLINE.html`: self-contained synthetic-data preview.

## Local checks
`npm test` runs the server and calculation tests; browser E2E checks need to be run independently. See README and docs for caveats. Real bank and marketplace reports are not approved for upload into this test environment.
