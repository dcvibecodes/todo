// Single source of truth for Workspace's keyboard shortcuts.
// Loaded by the browser for both key handling and the shortcuts sheet.
// Keep platform wording in `mac`/`other`.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WorkspaceShortcuts = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var groups = [
    {
      title: 'Navigation',
      items: [
        {
          id: 'search',
          mac: '⌘ K',
          other: 'Ctrl K',
          action: 'Search Workspace',
          match: { key: 'k', mod: true, allowInField: true },
        },
        {
          id: 'shortcuts',
          mac: '?',
          other: '?',
          action: 'Open keyboard shortcuts',
          match: { key: '?', mod: false },
        },
      ],
    },
    {
      title: 'Workspace',
      items: [
        {
          id: 'new-item',
          mac: 'N',
          other: 'N',
          action: 'New item in the current folder',
          match: { key: 'n', mod: false },
        },
        {
          id: 'scratchpad',
          mac: 'S',
          other: 'S',
          action: 'Open scratch pad',
          match: { key: 's', mod: false },
        },
        {
          id: 'density',
          mac: 'C',
          other: 'C',
          action: 'Toggle compact / comfortable density',
          match: { key: 'c', mod: false },
        },
        {
          id: 'refresh',
          mac: 'R',
          other: 'R',
          action: 'Refresh',
          match: { key: 'r', mod: false },
        },
        {
          id: 'escape',
          mac: 'Esc',
          other: 'Esc',
          action: 'Close menu, sheet, search or picker; step back',
          match: { key: 'Escape', mod: false, allowInField: true },
        },
      ],
    },
    {
      title: 'Editor',
      items: [
        {
          id: 'save',
          mac: '⌘ Enter',
          other: 'Ctrl Enter',
          action: 'Save item, note or document',
          match: { context: 'editor' },
        },
      ],
    },
  ];

  return { groups: groups };
});
