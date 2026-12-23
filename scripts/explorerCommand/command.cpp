#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <appmodel.h>
#include <shobjidl.h>
#include <shlwapi.h>
#include <string>
#include <vector>
#include <new>
#include <mutex>
#include <memory>
#include <atomic>
#include "file-types.h"
#include "arguments.h"

#ifdef MM_STORE_BUILD
#define MM_FILE_CLASS 0xb4edc5a8
#define MM_FOLDER_CLASS 0xb4edc5a9
static const wchar_t* playTitle = L"Play with Music Molecule";
static const wchar_t* appendTitle = L"Add to Music Molecule playlist";
#else
#define MM_FILE_CLASS 0xa4edc5a8
#define MM_FOLDER_CLASS 0xa4edc5a9
static const wchar_t* playTitle = L"Play with Music Molecule MSIX Test";
static const wchar_t* appendTitle = L"Add to Music Molecule MSIX Test playlist";
#endif
// A packaged COM surrogate keeps this extension outside Explorer's process.
const CLSID CommandId = {MM_FILE_CLASS,0x2598,0x486a,{0x9d,0x71,0x40,0x1b,0x2e,0xa7,0x88,0x33}};
const CLSID AppendId = {MM_FILE_CLASS,0x2598,0x486a,{0x9d,0x71,0x40,0x1b,0x2e,0xa7,0x88,0x34}};
const CLSID FolderPlayId = {MM_FOLDER_CLASS,0x2598,0x486a,{0x9d,0x71,0x40,0x1b,0x2e,0xa7,0x88,0x33}};
const CLSID FolderAppendId = {MM_FOLDER_CLASS,0x2598,0x486a,{0x9d,0x71,0x40,0x1b,0x2e,0xa7,0x88,0x34}};
static LONG objects = 0, locks = 0;
static HMODULE moduleHandle;

static bool supported(PCWSTR path) {
  const auto ext = PathFindExtensionW(path);
  for (auto allowed : fileTypes) if (_wcsicmp(ext, allowed) == 0) return true;
  return false;
}
static HRESULT selection(IShellItemArray* items, std::vector<std::wstring>& files, bool* hasFolder = nullptr) {
  if (!items) return E_INVALIDARG;
  DWORD count = 0;
  HRESULT hr = items->GetCount(&count);
  if (FAILED(hr)) return hr;
  if (!count || count > 10000) return E_INVALIDARG;
  for (DWORD i = 0; i < count; ++i) {
    IShellItem* item = nullptr;
    hr = items->GetItemAt(i, &item);
    if (FAILED(hr)) return hr;
    SFGAOF attributes = 0;
    hr = item->GetAttributes(SFGAO_FOLDER | SFGAO_FILESYSTEM, &attributes);
    PWSTR name = nullptr;
    if (SUCCEEDED(hr) && (attributes & SFGAO_FILESYSTEM))
      hr = item->GetDisplayName(SIGDN_FILESYSPATH, &name);
    else hr = E_INVALIDARG;
    item->Release();
    if (FAILED(hr)) return hr;
    const bool folder = (attributes & SFGAO_FOLDER) != 0;
    const bool allowed = name && (folder || supported(name));
    if (folder && hasFolder) *hasFolder = true;
    if (allowed) files.emplace_back(name);
    CoTaskMemFree(name);
    if (!allowed) return E_INVALIDARG;
  }
  return S_OK;
}
// Content checks run only when Explorer permits background work. Keep the menu
// usable for large/offline roots: an inconclusive probe leaves activation available.
enum class FolderAudio { absent, present, unknown };
struct FolderProbeBudget {
  unsigned entries = 4096, directories = 128;
  ULONGLONG deadline = GetTickCount64() + 150;
};
static bool audioFile(PCWSTR path) {
  const auto ext = PathFindExtensionW(path);
  for (auto allowed : audioFileTypes) if (_wcsicmp(ext, allowed) == 0) return true;
  return false;
}
static std::wstring longPath(const std::wstring& path) {
  if (path.rfind(L"\\\\?\\", 0) == 0) return path;
  if (path.rfind(L"\\\\", 0) == 0) return L"\\\\?\\UNC\\" + path.substr(2);
  return L"\\\\?\\" + path;
}
static FolderAudio folderAudio(const std::wstring& path, FolderProbeBudget& budget, unsigned depth = 0) {
  if (!budget.directories || !budget.entries || depth > 32 || GetTickCount64() >= budget.deadline)
    return FolderAudio::unknown;
  --budget.directories;
  WIN32_FIND_DATAW entry;
  const auto folder = longPath(path);
  const auto separator = folder.back() == L'\\' ? L"" : L"\\";
  const auto search = folder + separator + L"*";
  HANDLE handle = FindFirstFileExW(search.c_str(), FindExInfoBasic, &entry, FindExSearchNameMatch, nullptr, 0);
  if (handle == INVALID_HANDLE_VALUE) return GetLastError() == ERROR_FILE_NOT_FOUND ? FolderAudio::absent : FolderAudio::unknown;
  struct CloseFind { HANDLE handle; ~CloseFind() { FindClose(handle); } } cleanup{handle};
  std::vector<std::wstring> children;
  bool uncertain = false;
  do {
    if (!budget.entries || GetTickCount64() >= budget.deadline) return FolderAudio::unknown;
    --budget.entries;
    if (wcscmp(entry.cFileName, L".") == 0 || wcscmp(entry.cFileName, L"..") == 0) continue;
    if (entry.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) continue;
    if (entry.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) {
      if (!(entry.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT))
        children.push_back(folder + separator + entry.cFileName);
    } else if (audioFile(entry.cFileName)) return FolderAudio::present;
  } while (FindNextFileW(handle, &entry));
  if (GetLastError() != ERROR_NO_MORE_FILES) uncertain = true;
  for (const auto& child : children) {
    const auto found = folderAudio(child, budget, depth + 1);
    if (found == FolderAudio::present) return found;
    if (found == FolderAudio::unknown) uncertain = true;
  }
  return uncertain ? FolderAudio::unknown : FolderAudio::absent;
}
static bool selectionHasAudio(const std::vector<std::wstring>& paths) {
  FolderProbeBudget budget;
  bool uncertain = false;
  for (const auto& path : paths) {
    const DWORD attributes = GetFileAttributesW(path.c_str());
    if (attributes == INVALID_FILE_ATTRIBUTES) { uncertain = true; continue; }
    if (!(attributes & FILE_ATTRIBUTE_DIRECTORY)) return true; // Explicit supported file/playlist.
    const auto found = folderAudio(path, budget);
    if (found == FolderAudio::present) return true;
    if (found == FolderAudio::unknown) uncertain = true;
  }
  return uncertain;
}
// Do not return E_PENDING: the classic packaged menu can leave an otherwise
// valid command disabled. Probe on the thread pool, with a bounded wait and an
// enabled fallback. The module stays loaded until every callback returns.
struct FolderCheck {
  const std::vector<std::wstring> paths;
  HANDLE ready = CreateEventW(nullptr, TRUE, FALSE, nullptr);
  std::atomic<EXPCMDSTATE> state{ECS_ENABLED};
  explicit FolderCheck(const std::vector<std::wstring>& selection) : paths(selection) {}
  ~FolderCheck() { if (ready) CloseHandle(ready); }
};
struct FolderCheckWork { std::shared_ptr<FolderCheck> check; HMODULE library; };
static void CALLBACK checkFolders(PTP_CALLBACK_INSTANCE instance, void* context) {
  std::unique_ptr<FolderCheckWork> work(static_cast<FolderCheckWork*>(context));
  FreeLibraryWhenCallbackReturns(instance, work->library);
  try { work->check->state.store(selectionHasAudio(work->check->paths) ? ECS_ENABLED : ECS_HIDDEN); }
  catch (...) { work->check->state.store(ECS_ENABLED); }
  SetEvent(work->check->ready);
}
static std::shared_ptr<FolderCheck> beginFolderCheck(const std::vector<std::wstring>& paths) {
  auto check = std::make_shared<FolderCheck>(paths);
  if (!check->ready) return check;
  HMODULE library = nullptr;
  if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS, reinterpret_cast<LPCWSTR>(&moduleHandle), &library)) {
    SetEvent(check->ready); return check;
  }
  auto work = new(std::nothrow) FolderCheckWork{check, library};
  if (!work || !TrySubmitThreadpoolCallback(checkFolders, work, nullptr)) {
    delete work; FreeLibrary(library); SetEvent(check->ready);
  }
  return check;
}
class Command final : public IExplorerCommand {
  LONG references = 1;
  bool append;
  CLSID canonical;
  std::mutex stateMutex;
  std::shared_ptr<FolderCheck> checkedFolder;
  ULONGLONG checkedUntil = 0;
public:
  Command(bool adding, REFCLSID id) : append(adding), canonical(id) { InterlockedIncrement(&objects); }
  ~Command() { InterlockedDecrement(&objects); }
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id, void** out) override {
    if (!out) return E_POINTER;
    *out = nullptr;
    if (id == IID_IUnknown || id == IID_IExplorerCommand) { *out = static_cast<IExplorerCommand*>(this); AddRef(); return S_OK; }
    return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&references); }
  ULONG STDMETHODCALLTYPE Release() override { auto count = InterlockedDecrement(&references); if (!count) delete this; return count; }
  HRESULT STDMETHODCALLTYPE GetTitle(IShellItemArray*, PWSTR* title) override { return SHStrDupW(append ? appendTitle : playTitle, title); }
  HRESULT STDMETHODCALLTYPE GetIcon(IShellItemArray*, PWSTR* icon) override {
    wchar_t file[32768];
    const DWORD size = GetModuleFileNameW(moduleHandle, file, ARRAYSIZE(file));
    if (!size || size >= ARRAYSIZE(file)) return E_FAIL;
    return SHStrDupW((std::wstring(file) + L",-1").c_str(), icon);
  }
  HRESULT STDMETHODCALLTYPE GetToolTip(IShellItemArray*, PWSTR* tip) override { return SHStrDupW(append ? L"Add the selected music without interrupting playback" : L"Add the selected music to the playlist and start playing it", tip); }
  HRESULT STDMETHODCALLTYPE GetCanonicalName(GUID* id) override { if (!id) return E_POINTER; *id = canonical; return S_OK; }
  HRESULT STDMETHODCALLTYPE GetState(IShellItemArray* items, BOOL okToBeSlow, EXPCMDSTATE* state) override {
    if (!state) return E_POINTER;
    // Explorer can probe before it supplies the selection. Registration is extension-scoped.
    *state = items ? ECS_HIDDEN : ECS_ENABLED;
    try {
      std::vector<std::wstring> files;
      bool hasFolder = false;
      if (SUCCEEDED(selection(items, files, &hasFolder))) {
        if (!hasFolder) *state = ECS_ENABLED;
        else {
          std::shared_ptr<FolderCheck> check;
          {
            std::lock_guard<std::mutex> lock(stateMutex);
            if (!checkedFolder || files != checkedFolder->paths || GetTickCount64() >= checkedUntil) {
              checkedFolder = beginFolderCheck(files);
              checkedUntil = GetTickCount64() + 2000;
            }
            check = checkedFolder;
          }
          if (check->ready) WaitForSingleObject(check->ready, okToBeSlow ? 150 : 25);
          *state = check->state.load();
        }
      }
    }
    catch (...) { return E_OUTOFMEMORY; }
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE Invoke(IShellItemArray* items, IBindCtx*) override {
    try {
      std::vector<std::wstring> files;
      bool hasFolder = false;
      HRESULT hr = selection(items, files, &hasFolder);
      if (FAILED(hr)) return hr;
      std::wstring args = append ? L"--mm-explorer-append " : L"";
      if (hasFolder) args += L"--mm-explorer-folders ";
      for (const auto& file : files) {
        // Windows filenames cannot contain quotes; double trailing slashes before the closing quote (drive roots).
        if (file.find(L'"') != std::wstring::npos) return E_INVALIDARG;
        args += quoteExplorerPath(file) + L" ";
        if (args.size() > 30000) return HRESULT_FROM_WIN32(ERROR_FILENAME_EXCED_RANGE);
      }
      UINT32 size = 0;
      if (GetCurrentPackageFamilyName(&size, nullptr) != ERROR_INSUFFICIENT_BUFFER) return E_FAIL;
      std::vector<wchar_t> family(size);
      const LONG error = GetCurrentPackageFamilyName(&size, family.data());
      if (error != ERROR_SUCCESS) return HRESULT_FROM_WIN32(error);
      const std::wstring appId = std::wstring(family.data()) + L"!MusicMolecule";
      IApplicationActivationManager* manager = nullptr;
      hr = CoCreateInstance(CLSID_ApplicationActivationManager, nullptr, CLSCTX_LOCAL_SERVER, IID_PPV_ARGS(&manager));
      if (FAILED(hr)) return hr;
      CoAllowSetForegroundWindow(manager, nullptr);
      DWORD pid = 0;
      hr = manager->ActivateApplication(appId.c_str(), args.c_str(), AO_NONE, &pid);
      manager->Release();
      return hr;
    } catch (...) { return E_OUTOFMEMORY; }
  }
  HRESULT STDMETHODCALLTYPE GetFlags(EXPCMDFLAGS* flags) override { if (!flags) return E_POINTER; *flags = ECF_DEFAULT; return S_OK; }
  HRESULT STDMETHODCALLTYPE EnumSubCommands(IEnumExplorerCommand** result) override { if (!result) return E_POINTER; *result = nullptr; return E_NOTIMPL; }
};
class Factory final : public IClassFactory {
  LONG references = 1;
  bool append;
  CLSID canonical;
public:
  Factory(bool adding, REFCLSID id) : append(adding), canonical(id) { InterlockedIncrement(&objects); }
  ~Factory() { InterlockedDecrement(&objects); }
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id, void** out) override {
    if (!out) return E_POINTER;
    *out = nullptr;
    if (id == IID_IUnknown || id == IID_IClassFactory) { *out = static_cast<IClassFactory*>(this); AddRef(); return S_OK; }
    return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&references); }
  ULONG STDMETHODCALLTYPE Release() override { auto count = InterlockedDecrement(&references); if (!count) delete this; return count; }
  HRESULT STDMETHODCALLTYPE CreateInstance(IUnknown* outer, REFIID id, void** out) override {
    if (!out) return E_POINTER;
    *out = nullptr;
    if (outer) return CLASS_E_NOAGGREGATION;
    auto command = new(std::nothrow) Command(append, canonical);
    if (!command) return E_OUTOFMEMORY;
    const auto hr = command->QueryInterface(id, out); command->Release(); return hr;
  }
  HRESULT STDMETHODCALLTYPE LockServer(BOOL lock) override { if (lock) InterlockedIncrement(&locks); else InterlockedDecrement(&locks); return S_OK; }
};
extern "C" HRESULT __stdcall DllGetClassObject(REFCLSID id, REFIID iid, void** out) {
  if (!out) return E_POINTER;
  *out = nullptr;
  if (id != CommandId && id != AppendId && id != FolderPlayId && id != FolderAppendId) return CLASS_E_CLASSNOTAVAILABLE;
  auto factory = new(std::nothrow) Factory(id == AppendId || id == FolderAppendId, id);
  if (!factory) return E_OUTOFMEMORY;
  const auto hr = factory->QueryInterface(iid, out); factory->Release(); return hr;
}
extern "C" HRESULT __stdcall DllCanUnloadNow() { return !objects && !locks ? S_OK : S_FALSE; }
BOOL WINAPI DllMain(HINSTANCE module, DWORD reason, LPVOID) {
  if (reason == DLL_PROCESS_ATTACH) { moduleHandle = module; }
  return TRUE;
}
