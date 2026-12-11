# Video "Cómo usar la app"

Graba la app real en un marco de celular, con un rótulo por paso. Sale vertical (1080 × 1920), para WhatsApp.

1. Servir la app: `cd maderas-app && python3 -m http.server 8081`
2. Servir esta carpeta: `python3 -m http.server 8082`
3. Grabar: `node grabar.js` (deja un .webm en `crudo/`)
4. Pasar a MP4: `ffmpeg -ss 1.8 -i crudo/*.webm -c:v libx264 -crf 21 -pix_fmt yuv420p -r 30 -movflags +faststart -an video.mp4`

## Voz
1. Grabar los 9 bloques con `grabador.html` (abrirlo en Chrome o Edge) y bajar el ZIP.
2. Limpiar cada audio: `ffmpeg -i 01-intro.webm -af "silenceremove=start_periods=1:start_threshold=-40dB,areverse,silenceremove=start_periods=1:start_threshold=-40dB,areverse,highpass=f=80,afftdn=nf=-25,loudnorm=I=-16:TP=-1.5:LRA=7" -ac 1 -ar 48000 01-intro.wav`
3. Ubicar cada audio 0,5 s después del comienzo de su escena (los tiempos los imprime `grabar.js`, restando el recorte de 1,8 s) con `adelay`, mezclar con `amix=normalize=0` y unir con `-c:v copy -c:a aac`.
   Si un audio dura más que su escena, alargar la espera de esa escena en `grabar.js` y regrabar.
