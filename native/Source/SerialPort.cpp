#include "SerialPort.h"
#include <cstdio>
#include <cstring>
#include <algorithm>
#include <cerrno>

#if defined(_WIN32)
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <setupapi.h>
#ifdef _MSC_VER
#pragma comment(lib, "setupapi.lib")
#endif

namespace ab {

static const GUID kComPortGuid = { 0x86E0D1E0, 0x8089, 0x11D0, { 0x9C, 0xE4, 0x08, 0x00, 0x3E, 0x30, 0x1F, 0x73 } };

static std::string narrow(const wchar_t* w) {
    int n = WideCharToMultiByte(CP_UTF8, 0, w, -1, nullptr, 0, nullptr, nullptr);
    std::string s(n > 0 ? n : 0, '\0');
    if (n > 1) WideCharToMultiByte(CP_UTF8, 0, w, -1, &s[0], n, nullptr, nullptr);
    if (!s.empty()) s.pop_back();
    return s;
}
static int hexAfter(const std::wstring& s, const wchar_t* key) {
    auto p = s.find(key);
    if (p == std::wstring::npos) return 0;
    return (int) wcstol(s.substr(p + wcslen(key), 4).c_str(), nullptr, 16);
}

std::vector<SerialInfo> SerialPort::list() {
    std::vector<SerialInfo> out;
    HDEVINFO set = SetupDiGetClassDevsW(&kComPortGuid, nullptr, nullptr, DIGCF_PRESENT | DIGCF_DEVICEINTERFACE);
    if (set == INVALID_HANDLE_VALUE) return out;
    SP_DEVINFO_DATA dev {};
    dev.cbSize = sizeof(dev);
    for (DWORD i = 0; SetupDiEnumDeviceInfo(set, i, &dev); ++i) {
        SerialInfo si;
        wchar_t buf[1024] = {};
        if (SetupDiGetDeviceRegistryPropertyW(set, &dev, SPDRP_HARDWAREID, nullptr, (PBYTE) buf, sizeof(buf) - 4, nullptr)) {
            std::wstring hw(buf);
            for (auto& c : hw) c = (wchar_t) towupper(c);
            si.vid = hexAfter(hw, L"VID_");
            si.pid = hexAfter(hw, L"PID_");
        }
        wchar_t fn[512] = {};
        if (SetupDiGetDeviceRegistryPropertyW(set, &dev, SPDRP_FRIENDLYNAME, nullptr, (PBYTE) fn, sizeof(fn) - 4, nullptr)) si.name = narrow(fn);
        HKEY key = SetupDiOpenDevRegKey(set, &dev, DICS_FLAG_GLOBAL, 0, DIREG_DEV, KEY_READ);
        if (key != INVALID_HANDLE_VALUE) {
            wchar_t port[64] = {};
            DWORD sz = sizeof(port) - 2, type = 0;
            if (RegQueryValueExW(key, L"PortName", nullptr, &type, (LPBYTE) port, &sz) == ERROR_SUCCESS) si.path = narrow(port);
            RegCloseKey(key);
        }
        if (!si.path.empty()) { if (si.name.empty()) si.name = si.path; out.push_back(si); }
    }
    SetupDiDestroyDeviceInfoList(set);
    return out;
}

class WinSerial : public SerialPort {
public:
    explicit WinSerial(HANDLE h) : h(h) {}
    ~WinSerial() override { if (h != INVALID_HANDLE_VALUE) CloseHandle(h); }
    bool write(const uint8_t* d, size_t n) override {
        COMMTIMEOUTS t {}; t.WriteTotalTimeoutConstant = 10000; t.ReadIntervalTimeout = MAXDWORD; t.ReadTotalTimeoutMultiplier = MAXDWORD; t.ReadTotalTimeoutConstant = 1;
        SetCommTimeouts(h, &t);
        while (n > 0) {
            DWORD w = 0;
            if (!WriteFile(h, d, (DWORD) n, &w, nullptr) || w == 0) { lastError = "写串口失败"; return false; }
            d += w; n -= w;
        }
        return true;
    }
    int read(uint8_t* out, size_t max, int timeoutMs) override {
        COMMTIMEOUTS t {}; t.ReadIntervalTimeout = MAXDWORD; t.ReadTotalTimeoutMultiplier = MAXDWORD; t.ReadTotalTimeoutConstant = (DWORD) (timeoutMs > 0 ? timeoutMs : 1);
        t.WriteTotalTimeoutConstant = 10000;
        SetCommTimeouts(h, &t);
        DWORD r = 0;
        if (!ReadFile(h, out, (DWORD) max, &r, nullptr)) { readError = "串口断开：读取失败 [Win32 " + std::to_string(GetLastError()) + "]"; return -1; }
        if (r == 0) return 0;
        // drain what else is already buffered (no wait)
        COMSTAT st {}; DWORD errs = 0;
        if (ClearCommError(h, &errs, &st) && st.cbInQue > 0 && r < max) {
            DWORD more = 0;
            DWORD want = (DWORD) std::min<size_t>(max - r, st.cbInQue);
            if (ReadFile(h, out + r, want, &more, nullptr)) r += more;
        }
        return (int) r;
    }
private:
    HANDLE h;
};

std::unique_ptr<SerialPort> SerialPort::open(const std::string& path, std::string& error, int baud) {
    std::string full = path.rfind("\\\\.\\", 0) == 0 ? path : "\\\\.\\" + path;
    HANDLE h = CreateFileA(full.c_str(), GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr);
    if (h == INVALID_HANDLE_VALUE) { error = "打不开串口 " + path + "（被别的程序占用，或板子不在了）"; return nullptr; }
    DCB dcb {}; dcb.DCBlength = sizeof(dcb);
    if (!GetCommState(h, &dcb)) { CloseHandle(h); error="读取串口配置失败"; return nullptr; }
    dcb.BaudRate = (DWORD) baud; dcb.ByteSize = 8; dcb.Parity = NOPARITY; dcb.StopBits = ONESTOPBIT;
    dcb.fBinary = TRUE; dcb.fDtrControl = DTR_CONTROL_ENABLE; dcb.fRtsControl = RTS_CONTROL_ENABLE;
    dcb.fOutxCtsFlow = FALSE; dcb.fOutxDsrFlow = FALSE; dcb.fOutX = FALSE; dcb.fInX = FALSE;
    if (!SetCommState(h, &dcb)) { CloseHandle(h); error="设置波特率失败"; return nullptr; }
    SetupComm(h, 1 << 16, 1 << 16);
    PurgeComm(h, PURGE_RXCLEAR | PURGE_TXCLEAR);
    return std::make_unique<WinSerial>(h);
}

} // namespace ab

#else // ---------------------------------------------------------------- POSIX

#include <dirent.h>
#include <fcntl.h>
#include <poll.h>
#include <sys/ioctl.h>
#include <termios.h>
#if defined(__APPLE__)
#include <IOKit/serial/ioss.h>
#endif
#include <unistd.h>
#include <fstream>

namespace ab {

static int readHex(const std::string& file) {
    std::ifstream f(file);
    std::string s;
    if (!(f >> s)) return 0;
    return (int) strtol(s.c_str(), nullptr, 16);
}

std::vector<SerialInfo> SerialPort::list() {
    std::vector<SerialInfo> out;
    DIR* d = opendir("/dev");
    if (!d) return out;
    while (auto* e = readdir(d)) {
        std::string n = e->d_name;
#if defined(__APPLE__)
        if (n.rfind("cu.usbmodem", 0) != 0 && n.rfind("cu.usbserial", 0) != 0) continue;
#else
        if (n.rfind("ttyACM", 0) != 0 && n.rfind("ttyUSB", 0) != 0) continue;
#endif
        SerialInfo si;
        si.path = "/dev/" + n;
        si.name = n;
#if !defined(__APPLE__)
        std::string sys = "/sys/class/tty/" + n + "/device/../";
        si.vid = readHex(sys + "idVendor");
        si.pid = readHex(sys + "idProduct");
        std::ifstream pf(sys + "product");
        std::string prod;
        if (std::getline(pf, prod) && !prod.empty()) si.name = prod + " (" + n + ")";
#endif
        out.push_back(si);
    }
    closedir(d);
    return out;
}

class PosixSerial : public SerialPort {
public:
    PosixSerial(int fd, std::string path) : fd(fd), path(std::move(path)) {}
    ~PosixSerial() override { if (fd >= 0) ::close(fd); }
    bool write(const uint8_t* d, size_t n) override {
        while (n > 0) {
            pollfd p { fd, POLLOUT, 0 };
            int r = ::poll(&p, 1, 10000);
            if (r < 0 && errno == EINTR) continue;
            if (r <= 0) { lastError = r == 0 ? "写串口超时" : "写串口失败 [poll errno=" + std::to_string(errno) + "]"; return false; }
            ssize_t w = ::write(fd, d, n);
            if (w == 0) { lastError="写串口失败"; return false; }
            if (w < 0) { if (errno == EAGAIN || errno == EINTR) continue; lastError = "写串口失败 [errno=" + std::to_string(errno) + " " + std::strerror(errno) + "]"; return false; }
            d += w; n -= (size_t) w;
        }
        return true;
    }
    int read(uint8_t* out, size_t max, int timeoutMs) override {
        pollfd p { fd, POLLIN, 0 };
        int r = ::poll(&p, 1, timeoutMs > 0 ? timeoutMs : 1);
        if (r < 0) { if (errno == EINTR || errno == EAGAIN) return 0; return fail("poll", errno, 0); }
        if (r == 0) { stalled = 0; return 0; }
        // Read before judging the flags: a hang-up flag may accompany readable bytes, and received data is never discarded.
        ssize_t n = ::read(fd, out, max);
        if (n > 0) { stalled = 0; return (int) n; }
        const int err = n < 0 ? errno : 0;
        if (n < 0 && err != EAGAIN && err != EINTR) return fail("read", err, p.revents);
        // Ready without data: a real unplug removes the device node; anything else must persist before it counts.
        if (::access(path.c_str(), F_OK) != 0) return fail("node", err, p.revents);
        if (++stalled >= kStallLimit) return fail("stall", err, p.revents);
        ::usleep(5000);
        return 0;
    }
private:
    int fail(const char* stage, int err, int revents) {
        const bool gone = ::access(path.c_str(), F_OK) != 0;
        char detail[160];
        std::snprintf(detail, sizeof(detail), " [%s errno=%d %s revents=0x%X]", stage, err, err ? std::strerror(err) : "-", (unsigned) revents);
        readError = std::string(gone ? "串口断开：设备节点已消失（USB 被拔出或设备重新枚举）" : "串口断开：设备节点仍在，但读取持续失败") + detail;
        return -1;
    }
    static constexpr int kStallLimit = 200; // about one second of 5 ms retries
    int fd;
    std::string path;
    int stalled = 0;
};

std::unique_ptr<SerialPort> SerialPort::open(const std::string& path, std::string& error, int baud) {
    int fd = ::open(path.c_str(), O_RDWR | O_NOCTTY | O_NONBLOCK);
    if (fd < 0) { error = "打不开串口 " + path + "（被别的程序占用，或板子不在了）"; return nullptr; }
    termios t {};
    tcgetattr(fd, &t);
    cfmakeraw(&t);
    speed_t speed = 0;
    switch(baud) {
      case 9600:speed=B9600;break;case 19200:speed=B19200;break;
      case 38400:speed=B38400;break;case 57600:speed=B57600;break;case 115200:speed=B115200;break;
#ifdef B230400
      case 230400:speed=B230400;break;
#endif
#ifdef B460800
      case 460800:speed=B460800;break;
#endif
#ifdef B921600
      case 921600:speed=B921600;break;
#endif
#ifdef B1000000
      case 1000000:speed=B1000000;break;
#endif
#ifdef B1500000
      case 1500000:speed=B1500000;break;
#endif
#ifdef B2000000
      case 2000000:speed=B2000000;break;
#endif
    }
#if defined(__APPLE__)
    // macOS supports custom rates through IOSSIOSPEED after tcsetattr.
    speed=B9600;
#else
    if(!speed) { ::close(fd); error="当前平台不支持该波特率"; return nullptr; }
#endif
    cfsetispeed(&t, speed); cfsetospeed(&t, speed);
    t.c_cflag |= (CLOCAL | CREAD);
    t.c_cflag &= ~CRTSCTS;
    t.c_cc[VMIN] = 0; t.c_cc[VTIME] = 0;
    if(tcsetattr(fd, TCSANOW, &t) != 0) { ::close(fd); error="串口配置失败"; return nullptr; }
#if defined(__APPLE__)
    speed_t customRate=(speed_t) baud;
    if(ioctl(fd, IOSSIOSPEED, &customRate)!=0) { ::close(fd); error="波特率设置失败"; return nullptr; }
#endif
    int bits = TIOCM_DTR | TIOCM_RTS;
    ioctl(fd, TIOCMBIS, &bits);
    tcflush(fd, TCIOFLUSH);
    return std::make_unique<PosixSerial>(fd, path);
}

} // namespace ab
#endif
