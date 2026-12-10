# Criar temas do NeoPlayer

Temas personalizados são arquivos JSON importados pelo painel **Settings** em
**Install theme**. Depois de importado, o tema fica salvo neste perfil do
aplicativo; use **Share theme** para exportá-lo e compartilhar o JSON.

## Formato

O arquivo deve ter um nome e um objeto `colors` com todas as cores obrigatórias:

| Chave | Uso |
| --- | --- |
| `bg` | Fundo principal |
| `bg2` | Fundo secundário e do visualizer |
| `panel` | Painéis e cards |
| `surface` | Superfícies elevadas |
| `border` | Bordas e trilhas da seekbar |
| `cyan`, `blue`, `purple` | Destaques e controles |
| `red`, `green` | Estados e indicadores |
| `text`, `muted`, `subtle` | Níveis de texto |
| `warning` | Avisos; opcional |

Use valores hexadecimais CSS (`#RGB`, `#RGBA`, `#RRGGBB` ou `#RRGGBBAA`).
Chaves extras não são aceitas. O esquema de cores claro/escuro dos controles é
escolhido automaticamente a partir da luminosidade de `bg`.

Exemplo mínimo:

```json
{
  "name": "Meu tema",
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

O visualizer reutiliza `bg2`, `cyan`, `purple`, `blue`, `red`, `warning` e
`text` para adaptar fundo, waveform, goniômetro e espectrograma ao tema.
[`matrix.json`](./matrix.json) é um tema instalável de exemplo.
