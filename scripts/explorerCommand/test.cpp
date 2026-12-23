#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <shobjidl.h>
#include <shlobj.h>
#include <shellapi.h>
#include <string>
#include <vector>
#include <stdexcept>
#include <iostream>
#include "arguments.h"
#ifdef MM_STORE_BUILD
#define MM_FILE_CLASS 0xb4edc5a8
#define MM_FOLDER_CLASS 0xb4edc5a9
static const wchar_t* expectedPlayTitle = L"Play with Music Molecule";
static const wchar_t* expectedAppendTitle = L"Add to Music Molecule playlist";
#else
#define MM_FILE_CLASS 0xa4edc5a8
#define MM_FOLDER_CLASS 0xa4edc5a9
static const wchar_t* expectedPlayTitle = L"Play with Music Molecule MSIX Test";
static const wchar_t* expectedAppendTitle = L"Add to Music Molecule MSIX Test playlist";
#endif
const CLSID CommandId = {MM_FILE_CLASS,0x2598,0x486a,{0x9d,0x71,0x40,0x1b,0x2e,0xa7,0x88,0x33}};
const CLSID AppendId = {MM_FILE_CLASS,0x2598,0x486a,{0x9d,0x71,0x40,0x1b,0x2e,0xa7,0x88,0x34}};
const CLSID FolderPlayId = {MM_FOLDER_CLASS,0x2598,0x486a,{0x9d,0x71,0x40,0x1b,0x2e,0xa7,0x88,0x33}};
const CLSID FolderAppendId = {MM_FOLDER_CLASS,0x2598,0x486a,{0x9d,0x71,0x40,0x1b,0x2e,0xa7,0x88,0x34}};
void check(bool value, const char* message) { if (!value) throw std::runtime_error(message); }
IShellItemArray* items(const std::vector<std::wstring>& paths) {
  std::vector<PCIDLIST_ABSOLUTE> ids;
  for (const auto& path : paths) {
    PIDLIST_ABSOLUTE id = nullptr;
    check(SUCCEEDED(SHParseDisplayName(path.c_str(), nullptr, &id, 0, nullptr)), "Parse test selection");
    ids.push_back(id);
  }
  IShellItemArray* result = nullptr;
  const HRESULT hr = SHCreateShellItemArrayFromIDLists(static_cast<UINT>(ids.size()), ids.data(), &result);
  for (auto id : ids) CoTaskMemFree(const_cast<PIDLIST_ABSOLUTE>(id));
  check(SUCCEEDED(hr), "Create test selection");
  return result;
}
HRESULT menuState(IExplorerCommand* command, IShellItemArray* selected, EXPCMDSTATE* state) {
  const auto hr = command->GetState(selected, FALSE, state);
  if (FAILED(hr)) return hr;
  return command->GetState(selected, TRUE, state);
}
int wmain(int argc, wchar_t** argv) {
  if (argc != 3 && argc != 4) return 2;
  CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
  try {
    for (const auto& file : std::vector<std::wstring>{L"C:\\",L"\\\\server\\share\\",L"C:\\Music\\Folder & spaces",L"C:\\Music\\Album.with.dots"}) {
      int count = 0;
      const std::wstring command = L"mm.exe " + quoteExplorerPath(file) + L" " + quoteExplorerPath(L"C:\\Next folder");
      auto args = CommandLineToArgvW(command.c_str(), &count);
      check(args && count == 3 && file == args[1] && std::wstring(args[2]) == L"C:\\Next folder", "Folder argument quoting");
      LocalFree(args);
    }
    if (argc == 4 && (std::wstring(argv[3]) == L"--menu" || std::wstring(argv[3]) == L"--folder-menu" || std::wstring(argv[3]) == L"--single-folder-menu")) {
      const std::wstring root = argv[2];
      const bool folders = std::wstring(argv[3]).find(L"folder-menu") != std::wstring::npos;
      PIDLIST_ABSOLUTE first = nullptr, second = nullptr;
      check(SUCCEEDED(SHParseDisplayName((root + (folders ? L"\\Folder album A" : L"\\01 Explorer cold launch.wav")).c_str(), nullptr, &first, 0, nullptr)), "Menu selection");
      check(SUCCEEDED(SHParseDisplayName((root + (folders ? L"\\Folder album B" : L"\\02 Explorer warm launch.wav")).c_str(), nullptr, &second, 0, nullptr)), "Menu selection");
      IShellFolder* parent = nullptr; PCUITEMID_CHILD child = nullptr;
      check(SUCCEEDED(SHBindToParent(first, IID_PPV_ARGS(&parent), &child)), "Bind menu parent");
      PCUITEMID_CHILD children[] = {child, ILFindLastID(second)};
      IContextMenu* context = nullptr;
      check(SUCCEEDED(parent->GetUIObjectOf(nullptr, std::wstring(argv[3]) == L"--single-folder-menu" ? 1 : 2, children, IID_IContextMenu, nullptr, reinterpret_cast<void**>(&context))), "Get selection context menu");
      HMENU menu = CreatePopupMenu();
      check(SUCCEEDED(context->QueryContextMenu(menu, 0, 1, 0x7fff, CMF_NORMAL)), "Build selection context menu");
      int found = 0;
      for (int i=0; i<GetMenuItemCount(menu); ++i) {
        wchar_t label[1024] = {};
        GetMenuStringW(menu, i, label, ARRAYSIZE(label), MF_BYPOSITION);
        const std::wstring text = label;
        if (folders || text.find(L"Molecule") != std::wstring::npos || text.find(L"VLC") != std::wstring::npos || text == L"&Play") std::wcout << text << L" [" << ((GetMenuState(menu, i, MF_BYPOSITION) & (MF_DISABLED | MF_GRAYED)) ? L"disabled" : L"enabled") << L"]\n";
        if (text.find(L"Molecule") != std::wstring::npos) ++found;
      }
      std::cout << "Music Molecule selection menu items: " << found << '\n';
      DestroyMenu(menu); context->Release(); parent->Release(); CoTaskMemFree(first); CoTaskMemFree(second);
      CoUninitialize(); return 0;
    }
    if (argc == 4 && (std::wstring(argv[3]) == L"--registered" || std::wstring(argv[3]) == L"--registered-append" || std::wstring(argv[3]) == L"--registered-folder" || std::wstring(argv[3]) == L"--registered-folder-append" || std::wstring(argv[3]) == L"--registered-folder-state")) {
      IExplorerCommand* command = nullptr;
      const bool folderMode = std::wstring(argv[3]).find(L"folder") != std::wstring::npos;
      const bool appendMode = std::wstring(argv[3]).find(L"append") != std::wstring::npos;
      HRESULT hr = CoCreateInstance(folderMode ? (appendMode ? FolderAppendId : FolderPlayId) : (appendMode ? AppendId : CommandId), nullptr, CLSCTX_LOCAL_SERVER, IID_PPV_ARGS(&command));
      if (FAILED(hr)) { std::cerr << "Registered COM activation: 0x" << std::hex << hr << '\n'; return 1; }
      const bool folders = std::wstring(argv[3]).find(L"folder") != std::wstring::npos;
      auto selected = items({std::wstring(argv[2]) + (folders ? L"\\Folder album A" : L"\\01 Explorer cold launch.wav"), std::wstring(argv[2]) + (folders ? L"\\Folder album B" : L"\\02 Explorer warm launch.wav")});
      if (std::wstring(argv[3]) == L"--registered-folder-state") {
        EXPCMDSTATE state = ECS_DISABLED;
        hr = command->GetState(selected, FALSE, &state);
        std::cout << "Registered folder fast GetState hr=" << std::hex << hr << " state=" << state << '\n';
        check(hr == S_OK && state == ECS_ENABLED, "Installed audio-folder command must be enabled on Explorer's fast query");
        hr = command->GetState(selected, TRUE, &state);
        std::cout << "Registered folder GetState hr=" << std::hex << hr << " state=" << state << '\n';
        selected->Release(); command->Release(); CoUninitialize(); return FAILED(hr) || state != ECS_ENABLED ? 1 : 0;
      }
      hr = command->Invoke(selected, nullptr);
      selected->Release(); command->Release();
      if (FAILED(hr)) { std::cerr << "Registered Play invocation: 0x" << std::hex << hr << '\n'; return 1; }
      std::cout << "PASS registered packaged Explorer command delivered two silent test tracks to MM\n";
      CoUninitialize(); return 0;
    }
    HMODULE module = LoadLibraryW(argv[1]); check(module != nullptr, "Load command DLL");
    auto get = reinterpret_cast<HRESULT(__stdcall*)(REFCLSID, REFIID, void**)>(GetProcAddress(module, "DllGetClassObject"));
    auto unload = reinterpret_cast<HRESULT(__stdcall*)()>(GetProcAddress(module, "DllCanUnloadNow"));
    check(get && unload && unload() == S_OK, "COM exports/unload");
    IClassFactory* factory = nullptr;
    check(SUCCEEDED(get(CommandId, IID_PPV_ARGS(&factory))), "Class factory");
    IExplorerCommand* command = nullptr;
    check(SUCCEEDED(factory->CreateInstance(nullptr, IID_PPV_ARGS(&command))), "Create command");
    factory->Release(); check(unload() == S_FALSE, "Live command must prevent unload");
    PWSTR title = nullptr; check(SUCCEEDED(command->GetTitle(nullptr, &title)), "Title");
    check(std::wstring(title) == expectedPlayTitle, "Distinct test title"); CoTaskMemFree(title);
    const std::wstring root = argv[2];
    for (const auto& scenario : std::vector<std::pair<std::vector<std::wstring>, EXPCMDSTATE>>{
      {{root + L"\\one.wav", root + L"\\two.FLAC"}, ECS_ENABLED},
      {{root + L"\\one.wav", root + L"\\set.m3u8"}, ECS_ENABLED},
      {{root + L"\\one.wav", root + L"\\notes.txt"}, ECS_HIDDEN},
      {{root + L"\\folder.mp3"}, ECS_ENABLED},
      {{root + L"\\video-only"}, ECS_HIDDEN},
      {{root + L"\\empty-folder"}, ECS_HIDDEN},
      {{root + L"\\playlist-only"}, ECS_HIDDEN},
      {{root + L"\\nested-audio"}, ECS_ENABLED},
      {{root + L"\\nested-video"}, ECS_HIDDEN},
      {{root + L"\\mixed-folder"}, ECS_ENABLED},
      {{root + L"\\video-only", root + L"\\one.wav"}, ECS_ENABLED},
      {{root + L"\\video-only", root + L"\\empty-folder"}, ECS_HIDDEN}}) {
      auto selected = items(scenario.first); EXPCMDSTATE state = ECS_DISABLED;
      check(SUCCEEDED(menuState(command, selected, &state)) && state == scenario.second, "Selection filter");
      selected->Release();
    }
    EXPCMDSTATE state; check(SUCCEEDED(command->GetState(nullptr, FALSE, &state)) && state == ECS_ENABLED, "Initial menu probe enabled");
    check(command->Invoke(nullptr, nullptr) == E_INVALIDARG, "Reject invalid invoke");
    auto selected = items({root + L"\\one.wav"});
    check(FAILED(command->Invoke(selected, nullptr)), "Unpackaged test cannot activate a user's app"); selected->Release();
    command->Release();
    check(SUCCEEDED(get(AppendId, IID_PPV_ARGS(&factory))), "Append factory");
    check(SUCCEEDED(factory->CreateInstance(nullptr, IID_PPV_ARGS(&command))), "Create append command");
    factory->Release();
    check(SUCCEEDED(command->GetTitle(nullptr, &title)), "Append title");
    check(std::wstring(title) == expectedAppendTitle, "Append label"); CoTaskMemFree(title);
    GUID canonical; command->GetCanonicalName(&canonical); check(canonical == AppendId, "Distinct command identity");
    command->Release();
    for (const auto& id : {FolderPlayId, FolderAppendId}) {
      check(SUCCEEDED(get(id, IID_PPV_ARGS(&factory))), "Folder factory");
      check(SUCCEEDED(factory->CreateInstance(nullptr, IID_PPV_ARGS(&command))), "Folder command"); factory->Release();
      command->GetCanonicalName(&canonical); check(canonical == id, "Distinct folder identity");
      auto folder = items({root + L"\\folder.mp3"}); EXPCMDSTATE state;
      check(command->GetState(folder, FALSE, &state) == S_OK && state == ECS_ENABLED, "Audio folder is immediately usable without a deferred shell state");
      check(SUCCEEDED(command->GetState(folder, TRUE, &state)) && state == ECS_ENABLED, "Music folder state");
      check(command->GetState(folder, FALSE, &state) == S_OK && state == ECS_ENABLED, "Completed music folder stays enabled on Explorer fast recheck");
      auto video = items({root + L"\\video-only"});
      check(SUCCEEDED(menuState(command, video, &state)) && state == ECS_HIDDEN, "Hide both commands for video-only folders");
      check(command->GetState(video, FALSE, &state) == S_OK && state == ECS_HIDDEN, "Completed video folder stays hidden on Explorer fast recheck");
      video->Release();
      folder->Release(); command->Release();
    }
    check(unload() == S_OK, "COM cleanup"); FreeLibrary(module);
    std::cout << "PASS native Explorer COM activation, mixed audio/playlist selections, unsupported files, folders and resource cleanup\n";
  } catch (const std::exception& error) { std::cerr << error.what() << '\n'; CoUninitialize(); return 1; }
  CoUninitialize(); return 0;
}
