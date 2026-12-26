export type TableAlign = "none" | "left" | "center" | "right"

export type MarkdownTable = {
  header: string[]
  align: TableAlign[]
  rows: string[][]
}

// A loop and no spread: a table of 100 000 rows would overflow the stack as arguments.
function widest(start: number, rows: string[][]): number {
  let width = start
  for (const row of rows) if (row.length > width) width = row.length
  return width
}

const DELIMITER_CELL = /^:?-+:?$/

/**
 * The cells of one line. A pipe splits a cell unless a backslash escapes it; the pipes at the start and at the end of the line are no
 * cells. A cell is trimmed and keeps its source, so `\|` is still `\|`.
 */
export function splitTableRow(line: string): string[] {
  let text = line.trim()
  if (text.startsWith("|")) text = text.slice(1)
  const cells: string[] = []
  let cell = ""
  let escaped = false
  // Whether the last character was a pipe that ended a cell: then nothing follows it, and the line has no further cell.
  let closed = false
  for (const char of text) {
    closed = false
    if (escaped) {
      cell += char
      escaped = false
    } else if (char === "\\") {
      cell += char
      escaped = true
    } else if (char === "|") {
      cells.push(cell.trim())
      cell = ""
      closed = true
    } else {
      cell += char
    }
  }
  if (!closed) cells.push(cell.trim())
  return cells
}

function alignOf(cell: string): TableAlign {
  const left = cell.startsWith(":")
  const right = cell.endsWith(":")
  return left && right ? "center" : left ? "left" : right ? "right" : "none"
}

const DELIMITER: Record<TableAlign, string> = { none: "---", left: ":---", center: ":---:", right: "---:" }

/** The most cells (width x lines) of a table that is read and written again. A table with more is left as it is. */
export const MAX_FORMAT_CELLS = 50_000

/** Whether a line is the delimiter row of a table: cells of hyphens with an optional colon at either end, and at least one pipe. */
export const isTableDelimiter = (line: string): boolean => line.includes("|") && splitTableRow(line).every((cell) => DELIMITER_CELL.test(cell))

/**
 * The table in `text` (the lines of one table, header first, without a prefix of a quote or a list), or `null` when the second line is no
 * delimiter row, has another number of cells than the header, or the table is too large to write again: more than `MAX_FORMAT_CELLS`
 * cells at the width of its widest row, header and delimiter row counted. A table is as wide as its widest row, so no cell is lost; a
 * short row gets empty cells.
 */
export function parseMarkdownTableBlock(text: string): MarkdownTable | null {
  const lines = text.split("\n")
  const header = splitTableRow(lines[0] ?? "")
  if (lines.length < 2 || !isTableDelimiter(lines[1]!)) return null
  const align = splitTableRow(lines[1]!).map(alignOf)
  if (align.length !== header.length) return null
  const rows = lines.slice(2).map(splitTableRow)
  const width = widest(header.length, rows)
  // Padding is width x rows: a long row among many short ones, or a wide header over many rows, grows far past the source. The check
  // comes first, so nothing is allocated for a table that is too large.
  if (width * (rows.length + 2) > MAX_FORMAT_CELLS) return null
  const fill = <T>(cells: T[], value: T) => Array.from({ length: width }, (_, index) => cells[index] ?? value)
  return { header: fill(header, ""), align: fill(align, "none"), rows: rows.map((row) => fill(row, "")) }
}

/** A cell of text for a header or a body cell made of plain text: a pipe is escaped and a line break becomes a space. */
export const escapeTableCell = (value: string): string => value.replace(/\r\n|\r|\n/g, " ").replace(/([\\|])/g, "\\$1")

/** The source of a table: the header, the delimiter row from `align`, and the rows, each as `| a | b |`. */
export function serializeMarkdownTable({ header, align, rows }: MarkdownTable): string {
  const width = widest(Math.max(1, header.length, align.length), rows)
  const line = (cells: string[]) => `| ${Array.from({ length: width }, (_, index) => cells[index] ?? "").join(" | ")} |`
  return [line(header), line(Array.from({ length: width }, (_, index) => DELIMITER[align[index] ?? "none"])), ...rows.map(line)].join("\n")
}
