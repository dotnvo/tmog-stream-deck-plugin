param(
    [Parameter(Mandatory)]
    [ValidateSet('CPU', 'Memory', 'GPU', 'Network', 'Disk')]
    [string]$View
)

$ErrorActionPreference = 'Stop'
$logDirectory = Join-Path $(if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { [IO.Path]::GetTempPath() }) 'dotnvo\TMOG Performance'
$null = New-Item -ItemType Directory -Path $logDirectory -Force
$log = Join-Path $logDirectory 'TMOG-last-run.txt'
try {
    Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class TmogNavigation {
    [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr parent, int id);
    [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr window);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr window, StringBuilder name, int capacity);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr wParam, StringBuilder lParam, uint flags, uint timeout, out IntPtr result);
}
'@

    function Find-TmogWindow {
        foreach ($process in Get-Process -Name 'Task Manager' -ErrorAction SilentlyContinue) {
            $handle = $process.MainWindowHandle
            if ($handle -eq [IntPtr]::Zero) { continue }
            $class = [Text.StringBuilder]::new(128)
            $null = [TmogNavigation]::GetClassName($handle, $class, $class.Capacity)
            if ($class.ToString() -eq 'TMOG.TaskManager.MainWindow') { return $handle }
        }
        return [IntPtr]::Zero
    }

    function Send-TmogMessage([IntPtr]$Window, [uint32]$Message, [IntPtr]$WParam, [IntPtr]$LParam) {
        $result = [IntPtr]::Zero
        if ([TmogNavigation]::SendMessageTimeout($Window,$Message,$WParam,$LParam,2,1200,[ref]$result) -eq [IntPtr]::Zero) {
            throw 'TMOG did not respond to a navigation message.'
        }
        return $result
    }

    function Get-TmogListItems([IntPtr]$List) {
        $count = (Send-TmogMessage $List 0x18B ([IntPtr]::Zero) ([IntPtr]::Zero)).ToInt32()
        for ($index = 0; $index -lt $count; $index++) {
            $length = (Send-TmogMessage $List 0x18A ([IntPtr]$index) ([IntPtr]::Zero)).ToInt32()
            if ($length -lt 1 -or $length -gt 8192) { continue }
            $text = [Text.StringBuilder]::new($length + 1)
            $result = [IntPtr]::Zero
            if ([TmogNavigation]::SendMessageTimeout($List,0x189,[IntPtr]$index,$text,2,1200,[ref]$result) -ne [IntPtr]::Zero) {
                [pscustomobject]@{ Index = $index; Text = $text.ToString() }
            }
        }
    }

    function Select-TmogItem([IntPtr]$List, [int]$ControlId, [int]$Index) {
        $current = (Send-TmogMessage $List 0x188 ([IntPtr]::Zero) ([IntPtr]::Zero)).ToInt32()
        if ($current -eq $Index) { return }
        $selected = (Send-TmogMessage $List 0x186 ([IntPtr]$Index) ([IntPtr]::Zero)).ToInt32()
        if ($selected -ne $Index) { throw 'TMOG could not select the requested list item.' }
        $parent = [TmogNavigation]::GetParent($List)
        $null = Send-TmogMessage $parent 0x111 ([IntPtr](0x10000 -bor $ControlId)) $List
    }

    $window = Find-TmogWindow
    if ($window -eq [IntPtr]::Zero) {
        $paths = @(
            (Join-Path $env:LOCALAPPDATA 'Programs\Task Manager TMOG\Task Manager.exe')
            (Join-Path $env:ProgramFiles 'Task Manager TMOG\Task Manager.exe')
        )
        $app = $paths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
        if (!$app) { throw 'Task Manager TMOG is missing from the standard installation locations.' }
        $null = Start-Process -FilePath $app -WorkingDirectory (Split-Path $app)
        for ($i = 0; $window -eq [IntPtr]::Zero -and $i -lt 75; $i++) {
            Start-Sleep -Milliseconds 200
            $window = Find-TmogWindow
        }
        if ($window -eq [IntPtr]::Zero) { throw 'TMOG started without a main window.' }
    }

    if ([TmogNavigation]::IsIconic($window)) { $null = [TmogNavigation]::ShowWindowAsync($window,9) }
    if ([TmogNavigation]::GetForegroundWindow() -ne $window) {
        $null = [TmogNavigation]::SetForegroundWindow($window)
        if ([TmogNavigation]::GetForegroundWindow() -ne $window -and ([TmogNavigation]::GetAsyncKeyState(0x12) -band 0x8000) -eq 0) {
            [TmogNavigation]::keybd_event(0x12,0,0,[UIntPtr]::Zero)
            try { $null = [TmogNavigation]::SetForegroundWindow($window) }
            finally { [TmogNavigation]::keybd_event(0x12,0,2,[UIntPtr]::Zero) }
        }
    }

    $sidebar = [TmogNavigation]::GetDlgItem($window,100)
    $performance = Get-TmogListItems $sidebar | Where-Object Text -EQ 'Performance' | Select-Object -First 1
    if (!$performance) { throw 'TMOG did not expose the Performance tab.' }
    Select-TmogItem $sidebar 100 $performance.Index

    $devices = [IntPtr]::Zero
    for ($i = 0; $i -lt 30; $i++) {
        $devices = [TmogNavigation]::GetDlgItem($window,106)
        if ($devices -ne [IntPtr]::Zero -and [TmogNavigation]::IsWindowVisible($devices)) { break }
        Start-Sleep -Milliseconds 100
    }
    $items = @(Get-TmogListItems $devices)
    $match = switch ($View) {
        'CPU' { $items | Where-Object Text -Match '^CPU(\r?\n|$)' }
        'Memory' { $items | Where-Object Text -Match '^Memory(\r?\n|$)' }
        'GPU' { $items | Where-Object Text -Match '(?im)\bGPU(?:\s*[0-9]+)?\b|^Intel\(R\) Graphics' }
        'Network' { $items | Where-Object Text -Match '^Network(\r?\n|$)' }
        'Disk' {
            $volume = [regex]::Escape($env:SystemDrive)
            $disk = $items | Where-Object Text -Match "(?im)^Disk\s+\d+[^\r\n]*$volume" | Select-Object -First 1
            if (!$disk) {
                $partition = Get-Partition -DriveLetter ($env:SystemDrive.TrimEnd(':')) | Select-Object -First 1
                if ($partition) {
                    $disk = $items | Where-Object Text -Match "(?im)^Disk\s+$($partition.DiskNumber)\b" | Select-Object -First 1
                }
            }
            $disk
        }
    }
    $item = @($match)[0]
    if (!$item) { throw "TMOG did not expose the $View device." }
    Select-TmogItem $devices 106 $item.Index
    "Selected Performance > $View (item $($item.Index))." | Set-Content -LiteralPath $log
} catch {
    $_.ToString() | Set-Content -LiteralPath $log
    exit 1
}
