#!/usr/bin/env bash
# Rocky Linux 8.10 verification: build the engine and host from source and run
# the upstream tests. This machine is a second build/test target, not a
# supported runtime: 24.04 binaries do not run on glibc 2.28, and EL8 has no
# WebKitGTK 4.1 for the desktop app.
#
#   sudo dnf install -y gcc-toolset-13 cmake ninja-build git python3 \
#        vulkan-loader mesa-vulkan-drivers glslang
#   sudo ./tools/g0-rocky.sh
#
# `glslang` may need EPEL. Without it CMake builds the portable core only,
# which is not a pass.
set -euo pipefail

if [[ -f /opt/rh/gcc-toolset-13/enable ]]; then
  # shellcheck disable=SC1091
  source /opt/rh/gcc-toolset-13/enable
else
  echo "gcc-toolset-13 missing; EL8's GCC 8 cannot build C++20" >&2
  exit 2
fi

echo "== tools =="
. /etc/os-release && echo "$PRETTY_NAME"
ldd --version | head -1
g++ --version | head -1
cmake --version | head -1
glslangValidator --version | head -2 || { echo "glslang missing" >&2; exit 2; }
python3 --version

cd "$(dirname "$0")/.."
echo "== build =="
./engine/build-linux.sh --test

echo "== staged =="
ls -la build/host-linux-x64/
file build/host-linux-x64/spektralab-host
echo "G0 ROCKY OK"
