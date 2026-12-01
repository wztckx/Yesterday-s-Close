import React, { useEffect, useRef } from 'react';

export type BackdropTone = 'pincer' | 'blue' | 'red' | 'brass';

interface ExchangeBackdropProps {
  tone: BackdropTone;
}

/**
 * Fullscreen Parallax Art-Deco Stock Exchange Hall Backdrop
 * Renders the bespoke TENET Split Blue/Red Stock Exchange painting with
 * smooth mouse parallax and dynamic phase lighting scrims.
 */
export const ExchangeBackdrop: React.FC<ExchangeBackdropProps> = ({ tone }) => {
  const imgRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let rafId = 0;

    const onMove = (e: MouseEvent) => {
      tx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * -18;
      ty = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * -12;
    };

    const tick = () => {
      cx += (tx - cx) * 0.06;
      cy += (ty - cy) * 0.06;
      if (imgRef.current) {
        imgRef.current.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0) scale(1.05)`;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className={`exchange-backdrop exchange-tone-${tone}`} aria-hidden="true">
      <div ref={imgRef} className="exchange-backdrop-art" />
      <div className="exchange-backdrop-scrim" />
    </div>
  );
};
