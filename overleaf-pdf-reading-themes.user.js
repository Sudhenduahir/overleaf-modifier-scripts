// ==UserScript==
// @name         Overleaf PDF Reading Themes
// @namespace    overleaf-reading-themes
// @version      1.3.0
// @description  Dark grey and sepia reading themes for the Overleaf PDF preview, with a selector next to the Back to PDF / Download PDF button
// @author       Sudhenduahir
// @license      MIT
// @homepageURL  https://github.com/Sudhenduahir/overleaf-modifier-scripts
// @supportURL   https://github.com/Sudhenduahir/overleaf-modifier-scripts/issues
// @downloadURL  https://raw.githubusercontent.com/Sudhenduahir/overleaf-modifier-scripts/main/overleaf-pdf-reading-themes.user.js
// @updateURL    https://raw.githubusercontent.com/Sudhenduahir/overleaf-modifier-scripts/main/overleaf-pdf-reading-themes.user.js
// @match        https://www.overleaf.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const KEY = 'overleaf-pdf-reading-theme';

    // If neither the "Back to PDF" nor the "Download PDF" button is on screen,
    // show the selector floating in the corner instead (set to false to hide it then).
    const FLOAT_WHEN_NO_BUTTON = true;

    const THEMES = {
        'Default': { filter: 'none' },
        'Dark Grey': { filter: 'invert(0.82) hue-rotate(180deg)' },
        'Sepia': { filter: 'sepia(0.65) brightness(0.97) contrast(0.92)' }
    };

    let currentTheme = 'Default';
    try { currentTheme = localStorage.getItem(KEY) || 'Default'; } catch (_) {}
    if (!THEMES[currentTheme]) currentTheme = 'Default';

    const style = document.createElement('style');
    style.textContent = `
        canvas.ov-reading-themed {
            filter: var(--ov-pdf-filter, none) !important;
            transition: filter 150ms ease;
        }
        .ov-reading-page-dark  { background-color: #2e3340 !important; }
        .ov-reading-page-sepia { background-color: #f3ebd8 !important; }

        #ov-reading-theme-control {
            display: inline-flex;
            align-items: center;
            vertical-align: middle;
            margin-left: 8px;
        }
        #ov-reading-theme-control select {
            background: #fff;
            color: #222;
            border: 1px solid #999;
            border-radius: 5px;
            padding: 3px 6px;
            font: 13px system-ui, sans-serif;
            cursor: pointer;
        }
        #ov-reading-theme-control.ov-floating {
            position: fixed;
            top: 100px;
            right: 22px;
            z-index: 2147483647;
            margin: 0;
            background: #292b30;
            border: 1px solid #666;
            border-radius: 10px;
            padding: 8px;
            box-shadow: 0 3px 12px #0005;
        }
    `;
    (document.head || document.documentElement).appendChild(style);

    function isPdfCanvas(canvas) {
        return !!canvas.closest('.page, .pdf-page, .pdfViewer, [class*="pdf"]');
    }

    function applyTheme(themeName) {
        if (!THEMES[themeName]) themeName = 'Default';
        currentTheme = themeName;
        const theme = THEMES[themeName];

        document.documentElement.dataset.ovReadingTheme = themeName;

        document.querySelectorAll('canvas').forEach(canvas => {
            if (!isPdfCanvas(canvas)) {
                canvas.classList.remove('ov-reading-themed');
                canvas.style.removeProperty('--ov-pdf-filter');
                return;
            }
            canvas.classList.add('ov-reading-themed');
            canvas.style.setProperty('--ov-pdf-filter', theme.filter);
        });

        document.querySelectorAll('.pdfViewer .page, .pdf-page').forEach(page => {
            page.classList.toggle('ov-reading-page-dark', themeName === 'Dark Grey');
            page.classList.toggle('ov-reading-page-sepia', themeName === 'Sepia');
        });

        try { localStorage.setItem(KEY, themeName); } catch (_) {}

        const select = document.querySelector('#ov-reading-theme-select');
        if (select) select.value = themeName;
    }

    // Find a visible button/link whose text, aria-label or title matches
    function findButton(phrases) {
        const candidates = document.querySelectorAll('button, a, [role="button"]');
        for (const el of candidates) {
            if (el.closest('#ov-reading-theme-control')) continue;
            // Skip hidden elements
            if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue;

            const haystack = [
                el.textContent,
                el.getAttribute('aria-label'),
                el.getAttribute('title'),
                el.getAttribute('data-bs-original-title')
            ].join(' ').toLowerCase();

            if (phrases.some(p => haystack.includes(p))) return el;
        }
        return null;
    }

    function findAnchorButton() {
        return (
            findButton(['back to pdf']) ||
            findButton(['download pdf'])
        );
    }

    function getControl() {
        let panel = document.querySelector('#ov-reading-theme-control');
        if (panel) return panel;

        panel = document.createElement('div');
        panel.id = 'ov-reading-theme-control';
        panel.title = 'PDF reading theme';

        const select = document.createElement('select');
        select.id = 'ov-reading-theme-select';
        select.setAttribute('aria-label', 'PDF reading theme');

        Object.keys(THEMES).forEach(name => {
            const option = document.createElement('option');
            option.value = name;
            option.textContent = name;
            select.appendChild(option);
        });

        select.addEventListener('change', () => applyTheme(select.value));
        panel.appendChild(select);
        select.value = currentTheme;
        return panel;
    }

    function placeControl() {
        const panel = getControl();
        const btn = findAnchorButton();

        if (btn) {
            panel.classList.remove('ov-floating');
            panel.style.display = '';
            // Only move if it isn't already right after the button
            if (btn.nextElementSibling !== panel) {
                btn.insertAdjacentElement('afterend', panel);
            }
        } else if (FLOAT_WHEN_NO_BUTTON) {
            panel.classList.add('ov-floating');
            panel.style.display = '';
            if (panel.parentElement !== document.body) {
                document.body.appendChild(panel);
            }
        } else {
            panel.style.display = 'none';
        }
    }

    function scan() {
        placeControl();

        // Reapply to PDF canvases created during scrolling or zooming.
        document.querySelectorAll('canvas').forEach(canvas => {
            if (isPdfCanvas(canvas)) {
                canvas.classList.add('ov-reading-themed');
                canvas.style.setProperty('--ov-pdf-filter', THEMES[currentTheme].filter);
            }
        });
    }

    const observer = new MutationObserver(scan);
    observer.observe(document.documentElement, { childList: true, subtree: true });

    scan();
    applyTheme(currentTheme);
})();
