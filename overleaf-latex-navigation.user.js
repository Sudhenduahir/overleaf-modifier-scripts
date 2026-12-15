// ==UserScript==
// @name         Overleaf LaTeX Navigation
// @namespace    overleaf-latex-navigation
// @version      3.1.1
// @description  Option/Alt+click in the editor to jump: \input{file} opens the file, \cref/\ref{label} goes to the \label, \cite{key} goes to the .bib entry, \includegraphics{path} opens the image, \usepackage{name} opens your own .sty file. Includes a Back button.
// @author       Sudhenduahir
// @license      MIT
// @homepageURL  https://github.com/Sudhenduahir/overleaf-modifier-scripts
// @supportURL   https://github.com/Sudhenduahir/overleaf-modifier-scripts/issues
// @downloadURL  https://raw.githubusercontent.com/Sudhenduahir/overleaf-modifier-scripts/main/overleaf-latex-navigation.user.js
// @updateURL    https://raw.githubusercontent.com/Sudhenduahir/overleaf-modifier-scripts/main/overleaf-latex-navigation.user.js
// @match        https://www.overleaf.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    // ---------- settings ----------
    // true  = Option (Alt) + click follows the link (normal clicks still place the cursor)
    // false = a plain click follows it (you can't place the cursor inside the argument)
    const REQUIRE_MODIFIER = true;

    // Commands whose argument is a .tex file path
    const FILE_COMMANDS = ['input', 'include', 'subfile', 'subfileinclude'];
    // Commands whose argument is one or more labels (comma separated)
    const REF_COMMANDS = ['cref', 'Cref', 'cpageref', 'Cpageref', 'ref', 'eqref', 'autoref',
        'pageref', 'nameref', 'vref', 'Vref', 'labelcref', 'namecref', 'nameCref', 'lcnamecref'];
    // Commands with two label arguments
    const RANGE_COMMANDS = ['crefrange', 'Crefrange', 'cpagerefrange', 'Cpagerefrange', 'vrefrange', 'Vrefrange'];
    // Commands whose argument is one or more citation keys (comma separated)
    const CITE_COMMANDS = ['cite', 'citep', 'citet', 'citealp', 'citealt', 'citeauthor', 'citeyear',
        'citeyearpar', 'citenum', 'citetitle', 'Cite', 'Citep', 'Citet', 'Citeauthor',
        'parencite', 'Parencite', 'textcite', 'Textcite', 'autocite', 'Autocite',
        'smartcite', 'Smartcite', 'footcite', 'fullcite', 'supercite', 'nocite'];
    // Commands whose argument is one or more .bib files
    const BIB_COMMANDS = ['bibliography', 'addbibresource', 'addglobalbib', 'addsectionbib'];
    // Commands whose argument is an image/PDF file
    const GRAPHIC_COMMANDS = ['includegraphics', 'includesvg', 'includepdf'];
    // Commands whose argument is one or more packages (only clickable if the .sty is in your project)
    const PACKAGE_COMMANDS = ['usepackage', 'RequirePackage'];

    // Extensions tried when a path has none
    const DEFAULT_EXTENSIONS = ['.tex'];
    const BIB_EXTENSIONS = ['.bib'];
    const PACKAGE_EXTENSIONS = ['.sty'];
    const GRAPHIC_EXTENSIONS = ['', '.pdf', '.png', '.jpg', '.jpeg', '.eps', '.svg', '.PDF', '.PNG', '.JPG', '.JPEG'];

    const MAX_HISTORY = 50;                 // Back button remembers this many jumps
    const INDEX_MAX_AGE_MS = 90 * 1000;     // project index is refreshed in the background after this
    const MIN_REFRESH_GAP_MS = 5 * 1000;    // never refresh more often than this

    // ---------- pure helpers (no page access) ----------
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const FILE_RE = new RegExp(
        '\\\\(' + FILE_COMMANDS.join('|') + ')\\s*(?:\\[[^\\]]*\\])?\\{([^}]*)\\}', 'g');
    const REF_RE = new RegExp(
        '\\\\(' + REF_COMMANDS.join('|') + ')\\*?\\s*(?:\\[[^\\]]*\\])?\\{([^}]*)\\}', 'g');
    const RANGE_RE = new RegExp(
        '\\\\(' + RANGE_COMMANDS.join('|') + ')\\*?\\s*\\{([^}]*)\\}\\s*\\{([^}]*)\\}', 'g');
    const CITE_RE = new RegExp(
        '\\\\(' + CITE_COMMANDS.join('|') + ')\\*?(?:\\s*\\[[^\\]]*\\]){0,2}\\s*\\{([^}]*)\\}', 'g');
    const BIB_RE = new RegExp(
        '\\\\(' + BIB_COMMANDS.join('|') + ')\\s*(?:\\[[^\\]]*\\])?\\{([^}]*)\\}', 'g');
    const GRAPHIC_RE = new RegExp(
        '\\\\(' + GRAPHIC_COMMANDS.join('|') + ')\\*?\\s*(?:\\[[^\\]]*\\])?\\s*\\{([^}]*)\\}', 'g');
    const PACKAGE_RE = new RegExp(
        '\\\\(' + PACKAGE_COMMANDS.join('|') + ')\\*?\\s*(?:\\[[^\\]]*\\])?\\s*\\{([^}]*)\\}', 'g');

    // True if the position is after an unescaped % on its line
    function isCommentedAt(text, idx) {
        const lineStart = text.lastIndexOf('\n', idx - 1) + 1;
        return /(^|[^\\])%/.test(text.slice(lineStart, idx));
    }

    function eachMatch(re, text, fn) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(text))) fn(m);
    }

    // Index in `text` where the last {...} argument of a match starts
    const argStart = (m) => m.index + m[0].length - 1 - m[2].length;

    // Add one target per comma-separated item
    function pushList(targets, kind, value, start) {
        let off = start;
        for (const seg of value.split(',')) {
            const trimmed = seg.trim();
            if (trimmed) {
                const lead = seg.length - seg.trimStart().length;
                targets.push({ kind, value: trimmed, start: off + lead, end: off + lead + trimmed.length });
            }
            off += seg.length + 1;
        }
    }

    // Finds every clickable argument in a piece of text
    function findTargets(text) {
        const targets = [];
        const single = (kind) => (m) => {
            const value = m[2].trim();
            if (!value) return;
            const start = argStart(m);
            targets.push({ kind, value, start, end: start + m[2].length });
        };

        eachMatch(FILE_RE, text, single('file'));
        eachMatch(GRAPHIC_RE, text, single('graphic'));
        eachMatch(BIB_RE, text, (m) => pushList(targets, 'bib', m[2], argStart(m)));
        eachMatch(PACKAGE_RE, text, (m) => pushList(targets, 'package', m[2], argStart(m)));
        eachMatch(CITE_RE, text, (m) => {
            if (m[2].trim() === '*') return;   // \nocite{*} cites everything; nothing to jump to
            pushList(targets, 'cite', m[2], argStart(m));
        });
        eachMatch(REF_RE, text, (m) => pushList(targets, 'label', m[2], argStart(m)));
        eachMatch(RANGE_RE, text, (m) => {
            pushList(targets, 'label', m[2], m.index + m[0].indexOf('{') + 1);
            pushList(targets, 'label', m[3], m.index + m[0].length - 1 - m[3].length);
        });
        return targets;
    }

    function applyTextOp(text, op) {
        let i = 0, out = '';
        for (const c of op) {
            if (typeof c === 'string') out += c;
            else if (c >= 0) { out += text.slice(i, i + c); i += c; }
            else i += -c;
        }
        return out + text.slice(i);
    }

    const stripPath = (p) => p.replace(/^\.\//, '').replace(/^\/+/, '');

    function resolveProjectPath(raw, known, exts) {
        const p = stripPath(raw);
        for (const c of [p].concat(exts.map(e => p + e))) if (known.has(c)) return c;
        return null;
    }

    // \includegraphics{x} -> the real file, honouring \graphicspath and LaTeX's extension search
    function resolveGraphicPath(raw, allPaths, dirs) {
        const p = stripPath(raw);
        const bases = [''].concat(dirs.map(d => {
            const s = stripPath(d.trim());
            return s && !s.endsWith('/') ? s + '/' : s;
        }));
        for (const b of bases) {
            for (const e of GRAPHIC_EXTENSIONS) {
                const c = b + p + e;
                if (allPaths.has(c)) return c;
            }
        }
        return null;
    }

    // \usepackage{name} -> project files that could be that package (best matches first).
    // Standard packages (amsmath, tikz, ...) aren't in the project, so they return [].
    function packageMatches(raw, allPaths) {
        const p = stripPath(raw.trim());
        const want = /\.sty$/i.test(p) ? p : p + '.sty';
        if (allPaths.has(want)) return [want];
        const base = want.split('/').pop();
        const hits = Array.from(allPaths).filter(f => f === base || f.endsWith('/' + base));
        if (hits.length) return hits;
        // Last resort: ignore capitalisation (e.g. \usepackage{aux/Macros} for aux/macros.sty)
        const lower = want.toLowerCase();
        const exact = Array.from(allPaths).filter(f => f.toLowerCase() === lower);
        if (exact.length) return exact;
        const lbase = base.toLowerCase();
        return Array.from(allPaths).filter(f => f.toLowerCase() === lbase || f.toLowerCase().endsWith('/' + lbase));
    }

    function findLabelInText(text, key) {
        const re = new RegExp('\\\\label\\s*\\{\\s*' + escapeRegExp(key) + '\\s*\\}', 'g');
        let m;
        while ((m = re.exec(text))) {
            if (isCommentedAt(text, m.index)) continue;
            const from = m[0].indexOf(key, m[0].indexOf('{') + 1) + m.index;
            return { from, to: from + key.length };
        }
        return null;
    }

    const BIB_NON_ENTRY = new Set(['string', 'comment', 'preamble']);

    // All entry keys defined in a .bib file's text
    function bibKeys(text) {
        const keys = [];
        eachMatch(/@([A-Za-z]+)\s*[{(]\s*([^,\s{}()]+)\s*,/g, text, (m) => {
            if (!BIB_NON_ENTRY.has(m[1].toLowerCase())) keys.push(m[2]);
        });
        return keys;
    }

    function findBibEntryInText(text, key) {
        const re = new RegExp('@([A-Za-z]+)\\s*[{(]\\s*' + escapeRegExp(key) + '\\s*,', 'gi');
        let m;
        while ((m = re.exec(text))) {
            if (BIB_NON_ENTRY.has(m[1].toLowerCase())) continue;
            const open = m[0].search(/[{(]/) + 1;
            const from = m.index + m[0].toLowerCase().indexOf(key.toLowerCase(), open);
            return { from, to: from + key.length };
        }
        return null;
    }

    // ---------- styles ----------
    const style = document.createElement('style');
    style.textContent = `
        ::highlight(ov-nav-link) {
            color: #4da3ff;
            text-decoration: underline;
        }
        body.ov-nav-active .cm-content,
        body.ov-nav-active .cm-line {
            cursor: pointer !important;
        }
        #ov-nav-toast {
            position: fixed;
            bottom: 70px;
            left: 50%;
            transform: translateX(-50%);
            z-index: 2147483647;
            background: #292b30;
            color: #eee;
            border: 1px solid #666;
            border-radius: 8px;
            padding: 8px 14px;
            font: 13px system-ui, sans-serif;
            box-shadow: 0 3px 12px #0006;
            pointer-events: none;
        }
        #ov-nav-back {
            position: fixed;
            z-index: 2147483647;
            display: none;
            align-items: center;
            gap: 6px;
            padding: 7px 12px;
            font: 13px system-ui, sans-serif;
            color: #eee;
            background: #292b30;
            border: 1px solid #666;
            border-radius: 18px;
            box-shadow: 0 3px 12px #0006;
            cursor: pointer;
            user-select: none;
        }
        #ov-nav-back:hover { background: #3a3d44; }
        #ov-nav-back .ov-count {
            background: #555;
            border-radius: 9px;
            padding: 0 6px;
            font-size: 11px;
        }
    `;
    (document.head || document.documentElement).appendChild(style);

    function toast(msg) {
        let el = document.querySelector('#ov-nav-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'ov-nav-toast';
            document.body.appendChild(el);
        }
        el.textContent = msg;
        clearTimeout(toast._t);
        toast._t = setTimeout(() => el.remove(), 3500);
    }

    // ---------- editor access ----------
    function getView() {
        const c = document.querySelector('.cm-content');
        const cv = c && c.cmView;
        return cv ? (cv.view || (cv.rootView && cv.rootView.view)) : null;
    }

    function caretFromPoint(x, y) {
        if (document.caretPositionFromPoint) {
            const p = document.caretPositionFromPoint(x, y);
            return p ? { node: p.offsetNode, offset: p.offset } : null;
        }
        if (document.caretRangeFromPoint) {
            const r = document.caretRangeFromPoint(x, y);
            return r ? { node: r.startContainer, offset: r.startOffset } : null;
        }
        return null;
    }

    function rangeForOffsets(line, start, end) {
        const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
        let count = 0, startNode, startOff, endNode, endOff, n;
        while ((n = walker.nextNode())) {
            const len = n.nodeValue.length;
            if (!startNode && start <= count + len) { startNode = n; startOff = start - count; }
            if (end <= count + len) { endNode = n; endOff = end - count; break; }
            count += len;
        }
        if (!startNode || !endNode) return null;
        const r = document.createRange();
        r.setStart(startNode, startOff);
        r.setEnd(endNode, endOff);
        return r;
    }

    // Which clickable argument is under the pointer? -> { line, target } or null
    function targetAtPoint(x, y) {
        const caret = caretFromPoint(x, y);
        if (!caret || !caret.node) return null;

        const el = caret.node.nodeType === 1 ? caret.node : caret.node.parentElement;
        const line = el && el.closest && el.closest('.cm-content .cm-line');
        if (!line) return null;

        const r = document.createRange();
        r.selectNodeContents(line);
        try { r.setEnd(caret.node, caret.offset); } catch (_) { return null; }
        const pos = r.toString().length;

        for (const t of findTargets(line.textContent)) {
            if (pos >= t.start && pos <= t.end) {
                // Only treat a package as a link if its .sty is in the project (once we know the files)
                if (t.kind === 'package' && indexReady() && !packageMatches(t.value, index.allPaths).length) return null;
                const range = rangeForOffsets(line, t.start, t.end);
                if (range) {
                    const b = range.getBoundingClientRect();
                    if (x < b.left - 2 || x > b.right + 2 || y < b.top - 2 || y > b.bottom + 2) return null;
                }
                return { line, target: t };
            }
        }
        return null;
    }

    // ---------- hover feedback ----------
    let lastX = 0, lastY = 0, lastMods = false, raf = 0;

    function modifierActive(e) {
        return !REQUIRE_MODIFIER || e.altKey;
    }

    function clearHover() {
        document.body.classList.remove('ov-nav-active');
        if (window.CSS && CSS.highlights) CSS.highlights.delete('ov-nav-link');
    }

    function updateHover() {
        raf = 0;
        if (!lastMods) return clearHover();
        const hit = targetAtPoint(lastX, lastY);
        if (!hit) return clearHover();

        document.body.classList.add('ov-nav-active');
        if (window.CSS && CSS.highlights && window.Highlight) {
            const range = rangeForOffsets(hit.line, hit.target.start, hit.target.end);
            if (range) CSS.highlights.set('ov-nav-link', new Highlight(range));
        }
    }

    function scheduleHover() {
        if (!raf) raf = requestAnimationFrame(updateHover);
    }

    document.addEventListener('mousemove', (e) => {
        lastX = e.clientX; lastY = e.clientY; lastMods = modifierActive(e);
        scheduleHover();
    }, true);

    ['keydown', 'keyup'].forEach(type => {
        document.addEventListener(type, (e) => {
            lastMods = modifierActive(e);
            scheduleHover();
        }, true);
    });

    window.addEventListener('blur', clearHover);

    // ---------- file tree: opening files ----------
    async function waitFor(fn, timeout = 1500) {
        const end = Date.now() + timeout;
        while (Date.now() < end) {
            const v = fn();
            if (v) return v;
            await sleep(15);
        }
        return null;
    }

    function itemName(li) {
        const label = li.getAttribute('aria-label');
        if (label) return label.trim();
        const n = li.querySelector('.item-name-button, .entity-name');
        return n ? n.textContent.trim() : '';
    }

    // Tree items whose closest <ul> ancestor is `container`
    function childItems(container) {
        return Array.from(container.querySelectorAll('li[role="treeitem"]'))
            .filter(li => li.parentElement.closest('ul') === container);
    }

    function clickItem(li) {
        const target =
            li.querySelector('button.item-name-button') ||
            li.querySelector('.entity-name') ||
            li.querySelector('.entity') ||
            li;
        target.click();
    }

    function expandFolder(li) {
        if (li.getAttribute('aria-expanded') !== 'false') return;
        const chevron = li.querySelector('.folder-expand-collapse-button');
        if (chevron) chevron.click();
        else clickItem(li);
    }

    // Walk down the tree (expanding folders) and click the file at `segments`
    async function openPath(segments) {
        let container = document.querySelector('[role="tree"]');
        if (!container) return false;

        for (let i = 0; i < segments.length; i++) {
            const seg = segments[i];
            const item = await waitFor(() => childItems(container).find(li => itemName(li) === seg), 500);
            if (!item) return false;

            if (i === segments.length - 1) {
                clickItem(item);
                return true;
            }
            expandFolder(item);
            // Overleaf renders a folder's contents in a <ul> placed right AFTER the folder's <li>
            container = await waitFor(() => {
                const next = item.nextElementSibling;
                return next && next.matches('ul') ? next : null;
            }, 500);
            if (!container) return false;
        }
        return false;
    }

    // Names of the folders containing this item, nearest first
    function ancestorFolders(li) {
        const chain = [];
        let cur = li;
        for (;;) {
            const ul = cur.parentElement && cur.parentElement.closest('ul');
            if (!ul) break;
            const folderLi = ul.previousElementSibling;
            if (!folderLi || !folderLi.matches('li[role="treeitem"]')) break;
            chain.push(itemName(folderLi));
            cur = folderLi;
        }
        return chain;
    }

    // Instant lookup among the tree items currently on the page (never waits).
    // strict = true : only click an exact path match
    // strict = false: click the best available match
    function openVisible(segments, strict) {
        const tree = document.querySelector('[role="tree"]');
        if (!tree) return false;

        const name = segments[segments.length - 1];
        const folders = segments.slice(0, -1);
        const matches = Array.from(tree.querySelectorAll('li[role="treeitem"]'))
            .filter(li => itemName(li) === name);
        if (!matches.length) return false;

        let best = null, bestScore = -1, bestExact = false;
        for (const li of matches) {
            const chain = ancestorFolders(li);
            let score = 0;
            for (let i = 0; i < folders.length; i++) {
                if (chain[i] === folders[folders.length - 1 - i]) score++; else break;
            }
            const exact = score === folders.length && (folders.length > 0 || chain.length === 0);
            if (exact || score > bestScore) {
                best = li; bestScore = score; bestExact = exact;
                if (exact) break;
            }
        }

        if (strict && !bestExact) return false;
        clickItem(best);
        return true;
    }

    // Open a file whose exact project path is known
    async function openByPath(path) {
        if (!document.querySelector('[role="tree"]')) {
            toast('Open the file tree (left panel) first.');
            return false;
        }
        const segs = path.split('/');
        return openVisible(segs, true) || await openPath(segs);
    }

    // Open a file from a path written in LaTeX (may lack the extension)
    async function openFile(rawPath, exts) {
        const path = stripPath(rawPath);
        const hasExt = /\.[A-Za-z0-9]+$/.test(path.split('/').pop());
        const candidates = hasExt ? [path] : exts.map(e => path + e).concat(path);

        if (!document.querySelector('[role="tree"]')) {
            toast('Open the file tree (left panel) first.');
            return false;
        }
        for (const c of candidates) if (openVisible(c.split('/'), true)) return true;
        for (const c of candidates) if (await openPath(c.split('/'))) return true;
        for (const c of candidates) if (openVisible(c.split('/'), false)) return true;

        toast(`Couldn't find "${rawPath}" in the file tree.`);
        return false;
    }

    // ---------- project index (labels, citation keys, file paths) ----------
    const index = {
        projectId: null, builtAt: 0,
        labels: new Map(), cites: new Map(), graph: new Map(), roots: [],
        heads: new Map(), allPaths: new Set(), graphicDirs: []
    };
    let building = null;

    function projectId() {
        const m = location.pathname.match(/^\/project\/([0-9a-f]{24})/);
        return m ? m[1] : null;
    }

    function indexReady() {
        return !!index.builtAt && index.projectId === projectId();
    }

    function addTo(map, key, path) {
        const list = map.get(key) || [];
        if (!list.includes(path)) list.push(path);
        map.set(key, list);
    }

    // Rebuilds the current text of every .tex and .bib file from the project's history:
    // a base snapshot plus the list of changes made since.
    async function buildIndex() {
        const id = projectId();
        if (!id) throw new Error('not in a project');

        const res = await fetch(`/project/${id}/latest/history`, { headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error('history ' + res.status);
        const j = await res.json();
        const snap = j.chunk.history.snapshot;
        const changes = j.chunk.history.changes || [];

        const state = {};
        for (const [p, f] of Object.entries(snap.files)) {
            state[p] = { hash: f.hash || null, text: f.content != null ? f.content : null, ops: [] };
        }
        for (const c of changes) {
            for (const op of (c.operations || [])) {
                if (op.textOperation) {
                    if (state[op.pathname]) state[op.pathname].ops.push(op.textOperation);
                } else if (op.file) {
                    state[op.pathname] = { hash: op.file.hash || null, text: op.file.content != null ? op.file.content : null, ops: [] };
                } else if ('newPathname' in op) {
                    if (state[op.pathname]) {
                        if (op.newPathname) state[op.newPathname] = state[op.pathname];
                        delete state[op.pathname];
                    }
                }
            }
        }

        const allPaths = new Set(Object.keys(state));
        const textPaths = Array.from(allPaths).filter(p => /\.(tex|bib)$/i.test(p));
        const texts = new Map();
        await Promise.all(textPaths.map(async (p) => {
            try {
                const s = state[p];
                let text = s.text;
                if (text == null) {
                    if (!s.hash) return;
                    const r = await fetch(`/project/${id}/blob/${s.hash}`);
                    if (!r.ok) return;
                    text = await r.text();
                }
                for (const op of s.ops) text = applyTextOp(text, op);
                texts.set(p, text);
            } catch (_) { /* skip this file */ }
        }));

        const labels = new Map(), cites = new Map(), graph = new Map(), heads = new Map();
        const roots = [], graphicDirs = [];

        for (const [p, t] of texts) {
            heads.set(p, t.slice(0, 200));

            if (/\.bib$/i.test(p)) {
                for (const key of bibKeys(t)) addTo(cites, key.toLowerCase(), p);
                graph.set(p, new Set());
                continue;
            }

            eachMatch(/\\label\s*\{([^}#]*)\}/g, t, (m) => {
                if (isCommentedAt(t, m.index)) return;
                const key = m[1].trim();
                if (key) addTo(labels, key, p);
            });

            const children = new Set();
            for (const tg of findTargets(t)) {
                if ((tg.kind !== 'file' && tg.kind !== 'bib') || isCommentedAt(t, tg.start)) continue;
                const child = resolveProjectPath(tg.value, allPaths, tg.kind === 'bib' ? BIB_EXTENSIONS : DEFAULT_EXTENSIONS);
                if (child) children.add(child);
            }
            graph.set(p, children);

            if (/\\documentclass\b/.test(t)) {
                eachMatch(/\\documentclass\b/g, t, (m) => {
                    if (!isCommentedAt(t, m.index) && !roots.includes(p)) roots.push(p);
                });
            }

            eachMatch(/\\graphicspath\s*\{((?:\s*\{[^{}]*\}\s*)+)\}/g, t, (m) => {
                if (isCommentedAt(t, m.index)) return;
                eachMatch(/\{([^{}]*)\}/g, m[1], (d) => { if (!graphicDirs.includes(d[1])) graphicDirs.push(d[1]); });
            });
        }
        return { projectId: id, labels, cites, graph, roots, heads, allPaths, graphicDirs };
    }

    function refreshIndex() {
        if (building) return building;
        building = buildIndex()
            .then(r => { Object.assign(index, r, { builtAt: Date.now() }); return index; })
            .finally(() => { building = null; });
        return building;
    }

    async function getIndex(forceRefresh) {
        const have = index.projectId === projectId() && index.builtAt;
        if (!have) return refreshIndex();
        const age = Date.now() - index.builtAt;
        if (forceRefresh) return age > MIN_REFRESH_GAP_MS ? refreshIndex() : index;
        if (age > INDEX_MAX_AGE_MS) refreshIndex().catch(() => {});
        return index;
    }

    function closure(root) {
        const seen = new Set();
        const stack = [root];
        while (stack.length) {
            const p = stack.pop();
            if (seen.has(p)) continue;
            seen.add(p);
            for (const c of (index.graph.get(p) || [])) stack.push(c);
        }
        return seen;
    }

    // Several files may define the same label / entry (e.g. a copy of the paper for arXiv).
    // Prefer the one belonging to the same main document as the file you are in.
    function pickCandidate(paths, cur) {
        if (paths.length === 1) return paths[0];

        let pool = paths;
        const myRoots = cur ? index.roots.filter(r => closure(r).has(cur)) : [];
        if (myRoots.length) {
            const reach = new Set();
            myRoots.forEach(r => closure(r).forEach(p => reach.add(p)));
            const inReach = paths.filter(p => reach.has(p));
            if (inReach.length) pool = inReach;
        }
        if (pool.length === 1 || !cur) return pool[0];

        const curDirs = cur.split('/').slice(0, -1);
        const score = (p) => {
            const d = p.split('/').slice(0, -1);
            let i = 0;
            while (i < d.length && i < curDirs.length && d[i] === curDirs[i]) i++;
            return i;
        };
        return pool.slice().sort((a, b) => score(b) - score(a))[0];
    }

    // Path of the file open in the editor (null if it can't be worked out)
    let lastPath = null;
    function currentPath() {
        // 1. The selected file in the tree
        const sel = document.querySelector('[role="tree"] li[role="treeitem"][aria-selected="true"]');
        if (sel && !sel.hasAttribute('aria-expanded')) {
            lastPath = ancestorFolders(sel).reverse().concat(itemName(sel)).join('/');
            return lastPath;
        }
        // 2. A folder is selected, or the file is hidden in a collapsed folder:
        //    match the start of the editor's text against the known files
        const view = getView();
        if (view && index.heads.size) {
            const head = view.state.doc.sliceString(0, 200);
            const hits = Array.from(index.heads).filter(([, h]) => h === head).map(([p]) => p);
            if (hits.length === 1) { lastPath = hits[0]; return lastPath; }
        }
        // 3. Last file we knew about
        return lastPath;
    }

    // ---------- jumping ----------
    function selectRange(view, from, to) {
        view.dispatch({
            selection: { anchor: from, head: to },
            effects: view.constructor.scrollIntoView(from, { y: 'center' })
        });
        view.focus();
    }

    // Overleaf restores a file's saved scroll position shortly after it opens, which can
    // undo our scroll. Keep checking for a moment and re-apply until it holds
    // (stops early if you scroll, click or type).
    async function settle(isOk, fix, maxMs = 2000, needStable = 8) {
        let cancelled = false;
        const cancel = () => { cancelled = true; };
        const events = ['wheel', 'mousedown', 'keydown', 'touchstart'];
        events.forEach(t => window.addEventListener(t, cancel, { capture: true, passive: true }));
        try {
            let stable = 0;
            const end = Date.now() + maxMs;
            while (!cancelled && Date.now() < end && stable < needStable) {
                if (isOk()) stable++;
                else { stable = 0; fix(); }
                await sleep(80);
            }
        } finally {
            events.forEach(t => window.removeEventListener(t, cancel, true));
        }
    }

    function keepInView(from) {
        const visible = () => {
            const v = getView();
            if (!v) return true;
            const c = v.coordsAtPos(from);
            const r = v.scrollDOM.getBoundingClientRect();
            return !!c && c.top >= r.top + 40 && c.bottom <= r.bottom - 40;
        };
        const scroll = () => {
            const v = getView();
            if (v) v.dispatch({ effects: v.constructor.scrollIntoView(from, { y: 'center' }) });
        };
        return settle(visible, scroll);
    }

    // beforeDoc may be null (e.g. an image was showing instead of the editor)
    async function waitForDocChange(beforeDoc, timeout = 4000) {
        const end = Date.now() + timeout;
        while (Date.now() < end) {
            const v = getView();
            if (v && v.state.doc !== beforeDoc && v.state.doc.length > 0) return v;
            await sleep(25);
        }
        return null;
    }

    async function waitForDefinition(find, key, beforeDoc, timeout = 4000) {
        const end = Date.now() + timeout;
        while (Date.now() < end) {
            const v = getView();
            if (v && v.state.doc !== beforeDoc) {
                const hit = find(v.state.doc.toString(), key);
                if (hit) return { view: v, from: hit.from, to: hit.to };
            }
            await sleep(30);
        }
        return null;
    }

    // What can be jumped to, and how to find it
    const DEFINITIONS = {
        label: {
            map: 'labels', norm: (k) => k, find: findLabelInText,
            nice: (k) => `\\label{${k}}`
        },
        cite: {
            map: 'cites', norm: (k) => k.toLowerCase(), find: findBibEntryInText,
            nice: (k) => `the bibliography entry "${k}"`
        }
    };

    async function gotoDefinition(kind, key) {
        const def = DEFINITIONS[kind];
        const view = getView();
        if (!view) return false;

        // 1. Defined in the file you are already in? (always up to date)
        const here = def.find(view.state.doc.toString(), key);
        if (here) { selectRange(view, here.from, here.to); return true; }

        // 2. Find which file defines it
        let idx;
        try { idx = await getIndex(false); }
        catch (e) { console.warn('[ov-nav] index failed', e); toast("Couldn't read the project's files."); return false; }

        let paths = idx[def.map].get(def.norm(key));
        if (!paths) {
            try { idx = await getIndex(true); } catch (_) { /* keep old index */ }
            paths = idx[def.map].get(def.norm(key));
        }
        if (!paths) { toast(`Couldn't find ${def.nice(key)} in the project.`); return false; }

        const cur = currentPath();
        const target = pickCandidate(paths, cur);
        if (target === cur) {
            toast(`${def.nice(key)} should be in this file but wasn't found. Try again in a moment.`);
            getIndex(true).catch(() => {});
            return false;
        }

        // 3. Open that file and jump to the definition in its live text
        const before = view.state.doc;
        if (!(await openByPath(target))) { toast(`Couldn't open ${target}.`); return false; }

        const found = await waitForDefinition(def.find, key, before);
        if (!found) {
            toast(`${def.nice(key)} not found in ${target}.`);
            getIndex(true).catch(() => {});
            return false;
        }
        selectRange(found.view, found.from, found.to);
        keepInView(found.from);   // not awaited: runs in the background
        return true;
    }

    async function openGraphic(raw) {
        let path = null;
        try {
            const idx = await getIndex(false);
            path = resolveGraphicPath(raw, idx.allPaths, idx.graphicDirs);
        } catch (_) { /* fall back to the file tree below */ }
        if (path) return openByPath(path);
        return openFile(raw, GRAPHIC_EXTENSIONS.filter(Boolean));
    }

    async function openPackage(name) {
        let idx = null;
        try { idx = await getIndex(false); } catch (_) { /* fall back to the file tree below */ }

        let matches = idx ? packageMatches(name, idx.allPaths) : [];
        if (!matches.length && idx) {
            // maybe the .sty was just added: look again with fresh data
            try { idx = await getIndex(true); matches = packageMatches(name, idx.allPaths); } catch (_) { /* keep going */ }
        }
        if (matches.length) return openByPath(pickCandidate(matches, currentPath()));
        if (idx) { toast(`"${name}" isn't a file in this project (probably a standard LaTeX package).`); return false; }
        return openFile(name, PACKAGE_EXTENSIONS);
    }

    // ---------- back button ----------
    const stack = [];

    const btn = document.createElement('div');
    btn.id = 'ov-nav-back';
    btn.title = 'Back to where you were (Ctrl + Option + Left Arrow)';
    btn.innerHTML = '<span>\u21A9 Back</span><span class="ov-count"></span>';
    btn.addEventListener('click', goBack);
    document.body.appendChild(btn);

    function positionButton() {
        const ed = document.querySelector('.cm-editor');
        if (!ed) return;
        const r = ed.getBoundingClientRect();
        btn.style.left = Math.max(8, r.right - btn.offsetWidth - 28) + 'px';
        btn.style.top = Math.max(8, r.bottom - btn.offsetHeight - 16) + 'px';
    }

    function updateButton() {
        if (!btn.isConnected) document.body.appendChild(btn);
        btn.style.display = stack.length ? 'inline-flex' : 'none';
        btn.querySelector('.ov-count').textContent = stack.length;
        if (stack.length) positionButton();
    }

    window.addEventListener('resize', () => { if (stack.length) positionButton(); });
    setInterval(() => { if (stack.length) positionButton(); }, 1000);

    function snapshotPosition() {
        const view = getView();
        if (!view) return null;
        const sel = view.state.selection.main;
        return { path: currentPath(), anchor: sel.anchor, head: sel.head, top: view.scrollDOM.scrollTop };
    }

    async function goBack() {
        const entry = stack.pop();
        updateButton();
        if (!entry) return;

        let view = getView();   // null while an image is showing instead of the editor
        if (entry.path && (!view || entry.path !== currentPath())) {
            const before = view ? view.state.doc : null;
            if (!(await openByPath(entry.path))) { toast(`Couldn't reopen ${entry.path}.`); return; }
            view = await waitForDocChange(before);
            if (!view) { toast(`Couldn't reopen ${entry.path}.`); return; }
        }
        if (!view) return;

        const len = view.state.doc.length;
        view.dispatch({ selection: { anchor: Math.min(entry.anchor, len), head: Math.min(entry.head, len) } });
        // Overleaf restores a file's saved scroll position as it opens, so keep re-applying ours for a moment
        const scroller = view.scrollDOM;
        settle(() => Math.abs(scroller.scrollTop - entry.top) <= 2, () => { scroller.scrollTop = entry.top; });
        view.focus();
    }

    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.altKey && !e.metaKey && !e.shiftKey && e.key === 'ArrowLeft' && stack.length) {
            e.preventDefault();
            goBack();
        }
    }, true);

    // ---------- click handling ----------
    let busy = false;

    const HANDLERS = {
        file: (v) => openFile(v, DEFAULT_EXTENSIONS),
        bib: (v) => openFile(v, BIB_EXTENSIONS),
        graphic: openGraphic,
        package: openPackage,
        label: (v) => gotoDefinition('label', v),
        cite: (v) => gotoDefinition('cite', v)
    };

    async function follow(target) {
        if (busy) return;
        busy = true;
        try {
            const before = snapshotPosition();
            const ok = await HANDLERS[target.kind](target.value);
            if (ok && before) {
                stack.push(before);
                if (stack.length > MAX_HISTORY) stack.shift();
                updateButton();
            }
        } catch (e) {
            console.warn('[ov-nav]', e);
            toast('Something went wrong, see the browser console.');
        } finally {
            busy = false;
        }
    }

    // Capture phase on mousedown so CodeMirror doesn't add a cursor / start a selection
    document.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || !modifierActive(e)) return;
        if (!(e.target.closest && e.target.closest('.cm-content'))) return;

        const hit = targetAtPoint(e.clientX, e.clientY);
        if (!hit) return;

        e.preventDefault();
        e.stopPropagation();
        follow(hit.target);
    }, true);

    // Build the project index shortly after the editor loads, so the first jump is instant
    setTimeout(() => { if (projectId()) getIndex(false).catch(() => {}); }, 4000);
})();
