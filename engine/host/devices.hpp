// One Vulkan device, as the settings UI needs it.
#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace spkhost {

struct DeviceInfo {
    int index = 0;
    std::string name;
    std::string type;  // "discrete", "integrated", "virtual", "cpu", "other"
    uint32_t vram_mb = 0;
};

// Enumerates the physical devices of the loader the engine will use, in the
// same order the engine scores them, so an index from here can go straight
// back into --device. Creates and destroys a short-lived VkInstance; never
// calls volkFinalize(), which would unload the engine's function pointers.
bool list_vulkan_devices(std::vector<DeviceInfo>* out, std::string* error);

}  // namespace spkhost
