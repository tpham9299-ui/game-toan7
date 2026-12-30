# Work on a copy. Only cached field values may be transferred to the original package.
$ErrorActionPreference='Stop'
$env:PYTHONUTF8='1'
$root=Split-Path -Parent $PSScriptRoot
$name='Mau_Luan_Van_Thac_Si_SGU_Pham_Minh_Tri'
$src=Join-Path $root "$name.docx"
$folder=Join-Path $root '_kiemtra\sgu'
$null=New-Item -ItemType Directory -Force -Path $folder
$copy=Join-Path $folder "Word-$([guid]::NewGuid().ToString('N')).docx"
$pdf=[IO.Path]::ChangeExtension($copy,'pdf')
$original=(Get-FileHash -LiteralPath $src).Hash
$word=$null
$d=$null
try{
 try{$word=New-Object -ComObject Word.Application}
 catch{Write-Warning $_.Exception.Message}
 if($null -ne $word){
  $word.Visible=$false
  $word.DisplayAlerts=0
  $word.AutomationSecurity=3
  Copy-Item -LiteralPath $src -Destination $copy
  $d=$word.Documents.Open($copy,$false,$false,$false)
  if($d.ReadOnly){throw 'Word opened the working copy read-only.'}
  foreach($story in $d.StoryRanges){
   $cur=$story
   while($null -ne $cur){
    if($cur.Fields.Count -gt 0){$null=$cur.Fields.Update()}
    $cur=$cur.NextStoryRange
   }
  }
  foreach($toc in $d.TablesOfContents){$toc.Update()}
  foreach($fig in $d.TablesOfFigures){$fig.Update()}
  foreach($pass in 1..2){
   $d.Repaginate()
   foreach($toc in $d.TablesOfContents){$toc.UpdatePageNumbers()}
   foreach($field in $d.Fields){if($field.Type -eq 37){$null=$field.Update()}}
  }
  $d.Repaginate()
  $d.Save()
  $d.ExportAsFixedFormat($pdf,17)
  $d.Close(0)
  $d=$null
  if((Get-FileHash -LiteralPath $src).Hash -ne $original){throw 'Source changed during pagination.'}
  python (Join-Path $PSScriptRoot 'sgu_layout.py') --word $copy
  if($LASTEXITCODE -ne 0){throw 'Could not verify the new field values.'}
 }else{
  $office=Get-Command soffice.exe -ErrorAction SilentlyContinue
  $exe=if($office){$office.Source}else{Join-Path $env:ProgramFiles 'LibreOffice\program\soffice.exe'}
  if(!(Test-Path -LiteralPath $exe)){throw 'Word COM unavailable and LibreOffice not found.'}
  Copy-Item -LiteralPath $src -Destination $copy
  $p=Start-Process -FilePath $exe -WindowStyle Hidden -ArgumentList @('--headless','--convert-to','pdf','--outdir',('"{0}"' -f $folder),('"{0}"' -f $copy)) -Wait -PassThru
  if($p.ExitCode -ne 0){throw 'PDF export failed.'}
 }
 if(!(Test-Path -LiteralPath $pdf)){throw 'No PDF generated.'}
 $result=Join-Path $folder 'sgu-word.pdf'
 Copy-Item -LiteralPath $pdf -Destination $result -Force
 $pages=(((& pdftotext -layout -enc UTF-8 $result -) -join [Environment]::NewLine) -split [char]12)
 $numbers=@()
 for($j=0;$j -lt $pages.Count;$j++){
  $s=$pages[$j].Trim()
  if(!$s -and $j -eq $pages.Count-1){break}
  if(!$s -or $s -match '^(\d+|[ivxlcdm]+)$'){throw "Inspect PDF page $($j+1) for blank content."}
  $numbers+=($s -split '\r?\n')[0].Trim()
 }
 $ix=[array]::IndexOf($numbers,'ix')
 if($ix -lt 0 -or $numbers[$ix+1] -ne '1'){throw 'Check transition ix to 1.'}
 Write-Output $result
}finally{
 if($null -ne $d){$d.Close(0)}
 if($null -ne $word){$word.Quit()}
 foreach($tmp in @($copy,$pdf)){if(Test-Path -LiteralPath $tmp){Remove-Item -LiteralPath $tmp}}
}

