# Video "Cómo usar la app"

Graba la app real en un marco de celular, con un rótulo por paso. Sale vertical (1080 × 1920), para WhatsApp.

1. Servir la app: `cd maderas-app && python3 -m http.server 8081`
2. Servir esta carpeta, con `logo-blanco.png` y `qr.png` copiados de `docs/maderas-roca/` o de la app: `python3 -m http.server 8082`
3. Grabar: `node grabar.js` (deja un .webm en `crudo/`)
4. Pasar a MP4: `ffmpeg -ss 1.8 -i crudo/*.webm -c:v libx264 -crf 21 -pix_fmt yuv420p -r 30 -movflags +faststart -an video.mp4`
