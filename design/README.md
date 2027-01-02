# design

scryflow の見た目の方向と、その理由。logo の正本は [images/](images) の SVG。ツールの画面の部品と icon の決まりは [AGENTS.md](../AGENTS.md) にある。

## コンセプト

**Design it on the product.**（プロダクトの上で設計しよう。）

People and agents look at the same running product and say what they think, and the agent changes it right there. No doc and no mockup. That is how the requirements get decided.

- 中心は、何を作るかを決めること。UX のフロー、比較案、手触りを、その場で確かめる
- 決めたことが自動で test されるのは補助
- 人が手で模型を置く試作の道具ではない。画面にあるのは本物のプロダクト
- 見出しと lead は英語が正本で、日本語は訳として添える

## 与えたい印象

- 洗練されている。線は細く、形は1つだけにする
- 普段使う道具の隣に置いて浮かない。手本は macOS の dock に並ぶ app icon で、候補は dock の写真に置いて確かめる
- 白は純白（`#ffffff`）。クリーム色を白として使わない

## 避ける形

| 避ける形 | 理由 |
| --- | --- |
| 既製の絵（吹き出し、カーソル）を箱に入れた icon | 野暮に見える |
| 幾何の組み合わせだけで作った mark | dock に置くと浮く |
| 色の面に白い頭文字 | Storybook に見える |
| 光沢 | てかって見える |
| 物を2つ足しただけの形 | 安易に組み合わせたように見える |

## logo

symbol は、黒い面に白いペンの丸。動いている製品の気になる所を、丸で囲んで指す動きから取った。

| file | 中身 |
| --- | --- |
| [images/icon.svg](images/icon.svg) | symbol だけ |
| [images/logo-light.svg](images/logo-light.svg) | symbol と wordmark、明るい背景用 |
| [images/logo-dark.svg](images/logo-dark.svg) | symbol と wordmark、暗い背景用 |

- symbol: 512 の枠に 424 の tile（superellipse、n=5）。面は `#1d1d1f` から `#141415` への縦の gradient、丸は `#ffffff`。暗い背景用は tile に白 16% の細い縁を付ける
- wordmark: Geist Semibold（600、SIL OFL 1.1）の小文字 `scryflow`。字は path にしてあり、font は読み込まない
- 字の色: 明るい背景は `#1d1d1f`、暗い背景は `#ffffff`
- 字間（1/1000 em）: tracking -20。2字ごとは sc 0、cr -6、ry +6、yf 0、fl -10、lo +6、ow +6
- 組み方: symbol の高さは字の大きさの 1.1 倍、中心は x-height の中心。symbol と字の間は 0.31 em
