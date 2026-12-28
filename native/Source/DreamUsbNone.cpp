// Other systems (Linux builds of the app) have no sound bank update.
#if !defined(_WIN32) && !defined(__APPLE__)
#include "DreamUsb.h"

namespace ab::dream {
std::unique_ptr<Pipe> openUsb(Failure& failure) { failure = { "unsupported", {} }; return {}; }
KeepAwake::KeepAwake() = default;
KeepAwake::~KeepAwake() = default;
}
#endif
