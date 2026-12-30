# ASV-Hentai

An E-Hentai and ExHentai reader for [Asako View](https://github.com/AsaMisogi/Asako-View). In Asako View’s **Marketplace**, select **Discover** and search for **ASV-Hentai**.

[简体中文](README.md) · [日本語](README.ja.md) · **English**

![Gallery view in Asako View, with a site switcher and library in the sidebar](docs/images/library.png)

## Read your first gallery

1. Install [Asako View](https://github.com/AsaMisogi/Asako-View) on Windows. We recommend version 1.6.0 or later. Press `Ctrl+,` and open **Plugins → Marketplace**.
2. Look for **ASV-Hentai** by **朝禊ASOGI**. Install it, enable it under **Local plugins**, then click the **EH** icon in the sidebar.
3. Pick a cover and click **Start reading**. Already have a gallery link? Paste it into the search box.

**Can’t find it?** Discovery requires a public, indexed repository. For a public repository, paste `AsaMisogi/Asako-View-Plugin-Ehentai` into the Marketplace and click **Inspect**. If you have the ZIP, go to **Local plugins → Import plugin** and select it without extracting it. To update, close the old tab first and re-enable the plugin after importing. Your settings and downloads stay in place.

The interface follows your system language by default. Open **Settings** at the bottom left and use **Language** to switch between 简体中文, 日本語 and English. This leaves gallery titles and search filters unchanged.

> The galleries and account data in the feature screenshots below are fictional and used only for demonstration.

## Navigate a gallery

Use the wheel to turn pages in single-page or two-page mode, or scroll continuously in vertical mode. Hover over the progress bar to preview a page, then click to jump there.

![A two-page spread with the thumbnail strip open and a preview of page 31](docs/images/reader-en.png)

- Press `1`, `2` or `3` for single pages, spreads or vertical scrolling. Press `T` to show the thumbnail strip and scroll over it to find a page.
- `←` / `→` turn pages, even after clicking a button or empty space. In a page field or slider, the arrows still edit that control. Fast turns skip intermediate requests in the same frame and briefly hold the last image to reduce flicker.
- `B` adds a bookmark, `G` jumps to a page, `Ctrl + wheel` zooms and `Backspace` goes back.
- **Toolbars:** Click the up arrow at the top right, press `F` or click the center of the page. On supported hosts, the native button and `F11` toggle the same controls for this tab only. This never changes the window size or fullscreen state.
- **Borderless fullscreen:** Use the four-corner icon at the top right to enter fullscreen in a single pane. The library, search, details and reader fill the display without the window title, native tabs or sidebars. Press `Esc` or click the top-right exit icon, which stays available when the toolbar is hidden. Use `Alt+Tab` to switch apps. Switching Asako tabs exits fullscreen.
- **Open in Asako** uses the built-in viewer. It can load online pages on demand or open a completed download directly. To resume an offline gallery in the plugin, go to **Downloads → Read**.

> Fullscreen and native toolbar sync require an Asako View build with `view_controls`. If the fullscreen icon is absent, use `F` for plugin toolbars or `F10` for the existing in-window borderless view. Native tooltip placement requires a host update.

## Sign in and manage favorites

At the bottom left, choose **Sign in → Web sign-in → Open sign-in window**. Complete any verification and sign in on the official forum. Select **Remember me** to stay signed in after a restart. The window closes automatically; there’s no need to copy cookies. Switch sites at the top left. ExHentai requires an account with access.

![Web sign-in dialog](docs/images/login-en.png)

- **Left-click Favorite** to save a new gallery to online folder 0. Existing favorites stay where they are.
- **Right-click Favorite** to check one or more folders and add a note. Click **Favorited** or the folder name to edit or remove it. `+2` means two additional local folders.
- **The site stores one folder per gallery.** The first folder you check syncs online. Additional folders are local to this site and account. Click **Local** to make that folder the online one. To move a gallery, uncheck its old folder. Local entries appear first in the corresponding folder; searches only cover online entries. Removing a favorite in the plugin clears its local folders too.

**Date added** comes from the site; **Last read** comes from this device. Ascending and descending order apply to the galleries loaded so far. Scroll down to load more.

<details>
<summary>See favorite folders and sorting</summary>

![Favorites sorted by date added](docs/images/favorites-en.png)

</details>

## Refine a search

Press `/` to search. Use the funnel to combine categories, language, page count and minimum rating. Filters carry over to your next search. **Reset filters** clears them but keeps your keywords. Choose **Pin search** to reuse a search or **Save tag** on a gallery page to keep a tag handy.

In the Chinese interface, an offline glossary adds Chinese labels alongside common tags in gallery details, lists, suggestions, saved tags and watched tags. Searches, saved tags and block rules still use the original tag.

<details>
<summary>Example: Japanese galleries with 20–60 pages and at least four stars</summary>

<img src="docs/images/filters-en.png" width="560" alt="Category, language, page count, rating and date filters">

</details>

Use **Blocklist** to hide matching categories, tags, titles or uploaders across both sites. Resetting search filters leaves these rules intact. Downloads always remain visible.

<details>
<summary>See how to block a category</summary>

![Category rules in the blocklist](docs/images/block-en.png)

</details>

## Choose where downloads go

Set your usual location under **Settings → Download folder**. Click **Download** to use it or choose **⌄ → Save as…** next to the button for this gallery only. The plugin and Asako View read the same files, so you only need one copy.

![Gallery details with the Save as menu open](docs/images/download-en.png)

- Open **Downloads** to pause, resume or fetch missing pages. Click the folder icon to locate your files. Keep the hidden `.asv-hentai` file in each gallery folder. If you use an external drive, reconnect it with the same drive letter.
- Changing the default folder won’t move existing downloads. Use **Move to download folder** to migrate older copies. If an earlier version already exported a copy, choose its parent folder. Only matching files can be merged.
- Removing a download from the list leaves files in your chosen folder intact. Clearing the cache also keeps downloads. In **Settings**, you can preload 0–30 pages and allow up to 64 GB for online pages and 4 GB for covers.

## Troubleshooting

- **No covers?** Click the eye at the top right to show covers and previews.
- **A page won’t load?** Click **Retry** on the page. If several fail, check your image quota and **Settings → Network and proxy**.
- **Sign-in stuck?** Update Asako View and WebView2. Wait for verification to finish, then sign in to the forum. Your regular browser’s session is separate.

[Report an issue](https://github.com/AsaMisogi/Asako-View-Plugin-Ehentai/issues) with the versions and steps to reproduce it. Remove account details, cookies and private history from screenshots.

[Development and packaging (Chinese)](CONTRIBUTING.md)
