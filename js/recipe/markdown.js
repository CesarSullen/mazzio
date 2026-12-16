const SECTION_NAMES = {
  ingredients: ["ingredientes", "ingrediente", "ingredients"],
  steps: ["pasos", "preparación", "preparacion", "instrucciones", "elaboración", "elaboracion", "método", "metodo", "instructions", "directions", "method", "steps", "preparation"],
  notes: ["notas", "notes", "consejos", "tips"],
  description: ["descripción", "descripcion", "description", "about", "resumen"],
};

const LIST_ITEM_RE = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/;
const HEADING_RE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;

function sectionOf(heading) {
  const name = heading.toLowerCase().replace(/[:：]\s*$/, "").trim();
  return Object.keys(SECTION_NAMES).find((key) => SECTION_NAMES[key].includes(name)) ?? null;
}

// Removes the markdown marks that make no sense inside a recipe line.
function stripInline(text) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseDuration(value) {
  if (value === undefined || value === null || value === "") return null;
  const text = String(value).toLowerCase().trim();
  if (/^\d+$/.test(text)) return Number(text);
  const clock = text.match(/^(\d+):(\d{2})$/);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  let minutes = 0;
  let found = false;
  const hours = text.match(/(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hora|horas|hour|hours)\b/);
  if (hours) {
    minutes += Math.round(Number(hours[1].replace(",", ".")) * 60);
    found = true;
  }
  const mins = text.match(/(\d+)\s*(?:m|min|mins|minuto|minutos|minute|minutes)\b/);
  if (mins) {
    minutes += Number(mins[1]);
    found = true;
  }
  return found ? minutes : null;
}

export function formatDuration(minutes) {
  if (!minutes) return "";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

function parseFrontmatter(lines) {
  if (lines[0]?.trim() !== "---") return { meta: {}, body: lines };
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
  if (end === -1) return { meta: {}, body: lines };

  const meta = {};
  lines.slice(1, end).forEach((line) => {
    const match = line.match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/);
    if (!match) return;
    let value = match[2].trim();
    if (/^\[.*\]$/.test(value)) value = value.slice(1, -1).split(",").map((item) => item.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    else value = value.replace(/^["']|["']$/g, "");
    meta[match[1].toLowerCase()] = value;
  });
  return { meta, body: lines.slice(end + 1) };
}

function emptyGroup(title = null) {
  return { title, items: [] };
}

// Adds a line to the last group of a list section, joining wrapped lines onto the previous item.
function addListLine(groups, line, ordered) {
  const group = groups[groups.length - 1];
  const item = line.match(LIST_ITEM_RE);
  if (item) {
    const text = stripInline(item[1].replace(/^\[[ xX]\]\s*/, ""));
    if (text) group.items.push(text);
    return;
  }
  const text = stripInline(line);
  if (!text) return;
  const wrapped = /^\s{2,}/.test(line) && group.items.length > 0;
  if (wrapped && ordered) group.items[group.items.length - 1] += ` ${text}`;
  else group.items.push(text);
}

export function parseMarkdown(source) {
  const warnings = [];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const { meta, body } = parseFrontmatter(lines);

  const recipe = {
    title: typeof meta.title === "string" ? meta.title : "",
    description: "",
    servings: meta.servings ? Number(String(meta.servings).replace(",", ".").match(/[\d.]+/)?.[0]) || null : null,
    minutes: parseDuration(meta.time ?? meta.tiempo),
    tags: Array.isArray(meta.tags) ? meta.tags : meta.tags ? String(meta.tags).split(",").map((tag) => tag.trim()).filter(Boolean) : [],
    ingredients: [],
    steps: [],
    notes: "",
    sourceUrl: typeof (meta.source ?? meta.fuente) === "string" ? meta.source ?? meta.fuente : "",
  };

  let section = "description";
  const descriptionLines = [];
  const noteLines = [];
  const extraLines = [];
  let extraTitle = null;
  let sawImage = false;

  body.forEach((line) => {
    if (/!\[[^\]]*\]\([^)]*\)/.test(line)) sawImage = true;

    const heading = line.match(HEADING_RE);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2];
      const known = sectionOf(text);
      if (known) {
        section = known;
        if (known === "ingredients" && recipe.ingredients.length === 0) recipe.ingredients.push(emptyGroup());
        if (known === "steps" && recipe.steps.length === 0) recipe.steps.push(emptyGroup());
        return;
      }
      if (level === 1 && !recipe.title) {
        recipe.title = stripInline(text);
        return;
      }
      if (level >= 3 && (section === "ingredients" || section === "steps")) {
        const groups = section === "ingredients" ? recipe.ingredients : recipe.steps;
        const current = groups[groups.length - 1];
        if (current && !current.title && current.items.length === 0) current.title = stripInline(text);
        else groups.push(emptyGroup(stripInline(text)));
        return;
      }
      section = "extra";
      extraTitle = stripInline(text);
      extraLines.push(`${extraTitle}:`);
      return;
    }

    if (section === "description") descriptionLines.push(line);
    else if (section === "ingredients") addListLine(recipe.ingredients, line, false);
    else if (section === "steps") addListLine(recipe.steps, line, true);
    else if (section === "notes") noteLines.push(line);
    else if (section === "extra") extraLines.push(line);
  });

  const clean = (list) => list.map((line) => stripInline(line)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  recipe.description = clean(descriptionLines);
  recipe.notes = [clean(noteLines), clean(extraLines)].filter(Boolean).join("\n\n");
  recipe.ingredients = recipe.ingredients.filter((group) => group.items.length > 0);
  recipe.steps = recipe.steps.filter((group) => group.items.length > 0);

  if (!recipe.title) warnings.push("La receta no tiene título");
  if (recipe.ingredients.length === 0) warnings.push("No se encontraron ingredientes");
  if (recipe.steps.length === 0) warnings.push("No se encontraron pasos");
  if (extraTitle) warnings.push("Hay secciones que no se reconocieron y pasaron a las notas");
  if (sawImage) warnings.push("Las imágenes del archivo no se importan");

  return { recipe, warnings };
}

function listBlock(groups, ordered) {
  const out = [];
  groups.forEach((group) => {
    if (group.title) out.push(`### ${group.title}`, "");
    group.items.forEach((item, index) => out.push(ordered ? `${index + 1}. ${item}` : `- ${item}`));
    out.push("");
  });
  return out;
}

export function serializeMarkdown(recipe) {
  const out = ["---", `title: ${recipe.title}`];
  if (recipe.servings) out.push(`servings: ${recipe.servings}`);
  if (recipe.minutes) out.push(`time: ${formatDuration(recipe.minutes)}`);
  if (recipe.tags?.length) out.push(`tags: [${recipe.tags.join(", ")}]`);
  if (recipe.sourceUrl) out.push(`source: ${recipe.sourceUrl}`);
  out.push("---", "");

  if (recipe.description) out.push(recipe.description, "");
  if (recipe.ingredients?.length) out.push("## Ingredientes", "", ...listBlock(recipe.ingredients, false));
  if (recipe.steps?.length) out.push("## Pasos", "", ...listBlock(recipe.steps, true));
  if (recipe.notes) out.push("## Notas", "", recipe.notes, "");

  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}
