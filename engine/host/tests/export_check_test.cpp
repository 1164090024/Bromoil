// export_check_test.cpp -- verify the bytes our encoders produce, and prove
// the checker rejects the specific ways a file can be wrong.
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

#include "export_check.hpp"
#include "output.hpp"

namespace {

using spkhost::ExportExpectation;
using spkhost::ExportCheck;
using spkhost::Exif;

void check(bool condition, const std::string& message) {
    if (!condition) throw std::runtime_error(message);
}

std::vector<uint8_t> read_bytes(const std::string& path) {
    std::ifstream in(path, std::ios::binary | std::ios::ate);
    check(bool(in), "cannot open ICC fixture: " + path);
    const auto n = in.tellg();
    check(n > 0, "ICC fixture is empty: " + path);
    std::vector<uint8_t> out;
    out.resize(static_cast<size_t>(n));
    in.seekg(0);
    in.read(reinterpret_cast<char*>(out.data()), n);
    check(bool(in), "cannot read ICC fixture: " + path);
    return out;
}

ExportCheck verify_ok(const std::vector<uint8_t>& bytes, const ExportExpectation& e) {
    ExportCheck r = spkhost::verify_export(bytes, e);
    if (!r.ok) throw std::runtime_error("expected valid export, got: " + r.error);
    return r;
}

void verify_bad(const std::vector<uint8_t>& bytes, const ExportExpectation& e, const std::string& what) {
    const ExportCheck r = spkhost::verify_export(bytes, e);
    check(!r.ok && !r.error.empty(), "expected failure: " + what);
}

}  // namespace

int main(int argc, char** argv) {
    try {
        check(argc >= 2, "usage: spk_export_check <sRGB.icc>");
        const std::vector<uint8_t> icc = read_bytes(argv[1]);
        const uint32_t w = 7, h = 5;
        std::vector<uint8_t> rgb8(size_t(w) * h * 3);
        std::vector<uint16_t> rgb16(size_t(w) * h * 3);
        for (size_t i = 0; i < rgb8.size(); ++i) {
            rgb8[i] = uint8_t((i * 37 + 11) & 0xFF);
            rgb16[i] = uint16_t((i * 971 + 123) & 0xFFFF);
        }
        Exif exif;
        exif.make = "Bromoil";
        exif.model = "Test";
        exif.lens = "50mm";
        exif.datetime_original = "2026:12:17 10:00:00";
        exif.iso = 400;
        exif.shutter_s = 1.0 / 125.0;
        exif.aperture = 8.0;

        // --- the four encoded formats pass with the exact metadata asked for ---
        {
            std::vector<uint8_t> bytes;
            std::string err;
            check(spkhost::encode_tiff(rgb16.data(), w, h, 16, icc, bytes, err, &exif), "tiff16 encode: " + err);
            verify_ok(bytes, {"tiff16", w, h, icc, true});
            verify_ok(bytes, {"tiff16", w, h, icc, false});  // optional EXIF may be present
            verify_ok(bytes, {"tiff16_linear", w, h, icc, true});
            verify_bad(bytes, {"tiff8", w, h, icc, true}, "tiff16 read as tiff8");
            verify_bad(bytes, {"tiff16", w + 1, h, icc, true}, "wrong tiff width");
            ExportExpectation wrong_icc = {"tiff16", w, h, icc, true};
            wrong_icc.icc[0] ^= 0xFF;
            verify_bad(bytes, wrong_icc, "wrong tiff ICC");

            std::vector<uint8_t> corrupt = bytes;
            corrupt.resize(corrupt.size() - 7);
            verify_bad(corrupt, {"tiff16", w, h, icc, true}, "truncated tiff");
            std::vector<uint8_t> no_exif;
            check(spkhost::encode_tiff(rgb16.data(), w, h, 16, icc, no_exif, err, nullptr), "tiff16 no exif: " + err);
            verify_ok(no_exif, {"tiff16", w, h, icc, false});
            verify_bad(no_exif, {"tiff16", w, h, icc, true}, "tiff missing requested EXIF");
        }
        {
            std::vector<uint8_t> bytes;
            std::string err;
            check(spkhost::encode_tiff(rgb8.data(), w, h, 8, icc, bytes, err, &exif), "tiff8 encode: " + err);
            verify_ok(bytes, {"tiff8", w, h, icc, true});
        }
        {
            std::vector<uint8_t> linear_icc;
            std::string err;
            check(spkhost::icc_for_linear("ProPhoto RGB", "", linear_icc, err), "linear icc: " + err);
            std::vector<uint8_t> bytes;
            check(spkhost::encode_dng16(rgb16.data(), w, h, "ProPhoto RGB", linear_icc, bytes, err, &exif), "dng encode: " + err);
            verify_ok(bytes, {"dng16", w, h, linear_icc, true});
            ExportExpectation wrong_icc = {"dng16", w, h, linear_icc, true};
            wrong_icc.icc[0] ^= 0xFF;
            verify_bad(bytes, wrong_icc, "wrong DNG ICC");
            std::vector<uint8_t> corrupt = bytes;
            corrupt.resize(corrupt.size() - 5);
            verify_bad(corrupt, {"dng16", w, h, linear_icc, true}, "truncated DNG");
            verify_bad(bytes, {"dng16", w + 1, h, linear_icc, true}, "wrong DNG width");
            std::vector<uint8_t> no_exif;
            check(spkhost::encode_dng16(rgb16.data(), w, h, "ProPhoto RGB", linear_icc, no_exif, err, nullptr), "dng no exif: " + err);
            verify_ok(no_exif, {"dng16", w, h, linear_icc, false});
            verify_bad(no_exif, {"dng16", w, h, linear_icc, true}, "DNG missing requested EXIF");
            std::vector<uint8_t> bad_space;
            check(!spkhost::encode_dng16(rgb16.data(), w, h, "nonsense", linear_icc, bad_space, err, nullptr),
                  "unknown DNG space must fail");
        }
        {
            std::vector<uint8_t> bytes;
            std::string err;
            check(spkhost::encode_png8(rgb8.data(), w, h, icc, bytes, err, &exif), "png encode: " + err);
            verify_ok(bytes, {"png", w, h, icc, true});
            ExportExpectation wrong_icc = {"png", w, h, icc, true};
            wrong_icc.icc[1] ^= 0xFF;
            verify_bad(bytes, wrong_icc, "wrong png ICC");
            std::vector<uint8_t> corrupt = bytes;
            corrupt[40] ^= 0x01;
            verify_bad(corrupt, {"png", w, h, icc, true}, "png CRC corruption");
            std::vector<uint8_t> no_exif;
            check(spkhost::encode_png8(rgb8.data(), w, h, icc, no_exif, err, nullptr), "png no exif: " + err);
            verify_ok(no_exif, {"png", w, h, icc, false});
            verify_bad(no_exif, {"png", w, h, icc, true}, "png missing requested eXIf");
        }
        {
            std::vector<uint8_t> bytes;
            std::string err;
            check(spkhost::encode_jpeg(rgb8.data(), w, h, 90, icc, bytes, err, &exif), "jpeg encode: " + err);
            verify_ok(bytes, {"jpeg", w, h, icc, true});
            ExportExpectation wrong_icc = {"jpeg", w, h, icc, true};
            wrong_icc.icc[2] ^= 0xFF;
            verify_bad(bytes, wrong_icc, "wrong jpeg ICC");
            std::vector<uint8_t> corrupt = bytes;
            corrupt.back() = 0x00;
            verify_bad(corrupt, {"jpeg", w, h, icc, true}, "missing JPEG EOI");
            std::vector<uint8_t> no_exif;
            check(spkhost::encode_jpeg(rgb8.data(), w, h, 90, icc, no_exif, err, nullptr), "jpeg no exif: " + err);
            verify_ok(no_exif, {"jpeg", w, h, icc, false});
            verify_bad(no_exif, {"jpeg", w, h, icc, true}, "jpeg missing requested Exif");
        }
        {
            std::vector<uint8_t> bytes;
            std::string err;
            check(spkhost::encode_jpeg(rgb8.data(), w, h, 90, {}, bytes, err, nullptr), "jpeg no icc: " + err);
            verify_ok(bytes, {"jpeg", w, h, {}, false});
            verify_bad(bytes, {"jpeg", w, h, icc, false}, "jpeg missing ICC");
            verify_bad(bytes, {"gif", w, h, {}, false}, "unknown format");
        }
        std::cout << "spk_export_check: ok\n";
        return 0;
    } catch (const std::exception& e) {
        std::cerr << "spk_export_check: " << e.what() << "\n";
        return 1;
    }
}
