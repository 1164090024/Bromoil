// export_check.hpp -- structural self-check for the bytes we are about to write.
//
// Encoding returning "ok" and a reader accepting the file are different claims.
// These checks read the produced buffer the way an external reader would:
// signatures, segment/chunk structure, dimensions, bit depth, ICC and EXIF
// metadata. They are deliberately failure-only for invariants our own encoders
// always satisfy; warnings are for legal variations we do not want to reject.
#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace spkhost {

struct ExportExpectation {
    std::string format;   // "tiff16", "tiff8", "png", "jpeg"
    uint32_t width = 0;
    uint32_t height = 0;
    std::vector<uint8_t> icc;   // empty when no profile was requested
    bool expect_exif = false;
};

struct ExportCheck {
    bool ok = true;
    std::string error;
    std::vector<std::string> warnings;
};

/** Read back an encoded buffer in memory and verify it against what was requested. */
ExportCheck verify_export(const std::vector<uint8_t>& bytes, const ExportExpectation& expected);

}  // namespace spkhost
