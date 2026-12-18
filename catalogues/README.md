# Catalogues

PDF catalogues listed in `catalogues.json` appear in the app's Catalogues panel for everyone.

Add a PDF to this folder, then add an entry to `catalogues.json`:

```json
[
  { "title": "Example parts catalogue 2026", "file": "catalogues/example.pdf", "group": "Roller shutter" }
]
```

`group` is optional and sorts catalogues under headings. Catalogues can also be added on a single device from the app itself; those stay on that device only.
