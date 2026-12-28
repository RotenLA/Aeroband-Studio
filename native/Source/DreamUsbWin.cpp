#ifdef _WIN32
#include "DreamUsb.h"
#ifndef NOMINMAX
 #define NOMINMAX
#endif
#include <windows.h>
#include <setupapi.h>
#include <winusb.h>
#include <objbase.h>
#include <algorithm>
#include <cwchar>
#include <cwctype>
#include <vector>

namespace ab::dream {
namespace {
// Base interface GUID found in the vendor DLL (USB_DREAM_BULK_BASE_GUID); used only as a fallback to the registry values.
const GUID kDreamBase = { 0x72B7FC1C, 0x2485, 0x2485, { 0x81, 0xE4, 0x91, 0x0F, 0x74, 0xBD, 0x73, 0x58 } };

std::wstring lower(std::wstring s) { std::transform(s.begin(), s.end(), s.begin(), [](wchar_t c) { return (wchar_t)std::towlower(c); }); return s; }
std::string lastError(const char* what) { return std::string(what) + " error " + std::to_string(GetLastError()); }

/** Interface GUIDs the composite device registered for its WinUSB functions. */
void registeredGuids(HDEVINFO set, SP_DEVINFO_DATA& info, std::vector<GUID>& guids) {
    HKEY key = SetupDiOpenDevRegKey(set, &info, DICS_FLAG_GLOBAL, 0, DIREG_DEV, KEY_READ);
    if (key == INVALID_HANDLE_VALUE) return;
    for (const wchar_t* name : { L"DeviceInterfaceGUIDs", L"DeviceInterfaceGUID" }) {
        wchar_t text[1024] = {};
        DWORD size = sizeof(text) - 2 * sizeof(wchar_t), type = 0;
        if (RegQueryValueExW(key, name, nullptr, &type, reinterpret_cast<BYTE*>(text), &size) != ERROR_SUCCESS) continue;
        for (const wchar_t* at = text; *at; at += wcslen(at) + 1) {
            GUID guid {};
            if (CLSIDFromString(at, &guid) == NOERROR) guids.push_back(guid);
            if (type != REG_MULTI_SZ) break;
        }
    }
    RegCloseKey(key);
}

std::string utf8(const wchar_t* text) {
    const int size = WideCharToMultiByte(CP_UTF8, 0, text, -1, nullptr, 0, nullptr, nullptr);
    std::string out(size > 1 ? (size_t)size - 1 : 0, '\0');
    if (size > 1) WideCharToMultiByte(CP_UTF8, 0, text, -1, &out[0], size, nullptr, nullptr);
    return out;
}

// No pipe is ever reset (WinUsb_ResetPipe): the vendor library never does it, and with a reset on every open
// the instrument answered the first session only and then timed out until it was replugged.
class WinPipe final : public Pipe {
public:
    WinPipe(HANDLE f, WINUSB_INTERFACE_HANDLE u, std::string p) : file(f), usb(u), path(std::move(p)) {}
    std::string describe() const override { return path; }
    ~WinPipe() override { WinUsb_Free(usb); CloseHandle(file); }
    bool write(const uint8_t* data, size_t size, int timeoutMs, std::string& error) override {
        setTimeout(kEndpointOut, timeoutMs);
        ULONG done = 0;
        if (WinUsb_WritePipe(usb, kEndpointOut, const_cast<PUCHAR>(data), (ULONG)size, &done, nullptr) && done == size) return true;
        error = lastError("WinUsb_WritePipe");
        return false;
    }
    int read(uint8_t* data, size_t capacity, int timeoutMs, std::string& error) override {
        setTimeout(kEndpointIn, timeoutMs);
        ULONG done = 0;
        if (WinUsb_ReadPipe(usb, kEndpointIn, data, (ULONG)capacity, &done, nullptr)) return (int)done;
        error = lastError("WinUsb_ReadPipe");
        return -1;
    }
private:
    void setTimeout(UCHAR pipe, int ms) {
        ULONG value = (ULONG)ms;
        WinUsb_SetPipePolicy(usb, pipe, PIPE_TRANSFER_TIMEOUT, sizeof(value), &value);
    }
    HANDLE file;
    WINUSB_INTERFACE_HANDLE usb;
    std::string path;
};

/** Opens one interface path and keeps it only if it is the RPC interface. */
std::unique_ptr<Pipe> tryOpen(const wchar_t* path, std::string& problem) {
    HANDLE file = CreateFileW(path, GENERIC_READ | GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING,
                              FILE_ATTRIBUTE_NORMAL | FILE_FLAG_OVERLAPPED, nullptr);
    if (file == INVALID_HANDLE_VALUE) { problem = lastError("CreateFile"); return {}; }
    WINUSB_INTERFACE_HANDLE usb = nullptr;
    if (!WinUsb_Initialize(file, &usb)) { problem = lastError("WinUsb_Initialize"); CloseHandle(file); return {}; }
    USB_INTERFACE_DESCRIPTOR descriptor {};
    bool in = false, out = false;
    if (WinUsb_QueryInterfaceSettings(usb, 0, &descriptor) && descriptor.bInterfaceClass == kClass
        && descriptor.bInterfaceSubClass == kSubClass && descriptor.bInterfaceProtocol == kProtocol) {
        for (UCHAR i = 0; i < descriptor.bNumEndpoints; ++i) {
            WINUSB_PIPE_INFORMATION pipe {};
            if (!WinUsb_QueryPipe(usb, 0, i, &pipe) || pipe.PipeType != UsbdPipeTypeBulk) continue;
            in = in || pipe.PipeId == kEndpointIn;
            out = out || pipe.PipeId == kEndpointOut;
        }
    }
    if (!in || !out) { WinUsb_Free(usb); CloseHandle(file); return {}; }
    return std::make_unique<WinPipe>(file, usb, utf8(path));
}
}

std::unique_ptr<Pipe> openUsb(Failure& failure) {
    bool present = false;
    std::vector<GUID> guids;
    HDEVINFO all = SetupDiGetClassDevsW(nullptr, L"USB", nullptr, DIGCF_PRESENT | DIGCF_ALLCLASSES);
    if (all != INVALID_HANDLE_VALUE) {
        SP_DEVINFO_DATA info {};
        info.cbSize = sizeof(info);
        for (DWORD i = 0; SetupDiEnumDeviceInfo(all, i, &info); ++i) {
            wchar_t ids[2048] = {};
            if (!SetupDiGetDeviceRegistryPropertyW(all, &info, SPDRP_HARDWAREID, nullptr, reinterpret_cast<PBYTE>(ids), sizeof(ids) - 2 * sizeof(wchar_t), nullptr)) continue;
            if (lower(ids).find(L"vid_2485&pid_444d") == std::wstring::npos) continue;
            present = true;
            registeredGuids(all, info, guids);
        }
        SetupDiDestroyDeviceInfoList(all);
    }
    if (!present) { failure = { "not_found", {} }; return {}; }
    guids.push_back(kDreamBase);
    GUID patched = kDreamBase;
    patched.Data2 = kVendor;
    patched.Data3 = kProduct;
    guids.push_back(patched);

    std::string problem;
    for (const auto& guid : guids) {
        HDEVINFO set = SetupDiGetClassDevsW(&guid, nullptr, nullptr, DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
        if (set == INVALID_HANDLE_VALUE) continue;
        SP_DEVICE_INTERFACE_DATA face {};
        face.cbSize = sizeof(face);
        for (DWORD i = 0; SetupDiEnumDeviceInterfaces(set, nullptr, &guid, i, &face); ++i) {
            DWORD size = 0;
            SetupDiGetDeviceInterfaceDetailW(set, &face, nullptr, 0, &size, nullptr);
            if (!size) continue;
            std::vector<BYTE> buffer(size);
            auto* detail = reinterpret_cast<SP_DEVICE_INTERFACE_DETAIL_DATA_W*>(buffer.data());
            detail->cbSize = sizeof(SP_DEVICE_INTERFACE_DETAIL_DATA_W);
            if (!SetupDiGetDeviceInterfaceDetailW(set, &face, detail, size, nullptr, nullptr)) continue;
            if (lower(detail->DevicePath).find(L"vid_2485&pid_444d") == std::wstring::npos) continue;
            if (auto pipe = tryOpen(detail->DevicePath, problem)) { SetupDiDestroyDeviceInfoList(set); return pipe; }
        }
        SetupDiDestroyDeviceInfoList(set);
    }
    failure = problem.empty() ? Failure { "no_interface", {} } : Failure { "open_failed", problem };
    return {};
}

KeepAwake::KeepAwake() { SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED); }
KeepAwake::~KeepAwake() { SetThreadExecutionState(ES_CONTINUOUS); }

}
#endif
