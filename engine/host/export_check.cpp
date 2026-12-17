#include "export_check.hpp"

#include <algorithm>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>
#include <vector>

#include "stb_image.h"
#include "tiff_ifd.hpp"

namespace spkhost {
namespace {

uint16_t be16(const uint8_t* p) { return uint16_t((p[0] << 8) | p[1]); }
uint32_t be32(const uint8_t* p) {
    return (uint32_t(p[0]) << 24) | (uint32_t(p[1]) << 16) | (uint32_t(p[2]) << 8) | uint32_t(p[3]);
}

uint32_t crc32(const uint8_t* d, size_t n) {
    static uint32_t table[256];
    static bool init = false;
    if (!init) {
        for (uint32_t i = 0; i < 256; ++i) {
            uint32_t c = i;
            for (int k = 0; k < 8; ++k) c = (c & 1) ? (0xEDB88320u ^ (c >> 1)) : (c >> 1);
            table[i] = c;
        }
        init = true;
    }
    uint32_t crc = 0xFFFFFFFFu;
    for (size_t i = 0; i < n; ++i) crc = table[(crc ^ d[i]) & 0xFF] ^ (crc >> 8);
    return ~crc;
}

bool check_exif_block(const uint8_t* data, size_t size, uint32_t w, uint32_t h, std::string& error) {
    TiffBytes tiff(data, size);
    uint32_t ifd0 = 0;
    if (!tiff.header(ifd0)) {
        error = "EXIF block is not a TIFF structure";
        return false;
    }
    TiffBytes::Ifd root;
    if (!tiff.read_ifd(ifd0, root)) {
        error = "EXIF IFD0 is truncated";
        return false;
    }
    if (root.find(274) != root.end()) {
        double orientation = 0;
        if (!tiff.number(root, 274, orientation) || orientation != 1) {
            error = "EXIF Orientation is not 1 (pixels are already upright)";
            return false;
        }
    }
    double exif_at = 0;
    if (!tiff.number(root, 34665, exif_at) || exif_at <= 0) {
        error = "EXIF block has no Exif sub-IFD";
        return false;
    }
    TiffBytes::Ifd exif;
    if (!tiff.read_ifd(uint32_t(exif_at), exif)) {
        error = "EXIF sub-IFD is truncated";
        return false;
    }
    double ew = 0, eh = 0;
    if (!tiff.number(exif, 0xA002, ew) || !tiff.number(exif, 0xA003, eh)) {
        error = "EXIF PixelXDimension/PixelYDimension are missing";
        return false;
    }
    if (uint32_t(ew) != w || uint32_t(eh) != h) {
        error = "EXIF dimensions do not match the exported image";
        return false;
    }
    return true;
}

void verify_jpeg(const std::vector<uint8_t>& b, const ExportExpectation& e, ExportCheck& r) {
    auto fail = [&](std::string m) {
        if (r.ok) {
            r.ok = false;
            r.error = std::move(m);
        }
    };
    const size_t n = b.size();
    if (n < 4 || b[0] != 0xFF || b[1] != 0xD8) return fail("JPEG missing SOI");
    if (b[n - 2] != 0xFF || b[n - 1] != 0xD9) return fail("JPEG missing EOI");

    size_t pos = 2;
    bool saw_sof = false, saw_sos = false;
    uint32_t jw = 0, jh = 0;
    int exif_count = 0;
    int icc_total = 0;
    std::vector<std::vector<uint8_t>> icc_chunks;
    while (pos < n) {
        if (pos + 2 > n || b[pos] != 0xFF) return fail("JPEG has a malformed marker");
        while (pos < n && b[pos] == 0xFF) ++pos;
        if (pos >= n) return fail("JPEG ends inside a marker");
        const uint8_t marker = b[pos++];
        if (marker == 0xD9) return fail("JPEG EOI before scan data");
        if (marker == 0x01 || (marker >= 0xD0 && marker <= 0xD7)) continue;
        if (pos + 2 > n) return fail("JPEG segment length is truncated");
        const uint16_t len = be16(&b[pos]);
        if (len < 2 || pos + len > n) return fail("JPEG segment length exceeds the file");
        const uint8_t* p = &b[pos + 2];
        const size_t plen = size_t(len) - 2;
        pos += len;

        if (marker == 0xE1 && plen >= 6 && std::memcmp(p, "Exif\0\0", 6) == 0) {
            ++exif_count;
            std::string err;
            if (!check_exif_block(p + 6, plen - 6, e.width, e.height, err)) return fail("JPEG " + err);
        } else if (marker == 0xE2 && plen >= 14 && std::memcmp(p, "ICC_PROFILE\0", 12) == 0) {
            const int seq = p[12], total = p[13];
            if (seq < 1 || total < 1 || seq > total) return fail("JPEG has an invalid ICC_PROFILE chunk index");
            if (icc_total == 0) icc_total = total;
            else if (icc_total != total) return fail("JPEG ICC_PROFILE chunk count changed");
            if (size_t(total) > 255) return fail("JPEG ICC_PROFILE chunk count is too large");
            if (icc_chunks.empty()) icc_chunks.resize(size_t(total));
            if (icc_chunks[size_t(seq - 1)].size() || (total == 1 && !icc_chunks[0].empty()))
                return fail("JPEG has a duplicate ICC_PROFILE chunk");
            icc_chunks[size_t(seq - 1)].assign(p + 14, p + plen);
        } else if (marker == 0xC0 || marker == 0xC1 || marker == 0xC2 || marker == 0xC3 || marker == 0xC5 ||
                   marker == 0xC6 || marker == 0xC7 || marker == 0xC9 || marker == 0xCA || marker == 0xCB ||
                   marker == 0xCD || marker == 0xCE || marker == 0xCF) {
            if (plen < 6) return fail("JPEG SOF segment is too short");
            if (saw_sof) return fail("JPEG has more than one SOF segment");
            saw_sof = true;
            jh = be16(p + 1);
            jw = be16(p + 3);
        } else if (marker == 0xDA) {
            saw_sos = true;
            break;
        }
    }
    if (!saw_sos || !saw_sof) return fail("JPEG has no image scan or frame header");
    if (jw != e.width || jh != e.height) return fail("JPEG dimensions do not match the export");
    if (exif_count > 1) return fail("JPEG has more than one Exif APP1 segment");
    if (e.expect_exif && exif_count != 1) return fail("JPEG is missing the requested Exif APP1 segment");

    std::vector<uint8_t> icc;
    if (icc_total > 0) {
        for (int i = 0; i < icc_total; ++i) {
            if (icc_chunks[size_t(i)].empty()) return fail("JPEG ICC_PROFILE chunks are incomplete");
            icc.insert(icc.end(), icc_chunks[size_t(i)].begin(), icc_chunks[size_t(i)].end());
        }
    }
    if (!e.icc.empty()) {
        if (icc_total == 0) return fail("JPEG is missing its ICC profile");
        if (icc != e.icc) return fail("JPEG embedded ICC bytes do not match the requested profile");
    } else if (icc_total != 0) {
        return fail("JPEG carries an ICC profile when none was requested");
    }
}

void verify_tiff(const std::vector<uint8_t>& b, const ExportExpectation& e, ExportCheck& r) {
    auto fail = [&](std::string m) {
        if (r.ok) {
            r.ok = false;
            r.error = std::move(m);
        }
    };
    const bool is_dng = e.format == "dng16";
    const uint32_t bits = (e.format == "tiff16" || e.format == "tiff16_linear" || is_dng) ? 16 : 8;
    TiffBytes tiff(b.data(), b.size());
    uint32_t ifd0 = 0;
    if (!tiff.header(ifd0)) return fail("TIFF header is invalid");
    TiffBytes::Ifd root;
    if (!tiff.read_ifd(ifd0, root)) return fail("TIFF IFD0 is truncated");

    double v = 0;
    if (!tiff.number(root, 256, v) || uint32_t(v) != e.width) return fail("TIFF ImageWidth does not match");
    if (!tiff.number(root, 257, v) || uint32_t(v) != e.height) return fail("TIFF ImageLength does not match");
    std::vector<double> bps;
    if (!tiff.numbers(root, 258, bps) || bps.size() != 3) return fail("TIFF BitsPerSample is missing");
    for (double x : bps)
        if (uint32_t(x) != bits) return fail("TIFF BitsPerSample does not match the requested depth");
    if (!tiff.number(root, 259, v) || uint32_t(v) != 1) return fail("TIFF compression is not 1 (uncompressed)");
    if (!tiff.number(root, 262, v) || uint32_t(v) != (is_dng ? 34892u : 2u))
        return fail(is_dng ? "DNG photometric interpretation is not LinearRaw" : "TIFF photometric interpretation is not RGB");
    if (!tiff.number(root, 277, v) || uint32_t(v) != 3) return fail("TIFF SamplesPerPixel is not 3");
    if (root.find(274) != root.end() && (!tiff.number(root, 274, v) || uint32_t(v) != 1))
        return fail("TIFF Orientation is not 1");
    if (is_dng) {
        std::vector<uint8_t> version;
        if (!tiff.bytes(root, 50706, version) || version.size() != 4 || version[0] != 1)
            return fail("DNG DNGVersion is missing or invalid");
        std::string model;
        if (!tiff.text(root, 50708, model)) return fail("DNG UniqueCameraModel is missing");
        std::vector<double> matrix, neutral;
        if (!tiff.numbers(root, 50721, matrix) || matrix.size() != 9) return fail("DNG ColorMatrix1 is missing");
        if (!tiff.numbers(root, 50728, neutral) || neutral.size() != 3) return fail("DNG AsShotNeutral is missing");
        if (!tiff.number(root, 50778, v)) return fail("DNG CalibrationIlluminant1 is missing");
        if (!tiff.number(root, 50717, v) || v <= 0) return fail("DNG WhiteLevel is missing");
    }

    std::vector<uint8_t> icc;
    const bool has_icc = tiff.bytes(root, 34675, icc);
    if (!e.icc.empty()) {
        if (!has_icc) return fail("TIFF is missing its ICC profile tag");
        if (icc != e.icc) return fail("TIFF embedded ICC bytes do not match the requested profile");
    } else if (has_icc) {
        return fail("TIFF carries an ICC profile when none was requested");
    }

    std::vector<double> offsets, counts;
    if (!tiff.numbers(root, 273, offsets) || offsets.empty()) return fail("TIFF strip offsets are missing");
    if (!tiff.numbers(root, 279, counts) || counts.size() != offsets.size())
        return fail("TIFF strip byte counts do not match the strip table");
    const uint64_t row_bytes = uint64_t(e.width) * 3 * (bits / 8);
    const uint64_t pixel_bytes = row_bytes * e.height;
    uint64_t total = 0;
    for (size_t i = 0; i < offsets.size(); ++i) {
        const uint64_t off = uint64_t(offsets[i]), cnt = uint64_t(counts[i]);
        if (off > b.size() || cnt > uint64_t(b.size()) - off) return fail("TIFF strip lies outside the file");
        total += cnt;
    }
    if (total != pixel_bytes) return fail("TIFF strip byte total does not match the image size");

    if (e.expect_exif) {
        double exif_at = 0;
        if (!tiff.number(root, 34665, exif_at) || exif_at <= 0) return fail("TIFF is missing its Exif IFD pointer");
        TiffBytes::Ifd exif;
        if (!tiff.read_ifd(uint32_t(exif_at), exif)) return fail("TIFF Exif IFD is truncated");
        double ew = 0, eh = 0;
        if (!tiff.number(exif, 0xA002, ew) || !tiff.number(exif, 0xA003, eh))
            return fail("TIFF Exif dimensions are missing");
        if (uint32_t(ew) != e.width || uint32_t(eh) != e.height)
            return fail("TIFF Exif dimensions do not match the image");
    }
}

void verify_png(const std::vector<uint8_t>& b, const ExportExpectation& e, ExportCheck& r) {
    auto fail = [&](std::string m) {
        if (r.ok) {
            r.ok = false;
            r.error = std::move(m);
        }
    };
    static const uint8_t sig[8] = {0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};
    if (b.size() < 8 || std::memcmp(b.data(), sig, 8) != 0) return fail("PNG signature is invalid");
    size_t pos = 8;
    bool saw_ihdr = false, saw_iend = false, saw_idat = false;
    int iccp_count = 0, exif_count = 0;
    std::vector<uint8_t> embedded_icc;
    while (pos < b.size()) {
        if (pos + 12 > b.size()) return fail("PNG chunk header is truncated");
        const uint32_t len = be32(&b[pos]);
        const uint8_t* type = &b[pos + 4];
        if (uint64_t(len) + 12 > b.size() - pos) return fail("PNG chunk length exceeds the file");
        const uint8_t* data = &b[pos + 8];
        const uint32_t want_crc = be32(data + len);
        const uint32_t got_crc = crc32(type, size_t(len) + 4);
        if (want_crc != got_crc) return fail("PNG chunk CRC is invalid");
        pos += size_t(len) + 12;

        if (std::memcmp(type, "IHDR", 4) == 0) {
            if (saw_ihdr) return fail("PNG has more than one IHDR");
            if (len != 13) return fail("PNG IHDR has the wrong length");
            saw_ihdr = true;
            const uint32_t w = be32(data), h = be32(data + 4);
            if (w != e.width || h != e.height) return fail("PNG dimensions do not match the export");
            if (data[8] != 8) return fail("PNG bit depth is not 8");
            if (data[9] != 2) return fail("PNG colour type is not RGB");
            if (data[10] != 0 || data[11] != 0 || data[12] != 0) return fail("PNG compression/filter/interlace is unsupported");
        } else if (std::memcmp(type, "iCCP", 4) == 0) {
            ++iccp_count;
            const uint8_t* nul = static_cast<const uint8_t*>(std::memchr(data, 0, len));
            if (!nul) return fail("PNG iCCP profile name is unterminated");
            const size_t name_len = size_t(nul - data);
            if (name_len == 0 || name_len > 79) return fail("PNG iCCP profile name is invalid");
            if (size_t(nul - data) + 2 > len || nul[1] != 0) return fail("PNG iCCP compression method is unsupported");
            const uint8_t* z = nul + 2;
            const int zlen = int(len - name_len - 2);
            int outlen = 0;
            char* raw = stbi_zlib_decode_malloc(reinterpret_cast<const char*>(z), zlen, &outlen);
            if (!raw) return fail("PNG iCCP profile cannot be decompressed");
            embedded_icc.assign(reinterpret_cast<uint8_t*>(raw), reinterpret_cast<uint8_t*>(raw) + outlen);
            std::free(raw);
        } else if (std::memcmp(type, "eXIf", 4) == 0) {
            ++exif_count;
            std::string err;
            if (!check_exif_block(data, len, e.width, e.height, err)) return fail("PNG " + err);
        } else if (std::memcmp(type, "IDAT", 4) == 0) {
            saw_idat = true;
        } else if (std::memcmp(type, "IEND", 4) == 0) {
            if (len != 0) return fail("PNG IEND is not empty");
            saw_iend = true;
            break;
        }
    }
    if (!saw_ihdr || !saw_idat || !saw_iend) return fail("PNG is missing IHDR, IDAT or IEND");
    if (iccp_count > 1) return fail("PNG has more than one iCCP chunk");
    if (exif_count > 1) return fail("PNG has more than one eXIf chunk");
    if (e.expect_exif && exif_count != 1) return fail("PNG is missing the requested eXIf chunk");
    if (!e.icc.empty()) {
        if (iccp_count != 1) return fail("PNG is missing its ICC profile");
        if (embedded_icc != e.icc) return fail("PNG embedded ICC bytes do not match the requested profile");
    } else if (iccp_count != 0) {
        return fail("PNG carries an ICC profile when none was requested");
    }
}

}  // namespace

ExportCheck verify_export(const std::vector<uint8_t>& bytes, const ExportExpectation& expected) {
    ExportCheck r;
    if (!(expected.width > 0) || !(expected.height > 0)) {
        r.ok = false;
        r.error = "expected dimensions must be positive";
        return r;
    }
    if (bytes.empty()) {
        r.ok = false;
        r.error = "encoded buffer is empty";
        return r;
    }
    if (expected.format == "jpeg") verify_jpeg(bytes, expected, r);
    else if (expected.format == "tiff16" || expected.format == "tiff8" || expected.format == "tiff16_linear" ||
             expected.format == "dng16")
        verify_tiff(bytes, expected, r);
    else if (expected.format == "png") verify_png(bytes, expected, r);
    else {
        r.ok = false;
        r.error = "unknown export format: " + expected.format;
    }
    return r;
}

}  // namespace spkhost
