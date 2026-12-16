import { h, toast, openSheet } from "./ui.js";
import { importFromUrl, fetchRemoteImage } from "./api.js";
import { photoToDataUrls } from "./compress.js";
import { setPendingDraft } from "./import.js";
import { navigate } from "./router.js";
import { isLoggedIn } from "./session.js";

// The photo is optional: a failed download never blocks the import
async function draftPhoto(url) {
  if (!url) return {};
  try {
    return await photoToDataUrls(await fetchRemoteImage(url));
  } catch {
    return {};
  }
}

export function openLinkSheet() {
  if (!isLoggedIn()) {
    toast("Inicia sesión para importar desde un enlace", {
      action: { label: "Entrar", onClick: () => navigate("/login") },
    });
    return;
  }

  const input = h("input", { class: "input", type: "url", inputmode: "url", placeholder: "https://", autocapitalize: "none", autocomplete: "off", spellcheck: "false", "aria-label": "Enlace de la receta" });
  const submit = h("button", { class: "btn btn-accent btn-block", type: "submit" }, "Importar");
  const form = h("form", { class: "sheet-body" }, h("p", { class: "sheet-text" }, "Pega el enlace de una receta. La revisas en el editor antes de guardarla."), input, submit);

  const close = openSheet({ title: "Importar desde un enlace", content: form });
  setTimeout(() => input.focus({ preventScroll: true }), 260);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const link = input.value.trim();
    if (!/^https?:\/\//i.test(link)) {
      toast("El enlace debe empezar por http:// o https://");
      return;
    }
    submit.disabled = true;
    submit.classList.add("is-loading");
    submit.textContent = "Buscando la receta";
    try {
      const draft = await importFromUrl(link);
      const photo = await draftPhoto(draft.imageUrl);
      setPendingDraft({ ...draft, ...photo, imageUrl: photo.imageUrl ?? "", thumbUrl: photo.thumbUrl ?? "", visibility: "private" });
      close();
      navigate("/new");
    } catch (error) {
      toast(error.message, { duration: 5000 });
      submit.disabled = false;
      submit.classList.remove("is-loading");
      submit.textContent = "Importar";
    }
  });
}

