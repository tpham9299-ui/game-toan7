$ErrorActionPreference='Stop'
$env:PYTHONUTF8='1'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
Set-Location -LiteralPath $PSScriptRoot
$name='Mau_Luan_Van_Thac_Si_SGU_Pham_Minh_Tri'
$path=(Resolve-Path -LiteralPath "..\..\$name.docx").Path
$pdf=[IO.Path]::ChangeExtension($path,'pdf')
$save=Join-Path $PSScriptRoot 'word_saved.docx'
$export=Join-Path $PSScriptRoot 'word_export.pdf'
$initial=(Get-FileHash -LiteralPath $path).Hash
$word=$null
$doc=$null
function Update-StoryFields($document) {
 foreach ($story in $document.StoryRanges) {
  $part=$story
  while ($null -ne $part) {
   if ($part.Fields.Count -gt 0) { $null=$part.Fields.Update() }
   $part=$part.NextStoryRange
  }
 }
}
function Update-PageNumbers($document) {
 $document.Repaginate()
 foreach ($toc in $document.TablesOfContents) { $toc.UpdatePageNumbers() }
 foreach ($field in $document.Fields) { if ($field.Type -eq 37) { $null=$field.Update() } }
 $document.Repaginate()
}
try {
 $word=New-Object -ComObject Word.Application
 $word.Visible=$false
 $word.DisplayAlerts=0
 $word.AutomationSecurity=3
 $doc=$word.Documents.Open($path,$false,$false,$false)
 if ($doc.ReadOnly) { throw 'Vui lòng đóng tệp luận văn trong Word và chạy lại.' }
 Write-Host "Word $($word.Version) / OMaths $($doc.OMaths.Count)"
 if ($doc.OMaths.Count -ne 46) {throw 'Số Equation khác 46.'}
 for ($i=46;$i -ge 1;$i--) { $doc.OMaths.Item($i).BuildUp() }
 if ($doc.OMaths.Count -ne 46) {throw 'BuildUp làm đổi số Equation.'}
 $doc.Repaginate()
 foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
 $null=$doc.Fields.Update()
 Update-StoryFields $doc
 Update-PageNumbers $doc
 Update-PageNumbers $doc
 $doc.SaveAs2($save,16)
 $doc.Save()
 $doc.Close(0)
 $doc=$null
 python .\sync.py sync
 if ($LASTEXITCODE -ne 0) { throw 'Không thể ghép trường số trang an toàn. Đã giữ nguyên tệp chính.' }
 $sync=Join-Path $PSScriptRoot 'synced.docx'
 $doc=$word.Documents.Open($sync,$false,$true,$false)
 if ($doc.OMaths.Count -ne 46) { throw 'Không đủ công thức trong bản ghép.' }
 Update-PageNumbers $doc
 $logs=@()
 foreach($key in (@(7..12 | ForEach-Object {"SGU_Bang2_$_"})+@('_Toc248319080','_Toc248319081','_Toc248319082','_Toc248319091','_Toc248319092','_Toc248319093'))){
  if($doc.Bookmarks.Exists($key)){
   $r=$doc.Bookmarks.Item($key).Range.Duplicate
   $r.Collapse(1)
   $logs+="$key  $($r.Information(1))  PDF $($r.Information(3))"
  }
 }
 foreach($table in $doc.Tables) {
  if ($table.Rows.Count -eq 1) {continue}
  $heading=$table.Cell(1,1).Range.Text.Trim([char[]]@(7,13,32))
  if ($heading -in @('STT','Bước')) {
   $r=$table.Cell(1,1).Range.Duplicate
   $r.End=$r.End-1
   if ($r.ComputeStatistics(1) -gt 1) { $logs+="Kiểm tra ngắt chữ $heading trang $($r.Information(1))" }
  }
  foreach ($row in $table.Rows) {
   $r=$row.Range.Duplicate
   $r.End=$r.End-1
   $start=$r.Duplicate
   $start.Collapse(1)
   if($start.Information(3) -ne $r.Information(3)){ $logs+="Kiểm tra tách hàng $heading trang $($r.Information(1))" }
  }
 }
 $logs | Tee-Object -FilePath 'word_pages.txt'
 $doc.ExportAsFixedFormat($export,17)
 $doc.Close(0)
 $doc=$null
 if ((Get-FileHash -LiteralPath $path).Hash -ne $initial){ throw 'Tệp chính đã thay đổi trong lúc xuất. Đã giữ riêng bản xuất.' }
 Copy-Item -LiteralPath $sync -Destination $path -Force
 Copy-Item -LiteralPath $export -Destination $pdf -Force
 Write-Host $pdf
 python .\sync.py pdf | Tee-Object -FilePath 'bao_cao_PDF.txt'
 if($LASTEXITCODE -ne 0){Write-Warning 'Đã xuất PDF. Cần đối chiếu thủ công các trang.'}
} finally {
 if ($null -ne $doc) { $doc.Close(0) }
 if ($null -ne $word) { $word.Quit(0) }
}

