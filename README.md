# PF3 Studio

Makes Canon picture styles (`.pf3`) from photos. It runs only on your computer: photos are never uploaded. The Windows app goes online only to look for updates on GitHub.

## Install on Windows

1. [Download PF3 Studio](https://github.com/marzelino10/pf3-studio/releases/latest/download/PF3-Studio-Setup.exe) and open the file.
2. Windows may say **"Windows protected your PC"**, because the app is new and not signed with a paid certificate. Click **More info**, then **Run anyway**.
3. The app installs and opens by itself. Next time, use the **PF3 Studio** icon on the desktop.

It needs Windows 10 or 11 (64-bit) and no administrator password. Updates download by themselves and the app asks before restarting. To check by hand, use **Help > Check for Updates**. To remove it, use Windows **Settings > Apps**.

## Run without installing

For Linux and macOS, or for working on the code:

```sh
./start.sh
```

This opens http://localhost:8765. It needs Python 3 and nothing else. Stop it with Ctrl+C.

## Use

1. **Photos with the look you want:** add one or more, then press **Match the look photos**. Five or more from the same style work best.
2. **Your own photos:** add JPEGs from your camera and drag the divider to compare before and after.
3. Adjust the sliders, name the style and press **Download .pf3**.

**Have an edited version of the same shot?** Use **Before and after pairs** instead of step 1: add the JPEG straight from the camera (shot in the base style) and the edited one, then press **Match the pairs**. This is more accurate, because the app can see exactly what changed. Don't crop or rotate the edit. Several pairs are matched up in file-name order.

Other tools:

- **My styles** keeps named styles in this browser. **Compare with** puts one of them on the left of the divider.
- **Show warnings** marks where the style crushes shadows, blows highlights, flattens colours or risks banding.
- **Save project** makes a `.pf3project` file that keeps every slider editable.
- **Open** loads a project, a `.pf3` made here, or a `.cube` LUT. A `.pf3` stores only the finished curve, so its light and temperature sliders start at zero.
- Undo is Ctrl+Z, redo is Ctrl+Shift+Z or Ctrl+Y. Settings are remembered between visits.

## What the file can hold

Base style, tone curves (all, red, green, blue), hue/saturation/lightness for six colours, contrast, saturation, colour tone and sharpness.

White balance and exposure are not part of a picture style. The Temperature, Tint and Light sliders get a similar result by bending the tone curves.

## Good to know

- The preview is an estimate made on finished JPEGs. Sharpness and a changed base style are not shown.
- A match from a single photo is a starting point: the app can't fully separate the look from the scene.
- Pairs copy overall colour and tone only, not local edits, grain or sharpening.
- A LUT is converted to the closest picture style, not copied exactly. Use LUTs made for normal photos, not for log video.
- Warnings are estimates from the preview.
- Files are checked by the app but have not been tested in Canon's software or on a camera. Open one in Canon's Picture Style Editor before loading it.
- Loading a style needs Canon's EOS Utility, which runs on Windows and macOS only.

## Check the code

```sh
node test.mjs
```

## Release a new version

Every push to `main` builds the installer and tests it on a Windows machine at GitHub. To send an update to everyone, raise the version and push the tag:

```sh
npm version patch
git push --follow-tags
```

The `.pf3` layout was worked out with help from the research in [LvClFER/Lut-to-Canon-Picture-Style](https://github.com/LvClFER/Lut-to-Canon-Picture-Style). None of its code or files are included. Not affiliated with Canon.
