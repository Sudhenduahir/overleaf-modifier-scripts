// ==UserScript==
// @name         Overleaf Editor Font Customizer
// @namespace    https://greasyfork.org/en/scripts/455589
// @version      2.5
// @description  Change the Overleaf editor and autocomplete font.
// @author       Sudhendu Ahir
// @license      MIT
// @homepageURL  https://github.com/Sudhenduahir/overleaf-modifier-scripts
// @supportURL   https://github.com/Sudhenduahir/overleaf-modifier-scripts/issues
// @downloadURL  https://raw.githubusercontent.com/Sudhenduahir/overleaf-modifier-scripts/main/overleaf-editor-font-customizer.user.js
// @updateURL    https://raw.githubusercontent.com/Sudhenduahir/overleaf-modifier-scripts/main/overleaf-editor-font-customizer.user.js
// @match        https://www.overleaf.com/project/*
// @grant        GM_addStyle
// ==/UserScript==

(function () {
    'use strict';

    // The font must be installed on your computer. Change this to any installed font,
    // e.g. '"JetBrains Mono"' or '"Fira Code"'.
    const FONT = '"CommitMono Nerd Font"';

    GM_addStyle(`
        /* Editor */
        .cm-content {
            font-family: ${FONT} !important;
        }

        /* Autocomplete container */
        .cm-tooltip {
            font-family: ${FONT} !important;
        }

        /* Only the text in completions */
        .cm-completionLabel,
        .cm-completionDetail,
        .cm-completionMatchedText,
        .cm-completionInfo,
        .cm-completionInfo code,
        .cm-completionInfo pre {
            font-family: ${FONT} !important;
        }
    `);
})();
