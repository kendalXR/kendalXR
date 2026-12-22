# Profile theme

Black, white and soft cyan; everything solid is projected 3D drawn as SVG, because GitHub does not run scripts or WebGL inside a README.

| File | What it does |
|---|---|
| `lib.mjs` | Drawing kit: isometric camera, extrusion, outlined text, palette. No dependencies |
| `build.mjs` | Draws the fixed pieces: hero, stack, link buttons |
| `../.github/scripts/stats.mjs` | Draws the skyline with live numbers, plus `stats.svg` and `langs.svg`, which the README does not show right now. Runs daily in GitHub Actions |
| `extract.mjs` | Copies glyphs, icons and the land map from npm packages into `data.json` |

## Change something

```sh
node theme/build.mjs                                  # after editing texts, colors or the stack
cd theme && npm install && npm run extract && npm run build   # after adding an icon or a character
```

- **Add a technology:** add its icon to `ICONS` in `extract.mjs`, then its key to `KEYS` in `build.mjs`.
- **Change the colors:** edit `C` in `lib.mjs`.
- **Refresh the numbers now:** Actions → *profile stats* → *Run workflow*.

## Where the resources come from

| Resource | License |
|---|---|
| [Simple Icons](https://github.com/simple-icons/simple-icons): most brand icons | CC0-1.0 |
| [Lobe Icons](https://github.com/lobehub/lobe-icons): Kiro, AWS | MIT |
| [Devicon](https://github.com/devicons/devicon): C#, LinkedIn | MIT |
| [Pixelarticons](https://github.com/halfmage/pixelarticons): the website icon | MIT |
| [Barlow](https://github.com/jpt/barlow) and [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) | OFL-1.1 |
| [Natural Earth](https://www.naturalearthdata.com/) through [world-atlas](https://github.com/topojson/world-atlas): the real coastlines on the planet | Public domain / ISC |

Brand icons are trademarks of their owners and only name the tools used.
