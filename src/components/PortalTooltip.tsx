"use client";

import React, { useState, useRef, useLayoutEffect, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";

interface PortalTooltipProps {
  tooltip: React.ReactNode;
  children: React.ReactNode;
  align?: "left" | "right" | "center";
  className?: string;
}

export default function PortalTooltip({
  tooltip,
  children,
  align = "left",
  className = "inline-flex shrink-0",
}: PortalTooltipProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: -9999,
    left: -9999,
    ready: false,
  });
  const triggerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const computePosition = useCallback(() => {
    if (!triggerRef.current || !tooltipRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const tipRect = tooltipRef.current.getBoundingClientRect();
    const margin = 8;
    const edgePad = 12;

    let top = rect.top - tipRect.height - margin;
    if (top < edgePad) {
      top = rect.bottom + margin;
    }
    if (top + tipRect.height > window.innerHeight - edgePad) {
      top = Math.max(edgePad, window.innerHeight - tipRect.height - edgePad);
    }

    let left =
      align === "right"
        ? rect.right - tipRect.width
        : align === "center"
        ? rect.left + rect.width / 2 - tipRect.width / 2
        : rect.left;

    if (left + tipRect.width > window.innerWidth - edgePad) {
      left = window.innerWidth - tipRect.width - edgePad;
    }
    if (left < edgePad) {
      left = edgePad;
    }

    setCoords({ top, left, ready: true });
  }, [align]);

  useLayoutEffect(() => {
    if (isOpen) {
      computePosition();
    }
  }, [isOpen, computePosition, tooltip]);

  useEffect(() => {
    if (!isOpen) return;
    const handleDismiss = () => setIsOpen(false);
    window.addEventListener("scroll", handleDismiss, true);
    window.addEventListener("resize", handleDismiss);
    window.addEventListener("mousedown", handleDismiss, true);
    return () => {
      window.removeEventListener("scroll", handleDismiss, true);
      window.removeEventListener("resize", handleDismiss);
      window.removeEventListener("mousedown", handleDismiss, true);
    };
  }, [isOpen]);

  return (
    <div
      ref={triggerRef}
      className={className}
      onMouseEnter={() => {
        setCoords({ top: -9999, left: -9999, ready: false });
        setIsOpen(true);
      }}
      onMouseLeave={() => setIsOpen(false)}
    >
      {children}
      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={tooltipRef}
            style={{
              position: "fixed",
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              visibility: coords.ready ? "visible" : "hidden",
            }}
            className="z-[100150] pointer-events-none select-none"
          >
            {tooltip}
          </div>,
          document.body
        )}
    </div>
  );
}
