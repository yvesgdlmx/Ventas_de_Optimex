import 'dotenv/config';
import nodemailer from 'nodemailer';

const { SMTP_HOST, SMTP_USER } = process.env;
const puerto = Number(process.env.SMTP_PORT || 465);

const correo = SMTP_HOST && SMTP_USER && process.env.SMTP_PASS && [465, 587].includes(puerto)
    ? nodemailer.createTransport({
        host: SMTP_HOST, port: puerto, secure: puerto === 465, requireTLS: true,
        auth: { user: SMTP_USER, pass: process.env.SMTP_PASS },
        connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
        disableFileAccess: true, disableUrlAccess: true
    }, { from: { name: 'SATX LAB', address: SMTP_USER } })
    : null;

export default correo;
