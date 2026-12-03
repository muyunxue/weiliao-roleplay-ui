# ============================================================
# 构建脚本（离线构建，不依赖 Gradle）
# 需要环境变量 / 变量：
#   ANDROID_SDK_HOME   Android SDK 路径（含 build-tools/36.0.0 与 platforms/android-37.0）
#   JAVA_HOME          JDK 11+（脚本用 javac --release 11）
#   node / python      需在 PATH 中
# 中间文件默认放在临时目录（可用 WEILIAO_ASCII_WORK 覆盖）
# ============================================================
$Ascii = if ($env:WEILIAO_ASCII_WORK) { $env:WEILIAO_ASCII_WORK } else { Join-Path $env:TEMP "weiliao-build-src" }
﻿# ============================================================
#  微聊 APK 构建脚本（离线：aapt2 + javac + d8 + zipalign + apksigner）
#  用法： powershell -File tools\build.ps1
# ============================================================
$ErrorActionPreference = "Continue"

$Root       = Split-Path -Parent $PSScriptRoot
$Sdk        = if ($env:ANDROID_SDK_HOME) { $env:ANDROID_SDK_HOME } else { "C:\Android\sdk" }
$BuildTools = Join-Path $Sdk "build-tools\36.0.0"
$AndroidJar = Join-Path $Sdk "platforms\android-37.0\android.jar"
$JdkHome    = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { "C:\Program Files\Java\jdk-21" }

$env:JAVA_HOME = $JdkHome
$env:PATH = (Join-Path $JdkHome "bin") + ";" + $BuildTools + ";" + $env:PATH

$Work = "$Ascii\build"
if (Test-Path "$Ascii") { Remove-Item -Recurse -Force "$Ascii" -ErrorAction SilentlyContinue }
New-Item -ItemType Directory -Force -Path $Work, "$Work\gen", "$Work\classes", "$Work\dex", "$Work\out" | Out-Null

function Step($msg) { Write-Host "`n=== $msg ===" -ForegroundColor Cyan }

function Run($desc, $exe, [string[]]$arguments) {
  $lines = & $exe @arguments 2>&1
  $code = $LASTEXITCODE
  foreach ($l in $lines) { Write-Host ([string]$l) }
  if ($code -ne 0) { throw "$desc 失败 (exit $code)" }
}

Step "0. 复制源码到 ASCII 工作区 $Ascii"
Copy-Item -Recurse -Force (Join-Path $Root "app") "$Ascii\app"
Write-Host "ok"

$aapt2 = Join-Path $BuildTools "aapt2.exe"
$javac = Join-Path $JdkHome "bin\javac.exe"
$jar   = Join-Path $JdkHome "bin\jar.exe"
$keytool = Join-Path $JdkHome "bin\keytool.exe"
$d8 = Join-Path $BuildTools "d8.bat"
$zipalign = Join-Path $BuildTools "zipalign.exe"
$apksigner = Join-Path $BuildTools "apksigner.bat"

Step "0.5 JS 语法检查（防止把语法错误打进包）"
$nodeExe = "node"
if (!(Test-Path $nodeExe)) { $nodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source }
if ($nodeExe) {
  $jsFiles = @(Get-ChildItem "$Ascii\app\assets\www\js" -Filter *.js | ForEach-Object { $_.FullName })
  foreach ($js in $jsFiles) {
    $out = & $nodeExe --check $js 2>&1
    if ($LASTEXITCODE -ne 0) {
      Write-Host ($out | Out-String) -ForegroundColor Red
      throw ("JS 语法错误: " + $js)
    }
    Write-Host ("OK  " + (Split-Path $js -Leaf))
  }
} else {
  Write-Host "未找到 node，跳过 JS 语法检查" -ForegroundColor Yellow
}

Step "1. aapt2 compile"
Run "aapt2 compile" $aapt2 @("compile", "--dir", "$Ascii\app\res", "-o", "$Work\res.zip")

Step "2. aapt2 link"
Run "aapt2 link" $aapt2 @(
  "link", "-o", "$Work\base.apk",
  "-I", $AndroidJar,
  "--manifest", "$Ascii\app\AndroidManifest.xml",
  "-A", "$Ascii\app\assets",
  "--java", "$Work\gen",
  "--min-sdk-version", "24",
  "--target-sdk-version", "34",
  "$Work\res.zip"
)
Write-Host ("base.apk = {0:N1} KB" -f ((Get-Item "$Work\base.apk").Length / 1KB))

# ---- 关键修复：aapt2 在 Windows 上可能把 assets 路径写成反斜杠，安卓只认正斜杠 ----
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$z = [System.IO.Compression.ZipFile]::Open("$Work\base.apk", [System.IO.Compression.ZipArchiveMode]::Update)
$badEntries = @($z.Entries | Where-Object { $_.FullName.Contains('\') })
if ($badEntries.Count -gt 0) {
    foreach ($e in $badEntries) {
        $newName = $e.FullName.Replace('\', '/')
        $buf = New-Object byte[] $e.Length
        $s = $e.Open(); $read = 0
        while ($read -lt $buf.Length) { $n = $s.Read($buf, $read, $buf.Length - $read); if ($n -le 0) { break }; $read += $n }
        $s.Close()
        $ne = $z.CreateEntry($newName, [System.IO.Compression.CompressionLevel]::Optimal)
        $os2 = $ne.Open(); $os2.Write($buf, 0, $read); $os2.Close()
    }
    foreach ($e in $badEntries) { $e.Delete() }
    Write-Host ("已修正 {0} 个资源的反斜杠路径" -f $badEntries.Count)
} else {
    Write-Host "资源路径已是正斜杠，无需修正"
}
$z.Dispose()

Step "3. javac"
$srcs = @(Get-ChildItem "$Ascii\app\java" -Recurse -Filter *.java | ForEach-Object { $_.FullName })
$srcs += @(Get-ChildItem "$Work\gen" -Recurse -Filter *.java | ForEach-Object { $_.FullName })
Write-Host ("java 源文件 {0} 个" -f $srcs.Count)
$jcArgs = @("--release", "11", "-encoding", "UTF-8", "-nowarn", "-classpath", $AndroidJar, "-d", "$Work\classes") + $srcs
Run "javac" $javac $jcArgs

Step "4. jar + d8"
Run "jar" $jar @("cf", "$Work\classes.jar", "-C", "$Work\classes", ".")
Run "d8" $d8 @("--release", "--lib", $AndroidJar, "--min-api", "24", "--output", "$Work\dex", "$Work\classes.jar")
if (!(Test-Path "$Work\dex\classes.dex")) { throw "d8 未产出 classes.dex" }

Step "5. 合并 classes.dex 进 APK"
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$apkPath = "$Work\base.apk"
$zip = [System.IO.Compression.ZipFile]::Open($apkPath, [System.IO.Compression.ZipArchiveMode]::Update)
$dexBytes = [System.IO.File]::ReadAllBytes("$Work\dex\classes.dex")
$old = $zip.GetEntry("classes.dex")
if ($old) { $old.Delete() }
$entry = $zip.CreateEntry("classes.dex", [System.IO.Compression.CompressionLevel]::Optimal)
$es = $entry.Open(); $es.Write($dexBytes, 0, $dexBytes.Length); $es.Close()
$zip.Dispose()
$zip2 = [System.IO.Compression.ZipFile]::OpenRead($apkPath)
$hasDex = ($zip2.Entries | Where-Object { $_.FullName -eq "classes.dex" } | Measure-Object).Count
$zip2.Dispose()
if ($hasDex -ne 1) { throw "classes.dex 未写入 APK" }
Write-Host ("classes.dex = {0:N1} KB 已写入" -f ($dexBytes.Length / 1KB))

Step "6. zipalign"
Run "zipalign" $zipalign @("-f", "-p", "4", "$Work\base.apk", "$Work\aligned.apk")

Step "7. 签名（固定使用 out\weiliao.keystore，保证可以覆盖升级）"
$ksPersist = Join-Path $Root "out\weiliao.keystore"
New-Item -ItemType Directory -Force -Path (Join-Path $Root "out") | Out-Null
$ks = $ksPersist
if (!(Test-Path $ks)) {
  Write-Host "未找到 keystore，首次生成（之后会一直复用）"
  Run "keytool" $keytool @(
    "-genkeypair", "-keystore", $ks, "-alias", "weiliao",
    "-keyalg", "RSA", "-keysize", "2048", "-validity", "20000",
    "-storepass", "weiliao123", "-keypass", "weiliao123",
    "-dname", "CN=WeiLiao, OU=Dev, O=WeiLiao, L=Beijing, ST=Beijing, C=CN"
  )
}
$outApk = "$Work\out\weiliao-1.0.apk"
Run "apksigner sign" $apksigner @(
  "sign", "--ks", $ks, "--ks-key-alias", "weiliao",
  "--ks-pass", "pass:weiliao123", "--key-pass", "pass:weiliao123",
  "--out", $outApk, "$Work\aligned.apk"
)

Step "8. 校验签名"
Run "apksigner verify" $apksigner @("verify", "--print-certs", $outApk)

Step "9. 输出"
$dstDir = Join-Path $Root "out"
New-Item -ItemType Directory -Force -Path $dstDir | Out-Null
Copy-Item -Force $outApk (Join-Path $dstDir "weiliao-1.0.apk")
# keystore 就是 out\weiliao.keystore，无需再复制
$final = Join-Path $dstDir "weiliao-1.0.apk"
Write-Host ("`n构建成功：" + $final) -ForegroundColor Green
Write-Host ("大小：{0:N1} KB" -f ((Get-Item $final).Length / 1KB))
Write-Host  "keystore：out\weiliao.keystore（storepass/keypass = weiliao123, alias = weiliao）"
