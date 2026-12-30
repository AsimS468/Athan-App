# Run in PowerShell while the installed application is running. No changes to the system.
param([string]$ProcessName = 'Athan.exe')
$all = @(Get-CimInstance Win32_Process)
$roots = @($all | Where-Object { $_.Name -ieq $ProcessName })
if ($roots.Count -eq 0) { Write-Host 'No Athan process found.'; exit 1 }
$ids = New-Object 'System.Collections.Generic.HashSet[uint32]'
foreach ($p in $roots) { [void]$ids.Add([uint32]$p.ProcessId) }
do {
    $changed = $false
    foreach ($p in $all) {
        if ($ids.Contains([uint32]$p.ParentProcessId)) {
            if ($ids.Add([uint32]$p.ProcessId)) { $changed = $true }
        }
    }
} while ($changed)
$rows = @(foreach ($id in $ids) {
    $p = Get-Process -Id $id -ErrorAction SilentlyContinue
    if ($p) {
        [PSCustomObject]@{
            Name = $p.ProcessName
            PID = $p.Id
            'Working set MiB' = [math]::Round($p.WorkingSet64 / 1MB, 2)
            'Private bytes MiB' = [math]::Round($p.PrivateMemorySize64 / 1MB, 2)
        }
    }
})
$rows | Sort-Object Name, PID | Format-Table -AutoSize
Write-Host ('Sum of working sets (shared pages can be counted more than once): {0:N2} MiB' -f (($rows | Measure-Object -Property 'Working set MiB' -Sum).Sum))
Write-Host ('Sum of private bytes (committed private memory): {0:N2} MiB' -f (($rows | Measure-Object -Property 'Private bytes MiB' -Sum).Sum))
Write-Host 'This is a process-tree snapshot, not a full ownership audit. Reparented/shared browser processes may not be counted. Compare the same state and measurement on each computer.'
