import { findUnit, isCountWord, convertQuantity, convertTemperatures } from "./units.js";

const FRACTION_CHARS = { "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75, "⅕": 0.2, "⅖": 0.4, "⅗": 0.6, "⅘": 0.8, "⅙": 1 / 6, "⅚": 5 / 6, "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875 };
const FRACTION_LABELS = [[0, ""], [1 / 8, "⅛"], [1 / 4, "¼"], [1 / 3, "⅓"], [3 / 8, "⅜"], [1 / 2, "½"], [5 / 8, "⅝"], [2 / 3, "⅔"], [3 / 4, "¾"], [7 / 8, "⅞"], [1, ""]];

const FRAC = "[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]";
const NUMBER = `(?:\\d+[ \\u00A0]+\\d+\\/\\d+|\\d+\\s?${FRAC}|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?|${FRAC})`;
const QUANTITY_RE = new RegExp(`^(${NUMBER})(?:\\s*(?:-|–|—|a|to)\\s*(${NUMBER}))?`, "i");

// Singular and plural forms of words that follow a quantity.
const PLURALS = [
  ["cup", "cups"], ["taza", "tazas"], ["tablespoon", "tablespoons"], ["teaspoon", "teaspoons"],
  ["cucharada", "cucharadas"], ["cucharadita", "cucharaditas"], ["litro", "litros"], ["gramo", "gramos"],
  ["kilo", "kilos"], ["libra", "libras"], ["onza", "onzas"], ["ounce", "ounces"], ["pound", "pounds"],
  ["can", "cans"], ["lata", "latas"], ["pinch", "pinches"], ["pizca", "pizcas"], ["clove", "cloves"],
  ["diente", "dientes"], ["slice", "slices"], ["rebanada", "rebanadas"], ["bunch", "bunches"],
  ["manojo", "manojos"], ["sprig", "sprigs"], ["rama", "ramas"], ["package", "packages"], ["paquete", "paquetes"],
];
const SINGULAR_OF = new Map(PLURALS.map(([one, many]) => [many, one]));
const PLURAL_OF = new Map(PLURALS.map(([one, many]) => [one, many]));

const SYSTEM_LABELS = { floz: "fl oz" };

function toNumber(text) {
  const clean = text.replace(/ /g, " ").trim();
  const mixedFraction = clean.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixedFraction) return Number(mixedFraction[1]) + Number(mixedFraction[2]) / Number(mixedFraction[3]);
  const mixedChar = clean.match(new RegExp(`^(\\d+)\\s?(${FRAC})$`));
  if (mixedChar) return Number(mixedChar[1]) + FRACTION_CHARS[mixedChar[2]];
  if (FRACTION_CHARS[clean]) return FRACTION_CHARS[clean];
  const simpleFraction = clean.match(/^(\d+)\/(\d+)$/);
  if (simpleFraction) return Number(simpleFraction[1]) / Number(simpleFraction[2]);
  return Number(clean.replace(",", "."));
}

// Splits "name (note), more note" into its two parts.
function splitNameAndNote(text) {
  const notes = [];
  let name = text.replace(/\(([^)]*)\)/g, (match, inner) => {
    if (inner.trim()) notes.push(inner.trim());
    return " ";
  });
  const comma = name.indexOf(",");
  if (comma !== -1) {
    const afterComma = name.slice(comma + 1).trim();
    if (afterComma) notes.push(afterComma);
    name = name.slice(0, comma);
  }
  return { name: name.replace(/\s+/g, " ").trim(), note: notes.join(", ") };
}

export function parseIngredient(line) {
  const raw = line.trim();
  let rest = raw.replace(/^[-*+]\s+/, "");
  const result = { raw, quantity: null, quantityMax: null, unit: null, unitWord: "", connector: "", name: "", note: "" };

  const match = rest.match(QUANTITY_RE);
  if (match) {
    result.quantity = toNumber(match[1]);
    result.quantityMax = match[2] ? toNumber(match[2]) : null;
    rest = rest.slice(match[0].length).trim();

    // A parenthetical right after the quantity (1 (14 oz) can) is a note, not a unit.
    const afterParen = rest.replace(/^\([^)]*\)\s*/, "");
    const paren = rest.match(/^\(([^)]*)\)\s*/);
    let parenNote = "";
    if (paren && afterParen) {
      parenNote = paren[1].trim();
      rest = afterParen;
    }

    const words = rest.split(/\s+/);
    const twoWords = words.slice(0, 2).join(" ");
    let unit = findUnit(twoWords);
    let used = 2;
    if (!unit) {
      unit = findUnit(words[0] ?? "");
      used = 1;
    }
    if (unit) {
      result.unit = unit.id;
      result.unitWord = words.slice(0, used).join(" ");
      rest = words.slice(used).join(" ");
    } else if (words[0] && isCountWord(words[0])) {
      result.unitWord = words[0];
      rest = words.slice(1).join(" ");
    }
    // "de" and "of" after a unit are kept apart so the name stays clean for search.
    const connector = result.unitWord ? rest.match(/^(de|of|del)\s+/i) : null;
    if (connector) {
      result.connector = connector[1].toLowerCase();
      rest = rest.slice(connector[0].length);
    }
    const { name, note } = splitNameAndNote(rest);
    result.name = name;
    result.note = [parenNote, note].filter(Boolean).join(", ");
    return result;
  }

  const { name, note } = splitNameAndNote(rest);
  result.name = name;
  result.note = note;
  return result;
}

function pluralize(word, quantity) {
  const lower = word.toLowerCase();
  if (quantity !== null && quantity <= 1) return SINGULAR_OF.get(lower) ?? word;
  return PLURAL_OF.get(lower) ?? word;
}

// Shows a quantity the way a person writes it: 1½, ¼, 2.5, 1000.
export function formatQuantity(value, { decimal = false } = {}) {
  if (value === null || Number.isNaN(value)) return "";
  if (value >= 100) return String(Math.round(value));
  if (value >= 10) return String(Math.round(value * 10) / 10).replace(".", ",");
  if (decimal) return String(Math.round(value * 100) / 100).replace(".", ",");
  const whole = Math.floor(value);
  const fraction = value - whole;
  const near = FRACTION_LABELS.find(([amount]) => Math.abs(fraction - amount) < 0.02);
  if (near) {
    const [amount, label] = near;
    const base = amount === 1 ? whole + 1 : whole;
    if (!label) return String(base);
    return whole === 0 ? label : `${whole} ${label}`;
  }
  return String(Math.round(value * 100) / 100).replace(".", ",");
}

// A fraction a person would write in a recipe, so it is shown as it is
function isNiceFraction(value) {
  const fraction = value - Math.floor(value);
  return FRACTION_LABELS.some(([amount]) => Math.abs(fraction - amount) < 0.02);
}

// Counted items (eggs, cloves) cannot be split into odd amounts, so they snap to halves
const snapToHalf = (value) => (isNiceFraction(value) ? value : Math.max(0.5, Math.round(value * 2) / 2));

// Returns the pieces to show for one ingredient: quantity text, unit text, name and note.
export function renderIngredient(ingredient, { factor = 1, system = null } = {}) {
  const { quantity, quantityMax, unit, unitWord, connector, name, note } = ingredient;
  if (quantity === null) return { quantity: "", unit: "", name, note, approx: false };
  const shownName = connector ? `${connector} ${name}` : name;

  let low = quantity * factor;
  let high = quantityMax === null ? null : quantityMax * factor;
  let unitText = unitWord;

  let approx = false;
  if (!unit && factor !== 1) {
    const snappedLow = snapToHalf(low);
    const snappedHigh = high === null ? null : snapToHalf(high);
    approx = snappedLow !== low || (snappedHigh !== null && snappedHigh !== high);
    low = snappedLow;
    high = snappedHigh;
  }

  if (unit) {
    const converted = system ? convertQuantity(low, unit, system) : null;
    if (converted) {
      const ratio = converted.value / low;
      low = converted.value;
      high = high === null ? null : high * ratio;
      unitText = SYSTEM_LABELS[converted.unit] ?? converted.unit;
    }
  }

  const compare = high ?? low;
  const unitLabel = unitText ? pluralize(unitText, compare) : "";
  // Metric amounts read as decimals (2,5 kg), kitchen measures as fractions (2 ½ cups).
  const decimal = ["g", "kg", "ml", "l"].includes(unitText);
  const format = (value) => formatQuantity(value, { decimal });
  const quantityText = high === null ? format(low) : `${format(low)}-${format(high)}`;
  return { quantity: approx ? `≈${quantityText}` : quantityText, unit: unitLabel, name: shownName, note, approx };
}

// Temperatures inside a step follow the chosen system.
export function renderStep(text, { system = null } = {}) {
  return system ? convertTemperatures(text, system) : text;
}
