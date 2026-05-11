# Photo Framer

A tiny, browser-only tool that adds a clean frame to any JPEG.

## How to use

1. Open `index.html` in any modern browser (Chrome, Firefox, Safari, Edge).  
   No installation, no build step, no internet connection required.
2. Drop a `.jpg` / `.jpeg` onto the page, or click to pick one.
3. Adjust the controls on the right:
   - **Style** — *Uniform* adds equal borders on all sides; *Polaroid* adds a thicker bottom border.
   - **Thickness** — percentage of the image's shorter side (scales with any resolution).
   - **Frame color** — defaults to white; click the swatch to change it.
   - **Bottom extra** *(Polaroid only)* — how much bigger the bottom border is relative to the sides.
4. Click **Download JPEG** to save the framed image as `<original-name>-framed.jpg`.

Images are processed entirely inside your browser — nothing is uploaded anywhere.
