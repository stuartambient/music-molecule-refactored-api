// Own only the engine we create. Closing the guard or losing its parent kills its job.
#include <shellapi.h>
#include <string>
static DWORD guardedPid = 0;
static bool reportedCloak = false, reportedWindow = false;
static const wchar_t* guardMutexName = L"Local\\MusicMoleculeBeatDropPreviewEngine";
static int engineBusy() {
  HANDLE mutex = OpenMutexW(SYNCHRONIZE, FALSE, guardMutexName);
  if (!mutex) return 0;
  CloseHandle(mutex); return 1;
}
static void CALLBACK cloakCreatedWindow(HWINEVENTHOOK, DWORD, HWND window, LONG object, LONG, DWORD, DWORD) {
  if (!window || object != OBJID_WINDOW || GetAncestor(window, GA_ROOT) != window) return;
  DWORD pid = 0; GetWindowThreadProcessId(window, &pid);
  if (pid != guardedPid) return;
  BOOL cloak = TRUE;
  const HRESULT cloakResult = DwmSetWindowAttribute(window, DWMWA_CLOAK, &cloak, sizeof(cloak));
  if (!reportedWindow) {
    reportedWindow = true;
    std::cout << "{\"hidden\":" << (IsWindowVisible(window) ? "false" : "true") << ",\"cloakResult\":" << static_cast<long>(cloakResult) << "}" << std::endl;
  }
  if (SUCCEEDED(cloakResult) && !reportedCloak) {
    reportedCloak = true;
    std::cout << "{\"cloaked\":true}" << std::endl;
  }
  // Do not send synchronous style-change messages to a potentially hung engine.
}
static BOOL CALLBACK guardWindow(HWND window, LPARAM value) {
  DWORD pid = 0; GetWindowThreadProcessId(window, &pid);
  if (pid == guardedPid && GetWindow(window, GW_OWNER) == nullptr) {
    if (value) PostMessage(window, WM_CLOSE, 0, 0);
    else {
      BOOL cloaked = FALSE;
      if (FAILED(DwmGetWindowAttribute(window, DWMWA_CLOAKED, &cloaked, sizeof(cloaked))) || !(cloaked & DWM_CLOAKED_APP))
        cloakCreatedWindow(nullptr, 0, window, OBJID_WINDOW, 0, 0, 0);
    }
  }
  return TRUE;
}
static BOOL CALLBACK checkResponsive(HWND window, LPARAM value) {
  DWORD pid = 0; GetWindowThreadProcessId(window, &pid);
  if (pid == guardedPid && GetWindow(window, GW_OWNER) == nullptr) {
    DWORD_PTR result = 0;
    if (!SendMessageTimeout(window, WM_NULL, 0, 0, SMTO_ABORTIFHUNG | SMTO_BLOCK, 100, &result))
      *reinterpret_cast<bool*>(value) = false;
  }
  return TRUE;
}
static int engineGuard() {
  HANDLE mutex = CreateMutexW(nullptr, FALSE, guardMutexName);
  if (!mutex || GetLastError() == ERROR_ALREADY_EXISTS) { if (mutex) CloseHandle(mutex); return 26; }
  int count = 0; auto args = CommandLineToArgvW(GetCommandLineW(), &count);
  if (!args || count < 6) return 20;
  const std::wstring executable = args[2], cwd = args[3], backup = args[4], config = args[5];
  std::wstring command = L"\"" + executable + L"\"";
  if (count > 6) command += L" " + std::wstring(args[6]);
  LocalFree(args);
  HANDLE job = CreateJobObjectW(nullptr, nullptr);
  JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits{};
  limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
  if (!job || !SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof(limits))) return 21;
  STARTUPINFOW startup{}; startup.cb = sizeof(startup); startup.dwFlags = STARTF_USESHOWWINDOW; startup.wShowWindow = SW_HIDE;
  PROCESS_INFORMATION process{};
  if (!CreateProcessW(executable.c_str(), &command[0], nullptr, nullptr, FALSE, CREATE_SUSPENDED | CREATE_NO_WINDOW, nullptr, cwd.c_str(), &startup, &process)) {
    CloseHandle(job); return 22;
  }
  if (!AssignProcessToJobObject(job, process.hProcess)) {
    TerminateProcess(process.hProcess, 23); CloseHandle(process.hThread); CloseHandle(process.hProcess); CloseHandle(job); return 23;
  }
  guardedPid = process.dwProcessId;
  // Install the hook before the engine is allowed to create its first window.
  auto hook = SetWinEventHook(EVENT_OBJECT_CREATE, EVENT_OBJECT_SHOW, nullptr, cloakCreatedWindow, guardedPid, 0, WINEVENT_OUTOFCONTEXT);
  MSG message; PeekMessage(&message, nullptr, 0, 0, PM_NOREMOVE);
  const DWORD guardThread = GetCurrentThreadId();
  std::thread([guardThread] { std::string line; while (std::getline(std::cin, line) && line != "Q") {} PostThreadMessage(guardThread, WM_APP + 1, 0, 0); }).detach();
  ResumeThread(process.hThread); CloseHandle(process.hThread);
  std::cout << "{\"pid\":" << guardedPid << "}" << std::endl;
  bool stopping = false, reportedHung = false; ULONGLONG stopAt = 0, checkAt = 0; int missed = 0;
  while (WaitForSingleObject(process.hProcess, 20) == WAIT_TIMEOUT) {
    while (PeekMessage(&message, nullptr, 0, 0, PM_REMOVE)) {
      if (message.message == WM_APP + 1 && !stopping) { stopping = true; stopAt = GetTickCount64(); EnumWindows(guardWindow, 1); }
      TranslateMessage(&message); DispatchMessage(&message);
    }
    // Also catches windows created before a WinEvent callback is dispatched.
    if (GetTickCount64() - checkAt >= 1000) {
      checkAt = GetTickCount64();
      EnumWindows(guardWindow, 0);
      bool responsive = true; EnumWindows(checkResponsive, reinterpret_cast<LPARAM>(&responsive));
      missed = responsive ? 0 : missed + 1;
      if (missed >= 15 && !reportedHung && !stopping) {
        reportedHung = true;
        std::cout << "{\"unresponsive\":true}" << std::endl;
      }
    }
    if (stopping && GetTickCount64() - stopAt > 2000) { TerminateJobObject(job, 24); break; }
  }
  WaitForSingleObject(process.hProcess, 3000);
  DWORD code = 0; GetExitCodeProcess(process.hProcess, &code);
  if (hook) UnhookWinEvent(hook);
  CloseHandle(process.hProcess); CloseHandle(job);
  // Restoration survives an abrupt Electron exit (stdin closes, guard remains until cleanup).
  const bool restored = CopyFileW(backup.c_str(), config.c_str(), FALSE) != FALSE;
  std::cout << "{\"exitCode\":" << code << ",\"restored\":" << (restored ? "true" : "false") << "}" << std::endl;
  CloseHandle(mutex);
  return restored ? 0 : 25;
}
static LRESULT CALLBACK fixtureProcedure(HWND window, UINT message, WPARAM w, LPARAM l) {
  if (message == WM_DESTROY) { PostQuitMessage(0); return 0; }
  return DefWindowProc(window, message, w, l);
}
static int guardFixture(bool hang = false) {
  WNDCLASSW cls{}; cls.lpfnWndProc = fixtureProcedure; cls.lpszClassName = L"MMGuardFixture"; cls.hInstance = GetModuleHandle(nullptr);
  RegisterClassW(&cls);
  HWND window = CreateWindowW(cls.lpszClassName, L"MM lifecycle test", WS_OVERLAPPEDWINDOW, 0, 0, 160, 100, nullptr, nullptr, cls.hInstance, nullptr);
  ShowWindow(window, SW_SHOW);
  if (hang) Sleep(INFINITE);
  MSG message; while (GetMessage(&message, nullptr, 0, 0) > 0) { TranslateMessage(&message); DispatchMessage(&message); }
  return 0;
}
