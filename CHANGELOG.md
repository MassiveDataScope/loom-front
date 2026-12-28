# Changelog

## [0.4.0](https://github.com/MassiveDataScope/loom-front/compare/v0.3.0...v0.4.0) (2026-12-28)


### Features

* **session:** look after a signed-in session over a cookie or a token ([#31](https://github.com/MassiveDataScope/loom-front/issues/31)) ([24c22a5](https://github.com/MassiveDataScope/loom-front/commit/24c22a51901014926414e898747d329eb99c2930))

## [0.3.0](https://github.com/MassiveDataScope/loom-front/compare/v0.2.0...v0.3.0) (2026-12-27)


### Features

* **charts:** add stacked bars, ranges, heatmap, state timeline and figures ([#27](https://github.com/MassiveDataScope/loom-front/issues/27)) ([603f5f6](https://github.com/MassiveDataScope/loom-front/commit/603f5f60b01a6e5365533eb6856c485be202a7fc))
* **grid:** follow the newest rows and give instants room to be read ([#29](https://github.com/MassiveDataScope/loom-front/issues/29)) ([ce4fb7e](https://github.com/MassiveDataScope/loom-front/commit/ce4fb7ec5f47cf24cf709452e5cd199d5c3fca4b))

## [0.2.0](https://github.com/MassiveDataScope/loom-front/compare/v0.1.1...v0.2.0) (2026-12-27)


### Features

* **charts:** add line, area, bar, histogram and scatter charts ([#26](https://github.com/MassiveDataScope/loom-front/issues/26)) ([9363da4](https://github.com/MassiveDataScope/loom-front/commit/9363da4e2c18ea71bcfda04d93d34117fced633c))
* **data:** read JSON rows and Arrow results through one tabular source ([#23](https://github.com/MassiveDataScope/loom-front/issues/23)) ([e9f0fbe](https://github.com/MassiveDataScope/loom-front/commit/e9f0fbe20bb3b9a16b4f6a07ab70cf9a124e8dbe))
* **live:** keep tables fed by server-sent events that reconnect ([#24](https://github.com/MassiveDataScope/loom-front/issues/24)) ([7609c34](https://github.com/MassiveDataScope/loom-front/commit/7609c3439b9bb7f6e7e9849edd747668b74c543f))
* **live:** turn server events into notices inside and outside the page ([#25](https://github.com/MassiveDataScope/loom-front/issues/25)) ([c9ed108](https://github.com/MassiveDataScope/loom-front/commit/c9ed108b9e320d8ae3cb0db0201605e79ab9158e))
* **ui:** give the library its own neutral base style ([#22](https://github.com/MassiveDataScope/loom-front/issues/22)) ([c756363](https://github.com/MassiveDataScope/loom-front/commit/c7563637cc87361303fdd6581409a3414145f0e9))


### Bug Fixes

* **ui:** hold the notices only while the pointer is on one of them ([#17](https://github.com/MassiveDataScope/loom-front/issues/17)) ([8611523](https://github.com/MassiveDataScope/loom-front/commit/861152374ae5ba289223785cf16032faf8262596))

## [0.1.1](https://github.com/MassiveDataScope/loom-front/compare/v0.1.0...v0.1.1) (2026-12-11)


### Bug Fixes

* **http:** refuse an empty path parameter ([1ec8a67](https://github.com/MassiveDataScope/loom-front/commit/1ec8a67ba383d8c7e53dfaf6c11716dd63884e41))

## 0.1.0 (2026-12-10)


### Features

* **arrow,react:** arrow query streaming, result buffer and session hook ([222c47f](https://github.com/MassiveDataScope/loom-front/commit/222c47f3e770645ede13460775ad21156cbf7a6f))
* **arrow,react:** carry the product's whole query status when completed ([960cd78](https://github.com/MassiveDataScope/loom-front/commit/960cd78e8d395db31b7e6123ef3061bb72acbd43))
* **arrow:** show cell values in the reader's locale ([bdbacae](https://github.com/MassiveDataScope/loom-front/commit/bdbacaee2b5ef5b9026a5b8ec811d5a1b4972854))
* core, http, arrow, react, ui and grid layers for 0.1.0 ([71fcf08](https://github.com/MassiveDataScope/loom-front/commit/71fcf087c628a89f37f5bdb2ede7ea7c7fefd9e3))
* **core,http:** loom error, typed client and secure credentials ([ac1968d](https://github.com/MassiveDataScope/loom-front/commit/ac1968d688043a9b31f6b150584af6a52819e5c4))
* **core,ui:** add a notice center and its accessible region ([2906f62](https://github.com/MassiveDataScope/loom-front/commit/2906f62d8e012b5257a607b1c0efe958165c000c))
* **core,ui:** expire notices, pause them, and give them a hotkey ([1b21be7](https://github.com/MassiveDataScope/loom-front/commit/1b21be762d2f51cb9b180901e046c6700985cb1e))
* **core:** cap the notices on show and queue the rest ([5b3fe48](https://github.com/MassiveDataScope/loom-front/commit/5b3fe48c3ed6b793a837c57ac64e17dfe1b15104))
* testing contract, notices, locale formatting and npm publishing ([3a10649](https://github.com/MassiveDataScope/loom-front/commit/3a106496a6f9581d68d656fa8363e2c125ae4bcf))
* **testing:** publish port doubles and contract batteries ([fa0a7fd](https://github.com/MassiveDataScope/loom-front/commit/fa0a7fd7805793f8bc39f6d263d3101f42cd3afe))
* **ui,grid:** accessible components, theme preference and results grid ([cbbaabf](https://github.com/MassiveDataScope/loom-front/commit/cbbaabf8b68a2d152dbab07b527708163963216e))
* **ui:** fit notices to phones ([279bb72](https://github.com/MassiveDataScope/loom-front/commit/279bb725b705f16d511e1d13eb01b74bacd8c748))


### Bug Fixes

* apply the external security, architecture and simplify reviews ([e345091](https://github.com/MassiveDataScope/loom-front/commit/e34509105bb94490e8a67ab537ad423f338c5815))
* **http:** close the final security review findings before 0.1.0 ([9331108](https://github.com/MassiveDataScope/loom-front/commit/93311084d93f7df17e44fcc9c6844e0a57df425a))
* **testing:** close the external review of the contract layer ([9f642db](https://github.com/MassiveDataScope/loom-front/commit/9f642db5ecae019361f0f0b2f16fd8a48cea3b47))
* **ui:** close a notice only after its async action resolves, ignore Shift+hotkey ([04f898d](https://github.com/MassiveDataScope/loom-front/commit/04f898d845f5a7441d8e3a840a8c61fcb69c1674))
* **ui:** close the external review of the notices ([d0358f6](https://github.com/MassiveDataScope/loom-front/commit/d0358f68e07579043ffa444046b841fa37aa39c2))
