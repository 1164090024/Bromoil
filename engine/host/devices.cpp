#include "devices.hpp"

#include <volk.h>

namespace spkhost {
namespace {

const char* type_name(VkPhysicalDeviceType t) {
    switch (t) {
        case VK_PHYSICAL_DEVICE_TYPE_DISCRETE_GPU: return "discrete";
        case VK_PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU: return "integrated";
        case VK_PHYSICAL_DEVICE_TYPE_VIRTUAL_GPU: return "virtual";
        case VK_PHYSICAL_DEVICE_TYPE_CPU: return "cpu";
        default: return "other";
    }
}

}  // namespace

bool list_vulkan_devices(std::vector<DeviceInfo>* out, std::string* error) {
    out->clear();
    if (volkInitialize() != VK_SUCCESS) {
        if (error) *error = "no Vulkan loader (libvulkan.so.1 / vulkan-1.dll)";
        return false;
    }

    VkApplicationInfo app{VK_STRUCTURE_TYPE_APPLICATION_INFO};
    app.pApplicationName = "bromoil-host";
    app.applicationVersion = 1;
    app.pEngineName = "bromoil";
    app.apiVersion = VK_API_VERSION_1_1;

    VkInstanceCreateInfo info{VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO};
    info.pApplicationInfo = &app;

    VkInstance instance = VK_NULL_HANDLE;
    const VkResult created = vkCreateInstance(&info, nullptr, &instance);
    if (created != VK_SUCCESS) {
        if (error) *error = "vkCreateInstance failed (" + std::to_string(int(created)) + ")";
        return false;
    }

    uint32_t count = 0;
    if (vkEnumeratePhysicalDevices(instance, &count, nullptr) != VK_SUCCESS || count == 0) {
        vkDestroyInstance(instance, nullptr);
        if (error) *error = "no Vulkan physical device";
        return false;
    }
    std::vector<VkPhysicalDevice> devices(count);
    if (vkEnumeratePhysicalDevices(instance, &count, devices.data()) != VK_SUCCESS) {
        vkDestroyInstance(instance, nullptr);
        if (error) *error = "vkEnumeratePhysicalDevices failed";
        return false;
    }

    out->reserve(count);
    for (uint32_t i = 0; i < count; ++i) {
        VkPhysicalDeviceProperties properties{};
        vkGetPhysicalDeviceProperties(devices[i], &properties);
        VkPhysicalDeviceMemoryProperties memory{};
        vkGetPhysicalDeviceMemoryProperties(devices[i], &memory);

        uint64_t local = 0;
        for (uint32_t h = 0; h < memory.memoryHeapCount; ++h) {
            if (memory.memoryHeaps[h].flags & VK_MEMORY_HEAP_DEVICE_LOCAL_BIT) {
                local += memory.memoryHeaps[h].size;
            }
        }
        DeviceInfo d;
        d.index = int(i);
        d.name = properties.deviceName;
        d.type = type_name(properties.deviceType);
        d.vram_mb = uint32_t(local >> 20);
        out->push_back(std::move(d));
    }

    vkDestroyInstance(instance, nullptr);
    return true;
}

}  // namespace spkhost
