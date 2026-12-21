#pragma once
// Diagnostic log on disk, so a problem on the user's machine can be read back afterwards.
// No JUCE here: plain C++17, so the same file is tested on any platform.
#include <condition_variable>
#include <cstdint>
#include <deque>
#include <filesystem>
#include <fstream>
#include <mutex>
#include <string>
#include <thread>

namespace ab {

class DiagLog {
public:
    static constexpr std::uintmax_t kVolumeBytes = 50ull * 1024 * 1024; // one volume stays quick to open and search
    static constexpr int kVolumes = 20;                                 // diagnostic.log + diagnostic.1.log … diagnostic.19.log, about 1 GB
    static constexpr size_t kQueueBytes = 16u * 1024 * 1024;            // memory bound when the disk cannot keep up

    /** directory is UTF-8; it is created when missing. */
    explicit DiagLog(const std::string& directory, std::uintmax_t volumeBytes = kVolumeBytes, int volumes = kVolumes);
    ~DiagLog();
    /** Any thread. Stamps the time now and returns at once; the disk is written by the log's own thread. */
    void write(const char* tag, const std::string& text);
    /** "5A A5 01" */
    static std::string hex(const uint8_t* data, size_t n);
    std::string directory() const { return dir.u8string(); }

private:
    void run();
    void put(const std::string& line);
    void openFile();
    void rotate();
    std::filesystem::path volume(int index) const;

    const std::filesystem::path dir;
    const std::uintmax_t volumeBytes;
    const int volumes;
    std::ofstream out;
    std::uintmax_t size = 0;

    std::mutex lock;
    std::condition_variable wake;
    std::deque<std::string> queue;   // guarded by lock
    size_t queued = 0;               // bytes in queue, guarded by lock
    size_t dropped = 0;              // lines refused while the queue was full, guarded by lock
    bool stop = false;               // guarded by lock
    std::thread worker;
};

} // namespace ab
