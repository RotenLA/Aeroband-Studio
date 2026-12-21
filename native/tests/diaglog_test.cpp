// Checks the diagnostic log's volume rule: g++ -std=c++17 -pthread -I../Source diaglog_test.cpp ../Source/DiagLog.cpp -o /tmp/diaglog_test && /tmp/diaglog_test
#include "DiagLog.h"
#include <cassert>
#include <cstdio>
#include <iostream>
#include <iterator>
#include <thread>
#include <vector>
namespace fs = std::filesystem;
static std::string slurp(const fs::path& p) { std::ifstream in(p, std::ios::binary); return { std::istreambuf_iterator<char>(in), std::istreambuf_iterator<char>() }; }
int main() {
    const fs::path dir = fs::temp_directory_path() / "aeroband-diaglog-test" / "日志";   // non-ASCII path, missing parents
    fs::remove_all(dir.parent_path());
    {
        ab::DiagLog log(dir.u8string(), 1000, 4);          // 1000-byte volumes, 4 volumes in total
        for (int i = 0; i < 200; ++i) log.write("T", "line " + std::to_string(i) + "\nsecond\r\nthird");
    }                                                      // destructor drains the queue
    // Only diagnostic.log and .1 … .3 exist, every one within the limit.
    int files = 0;
    for (const auto& e : fs::directory_iterator(dir)) { ++files; assert(fs::file_size(e.path()) <= 1000); }
    assert(files == 4);
    assert(!fs::exists(dir / "diagnostic.4.log"));
    // Newest lines are in the active volume, older ones in higher numbers, nothing reordered or split.
    std::string all;
    for (int i = 3; i >= 1; --i) all += slurp(dir / ("diagnostic." + std::to_string(i) + ".log"));
    all += slurp(dir / "diagnostic.log");
    assert(all.back() == '\n');
    int expected = -1, lines = 0;
    size_t at = 0;
    while (at < all.size()) {
        const size_t end = all.find('\n', at);
        const std::string line = all.substr(at, end - at);
        at = end + 1;
        assert(line.size() > 30 && line[0] == '[' && line[24] == ']');           // [YYYY-MM-DD HH:MM:SS.mmm]
        const size_t k = line.find("[T] line ");
        assert(k != std::string::npos);
        const int n = std::stoi(line.substr(k + 9));
        assert(line.substr(line.size() - 17) == " | second | third");            // folded onto one line
        if (expected < 0) expected = n;
        assert(n == expected);
        ++expected; ++lines;
    }
    assert(expected == 200);                               // the last line written is the last line on disk
    assert(lines < 200);                                   // the oldest volumes were discarded
    // A later run appends to the active volume instead of starting over.
    const auto before = fs::file_size(dir / "diagnostic.log");
    { ab::DiagLog log(dir.u8string(), 1000000, 4); log.write("T", "again"); }
    assert(fs::file_size(dir / "diagnostic.log") > before);
    // Many threads at once: every line arrives whole.
    fs::remove_all(dir);
    {
        ab::DiagLog log(dir.u8string(), 100000000, 4);
        std::vector<std::thread> pool;
        for (int t = 0; t < 8; ++t) pool.emplace_back([&log, t] { for (int i = 0; i < 2000; ++i) log.write("MT", "thread " + std::to_string(t) + " item " + std::to_string(i) + " end"); });
        for (auto& t : pool) t.join();
    }
    const std::string mt = slurp(dir / "diagnostic.log");
    int count = 0;
    for (size_t p = 0; p < mt.size();) { const size_t e = mt.find('\n', p); const std::string l = mt.substr(p, e - p); assert(l.size() > 4 && l.substr(l.size() - 4) == " end"); ++count; p = e + 1; }
    assert(count == 16000);
    // An unwritable directory never throws or blocks the caller.
    { ab::DiagLog log("/proc/aeroband-no-such-place/x", 1000, 4); for (int i = 0; i < 50; ++i) log.write("T", "nowhere"); }
    const uint8_t bytes[] { 0x5A, 0xA5, 0x00, 0xFF };
    assert(ab::DiagLog::hex(bytes, 4) == "5A A5 00 FF" && ab::DiagLog::hex(bytes, 0).empty());
    fs::remove_all(dir.parent_path());
    std::puts("diaglog ok");
    return 0;
}
