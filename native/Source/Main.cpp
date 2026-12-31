#include <juce_gui_extra/juce_gui_extra.h>
#include <juce_audio_devices/juce_audio_devices.h>
#include "BinaryData.h"
#include "SerialPort.h"
#include "DiagLog.h"
#include "DreamHost.h"
#include <atomic>
#include <cstring>
#include <memory>
#include <mutex>
#include <thread>
using namespace juce;
// Created before the window and destroyed after it; every thread that logs is joined while it is alive.
static std::unique_ptr<ab::DiagLog> diagLog;
// Set by the page while a firmware upgrade runs; the app refuses to quit until it is cleared.
static std::atomic<bool> firmwareBusy { false };
static void diag(const char* tag,const String& text) { if(diagLog) diagLog->write(tag,text.toStdString()); }
static void diag(const char* tag,const std::string& text) { if(diagLog) diagLog->write(tag,text); }
static void diag(const char* tag,const char* text) { if(diagLog) diagLog->write(tag,std::string(text)); }
static File diagDirectory() {
   #if JUCE_MAC
    return File::getSpecialLocation(File::userHomeDirectory).getChildFile("Library/Logs/AerobandStudio");
   #else
    return File::getSpecialLocation(File::userApplicationDataDirectory).getChildFile("AerobandStudio/logs");
   #endif
}
static var errorResult(const std::string& text) { auto* o=new DynamicObject();o->setProperty("__error",String::fromUTF8(text.c_str()));return var(o); }
class Console : public Component, private MidiInputCallback {
    ThreadPool pool {1};
    // The page is throttled by the system whenever it likes, so the port is drained by a native thread and bytes are pushed to it.
    std::mutex serialLock;
    std::shared_ptr<ab::SerialPort> serial;      // guarded by serialLock
    std::thread serialReader;
    std::atomic<bool> serialRun { false };
    Component::SafePointer<Console> self { this }; // made on the message thread; worker threads only copy it
    ScopedLowPowerModeDisabler keepAwake;          // macOS App Nap would stall MIDI and timers behind other windows
    DreamHost dreamHost { [](const std::string& line) { diag("DREAM",line); } };
    std::shared_ptr<ab::SerialPort> currentSerial() { const std::lock_guard<std::mutex> lock { serialLock }; return serial; }
    void emit(const char* name,const var& data) {
        MessageManager::callAsync([safe=self,id=Identifier(name),data]{ if(safe&&safe->web) safe->web->emitEventIfBrowserIsVisible(id,data); });
    }
    /** Pool thread or destructor only. */
    void stopSerial() {
        serialRun=false;
        if(serialReader.joinable()) serialReader.join();
        const std::lock_guard<std::mutex> lock { serialLock }; serial.reset();
    }
    void startSerial(std::shared_ptr<ab::SerialPort> port,int session) {
        serialRun=true;
        serialReader=std::thread([this,port,session]{
            // Windows serialises I/O on one handle, so a short wait keeps writes prompt; POSIX polls without blocking writers.
           #if JUCE_WINDOWS
            const int wait=5;
           #else
            const int wait=50;
           #endif
            uint8_t bytes[4096];
            while(serialRun) {
                const int count=port->read(bytes,sizeof(bytes),wait);
                if(count==0) continue;
                DynamicObject::Ptr o=new DynamicObject();o->setProperty("id",session);
                if(count<0) {
                    // serialRun false here means the app closed the port itself; the device did not drop.
                    if(serialRun) { diag("SERIAL","lost session="+std::to_string(session)+" "+port->readError);o->setProperty("reason",String::fromUTF8(port->readError.c_str()));emit("serialClosed",var(o.get())); }
                    break;
                }
                diag("RX",ab::DiagLog::hex(bytes,(size_t)count));
                Array<var> data;data.ensureStorageAllocated(count);for(int i=0;i<count;++i)data.add((int)bytes[i]);
                o->setProperty("bytes",var(data));emit("serialData",var(o.get()));
            }
        });
    }
    std::unique_ptr<WebBrowserComponent> web;
    std::unique_ptr<MidiInput> midiIn;
    std::unique_ptr<MidiOutput> midiOut;
    // Native MIDI (CoreMIDI / WinMM): no WebView permission prompt and works in WKWebView, which has no Web MIDI.
    void handleIncomingMidiMessage(MidiInput*,const MidiMessage& m) override {
        if(m.isSysEx()||m.isActiveSense()||m.isMidiClock()) return;
        Array<var> bytes;for(int i=0;i<m.getRawDataSize();++i)bytes.add((int)m.getRawData()[i]);
        diag("MIDI-IN",ab::DiagLog::hex(m.getRawData(),(size_t)m.getRawDataSize()));
        emit("midiIn",var(bytes));
    }
    using Args=const Array<var>&;
    using Done=WebBrowserComponent::NativeFunctionCompletion;
    void job(std::function<var()> action,Done done) {
        pool.addJob([action=std::move(action),done=std::move(done)]() mutable { done(action()); });
    }
public:
    Console() {
        using O=WebBrowserComponent::Options;
        auto options=O{}.withNativeIntegrationEnabled().withKeepPageLoadedWhenBrowserIsHidden()
          .withUserScript(R"JS(
            document.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) e.preventDefault(); }, {passive:false,capture:true});
            document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && ['+','=','-','_','0'].includes(e.key)) e.preventDefault(); }, true);
            document.addEventListener('gesturestart', e => e.preventDefault(), {passive:false});
            document.addEventListener('gesturechange', e => e.preventDefault(), {passive:false});
          )JS")
          .withResourceProvider([](const String& url)->std::optional<WebBrowserComponent::Resource> {
            auto path=url.upToFirstOccurrenceOf("?",false,false);
            auto name=path=="/" ? String("index.html") : path.fromLastOccurrenceOf("/",false,false);
            for(int i=0;i<BinaryData::namedResourceListSize;++i) {
              auto key=BinaryData::namedResourceList[i];
              if(name!=BinaryData::getNamedResourceOriginalFilename(key)) continue;
              int size=0;auto* data=BinaryData::getNamedResource(key,size);
              std::vector<std::byte> bytes((size_t) size);std::memcpy(bytes.data(),data,(size_t)size);
              auto ext=name.fromLastOccurrenceOf(".",false,false);
              String mime=ext=="html"?"text/html":ext=="js"?"text/javascript":ext=="css"?"text/css":ext=="svg"?"image/svg+xml":ext=="woff2"?"font/woff2":ext=="wav"?"audio/wav":ext=="webp"?"image/webp":"application/octet-stream";
              return WebBrowserComponent::Resource{std::move(bytes),mime};
            }
            return std::nullopt;
          })
          .withNativeFunction("favoritesRead",[this](Args,Done done){job([]{
              auto file=File::getSpecialLocation(File::userApplicationDataDirectory).getChildFile("Aeroband Studio/favorites.json");
              return file.existsAsFile()?JSON::parse(file):var(Array<var>{});
          },std::move(done));})
          .withNativeFunction("favoritesWrite",[this](Args args,Done done){
              if(args.size()!=1 || !args[0].isArray() || args[0].getArray()->size()>400){done(errorResult("Invalid favorites"));return;}
              const auto json=JSON::toString(args[0]);
              job([json]{auto file=File::getSpecialLocation(File::userApplicationDataDirectory).getChildFile("Aeroband Studio/favorites.json");
                  if(file.getParentDirectory().createDirectory().failed() || !file.replaceWithText(json))return errorResult("Could not save favorites");return var(true);
              },std::move(done));
          })
          .withNativeFunction("discsRead",[this](Args,Done done){job([]{
              auto file=File::getSpecialLocation(File::userApplicationDataDirectory).getChildFile("Aeroband Studio/discs.json");
              return file.existsAsFile()?JSON::parse(file):var(Array<var>{});
          },std::move(done));})
          .withNativeFunction("discsWrite",[this](Args args,Done done){
              if(args.size()!=1 || !args[0].isArray() || args[0].getArray()->size()>400){done(errorResult("Invalid discs"));return;}
              const auto json=JSON::toString(args[0]);
              if(json.getNumBytesAsUTF8()>20*1024*1024){done(errorResult("Disc library exceeds 20 MB"));return;}
              job([json]{auto file=File::getSpecialLocation(File::userApplicationDataDirectory).getChildFile("Aeroband Studio/discs.json");
                  if(file.getParentDirectory().createDirectory().failed() || !file.replaceWithText(json))return errorResult("Could not save discs");return var(true);
              },std::move(done));
          })
          .withNativeFunction("serialList",[this](Args,Done done){job([]{
              Array<var> rows;
              for(const auto& p:ab::SerialPort::list()) {auto* o=new DynamicObject();o->setProperty("path",String::fromUTF8(p.path.c_str()));o->setProperty("name",String::fromUTF8(p.name.c_str()));rows.add(var(o));}
              return var(rows);
          },std::move(done));})
          .withNativeFunction("serialOpen",[this](Args args,Done done){
              if(args.size()!=3) {done(errorResult("打开参数错误"));return;}
              auto path=args[0].toString().toStdString();int baud=(int)args[1];int session=(int)args[2];
              job([this,path,baud,session]{
                  stopSerial();std::string error;
                  const std::string what=path+" baud="+std::to_string(baud)+" session="+std::to_string(session);
                  std::shared_ptr<ab::SerialPort> port=ab::SerialPort::open(path,error,baud);
                  if(!port) { diag("SERIAL","open failed "+what+" "+error);return errorResult(error); }
                  diag("SERIAL","open "+what);
                  { const std::lock_guard<std::mutex> lock { serialLock }; serial=port; }
                  startSerial(port,session);return var(true);
              },std::move(done));
          })
          .withNativeFunction("serialWrite",[this](Args args,Done done){
              std::vector<uint8_t> bytes;
              if(args.size()!=1 || !args[0].isArray()) {done(errorResult("写参数错误"));return;}
              for(const auto& v:*args[0].getArray()) {int b=(int)v;if(b<0 || b>255){done(errorResult("uint8越界"));return;}bytes.push_back((uint8_t)b);}
              job([this,bytes]{
                  auto port=currentSerial();
                  if(!port) { diag("SERIAL","write refused, port not open: "+ab::DiagLog::hex(bytes.data(),bytes.size()));return errorResult("串口未连接"); }
                  // Firmware data packets (OP 0x0F CMD 0x03) are logged by header only, or one upgrade would fill 40 MB of log.
                  const bool otaData=bytes.size()>16 && bytes[0]==0x5A && bytes[1]==0x5A && bytes[6]==0x0F && bytes[7]==0x03;
                  diag("TX",otaData ? ab::DiagLog::hex(bytes.data(),16)+" ... "+std::to_string(bytes.size())+" bytes" : ab::DiagLog::hex(bytes.data(),bytes.size()));
                  if(port->write(bytes.data(),bytes.size())) return var(true);
                  diag("SERIAL","write failed "+port->lastError);return errorResult(port->lastError);
              },std::move(done));
          })
          .withNativeFunction("midiList",[](Args,Done done){
              Array<var> rows;
              for(const auto& d:MidiInput::getAvailableDevices()) {auto* o=new DynamicObject();o->setProperty("id",d.identifier);o->setProperty("name",d.name);rows.add(var(o));}
              done(var(rows));
          })
          .withNativeFunction("midiOpen",[this](Args args,Done done){
              if(args.size()!=1) {done(errorResult("MIDI 参数错误"));return;}
              midiIn.reset();midiIn=MidiInput::openDevice(args[0].toString(),this);
              if(!midiIn) {diag("MIDI","in open failed "+args[0].toString());done(errorResult("无法打开 MIDI 输入口"));return;}
              diag("MIDI","in open "+midiIn->getName()+" ["+args[0].toString()+"]");
              midiIn->start();done(var(true));
          })
          .withNativeFunction("midiClose",[this](Args,Done done){if(midiIn)diag("MIDI","in close");midiIn.reset();done(var(true));})
          .withNativeFunction("midiOutList",[](Args,Done done){
              Array<var> rows;for(const auto& d:MidiOutput::getAvailableDevices()){auto* o=new DynamicObject();o->setProperty("id",d.identifier);o->setProperty("name",d.name);rows.add(var(o));}done(var(rows));
          })
          .withNativeFunction("midiOutOpen",[this](Args args,Done done){
              if(args.size()!=1){done(errorResult("MIDI OUT 参数错误"));return;}
              if(midiOut){midiOut->clearAllPendingMessages();for(int ch=1;ch<=16;++ch){midiOut->sendMessageNow(MidiMessage::controllerEvent(ch,64,0));midiOut->sendMessageNow(MidiMessage::allNotesOff(ch));}midiOut->stopBackgroundThread();}
              midiOut.reset();midiOut=MidiOutput::openDevice(args[0].toString());
              if(!midiOut){diag("MIDI","out open failed "+args[0].toString());done(errorResult("无法打开 MIDI 输出口"));return;}
              diag("MIDI","out open "+midiOut->getName()+" ["+args[0].toString()+"]");midiOut->startBackgroundThread();done(var(true));
          })
          .withNativeFunction("midiOutSend",[this](Args args,Done done){
              if(!midiOut){done(errorResult("MIDI OUT 未连接"));return;}
              if(args.size()!=2 || !args[0].isArray() || (args[0].getArray()->size()!=3 && args[0].getArray()->size()!=2)){done(errorResult("MIDI OUT 参数错误"));return;}
              auto& a=*args[0].getArray();const int count=a.size();int status=(int)a[0],note=(int)a[1],vel=count==3?(int)a[2]:0;
              const int kind=status & 0xF0;
              const bool noteMessage=(kind==0x90 || kind==0x80) && count==3;
              const bool control=kind==0xB0 && count==3 && (((note==123 || note==64) && vel==0) || (note==0 && vel==0) || (note==126 && vel==1) || note==11 || ((status & 15)==8 && (note==101 || note==100 || note==6 || note==38 || (note==127 && vel==0))));
              const bool program=kind==0xC0 && count==2 && (note==82 || ((status & 15)==8 && (note==83 || note==84)));
              const bool bend=kind==0xE0 && (status & 15)==8 && count==3;
              if(status<0x80 || status>0xEF || note<0 || note>127 || vel<0 || vel>127 || (!noteMessage && !control && !program && !bend)){done(errorResult("MIDI 输出消息无效"));return;}
              uint8 bytes[]{(uint8)status,(uint8)note,(uint8)vel};double delay=(double)args[1];
              if(delay<0 || delay>1000){done(errorResult("MIDI 时间越界"));return;}
              if(delay<=0){midiOut->sendMessageNow(MidiMessage(bytes,count));}else{MidiBuffer buffer;buffer.addEvent(bytes,count,0);midiOut->sendBlockOfMessages(buffer,Time::getMillisecondCounterHiRes()+delay,1000.0);}done(var(true));
          })
          .withNativeFunction("midiOutClose",[this](Args,Done done){if(midiOut){diag("MIDI","out close");midiOut->clearAllPendingMessages();for(int ch=1;ch<=16;++ch){midiOut->sendMessageNow(MidiMessage::controllerEvent(ch,64,0));midiOut->sendMessageNow(MidiMessage::allNotesOff(ch));}midiOut->stopBackgroundThread();midiOut.reset();}done(var(true));})
          .withNativeFunction("setBusy",[](Args args,Done done){
              firmwareBusy=args.size()==1 && (bool)args[0];diag("APP",firmwareBusy?"firmware upgrade started":"firmware upgrade ended");done(var(true));
          })
          .withNativeFunction("dreamChoose",[this](Args,Done done){dreamHost.choose(std::move(done));})
          .withNativeFunction("dreamProbe",[this](Args,Done done){dreamHost.probe(std::move(done));})
          .withNativeFunction("dreamStart",[this](Args,Done done){dreamHost.start(std::move(done));})
          .withNativeFunction("dreamStatus",[this](Args,Done done){done(dreamHost.status());})
          .withNativeFunction("diagLog",[](Args args,Done done){
              // Page-side events (errors, timeouts, decoded reports) join the same file so one timeline shows both sides.
              if(args.size()!=1 || !args[0].isString()) {done(errorResult("Invalid log line"));return;}
              diag("UI",args[0].toString().substring(0,4000));done(var(true));
          })
          .withNativeFunction("openLogFolder",[](Args args,Done done){
              // No arbitrary path or shell command: open the same directory as the diagnostic writer.
              if(!args.isEmpty()) {done(errorResult("Unexpected log folder arguments"));return;}
              const auto folder=diagDirectory();
              if(folder.createDirectory().failed()) {done(errorResult("Cannot create log directory"));return;}
              MessageManager::callAsync([folder,done=std::move(done)]() mutable {
                  if(!folder.startAsProcess()) {done(errorResult("Cannot open log directory"));return;}
                  done(var(true));
              });
          })
          .withNativeFunction("serialClose",[this](Args,Done done){job([this]{if(currentSerial())diag("SERIAL","close");stopSerial();return var(true);},std::move(done));});
#if JUCE_WINDOWS
        auto data=File::getSpecialLocation(File::userApplicationDataDirectory).getChildFile("Aeroband Studio/WebView2");data.createDirectory();
        options=options.withBackend(O::Backend::webview2).withWinWebView2Options(O::WinWebView2{}.withUserDataFolder(data));
#endif
        web=std::make_unique<WebBrowserComponent>(options);addAndMakeVisible(*web);
        web->goToURL(WebBrowserComponent::getResourceProviderRoot());setSize(1400,950);
    }
    ~Console() override {if(midiOut){midiOut->clearAllPendingMessages();for(int ch=1;ch<=16;++ch){midiOut->sendMessageNow(MidiMessage::controllerEvent(ch,64,0));midiOut->sendMessageNow(MidiMessage::allNotesOff(ch));}midiOut->stopBackgroundThread();midiOut.reset();}midiIn.reset();dreamHost.shutdown();pool.removeAllJobs(true,15000);stopSerial();web.reset();}
    void resized() override {if(web)web->setBounds(getLocalBounds());}
};
class Application : public JUCEApplication {
    class Window : public DocumentWindow {
    public: Window():DocumentWindow("Aeroband Studio",LookAndFeel::getDefaultLookAndFeel().findColour(ResizableWindow::backgroundColourId),allButtons) {
      setUsingNativeTitleBar(true);setContentOwned(new Console(),true);setResizable(true,true);
      if (auto* display=Desktop::getInstance().getDisplays().getPrimaryDisplay()) {
        const auto usable=display->userArea.reduced(24);
        centreWithSize(jmin(getWidth(),usable.getWidth()),jmin(getHeight(),usable.getHeight()));
      } else centreWithSize(getWidth(),getHeight());
      setVisible(true);
    }
    void closeButtonPressed() override {JUCEApplication::getInstance()->systemRequestedQuit();}
    };
    std::unique_ptr<Window> window;
public:
    const String getApplicationName() override {return "Aeroband Studio";}
    const String getApplicationVersion() override {return AB_VERSION;}
    void initialise(const String&) override {
        diagLog=std::make_unique<ab::DiagLog>(diagDirectory().getFullPathName().toStdString());
       #if defined(__aarch64__) || defined(_M_ARM64)
        const char* built="arm64";
       #else
        const char* built="x86_64";
       #endif
        diag("APP",String("==== Aeroband Studio " AB_VERSION " start ===="));
        diag("APP","os="+SystemStats::getOperatingSystemName()+" device="+SystemStats::getDeviceDescription()+" cpu="+SystemStats::getCpuModel()+" running-as="+built+" log="+diagDirectory().getFullPathName());
        window=std::make_unique<Window>();
    }
    void systemRequestedQuit() override {
        if(!firmwareBusy && !DreamHost::busy()) { quit(); return; }
        diag("APP","quit refused: update running");
        AlertWindow::showAsync(MessageBoxOptions::makeOptionsOk(MessageBoxIconType::WarningIcon,"Aeroband Studio",
            String::fromUTF8("升级进行中，请等待完成后再关闭。\nAn update is running. Please wait for it to finish.")),nullptr);
    }
    void shutdown() override {window.reset();diag("APP","quit");diagLog.reset();}
};
START_JUCE_APPLICATION(Application)
