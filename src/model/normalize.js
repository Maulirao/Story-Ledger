// ──────────────────────────────────────────────────────────────────────────────
// Framing normalisation for the ledger comment's lines. Strips only what wraps a
// line (tags, odd spaces, a code span, one list marker, label emphasis) and folds
// curly quotes; the words of a value are never rewritten. Pure: no SillyTavern,
// no DOM.
// ──────────────────────────────────────────────────────────────────────────────

const TAG = /<\/?[A-Za-z][^<>]*>/g;
const ODD_SPACE = /[\u00A0\u2000-\u200A\u202F\u205F\u3000\t]/g;
const MARKER = /^(?:[-*•·]|\d{1,3}[.)]|[a-z]\))\s+/;
const EMPHASIS = /^(\*\*|__)(.+?)\1/;

// A space can stand in for the colon after a recognized command prefix. Keep
// the value intact and let the owning section validate it and resolve any ID.
const COMMAND_PREFIX = {
    Agendas: /^([^:]+?(?:\s*:\s*|\s+)(?:knows|fibs?|circle|body))\s+([^:\s].*)$/i,
    Cast: /^([^:]+?\s*:\s*(?:position|wearing|holding|condition))\s+([^:—–\s].*)$/i,
    Chekhov: /^(load|(?:fire|lock)\s+B\d+)\s+([^:\s].*)$/i,
    Factions: /^(drop)\s+([^:\s].*)$/i,
    Fate: /^(pursuit|close|park|defer(?!\s+D\d+\b)|ambition(?!\s+\+)|residue|(?:update|escalate|land)\s+W\d+|(?:MINOR|MAJOR)(?:\s+consequence)?\s+landed)\s+([^:\s].*)$/i,
    Inventory: /^(money(?=\s+[$€£¥₹₽₩₿]?\s*\.?\d)|(?:\+\s*)?supply(?=\s+\.?\d.*\|)|I\d+\s+(?:update|quantity|adjust)|title(?=\s+[^+-].*\|))\s+([^:\s].*)$/i,
    Physics: /^(env|scene|physics)\s+([^:\s].*)$/i,
    "Proposed rules": /^(add|(?:edit|remove)\s+R?\d+)\s+([^:\s].*)$/i,
    Quests: /^(\+\s*(?:Main|Side)|Q\d+\s*:?\s+(?:(?:Main|Side)\s+)?progress)\s+([^:\s].*)$/i,
    World: /^((?:update|escalate|land)\s+W\d+|\+\s*(?:ELSEWHERE|REGIONAL|LOCAL))\s+([^:\s].*)$/i,
};
const NAMED_COMMAND = {
    Agendas: /^([^:]+?)\s+((?:new|done|progress)\s+".*)$/i,
    Cast: /^(?![^:]+:\s*(?:position|wearing|holding|condition)\b)([^:]+?)\s+((?:position|wearing|holding|condition)(?:\s*:|\s+).+)$/i,
    Factions: /^(?![^:]+:\s*(?:goal|intel|fibs?|state|conflict|relations)\b)([^:]+?)\s+((?:goal|intel|fibs?|state|conflict|relations)(?:\s*:|\s+).+)$/i,
};

export function withCommandColon(section, text) {
    const named = Object.hasOwn(NAMED_COMMAND, section) && text.match(NAMED_COMMAND[section]);
    if (named) text = named[1] + ": " + named[2];
    const prefix = Object.hasOwn(COMMAND_PREFIX, section) && text.match(COMMAND_PREFIX[section]);
    return prefix ? prefix[1] + ": " + prefix[2] : text;
}

export function ledgerCoreField(rec, inSection) {
    return rec.text.match(/^(Now|Present|Public)\s*:\s*(.*)$/i)
        || (!inSection && !rec.bulleted && rec.text.match(/^(Now|Present|Public(?=\s+(?:yes|no|true|false|public|private)$))\s+([^:\s].*)$/i));
}

/** Remove HTML-ish tags (`<b>`, `</i>`, `<br/>`) only; `<->` and `a < b` stay. */
export function stripTags(s) {
    return s.replace(TAG, "");
}

/** Fold curly/angle double quotes to `"` and curly single quotes to `'`. */
export function foldQuotes(s) {
    return s.replace(/[“”„‟«»″]/g, "\"").replace(/[‘’‚‛′]/g, "'");
}

// unwrap a leading **label** / __label__ only when it reads as a label or is the whole text
function unwrapEmphasis(s) {
    const m = EMPHASIS.exec(s);
    if (!m) return s;
    const inner = m[2], rest = s.slice(m[0].length);
    if (inner.endsWith(":") || rest.startsWith(":") || rest.trim() === "") return inner + rest;
    return s;
}

/**
 * Normalise one ledger line. `raw` keeps the input minus a trailing `\r`; `unfolded`
 * is the framing-clean text before quote folding; `text` is `unfolded` with quotes folded.
 */
export function normalizeLine(raw) {
    raw = raw.replace(/\r$/, "");
    let s = stripTags(raw).replace(ODD_SPACE, " ").replace(/\s+/g, " ").trim();
    const code = /^`([^`]+)`$/.exec(s);
    if (code) s = code[1].trim();
    let bulleted = false;
    const mark = MARKER.exec(s);
    if (mark) {
        bulleted = true;
        s = s.slice(mark[0].length);
        const inner = /^`([^`]+)`$/.exec(s);          // a bulleted code span: "- `done Q1`"
        if (inner) s = inner[1].trim();
    }
    const unfolded = unwrapEmphasis(s).trim();
    return { raw, unfolded, text: foldQuotes(unfolded).trim(), bulleted };
}

/** Split a comment body into normalised lines (newlines and `<br>`), dropping empty ones. */
export function ledgerLines(body) {
    return body.split(/\r?\n|<br\s*\/?>/i).map(normalizeLine).filter(l => l.text !== "");
}
