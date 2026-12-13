#!/usr/bin/env bash
# G0: build the engine and host on Ubuntu 24.04 and run the upstream tests.
#
# Run as the WSL user (not root): the sources live on /mnt/e, and root's git
# refuses a checkout it does not own ("dubious ownership").
#
#   wsl -d Ubuntu-24.04 -- bash /mnt/e/Bromoil/tools/g0-linux.sh
#
# The first run needs the build dependencies; install them once with sudo:
#   sudo apt-get install -y build-essential cmake ninja-build glslang-tools \
#        libvulkan1 mesa-vulkan-drivers python3 curl file
set -euo pipefail

need=()
for tool in cmake ninja g++ glslangValidator python3; do
  command -v "$tool" >/dev/null || need+=("$tool")
done
if ((${#need[@]})); then
  echo "missing: ${need[*]}; install the packages named in this script's header" >&2
  exit 2
fi

echo "== tools =="
. /etc/os-release && echo "$PRETTY_NAME"
cmake --version | sed -n '1p'
g++ --version | sed -n '1p'
glslangValidator --version | sed -n '1,2p'
python3 --version

cd /mnt/e/Bromoil
rm -rf build/deps/Vulkan-Headers.partial
echo "== build =="
./engine/build-linux.sh --test

echo "== staged =="
ls -la build/host-linux-x64/
file build/host-linux-x64/spektralab-host
echo "G0 LINUX OK"
