# overleaf-modifier-scripts
I spend a ton of time on overleaf and thus from time to time feel the need to configure it to my own liking. 

These are small [Tampermonkey](https://www.tampermonkey.net/) userscripts that make Overleaf nicer to work in. Each one is a single file you can install on its own.

## Scripts

| Script | What it does | Install |
| --- | --- | --- |
| **LaTeX Navigation** | <kbd>Option</kbd> + click (<kbd>Alt</kbd> on Windows/Linux) a reference in the editor to jump to what it points at, with a **Back** button to return | [Install](https://raw.githubusercontent.com/Sudhenduahir/overleaf-modifier-scripts/main/overleaf-latex-navigation.user.js) |
| **PDF Back Button** | After clicking a reference or citation inside the PDF preview, a **Back** button returns you to where you were | [Install](https://raw.githubusercontent.com/Sudhenduahir/overleaf-modifier-scripts/main/overleaf-pdf-back.user.js) |
| **PDF Reading Themes** | Dark grey and sepia themes for the PDF preview, chosen from a small selector next to the *Back to PDF* / *Download PDF* button | [Install](https://raw.githubusercontent.com/Sudhenduahir/overleaf-modifier-scripts/main/overleaf-pdf-reading-themes.user.js) |
| **Editor Font Customizer** | Use your own font in the Overleaf editor and its autocomplete popup | [Install](https://raw.githubusercontent.com/Sudhenduahir/overleaf-modifier-scripts/main/overleaf-editor-font-customizer.user.js) |

With Tampermonkey installed, clicking an *Install* link opens its install page. Installed this way, scripts update themselves when this repo changes.

### LaTeX Navigation

Hold <kbd>Option</kbd> and hover over the argument of one of these commands. It turns blue and underlined, and <kbd>Option</kbd> + click follows it:

| Command | Goes to |
| --- | --- |
| `\input`, `\include`, `\subfile` | that `.tex` file |
| `\cref`, `\Cref`, `\ref`, `\eqref`, `\autoref`, `\nameref`, `\crefrange`, ... | the matching `\label{...}`, in whichever file defines it |
| `\cite`, `\citep`, `\citet`, `\textcite`, `\autocite`, ... | the entry in your `.bib` file |
| `\includegraphics`, `\includesvg`, `\includepdf` | the image or PDF (honours `\graphicspath`) |
| `\bibliography`, `\addbibresource` | the `.bib` file |
| `\usepackage`, `\RequirePackage` | your own `.sty` file (standard packages like `amsmath` are not links) |

A **↩ Back** button appears in the corner of the editor after each jump, with a count of stored jumps. It reopens the file you came from and restores your cursor and scroll position. The shortcut is <kbd>Ctrl</kbd> + <kbd>Option</kbd> + <kbd>←</kbd>.

Notes:
- Normal clicks still place the cursor as usual. Set `REQUIRE_MODIFIER = false` at the top of the script if you would rather follow links with a plain click.
- To find which file defines a label or citation, the script reads your project's files through Overleaf's own page, once, shortly after the editor loads. Nothing is sent anywhere except to `overleaf.com`.
- If a label or entry is defined in more than one file (say, a second copy of the paper), it prefers the one used by the same main document as the file you are in.
- Labels created through custom macros are not found.

### PDF Back Button

Clicking a citation or reference in the PDF preview jumps you through the document. The **↩ Back** button (or <kbd>Option</kbd> + <kbd>←</kbd>) takes you back, and it remembers several jumps in a row.

### PDF Reading Themes

Choose *Default*, *Dark Grey* or *Sepia* from the selector. Your choice is remembered. If neither the *Back to PDF* nor the *Download PDF* button is on screen, the selector floats in the corner.

### Editor Font Customizer

Sets the font of the editor text and the autocomplete popup. It uses *CommitMono Nerd Font* by default. Open the script and change the `FONT` line near the top to any font installed on your computer, for example `'"JetBrains Mono"'`. The font has to be installed on your system, since the script only tells the browser which one to use.

## Install a script manually

1. Install the [Tampermonkey](https://www.tampermonkey.net/) browser extension.
2. Open the script's `.user.js` file in this repo, choose *Raw*, and Tampermonkey offers to install it. Or create a new script in Tampermonkey and paste the file's contents.
3. Reload Overleaf.

## If something stops working

These scripts work by reading Overleaf's page, so they can break when Overleaf changes how its editor is built. When one does, the feature simply stops working. Nothing in your project is changed by the scripts: they only read the page and click buttons you could click yourself.

If one breaks, please [open an issue](https://github.com/Sudhenduahir/overleaf-modifier-scripts/issues) and say which script and what you expected. If you can, right-click the thing that should have worked, choose *Inspect*, and paste the surrounding HTML.

## License

[MIT](LICENSE)
