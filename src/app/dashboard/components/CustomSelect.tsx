"use client";

import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";

export interface Option {
  value: string;
  label: string | React.ReactNode;
  className?: string;
  disabled?: boolean;
}

interface CustomSelectProps {
  value: string;
  onChange: (val: string) => void;
  options: Option[];
  triggerClassName?: string;
  dropdownClassName?: string;
  renderValue?: (value: string) => React.ReactNode;
  placeholder?: string;
}

export default function CustomSelect({
  value,
  onChange,
  options,
  triggerClassName = "text-slate-700 font-medium bg-white border border-slate-200 rounded-full px-3 py-1.5 text-sm shadow-sm hover:border-slate-300 transition-colors",
  dropdownClassName = "w-48",
  renderValue,
  placeholder = "Select...",
}: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    minWidth: number;
    maxHeight: number;
    ready: boolean;
  }>({ left: 0, minWidth: 160, maxHeight: 240, ready: false });

  const dropdownRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    if (!dropdownRef.current || typeof window === "undefined") return;
    const rect = dropdownRef.current.getBoundingClientRect();
    const edgePad = 10;
    const gap = 4;
    const spaceBelow = window.innerHeight - rect.bottom - edgePad;
    const spaceAbove = rect.top - edgePad;
    const openUpward = spaceBelow < 210 && spaceAbove > spaceBelow;

    const menuWidth = menuRef.current ? Math.max(menuRef.current.offsetWidth, rect.width) : Math.max(192, rect.width);
    const wantsRightAlign = dropdownClassName.includes("right-0");
    let left = wantsRightAlign ? rect.right - menuWidth : rect.left;

    if (left + menuWidth > window.innerWidth - edgePad) {
      left = Math.max(edgePad, window.innerWidth - menuWidth - edgePad);
    }
    if (left < edgePad) left = edgePad;

    if (openUpward) {
      setMenuPos({
        bottom: window.innerHeight - rect.top + gap,
        left,
        minWidth: rect.width,
        maxHeight: Math.max(140, Math.min(260, spaceAbove)),
        ready: true,
      });
    } else {
      setMenuPos({
        top: rect.bottom + gap,
        left,
        minWidth: rect.width,
        maxHeight: Math.max(140, Math.min(260, spaceBelow)),
        ready: true,
      });
    }
  }, [dropdownClassName]);

  useLayoutEffect(() => {
    if (isOpen) {
      updatePosition();
    }
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleScrollOrResize = (e: Event) => {
      if (menuRef.current && e.target && menuRef.current.contains(e.target as Node)) {
        return;
      }
      updatePosition();
    };
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  const handleSelect = (e: React.MouseEvent, val: string) => {
    e.stopPropagation();
    onChange(val);
    setIsOpen(false);
  };

  const selectedOption = options.find((o) => o.value === value);
  const isLeftAligned = triggerClassName?.includes("text-left");

  return (
    <div className="relative" ref={dropdownRef}>
      <div
        className={`flex items-center cursor-pointer ${triggerClassName}`}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
      >
        {!isLeftAligned && <div className="w-[14px] shrink-0" />}
        <span className={`flex-1 truncate ${isLeftAligned ? "text-left" : "text-center"}`}>
          {renderValue ? renderValue(value) : selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown size={14} className={`shrink-0 transition-transform ml-1 ${isOpen ? "rotate-180" : ""}`} />
      </div>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: menuPos.top !== undefined ? `${menuPos.top}px` : undefined,
              bottom: menuPos.bottom !== undefined ? `${menuPos.bottom}px` : undefined,
              left: `${menuPos.left}px`,
              minWidth: `${menuPos.minWidth}px`,
              maxHeight: `${menuPos.maxHeight}px`,
              visibility: menuPos.ready ? "visible" : "hidden",
            }}
            className={`z-[100080] bg-white dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-xl shadow-2xl overflow-y-auto overflow-x-hidden custom-scrollbar ${dropdownClassName}`}
          >
            {options.map((opt) => (
              <div
                key={opt.value}
                className={`px-4 py-2.5 text-[13px] transition-colors border-b border-slate-100 dark:border-zinc-700/60 last:border-b-0 ${
                  opt.disabled
                    ? "opacity-40 cursor-not-allowed bg-slate-50/50 dark:bg-zinc-900/50 text-slate-400 dark:text-zinc-500 select-none"
                    : "cursor-pointer " +
                      (opt.className
                        ? `${opt.className} ${value === opt.value ? "bg-slate-50 dark:bg-zinc-700" : ""}`
                        : value === opt.value
                        ? "bg-slate-50 dark:bg-zinc-700 font-semibold text-slate-800 dark:text-zinc-100"
                        : "text-slate-600 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-700/70 hover:text-slate-900 dark:hover:text-white")
                }`}
                onClick={(e) => {
                  if (opt.disabled) {
                    e.stopPropagation();
                    return;
                  }
                  handleSelect(e, opt.value);
                }}
              >
                {opt.label}
              </div>
            ))}
          </div>,
          document.body
        )}
    </div>
  );
}
