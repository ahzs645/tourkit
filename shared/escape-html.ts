/** Text for an HTML element or quoted attribute. On its own so a light caller does not load the guide writers. */
export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
