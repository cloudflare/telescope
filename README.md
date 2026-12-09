# Cross Browser Test (CBT)

CBT runs browser performance tests and renders the resulting metrics,
screenshots, and HTTP Archive timelines. It is built on Telescope by
Cloudflare. The original Cloudflare work and its licenses are retained in the
agent and Waterfall packages.

- [Web UI](packages/web/README.md) uses SvelteKit and Corridora components.
- [Agent and CLI](packages/telescope/README.md) runs and stores browser tests.
- [Waterfall](packages/waterfall/README.md) renders HAR timelines.

## Build and validate

Use Node 24 or the compatible version declared in each workspace. Build from
the root with `npm ci --ignore-scripts` and `npm run build`. Install the browsers
required by your environment separately using the pinned Playwright version.

Run `npm test -w packages/waterfall`, `npm test -w packages/telescope`, and
`npm test -w packages/web`. The web package has separate account, history, and
mounted location HTTP checks. For the optional browser RUM check, supply a
trusted prebuilt RUM bundle as `CBT_TEST_RUM_BUNDLE`.

Open the live-site development interface with `npm run dev -w packages/web`. It
uses the sibling Corridora dashboard for central CBT pages and this package for
the managed Run Test form, with isolated local fixture data. See the [web guide](packages/web/README.md)
for setup. `npm run dev:standalone -w packages/web` retains the isolated app and
`/preview/cbt/result` synthetic report. Start the built Node bundle with
`npm start -w packages/web`.

## Release and deploy

Use the versioned package artifacts from the workspace builds. Inspect each
npm tarball and its runtime dependencies before release. Start the web package
with `cbt-web` and use the `telescope` CLI for agent/controller workflows. Keep
mount paths and controller/account settings in the deployment environment.
Browser binaries and credentials are provisioned on the runner hosts.

See the [public CBT documentation](https://corridora.ai/docs/cbt) for product usage.

## License

Cross Browser Test, including Corridora changes, the agent, Waterfall, and the
CBT web app, is licensed under the [Apache License, Version 2.0](LICENSE),
matching [Telescope](https://github.com/cloudflare/telescope/blob/main/LICENSE).
Upstream copyright and attribution are preserved in [NOTICE](NOTICE). Third-party
components retain their own licenses; see [3rd-party.md](3rd-party.md).
