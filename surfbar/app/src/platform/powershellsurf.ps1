# PowershellSurf: what a console inside Archivos starts with. It is a normal PowerShell with some extra commands;
# nothing here changes the PC without asking first. Windows PowerShell 5.1.
Remove-Item Env:SURF_START -ErrorAction SilentlyContinue
$Host.UI.RawUI.WindowTitle = 'PowershellSurf'
$SurfMenu = [ordered]@{
  'Sistema'  = [ordered]@{ equipo = 'Windows, procesador, memoria, gráficos y tiempo encendido'; procesos = 'Lo que más memoria usa. «procesos chrome» busca uno'; cerrar = 'Cierra una app: «cerrar notepad». Pregunta antes'; servicios = 'Servicios en marcha. «servicios audio» busca uno'; inicio = 'Lo que arranca con Windows'; programas = 'Lo instalado. «programas adobe» busca uno'; actualizaciones = 'Las últimas de Windows'; errores = 'Errores de Windows en las últimas 24 horas' }
  'Equipo'   = [ordered]@{ bateria = 'Carga y desgaste'; usb = 'Lo conectado por USB'; salud = 'Estado de cada disco'; reparar = 'Revisa los archivos de Windows (sfc). Pregunta antes' }
  'Disco'    = [ordered]@{ discos = 'Espacio libre de cada uno'; grandes = 'Los archivos más pesados de aquí. «grandes 30» muestra 30'; pesan = 'Cuánto ocupa cada carpeta de aquí'; temporales = 'Mide los temporales viejos y ofrece borrarlos'; papelera = 'Mide la papelera y ofrece vaciarla' }
  'Red'      = [ordered]@{ red = 'Tu IP, puerta de enlace y DNS'; ippublica = 'La IP con la que sales a internet (la pide a api.ipify.org)'; wifi = 'Señal y velocidad de tu Wi-Fi'; puertos = 'Puertos abiertos y qué app los usa'; conexiones = 'Con quién habla cada app'; probar = '«probar google.com» mide si responde'; limpiadns = 'Olvida las direcciones guardadas' }
  'Archivos' = [ordered]@{ buscar = '«buscar factura» por nombre, en subcarpetas'; contiene = '«contiene hola» busca dentro de los textos'; recientes = 'Lo que cambió hoy aquí. «recientes 7» mira 7 días'; huella = 'SHA-256 de un archivo'; arbol = 'Las carpetas de aquí, como árbol'; abrir = 'Abre esta carpeta, o la que digas' }
  'Extras'   = [ordered]@{ contrasena = 'Crea una segura. «contrasena 24» de 24 letras'; admin = 'Abre PowerShell como administrador aquí'; surf = 'Esta lista. «surf red» muestra lo de red' }
}
# thousands, like every size in Archivos
function Surf-Bytes([double]$b) { $u = 'B', 'KB', 'MB', 'GB', 'TB'; $i = 0; while ($b -ge 1000 -and $i -lt 4) { $b /= 1000; $i++ }; if ($i) { '{0:N1} {1}' -f $b, $u[$i] } else { "$b B" } }
function Surf-Pregunta([string]$q) { (Read-Host "¿$q [s/N]") -match '^\s*(s|si|sí|y)\s*$' }
function Surf-Pares($o) { foreach ($k in $o.Keys) { Write-Host ('  {0,-14}' -f $k) -ForegroundColor DarkCyan -NoNewline; Write-Host $o[$k] } }
function Surf-Tamano([string]$p) { $n = 0.0; Get-ChildItem -LiteralPath $p -Recurse -File -Force -ErrorAction SilentlyContinue | ForEach-Object { $n += $_.Length }; $n }

function Surf-Portada {
  $w = $Host.UI.RawUI.WindowSize.Width
  if ($w -ge 74) {
    @('  ____                            _          _ _ ____              __ ',
      ' |  _ \ _____      _____ _ __ ___| |__   ___| | / ___| _   _ _ __ / _|',
      ' | |_) / _ \ \ /\ / / _ \ ''__/ __| ''_ \ / _ \ | \___ \| | | | ''__| |_ ',
      ' |  __/ (_) \ V  V /  __/ |  \__ \ | | |  __/ | |___) | |_| | |  |  _|',
      ' |_|   \___/ \_/\_/ \___|_|  |___/_| |_|\___|_|_|____/ \__,_|_|  |_|  ') | ForEach-Object { Write-Host $_ -ForegroundColor Cyan }
  } else { Write-Host ' ~ PowershellSurf ~' -ForegroundColor Cyan }
  Write-Host (' ' + ('~^' * [Math]::Min(35, [Math]::Floor(($w - 3) / 2)))) -ForegroundColor DarkCyan
  foreach ($g in $SurfMenu.Keys) {
    Write-Host (' {0,-9}' -f $g) -ForegroundColor White -NoNewline; $x = 10
    foreach ($c in $SurfMenu[$g].Keys) { if ($x + $c.Length + 2 -ge $w) { Write-Host ''; Write-Host (' ' * 10) -NoNewline; $x = 10 }; Write-Host "$c  " -ForegroundColor Gray -NoNewline; $x += $c.Length + 2 }
    Write-Host ''
  }
  Write-Host ' «surf» explica cada una. «Limpiar consola», arriba, la deja en blanco.' -ForegroundColor DarkGray
}
function surf([string]$busca) {
  foreach ($g in $SurfMenu.Keys) {
    $l = @($SurfMenu[$g].Keys | Where-Object { !$busca -or $g -like "*$busca*" -or $_ -like "*$busca*" }); if (!$l.Count) { continue }
    Write-Host "`n $g" -ForegroundColor Cyan
    foreach ($c in $l) { Write-Host ('  {0,-17}' -f $c) -ForegroundColor White -NoNewline; Write-Host $SurfMenu[$g][$c] -ForegroundColor Gray }
  }
  Write-Host ''
}

# ---- sistema
function equipo {
  $o = Get-CimInstance Win32_OperatingSystem; $c = Get-CimInstance Win32_ComputerSystem; $up = (Get-Date) - $o.LastBootUpTime
  Surf-Pares ([ordered]@{
    'Windows' = "$($o.Caption) ($($o.Version))"; 'Equipo' = "$($c.Manufacturer) $($c.Model)"; 'Procesador' = (Get-CimInstance Win32_Processor | Select-Object -First 1).Name.Trim()
    'Memoria' = "$(Surf-Bytes ($o.FreePhysicalMemory * 1KB)) libres de $(Surf-Bytes ($o.TotalVisibleMemorySize * 1KB))"; 'Gráficos' = (@(Get-CimInstance Win32_VideoController).Name -join ', '); 'Encendido' = "$($up.Days) d $($up.Hours) h $($up.Minutes) min"
  })
}
function procesos([string]$nombre) { Get-Process | Where-Object { !$nombre -or $_.Name -like "*$nombre*" } | Group-Object Name | ForEach-Object { [pscustomobject]@{ App = $_.Name; Procesos = $_.Count; Bytes = ($_.Group | Measure-Object WorkingSet64 -Sum).Sum } } | Sort-Object Bytes -Descending | Select-Object -First 20 App, Procesos, @{ n = 'Memoria'; e = { Surf-Bytes $_.Bytes } } | Format-Table -AutoSize }
function cerrar([string]$nombre) {
  if (!$nombre) { Write-Host 'Di cuál: cerrar notepad'; return }
  $p = @(Get-Process -Name ($nombre -replace '\.exe$', '') -ErrorAction SilentlyContinue); if (!$p.Count) { Write-Host "No hay nada abierto llamado «$nombre»"; return }
  if (Surf-Pregunta "Cerrar $($p.Count) de «$($p[0].Name)»? Lo que no hayas guardado ahí se pierde") { $p | Stop-Process -Force }
}
function servicios([string]$nombre) { Get-Service -ErrorAction SilentlyContinue | Where-Object { if ($nombre) { $_.Name -like "*$nombre*" -or $_.DisplayName -like "*$nombre*" } else { $_.Status -eq 'Running' } } | Sort-Object DisplayName | Format-Table -AutoSize @{ n = 'Estado'; e = { if ($_.Status -eq 'Running') { 'En marcha' } else { 'Detenido' } } }, @{ n = 'Servicio'; e = { $_.DisplayName } }, Name }
function inicio { Get-CimInstance Win32_StartupCommand | Sort-Object Name | Format-Table -AutoSize -Wrap @{ n = 'Nombre'; e = { $_.Name } }, @{ n = 'Comando'; e = { $_.Command } } }
function programas([string]$nombre) {
  Get-ItemProperty 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -and !$_.SystemComponent -and (!$nombre -or $_.DisplayName -like "*$nombre*") } | Sort-Object DisplayName -Unique | Format-Table -AutoSize @{ n = 'Programa'; e = { $_.DisplayName } }, @{ n = 'Versión'; e = { $_.DisplayVersion } }
}
function actualizaciones { Get-HotFix | Sort-Object { if ($_.InstalledOn) { $_.InstalledOn } else { [datetime]::MinValue } } -Descending | Select-Object -First 12 | Format-Table -AutoSize @{ n = 'Código'; e = { $_.HotFixID } }, @{ n = 'Fecha'; e = { if ($_.InstalledOn) { $_.InstalledOn.ToString('d') } } }, @{ n = 'Tipo'; e = { $_.Description } } }
function errores { $e = @(Get-WinEvent -FilterHashtable @{ LogName = 'System', 'Application'; Level = 1, 2; StartTime = (Get-Date).AddDays(-1) } -MaxEvents 15 -ErrorAction SilentlyContinue); if ($e.Count) { $e | Format-Table -Wrap @{ n = 'Hora'; e = { $_.TimeCreated.ToString('HH:mm') }; w = 6 }, @{ n = 'Origen'; e = { $_.ProviderName }; w = 26 }, @{ n = 'Qué pasó'; e = { ("$($_.Message)" -split "`n")[0].Trim() } } } else { Write-Host 'Sin errores en las últimas 24 horas' -ForegroundColor Green } }

# ---- equipo
function bateria {
  $b = @(Get-CimInstance Win32_Battery); if (!$b.Count) { Write-Host 'Este equipo no tiene batería'; return }
  $f = (Get-CimInstance -Namespace root\wmi BatteryFullChargedCapacity -ErrorAction SilentlyContinue | Select-Object -First 1).FullChargedCapacity; $d = (Get-WmiObject -Namespace root\wmi BatteryStaticData -ErrorAction SilentlyContinue | Select-Object -First 1).DesignedCapacity
  $o = [ordered]@{ 'Carga' = "$($b[0].EstimatedChargeRemaining) %" }; if ($f -and $d) { $o['Conserva'] = "$([Math]::Min(100, [Math]::Round($f / $d * 100))) % de su capacidad original" }; Surf-Pares $o
}
function usb { Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.InstanceId -like 'USB*' -and $_.FriendlyName -notmatch 'Hub|Composite|compuesto|concentrador' } | Group-Object FriendlyName | Sort-Object Name | Format-Table -AutoSize @{ n = 'Dispositivo'; e = { $_.Name } }, @{ n = 'Cuántos'; e = { $_.Count } }, @{ n = 'Tipo'; e = { $_.Group[0].Class } } }
function salud { Get-PhysicalDisk | Format-Table -AutoSize @{ n = 'Disco'; e = { $_.FriendlyName } }, @{ n = 'Tipo'; e = { $_.MediaType } }, @{ n = 'Tamaño'; e = { Surf-Bytes $_.Size } }, @{ n = 'Estado'; e = { if ($_.HealthStatus -eq 'Healthy') { 'Sano' } else { "Revisar: $($_.HealthStatus)" } } } }
function reparar { if (Surf-Pregunta 'Revisar y reparar los archivos de Windows? Pide permiso de administrador y tarda unos 10 minutos') { try { Start-Process powershell.exe -Verb RunAs -ArgumentList '-NoExit', '-NoProfile', '-Command', 'sfc /scannow' } catch { Write-Host 'Cancelado' } } }

# ---- disco
function discos { Get-CimInstance Win32_LogicalDisk | Where-Object Size | Format-Table -AutoSize @{ n = 'Disco'; e = { "$($_.DeviceID) $($_.VolumeName)" } }, @{ n = 'Libre'; e = { Surf-Bytes $_.FreeSpace }; a = 'right' }, @{ n = 'Total'; e = { Surf-Bytes $_.Size }; a = 'right' }, @{ n = 'Usado'; e = { $n = [Math]::Round((1 - $_.FreeSpace / $_.Size) * 20); '#' * $n + '.' * (20 - $n) } } }
function grandes([int]$n = 15) { Get-ChildItem -Recurse -File -Force -ErrorAction SilentlyContinue | Sort-Object Length -Descending | Select-Object -First $n | Format-Table -AutoSize @{ n = 'Tamaño'; e = { Surf-Bytes $_.Length }; a = 'right' }, @{ n = 'Archivo'; e = { Resolve-Path -LiteralPath $_.FullName -Relative } } }
function pesan { Get-ChildItem -Directory -Force -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ Carpeta = $_.Name; Bytes = Surf-Tamano $_.FullName } } | Sort-Object Bytes -Descending | Format-Table -AutoSize @{ n = 'Tamaño'; e = { Surf-Bytes $_.Bytes }; a = 'right' }, Carpeta }
function temporales {
  $t = [IO.Path]::GetTempPath(); $old = @(Get-ChildItem -LiteralPath $t -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-2) })
  $n = ($old | Measure-Object Length -Sum).Sum; Write-Host "$($old.Count) archivos de hace más de 2 días, $(Surf-Bytes $n), en $t"; if (!$old.Count) { return }
  if (Surf-Pregunta 'Borrarlos? No pasan por la papelera. Los que estén en uso se quedan') { $ok = 0; foreach ($f in $old) { try { Remove-Item -LiteralPath $f.FullName -Force -ErrorAction Stop; $ok++ } catch { } }; Write-Host "$ok borrados" -ForegroundColor Green }
}
function papelera {
  $i = @((New-Object -ComObject Shell.Application).NameSpace(10).Items()); $n = 0.0; foreach ($x in $i) { $n += $x.Size }
  Write-Host "$($i.Count) elementos, $(Surf-Bytes $n)"; if ($i.Count -and (Surf-Pregunta 'Vaciar la papelera? Ya no se podrán recuperar')) { Clear-RecycleBin -Force -ErrorAction SilentlyContinue; Write-Host 'Vacía' -ForegroundColor Green }
}

# ---- red
function red { foreach ($c in @(Get-NetIPConfiguration | Where-Object { $_.NetAdapter.Status -eq 'Up' })) { Write-Host "`n $($c.InterfaceAlias)" -ForegroundColor Cyan; Surf-Pares ([ordered]@{ 'IP' = ($c.IPv4Address.IPAddress -join ', '); 'Puerta' = ($c.IPv4DefaultGateway.NextHop -join ', '); 'DNS' = (($c.DNSServer | Where-Object AddressFamily -eq 2).ServerAddresses -join ', ') }) }; Write-Host '' }
function ippublica { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072; try { Invoke-RestMethod 'https://api.ipify.org' -TimeoutSec 8 } catch { Write-Host 'Sin respuesta. Revisa tu conexión' } }
function wifi { netsh.exe wlan show interfaces }
function puertos { Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Sort-Object LocalPort -Unique | Format-Table -AutoSize @{ n = 'Puerto'; e = { $_.LocalPort } }, @{ n = 'App'; e = { (Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).Name } }, @{ n = 'Quién llega'; e = { if ($_.LocalAddress -in '127.0.0.1', '::1') { 'Solo este equipo' } else { 'Tu red' } } } }
function conexiones { Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue | Where-Object { $_.RemoteAddress -notin '127.0.0.1', '::1' } | Group-Object OwningProcess | ForEach-Object { [pscustomobject]@{ App = (Get-Process -Id $_.Name -ErrorAction SilentlyContinue).Name; Conexiones = $_.Count; Con = (($_.Group.RemoteAddress | Select-Object -Unique -First 3) -join ', ') } } | Sort-Object Conexiones -Descending | Format-Table -AutoSize }
function probar([string]$sitio = 'google.com') { ping.exe -n 4 ($sitio -replace '^https?://' -replace '/.*$') }
function limpiadns { Clear-DnsClientCache; Write-Host 'Listo' -ForegroundColor Green }

# ---- archivos
function buscar([string]$texto) { if (!$texto) { Write-Host 'Di qué: buscar factura'; return }; Get-ChildItem -Recurse -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name.IndexOf($texto, [StringComparison]::OrdinalIgnoreCase) -ge 0 } | Select-Object -First 200 | ForEach-Object { Resolve-Path -LiteralPath $_.FullName -Relative } }
function contiene([string]$texto) { if (!$texto) { Write-Host 'Di qué: contiene hola'; return }; Get-ChildItem -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Length -lt 5MB -and $_.Extension -match '^\.(txt|md|json|js|ts|css|html?|xml|csv|log|ini|cfg|conf|ya?ml|py|ps1|bat|cmd|sql|srt)$' } | Select-String -SimpleMatch -Pattern $texto -ErrorAction SilentlyContinue | Select-Object -First 100 | ForEach-Object { $s = $_.Line.Trim(); Write-Host "$(Resolve-Path -LiteralPath $_.Path -Relative):$($_.LineNumber)  " -ForegroundColor DarkCyan -NoNewline; Write-Host $s.Substring(0, [Math]::Min(120, $s.Length)) } }
function recientes([int]$dias = 1) { $d = (Get-Date).Date.AddDays(1 - $dias); Get-ChildItem -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -ge $d } | Sort-Object LastWriteTime -Descending | Select-Object -First 60 | Format-Table -AutoSize @{ n = 'Cambió'; e = { $_.LastWriteTime.ToString('dd/MM HH:mm') } }, @{ n = 'Archivo'; e = { Resolve-Path -LiteralPath $_.FullName -Relative } } }
function huella([string]$archivo) { if ($archivo) { (Get-FileHash -LiteralPath $archivo -Algorithm SHA256).Hash.ToLower() } else { Write-Host 'Di cuál: huella foto.jpg' } }
function arbol { tree.com }
function abrir([string]$ruta = '.') { Invoke-Item -LiteralPath $ruta }

# ---- extras
function contrasena([int]$largo = 20) {
  $a = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!#$%&*+-=?@_'; $r = [Security.Cryptography.RandomNumberGenerator]::Create(); $b = New-Object byte[] 1; $s = ''
  while ($s.Length -lt [Math]::Max(8, [Math]::Min(128, $largo))) { $r.GetBytes($b); if ($b[0] -lt 256 - 256 % $a.Length) { $s += $a[$b[0] % $a.Length] } } # no letter comes up more than another
  $s
}
function admin { try { Start-Process powershell.exe -Verb RunAs -ArgumentList '-NoExit', '-Command', "Set-Location -LiteralPath '$($PWD.ProviderPath -replace '''', '''''')'" } catch { Write-Host 'Cancelado' } }
Surf-Portada
