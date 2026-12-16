# V4.1 模块化版本

功能、云端数据结构、环境变量与部署方式保持 V4 兼容。更新时请上传完整目录，不能只替换 index.html。前端为有序加载的经典脚本，共享核心状态；后端为 ES Modules。

| 文件 | 职责 |
|---|---|
| public/index.html | 页面布局 |
| public/css/app.css | 界面样式 |
| public/js/core.js | 公共状态、工具函数 |
| public/js/cloud.js | 云端同步和请求 |
| public/js/quota.js | 额度显示 |
| public/js/library.js | 图库、画师、标签 |
| public/js/gallery.js | 上传和图片对比 |
| public/js/backup.js | 备份导入导出 |
| public/js/workbench.js | 测串和批量复测 |
| public/js/parameters.js | 生成参数 |
| public/js/queue.js | 队列展示 |
| public/js/main.js | 启动 |
| src/config.mjs | 服务端配置 |
| src/model.mjs | 数据结构和参数验证 |
| src/storage.mjs | 云端存储 |
| src/state.mjs | 档案状态和备份 |
| src/nai.mjs | NAI 请求和额度 |
| src/queue.mjs | 生图队列 |
| src/http.mjs | 登录和 HTTP 工具 |
| src/routes.mjs | API 路由 |
| server.mjs | 启动入口 |

# 画师档案 V4 · 云端测串工作台

用于个人 NovelAI V5 Full / Curated 画师与画师串测试。没有画面内容提示词输入框：工作台只使用画师串、测试人数标签、可选角色词、统一负面词。保留 V1 四图位图库（空跑大封面、女生、男生、双人）、标签、收藏、稳定性、原图下载、备份导入导出与手动上传。

## 推荐部署：GitHub + Render + Supabase

GitHub 只存放代码；Render 运行 Node.js 后端；Supabase 私有 Storage 保存原始图片、档案、预设、队列和每日首次修改前的元数据快照。不使用 GitHub Pages（它不能运行后端）。也可以在其他支持常驻 Node 22/Docker 的服务商部署。请只运行一个实例，不要启用横向扩容；多个独立进程会同时修改云端索引。

1. 创建 GitHub **私有**仓库，上传本 ZIP 解压后的全部文件（包含 `.gitignore`、`Dockerfile`、`render.yaml`）。不要把实际密钥上传。
2. 在 https://supabase.com/dashboard 建立项目。在 Storage 中建立名为 `atlas-private` 的 **Private** bucket。不要开启 Public；允许 `application/json`、PNG/JPEG/WebP/GIF，或者不限制 MIME。记录 Project URL 和 **legacy service_role JWT**（Project Settings → API Keys，若界面有调整，找 Legacy API keys）。后端直接访问私有 Storage；无需另建 SQL 表，无需开放匿名访问。
3. 到 https://dashboard.render.com/ ，创建 Web Service，连接 GitHub 仓库，选择 Docker，实例数保持 1。也可以选择 Blueprint 使用附带的 `render.yaml`，先检查计划和价格。设置以下 Environment 变量：

| 变量 | 值 |
|---|---|
| `ATLAS_USER` | 自己设置的登录用户名，默认 `atlas` |
| `ATLAS_PASSWORD` | 至少 12 位的独立强密码，不要重复使用 NAI 密码 |
| `SUPABASE_URL` | `https://你的项目.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | 服务端专用 legacy service_role JWT，绝不能公开 |
| `SUPABASE_BUCKET` | `atlas-private` |
| `NAI_TOKEN` | NovelAI 官方账户设置中的 Persistent API Token（不是账户密码） |

4. 部署完成后打开服务提供的 HTTPS 地址，浏览器弹出登录框，输入 `ATLAS_USER` 和 `ATLAS_PASSWORD`。在工作台填角色词、负面词，点击“保存云端预设”。首次真实测试建议只勾选纯空跑、每项 1 张，确认 NAI API 返回图像并自动保存。
5. 旧版 V1 迁移：先打开旧网站导出 JSON 备份，再在新网站「画师档案 → 导入备份」上传该文件。不要直接删除原 V1 的浏览器数据。重复导入会追加重复图片。

## 测试使用方法

- 画师/串名称：用于归档。单画师用 `artist:xxx`，多画师串可用自己的名称。已有档案可下拉选中；使用不同画师串追加到同档案前会提醒，推荐新名称。
- 纯空跑：画师串原样（去除首尾空白）；无角色，不加场景词。其余项目只加 `1girl, solo`、`1boy, solo` 或 `1girl, 1boy`；带角色的项目通过 V5 结构化角色提示词送入女生/男生设定。自动质量词与内置负面预设关闭，负面词由用户提供。
- 七个模式可单独勾选。每项 1–8 张。默认同轮共享 Seed，固定 Seed 时下一轮递增 1；留空时每轮随机。单张任务顺序执行，不并发。任务提交时保存参数快照，因此之后改预设不会影响已提交任务。
- 生成后将原始 PNG 和元数据自动保存至私有 Storage。成功后才标记完成。前端展示 Seed、角色模式、画师串与关键参数；完整设置保存在记录里。手动上传也走云端保存。退出网页不会主动取消服务端队列。
- 如果 NAI 或云端异常，暂停队列，不自动重复调用 NAI。可以跳过、取消剩余或手动重试；如果图片已成功保存至云端或服务端暂存区，则先尝试恢复已有图，否则重试可能再次消耗额度。服务重启时正在执行的任务标记为中断，手动处理后继续。已完成结果不重复生成。
- 服务端默认暂存目录 `./spool`。若希望云端存储暂时故障、服务重启时也尽量保留已生成图片，应在托管服务配置持久磁盘并设置 `ATLAS_SPOOL_DIR` 为磁盘路径，例如 `/var/data/atlas-spool`。没有持久磁盘时，云端未写入的暂存原图可能随容器重启丢失。
- 在「画师档案」点击空图位上传，点击已有图片查看或并排对比；可指定每组展示图。删除档案/图片只删除索引引用，暂不删除云端原始对象，防误删（因此不立即释放空间）。

## 防丢失与安全边界

- 私有 bucket 中 `library.json` 是当前索引，`images/` 保存原图，`backups/YYYY-MM-DD.json` 保存每日首次变更前的索引。每天的快照不复制图片，也不是独立异地备份。如需从快照恢复，先停止服务、下载当前索引备份，再在 Supabase 中将选定快照复制替换 `library.json`，然后重启。
- 定期在网页导出 JSON 全量备份（内含原图，可能很大）；它与 V1 兼容。测试预设、队列历史完整保存在云端索引，网页 JSON 备份侧重画师档案与图片。另存独立离线备份，避免账号丢失、供应商停止服务、误删 bucket 或超配额导致的数据损失。
- Supabase/托管服务的存储、流量、休眠、额度与价格以账户所选套餐为准。免费实例可能休眠、重启或限制资源，想长期连续跑队列优先常驻服务。V5 生图是否消耗电量或 Anlas 由 NovelAI 判定，本项目没有费用豁免。不要将密钥填进网页、GitHub 文件、截图或聊天；只填托管平台的环境变量。使用 HTTPS 和独立强密码，不将该单用户服务共享给其他人。
- 目前服务端为单实例设计，图库索引保存在单个 JSON 对象；很大的图库/备份或多用户需求应进一步改为数据库与分页加载。浏览器图库逐张加载图片，下载全量备份会占用内存。

## 本地试用（不会调用 NAI，不会上云）

需要 Node.js 22+，无需安装第三方 npm 依赖。macOS / Linux：

```sh
ATLAS_LOCAL=1 ATLAS_MOCK=1 ATLAS_PASSWORD='test-password-long' npm start
```

PowerShell：

```powershell
$env:ATLAS_LOCAL='1'; $env:ATLAS_MOCK='1'; $env:ATLAS_PASSWORD='test-password-long'; npm start
```

浏览器打开 `http://localhost:3000`，用户名 `atlas`，密码为上述测试密码。模拟图片仅为占位 PNG，数据存放在 `data/`，不是云端。真实云端部署不要设置 `ATLAS_LOCAL` 或 `ATLAS_MOCK`。运行 `npm test` 检查后端认证、任务排队、分类、固定 Seed、上传以及重启持久化；`npm run check` 检查服务端语法。

## 已验证与未验证

已通过 Node 服务端/浏览器脚本语法检查、模拟 API 自动化测试（8 张、四类、两轮固定 Seed、手动上传、重启后数据保留）。当前环境浏览器访问 localhost 被管理策略阻止，未完成实际浏览器交互测试；真实 Supabase 项目和 NovelAI V5 Token 尚未配置，因此真实云端上传、V5 接口和线上部署仍需要首次验收。NAI 采用官方持久 Token 及 `image.novelai.net/ai/generate-image`，V5 参数参考官方 Swagger 与公开的 V5 实测资料；接口变更时可能需要调整。参考：https://image.novelai.net/docs/index.html 、https://docs.novelai.net/en/image/models/ 、https://supabase.com/docs/guides/storage/serving/downloads 。

## V3 更新（2026-12-16）

- 单画师模板 `1.3::artist:,::`，直接在冒号后填写名字；自动从 `artist:` 标签识别归档名称，混串按多个画师命名。
- 批量导入每行一个画师名，兼容 `artist:名称`，忽略空行及大小写重复项。每位单独使用 1.3 权重并自动建档。每批最多 200 位、6000 次生成；相同 Seed 模式在不同画师间共享每轮 Seed。
- 图库新增批量选择、当前筛选结果全选、导入画师串（去重、初始统一 1.3，可编辑）及标记无效。无效档案默认隐藏，使用稳定性筛选中的“无效画师”找回并恢复；标记时跳过未开始的任务，已提交的请求无法撤回。原来的删除按钮仍可移除档案索引，云端原图保留。
- `/api/quota` 服务端读取 `https://image.novelai.net/user/subscription`，只向页面返回必要余额字段。每 30 秒刷新，可手动刷新。电量和订阅/购买 Anlas 分开显示；如果缺字段显示未知。
- 免费图估计以官方公开的约 1730 张/100%（1MP、23 步）为基准，按尺寸及步数的估计成本比例折算。付费图估计按社区公开的 V5 成本公式计算。不是官方实时计费报价，不包含未来回充、促销或特殊计费；实际余额可能变化。来源：https://journal.novelai.net/opus-usage-limit-explained/ 及 https://github.com/RhNu/novelai-bridge/blob/main/docs/anlas-pricing.md 。
- 每张生图前检查免费额度（除非明确允许 Anlas）；无额度、查询失败、规格不符合免费条件会暂停。额度检查与生成不是原子操作，不能绝对保证不扣 Anlas，尤其同时在官网生成时。暂停后可继续或明确同意扣点再继续；不会自动重试不确定的请求。
- 兼容 V2 `library.json`，不需要迁移数据。更新服务前先暂停并结束队列、导出备份；保留原 Supabase 配置和 bucket。不要删除旧云存储。仍采用单服务实例，不支持同时运行多个 worker。
- 本地模拟测试覆盖旧版队列、批量去重、跨画师种子、自动命名、自动归档、无效画师跳过和额度字段。真实账号额度、真实扣费和浏览器交互尚需实际部署验收。

## V4 更新：逐个复测与生成参数

- 图库批量选择后有两个按钮：**组合成串测试** 把选中的画师组合为一个串；**逐个画师复测** 提取画师名（从混串中也可提取），排除已标记无效的同名画师，大小写去重并填入工作台批量导入框。用户勾选测试项后开始队列，仍按每位 `1.3::artist:名称,::` 逐个生成，追加原档案。
- 生成参数面板按参考截图排列。新增 Full/Curated、Effort、Guidance Rescale、宽高输入、竖方横快捷尺寸、Quality Tags 三档、Furry、Background、透明背景、Text Rendering。默认 Full / High / Euler / Karras / 28 步 / Guidance 4 / Rescale 0 / 1 张 / Seed 0（随机）/ 832×1216 / 所有额外模式关闭。张数指每项的顺序出图数，而非单次 API 请求张数。
- 预设下拉含 Full、Curated、Medium 默认参数及一个独立的云端自定义参数预设。旧版用户保留已保存的设置，可套用截图默认值重置。
- Medium 仅 Full 可用，14 步、Euler Ancestral、Rescale 0，固定 Heavy UC（自定义负面词不发送，输入内容保留）。V5 强制关闭 SMEA、Decrisper、Variety+。Text Rendering 开启后限 Full 750 字符 / Curated 374 字符。质量词通过明确追加官方列出的标签实现，避免重复自动追加。
- 尺寸为 64 的倍数，每边 64–2048，最大 3MP，这是本工具设置的保守限制。额度估计仍是近似值，不能保证真实扣费，Medium 依据实际 14 步参数估计。
- V4 使用同一个 V2/V3 私有云端 `library.json`，无需迁移数据。建议升级前导出备份，并停止未完成的任务。
- 官方参考：https://docs.novelai.net/en/image/effort/ 、https://docs.novelai.net/en/image/qualitytags/ 、https://docs.novelai.net/en/image/textrendering/ 。模型 ID 和请求字段依据公开资料实现，真实 NAI 请求及 Supabase 写入仍需用自己的账号实际验证。
