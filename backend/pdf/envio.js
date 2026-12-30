import PDFDocument from 'pdfkit';
import { buffer } from 'node:stream/consumers';

const fecha = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City', dateStyle: 'medium', timeStyle: 'medium', hour12: false
});

const generarPdfEnvio = envio => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 40, info: { Title: 'Envío #' + envio.id } });
    const contenido = buffer(doc);
    const categoria = envio.tipo === 'TMEC' ? 'T-MEC' : 'NO T-MEC';
    let pagina = 0;
    const encabezado = () => {
        if (pagina++) doc.addPage();
        doc.font('Helvetica-Bold').fontSize(19).fillColor('#223552')
            .text('SATX LAB   /   Envío #' + envio.id, 40, 40)
            .fontSize(13).fillColor('#12675e').text(categoria, 450, 45, { align: 'right' });
        doc.font('Helvetica').fontSize(11).fillColor('#425570')
            .text(fecha.format(envio.fecha_envio) + '     |     ' + envio.trabajos.length + ' trabajos', 40, 74)
            .text('Operador: ' + envio.operador.nombre, 40, 94);
        doc.roundedRect(40, 130, 532, 47, 5).fill('#eaf5f2');
        doc.font('Helvetica-Bold').fillColor('#12675e').text('Guía', 52, 147)
            .font('Courier-Bold').text(envio.guia.match(/.{1,65}/g).join('\n'), 105, 141);
        doc.rect(40, 191, 532, 26).fill('#eef2f8');
        doc.fillColor('#25385f').font('Helvetica-Bold').fontSize(10)
            .text('#', 50, 200).text('Trabajo', 94, 200).text('Fecha de escaneo', 375, 200);
        doc.font('Helvetica').fontSize(9).text('Envío #' + envio.id + '    /    Página ' + pagina, 40, 729, { align: 'right' });
    };
    encabezado();
    let y = 217;
    envio.trabajos.forEach((item, i) => {
        const alto = item.trabajo.length > 40 ? 39 : 25;
        if (y + alto > 710) {
            encabezado();
            y = 217;
        }
        doc.font('Helvetica').fontSize(10).fillColor('#40536d')
            .text(String(i + 1), 50, y + 8)
            .text(item.trabajo.match(/.{1,40}/g).join('\n'), 94, y + 8)
            .text(fecha.format(item.fecha_escaneo), 375, y + 8);
        y += alto;
        doc.moveTo(40, y).lineTo(572, y).strokeColor('#e3e9f1').stroke();
    });
    doc.end();
    return contenido;
};

export default generarPdfEnvio;
