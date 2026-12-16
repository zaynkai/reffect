import type { EffectCategory, EffectDefinition, FilterFn, ParamDef, ParamUnit } from './definition';
import type { EffectRegistry } from './registry';

type Names = { en: string; ar: string };

const amount = (label: Names, min: number, max: number, def: number, unit: ParamUnit): ParamDef => ({
  id: 'amount', type: 'number', label, min, max, default: def, step: 1, unit,
});

const filter = (id: string, name: Names, category: EffectCategory, p: ParamDef, fn: FilterFn, mul?: number): EffectDefinition => ({
  format: 1, id: `reffect.${id}`, version: '1.0.0', name, category,
  author: { name: 'Reffect' },
  params: [p],
  render: { type: 'filter', passes: [{ fn, amount: { param: p.id, ...(mul ? { mul } : {}) } }] },
});

const AMOUNT: Names = { en: 'Amount', ar: 'المقدار' };

/** The effects that ship with the app. Same file format as a creator's, so they double as examples. */
export const BUILTIN_EFFECTS: EffectDefinition[] = [
  filter('blur', { en: 'Blur', ar: 'تمويه' }, 'blur', { id: 'radius', type: 'number', label: { en: 'Radius', ar: 'نصف القطر' }, min: 0, max: 100, default: 8, step: 1, unit: 'px' }, 'blur'),
  filter('brightness', { en: 'Brightness', ar: 'السطوع' }, 'color', amount(AMOUNT, 0, 200, 120, '%'), 'brightness', 0.01),
  filter('contrast', { en: 'Contrast', ar: 'التباين' }, 'color', amount(AMOUNT, 0, 200, 120, '%'), 'contrast', 0.01),
  filter('saturation', { en: 'Saturation', ar: 'التشبع' }, 'color', amount(AMOUNT, 0, 300, 150, '%'), 'saturate', 0.01),
  filter('hue-rotate', { en: 'Hue rotate', ar: 'تدوير الألوان' }, 'color', { id: 'angle', type: 'number', label: { en: 'Angle', ar: 'الزاوية' }, min: -180, max: 180, default: 90, step: 1, unit: 'deg' }, 'hue-rotate'),
  filter('grayscale', { en: 'Grayscale', ar: 'تدرّج رمادي' }, 'stylize', amount(AMOUNT, 0, 100, 100, '%'), 'grayscale', 0.01),
  filter('sepia', { en: 'Sepia', ar: 'سيبيا' }, 'stylize', amount(AMOUNT, 0, 100, 100, '%'), 'sepia', 0.01),
  filter('invert', { en: 'Invert', ar: 'عكس الألوان' }, 'stylize', amount(AMOUNT, 0, 100, 100, '%'), 'invert', 0.01),
  {
    format: 1, id: 'reffect.chroma-key', version: '1.0.0',
    name: { en: 'Remove background', ar: 'إزالة الخلفية' },
    description: { en: 'Makes a green or blue screen transparent.', ar: 'يجعل الخلفية الخضراء أو الزرقاء شفافة.' },
    category: 'keying', author: { name: 'Reffect' }, targets: ['video'],
    params: [
      { id: 'color', type: 'color', label: { en: 'Key color', ar: 'لون المفتاح' }, default: '#00FF00' },
      { id: 'similarity', type: 'number', label: { en: 'Similarity', ar: 'التشابه' }, min: 0, max: 100, default: 40, step: 1, unit: '%' },
      { id: 'smoothness', type: 'number', label: { en: 'Smoothness', ar: 'النعومة' }, min: 0, max: 100, default: 10, step: 1, unit: '%' },
    ],
    render: { type: 'builtin', name: 'chroma-key' },
  },
];

export const CATEGORY_NAMES: Record<EffectCategory, Names> = {
  color: { en: 'Color', ar: 'الألوان' },
  blur: { en: 'Blur', ar: 'التمويه' },
  keying: { en: 'Keying', ar: 'الإزالة' },
  stylize: { en: 'Stylize', ar: 'الأنماط' },
  distort: { en: 'Distort', ar: 'التشويه' },
};

/** A registry holding the shipped catalogue. */
export function createBuiltinRegistry(registry: EffectRegistry): EffectRegistry {
  for (const d of BUILTIN_EFFECTS) registry.registerBuiltin(d);
  return registry;
}
