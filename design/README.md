# design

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
