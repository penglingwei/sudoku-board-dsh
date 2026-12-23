/**
 * `sudoku-board` Client half: registers the editable `sudoku-board` Markdown
 * fence (native themed SVG board card + in-place editor) and the right-sidebar
 * "数独" tab. Edits live in the Client (+ localStorage draft); the three
 * tag buttons save snapshots to the Host and insert `@<id>#<stateId>:<purpose>`
 * references. The latest chat card also pins as a draggable/zoomable overlay.
 */
window.__ModuleLoader__.load({
  id: 'sudoku-board',
  factory(require) {
    'use strict'

    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
