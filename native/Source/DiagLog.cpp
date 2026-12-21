#include "DiagLog.h"
#include <chrono>
#include <cstdio>
#include <ctime>
#include <system_error>

namespace ab {
namespace fs = std::filesystem;

static std::string stamp() {
    using namespace std::chrono;
    const auto now = system_clock::now();
    const std::time_t t = system_clock::to_time_t(now);
    const int ms = (int) (duration_cast<milliseconds>(now.time_since_epoch()).count() % 1000);
    std::tm tm {};
#if defined(_WIN32)
    localtime_s(&tm, &t);
#else
    localtime_r(&t, &tm);
#endif
    char buf[96];
    std::snprintf(buf, sizeof(buf), "[%04d-%02d-%02d %02d:%02d:%02d.%03d]", tm.tm_year + 1900, tm.tm_mon + 1, tm.tm_mday, tm.tm_hour, tm.tm_min, tm.tm_sec, ms);
    return buf;
}

std::string DiagLog::hex(const uint8_t* data, size_t n) {
    static const char digits[] = "0123456789ABCDEF";
    std::string s;
    s.reserve(n * 3);
    for (size_t i = 0; i < n; ++i) {
        if (i) s.push_back(' ');
        s.push_back(digits[data[i] >> 4]);
        s.push_back(digits[data[i] & 15]);
    }
    return s;
}

DiagLog::DiagLog(const std::string& directory, std::uintmax_t bytes, int count)
    : dir(fs::u8path(directory)), volumeBytes(bytes), volumes(count < 1 ? 1 : count) {
    worker = std::thread([this] { run(); });
}

DiagLog::~DiagLog() {
    { const std::lock_guard<std::mutex> hold { lock }; stop = true; }
    wake.notify_one();
    if (worker.joinable()) worker.join();
}

void DiagLog::write(const char* tag, const std::string& text) {
    std::string line = stamp();
    line += " [";
    line += tag;
    line += "] ";
    // One event per line: a stack trace or multi-line reason is folded.
    for (const char c : text) {
        if (c == '\n') line += " | ";
        else if (c != '\r') line.push_back(c);
    }
    line.push_back('\n');
    {
        const std::lock_guard<std::mutex> hold { lock };
        if (stop) return;
        if (queued + line.size() > kQueueBytes) { ++dropped; return; }
        queued += line.size();
        queue.push_back(std::move(line));
    }
    wake.notify_one();
}

fs::path DiagLog::volume(int index) const {
    return dir / (index == 0 ? std::string("diagnostic.log") : "diagnostic." + std::to_string(index) + ".log");
}

void DiagLog::openFile() {
    std::error_code ec;
    fs::create_directories(dir, ec);
    const auto existing = fs::file_size(volume(0), ec);
    size = ec ? 0 : existing;
    out.clear();
    out.open(volume(0), std::ios::binary | std::ios::app);
}

void DiagLog::rotate() {
    if (out.is_open()) out.close();
    std::error_code ec;
    fs::remove(volume(volumes - 1), ec);
    for (int i = volumes - 2; i >= 0; --i) { ec.clear(); fs::rename(volume(i), volume(i + 1), ec); }
    // With a single volume, or when the rename failed, start the active file again rather than grow without bound.
    ec.clear();
    if (fs::exists(volume(0), ec)) { ec.clear(); fs::remove(volume(0), ec); }
    openFile();
}

void DiagLog::put(const std::string& line) {
    if (!out.is_open()) openFile();
    if (!out.is_open()) return;                       // directory not writable: keep the app running, try again on the next line
    if (size > 0 && size + line.size() > volumeBytes) rotate();
    if (!out.is_open()) return;
    out.write(line.data(), (std::streamsize) line.size());
    if (out.good()) size += line.size();
    else { out.close(); }
}

void DiagLog::run() {
    std::unique_lock<std::mutex> hold { lock };
    for (;;) {
        wake.wait(hold, [this] { return stop || !queue.empty(); });
        if (queue.empty() && stop) break;
        std::deque<std::string> batch;
        batch.swap(queue);
        queued = 0;
        const size_t lost = dropped;
        dropped = 0;
        hold.unlock();
        for (const auto& line : batch) put(line);
        if (lost) put(stamp() + " [LOG] " + std::to_string(lost) + " lines were not recorded: the disk could not keep up\n");
        if (out.is_open()) out.flush();
        hold.lock();
    }
}

} // namespace ab
