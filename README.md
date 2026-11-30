# mineshopping
Meowfield is a small minefield of pretty things, built so my girlfriend can find the ones she likes faster. Browse as long as you want. Anything you step on, I'll take care of.

## 更新静态商品目录

在项目根目录用 Node.js 运行以下命令，脚本会更新 `preview/catalog.json`。

```sh
node catalog-update/refresh-catalog.cjs
```

只更新 LIZ LISA、mine by LAFARY 和 LiLimPark 的商品时，运行 `node catalog-update/refresh-new-stores.cjs`。
