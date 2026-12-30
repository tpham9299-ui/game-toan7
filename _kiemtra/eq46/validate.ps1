$ErrorActionPreference='Stop'
Add-Type -AssemblyName WindowsBase
$lib='C:\Program Files\Microsoft Office\root\Office16\ADDINS\Microsoft Power Query for Excel Integrated\bin\DocumentFormat.OpenXml.dll'
$null=[Reflection.Assembly]::LoadFrom($lib)
$validator=[DocumentFormat.OpenXml.Validation.OpenXmlValidator]::new([DocumentFormat.OpenXml.FileFormatVersions]::Office2013)
foreach ($path in $args) {
 $doc=[DocumentFormat.OpenXml.Packaging.WordprocessingDocument]::Open((Resolve-Path -LiteralPath $path).Path,$false)
 try {
  $errors=@($validator.Validate($doc))
  Write-Host "$path errors=$($errors.Count)"
  $errors | Group-Object Description | Sort-Object Count -Descending | Select-Object Count,Name -First 12 | Format-Table -Wrap
  $errors | ForEach-Object { "$($_.Part.Uri) $($_.Path.XPath) $($_.Description)" } | Set-Content -Encoding utf8 -LiteralPath ((Split-Path $path -Leaf)+'.errors.txt')
 } finally {$doc.Dispose()}
}

