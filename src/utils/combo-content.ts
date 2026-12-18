import { IOverviewField } from '../types';

export const COMBO_CONTENT_KEY_PREFIX = 'combo-content-';

export interface ComboContentMetadata {
  quantity: number;
  imageKey?: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export const isComboContentKey = (key: unknown): boolean =>
  String(key || '').startsWith(COMBO_CONTENT_KEY_PREFIX);

export const isPersistedImageKey = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  const key = value.trim();
  return Boolean(key)
    && key.length <= 1024
    && !/^(?:blob:|data:|https?:\/\/)/i.test(key);
};

/**
 * Decode combo metadata without throwing. JSON is the current persisted format;
 * the small text fallback keeps previously saved "1 item" rows editable.
 */
export const parseComboContentValue = (value: unknown): ComboContentMetadata | null => {
  const raw = String(value || '').trim();
  if (!raw) return null;

  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!isRecord(parsed)) return null;
      const quantity = Number(parsed.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) return null;

      const imageKey = typeof parsed.imageKey === 'string' ? parsed.imageKey.trim() : '';
      if (imageKey && !isPersistedImageKey(imageKey)) return null;
      return { quantity, ...(imageKey ? { imageKey } : {}) };
    } catch {
      return null;
    }
  }

  const legacyQuantity = Number(raw.match(/^([0-9]+(?:\.[0-9]+)?)(?:\s|$)/)?.[1]);
  return Number.isFinite(legacyQuantity) && legacyQuantity > 0
    ? { quantity: legacyQuantity }
    : null;
};

export const serializeComboContentValue = (metadata: ComboContentMetadata): string =>
  JSON.stringify({
    quantity: metadata.quantity,
    ...(metadata.imageKey ? { imageKey: metadata.imageKey.trim() } : {}),
  });

export const extractComboImageKeys = (fields: unknown): string[] => {
  if (!Array.isArray(fields)) return [];
  return Array.from(new Set(fields.flatMap((field) => {
    if (!isRecord(field) || !isComboContentKey(field.key)) return [];
    const metadata = parseComboContentValue(field.value);
    return metadata?.imageKey ? [metadata.imageKey] : [];
  })));
};

export const validateComboContentFields = (
  fields: IOverviewField[],
): Array<{ index: number; field: 'key' | 'value'; message: string }> => {
  const seenKeys = new Set<string>();
  const errors: Array<{ index: number; field: 'key' | 'value'; message: string }> = [];

  fields.forEach((field, index) => {
    if (!isComboContentKey(field.key)) return;
    const key = String(field.key || '').trim();
    if (!key || seenKeys.has(key)) {
      errors.push({ index, field: 'key', message: 'Combo content keys must be unique and stable' });
    }
    seenKeys.add(key);

    if (!parseComboContentValue(field.value)) {
      errors.push({ index, field: 'value', message: 'Combo content metadata is invalid' });
    }
  });

  return errors;
};
