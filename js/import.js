import { parseMarkdown } from "./recipe/markdown.js";
import { saveRecipe } from "./api.js";
import { toast } from "./ui.js";
import { navigate } from "./router.js";

// Draft waiting for the editor when a single file is imported.
let pendingDraft = null;

export function setPendingDraft(draft) {
  pendingDraft = draft;
}

export function takePendingDraft() {
  const draft = pendingDraft;
  pendingDraft = null;
  return draft;
}

function toRecipe(parsed) {
  return { ...parsed, imageUrl: "", thumbUrl: "", visibility: "private" };
}

export async function importMarkdownFiles(files) {
  const results = [];
  for (const file of files) {
    try {
      results.push(parseMarkdown(await file.text()));
    } catch {
      toast(`No se pudo leer ${file.name}`);
    }
  }
  if (!results.length) return;

  if (results.length === 1) {
    const [{ recipe, warnings }] = results;
    pendingDraft = toRecipe(recipe);
    navigate("/new");
    if (warnings.length) toast(warnings[0], { duration: 5000 });
    return;
  }

  const usable = results.filter(({ recipe }) => recipe.title && recipe.ingredients.length);
  try {
    for (const { recipe } of usable) await saveRecipe(toRecipe(recipe));
  } catch (error) {
    toast(error.message);
    return;
  }
  const skipped = results.length - usable.length;
  toast(skipped ? `${usable.length} recetas importadas, ${skipped} sin título o ingredientes` : `${usable.length} recetas importadas`, { duration: 5000 });
  navigate("/");
}
