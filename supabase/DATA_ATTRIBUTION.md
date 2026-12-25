# Furniture catalogue data attribution

The planned initial furniture catalogue is based on the furniture list published by **Mumu — Petit Planet Guide**:

- Catalogue: https://mumu-petitplanet.com/furniture/
- Sources and licenses: https://mumu-petitplanet.com/about/

The catalogue page currently reports 1,106 furniture records: 953 counted in the in-game archive, 68 event-only records, 18 Starsea Call-only records, and 67 records not counted in the archive. The site explains that its base item list was first compiled from BWIKI's furniture archive (text licensed CC BY-SA 4.0), while names, categories, sets, acquisition methods, and other metadata are also based on player-compiled live-game data such as planet_wiki. The site notes that its data may contain errors or become outdated.

For this project:

- The initial import is intended to retain furniture names, category/subcategory, set name, acquisition method, and buying price when available.
- Selling prices are intentionally excluded.
- Furniture images are intentionally excluded from the initial import. Game artwork remains the property of its respective rights holder; no image files are copied into this repository or the database as part of the CSV import.
- A missing buying price remains unknown (SQL NULL); it must not be converted to zero.
- The import tool is designed to accept a reviewed CSV export. It does not automatically scrape the source website.
- Before redistributing a populated catalogue, preserve appropriate attribution and verify the license/provenance of each imported field. In particular, do not assume every live-game-derived metadata field or game image is covered by BWIKI's CC BY-SA 4.0 text license.

This note records provenance; it is not a claim that the source catalogue has already been imported or that its data is error-free.
