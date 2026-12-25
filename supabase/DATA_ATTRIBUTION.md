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


## Additional upstream-source review (2026-12-26)

A public GitHub repository identified by Mumu as the upstream `planet_wiki` source is available at https://github.com/jesongit/planet_wiki. Its repository metadata does not report a detected license, and no root `LICENSE` file is present in its file tree. GitHub's licensing guidance explains that, when a repository has no license, default copyright rules apply and others are not automatically granted permission to reproduce or distribute its contents: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository.

The upstream `public/data/furniture.json` currently contains 1,132 records, not 1,106. It includes entries marked unverified and records grouped as unlocked roads, materials, and other non-standard furniture-related items. It does not contain a buying-price field. The Mumu rendered catalogue does display buying prices for some entries, but that does not establish permission to bulk-copy the upstream dataset or its game-derived text.

Accordingly, this project must not copy or redistribute the upstream JSON wholesale unless the upstream maintainer grants permission or a suitable license is confirmed. The 1,106-row CSV remains pending. The planned import should use a source whose redistribution terms are clear, or a data export explicitly authorized by its owner. Do not silently treat missing prices as free, and do not substitute selling prices for buying prices.
