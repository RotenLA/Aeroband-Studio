// Dream SAM USB RPC: sound bank programming. Plain C++17 so it can be tested without a device or JUCE.
// Verified against Dream_RPC_通讯.pdf, DREAM_RPC.pdf (SamVS V1.200), the vendor library and a capture of the official tool.
#pragma once
#include <cstddef>
#include <cstdint>
#include <functional>
#include <string>
#include <vector>

namespace ab::dream {

constexpr uint16_t kVendor = 0x2485, kProduct = 0x444D;
constexpr uint8_t kClass = 0xFF, kSubClass = 0x44, kProtocol = 0x00, kEndpointOut = 0x04, kEndpointIn = 0x84;

constexpr uint16_t kGetRanges = 0x1000, kStart = 0x1001, kEnd = 0x1002, kProgram = 0x1003, kSync = 0x1004;
/** The official programmer sends 128 KB per program request. */
constexpr uint32_t kBlockBytes = 128 * 1024;
/** First read of every reply, as in the vendor library; later reads ask only for what the reply header announces. */
constexpr size_t kReplyChunk = 512;
/** Bytes needed by parseBank. */
constexpr size_t kBankHeaderBytes = 0x98;

/** The two bulk pipes of the RPC interface. */
struct Pipe {
    virtual ~Pipe() = default;
    /** One bulk OUT transfer; false on error or timeout. */
    virtual bool write(const uint8_t* data, size_t size, int timeoutMs, std::string& error) = 0;
    /** One bulk IN transfer; bytes received, or -1 on error or timeout. */
    virtual int read(uint8_t* data, size_t capacity, int timeoutMs, std::string& error) = 0;
    /** Which interface is open, for the diagnostic log. */
    virtual std::string describe() const { return {}; }
};

/** code is a stable identifier the page turns into text; detail is diagnostic. */
struct Failure { std::string code, detail; };

/** Where a .bin goes, in 16-bit words, as written in its own header. */
struct Bank { uint32_t startWord = 0, endWord = 0; uint64_t bytes = 0; };

/** A programmable area reported by the device, in 16-bit words; end is exclusive. */
struct Range { uint64_t start = 0, end = 0; std::string name; };
struct Device { uint32_t fragmentBytes = 0; std::vector<Range> ranges; };

struct Reply { uint16_t status = 0; std::vector<uint16_t> words; };

/** Rejects anything that is not a complete sound bank: magic, section tag, and header addresses matching the file size. */
bool parseBank(const uint8_t* head, size_t headSize, uint64_t fileSize, Bank& bank, Failure& failure);

/** REQUEST, optional DATA fragments, STATUS. */
bool transact(Pipe& pipe, uint16_t request, const std::vector<uint16_t>& parameters, const uint8_t* data,
              uint32_t fragmentBytes, uint32_t fragments, int timeoutMs, Reply& reply, Failure& failure);

/** Read only: fragment size and programmable areas. */
bool queryDevice(Pipe& pipe, Device& device, Failure& failure);

/** The area that starts exactly at the bank's address and holds all of it, as the official tool only writes from an area start. */
const Range* matchRange(const Device& device, const Bank& bank);

/** Fills dest with exactly size bytes of the file, in order. */
using Reader = std::function<bool(uint8_t* dest, size_t size)>;
using Progress = std::function<void(uint64_t sent, uint64_t total)>;

/**
 * START (once, at the bank address) -> PROGRAM per 128 KB -> END -> SYNC.
 * wrote becomes true once the device accepted START, so the caller can say the old bank is no longer intact.
 */
bool program(Pipe& pipe, const Device& device, const Bank& bank, const Reader& reader, const Progress& progress, bool& wrote, Failure& failure);

}
