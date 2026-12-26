$ErrorActionPreference = 'Stop'
$volume = [regex]::Escape($env:SystemDrive)
$diskNumber = $null

while ($true) {
    try {
        $disks = @(Get-CimInstance -ClassName Win32_PerfFormattedData_PerfDisk_PhysicalDisk)
        $disk = $disks | Where-Object Name -Match "(^|\s)$volume(\s|$)" | Select-Object -First 1
        if (!$disk -and $null -eq $diskNumber) {
            $partition = Get-Partition -DriveLetter ($env:SystemDrive.TrimEnd(':')) | Select-Object -First 1
            if ($partition) { $diskNumber = $partition.DiskNumber }
        }
        if (!$disk -and $null -ne $diskNumber) {
            $disk = $disks | Where-Object Name -Match "^$diskNumber(\s|$)" | Select-Object -First 1
        }
        if ($disk -and $null -ne $disk.PercentIdleTime) {
            $active = 100 - [Math]::Min(100, [double]$disk.PercentIdleTime)
            [Console]::WriteLine($active.ToString([Globalization.CultureInfo]::InvariantCulture))
        }
    } catch {
        # Leave the value unavailable when the system disk counter cannot be read.
    }
    Start-Sleep -Seconds 2
}
