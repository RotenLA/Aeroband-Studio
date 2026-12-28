// Platform access to the Dream RPC bulk interface: WinUSB on Windows, IOKit on macOS.
#pragma once
#include "DreamRpc.h"
#include <memory>

namespace ab::dream {

/** Opens the RPC interface of the connected instrument; null with a failure code (not_found, no_interface, open_failed, unsupported). */
std::unique_ptr<Pipe> openUsb(Failure& failure);

/** Stops the computer idle-sleeping while the object is alive. */
class KeepAwake {
public:
    KeepAwake();
    ~KeepAwake();
    KeepAwake(const KeepAwake&) = delete;
    KeepAwake& operator=(const KeepAwake&) = delete;
private:
    uint32_t token = 0;
};

}
