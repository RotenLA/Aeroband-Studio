#ifdef __APPLE__
#include "DreamUsb.h"
#include <CoreFoundation/CoreFoundation.h>
#include <IOKit/IOKitLib.h>
#include <IOKit/IOCFPlugIn.h>
#include <IOKit/usb/IOUSBLib.h>
#include <IOKit/pwr_mgt/IOPMLib.h>

namespace ab::dream {
namespace {
using Interface = IOUSBInterfaceInterface500;

long number(io_service_t service, CFStringRef key) {
    long value = -1;
    if (CFTypeRef ref = IORegistryEntryCreateCFProperty(service, key, kCFAllocatorDefault, 0)) {
        if (CFGetTypeID(ref) == CFNumberGetTypeID()) CFNumberGetValue((CFNumberRef)ref, kCFNumberLongType, &value);
        CFRelease(ref);
    }
    return value;
}
std::string code(const char* what, IOReturn result) { return std::string(what) + " error " + std::to_string((unsigned)result); }

// No stall is ever cleared (ClearPipeStall*): the vendor library never does it, and resetting the pipes desynchronised
// the instrument on Windows.
class MacPipe final : public Pipe {
public:
    MacPipe(Interface** i, UInt8 inRef, UInt8 outRef, std::string n) : intf(i), in(inRef), out(outRef), name(std::move(n)) {}
    std::string describe() const override { return name; }
    ~MacPipe() override { (*intf)->USBInterfaceClose(intf); (*intf)->Release(intf); }
    bool write(const uint8_t* data, size_t size, int timeoutMs, std::string& error) override {
        const IOReturn r = (*intf)->WritePipeTO(intf, out, const_cast<uint8_t*>(data), (UInt32)size, (UInt32)timeoutMs, (UInt32)timeoutMs);
        if (r == kIOReturnSuccess) return true;
        error = code("WritePipe", r);
        return false;
    }
    int read(uint8_t* data, size_t capacity, int timeoutMs, std::string& error) override {
        UInt32 size = (UInt32)capacity;
        const IOReturn r = (*intf)->ReadPipeTO(intf, in, data, &size, (UInt32)timeoutMs, (UInt32)timeoutMs);
        if (r == kIOReturnSuccess) return (int)size;
        error = code("ReadPipe", r);
        return -1;
    }
private:
    Interface** intf;
    UInt8 in, out;
    std::string name;
};

std::unique_ptr<Pipe> tryOpen(io_service_t service, std::string& problem) {
    IOCFPlugInInterface** plugin = nullptr;
    SInt32 score = 0;
    IOReturn r = IOCreatePlugInInterfaceForService(service, kIOUSBInterfaceUserClientTypeID, kIOCFPlugInInterfaceID, &plugin, &score);
    if (r != kIOReturnSuccess || !plugin) { problem = code("IOCreatePlugInInterface", r); return {}; }
    Interface** intf = nullptr;
    (*plugin)->QueryInterface(plugin, CFUUIDGetUUIDBytes(kIOUSBInterfaceInterfaceID500), (LPVOID*)&intf);
    IODestroyPlugInInterface(plugin);
    if (!intf) { problem = "QueryInterface failed"; return {}; }
    r = (*intf)->USBInterfaceOpen(intf);
    if (r != kIOReturnSuccess) { problem = code("USBInterfaceOpen", r); (*intf)->Release(intf); return {}; }
    UInt8 count = 0, in = 0, out = 0;
    (*intf)->GetNumEndpoints(intf, &count);
    for (UInt8 ref = 1; ref <= count; ++ref) {
        UInt8 direction = 0, number = 0, type = 0, interval = 0;
        UInt16 packet = 0;
        if ((*intf)->GetPipeProperties(intf, ref, &direction, &number, &type, &packet, &interval) != kIOReturnSuccess || type != kUSBBulk) continue;
        const uint8_t address = (uint8_t)(number | (direction == kUSBIn ? 0x80 : 0));
        if (address == kEndpointIn) in = ref;
        if (address == kEndpointOut) out = ref;
    }
    if (!in || !out) { (*intf)->USBInterfaceClose(intf); (*intf)->Release(intf); problem = "bulk endpoints missing"; return {}; }
    uint64_t entry = 0;
    IORegistryEntryGetRegistryEntryID(service, &entry);
    return std::make_unique<MacPipe>(intf, in, out, "IOKit interface " + std::to_string(entry));
}
}

// Devices first, then their interfaces: the same route as the vendor library, and it never takes over the MIDI interfaces.
std::unique_ptr<Pipe> openUsb(Failure& failure) {
    io_iterator_t devices = 0;
    // 0 is the default main port on every macOS version; the named constant changed in macOS 12.
    if (IOServiceGetMatchingServices(0, IOServiceMatching(kIOUSBDeviceClassName), &devices) != KERN_SUCCESS) {
        failure = { "not_found", "IOServiceGetMatchingServices" };
        return {};
    }
    bool present = false;
    std::string problem;
    std::unique_ptr<Pipe> pipe;
    while (io_service_t service = IOIteratorNext(devices)) {
        if (!pipe && number(service, CFSTR("idVendor")) == kVendor && number(service, CFSTR("idProduct")) == kProduct) {
            present = true;
            IOCFPlugInInterface** plugin = nullptr;
            SInt32 score = 0;
            IOReturn r = IOCreatePlugInInterfaceForService(service, kIOUSBDeviceUserClientTypeID, kIOCFPlugInInterfaceID, &plugin, &score);
            IOUSBDeviceInterface500** device = nullptr;
            if (r == kIOReturnSuccess && plugin) {
                (*plugin)->QueryInterface(plugin, CFUUIDGetUUIDBytes(kIOUSBDeviceInterfaceID500), (LPVOID*)&device);
                IODestroyPlugInInterface(plugin);
            } else problem = code("IOCreatePlugInInterface", r);
            if (device) {
                IOUSBFindInterfaceRequest request {};
                request.bInterfaceClass = kClass;
                request.bInterfaceSubClass = kSubClass;
                request.bInterfaceProtocol = kProtocol;
                request.bAlternateSetting = kIOUSBFindInterfaceDontCare;
                io_iterator_t interfaces = 0;
                r = (*device)->CreateInterfaceIterator(device, &request, &interfaces);
                if (r == kIOReturnSuccess) {
                    while (io_service_t face = IOIteratorNext(interfaces)) {
                        if (!pipe) pipe = tryOpen(face, problem);
                        IOObjectRelease(face);
                    }
                    IOObjectRelease(interfaces);
                } else problem = code("CreateInterfaceIterator", r);
                (*device)->Release(device);
            }
        }
        IOObjectRelease(service);
    }
    IOObjectRelease(devices);
    if (!pipe) failure = !present ? Failure { "not_found", {} } : problem.empty() ? Failure { "no_interface", {} } : Failure { "open_failed", problem };
    return pipe;
}

KeepAwake::KeepAwake() {
    IOPMAssertionID id = 0;
    if (IOPMAssertionCreateWithName(kIOPMAssertPreventUserIdleSystemSleep, kIOPMAssertionLevelOn, CFSTR("Aeroband Studio sound bank update"), &id) == kIOReturnSuccess) token = id;
}
KeepAwake::~KeepAwake() { if (token) IOPMAssertionRelease(token); }

}
#endif
