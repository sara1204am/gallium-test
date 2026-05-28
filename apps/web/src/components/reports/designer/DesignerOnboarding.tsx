'use client';
import React, { useState, useEffect } from 'react';
import { Button } from 'primereact/button';

interface Step {
  title: string;
  description: string;
  spotlightSelector: string;
  position: 'bottom' | 'left';
}

const STEPS: Step[] = [
  {
    title: 'Añadir elementos',
    description: 'Usa la barra de herramientas para agregar texto, tablas, gráficos, imágenes y más a tu reporte.',
    spotlightSelector: '[data-onboarding="toolbar-elements"]',
    position: 'bottom',
  },
  {
    title: 'El canvas',
    description: 'Arrastrá y redimensioná los elementos en el canvas. Usá Ctrl+Scroll para hacer zoom.',
    spotlightSelector: '[data-onboarding="canvas"]',
    position: 'bottom',
  },
  {
    title: 'Panel de propiedades',
    description: 'Seleccioná un elemento para editar su posición, estilo, datos y propiedades específicas.',
    spotlightSelector: '[data-onboarding="properties-panel"]',
    position: 'left',
  },
];

const STORAGE_KEY = 'report-designer-onboarded';

export function DesignerOnboarding() {
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(false);
  const [spotlightRect, setSpotlightRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && localStorage.getItem(STORAGE_KEY) !== 'true') {
      setVisible(true);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    const current = STEPS[step];
    if (!current) return;

    function updateRect() {
      const el = document.querySelector(current!.spotlightSelector);
      if (el) setSpotlightRect(el.getBoundingClientRect());
    }

    updateRect();
    window.addEventListener('resize', updateRect);
    return () => window.removeEventListener('resize', updateRect);
  }, [visible, step]);

  function dismiss() {
    localStorage.setItem(STORAGE_KEY, 'true');
    setVisible(false);
  }

  function next() {
    if (step < STEPS.length - 1) {
      setStep((s) => s + 1);
    } else {
      dismiss();
    }
  }

  if (!visible) return null;

  const current = STEPS[step]!;
  const PADDING = 8;

  // Build spotlight box-shadow: inset color is transparent so the spotlight is a "hole"
  const shadowStyle: React.CSSProperties = spotlightRect
    ? {
        boxShadow: `
          0 0 0 9999px rgba(0, 0, 0, 0.55),
          0 0 0 2px var(--color-primary, #6366f1)
        `,
        position: 'fixed',
        top: spotlightRect.top - PADDING,
        left: spotlightRect.left - PADDING,
        width: spotlightRect.width + PADDING * 2,
        height: spotlightRect.height + PADDING * 2,
        borderRadius: 6,
        pointerEvents: 'none',
        zIndex: 9998,
        transition: 'top 200ms, left 200ms, width 200ms, height 200ms',
      }
    : {};

  // Popover position relative to spotlight
  let popoverStyle: React.CSSProperties = {};
  if (spotlightRect) {
    if (current.position === 'bottom') {
      popoverStyle = {
        position: 'fixed',
        top: spotlightRect.bottom + PADDING + 12,
        left: Math.min(spotlightRect.left, window.innerWidth - 300),
        zIndex: 9999,
      };
    } else {
      popoverStyle = {
        position: 'fixed',
        top: spotlightRect.top,
        left: spotlightRect.left - 300 - 12,
        zIndex: 9999,
      };
    }
  }

  return (
    <>
      {/* Overlay — only catches clicks outside spotlight */}
      <div
        style={{ position: 'fixed', inset: 0, zIndex: 9997, cursor: 'default' }}
        onClick={dismiss}
        aria-hidden="true"
      />

      {/* Spotlight hole via box-shadow */}
      {spotlightRect && <div style={shadowStyle} />}

      {/* Popover card */}
      <div
        style={{
          ...popoverStyle,
          width: 280,
          background: 'var(--color-surface, #fff)',
          border: '1px solid var(--color-border)',
          borderRadius: 10,
          padding: 16,
          boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Step indicator */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
          {STEPS.map((_, i) => (
            <span
              key={i}
              style={{
                flex: 1,
                height: 3,
                borderRadius: 2,
                background: i <= step ? 'var(--color-primary, #6366f1)' : 'var(--color-border)',
                transition: 'background 200ms',
              }}
            />
          ))}
        </div>

        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6, color: 'var(--color-text-primary)' }}>
          {current.title}
        </div>
        <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 16, lineHeight: 1.5 }}>
          {current.description}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Button
            label="Omitir"
            size="small"
            text
            severity="secondary"
            onClick={dismiss}
            style={{ fontSize: 11 }}
          />
          <Button
            label={step < STEPS.length - 1 ? 'Siguiente' : 'Comenzar'}
            size="small"
            onClick={next}
            style={{ fontSize: 11 }}
          />
        </div>
      </div>
    </>
  );
}
