import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import nodemailer from 'nodemailer';

const { SMTP_HOST, SMTP_USER } = process.env;
const puerto = Number(process.env.SMTP_PORT || 465);

// En Windows la clave local solo se puede descifrar con el usuario que la guardó.
if (!process.env.SMTP_PASS && process.platform === 'win32') {
    try {
        process.env.SMTP_PASS = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `
            $ErrorActionPreference = 'Stop'
            $clave = Get-ItemPropertyValue -LiteralPath 'HKCU:\\Software\\SATXLab\\Facturacion' -Name SMTP
            [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
            [Console]::Write([Net.NetworkCredential]::new('', (ConvertTo-SecureString $clave)).Password)
        `], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 });
    } catch {
        console.warn('No se encontró la clave SMTP. Ejecuta npm run configurar-correo en backend.');
    }
}

const correo = SMTP_HOST && SMTP_USER && process.env.SMTP_PASS && [465, 587].includes(puerto)
    ? nodemailer.createTransport({
        host: SMTP_HOST, port: puerto, secure: puerto === 465, requireTLS: true,
        auth: { user: SMTP_USER, pass: process.env.SMTP_PASS },
        connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
        disableFileAccess: true, disableUrlAccess: true
    }, { from: { name: 'SATX LAB', address: SMTP_USER } })
    : null;

export default correo;
