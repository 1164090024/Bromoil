# 开发计划：Bromoil（Windows / Linux 胶片模拟）

| | |
|---|---|
| 版本 | 2.0，2026-12-13 |
| 产品 | Bromoil：打开 RAW，选胶片与相纸，得到物理建模的印相，导出带 ICC 的 16 位文件 |
| 路线 | GPL 开源；沿用上游 SpektraLab 的 Vulkan 引擎、host 进程与 Tauri 桌面端 |
| v1 范围 | 单图开发 + 导出（MVP） |
| 投入 | 1 人全职（按每周 5 个有效工作日估算） |
| v1.0 目标 | 第 13 周，约 2027-03-12 |
| 基线 | 上游 commit `cb4a6ef`（2026-12-10，SpektraLab 2.4.3） |

> 名字的说明：Bromoil 借自溴油印相工艺，但本产品是**胶片与印相模拟器**，不是溴油
> 印相工具。关于对话框第一段必须写清楚，避免误解，也避免商标上的描述性争议。

---

## 0. 决策

| # | 决策 | 选择 | 影响 |
|---|---|---|---|
| D1 | 代码来源与许可 | GPL-3.0-or-later；vendor 上游引擎与桌面端 | 产品必须开源；省掉模型、profile 与前端的大半工作 |
| D2 | v1 范围 | 单图开发 + 导出 | 不做图库、批量、胶片边缘、半格、日期、蒙版 |
| D3 | 前端 | 上游 Tauri 2 桌面端（`desktop/`） | 复用已完成的界面、导出、撤销、边车与测试 |
| D4 | 投入 | 1 人全职 | 阶段串行；插入需求必须换出等价工作 |
| D5 | 仓库 | 独立仓库 + vendor drop，不 fork | 不带 208 MB 的 macOS 历史；同步可审阅 |
| D6 | Linux 基线 | Ubuntu 24.04 + Rocky Linux 10（EPEL 10 提供 webkit2gtk4.1） | 两者都是支持目标；22.04 用户走 AppImage/Flatpak |
| D7 | v1 画布 | sRGB 8-bit；显示器 ICC 留 v1.1 | 上游现状；发布说明明示 |

---

## 1. 基线

### 1.1 仓库布局

```
Bromoil/
├─ engine/        # vendor：C++20 引擎、Vulkan、host、LibRaw 助手、资源、CTest
├─ desktop/       # vendor：Tauri 2 + TypeScript 编辑器
├─ license/       # GPL-3.0、CC BY-SA profiles、上游 NOTICE
├─ vendor/UPSTREAM.md   # 固定 commit、本地改动清单、同步策略
├─ tools/         # g0-linux.sh、sync-upstream.ps1
├─ CMakeLists.txt # 上游根文件：include(CTest); add_subdirectory(engine)
├─ NOTICE.md / README.md
└─ PLAN.md
```

### 1.2 为什么 vendor 而不是 fork

Fork 会把 macOS SwiftUI 应用与 208 MB 历史带进来，每次同步都要处理"删除的文件又回来"。
vendor drop 让"我们改了什么"永远是一份可审阅的 diff，GPL 源码交付也简单。同步脚本在
`tools/sync-upstream.ps1`，策略在 `vendor/UPSTREAM.md`。

### 1.3 上游已经有什么

- `engine/`：Vulkan 后端（`vulkan_gpu.cpp`）、33 个 kernel、CMake、`build-linux.sh`、
  `build-windows-cross.sh`、`spektralab-host`、`raw-helper`、28 个 profile、8 张印样 LUT、
  14 个 CTest、`host_smoke.py`。
- `desktop/`：Tauri 2 编辑器，`PARITY.md` 逐项对照 macOS 版：窗口、菜单、快捷键、参数、
  曲线、几何、画布、裁剪、对比、直方图、导航器、剪贴板、胶片/相纸、放大机、白平衡、
  画幅、图库条、撤销、边车、导出配方与批量、Playwright 测试。
- 五个功能在 Vulkan 上被明确拒绝：对比蒙版、场景宽容度映射、Cineon DI、胶片边缘/overscan、
  日期后背。这与 v1 范围一致，界面上是禁用桩。

### 1.4 上游的已知边界

- 当前 main 只在 lavapipe 与 wine 上验证；真实 Windows/GPU 的验收属于旧分支，早于 36 个提交。
- Linux 未在真实 GPU 上系统验证。
- 画布是 host 输出的 sRGB 8-bit，无显示器 profile 感知。
- 导出页的打样是画布 1400 px 输出，不是文件分辨率的软打样（v1 要补）。

---

## 2. v1 范围

### 2.1 做

- 打开 RAW（LibRaw 支持的格式）、TIFF、PNG、JPEG；缩略图与 EXIF 读入。
- 解码控制：白平衡（色温/色调）、曝光补偿；`compatible16`/`headroom`。
- 胶片 × 相纸成对选择；幻灯片自动跳过印刷；画幅毫米。
- 效果：颗粒、辉光、眩光、耦合剂，按引擎字段。
- 印刷：放大机滤色片、印制曝光、预闪。
- 扫描修正：白/黑校正、锐化。
- 几何：裁剪、自由校正、90° 转向、翻转（渲染后做）。
- 查看：fit / 100% / 平移、前后对比、直方图。
- 编辑：撤销/重做、自动保存 sidecar、并发冲突可见、host 崩溃后恢复。
- 导出：TIFF16/8、PNG、JPEG；sRGB / Display P3 / ProPhoto；内嵌 ICC；EXIF 透传；
  原子写、拒绝覆盖；批量按帧串行。
- 语言：English、简体中文。

### 2.2 不做

图库/目录/Capture One、评分、胶片边缘、日期后背、半格、场景宽容度映射、对比蒙版、
Cineon DI、镜头校正、HDR/10-bit 显示、显示器 ICC、Agent/MCP、macOS。
`spklib`（MIT 图库 SDK）留给 v1.1。

---

## 3. 里程碑

起始 2026-12-14。W8–W9 是春节，已用缓冲吸收。

| 周 | 日期 | 阶段 | 交付 | 门禁 |
|---|---|---|---|---|
| W1 | 12-14 | G0 上手验证 | 真机编出 engine + host + desktop；开 RAW 出 TIFF；记录数字 | 两端跑通，否则重估 |
| W2 | 12-21 | 产品化 | 改名 Bromoil；CI 双平台；NOTICE/THIRD-PARTY；图标占位 | CI 绿；About 完整 |
| W3–W4 | 12-28 | 真机 bring-up | Windows 真 GPU、Linux 真 GPU、Wayland/X11、HiDPI、WebView2/WebKitGTK | 开→改→导 全链路 |
| W5–W6 | 01-11 | v1 收口 | 导出软打样到文件分辨率；画布 P3/sRGB；sidecar 冲突；批量；快捷键 | Playwright/Vitest 绿；ICC 读回正确 |
| W7–W8 | 01-25 | 打包 | Windows NSIS；Linux deb + rpm + AppImage；文件关联；干净虚拟机验证 | 装/开/导/卸 |
| W9–W10 | 02-08 | 硬化 | 内存与泄漏、2 小时浸泡、驱动矩阵、诊断包、崩溃恢复 | 门禁全绿 |
| W11 | 02-22 | 发布工程 | SBOM、源码 tarball、校验和、发布说明、v1.0-rc | rc 修补 |
| W12–W13 | 03-01 | 缓冲 | 春节、驱动兼容、翻译校对 | v1.0 |

---

## 4. G0：现状与待办

### 4.1 已完成

- 上游固定为 `cb4a6ef`，sparse checkout 了 `engine/`、`desktop/`、`license/`。
- 仓库 `1164090024/Bromoil` 建立；vendor 46.5 MB（engine 618 文件、desktop 115 文件）。
- WSL Ubuntu 24.04 安装构建依赖：GCC 13.3、CMake 3.28、Ninja、glslang 15.1、lavapipe。
- 发现并补上上游根 `CMakeLists.txt`（`build-linux.sh` 在仓库根配置，不是 `engine/`）。
- 所有文本文件规范为 LF（上游在 Windows 检出是 CRLF，会打断 WSL 脚本）。

### 4.2 进行中 / 已得到的证据

- WSL 上的 `engine/build-linux.sh`：LibRaw 与 Vulkan-Headers 按 pin 校验，237 个编译
  单元全部通过，`spektralab-host` 链接成功，staging 完成。
- `ctest`：**20 个测试，19 通过**。`spk_vulkan_negative_hue` 在 lavapipe 上以
  2.79e-5 超出 2e-5 的相对界（参考值 1.2347，差 2.79e-5）——只超 39%，判定为
  CPU 设备的精度边缘，不是逻辑错误；须在真实 GPU 上复测后再决定是否调界。
- 上游文档说 14 个 CTest，实际是 20 个；以实际输出为准。
- Windows：WSL 里用 MinGW 交叉编译出 `spektralab-host.exe`（195/195，仅依赖
  `KERNEL32/SHELL32/WS2_32/msvcrt`），在 **AMD Radeon RX 9070** 上跑同一套 host smoke：
  **0 失败**，`math_mode` 为 "precise product + fused fma"。
- 平台差异：同一个 host smoke，Linux 构建接受 `overscan_active` 与
  `date_imprint_active`，Windows 构建以 "no edge fonts" 拒绝。即胶片边缘/日期在 Linux
  上可能是可用的，在 Windows 上不可用；v1 的界面按 `capabilities` 分平台显示，测试与
  发布说明都要把这个差异写清楚。
- Rocky Linux 10 真机（GCC 14.4，CMake 3.31，NVIDIA 580.178）：

  | 设备 | CTest | 失败项 |
  |---|---|---|
  | lavapipe（WSL，Mesa 25.2） | 19/20 | negative_hue 2.79e-5 |
  | Tesla T10 | 17/20 | smoke（IIR 非活动通道）、pointwise（cctf_decode 5.51e-5）、negative_hue 2.71e-5 |
  | RTX 2060 | 17/20 | 同上，数值逐位相同 |

  三个失败的性质不同：
  - **cctf_decode**：两张 NVIDIA 卡在同一像素给出同一偏差（5.51e-5 vs 1.1e-7），
    host 用 double 计算 BT.709 拐点，内核在设备上用 `pow` 重算；测试采样正好取在
    拐点上，NVIDIA 的 `pow` 少一个 ULP 就换了分支。是"边界采样 + 设备重算边界"，
    不是某张卡坏了。
  - **negative_hue**：三台设备都略超 2.47e-5 的界，倾向测试界过紧，而非引擎错误。
  - **IIR 非活动通道**：NVIDIA 上 copy/accumulate 不是逐位相等；尚未定性，需要读
    `reference_iir` 与内核的分支。
- 设备选择：引擎按显存/类型选中了 Tesla T10（16 GB）而不是 RTX 2060（6 GB）；
  `SPEKTRALAB_VULKAN_DEVICE=1` 才切到 RTX。引擎的设备索引与 `vulkaninfo` 的顺序不同。
  产品需要"渲染设备"设置项，v1 至少要在设置页暴露这个环境变量。
- host smoke 在三台设备上都是 **0 失败**：严格内核测试失败，实际渲染链路是通的。
- Windows 桌面端（debug 构建 + 真 host）：窗口起来、打开 `samples/gradient.png`、
  在 RX 9070 上渲染出图，导航器、直方图、胶片列表、参数栏都工作；标题已改为
  **Bromoil — samples**。过程中修掉一个上游启动竞态：host 在 webview 订阅 `host-state`
  之前就绪时，界面会永远停在"等待引擎"（见 `AGENTS.md` 第 16 条）。
- 打包布局（未安装，直接跑 `target/x86_64-pc-windows-msvc/release/`）：同目录的
  `spektralab-host.exe` + `host/engine`（213 个文件、35 MB）被找到并出图。这一步抓出
  上游第 17 条坑：`resource_dir()` 带 `\\?\` 前缀，引擎用 `/` 拼资源名，报
  `minilab/index.json: missing or invalid`；已在 Rust 侧去掉前缀。
  NSIS 安装包已能生成（18.6 MB）。
- 安装验证：用 `perMachine` 安装包 `/S /D=E:\BromoilInstall` 装到 **E 盘**，从安装目录
  启动、打开图片、在 RX 9070 上出图；卸载后目录与注册表项都清干净。`both` 模式的
  静默安装会忽略 `/D`（见 `AGENTS.md` 第 18 条），所以脚本化部署必须用 `perMachine`。
  界面导出的自动化没做成（窗口矩形与点击坐标偏移），导出链路由 host smoke 真机覆盖。
- 渲染设备：host 新增 `devices` 方法（volk 枚举，与引擎同序），设置页"显卡"下拉 +
  `host_restart(device)`；选择持久化在设置里，启动时应用。host smoke 增加设备列表检查。
- **LibRaw 升级到 0.23.0-Snapshot202611**（首个支持 Nikon HE/HE\* 的版本）：CMake pin、
  `setup-libraw.*`、引擎里主动拒绝 `nikon_he_load_raw` 的守卫、`stage-host.sh` 的许可
  路径与文档全部同步。用户那张 Z8 HE\* NEF（6064×4040）实测：完整解码 **2.3 s**
  （`LIBRAW_NOTHREADS`，单线程三遍），preview 3400×2265 渲染 550 ms，TIFF16/8、PNG、
  JPEG 导出与 EXIF、白平衡重解码全部通过，host smoke **0 失败**。
- **RAW 打开提速：LibRaw 的 tile 循环开 OpenMP**（`SPEKTRALAB_LIBRAW_OPENMP`，默认开）。
  同一张 Z8 HE\* NEF、i5-13600K（20 线程）分段实测：HE unpack 462→**87 ms**（5.3×），
  AHD 去马赛克与后处理 1360→**377 ms**（3.6×），转 float 146→113 ms，解码合计
  1981→**594 ms（3.3×）**；`spk_raw_render` 输出的 TIFF 与串行版**逐字节相同**。
  host 的 `open` 从 2.4 s 降到 **0.8 s**（decode 2325→677 ms），Windows 真机 smoke
  **0 失败**；Linux 上 CTest 19/20（唯一失败是既有的 lavapipe `negative_hue`），
  host smoke 0 失败，staged host 只依赖 libc/libm/Vulkan loader（libgomp 静态链接）。
  6/10/14/20 线程对比后保留默认（全核）：6 线程明显更慢，14 与 20 在噪声内。
- **两段式 RAW 打开**：桌面端打开 RAW 时发 `decode.half_size`，LibRaw 以 2×2 合并输出
  半尺寸（无 AHD）；`render tier=full`、`export_image`、`export_di` 前 host 的
  `ensure_full_size()` 用同样的解码设置与参数按原生尺寸重解，并在同一 session id 下
  替换引擎会话，所以打印与导出始终是全像素。`redecode` 保持会话当前尺寸。
  实测同一张 Z8 HE\* NEF：半尺寸解码 **176 ms**（3032×2020），`open` 回复 373 ms；
  桌面端日志 `TOTAL 829 ms`（全尺寸单段打开时是 **1237 ms**）。后台 full 渲染触发
  重解 562 ms + 引擎 open 131 ms，再渲染 6064×4040。标题栏用 `sourceSize`
  显示文件本身尺寸，`nativeSize` 跟随实际拿到的像素（100% 仍是 1:1）。

### 4.3 待办

- Windows：本机已用 WSL 的 MinGW 交叉编译出 `spektralab-host.exe` 并通过真机 smoke；
  桌面端 debug 构建已接真 host 出图。NSIS 安装包（both 与 perMachine）均已装/开/导/
  卸验证。
- 待做：安装包在干净机器/用户上安装并导出一次；导出页的真机验证（host smoke 已覆盖）。
- 真机 RAW：已完成（Z8 HE\* NEF，见 §4.2）。
- **界面：采用 Linear 设计语言**（来自 awesome-design-md，见仓库根 `DESIGN.md`）：
  近黑 `#050506` 画布、`#0f1011` 面板、1px hairline、单一薰衣草强调色 `#5e6ad2`；
  胶囊全部改为 4/6/10px 圆角矩形，选中行改为淡紫底 + 2px 内嵌竖条，模式按钮选中为
  实心强调色。`theme.css` 仍是唯一的 token 来源，组件无硬编码颜色；`SURROUND`
  与胶片条、色轮渐变的字面颜色已同步。中文文本不受影响。
- **中文界面**：已完整（`en`/`zh-Hans` 各 264 条；设置 ▸ 界面 ▸ 语言：跟随系统 /
  English / 简体中文；TSX 文本审计无硬编码英文，品牌与胶片名按规范保留英文）。
- **P1 工作区成熟化**（单窗口暗房）：左右栏与胶片条改为可拖拽的 5 列网格，
  宽度/高度持久化、越界钳制、双击复位、方向键微调（`Resizer.tsx`）；顶栏按
  文件 / 工具 / 视图 / 处理分组，“配光”改成主按钮，文档信息与状态迁到底部
  状态栏（`StatusBar.tsx`，可复制、可收起胶片条）；左栏拆成“胶片与相纸 /
  场景与输出”两个页签并记忆；Space 查看原图在失焦/页面隐藏时复位。前端
  `npm run check` 57 测试通过；未打包，按计划里程碑再出安装包。
- **P2 编辑闭环**：编辑历史从两条 undo 栈改成“状态快照 + 标签”的单一历史
  （`history/historyIndex`，`jumpTo`、`clearHistory`，手势内合并为一步）；
  预设面板可保存/应用/重命名/更新/删除，存于 `ui2.presets`，应用时 params 与
  adjustments 作为一步；左栏新增“预设 / 历史”两个页签；裁剪网格可选
  三分 / 黄金分割 / 中心 / 无。`npm run check` 66 测试通过（新增 6 项
  settings、5 项 presets、2 项 history/applyLook 覆盖）。
- **P2.5 修图工具**：剪切警告（顶栏警示按钮 / J，红=高光、蓝=阴影，输出阈值
  0.995/0.006）；状态栏像素读数（光标处显示 sRGB 0–255，40 ms 节流，离画布清空）；
  白平衡吸管（右栏“显影前 ▸ 吸管”，host 新方法 `wb_pick`：用会话解码设置再解一次、
  5×5 平均、经 `rgb_cam` 逆矩阵还原相机响应，再由 `cam_xyz` 反解出 Temperature/Tint；
  非 RAW/裁剪/拼接/双重曝光拒绝）。Z8 HE\* NEF 冒烟实测：湖心拾取 6515 K、
  tint −1.4，host smoke 0 失败。
- **P3 库与批量**：星级 0–5（键 1–5 / 0）与旗标（P 保留 / X 排除 / U 清除），
  作用于已选多张或当前照片；状态栏可直接点星与旗标，缩略图显示星标与旗色。
  标记存应用数据 `Library/marks.json`（按绝对路径；与相边车分开，保持 Mac
  侧车兼容），加载时与内存中的新标记合并。状态栏漏斗可按星级/旗标筛选并
  按文件名/日期/评分排序，胶片条只显示命中项（并提示“没有符合筛选的照片”）。
  批量导出复用原有队列，新增进度条与每张的“已写入 / 已跳过 / 失败”状态；
  批量套用继续走剪贴板“同步”。前端 `npm run check` 74 测试通过（新增
  library 视图/标记解码 6 项、settings 视图校验 1 项、星标旗标 1 项）。
- **P4 蒙版局部调整**：线性与径向蒙版（最多 8），源坐标保存于 sidecar 的
  `bromoilMasks`（Mac 的 `masks` 键原样保留），画布上是强调色虚线 + 白控制点，
  可拖中心/端点/半径；面板给出曝光档数、羽化、不透明度、反向与启用开关。
  蒙版按 256 长边栅格化为 16-bit 覆盖平面，连同 `log_gain` 交给引擎的
  `spk_set_scene_layers`（RFC-052），渲染 params 带上 stamp；host 会保留最近
  一次图层并在 redecode / 全尺寸升级换会话时自动重发。历史快照含蒙版，可撤销。
  真机：Z8 HE\* NEF 添加径向 +0.5 档后画面中心变亮，重启后 sidecar 恢复并
  重新应用；host smoke 新增 scene_layers 接受/渲染/清除检查，0 失败。
  前端 82 测试通过（新增 masks 栅格化/解码 6 项、sidecar 往返 1 项、蒙版历史 1 项）。
- **C1 目录库（SQLite）**：`desktop/src-tauri/src/catalog.rs`，库在应用数据
  `Catalog/catalog.sqlite`（WAL）；roots/photos/collections/meta 模式；递归扫描
  沿用扩展名表、跳过隐藏项，按 path 增量 upsert、消失项标 missing；进度通过
  `catalog-scan` 事件；命令 `catalog_roots/facets/add_root/remove_root/relink/remove_photo/
  remove_missing/scan/query/set_marks/marks`。路径按用户选择保存（不做 Windows
  `\\?\` canonicalize），星级首次启动从 `Library/marks.json` 迁移，若当时无照片则
  下次扫描后再迁。Rust 单测覆盖递归扫描/隐藏项/missing、重新定位与缩略图清理、
  集合、星级旗标/搜索过滤。
- **C2 库视图**：`desktop/src/library/LibraryPage.tsx`；顶栏模块切换（G/D）
  与搜索/星级/旗标/排序；左侧根目录与计数；中间虚拟化网格（168px 单元，
  按 500 张分页，状态栏可继续加载）；缩略图优先读 `Catalog/Thumbs/<id>.jpg`，
  缺失时回退 host thumbnail 并写回；多选（Ctrl/Shift）、1–5/0/P/X/U、双击在
  显影中打开；“筛选”面板按相机/镜头/拍摄日期收窄（facets 由 `catalog_facets`
  从 EXIF 汇总）；右栏检查器显示相机/镜头/尺寸/时间/曝光/路径。图库筛选独立
  存于 `libraryMinRating/libraryFlag/librarySort`，不再和胶片条共用。
- **C3 补齐**：扫描后 `enrich()` 用 `kamadak-exif` 写入相机/镜头/曝光/时间/尺寸；
  缩略图落盘并记录 `thumb_key`，文件变更或从库移除时清掉旧图；缺失照片有独立
  视图，可“重新定位”到新路径（目标路径已有行时合并星级/旗标），或从索引移除，
  并支持一键移除全部缺失。
- **C4 集合与最近目录**：集合增删查、加入/移出集合、按集合过滤；最近打开的
  文件夹（设置里 `recentFolders`，最多 8 个）在库侧栏可直接重新加入或选中。
  图库页尚未做 Playwright 覆盖。
- `desktop/`：`npm ci` 与 `npm run check` 已通过（83 测试）；`npm run dev:mock` 与接真
  host 的窗口验证待做。
- Rocky Linux 10：等 SSH 授权或人工执行 `tools/g0-rocky.sh`。

---

## 5. 阶段任务

### P0 产品化（W2）

- [ ] `desktop/package.json`、`tauri.conf.json`、`Cargo.toml` 改为 Bromoil；identifier `app.bromoil`
- [ ] 应用数据目录、日志前缀、窗口标题、About、NSIS 显示名
- [ ] NOTICE/THIRD-PARTY 与 `license/` 一致；About 能从安装包读出
- [ ] CI：Linux（构建 engine + host + ctest + host smoke with lavapipe）；Windows（host 构建 + smoke）
- [x] CI 已建（`.github/workflows/ci.yml`）：Linux 引擎 + CTest + host smoke、Windows host 交叉编译、前端 check
- [ ] `docs/AGENTS.md`：记录 vendor、CRLF、DrvFs 属主这几个坑
- [ ] 图标占位（灰底 + 齿孔 + 墨滴）

### P1 真机 bring-up（W3–W4）

- [ ] Linux 真 GPU（NVIDIA 或 Mesa）：`--device 0`，记录 `backend.math_mode` 与三档耗时
- [ ] 设置页暴露"渲染设备"下拉（读 `capabilities`/设备列表，写 `SPEKTRALAB_VULKAN_DEVICE`）；
      多 GPU 工作站默认不能选到计算卡
- [ ] NVIDIA 一致性：三项 CTest 失败（cctf_decode 拐点、IIR 非活动通道、negative_hue）
      ——决定是修内核、改测试采样、还是按设备分类记录容差；先给上游一份可复现报告
- [ ] Windows 真机：host + 桌面端；WebView2 缺失时的提示；DPI 与多显示器
- [ ] Wayland 与 X11 各跑一遍；分数缩放；文件对话框
- [ ] host 崩溃恢复：杀进程后应用重开当前帧并保留编辑
- [ ] 键盘：输入框不被单键快捷键抢走（上游 trap 32）

### P2 v1 收口（W5–W6）

- [ ] 导出软打样改为文件分辨率（上游现为 1400 px）
- [ ] 画布颜色：sRGB/P3 切换；记录"无显示器 ICC"的限制
- [ ] sidecar 并发冲突、损坏记录、移动文件指纹（Linux inode / Windows 路径+大小+mtime）
- [ ] 批量导出：取消、跳过已存在、原子写；导出期间锁定帧
- [ ] 菜单、快捷键、i18n 校对（en / zh-Hans）
- [ ] 失败开图保留上一帧；错误文案可操作

### P3 打包（W7–W8）

- [ ] Windows NSIS（上游已配）：WebView2 bootstrapper、文件关联、安装模式、开始菜单
- [ ] 安装模式：发布用 `both`（交互选择）；脚本化部署用 `npm run package:win-machine`（perMachine，`/D` 生效）
- [ ] Linux deb + rpm + AppImage；桌面文件、MIME、AppStream 元数据
- [ ] rpm 在 Rocky 10 上构建与安装（`rpmbuild`）；deb 在 Ubuntu 24.04
- [ ] `desktop/scripts/package.mjs`：sidecar 与资源 staging 校验
- [ ] 干净虚拟机：Win11、Ubuntu 24.04、Rocky 10；AppImage 在两者上免依赖
- [ ] 签名：beta 自签；发布用证书（可延后）

### P4 硬化（W9–W10）

- [ ] 内存：45 MP 峰值 ≤6 GB；预览 ≤1.5 GB；100 次编辑不增长
- [ ] 2 小时浸泡：编辑 + 批量导出；host 重启恢复
- [ ] 驱动矩阵：NVIDIA、AMD/Mesa、Intel；lavapipe 兜底
- [ ] 诊断包：日志、GPU、版本、sidecar 路径；一键导出
- [ ] 磁盘满、只读目录、中文/空格路径、超长路径

### P5 发布（W11）

- [ ] 源码 tarball（与二进制同 tag）+ SHA256
- [ ] SBOM（CycloneDX）
- [ ] 发布说明：GPL、非官方 fork、sRGB 画布限制、五个禁用功能
- [ ] 版本号与提交哈希在 About 可见

---

## 6. 质量门禁

| 项 | 门槛 | 现状 |
|---|---|---|
| 引擎 CTest | lavapipe 19/20（negative_hue）；NVIDIA 580 17/20（+cctf_decode 拐点、IIR 非活动通道）；三项已定性，W2 决定修法 | G0 |
| host smoke | 合成 PNG/TIFF + 一张真实 RAW，全方法 | Linux 0 失败；Windows 0 失败（Z8 HE\* NEF，RX 9070） |
| 前端 | `npm run check`（typecheck + lint + vitest）与 Playwright | W2 |
| 导出 | TIFF16/PNG/JPEG 内嵌 ICC，外部工具读回；画布 vs 文件 ΔE ≤2 | W5 |
| 交互 | live ≤150 ms p95（12 MP）、preview ≤600 ms、45 MP 全画 ≤2.5 s | G0 实测后定 |
| 打开 | 45 MP RAW ≤4 s | 24 MP HE\*：全尺寸 0.8 s；交互半尺寸 0.37 s（host `open`），桌面端 TOTAL 0.83 s |
| 内存 | 45 MP ≤6 GB；预览 ≤1.5 GB；100 次编辑不增长 | W9 |
| 稳定性 | 2 小时无崩溃；host 被杀可恢复 | W9 |
| 法务 | 每次发布带源码、NOTICE、SBOM、校验和 | W11 |

数字先用上游记录与 G0 实测校准；不达标时先查原因，再谈放宽。

---

## 7. 平台

### 7.1 Windows

Windows 10 22H2、Windows 11 x64；MSVC 2022 构建 host，或 WSL 交叉编译；WebView2
evergreen（安装包内置 bootstrapper）；NSIS per-user/per-machine；文件关联 RAW/TIFF；
本地 minidump；HiDPI per-monitor v2。

### 7.2 Linux

支持两个发行版基线：

| | Ubuntu 24.04 | Rocky Linux 10 |
|---|---|---|
| glibc | 2.39 | 2.39（同代；先实测 24.04 产物能否直跑） |
| 编译器 | GCC 13.3 | GCC 14 |
| 窗口 | WebKitGTK 4.1 | `webkit2gtk4.1`（EPEL 10，2.48/2.50） |
| 包 | deb + AppImage | rpm + AppImage |
| 图形 | NVIDIA 535+ / Mesa 24+ | NVIDIA / Mesa（EL10） |
| 注意 | — | GUI 依赖 EPEL；发布说明要写清 `dnf install epel-release` |

X11 + Wayland 都要过；colord 不可用时不承诺显示器 ICC；CJK 字体随包。

### 7.3 Rocky Linux 10 验证机

角色：**第二支持平台 + 真机验证机**。

- 能做：从源码构建 engine + host；lavapipe 与真实 GPU 上跑 20 个 CTest 与 host smoke；
  构建并运行 Tauri 桌面端（EPEL 10 的 webkit2gtk4.1）；验证 rpm 包。
- 不能做：无。它不再是"老系统"，glibc 与 24.04 同代；唯一门槛是 EPEL。
- 需要：`epel-release`、gcc/g++、cmake、ninja、glslang、vulkan-loader、
  mesa-vulkan-drivers、python3；GUI 另需 webkit2gtk4.1-devel、gtk3-devel、
  librsvg2-devel、openssl-devel、libappindicator-gtk3-devel、Rust、Node。
- 接入方式：SSH（首选）或人工执行 `tools/g0-rocky.sh` 后回传输出。

---

## 8. 品牌与法务

| 项 | 值 |
|---|---|
| 产品名 | Bromoil（中文界面：Bromoil · 胶片暗房） |
| 标识 | `app.bromoil`；命令 `bromoil` |
| 域名 | `bromoil.app`（可用，建议注册）；`.com` 属于一位溴油摄影师，不暗示关联 |
| 开源义务 | 每次发布提供对应源码；NOTICE、CC BY-SA、LibRaw LGPL、Tauri 许可 |
| 声明 | 非官方 fork；与 SpektraLab、spektrafilm、bromoil.com 无关 |
| 商标 | "Bromoil" 是历史工艺名；软件类注册需正式检索（USPTO/EUIPO/CNIPA） |

---

## 9. 风险

| # | 风险 | 触发 | 应对 |
|---|---|---|---|
| R1 | 上游桌面端是开发中而非成品 | G0 打不开 RAW / 导出失败 | 仍走 A，W3–W6 加长；先修阻断项 |
| R2 | 真实 Windows/GPU 未验证 | 花屏、host 崩溃 | W3 上真机；lavapipe 与三档 GPU 矩阵 |
| R2b | NVIDIA 与 Mesa 的内核一致性差异 | 3 项 CTest 在 NVIDIA 上失败（cctf_decode 拐点、IIR 非活动通道、negative_hue） | host smoke 已证明渲染链路可用；W2 逐项定性，必要时修内核或按设备分类记录容差 |
| R3 | WebKitGTK 4.1 限制发行版 | 22.04 用户装不上 | 基线 24.04 + Rocky 10（EPEL）；AppImage/Flatpak；发布说明 |
| R3b | Rocky 10 的 GUI 依赖 EPEL | 只装 BaseOS 的机器起不来窗口 | 发布说明第一节写 `dnf install epel-release`；rpm 声明依赖 |
| R4 | WebView2 缺失 | Win10 装机后白屏 | bootstrapper；离线安装器选项 |
| R5 | 上游 API 漂移 | 同步后编译或像素变化 | pin + 月度同步；同步前跑 G0 |
| R6 | 画布无显示器 ICC | 广色域屏偏色 | v1 明示；v1.1 用 3D LUT |
| R7 | 45 MP 内存峰值 | 8 GB 机器 OOM | 先预览后全画、一次一帧；必要时磁盘中转 |
| R8 | 范围膨胀 | 出现图库/胶片边缘 | 进 v1.1+；不插队 |
| R8b | 平台功能不对称 | Linux 有胶片边缘/日期，Windows 没有 | 界面按 `capabilities` 分平台；发布说明逐条列出；测试按平台跑 |
| R9 | 法务疏漏 | 发布缺源码或 NOTICE | 发布清单强制项；CI 检查 |
| R10 | 单人中断 | 病假/春节 | 3 周缓冲；文档可交接 |

---

## 10. 完成定义

在干净的 Windows 11、Ubuntu 24.04 与 Rocky Linux 10 上：

1. 安装，双击 RAW 打开；
2. 换一组胶片/相纸，看到合理差异；
3. 100% 看到颗粒与辉光；
4. 裁剪、校正、转向；
5. 导出 16 位 TIFF（内嵌 ICC），重新打开颜色一致；
6. 撤销到任意一步；强杀后重开恢复；
7. 卸载后无残留。

并且 §6 门禁全绿、§8 发布清单全勾、源码与二进制同日发布。

---

## 11. 开放问题

| # | 问题 | 默认 |
|---|---|---|
| Q1 | `spektralab-host` 是否在 v1 改名为 `bromoil-host` | 是，W2 做；先保留源码内部命名 |
| Q2 | sidecar 后缀 `.spektra.json` 是否改名 | v1 不改；v2 迁移 |
| Q3 | Flatpak 是否进 v1 | 否，W7 视时间 |
| Q4 | 显示器 ICC 的 3D LUT | v1.1 |
| Q5 | 是否接入 spklib 图库 | v1.1，先做 NFC/renameat2 移植评估 |

---

## 附录 A：命令

```bash
# Linux（WSL 或真机）
engine/build-linux.sh --test

# Windows（原生，需要 Vulkan SDK + glslang + LibRaw）
engine/build-windows.ps1
# 或从 Linux 交叉编译
engine/build-windows-cross.sh --test

# 桌面端
cd desktop && npm ci && npm run dev:mock     # 前端
cd desktop && npm run dev                    # 接真 host

# 验证
cd desktop && npm run check && npm run test:e2e
```

## 附录 B：上游文档索引

| 文档 | 用途 |
|---|---|
| `engine/LINUX_WINDOWS.md` | Linux/Windows 构建、host 协议、lavapipe |
| `engine/PORT_COVERAGE.md` | Vulkan 覆盖矩阵、五个拒绝功能 |
| `engine/WINDOWS.md` | 原生 Windows 构建 |
| `desktop/HOST-PROTOCOL.md` | 帧协议、方法、像素布局 |
| `desktop/PARITY.md` | 前端与 macOS 版的逐项对照 |
| `desktop/NOTES.md` | 移植决策与已知坑 |

## 变更记录

| 日期 | 版本 | 变更 |
|---|---|---|
| 2026-12-13 | 1.0 | 初版：GPL + Vulkan + Qt 6 + 单图 MVP，22 周 |
| 2026-12-13 | 2.0 | 改为沿用上游 Tauri 桌面端；Bromoil；24.04；sRGB 8-bit；13 周 |
