import { createTutorialServiceSimulator } from "../../../simulation";

const origin = "https://workshop.invalid";
const collections = [
  { name: "events", titles: ["Field station open day", "Field notes workshop", "Campus astronomy night"] },
  { name: "rtm_team_member", titles: ["Mira Chen", "Alex Reyes", "Sam Rivera"] },
];
const service = createTutorialServiceSimulator({
  origin,
  collections: collections.map(({ name, titles }) => ({
    name, path: "/wp-json/wp/v2/" + name, searchFields: ["title"],
    records: titles.map((title, index) => ({ id: index + 1, title })),
  })),
});

// This owned demo models the documented collection parameters against seed
// records. Requests outside its small contract get an explicit local error.
export async function runQuery(path: string): Promise<Response> {
  const error = (message: string, status = 400) => Response.json({ message }, { status });
  if (!path.startsWith("/") || path.startsWith("//")) return error("Enter a WordPress REST path.");
  const url = new URL(path, origin);
  if (url.origin !== origin || !collections.some(c => url.pathname === "/wp-json/wp/v2/" + c.name))
    return error("This collection is unavailable in the demo.", 404);
  for (const key of url.searchParams.keys()) {
    if (!["search", "per_page", "page"].includes(key)) return error("Unsupported demo parameter: " + key);
  }
  const page = Number(url.searchParams.get("page") ?? 1);
  const size = Number(url.searchParams.get("per_page") ?? 10);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isInteger(size) || size < 1 || size > 100)
    return error("Use a positive page number and a per_page between 1 and 100.");
  const params = new URLSearchParams({ q: url.searchParams.get("search") ?? "" });
  const result = await service.fetch(url.pathname + "?" + params);
  const records: { id: number; title: string }[] = await result.json();
  const pages = Math.ceil(records.length / size);
  if (page > 1 && page > pages) return error("Page exceeds the available results.");
  const rows = records.slice((page - 1) * size, page * size);
  return Response.json(rows.map(row => ({ id: row.id, title: { rendered: row.title } })), {
    headers: { "X-WP-Total": String(records.length), "X-WP-TotalPages": String(pages) },
  });
}
