# 每天自动重算全国骑行适宜度：抓当天预报 -> 重算分数
# 由 Windows 计划任务 "赤墀路书-每日更新" 在每天 06:00 调用
$ErrorActionPreference = 'Stop'
$root = 'D:\工具\ride-map'
$py = 'C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'
$logDir = Join-Path $root 'build\logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir ('refresh-' + (Get-Date -Format 'yyyyMMdd') + '.log')

function Log($msg) {
    $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $msg
    Add-Content -Path $log -Value $line -Encoding UTF8
}

Log "=== start ==="
try {
    Log "fetch weather"
    $o1 = & $py (Join-Path $root 'build\fetch_weather.py') 2>&1 | Out-String
    Add-Content -Path $log -Value $o1 -Encoding UTF8
    Log "make scores"
    $o2 = & $py (Join-Path $root 'build\make_scores.py') 2>&1 | Out-String
    Add-Content -Path $log -Value $o2 -Encoding UTF8
    Log "=== done ==="
} catch {
    Log ("FAILED: " + $_.Exception.Message)
    exit 1
}