# Pinned standalone LibRaw build; no download or Python at configure/runtime.
set(SPEKTRALAB_LIBRAW_SOURCE "${SPEKTRALAB_DEPS_DIR}/LibRaw-0.23.0-Snapshot202611" CACHE PATH "Extracted official LibRaw 0.23.0-Snapshot202611 source")
if(NOT EXISTS "${SPEKTRALAB_LIBRAW_SOURCE}/libraw/libraw.h")
    message(FATAL_ERROR "Native RAW requires LibRaw 0.23.0-Snapshot202611 (Nikon HE/HE*); run engine/setup-libraw.ps1 (Windows) or engine/setup-libraw.sh (POSIX) and set SPEKTRALAB_LIBRAW_SOURCE")
endif()
file(STRINGS "${SPEKTRALAB_LIBRAW_SOURCE}/libraw/libraw_version.h" libraw_version REGEX "^#define LIBRAW_(MAJOR|MINOR|PATCH)_VERSION")
list(FIND libraw_version "#define LIBRAW_MAJOR_VERSION 0" libraw_major)
list(FIND libraw_version "#define LIBRAW_MINOR_VERSION 23" libraw_minor)
list(FIND libraw_version "#define LIBRAW_PATCH_VERSION 0" libraw_patch)
if(libraw_major EQUAL -1 OR libraw_minor EQUAL -1 OR libraw_patch EQUAL -1)
    message(FATAL_ERROR "SPEKTRALAB_LIBRAW_SOURCE is ${SPEKTRALAB_LIBRAW_SOURCE}, which is not LibRaw 0.23.0-Snapshot202611. A build directory configured against an older pin keeps that path in CMakeCache.txt: re-run configure with -DSPEKTRALAB_LIBRAW_SOURCE=${SPEKTRALAB_DEPS_DIR}/LibRaw-0.23.0-Snapshot202611, or delete the build directory.")
endif()
file(GLOB_RECURSE libraw_sources CONFIGURE_DEPENDS "${SPEKTRALAB_LIBRAW_SOURCE}/src/*.cpp")
# *_ph.cpp are replacement placeholders for LibRaw's no-postprocessing build,
# not extra implementations. Including them beside the real processing units
# makes small metadata-only consumers fail with duplicate symbols.
list(FILTER libraw_sources EXCLUDE REGEX "/[^/]*_ph\\.cpp$")
add_library(spk_libraw STATIC ${libraw_sources})
target_include_directories(spk_libraw PUBLIC "${SPEKTRALAB_LIBRAW_SOURCE}")
target_compile_definitions(spk_libraw PUBLIC LIBRAW_NODLL PRIVATE LIBRAW_NOTHREADS)
# LibRaw's own tile loops (Nikon HE unpack, AHD demosaic) are OpenMP-parallel
# and its internal thread pool is not; LIBRAW_NOTHREADS above stays as it is.
# MinGW GCC is neither MSVC nor Intel, so LibRaw's platform check would leave
# OpenMP off: FORCE makes the _OPENMP test decisive on every compiler.
if(SPEKTRALAB_LIBRAW_OPENMP)
    find_package(OpenMP REQUIRED)
    target_compile_definitions(spk_libraw PUBLIC LIBRAW_FORCE_OPENMP)
    # Flags, not OpenMP::OpenMP_CXX: on MinGW the imported target names
    # libgomp.dll.a, which defeats -static and leaves the host importing a
    # non-system DLL. The driver flag keeps a static runtime static.
    target_compile_options(spk_libraw PUBLIC ${OpenMP_CXX_FLAGS})
    target_link_options(spk_libraw INTERFACE ${OpenMP_CXX_FLAGS})
    if(SPEKTRALAB_STATIC_RUNTIME AND NOT WIN32)
        # The driver's -fopenmp names libgomp.so, which would add a runtime
        # dependency to the staged host. Name the static archive instead; it
        # is a library, so it still lands after the objects on the link line.
        execute_process(COMMAND ${CMAKE_CXX_COMPILER} -print-file-name=libgomp.a
                        OUTPUT_VARIABLE spk_libgomp_a OUTPUT_STRIP_TRAILING_WHITESPACE)
        if(IS_ABSOLUTE "${spk_libgomp_a}" AND EXISTS "${spk_libgomp_a}")
            target_link_libraries(spk_libraw INTERFACE "${spk_libgomp_a}")
        endif()
    endif()
endif()
target_compile_features(spk_libraw PUBLIC cxx_std_11)
set_target_properties(spk_libraw PROPERTIES POSITION_INDEPENDENT_CODE ON)
if(WIN32)
    target_link_libraries(spk_libraw PUBLIC ws2_32)
else()
    target_link_libraries(spk_libraw PUBLIC m)
endif()
# LibRaw's own sources are not ours to warn about.
if(CMAKE_CXX_COMPILER_ID MATCHES "GNU|Clang")
    target_compile_options(spk_libraw PRIVATE -w)
endif()
# Select the LGPL-2.1 option offered by the LibRaw dual license.
file(MAKE_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}/third-party/LibRaw")
foreach(notice LICENSE.LGPL COPYRIGHT)
    configure_file("${SPEKTRALAB_LIBRAW_SOURCE}/${notice}" "third-party/LibRaw/${notice}" COPYONLY)
endforeach()
