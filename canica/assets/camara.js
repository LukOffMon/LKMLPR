// La vista. El video se analiza aquí mismo, en el teléfono; ningún cuadro se guarda ni se manda.
import { gesto } from './manos.js';
const V = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14', M = 'https://storage.googleapis.com/mediapipe-models/';
export async function mira({ alGesto, alCara, video, fuente }) {
  let st = null; const v = video || document.createElement('video');
  if (!fuente) { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15 } }, audio: false }); v.muted = true; v.playsInline = true; v.srcObject = st; await v.play(); }
  let H, F; try {
    const { FilesetResolver, HandLandmarker, FaceLandmarker } = await import(V + '/vision_bundle.mjs'), w = await FilesetResolver.forVisionTasks(V + '/wasm'), crea = async (C, modelo, o) => { for (const delegate of ['GPU', 'CPU']) try { return await C.createFromOptions(w, { baseOptions: { modelAssetPath: M + modelo, delegate }, runningMode: 'VIDEO', ...o }); } catch (e) { if (delegate === 'CPU') throw e; } };
    F = await crea(FaceLandmarker, 'face_landmarker/face_landmarker/float16/1/face_landmarker.task', { numFaces: 1, outputFaceBlendshapes: true }); H = await crea(HandLandmarker, 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', { numHands: 1 });
  } catch (e) { st?.getTracks().forEach((t) => t.stop()); throw e; }
  const r = { cara: null, dedo: null, oscuro: false, lento: false, st, ms: 0 }, lz = document.createElement('canvas'); lz.width = 16; lz.height = 12; const lc = lz.getContext('2d', { willReadFrequently: true });
  let vive = true, turno = 0, ult = null, veces = 0, soltado = 0, tick = 0, sinCara = 0, guin = 0, uT = 0, son = 0, boca = 0, luzT = 0;
  const paso = () => {
    if (!vive) return; const t0 = performance.now(); let esp = 85;
    if (!document.hidden && (fuente || v.readyState >= 2)) {
      const im = fuente || v, W = im.videoWidth || im.width, A = W / (im.videoHeight || im.height), t = uT = Math.max(uT + 1, t0);
      try {
        if (turno++ % 2) { // cara
          const x = F.detectForVideo(im, t), c = x.faceLandmarks[0]; if (c) {
            const alto = Math.hypot((c[10].x - c[152].x) * A, c[10].y - c[152].y), n = c[168], b = Object.fromEntries((x.faceBlendshapes[0]?.categories || []).map((q) => [q.categoryName, q.score]));
            r.cara = { x: cl(-(n.x - 0.5) * 2.3), y: cl((n.y - 0.45) * 2.1), cerca: Math.max(0, Math.min(1, (alto - 0.25) / 0.55)), giro: Math.atan2(c[263].y - c[33].y, (c[263].x - c[33].x) * A) };
            if (sinCara > 0.35 && sinCara < 4) alCara('asomo'); sinCara = 0; const sm = ((b.mouthSmileLeft || 0) + (b.mouthSmileRight || 0)) / 2; if (sm > 0.5) { if (++son > 2) alCara('sonrisa'); } else son = 0; const d = (b.eyeBlinkLeft || 0) - (b.eyeBlinkRight || 0); if (Math.abs(d) > 0.38) { if (++guin === 2) alCara('guino'); } else guin = 0; if ((b.jawOpen || 0) > 0.55) { if (++boca === 2) alCara('boca'); } else boca = 0;
          } else { sinCara += 0.2; if (sinCara > 0.5) r.cara = null; }
        } else { // mano
          const x = H.detectForVideo(im, t), m = x.landmarks[0]?.map((p) => ({ x: p.x * A, y: p.y })), g = gesto(m); r.dedo = g === 'apunta' ? { x: cl(-(m[8].x / A - 0.5) * 2.3), y: cl((m[8].y - 0.45) * 2.1) } : null;
          if (g && g === ult) veces++; else { veces = 0; if (!g) soltado++; } if (g) soltado = 0; if (g && veces === 2 && g !== 'apunta' && r.previo !== g) { r.previo = g; alGesto(g); } if (soltado > 4) r.previo = null; ult = g; r.mano = !!m;
        }
        if (++tick % 10 === 0) { lc.drawImage(im, 0, 0, 16, 12); const d = lc.getImageData(0, 0, 16, 12).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; r.luz = s / (192 * 765); luzT = r.luz < 0.07 ? luzT + 1 : 0; r.oscuro = luzT > 2; }
      } catch (e) { r.error = String(e); }
      r.ms = r.ms * 0.8 + (performance.now() - t0) * 0.2; esp = r.lento ? 700 : Math.max(85, r.ms * 3); // en teléfonos lentos mira menos seguido
    }
    setTimeout(paso, esp);
  }; const cl = (x) => Math.max(-1, Math.min(1, x)); paso(); r.parar = () => { vive = false; st?.getTracks().forEach((t) => t.stop()); F.close(); H.close(); }; return r;
}
