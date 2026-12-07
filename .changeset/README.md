# Changesets

This repository uses [changesets](https://github.com/changesets/changesets) to manage versioning and publishing.

## Adding a changeset

When making changes that should result in a version bump, run:

```bash
npm run changeset
```

This will open an interactive prompt to:
1. Select which packages are affected
2. Choose the semver bump type (patch, minor, major)
3. Write a summary of the changes

## Versioning

When ready to release, the release workflow will:
1. Consume all pending changesets
2. Update package versions
3. Update CHANGELOG.md files
4. Publish only `@corridora/waterfall` and `@corridora/cross-browser-test.agent` to npm

The web app is still versioned with its dependencies, but is released separately.
`npm run release` uses an explicit allowlist; do not replace it with an unfiltered
`changeset publish`, which also publishes the web app. Existing registry versions
are skipped, and registry/authentication errors stop the release.

CI installs only the release workspaces and root tooling:

```bash
npm ci --ignore-scripts --workspace packages/telescope --workspace packages/waterfall --include-workspace-root
```

This avoids the web app's unpublished design-system dependency. A full-root install
still needs that dependency to be available. Lifecycle scripts are skipped so CI
can provision the matching Playwright browsers separately.

## npm setup

An npm organization owner must grant the publishing maintainer access to the
`@corridora` scope. The maintainer needs an npm account with 2FA enabled. If a
package does not yet exist, arrange its initial authenticated publication before
configuring its package settings.

Configure a GitHub Actions trusted publisher in **each** package's npm settings:

- Organization or user: `corridora`
- Repository: `app.cross-browser-test`
- Workflow filename: `release.yml`
- Environment: leave empty (this workflow does not declare one)
- Allowed actions: enable direct `npm publish`

The workflow runs on GitHub-hosted runners with Node 24, npm 11, and
`id-token: write`. It uses OIDC and does not require an `NPM_TOKEN` secret.
Complete a successful publication within two days of creating the trusted
publisher, or npm requires it to be recreated. See
[npm trusted publishing](https://docs.npmjs.com/trusted-publishers/).

Both packages enable provenance, so normal releases run through GitHub Actions.
An initial local publication must explicitly disable provenance for that publish.
Keep the public repository URL and workspace directory in each package manifest.

GitHub must also allow Actions to create pull requests for the Changesets version
PR. After merging that PR, the workflow publishes the two allowed packages. It can
also be rerun manually on `main` after the external npm setup is complete.

## Manual version bump

To apply pending version bumps locally:

```bash
npm run version-packages
```
