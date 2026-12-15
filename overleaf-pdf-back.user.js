// ==UserScript==
// @name         Overleaf PDF Back Button
// @namespace    overleaf-pdf-back
// @version      1.1.0
// @description  Return to where you were in the PDF preview after clicking a reference/citation/link
// @author       Sudhenduahir
// @license      MIT
// @homepageURL  https://github.com/Sudhenduahir/overleaf-modifier-scripts
// @supportURL   https://github.com/Sudhenduahir/overleaf-modifier-scripts/issues
// @downloadURL  https://raw.githubusercontent.com/Sudhenduahir/overleaf-modifier-scripts/main/overleaf-pdf-back.user.js
// @updateURL    https://raw.githubusercontent.com/Sudhenduahir/overleaf-modifier-scripts/main/overleaf-pdf-back.user.js
// @match        https://www.overleaf.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const MAX_HISTORY = 50;
    const SETTLE_MS = 1500; // wait this long after a click to see if the view actually moved

    // Floating button position (px from the bottom-right corner of the window)
    const BTN_BOTTOM = 24;
    const BTN_RIGHT = 28;

    /** Stack of { container, top, left, height } */
    const stack = [];

    // ---------- styles ----------
    const style = document.createElement('style');
    style.textContent = `
        #ov-pdf-back {
            position: fixed;
            bottom: ${BTN_BOTTOM}px;
            right: ${BTN_RIGHT}px;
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
        #ov-pdf-back:hover { background: #3a3d44; }
        #ov-pdf-back .ov-count {
            background: #555;
            border-radius: 9px;
            padding: 0 6px;
            font-size: 11px;
        }
    `;
    (document.head || document.documentElement).appendChild(style);

    // ---------- button ----------
    const btn = document.createElement('div');
    btn.id = 'ov-pdf-back';
    btn.title = 'Back to where you were in the PDF (Option + Left Arrow)';
    btn.innerHTML = '<span>\u21A9 Back</span><span class="ov-count"></span>';
    btn.addEventListener('click', goBack);
    (document.body || document.documentElement).appendChild(btn);

    function updateButton() {
        // keep the button alive if Overleaf re-renders the body
        if (!btn.isConnected) (document.body || document.documentElement).appendChild(btn);
        btn.style.display = stack.length ? 'inline-flex' : 'none';
        btn.querySelector('.ov-count').textContent = stack.length;
    }

    // ---------- helpers ----------
    function findScrollContainer(el) {
        for (let node = el; node && node !== document.documentElement; node = node.parentElement) {
            const oy = getComputedStyle(node).overflowY;
            if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight) {
                return node;
            }
        }
        return null;
    }

    function isInternalPdfLink(a) {
        if (!a) return false;
        const inPdf = a.closest(
            '.annotationLayer, .linkAnnotation, .pdfViewer, .pdfjs-viewer, .pdf-viewer, .pdf-page, .page'
        );
        if (!inPdf) return false;
        const href = a.getAttribute('href') || '';
        // Internal jumps are "#..." links; skip real external links
        if (href.startsWith('#')) return true;
        if (a.closest('.annotationLayer') && !/^https?:/i.test(href) && a.target !== '_blank') return true;
        return false;
    }

    function snapshot(container) {
        return {
            container,
            top: container.scrollTop,
            left: container.scrollLeft,
            height: container.scrollHeight
        };
    }

    // ---------- record position before a link jump ----------
    document.addEventListener('click', (e) => {
        const a = e.target.closest && e.target.closest('a');
        if (!isInternalPdfLink(a)) return;

        const container = findScrollContainer(a);
        if (!container) return;

        const entry = snapshot(container);

        // Capture phase: the jump hasn't happened yet. Push, then verify it moved.
        stack.push(entry);
        if (stack.length > MAX_HISTORY) stack.shift();
        updateButton();

        setTimeout(() => {
            const moved =
                Math.abs(container.scrollTop - entry.top) > 4 ||
                Math.abs(container.scrollLeft - entry.left) > 4;
            if (!moved) {
                console.debug('[ov-pdf-back] link click did not scroll the PDF, entry discarded');
                const i = stack.lastIndexOf(entry);
                if (i !== -1) stack.splice(i, 1);
                updateButton();
            }
        }, SETTLE_MS);
    }, true);

    // ---------- go back ----------
    function goBack() {
        const entry = stack.pop();
        updateButton();
        if (!entry || !entry.container.isConnected) return;

        // Adjust for zoom changes since the snapshot (scroll height scales with zoom)
        const ratio = entry.height ? entry.container.scrollHeight / entry.height : 1;
        entry.container.scrollTo({
            top: entry.top * ratio,
            left: entry.left * ratio,
            behavior: 'auto'
        });
    }

    // ---------- keyboard shortcut: Option + Left Arrow ----------
    document.addEventListener('keydown', (e) => {
        if (!(e.altKey && e.key === 'ArrowLeft') || e.metaKey || e.ctrlKey || e.shiftKey) return;

        // Don't hijack word-jump while typing in the editor or any input
        const t = e.target;
        if (
            t.closest &&
            t.closest('input, textarea, select, [contenteditable="true"], .cm-editor, .cm-content')
        ) return;

        if (!stack.length) return;
        e.preventDefault();
        goBack();
    }, true);

    // Overleaf re-renders parts of the page; if the button gets removed, put it back
    setInterval(() => {
        if (stack.length && !btn.isConnected) {
            console.debug('[ov-pdf-back] button was removed from the page, re-adding it');
            updateButton();
        }
    }, 500);

    updateButton();
})();
