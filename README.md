# TTRPG Standee Maker

A standalone browser application for turning character artwork into a printable fold-over TTRPG standee.

## Use

1. Open `standee-maker.html` in Chrome, Edge, Firefox, or Safari.
2. Paste an image from the clipboard, drag/drop an image, or choose a file.
3. Drag the character to reposition it.
4. Use Image Size / Zoom to resize the image.
5. Choose an aspect ratio for the crop window.
6. Adjust the fold gap and output resolution.
7. Click **Create Standee**.
8. Click **Download Standee** to save the merged PNG.

The generated PNG contains the vertically inverted backside image above the upright frontside image, with a configurable folding gap between them.

No installation or server is required. Image processing stays in the browser.

## Physical print sizing

Output dimensions are calculated from tabletop scale, DPI, and the character's in-game height. The app treats a 6-foot / 182.88 cm character as 28 mm or 32 mm tall at the corresponding selected tabletop scale, and scales other character heights proportionally. The front and vertically inverted back meet directly at the fold line with a 0 px gap.

## Browser download note

The download button uses a Blob-based PNG download for broad browser compatibility. If a browser blocks direct downloads, the app will attempt to open the generated PNG in a new tab so it can be saved manually.


## Live preview

The standee preview regenerates automatically when you reposition or zoom the character, change the crop aspect ratio, or adjust physical print sizing. There is no separate Create Standee step.
