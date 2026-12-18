import { h, icon, toast, debounce } from "../ui.js";
import { getRecipe, peekRecipe, saveRecipe } from "../api.js";
import { parseIngredient, renderIngredient } from "../recipe/ingredient.js";
import { parseDuration, formatDuration } from "../recipe/markdown.js";
import { groupsToText, textToGroups } from "../recipe/groups.js";
import { compressImage } from "../compress.js";
import { takePendingDraft } from "../import.js";
import { navigate, goBack, setLeaveGuard } from "../router.js";
import { isLoggedIn } from "../session.js";

const THUMB_WIDTH = 400;

function blankRecipe() {
  return { title: "", description: "", servings: null, minutes: null, tags: [], ingredients: [], steps: [], notes: "", sourceUrl: "", imageUrl: "", thumbUrl: "", visibility: "private" };
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.readAsDataURL(file);
  });
}

function field(label, control, hint) {
  return h("label", { class: "field" }, h("span", { class: "field-label" }, label), control, hint ? h("small", { class: "field-hint" }, hint) : null);
}

export async function editorView(outlet, id) {
  let existing = null;
  if (id) {
    let found = peekRecipe(id);
    let failure = "";
    if (!found) {
      try {
        found = await getRecipe(id);
      } catch (error) {
        failure = error.message;
      }
    }
    if (!found?.owned) {
      outlet.append(h("div", { class: "view" }, h("p", { class: "empty" }, failure || "No se encontró la receta."), h("a", { class: "btn btn-accent", href: "#/" }, "Ir a mi recetario")));
      return;
    }
    existing = found.recipe;
  }
  const pending = existing ? null : takePendingDraft();
  const recipe = existing ?? pending ?? blankRecipe();
  const draft = { imageUrl: recipe.imageUrl, thumbUrl: recipe.thumbUrl };

  const title = h("input", { class: "input", type: "text", value: recipe.title, placeholder: "Nombre de la receta", maxlength: "120", enterkeyhint: "next" });
  const description = h("textarea", { class: "input textarea", rows: "3", placeholder: "Una o dos frases sobre la receta", maxlength: "1000" });
  description.value = recipe.description;
  const servings = h("input", { class: "input", type: "number", inputmode: "numeric", min: "1", max: "999", value: recipe.servings ?? "", placeholder: "4" });
  const time = h("input", { class: "input", type: "text", value: recipe.minutes ? formatDuration(recipe.minutes) : "", placeholder: "45 min", maxlength: "20" });
  const tags = h("input", { class: "input", type: "text", value: recipe.tags.join(", "), placeholder: "postre, horno, vegano", maxlength: "200", autocapitalize: "none" });
  const ingredients = h("textarea", { class: "input textarea textarea-tall", rows: "8", placeholder: "Un ingrediente por línea\n200 g harina\n2 huevos\n# Para la salsa" });
  ingredients.value = groupsToText(recipe.ingredients);
  const steps = h("textarea", { class: "input textarea textarea-tall", rows: "8", placeholder: "Un paso por línea" });
  steps.value = groupsToText(recipe.steps);
  const notes = h("textarea", { class: "input textarea", rows: "3", placeholder: "Consejos, conservación, variantes", maxlength: "2000" });
  notes.value = recipe.notes;
  const source = h("input", { class: "input", type: "url", value: recipe.sourceUrl, placeholder: "https://", inputmode: "url", autocapitalize: "none" });
  const visibility = h("input", { class: "switch-input", type: "checkbox", role: "switch" });
  visibility.checked = recipe.visibility === "public";

  const preview = h("ul", { class: "ingredients ingredients-preview" });
  const drawPreview = () => {
    const lines = textToGroups(ingredients.value).flatMap((group) => group.items);
    preview.replaceChildren(
      ...lines.map((line) => {
        const part = renderIngredient(parseIngredient(line));
        return h("li", { class: "ingredient" }, h("span", { class: "ingredient-text" }, part.quantity ? h("strong", {}, `${part.quantity}${part.unit ? ` ${part.unit}` : ""}`) : null, part.quantity ? " " : null, part.name, part.note ? " " : null, part.note ? h("em", {}, part.note) : null));
      }),
    );
    preview.parentElement.hidden = lines.length === 0;
  };
  ingredients.addEventListener("input", debounce(drawPreview, 150));

  const photoImage = h("img", { class: "photo-image", alt: "" });
  const photoEmpty = h("span", { class: "photo-empty" }, icon("camera"), h("span", {}, "Añadir foto"));
  const photoRemove = h("button", { class: "photo-remove", type: "button", "aria-label": "Quitar foto", onClick: (event) => {
    event.stopPropagation();
    draft.imageUrl = "";
    draft.thumbUrl = "";
    drawPhoto();
  } }, icon("x"));
  const fileInput = h("input", { class: "file-input", type: "file", accept: "image/*", onChange: async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file) return;
    try {
      const [full, thumb] = await Promise.all([compressImage(file), compressImage(file, THUMB_WIDTH)]);
      [draft.imageUrl, draft.thumbUrl] = await Promise.all([readAsDataUrl(full), readAsDataUrl(thumb)]);
      drawPhoto();
    } catch (error) {
      toast(error.message);
    }
  } });
  const photo = h("button", { class: "photo", type: "button", "aria-label": "Elegir foto", onClick: () => fileInput.click() }, photoImage, photoEmpty, photoRemove);
  function drawPhoto() {
    photoImage.hidden = !draft.imageUrl;
    photoEmpty.hidden = !!draft.imageUrl;
    photoRemove.hidden = !draft.imageUrl;
    if (draft.imageUrl) photoImage.src = draft.imageUrl;
  }

  async function save() {
    const name = title.value.trim();
    if (!name) {
      toast("Escribe un título");
      title.focus();
      return;
    }
    const ingredientGroups = textToGroups(ingredients.value);
    if (!ingredientGroups.length) {
      toast("Añade al menos un ingrediente");
      ingredients.focus();
      return;
    }
    const link = source.value.trim();
    if (link && !/^https?:\/\//i.test(link)) {
      toast("El enlace debe empezar por http:// o https://");
      source.focus();
      return;
    }

    saveButton.disabled = true;
    try {
      const saved = await saveRecipe({
        ...(existing ?? {}),
        title: name,
        description: description.value.trim(),
        servings: Number(servings.value) || null,
        minutes: parseDuration(time.value),
        tags: [...new Set(tags.value.split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean))],
        ingredients: ingredientGroups,
        steps: textToGroups(steps.value),
        notes: notes.value.trim(),
        sourceUrl: link,
        imageUrl: draft.imageUrl,
        thumbUrl: draft.thumbUrl,
        visibility: visibility.checked ? "public" : "private",
      });
      setLeaveGuard(null);
      navigate(`/recipe/${encodeURIComponent(saved.id)}`, { replace: true });
    } catch (error) {
      toast(error.message);
      saveButton.disabled = false;
    }
  }

  // What the form holds right now, to tell whether anything changed
  const snapshot = () => JSON.stringify([title.value, description.value, servings.value, time.value, tags.value, ingredients.value, steps.value, notes.value, source.value, visibility.checked, draft.imageUrl, draft.thumbUrl]);
  let initial = "";
  // An imported draft was never saved, so leaving it loses it even if it was not touched
  const hasChanges = () => Boolean(pending) || snapshot() !== initial;

  function warnUnsaved(proceed) {
    toast("Tienes cambios sin guardar", { action: { label: "Descartar", onClick: proceed } });
  }

  function cancel() {
    if (!hasChanges()) return goBack("/");
    warnUnsaved(() => {
      setLeaveGuard(null);
      goBack("/");
    });
  }

  const saveButton = h("button", { class: "btn btn-accent btn-small", type: "button", onClick: save }, "Guardar");

  outlet.append(
    h(
      "div",
      { class: "view view-editor" },
      h(
        "header",
        { class: "editor-header" },
        h("button", { class: "btn btn-ghost btn-small", type: "button", onClick: cancel }, "Cancelar"),
        h("h1", { class: "editor-title" }, existing ? "Editar receta" : "Nueva receta"),
        saveButton,
      ),
      h(
        "form",
        { class: "form", onSubmit: (event) => event.preventDefault() },
        photo,
        fileInput,
        field("Título", title),
        field("Descripción", description),
        h("div", { class: "field-row" }, field("Raciones", servings), field("Tiempo", time)),
        field("Etiquetas", tags, "Separadas por comas"),
        field("Ingredientes", ingredients, "Una línea por ingrediente. Una línea que empieza por # crea un grupo."),
        h("div", { class: "preview", hidden: true }, h("span", { class: "field-label" }, "Así se verán"), preview),
        field("Pasos", steps, "Una línea por paso."),
        field("Notas", notes),
        field("Enlace de origen", source),
        isLoggedIn() && h("label", { class: "switch" }, h("span", { class: "switch-text" }, h("strong", {}, "Publicar en el feed"), h("small", {}, "Cualquiera podrá ver y guardar esta receta")), visibility, h("span", { class: "switch-track" })),
      ),
    ),
  );

  drawPhoto();
  drawPreview();
  initial = snapshot();
  setLeaveGuard((proceed) => {
    if (!hasChanges()) return true;
    warnUnsaved(proceed);
    return false;
  });
  return () => setLeaveGuard(null);
}
