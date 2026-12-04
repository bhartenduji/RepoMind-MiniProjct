[CmdletBinding()]
param([switch]$NoBrowser)
$ErrorActionPreference='Stop'
$Root=[IO.Path]::GetFullPath($PSScriptRoot);$Backend=Join-Path $Root 'backend';$Frontend=Join-Path $Root 'frontend'
$Python=Join-Path $Root '.venv\Scripts\python.exe';$Vite=Join-Path $Frontend 'node_modules\vite\bin\vite.js'
$StateDir=Join-Path $env:LOCALAPPDATA 'RepoMind\Runtime';$LogDir=Join-Path $env:LOCALAPPDATA 'RepoMind\Logs';$StateFile=Join-Path $StateDir 'processes.json'
New-Item -ItemType Directory -Force -Path $StateDir,$LogDir|Out-Null
function PortFree([int]$n){$l=$null;try{$l=[Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,$n);$l.Start();return $true}catch{return $false}finally{if($l){$l.Stop()}}}
function ApiOk([int]$n){try{$b="http://127.0.0.1:$n";$o=Invoke-RestMethod "$b/openapi.json" -TimeoutSec 8;if($o.info.title -notmatch 'RepoMind'){return $false};$authStatus=Invoke-RestMethod "$b/api/v1/auth/status" -TimeoutSec 8;return ($null -ne $authStatus.providers)}catch{return $false}}
function UiOk([int]$n){try{$r=Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$n/" -TimeoutSec 4;return ($r.StatusCode -eq 200 -and [string]$r.Content -match '(?is)<title>[^<]*RepoMind')}catch{return $false}}
function EnvVal($name,$fallback){$f=Join-Path $Backend '.env';if(Test-Path $f){foreach($line in Get-Content $f){if($line -match ('^\s*'+[regex]::Escape($name)+'\s*=\s*(.*?)\s*$')){$v=$Matches[1].Trim();if($v.Length -ge 2 -and (($v.StartsWith('"') -and $v.EndsWith('"')) -or ($v.StartsWith("'") -and $v.EndsWith("'")))){$v=$v.Substring(1,$v.Length-2)};return $v}}};return $fallback}
function StateEntry($p,$role,$port){$path=$null;$start=$null;try{$x=Get-Process -Id $p.Id -ErrorAction Stop;$path=$x.Path;$start=$x.StartTime.ToUniversalTime().ToString('o')}catch{};[pscustomobject]@{role=$role;port=$port;processId=[int]$p.Id;executable=$path;startedUtc=$start;owned=$true}}
function Reused($role,$port){[pscustomobject]@{role=$role;port=$port;processId=$null;executable=$null;startedUtc=$null;owned=$false}}
function SaveState($be,$fe,$bp,$fp){$s=[ordered]@{projectRoot=$Root;backendPort=$bp;frontendPort=$fp;backend=$be;frontend=$fe};[IO.File]::WriteAllText($StateFile,(ConvertTo-Json $s -Depth 5),(New-Object Text.UTF8Encoding($false)))}
function ExistingEntry($role,$port){$listenerPid=$null;try{$c=Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction Stop|Select-Object -First 1;if($c){$listenerPid=[int]$c.OwningProcess}}catch{};$path=$null;$started=$null;$owned=$false;if($listenerPid -gt 4){try{$x=Get-Process -Id $listenerPid -ErrorAction Stop;$path=$x.Path;$started=$x.StartTime.ToUniversalTime().ToString('o');$owned=(-not [string]::IsNullOrWhiteSpace([string]$path) -and -not [string]::IsNullOrWhiteSpace([string]$started))}catch{}};[pscustomobject]@{role=$role;port=$port;processId=$listenerPid;executable=$path;startedUtc=$started;owned=$owned}}
function Test-Python([string]$Executable, [string]$Code) {
    if (!(Test-Path -LiteralPath $Executable -PathType Leaf)) { return $false }
    $ErrorActionPreference = 'Continue'
    & $Executable -c $Code *> $null
    return ($LASTEXITCODE -eq 0)
}

function Initialize-BackendEnvironment {
    $venv = Join-Path $Root '.venv'
    $versionCheck = 'import sys; sys.exit(sys.version_info < (3, 10))'
    $importCheck = 'import fastapi, uvicorn, sqlalchemy, aiosqlite, numpy, sklearn, faiss, torch, neo4j, sentence_transformers; from app.main import app'
    Push-Location $Backend
    try {
        if (!(Test-Python $Python $versionCheck)) {
            $basePython = $null
            $launcher = Get-Command py.exe -ErrorAction SilentlyContinue
            if ($launcher) {
                try {
                    $basePython = & $launcher.Source -3 -c 'import sys; print(sys.executable)' 2>$null |
                        Select-Object -Last 1
                } catch {}
            }
            if (!$basePython -or !(Test-Python $basePython $versionCheck)) {
                $candidate = Get-Command python.exe -ErrorAction SilentlyContinue
                if ($candidate) { $basePython = $candidate.Source }
            }
            if (!$basePython -or !(Test-Python $basePython $versionCheck)) {
                throw 'Python 3.10 or newer is required. Install Python for Windows and run start_all.bat again.'
            }
            if (Test-Path -LiteralPath $venv) {
                $backup = '.venv.backup-' + (Get-Date -Format 'yyyyMMdd-HHmmssfff')
                Rename-Item -LiteralPath $venv -NewName $backup
                Write-Host "[RepoMind] Saved the unusable Python environment as $backup."
            }
            Write-Host '[RepoMind] Creating a Python environment on this computer.'
            & $basePython -m venv $venv
            if ($LASTEXITCODE -ne 0) { throw 'Could not create the local Python environment.' }
        }
        if (!(Test-Python $Python $importCheck)) {
            Write-Host '[RepoMind] Installing the project dependencies into .venv.'
            & $Python -m pip install --disable-pip-version-check -e .
            if ($LASTEXITCODE -ne 0) { throw 'Backend dependencies could not be installed. Check the pip error above, then run start_all.bat again.' }
            & $Python -c $importCheck
            if ($LASTEXITCODE -ne 0) { throw 'Backend imports still fail. Check the Python error above.' }
        }
    } finally {
        Pop-Location
    }
}

function Get-LocalNeo4jPort {
    $value = $env:NEO4J_URI
    if ($null -eq $value) { $value = EnvVal 'NEO4J_URI' '' }
    $uri = $null
    if (![Uri]::TryCreate($value, [UriKind]::Absolute, [ref]$uri)) { return }
    if (!$uri.IsLoopback -or $uri.Scheme -notmatch '^(bolt|neo4j)(\+s|\+ssc)?$') { return }
    if ($uri.Port -eq -1) { return 7687 }
    return $uri.Port
}

function Start-ExistingNeo4j([string]$Docker, [int]$BoltPort) {
    $ErrorActionPreference = 'Continue'
    $composeFile = Join-Path $Root 'docker-compose.yml'
    $containers = @(& $Docker compose --project-directory $Root -f $composeFile --profile neo4j ps --all --quiet neo4j 2>$null)
    $containers += 'repotest-graph-neo4j-1'

    foreach ($container in $containers) {
        $info = & $Docker inspect --type container --format '{{.Name}} {{.State.Running}} {{json .HostConfig.PortBindings}}' $container 2>$null
        if ($LASTEXITCODE -ne 0 -or !$info) { continue }
        $name, $running, $published = $info -split ' ', 3
        $bindings = ConvertFrom-Json -InputObject $published
        $match = $bindings.'7687/tcp' | Where-Object {
            $_.HostPort -eq [string]$BoltPort -and $_.HostIp -in @('', '127.0.0.1', '0.0.0.0', '::1', '::')
        }
        if (!$match) { continue }
        if ($running -eq 'true') { return }

        Write-Host "[RepoMind] Starting existing Neo4j container $($name.TrimStart('/'))."
        & $Docker start $container | Out-Null
        if ($LASTEXITCODE -ne 0) { Write-Warning 'The existing Neo4j container did not start. Check Docker and workspace service health.' }
        return
    }
    Write-Warning "No existing RepoMind Neo4j container publishes local Bolt port $BoltPort. Check the configured URI and Docker container."
}

function Initialize-OptionalServices {
    $ErrorActionPreference = 'Continue'
    $command = Get-Command docker.exe -ErrorAction SilentlyContinue
    $docker = if ($command) { $command.Source } else { Join-Path $env:ProgramFiles 'Docker\Docker\resources\bin\docker.exe' }
    if (!(Test-Path -LiteralPath $docker -PathType Leaf)) {
        Write-Warning 'Docker is unavailable. Workspace and sign-in can start. Docker verification requires Docker.'
        return
    }
    $version = & $docker info --format '{{.ServerVersion}}' 2>$null | Select-Object -First 1
    if (!$version) {
        Start-Process -FilePath $docker -ArgumentList @('desktop', 'start') -WindowStyle Hidden
        Write-Warning 'Docker Desktop startup requested. RepoMind is continuing while the engine starts.'
        return $docker
    }
    Write-Host "[RepoMind] Docker Engine ready ($version)."
    $boltPort = Get-LocalNeo4jPort
    if ($boltPort) { Start-ExistingNeo4j $docker $boltPort }
}

function Wait-ForLocalNeo4j([string]$Docker) {
    $boltPort = Get-LocalNeo4jPort
    if (!$boltPort) { return }
    $ErrorActionPreference = 'Continue'
    $deadline = (Get-Date).AddSeconds(45)
    do {
        $version = & $Docker info --format '{{.ServerVersion}}' 2>$null | Select-Object -First 1
        if ($version) {
            Start-ExistingNeo4j $Docker $boltPort
            return
        }
        Start-Sleep -Seconds 3
    } while ((Get-Date) -lt $deadline)
    Write-Warning 'Docker Desktop is still starting. Run the launcher again once the engine is ready to recover the local Neo4j container.'
}

try{
 if(!(Test-Path (Join-Path $Backend 'app\main.py'))){throw 'RepoMind backend is missing.'}
 if(!(Test-Path $Vite) -or !(Test-Path (Join-Path $Frontend 'package.json'))){throw 'Frontend dependencies are missing. Run npm ci in the frontend directory, then run start_all.bat again.'}
 $nc=Get-Command node.exe -ErrorAction SilentlyContinue;if(!$nc){$nc=Get-Command node -ErrorAction SilentlyContinue};if(!$nc){throw 'Node.js not found.'};$Node=$nc.Source
 $env:HF_HUB_OFFLINE='1';$env:TRANSFORMERS_OFFLINE='1';$env:HF_HUB_DISABLE_TELEMETRY='1'
 Initialize-BackendEnvironment
 $pendingDocker = Initialize-OptionalServices
 $auth=(EnvVal 'AUTH_REQUIRED' 'false').ToLowerInvariant();if($auth -notin @('true','false')){throw 'AUTH_REQUIRED must be true or false in backend/.env.'}
 $old=$null;if(Test-Path $StateFile){try{$old=Get-Content $StateFile -Raw|ConvertFrom-Json}catch{}}
 $bp=$null;$beRun=$false;$list=@();if($old.backendPort){$list+=[int]$old.backendPort};$list+=8000..8099
 foreach($n in ($list|Select-Object -Unique)){if(ApiOk $n){$bp=$n;$beRun=$true;break};if(PortFree $n){$bp=$n;break}};if(!$bp){throw 'No safe backend port in 8000-8099.'}
 $fp=$null;$feRun=$false;$list=@();if($old.frontendPort){$list+=[int]$old.frontendPort};$list+=5176..5199
 foreach($n in ($list|Select-Object -Unique)){if(UiOk $n){$fp=$n;$feRun=$true;break};if(PortFree $n){$fp=$n;break}};if(!$fp){throw 'No safe frontend port in 5176-5199.'}
 $bu="http://127.0.0.1:$bp";$fu="http://127.0.0.1:$fp";$be=Reused backend $bp;if($beRun){$be=ExistingEntry backend $bp};$fe=Reused frontend $fp;$stamp=Get-Date -Format 'yyyyMMdd-HHmmss'
 if(!$beRun){$vars=@{API_HOST='127.0.0.1';API_PORT=[string]$bp;AUTH_ORIGIN=$fu;AUTH_REQUIRED=$auth;HF_HUB_OFFLINE='1';TRANSFORMERS_OFFLINE='1';HF_HUB_DISABLE_TELEMETRY='1'};foreach($k in $vars.Keys){[Environment]::SetEnvironmentVariable($k,[string]$vars[$k],'Process')};$out=Join-Path $LogDir "backend-$stamp.out.log";$err=Join-Path $LogDir "backend-$stamp.err.log";$p=Start-Process -FilePath $Python -ArgumentList "-m uvicorn app.main:app --host 127.0.0.1 --port $bp" -WorkingDirectory $Backend -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err -PassThru;$be=StateEntry $p backend $bp;SaveState $be $fe $bp $fp;Write-Host "[RepoMind] Started original backend PID $($p.Id).";$end=(Get-Date).AddSeconds(120);while((Get-Date)-lt $end){if(ApiOk $bp){$beRun=$true;break};if(!(Get-Process -Id $p.Id -ErrorAction SilentlyContinue)){break};Start-Sleep 2};if(!$beRun){throw "Backend health failed; inspect $LogDir"}}
 else{Write-Host "[RepoMind] Reusing backend $bu."}
 if($feRun){if(!(ApiOk $fp)){throw "Existing RepoMind frontend at $fu has a proxy failure; no duplicate started."};$fe=ExistingEntry frontend $fp}
 else{$vars=@{REPOMIND_API_ORIGIN=$bu;VITE_API_BASE_URL='/api/v1';AUTH_ORIGIN=$fu;HF_HUB_OFFLINE='1';TRANSFORMERS_OFFLINE='1';HF_HUB_DISABLE_TELEMETRY='1'};foreach($k in $vars.Keys){[Environment]::SetEnvironmentVariable($k,[string]$vars[$k],'Process')};$out=Join-Path $LogDir "frontend-$stamp.out.log";$err=Join-Path $LogDir "frontend-$stamp.err.log";$args=('"{0}" --host 127.0.0.1 --port {1} --strictPort --configLoader runner' -f $Vite,$fp);$p=Start-Process -FilePath $Node -ArgumentList $args -WorkingDirectory $Frontend -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err -PassThru;$fe=StateEntry $p frontend $fp;SaveState $be $fe $bp $fp;$end=(Get-Date).AddSeconds(60);$ok=$false;while((Get-Date)-lt $end){if(ApiOk $fp){$ok=$true;break};if(!(Get-Process -Id $p.Id -ErrorAction SilentlyContinue)){break};Start-Sleep 2};if(!$ok){throw "Frontend API proxy failed; inspect $LogDir"}}
 SaveState $be $fe $bp $fp;Write-Host "[RepoMind] AUTH_REQUIRED=$auth";Write-Host "[RepoMind] Backend: $bu";Write-Host "[RepoMind] Frontend: $fu";if(!$NoBrowser){Start-Process $fu}
 if ($pendingDocker) { Wait-ForLocalNeo4j $pendingDocker }
 exit 0
}catch{Write-Host "[RepoMind][ERROR] $($_.Exception.Message)" -ForegroundColor Red;exit 1}
