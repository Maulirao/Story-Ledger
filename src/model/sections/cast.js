// ──────────────────────────────────────────────────────────────────────────────
// 👥 SCENE CAST — who is present, where each is, what they wear and hold, and their
// physical state. People who leave the scene drop out of it. Pure.
// ──────────────────────────────────────────────────────────────────────────────

import { esc, unesc, ROW, fieldsOf } from "../text.js";
import { findName, hasName } from "./people.js";
import { commandTemplate } from "../commands.js";
import { setLocation } from "./locations.js";

const FIELDS = ["position", "wearing", "holding", "condition"];
const LABEL = { position: "Position", wearing: "Wearing", holding: "Holding", condition: "Condition" };
const blank = () => Object.fromEntries(FIELDS.map(f => [f, ""]));
const show = v => (v ? esc(v) : "—");
const read = v => { const t = unesc(v ?? ""); return t === "—" ? "" : t; };

const COMMANDS = [
    { id: "cast.position", form: "Name: position: text", example: "Mara: position: by the door", keywords: ["position"] },
    { id: "cast.wearing", form: "Name: wearing: text", example: "Mara: wearing: a wet coat", keywords: ["wearing"] },
    { id: "cast.holding", form: "Name: holding: text", example: "Mara: holding: a brass key", keywords: ["holding"] },
    { id: "cast.condition", form: "Name: condition: text", example: "Mara: condition: shivering", keywords: ["condition"] },
];

// Some replies describe a person's physical state in comma-separated phrases.
// Recognize clear cues and keep continuation phrases with their preceding field.
function summaryFields(text) {
    const updates = {};
    let current = null;
    for (const fragment of text.split(",")) {
        const part = fragment.trim();
        if (!part || /^[^:]+:/.test(part)) return null;
        const item = part.match(/^(?:still\s+)?(holding|carrying|wearing)\s+(.+)$/i);
        let field = null, value = part;
        if (item) {
            field = item[1].toLowerCase() === "wearing" ? "wearing" : "holding";
            value = item[2];
        } else if (/^(?:(?:still|now)\s+)?(?:standing|sitting|seated|lying|kneeling|leaning|crouching|squatting)\b/i.test(part)) field = "position";
        else if (/^(?:(?:still|now)\s+)?(?:flushed|blushing|smiling|shivering|trembling|sweating|breathless|exhausted|tired|injured|wet|drenched|hungry)\b/i.test(part)) field = "condition";
        if (field) current = field;
        if (!current) return null;
        updates[current] = updates[current] ? `${updates[current]}, ${value}` : value;
    }
    return updates;
}

// Models also write labelled recaps such as "location — kitchen; condition — tired".
// Only split at another recognizable field, so commas in a location remain intact.
function labelledFields(text) {
    if (!/^(?:location|position|wearing|holding|condition)\s*[:—–]/i.test(text)) return null;
    const parts = text.split(/\s*[,;|·]\s*(?=(?:location|position|wearing|holding|condition)\s*(?:[:—–]|$)|(?:wearing|holding)\s+)/i);
    const updates = {};
    for (const part of parts) {
        const m = part.match(/^(location|position|wearing|holding|condition)\s*[:—–]\s*(\S.*)$/i)
            || part.match(/^(wearing|holding)\s+([^:—–\s].*)$/i);
        if (!m) return null;
        updates[m[1].toLowerCase()] = m[2].trim();
    }
    return updates;
}

export default {
    key: "cast",
    title: "👥 SCENE CAST",
    match: /^SCENE CAST$/,
    change: "Cast",
    aliases: ["Scene cast"],
    carried: true,
    empty: () => ({}),
    render: value => Object.entries(value).map(([n, c]) => `- <b>${esc(n)}</b> | ${FIELDS.map(k => `${LABEL[k]}: ${show(c[k])}`).join(" | ")}`),
    parse(rows, prevValue) {
        const value = {}, errors = [];
        for (const row of rows) {
            const m = row.match(ROW);
            const f = m && fieldsOf(m[2]);
            if (m && f && FIELDS.some(k => k in f)) value[unesc(m[1])] = Object.fromEntries(FIELDS.map(k => [k, read(f[k])]));
            else {
                errors.push(row);
                const name = m && unesc(m[1]);
                if (name && prevValue && prevValue[name]) value[name] = prevValue[name];
            }
        }
        return { value, errors };
    },
    apply(state, lines, ctx) {
        const unparsed = [];
        for (const raw of lines) {
            const line = String(raw).trim();
            const typed = line.match(/^(.+?)\s*:\s*(position|wearing|holding|condition)\s*:\s*(.+)$/i);
            const m = typed || line.match(/^(.+?)\s*:\s*(.+)$/);
            if (!m) { unparsed.push(line); continue; }
            const n = findName([...Object.keys(state.cast), ...state.scene.present], m[1]);
            const recap = ctx?.normalizedChanges && labelledFields(line.slice(line.indexOf(":") + 1).trim());
            if (recap && Object.hasOwn(recap, "location")) {
                if (!hasName(state.scene.present, n)) {
                    // A location recap can include off-screen activity. Keep that context with the
                    // whereabouts; off-screen characters still do not become part of the scene cast.
                    if (ctx.sections?.locations === false) { unparsed.push(line); continue; }
                    const { location, ...details } = recap;
                    setLocation(state, n, [location, ...Object.entries(details).map(([field, value]) => `${field}: ${value}`)].join("; "));
                    continue;
                }
                recap.position ??= recap.location;
                delete recap.location;
            }
            const fields = recap || (typed ? { [typed[2].toLowerCase()]: typed[3].trim() }
                : ctx?.normalizedChanges && hasName(state.scene.present, n) && summaryFields(m[2]));
            if (!fields) { unparsed.push(line); continue; }
            state.cast[n] = state.cast[n] || blank();
            Object.assign(state.cast[n], fields);
        }
        return unparsed;
    },
    after(state) {
        for (const n of Object.keys(state.cast)) if (!hasName(state.scene.present, n)) delete state.cast[n];
    },
    prompt(value) {
        const rows = Object.entries(value).map(([n, c]) => `- ${n}: ${FIELDS.filter(k => c[k]).map(k => `${k} ${c[k]}`).join(" · ")}`);
        return rows.length ? ["In the scene:", ...rows].join("\n") : "";
    },
    rules: () => "Cast: for each person present — where they are relative to the others, what they are wearing now, what is in their hands, notable physical state (injured, wet, tired, drunk, hungry, aroused). Report only what changed; clothes and objects do not reappear once removed or put down.",
    commands: COMMANDS,
    template: ctx => commandTemplate("Cast", COMMANDS, ctx),
};
