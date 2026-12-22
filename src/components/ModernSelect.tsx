"use client";

import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search, X } from "lucide-react";

export interface ModernSelectOption {
  value: string;
  label: string;
  desc?: string;
  badge?: string;
  icon?: React.ReactNode;
}

interface ModernSelectProps {
  value: string;
  onChange: (val: string) => void;
  options: ModernSelectOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  searchable?: boolean;
  className?: string;
  dropdownClassName?: string;
  required?: boolean;
  name?: string;
  id?: string;
  disabled?: boolean;
  align?: "left" | "center";
  accentColor?: "red" | "orange";
}

export default function ModernSelect({
  value,
  onChange,
  options,
  placeholder = "-- เลือกรายการ --",
  searchPlaceholder = "ค้นหา...",
  searchable,
  className = "",
  dropdownClassName = "",
  required = false,
  name,
  id,
  disabled = false,
  align = "left",
}: ModernSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [menuPosition, setMenuPosition] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxHeight: number;
    ready: boolean;
  }>({ left: 0, width: 240, maxHeight: 280, ready: false });

  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const hasDescriptions = useMemo(() => {
    return options.some((opt) => Boolean(opt.desc));
  }, [options]);

  const isSearchable = searchable !== undefined ? searchable : options.length > 9;

  const selectedOption = useMemo(() => {
    return options.find((opt) => opt.value === value);
  }, [options, value]);

  const filteredOptions = useMemo(() => {
    if (!searchQuery.trim()) return options;
    const query = searchQuery.toLowerCase().trim();
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(query) ||
        (opt.desc && opt.desc.toLowerCase().includes(query)) ||
        (opt.badge && opt.badge.toLowerCase().includes(query))
    );
  }, [options, searchQuery]);

  const updateMenuPosition = useCallback(() => {
    if (!containerRef.current || typeof window === "undefined") return;
    const rect = containerRef.current.getBoundingClientRect();
    const edgePad = 10;
    const gap = 6;
    const spaceBelow = window.innerHeight - rect.bottom - edgePad;
    const spaceAbove = rect.top - edgePad;
    const openUpward = spaceBelow < 230 && spaceAbove > spaceBelow;

    const width = Math.max(rect.width, 200);
    let left = rect.left;
    if (left + width > window.innerWidth - edgePad) {
      left = Math.max(edgePad, window.innerWidth - width - edgePad);
    }
    if (left < edgePad) left = edgePad;

    if (openUpward) {
      setMenuPosition({
        bottom: window.innerHeight - rect.top + gap,
        left,
        width,
        maxHeight: Math.max(150, Math.min(300, spaceAbove - (isSearchable ? 56 : 12))),
        ready: true,
      });
    } else {
      setMenuPosition({
        top: rect.bottom + gap,
        left,
        width,
        maxHeight: Math.max(150, Math.min(300, spaceBelow - (isSearchable ? 56 : 12))),
        ready: true,
      });
    }
  }, [isSearchable]);

  useLayoutEffect(() => {
    if (isOpen) {
      updateMenuPosition();
    }
  }, [isOpen, updateMenuPosition]);

  // Reposition smoothly on ancestor scroll or window resize
  useEffect(() => {
    if (!isOpen) return;
    const handleScrollOrResize = (e: Event) => {
      // Ignore scrolling inside the dropdown options list itself
      if (menuRef.current && e.target && menuRef.current.contains(e.target as Node)) {
        return;
      }
      updateMenuPosition();
    };
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [isOpen, updateMenuPosition]);

  // Click outside to close (checks both trigger and portaled menu)
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setIsOpen(false);
        setSearchQuery("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

  // Focus search input on open
  useEffect(() => {
    if (isOpen && isSearchable && searchInputRef.current) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 40);
    } else if (!isOpen) {
      setSearchQuery("");
    }
  }, [isOpen, isSearchable]);

  const handleSelect = (val: string) => {
    onChange(val);
    setIsOpen(false);
    setSearchQuery("");
  };

  const isCenter = align === "center" && !hasDescriptions;

  return (
    <div className="relative w-full" ref={containerRef}>
      {name && <input type="hidden" name={name} value={value} id={id} required={required} />}

      {/* Trigger Box */}
      <div
        onClick={() => {
          if (!disabled) setIsOpen(!isOpen);
        }}
        className={`flex items-center justify-between px-4 py-2.5 text-sm cursor-pointer transition-all border ${
          className.includes("rounded-") ? "" : hasDescriptions ? "rounded-2xl" : "rounded-xl"
        } ${
          disabled
            ? "opacity-50 cursor-not-allowed bg-slate-50 border-slate-200"
            : isOpen
            ? "border-slate-800 ring-2 ring-slate-800/10 bg-white shadow-xs"
            : "border-slate-200 hover:border-slate-300 bg-white shadow-2xs"
        } ${className}`}
      >
        {isCenter && <div className="w-[14px] shrink-0" />}

        <div className={`flex items-center gap-2 min-w-0 flex-1 ${isCenter ? "justify-center" : ""}`}>
          {selectedOption?.icon && <span className="shrink-0">{selectedOption.icon}</span>}

          {selectedOption ? (
            <span className={`text-slate-900 text-sm truncate ${isCenter ? "font-bold text-center" : "font-semibold"}`}>
              {selectedOption.label}
            </span>
          ) : (
            <span className={`text-slate-400 text-sm truncate font-normal ${isCenter ? "text-center" : ""}`}>
              {placeholder}
            </span>
          )}
        </div>

        <ChevronDown
          size={16}
          className={`shrink-0 text-slate-500 ml-2 transition-transform duration-200 ${
            isOpen ? "rotate-180 text-slate-800" : ""
          }`}
        />
      </div>

      {/* Portaled Dropdown Floating Menu — Never clipped by overflow-hidden or lower z-index layers */}
      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: menuPosition.top !== undefined ? `${menuPosition.top}px` : undefined,
              bottom: menuPosition.bottom !== undefined ? `${menuPosition.bottom}px` : undefined,
              left: `${menuPosition.left}px`,
              width: `${menuPosition.width}px`,
              visibility: menuPosition.ready ? "visible" : "hidden",
            }}
            className={`z-[100080] bg-white ${
              hasDescriptions
                ? "rounded-2xl shadow-2xl border border-slate-200"
                : "rounded-xl shadow-2xl border border-slate-200"
            } overflow-hidden animate-in fade-in zoom-in-95 duration-120 ${dropdownClassName}`}
          >
            {isSearchable && (
              <div className="p-2.5 border-b border-slate-100 bg-slate-50/50">
                <div className="relative flex items-center">
                  <Search size={14} className="absolute left-3 text-slate-400 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 focus:ring-2 focus:ring-slate-100 transition-all placeholder:text-slate-400 text-slate-800"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2.5 text-slate-400 hover:text-slate-600 p-0.5"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>
            )}

            <div
              style={{ maxHeight: `${menuPosition.maxHeight}px` }}
              className="overflow-y-auto divide-y divide-slate-100 custom-scrollbar"
            >
              {filteredOptions.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  ไม่พบรายการที่ค้นหา &ldquo;{searchQuery}&rdquo;
                </div>
              ) : (
                filteredOptions.map((opt) => {
                  const isSelected = opt.value === value;

                  if (hasDescriptions || opt.desc) {
                    return (
                      <div
                        key={opt.value}
                        onClick={() => handleSelect(opt.value)}
                        className={`px-4 py-3 cursor-pointer transition-colors group ${
                          isSelected ? "bg-red-50/50 text-[#ff4b4b]" : "hover:bg-slate-50/80 text-slate-800"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                          <div
                            className={`text-sm font-bold transition-colors ${
                              isSelected ? "text-[#ff4b4b]" : "text-slate-800 group-hover:text-[#ff4b4b]"
                            }`}
                          >
                            {opt.label}
                          </div>
                        </div>
                        {opt.desc && (
                          <div
                            className={`text-xs mt-0.5 leading-relaxed transition-colors ${
                              isSelected ? "text-[#ff4b4b]/80" : "text-slate-400 group-hover:text-[#ff4b4b]/70"
                            }`}
                          >
                            {opt.desc}
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div
                      key={opt.value}
                      onClick={() => handleSelect(opt.value)}
                      className={`px-4 py-2.5 text-[13px] cursor-pointer transition-colors ${
                        isCenter ? "text-center" : "text-left"
                      } ${
                        isSelected
                          ? "bg-slate-50 font-bold text-slate-900"
                          : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </div>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
