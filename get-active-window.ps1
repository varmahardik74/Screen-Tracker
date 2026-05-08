# get-active-window.ps1

Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class Win32 {
  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", SetLastError=true, CharSet=CharSet.Auto)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int maxLength);
  [DllImport("user32.dll", SetLastError=true)]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
}
"@

# Get active window + PID
$hwnd = [Win32]::GetForegroundWindow()
$procId = 0
[Win32]::GetWindowThreadProcessId($hwnd, [ref]$procId) | Out-Null

# Get process from PID
$proc = Get-Process -Id $procId -ErrorAction SilentlyContinue

# Fallback: match by window handle
if (-not $proc) {
    $proc = Get-Process | Where-Object {
        $_.MainWindowHandle -eq $hwnd
    } | Select-Object -First 1
}

# Extract process name safely
if ($proc -and $proc.ProcessName) {
    $baseName = $proc.ProcessName
} else {
    $baseName = "unknown"
}

# Ensure .exe format
$processName = if ($baseName -like "*.exe") { $baseName } else { "$baseName.exe" }

# Get window title
$title = ""
if ($proc -and $proc.MainWindowTitle) {
    $title = $proc.MainWindowTitle
}

# Fallback to Win32 title
if ([string]::IsNullOrWhiteSpace($title)) {
    $sb = New-Object System.Text.StringBuilder 4096
    [Win32]::GetWindowText($hwnd, $sb, $sb.Capacity) | Out-Null
    $title = $sb.ToString()
}

$title = if ([string]::IsNullOrWhiteSpace($title)) { "" } else { $title }

$current = @{
    processName = $processName
    windowTitle = $title
} | ConvertTo-Json -Compress

Write-Output $current
