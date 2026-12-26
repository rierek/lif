import { searchChoice } from "@/lib/search-places"
import { MAX_FACET_VALUES, MAX_SORT, MODES, type DataViewState, type FacetChoice } from "./data-view-model"

/** What the host starts with when the URL says nothing: `initialState(columns)`. Defaults to no hidden column and no sort. */
export type UrlBase = Pick<DataViewState, "hidden" | "sort">

const NONE: UrlBase = { hidden: [], sort: [] }

const sameList = <T>(a: readonly T[], b: readonly T[], same: (x: T, y: T) => boolean) => a.length === b.length && a.every((x, i) => same(x, b[i]!))
const sameSort = (a: UrlBase["sort"], b: UrlBase["sort"]) => sameList(a, b, (x, y) => x.id === y.id && x.desc === y.desc)

/**
 * The view state as URL search parameters. A value that equals the default is left out, so the default view has an empty query.
 *
 * - `q` search text, `mode` (not `table`), `ready=1`, `scope=<row id>`.
 * - lif (beans-6j62): `in=title|body|meta` once per search place, only with a search text and only for other places than the usual ones.
 * - `sort` once per key, `-id` for descending; `hide` once per hidden column. Both are left out when they equal `base`; an empty list that differs from `base` is one empty value (`hide=`).
 * - `f.<field>` once per include value, `x.<field>` once per exclude value, fields in name order so equal states give one URL. `""` is the "no value" choice.
 *
 * Column ids must not start with `-` (they would read as a descending sort) and must not be empty. A scope of `""` is not a scope: it is left out.
 */
export function encode(view: DataViewState, base: UrlBase = NONE): URLSearchParams {
  const params = new URLSearchParams()
  if (view.search !== "") {
    params.set("q", view.search)
    for (const place of view.searchIn) params.append("in", place)
  }
  if (view.mode !== "table") params.set("mode", view.mode)
  if (view.ready) params.set("ready", "1")
  if (view.scope !== null && view.scope !== "") params.set("scope", view.scope)
  if (!sameSort(view.sort, base.sort)) {
    if (view.sort.length === 0) params.append("sort", "")
    for (const key of view.sort) params.append("sort", (key.desc ? "-" : "") + key.id)
  }
  if (!sameList(view.hidden, base.hidden, (x, y) => x === y)) {
    if (view.hidden.length === 0) params.append("hide", "")
    for (const id of view.hidden) params.append("hide", id)
  }
  for (const [id, choice] of Object.entries(view.facets).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    for (const value of choice.include) params.append(`f.${id}`, value)
    for (const value of choice.exclude) params.append(`x.${id}`, value)
  }
  return params
}

const unique = (values: string[]) => [...new Set(values)]

/**
 * The view state of URL search parameters (a query string, with or without `?`, or the parameters). It never throws: an unknown
 * parameter is ignored, an invalid value falls back to the default (`table` for a mode, `base` for a missing `sort` or `hide`,
 * no flag, no scope) and an invalid `sort` key is skipped. A repeated value counts once; a field keeps at most `MAX_FACET_VALUES` include and as many exclude values.
 */
export function decode(params: string | URLSearchParams, base: UrlBase = NONE): DataViewState {
  const p = typeof params === "string" ? new URLSearchParams(params) : params
  const mode = p.get("mode")
  const sort: UrlBase["sort"] = []
  for (const raw of p.getAll("sort")) {
    const desc = raw.startsWith("-")
    const id = desc ? raw.slice(1) : raw
    if (id === "" || sort.length >= MAX_SORT || sort.some((key) => key.id === id)) continue
    sort.push({ id, desc })
  }
  const facets = new Map<string, Record<"include" | "exclude", Set<string>>>() // a Map: a field called `__proto__` stays a field
  for (const [name, value] of p) {
    const kind = name.startsWith("f.") ? "include" : name.startsWith("x.") ? "exclude" : null
    const id = name.slice(2)
    if (kind === null || id === "") continue
    const choice = facets.get(id) ?? { include: new Set<string>(), exclude: new Set<string>() }
    facets.set(id, choice)
    if (choice[kind].size < MAX_FACET_VALUES) choice[kind].add(value)
  }
  return {
    mode: MODES.find((m) => m === mode) ?? "table",
    search: p.get("q") ?? "",
    searchIn: p.get("q") ? searchChoice(p.getAll("in")) : [],
    facets: Object.fromEntries([...facets].map(([id, choice]): [string, FacetChoice] => [id, { include: [...choice.include], exclude: [...choice.exclude] }])),
    ready: p.get("ready") === "1",
    sort: p.has("sort") ? sort : base.sort.map((key) => ({ ...key })),
    hidden: p.has("hide") ? unique(p.getAll("hide").filter((id) => id !== "")) : [...base.hidden],
    scope: p.get("scope") || null,
  }
}
