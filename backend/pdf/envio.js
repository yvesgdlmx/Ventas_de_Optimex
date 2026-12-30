import PDFDocument from 'pdfkit';
import { buffer } from 'node:stream/consumers';

const fecha = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City', dateStyle: 'medium', timeStyle: 'medium', hour12: false
});

const generarPdfEnvio = envio => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 40, info: { Title: 'Envío #' + envio.id } });
    const contenido = buffer(doc);
    let y;
    let pagina = 0;
    const encabezado = () => {
        if (pagina++) doc.addPage();
        doc.font('Helvetica-Bold').fontSize(19).fillColor('#223552')
            .text('SATX LAB   /   Envío #' + envio.id, 40, 40)
            .fontSize(13).fillColor('#12675e').text('Total: ' + envio.cantidad, 450, 45, { align: 'right' });
        doc.font('Helvetica').fontSize(11).fillColor('#425570')
            .text(fecha.format(envio.fecha_envio), 40, 74)
            .text('Operador: ' + envio.operador.nombre, 40, 94);
        doc.fontSize(9).text('Envío #' + envio.id + '    /    Página ' + pagina, 40, 729, { align: 'right' });
        y = 128;
    };
    const encabezadoSeccion = seccion => {
        if (y + (seccion.cantidad ? 120 : 55) > 710) encabezado();
        doc.roundedRect(40, y, 532, 50, 5).fill('#eaf5f2');
        doc.font('Helvetica-Bold').fontSize(11).fillColor('#12675e')
            .text(seccion.nombre + '   |   Trabajos: ' + seccion.cantidad, 52, y + 7)
            .font('Courier-Bold').fontSize(10)
            .text(seccion.guia ? 'Guía: ' + seccion.guia.match(/.{1,70}/g).join('\n') : 'Sin trabajos · Sin guía', 52, y + 23);
        y += 54;
        if (!seccion.cantidad) return;
        doc.rect(40, y, 532, 26).fill('#eef2f8');
        doc.fillColor('#25385f').font('Helvetica-Bold').fontSize(10)
            .text('#', 50, y + 9).text('Trabajo', 94, y + 9).text('Fecha de escaneo', 375, y + 9);
        y += 26;
    };
    encabezado();
    for (const seccion of envio.secciones) {
        encabezadoSeccion(seccion);
        seccion.trabajos.forEach((item, i) => {
            const alto = item.trabajo.length > 40 ? 39 : 25;
            if (y + alto > 710) encabezadoSeccion(seccion);
            doc.font('Helvetica').fontSize(10).fillColor('#40536d')
                .text(String(i + 1), 50, y + 8)
                .text(item.trabajo.match(/.{1,40}/g).join('\n'), 94, y + 8)
                .text(fecha.format(item.fecha_escaneo), 375, y + 8);
            y += alto;
            doc.moveTo(40, y).lineTo(572, y).strokeColor('#e3e9f1').stroke();
        });
        y += 16;
    }
    doc.end();
    return contenido;
};

export default generarPdfEnvio;
