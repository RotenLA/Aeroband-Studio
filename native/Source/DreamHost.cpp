#include "DreamHost.h"
#include "DreamUsb.h"
#include <atomic>

using namespace juce;
namespace dream = ab::dream;

namespace {
std::atomic<bool> writing { false };

var errorObject(const dream::Failure& f) {
    auto* o = new DynamicObject();
    o->setProperty("error", String(f.code));
    o->setProperty("detail", String(f.detail));
    return var(o);
}
std::string hexHead(const uint8_t* data, size_t size) {
    return String::toHexString(data, (int)std::min<size_t>(size, 24)).toStdString();
}
/** Logs every transfer of the area query; programming uses the bare pipe, as it moves hundreds of thousands of them. */
struct TracePipe final : dream::Pipe {
    TracePipe(dream::Pipe& p, const DreamHost::Log& l) : pipe(p), log(l) {}
    bool write(const uint8_t* data, size_t size, int timeoutMs, std::string& error) override {
        const bool ok = pipe.write(data, size, timeoutMs, error);
        log("tx " + std::to_string(size) + "B " + hexHead(data, size) + (ok ? " ok" : " failed " + error));
        return ok;
    }
    int read(uint8_t* data, size_t capacity, int timeoutMs, std::string& error) override {
        const int n = pipe.read(data, capacity, timeoutMs, error);
        log("rx " + std::to_string(n) + "/" + std::to_string(capacity) + "B " + (n > 0 ? hexHead(data, (size_t)n) : error));
        return n;
    }
    dream::Pipe& pipe;
    const DreamHost::Log& log;
};
/** Reads and checks the header; the same check runs again right before writing. */
bool readBank(const File& file, dream::Bank& bank, dream::Failure& failure) {
    FileInputStream in(file);
    uint8_t head[dream::kBankHeaderBytes] = {};
    if (!in.openedOk()) { failure = { "read_failed", file.getFileName().toStdString() }; return false; }
    const int got = in.read(head, (int)sizeof(head));
    return dream::parseBank(head, got > 0 ? (size_t)got : 0, (uint64_t)file.getSize(), bank, failure);
}
}

DreamHost::DreamHost(Log l) : log(std::move(l)) {}
DreamHost::~DreamHost() { shutdown(); }
bool DreamHost::busy() { return writing; }

void DreamHost::shutdown() {
    chooser.reset();
    // Quitting is refused while writing, so this only waits for a probe or a header read.
    pool.removeAllJobs(false, 600000);
}

void DreamHost::choose(Done done) {
    if (writing) { done(errorObject({ "busy", {} })); return; }
    chooser = std::make_unique<FileChooser>("Dream sound bank (.bin)", File::getSpecialLocation(File::userDocumentsDirectory), "*.bin");
    chooser->launchAsync(FileBrowserComponent::openMode | FileBrowserComponent::canSelectFiles, [this, done](const FileChooser& fc) {
        const File file = fc.getResult();
        if (file == File()) { done(var()); return; }
        pool.addJob([this, file, done] {
            dream::Bank read;
            dream::Failure failure;
            const bool ok = readBank(file, read, failure);
            {
                const std::lock_guard<std::mutex> guard { lock };
                hasBank = ok;
                if (ok) { chosen = file; bank = read; }
            }
            log("file " + file.getFileName().toStdString() + (ok ? " start=" + std::to_string(read.startWord) + " end=" + std::to_string(read.endWord) : " rejected " + failure.code + " " + failure.detail));
            if (!ok) { done(errorObject(failure)); return; }
            auto* o = new DynamicObject();
            o->setProperty("name", file.getFileName());
            o->setProperty("size", (double)read.bytes);
            o->setProperty("startWord", (double)read.startWord);
            o->setProperty("endWord", (double)read.endWord);
            done(var(o));
        });
    });
}

void DreamHost::probe(Done done) {
    if (writing) { done(errorObject({ "busy", {} })); return; }
    pool.addJob([this, done] {
        dream::Failure failure;
        dream::Device device;
        auto pipe = dream::openUsb(failure);
        bool ok = pipe != nullptr;
        if (ok) {
            log("probe open " + pipe->describe());
            TracePipe traced { *pipe, log };
            ok = dream::queryDevice(traced, device, failure);
        }
        if (!ok) {
            log("probe failed " + failure.code + " " + failure.detail);
            done(errorObject(failure));
            return;
        }
        Array<var> ranges;
        std::string text = "probe fragment=" + std::to_string(device.fragmentBytes);
        for (const auto& r : device.ranges) {
            auto* o = new DynamicObject();
            o->setProperty("name", String(r.name));
            o->setProperty("start", (double)r.start);
            o->setProperty("end", (double)r.end);
            ranges.add(var(o));
            text += " [" + r.name + " " + std::to_string(r.start) + "-" + std::to_string(r.end) + "]";
        }
        log(text);
        auto* o = new DynamicObject();
        o->setProperty("ranges", var(ranges));
        done(var(o));
    });
}

void DreamHost::start(Done done) {
    File file;
    dream::Bank expected;
    {
        const std::lock_guard<std::mutex> guard { lock };
        if (writing) { done(errorObject({ "busy", {} })); return; }
        if (!hasBank) { done(errorObject({ "no_file", {} })); return; }
        file = chosen;
        expected = bank;
        state = "running";
        code = {};
        detail = {};
        wrote = false;
        sent = 0;
        total = (int64)bank.bytes;
        writing = true;
    }
    pool.addJob([this, file, expected] { write(file, expected); });
    done(var(true));
}

void DreamHost::write(File file, dream::Bank expected) {
    dream::Failure failure;
    bool touched = false, ok = false;
    {
        dream::KeepAwake awake;
        dream::Bank now;
        FileInputStream in(file);
        if (!readBank(file, now, failure)) {}
        else if (now.startWord != expected.startWord || now.endWord != expected.endWord) failure = { "file_changed", {} };
        else if (!in.openedOk()) failure = { "read_failed", {} };
        else if (auto pipe = dream::openUsb(failure)) {
            dream::Device device;
            log("write open " + pipe->describe());
            TracePipe traced { *pipe, log };
            if (dream::queryDevice(traced, device, failure)) {
                log("write start " + file.getFileName().toStdString() + " bytes=" + std::to_string(expected.bytes));
                int tenth = 0;
                ok = dream::program(*pipe, device, expected,
                    [&](uint8_t* dest, size_t size) { return in.read(dest, (int)size) == (int)size; },
                    [&](uint64_t done, uint64_t all) {
                        { const std::lock_guard<std::mutex> guard { lock }; sent = (int64)done; wrote = true; }
                        if ((int)(done * 10 / all) > tenth) { tenth = (int)(done * 10 / all); log("written " + std::to_string(done) + "/" + std::to_string(all)); }
                    },
                    touched, failure);
            }
        }
    }
    log(ok ? std::string("write finished") : "write failed " + failure.code + " " + failure.detail);
    const std::lock_guard<std::mutex> guard { lock };
    wrote = touched;
    state = ok ? "done" : "failed";
    code = ok ? String() : String(failure.code);
    detail = ok ? String() : String(failure.detail);
    writing = false;
}

var DreamHost::status() {
    const std::lock_guard<std::mutex> guard { lock };
    auto* o = new DynamicObject();
    o->setProperty("state", state);
    o->setProperty("sent", (double)sent);
    o->setProperty("total", (double)total);
    o->setProperty("wrote", wrote);
    o->setProperty("code", code);
    o->setProperty("detail", detail);
    return var(o);
}
