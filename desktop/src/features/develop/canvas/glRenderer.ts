// glRenderer.ts — the canvas, in WebGL2 (the Mac's `Canvas/Renderer.swift`
// + `canvasFragment` and `layer2` in Shaders.metal, folded into one pass).
//
// The host hands over sRGB-encoded rgba8 (`display: "srgb"`), so the shader
// does no colour management: it samples the print through the geometry map,
// runs Layer 2, and writes. The geometry map is `geometryMap` from the Metal
// shader, transliterated; `src/shared/geometry.ts::shaderMap` is the same
// function in TypeScript and `geometry.test.ts` pins it to the model's
// `sourcePoint`, so the canvas, the export and the navigator agree (trap 33).
//
// The same program renders the *output* (geometry + Layer 2, no viewport) to
// an offscreen target for the navigator and the histogram, so those surfaces
// show exactly the canvas's frame.

import { type Adjustments, CURVE_TABLE_SIZE, SRGB_MID_GREY, curveTables, layer2Uniforms } from '@shared/adjustments';
import { type Geometry, type GeometryUniform, GEOMETRY_DEFAULT, uniform } from '@shared/geometry';
import { recordSpan } from '@shared/perfTrace';
import { TILE_SLOTS } from '@shared/tiles';

export interface TileUpload {
  layer: number;
  /** Identifies the source cell; a changed key re-uploads the layer. */
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  data: Uint8Array;
}

export interface TileSetInfo {
  token: string;
  width: number;
  height: number;
  tileSize: number;
}

const VERT = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uImage;
uniform sampler2D uOriginal;
uniform sampler2D uCurves;
uniform bool uHasImage;
uniform bool uHasOriginal;

// native-detail tiles (host-retained; only visible cells are fetched)
uniform sampler2DArray uTiles;
uniform sampler2D uTileMap;
uniform bool uHasTiles;
uniform vec2 uFullSize;
uniform float uTileSize;

// viewport: output uv = (fragPx - offset) / size
uniform vec2 uViewport;      // device px
uniform vec2 uOffset;        // device px, top-left of the output
uniform vec2 uOutSize;       // device px of the output on screen
uniform bool uOffscreen;     // render the output itself (navigator, histogram)
uniform float uSurround;

// geometry (display) — GeometryUniform
uniform vec2 gCentre;
uniform vec2 gHalf;
uniform vec2 gCosSin;
uniform vec2 gPixelRatio;
uniform int gTurns;
uniform int gFlips;
uniform bool gActive;

// crop being edited: dim outside it
uniform bool uClipWarn;        // mark clipped highlights / shadows
uniform bool uEditingCrop;
uniform vec2 cCentre;
uniform vec2 cHalf;
uniform vec2 cCosSin;

uniform int uCompare;        // 0 off, 1 split, 2 original only
uniform float uSplit;

// layer 2
uniform bool lEnabled;
uniform vec3 lWb;
uniform float lExposure;
uniform float lContrast;
uniform float lBrightness;
uniform float lSaturation;
uniform float lHighlights;
uniform float lShadows;
uniform float lBlack;
uniform float lWhite;
uniform vec3 lCbMaster;
uniform vec3 lCbShadows;
uniform vec3 lCbMidtones;
uniform vec3 lCbHighlights;
uniform vec4 lCbLum;
uniform vec3 lHsl[8];
uniform bool lHslActive;
uniform float lVignetteAmount;
uniform float lVignetteMid;
uniform float lMidGrey;
uniform bool lCurves;

vec2 geometryMap(vec2 uv) {
  if (!gActive) return uv;
  vec2 u = uv;
  if ((gFlips & 1) != 0) u.x = 1.0 - u.x;
  if ((gFlips & 2) != 0) u.y = 1.0 - u.y;
  if (gTurns == 1) u = vec2(u.y, 1.0 - u.x);
  else if (gTurns == 2) u = vec2(1.0 - u.x, 1.0 - u.y);
  else if (gTurns == 3) u = vec2(1.0 - u.y, u.x);
  float px = (u.x - 0.5) * 2.0 * gHalf.x;
  float py = (u.y - 0.5) * 2.0 * gHalf.y * gPixelRatio.y;
  float rx = px * gCosSin.x - py * gCosSin.y;
  float ry = px * gCosSin.y + py * gCosSin.x;
  return vec2(gCentre.x + rx, gCentre.y + ry * gPixelRatio.x);
}

bool insideCrop(vec2 suv) {
  float dx = suv.x - cCentre.x;
  float dy = (suv.y - cCentre.y) * gPixelRatio.y;
  float lx =  dx * cCosSin.x + dy * cCosSin.y;
  float ly = -dx * cCosSin.y + dy * cCosSin.x;
  return abs(lx) <= cHalf.x && abs(ly) <= cHalf.y * gPixelRatio.y;
}

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

float tonePosition(float l, float m0) {
  float m = clamp(m0, 0.0, 1.0);
  if (m <= 0.0 || m >= 1.0) m = 0.5;
  return (l <= m) ? 0.5 * l / m : 0.5 + 0.5 * (l - m) / (1.0 - m);
}

float curve(float x, int row) {
  float n = ${CURVE_TABLE_SIZE}.0;
  float u = (clamp(x, 0.0, 1.0) * (n - 1.0) + 0.5) / n;
  return texture(uCurves, vec2(u, (float(row) + 0.5) / 5.0)).r;
}

vec3 rgbToHsl(vec3 c) {
  float mx = max(max(c.r, c.g), c.b);
  float mn = min(min(c.r, c.g), c.b);
  float d = mx - mn;
  float h = 0.0;
  if (d > 1e-8) {
    if (mx == c.r) h = mod((c.g - c.b) / d, 6.0);
    else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h *= 60.0;
    if (h < 0.0) h += 360.0;
  }
  float l = (mx + mn) * 0.5;
  float s = d > 1e-8 ? d / (1.0 - abs(2.0 * l - 1.0)) : 0.0;
  return vec3(h, s, l);
}

vec3 hslToRgb(vec3 hsl) {
  float h = hsl.x;
  float s = hsl.y;
  float l = hsl.z;
  float c = (1.0 - abs(2.0 * l - 1.0)) * s;
  float x = c * (1.0 - abs(mod(h / 60.0, 2.0) - 1.0));
  float m = l - c * 0.5;
  vec3 rgb;
  if (h < 60.0) rgb = vec3(c, x, 0.0);
  else if (h < 120.0) rgb = vec3(x, c, 0.0);
  else if (h < 180.0) rgb = vec3(0.0, c, x);
  else if (h < 240.0) rgb = vec3(0.0, x, c);
  else if (h < 300.0) rgb = vec3(x, 0.0, c);
  else rgb = vec3(c, 0.0, x);
  return rgb + m;
}

vec3 applyHsl(vec3 c) {
  if (!lHslActive) return c;
  float centers[8] = float[8](0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 270.0, 300.0);
  float radii[8] = float[8](30.0, 30.0, 30.0, 60.0, 60.0, 30.0, 30.0, 30.0);
  vec3 hsl = rgbToHsl(c);
  float wsum = 0.0;
  float dh = 0.0, ds = 0.0, dl = 0.0;
  for (int i = 0; i < 8; i++) {
    float dist0 = abs(hsl.x - centers[i]);
    float dist = min(dist0, 360.0 - dist0);
    float w = max(0.0, 1.0 - dist / radii[i]);
    wsum += w;
    dh += w * lHsl[i].x;
    ds += w * lHsl[i].y;
    dl += w * lHsl[i].z;
  }
  if (wsum <= 0.0) return c;
  hsl.x = mod(hsl.x + (dh / wsum) * 30.0 + 360.0, 360.0);
  hsl.y = clamp(hsl.y * (1.0 + ds / wsum), 0.0, 1.0);
  hsl.z = clamp(hsl.z + (dl / wsum) * 0.25, 0.0, 1.0);
  return hslToRgb(hsl);
}

vec3 layer2(vec3 c, vec2 suv) {
  if (!lEnabled) return c;
  c *= lWb;
  if (lExposure != 1.0) c = pow(pow(max(c, 0.0), vec3(2.2)) * lExposure, vec3(1.0 / 2.2));
  if (lContrast != 0.0) { float k = 1.0 + lContrast * 1.2; c = (c - lMidGrey) * k + lMidGrey; }
  if (lBrightness != 0.0) c = pow(max(c, 0.0), vec3(1.0 / (1.0 + lBrightness * 0.8)));
  float l = tonePosition(luma(c), lMidGrey);
  if (lShadows != 0.0) { float w = (1.0 - l); w = w * w; c += lShadows * 0.25 * w * (1.0 - c); }
  if (lHighlights != 0.0) { float w = l * l; c += lHighlights * 0.25 * w * (lHighlights > 0.0 ? (1.0 - c) : c); }
  c = (c - lBlack) / max(1.0 - lBlack - lWhite, 0.05);
  l = luma(c);
  c = l + (c - l) * lSaturation;
  float ls = clamp(tonePosition(l, lMidGrey), 0.0, 1.0);
  float wS = (1.0 - ls) * (1.0 - ls);
  float wH = ls * ls;
  float wM = max(1.0 - wS - wH, 0.0);
  c += lCbMaster + lCbShadows * wS + lCbMidtones * wM + lCbHighlights * wH;
  c *= 1.0 + lCbLum.x + lCbLum.y * wS + lCbLum.z * wM + lCbLum.w * wH;
  c = applyHsl(c);
  if (lCurves) {
    c = clamp(c, 0.0, 1.0);
    float ly = luma(c);
    float ly2 = curve(ly, 1);
    c *= (ly > 1e-4) ? (ly2 / ly) : 1.0;
    c = clamp(c, 0.0, 1.0);
    c = vec3(curve(c.r, 0), curve(c.g, 0), curve(c.b, 0));
    c = vec3(curve(c.r, 2), curve(c.g, 3), curve(c.b, 4));
  }
  if (lVignetteAmount != 0.0) {
    vec2 p = suv - 0.5;
    float d = length(p * 2.0);
    float fall = smoothstep(lVignetteMid * 1.2, 1.5, d);
    c *= 1.0 + lVignetteAmount * fall * 0.9;
  }
  return clamp(c, 0.0, 1.0);
}

vec3 printAt(vec2 suv) {
  if (!uHasTiles) return texture(uImage, suv).rgb;
  vec2 pix = suv * uFullSize;
  ivec2 cell = ivec2(floor(pix / uTileSize));
  ivec2 dims = textureSize(uTileMap, 0);
  if (cell.x >= 0 && cell.y >= 0 && cell.x < dims.x && cell.y < dims.y) {
    float n = floor(texelFetch(uTileMap, cell, 0).r * 255.0 + 0.5);
    if (n > 0.5) {
      vec2 local = fract(pix / uTileSize);
      return texture(uTiles, vec3(local, n - 1.0)).rgb;
    }
  }
  return texture(uImage, suv).rgb;
}

void main() {
  vec2 ouv;
  if (uOffscreen) {
    ouv = vUv;
  } else {
    vec2 px = vUv * uViewport;
    ouv = (px - uOffset) / uOutSize;
    if (ouv.x < 0.0 || ouv.y < 0.0 || ouv.x > 1.0 || ouv.y > 1.0) {
      outColor = vec4(vec3(uSurround), 1.0);
      return;
    }
  }
  vec2 suv = geometryMap(ouv);
  if (suv.x < 0.0 || suv.y < 0.0 || suv.x > 1.0 || suv.y > 1.0) {
    outColor = vec4(vec3(uSurround), 1.0);
    return;
  }
  bool before = uCompare == 2 || (uCompare == 1 && ouv.x < uSplit);
  vec3 c;
  if (before && uHasOriginal) {
    c = texture(uOriginal, suv).rgb;
  } else if (uHasImage) {
    c = layer2(printAt(suv), suv);
  } else {
    c = vec3(uSurround);
  }
  if (uClipWarn && !before) {
    float hi = max(c.r, max(c.g, c.b));
    float lo = min(c.r, min(c.g, c.b));
    // A diagonal hatch tinted with the palette's danger and channel blues:
    // clipped areas stay readable without painting over the picture in a flat
    // block. Only the on-screen draw enables this; output/histogram stay true.
    float stripe = step(0.5, fract((gl_FragCoord.x + gl_FragCoord.y) / 8.0));
    if (hi >= 0.995) {
      c = mix(c, vec3(0.910, 0.322, 0.306), 0.55 + 0.35 * stripe);
    } else if (lo <= 0.006) {
      c = mix(c, vec3(0.365, 0.490, 0.910), 0.55 + 0.35 * stripe);
    }
  }
  if (uEditingCrop && !insideCrop(suv)) c *= 0.4;
  if (!uOffscreen && uHasImage) {
    // Static ordered noise of half an 8-bit step breaks banding in smooth
    // skies and paper gradients without touching offscreen output.
    float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    c += (n - 0.5) / 255.0;
  }
  outColor = vec4(c, 1.0);
}`;

export interface DrawState {
  /** Device px of the canvas. */
  viewport: { width: number; height: number };
  /** Device px: where the output's top-left is and how big it is on screen. */
  offset: { x: number; y: number };
  outSize: { width: number; height: number };
  /** The geometry used to map output → source (identity-crop while cropping). */
  display: Geometry;
  /** The crop being edited (dims outside), or null. */
  editingCrop: Geometry | null;
  /** The source's size in pixels (the native frame's; the texture may be smaller). */
  sourceSize: { width: number; height: number };
  adjustments: Adjustments;
  compare: 0 | 1 | 2;
  split: number;
  surround: number;
  /** Mark clipped highlights (red) and shadows (blue) instead of their colour. */
  clipWarn: boolean;
}

export class GLRenderer {
  readonly gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private loc = new Map<string, WebGLUniformLocation | null>();
  private image: WebGLTexture;
  private original: WebGLTexture;
  private curves: WebGLTexture;
  private hasImage = false;
  private hasOriginal = false;
  private curvesKey = '';
  private tiles: WebGLTexture | null = null;
  private tileMap: WebGLTexture | null = null;
  private tileWidth = 0;
  private tileHeight = 0;
  private tileSize = 0;
  private tileCols = 0;
  private tileRows = 0;
  private tileToken = '';
  private tileReady = false;
  private tileUploaded = new Map<number, string>();
  private tileMapUploaded = new Uint8Array(0);
  private fbo: WebGLFramebuffer | null = null;
  private sampleError = false;
  private fboTex: WebGLTexture | null = null;
  private fboSize = { width: 0, height: 0 };
  /** Dimensions currently allocated on each uploaded texture (reuse via texSubImage2D). */
  private uploadDims = new WeakMap<WebGLTexture, { width: number; height: number }>();
  /** Asynchronous pixel sampling: one pixel read into a PBO behind a fence. */
  private packBuffer: WebGLBuffer | null = null;
  private packFence: WebGLSync | null = null;
  private packPos = { x: 0, y: 0 };
  private packOut = new Uint8Array(4);
  readonly maxTexture: number;

  constructor(canvas: HTMLCanvasElement | OffscreenCanvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('WebGL2 is not available in this webview');
    this.gl = gl;
    this.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    this.program = this.link();
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const a = gl.getAttribLocation(this.program, 'aPos');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.image = this.texture(gl.LINEAR);
    this.original = this.texture(gl.LINEAR);
    this.curves = this.texture(gl.LINEAR);
  }

  private link(): WebGLProgram {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('program: ' + gl.getProgramInfoLog(p));
    return p;
  }

  private texture(filter: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private u(name: string) {
    if (!this.loc.has(name)) this.loc.set(name, this.gl.getUniformLocation(this.program, name));
    return this.loc.get(name)!;
  }

  /** Upload rgba8 (top row first). A frame larger than the GPU allows is refused. */
  private upload(tex: WebGLTexture, img: { width: number; height: number; data: Uint8Array } | null): boolean {
    if (!img) return false;
    if (img.width > this.maxTexture || img.height > this.maxTexture) return false;
    const gl = this.gl;
    const t0 = performance.now();
    const prev = this.uploadDims.get(tex);
    const reused = !!prev && prev.width === img.width && prev.height === img.height;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    // Reuse the existing GPU allocation for same-sized frames (slider drags
    // and rapid film switches keep the preview edge): texSubImage2D avoids
    // tearing down and reallocating the texture storage every frame.
    if (reused) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, img.width, img.height, gl.RGBA, gl.UNSIGNED_BYTE, img.data);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, img.width, img.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, img.data);
      this.uploadDims.set(tex, { width: img.width, height: img.height });
    }
    // A synchronous generateMipmap here stalled every interactive upload;
    // level 0 with LINEAR is the hot path. Mipmaps were a fit-view nicety, not
    // worth a driver sync per slider frame.
    recordSpan('gl.upload', performance.now() - t0, {
      width: img.width,
      height: img.height,
      bytes: img.width * img.height * 4,
      reused: reused ? 1 : 0,
    });
    return true;
  }

  setImage(img: { width: number; height: number; data: Uint8Array } | null) {
    this.hasImage = this.upload(this.image, img);
  }

  /**
   * Start an asynchronous 1×1 readback of the displayed framebuffer at a
   * device-px position (top-left origin). The pixel is copied into a PBO and
   * guarded by a fence; `pollSample` collects it without blocking the UI on
   * the GPU, which matters while the engine is rendering on the same device.
   */
  queueSample(x: number, y: number): boolean {
    const gl = this.gl;
    if (this.packFence) return false;
    const px = Math.round(x);
    const py = Math.round(y);
    if (px < 0 || py < 0 || px >= gl.drawingBufferWidth || py >= gl.drawingBufferHeight) {
      this.packPos = { x: px, y: py };
      this.packOut.set([0, 0, 0, 0]);
      return false;
    }
    if (!this.packBuffer) this.packBuffer = gl.createBuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.packBuffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, 4, gl.STREAM_READ);
    gl.readPixels(px, gl.drawingBufferHeight - 1 - py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.packFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    this.packPos = { x: px, y: py };
    return !!this.packFence;
  }

  /** Poll the pending sample: the RGB triple when ready, 'pending', or null. */
  pollSample(): { rgb: [number, number, number] } | 'pending' | null {
    const gl = this.gl;
    const fence = this.packFence;
    if (!fence) return null;
    const status = gl.clientWaitSync(fence, 0, 0);
    if (status === gl.TIMEOUT_EXPIRED) return 'pending';
    gl.deleteSync(fence);
    this.packFence = null;
    if (status === gl.WAIT_FAILED) return null;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.packBuffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.packOut);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    if (!this.sampleError && gl.getError() !== gl.NO_ERROR) {
      this.sampleError = true;
      return null;
    }
    return { rgb: [this.packOut[0]!, this.packOut[1]!, this.packOut[2]!] };
  }

  clearTiles() {
    const gl = this.gl;
    if (this.tiles) gl.deleteTexture(this.tiles);
    if (this.tileMap) gl.deleteTexture(this.tileMap);
    this.tiles = null;
    this.tileMap = null;
    this.tileWidth = this.tileHeight = this.tileSize = 0;
    this.tileCols = this.tileRows = 0;
    this.tileToken = '';
    this.tileReady = false;
    this.tileUploaded.clear();
    this.tileMapUploaded = new Uint8Array(0);
  }

  private ensureTileStorage(info: TileSetInfo) {
    const same = this.tiles && this.tileWidth === info.width && this.tileHeight === info.height && this.tileSize === info.tileSize;
    if (same) return;
    this.clearTiles();
    const gl = this.gl;
    const cols = Math.ceil(info.width / info.tileSize);
    const rows = Math.ceil(info.height / info.tileSize);
    this.tiles = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tiles);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, info.tileSize, info.tileSize, TILE_SLOTS);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tileMap = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.tileMap);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(cols * rows * 4));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tileWidth = info.width;
    this.tileHeight = info.height;
    this.tileSize = info.tileSize;
    this.tileCols = cols;
    this.tileRows = rows;
  }

  /**
   * Synchronise the array texture and the cell→layer map. Only tiles in
   * `uploads` are considered loaded; all other cells make the shader fall
   * back to the preview texture.
   */
  syncTiles(info: TileSetInfo | null, uploads: TileUpload[]) {
    if (!info) {
      if (this.tiles || this.tileMap) this.clearTiles();
      this.tileReady = false;
      return;
    }
    if (uploads.length === 0) {
      // Showing the preview only: do not allocate the 64 MB array texture just
      // to draw the fallback. The next real upload creates or reuses storage.
      this.tileReady = false;
      if (this.tileToken !== info.token) {
        this.tileToken = info.token;
        this.tileUploaded.clear();
      }
      return;
    }
    this.ensureTileStorage(info);
    const gl = this.gl;
    if (this.tileToken !== info.token) {
      this.tileToken = info.token;
      this.tileUploaded.clear();
    }
    const tUpload = performance.now();
    let uploadedTiles = 0;
    let uploadedBytes = 0;
    const map = new Uint8Array(this.tileCols * this.tileRows * 4);
    for (const t of uploads) {
      if (t.layer < 0 || t.layer >= TILE_SLOTS) continue;
      if (this.tileUploaded.get(t.layer) !== t.key) {
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tiles);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, t.layer, t.width, t.height, 1, gl.RGBA, gl.UNSIGNED_BYTE, t.data);
        this.tileUploaded.set(t.layer, t.key);
        uploadedTiles++;
        uploadedBytes += t.width * t.height * 4;
      }
      const cx = Math.floor(t.x / info.tileSize);
      const cy = Math.floor(t.y / info.tileSize);
      if (cx >= 0 && cy >= 0 && cx < this.tileCols && cy < this.tileRows) map[(cy * this.tileCols + cx) * 4] = t.layer + 1;
    }
    if (uploadedTiles) recordSpan('gl.tiles', performance.now() - tUpload, { count: uploadedTiles, bytes: uploadedBytes });
    let changed = map.length !== this.tileMapUploaded.length;
    if (!changed) {
      for (let i = 0; i < map.length; i++) {
        if (map[i] !== this.tileMapUploaded[i]) {
          changed = true;
          break;
        }
      }
    }
    if (changed) {
      gl.bindTexture(gl.TEXTURE_2D, this.tileMap);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.tileCols, this.tileRows, gl.RGBA, gl.UNSIGNED_BYTE, map);
      this.tileMapUploaded = map;
    }
    this.tileReady = uploads.length > 0;
  }

  setOriginal(img: { width: number; height: number; data: Uint8Array } | null) {
    this.hasOriginal = this.upload(this.original, img);
  }

  private setCurves(a: Adjustments) {
    const key = JSON.stringify(a.curves);
    if (key === this.curvesKey) return;
    this.curvesKey = key;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.curves);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, CURVE_TABLE_SIZE, 5, 0, gl.RED, gl.FLOAT, curveTables(a.curves));
  }

  private setGeometry(prefix: 'g', u: GeometryUniform) {
    const gl = this.gl;
    gl.uniform2f(this.u(prefix + 'Centre'), u.centre[0], u.centre[1]);
    gl.uniform2f(this.u(prefix + 'Half'), u.halfExtent[0], u.halfExtent[1]);
    gl.uniform2f(this.u(prefix + 'CosSin'), u.cosSin[0], u.cosSin[1]);
    gl.uniform2f(this.u(prefix + 'PixelRatio'), u.pixelRatio[0], u.pixelRatio[1]);
    gl.uniform1i(this.u(prefix + 'Turns'), u.quarterTurns);
    gl.uniform1i(this.u(prefix + 'Flips'), u.flips);
    gl.uniform1i(this.u(prefix + 'Active'), u.active ? 1 : 0);
  }

  private bind(s: DrawState, offscreen: boolean) {
    const gl = this.gl;
    gl.useProgram(this.program);
    this.setCurves(s.adjustments);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.image);
    gl.uniform1i(this.u('uImage'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.original);
    gl.uniform1i(this.u('uOriginal'), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.curves);
    gl.uniform1i(this.u('uCurves'), 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tiles);
    gl.uniform1i(this.u('uTiles'), 3);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.tileMap);
    gl.uniform1i(this.u('uTileMap'), 4);
    const useTiles = !offscreen && this.tileReady && !!this.tiles && !!this.tileMap;
    gl.uniform1i(this.u('uHasTiles'), useTiles ? 1 : 0);
    gl.uniform2f(this.u('uFullSize'), this.tileWidth, this.tileHeight);
    gl.uniform1f(this.u('uTileSize'), this.tileSize || 1);
    gl.uniform1i(this.u('uHasImage'), this.hasImage ? 1 : 0);
    gl.uniform1i(this.u('uHasOriginal'), this.hasOriginal ? 1 : 0);
    gl.uniform2f(this.u('uViewport'), s.viewport.width, s.viewport.height);
    gl.uniform2f(this.u('uOffset'), s.offset.x, s.offset.y);
    gl.uniform2f(this.u('uOutSize'), s.outSize.width, s.outSize.height);
    gl.uniform1i(this.u('uOffscreen'), offscreen ? 1 : 0);
    gl.uniform1f(this.u('uSurround'), s.surround);
    this.setGeometry('g', uniform(s.display, s.sourceSize));
    const crop = s.editingCrop ? uniform(s.editingCrop, s.sourceSize) : uniform(GEOMETRY_DEFAULT, s.sourceSize);
    gl.uniform1i(this.u('uEditingCrop'), s.editingCrop && !offscreen ? 1 : 0);
    gl.uniform2f(this.u('cCentre'), crop.centre[0], crop.centre[1]);
    gl.uniform2f(this.u('cHalf'), crop.halfExtent[0], crop.halfExtent[1]);
    gl.uniform2f(this.u('cCosSin'), crop.cosSin[0], crop.cosSin[1]);
    gl.uniform1i(this.u('uClipWarn'), !offscreen && s.clipWarn ? 1 : 0);
    gl.uniform1i(this.u('uCompare'), offscreen ? 0 : s.compare);
    gl.uniform1f(this.u('uSplit'), s.split);
    const l = layer2Uniforms(s.adjustments, SRGB_MID_GREY);
    gl.uniform1i(this.u('lEnabled'), l.enabled ? 1 : 0);
    gl.uniform3f(this.u('lWb'), ...l.wbGain);
    gl.uniform1f(this.u('lExposure'), l.exposureGain);
    gl.uniform1f(this.u('lContrast'), l.contrast);
    gl.uniform1f(this.u('lBrightness'), l.brightness);
    gl.uniform1f(this.u('lSaturation'), l.saturation);
    gl.uniform1f(this.u('lHighlights'), l.highlights);
    gl.uniform1f(this.u('lShadows'), l.shadows);
    gl.uniform1f(this.u('lBlack'), l.blackPoint);
    gl.uniform1f(this.u('lWhite'), l.whitePoint);
    gl.uniform3f(this.u('lCbMaster'), ...l.cbMaster);
    gl.uniform3f(this.u('lCbShadows'), ...l.cbShadows);
    gl.uniform3f(this.u('lCbMidtones'), ...l.cbMidtones);
    gl.uniform3f(this.u('lCbHighlights'), ...l.cbHighlights);
    gl.uniform4f(this.u('lCbLum'), ...l.cbLum);
    gl.uniform3fv(this.u('lHsl') ?? this.u('lHsl[0]'), new Float32Array(l.hsl));
    gl.uniform1i(this.u('lHslActive'), l.hslActive ? 1 : 0);
    gl.uniform1f(this.u('lVignetteAmount'), l.vignetteAmount);
    gl.uniform1f(this.u('lVignetteMid'), l.vignetteMidpoint);
    gl.uniform1f(this.u('lMidGrey'), l.midGrey);
    gl.uniform1i(this.u('lCurves'), l.curvesActive ? 1 : 0);
  }

  draw(s: DrawState) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, s.viewport.width, s.viewport.height);
    this.bind(s, false);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  /**
   * The output (geometry + Layer 2, no viewport, no compare) at `width` ×
   * `height`, read back as rgba8 top row first: the navigator's and the
   * histogram's picture.
   */
  renderOutput(s: DrawState, width: number, height: number): Uint8Array | null {
    if (!this.hasImage) return null;
    const t0 = performance.now();
    const gl = this.gl;
    if (!this.fbo || this.fboSize.width !== width || this.fboSize.height !== height) {
      if (this.fbo) gl.deleteFramebuffer(this.fbo);
      if (this.fboTex) gl.deleteTexture(this.fboTex);
      this.fboTex = this.texture(gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTex, 0);
      this.fboSize = { width, height };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, width, height);
    this.bind({ ...s, viewport: { width, height } }, true);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    const out = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // GL's rows are bottom-up; the vertex shader's uv is top-down, so row 0
    // of the framebuffer is the output's *bottom*. Flip into top-first.
    const row = width * 4;
    const flipped = new Uint8Array(out.length);
    for (let y = 0; y < height; y++) flipped.set(out.subarray((height - 1 - y) * row, (height - y) * row), y * row);
    recordSpan('gl.output', performance.now() - t0, { width, height });
    return flipped;
  }
}
