# Creating NeoPlayer Themes

Custom themes are JSON files imported from **Install theme** in the **Settings**
panel. Once imported, a theme is saved to this app profile. Use **Share theme**
to export and share its JSON file.

## Format

The file must include a name and a `colors` object containing all required
colors:

| Key | Purpose |
| --- | --- |
| `bg` | Main background |
| `bg2` | Secondary background and visualizer background |
| `panel` | Panels and cards |
| `surface` | Elevated surfaces |
| `border` | Borders and seekbar tracks |
| `cyan`, `blue`, `purple` | Highlights and controls |
| `red`, `green` | States and indicators |
| `text`, `muted`, `subtle` | Text levels |
| `warning` | Warnings; optional |

Use CSS hexadecimal color values (`#RGB`, `#RGBA`, `#RRGGBB`, or `#RRGGBBAA`).
Additional keys inside `colors` are not accepted. The light or dark color scheme
for native controls is selected automatically based on the brightness of `bg`.

Minimal example:

```json
{
  "name": "My theme",
  "colors": {
    "bg": "#18202b",
    "bg2": "#111923",
    "panel": "#222e3d",
    "surface": "#304154",
    "border": "#52677e",
    "cyan": "#71d7d0",
    "blue": "#78a9ed",
    "purple": "#c29bf2",
    "red": "#ee7788",
    "green": "#83d69a",
    "text": "#e4edf5",
    "muted": "#aab9c8",
    "subtle": "#78899b",
    "warning": "#efc879"
  }
}
```

The visualizer uses `bg2`, `cyan`, `purple`, `blue`, `red`, `warning`, and
`text` to adapt its background, waveform, goniometer, and spectrogram to the
theme. [`matrix.json`](./matrix.json) is an installable example theme.
