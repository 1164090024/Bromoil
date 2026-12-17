# 安卓移植经验落地记录（2026-12-17）

依据 `docs/PLAN.md` 的分阶段计划，在 v1 收口 / P4 硬化 / v1.1 中落地的条目。

## 阶段 A — v1 收口

- **A1 预览吞吐自适应**：新增 `desktop/src/state/session/previewFlow.ts`（EMA 帧耗、
  18/34 ms 阈值、连续两帧确认、0.55–1.0 档位、120 px 量化、720 px 地板）。
  `scheduler.ts` 只在实际手势拖动时按档位缩放 live `preview_long_edge`，松手后
  `REFINE_DELAY_MS` 触发精修 live 帧，再走原有全尺寸延迟；缓存命中/取消/导出路径
  不采样。`history.ts` 暴露 `isGestureOpen()` 与 `onGestureEnd()` 钩子。
  测试：`previewFlow.test.ts`（10）与 `scheduler.test.ts`（新增慢拖动降档 + 松手精修）。
- **A2 导出产物结构自检**：新增 `engine/host/export_check.{hpp,cpp}`。
  `m_export_image` / `m_write_image` 在原子写入前校验 JPEG/TIFF/PNG/DNG 签名、段/块结构、
  尺寸、位深、唯一 ICC、EXIF 尺寸；写入后校验文件大小。支持 `tiff16_linear`
  （线性 TIFF，带线性 ICC）与 `dng16`（见 C2）。测试 `spk_export_check` 覆盖正常格式与截断、
  错 ICC、错尺寸、CRC 损坏、缺 EXIF 等失败情形；`host_smoke.py` 增测线性 TIFF 与 DNG；
  新增 `exporter.verify.test.ts` 确认 host 校验失败显示为 failed。
- **A3 回归基线**：`tools/regress.py`（`regress.sh` / `regress.ps1`）跑确定性
  96×64 画面，固定 `grain_seed=12345`、`glare_active=false`，同会话渲染两次并比较
  FNV-1a 64 哈希；`docs/REGRESSION.md` 记录 Linux 与 Windows/AMD 两条平台基线
  （`f8b18883eccf055f` / `bb3631b295f5f4c1`），CI 增加 Linux 基线门禁。

## 阶段 B — P4 硬化

- **B1 脱敏诊断包**：`desktop/src/shared/diag.ts` 输出固定 `BROMOIL-DIAG 1`
  文本（构建、GPU/驱动、能力叶子、预览档位、compat、性能摘要），路径/URI/长 blob
  脱敏、6 KB 上限、`safe()` 门禁与 6 项单测；设置 ▸ 诊断新增“复制诊断信息”。
- **B2 compat 数据层**：`desktop/src/shared/compat.ts` + `compat.json`
  （空规则 = 默认行为）；白名单 key、类型/范围/跨域校验、匹配语法（精确/列表/正则/
  通配/数值）、优先级+id 稳定排序、重复 id、`maxBuild` 过期、未知字段丢整条规则、
  kill 独立且只对已接线功能（`adaptive_preview`、`preview_refine`）生效；已接入
  预览地板/精修延迟/功能开关与启动 hello 时的 GPU 签名解析；诊断包含 plan/fired；
  `scripts/audit.mjs`（`npm run audit`，纳入 `npm run check`）禁止业务代码写 GPU 厂商分支。
- **B3 构建物身份**：`tools/check-deps.mjs` 解析 PE 导入表/ELF `DT_NEEDED` 并校验
  白名单；`desktop/scripts/package.mjs` 打包前检查依赖闭包、拒绝比引擎源码更旧的 host
  （诊断可设 `SPEKTRALAB_ALLOW_STALE_HOST=1`），并生成随包 `host/build-manifest.json`
  （版本、commit/dirty、host SHA-256、资源树哈希、导入依赖）。
- **B4 内存/大图实测**：`tools/perf_probe.py` + `docs/ENGINE-MEMORY.md`。lavapipe
  6064×4040 实测默认 full 帧高水位 1.77 GB；Windows AMD RX 9070 上 8192×5461
  （44.7 MP 合成 PNG）实测默认 full 引擎内存峰值 4.61 GB（池高水位 3.23 GB +
  persistent 1.12 GB），低于 R7 的 6 GB；striped 更快 0.07 s 但高水位多 0.53 GB，
  **不改默认**；`DiskCheckpoint` 仍仅 Apple，待 45 MP RAW 颗粒编辑实测再决定。

## 阶段 C — v1.1 条目

- **C1 预设文本分享**：`desktop/src/shared/presetText.ts`（`BROMOIL-PRESET 1`
  文本、sidecar 同源解码补全默认值、错误码）；Presets 面板支持“分享为文本”、
  “从剪贴板导入”、“套用到选中的照片/当前照片”；`applyLookToPicked` 同时写其他
  选中帧的边车并应用当前帧。4 项单测。
- **C2 线性 TIFF**：host 新增 `tiff16_linear`（线性 16 位 + 线性 sRGB/P3/ProPhoto/AdobeRGB
  ICC），导出页新增 “TIFF 线性 16 位” 格式并成为默认配方之一，`write_image` 路径
  按目标色彩空间解码后线性化；`spk_export_check` / `host_smoke` / 前端配方测试覆盖。
- **C2 DNG Linear 16-bit**：host 新增 `dng16`（LinearRaw、DNG 1.4 必备标签、
  ColorMatrix1 由目标色域 XYZ D50 反解、D50 校准光源、ActiveArea/DefaultCrop、线性 ICC），
  `write_image` / `export_image` 双路径支持，导出页新增“DNG 线性 16 位”并成为默认配方；
  `spk_export_check`、`host_smoke` 与前端配方测试覆盖。独立验证：生成的 DNG 由本仓库
  LibRaw helper 通过 `probe`/`open`/`render` 成功读回并渲染（纵向 80×120 测试样张）。
  未在 Lightroom/ACR 图形客户端中人工复测；该步保留为发布前人工检查。

## 验证命令

```bash
# Linux / WSL
cmake --build build/linux --target spektralab-host spk_export_check
ctest --test-dir build/linux --output-on-failure -E 'spk_vulkan_negative_hue'
python3 engine/tests/host_smoke.py --host build/linux/engine/host/spektralab-host --resources build/linux/engine/resources
python3 tools/regress.py --host build/linux/engine/host/spektralab-host --resources build/linux/engine/resources --expect f8b18883eccf055f

# Windows
node tools/check-deps.mjs build/host-win-x64/spektralab-host.exe
python tools/regress.py --host build/host-win-x64/spektralab-host.exe --resources build/host-win-x64/engine --expect bb3631b295f5f4c1

# Frontend
cd desktop && npm run check
```
