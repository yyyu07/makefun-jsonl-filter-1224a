// JSONL object filter.
//
// Reads the file named by the single CLI argument as raw bytes, splits it
// into lines on \n (0x0A), and writes back — byte for byte, each followed
// by \n — only those lines that parse per RFC 8259 as a single JSON value
// whose top level is an object. Everything else is dropped.
//
// Bytes are never reformatted: CRLF endings, leading/trailing whitespace,
// key order, duplicate keys, and number/string spellings survive untouched.
// A line containing invalid UTF-8 can never pass (fatal decoding), and a
// BOM is not JSON whitespace, so BOM-prefixed lines are dropped.

import { readFileSync, writeSync } from "node:fs";

// ignoreBOM keeps a BOM as U+FEFF instead of silently stripping it, so the
// parser below rejects BOM-prefixed lines (U+FEFF is not JSON whitespace).
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

// --- RFC 8259 validation -------------------------------------------------
// Iterative parser with an explicit stack, so deeply nested values cannot
// overflow the call stack and running time stays linear in the line length.

function isWs(ch: string): boolean {
  // RFC 8259 ws = %x20 / %x09 / %x0A / %x0D — nothing else.
  return ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

function isHex(ch: string): boolean {
  return (
    (ch >= "0" && ch <= "9") ||
    (ch >= "a" && ch <= "f") ||
    (ch >= "A" && ch <= "F")
  );
}

// Returns the index just past the closing quote, or -1 if invalid.
// `start` is the index of the opening quote.
function scanString(s: string, start: number): number {
  let i = start + 1;
  const n = s.length;
  while (i < n) {
    const ch = s[i];
    if (ch === '"') return i + 1;
    if (ch === "\\") {
      i++;
      if (i >= n) return -1;
      const esc = s[i];
      if (
        esc === '"' || esc === "\\" || esc === "/" ||
        esc === "b" || esc === "f" || esc === "n" ||
        esc === "r" || esc === "t"
      ) {
        i++;
      } else if (esc === "u") {
        if (i + 4 >= n) return -1;
        for (let k = 1; k <= 4; k++) {
          if (!isHex(s[i + k])) return -1;
        }
        i += 5;
      } else {
        return -1;
      }
    } else if (ch < " ") {
      // Unescaped control characters (U+0000..U+001F) are not allowed.
      return -1;
    } else {
      i++;
    }
  }
  return -1; // unterminated
}

// Returns the index just past the number, or -1 if invalid.
function scanNumber(s: string, start: number): number {
  let i = start;
  const n = s.length;
  if (s[i] === "-") i++;
  if (i >= n) return -1;
  if (s[i] === "0") {
    i++;
  } else if (s[i] >= "1" && s[i] <= "9") {
    i++;
    while (i < n && isDigit(s[i])) i++;
  } else {
    return -1;
  }
  if (i < n && s[i] === ".") {
    i++;
    if (i >= n || !isDigit(s[i])) return -1;
    while (i < n && isDigit(s[i])) i++;
  }
  if (i < n && (s[i] === "e" || s[i] === "E")) {
    i++;
    if (i < n && (s[i] === "+" || s[i] === "-")) i++;
    if (i >= n || !isDigit(s[i])) return -1;
    while (i < n && isDigit(s[i])) i++;
  }
  return i;
}

// True iff `s` is exactly one JSON value (plus surrounding ws) and that
// value's top level is an object.
function isJsonObjectLine(s: string): boolean {
  const n = s.length;
  let i = 0;
  const skipWs = (): void => {
    while (i < n && isWs(s[i])) i++;
  };

  skipWs();
  if (i >= n || s[i] !== "{") return false;

  // Stack of open containers: "{" or "[".
  const stack: string[] = [];
  // States: value | valueOrArrayEnd | keyOrObjectEnd | key | colon | afterValue
  let state = "value";

  for (;;) {
    if (state === "value" || state === "valueOrArrayEnd") {
      skipWs();
      if (i >= n) return false;
      const ch = s[i];
      if (ch === "]" && state === "valueOrArrayEnd") {
        i++;
        stack.pop();
        state = "afterValue";
      } else if (ch === "{") {
        i++;
        stack.push("{");
        state = "keyOrObjectEnd";
      } else if (ch === "[") {
        i++;
        stack.push("[");
        state = "valueOrArrayEnd";
      } else if (ch === '"') {
        const end = scanString(s, i);
        if (end < 0) return false;
        i = end;
        state = "afterValue";
      } else if (ch === "t") {
        if (!s.startsWith("true", i)) return false;
        i += 4;
        state = "afterValue";
      } else if (ch === "f") {
        if (!s.startsWith("false", i)) return false;
        i += 5;
        state = "afterValue";
      } else if (ch === "n") {
        if (!s.startsWith("null", i)) return false;
        i += 4;
        state = "afterValue";
      } else if (ch === "-" || isDigit(ch)) {
        const end = scanNumber(s, i);
        if (end < 0) return false;
        i = end;
        state = "afterValue";
      } else {
        return false;
      }
    } else if (state === "keyOrObjectEnd" || state === "key") {
      skipWs();
      if (i >= n) return false;
      if (s[i] === "}" && state === "keyOrObjectEnd") {
        i++;
        stack.pop();
        state = "afterValue";
      } else if (s[i] === '"') {
        const end = scanString(s, i);
        if (end < 0) return false;
        i = end;
        state = "colon";
      } else {
        return false;
      }
    } else if (state === "colon") {
      skipWs();
      if (i >= n || s[i] !== ":") return false;
      i++;
      state = "value";
    } else {
      // afterValue: a value just completed inside stack's top container,
      // or the top-level object itself when the stack is empty.
      skipWs();
      if (stack.length === 0) {
        return i === n; // only trailing ws may follow
      }
      if (i >= n) return false;
      const top = stack[stack.length - 1];
      const ch = s[i];
      if (top === "{") {
        if (ch === ",") {
          i++;
          state = "key";
        } else if (ch === "}") {
          i++;
          stack.pop();
          state = "afterValue";
        } else {
          return false;
        }
      } else {
        if (ch === ",") {
          i++;
          state = "value";
        } else if (ch === "]") {
          i++;
          stack.pop();
          state = "afterValue";
        } else {
          return false;
        }
      }
    }
  }
}

// --- main ------------------------------------------------------------------

function main(argv: string[]): number {
  if (argv.length !== 1) {
    process.stderr.write("usage: node main.ts <file.jsonl>\n");
    return 2;
  }
  const data = readFileSync(argv[0]);
  const out: Buffer[] = [];
  const newline = Buffer.from("\n");

  let start = 0;
  for (let i = 0; i <= data.length; i++) {
    const atEnd = i === data.length;
    if (!atEnd && data[i] !== 0x0a) continue;
    // A trailing \n terminates the last line; it does not create an extra
    // empty line after it. A final line without \n still counts.
    if (atEnd && start === data.length) break;
    const line = data.subarray(start, i);
    start = i + 1;

    let text: string;
    try {
      text = decoder.decode(line);
    } catch {
      continue; // invalid UTF-8 never passes
    }
    if (isJsonObjectLine(text)) {
      out.push(Buffer.from(line), newline);
    }
  }

  if (out.length > 0) {
    writeSync(1, Buffer.concat(out));
  }
  return 0;
}

process.exitCode = main(process.argv.slice(2));
