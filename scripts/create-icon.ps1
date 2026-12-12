Add-Type -AssemblyName System.Drawing
$iconRoot = Join-Path $PSScriptRoot '..\resources'
[System.IO.Directory]::CreateDirectory($iconRoot) | Out-Null
$bitmap = [System.Drawing.Bitmap]::new(256, 256)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$graphics.Clear([System.Drawing.Color]::Transparent)
$path = [System.Drawing.Drawing2D.GraphicsPath]::new()
$path.AddArc(4,4,56,56,180,90)
$path.AddArc(196,4,56,56,270,90)
$path.AddArc(196,196,56,56,0,90)
$path.AddArc(4,196,56,56,90,90)
$path.CloseFigure()
$brush = [System.Drawing.Drawing2D.LinearGradientBrush]::new([System.Drawing.Point]::new(0,0),[System.Drawing.Point]::new(256,256),[System.Drawing.Color]::FromArgb(31,60,99),[System.Drawing.Color]::FromArgb(14,26,44))
$graphics.FillPath($brush,$path)
$border = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(65,107,166),3)
$graphics.DrawPath($border,$path)
$pen = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(139,188,255),13)
$pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
$pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
$pen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
$points = [System.Drawing.Point[]]@([System.Drawing.Point]::new(43,128),[System.Drawing.Point]::new(85,128),[System.Drawing.Point]::new(108,71),[System.Drawing.Point]::new(140,182),[System.Drawing.Point]::new(164,112),[System.Drawing.Point]::new(179,128),[System.Drawing.Point]::new(213,128))
$graphics.DrawLines($pen,$points)
$bitmap.Save((Join-Path $iconRoot 'icon.png'),[System.Drawing.Imaging.ImageFormat]::Png)
$icon = [System.Drawing.Icon]::FromHandle($bitmap.GetHicon())
$stream = [System.IO.File]::Create((Join-Path $iconRoot 'icon.ico'))
$icon.Save($stream)
$stream.Dispose()
$icon.Dispose()
$pen.Dispose()
$border.Dispose()
$brush.Dispose()
$path.Dispose()
$graphics.Dispose()
$bitmap.Dispose()
