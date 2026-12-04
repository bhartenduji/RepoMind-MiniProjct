[CmdletBinding(SupportsShouldProcess=$true,ConfirmImpact='Medium')]
param()
$ErrorActionPreference='Stop'
$f=Join-Path $env:LOCALAPPDATA 'RepoMind\Runtime\processes.json'
if(!(Test-Path -LiteralPath $f)){Write-Host '[RepoMind] No launcher-owned process state found.';exit 0}
try{$s=Get-Content -LiteralPath $f -Raw|ConvertFrom-Json}catch{Write-Host '[RepoMind] State is unreadable; nothing stopped.';exit 1}
$pending=$false
foreach($role in @('frontend','backend')){
 $e=$s.$role;if(!$e -or !$e.owned -or !$e.processId){continue}
 $p=Get-Process -Id ([int]$e.processId) -ErrorAction SilentlyContinue;if(!$p){continue}
 $ok=$true
 try{$a=[IO.Path]::GetFullPath([string]$e.executable);$b=[IO.Path]::GetFullPath([string]$p.Path);if(![string]::Equals($a,$b,[StringComparison]::OrdinalIgnoreCase)){$ok=$false};$t=[DateTime]::Parse([string]$e.startedUtc).ToUniversalTime();if([Math]::Abs(($p.StartTime.ToUniversalTime()-$t).TotalSeconds)-gt 5){$ok=$false}}catch{$ok=$false}
 if(!$ok){Write-Host "[RepoMind] Skipped PID $($e.processId): identity differs.";$pending=$true;continue}
 $target="RepoMind $role PID $($e.processId) port $($e.port)"
 if($PSCmdlet.ShouldProcess($target,'Stop verified process')){try{Stop-Process -Id ([int]$e.processId) -ErrorAction Stop;Write-Host "[RepoMind] Stopped $target."}catch{$pending=$true}}else{$pending=$true}
}
if($WhatIfPreference){Write-Host '[RepoMind] WhatIf: no process or state changed.';exit 0}
if(!$pending){Remove-Item -LiteralPath $f -Force;Write-Host '[RepoMind] App processes stopped; Docker, Neo4j and project data remain running.'}else{Write-Host '[RepoMind] Some processes skipped; state retained.'}
