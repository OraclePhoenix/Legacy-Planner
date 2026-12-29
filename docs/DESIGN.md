# One design, two apps

The website and the iOS app are the same code. The iOS app is a native shell (built with [Capacitor](https://capacitorjs.com)) around the screens in `frontend/src`, so a change made once appears in both.

```
frontend/design/
  theme.json       colors (light and dark), type, spacing, corners, sizes
  words.json       everything people read on screen
  structure.json   app name and id, sections, screens, icons
  icon/mark.svg    the logo: app icon, launch screen, sign-in screen
        |
        |  npm run design
        v
  src/generated/theme.css        used by every screen, web and iOS
  public/                        website icons and manifest
  ios/.../Assets.xcassets        app icon, launch screen, native colors
  capacitor.config.json          iOS app name and id
  design/export/*.tokens.json    for design tools (Design Tokens format)
```

`npm run dev` and `npm run build` run the generator for you. Generated files are committed so Xcode and designers can open them directly. Never edit them by hand.

## I want to…

| Change | Edit | Then |
| --- | --- | --- |
| A color, text size, spacing or corner | `theme.json` | `npm run design` |
| Wording on a screen | `words.json` | nothing |
| The order or grouping of screens | `structure.json` | nothing |
| The logo | `icon/mark.svg` (keep `currentColor`) | `npm run design` |
| The app's name | `structure.json` `app.name`, and `CFBundleDisplayName` in `ios/App/App/Info.plist` | `npm run design` |
| How a button, field, row or sheet looks everywhere | `src/styles.css` | nothing |
| What a button, field, row or sheet does everywhere | `src/components/ui.jsx` | nothing |

After any change, run `npm test` in `frontend`. It takes about a second and names the file to fix.

To see every color and component on one page, run `npm run dev` and open <http://localhost:3000/gallery.html>.

### Add a screen

1. Add it to `screens` and to one section in `structure.json`.
2. Name it in `words.json` under `screens`, and add its own group of phrases.
3. Write `src/pages/YourScreen.jsx` and add it to `PAGES` in `src/App.jsx`.

It then appears in the sidebar, the iOS tabs and the browser tests.

### Write words

- `{name}` is filled in by the app. `**bold**` works where the screen uses `<T k="…" />`.
- For counts, write two phrases ending `_one` and `_other`.
- Say what happens in plain words. Buttons say what they do ("Schedule messages", not "OK").
- Texts and emails come from the server (`backend/src/services`), as do the messages for a refused request. Both apps get the same ones.

## How the layout adapts

There is one layout with one switch, `breakpoint.wide` in `theme.json`.

| | Narrow (iPhone app, phone browser) | Wide (desktop, iPad landscape) |
| --- | --- | --- |
| Sections | Tab bar at the bottom | Sidebar |
| Screens in a section | Tabs above the content | Listed in the sidebar |
| Forms and questions | Sheet from the bottom | Centered dialog |
| Lists | Rows | The same rows |

## What keeps the two apps the same

| Check | Catches |
| --- | --- |
| `npm test` | A raw color or font size, wording typed into a screen, a missing or unused phrase or theme value, contrast below WCAG AA in either theme, stale generated files, an iOS project with a different name or id, platform checks outside `src/platform.js`, a server event with no plain name |
| `npm run e2e` | Main tasks at desktop and iPhone size against the real server; every screen fits, passes the axe accessibility checks in light and dark, and has buttons big enough to tap |
| `ios` job in CI | The iOS app builds, opens in an iPhone simulator, signs in, moves through the tabs and stays signed in after closing. Screenshots are attached to the run |

`src/platform.js` is the only file that knows which app it's in. It covers the few real differences:

| | Website | iOS app |
| --- | --- | --- |
| Sign-in token | Browser storage | Keychain, this device only |
| Export contacts | Download | Share sheet; the temporary file is deleted afterwards |
| Server address | Same address as the page | `VITE_API_URL`, set when building |
| Text size | Browser setting | iOS Settings (Dynamic Type) |

## Build the iOS app

You need a Mac with a current Xcode (see [Capacitor's requirements](https://capacitorjs.com/docs/getting-started/environment-setup)), Node 24 or later, and your server reachable over https. The app runs on iOS 16 and later.

```bash
cd frontend
npm ci
VITE_API_URL=https://planner.example.com npm run ios:build
npm run ios:open
```

In Xcode, choose your team under *Signing & Capabilities*, then press Run for a simulator or your phone, or *Product > Archive* for TestFlight and the App Store. Those last two need an Apple Developer account.

Run `ios:build` again after changing anything in `frontend`. Update all the `@capacitor` packages together; for a new major version, run `npx cap migrate`. The server accepts the app without extra settings.

The app id is `com.oraclephoenix.legacyplanner`. It can't change after the first upload to App Store Connect. To change it before then, edit `app.id` in `structure.json`, run `npm run design`, and set the same id in Xcode (the UI test target uses it with `.uitests` at the end).
