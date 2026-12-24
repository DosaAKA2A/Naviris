# Mira cada ~120 ms las conexiones de Windows de un proceso y sus hijos (menos tor.exe) y apunta las que no son del propio equipo
param([int]$raiz,[string]$sale,[string]$para)
$vistos=@{}; $n=0; $pids=@{}; $sig=0
while(-not (Test-Path $para)){
  if($n -ge $sig){ $todos=Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name | Select-Object ProcessId,ParentProcessId,Name; $pids=@{}; $pids[[int]$raiz]='raiz'; $cambia=$true; while($cambia){ $cambia=$false; foreach($p in $todos){ if($pids.ContainsKey([int]$p.ParentProcessId) -and -not $pids.ContainsKey([int]$p.ProcessId)){ $pids[[int]$p.ProcessId]=$p.Name; $cambia=$true } } }; $sig=$n+15 }
  foreach($c in Get-NetTCPConnection -ErrorAction SilentlyContinue){ $id=[int]$c.OwningProcess; if($pids.ContainsKey($id) -and $pids[$id] -ne 'tor.exe' -and $c.State -ne 'Listen' -and $c.RemoteAddress -notin '127.0.0.1','::1','0.0.0.0','::'){ $k="TCP $($pids[$id]) $($c.RemoteAddress):$($c.RemotePort)"; $vistos[$k]=1+$vistos[$k] } }
  foreach($u in Get-NetUDPEndpoint -ErrorAction SilentlyContinue){ $id=[int]$u.OwningProcess; if($pids.ContainsKey($id) -and $pids[$id] -ne 'tor.exe'){ $k="UDP $($pids[$id]) $($u.LocalAddress)"; $vistos[$k]=1+$vistos[$k] } }
  $n++; Start-Sleep -Milliseconds 40
}
@{ miradas=$n; procesos=($pids.Values | Sort-Object | Get-Unique); vistos=$vistos } | ConvertTo-Json -Depth 4 | Out-File -Encoding utf8 $sale
