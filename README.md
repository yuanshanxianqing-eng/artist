# 画师档案 · Artist Atlas

用于 NAI 单画师测试的私人静态图库。无需安装依赖、注册账号或配置 API Key。

## 本地使用
用 Chrome、Edge 或 Firefox 打开 `index.html`。建议使用正常窗口，不使用无痕模式。若浏览器禁止 file:// 页面使用 IndexedDB，可在该目录执行 `python -m http.server 8000`，再打开 `http://localhost:8000`。

## GitHub Pages 部署
1. 新建 GitHub 仓库（例如 `artist-atlas`），免费 GitHub Pages 通常使用公开仓库。
2. 上传 `index.html`、`.nojekyll` 和 `README.md` 到仓库根目录并提交。
3. 在仓库 Settings → Pages → Build and deployment，将 Source 设为 Deploy from a branch，选择 `main` / `(root)`，保存。
4. 部署完成后 Settings → Pages 会显示站点地址，通常为 `https://你的用户名.github.io/artist-atlas/`。

## 数据与隐私
- 网站源代码是静态文件，没有服务器、外部 CDN、分析脚本或网络上传功能。
- 画师名、分类、备注、测试参数及图片原始文件均存储于当前浏览器、当前网站来源的 IndexedDB。公开仓库并不包含你在网页里添加的数据。
- 本地文件、localhost 和 GitHub Pages 属于不同来源；更换设备、浏览器、网址时不会自动同步，请先导出再导入。
- 清除网站数据、无痕模式结束、浏览器存储回收等可能丢失数据。请定期导出 JSON 备份，备份中包含原图与全部信息，勿上传到公开仓库。
- 导入会合并同名画师的测试图并保留现有备注，重复导入会重复添加图片。图片数量很大时备份可能占用较多内存，建议定期备份。
- 当前为纯本地版本，没有云端同步、登录或自动读取 NAI 生成参数。种子与参数可手动记录。
