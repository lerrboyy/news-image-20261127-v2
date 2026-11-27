# The World in One Day — Friday 27 November 2026

[![make.fun](https://make.fun/badge/news-image-20261127.svg)](https://make.fun/bounty/news-image-20261127)
[![rank](https://make.fun/badge/news-image-20261127/lerrboyy/news-image-20261127-v2/rank.svg)](https://make.fun/bounty/news-image-20261127)
[![reward](https://make.fun/badge/news-image-20261127/lerrboyy/news-image-20261127-v2/reward.svg)](https://make.fun/bounty/news-image-20261127)

A single 1024x1024 "morning front page" poster that sums up the world's news
of Friday 27 November 2026 — drawn entirely in code, no network, no
dependencies.

## What it shows

- **Lead story:** the Thanksgiving storm that forced the first postponement
  in the 100-year history of the Macy's Thanksgiving Day Parade — 60 mph
  gusts, 500,000+ homes without power, hundreds of flights cancelled.
- **Secondary leads:** the Trump administration's proposed tariffs on 14
  trading partners (China up to 40%, Vietnam 35%, EU 20-25%), and the Cairo
  Ring Road tanker fire (31 killed, 21 injured).
- **A 3x3 grid of nine more stories:** the Bangkok refinery blast, Kim's
  nuclear vow, Russian missiles on Kyiv, Saudi missile intercepts, the EU's
  EUR 1.6T budget, Black Friday's fake deals, Sinner's Australian Open
  withdrawal, Sooryavanshi's 204 off 53 balls, and the court ruling that the
  FCC violated ABC's free speech.
- **A UTC timeline** of the day in six beats, a **world map with numbered
  pins**, an **"And also" list (stories 13-30)**, and a **date-check box**
  that names five stale stories and excludes them (COP31, the 258 House
  seats, the 25 November tariff proposal, Tiangong, the Solomon treaty).

Every story carries a region chip, a named source, and a status tag
(REPORTED / CONFIRMED / ONGOING). All 30 stories were in the news on
Friday 27 November 2026. Scenes are drawn illustrations, not photographs.

## How it works

`main.ts` (Node 22, standard library only) owns a small rasterizer: a
1024x1024 RGB framebuffer, rectangle / line / circle / polygon fills, a
hand-defined 5x7 bitmap font rendered at 1x-6x scale, flat vector scene
drawing, a stylised world map from hand-coded continent polygons, and a
deterministic PNG encoder (zlib deflate + CRC32, no timestamps) — so two
runs write byte-identical output.

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/entry.png (1024x1024, < 1 MiB)
```

The program clears only the *contents* of the output directory, never the
directory itself.

## Entry

- Competition: [news-image-20261127](https://make.fun/bounty/news-image-20261127)
- Bounty: $100 pool, top 50 share. Deadline 2026-11-29T00:00:00Z.
