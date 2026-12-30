# 0036 • Ad costs, channel credit and ad previews

**Costs come from a file.** The browser reads a CSV or TSV export from the ad platform and sends normalized rows. Only USD and ISO dates are accepted, with 300 rows for each import. Total rows are skipped, and two rows of one campaign and day become one record. The server signs a five-minute preview for the current owner and exact rows, then saves in one transaction. A record key of platform, day and campaign makes a repeated file harmless. A corrected past day appears as before and after, and the owner confirms it. No ad account is connected.

**Never counted twice.** Imported costs and the monthly spend figure are two records of the same money. The page compares them and never adds them. The CMO desk uses the saved monthly figure first and imported costs only when no figure exists.

**Channel credit.** First click, last click and equal sharing each distribute the same known leads, so every column has the same total. Leads without a known click stay in a separate count.

**Budget suggestions** compare spend with recorded sales of the same campaign in the market that the ad cost belongs to. Sales in the other market appear separately. Below ten leads and three new customers the page says there is too little data. A suggestion never changes a budget.

**Ad previews** cover Google Search, Meta feed and LinkedIn feed. Hard limits block saving and recommended lengths show a note. The limits and their sources are in [providers](../providers.md#ad-formats). Numbers, prices, awards and guarantees must appear in an approved brand fact. The landing page must belong to a verified site. The owner signs off creative, targeting, claims and spend separately. The approval stores a hash of the text and the facts, so any change ends it. The export is a JSON file for manual entry. There is no publishing route.

Migration `0034_economics` adds `ad_costs` and `ad_previews`, both owner-only.
