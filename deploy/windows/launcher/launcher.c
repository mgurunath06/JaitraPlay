/* JAITRA Play launcher: bin\JaitraPlay.exe
 * Runs deploy\windows\start-jaitraplay.ps1 with no console window.
 * The repo root is the folder above bin\, so the exe works wherever the checkout lives.
 * A second double-click while the game is open brings the game window to the front. */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <wchar.h>

static BOOL CALLBACK focus_game(HWND w, LPARAM found) {
    wchar_t title[256];
    if (IsWindowVisible(w) && GetWindowTextW(w, title, 256) && wcsstr(title, L"JAITRA Play")) {
        if (IsIconic(w)) ShowWindow(w, SW_RESTORE);
        SetForegroundWindow(w);
        *(BOOL *)found = TRUE;
        return FALSE;
    }
    return TRUE;
}

int WINAPI wWinMain(HINSTANCE h, HINSTANCE p, PWSTR cmd, int show) {
    (void)h; (void)p; (void)cmd; (void)show;
    HANDLE mutex = CreateMutexW(NULL, TRUE, L"Local\\JaitraPlayLauncher");
    if (GetLastError() == ERROR_ALREADY_EXISTS) {
        BOOL found = FALSE;
        EnumWindows(focus_game, (LPARAM)&found);
        return 0;
    }

    wchar_t root[MAX_PATH];
    DWORD n = GetModuleFileNameW(NULL, root, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) return 1;
    for (int i = 0; i < 2; i++) {           /* strip \JaitraPlay.exe then \bin */
        wchar_t *slash = wcsrchr(root, L'\\');
        if (!slash) return 1;
        *slash = 0;
    }

    wchar_t script[MAX_PATH + 64];
    swprintf(script, MAX_PATH + 64, L"%ls\\deploy\\windows\\start-jaitraplay.ps1", root);
    if (GetFileAttributesW(script) == INVALID_FILE_ATTRIBUTES) {
        MessageBoxW(NULL, L"JAITRA Play files were not found next to this program.\n"
                          L"Keep JaitraPlay.exe inside the JaitraPlay\\bin folder and use a desktop shortcut to it.",
                    L"JAITRA Play", MB_OK | MB_ICONWARNING);
        return 1;
    }

    wchar_t sysdir[MAX_PATH], exe[MAX_PATH + 64], line[2 * MAX_PATH + 256];
    GetSystemDirectoryW(sysdir, MAX_PATH);
    swprintf(exe, MAX_PATH + 64, L"%ls\\WindowsPowerShell\\v1.0\\powershell.exe", sysdir);
    swprintf(line, 2 * MAX_PATH + 256,
             L"\"%ls\" -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File \"%ls\"", exe, script);

    STARTUPINFOW si = { sizeof si };
    si.dwFlags = STARTF_USESHOWWINDOW;
    si.wShowWindow = SW_HIDE;
    PROCESS_INFORMATION pi;
    if (!CreateProcessW(exe, line, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, root, &si, &pi)) {
        MessageBoxW(NULL, L"Windows PowerShell could not be started.", L"JAITRA Play", MB_OK | MB_ICONERROR);
        return 1;
    }
    AllowSetForegroundWindow(pi.dwProcessId);
    WaitForSingleObject(pi.hProcess, INFINITE);   /* hold the mutex while the game is open */
    DWORD code = 0;
    GetExitCodeProcess(pi.hProcess, &code);
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
    ReleaseMutex(mutex);
    CloseHandle(mutex);
    return (int)code;
}
