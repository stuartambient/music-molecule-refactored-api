#pragma once
#include <string>
// The path came from IShellItem and cannot contain a quote. Drive roots can end in backslashes.
inline std::wstring quoteExplorerPath(const std::wstring& file) {
  std::wstring quoted = L"\"" + file;
  for (auto i = file.rbegin(); i != file.rend() && *i == L'\\'; ++i) quoted += L'\\';
  return quoted + L"\"";
}
