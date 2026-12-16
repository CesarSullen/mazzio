import { h, toast, openSheet } from "./ui.js";
import { listLocal, removeLocalMany } from "./local.js";
import { saveRecipe } from "./cloud.js";

export function localCount() {
  return listLocal().length;
}

// Moves the recipes of this device into the account, keeping the ones that fail
export async function uploadLocalRecipes() {
  const recipes = listLocal();
  const done = [];
  let failure = null;
  for (const recipe of recipes) {
    try {
      await saveRecipe({ ...recipe, id: undefined, visibility: "private" });
      done.push(recipe.id);
    } catch (error) {
      failure = error;
      break;
    }
  }
  if (done.length) removeLocalMany(done);
  return { done: done.length, left: recipes.length - done.length, failure };
}

export async function runUpload(button) {
  if (button) button.disabled = true;
  const { done, left, failure } = await uploadLocalRecipes();
  if (button) button.disabled = false;
  if (!left) toast(done === 1 ? "Receta subida a tu cuenta" : `${done} recetas subidas a tu cuenta`);
  else toast(`${done} subidas, ${left} pendientes: ${failure?.message ?? "inténtalo de nuevo"}`, { duration: 5000 });
  return left === 0;
}

// Right after signing in, offers to bring along what was saved on this device
export function offerLocalUpload(onDone) {
  const count = localCount();
  if (!count) return;

  const confirm = h("button", { class: "btn btn-accent", type: "button" }, "Subirlas");
  const later = h("button", { class: "btn btn-ghost", type: "button" }, "Ahora no");
  const close = openSheet({
    title: "Recetas de este dispositivo",
    content: h(
      "div",
      { class: "sheet-body" },
      h("p", { class: "sheet-text" }, count === 1 ? "Tienes 1 receta guardada solo en este dispositivo. ¿La subimos a tu cuenta?" : `Tienes ${count} recetas guardadas solo en este dispositivo. ¿Las subimos a tu cuenta?`),
      h("div", { class: "sheet-actions" }, later, confirm),
    ),
  });
  later.addEventListener("click", close);
  confirm.addEventListener("click", async () => {
    await runUpload(confirm);
    close();
    onDone?.();
  });
}
