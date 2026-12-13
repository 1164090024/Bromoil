#!/usr/bin/env bash
# Rocky Linux 10 verification: build the engine and host from source, run the
# upstream tests, and stage the host the desktop app expects.
#
# Rocky 10 is a supported target, not just a smoke test: it has glibc of the
# same generation as Ubuntu 24.04, GCC 14, and EPEL 10 carries webkit2gtk4.1
# for the Tauri window.
#
# One-time prerequisites:
#   sudo dnf install -y epel-release
#   sudo dnf install -y gcc gcc-c++ cmake ninja-build git python3 \
#        glslang vulkan-loader mesa-vulkan-drivers libstdc++-static
#   # only to build the desktop app:
#   sudo dnf install -y webkit2gtk4.1-devel gtk3-devel librsvg2-devel \
#        openssl-devel libappindicator-gtk3-devel
#   # Rust and Node from their upstream installers or dnf module streams.
#
#   sudo ./tools/g0-rocky.sh
#   G0_DEVICE=1 sudo ./tools/g0-rocky.sh   # pin a Vulkan device (multi-GPU hosts)
#
set -euo pipefail

cd "$(dirname "$0")/.."

# Prefer the distribution's CMake 3.x and ctest over a conda CMake 4.x, while
# keeping whichever ninja is installed (conda's is fine). The upstream build
# only asks for 3.20; a 4.x is untested here and not worth the risk on the
# first run.
shim="$(mktemp -d)"
ln -sf /usr/bin/cmake "$shim/cmake" 2>/dev/null || true
ln -sf /usr/bin/ctest "$shim/ctest" 2>/dev/null || true
ln -sf "$(command -v ninja)" "$shim/ninja" 2>/dev/null || true
export PATH="$shim:$PATH"

echo "== tools =="
. /etc/os-release && echo "$PRETTY_NAME"
ldd --version | sed -n '1p'
g++ --version | sed -n '1p'
cmake --version | sed -n '1p'
glslangValidator --version | sed -n '1,2p' || { echo "glslang missing (dnf install glslang)" >&2; exit 2; }
python3 --version

for tool in cmake ninja g++ glslangValidator python3; do
  command -v "$tool" >/dev/null || { echo "missing $tool; see the header" >&2; exit 2; }
done

# Dependencies fetched elsewhere can be carried in build/deps; then the
# GitHub clone setup-deps.sh performs is skipped, which matters on networks
# that cannot reach GitHub.
deps_args=(--test)
if [[ -d build/deps/LibRaw-0.23.0-Snapshot202611 && -d build/deps/Vulkan-Headers ]]; then
  deps_args+=(--no-deps)
fi

echo "== build =="
if [[ -n "${G0_DEVICE:-}" ]]; then
  export SPEKTRALAB_VULKAN_DEVICE="$G0_DEVICE"
  echo "device pinned: SPEKTRALAB_VULKAN_DEVICE=$SPEKTRALAB_VULKAN_DEVICE"
fi
bash ./engine/build-linux.sh "${deps_args[@]}"

echo "== staged =="
ls -la build/host-linux-x64/
file build/host-linux-x64/spektralab-host

if command -v vulkaninfo >/dev/null; then
  echo "== device =="
  vulkaninfo --summary 2>/dev/null | sed -n '1,40p'
fi

echo "G0 ROCKY OK"
