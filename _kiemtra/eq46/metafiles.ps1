$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead((Resolve-Path '..\..\Mau_Luan_Van_Thac_Si_SGU_Pham_Minh_Tri.backup_before_eq_fix.docx').Path)
try {
 foreach($file in (Get-Content -LiteralPath .\wmf.txt)) {
  $stream=$zip.GetEntry($file).Open()
  $mem=[IO.MemoryStream]::new()
  $stream.CopyTo($mem)
  $mem.Position=0
  $mf=[Drawing.Imaging.Metafile]::new($mem)
  $bmp=[Drawing.Bitmap]::new([int]($mf.Width/5),[int]($mf.Height/5))
  $g=[Drawing.Graphics]::FromImage($bmp)
  $g.Clear([Drawing.Color]::White)
  $g.SmoothingMode='HighQuality'
  $g.DrawImage($mf,0,0,$bmp.Width,$bmp.Height)
  $bmp.Save((Join-Path $PSScriptRoot ([IO.Path]::GetFileNameWithoutExtension($file)+'-gdi.png')),[Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  $mf.Dispose()
  $mem.Dispose()
  $stream.Dispose()
 }
}finally{$zip.Dispose()}



