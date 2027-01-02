---
version: alpha
name: scryflow
description: 動いているプロダクトの上で、人と agent が設計するための道具。
omitted:
  - section: spacing
    reason: scryflow の UIの値は packages/ui と packages/web/src/client/style.css が正本で、ここには写さない
  - section: rounded
    reason: scryflow の UIの値は packages/ui と packages/web/src/client/style.css が正本で、ここには写さない
  - section: motion
    reason: scryflow の UIの値は packages/ui と packages/web/src/client/style.css が正本で、ここには写さない
  - section: components
    reason: 部品は UI SDK を使い、決まりは AGENTS.md にある
colors:
  primary: "#1d1d1f"
  primary-deep: "#141415"
  on-primary: "#ffffff"
  neutral: "#ffffff"
typography:
  wordmark:
    fontFamily: Geist
    fontWeight: 600
    letterSpacing: -0.02em
---

# scryflow

## Overview

**Design it on the product.**（プロダクトの上で設計しよう。）

People and agents look at the same running product and say what they think, and the agent changes it right there. No doc and no mockup. That is how the requirements get decided.

- 中心は、何を作るかを決めること。UX のフロー、比較案、手触りを、その場で確かめる。決めたことが自動で test されるのは補助。
- 人が手で模型を置く試作の道具ではない。画面にあるのは本物のプロダクト。
- 与えたい印象は、洗練。線は細く、形は1つだけにする。
- 普段使う道具の隣に置いて浮かないこと。手本は macOS の dock に並ぶ app icon。

## Colors

- **primary（#1d1d1f）:** logo の黒い面の上端と、明るい背景に置く wordmark の色。
- **primary-deep（#141415）:** 黒い面の下端。面は上から下へ、この2色の縦の gradient にする。
- **on-primary（#ffffff）:** 面の上のペンの丸と、暗い背景に置く wordmark の色。
- **neutral（#ffffff）:** 白は純白。クリーム色を白として使わない。

暗い背景に logo を置く時は、面に白 16% の細い縁を付ける。scryflow の UIの色は `@packages/web/src/client/style.css` が正本。

## Typography

- **wordmark:** Geist Semibold（600、SIL OFL 1.1）の小文字 `scryflow`。字は path にしてあり、font は読み込まない。
- 字間は全体を -0.02em。2字ごとの補正（1/1000 em）は sc 0、cr -6、ry +6、yf 0、fl -10、lo +6、ow +6。

scryflow の UIの字は system-ui で、`@packages/web/src/client/style.css` が正本。

## Shapes

symbol は、黒い面に白いペンの丸1つ。動いている製品の気になる所を、丸で囲んで指す動きから取った。

- 面は 512 の枠に 424 の squircle（superellipse、n=5）。
- 丸は手で描いた線で、入りが細く、尾が長い。閉じきらない。
- symbol と wordmark を組む時、symbol の高さは字の大きさの 1.1 倍、中心は x-height の中心、間は 0.31em。
- asset は `@apps/web/public/icon.svg`（symbol だけ）、`@apps/web/public/logo-light.svg`（明るい背景用）、`@apps/web/public/logo-dark.svg`（暗い背景用）。

## Voice & Content Strategy

- **Terminology:** 名前は小文字の `scryflow`。見出しと lead は英語が正本で、日本語は訳として添える。
- **Tone of voice:** ツールの文字は英語。要件、フロー、画面の名前は、書いた人の言葉のまま出す（`@AGENTS.md`）。

## Do's and Don'ts

- Do: 形は1つだけにし、線は細くする
- Do: logo の候補は、dock の写真に実寸で置いて確かめる
- Don't: 既製の絵（吹き出し、カーソル）を箱に入れた icon。野暮に見える
- Don't: 幾何の組み合わせだけで作った mark。dock に置くと浮く
- Don't: 色の面に白い頭文字。Storybook に見える
- Don't: 光沢。てかって見える
- Don't: 物を2つ足しただけの形。安易に組み合わせたように見える
