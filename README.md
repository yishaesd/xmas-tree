# 星愿手势圣诞树 · 邀请码版

一棵用手势点亮的 3D 粒子圣诞树，配一道邀请码闸门：输入六位邀请码，卡片先变成一句写给对方的圣诞祝福，停一会儿化开，再点亮属于 TA 的那棵树。

- 在线直接看：<https://yishaesd.github.io/xmas-tree/>
- 原站：<https://www.changdaxiaomaomi.com/>

## 怎么玩

| 操作 | 效果 |
| --- | --- |
| 输入邀请码 | 卡片先显示「XXX，圣诞节快乐」+ 祝福语，2.4 秒后进入树 |
| 专属链接 `?k=邀请码` | 先弹出邀请码卡并自动填好，0.7 秒后自动点亮（不跳过邀请码这一步） |
| 「没有邀请码，随便看看」 | 通用祝福进入 |
| 输错了 | 六格变红、轻轻抖一下，提示「这个暗号不对，再想想」 |

邀请码不区分大小写（输入自动转大写）。**不记住**上次的邀请码：刷新、重开、从别的链接回来，都要重新点亮一次。

进树之后：

- 底部手势：凝聚 / 散开 / 记忆球 / 星轨 / 换色（触控与鼠标也能点）
- 「开启手势摄像头」用本地打包的 MediaPipe Hands 识别手势（失败回退 CDN）
- 记忆球里是奶蛙脸（`images/naiwa/` 的 5 张图）
- 手机端闲置 5 秒自动收起控件，轻点任意处唤回

## 结构

| 文件 | 作用 |
| --- | --- |
| `index.html` | 页面骨架 + 邀请码卡片标记 + 移动端自动收起控件 |
| `styles.css` | 全部样式（含 `.gate` 邀请码闸门） |
| `src/main.js` | 3D 场景入口 |
| `src/treeEngine.js` | 粒子圣诞树引擎 |
| `src/orbTextures.js` | 记忆球纹理（奶蛙脸） |
| `src/gestureTracker.js` | 手势识别（本地 `vendor/mediapipe-hands`，失败回退 CDN） |
| `src/themes.js`、`src/audioEngine.js` | 配色主题、环境音 |
| `src/gate.js` | 邀请码逻辑：输入 / 校验 / 祝福卡片 / 深链 |
| `codes.json` | 邀请码 → 祝福语 |
| `vendor/mediapipe-hands/` | 本地手势模型（约 23MB） |
| `images/naiwa/` | 记忆球贴图 |

## 加人 = 加一行 `codes.json`

```json
"CYH520": { "to": "陈雨涵", "greet": "陈雨涵，圣诞节快乐", "line": "愿你岁岁平安，事事顺心，每一天都有好心情。" }
```

- `to`：名字。解锁后左上角标题变成「给 XX 的圣诞夜」，`document.title` 也跟着变。
- `greet`：卡片上的问候；不写就自动用「XX，圣诞快乐」。
- `line`：卡片第二行小字；留空就不显示。
- 键写大写六位（字母数字都行），因为输入会被自动转大写。

改完 `codes.json` 推上去即可，不用动 `index.html`。

## 本地预览

任意静态服务器都行（因为用了 ES module，不能用 `file://` 直接打开）：

```bash
npx serve .
# 或
python -m http.server 4176
```

然后打开 <http://127.0.0.1:4176/?k=CYH520>。

## 部署

GitHub Pages：仓库 → Settings → Pages → Source 选 `main` 分支根目录。

单页站点、全相对路径，放子路径（如 `/xmas-tree/`）或根目录都能跑。手势模型在仓库里自带，不依赖外网 CDN。
