# Styles, theme and branding

Use this to give the components a product's look. Import `@massivedatascope/loom-front/tokens.css`, `@massivedatascope/loom-front/styles.css` and `ThemePreference` from `@massivedatascope/loom-front/ui`.

See it in the playground: run `npm run playground` and use the Brand and Theme choices at the top.

Import both style sheets in this order, then the product's tokens, which override the neutral names:

```ts
import "@massivedatascope/loom-front/tokens.css";
import "@massivedatascope/loom-front/styles.css";
import "./brand/tokens.css"; // optional: brand values for the same --nt-* names
```

The token names (`--nt-color-*`, `--nt-space-*`…) are the contract; class names are not, and may change in any
version. The defaults are pure greys and system fonts, with ink for the main action and one warm brand colour that only
says where you are: the active tab, row and cell, the focus and the progress.

| To change                                                | Set                                                                                                                           |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| The brand: active tab, row and cell, focus and progress  | `--nt-color-brand`                                                                                                            |
| The focus ring alone                                     | `--nt-color-focus`                                                                                                            |
| Main button and links                                    | `--nt-color-accent`, `--nt-color-accent-hover`, `--nt-color-on-accent`                                                        |
| Grounds: the page, its panels, their bands               | `--nt-color-canvas`, `--nt-color-bg`, `--nt-color-surface*`, `--nt-color-scrim` behind dialogs                                |
| Informative notices                                      | `--nt-color-info`, `--nt-color-info-surface`                                                                                  |
| Faces: interface, data and titles                        | `--nt-font-family`, `--nt-font-family-mono`, `--nt-font-family-heading`                                                       |
| Corners and sizes                                        | `--nt-radius-*`, `--nt-size-*`, `--nt-font-size-*`                                                                            |
| Charts: the eight series colours, the lines and the grid | `--nt-color-series-1` to `-8`, `--nt-color-series-other`, `--nt-color-heat-1` to `-5`, `--nt-color-heat-none`, `--nt-chart-*` |

Give each colour for both themes, with `light-dark()`. The library's tests cover the contrast of its own values; a
product checks its own. `playground/brands/massivedata.css` is a whole theme, and `invented.css` changes one value.

Controls are 32 px tall, and 44 px where the pointer is a finger.

**Coming from 0.1.** No variable was removed, but the look changed: ink instead of an orange accent, capsule buttons,
an outlined danger button, text one pixel larger or more, and no box around a status bar. To keep the coloured accent:

```css
:root {
  --nt-color-accent: light-dark(#bd3812, #ff6a48);
  --nt-color-accent-hover: light-dark(#9e2f0f, #ff8a6b);
  --nt-color-on-accent: light-dark(#ffffff, #111111);
}
```

**Coming from 0.5.1.** No variable was removed or changed its meaning, but the look changed:

- Three colours: hovered and accent grounds are lighter in dark (`#333333`, was `#2b2b2b`, which did not show on a
  menu), and the sunken ground is lighter in light (`#f4f4f4`, was the same grey as a hovered row).
- A `Button` moves down 1 px while pressed, one with `aria-pressed="true"` takes a 2 px ink line, and one with
  `isBusy` shows a turning ring. If you already draw your own mark for any of these, you now have two.
- A `MenuButton` with `isIconOnly` has no outline, and neither has the "Clear selection" of `BulkActions`.
- `BulkActions` is 8 px taller, as wide as its content, and takes the ground of checked rows while some are checked.
- A field takes an ink line under the pointer, and a 2 px line when it is wrong.
- `ErrorNotice` and the errors of a `Form` that no field takes are led by the error icon, and the message of
  `SignInError` has 2 px more above and below.
- A `Form` leaves 16 px between fields instead of 12, a panel's title has tighter lines, the detail of a chart sits on
  the raised ground with the corner of the other floating panels, and the account button is an outlined capsule.

To keep the colours of 0.5.1:

```css
:root {
  --nt-color-surface-hover: light-dark(#f0f0f0, #2b2b2b);
  --nt-color-accent-surface: light-dark(#f0f0f0, #2b2b2b);
  --nt-color-surface-sunken: light-dark(#f0f0f0, #141414);
}
```

The rest is not set by variables: to undo it, stay on 0.5.1.

`ThemePreference` stores the theme (light, dark or the system's) behind the `PreferenceStore` port:

```ts
import { LocalStoragePreferenceStore, ThemePreference } from "@massivedatascope/loom-front/ui";

export const theme = new ThemePreference(new LocalStoragePreferenceStore(), "my-product.theme");
theme.apply(theme.load());
```

To keep the chosen theme from flashing on load, `theme.bootstrapSnippet()` returns the code of an inline `<script>`
for the `<head>`. It is constant for a given key, so under a strict Content Security Policy it is allowed by its
hash (`script-src 'sha256-…'`) or with a `nonce`, never with `unsafe-inline`. Under a CSP of `script-src 'self'`
with neither, serve that code as a file of your own instead of inline.
