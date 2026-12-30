$ErrorActionPreference='Stop'
$folder=Join-Path $PSScriptRoot '_kiemtra\final'
$name='Mau_Luan_Van_Thac_Si_SGU_Pham_Minh_Tri'
$target=Join-Path $PSScriptRoot "$name.docx"
$pdf=Join-Path $PSScriptRoot "$name.pdf"
$source=Join-Path $folder "$name.docx"
$work=Join-Path $folder 'word_export.docx'
$result=Join-Path $folder 'word_export.pdf'
$originalHash=(Get-FileHash (Join-Path $folder 'orig.docx')).Hash
$initial=(Get-FileHash $target).Hash
$word=$null
$doc=$null
try {
 $word=New-Object -ComObject Word.Application
 $word.Visible=$false
 $word.DisplayAlerts=0
 $word.AutomationSecurity=3
 Copy-Item -LiteralPath $source -Destination $work -Force
 $doc=$word.Documents.Open($work,$false,$false,$false)
 if($doc.ReadOnly){throw 'Bản xuất đang mở trong Word.'}
 foreach($story in $doc.StoryRanges){
   $part=$story
   while($null -ne $part){
     if($part.Fields.Count -gt 0){$null=$part.Fields.Update()}
     $part=$part.NextStoryRange
   }
 }
 $doc.Repaginate()
 foreach($toc in $doc.TablesOfContents){
   $toc.Update()
   foreach($p in $toc.Range.Paragraphs){
     $t=$p.Range.Text
     if($t -match '^1\.2\.3\.'){
       $r=$p.Range.Duplicate
       $r.End=$r.Start+$t.IndexOf([char]9)
       $r.Font.Bold=-1
       $r.Font.Italic=-1
     }
     if($t -match '^2\.2\.6\.' -and $t.Contains("`t`t")){
       $r=$p.Range.Duplicate
       $r.Start=$r.Start+$t.IndexOf([char]9)
       $r.End=$r.Start+1
       $null=$r.Delete()
     }
   }
 }
 foreach($fig in $doc.TablesOfFigures){$fig.Update()}
 for($pass=0;$pass -lt 2;$pass++){
   $doc.Repaginate()
   foreach($toc in $doc.TablesOfContents){$toc.UpdatePageNumbers()}
   foreach($f in $doc.Fields){if($f.Type -eq 37){$null=$f.Update()}}
 }
 $doc.Repaginate()
 $doc.Save()
 $doc.ExportAsFixedFormat($result,17)
 $pages=$doc.ComputeStatistics(2)
} finally {
 if($null -ne $doc){$doc.Close(0)}
 if($null -ne $word){$word.Quit()}
}
if($initial -ne $originalHash -or (Get-FileHash $target).Hash -ne $initial){
 Write-Warning "Tệp gốc đã thay đổi. Giữ riêng bản xuất trong $folder (word_export)."
} else {
 Copy-Item -LiteralPath $work -Destination $target -Force
 Copy-Item -LiteralPath $result -Destination $pdf -Force
 Write-Host $target $pdf
}
Write-Host "Số trang sau khi xuất bằng Word: $pages"
