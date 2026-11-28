# ===================================================================
#  Prova dell'app compilata PRIMA della build ufficiale:
#  1. compila in modalita' rilascio senza installer (piu' veloce)
#  2. apre looplab.exe con dati di prova in D:\.cache\looplab\build-data
#  Serve a scoprire problemi che dai sorgenti non si vedono
#  (FFmpeg mancante nel pacchetto, regola di sicurezza CSP, avvio...).
#  Non servono la chiave di firma ne' NSIS.
#
#  -Collaudo: build per le prove automatiche. Ha un identificativo suo,
#  quindi si apre anche con la Looplab di tutti i giorni aperta, usa
#  dati puliti in D:\.cache\looplab\collaudo-data e apre la porta di
#  debug 9224 (CDP) per guidarla. Non aspetta la chiusura dell'app.
# ===================================================================
param([switch]$Collaudo)

. "$PSScriptRoot\config.ps1"
. "$PSScriptRoot\release-config.ps1"
$Host.UI.RawUI.WindowTitle = 'Looplab - prova build'

Assert-Ffmpeg
$configFile = New-ReleaseConfig $false
if ($Collaudo) {
    # Own identifier: its own single-instance lock and nothing shared with the everyday copy
    $config = Get-Content $configFile -Raw | ConvertFrom-Json -AsHashtable
    $config.identifier = 'com.thenexbit.looplab.prova'
    $config | ConvertTo-Json -Depth 10 | Set-Content $configFile
}
Invoke-Step 'Compilazione di prova' { npx tauri build --no-bundle --config $configFile }

$exe = Join-Path $ReleaseDir 'looplab.exe'
if ($Collaudo) {
    $data = 'D:\.cache\looplab\collaudo-data'
    Remove-Item $data -Recurse -Force -ErrorAction SilentlyContinue
    $env:LOOPLAB_DATA_DIR = $data
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9224'
    $app = Start-Process $exe -PassThru
    Write-Host "`nAvviata $exe (processo $($app.Id)), CDP sulla porta 9224"
    Write-Host "Dati di prova puliti: $data"
    return
}

$env:LOOPLAB_DATA_DIR = 'D:\.cache\looplab\build-data'
Write-Host "`nAvvio $exe"
Write-Host "Dati di prova: $env:LOOPLAB_DATA_DIR"
Write-Host 'Chiudi l''app per terminare.'
& $exe
