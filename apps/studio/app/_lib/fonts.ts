/** Fonts offered for text. Each is a full CSS stack so the canvas falls back the same way the page does. */
export const FONTS: { label: string; stack: string }[] = [
  { label: 'Readex Pro', stack: '"Readex Pro Variable", "Readex Pro", system-ui, sans-serif' },
  { label: 'Arial', stack: 'Arial, Helvetica, sans-serif' },
  { label: 'Segoe UI', stack: '"Segoe UI", Tahoma, sans-serif' },
  { label: 'Tahoma', stack: 'Tahoma, "Segoe UI", sans-serif' },
  { label: 'Verdana', stack: 'Verdana, Geneva, sans-serif' },
  { label: 'Trebuchet MS', stack: '"Trebuchet MS", Tahoma, sans-serif' },
  { label: 'Georgia', stack: 'Georgia, "Times New Roman", serif' },
  { label: 'Times New Roman', stack: '"Times New Roman", Times, serif' },
  { label: 'Courier New', stack: '"Courier New", Courier, monospace' },
  { label: 'Impact', stack: 'Impact, "Arial Black", sans-serif' },
];
export const DEFAULT_FONT = FONTS[0]!.stack;
