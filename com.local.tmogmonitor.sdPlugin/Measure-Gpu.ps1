$ErrorActionPreference = 'Stop'
while ($true) {
    try {
        $samples = @(Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine)
        if ($samples.Count) {
            # Aggregate processes on the same engine and display the busiest engine.
            $busiest = 0.0
            foreach ($engine in $samples | Group-Object { $_.Name -replace '^pid_\d+_', '' }) {
                $used = ($engine.Group | Measure-Object -Property UtilizationPercentage -Sum).Sum
                $busiest = [Math]::Max($busiest, [double]$used)
            }
            [Console]::WriteLine([Math]::Min(100.0, $busiest).ToString([Globalization.CultureInfo]::InvariantCulture))
        }
    } catch {
        # Missing samples leave the key marked unavailable instead of showing zero.
    }
    Start-Sleep -Seconds 2
}
