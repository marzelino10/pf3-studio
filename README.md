# PF3 Studio

Makes Canon picture styles (`.pf3`) in your browser. It runs only on your computer: photos are never uploaded, and the page is blocked from contacting anything else.

## Start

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

The `.pf3` layout was worked out with help from the research in [LvClFER/Lut-to-Canon-Picture-Style](https://github.com/LvClFER/Lut-to-Canon-Picture-Style). None of its code or files are included. Not affiliated with Canon.
