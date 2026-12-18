#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <appmodel.h>
#include <shobjidl.h>
#include <shlwapi.h>
#include <string>
#include <vector>
#include <new>
#include "file-types.h"

// A packaged COM surrogate keeps this extension outside Explorer's process.
const CLSID CommandId = {0xa4edc5a8,0x2598,0x486a,{0x9d,0x71,0x40,0x1b,0x2e,0xa7,0x88,0x33}};
const CLSID AppendId = {0xa4edc5a8,0x2598,0x486a,{0x9d,0x71,0x40,0x1b,0x2e,0xa7,0x88,0x34}};
static LONG objects = 0, locks = 0;
static HMODULE moduleHandle;

static bool supported(PCWSTR path) {
  const auto ext = PathFindExtensionW(path);
  for (auto allowed : fileTypes) if (_wcsicmp(ext, allowed) == 0) return true;
  return false;
}
static HRESULT selection(IShellItemArray* items, std::vector<std::wstring>& files) {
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
    if (SUCCEEDED(hr) && (attributes & SFGAO_FILESYSTEM) && !(attributes & SFGAO_FOLDER))
      hr = item->GetDisplayName(SIGDN_FILESYSPATH, &name);
    else hr = E_INVALIDARG;
    item->Release();
    if (FAILED(hr)) return hr;
    const bool allowed = name && supported(name);
    if (allowed) files.emplace_back(name);
    CoTaskMemFree(name);
    if (!allowed) return E_INVALIDARG;
  }
  return S_OK;
}
class Command final : public IExplorerCommand {
  LONG references = 1;
  bool append;
public:
  explicit Command(bool adding) : append(adding) { InterlockedIncrement(&objects); }
  ~Command() { InterlockedDecrement(&objects); }
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id, void** out) override {
    if (!out) return E_POINTER;
    *out = nullptr;
    if (id == IID_IUnknown || id == IID_IExplorerCommand) { *out = static_cast<IExplorerCommand*>(this); AddRef(); return S_OK; }
    return E_NOINTERFACE;
  }
  ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&references); }
  ULONG STDMETHODCALLTYPE Release() override { auto count = InterlockedDecrement(&references); if (!count) delete this; return count; }
  HRESULT STDMETHODCALLTYPE GetTitle(IShellItemArray*, PWSTR* title) override { return SHStrDupW(append ? L"Add to Music Molecule MSIX Test playlist" : L"Play with Music Molecule MSIX Test", title); }
  HRESULT STDMETHODCALLTYPE GetIcon(IShellItemArray*, PWSTR* icon) override {
    wchar_t file[32768];
    const DWORD size = GetModuleFileNameW(moduleHandle, file, ARRAYSIZE(file));
    if (!size || size >= ARRAYSIZE(file)) return E_FAIL;
    return SHStrDupW((std::wstring(file) + L",-1").c_str(), icon);
  }
  HRESULT STDMETHODCALLTYPE GetToolTip(IShellItemArray*, PWSTR* tip) override { return SHStrDupW(append ? L"Add the selected music without interrupting playback" : L"Replace the current playlist and play the selected music", tip); }
  HRESULT STDMETHODCALLTYPE GetCanonicalName(GUID* id) override { if (!id) return E_POINTER; *id = append ? AppendId : CommandId; return S_OK; }
  HRESULT STDMETHODCALLTYPE GetState(IShellItemArray* items, BOOL, EXPCMDSTATE* state) override {
    if (!state) return E_POINTER;
    // Explorer can probe before it supplies the selection. Registration is extension-scoped.
    *state = items ? ECS_HIDDEN : ECS_ENABLED;
    try { std::vector<std::wstring> files; if (SUCCEEDED(selection(items, files))) *state = ECS_ENABLED; }
    catch (...) { return E_OUTOFMEMORY; }
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE Invoke(IShellItemArray* items, IBindCtx*) override {
    try {
      std::vector<std::wstring> files;
      HRESULT hr = selection(items, files);
      if (FAILED(hr)) return hr;
      std::wstring args = append ? L"--mm-explorer-append " : L"";
      for (const auto& file : files) {
        // Windows filenames cannot contain a quote. Audio extensions exclude trailing directory slashes.
        if (file.find(L'"') != std::wstring::npos) return E_INVALIDARG;
        args += L"\"" + file + L"\" ";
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
public:
  explicit Factory(bool adding) : append(adding) { InterlockedIncrement(&objects); }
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
    auto command = new(std::nothrow) Command(append);
    if (!command) return E_OUTOFMEMORY;
    const auto hr = command->QueryInterface(id, out); command->Release(); return hr;
  }
  HRESULT STDMETHODCALLTYPE LockServer(BOOL lock) override { if (lock) InterlockedIncrement(&locks); else InterlockedDecrement(&locks); return S_OK; }
};
extern "C" HRESULT __stdcall DllGetClassObject(REFCLSID id, REFIID iid, void** out) {
  if (!out) return E_POINTER;
  *out = nullptr;
  if (id != CommandId && id != AppendId) return CLASS_E_CLASSNOTAVAILABLE;
  auto factory = new(std::nothrow) Factory(id == AppendId);
  if (!factory) return E_OUTOFMEMORY;
  const auto hr = factory->QueryInterface(iid, out); factory->Release(); return hr;
}
extern "C" HRESULT __stdcall DllCanUnloadNow() { return !objects && !locks ? S_OK : S_FALSE; }
BOOL WINAPI DllMain(HINSTANCE module, DWORD reason, LPVOID) {
  if (reason == DLL_PROCESS_ATTACH) { moduleHandle = module; }
  return TRUE;
}
