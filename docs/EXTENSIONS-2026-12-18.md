# 安卓经验落地 · 第二批（2026-12-18）

按上一轮优先级顺序实现，未扩大 v1 原有导出范围。

## P0 · 已实现

### 测光模式补齐
- 引擎：新增 `highlight_weighted`（亮度平方加权：`sum(y*y^2)/sum(y^2)`），并接入
  `params.cpp` 白名单、`Pipeline::measure_exposure_ev` / `ExposureEvs::of` /
  `measure_meter_evs`；`solve` 的 `ev_by_method` 带该值。原有 7 种测光全部保持原样。
- 前端：`EXPOSURE_METHODS` 现暴露 8 种：
  `balanced / center / highlight_weighted / center_weighted / average / median /
  protect_highlights / protect_shadows`；`RightRail` 测光下拉补全，并新增中英文标签。
- 验证：8 种名称均通过 host `set_params` + `solve`，`ctest` / host smoke / 回归基线通过。

### 扫描设置面板（已有引擎字段接出）
- `FilmParams` 新增并持久化到边车：`scannerWhiteCorrection`、
  `scannerBlackCorrection`、`scannerLensBlur`（0–20 px）。
- `wire()` 把它们作为 PRINT 层字段发送：`scanner_white_correction`、
  `scanner_black_correction`、`scanner_lens_blur`。
- RightRail ▸ Post-Dev 新增 Scanner 面板（白场校正、黑场校正、扫描柔化与复位）。
- 测试：`params.extensions.test.ts` 覆盖字段层与传输值。

### HSL 八段颜色混合器（Layer 2）
- `Adjustments` 新增 `hsl: HslBand[8]`（红/橙/黄/绿/青/蓝/紫/品红，每段 H/S/L
  −100…100，旧边车自动补零）；`decodeAdjustments` 容错解码并夹紧。
- CPU 导出路径（`layer2PixelOut` / `applyLayer2` / `filePixels`）与 WebGL 画布
  shader 同步实现 RGB→HSL→带权重调整→RGB；权重按相邻色段间距归一化，避免色段串扰。
- RightRail ▸ Post-Dev 新增 Color mixer 面板；`isNeutral` 纳入 HSL 状态。
- 测试：`hsl.test.ts` 覆盖默认/旧边车解码、单色段去饱和、色相与明度调整。

### 半格对开关
- `filmEdge.pair` 已在引擎 schema（`overscan_pair`）中；现补齐 wire 发送（仅
  `135_half` 格式为 true）与 Film Edge 面板开关，禁用时给出原因。

## 明确暂缓（未在本轮实现）

- **相纸宽容度 / 对比蒙版 UI**：`desktop/src/shared/params.ts` 记录 `toneMask` 在
  macOS 上游同样被撤回（`FeatureFlags.toneMask = false`），`PARITY.md` 也列为隐藏；
  在没有重新标定/验收前不应擅自恢复。引擎的 `contrast_mask` 字段与 kernel 保持不动。
- **镜头校正 Lensfun（Windows 镜头库）**：需要 Windows 打包镜头数据库与已校正 JPEG
  识别，工作量和验证面较大，留待单独立项。
- **纹理/清晰度与扫描 USM**：`scanner.unsharp_mask` 目前仍是引擎内部参数、未进入
  线协议 schema；若要开放需先补引擎 schema 字段与双端测试。
- **库存扩容 / Fotufilm 第二引擎 / Ultra HDR / 印刷边框**：涉及数据许可、长期维护
  或 HDR 输出链路，按计划属于 v1.1/v2 评估。
