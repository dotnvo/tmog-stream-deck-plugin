$clock = [Diagnostics.Stopwatch]::StartNew()
$previous = @{}
$lastSampleTime = 0.0

while ($true) {
    $current = @{}
    $received = 0.0
    $sent = 0.0
    $matched = 0
    $now = $clock.Elapsed.TotalSeconds

    foreach ($adapter in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
        # Count traffic on active Ethernet and Wi-Fi interfaces, excluding loopback and tunnels.
        if ($adapter.OperationalStatus -ne 'Up' -or $adapter.NetworkInterfaceType -notin 'Ethernet','Wireless80211') { continue }
        try {
            $stats = $adapter.GetIPStatistics()
            $current[$adapter.Id] = $stats
            $last = $previous[$adapter.Id]
            if ($last -and $stats.BytesReceived -ge $last.BytesReceived -and $stats.BytesSent -ge $last.BytesSent) {
                $received += $stats.BytesReceived - $last.BytesReceived
                $sent += $stats.BytesSent - $last.BytesSent
                $matched++
            }
        } catch {
            # An adapter can disappear between enumeration and reading its counters.
        }
    }

    $elapsed = $now - $lastSampleTime
    if ($matched -gt 0 -and $elapsed -gt 0) {
        [Console]::WriteLine(('{0},{1}' -f [Math]::Round($received / $elapsed), [Math]::Round($sent / $elapsed)))
    }

    $previous = $current
    $lastSampleTime = $now
    Start-Sleep -Seconds 2
}
