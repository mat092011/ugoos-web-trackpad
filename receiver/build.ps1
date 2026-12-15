param(
    [string]$Sdk = $env:ANDROID_HOME,
    [string]$Jdk = $env:JAVA_HOME
)
$ErrorActionPreference = 'Stop'
if (!$Sdk) { $Sdk = Join-Path $env:LOCALAPPDATA 'ugoos-web-trackpad\android-tools\sdk' }
if (!$Jdk) {
    $cachedJdk = Join-Path $env:LOCALAPPDATA 'ugoos-web-trackpad\android-tools\jdk17'
    if (Test-Path -LiteralPath "$cachedJdk\bin\javac.exe") { $Jdk = $cachedJdk }
    else { $Jdk = Split-Path (Split-Path (Get-Command javac.exe -ErrorAction Stop).Source) }
}
$tools = Join-Path $Sdk 'build-tools\35.0.0'
$androidJar = Join-Path $Sdk 'platforms\android-35\android.jar'
$javaBin = Join-Path $Jdk 'bin'
$env:JAVA_HOME = $Jdk
$web = Join-Path (Split-Path $PSScriptRoot) 'web'
$buildDir = Join-Path $PSScriptRoot 'build'
$stage = Join-Path $buildDir ([guid]::NewGuid().ToString('N'))
$dist = Join-Path $PSScriptRoot 'dist'
$sign = Join-Path $env:LOCALAPPDATA 'ugoos-web-trackpad\signing'
$keyFile = Join-Path $sign 'receiver.p12'
$passFile = Join-Path $sign 'receiver.pass'
foreach ($dir in $stage,"$stage\assets","$stage\classes","$stage\dex",$dist,$sign) {
    [void](New-Item -ItemType Directory -Force -Path $dir)
}
function Run([string]$exe, [string[]]$arguments) {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "Build tool failed ($LASTEXITCODE): $exe" }
}
function MavenJar([string]$path, [string]$sha256) {
    $cache = New-Item -ItemType Directory -Force -Path "$buildDir\dependencies"
    $file = Join-Path $cache.FullName ([IO.Path]::GetFileName($path))
    if (!(Test-Path -LiteralPath $file) -or (Get-FileHash -LiteralPath $file).Hash -ne $sha256) {
        $download = Join-Path $stage ([IO.Path]::GetFileName($path))
        Invoke-WebRequest -Uri "https://repo.maven.apache.org/maven2/$path" -OutFile $download
        if ((Get-FileHash -LiteralPath $download).Hash -ne $sha256) { throw "Incorrect checksum for $path" }
        Copy-Item -LiteralPath $download -Destination $file -Force
    }
    return $file
}
try {
    $jmdns = MavenJar 'org/jmdns/jmdns/3.6.5/jmdns-3.6.5.jar' 'D20CFF6EE19A30C0F3AD7C0A0FE74652F0D0D7293E987D726989CDEF66AE08AF'
    $slf4j = MavenJar 'org/slf4j/slf4j-api/2.0.7/slf4j-api-2.0.7.jar' '5D6298B93A1905C32CDA6478808AC14C2D4A47E91535E53C41F7FEEB85D946F4'
    $qr = MavenJar 'io/nayuki/qrcodegen/1.8.0/qrcodegen-1.8.0.jar' '1D1AEF3CAEA19387E7DD8034835054BAB83DB57A02B69CFC6DBC849746F0BE21'
    foreach ($name in 'index.html','receiver.js','receiver.css','touch-gestures.js','controls.js','connection.js','style.css',
            'manrope.woff2','manrope-bold.woff2','manrope-extra.woff2','tv.html','tv.css','tv.js') {
        Copy-Item -LiteralPath (Join-Path $web $name) -Destination "$stage\assets"
    }
    Run "$tools\aapt2.exe" @('compile','--dir',"$PSScriptRoot\res",'-o',"$stage\res.zip")
    Run "$tools\aapt2.exe" @('link','-o',"$stage\base.apk",'-I',$androidJar,'--manifest',"$PSScriptRoot\AndroidManifest.xml",'-A',"$stage\assets","$stage\res.zip")
    $sources = @(Get-ChildItem -LiteralPath "$PSScriptRoot\src" -Filter '*.java' | ForEach-Object FullName)
    Run "$javaBin\javac.exe" (@('-encoding','UTF-8','--release','8','-classpath',"$androidJar;$jmdns;$slf4j;$qr",'-d',"$stage\classes") + $sources)
    Run "$javaBin\jar.exe" @('cf',"$stage\classes.jar",'-C',"$stage\classes",'.')
    Run "$tools\d8.bat" @('--release','--min-api','30','--lib',$androidJar,'--output',"$stage\dex","$stage\classes.jar",$jmdns,$slf4j,$qr)
    # jar uses standard ZIP separators for nested license paths on Windows.
    Copy-Item -LiteralPath "$PSScriptRoot\licenses" -Destination "$stage\assets" -Recurse
    Copy-Item -LiteralPath "$PSScriptRoot\..\LICENSE" -Destination "$stage\assets\licenses\WiFiTrackpad-MIT.txt"
    Run "$javaBin\jar.exe" @('uf',"$stage\base.apk",'-C',"$stage\dex",'classes.dex','-C',$stage,'assets/licenses')
    Run "$tools\zipalign.exe" @('-f','4',"$stage\base.apk","$stage\aligned.apk")
    if (!(Test-Path -LiteralPath $passFile) -and !(Test-Path -LiteralPath $keyFile)) {
        $bytes = New-Object byte[] 32
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        [IO.File]::WriteAllText($passFile, [Convert]::ToBase64String($bytes))
    }
    $env:TRACKPAD_SIGN_PASS = [IO.File]::ReadAllText($passFile).Trim()
    if (!(Test-Path -LiteralPath $keyFile)) {
        Run "$javaBin\keytool.exe" @('-genkeypair','-keystore',$keyFile,'-storetype','PKCS12','-storepass:env','TRACKPAD_SIGN_PASS','-keypass:env','TRACKPAD_SIGN_PASS','-alias','receiver','-keyalg','RSA','-keysize','3072','-validity','10000','-dname','CN=Home Wi-Fi Trackpad')
    }
    Run "$tools\apksigner.bat" @('sign','--ks',$keyFile,'--ks-key-alias','receiver','--ks-pass','env:TRACKPAD_SIGN_PASS','--out',"$stage\WiFiTrackpad.apk","$stage\aligned.apk")
    Run "$tools\apksigner.bat" @('verify','--verbose',"$stage\WiFiTrackpad.apk")
    Copy-Item -LiteralPath "$stage\WiFiTrackpad.apk" -Destination "$dist\WiFiTrackpad.apk" -Force
    Write-Output "$dist\WiFiTrackpad.apk"
} finally {
    Remove-Item Env:TRACKPAD_SIGN_PASS -ErrorAction SilentlyContinue
    $resolvedStage = (Resolve-Path -LiteralPath $stage).Path
    $resolvedBuild = (Resolve-Path -LiteralPath $buildDir).Path
    if ([IO.Path]::GetDirectoryName($resolvedStage) -eq $resolvedBuild) {
        Remove-Item -LiteralPath $resolvedStage -Recurse -Force
    }
}
