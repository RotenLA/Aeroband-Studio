// Checks the Dream RPC byte stream against the capture of the official tool, without a device:
// g++ -std=c++17 -I../Source dream_rpc_test.cpp ../Source/DreamRpc.cpp -o /tmp/dream_rpc_test && /tmp/dream_rpc_test [sound-bank.bin]
#include "DreamRpc.h"
#include <cassert>
#include <cstdio>
#include <cstring>
#include <deque>
#include <fstream>
#include <iterator>
#include <memory>

using namespace ab::dream;
using Bytes = std::vector<uint8_t>;

static Bytes words(std::initializer_list<int> list) {
    Bytes out;
    for (int w : list) { out.push_back((uint8_t)(w & 0xFF)); out.push_back((uint8_t)((w >> 8) & 0xFF)); }
    return out;
}
static std::string hex(const Bytes& b) {
    std::string s;
    char t[4];
    for (auto v : b) { std::snprintf(t, sizeof(t), "%02X ", v); s += t; }
    if (!s.empty()) s.pop_back();
    return s;
}

/** Plays the instrument: records requests and fragments, answers each transaction with a status packet. */
struct FakeDevice : Pipe {
    std::vector<Bytes> requests;
    Bytes data;                          // everything received by PROGRAM
    std::vector<int> blocks;             // fragments per PROGRAM request
    std::deque<Bytes> replies;
    int pending = 0, status = 1, failRequest = 0, failOccurrence = 0, seen = 0;
    size_t split = 0;                    // deliver replies in pieces of this many bytes
    std::vector<size_t> asked;           // capacity of every read
    Bytes ranges = words({ 2048, 2, 1, 0,
                           0x0004, 0x0008, 3, 0, 0, 0, 'D' | ('E' << 8), 'M' | ('O' << 8), 0, 0, 0, 0,
                           0x0008, 0x0800, 1, 0, 0, 0, 'G' | ('M' << 8), 0, 0, 0, 0, 0 });
    bool write(const uint8_t* p, size_t n, int, std::string&) override {
        if (pending) {
            data.insert(data.end(), p, p + n);
            if (--pending == 0) answer(kProgram, {});
            return true;
        }
        Bytes r(p, p + n);
        requests.push_back(r);
        const int request = r[8] | (r[9] << 8), count = r[6] | (r[7] << 8);
        if (request == kProgram) { assert((r[4] | (r[5] << 8)) == 4096); pending = count; blocks.push_back(count); return true; }
        answer(request, request == kGetRanges ? ranges : Bytes {});
        return true;
    }
    void answer(int request, const Bytes& payload) {
        int s = status;
        if (request == failRequest && ++seen == failOccurrence) s = 2;
        Bytes packet = words({ 0x5542, 0x7453, 0, s, (int)payload.size() / 2 });
        packet.insert(packet.end(), payload.begin(), payload.end());
        replies.push_back(packet);
    }
    int read(uint8_t* out, size_t capacity, int, std::string& error) override {
        asked.push_back(capacity);
        if (replies.empty()) { error = "timeout"; return -1; }
        Bytes& front = replies.front();
        size_t n = front.size() < capacity ? front.size() : capacity;
        if (split && split < n) n = split;
        std::memcpy(out, front.data(), n);
        front.erase(front.begin(), front.begin() + (long)n);
        if (front.empty()) replies.pop_front();
        return (int)n;
    }
    std::vector<int> order() const {
        std::vector<int> v;
        for (const auto& r : requests) v.push_back(r[8] | (r[9] << 8));
        return v;
    }
};

static Reader over(const Bytes& file) {
    auto at = std::make_shared<size_t>(0);
    return [&file, at](uint8_t* dest, size_t n) {
        if (*at + n > file.size()) return false;
        std::memcpy(dest, file.data() + *at, n);
        *at += n;
        return true;
    };
}

/** A small but well formed sound bank. */
static Bytes makeBank(uint32_t startWord, size_t size) {
    Bytes f(size);
    for (size_t i = 0; i < size; ++i) f[i] = (uint8_t)(i * 7 + i / 4096);
    std::memcpy(f.data(), "Bank", 4);
    const uint32_t end = startWord + (uint32_t)(size / 2);
    for (int i = 0; i < 4; ++i) { f[4 + (size_t)i] = (uint8_t)(startWord >> (8 * i)); f[8 + (size_t)i] = (uint8_t)(end >> (8 * i)); }
    std::memcpy(f.data() + 0x92, "5000IS", 6);
    return f;
}

int main(int argc, char** argv) {
    Failure failure;
    // 1. The captured official session: 108 KB at word 0x00040000 -> START, one PROGRAM of 27 fragments, END, SYNC.
    {
        FakeDevice device;
        Device info;
        assert(queryDevice(device, info, failure));
        assert(hex(device.requests[0]) == "42 55 62 75 00 00 00 00 00 10 01 00 00 00 00 00 01 00");
        assert(info.fragmentBytes == 4096 && info.ranges.size() == 2);
        assert(info.ranges[0].name == "DEMO" && info.ranges[0].start == 0x40000 && info.ranges[0].end == 0x80000);
        assert(info.ranges[1].name == "GM" && info.ranges[1].start == 0x80000 && info.ranges[1].end == 0x8000000);
        device.requests.clear();

        const Bytes file = makeBank(0x00040000, 27 * 4096);
        Bank bank;
        assert(parseBank(file.data(), file.size(), file.size(), bank, failure));
        bool wrote = false;
        assert(program(device, info, bank, over(file), [](uint64_t, uint64_t) {}, wrote, failure) && wrote);
        assert(device.requests.size() == 4);
        assert(hex(device.requests[0]) == "42 55 62 75 00 00 00 00 01 10 02 00 00 00 00 00 00 00 04 00");
        assert(hex(device.requests[1]) == "42 55 62 75 00 10 1B 00 03 10 00 00 00 00 00 00");
        assert(hex(device.requests[2]) == "42 55 62 75 00 00 00 00 02 10 00 00 00 00 00 00");
        assert(hex(device.requests[3]) == "42 55 62 75 00 00 00 00 04 10 00 00 00 00 00 00");
        assert(device.data == file);
    }
    Device info;
    { FakeDevice device; assert(queryDevice(device, info, failure)); }
    // 2. Larger files: 128 KB per request, one START and one END, last block padded with 0xFF, replies may arrive in pieces.
    {
        FakeDevice device;
        device.split = 4;
        const Bytes file = makeBank(0x00080000, 2 * kBlockBytes + 6000);
        Bank bank;
        assert(parseBank(file.data(), file.size(), file.size(), bank, failure));
        uint64_t last = 0;
        bool wrote = false;
        assert(program(device, info, bank, over(file), [&](uint64_t sent, uint64_t total) { assert(sent >= last && sent <= total); last = sent; }, wrote, failure));
        assert(last == file.size());
        assert((device.order() == std::vector<int> { kStart, kProgram, kProgram, kProgram, kEnd, kSync }));
        assert((device.blocks == std::vector<int> { 32, 32, 2 }));
        assert(device.data.size() == 2 * kBlockBytes + 8192);
        assert(std::equal(file.begin(), file.end(), device.data.begin()));
        for (size_t i = file.size(); i < device.data.size(); ++i) assert(device.data[i] == 0xFF);
    }
    // 3. A rejected block stops there, closes the session like the official tool and reports the offset.
    {
        FakeDevice device;
        device.failRequest = kProgram;
        device.failOccurrence = 2;
        const Bytes file = makeBank(0x00080000, 4 * kBlockBytes);
        Bank bank;
        assert(parseBank(file.data(), file.size(), file.size(), bank, failure));
        bool wrote = false;
        assert(!program(device, info, bank, over(file), [](uint64_t, uint64_t) {}, wrote, failure) && wrote);
        assert(failure.code == "device_status");
        assert((device.order() == std::vector<int> { kStart, kProgram, kProgram, kEnd, kSync }));
    }
    // 4. A refused START means nothing was written.
    {
        FakeDevice device;
        device.status = 2;
        const Bytes file = makeBank(0x00080000, 8192);
        Bank bank;
        assert(parseBank(file.data(), file.size(), file.size(), bank, failure));
        bool wrote = true;
        assert(!program(device, info, bank, over(file), [](uint64_t, uint64_t) {}, wrote, failure) && !wrote);
        assert(device.order() == std::vector<int> { kStart });
    }
    // 5. An address that is not the start of an area, or does not fit in it, is refused before anything is sent.
    for (auto file : { makeBank(0x00090000, 8192), makeBank(0x00040000, 0x80000 + 4096) }) {
        FakeDevice device;
        Bank bank;
        assert(parseBank(file.data(), file.size(), file.size(), bank, failure));
        bool wrote = false;
        assert(!program(device, info, bank, over(file), [](uint64_t, uint64_t) {}, wrote, failure));
        assert(failure.code == "no_range" && device.requests.empty());
    }
    // 5b. A reply is first read as one 512-byte packet, as the vendor library does, then in whole packets until complete.
    {
        FakeDevice device;
        device.split = 7;
        Device d;
        assert(queryDevice(device, d, failure) && d.ranges.size() == 2);
        assert(device.asked.size() > 1);
        for (size_t n : device.asked) assert(n == 512);
    }
    // 6. Anything that is not a complete sound bank is refused.
    {
        Bank bank;
        Bytes file = makeBank(0x00080000, 8192);
        assert(!parseBank(file.data(), file.size(), file.size() - 4096, bank, failure) && failure.code == "bad_size");
        file[0x92] = 'X';
        assert(!parseBank(file.data(), file.size(), file.size(), bank, failure) && failure.code == "bad_section");
        file[0] = 'R';
        assert(!parseBank(file.data(), file.size(), file.size(), bank, failure) && failure.code == "bad_magic");
    }
    // 7. A short (version 0) area table is read too, and a truncated one is refused.
    {
        FakeDevice device;
        device.ranges = words({ 2048, 1, 0, 0, 0x0008, 0x0800, 'G' | ('M' << 8), 0, 0, 0, 0, 0 });
        Device d;
        assert(queryDevice(device, d, failure) && d.ranges.size() == 1 && d.ranges[0].name == "GM");
        device.ranges.pop_back();
        device.ranges.pop_back();
        assert(!queryDevice(device, d, failure) && failure.code == "bad_ranges");
    }
    // Optional: run a real sound bank through the fake instrument.
    if (argc > 1) {
        std::ifstream in(argv[1], std::ios::binary);
        const Bytes file { std::istreambuf_iterator<char>(in), std::istreambuf_iterator<char>() };
        Bank bank;
        assert(parseBank(file.data(), file.size(), file.size(), bank, failure));
        FakeDevice device;
        bool wrote = false;
        assert(program(device, info, bank, over(file), [](uint64_t, uint64_t) {}, wrote, failure));
        assert(device.data.size() >= file.size() && std::equal(file.begin(), file.end(), device.data.begin()));
        std::printf("%s: start=0x%08X end=0x%08X, %zu program requests, last %d fragments, START %s\n",
                    argv[1], bank.startWord, bank.endWord, device.blocks.size(), device.blocks.back(), hex(device.requests[0]).c_str());
    }
    std::puts("dream_rpc_test passed");
    return 0;
}
