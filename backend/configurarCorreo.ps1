$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$ventana = New-Object Windows.Forms.Form
$ventana.Text = 'SATX LAB - Configurar correo'
$ventana.StartPosition = 'CenterScreen'
$ventana.FormBorderStyle = 'FixedDialog'
$ventana.MaximizeBox = $false
$ventana.TopMost = $true
$ventana.ClientSize = [Drawing.Size]::new(450,175)
$etiqueta = New-Object Windows.Forms.Label
$etiqueta.SetBounds(18,16,415,40)
$etiqueta.Text = "Clave del buzón de notificaciones de cPanel.`r`nSe guardará cifrada para tu usuario de Windows."
$campo = New-Object Windows.Forms.TextBox
$campo.SetBounds(18,60,414,28)
$campo.UseSystemPasswordChar = $true
$boton = New-Object Windows.Forms.Button
$boton.SetBounds(262,116,170,36)
$boton.Text = 'Verificar y guardar'
$ventana.AcceptButton = $boton
$ventana.Controls.AddRange(@($etiqueta,$campo,$boton))
$boton.Add_Click({
    if (!$campo.Text) { return }
    $boton.Enabled = $false
    $ventana.UseWaitCursor = $true
    try {
        $env:SMTP_PASS = $campo.Text
        node --input-type=module -e "import smtp from './config/correo.js'; try { await smtp.verify() } catch { process.exitCode = 1 }"
        if ($LASTEXITCODE -ne 0) {
            $etiqueta.Text = 'No se pudo autenticar el buzón. Revisa la clave y la conexión.'
            return
        }
        $ruta = 'HKCU:\Software\SATXLab\Facturacion'
        New-Item -Path $ruta -Force | Out-Null
        $cifrada = ConvertFrom-SecureString (ConvertTo-SecureString $campo.Text -AsPlainText -Force)
        Set-ItemProperty -LiteralPath $ruta -Name SMTP -Value $cifrada
        $ventana.DialogResult = 'OK'
    } finally {
        $campo.Clear()
        Remove-Item Env:SMTP_PASS -ErrorAction SilentlyContinue
        $ventana.UseWaitCursor = $false
        $boton.Enabled = $true
    }
})
if ($ventana.ShowDialog() -eq 'OK') {
    Write-Output 'SMTP verificado. Reinicia el backend para cargar la clave.'
} else { exit 1 }
