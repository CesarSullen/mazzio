import { getUnit } from "./units.js";

const MIN_FACTOR = 0.05;
const MAX_FACTOR = 100;

// Factor that makes one ingredient match the amount the person has, as { factor } or { error }.
// A range such as 2-3 eggs is anchored to its lower end.
export function anchorFactor(ingredient, have) {
  if (ingredient.quantity === null) return { error: "Este ingrediente no tiene cantidad." };
  if (!have || have.quantity === null || !(have.quantity > 0)) return { error: "Escribe cuánto tienes, por ejemplo 300 g." };

  const recipeUnit = ingredient.unit ? getUnit(ingredient.unit) : null;
  let ratio;
  if (!recipeUnit) {
    if (have.unit) return { error: "Esta cantidad se cuenta por piezas, escribe solo el número." };
    ratio = have.quantity / ingredient.quantity;
  } else {
    if (have.unitWord && !have.unit) return { error: "No reconozco esa unidad." };
    const haveUnit = have.unit ? getUnit(have.unit) : recipeUnit;
    if (haveUnit.kind !== recipeUnit.kind) return { error: `No se puede convertir ${have.unitWord} a ${ingredient.unitWord}.` };
    ratio = (have.quantity * haveUnit.factor) / (ingredient.quantity * recipeUnit.factor);
  }

  if (!(ratio >= MIN_FACTOR && ratio <= MAX_FACTOR)) return { error: "Esa cantidad queda muy lejos de la receta." };
  return { factor: ratio };
}
