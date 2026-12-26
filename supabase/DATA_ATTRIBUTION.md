# Furniture catalogue data attribution

The planned initial furniture catalogue is based on the furniture list published by **Mumu — Petit Planet Guide**:

- Catalogue: https://mumu-petitplanet.com/furniture/
- Sources and licenses: https://mumu-petitplanet.com/about/

The catalogue page currently reports 1,106 furniture records: 953 counted in the in-game archive, 68 event-only records, 18 Starsea Call-only records, and 67 records not counted in the archive. The site explains that its base item list was first compiled from BWIKI's furniture archive (text licensed CC BY-SA 4.0), while furniture names, acquisition methods, sets, categories, and other metadata are also based on player-compiled live-game data such as planet_wiki, CozyGameData, and the game's own text tables. The site notes that its data may contain errors or become outdated.

## License and provenance boundaries

Mumu's license page makes a limited statement: BWIKI text content is CC BY-SA 4.0, and the text data Mumu compiled from BWIKI is released under that same license with attribution and share-alike requirements. The same page separately says that furniture and other game data are based on live-version game files and player-compiled sources. It also states that game images, names, settings, and tutorial text belong to the original rights holder.

Therefore, the CC BY-SA 4.0 statement must not be interpreted as a blanket license for all 1,106 furniture records, all live-game-derived metadata, or game artwork. A public upstream repository without a license does not grant automatic redistribution permission.

For this project:

- The initial import is intended to retain furniture names, category/subcategory, set name, acquisition method, and buying price when available.
- Selling prices are intentionally excluded.
- Furniture images are intentionally excluded from the initial import. Game artwork remains the property of its respective rights holder; no image files are copied into this repository or the database as part of the CSV import.
- A missing buying price remains unknown (SQL NULL); it must not be converted to zero.
- The import tool is designed to accept a reviewed CSV export. It does not automatically scrape the source website.
- Before redistributing a populated catalogue, preserve appropriate attribution and verify the license/provenance of each imported field. In particular, do not assume every live-game-derived metadata field or game image is covered by BWIKI's CC BY-SA 4.0 text license.

This note records provenance; it is not a claim that the source catalogue has already been imported or that its data is error-free.


## Buying-price observations

The Mumu furniture catalogue visibly includes a “Buying price” column and shows explicit shop costs for some items, for example Professional Projector (390 Dough), Ebony Standing TV (590 Dough), and some Loomix Mart items priced in Footprints. Other entries have no displayed buying price because they are rewards, crafting results, or otherwise do not show a shop cost. This confirms that the website can be used to manually verify some buying-price values; it does not establish permission to bulk-copy all catalogue fields or imply that every item has a buying price.

The catalogue's license page specifically says its furniture **selling prices** follow the live game's settings table. It does not separately explain the provenance or redistribution license for the rendered buying-price field. Do not infer a missing buying price from the selling price or assume the two fields have the same source or license.

## Additional upstream-source review (2026-12-26)

A public GitHub repository identified by Mumu as the upstream `planet_wiki` source is available at https://github.com/jesongit/planet_wiki. Its repository metadata does not report a detected license, and no root `LICENSE` file is present in its file tree. GitHub's licensing guidance explains that, when a repository has no license, default copyright rules apply and others are not automatically granted permission to reproduce or distribute its contents: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository.

The upstream `public/data/furniture.json` currently contains 1,132 records, not 1,106. It includes entries marked unverified and records grouped as unlocked roads, materials, and other non-standard furniture-related items. It does not contain a buying-price field. The Mumu rendered catalogue does display buying prices for some entries, but that does not establish permission to bulk-copy the upstream dataset or its game-derived text.

Accordingly, this project must not copy or redistribute the upstream JSON wholesale unless the upstream maintainer grants permission or a suitable license is confirmed. The 1,106-row CSV remains pending. The planned import should use a source whose redistribution terms are clear, or a data export explicitly authorized by its owner. Do not silently treat missing prices as free, and do not substitute selling prices for buying prices.


## CozyGameData upstream review (2026-12-26)

Mumu also identifies CozyGameData as an upstream source for live-version game data and text tables. The repository https://github.com/devilr33f/CozyGameData has a README that explicitly states: “No licence is granted for the game data: it belongs to its owners.” It describes the repository as an automated export of the Petit Planet live client, containing structured text/JSON configuration extracted from game files. Its README also limits the stated purpose to non-commercial reference, research, and community wiki/tooling; that purpose statement is not a redistribution license. The root listing contains no separate LICENSE file. A second public repository named CozyGameData was also found, but its root listing likewise has no LICENSE file.

This makes CozyGameData unsuitable as a source from which this project may bulk-copy or redistribute furniture records, game text, or game-derived fields without separate permission from the relevant rights holders. The public availability of the files and the repository's non-commercial reference disclaimer do not grant that permission. Do not import the data or its images into this project unless written permission or a suitable license is confirmed.

The project may continue to use independently authored schema, category labels, and manually entered facts only where their use is independently lawful and does not reproduce protected game text or a substantial part of an unlicensed dataset. When in doubt, leave the field blank or mark it unknown rather than copying it.


## BWIKI furniture-page source check (2026-12-26)

The current BWIKI furniture archive page (https://wiki.biligame.com/xbgd/图鉴/家具) states that its item entries and recipes come from pid.im, while rarity, selling price, size, material, and color come from Petit Planet DB. The separate furniture browsing page also contains category and filtering data. This means the currently published BWIKI furniture list is not, by itself, a clean independently sourced alternative to the unlicensed game-data repositories: its own page credits pid.im for the item records. Although Mumu states that BWIKI text content is CC BY-SA 4.0, that does not grant rights to upstream pid.im or game-derived data embedded or attributed there.

Do not bulk-copy the present BWIKI furniture archive into this project on the assumption that the whole dataset is CC BY-SA 4.0. If any BWIKI-authored prose is ever reused, preserve the specific page attribution and CC BY-SA 4.0 share-alike terms, and keep that reuse separate from upstream item datasets and game-derived fields.
