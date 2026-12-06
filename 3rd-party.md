# 3rd Party Notices

This file maintains third-party acknowledgements for Cross Browser Test (CBT),
which is built on Telescope by Cloudflare, and its documentation.

## Lighthouse and Chrome Launcher

The optional CBT audit uses Lighthouse **13.6.0** and Chrome Launcher **1.2.3**.
Both are distributed under Apache-2.0. Preserve the upstream license and
copyright notices with agent distributions. Raw audit output is saved privately;
CBT reports render normalized scores and selected remediation text.

- [Lighthouse source and license](https://github.com/GoogleChrome/lighthouse)
- [Chrome Launcher source and license](https://github.com/GoogleChrome/chrome-launcher)

## CO₂.js and Sustainable Web Design Model

Corridora's central result index uses **@tgwf/co2 0.19.0**, pinned with SWD model
version 4, to estimate emissions from observed transfer bytes. The code is
Apache-2.0. The package includes separately licensed datasets; preserve the
complete package LICENSE. The default model uses global intensity assumptions;
CBT does not fetch hosting status or send tested URLs to a carbon provider.

- [Green Web Foundation CO₂.js](https://github.com/thegreenwebfoundation/co2.js)
- [Code and dataset license notices](https://github.com/thegreenwebfoundation/co2.js/blob/main/LICENSE)
- [SWD model methodology](https://sustainablewebdesign.org/estimating-digital-emissions/)

The bundled average intensity data is attributed to Ember Climate, and the
marginal intensity data to the Green Web Foundation, under CC-BY-SA. Bundled Electricity Maps data has separate ODbL
terms. See the package license for attribution, source, and redistribution
requirements. The CBT panel labels the model, library version, assumptions,
and coverage with every estimate.

## WPT result importer ZIP libraries

The Corridora API's saved-result importer uses **yauzl 3.4.0** for ZIP reading
and **yazl 3.3.1** for deterministic directory packaging. Both are MIT licensed,
copyright (c) 2014 Josh Wolfe. Preserve the complete upstream MIT license files
and bundled dependency notices with distributions. These dependencies belong
to the Corridora API; they are not added to the Telescope agent package.

- [yauzl source and license](https://github.com/thejoshwolfe/yauzl/blob/master/LICENSE)
- [yazl source and license](https://github.com/thejoshwolfe/yazl/blob/master/LICENSE)

The adapter converts supplied data independently and preserves original WPT
results. It does not incorporate the WebPageTest agent or server implementation.
