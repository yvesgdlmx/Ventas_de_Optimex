import { randomBytes } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import validator from 'validator';
import bcrypt from 'bcrypt';
import Usuario from './models/Usuario.js';
import db from './config/db.js';

// Solo se ejecuta desde la consola, nunca como registro público.
try {
    const correo = process.argv[2]?.trim().toLowerCase() || '';
    await Usuario.sync({ logging: false });
    if (await Usuario.count({ logging: false })) {
        console.log('Ya existen cuentas de facturación. No se modificó ninguna.');
    } else if (!validator.isEmail(correo, { allow_utf8_local_part: false })) {
        console.error('Indica un correo válido con npm run crear-admin -- correo@empresa.com');
        process.exitCode = 1;
    } else {
        const password = randomBytes(18).toString('base64url');
        const archivo = join(await mkdtemp(join(tmpdir(), 'SATX-')), 'Acceso-inicial.txt');
        await writeFile(archivo, 'Facturación INK · SATX LAB\r\nCorreo: ' + correo + '\r\nContraseña temporal: ' +
            password + '\r\nCámbiala en el primer acceso y elimina este archivo.', { flag: 'wx', mode: 0o600 });
        await Usuario.create({
            nombre: 'Administrador', correo, rol: 'admin', password: await bcrypt.hash(password, 12)
        }, { logging: false });
        console.log('Credenciales temporales en', archivo);
    }
} catch (error) {
    console.error('No se pudo inicializar el administrador', error.name);
    process.exitCode = 1;
} finally {
    await db.close();
}
