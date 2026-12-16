// Turns groups into the text shown in the editor: a line starting with # names a group.
export function groupsToText(groups) {
  return groups
    .map((group) => [group.title ? `# ${group.title}` : null, ...group.items].filter((line) => line !== null).join("\n"))
    .join("\n");
}

export function textToGroups(text) {
  const groups = [];
  let current = null;

  text.split("\n").forEach((raw) => {
    const line = raw.trim().replace(/^(?:[-*+]|\d+[.)])\s+/, "");
    if (!line) return;

    const heading = line.match(/^#+\s*(.+)$/);
    if (heading) {
      current = { title: heading[1].trim(), items: [] };
      groups.push(current);
      return;
    }
    if (!current) {
      current = { title: null, items: [] };
      groups.push(current);
    }
    current.items.push(line);
  });

  return groups.filter((group) => group.items.length > 0);
}
