#include "DreamRpc.h"
#include <algorithm>
#include <cstring>

namespace ab::dream {
namespace {
constexpr uint16_t kMagic0 = 0x5542, kMagic1 = 0x7562, kStatusMagic = 0x7453, kAccepted = 0x0001;
constexpr size_t kReplyCapacity = 64 * 1024;
// Generous on purpose: the first block may wait for NAND erase and SYNC rewrites the flash lookup tables.
constexpr int kWriteTimeout = 10000, kQueryTimeout = 5000, kStartTimeout = 30000, kProgramTimeout = 60000, kEndTimeout = 60000, kSyncTimeout = 120000;

uint16_t u16(const uint8_t* p) { return (uint16_t)(p[0] | (p[1] << 8)); }
uint32_t u32(const uint8_t* p) { return (uint32_t)u16(p) | ((uint32_t)u16(p + 2) << 16); }
void put16(std::vector<uint8_t>& out, uint16_t v) { out.push_back((uint8_t)(v & 0xFF)); out.push_back((uint8_t)(v >> 8)); }
bool fail(Failure& failure, const char* code, const std::string& detail = {}) { failure = { code, detail }; return false; }
std::string hex(uint32_t v) {
    static const char* d = "0123456789ABCDEF";
    std::string s = "0x";
    for (int i = 28; i >= 0; i -= 4) s += d[(v >> i) & 15];
    return s;
}

/** A request the device must accept with status 1. */
bool command(Pipe& pipe, uint16_t request, const std::vector<uint16_t>& parameters, const uint8_t* data,
             uint32_t fragmentBytes, uint32_t fragments, int timeout, Failure& failure) {
    Reply reply;
    if (!transact(pipe, request, parameters, data, fragmentBytes, fragments, timeout, reply, failure)) {
        failure.detail = hex(request).substr(6) + " " + failure.detail;
        return false;
    }
    if (reply.status != kAccepted) return fail(failure, "device_status", hex(request).substr(6) + " status=" + hex(reply.status).substr(6));
    return true;
}
}

bool parseBank(const uint8_t* head, size_t headSize, uint64_t fileSize, Bank& bank, Failure& failure) {
    if (headSize < kBankHeaderBytes || std::memcmp(head, "Bank", 4) != 0) return fail(failure, "bad_magic");
    if (std::memcmp(head + 0x92, "5000IS", 6) != 0) return fail(failure, "bad_section");
    const uint32_t start = u32(head + 4), end = u32(head + 8);
    if (start == 0 || end <= start || (uint64_t)(end - start) * 2 != fileSize)
        return fail(failure, "bad_size", "start=" + hex(start) + " end=" + hex(end) + " file=" + std::to_string(fileSize));
    bank = { start, end, fileSize };
    return true;
}

bool transact(Pipe& pipe, uint16_t request, const std::vector<uint16_t>& parameters, const uint8_t* data,
              uint32_t fragmentBytes, uint32_t fragments, int timeoutMs, Reply& reply, Failure& failure) {
    if (parameters.size() > 64 || fragmentBytes > 0xFFFF || fragments > 0xFFFF) return fail(failure, "bad_request");
    std::vector<uint8_t> header;
    for (uint16_t w : { kMagic0, kMagic1, (uint16_t)fragmentBytes, (uint16_t)fragments, request, (uint16_t)parameters.size(), (uint16_t)0, (uint16_t)0 }) put16(header, w);
    for (uint16_t w : parameters) put16(header, w);
    std::string error;
    if (!pipe.write(header.data(), header.size(), kWriteTimeout, error)) return fail(failure, "usb_write", error);
    for (uint32_t i = 0; i < fragments; ++i)
        if (!pipe.write(data + (size_t)i * fragmentBytes, fragmentBytes, kWriteTimeout, error))
            return fail(failure, "usb_write", "fragment " + std::to_string(i) + " " + error);

    std::vector<uint8_t> in(kReplyCapacity);
    size_t got = 0, total = 10;
    while (got < total) {
        const size_t want = got == 0 ? kReplyChunk : std::min(in.size() - got, (total - got + kReplyChunk - 1) / kReplyChunk * kReplyChunk);
        const int n = pipe.read(in.data() + got, want, timeoutMs, error);
        if (n <= 0) return fail(failure, "usb_read", (n < 0 ? error : "empty reply") + std::string(" after ") + std::to_string(got) + " bytes");
        got += (size_t)n;
        if (got >= 10) {
            if (u16(in.data()) != kMagic0 || u16(in.data() + 2) != kStatusMagic) return fail(failure, "bad_reply", "magic");
            total = 10 + 2 * (size_t)u16(in.data() + 8);
            if (total > 0x8000) return fail(failure, "bad_reply", "length " + std::to_string(total));
        }
    }
    reply.status = u16(in.data() + 6);
    reply.words.clear();
    for (size_t at = 10; at + 1 < total; at += 2) reply.words.push_back(u16(in.data() + at));
    return true;
}

bool queryDevice(Pipe& pipe, Device& device, Failure& failure) {
    Reply reply;
    // Parameter 1 asks for the extended table; older firmware answers with the short one. The vendor library ignores the status word here.
    if (!transact(pipe, kGetRanges, { 1 }, nullptr, 0, 0, kQueryTimeout, reply, failure)) {
        failure.detail = "1000 " + failure.detail;
        return false;
    }
    const auto& w = reply.words;
    if (w.size() < 4) return fail(failure, "bad_ranges", "words=" + std::to_string(w.size()) + " status=" + std::to_string(reply.status));
    const uint32_t fragmentWords = w[0], count = w[1], version = w[2];
    const size_t entry = version == 1 ? 12 : 8, nameAt = version == 1 ? 6 : 2;
    if (version > 1 || count == 0 || count > 64 || w.size() != 4 + count * entry)
        return fail(failure, "bad_ranges", "count=" + std::to_string(count) + " version=" + std::to_string(version) + " words=" + std::to_string(w.size()));
    if (fragmentWords < 256 || fragmentWords > 16384 || kBlockBytes % (fragmentWords * 2) != 0)
        return fail(failure, "bad_ranges", "fragmentWords=" + std::to_string(fragmentWords));
    device = { fragmentWords * 2, {} };
    for (size_t i = 0; i < count; ++i) {
        const size_t at = 4 + i * entry;
        Range range;
        range.start = (uint64_t)w[at] << 16;
        range.end = (uint64_t)w[at + 1] << 16;
        for (size_t c = 0; c < 6; ++c)
            for (int shift : { 0, 8 }) {
                const char ch = (char)((w[at + nameAt + c] >> shift) & 0xFF);
                if (!ch) { c = 6; break; }
                range.name += ch >= 32 && ch < 127 ? ch : '?';
            }
        device.ranges.push_back(range);
    }
    return true;
}

const Range* matchRange(const Device& device, const Bank& bank) {
    for (const auto& r : device.ranges)
        if (r.start == bank.startWord && bank.endWord <= r.end) return &r;
    return nullptr;
}

bool program(Pipe& pipe, const Device& device, const Bank& bank, const Reader& reader, const Progress& progress, bool& wrote, Failure& failure) {
    wrote = false;
    if (!matchRange(device, bank)) return fail(failure, "no_range", "start=" + hex(bank.startWord) + " end=" + hex(bank.endWord));
    const uint32_t fragment = device.fragmentBytes, block = kBlockBytes;
    std::vector<uint8_t> data(block);
    if (!command(pipe, kStart, { (uint16_t)(bank.startWord & 0xFFFF), (uint16_t)(bank.startWord >> 16) }, nullptr, 0, 0, kStartTimeout, failure)) return false;
    wrote = true;
    // The device advances the address itself, so blocks must stay in order and nothing is retried.
    auto finish = [&](Failure& out) {
        return command(pipe, kEnd, {}, nullptr, 0, 0, kEndTimeout, out) && command(pipe, kSync, {}, nullptr, 0, 0, kSyncTimeout, out);
    };
    uint64_t sent = 0;
    progress(0, bank.bytes);
    while (sent < bank.bytes) {
        const size_t take = (size_t)std::min<uint64_t>(block, bank.bytes - sent);
        const uint32_t fragments = (uint32_t)((take + fragment - 1) / fragment);
        std::memset(data.data(), 0xFF, data.size()); // erased NAND reads 0xFF, so padding leaves it blank
        const bool read = reader(data.data(), take);
        if (!read) failure = { "read_failed", "offset " + std::to_string(sent) };
        if (!read || !command(pipe, kProgram, {}, data.data(), fragment, fragments, kProgramTimeout, failure)) {
            // Like the official tool, close the session while the link still answers.
            if (failure.code == "read_failed" || failure.code == "device_status") { Failure ignored; finish(ignored); }
            failure.detail += " at " + std::to_string(sent);
            return false;
        }
        sent += take;
        progress(sent, bank.bytes);
    }
    return finish(failure);
}

}
