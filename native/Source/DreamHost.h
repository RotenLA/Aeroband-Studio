// Desktop side of the Dream sound bank update: the file never enters the page, and writing runs on its own thread
// so serial and MIDI stay responsive. The page polls status().
#pragma once
#include <juce_gui_basics/juce_gui_basics.h>
#include "DreamRpc.h"
#include <functional>
#include <memory>
#include <mutex>

class DreamHost {
public:
    using Done = std::function<void(const juce::var&)>;
    using Log = std::function<void(const std::string&)>;
    explicit DreamHost(Log log);
    ~DreamHost();
    /** Message thread. Opens the file dialog; answers null when cancelled, otherwise the checked bank or { error }. */
    void choose(Done done);
    /** Read only: looks for the instrument and asks for its programmable areas. */
    void probe(Done done);
    /** Writes the chosen bank; answers at once, progress is read with status(). */
    void start(Done done);
    juce::var status();
    /** Waits for running work; no callbacks are delivered afterwards. */
    void shutdown();
    /** True while the flash is being written; the app refuses to quit. */
    static bool busy();
private:
    void write(juce::File file, ab::dream::Bank bank);
    Log log;
    juce::ThreadPool pool { 1 };
    std::unique_ptr<juce::FileChooser> chooser;
    std::mutex lock;                    // guards everything below
    juce::File chosen;
    ab::dream::Bank bank;
    bool hasBank = false;
    juce::String state { "idle" }, code, detail;
    bool wrote = false;
    juce::int64 sent = 0, total = 0;
};
