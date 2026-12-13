// Isolated Windows/Spout proof of concept. No audio capture or playback here.
#include "SpoutDX.h"
#include <windows.h>
#include <dwmapi.h>
#include <io.h>
#include <fcntl.h>
#include <iostream>
#include <vector>
#include <thread>
#include <atomic>
#include <cstdint>
#include <cstdlib>
struct WindowAction { DWORD pid; char action; };
BOOL CALLBACK controlWindow(HWND window, LPARAM data) {
  auto action = reinterpret_cast<WindowAction*>(data);
  DWORD pid = 0; GetWindowThreadProcessId(window, &pid);
  if (pid == action->pid && GetWindow(window, GW_OWNER) == nullptr) {
    if (action->action == 'H') {
      BOOL cloak=TRUE;
      auto style=GetWindowLongPtr(window,GWL_EXSTYLE);
      SetWindowLongPtr(window,GWL_EXSTYLE,(style|WS_EX_TOOLWINDOW)&~WS_EX_APPWINDOW);
      const HRESULT result=DwmSetWindowAttribute(window,DWMWA_CLOAK,&cloak,sizeof(cloak));
      if (FAILED(result)) std::cerr << "Could not cloak backend window: " << std::hex << result << std::endl;
    }
    if (action->action == 'S') { BOOL cloak=FALSE;DwmSetWindowAttribute(window,DWMWA_CLOAK,&cloak,sizeof(cloak));ShowWindow(window,SW_SHOWNOACTIVATE); }
    if (action->action == 'C') PostMessage(window, WM_CLOSE, 0, 0);
    if (action->action == 'P') PostMessage(window, WM_APP+10, 2008, 0);
    if (action->action == 'O') PostMessage(window, WM_APP+10, 2006, 0);
    if (action->action == 'N') { PostMessage(window, WM_KEYDOWN, VK_SPACE, 1); PostMessage(window, WM_KEYUP, VK_SPACE, 0xc0000001); }
  }
  return TRUE;
}
#include "engine_guard.h"
int main(int argc, char** argv) {
  if (argc > 1 && std::string(argv[1]) == "--engine-busy") return engineBusy();
  if (argc > 1 && std::string(argv[1]) == "--launch-engine") return engineGuard();
  if (argc > 1 && std::string(argv[1]) == "--guard-fixture") return guardFixture();
  if (argc > 1 && std::string(argv[1]) == "--guard-fixture-hung") return guardFixture(true);
  spoututils::SetSpoutLogLevel(spoututils::SPOUT_LOG_NONE);
  _setmode(_fileno(stdout), _O_BINARY);
  spoutDX receiver;
  if (!receiver.OpenDirectX11()) { std::cerr << "Could not initialize DirectX 11 receiver"; return 2; }
  if (argc > 1 && std::string(argv[1]) == "--test-sender") {
    receiver.SetSenderName("MMSpoutTest");
    std::atomic<bool> running(true);
    std::thread input([&] { std::string line; while (std::getline(std::cin, line) && line != "Q") {} running = false; });
    const int tw=argc>2?(std::max)(1,(std::min)(1280,atoi(argv[2]))):320;
    const int th=argc>3?(std::max)(1,(std::min)(720,atoi(argv[3]))):180;
    const int fps=argc>4?(std::max)(1,(std::min)(120,atoi(argv[4]))):30;
    timeBeginPeriod(1);
    std::vector<unsigned char> pixels(static_cast<size_t>(tw)*th*4); unsigned int frame = 0;
    while (running) {
      for (int y=0;y<th;y++) for(int x=0;x<tw;x++) {
        const int p=(y*tw+x)*4; pixels[p]=(x+frame*3)%256; pixels[p+1]=(y+frame)%256; pixels[p+2]=80; pixels[p+3]=255;
      }
      receiver.SendImage(pixels.data(),tw,th); frame++; Sleep((std::max)(1,1000/fps));
    }
    input.join(); timeEndPeriod(1); receiver.ReleaseSender(); return 0;
  }
  receiver.SetReceiverName(argc > 1 ? argv[1] : "BeatDrop");
  DWORD pid = argc > 2 ? static_cast<DWORD>(strtoul(argv[2],nullptr,10)) : 0;
  std::string line;
  std::vector<unsigned char> pixels;
  while (std::getline(std::cin,line)) {
    if (line == "Q") break;
    if (pid && (line == "H" || line == "S" || line == "C" || line == "N" || line == "P" || line == "O")) {
      WindowAction action{pid,line[0]}; EnumWindows(controlWindow,reinterpret_cast<LPARAM>(&action)); continue;
    }
    if (line != "F") continue;
    uint32_t packet[5] = {0x46564d4d,0,0,0,0};
    static unsigned int w=0,h=0;
    static bool swapResampled=false;
    bool received=receiver.ReceiveImage(pixels.empty()?nullptr:pixels.data(),w,h,false,false);
    if (receiver.IsUpdated()) {
      const auto sw=receiver.GetSenderWidth(), sh=receiver.GetSenderHeight();
      const auto format=receiver.GetSenderFormat();
      const bool bgra=format==DXGI_FORMAT_B8G8R8A8_UNORM || format==DXGI_FORMAT_B8G8R8A8_UNORM_SRGB || format==21;
      receiver.SetSwap(bgra);
      if (sw && sh && sw<=8192 && sh<=8192) {
        const double scale=(std::min)(1.0,(std::min)(1280.0/sw,720.0/sh));
        w=static_cast<unsigned int>(sw*scale);h=static_cast<unsigned int>(sh*scale);
        swapResampled=bgra && (w!=sw || h!=sh);
        pixels.assign(static_cast<size_t>(w)*h*4,0);
      } else { w=h=0;pixels.clear(); }
      received=false;
    }
    if (received && w && h && !pixels.empty()) { if(swapResampled && receiver.IsFrameNew())for(size_t p=0;p<pixels.size();p+=4)std::swap(pixels[p],pixels[p+2]); packet[1]=w;packet[2]=h;packet[3]=static_cast<uint32_t>(pixels.size()); }
    packet[4]=static_cast<uint32_t>(receiver.GetSenderFrame());
    std::cout.write(reinterpret_cast<char*>(packet),sizeof(packet));
    if (packet[3]) std::cout.write(reinterpret_cast<char*>(pixels.data()),packet[3]);
    std::cout.flush(); if (!std::cout.good()) break;
  }
  receiver.ReleaseReceiver(); receiver.CloseDirectX11(); return 0;
}
