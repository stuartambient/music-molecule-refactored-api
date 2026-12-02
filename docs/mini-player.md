# Compact player controls and artwork

The app labels this mode **Compact** in the navigation and **Compact player** in
tooltips. Its window sizes, artwork controls, and optional Lists view are unchanged.

The hamburger menu is unchanged. In compact player mode, the second top-left icon
returns to the full player: its tooltip is **Full player**, or **Full player and
Lists** when Lists are open. The third icon has **Show Lists** / **Hide Lists**
tooltips. The separate information icon has been removed.

Click the artwork to show or hide track information. A single dark fade at the
bottom of the image contains title, artist, album, elapsed time, duration, seeking
and volume. The image button also works with keyboard activation. Seek/volume
controls do not dismiss the information. The existing artwork-expansion button
still opens the larger artwork view.

Mini artwork is rendered as an image with `object-fit: contain` rather than a
cropped background. Square, landscape and portrait images keep their proportions;
the complete image fits within the same artwork area with or without Lists.
There can be space around the image when its aspect ratio differs from that area.
Window sizes and the main player's layout are unchanged. The title bar remains
available for dragging the compact player window.

## Check in the dev app

- Enter Compact player and hover the second and third top-left icons.
- Click the artwork to show information, then click it again to hide it.
- Seek or adjust volume while information is open; playback controls should work
  without hiding the information.
- Toggle Lists and try square and nonsquare artwork. The whole image should fit.
- Use the corner expansion button and return; it should retain compact player mode.
- Return to the full player, with and without Lists, and check the normal layout.

`npm run test:ui` includes `testMiniPlayer.cjs`, using a disposable Electron profile,
synthetic artwork and a simulated audio event target. It checks tooltip destinations,
information toggling, metadata/time display, seeking, image geometry and independent
artwork expansion. Other renderer lifecycle checks cover the existing larger artwork
button. Optional `--screenshot-dir <directory>` saves preview images to the specified
directory; without it, no screenshots are written. It does not access the catalog
or music files.
