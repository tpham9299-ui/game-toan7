param([string]$InputDoc)
$ErrorActionPreference = 'Stop'
$word=$null
$doc=$null
try {
  $word=New-Object -ComObject Word.Application
  $word.Visible=$false
  $word.DisplayAlerts=0
  $word.AutomationSecurity=3
  $doc=$word.Documents.Open((Resolve-Path -LiteralPath $InputDoc).Path,$false,$false,$false)
  $doc.Repaginate()
  foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
  $doc.Repaginate()
  foreach ($f in $doc.Fields) { if ($f.Type -eq 37) { $null=$f.Update() } }
  $doc.Repaginate()
  foreach ($toc in $doc.TablesOfContents) { $toc.UpdatePageNumbers() }
  $doc.Save()
  $doc.ExportAsFixedFormat((Join-Path $PWD 'Mau_Luan_Van_Thac_Si_SGU_Pham_Minh_Tri_kiem_tra.pdf'),17)
} finally {
  if ($null -ne $doc) { $doc.Close(0) }
  if ($null -ne $word) { $word.Quit() }
}
