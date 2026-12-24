param(
  [Parameter(Mandatory=$true)][string]$DeckDir,
  [string]$DeckId,
  [string]$Pptx
)
# PPT SVG Studio · PowerPoint COM verification:
#   dist/<id>.pptx (embedded SVG) -> copy to dist/<id>-editable.pptx
#   For each slide: export before PNG -> ExecuteMso("SVGEdit") = "Convert to Shape" -> export after PNG
#   Recursively count native shapes / text shapes / texts, save editable pptx, write qa/ppt-report.json
$ErrorActionPreference = 'Stop'
$deck = (Resolve-Path $DeckDir).Path
$deckJson = Join-Path $deck 'deck.json'
if (!(Test-Path $deckJson)) { throw "deck.json not found in $deck" }
$meta = Get-Content $deckJson -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $DeckId) { $DeckId = [string]$meta.id }
if (-not $DeckId) { $DeckId = 'deck' }
if (-not $Pptx) { $Pptx = Join-Path $deck ("dist\" + $DeckId + ".pptx") }
if (!(Test-Path $Pptx)) { throw "PPTX not found: $Pptx (run build_pptx.mjs first)" }
$dist = Join-Path $deck 'dist'
$qa = Join-Path $deck 'qa'
$outDir = Join-Path $qa 'ppt'
if (!(Test-Path $dist)) { New-Item -ItemType Directory -Path $dist -Force | Out-Null }
if (!(Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir -Force | Out-Null }
$work = Join-Path $dist ($DeckId + '-editable.pptx')
Copy-Item $Pptx $work -Force

function Walk-Shapes($shapes, [ref]$leaves) {
  foreach ($s in $shapes) {
    $type = [int]$s.Type
    if ($type -eq 6) {
      Walk-Shapes $s.GroupItems $leaves
    } else {
      $hasText = $false; $txt = ''
      try {
        if ($s.HasTextFrame -eq -1 -and $s.TextFrame2.HasText -eq -1) {
          $hasText = $true
          $txt = [string]$s.TextFrame2.TextRange.Text
        }
      } catch {}
      $leaves.Value.Add([pscustomobject]@{ id = [int]$s.Id; name = [string]$s.Name; type = $type; hasText = $hasText; text = $txt }) | Out-Null
    }
  }
}

function Count-Shapes($shapes) {
  $n = 0
  foreach ($s in $shapes) { $n++; if ([int]$s.Type -eq 6) { $n += (Count-Shapes $s.GroupItems) } }
  return $n
}

$report = [ordered]@{
  deckId = $DeckId
  sourcePptx = $Pptx
  editablePptx = $work
  convertedAt = (Get-Date).ToString('s')
  slideCount = 0
  slides = @()
}
$ppt = New-Object -ComObject PowerPoint.Application
try {
  $ppt.DisplayAlerts = 1
  $ppt.Visible = -1
  $pres = $ppt.Presentations.Open($work, $false, $false, $true)
  $report.slideCount = $pres.Slides.Count
  $i = 0
  foreach ($slide in $pres.Slides) {
    $i++
    $nn = '{0:00}' -f $i
    $pngBefore = Join-Path $outDir ("{0}-s{1}-before.png" -f $DeckId, $nn)
    $slide.Export($pngBefore, 'PNG', 1920, 1080)
    $topBefore = @()
    $graphics = @()
    foreach ($s in $slide.Shapes) {
      $topBefore += [pscustomobject]@{ id = [int]$s.Id; name = [string]$s.Name; type = [int]$s.Type; count = (Count-Shapes @($s)) }
      if ([int]$s.Type -eq 28) { $graphics += $s }
    }
    $entry = [ordered]@{
      slide = $i
      graphicCount = $graphics.Count
      topBefore = $topBefore
      topCountBefore = $slide.Shapes.Count
      pngBefore = $pngBefore
      convertOk = $false
      error = $null
    }
    if ($graphics.Count -gt 0) {
      try {
        $slide.Select() | Out-Null
        Start-Sleep -Milliseconds 250
        foreach ($g in $graphics) {
          $g.Select() | Out-Null
          Start-Sleep -Milliseconds 250
          [void]$ppt.CommandBars.ExecuteMso('SVGEdit')
          Start-Sleep -Milliseconds 1200
        }
        $entry.convertOk = $true
      } catch {
        $entry.error = $_.Exception.Message
      }
    } else {
      $entry.error = 'no SVG graphic (type=28) found on slide'
    }
    $pngAfter = Join-Path $outDir ("{0}-s{1}-after.png" -f $DeckId, $nn)
    $slide.Export($pngAfter, 'PNG', 1920, 1080)
    $entry.pngAfter = $pngAfter
    $topAfter = @()
    foreach ($s in $slide.Shapes) {
      $topAfter += [pscustomobject]@{ id = [int]$s.Id; name = [string]$s.Name; type = [int]$s.Type; count = (Count-Shapes @($s)) }
    }
    $leaves = New-Object System.Collections.ArrayList
    Walk-Shapes $slide.Shapes ([ref]$leaves)
    $texts = @()
    foreach ($l in $leaves) { if ($l.hasText -and $l.text.Trim().Length -gt 0) { $texts += $l.text } }
    $entry.topAfter = $topAfter
    $entry.topCountAfter = $slide.Shapes.Count
    $entry.totalShapesAfter = $leaves.Count
    $entry.textShapeCount = $texts.Count
    $entry.texts = $texts
    $report.slides += $entry
    Write-Output ("s{0}: graphics={1} convertOk={2} shapes={3} textShapes={4}" -f $nn, $entry.graphicCount, $entry.convertOk, $entry.totalShapesAfter, $entry.textShapeCount)
  }
  $pres.Save()
  $pres.Close()
} finally {
  $ppt.Quit()
  [System.Runtime.Interopservices.Marshal]::ReleaseComObject($ppt) | Out-Null
}
$json = $report | ConvertTo-Json -Depth 9
$jsonPath = Join-Path $qa 'ppt-report.json'
[IO.File]::WriteAllText($jsonPath, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Output ("REPORT " + $jsonPath)
Write-Output ("EDITABLE " + $work)
