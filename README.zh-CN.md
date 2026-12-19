<p align="center">
  <img src="desktop/src/assets/brand/bromoil-icon.svg" alt="Bromoil 应用图标" width="96" height="96">
</p>

<h1 align="center">Bromoil</h1>

<p align="center">
  面向 Windows 和 Linux 的物理建模胶片与相纸模拟器。
</p>

<p align="center">
  <strong>简体中文</strong> · <a href="README.md">English</a>
</p>

<p align="center">
  <img alt="许可证：GPL-3.0-or-later" src="https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg">
  <img alt="平台：Windows 与 Linux x64" src="https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20x64-lightgrey.svg">
  <img alt="状态：预发布 0.1.0" src="https://img.shields.io/badge/status-pre--release%200.1.0-orange.svg">
</p>

Bromoil 可以打开 RAW、TIFF、JPEG 或 PNG 照片，选择胶片和相纸，通过光谱胶片/相纸 profile、颗粒、光晕、抗光晕层、DIR 色偶联剂、放大机滤色片组合和相纸曲线完成显影与扩印，并导出内嵌色彩配置文件的 8/16 位文件和 `.cube` LUT。

Bromoil 是基于 [SpektraLab](https://github.com/JamesQiu2005/SpektraLab) 的非官方 GPL-3.0-or-later fork，而 SpektraLab 又基于 Andrea Volpato 的 [spektrafilm](https://github.com/andreavolpato/spektrafilm)。引擎、胶片/相纸 profile、打印 LUT 以及原始桌面应用均来自 SpektraLab。完整署名与许可证文本见 [`NOTICE.md`](NOTICE.md)、[`vendor/UPSTREAM.md`](vendor/UPSTREAM.md) 和 [`license/`](license/)。

> 名称借自溴油印相（bromoil）工艺。Bromoil 是一个胶片与相纸模拟器，不是溴油印相工具。

## 目录

- [功能特性](#功能特性)
- [胶片与相纸目录](#胶片与相纸目录)
- [支持的格式与平台](#支持的格式与平台)
- [安装与运行](#安装与运行)
- [快速开始](#快速开始)
- [架构与仓库结构](#架构与仓库结构)
- [性能与网络盘](#性能与网络盘)
- [本地数据与隐私](#本地数据与隐私)
- [开发与测试](#开发与测试)
- [当前限制](#当前限制)
- [故障排查](#故障排查)
- [贡献与上游同步策略](#贡献与上游同步策略)
- [文档索引](#文档索引)
- [许可证与致谢](#许可证与致谢)

## 功能特性

### 暗房：显影与打印

- **非破坏式工作流。** 每张照片先以相机原图打开；选择胶片前不会自动套用任何滤镜。所有编辑写入应用数据目录中的 JSON sidecar，不会写到照片所在目录。
- **胶片与相纸选择。** 28 个 profile 文件覆盖静态与电影胶片及相纸；可选择胶片、相纸、胶片画幅、扫描/胶片效果以及放大机滤色片组合。反转片按直接正片扫描处理，黑白胶片会匹配对应相纸。
- **物理建模效果。** 颗粒、光晕、抗光晕层、扩散、漏光、DIR 色偶联剂、高光增强、相纸响应及打印曲线由 C++20 Vulkan 渲染引擎计算，而不是套用单一通用 LUT。
- **影调与色彩控制。** 曝光、对比度、亮度、饱和度、高光、阴影、黑场/白场；五通道曲线；高光/中间调/阴影及明亮度色彩平衡；八频段 HSL 混色；扫描仪设置；RAW 解码阶段的相机白平衡与色温/色调控制。
- **白平衡吸管。** 在画面上点击中性区域，host 会根据该点反解相机色温/色调（仅 RAW + compatible16）。
- **几何与局部修饰。** 画面比例与构图辅助线裁剪、滑块或拖线校正水平、旋转/翻转、适合窗口/100% 缩放、平移、线性与径向局部蒙版、前后对比分割、按住空格查看原图、剪切警告以及鼠标位置的像素读数。
- **画面与反馈。** 画布、导航器、直方图及导出校样使用同一套几何和打印输出；耗时渲染会显示进度卡片；控件悬停显示数值；状态栏显示引擎状态。
- **历史、预设与剪贴板。** 带名称的历史步骤，支持跳转/清除，历史面板提供真正的撤销/重做按钮以及 `Ctrl+Z` / `Ctrl+Shift+Z`；支持命名预设以及单帧或多帧的复制/粘贴/同步设置。
- **双语界面与快捷键。** 支持英文和简体中文界面；`?` 或 `F1` 可打开快捷键说明，应用内文档记录了 `Ctrl` 系列快捷键。

### 图库：整理照片目录

- 基于 SQLite 的图库：根目录、照片、缩略图、标记与集合。
- 递归扫描文件夹，带进度和 EXIF 补全（相机、镜头、ISO、快门、光圈、焦距、拍摄时间）。
- 虚拟化网格，支持搜索、按相机/镜头/日期/星级/标记筛选、排序、星级评分、留用/排除标记以及集合。
- 缺失照片视图，可重新定位或移除；最近打开的文件夹；磁盘上的图库缩略图缓存。
- Windows/Linux 下图库数据库保存在应用数据目录；编辑数据仍保存在 sidecar 中，因此重建图库索引不会丢失调整结果。

### 导出

内置与自定义导出配方包括：

| 配方 | 格式 | 位深 | 色彩空间 |
|---|---|---|---|
| JPEG · Display P3 | JPEG | 8 位 | Display P3 |
| TIFF · ProPhoto | TIFF | 16 位 | ProPhoto RGB |
| TIFF linear · ProPhoto | 线性 TIFF | 16 位 | ProPhoto RGB |
| DNG linear · ProPhoto | DNG | 16 位 | ProPhoto RGB |
| PNG · sRGB | PNG | 8 位 | sRGB |
| Digital Intermediate | Cineon 风格 DI | 16 位 | Display P3* |

\* UI 中保留了 Digital Intermediate 配方，但当前 Linux/Windows Vulkan 引擎会拒绝 Cineon DI 输出；此处仅列出以保证完整性，详情见 [当前限制](#当前限制)。

- 导出配方可设置格式、位深、色彩空间、JPEG 质量、长边缩放、输出文件夹/子目录、文件名 token（`originalName`、`filmStock`、`printStock`、`date`）以及已存在文件的处理策略（`addSuffix`、`overwrite`、`skip`）。
- 批量导出处理选中的照片或当前打开的照片，保持当前帧的渲染状态，显示每帧进度/结果，并可在帧与帧之间干净停止。
- 打印 LUT 导出可为所选相纸生成 `.cube` 文件。
- 导出页中的校样是画布输出视图；实际文件写入通过 host 导出接口完成，并嵌入 ICC 配置文件。

### 性能与稳定性

- **Worker WebGL 画布。** WebView 支持时，画布在独立模块 Worker 中运行 `OffscreenCanvas` WebGL2，将纹理/瓦片上传、绘制、回读和像素采样移出 UI 线程；不支持的 WebView 自动回退到主线程渲染器。
- **原尺寸瓦片。** 全尺寸渲染保留在 host 中，只把当前视口可见的 1K 源瓦片作为数组纹理传给画布，因此 45 MP 照片编辑不需要把整帧通过 IPC 传输。
- **自适应交互预览。** 交互编辑先以受限预览边长渲染，单帧过慢时快速降档；操作安静后再做 refine。全尺寸渲染等待 UI 安静后开始，遇到用户操作会让路，并可通过 host 的 progress id 取消。
- **内存源缓存。** host 维护有上限的内存 LRU 缓存；全尺寸 refine、白平衡重解码及最近打开过的照片重开时直接从内存解码，不再重复读取网络盘。
- **网络盘（SMB）适配。** Tauri 文件命令在后台线程执行；文件夹列表提供精确文件戳供本地缩略图/sidecar 缓存使用；胶片条缩略图请求让位于交互式打开；在 UNC 路径和映射网络盘上跳过旧式邻居 sidecar 探测。

### 界面与动效

- Safelight 设计系统：只用琥珀色表达状态，照片周围保持中性深色界面，所有颜色使用 token，点击目标 32 px，卡片圆角 14 px，动效克制并支持减少动态效果。
- 高频指针、滑块、调整大小和滚动更新按显示帧合并；侧栏与胶片条拖动结束后再稳定到新尺寸。
- 无边框应用内标题栏，包含 Bromoil 内置菜单、窗口拖动区域和自定义窗口控制按钮。

## 胶片与相纸目录

`assets/StockCatalog.json` 共有 **34 个库存条目**：**25 种胶片**（含 Portra 800 Push 1/2 版本）和 **9 种相纸**。其中 27 个静态摄影条目、7 个电影摄影条目；4 种胶片为正片/反转片。[`engine/resources/profiles/`](engine/resources/profiles/) 下的 28 个 profile 文件提供底层的光谱胶片和相纸数据。

<table>
  <tr>
    <td align="center"><img src="assets/FilmCovers/kodak_portra_400.jpg" alt="Kodak Portra 400" width="140"><br><sub>Kodak Portra 400</sub></td>
    <td align="center"><img src="assets/FilmCovers/kodak_gold_200.jpg" alt="Kodak Gold 200" width="140"><br><sub>Kodak Gold 200</sub></td>
    <td align="center"><img src="assets/FilmCovers/fujifilm_velvia_100.jpg" alt="Fujifilm Velvia 100" width="140"><br><sub>Fujifilm Velvia 100</sub></td>
    <td align="center"><img src="assets/FilmCovers/fujifilm_provia_100f.jpg" alt="Fujifilm Provia 100F" width="140"><br><sub>Fujifilm Provia 100F</sub></td>
  </tr>
</table>

部分库存亮点：

- **彩色负片：** Kodak Portra 160 / 400 / 800（含 push 版本）、Gold 200、Ektar 100、Ultramax 400、Fujifilm Pro 400H、C200、X-Tra 400、CineStill 800T、Kodak Vision3 50D / 250D / 200T / 500T。
- **彩色反转片：** Fujifilm Provia 100F、Velvia 100、Kodak Ektachrome 100、Kodachrome 64。
- **黑白胶片：** Ilford HP5 Plus 400、Fujifilm Neopan 100 Acros II、Kodak T-Max 100、Kodak Tri-X 400。
- **相纸：** Fujifilm Crystal Archive Type II、Ilford Multigrade IV RC、Kodak Ektacolor Edge、Kodak Vision 2383、Kodak Vision Premier 2393、Kodak Professional Portra Endura、Supra Endura、Ultra Endura 和 Endura Premier。

全部封面位于 [`assets/FilmCovers/`](assets/FilmCovers/)；完整库存、画幅及配对关系见 [`assets/StockCatalog.json`](assets/StockCatalog.json)。

## 支持的格式与平台

### 输入文件

- **RAW 相机文件**：通过内置 LibRaw 0.23.0 snapshot 解码，支持 Nikon NEF/NRW、Canon CR2/CR3/CRW、Sony ARW、Fujifilm RAF、DNG、Olympus ORF、Panasonic RW2、Pentax PEF、Samsung SRW、Phase One IIQ、Sigma X3F 以及其他 LibRaw 支持的格式。文件选择器/文件夹过滤列表见 [`desktop/src-tauri/src/files.rs`](desktop/src-tauri/src/files.rs)。
- **位图图像**：TIFF/TIF（8/16 位整数与 32 位浮点；RGB 或灰度；未压缩、LZW、Deflate、PackBits；条带或分块）、JPEG 和 PNG。TIFF/JPEG/PNG 内嵌的矩阵/TRC 型 ICC profile 会被采用；未标记的 8 位文件按 sRGB 处理，未标记的 16 位/浮点 TIFF 按线性 ProPhoto RGB 处理。
- **不支持的输入**：BigTIFF、CMYK 或 LUT 型 ICC profile（会给出警告并回退 sRGB），以及不在 RAW 列表中且 LibRaw 无法解码的格式。

### 输出文件

Host 导出格式包括 `tiff16`、`tiff16_linear`、`tiff8`、`jpeg`、`png`、`dng16`，另有 `export_cube` 导出 `.cube` LUT。内置配方见 [导出](#导出)。

### 平台与硬件

| 平台 | 状态与要求 |
|---|---|
| **Windows 10 22H2 / Windows 11 x64** | 主要打包目标。Tauri 2 应用，需要 WebView2（缺少时 NSIS 安装器可引导安装）和支持 Vulkan 的 GPU/驱动。当前预发布安装包未进行代码签名。 |
| **Ubuntu 24.04 x64** | 支持的构建目标。需要 Vulkan loader/驱动；`mesa-vulkan-drivers` 提供 lavapipe 用于 CPU 验证。窗口需要 WebKitGTK 4.1。 |
| **Rocky Linux 10 x64** | 支持的构建目标；`webkit2gtk4.1` 来自 EPEL，静态 libstdc++ 来自 `libstdc++-static`。 |
| **macOS** | 本仓库不打包。上游 macOS 应用未 vendored 到本仓库；见 `vendor/UPSTREAM.md`。 |

- 当前版本的画布是 **sRGB 8-bit**；尚未实现显示器 ICC profile 感知，因此广色域显示器在画布上看到的是 sRGB。但导出仍可输出 Display P3 或 ProPhoto RGB 的 16 位 TIFF/DNG。
- Host 会枚举物理 Vulkan 设备并按类型/显存选择设备。多显卡机器可在 **设置 → 渲染 → 显卡** 中指定，或给 `spektralab-host` 传入 `--device <index>`，或设置环境变量 `SPEKTRALAB_VULKAN_DEVICE=<n>`。
- lavapipe 仅作为兼容性/CPU 验证设备，不作为性能基准。真实 GPU 验证记录见 [`engine/PORT_COVERAGE.md`](engine/PORT_COVERAGE.md) 和 [`docs/REGRESSION.md`](docs/REGRESSION.md)。

## 安装与运行

### Windows 安装包

发布版本通过 Tauri 的 NSIS 打包。脚本在缺少已准备的 Windows host（`build/host-win-x64/spektralab-host.exe` 及 `engine/` 资源）时会拒绝打包。

```powershell
# 1. 先构建/准备 Windows host（可在 WSL Ubuntu 24.04 中或参考 engine/WINDOWS.md）
#    bash engine/build-windows-cross.sh --no-deps

# 2. 在 Windows 上，使用 MSVC Rust + Node.js，从 desktop/ 目录运行：
cd desktop
npm ci
npm run package:win
# 每机器安装（per-machine）版本：
npm run package:win-machine
```

产物位置：

- `desktop/release/windows/Bromoil_0.1.0_x64-setup.exe`（每用户/每机器安装，安装器支持英文和简体中文）
- `desktop/release/windows-machine/Bromoil_0.1.0_x64-setup.exe`（每机器安装版本）

如果目标机器没有 WebView2，安装器会使用 WebView2 bootstrapper，安装过程可能需要联网。当前预发布安装包未做代码签名，Windows SmartScreen 可能弹出警告。

### Linux 安装包

```bash
# 先构建并准备 Linux host
engine/build-linux.sh

cd desktop
npm ci
npm run package:linux
```

产物输出到 `desktop/release/linux/`（`.deb` 和 AppImage）。Debian 包可用 `sudo apt install ./desktop/release/linux/*.deb` 安装；AppImage 执行 `chmod +x` 后运行。

### 从源码构建：引擎 host

Host 是桌面应用通过 [`desktop/HOST-PROTOCOL.md`](desktop/HOST-PROTOCOL.md) 通信的独立进程。

**Linux（Ubuntu 24.04）：**

```bash
sudo apt install build-essential cmake ninja-build glslang-tools libvulkan1 mesa-vulkan-drivers python3
engine/build-linux.sh --test
```

脚本会把固定版本的依赖下载到被 git 忽略的 `build/deps`（LibRaw 0.23.0 snapshot 与 Vulkan-Headers），构建 Vulkan 引擎和 `spektralab-host`，输出到 `build/host-linux-x64/`；带 `--test` 时还会运行 CTest 和 host smoke test。

**Windows host：**

- 在 WSL Ubuntu 24.04 中交叉构建：`bash engine/build-windows-cross.sh`（已有 `build/deps` 时可用 `--no-deps`；`--test` 会在 Wine/Xvfb 下运行 smoke）。输出到 `build/host-win-x64/`。
- 原生 MinGW/CMake 构建与验证细节见 [`engine/WINDOWS.md`](engine/WINDOWS.md)；Windows 交叉/原生布局见 [`engine/LINUX_WINDOWS.md`](engine/LINUX_WINDOWS.md)。

### 从源码构建/运行：桌面端

桌面端需要 Node.js 22 或更高版本（已在 Node 24 验证）、npm、Rust stable（Windows 上为 MSVC 工具链），以及由 `npm ci` 安装的 Tauri CLI。

```bash
cd desktop
npm ci

# 使用已准备的 host 运行 Tauri（Unix）：
SPEKTRALAB_HOST_DIR=../build/host-linux-x64 npm run dev

# Windows PowerShell：
$env:SPEKTRALAB_HOST_DIR="..\build\host-win-x64"; npm run dev

# 仅浏览器前端 + TypeScript mock host：
npm run dev:web

# Tauri + mock host（Unix shell 语法）：
npm run dev:mock
```

`SPEKTRALAB_HOST_DIR` 告诉 Tauri 外壳已准备的 host 目录；不设置时会在可执行文件旁寻找 `host-linux-x64`/`host-win-x64`。`npm run dev:web` 只启动 Vite 浏览器环境，用于界面/布局调整和 Playwright 测试，不是发布候选版本。

## 快速开始

1. 启动 Bromoil，用 **打开文件夹**（`Ctrl+O`）打开照片文件夹，或用 **打开照片**（`Ctrl+Shift+O`）打开单张照片。
2. 在 **图库** 中可以把文件夹加入为图库根目录，扫描与 EXIF 补全在后台进行。
3. 在 **暗房** 中，新打开的照片首先显示相机原图；在 **胶片** 页选择胶片，再在 **相纸** 页选择相纸。画布先显示快速预览，操作安静后自动做全分辨率精修。
4. 用右侧参数栏调整相机白平衡、曝光、曲线、色彩平衡、HSL、扫描仪与胶片画幅；用 **场景** 页处理裁剪、水平校正、旋转/翻转和放大机；用 **蒙版** 页做线性/径向局部调整。
5. 用 **历史** 面板回退/前进编辑步骤，用 **剪贴板**（`Ctrl+Shift+C` / `Ctrl+Shift+V`）复制设置，用 **预设** 保存和复用外观。
6. 打开 **导出**（`Ctrl+E`）选择配方、输出目录和命名方式，然后导出当前帧或一批选中的照片。

## 架构与仓库结构

```text
Bromoil/
├── engine/                 C++20 胶片/相纸引擎、Vulkan kernels、LibRaw 辅助、host、资源与测试
│   ├── host/               spektralab-host 进程与 HOST-PROTOCOL 实现
│   ├── src/                core、io、pipeline 与 Vulkan GPU 后端
│   ├── resources/          profile、打印 LUT、cam16 数据、minilab 表、sRGB.icc
│   └── tests/              CTest 目标与 host_smoke.py
├── desktop/                Tauri 2 + TypeScript 编辑器与原生外壳
│   ├── src/                React 界面、state/session、画布 worker、平台适配层
│   ├── src-tauri/          Rust Tauri 后端：host 管理、文件/sidecar/缩略图/图库命令
│   ├── mock-host/          用于 UI/开发/测试的 TypeScript mock host
│   ├── tests/e2e/          Playwright 端到端测试
│   └── scripts/            资源复制、图标生成、本地化提取与打包脚本
├── assets/                 胶片目录、封面图与品牌许可证文本
├── docs/                   Safelight 设计系统、回归/引擎/加固说明
├── tools/                  依赖检查、回归基线、G0 门禁
├── vendor/UPSTREAM.md      固定上游提交与所有本地 vendored 修改记录
├── license/, NOTICE.md     GPL-3.0-or-later 与第三方声明
├── PLAN.md                 范围、里程碑、门禁与风险（中文）
└── samples/                示例 NEF 与合成测试图
```

### 一次渲染的流程

1. `desktop/` 向 `spektralab-host` 发送 `open` 请求及解码选项。Host 对 RAW 使用 LibRaw `half_size` 进行交互预览解码，或解码位图，并建立引擎会话。
2. 会话把参数/图层变更发送到 C++ 引擎。`live`/`preview`/`full` 不同层级的渲染运行 Vulkan 胶片与相纸管线；Host 将结果输出变换到请求的显示色彩空间并返回 sRGB RGBA8 像素（或保留全尺寸渲染的瓦片）。
3. 画布 Worker 上传纹理/瓦片，用单个 WebGL2 pass 绘制；全分辨率原尺寸细节以可见区域的 1K 瓦片按需到达。导出时请求全分辨率渲染，并通过 host 导出 API 写文件。
4. 图库数据、设置、sidecar 与缩略图都保存在本机应用数据目录。

完整 host 协议见 [`desktop/HOST-PROTOCOL.md`](desktop/HOST-PROTOCOL.md)，界面设计约定见 [`docs/DESIGN-SAFELIGHT.md`](docs/DESIGN-SAFELIGHT.md)。

## 性能与网络盘

近期性能优化面向大尺寸 RAW 和慢速网络盘上的流畅编辑：

- **UI 与调度：** 高频输入按动画帧合并；过期渲染结果被丢弃而不是闪现；引擎进度事件合并且与画布隔离；性能追踪（`window.__spk.perf` 以及诊断中的 `trace=` 行）记录帧间隔、长任务、IPC/上传/输出 span 以及近期事件轨迹。
- **画布：** 同尺寸预览上传通过 `texSubImage2D` 复用 GPU 纹理；交互热路径关闭 mipmap 生成；像素采样使用 PBO + fence 异步读取，不阻塞 UI；输出/直方图回读等待交互与渲染安静；全尺寸渲染采用可见瓦片下发。
- **Worker 渲染：** `desktop/src/features/develop/canvas/renderWorker.ts` 在支持 `OffscreenCanvas` 时于 Worker 中持有 WebGL2 上下文、上传、绘制和回读。可在 `localStorage` 设置 `bromoil.renderWorker = 'off'` 强制使用主线程回退路径进行对比。
- **全尺寸精修：** 全分辨率 pass 以低于普通优先级运行，输出变换线程池减半并短暂让出；在 650 ms UI 安静（无拖拽/点击/滚轮/滚动/按键，无手势/弹层，窗口可见）后开始，用户输入时通过 `progress_id` 取消，安静后继续。
- **SMB 网络盘：** Tauri 文件命令为异步阻塞任务；`list_images` 返回精确的 `mtime_ns` 文件戳，用作本地缩略图/sidecar 缓存键，不再反复 stat 远程照片；sidecar 查询走本地 keyed 文件，在 UNC 路径/映射网络盘上不探测旧式邻居文件；选中帧的预览与 `open` 共享一次顺序读取；胶片条缩略图请求排在交互请求之后。Host 维护有界的 256 MB 内存源 LRU，并通过 LibRaw `open_buffer` 在重开/重解码/全尺寸升级时直接从内存解码。**不会把远程原图复制到本地磁盘**；同一会话内每帧只从共享盘读取一次，因此重启应用后第一次打开仍需要一次网络读取。

## 本地数据与隐私

所有数据都留在本机；Bromoil 不需要账号，也不会向外部服务上报数据。

| 数据 | 位置（Tauri 应用数据目录） |
|---|---|
| 编辑 sidecar | `Sidecars/<文件名>-<sha256(路径)[:16]>.spektra.json`（绝不写在照片旁边） |
| 胶片条缩略图缓存 | `Cache/Thumbs/`（校验 JPEG，超过上限会清理） |
| 图库目录 | `Catalog/catalog.sqlite` 与 `Catalog/Thumbs/` |
| 日志 | 通过 Tauri 日志插件写入操作系统日志目录，4 MB × 5 轮转 |
| 设置/预设 | 本地 WebView 存储（`localStorage`）与应用数据文档 |

可在 **设置 → 诊断** 中复制诊断报告（版本、GPU/后端信息、不支持的功能、兼容性开关、性能 trace 与备注）；报告中不包含图像内容。日志及缓存的 sidecar/缩略图目录可在同一对话框中定位。

## 开发与测试

| 命令 | 检查内容 |
|---|---|
| `cd desktop && npm run check` | 审计、TypeScript、ESLint 与 Vitest（`npm run audit`、`typecheck`、`lint`、`test`） |
| `cd desktop && npm run test:e2e` | 基于页面内 mock host 的 Playwright 端到端测试 |
| `cd desktop/src-tauri && cargo test --lib` | Rust Tauri 命令、帧封装、图库与 sidecar 测试 |
| `engine/build-linux.sh --test` | 引擎构建、CTest、已准备的 Linux host 以及 `host_smoke.py` |
| `python3 engine/tests/host_smoke.py --host build/host-linux-x64/spektralab-host --resources build/host-linux-x64/engine` | Host 协议 smoke 测试（渲染、瓦片、进度/取消、导出、EXIF、Unicode 路径、缓存/后台检查等） |
| `python3 tools/regress.py --host ... --resources ... --expect f8b18883eccf055f` | Linux 确定性回归基线（见 [`docs/REGRESSION.md`](docs/REGRESSION.md)） |
| `cd desktop && npm run package:win` / `package:linux` | NSIS Windows 安装包 / `.deb` + AppImage 打包（需要已准备的 host） |

CI（`.github/workflows/ci.yml`）会执行 Linux 引擎构建 + CTest + host smoke + 回归基线、Windows host 交叉构建，以及前端 `npm run check`。相机 RAW 文件从不提交到仓库；`samples/` 中提供了示例 NEF 和合成渐变图。

## 当前限制

Bromoil 目前是 **预发布 0.1.0**。当前 Linux/Windows Vulkan 版本的已知边界：

- 引擎目前拒绝五项上游功能，界面会禁用对应控件并显示原因：**对比蒙版**、**场景宽容度映射**、**Cineon Digital Intermediate 输出**、**片边/overscan** 与 **日期后背**。半格对在本版本中同样不支持。详见 [`desktop/PARITY.md`](desktop/PARITY.md) 和 [`engine/PORT_COVERAGE.md`](engine/PORT_COVERAGE.md)。
- 解码阶段的 **镜头校正** 不支持（LibRaw 不包含镜头 profile；host 会拒绝 `lens_correction`）。
- **显示色彩管理：** 画布目前只有 sRGB 8-bit；不支持显示器 ICC profile，也不支持广色域软打样。
- 本仓库不提供 **macOS 安装包**；仅在 Linux 和 Windows 上构建和打包，未 vendored 上游 macOS 应用。
- 生成的 Windows/Linux 安装包未配置 **代码签名/公证**；未签名构建可能触发 SmartScreen 或类似提示。
- **网络盘：** 只使用内存源缓存，不把远程原图复制到本地磁盘。从 SMB 共享盘第一次打开一帧仍需读取一次文件；在 UNC 路径/映射网络盘上刻意跳过了旧式邻居 sidecar 迁移。
- **验证硬件：** GPU 相关基线与性能记录见 [`docs/REGRESSION.md`](docs/REGRESSION.md)；lavapipe 只用于兼容性验证。针对目标机器仍建议重复进行真实 GPU 验证。

## 故障排查

- **找不到引擎 Host / 应用停留在“正在等待引擎…”。** 先构建并准备 host（`engine/build-linux.sh` 或 `engine/build-windows-cross.sh`）；开发时设置 `SPEKTRALAB_HOST_DIR`，或重新安装打包后的应用。缺少已准备的 host 时打包脚本会拒绝构建。
- **Vulkan 启动失败或选错显卡。** 安装/更新显卡厂商的 Vulkan 驱动。Linux 上 `mesa-vulkan-drivers` 提供用于 CPU 运行的 lavapipe。可在 **设置 → 渲染 → 显卡** 中指定设备，或给 `spektralab-host` 传入 `--device <index>`，或设置 `SPEKTRALAB_VULKAN_DEVICE=<n>`；引擎的设备顺序可能与 `vulkaninfo` 不同。
- **Linux 窗口无法启动 / 缺少 `webkit2gtk4.1`。** Ubuntu 上安装 WebKitGTK 4.1 运行时/开发包；Rocky Linux 10 上先启用 EPEL（`dnf install epel-release`，再安装 `webkit2gtk4.1`）。若链接时报 `cannot find -lstdc++`，在 Rocky/RHEL 上安装 `libstdc++-static`。
- **Windows 安装器无法获取 WebView2。** 如果目标机器未安装 WebView2，bootstrapper 需要联网；也可以手动安装 Evergreen WebView2 Runtime 或在联网机器上运行安装器。
- **SMB/网络盘上的照片第一次打开较慢。** 当前设计保持原图在网络盘上，只使用有界内存缓存；应用启动后的第一次打开仍需读取一次所选文件。同一会话内重复打开会复用缓存字节；胶片条缩略图首次获取后会缓存在本地。
- **需要诊断信息。** 打开 **设置 → 诊断** 并复制报告，其中包含版本、后端/GPU 能力、不支持的功能以及性能 trace 轨迹。日志位于操作系统日志目录，sidecar/缓存目录可在同一对话框中定位。
- **快捷键或手势无效。** 按 `?` 或 `F1` 打开快捷键列表；在文本框中输入时单键快捷键会被禁用（这是有意设计）。相关代码见 `desktop/src/app/keys.ts` 和 `ShortcutsDialog.tsx`。

## 贡献与上游同步策略

- `engine/`、`desktop/` 和 `license/` 是固定提交自 SpektraLab 的 vendored 代码，提交记录见 [`vendor/UPSTREAM.md`](vendor/UPSTREAM.md)。本仓库采用**单向 fork** 策略：上游更新由人工阅读并移植，不做整体合并。
- 所有对 vendored 文件的本地修改都必须记录到 [`vendor/UPSTREAM.md`](vendor/UPSTREAM.md)，注明路径和原因。
- 修改引擎或界面前请先阅读 [`docs/AGENTS.md`](docs/AGENTS.md)，其中记录了约定与已知陷阱（sidecar 后缀、图库路径、颜色/token、国际化、GPU 选择、host 就绪竞态、打包检查等）。
- 界面保持一致于 [`docs/DESIGN-SAFELIGHT.md`](docs/DESIGN-SAFELIGHT.md)，除非明确规划迁移，否则保留 macOS 兼容的 sidecar 结构，并为每个行为变更补充或更新测试。
- 提交前请运行 `cd desktop && npm run check && npm run test:e2e`、`cd desktop/src-tauri && cargo test --lib`，并在相关时重新构建 host 且运行 `engine/tests/host_smoke.py`（Linux 和/或通过 Wine/交叉构建的 Windows 版本）。行为变化时同步更新 `docs/` 下相关文档和 `vendor/UPSTREAM.md`。

## 文档索引

| 文档 | 用途 |
|---|---|
| [`docs/DESIGN-SAFELIGHT.md`](docs/DESIGN-SAFELIGHT.md) | 当前 Safelight 界面设计系统、token、组件、动效与行为契约 |
| [`desktop/HOST-PROTOCOL.md`](desktop/HOST-PROTOCOL.md) | 桌面端与 `spektralab-host` 之间的 JSON + 二进制帧协议 |
| [`desktop/PARITY.md`](desktop/PARITY.md) | 相比上游 macOS 应用已移植、部分实现、占位或跳过的功能对照 |
| [`desktop/NOTES.md`](desktop/NOTES.md) | 开发者运行日志与实现备注 |
| [`engine/LINUX_WINDOWS.md`](engine/LINUX_WINDOWS.md) | Linux/Windows 引擎构建、交叉编译、测试与 host 启动方式 |
| [`engine/WINDOWS.md`](engine/WINDOWS.md) | Windows 原生 MinGW/CMake 构建与验收门禁 |
| [`engine/PORT_COVERAGE.md`](engine/PORT_COVERAGE.md) | Vulkan 相对 Metal 的 API/kernel 覆盖与已验证限制 |
| [`docs/REGRESSION.md`](docs/REGRESSION.md) | 确定性渲染基线与更新方法 |
| [`docs/ENGINE-MEMORY.md`](docs/ENGINE-MEMORY.md)、[`docs/HARDENING-2026-12-17.md`](docs/HARDENING-2026-12-17.md)、[`docs/EXTENSIONS-2026-12-18.md`](docs/EXTENSIONS-2026-12-18.md) | 引擎内存、加固与功能扩展说明 |
| [`vendor/UPSTREAM.md`](vendor/UPSTREAM.md) | 固定上游提交、单向 fork 策略与全部本地 vendored 修改 |
| [`PLAN.md`](PLAN.md)、[`DESIGN.md`](DESIGN.md) | 历史 v1 范围计划与已取代的设计契约 |
| [`NOTICE.md`](NOTICE.md)、[`license/`](license/) | 上游署名链与完整许可证文本 |

## 许可证与致谢

Bromoil 使用 **GPL-3.0-or-later** 许可证。胶片和相纸 profile 以及打印 LUT 使用 **CC BY-SA 4.0**；LibRaw 使用 LGPL-2.1（作为独立 helper 进程构建与链接）；Tauri、React、Radix UI、d3-zoom、i18next、zustand 及其他依赖遵循各自的许可证。字标与应用图标使用源自 Yellowtail（Apache-2.0）与 Kaushan Script（SIL OFL 1.1）的字形轮廓，其声明已随应用分发。

上游署名链：`andreavolpato/spektrafilm` → `JamesQiu2005/SpektraLab` → **Bromoil**。Bromoil 与 SpektraLab、spektrafilm、bromoil.com 或任何胶片/相纸制造商无隶属关系，也未获其认可。完整声明与许可证文件见 [`NOTICE.md`](NOTICE.md) 和 [`license/`](license/)。
