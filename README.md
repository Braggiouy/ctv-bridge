# CTV Bridge

![Release](https://img.shields.io/github/v/release/Braggiouy/ctv-bridge?style=flat-square)
![Downloads](https://img.shields.io/github/downloads/Braggiouy/ctv-bridge/total?style=flat-square)
![License](https://img.shields.io/github/license/Braggiouy/ctv-bridge?style=flat-square)

**Put your web app on a real Samsung, LG or Android TV in one click, and debug it there.**

If you build TV apps, you know the routine. `sdb connect`. `tizen package`. `tizen install`. Wrong certificate. `tizen install` again. Walk to the TV. Squint.

CTV Bridge does all of that from one window, using the official tools you already have (`sdb`/`tizen`, `ares-*`, `adb`). It's free, open source, and everything stays on your machine.

<p align="center">
  <img src=".github/assets/ctv-bridge-demo.gif" width="85%" alt="Debugging an app on a Samsung TV with CTV Bridge: deploy, live app console, remote control, screenshot and log filters" />
</p>

## What it does

- **Run** builds your app, installs it on the TV and opens it.
- **Debug** does the same, then opens DevTools for your app in its own window. On Android, your app needs a debuggable WebView.
- **Your app's console, on your desk.** `console.log`, errors and failed requests from the TV show up live, with filters.
- **A remote on your screen.** Arrows, OK and Back from your keyboard, plus screenshots. No more digging for the real one under the sofa.
- **Auto-redeploy.** Save a file and it's on the TV a few seconds later. After Debug, the app reloads in place when the TV allows it.
- **Several TVs at once.** ⌘-click (Ctrl-click) more TVs and Run installs on all of them.
- **Dev server mode** (Samsung and LG). Paste your dev server's URL and the TV loads your app straight from it, so hot reload just works. Start the server with `--host` so the TV can reach it.
- **Finds your TVs** on the network, and tells you why one isn't ready. (It's usually Developer Mode being off.)
- **Handles the boring parts.** Samsung certificates, LG SSH keys, remembering your TVs and projects, and updating itself.

Also: restart, stop or uninstall the app without a redeploy, and shortcuts for the impatient: ⌘↩ Run, ⇧⌘↩ Debug, ⌘B Build (Ctrl on Windows and Linux).

## Get started

**1. Install your TV's tools and turn on developer mode.**

| TV                | Tools                                                                               | On the TV                                                             |
| ----------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Samsung           | [Tizen Studio](https://developer.tizen.org/development/tizen-studio/download)       | Apps → press `1 2 3 4 5` → Developer Mode on, with your computer's IP |
| LG                | [webOS TV CLI](https://webostv.developer.lge.com/develop/tools/cli-installation)    | Install the **Developer Mode** app, turn on Dev Mode and Key Server   |
| Android / Fire TV | [Platform Tools (adb)](https://developer.android.com/tools/releases/platform-tools) | Developer options → USB / Network debugging                           |

They don't have to be on your PATH. You can point CTV Bridge at them.

**2. [Download CTV Bridge](https://github.com/Braggiouy/ctv-bridge/releases/latest).** On a Mac, take `-arm64.dmg` for Apple Silicon or `-x64.dmg` for Intel. On Windows, the `-setup.exe`. On Linux, the `.AppImage`.

<details>
<summary>macOS says the app "is damaged and can't be opened"</summary>

It isn't damaged, just not notarized by Apple (that needs a paid account). Move it to Applications, then run:

```bash
xattr -cr /Applications/CTV\ Bridge.app
```

</details>

<details>
<summary>Windows says "Windows protected your PC"</summary>

That's SmartScreen being cautious about an unsigned open-source app. Click **More info**, then **Run anyway**.

</details>

<details>
<summary>Linux won't start the AppImage</summary>

```bash
chmod +x ctv-bridge-*.AppImage
./ctv-bridge-*.AppImage
```

</details>

**3. Deploy something.**

1. Pick your platform at the top and click **Check tools**.
2. Add your TV with **+**. Pick it from the TVs found on your network, or type its IP. For LG, also use port `9922`, user `prisoner` and the passphrase the Developer Mode app shows.
3. Select the TV. Green dot: you're good.
4. Choose your project: the folder with `config.xml` (Samsung) or `appinfo.json` (LG), or an `.apk` (Android). Samsung also wants a signing profile: make one with **New certificate**.
5. Hit **Run**.

<p align="center">
  <img src=".github/assets/screenshot-setup.png" width="45%" alt="One-time setup" />
  <img src=".github/assets/screenshot-add-tv.png" width="45%" alt="Adding a TV" />
</p>

CTV Bridge keeps itself up to date. When a new version is out you'll see a small notice: click it, restart, done.

## When something goes wrong

The TV shows what's wrong next to its name, and the console at the bottom has the full output from the tools.

<details>
<summary><b>"Some tools could not be found"</b></summary>

Open setup (⚙️ in the header), enter the full path to each tool and click **Check tools**. For example:

- Samsung: `~/tizen-studio/tools/sdb` and `~/tizen-studio/tools/ide/bin/tizen`
- LG: `~/webOS_TV_SDK/CLI/bin/ares`
- Android: `~/Library/Android/sdk/platform-tools/adb`

</details>

<details>
<summary><b>The TV doesn't connect</b></summary>

- **Mac, `EHOSTUNREACH`**: allow CTV Bridge in System Settings → Privacy & Security → Local Network.
- **Samsung**: Developer Mode must be on and set to this computer's IP, with both on the same network.
- **LG**: keep the Developer Mode app open with Dev Mode and Key Server on, and check the passphrase (✏️ next to the TV).
- **Android**: turn on USB or network debugging, and accept the prompt on the TV.

</details>

<details>
<summary><b>Build or install fails</b></summary>

- The project folder needs `config.xml` (Samsung) or `appinfo.json` (LG).
- Samsung apps must be signed with a certificate that includes the TV's DUID.
- Author certificate mismatch (`install failed[118, -11]`) fixes itself: CTV Bridge removes the old app and tries again.
- TVs run out of storage more often than you'd think.

</details>

<details>
<summary><b>Mac: "CTV Bridge needs to be updated"</b></summary>

That's Samsung's `sdb`, which is still Intel-only and runs through Rosetta. macOS blames CTV Bridge because the app starts it. It goes away once Samsung ships a native `sdb`.

</details>

## FAQ

**Which TVs?** Any Samsung Tizen, LG webOS or Android TV (Google TV and Fire TV included) with developer mode on.

**Is it free?** Yes, and it'll stay that way (MIT).

**Where does my data go?** Nowhere. It all stays on your machine, and LG passphrases and keys are kept by the webOS CLI itself.

**Can I publish to the stores with it?** No, it's for building and testing. Publish through Samsung Seller Office or LG Seller Lounge.

## Contributing

You'll need [Bun](https://bun.sh).

```bash
bun install
bun run dev      # run the app
bun run build    # build installers for your OS
```

`bun run demo:record` and `bun run demo:screenshots` redo the GIF and screenshots above, with made-up data. More in the [Contributing Guide](CONTRIBUTING.md).

Found a bug or have an idea? [Open an issue](https://github.com/Braggiouy/ctv-bridge/issues) or [start a discussion](https://github.com/Braggiouy/ctv-bridge/discussions). If it saves you a few walks to the TV, a ⭐ helps others find it, and [a coffee](https://ko-fi.com/braggio) is always welcome.

[MIT](LICENSE) · [Security](SECURITY.md) · [Code of Conduct](CODE_OF_CONDUCT.md)
