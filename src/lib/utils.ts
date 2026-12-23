import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// A number input's value, or null while the field is empty. Lets the user
// clear a field before typing instead of snapping back to a number.
export function numberInput(input: HTMLInputElement): number | null {
  return Number.isNaN(input.valueAsNumber) ? null : input.valueAsNumber
}

// WCAG relative luminance, so text on an arbitrary background stays readable.
const linear = (c: number) => {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

export function readableTextColor(hex: string) {
  const match = /^#?([0-9a-f]{6})/i.exec(hex.trim())
  if (!match) return "#000000"
  const n = parseInt(match[1], 16)
  const luminance =
    0.2126 * linear((n >> 16) & 255) +
    0.7152 * linear((n >> 8) & 255) +
    0.0722 * linear(n & 255)
  // Contrast against black beats white when luminance > ~0.179.
  return luminance > 0.179 ? "#000000" : "#ffffff"
}
