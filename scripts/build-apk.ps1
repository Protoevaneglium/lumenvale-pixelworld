param(
    [switch]$Skyrail,
    [string]$DebugKeystore
)

$ErrorActionPreference = "Stop"

# Lumenvale Android APK Builder (Zero Gradle overhead — uses Android SDK build-tools directly!)
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

# Auto-detect JDK (Android Studio JBR or JAVA_HOME)
$JavaHome = $env:JAVA_HOME
if (-not $JavaHome -or -not (Test-Path (Join-Path $JavaHome "bin\javac.exe"))) {
    $StudioJbr = "C:\Program Files\Android\Android Studio\jbr"
    if (Test-Path (Join-Path $StudioJbr "bin\javac.exe")) {
        $JavaHome = $StudioJbr
    }
}
if (-not $JavaHome) { throw "Could not find JDK. Set JAVA_HOME or install Android Studio." }

# Auto-detect Android SDK
$SdkDir = $env:ANDROID_HOME
if (-not $SdkDir -or -not (Test-Path $SdkDir)) {
    foreach ($candidate in @(
        "$env:USERPROFILE\Documents\SDK",
        "$env:LOCALAPPDATA\Android\Sdk"
    )) {
        if (Test-Path $candidate) { $SdkDir = $candidate; break }
    }
}
if (-not $SdkDir) { throw "Could not find Android SDK. Set ANDROID_HOME." }

$BuildTools = Get-ChildItem (Join-Path $SdkDir "build-tools") -Directory | Sort-Object Name -Descending | Select-Object -First 1
$Platform = Get-ChildItem (Join-Path $SdkDir "platforms") -Directory | Where-Object { $_.Name -match '^android-\d+$' } | Sort-Object Name -Descending | Select-Object -First 1

$Aapt2 = Join-Path $BuildTools.FullName "aapt2.exe"
$D8 = Join-Path $BuildTools.FullName "d8.bat"
$ZipAlign = Join-Path $BuildTools.FullName "zipalign.exe"
$ApkSigner = Join-Path $BuildTools.FullName "apksigner.bat"
$AndroidJar = Join-Path $Platform.FullName "android.jar"
$Javac = Join-Path $JavaHome "bin\javac.exe"
$Keytool = Join-Path $JavaHome "bin\keytool.exe"

Write-Host "==> Using JDK: $JavaHome" -ForegroundColor Cyan
Write-Host "==> Using SDK: $SdkDir ($($Platform.Name) / build-tools $($BuildTools.Name))" -ForegroundColor Cyan

# 1. Build fresh Vite web bundle
Write-Host "==> Building Vite web app..." -ForegroundColor Yellow
npm run build
if ($LASTEXITCODE -ne 0) { throw "Vite build failed" }

# 2. Prepare staging directories
$BuildDir = Join-Path $RepoRoot "android\build"
$WebAssetsDir = Join-Path $BuildDir "assets\web"
$GenDir = Join-Path $BuildDir "gen"
$ObjDir = Join-Path $BuildDir "obj"
$DexDir = Join-Path $BuildDir "dex"
$ResFlat = Join-Path $BuildDir "res.zip"
$UnalignedApk = Join-Path $BuildDir "lumenvale-unaligned.apk"
$AlignedApk = Join-Path $BuildDir "lumenvale-aligned.apk"
$OutDir = Join-Path $RepoRoot "releases"
$FinalApk = Join-Path $OutDir "lumenvale-debug.apk"

if (Test-Path $BuildDir) { Remove-Item -Recurse -Force $BuildDir }
New-Item -ItemType Directory -Force -Path $WebAssetsDir, $GenDir, $ObjDir, $DexDir, $OutDir | Out-Null

# Copy Vite dist into assets/web
Copy-Item -Recurse -Force (Join-Path $RepoRoot "dist\*") $WebAssetsDir

# 3. Compile Android resources with aapt2
Write-Host "==> Compiling Android resources..." -ForegroundColor Yellow
& $Aapt2 compile --dir (Join-Path $RepoRoot "android\res") -o $ResFlat
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

# 4. Link resources + manifest into APK skeleton and generate R.java
Write-Host "==> Linking APK resources..." -ForegroundColor Yellow
$ManifestPath = Join-Path $RepoRoot "android\AndroidManifest.xml"
if ($Skyrail) {
    # Keep the preview app ID so this package can coexist with the original.
    $Manifest = [IO.File]::ReadAllText($ManifestPath)
    $Manifest = $Manifest.Replace('package="com.lumenvale.pixelworld"', 'package="com.lumenvale.pixelworld.preview"')
    $Manifest = $Manifest.Replace('@string/app_name', '@string/skyrail_name')
    $ManifestPath = Join-Path $BuildDir "AndroidManifest.xml"
    [IO.File]::WriteAllText($ManifestPath, $Manifest)
}
& $Aapt2 link `
    -o $UnalignedApk `
    -I $AndroidJar `
    --manifest $ManifestPath `
    --java $GenDir `
    $ResFlat
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

# 5. Compile Java sources targeting Java 11 bytecode (clean compatibility with Android d8)
Write-Host "==> Compiling Java sources..." -ForegroundColor Yellow
$JavaFiles = @(
    (Get-ChildItem -Recurse -Filter "*.java" (Join-Path $RepoRoot "android\src")).FullName
    (Get-ChildItem -Recurse -Filter "*.java" $GenDir).FullName
)
& $Javac --release 11 -classpath $AndroidJar -d $ObjDir $JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

# 6. Convert JVM class files to Dalvik DEX bytecode
Write-Host "==> Converting bytecode to DEX (d8)..." -ForegroundColor Yellow
$env:JAVA_HOME = $JavaHome
$ClassFiles = (Get-ChildItem -Recurse -Filter "*.class" $ObjDir).FullName
& $D8 --min-api 26 --lib $AndroidJar --output $DexDir $ClassFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

# 7. Inject classes.dex + forward-slash web assets into APK archive
Write-Host "==> Packaging classes.dex & web assets (forward-slash paths)..." -ForegroundColor Yellow
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($UnalignedApk, [System.IO.Compression.ZipArchiveMode]::Update)
try {
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $zip,
        (Join-Path $DexDir "classes.dex"),
        "classes.dex",
        [System.IO.Compression.CompressionLevel]::Optimal
    ) | Out-Null

    $WebRootFull = (Resolve-Path $WebAssetsDir).Path
    Get-ChildItem -Recurse -File $WebAssetsDir | ForEach-Object {
        $rel = $_.FullName.Substring($WebRootFull.Length).TrimStart('\', '/').Replace('\', '/')
        $entryPath = "assets/web/$rel"
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $zip,
            $_.FullName,
            $entryPath,
            [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
    }
} finally {
    $zip.Dispose()
}

# 8. Zipalign APK
Write-Host "==> Aligning APK..." -ForegroundColor Yellow
& $ZipAlign -f -p 4 $UnalignedApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

# 9. Sign APK with local Android debug keystore (auto-created if missing)
if ($DebugKeystore) {
    $DebugKeystore = (Resolve-Path -LiteralPath $DebugKeystore).Path
} else {
    $DebugKeystore = Join-Path $env:USERPROFILE ".android\debug.keystore"
}
if (-not (Test-Path $DebugKeystore)) {
    Write-Host "==> Generating Android debug keystore..." -ForegroundColor Yellow
    New-Item -ItemType Directory -Force -Path (Split-Path $DebugKeystore) | Out-Null
    & $Keytool -genkey -v -keystore $DebugKeystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US"
}

Write-Host "==> Signing APK..." -ForegroundColor Yellow
& $ApkSigner sign `
    --ks $DebugKeystore `
    --ks-key-alias androiddebugkey `
    --ks-pass pass:android `
    --key-pass pass:android `
    --out $FinalApk `
    $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed" }

& $ApkSigner verify --print-certs $FinalApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

$SizeKb = [math]::Round((Get-Item $FinalApk).Length / 1KB, 1)
Write-Host "`nSUCCESS! Built & signed Android APK: $FinalApk ($SizeKb KB)" -ForegroundColor Green
