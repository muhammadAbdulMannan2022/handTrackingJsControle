import React, { useRef, useEffect, useState, useCallback } from "react";
import Webcam from "react-webcam";
import {
  HandLandmarker,
  FilesetResolver,
  DrawingUtils,
} from "@mediapipe/tasks-vision";

// Smoothness/Physics Params
const LERP = 0.22;
const CLICK_DIST = 0.05;
const SCROLL_ACCEL = 1.8;

const AeroInterface: React.FC = () => {
  const webcamRef = useRef<Webcam>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const trackerRef = useRef<HandLandmarker | null>(null);
  
  const pos = useRef({ x: 0.5, y: 0.5, lastY: 0, vY: 0 });
  const [isTracking, setIsTracking] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    async function initInternal() {
      const vision = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm");
      trackerRef.current = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task",
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        numHands: 1,
      });
      setIsLoaded(true);
    }
    initInternal();
  }, []);

  const update = useCallback(async () => {
    const video = webcamRef.current?.video;
    if (!video || !trackerRef.current || video.readyState < 2) {
      requestAnimationFrame(update);
      return;
    }

    const start = performance.now();
    const results = await trackerRef.current.detectForVideo(video, start);
    const cursor = cursorRef.current;

    if (results.landmarks && results.landmarks.length > 0) {
      if (!isTracking) setIsTracking(true);
      const lm = results.landmarks[0];

      // 1. LERP Movement
      const tx = 1 - lm[8].x;
      const ty = lm[8].y;
      pos.current.x += (tx - pos.current.x) * LERP;
      pos.current.y += (ty - pos.current.y) * LERP;

      const screenX = pos.current.x * window.innerWidth;
      const screenY = pos.current.y * window.innerHeight;

      // 2. Gesture Calculation
      const d = (p1: any, p2: any) => Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const isPinch = d(lm[4], lm[8]) < CLICK_DIST;
      const isFist = [8, 12, 16, 20].every(i => lm[i].y > lm[i-2].y);

      // 3. Ultra-Smooth Cursor (Native DOM)
      if (cursor) {
        cursor.style.display = "block";
        cursor.style.left = `${screenX}px`;
        cursor.style.top = `${screenY}px`;
        cursor.style.transform = `translate(-50%, -50%) scale(${isPinch ? 0.7 : isFist ? 1.5 : 1})`;
        cursor.style.backgroundColor = isPinch ? "#3b82f6" : "transparent";
        cursor.style.borderColor = isFist ? "#22d3ee" : "white";
        cursor.style.boxShadow = isPinch ? "0 0 40px #3b82f6" : "none";
      }

      // 4. Kinetic Scroll
      if (isFist) {
        const delta = (screenY - pos.current.lastY) * SCROLL_ACCEL;
        pos.current.vY = delta;
        window.scrollBy(0, delta);
      } else {
        pos.current.vY *= 0.94;
        if (Math.abs(pos.current.vY) > 0.1) window.scrollBy(0, pos.current.vY);
      }

      // 5. Smart Click Dispatch
      if (isPinch && cursor?.dataset.pinching !== 'true') {
        const target = document.elementFromPoint(screenX, screenY);
        if (target && !target.closest('#sensor-container')) {
          (target as HTMLElement).click();
          // Visual feedback
          const ring = document.createElement('div');
          ring.style.cssText = `position:fixed;left:${screenX-25}px;top:${screenY-25}px;width:50px;height:50px;border:3px solid #3b82f6;border-radius:50%;pointer-events:none;z-index:99999;animation:ping 0.5s ease-out forwards;`;
          document.body.appendChild(ring);
          setTimeout(() => ring.remove(), 500);
        }
      }
      
      if (cursor) cursor.dataset.pinching = isPinch ? 'true' : 'false';
      pos.current.lastY = screenY;

      // Draw Feed Skeleton
      const ctx = canvasRef.current?.getContext("2d");
      if (ctx && canvasRef.current) {
        canvasRef.current.width = video.videoWidth;
        canvasRef.current.height = video.videoHeight;
        const du = new DrawingUtils(ctx);
        du.drawLandmarks(lm, { color: isPinch ? "#3b82f6" : "white", radius: 1 });
        du.drawConnectors(lm, HandLandmarker.HAND_CONNECTIONS, { color: "rgba(255,255,255,0.2)", lineWidth: 1 });
      }
    } else {
      if (isTracking) setIsTracking(false);
      if (cursor) cursor.style.display = "none";
    }

    requestAnimationFrame(update);
  }, [isTracking]);

  useEffect(() => { if (isLoaded) update(); }, [isLoaded]);

  return (
    <div style={{ minHeight: '400vh' }}>
      {/* Background Ambience */}
      <div className="fixed inset-0" style={{ pointerEvents: 'none', overflow: 'hidden' }}>
        <div className="absolute" style={{ top: '-10%', right: '-10%', width: '500px', height: '500px', background: 'rgba(59, 130, 246, 0.15)', filter: 'blur(120px)', borderRadius: '50%' }} />
        <div className="absolute" style={{ bottom: '10%', left: '-5%', width: '400px', height: '400px', background: 'rgba(34, 211, 238, 0.1)', filter: 'blur(100px)', borderRadius: '50%' }} />
      </div>

      <nav className="fixed w-full p-12 z-50 flex justify-between items-start" style={{ pointerEvents: 'none' }}>
        <div className="flex flex-col gap-2">
          <h1 className="text-gradient" style={{ fontSize: '3rem', fontWeight: 900, letterSpacing: '-0.05em', lineHeight: 1 }}>AERO OS</h1>
          <div className="flex items-center gap-2">
            <div className={`status-dot ${isTracking ? 'dot-active' : 'dot-searching'}`} />
            <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', fontWeight: 700, letterSpacing: '0.2em', textTransform: 'uppercase' }}>
              {isTracking ? 'Link Confirmed' : 'Awaiting Input'}
            </span>
          </div>
        </div>
        <div style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border)', padding: '0.6rem 1.2rem', borderRadius: '5rem', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', backdropFilter: 'blur(10px)' }}>
          AERO CONTROLLER v3.0
        </div>
      </nav>

      <main className="max-w-6xl pt-72 p-12 gap-8 flex flex-col" style={{ position: 'relative' }}>
        <section className="premium-card">
          <div style={{ color: 'var(--blue)', fontWeight: 800, letterSpacing: '0.3em', fontSize: '0.8rem', marginBottom: '1.5rem', textTransform: 'uppercase' }}>
            Future of Spatial Browsing
          </div>
          <h2 className="heading-huge">ZERO <br /> TOUCH.</h2>
          <p style={{ fontSize: '2rem', color: 'var(--text-secondary)', fontWeight: 300, marginTop: '2rem', maxWidth: '600px', lineHeight: 1.3 }}>
            Control your workspace with simple hand gestures. Point, Pinch, and Glide.
          </p>
          
          <div className="flex gap-4" style={{ marginTop: '4rem' }}>
            <button 
              className="btn-primary" 
              onClick={() => alert("GESTURE VERIFIED: Index Pinch Click was successful.")}
            >
              PINCH TO TEST
            </button>
            <div style={{ border: '2px solid var(--border)', padding: '1.5rem 3rem', borderRadius: '1.5rem', display: 'flex', alignItems: 'center', fontWeight: 700, color: 'var(--text-secondary)' }}>
              FIST TO SCROLL ↓
            </div>
          </div>
        </section>

        <div className="flex" style={{ gap: '2rem', marginTop: '4rem', paddingBottom: '20rem' }}>
          {[1, 2, 3].map(i => (
            <div key={i} className="sub-card" style={{ flex: 1, minHeight: '400px', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
              <div style={{ color: 'var(--blue)', fontWeight: 700, fontSize: '0.9rem', marginBottom: '1rem' }}>MODULE 0{i}</div>
              <h3 style={{ fontSize: '2.5rem', fontWeight: 800 }}>Spatial Core <br /> {i === 1 ? 'Mapping' : i === 2 ? 'Tracking' : 'Logic'}</h3>
            </div>
          ))}
        </div>
      </main>

      {/* Sensor Monitor Container */}
      <div id="sensor-container" className="fixed">
        <div style={{ position: 'relative' }}>
          <Webcam ref={webcamRef} mirrored className="webcam-feed" />
          <canvas ref={canvasRef} className="absolute inset-0" style={{ width: '100%', height: '100%', pointerEvents: 'none',transform:"rotateY(180deg)" }} />
        </div>
        <div className="flex justify-between items-center p-8" style={{ padding: '1.5rem' }}>
           <div className="flex items-center gap-2">
             <div style={{ width: '6px', height: '6px', backgroundColor: 'var(--blue)', borderRadius: '50%', animation: 'ping 1s infinite' }} />
             <span style={{ fontSize: '0.6rem', fontWeight: 800, letterSpacing: '0.1em', color: 'var(--blue)', textTransform: 'uppercase' }}>Live Data Stream</span>
           </div>
           <span style={{ fontSize: '0.6rem', color: '#444', fontWeight: 700 }}>30 FPS / GPU</span>
        </div>
      </div>

      {/* GLOBAL CURSOR */}
      <div id="global-cursor" ref={cursorRef} />

      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes ping {
          from { transform: scale(1); opacity: 1; }
          to { transform: scale(1.5); opacity: 0; }
        }
        body { cursor: ${isTracking ? 'none' : 'default'} !important; }
        ::-webkit-scrollbar { width: 0px; }
      `}} />
    </div>
  );
};

export default AeroInterface;
