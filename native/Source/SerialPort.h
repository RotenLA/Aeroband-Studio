#pragma once
// Minimal serial port for the board's RPC (USB CDC-ACM, 115200 8N1, DTR/RTS on,
// as pyserial opens it in tools/board_rpc.py).  No JUCE here: the Windows
// version needs <windows.h> / SetupAPI, kept out of the JUCE translation units.
#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace ab {

struct SerialInfo { std::string path, name; int vid = 0, pid = 0; };

class SerialPort {
public:
    static std::vector<SerialInfo> list();
    /** nullptr + error text when the port cannot be opened */
    static std::unique_ptr<SerialPort> open(const std::string& path, std::string& error, int baud = 921600);
    virtual ~SerialPort() = default;
    /** false on error (error text in lastError) */
    virtual bool write(const uint8_t* data, size_t n) = 0;
    /** up to max bytes; waits at most timeoutMs for the first byte; -1 on error */
    virtual int read(uint8_t* out, size_t max, int timeoutMs) = 0;
    std::string lastError;
    /** read() failure text, separate from lastError because reading and writing run on different threads */
    std::string readError;
};

} // namespace ab
