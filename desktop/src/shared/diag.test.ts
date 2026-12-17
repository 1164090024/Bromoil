import { describe, expect, it } from 'vitest';
import { DIAG_MAGIC, DIAG_MAX_BYTES, buildDiag, leaks, redactText, safe } from './diag';

describe('the shareable diagnostics report', () => {
  it('has a fixed magic line and the expected typed fields', () => {
    const text = buildDiag({
      appVersion: '0.1.0',
      os: 'win32',
      hostPhase: 'ready',
      hello: {
        host_version: '0.1.0',
        build_info: '2.4.3',
        backend: {
          api: 'Vulkan 1.3',
          device_name: 'AMD Radeon RX 9070',
          driver: '24.12',
          vram_mb: 16384,
          math_mode: 'precise',
        },
        capabilities: {
          version: '2.4',
          backend: { render_core: 'native-vulkan', unsupported_features: ['lens'] },
        },
      },
      settings: { previewLongEdge: 2560, renderDevice: null, language: 'system' },
      frame: { kind: 'raw', width: 6000, height: 4000, previewLongEdge: 1920, previewLevel: 0.82, film: 'kodak_portra_400' },
      perf: { renders: 3, liveRenders: 2, fullRenders: 1, liveTotalMs: 200, liveMaxMs: 140, fullTotalMs: 900, fullMaxMs: 900 },
      compat: { rev: 1, plan: 'graphics band=512', fired: ['gpu-test'] },
    });
    expect(text.startsWith(DIAG_MAGIC + '\n')).toBe(true);
    expect(safe(text)).toBe(true);
    expect(text).toContain('build=0.1.0');
    expect(text).toContain('os=win32');
    expect(text).toContain('gpu=AMD Radeon RX 9070');
    expect(text).toContain('gpu_driver=24.12');
    expect(text).toContain('caps.backend.render_core=native-vulkan');
    expect(text).toContain('caps.backend.unsupported_features=lens');
    expect(text).toContain('render_device=auto');
    expect(text).toContain('preview=1920 level=0.82 film=kodak_portra_400');
    expect(text).toContain('live_avg=100ms');
    expect(text).toContain('full_max=900ms');
    expect(text).toContain('compat=rev=1 graphics band=512 fired=gpu-test');
  });

  it('removes Windows, POSIX and URI shaped content from free text', () => {
    expect(redactText('cannot open C:\\Users\\me\\photo.nef')).toBe('cannot open <path>');
    expect(redactText('failed at /home/me/photos/a.raw')).toBe('failed at <path>');
    expect(redactText('see file:///E:/secret/img.tif now')).toContain('<uri>');
    expect(redactText('https://example.test/private?token=abc')).toBe('<uri>');
    const text = buildDiag({
      notes: ['open failed: C:\\Users\\me\\Pictures\\secret.nef', '/tmp/private/session.json'],
      hostError: 'cannot read /Users/me/Library/Application Support/x',
    });
    expect(safe(text)).toBe(true);
    expect(text).not.toContain('secret');
    expect(text).not.toContain('private');
    expect(text).not.toContain('Library');
  });

  it('does not over-redact capability identifiers or normal words', () => {
    const text = buildDiag({
      hello: {
        capabilities: {
          features: { shaderStorageImageExtendedFormats: true, shaderStorageImageWriteWithoutFormat: false },
        },
      },
    });
    expect(text).toContain('shaderStorageImageExtendedFormats=true');
    expect(text).toContain('shaderStorageImageWriteWithoutFormat=false');
    expect(leaks(text)).toBe(false);
  });

  it('redacts long blobs but accepts identifiers', () => {
    const blob = 'A'.repeat(150);
    expect(redactText(`value=${blob}`)).toBe('value=<blob>');
    expect(leaks('A'.repeat(150))).toBe(true);
    expect(leaks('bromoil_2026_12_17')).toBe(false);
  });

  it('caps the report size at 6 KB and stays safe', () => {
    const notes = Array.from({ length: 40 }, (_, i) => `note-${i}-` + 'a b c d '.repeat(25));
    const text = buildDiag({ notes });
    expect(new TextEncoder().encode(text).length).toBeLessThanOrEqual(DIAG_MAX_BYTES);
    expect(text).toContain('truncated=1');
    expect(safe(text)).toBe(true);
  });

  it('safe() rejects a non-report or anything that leaks', () => {
    expect(safe('')).toBe(false);
    expect(safe('hello')).toBe(false);
    expect(safe(DIAG_MAGIC + '\npath=C:\\Users\\me\\secret\n')).toBe(false);
  });
});
