# Releases

This repository publishes two npm packages from an explicit file allowlist, with no source maps:

- `@o11/sdk`, the TypeScript client and o11 command, from the root folder.
- `@o11/seller`, the seller package, from `seller/`.

The Publish wallet SDK workflow runs on main with the npm-production environment. It uses a package-scoped OIDC credential for each package; no npm token is stored in GitHub. Set the repository variable NPM_PUBLISH_ENABLED to true after setup. Until then the workflow only reviews the packages without publishing.

Initial setup, once per package: an npm owner publishes the first reviewed version, then configures the package → Settings → Trusted publishing with organization o11-ai, repository o11-wallet-sdk, workflow publish.yml, environment npm-production, and direct publishing allowed. Until `@o11/seller` exists on npm, the workflow skips it with a warning and still publishes `@o11/sdk`.

Every later main update publishes each package's new version, or verifies that npm has identical contents for an existing one. Bump a package's version when its files change. To retry a failed release, rerun its workflow. To pause future publishing, set NPM_PUBLISH_ENABLED to false.

Local package review: `bun scripts/publish.ts --check`.
