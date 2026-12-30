$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$env:PYTHONUTF8="1"
$name='Mau_Luan_Van_Thac_Si_SGU_Pham_Minh_Tri'
$folder=Join-Path (Get-Location).Path '_kiemtra\242'
$path=(Resolve-Path -LiteralPath "$name.docx").Path
$pdf=[IO.Path]::ChangeExtension($path,'pdf')
$work=Join-Path $folder 'before_word.docx'
$testPdf=Join-Path $folder 'word-check.pdf'
$word=$null
$doc=$null
$spacing=160
function Update-AllPages($document){
 $document.Repaginate()
 foreach($toc in $document.TablesOfContents){$toc.Update()}
 foreach($fig in $document.TablesOfFigures){$fig.Update()}
 $null=$document.Fields.Update()
 foreach($story in $document.StoryRanges){
  $part=$story
  while($null -ne $part){
   if($part.Fields.Count -gt 0){$null=$part.Fields.Update()}
   $part=$part.NextStoryRange
  }
 }
 foreach($toc in $document.TablesOfContents){
  foreach($p in $toc.Range.Paragraphs){
   $s=$p.Range.Text
   if($s -match '^1\.2\.3\.' -and $s.IndexOf([char]9) -gt 0){
    $r=$p.Range.Duplicate
    $r.End=$r.Start+$s.IndexOf([char]9)
    $r.Font.Bold=-1
    $r.Font.Italic=-1
   }
   if($s -match '^2\.2\.6\.' -and $s.Contains([string][char]9+[char]9)){
    $r=$p.Range.Duplicate
    $r.Start=$r.Start+$s.IndexOf([char]9)
    $r.End=$r.Start+1
    $null=$r.Delete()
   }
  }
 }
 for($pass=0;$pass -lt 3;$pass++){
  $document.Repaginate()
  foreach($toc in $document.TablesOfContents){$toc.UpdatePageNumbers()}
  foreach($fig in $document.TablesOfFigures){$fig.UpdatePageNumbers()}
  foreach($field in $document.Fields){if($field.Type -eq 37){$null=$field.Update()}}
 }
 $document.Repaginate()
}
function Get-AppendixPages($document){
 foreach($p in $document.TablesOfContents.Item(1).Range.Paragraphs){
  if($p.Range.Text -match '^PHỤ LỤC [123]'){
   $r=$p.Range.Duplicate
   $r.Collapse(1)
   $r.Information(3)
  }
 }
}
try {
 $word=New-Object -ComObject Word.Application
 $word.Visible=$false
 $word.DisplayAlerts=0
 $word.AutomationSecurity=3
 Copy-Item -LiteralPath $path -Destination $work -Force
 $doc=$word.Documents.Open($path,$false,$false,$false)
 if($doc.ReadOnly){throw 'Tệp đang mở ở chế độ chỉ đọc.'}
 Update-AllPages $doc
 $appPages=@(Get-AppendixPages $doc)
 if($appPages.Count -ne 3){throw 'Không tìm thấy đủ 3 phụ lục trong mục lục.'}
 if($appPages[0] -ne $appPages[2]){
  $spacing=120
  foreach($id in @(-20,-22)){$doc.Styles.Item([int]$id).ParagraphFormat.SpaceAfter=6}
  Update-AllPages $doc
  $appPages=@(Get-AppendixPages $doc)
 }
 Write-Host "Mục lục · vị trí ba phụ lục $appPages"
 foreach($i in 7..12){
  $r=$doc.Bookmarks.Item("SGU_Bang2_$i").Range.Duplicate
  $r.Collapse(1)
  Write-Host "Bảng 2.$i · trang $($r.Information(1))"
 }
 foreach($table in $doc.Tables){
  if($table.Rows.Count -eq 5 -and $table.Range.Text.StartsWith('Hoạt động (thời lượng)')){
   foreach($row in $table.Rows){
    $r=$row.Range.Duplicate
    $r.End=$r.End-1
    if($r.End -gt $r.Start){
     $a=$r.Duplicate
     $a.Collapse(1)
     if($a.Information(3) -ne $r.Information(3)){Write-Warning "Kiểm tra hàng trên trang $($r.Information(1))"}
    }
   }
  }
 }
 $doc.Save()
 $doc.ExportAsFixedFormat($testPdf,17)
 $doc.Close(0)
 $doc=$null
 try {
  python "$folder\merge.py" $spacing
  if($LASTEXITCODE -ne 0){throw 'Lỗi đồng bộ trường Word.'}
  python "$folder\verify.py"
  if($LASTEXITCODE -ne 0){throw 'Kiểm tra XML thất bại.'}
 } catch {
  Copy-Item -LiteralPath $work -Destination $path -Force
  throw
 }
 Copy-Item -LiteralPath $testPdf -Destination $pdf -Force
 Write-Host "PDF · $pdf"
 $nested=Join-Path $folder "..\final\$name.docx"
 if((Test-Path -LiteralPath $nested) -and (Get-FileHash -LiteralPath $nested).Hash -eq (Get-FileHash -LiteralPath $work).Hash){
  Copy-Item -LiteralPath $path -Destination $nested -Force
 }
 python "$folder\pdfcheck.py" $pdf
 if($LASTEXITCODE -ne 0){Write-Warning 'Cần đối chiếu trực quan PDF vừa xuất.'}
} finally {
 if($null -ne $doc){$doc.Close(0)}
 if($null -ne $word){$word.Quit(0)}
}

