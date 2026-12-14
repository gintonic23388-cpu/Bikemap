# 登录后自动拉起本地静态服务（局域网用）
$py = 'C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe'
$listen = Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue
if (-not $listen) {
    Start-Process -FilePath $py -ArgumentList '-m','http.server','8787','--bind','0.0.0.0','--directory','D:\工具\ride-map' -WindowStyle Hidden
}