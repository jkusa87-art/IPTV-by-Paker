# Windows MSIX assembly from a verified, unpacked IPTV release layout.
# Requires authentic Partner Center Product identity; never invent or use review identity.
# This script only assembles an unsigned candidate. It does not publish or sign it.
[CmdletBinding()]
param(
 [Parameter(Mandatory=$true)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9.-]{2,49}$')][string]$IdentityName,
 [Parameter(Mandatory=$true)][ValidateNotNullOrEmpty()][string]$Publisher,
 [Parameter(Mandatory=$true)][ValidateNotNullOrEmpty()][string]$PublisherDisplayName,
 [Parameter(Mandatory=$true)][ValidatePattern('^\d+\.\d+\.\d+\.0$')][string]$Version,
 [Parameter(Mandatory=$true)][string]$Layout,
 [Parameter(Mandatory=$true)][string]$Icon,
 [Parameter(Mandatory=$true)][string]$Output,
 [Parameter(Mandatory=$true)][ValidatePattern('^[a-fA-F0-9]{64}$')][string]$ExpectedFFmpegSha256,
 [Parameter(Mandatory=$true)][string]$MakeAppx
)
$ErrorActionPreference='Stop'
if ($PublisherDisplayName -cne 'PakerSoft.com') { throw 'Publisher display name must match PakerSoft.com in Partner Center' }
if ($Publisher -notmatch '^(CN=)' -or $Publisher -match '[\r\n]') { throw 'Supply exact Publisher distinguished name from Partner Center' }
$layoutPath=(Resolve-Path -LiteralPath $Layout).Path
$iconPath=(Resolve-Path -LiteralPath $Icon).Path
$makeAppxPath=(Resolve-Path -LiteralPath $MakeAppx).Path
$outPath=[IO.Path]::GetFullPath($Output)
if ([IO.Path]::GetExtension($outPath) -ine '.msix' -or (Test-Path -LiteralPath $outPath)) { throw 'Use a new .msix output path; no overwrite' }
$exeName='IPTV by Paker.exe'
$exe=Join-Path $layoutPath $exeName
$binary=Join-Path $layoutPath 'resources\ff\ffmpeg.exe'
foreach($needed in @($exe,(Join-Path $layoutPath 'resources\app.asar'),$binary,(Join-Path $layoutPath 'LICENSE.electron.txt'),(Join-Path $layoutPath 'LICENSES.chromium.html'))){
 if(!(Test-Path -LiteralPath $needed -PathType Leaf)){throw "Missing required file: $needed"}
}
if((Get-FileHash -LiteralPath $binary -Algorithm SHA256).Hash -ine $ExpectedFFmpegSha256){throw 'FFmpeg binary differs from approved exact build'}
foreach($doc in @('LICENSE.txt','NOTICE.md','PRIVACY.md','THIRD-PARTY-NOTICES.txt','hls-LICENSE.txt','mpegts-LICENSE.txt','mpegts.js.LICENSE.txt')){
 if(!(Test-Path -LiteralPath (Join-Path $layoutPath ('resources\licenses\'+$doc)) -PathType Leaf)){throw "Missing license: $doc"}
}
$runtimeVersion=(Get-Item -LiteralPath $exe).VersionInfo.ProductVersion
$three=($Version -replace '\.0$','')
if($runtimeVersion -ne $three -and $runtimeVersion -ne $Version){throw "Application version $runtimeVersion does not match package version $Version"}
$stage=Join-Path ([IO.Path]::GetTempPath()) ('Paker-IPTV-MSIX-'+[Guid]::NewGuid().ToString('N'))
$esc={param([string]$s) [Security.SecurityElement]::Escape($s)}
$n=& $esc $IdentityName; $p=& $esc $Publisher; $pd=& $esc $PublisherDisplayName
try {
 New-Item -ItemType Directory -Path $stage | Out-Null
 # Reject junctions/symlinks in layout instead of copying external data into package.
 if(Get-ChildItem -LiteralPath $layoutPath -Recurse -Force | Where-Object {($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0}){throw 'Unexpected link in verified layout'}
 Get-ChildItem -LiteralPath $layoutPath -Force | Copy-Item -Destination $stage -Recurse -Force
 $assets=Join-Path $stage 'StoreAssets';New-Item -ItemType Directory -Path $assets | Out-Null
 Add-Type -AssemblyName System.Drawing
 $img=[Drawing.Image]::FromFile($iconPath)
 try {
  foreach($asset in @(@{n='StoreLogo.png';s=50},@{n='Square44x44Logo.png';s=44},@{n='Square150x150Logo.png';s=150})){
   $bmp=New-Object Drawing.Bitmap($asset.s,$asset.s)
   $g=[Drawing.Graphics]::FromImage($bmp)
   try { $g.Clear([Drawing.Color]::Transparent);$g.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic;$g.DrawImage($img,0,0,$asset.s,$asset.s);$bmp.Save((Join-Path $assets $asset.n),[Drawing.Imaging.ImageFormat]::Png) }
   finally {$g.Dispose();$bmp.Dispose()}
  }
 } finally {$img.Dispose()}
 $manifest=@"
<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10" xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10" xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities" IgnorableNamespaces="uap rescap">
 <Identity Name="$n" Publisher="$p" Version="$Version" ProcessorArchitecture="x64"/>
 <Properties><DisplayName>IPTV by Paker</DisplayName><PublisherDisplayName>$pd</PublisherDisplayName><Logo>StoreAssets\StoreLogo.png</Logo></Properties>
 <Resources><Resource Language="en-us"/></Resources>
 <Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0"/></Dependencies>
 <Applications><Application Id="App" Executable="IPTV by Paker.exe" EntryPoint="Windows.FullTrustApplication"><uap:VisualElements DisplayName="IPTV by Paker" Description="IPTV player for user-provided playlists and program guides" Square150x150Logo="StoreAssets\Square150x150Logo.png" Square44x44Logo="StoreAssets\Square44x44Logo.png" BackgroundColor="transparent"/></Application></Applications>
 <Capabilities><rescap:Capability Name="runFullTrust"/></Capabilities>
</Package>
"@
 # Localization must match the verified actual language support and Store listing.
 # Explicit supported Windows/Store locale resources for the 14 UI languages.
 $resourceList=@('en-us','pl-pl','de-de','fr-fr','es-es','it-it','pt-br','nl-nl','cs-cz','sk-sk','uk-ua','ru-ru','tr-tr','zh-cn')
 $resources='<Resources>'+ (($resourceList | ForEach-Object {'<Resource Language="'+$_+'"/>'}) -join '')+'</Resources>'
 $manifest=$manifest.Replace('<Resources><Resource Language="en-us"/></Resources>',$resources)
 [xml]$null=$manifest
 [IO.File]::WriteAllText((Join-Path $stage 'AppxManifest.xml'),$manifest,(New-Object Text.UTF8Encoding($false)))
 New-Item -ItemType Directory -Force -Path (Split-Path $outPath -Parent) | Out-Null
 & $makeAppxPath pack /d $stage /p $outPath
 if($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $outPath)){throw 'MakeAppx packaging failed'}
 Get-FileHash -LiteralPath $outPath -Algorithm SHA256
} finally {
 if(Test-Path -LiteralPath $stage){Remove-Item -LiteralPath $stage -Recurse -Force}
}
