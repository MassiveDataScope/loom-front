# Changelog

## [0.7.0](https://github.com/MassiveDataScope/loom-front/compare/v0.6.1...v0.7.0) (2027-01-02)


### Features

* **ui:** open the account menu in the shared popover ([#69](https://github.com/MassiveDataScope/loom-front/issues/69)) ([dbf3793](https://github.com/MassiveDataScope/loom-front/commit/dbf37933c9845458b411d545b141305b04d51f7f))


### Bug Fixes

* **grid:** lay the grid out from the right in a right-to-left page ([#76](https://github.com/MassiveDataScope/loom-front/issues/76)) ([97720cf](https://github.com/MassiveDataScope/loom-front/commit/97720cfb176ccc4fece46e34b3277dfcc099ff36))
* **ui,grid:** point tab arrows the right way in RTL and say if a cell was copied ([#74](https://github.com/MassiveDataScope/loom-front/issues/74)) ([1d78f23](https://github.com/MassiveDataScope/loom-front/commit/1d78f230b2a99b7a95cc5c77b20637aefd52539b))


### Performance Improvements

* **charts:** draw once when the theme changes, not twice ([#72](https://github.com/MassiveDataScope/loom-front/issues/72)) ([f2cc3c7](https://github.com/MassiveDataScope/loom-front/commit/f2cc3c79b31b5f9c7159ad561dbb47393675f18a))

## [0.6.1](https://github.com/MassiveDataScope/loom-front/compare/v0.6.0...v0.6.1) (2027-01-01)


### Bug Fixes

* mend five failures a code audit found ([#65](https://github.com/MassiveDataScope/loom-front/issues/65)) ([2a18a51](https://github.com/MassiveDataScope/loom-front/commit/2a18a5103a5642712b0c96cd523c1f580c5b2430))

## [0.6.0](https://github.com/MassiveDataScope/loom-front/compare/v0.5.1...v0.6.0) (2026-12-30)


### Features

* **docs:** ship the guides and an agent skill in the package ([#60](https://github.com/MassiveDataScope/loom-front/issues/60)) ([cd9199a](https://github.com/MassiveDataScope/loom-front/commit/cd9199a952c4be9c8637459eaf651b7d3a63d632))
* **ui:** accept partial labels and publish types without arrow ([#58](https://github.com/MassiveDataScope/loom-front/issues/58)) ([b131793](https://github.com/MassiveDataScope/loom-front/commit/b1317937f7179ebb97f25e1dd08a775e0873b107))
* **ui:** add text area, number and file fields and a busy button ([#61](https://github.com/MassiveDataScope/loom-front/issues/61)) ([b5b04ed](https://github.com/MassiveDataScope/loom-front/commit/b5b04ed25b7d37573b65d59d7572f792e995a29f))
* **ui:** check table rows and act on them in bulk ([#62](https://github.com/MassiveDataScope/loom-front/issues/62)) ([bd2dbcf](https://github.com/MassiveDataScope/loom-front/commit/bd2dbcffdcddb2206827e2f9e3aee083d0c65999))
* **ui:** give buttons and states a clear hierarchy ([#63](https://github.com/MassiveDataScope/loom-front/issues/63)) ([0e02c93](https://github.com/MassiveDataScope/loom-front/commit/0e02c93a40e2e6adc3420e66f9d150a73cc112ba))


### Bug Fixes

* **ui:** close menus left with Option+Tab, and test three engines ([#56](https://github.com/MassiveDataScope/loom-front/issues/56)) ([cd826ee](https://github.com/MassiveDataScope/loom-front/commit/cd826ee189c4fedf164347b5ebd19791c2c8b1bf))
* **ui:** mend what a trial screen found before 0.6.0 ([#64](https://github.com/MassiveDataScope/loom-front/issues/64)) ([75e3159](https://github.com/MassiveDataScope/loom-front/commit/75e3159c7c70fa6c29ba2d897a8d5ec440ea9594))

## [0.5.1](https://github.com/MassiveDataScope/loom-front/compare/v0.5.0...v0.5.1) (2026-12-30)


### Bug Fixes

* **charts:** read values as the source writes them and show the grid ([#53](https://github.com/MassiveDataScope/loom-front/issues/53)) ([6ee469a](https://github.com/MassiveDataScope/loom-front/commit/6ee469ae9419de0689ebe7a966db0a94e4bdd9f5))
* **ui:** size selects in WebKit and say when a table is empty ([#52](https://github.com/MassiveDataScope/loom-front/issues/52)) ([753a197](https://github.com/MassiveDataScope/loom-front/commit/753a1977da0fcb7b5a66ae547f7b5d779553df0a))

## [0.5.0](https://github.com/MassiveDataScope/loom-front/compare/v0.4.0...v0.5.0) (2026-12-29)


### Features

* **charts:** save a chart as an image ([#45](https://github.com/MassiveDataScope/loom-front/issues/45)) ([7edb8c0](https://github.com/MassiveDataScope/loom-front/commit/7edb8c036b5cbe0fcd9f57ac5ba1a0afef50c098))
* **charts:** show a span of line, area and range charts ([#48](https://github.com/MassiveDataScope/loom-front/issues/48)) ([4f6bfe5](https://github.com/MassiveDataScope/loom-front/commit/4f6bfe5e6407585b237a1fc60c3f0e6ef141aab4))
* **grid:** download rows as CSV and show actions by role ([#46](https://github.com/MassiveDataScope/loom-front/issues/46)) ([966258f](https://github.com/MassiveDataScope/loom-front/commit/966258f807e5e0cae1676c5f33d1ce9b40ba06b1))
* **http:** limit how long a request may wait and contain a failed screen ([#37](https://github.com/MassiveDataScope/loom-front/issues/37)) ([3b519ba](https://github.com/MassiveDataScope/loom-front/commit/3b519baa8b0bae6b7eda9407496a8c7a7c599865))
* **query:** keep the previous answer while a new key loads ([#44](https://github.com/MassiveDataScope/loom-front/issues/44)) ([5a43415](https://github.com/MassiveDataScope/loom-front/commit/5a43415b238e1c7adfc2a2532c439f53e7b8b461))
* **query:** read and send data with one request per answer ([#38](https://github.com/MassiveDataScope/loom-front/issues/38)) ([53de040](https://github.com/MassiveDataScope/loom-front/commit/53de040aa7c0a7b3bcd9937558d8c76c7a39ab54))
* **session:** narrow the session and channel snapshots by state ([#33](https://github.com/MassiveDataScope/loom-front/issues/33)) ([6082fa3](https://github.com/MassiveDataScope/loom-front/commit/6082fa337ad7099c3d91bb8d41b5f47a07c480e6))
* **ui:** add data table, pagination, facets and filter tags ([#41](https://github.com/MassiveDataScope/loom-front/issues/41)) ([6e3525e](https://github.com/MassiveDataScope/loom-front/commit/6e3525ea7bfb23ca6149d775a25de1c68dd5ac73))
* **ui:** add form fields, periods and a confirmation dialog ([#42](https://github.com/MassiveDataScope/loom-front/issues/42)) ([4716ebb](https://github.com/MassiveDataScope/loom-front/commit/4716ebbd4a19d3f8796794c7d10137bcba3cf8c4))
* **ui:** add menu button, popover, tooltip and copy button ([#43](https://github.com/MassiveDataScope/loom-front/issues/43)) ([4f1ea2d](https://github.com/MassiveDataScope/loom-front/commit/4f1ea2d3ce303dc12582a955f66d58fe1def29c8))


### Bug Fixes

* **arrow:** leave no rejection unheard on cancel, and lint promises with types ([#36](https://github.com/MassiveDataScope/loom-front/issues/36)) ([c320201](https://github.com/MassiveDataScope/loom-front/commit/c320201d4674d24b139a15738b63620c9a263f39))
* **session:** always warn before closing, stop queries hanging and split the charts ([#34](https://github.com/MassiveDataScope/loom-front/issues/34)) ([2fcc950](https://github.com/MassiveDataScope/loom-front/commit/2fcc95022a5953ff71876f136e9da70820fbc97e))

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
