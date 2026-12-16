// Unit table: name aliases (es/en), kind, and factor to the base unit (ml for volume, g for weight).
const UNITS = [
  { id: "ml", kind: "volume", system: "metric", factor: 1, names: ["ml", "mililitro", "mililitros", "milliliter", "milliliters", "millilitre", "millilitres"] },
  { id: "l", kind: "volume", system: "metric", factor: 1000, names: ["l", "lt", "litro", "litros", "liter", "liters", "litre", "litres"] },
  { id: "tsp", kind: "volume", system: "us", factor: 4.92892, names: ["tsp", "tsp.", "cdta", "cdta.", "cucharadita", "cucharaditas", "teaspoon", "teaspoons"] },
  { id: "tbsp", kind: "volume", system: "us", factor: 14.7868, names: ["tbsp", "tbsp.", "cda", "cda.", "cucharada", "cucharadas", "tablespoon", "tablespoons"] },
  { id: "floz", kind: "volume", system: "us", factor: 29.5735, names: ["fl oz", "floz", "fl. oz."] },
  { id: "cup", kind: "volume", system: "us", factor: 236.588, names: ["cup", "cups", "taza", "tazas"] },
  { id: "g", kind: "weight", system: "metric", factor: 1, names: ["g", "gr", "gramo", "gramos", "gram", "grams"] },
  { id: "kg", kind: "weight", system: "metric", factor: 1000, names: ["kg", "kilo", "kilos", "kilogramo", "kilogramos", "kilogram", "kilograms"] },
  { id: "oz", kind: "weight", system: "us", factor: 28.3495, names: ["oz", "oz.", "onza", "onzas", "ounce", "ounces"] },
  { id: "lb", kind: "weight", system: "us", factor: 453.592, names: ["lb", "lbs", "lb.", "libra", "libras", "pound", "pounds"] },
];

// Count words that stay as they are (can, pinch...), kept apart so they are never converted.
const COUNT_WORDS = ["can", "cans", "lata", "latas", "pinch", "pizca", "pizcas", "clove", "cloves", "diente", "dientes", "slice", "slices", "rebanada", "rebanadas", "bunch", "manojo", "manojos", "sprig", "sprigs", "rama", "ramas", "package", "packages", "paquete", "paquetes"];

const BY_NAME = new Map();
UNITS.forEach((unit) => unit.names.forEach((name) => BY_NAME.set(name.toLowerCase(), unit)));

export function findUnit(word) {
  return BY_NAME.get(word.toLowerCase().replace(/\.$/, "")) ?? BY_NAME.get(word.toLowerCase()) ?? null;
}

export function isCountWord(word) {
  return COUNT_WORDS.includes(word.toLowerCase());
}

export function getUnit(id) {
  return UNITS.find((unit) => unit.id === id);
}

// Rounds to a value that reads well in a kitchen (no 236.588 ml).
function niceRound(value, step) {
  return Math.round(value / step) * step;
}

function pickMetric(kind, base) {
  if (kind === "weight") {
    if (base >= 1000) return { unit: "kg", value: Math.round((base / 1000) * 100) / 100 };
    return { unit: "g", value: base < 20 ? Math.round(base * 10) / 10 : niceRound(base, base < 100 ? 1 : 5) };
  }
  if (base >= 1000) return { unit: "l", value: Math.round((base / 1000) * 100) / 100 };
  return { unit: "ml", value: base < 20 ? Math.round(base * 10) / 10 : niceRound(base, base < 100 ? 1 : 5) };
}

// Kitchen measures read best in eighths (1 cup, not 1.06 cups).
function toEighths(value) {
  return Math.max(0.125, Math.round(value * 8) / 8);
}

function pickUs(kind, base) {
  if (kind === "weight") {
    if (base >= 453.592 * 0.9) return { unit: "lb", value: Math.round((base / 453.592) * 10) / 10 };
    return { unit: "oz", value: Math.round((base / 28.3495) * 10) / 10 };
  }
  if (base >= 236.588 * 0.2) return { unit: "cup", value: toEighths(base / 236.588) };
  if (base >= 14.7868 * 0.9) return { unit: "tbsp", value: toEighths(base / 14.7868) };
  return { unit: "tsp", value: toEighths(base / 4.92892) };
}

// Converts a quantity to the other system; returns null when the unit has no equivalent.
export function convertQuantity(quantity, unitId, target) {
  const unit = getUnit(unitId);
  if (!unit || unit.system === target) return null;
  const base = quantity * unit.factor;
  return target === "metric" ? pickMetric(unit.kind, base) : pickUs(unit.kind, base);
}

// Converts temperatures written like 350°F or 175 °C inside a text.
export function convertTemperatures(text, target) {
  return text.replace(/(\d+(?:[.,]\d+)?)\s*°\s*([FfCc])\b/g, (match, number, scale) => {
    const value = parseFloat(number.replace(",", "."));
    const from = scale.toUpperCase();
    if (target === "metric" && from === "F") return `${Math.round(((value - 32) * 5) / 9 / 5) * 5} °C`;
    if (target === "us" && from === "C") return `${Math.round((value * 9) / 5 + 32)} °F`;
    return match;
  });
}
